import { describe, it, expect, vi, beforeEach } from "vitest";
import {
	executeCollection,
	executeFolder,
	executeRequest,
	executeSingleRequest,
	resolveSettings,
} from "../../../fetch-client-cli/commands/helper";
import { executeTests } from "../../../fetch-client-core/helpers/tests.helper";
import {
	apiFetch,
	updateVariables,
} from "../../../fetch-client-core/utils/fetchUtil";
import { findParentSettings } from "../../../fetch-client-core/helpers/settings.helper";
import { PreFetchRunner } from "../../../fetch-client-core/utils/preFetchService/preFetchRunner";
import { Var_Repository_FindByIdSync } from "../../../fetch-client-core/db/variableDB.repository";
import {
	printRunResult,
	printRunSummary,
	printSection,
} from "../../../fetch-client-cli/utils/display";
import { writeConsoleLog } from "../../../fetch-client-cli/utils/logger";
import { writeExportReport } from "../../../fetch-client-cli/utils/export/report";

vi.mock("../../../fetch-client-cli/config", () => ({
	cliConfig: { encryptionKey: "test-key" },
}));
vi.mock("../../../fetch-client-core/helpers/tests.helper", () => ({
	executeTests: vi.fn(),
}));
vi.mock("../../../fetch-client-core/utils/fetchUtil", () => ({
	apiFetch: vi.fn(),
	updateVariables: vi.fn(),
}));
vi.mock("../../../fetch-client-core/helpers/settings.helper", () => ({
	findParentSettings: vi.fn(),
}));
// Plain functions, not vi.fn: DEFAULT_FETCH_CONFIG is read at import time.
vi.mock("../../../fetch-client-core/utils/vscodeConfig", () => ({
	getTimeOutConfiguration: () => 1000,
	getHeadersConfiguration: () => "none",
}));
vi.mock(
	"../../../fetch-client-core/utils/preFetchService/preFetchRunner",
	() => ({ PreFetchRunner: vi.fn() }),
);
vi.mock("../../../fetch-client-core/db/variableDB.repository", () => ({
	Var_Repository_FindByIdSync: vi.fn(),
}));
vi.mock("../../../fetch-client-cli/utils/display", () => ({
	printSection: vi.fn(),
	printRunResult: vi.fn(),
	printRunSummary: vi.fn(),
}));
vi.mock("../../../fetch-client-cli/utils/logger", () => ({
	writeConsoleLog: vi.fn(),
}));
vi.mock("../../../fetch-client-cli/utils/export/report", () => ({
	writeExportReport: vi.fn(),
}));

const REQUEST = {
	id: "r1",
	name: "Get user",
	url: "https://api.test/users",
	method: "GET",
} as any;

const SETTINGS = {} as any;
const VARS = [{ key: "old", value: "1" }] as any;

const COLLECTION = { name: "Demo", settings: SETTINGS } as any;

const RAW_OK = {
	response: {
		duration: 12,
		isError: false,
		responseData: '{"ok":true}',
		responseType: { format: "json", isBinaryFile: false },
		size: 11,
		status: 200,
		statusText: "OK",
	},
	headers: {},
	cookies: [],
};

const logged = () =>
	vi.mocked(writeConsoleLog).mock.calls.map((c) => String(c[0]));

/** Calls executeRequest with defaults that can be overridden per test. */
function execute(
	over: {
		request?: any;
		vars?: any;
		settings?: any;
		varId?: string;
		parent?: string;
		key?: string;
		provider?: any;
	} = {},
) {
	return executeRequest(
		over.request ?? REQUEST,
		over.vars ?? VARS,
		over.settings ?? SETTINGS,
		over.varId,
		over.parent ?? "Demo",
		over.key,
		over.provider,
	);
}

