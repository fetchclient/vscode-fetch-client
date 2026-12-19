import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import {
	perfCollection,
	perfFolder,
	perfRequest,
	perfCollectionFromFile,
	perfFolderFromFile,
	perfRequestFromFile,
} from "../../../fetch-client-cli/commands/perf";
import { CliPreFetchContextProvider } from "../../../fetch-client-core/utils/preFetchService/cliPreFetchContextProvider";
import { DbPreFetchContextProvider } from "../../../fetch-client-core/utils/preFetchService/dbPreFetchContextProvider";
import {
	collectLeaves,
	findFolderInCollection,
	findRequestFolderId,
	loadCollectionFromFile,
	resolveCollectionContexts,
	resolveFolderContext,
	resolveRequestContext,
} from "../../../fetch-client-cli/commands/lookup";
import { isSupportedPerfExportFormat } from "../../../fetch-client-cli/types/export.types";
import { buildPerfConfig } from "../../../fetch-client-cli/utils/performance/perfConfig";
import { printPerfConfigSummary } from "../../../fetch-client-cli/utils/display";
import { runPerfEngine } from "../../../fetch-client-cli/utils/performance/perfRunner";
import {
	writeConsoleLog,
	wrtieConsleError,
} from "../../../fetch-client-cli/utils/logger";

vi.mock(
	"../../../fetch-client-core/utils/preFetchService/cliPreFetchContextProvider",
	() => ({ CliPreFetchContextProvider: vi.fn() }),
);
vi.mock(
	"../../../fetch-client-core/utils/preFetchService/dbPreFetchContextProvider",
	() => ({ DbPreFetchContextProvider: vi.fn() }),
);
vi.mock("../../../fetch-client-cli/commands/lookup", () => ({
	collectLeaves: vi.fn(),
	findFolderInCollection: vi.fn(),
	findRequestFolderId: vi.fn(),
	loadCollectionFromFile: vi.fn(),
	resolveCollectionContexts: vi.fn(),
	resolveFolderContext: vi.fn(),
	resolveRequestContext: vi.fn(),
}));
vi.mock("../../../fetch-client-cli/types/export.types", () => ({
	isSupportedPerfExportFormat: vi.fn(),
}));
vi.mock("../../../fetch-client-cli/utils/performance/perfConfig", () => ({
	buildPerfConfig: vi.fn(),
}));
vi.mock("../../../fetch-client-cli/utils/display", () => ({
	printPerfConfigSummary: vi.fn(),
}));
vi.mock("../../../fetch-client-cli/utils/performance/perfRunner", () => ({
	runPerfEngine: vi.fn(),
}));
vi.mock("../../../fetch-client-cli/utils/logger", () => ({
	writeConsoleLog: vi.fn(),
	wrtieConsleError: vi.fn(),
}));

// --- Fixtures ----------------------------------------------------------------

const COLLECTION = { id: "c1", name: "Users API", variableId: "" } as any;
const VARIABLE = { id: "v1", name: "dev", data: [] } as any;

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

const FOLDER = { id: "f1", name: "Auth", data: [] } as any;

const CONFIG = {
	scope: "collection",
	loadModel: "fixed",
	targetVUs: 2,
	iterations: 3,
	testDurationSec: 30,
	rampUpDurationSec: 20,
	rampSteps: 2,
	thinkTimeMs: 0,
} as any;

const DB_INSTANCE = { kind: "db" };
const CLI_INSTANCE = { kind: "cli" };

/** Makes process.exit throw so execution stops, as the real exit would. */
function exitThrows() {
	return vi.spyOn(process, "exit").mockImplementation(((code?: number) => {
		throw new Error(`exit:${code}`);
	}) as never);
}

const logged = () =>
	vi.mocked(writeConsoleLog).mock.calls.map((c) => String(c[0]));

