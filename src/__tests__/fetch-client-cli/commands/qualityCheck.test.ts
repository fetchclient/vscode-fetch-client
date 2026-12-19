import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import * as fs from "fs/promises";
import * as path from "path";
import {
	loadQualityGateConfig,
	printQualityGateRules,
	qualityCheckCollection,
	qualityCheckCollectionFromFile,
	qualityCheckFolder,
	qualityCheckFolderFromFile,
	qualityCheckRequest,
	qualityCheckRequestFromFile,
} from "../../../fetch-client-cli/commands/qualityCheck";
import {
	collectLeaves,
	findFolderInCollection,
	findRequestFolderId,
	loadCollectionFromFile,
	resolveCollectionContexts,
	resolveFolderContext,
	resolveRequestContext,
} from "../../../fetch-client-cli/commands/lookup";
import { resolveSettings } from "../../../fetch-client-cli/commands/helper";
import { cliConfig } from "../../../fetch-client-cli/config";
import { CliPreFetchContextProvider } from "../../../fetch-client-core/utils/preFetchService/cliPreFetchContextProvider";
import { DbPreFetchContextProvider } from "../../../fetch-client-core/utils/preFetchService/dbPreFetchContextProvider";
import { runLiveQualityGateRequest } from "../../../fetch-client-core/utils/preFetchService/qualityGateLiveRunner";
import { Var_Repository_FindByIdSync } from "../../../fetch-client-core/db/variableDB.repository";
import { getRuleMetas } from "../../../fetch-client-core/helpers/qualityGate/ruleRegistry";
import { runQualityGateForCollection } from "../../../fetch-client-core/helpers/qualityGateAnalyzer";
import { toQGCsv } from "../../../fetch-client-core/helpers/exporters/qualityGate/qgCsvExporter";
import { toQGHtml } from "../../../fetch-client-core/helpers/exporters/qualityGate/qgHtmlExporter";
import { toQGJson } from "../../../fetch-client-core/helpers/exporters/qualityGate/qgJsonExporter";
import { toQGXml } from "../../../fetch-client-core/helpers/exporters/qualityGate/qgXmlExporter";
import {
	printSection,
	printTable,
} from "../../../fetch-client-cli/utils/display";
import {
	writeConsoleLog,
	wrtieConsleError,
} from "../../../fetch-client-cli/utils/logger";
import { writeReportFile } from "../../../fetch-client-cli/utils/export/report";

vi.mock("fs/promises", () => ({ readFile: vi.fn() }));
vi.mock("../../../fetch-client-cli/config", () => ({
	cliConfig: { encryptionKey: "test-key" },
}));
vi.mock("../../../fetch-client-cli/commands/lookup", () => ({
	collectLeaves: vi.fn(),
	findFolderInCollection: vi.fn(),
	findRequestFolderId: vi.fn(),
	loadCollectionFromFile: vi.fn(),
	resolveCollectionContexts: vi.fn(),
	resolveFolderContext: vi.fn(),
	resolveRequestContext: vi.fn(),
}));
vi.mock("../../../fetch-client-cli/commands/helper", () => ({
	resolveSettings: vi.fn(),
}));
vi.mock(
	"../../../fetch-client-core/utils/preFetchService/cliPreFetchContextProvider",
	() => ({ CliPreFetchContextProvider: vi.fn() }),
);
vi.mock(
	"../../../fetch-client-core/utils/preFetchService/dbPreFetchContextProvider",
	() => ({ DbPreFetchContextProvider: vi.fn() }),
);
vi.mock(
	"../../../fetch-client-core/utils/preFetchService/qualityGateLiveRunner",
	() => ({ runLiveQualityGateRequest: vi.fn() }),
);
vi.mock("../../../fetch-client-core/db/variableDB.repository", () => ({
	Var_Repository_FindByIdSync: vi.fn(),
}));
vi.mock("../../../fetch-client-core/utils/vscodeConfig", () => ({
	getTimeOutConfiguration: () => 1000,
	getHeadersConfiguration: () => "none",
}));
vi.mock("../../../fetch-client-core/consts/export.consts", () => ({
	EXTENSION_BY_FORMAT: { json: "json", csv: "csv", html: "html", xml: "xml" },
}));
vi.mock("../../../fetch-client-core/helpers/qualityGate/ruleRegistry", () => ({
	getRuleMetas: vi.fn(),
}));
vi.mock("../../../fetch-client-core/helpers/qualityGateAnalyzer", () => ({
	runQualityGateForCollection: vi.fn(),
}));
vi.mock(
	"../../../fetch-client-core/helpers/exporters/qualityGate/qgCsvExporter",
	() => ({ toQGCsv: vi.fn() }),
);
vi.mock(
	"../../../fetch-client-core/helpers/exporters/qualityGate/qgHtmlExporter",
	() => ({ toQGHtml: vi.fn() }),
);
vi.mock(
	"../../../fetch-client-core/helpers/exporters/qualityGate/qgJsonExporter",
	() => ({ toQGJson: vi.fn() }),
);
vi.mock(
	"../../../fetch-client-core/helpers/exporters/qualityGate/qgXmlExporter",
	() => ({ toQGXml: vi.fn() }),
);
vi.mock("../../../fetch-client-cli/utils/display", () => {
	const id = (s: string) => s;
	return {
		bold: id,
		cyan: id,
		dim: id,
		green: id,
		red: id,
		yellow: id,
		printSection: vi.fn(),
		printTable: vi.fn(),
	};
});
vi.mock("../../../fetch-client-cli/utils/logger", () => ({
	writeConsoleLog: vi.fn(),
	wrtieConsleError: vi.fn(),
}));
vi.mock("../../../fetch-client-cli/utils/export/report", () => ({
	writeReportFile: vi.fn(),
}));

