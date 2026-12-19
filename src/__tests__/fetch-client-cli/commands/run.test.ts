import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import {
	runCollection,
	runCollectionFromFile,
	runCurl,
	runFolder,
	runFolderFromFile,
	runRequest,
	runRequestFromFile,
} from "../../../fetch-client-cli/commands/run";
import {
	collectLeaves,
	findFolderInCollection,
	findRequestFolderId,
	loadCollectionFromFile,
	resolveCollectionContexts,
	resolveFolderContext,
	resolveRequestContext,
} from "../../../fetch-client-cli/commands/lookup";
import {
	executeCollection,
	executeFolder,
	executeRequest,
	executeSingleRequest,
} from "../../../fetch-client-cli/commands/helper";
import { ConvertCurlToRequest } from "../../../fetch-client-core/utils/curlToRequest";
import { CliPreFetchContextProvider } from "../../../fetch-client-core/utils/preFetchService/cliPreFetchContextProvider";
import { DbPreFetchContextProvider } from "../../../fetch-client-core/utils/preFetchService/dbPreFetchContextProvider";
import { formatDate } from "../../../fetch-client-core/helpers/dateTime.helper";
import { History_Repository_InsertHistory } from "../../../fetch-client-core/db/history.repository";
import { Main_Repository_SaveRequest } from "../../../fetch-client-core/db/mainDB.repository";
import {
	printRunResult,
	printRunSummary,
	printSection,
} from "../../../fetch-client-cli/utils/display";
import { wrtieConsleError } from "../../../fetch-client-cli/utils/logger";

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
	executeCollection: vi.fn(),
	executeFolder: vi.fn(),
	executeRequest: vi.fn(),
	executeSingleRequest: vi.fn(),
}));
vi.mock("../../../fetch-client-core/utils/curlToRequest", () => ({
	ConvertCurlToRequest: vi.fn(),
}));
vi.mock(
	"../../../fetch-client-core/utils/preFetchService/cliPreFetchContextProvider",
	() => ({ CliPreFetchContextProvider: vi.fn() }),
);
vi.mock(
	"../../../fetch-client-core/utils/preFetchService/dbPreFetchContextProvider",
	() => ({ DbPreFetchContextProvider: vi.fn() }),
);
vi.mock("../../../fetch-client-core/helpers/dateTime.helper", () => ({
	formatDate: vi.fn(),
}));
vi.mock("../../../fetch-client-core/db/history.repository", () => ({
	History_Repository_InsertHistory: vi.fn(),
}));
vi.mock("../../../fetch-client-core/db/mainDB.repository", () => ({
	Main_Repository_SaveRequest: vi.fn(),
}));
vi.mock("../../../fetch-client-cli/utils/display", () => ({
	printRunResult: vi.fn(),
	printRunSummary: vi.fn(),
	printSection: vi.fn(),
}));
vi.mock("../../../fetch-client-cli/utils/logger", () => ({
	wrtieConsleError: vi.fn(),
	writeConsoleLog: vi.fn(),
}));

// --- Fixtures ----------------------------------------------------------------

const COLLECTION = { id: "c1", name: "Users API", variableId: "" } as any;
const VARIABLE = { id: "v1", name: "dev", data: [] } as any;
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
const FOLDER = { id: "f1", name: "Auth", data: [] } as any;
const RESULT = { id: "r1", status: 200 } as any;

/** Makes process.exit throw so execution stops, as the real exit would. */
function exitThrows() {
	return vi.spyOn(process, "exit").mockImplementation(((code?: number) => {
		throw new Error(`exit:${code}`);
	}) as never);
}

