import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import fs from "fs/promises";
import { runDataDrivenCli } from "../../../fetch-client-cli/commands/ddTest";
import type { DataDrivenCliOptions } from "../../../fetch-client-cli/commands/ddTest";
import {
	collectLeaves,
	findFolderInCollection,
	loadCollectionFromFile,
	resolveCollectionContexts,
	resolveEffectiveForRun,
	resolveFolderContext,
	resolveRequestsAcrossCollections,
} from "../../../fetch-client-cli/commands/lookup";
import { resolveSettings } from "../../../fetch-client-cli/commands/helper";
import {
	exportDataDrivenCSV,
	exportDataDrivenHtml,
	exportDataDrivenJson,
	exportDataDrivenNUnit,
	exportDataDrivenXml,
} from "../../../fetch-client-core/utils/dataDrivenTestService/dataDrivenExport";
import { parseDataFile } from "../../../fetch-client-core/utils/dataDrivenTestService/dataDrivenParser";
import { validateVariables } from "../../../fetch-client-core/utils/dataDrivenTestService/dataDrivenVariables";
import { runDataDrivenTest } from "../../../fetch-client-core/utils/dataDrivenTestService/dataDrivenRunner";
import {
	writeConsoleLog,
	wrtieConsleError,
} from "../../../fetch-client-cli/utils/logger";
import { writeReportFile } from "../../../fetch-client-cli/utils/export/report";
import {
	getHeadersConfiguration,
	getTimeOutConfiguration,
} from "../../../fetch-client-core/utils/vscodeConfig";
import { printSection } from "../../../fetch-client-cli/utils/display";

vi.mock("fs/promises", () => ({
	default: { readFile: vi.fn(), mkdir: vi.fn() },
}));

vi.mock("../../../fetch-client-cli/config", () => ({
	cliConfig: { encryptionKey: "test-key" },
}));

vi.mock("../../../fetch-client-cli/commands/lookup", () => ({
	collectLeaves: vi.fn(),
	findFolderInCollection: vi.fn(),
	loadCollectionFromFile: vi.fn(),
	resolveCollectionContexts: vi.fn(),
	resolveEffectiveForRun: vi.fn(),
	resolveFolderContext: vi.fn(),
	resolveRequestsAcrossCollections: vi.fn(),
}));

vi.mock("../../../fetch-client-cli/commands/helper", () => ({
	resolveSettings: vi.fn(),
}));

vi.mock(
	"../../../fetch-client-core/utils/dataDrivenTestService/dataDrivenExport",
	() => ({
		exportDataDrivenCSV: vi.fn(),
		exportDataDrivenHtml: vi.fn(),
		exportDataDrivenJson: vi.fn(),
		exportDataDrivenNUnit: vi.fn(),
		exportDataDrivenXml: vi.fn(),
	}),
);

vi.mock(
	"../../../fetch-client-core/utils/dataDrivenTestService/dataDrivenParser",
	() => ({ parseDataFile: vi.fn() }),
);

vi.mock(
	"../../../fetch-client-core/utils/dataDrivenTestService/dataDrivenVariables",
	() => ({ validateVariables: vi.fn() }),
);
vi.mock(
	"../../../fetch-client-core/utils/dataDrivenTestService/dataDrivenRunner",
	() => ({ runDataDrivenTest: vi.fn() }),
);

vi.mock("../../../fetch-client-cli/utils/display", () => {
	const id = (s: string) => s;
	return {
		bold: id,
		dim: id,
		green: id,
		red: id,
		yellow: id,
		methodBadge: id,
		statusBadge: (s: number) => String(s),
		printSection: vi.fn(),
	};
});

vi.mock("../../../fetch-client-cli/utils/logger", () => ({
	writeConsoleLog: vi.fn(),
	wrtieConsleError: vi.fn(),
}));

vi.mock("../../../fetch-client-cli/utils/export/report", () => ({
	writeReportFile: vi.fn(),
}));

vi.mock("../../../fetch-client-core/utils/vscodeConfig", () => ({
	getTimeOutConfiguration: vi.fn(),
	getHeadersConfiguration: vi.fn(),
}));