// --- Fixtures ----------------------------------------------------------------

const COLLECTION = { id: "c1", name: "Users API", variableId: "" } as any;
const VARIABLE = { id: "v1", name: "dev", data: [] } as any;
const SETTINGS = {} as any;

const REQUEST = {
	id: "r1",
	name: "Get user",
	url: "https://a",
	method: "GET",
} as any;
const REQUEST_2 = {
	id: "r2",
	name: "Create user",
	url: "https://b",
	method: "POST",
} as any;
const LEAF = {
	id: "r1",
	name: "Get user",
	url: "https://a",
	method: "GET",
	folderId: "",
};
const LEAF_2 = {
	id: "r2",
	name: "Create user",
	url: "https://b",
	method: "POST",
	folderId: "f1",
};

const RESPONSE = { status: 200 } as any;

const RESULT = {
	overallScore: 80,
	verdict: "PASS",
	summary: { critical: 0, high: 0, medium: 1, low: 0 },
	dimensions: [{ issues: [] }],
};

const PASSING_REPORT = {
	results: [RESULT],
	aggregateScore: 80,
	aggregateVerdict: "PASS",
	gateStatus: { passed: true, reasons: [] },
} as any;

const FAILING_REPORT = {
	results: [RESULT],
	aggregateScore: 40,
	aggregateVerdict: "FAIL",
	gateStatus: { passed: false, reasons: ["Critical issue found"] },
} as any;

const logged = () =>
	vi.mocked(writeConsoleLog).mock.calls.map((c) => String(c[0]));

/** Makes process.exit throw so execution stops, as the real exit would. */
function exitThrows() {
	return vi.spyOn(process, "exit").mockImplementation(((code?: number) => {
		throw new Error(`exit:${code}`);
	}) as never);
}