describe("run", () => {
	let exitSpy: ReturnType<typeof vi.spyOn>;

	beforeEach(() => {
		vi.clearAllMocks();
		exitSpy = exitThrows();

		vi.mocked(DbPreFetchContextProvider).mockImplementation(function () {
			return { kind: "db" };
		} as never);
		vi.mocked(CliPreFetchContextProvider).mockImplementation(function () {
			return { kind: "cli" };
		} as never);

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
				leaves: [LEAF],
				requestMap: new Map(),
				variable: VARIABLE,
				effectiveVarId: "env-1",
			},
		] as never);
		vi.mocked(resolveFolderContext).mockResolvedValue({
			folder: FOLDER,
			collection: COLLECTION,
			leaves: [LEAF],
			requestMap: new Map(),
			variable: VARIABLE,
			effectiveVarId: "env-1",
		} as never);

		vi.mocked(loadCollectionFromFile).mockResolvedValue({
			collection: COLLECTION,
			requests: [REQUEST, REQUEST_2],
			variable: VARIABLE,
		} as never);
		vi.mocked(collectLeaves).mockImplementation((_n, _f, out: any[]) => {
			out.push(LEAF);
		});
		vi.mocked(findFolderInCollection).mockReturnValue(FOLDER as never);
		vi.mocked(findRequestFolderId).mockReturnValue("f1");

		vi.mocked(executeRequest).mockResolvedValue(RESULT);
		vi.mocked(ConvertCurlToRequest).mockReturnValue({
			...REQUEST,
			id: "",
		} as never);
		vi.mocked(formatDate).mockReturnValue("2026-01-01" as never);
		vi.mocked(Main_Repository_SaveRequest).mockResolvedValue(
			undefined as never,
		);
		vi.mocked(History_Repository_InsertHistory).mockResolvedValue(
			undefined as never,
		);
	});

	afterEach(() => {
		exitSpy.mockRestore();
	});

	// --- DB-backed -------------------------------------------------------------

	describe("runRequest", () => {
		it("resolves the request and hands its context to executeSingleRequest", async () => {
			const opts = { name: "Get user", exportFormat: "csv" as const };

			await runRequest(opts);

			expect(resolveRequestContext).toHaveBeenCalledWith(opts);
			expect(DbPreFetchContextProvider).toHaveBeenCalled();
			expect(executeSingleRequest).toHaveBeenCalledWith(
				expect.objectContaining({ request: REQUEST, effectiveVarId: "env-1" }),
				opts,
				{ kind: "db" },
			);
		});

		it("propagates a lookup failure without running the request", async () => {
			vi.mocked(resolveRequestContext).mockRejectedValue(new Error("boom"));

			await expect(runRequest({ name: "x" })).rejects.toThrow("boom");

			expect(executeSingleRequest).not.toHaveBeenCalled();
		});
	});

	describe("runCollection", () => {
		it("resolves the collection contexts and runs them with the DB provider", async () => {
			const opts = { name: "Users API", exportPath: "/out" };

			await runCollection(opts);

			expect(resolveCollectionContexts).toHaveBeenCalledWith(opts);
			expect(executeCollection).toHaveBeenCalledWith(
				[expect.objectContaining({ collection: COLLECTION })],
				opts,
				{ kind: "db" },
			);
		});

		it("passes an empty context list through to executeCollection", async () => {
			vi.mocked(resolveCollectionContexts).mockResolvedValue([] as never);

			await runCollection({ all: true });

			expect(executeCollection).toHaveBeenCalledWith(
				[],
				{ all: true },
				expect.anything(),
			);
		});
	});

	describe("runFolder", () => {
		it("resolves the folder and runs it with the DB provider", async () => {
			const opts = { name: "Auth", varName: "dev" };

			await runFolder(opts);

			expect(resolveFolderContext).toHaveBeenCalledWith(opts);
			expect(executeFolder).toHaveBeenCalledWith(
				expect.objectContaining({ folder: FOLDER }),
				opts,
				{ kind: "db" },
			);
		});
	});

	// --- curl ------------------------------------------------------------------

	describe("runCurl", () => {
		it("exits when the curl string cannot be parsed", async () => {
			vi.mocked(ConvertCurlToRequest).mockReturnValue(null as never);

			await expect(runCurl("curl ???")).rejects.toThrow("exit:1");

			expect(wrtieConsleError).toHaveBeenCalledWith(
				"Failed to parse the curl command.",
			);
			expect(executeRequest).not.toHaveBeenCalled();
		});

		it("prints the section title with the method and URL", async () => {
			await runCurl("curl https://a");

			expect(printSection).toHaveBeenCalledWith("Running curl: GET https://a");
		});

		it("runs the request with no variables and empty noauth settings", async () => {
			await runCurl("curl https://a");

			expect(executeRequest).toHaveBeenCalledWith(
				expect.objectContaining({ url: "https://a" }),
				[],
				{ auth: { authType: "noauth" } },
			);
		});

		const UUID_PATTERN =
			/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

		it("assigns a new id and saves the request before recording history", async () => {
			await runCurl("curl https://a");

			const saved = vi.mocked(Main_Repository_SaveRequest).mock.calls[0][0];
			expect(saved.id).toMatch(UUID_PATTERN);
			expect(saved.id).not.toBe("");

			expect(History_Repository_InsertHistory).toHaveBeenCalledWith(
				expect.objectContaining({ id: saved.id }),
			);

			expect(
				vi.mocked(Main_Repository_SaveRequest).mock.invocationCallOrder[0],
			).toBeLessThan(
				vi.mocked(History_Repository_InsertHistory).mock.invocationCallOrder[0],
			);
		});

		it("keeps the parsed request's timestamps and name when present", async () => {
			vi.mocked(ConvertCurlToRequest).mockReturnValue({
				...REQUEST,
				id: "",
				name: "Saved name",
				createdTime: "2020-01-01",
				modifiedTime: "2020-02-02",
			} as never);

			await runCurl("curl https://a");

			expect(History_Repository_InsertHistory).toHaveBeenCalledWith(
				expect.objectContaining({
					name: "Saved name",
					createdTime: "2020-01-01",
					modifiedTime: "2020-02-02",
				}),
			);
		});

		it("prints the result and summary", async () => {
			await runCurl("curl https://a");

			expect(printRunResult).toHaveBeenCalledWith(RESULT);
			expect(printRunSummary).toHaveBeenCalledWith([RESULT]);
		});
	});

	// --- File-backed: collection -----------------------------------------------

	describe("runCollectionFromFile", () => {
		it("loads the file and runs its leaves with the CLI provider and no environment id", async () => {
			const opts = { file: "c.json", exportFormat: "json" as const };

			await runCollectionFromFile(opts as any);

			expect(loadCollectionFromFile).toHaveBeenCalledWith(opts);
			expect(CliPreFetchContextProvider).toHaveBeenCalledWith(
				COLLECTION,
				expect.any(Map),
				VARIABLE,
			);
			expect(executeCollection).toHaveBeenCalledWith(
				[
					expect.objectContaining({
						collection: COLLECTION,
						leaves: [LEAF],
						variable: VARIABLE,
						effectiveVarId: "",
					}),
				],
				{ exportFormat: "json", exportPath: undefined },
				{ kind: "cli" },
			);
		});

		it("forwards the export path to executeCollection", async () => {
			await runCollectionFromFile({
				file: "c.json",
				exportPath: "/out",
			} as any);

			expect(executeCollection).toHaveBeenCalledWith(
				expect.any(Array),
				{ exportFormat: undefined, exportPath: "/out" },
				expect.anything(),
			);
		});
	});

	// --- File-backed: folder ---------------------------------------------------

	describe("runFolderFromFile", () => {
		it("exits when neither name nor id is given", async () => {
			await expect(runFolderFromFile({ file: "c.json" })).rejects.toThrow(
				"exit:1",
			);

			expect(wrtieConsleError).toHaveBeenCalledWith("Provide --name or --id.");
		});

		it("exits when the folder is not in the file", async () => {
			vi.mocked(findFolderInCollection).mockReturnValue(undefined as never);

			await expect(
				runFolderFromFile({ file: "c.json", name: "Missing" }),
			).rejects.toThrow("exit:1");

			expect(wrtieConsleError).toHaveBeenCalledWith("Folder not found.");
		});

		it("collects the folder's leaves and runs them with the CLI provider", async () => {
			const opts = {
				file: "c.json",
				name: "Auth",
				exportFormat: "csv" as const,
			};

			await runFolderFromFile(opts as any);

			expect(findFolderInCollection).toHaveBeenCalledWith(COLLECTION, opts);
			expect(collectLeaves).toHaveBeenCalledWith(
				FOLDER,
				"f1",
				expect.any(Array),
			);
			expect(executeFolder).toHaveBeenCalledWith(
				{
					folder: FOLDER,
					collection: COLLECTION,
					leaves: [LEAF],
					requestMap: expect.any(Map),
					variable: VARIABLE,
					effectiveVarId: "",
				},
				opts,
				{ kind: "cli" },
			);
		});
	});

	// --- File-backed: request --------------------------------------------------

	describe("runRequestFromFile", () => {
		it("exits when no request matches the name", async () => {
			await expect(
				runRequestFromFile({ file: "c.json", name: "nope" }),
			).rejects.toThrow("exit:1");

			expect(wrtieConsleError).toHaveBeenCalledWith("Request not found.");
			expect(executeSingleRequest).not.toHaveBeenCalled();
		});

		it("finds the request by id", async () => {
			await runRequestFromFile({ file: "c.json", id: "r2" });

			expect(executeSingleRequest).toHaveBeenCalledWith(
				expect.objectContaining({ request: REQUEST_2 }),
				expect.anything(),
				{ kind: "cli" },
			);
		});

		it("finds the request by name, ignoring case", async () => {
			await runRequestFromFile({ file: "c.json", name: "GET USER" });

			expect(executeSingleRequest).toHaveBeenCalledWith(
				expect.objectContaining({ request: REQUEST }),
				expect.anything(),
				expect.anything(),
			);
		});

		it("passes the folder id, request map and empty environment id to the executor", async () => {
			await runRequestFromFile({ file: "c.json", name: "Get user" });

			expect(findRequestFolderId).toHaveBeenCalledWith(COLLECTION, "r1");
			expect(executeSingleRequest).toHaveBeenCalledWith(
				expect.objectContaining({
					folderId: "f1",
					effectiveVarId: "",
					requestMap: expect.any(Map),
				}),
				expect.anything(),
				expect.anything(),
			);
		});
	});
});