const LEAF = {
	id: "r1",
	name: "Get user",
	url: "https://api.test/users",
	method: "GET",
	folderId: "",
};
const LEAF_2 = {
	id: "r2",
	name: "Create user",
	url: "https://api.test/users",
	method: "POST",
	folderId: "",
};
const REQUEST = {
	id: "r1",
	name: "Get user",
	url: "https://api.test/users",
	method: "GET",
};
const REQUEST_2 = {
	id: "r2",
	name: "Create user",
	url: "https://api.test/users",
	method: "POST",
};

const COLLECTION = { id: "c1", name: "Demo", variableId: "v1", data: [] };
const VARIABLE = { id: "v1", name: "env", data: [] };

const RUN_RESULT = {
	totalRows: 2,
	totalRequests: 2,
	passedRequests: 2,
	failedRequests: 0,
};

const BASE_OPTS: DataDrivenCliOptions = {
	col: true,
	name: "Demo",
	dataFile: "data.csv",
};

function ctx(leaves = [LEAF], requests = [REQUEST]) {
	return {
		collection: COLLECTION,
		requestMap: new Map(requests.map((r) => [r.id, r])),
		leaves,
		variable: VARIABLE,
	};
}

function run(overrides: Partial<DataDrivenCliOptions> = {}) {
	return runDataDrivenCli({ ...BASE_OPTS, ...overrides });
}

const logged = () =>
	vi.mocked(writeConsoleLog).mock.calls.map((c) => String(c[0]));