describe("qualityCheck", () => {
	let exitSpy: ReturnType<typeof vi.spyOn>;

	beforeEach(() => {
		vi.clearAllMocks();
		exitSpy = exitThrows();
		process.exitCode = undefined;

		// No .qgrc.json present unless a test says otherwise.
		vi.mocked(fs.readFile).mockRejectedValue(
			Object.assign(new Error("nope"), { code: "ENOENT" }),
		);

		vi.mocked(resolveSettings).mockReturnValue(SETTINGS);
		vi.mocked(runLiveQualityGateRequest).mockResolvedValue({
			response: RESPONSE,
			skippedReason: undefined,
		} as never);
		vi.mocked(runQualityGateForCollection).mockReturnValue(PASSING_REPORT);
		vi.mocked(Var_Repository_FindByIdSync).mockResolvedValue(VARIABLE as never);
		vi.mocked(toQGJson).mockReturnValue("json-body");
		vi.mocked(toQGCsv).mockReturnValue("csv-body");
		vi.mocked(toQGHtml).mockReturnValue("html-body");
		vi.mocked(toQGXml).mockReturnValue("xml-body");
		vi.mocked(writeReportFile).mockResolvedValue("/out/report.file");

		vi.mocked(resolveRequestContext).mockResolvedValue({
			request: REQUEST,
			collection: COLLECTION,
			folderId: "",
			variable: VARIABLE,
			effectiveVarId: "env-1",
		} as never);
		vi.mocked(resolveCollectionContexts).mockResolvedValue([
			{
				collection: COLLECTION,
				leaves: [LEAF, LEAF_2],
				requestMap: new Map([
					[REQUEST.id, REQUEST],
					[REQUEST_2.id, REQUEST_2],
				]),
				variable: VARIABLE,
				effectiveVarId: "env-1",
			},
		] as never);
		vi.mocked(resolveFolderContext).mockResolvedValue({
			folder: { id: "f1", name: "Auth" },
			collection: COLLECTION,
			leaves: [LEAF_2],
			requestMap: new Map([[REQUEST_2.id, REQUEST_2]]),
			variable: VARIABLE,
			effectiveVarId: "env-1",
		} as never);

		vi.mocked(loadCollectionFromFile).mockResolvedValue({
			collection: COLLECTION,
			requests: [REQUEST, REQUEST_2],
			variable: VARIABLE,
		} as never);
		vi.mocked(collectLeaves).mockImplementation((_n, _f, out: any[]) => {
			out.push(LEAF, LEAF_2);
		});
		vi.mocked(findFolderInCollection).mockReturnValue({
			id: "f1",
			name: "Auth",
		} as never);
		vi.mocked(findRequestFolderId).mockReturnValue("f1");
	});

	afterEach(() => {
		exitSpy.mockRestore();
		process.exitCode = undefined;
	});

	// --- Config loading --------------------------------------------------------

	describe("loadQualityGateConfig", () => {
		it("reads the explicit config path, resolved to an absolute path", async () => {
			vi.mocked(fs.readFile).mockResolvedValue(
				'{"disabledRules":["R1"]}' as never,
			);

			const config = await loadQualityGateConfig("custom.json");

			expect(fs.readFile).toHaveBeenCalledWith(
				path.resolve("custom.json"),
				"utf8",
			);
			expect(config).toEqual({ disabledRules: ["R1"] });
		});

		it("reads .qgrc.json from the current directory when no path is given", async () => {
			vi.mocked(fs.readFile).mockResolvedValue("{}" as never);

			await loadQualityGateConfig();

			expect(fs.readFile).toHaveBeenCalledWith(
				path.join(process.cwd(), ".qgrc.json"),
				"utf8",
			);
		});

		it("falls back to defaults when the default config file is missing", async () => {
			const config = await loadQualityGateConfig();

			expect(config).toEqual({});
			expect(exitSpy).not.toHaveBeenCalled();
		});

		it("exits when an explicit config file is missing", async () => {
			await expect(loadQualityGateConfig("gone.json")).rejects.toThrow(
				"exit:1",
			);

			expect(wrtieConsleError).toHaveBeenCalledWith(
				`Quality gate config file not found: ${path.resolve("gone.json")}`,
			);
		});

		it("exits with the parse error when the config is not valid JSON", async () => {
			vi.mocked(fs.readFile).mockResolvedValue("{not json" as never);

			await expect(loadQualityGateConfig("bad.json")).rejects.toThrow("exit:1");

			expect(wrtieConsleError).toHaveBeenCalledWith(
				expect.stringContaining("Failed to read/parse quality gate config"),
			);
		});
	});

	// --- Rules listing ---------------------------------------------------------

	describe("printQualityGateRules", () => {
		beforeEach(() => {
			vi.mocked(getRuleMetas).mockReturnValue([
				{
					ruleId: "SEC-1",
					dimension: "Security",
					defaultSeverity: "High",
					name: "No secrets",
					description: "d1",
				},
				{
					ruleId: "DES-1",
					dimension: "Design",
					defaultSeverity: "Low",
					name: "Naming",
					description: "d2",
				},
				{
					ruleId: "SEC-2",
					dimension: "Security",
					defaultSeverity: "Critical",
					name: "TLS",
					description: "d3",
				},
			] as never);
		});

		it("prints a section with the total rule count", () => {
			printQualityGateRules();

			expect(printSection).toHaveBeenCalledWith("Quality Gate Rules (3)");
		});

		it("prints one table per dimension, in first-seen order", () => {
			printQualityGateRules();

			const tables = vi.mocked(printTable).mock.calls;
			expect(tables).toHaveLength(2);
			expect(tables[0][0][1][0]).toBe("SEC-1");
			expect(tables[0][0]).toHaveLength(3);
			expect(tables[1][0][1][0]).toBe("DES-1");
		});

		it("marks each table with a header separator", () => {
			printQualityGateRules();

			for (const call of vi.mocked(printTable).mock.calls) {
				expect(call[1]).toBe(true);
			}
		});

		it("shows how to disable rules", () => {
			printQualityGateRules();

			expect(logged().join("\n")).toContain("disabledRules");
		});
	});

	// --- DB-backed: request ----------------------------------------------------

	describe("qualityCheckRequest", () => {
		it("resolves the request and runs it with the DB provider", async () => {
			await qualityCheckRequest({ name: "Get user" });

			expect(resolveRequestContext).toHaveBeenCalledWith({ name: "Get user" });
			expect(DbPreFetchContextProvider).toHaveBeenCalled();
			expect(runLiveQualityGateRequest).toHaveBeenCalledWith(
				expect.objectContaining({
					request: REQUEST,
					settings: SETTINGS,
					variable: VARIABLE,
					effectiveVarId: "env-1",
					encryptionKey: "test-key",
				}),
			);
		});

		it("resolves settings from the collection and the request's folder", async () => {
			vi.mocked(resolveRequestContext).mockResolvedValue({
				request: REQUEST_2,
				collection: COLLECTION,
				folderId: "f1",
				variable: VARIABLE,
				effectiveVarId: "env-1",
			} as never);

			await qualityCheckRequest({ id: "r2" });

			expect(resolveSettings).toHaveBeenCalledWith(COLLECTION, "f1");
		});

		it("passes a reload function that reads variables with the encryption key", async () => {
			await qualityCheckRequest({ name: "Get user" });

			const args = vi.mocked(runLiveQualityGateRequest).mock.calls[0][0];
			await args.reloadVariable!("v9");

			expect(Var_Repository_FindByIdSync).toHaveBeenCalledWith(
				"v9",
				cliConfig.encryptionKey,
			);
		});

		it("scores the single request and prints the summary", async () => {
			await qualityCheckRequest({ name: "Get user" });

			expect(runQualityGateForCollection).toHaveBeenCalledWith(
				"Get user",
				[{ request: REQUEST, response: RESPONSE }],
				{},
			);
			expect(printSection).toHaveBeenCalledWith("Quality Gate Summary");
		});

		it("does not set a failing exit code when the gate passes", async () => {
			await qualityCheckRequest({ name: "Get user" });

			expect(process.exitCode).toBeUndefined();
		});

		it("sets exit code 1 when the CI gate fails", async () => {
			vi.mocked(runQualityGateForCollection).mockReturnValue(FAILING_REPORT);

			await qualityCheckRequest({ name: "Get user" });

			expect(process.exitCode).toBe(1);
			expect(logged()).toContain("  CI Gate: FAILED");
			expect(logged()).toContain("    - Critical issue found");
		});

		it("exports the report with the request scope and logs the path", async () => {
			await qualityCheckRequest({
				name: "Get user",
				exportFormat: "json",
				exportPath: "/out",
			});

			expect(toQGJson).toHaveBeenCalledWith(PASSING_REPORT);
			expect(writeReportFile).toHaveBeenCalledWith(
				"json-body",
				"json",
				{ scope: "request", name: "Get user", format: "json" },
				"/out",
			);
			expect(logged()).toContain("Report exported to: /out/report.file");
		});

		it("writes no report when no export format is given", async () => {
			await qualityCheckRequest({ name: "Get user" });

			expect(writeReportFile).not.toHaveBeenCalled();
		});
	});

	// --- DB-backed: collection and folder --------------------------------------

	describe("qualityCheckCollection", () => {
		it("runs the gate for each collection context with the collection scope", async () => {
			await qualityCheckCollection({ name: "Users API" });

			expect(runLiveQualityGateRequest).toHaveBeenCalledTimes(2);
			expect(runQualityGateForCollection).toHaveBeenCalledWith(
				"Users API",
				expect.any(Array),
				{},
			);
		});

		it("exports the collection report under the collection scope", async () => {
			await qualityCheckCollection({
				name: "Users API",
				exportFormat: "csv",
			});

			expect(toQGCsv).toHaveBeenCalledWith(PASSING_REPORT);
			expect(writeReportFile).toHaveBeenCalledWith(
				"csv-body",
				"csv",
				{ scope: "collection", name: "Users API", format: "csv" },
				undefined,
			);
		});

		it("reports a collection with no requests and skips the gate", async () => {
			vi.mocked(resolveCollectionContexts).mockResolvedValue([
				{
					collection: COLLECTION,
					leaves: [],
					requestMap: new Map(),
					variable: null,
					effectiveVarId: "",
				},
			] as never);

			await qualityCheckCollection({ name: "Users API" });

			expect(logged()).toContain("'Users API' has no requests to analyze.");
			expect(runLiveQualityGateRequest).not.toHaveBeenCalled();
		});
	});

	describe("qualityCheckFolder", () => {
		it("runs the gate for the folder's requests under the folder name", async () => {
			await qualityCheckFolder({ name: "Auth" });

			expect(runLiveQualityGateRequest).toHaveBeenCalledTimes(1);
			expect(runQualityGateForCollection).toHaveBeenCalledWith(
				"Auth",
				expect.any(Array),
				{},
			);
		});

		it("exports the folder report under the folder scope", async () => {
			await qualityCheckFolder({ name: "Auth", exportFormat: "xml" });

			expect(writeReportFile).toHaveBeenCalledWith(
				"xml-body",
				"xml",
				{ scope: "folder", name: "Auth", format: "xml" },
				undefined,
			);
		});
	});

	// --- Shared core behaviour -------------------------------------------------

	describe("runQualityCheckCore", () => {
		it("notes a request that fails its pre-request and still scores the rest", async () => {
			vi.mocked(runLiveQualityGateRequest).mockResolvedValue({
				response: undefined,
				skippedReason: "login failed",
			} as never);

			await qualityCheckRequest({ name: "Get user" });

			expect(logged()).toContain(
				"  Skipped - pre-request failed: login failed",
			);
			expect(runQualityGateForCollection).toHaveBeenCalledWith(
				"Get user",
				[{ request: REQUEST, response: undefined }],
				{},
			);
		});

		it("skips leaves whose request is missing from the request map", async () => {
			vi.mocked(resolveCollectionContexts).mockResolvedValue([
				{
					collection: COLLECTION,
					leaves: [LEAF, LEAF_2],
					requestMap: new Map([[REQUEST.id, REQUEST]]),
					variable: VARIABLE,
					effectiveVarId: "env-1",
				},
			] as never);

			await qualityCheckCollection({ name: "Users API" });

			expect(runLiveQualityGateRequest).toHaveBeenCalledTimes(1);
		});

		it("reports nothing to analyze when every leaf is missing its request", async () => {
			vi.mocked(resolveCollectionContexts).mockResolvedValue([
				{
					collection: COLLECTION,
					leaves: [LEAF],
					requestMap: new Map(),
					variable: null,
					effectiveVarId: "",
				},
			] as never);

			await qualityCheckCollection({ name: "Users API" });

			expect(logged()).toContain(
				"Nothing to analyze - no requests were found.",
			);
			expect(runQualityGateForCollection).not.toHaveBeenCalled();
		});

		it("prints 'No issues found' when a request has no issues", async () => {
			await qualityCheckRequest({ name: "Get user" });

			expect(logged()).toContain("  No issues found.");
		});

		it("prints the score, verdict and issue counts for each request", async () => {
			await qualityCheckRequest({ name: "Get user" });

			expect(logged()).toContain("  Score: 80/100   Verdict: PASS");
		});

		it("loads the config from the path given in the options", async () => {
			vi.mocked(fs.readFile).mockResolvedValue(
				'{"disabledRules":["X"]}' as never,
			);

			await qualityCheckRequest({ name: "Get user", configPath: "cfg.json" });

			expect(runQualityGateForCollection).toHaveBeenCalledWith(
				"Get user",
				expect.any(Array),
				{ disabledRules: ["X"] },
			);
		});

		it("exits on an unsupported export format and writes no report", async () => {
			await expect(
				qualityCheckRequest({
					name: "Get user",
					exportFormat: "nunit" as any,
				}),
			).rejects.toThrow("exit:1");

			expect(wrtieConsleError).toHaveBeenCalledWith(
				"Unsupported export format for 'qc': 'nunit'.",
			);
			expect(writeReportFile).not.toHaveBeenCalled();
		});
	});

	// --- File-backed entry points ----------------------------------------------

	describe("qualityCheckCollectionFromFile", () => {
		it("loads the file and runs the gate with the file's collection name", async () => {
			await qualityCheckCollectionFromFile({ file: "c.json" } as any);

			expect(loadCollectionFromFile).toHaveBeenCalledWith({ file: "c.json" });
			expect(runQualityGateForCollection).toHaveBeenCalledWith(
				"Users API",
				expect.any(Array),
				{},
			);
		});

		it("uses the CLI provider built from the loaded collection", async () => {
			await qualityCheckCollectionFromFile({ file: "c.json" } as any);

			expect(CliPreFetchContextProvider).toHaveBeenCalledWith(
				COLLECTION,
				expect.any(Map),
				VARIABLE,
			);
		});

		it("does not look up a variable set by id, since the file supplies it", async () => {
			await qualityCheckCollectionFromFile({ file: "c.json" } as any);

			expect(Var_Repository_FindByIdSync).not.toHaveBeenCalled();
		});
	});

	describe("qualityCheckFolderFromFile", () => {
		it("exits when neither name nor id is given", async () => {
			await expect(
				qualityCheckFolderFromFile({ file: "c.json" } as any),
			).rejects.toThrow("exit:1");

			expect(wrtieConsleError).toHaveBeenCalledWith("Provide --name or --id.");
		});

		it("exits when the folder is not in the file", async () => {
			vi.mocked(findFolderInCollection).mockReturnValue(undefined as never);

			await expect(
				qualityCheckFolderFromFile({ file: "c.json", name: "Missing" } as any),
			).rejects.toThrow("exit:1");

			expect(wrtieConsleError).toHaveBeenCalledWith("Folder not found.");
		});

		it("collects the folder's leaves and runs the gate under the folder name", async () => {
			await qualityCheckFolderFromFile({ file: "c.json", name: "Auth" } as any);

			expect(collectLeaves).toHaveBeenCalledWith(
				{ id: "f1", name: "Auth" },
				"f1",
				expect.any(Array),
			);
			expect(runQualityGateForCollection).toHaveBeenCalledWith(
				"Auth",
				expect.any(Array),
				{},
			);
		});
	});

	describe("qualityCheckRequestFromFile", () => {
		it("exits when no request matches the name", async () => {
			await expect(
				qualityCheckRequestFromFile({ file: "c.json", name: "nope" } as any),
			).rejects.toThrow("exit:1");

			expect(wrtieConsleError).toHaveBeenCalledWith("Request not found.");
		});

		it("finds the request by id and scores it", async () => {
			await qualityCheckRequestFromFile({ file: "c.json", id: "r2" } as any);

			expect(runQualityGateForCollection).toHaveBeenCalledWith(
				"Create user",
				[{ request: REQUEST_2, response: RESPONSE }],
				{},
			);
		});

		it("finds the request by name, ignoring case", async () => {
			await qualityCheckRequestFromFile({
				file: "c.json",
				name: "GET USER",
			} as any);

			expect(runQualityGateForCollection).toHaveBeenCalledWith(
				"Get user",
				[{ request: REQUEST, response: RESPONSE }],
				{},
			);
		});

		it("looks up the request's folder from the collection", async () => {
			await qualityCheckRequestFromFile({
				file: "c.json",
				name: "Create user",
			} as any);

			expect(findRequestFolderId).toHaveBeenCalledWith(COLLECTION, "r2");
		});
	});

	// --- Export format mapping -------------------------------------------------

	describe("export formats", () => {
		it.each([
			["csv", toQGCsv],
			["html", toQGHtml],
			["xml", toQGXml],
		] as const)("uses the %s exporter", async (format, exporter) => {
			await qualityCheckRequest({ name: "Get user", exportFormat: format });

			expect(exporter).toHaveBeenCalledWith(PASSING_REPORT);
		});
	});
});