describe("helper", () => {
	let runner: any;

	beforeEach(() => {
		vi.clearAllMocks();

		runner = {
			RunPreRequests: vi.fn().mockResolvedValue(undefined),
			preFetchResponses: [],
			allow: true,
			message: "",
		};
		vi.mocked(PreFetchRunner).mockImplementation(function () {
			return runner;
		} as never);

		vi.mocked(apiFetch).mockResolvedValue(RAW_OK as never);
		vi.mocked(updateVariables).mockImplementation(
			async (request: any) => request,
		);
		vi.mocked(executeTests).mockReturnValue([]);
		vi.mocked(findParentSettings).mockReturnValue(undefined);
		vi.mocked(Var_Repository_FindByIdSync).mockResolvedValue(
			undefined as never,
		);
		vi.mocked(writeExportReport).mockResolvedValue("/out/report.csv");
	});

	describe("executeRequest", () => {
		describe("response mapping", () => {
			it("maps the response into a run result", async () => {
				const result = await execute();

				expect(result).toMatchObject({
					id: "r1",
					name: "Get user",
					method: "GET",
					url: "https://api.test/users",
					parent: "Demo",
					status: 200,
					statusText: "OK",
					duration: 12,
					size: 11,
					isError: false,
					responseData: '{"ok":true}',
					testResults: [],
					preFetchResponses: undefined,
				});
			});

			it("passes the request, variables, settings and fetch config to apiFetch", async () => {
				await execute();

				expect(apiFetch).toHaveBeenCalledWith(REQUEST, VARS, SETTINGS, null, {
					timeOut: 1000,
					headersCase: "none",
				});
			});

			it("uses the URL as the name when the request has none", async () => {
				const result = await execute({
					request: { ...REQUEST, name: "" },
				});

				expect(result.name).toBe("https://api.test/users");
			});

			it("returns an empty body for binary responses", async () => {
				vi.mocked(apiFetch).mockResolvedValue({
					...RAW_OK,
					response: {
						...RAW_OK.response,
						responseData: "\u0000\u0001",
						responseType: { format: "binary", isBinaryFile: true },
					},
				} as never);

				const result = await execute();

				expect(result.responseData).toBe("");
			});

			it("uses the error text as the body when the response is an error", async () => {
				vi.mocked(apiFetch).mockResolvedValue({
					...RAW_OK,
					response: {
						...RAW_OK.response,
						isError: true,
						responseData: "boom",
						status: 500,
					},
				} as never);

				const result = await execute();

				expect(result.responseData).toBe("boom");
				expect(result.isError).toBe(true);
			});

			it("stringifies object response bodies", async () => {
				vi.mocked(apiFetch).mockResolvedValue({
					...RAW_OK,
					response: { ...RAW_OK.response, responseData: { a: 1 } },
				} as never);

				const result = await execute();

				expect(result.responseData).toBe('{"a":1}');
			});

			it("parses a string size into a number", async () => {
				vi.mocked(apiFetch).mockResolvedValue({
					...RAW_OK,
					response: { ...RAW_OK.response, size: "2048" },
				} as never);

				const result = await execute();

				expect(result.size).toBe(2048);
			});

			it("falls back to 0 when the string size is not numeric", async () => {
				vi.mocked(apiFetch).mockResolvedValue({
					...RAW_OK,
					response: { ...RAW_OK.response, size: "n/a" },
				} as never);

				const result = await execute();

				expect(result.size).toBe(0);
			});
		});

		describe("tests and variable substitution", () => {
			it("runs the request tests against the response and returns their results", async () => {
				const tests = [{ name: "status is 200" }] as any;
				vi.mocked(executeTests).mockReturnValue([
					{ test: "status is 200", result: true },
				] as any);

				const result = await execute({
					request: { ...REQUEST, tests },
				});

				expect(executeTests).toHaveBeenCalledWith(
					tests,
					expect.objectContaining({ id: "r1" }),
					VARS,
				);
				expect(result.testResults).toEqual([
					{ test: "status is 200", result: true },
				]);
			});

			it("skips the test runner when the request has no tests", async () => {
				await execute();

				expect(executeTests).not.toHaveBeenCalled();
			});

			it("returns the request after variable substitution", async () => {
				vi.mocked(updateVariables).mockResolvedValue({
					...REQUEST,
					url: "https://resolved.test/users",
				} as never);

				const result = await execute();

				expect(updateVariables).toHaveBeenCalledWith(REQUEST, VARS);
				expect(result.url).toBe("https://resolved.test/users");
			});
		});

		describe("collection pre-fetch", () => {
			const withCollectionPreFetch = {
				preFetch: { requests: [{ reqId: "login" }] },
			} as any;

			it("runs the collection pre-fetch as a parent-level run", async () => {
				await execute({ settings: withCollectionPreFetch });

				expect(runner.RunPreRequests).toHaveBeenCalledWith(
					withCollectionPreFetch.preFetch,
					0,
					"Get user",
					true,
				);
			});

			it("returns a failed result and skips the request when the pre-fetch blocks it", async () => {
				runner.allow = false;
				runner.message = "login rejected";
				runner.preFetchResponses = [
					{ reqId: "login", name: "login", resStatus: 401 },
				];

				const result = await execute({ settings: withCollectionPreFetch });

				expect(apiFetch).not.toHaveBeenCalled();
				expect(result).toMatchObject({
					status: 0,
					statusText: "Pre-Request Failed",
					duration: 0,
					isError: true,
					responseData: "login rejected",
					testResults: [],
				});
				expect(result.preFetchResponses).toHaveLength(1);
			});
		});

		describe("request pre-fetch", () => {
			it("runs the request pre-fetch when its first entry has a reqId", async () => {
				const preFetch = { requests: [{ reqId: "p1" }] } as any;

				await execute({ request: { ...REQUEST, preFetch } });

				expect(runner.RunPreRequests).toHaveBeenCalledWith(
					preFetch,
					0,
					"Get user",
					false,
				);
			});

			it("skips the request pre-fetch when its first entry has no reqId", async () => {
				const request = {
					...REQUEST,
					preFetch: { requests: [{ reqId: "" }] },
				};

				await execute({ request });

				expect(runner.RunPreRequests).not.toHaveBeenCalled();
			});
		});

		describe("variable reload after pre-fetch", () => {
			const withPreFetch = {
				preFetch: { requests: [{ reqId: "login" }] },
			} as any;

			it("uses variables from the provider when a pre-fetch ran", async () => {
				const provider = {
					getVariable: vi.fn(() => ({ data: [{ key: "fresh" }] })),
				} as any;

				await execute({ settings: withPreFetch, provider });

				expect(apiFetch).toHaveBeenCalledWith(
					REQUEST,
					[{ key: "fresh" }],
					withPreFetch,
					null,
					expect.anything(),
				);
			});

			it("reloads variables from the database when the provider has none", async () => {
				vi.mocked(Var_Repository_FindByIdSync).mockResolvedValue({
					data: [{ key: "db" }],
				} as never);

				await execute({
					settings: withPreFetch,
					varId: "v1",
					key: "k1",
				});

				expect(Var_Repository_FindByIdSync).toHaveBeenCalledWith("v1", "k1");
				expect(apiFetch).toHaveBeenCalledWith(
					REQUEST,
					[{ key: "db" }],
					withPreFetch,
					null,
					expect.anything(),
				);
			});

			it("keeps the original variables when the reload finds nothing", async () => {
				await execute({
					settings: withPreFetch,
					varId: "v1",
				});

				expect(apiFetch).toHaveBeenCalledWith(
					REQUEST,
					VARS,
					withPreFetch,
					null,
					expect.anything(),
				);
			});

			it("does not reload variables when no pre-fetch ran", async () => {
				const provider = { getVariable: vi.fn() } as any;

				await execute({ varId: "v1", provider });

				expect(provider.getVariable).not.toHaveBeenCalled();
				expect(Var_Repository_FindByIdSync).not.toHaveBeenCalled();
			});
		});
	});

	describe("resolveSettings", () => {
		it("returns the collection settings when no folder is given", () => {
			expect(resolveSettings(COLLECTION, "")).toBe(SETTINGS);
			expect(findParentSettings).not.toHaveBeenCalled();
		});

		it("returns the nearest folder settings when a folder is given", () => {
			const folderSettings = { folder: true } as any;
			vi.mocked(findParentSettings).mockReturnValue(folderSettings);

			expect(resolveSettings(COLLECTION, "f1")).toBe(folderSettings);
			expect(findParentSettings).toHaveBeenCalledWith(COLLECTION, "f1");
		});

		it("falls back to collection settings when the folder has no settings", () => {
			vi.mocked(findParentSettings).mockReturnValue(undefined);

			expect(resolveSettings(COLLECTION, "f1")).toBe(SETTINGS);
		});
	});

	describe("executeSingleRequest", () => {
		const context = (request = REQUEST) =>
			({
				request,
				collection: COLLECTION,
				folderId: "",
				variable: { data: VARS },
				effectiveVarId: "env-1",
			}) as any;

		it("prints the section, result and summary", async () => {
			await executeSingleRequest(context(), {}, {} as any);

			expect(printSection).toHaveBeenCalledWith("Running: Get user");
			expect(printRunResult).toHaveBeenCalledWith(
				expect.objectContaining({ id: "r1", status: 200 }),
			);
			expect(printRunSummary).toHaveBeenCalledWith([
				expect.objectContaining({ id: "r1" }),
			]);
		});

		it("uses the URL in the section title when the request has no name", async () => {
			await executeSingleRequest(
				context({ ...REQUEST, name: "" }),
				{},
				{} as any,
			);

			expect(printSection).toHaveBeenCalledWith(
				"Running: https://api.test/users",
			);
		});

		it("writes no report when no export format is given", async () => {
			await executeSingleRequest(context(), {}, {} as any);

			expect(writeExportReport).not.toHaveBeenCalled();
		});

		it("exports the single result with the request scope and logs the path", async () => {
			await executeSingleRequest(
				context(),
				{ exportFormat: "csv", exportPath: "/out" },
				{} as any,
			);

			expect(writeExportReport).toHaveBeenCalledWith(
				[expect.objectContaining({ id: "r1" })],
				"csv",
				{ scope: "request", name: "Get user" },
				"/out",
			);
			expect(logged()).toContain("Report exported to: /out/report.csv");
		});
	});

	describe("executeCollection", () => {
		const LEAF = { id: "r1", folderId: "" } as any;
		const LEAF_2 = { id: "r2", folderId: "" } as any;
		const REQUEST_2 = {
			id: "r2",
			name: "Create user",
			url: "https://api.test/users",
			method: "POST",
		} as any;

		const context = (leaves: any[], requests: any[]) =>
			({
				collection: COLLECTION,
				leaves,
				requestMap: new Map(requests.map((r) => [r.id, r])),
				variable: { data: VARS },
				effectiveVarId: "env-1",
			}) as any;

		it("runs every leaf and summarises all results together", async () => {
			await executeCollection(
				[context([LEAF, LEAF_2], [REQUEST, REQUEST_2])],
				{},
				{} as any,
			);

			expect(apiFetch).toHaveBeenCalledTimes(2);
			expect(printRunSummary).toHaveBeenCalledWith([
				expect.objectContaining({ id: "r1" }),
				expect.objectContaining({ id: "r2" }),
			]);
		});

		it("skips empty collections with a message", async () => {
			await executeCollection([context([], [])], {}, {} as any);

			expect(logged()).toContain("Collection 'Demo' is empty, skipping.");
			expect(apiFetch).not.toHaveBeenCalled();
		});

		it("skips leaves whose request is missing from the request map", async () => {
			const ghost = { id: "ghost", folderId: "" } as any;

			await executeCollection(
				[context([ghost, LEAF], [REQUEST])],
				{},
				{} as any,
			);

			expect(apiFetch).toHaveBeenCalledTimes(1);
			expect(printRunResult).toHaveBeenCalledTimes(1);
		});

		it("exports under the collection name", async () => {
			await executeCollection(
				[context([LEAF], [REQUEST])],
				{ exportFormat: "json", exportPath: "/x" },
				{} as any,
			);

			expect(writeExportReport).toHaveBeenCalledWith(
				[expect.objectContaining({ id: "r1" })],
				"json",
				{ scope: "collection", name: "Demo" },
				"/x",
			);
		});

		it("exports under All-Collections when --all is set", async () => {
			await executeCollection(
				[context([LEAF], [REQUEST])],
				{ all: true, exportFormat: "csv" },
				{} as any,
			);

			expect(writeExportReport).toHaveBeenCalledWith(
				expect.any(Array),
				"csv",
				{ scope: "collection", name: "All-Collections" },
				undefined,
			);
		});

		it("logs that nothing was exported when no request ran", async () => {
			await executeCollection(
				[context([LEAF], [])],
				{ exportFormat: "csv" },
				{} as any,
			);

			expect(logged()).toContain("Nothing to export - no requests were run.");
			expect(writeExportReport).not.toHaveBeenCalled();
		});

		it("writes no report when no export format is given", async () => {
			await executeCollection([context([LEAF], [REQUEST])], {}, {} as any);

			expect(writeExportReport).not.toHaveBeenCalled();
		});
	});

	describe("executeFolder", () => {
		const LEAF = { id: "r1", folderId: "f1" } as any;
		const FOLDER_CONTEXT = (leaves: any[], requests: any[]) =>
			({
				folder: { id: "f1", name: "Auth" },
				collection: COLLECTION,
				leaves,
				requestMap: new Map(requests.map((r) => [r.id, r])),
				variable: { data: VARS },
				effectiveVarId: "env-1",
			}) as any;

		it("logs that the folder is empty and runs nothing", async () => {
			await executeFolder(FOLDER_CONTEXT([], []), {}, {} as any);

			expect(logged()).toContain("Folder 'Auth' is empty.");
			expect(apiFetch).not.toHaveBeenCalled();
		});

		it("uses the folder name as the parent of each result", async () => {
			await executeFolder(FOLDER_CONTEXT([LEAF], [REQUEST]), {}, {} as any);

			expect(printRunResult).toHaveBeenCalledWith(
				expect.objectContaining({ parent: "Auth" }),
			);
		});

		it("exports under the folder scope and name", async () => {
			await executeFolder(
				FOLDER_CONTEXT([LEAF], [REQUEST]),
				{ exportFormat: "json" },
				{} as any,
			);

			expect(writeExportReport).toHaveBeenCalledWith(
				[expect.objectContaining({ id: "r1" })],
				"json",
				{ scope: "folder", name: "Auth" },
				undefined,
			);
		});

		it("logs that nothing was exported when no request ran", async () => {
			await executeFolder(
				FOLDER_CONTEXT([LEAF], []),
				{ exportFormat: "json" },
				{} as any,
			);

			expect(logged()).toContain("Nothing to export - no requests were run.");
			expect(writeExportReport).not.toHaveBeenCalled();
		});
	});
});