describe("perf", () => {
	let exitSpy: ReturnType<typeof vi.spyOn>;

	beforeEach(() => {
		vi.clearAllMocks();
		exitSpy = exitThrows();

		vi.mocked(isSupportedPerfExportFormat).mockImplementation((f: string) =>
			["csv", "json", "html", "xml"].includes(f),
		);
		vi.mocked(buildPerfConfig).mockReturnValue({
			config: CONFIG,
			userProvided: {},
			warnings: [],
		} as never);
		vi.mocked(runPerfEngine).mockResolvedValue(undefined);

		vi.mocked(DbPreFetchContextProvider).mockImplementation(function () {
			return DB_INSTANCE;
		} as never);
		vi.mocked(CliPreFetchContextProvider).mockImplementation(function () {
			return CLI_INSTANCE;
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
			folder: FOLDER,
			collection: COLLECTION,
			leaves: [LEAF_2],
			requestMap: new Map([[REQUEST_2.id, REQUEST_2]]),
			variable: VARIABLE,
			effectiveVarId: "env-1",
		} as never);
		vi.mocked(resolveRequestContext).mockResolvedValue({
			request: REQUEST,
			collection: COLLECTION,
			folderId: "",
			variable: VARIABLE,
			effectiveVarId: "env-1",
		} as never);

		vi.mocked(loadCollectionFromFile).mockResolvedValue({
			collection: COLLECTION,
			requests: [REQUEST, REQUEST_2],
			variable: VARIABLE,
		} as never);
		vi.mocked(collectLeaves).mockImplementation(
			(_node, _folderId, out: any[]) => {
				out.push(LEAF, LEAF_2);
			},
		);
		vi.mocked(findFolderInCollection).mockReturnValue(FOLDER as never);
		vi.mocked(findRequestFolderId).mockReturnValue("f1");
	});

	afterEach(() => {
		exitSpy.mockRestore();
	});

	// --- Export format validation ---------------------------------------------

	describe("export format validation", () => {
		it("runs without an export when no format is given", async () => {
			await perfCollection({ name: "Users API" });

			expect(isSupportedPerfExportFormat).not.toHaveBeenCalled();
			expect(runPerfEngine).toHaveBeenCalledWith(
				expect.anything(),
				expect.anything(),
				expect.anything(),
				expect.anything(),
				expect.anything(),
				expect.anything(),
				expect.anything(),
				expect.anything(),
				{ exportFormat: undefined, exportPath: undefined },
			);
		});

		it("passes a supported format through to the engine", async () => {
			await perfCollection({ name: "Users API", exportFormat: "json" });

			expect(runPerfEngine).toHaveBeenCalledWith(
				expect.anything(),
				expect.anything(),
				expect.anything(),
				expect.anything(),
				expect.anything(),
				expect.anything(),
				expect.anything(),
				expect.anything(),
				expect.objectContaining({ exportFormat: "json" }),
			);
		});

		it("exits on an unsupported format before resolving anything", async () => {
			await expect(
				perfCollection({ name: "Users API", exportFormat: "pdf" }),
			).rejects.toThrow("exit:1");

			expect(wrtieConsleError).toHaveBeenCalledWith(
				expect.stringContaining("Invalid --export format 'pdf' for perf tests"),
			);
			expect(resolveCollectionContexts).not.toHaveBeenCalled();
			expect(runPerfEngine).not.toHaveBeenCalled();
		});
	});

	// --- DB-backed: collection ------------------------------------------------

	describe("perfCollection", () => {
		it("exits when neither name nor id is given", async () => {
			await expect(perfCollection({})).rejects.toThrow("exit:1");

			expect(resolveCollectionContexts).not.toHaveBeenCalled();
		});

		it("exits when the collection resolves to no contexts", async () => {
			vi.mocked(resolveCollectionContexts).mockResolvedValue([] as never);

			await expect(perfCollection({ name: "Users API" })).rejects.toThrow(
				"exit:1",
			);

			expect(wrtieConsleError).toHaveBeenCalledWith(
				"Collection 'Users API' has no requests to test.",
			);
		});

		it("resolves the collection with the full options", async () => {
			const opts = { name: "Users API", varName: "dev" };

			await perfCollection(opts);

			expect(resolveCollectionContexts).toHaveBeenCalledWith(opts);
		});

		it("builds the config with the collection scope", async () => {
			const opts = { name: "Users API", vus: "2" };

			await perfCollection(opts);

			expect(buildPerfConfig).toHaveBeenCalledWith("collection", opts);
		});

		it("prints the config summary labelled as a collection", async () => {
			await perfCollection({ name: "Users API" });

			expect(printPerfConfigSummary).toHaveBeenCalledWith(
				"Users API",
				"Collection",
				CONFIG,
				{},
				[],
			);
		});

		it("estimates total calls as leaves x VUs x iterations for the fixed model", async () => {
			await perfCollection({ name: "Users API" });

			// 2 leaves x 2 VUs x 3 iterations
			expect(logged()).toContain(
				"Requests  : 2 in scope | Est. total calls: 12",
			);
		});

		it("estimates per wave for open-ended load models", async () => {
			vi.mocked(buildPerfConfig).mockReturnValue({
				config: { ...CONFIG, loadModel: "duration" },
				userProvided: {},
				warnings: [],
			} as never);

			await perfCollection({ name: "Users API" });

			expect(logged()).toContain(
				"Requests  : 2 in scope | Est. total calls: ~4 per wave (open-ended, stops by time/duration)",
			);
		});

		it("runs the engine with the resolved context and the DB provider", async () => {
			await perfCollection({ name: "Users API" });

			const args = vi.mocked(runPerfEngine).mock.calls[0];
			expect(args[0]).toBe("Users API");
			expect(args[1]).toEqual([LEAF, LEAF_2]);
			expect(args[3]).toBe(COLLECTION);
			expect(args[4]).toBe(VARIABLE);
			expect(args[5]).toBe("env-1");
			expect(args[6]).toBe(DB_INSTANCE);
			expect(args[7]).toBe(CONFIG);
		});

		it("forwards the export path to the engine", async () => {
			await perfCollection({
				name: "Users API",
				exportFormat: "csv",
				exportPath: "/out",
			});

			expect(runPerfEngine).toHaveBeenCalledWith(
				expect.anything(),
				expect.anything(),
				expect.anything(),
				expect.anything(),
				expect.anything(),
				expect.anything(),
				expect.anything(),
				expect.anything(),
				{ exportFormat: "csv", exportPath: "/out" },
			);
		});
	});

	// --- DB-backed: folder ----------------------------------------------------

	describe("perfFolder", () => {
		it("exits when neither name nor id is given", async () => {
			await expect(perfFolder({})).rejects.toThrow("exit:1");

			expect(resolveFolderContext).not.toHaveBeenCalled();
		});

		it("exits when the folder has no requests", async () => {
			vi.mocked(resolveFolderContext).mockResolvedValue({
				folder: FOLDER,
				collection: COLLECTION,
				leaves: [],
				requestMap: new Map(),
				variable: null,
				effectiveVarId: "",
			} as never);

			await expect(perfFolder({ name: "Auth" })).rejects.toThrow("exit:1");

			expect(wrtieConsleError).toHaveBeenCalledWith(
				"Folder 'Auth' has no requests to test.",
			);
		});

		it("prints the config summary labelled as a folder", async () => {
			await perfFolder({ name: "Auth" });

			expect(printPerfConfigSummary).toHaveBeenCalledWith(
				"Auth",
				"Folder",
				CONFIG,
				{},
				[],
			);
		});

		it("runs the engine with the folder name, its leaves and the DB provider", async () => {
			await perfFolder({ name: "Auth" });

			const args = vi.mocked(runPerfEngine).mock.calls[0];
			expect(args[0]).toBe("Auth");
			expect(args[1]).toEqual([LEAF_2]);
			expect(args[3]).toBe(COLLECTION);
			expect(args[5]).toBe("env-1");
			expect(args[6]).toBe(DB_INSTANCE);
		});
	});

	// --- DB-backed: single request --------------------------------------------

	describe("perfRequest", () => {
		it("exits when neither name nor id is given", async () => {
			await expect(perfRequest({})).rejects.toThrow("exit:1");

			expect(resolveRequestContext).not.toHaveBeenCalled();
		});

		it("builds the config with the single scope", async () => {
			await perfRequest({ name: "Get user" });

			expect(buildPerfConfig).toHaveBeenCalledWith("single", {
				name: "Get user",
			});
		});

		it("runs a single leaf built from the request and its folder", async () => {
			vi.mocked(resolveRequestContext).mockResolvedValue({
				request: REQUEST_2,
				collection: COLLECTION,
				folderId: "f1",
				variable: VARIABLE,
				effectiveVarId: "env-1",
			} as never);

			await perfRequest({ name: "Create user" });

			const args = vi.mocked(runPerfEngine).mock.calls[0];
			expect(args[1]).toEqual([
				{
					id: "r2",
					name: "Create user",
					url: "https://b",
					method: "POST",
					folderId: "f1",
				},
			]);
			expect(args[6]).toBe(DB_INSTANCE);
		});

		it("falls back to a request map holding only the target request", async () => {
			await perfRequest({ name: "Get user" });

			const requestMap = vi.mocked(runPerfEngine).mock.calls[0][2] as Map<
				string,
				unknown
			>;
			expect(requestMap.size).toBe(1);
			expect(requestMap.get("r1")).toBe(REQUEST);
		});

		it("prints the config summary labelled as a request", async () => {
			await perfRequest({ name: "Get user" });

			expect(printPerfConfigSummary).toHaveBeenCalledWith(
				"Get user",
				"Request",
				CONFIG,
				{},
				[],
			);
			expect(logged()).toContain(
				"Requests  : 1 in scope | Est. total calls: 6",
			);
		});
	});

	// --- File-backed: collection ----------------------------------------------

	describe("perfCollectionFromFile", () => {
		it("loads the collection file with the given options", async () => {
			const opts = { file: "c.json", vus: "2" } as any;

			await perfCollectionFromFile(opts);

			expect(loadCollectionFromFile).toHaveBeenCalledWith(opts);
		});

		it("exits when the file contains no requests", async () => {
			vi.mocked(collectLeaves).mockImplementation(() => {});

			await expect(
				perfCollectionFromFile({ file: "c.json" } as any),
			).rejects.toThrow("exit:1");

			expect(wrtieConsleError).toHaveBeenCalledWith(
				"Collection in 'c.json' has no requests to test.",
			);
		});

		it("uses the CLI provider built from the loaded collection", async () => {
			await perfCollectionFromFile({ file: "c.json" } as any);

			expect(CliPreFetchContextProvider).toHaveBeenCalledWith(
				COLLECTION,
				expect.any(Map),
				VARIABLE,
			);
			const args = vi.mocked(runPerfEngine).mock.calls[0];
			expect(args[6]).toBe(CLI_INSTANCE);
		});

		it("runs with no environment id and the file's collection name", async () => {
			await perfCollectionFromFile({ file: "c.json" } as any);

			const args = vi.mocked(runPerfEngine).mock.calls[0];
			expect(args[0]).toBe("Users API");
			expect(args[5]).toBe("");
			expect(args[1]).toEqual([LEAF, LEAF_2]);
		});

		it("prints the config summary labelled as a file collection", async () => {
			await perfCollectionFromFile({ file: "c.json" } as any);

			expect(printPerfConfigSummary).toHaveBeenCalledWith(
				"Users API",
				"Collection (file)",
				CONFIG,
				{},
				[],
			);
		});
	});

	// --- File-backed: folder --------------------------------------------------

	describe("perfFolderFromFile", () => {
		it("exits when neither name nor id is given", async () => {
			await expect(
				perfFolderFromFile({ file: "c.json" } as any),
			).rejects.toThrow("exit:1");

			expect(loadCollectionFromFile).not.toHaveBeenCalled();
		});

		it("exits when the folder is not in the file", async () => {
			vi.mocked(findFolderInCollection).mockReturnValue(undefined as never);

			await expect(
				perfFolderFromFile({ file: "c.json", name: "Auth" } as any),
			).rejects.toThrow("exit:1");

			expect(wrtieConsleError).toHaveBeenCalledWith(
				"Folder 'Auth' not found in 'c.json'.",
			);
		});

		it("exits when the folder contains no requests", async () => {
			vi.mocked(collectLeaves).mockImplementation(() => {});

			await expect(
				perfFolderFromFile({ file: "c.json", name: "Auth" } as any),
			).rejects.toThrow("exit:1");

			expect(wrtieConsleError).toHaveBeenCalledWith(
				"Folder 'Auth' has no requests to test.",
			);
		});

		it("collects leaves from the found folder using its id", async () => {
			await perfFolderFromFile({ file: "c.json", name: "Auth" } as any);

			expect(collectLeaves).toHaveBeenCalledWith(
				FOLDER,
				"f1",
				expect.any(Array),
			);
		});

		it("runs the engine with the folder name and the CLI provider", async () => {
			vi.mocked(collectLeaves).mockImplementation((_n, _f, out: any[]) => {
				out.push(LEAF_2);
			});

			await perfFolderFromFile({ file: "c.json", name: "Auth" } as any);

			const args = vi.mocked(runPerfEngine).mock.calls[0];
			expect(args[0]).toBe("Auth");
			expect(args[1]).toEqual([LEAF_2]);
			expect(args[6]).toBe(CLI_INSTANCE);
		});
	});

	// --- File-backed: single request ------------------------------------------

	describe("perfRequestFromFile", () => {
		it("exits when neither name nor id is given", async () => {
			await expect(
				perfRequestFromFile({ file: "c.json" } as any),
			).rejects.toThrow("exit:1");
		});

		it("exits when no request matches the name", async () => {
			await expect(
				perfRequestFromFile({ file: "c.json", name: "nope" } as any),
			).rejects.toThrow("exit:1");

			expect(wrtieConsleError).toHaveBeenCalledWith(
				"Request 'nope' not found in 'c.json'.",
			);
		});

		it("exits when no request matches the id", async () => {
			await expect(
				perfRequestFromFile({ file: "c.json", id: "zzz" } as any),
			).rejects.toThrow("exit:1");
		});

		it("finds the request by id", async () => {
			await perfRequestFromFile({ file: "c.json", id: "r2" } as any);

			const args = vi.mocked(runPerfEngine).mock.calls[0];
			expect(args[0]).toBe("Create user");
			expect(args[1][0].id).toBe("r2");
		});

		it("finds the request by name, ignoring case", async () => {
			await perfRequestFromFile({ file: "c.json", name: "GET USER" } as any);

			const args = vi.mocked(runPerfEngine).mock.calls[0];
			expect(args[1][0].id).toBe("r1");
		});

		it("sets the leaf's folder from the request's location in the collection", async () => {
			await perfRequestFromFile({ file: "c.json", name: "Get user" } as any);

			expect(findRequestFolderId).toHaveBeenCalledWith(COLLECTION, "r1");
			const args = vi.mocked(runPerfEngine).mock.calls[0];
			expect(args[1][0].folderId).toBe("f1");
		});

		it("builds the config with the single scope and the CLI provider", async () => {
			await perfRequestFromFile({ file: "c.json", name: "Get user" } as any);

			expect(buildPerfConfig).toHaveBeenCalledWith("single", expect.anything());
			const args = vi.mocked(runPerfEngine).mock.calls[0];
			expect(args[6]).toBe(CLI_INSTANCE);
		});
	});
});