describe("runDataDrivenCli", () => {
	let processOn: ReturnType<typeof vi.spyOn>;
	let processOff: ReturnType<typeof vi.spyOn>;
	let exitSpy: ReturnType<typeof vi.spyOn>;

	beforeEach(() => {
		vi.clearAllMocks();

		// Make process.exit throw so the code stops, as the real exit would.
		exitSpy = vi.spyOn(process, "exit").mockImplementation(((code?: number) => {
			throw new Error(`exit:${code}`);
		}) as never);
		processOn = vi.spyOn(process, "on");
		processOff = vi.spyOn(process, "off");

		vi.mocked(resolveCollectionContexts).mockResolvedValue([ctx()] as never);
		vi.mocked(resolveFolderContext).mockResolvedValue({
			...ctx(),
			folder: { id: "f1" },
		} as never);
		vi.mocked(resolveRequestsAcrossCollections).mockResolvedValue({
			collection: COLLECTION,
			leaves: [LEAF],
			requestMap: new Map([["r1", REQUEST]]),
			missing: [],
		} as never);
		vi.mocked(resolveEffectiveForRun).mockResolvedValue({
			variable: VARIABLE,
		} as never);
		vi.mocked(findFolderInCollection).mockReturnValue({
			id: "f1",
			name: "Auth",
		} as never);
		vi.mocked(loadCollectionFromFile).mockResolvedValue({
			collection: COLLECTION,
			requests: [REQUEST],
			variable: VARIABLE,
		} as never);
		vi.mocked(collectLeaves).mockImplementation(
			(_node, _folderId, out: any[]) => {
				out.push(LEAF);
			},
		);

		vi.mocked(resolveSettings).mockReturnValue({} as never);
		vi.mocked(getTimeOutConfiguration).mockReturnValue(1000 as never);
		vi.mocked(getHeadersConfiguration).mockReturnValue("none" as never);

		vi.mocked(fs.readFile).mockResolvedValue("id,name\n1,a\n2,b" as never);
		vi.mocked(fs.mkdir).mockResolvedValue(undefined as never);

		vi.mocked(parseDataFile).mockReturnValue({
			rowCount: 2,
			columns: ["id"],
			rows: [{ id: "1" }, { id: "2" }],
			error: undefined,
		} as never);
		vi.mocked(validateVariables).mockReturnValue({
			valid: true,
			presentVars: ["id"],
			missingVars: [],
		} as never);
		vi.mocked(runDataDrivenTest).mockResolvedValue(RUN_RESULT as never);
		vi.mocked(writeReportFile).mockResolvedValue("/out/report.file");
	});

	afterEach(() => {
		exitSpy.mockRestore();
		processOn.mockRestore();
		processOff.mockRestore();
	});

	describe("target selection", () => {
		it("resolves --col by name and runs its requests", async () => {
			await run({ col: true, name: "Demo" });

			expect(resolveCollectionContexts).toHaveBeenCalledWith(
				expect.objectContaining({ all: false, name: "Demo" }),
			);
			expect(runDataDrivenTest).toHaveBeenCalled();
		});

		it("resolves --fol through resolveFolderContext", async () => {
			await run({ col: false, fol: true, name: "Auth" });

			expect(resolveFolderContext).toHaveBeenCalledWith(
				expect.objectContaining({ name: "Auth" }),
			);
		});

		it("resolves --req across collections and warns about requests not found", async () => {
			vi.mocked(resolveRequestsAcrossCollections).mockResolvedValue({
				collection: COLLECTION,
				leaves: [LEAF],
				requestMap: new Map([["r1", REQUEST]]),
				missing: ["ghost"],
			} as never);

			await run({ col: false, req: "Get user,ghost" });

			expect(resolveRequestsAcrossCollections).toHaveBeenCalledWith([
				"Get user",
				"ghost",
			]);
			expect(logged()).toEqual(
				expect.arrayContaining([
					expect.stringContaining("not found and were skipped: ghost"),
				]),
			);
		});

		it("loads the collection from --file, passing the variable file through", async () => {
			await run({ col: false, file: "collection.json", varFile: "vars.json" });

			expect(loadCollectionFromFile).toHaveBeenCalledWith(
				expect.objectContaining({
					file: "collection.json",
					varFile: "vars.json",
				}),
			);
			expect(runDataDrivenTest).toHaveBeenCalled();
		});

		it("exits when the --fol name is not found in a --file collection", async () => {
			vi.mocked(findFolderInCollection).mockReturnValue(undefined as never);

			await expect(
				run({
					col: false,
					file: "collection.json",
					fol: true,
					name: "Missing",
				}),
			).rejects.toThrow("exit:1");

			expect(wrtieConsleError).toHaveBeenCalledWith(
				"Folder not found in file.",
			);
		});

		it("exits when no target selector is given", async () => {
			await expect(
				run({ col: false, fol: false, req: undefined, file: undefined }),
			).rejects.toThrow("exit:1");

			expect(wrtieConsleError).toHaveBeenCalledWith(
				expect.stringContaining("requires --col"),
			);
		});

		it("exits when the collection is not found", async () => {
			vi.mocked(resolveCollectionContexts).mockResolvedValue([] as never);

			await expect(run()).rejects.toThrow("exit:1");

			expect(wrtieConsleError).toHaveBeenCalledWith(
				"Collection not found or is empty.",
			);
		});

		it("exits when the selected target has no requests", async () => {
			vi.mocked(resolveCollectionContexts).mockResolvedValue([
				ctx([], []),
			] as never);

			await expect(run()).rejects.toThrow("exit:1");

			expect(wrtieConsleError).toHaveBeenCalledWith(
				"No requests found for the given collection/folder.",
			);
		});
	});

	describe("--req filtering", () => {
		const TWO_LEAVES = () =>
			vi
				.mocked(resolveCollectionContexts)
				.mockResolvedValue([
					ctx([LEAF, LEAF_2], [REQUEST, REQUEST_2]),
				] as never);

		it("runs only the requests named in --req when a collection is selected", async () => {
			TWO_LEAVES();

			await run({ col: true, req: "Create user" });

			const [selected] = vi.mocked(runDataDrivenTest).mock.calls[0];
			expect(selected.map((r: any) => r.id)).toEqual(["r2"]);
		});

		it("matches --req entries by id as well as name, ignoring case", async () => {
			TWO_LEAVES();

			await run({ col: true, req: "R1" });

			const [selected] = vi.mocked(runDataDrivenTest).mock.calls[0];
			expect(selected.map((r: any) => r.id)).toEqual(["r1"]);
		});

		it("warns about --req entries that match nothing in the selection", async () => {
			TWO_LEAVES();

			await run({ col: true, req: "Create user,nope" });

			expect(logged()).toEqual(
				expect.arrayContaining([
					expect.stringContaining("not found and were skipped: nope"),
				]),
			);
		});

		it("exits when --req removes every request", async () => {
			TWO_LEAVES();

			await expect(run({ col: true, req: "nope" })).rejects.toThrow("exit:1");

			expect(wrtieConsleError).toHaveBeenCalledWith(
				"No requests left to run after applying --req.",
			);
		});
	});

	describe("data file", () => {
		it("exits when the data file cannot be read", async () => {
			vi.mocked(fs.readFile).mockRejectedValue(new Error("ENOENT"));

			await expect(run({ dataFile: "missing.csv" })).rejects.toThrow("exit:1");

			expect(wrtieConsleError).toHaveBeenCalledWith(
				"Data file not found: missing.csv",
			);
		});

		it("exits when the data file fails to parse", async () => {
			vi.mocked(parseDataFile).mockReturnValue({
				error: "unexpected quote",
			} as never);

			await expect(run()).rejects.toThrow("exit:1");

			expect(wrtieConsleError).toHaveBeenCalledWith(
				"Failed to parse data file: unexpected quote",
			);
		});

		it("detects JSON from a .json extension", async () => {
			await run({ dataFile: "rows.JSON" });

			expect(parseDataFile).toHaveBeenCalledWith(
				expect.any(String),
				"json",
				",",
			);
		});

		it("defaults to CSV for other extensions", async () => {
			await run({ dataFile: "rows.txt" });

			expect(parseDataFile).toHaveBeenCalledWith(
				expect.any(String),
				"csv",
				",",
			);
		});

		it("lets --format override the extension", async () => {
			await run({ dataFile: "rows.csv", format: "JSON" });

			expect(parseDataFile).toHaveBeenCalledWith(
				expect.any(String),
				"json",
				",",
			);
		});

		it("exits on an unsupported --format", async () => {
			await expect(run({ format: "xlsx" })).rejects.toThrow("exit:1");

			expect(wrtieConsleError).toHaveBeenCalledWith(
				"Invalid --dd-format 'xlsx'. Use 'csv' or 'json'.",
			);
		});

		it.each([
			["tab", "\t"],
			["\\t", "\t"],
			["semicolon", ";"],
			[";", ";"],
			["comma", ","],
		])("maps the separator alias '%s' to %j", async (alias, expected) => {
			await run({ separator: alias });

			expect(parseDataFile).toHaveBeenCalledWith(
				expect.any(String),
				"csv",
				expected,
			);
		});

		it("exits on an unknown --separator", async () => {
			await expect(run({ separator: "pipe" })).rejects.toThrow("exit:1");

			expect(wrtieConsleError).toHaveBeenCalledWith(
				"Invalid --dd-separator 'pipe'. Use ',', ';', or 'tab'.",
			);
		});
	});

	describe("variable validation", () => {
		it("reports that all variables are present when validation passes", async () => {
			await run();

			expect(logged()).toEqual(
				expect.arrayContaining([
					expect.stringContaining("All variables present in data file (id)"),
				]),
			);
		});

		it("reports missing columns but still runs the test", async () => {
			vi.mocked(validateVariables).mockReturnValue({
				valid: false,
				presentVars: [],
				missingVars: ["token"],
			} as never);

			await run();

			expect(logged()).toEqual(
				expect.arrayContaining([
					expect.stringContaining("Missing columns in data file: token"),
				]),
			);
			expect(runDataDrivenTest).toHaveBeenCalled();
		});

		it("stops after validation when --validate-only is set", async () => {
			await run({ validateOnly: true });

			expect(runDataDrivenTest).not.toHaveBeenCalled();
		});
	});

	describe("running the test", () => {
		it("passes the file format, separator, row cap and failure mode in the config", async () => {
			await run({ dataFile: "rows.json", stopOnFailure: true });

			const config = vi.mocked(runDataDrivenTest).mock.calls[0][6];
			expect(config).toEqual({
				fileFormat: "json",
				csvSeparator: ",",
				maxRows: 100,
				stopOnRowFailure: true,
				selectedRequestIds: ["r1"],
			});
		});

		it("passes the timeout and headers configuration to the runner", async () => {
			await run();

			expect(vi.mocked(runDataDrivenTest).mock.calls[0][7]).toEqual({
				timeOut: 1000,
				headersCase: "none",
			});
		});

		it("passes the variable and the folder settings to the runner", async () => {
			vi.mocked(resolveSettings).mockReturnValue({ timeout: 5 } as never);

			await run();

			expect(resolveSettings).toHaveBeenCalledWith(COLLECTION, "");
			const args = vi.mocked(runDataDrivenTest).mock.calls[0];
			expect(args[4]).toEqual(VARIABLE);
			expect(args[5]).toEqual({ timeout: 5 });
		});

		it("prints a summary with the run totals", async () => {
			vi.mocked(runDataDrivenTest).mockResolvedValue({
				totalRows: 3,
				totalRequests: 6,
				passedRequests: 5,
				failedRequests: 1,
			} as never);

			await run();

			expect(logged()).toContain("Rows: 3  Requests: 6  Passed: 5  Failed: 1");
		});

		it("removes its SIGINT listener when the run finishes", async () => {
			await run();

			const sigintListener = processOn.mock.calls.find(
				(c) => c[0] === "SIGINT",
			)?.[1];
			expect(processOff).toHaveBeenCalledWith("SIGINT", sigintListener);
		});

		it("marks the summary as cancelled after the first Ctrl+C", async () => {
			vi.mocked(runDataDrivenTest).mockImplementation(
				async (...args: any[]) => {
					const cancelRef = args[8];
					const sigint = processOn.mock.calls.find(
						(c) => c[0] === "SIGINT",
					)![1] as () => void;
					sigint();
					expect(cancelRef.cancelled).toBe(true);
					return RUN_RESULT as never;
				},
			);

			await run();

			expect(printSection).toHaveBeenCalledWith("Summary");
			expect(logged().some((l) => l.includes("(cancelled)"))).toBe(true);
		});
	});

	describe("export", () => {
		it("writes no report when no export format is given", async () => {
			await run();

			expect(writeReportFile).not.toHaveBeenCalled();
		});

		it("exports JSON through exportDataDrivenJson and writes it with the dd scope", async () => {
			vi.mocked(exportDataDrivenJson).mockReturnValue("{json}");

			await run({ exportFormat: "json", exportPath: "/custom" });

			expect(exportDataDrivenJson).toHaveBeenCalledWith(
				RUN_RESULT,
				expect.objectContaining({ fileFormat: "csv" }),
				"Demo",
			);
			expect(writeReportFile).toHaveBeenCalledWith(
				"{json}",
				"json",
				{ scope: "dd", name: "Demo", format: "json" },
				"/custom",
			);
		});

		it("exports CSV through exportDataDrivenCSV", async () => {
			vi.mocked(exportDataDrivenCSV).mockReturnValue("a,b");

			await run({ exportFormat: "csv" });

			expect(exportDataDrivenCSV).toHaveBeenCalledWith(RUN_RESULT);
			expect(writeReportFile).toHaveBeenCalledWith(
				"a,b",
				"csv",
				expect.anything(),
				undefined,
			);
		});

		it("exports HTML through exportDataDrivenHtml", async () => {
			vi.mocked(exportDataDrivenHtml).mockReturnValue("<html>");

			await run({ exportFormat: "html" });

			expect(exportDataDrivenHtml).toHaveBeenCalledWith(
				RUN_RESULT,
				expect.anything(),
				"Demo",
			);
		});

		it("exports XML through exportDataDrivenXml", async () => {
			vi.mocked(exportDataDrivenXml).mockReturnValue("<xml/>");

			await run({ exportFormat: "xml" });

			expect(exportDataDrivenXml).toHaveBeenCalledWith(
				RUN_RESULT,
				expect.anything(),
				"Demo",
			);
		});

		it("exports NUnit through exportDataDrivenNUnit", async () => {
			vi.mocked(exportDataDrivenNUnit).mockReturnValue("<nunit/>");

			await run({ exportFormat: "nunit" });

			expect(exportDataDrivenNUnit).toHaveBeenCalledWith(RUN_RESULT, "Demo");
			expect(writeReportFile).toHaveBeenCalledWith(
				"<nunit/>",
				"xml",
				{ scope: "dd", name: "Demo", format: "nunit" },
				undefined,
			);
		});

		it("logs the path of the exported report", async () => {
			vi.mocked(exportDataDrivenCSV).mockReturnValue("");

			await run({ exportFormat: "csv" });

			expect(logged()).toContain("Report exported to: /out/report.file");
		});
	});
});
