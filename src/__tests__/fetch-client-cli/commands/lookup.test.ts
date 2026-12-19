import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import fs from "fs/promises";
import {
	collectLeaves,
	findAllFolders,
	findFolderInCollection,
	findLeafById,
	findLeafByName,
	loadCollectionFromFile,
	resolveCollectionContexts,
	resolveEffectiveForRun,
	resolveFolderContext,
	resolveRequestContext,
	resolveRequestsAcrossCollections,
	resolveVariableByName,
} from "../../../fetch-client-cli/commands/lookup";
import { Col_Repository_GetAllCollections } from "../../../fetch-client-core/db/collectionDB.repository";
import {
	Main_Repository_GetCollectionRequests,
	Main_Repository_GetRequestItem,
} from "../../../fetch-client-core/db/mainDB.repository";
import {
	Var_Repository_FindAll,
	Var_Repository_FindById,
	Var_Repository_FindByIdSync,
} from "../../../fetch-client-core/db/variableDB.repository";
import { fetchClientV2Importer } from "../../../fetch-client-core/helpers/importers/collections/fetchClient/fetchClientImporter_2_0";
import { ImportFCVariable } from "../../../fetch-client-core/helpers/importers/variables/fetchClient/fcVariableImporter";
import {
	writeConsoleLog,
	wrtieConsleError,
} from "../../../fetch-client-cli/utils/logger";

vi.mock("fs/promises", () => ({
	default: { access: vi.fn(), readFile: vi.fn() },
}));
vi.mock("../../../fetch-client-cli/config", () => ({
	cliConfig: { encryptionKey: "test-key" },
}));
vi.mock("../../../fetch-client-core/db/collectionDB.repository", () => ({
	Col_Repository_GetAllCollections: vi.fn(),
}));
vi.mock("../../../fetch-client-core/db/mainDB.repository", () => ({
	Main_Repository_GetRequestItem: vi.fn(),
	Main_Repository_GetCollectionRequests: vi.fn(),
}));
vi.mock("../../../fetch-client-core/db/variableDB.repository", () => ({
	Var_Repository_FindAll: vi.fn(),
	Var_Repository_FindById: vi.fn(),
	Var_Repository_FindByIdSync: vi.fn(),
}));
vi.mock(
	"../../../fetch-client-core/helpers/importers/collections/fetchClient/fetchClientImporter_2_0",
	() => ({ fetchClientV2Importer: vi.fn() }),
);
vi.mock(
	"../../../fetch-client-core/helpers/importers/variables/fetchClient/fcVariableImporter",
	() => ({ ImportFCVariable: vi.fn() }),
);
vi.mock("../../../fetch-client-cli/utils/display", () => ({
	red: (s: string) => s,
}));
vi.mock("../../../fetch-client-cli/utils/logger", () => ({
	writeConsoleLog: vi.fn(),
	wrtieConsleError: vi.fn(),
}));

// --- Fixtures ----------------------------------------------------------------

const REQ_A = { id: "r1", name: "Get user", url: "https://a", method: "GET" };
const REQ_B = {
	id: "r2",
	name: "Create user",
	url: "https://b",
	method: "POST",
};
const REQ_C = { id: "r3", name: "Health", url: "https://c", method: "GET" };

const AUTH_FOLDER = {
	type: "folder",
	id: "f1",
	name: "Auth",
	data: [REQ_B],
};

const NESTED_FOLDER = {
	type: "folder",
	id: "f2",
	name: "Nested",
	data: [REQ_C],
};

AUTH_FOLDER.data.push(NESTED_FOLDER as any);

const USERS = {
	id: "c1",
	name: "Users API",
	variableId: "v1",
	data: [REQ_A, AUTH_FOLDER],
};

const EMPTY = { id: "c2", name: "Empty", variableId: "", data: [] };

const OTHER = {
	id: "c3",
	name: "Other",
	variableId: "",
	data: [{ id: "r9", name: "Elsewhere", url: "https://x", method: "GET" }],
};

const ALL = [USERS, EMPTY] as any[];

const VAR_DEV = { id: "v1", name: "Dev", data: [] };
const VAR_PROD = { id: "v2", name: "Prod", data: [] };

const REQUEST_MODEL = {
	id: "r1",
	name: "Get user",
	url: "https://a",
	method: "GET",
};

/** Makes process.exit throw so execution stops, as the real exit would. */
function exitThrows() {
	return vi.spyOn(process, "exit").mockImplementation(((code?: number) => {
		throw new Error(`exit:${code}`);
	}) as never);
}

const logged = () =>
	vi.mocked(writeConsoleLog).mock.calls.map((c) => String(c[0]));

describe("lookup", () => {
	let exitSpy: ReturnType<typeof vi.spyOn>;

	beforeEach(() => {
		vi.clearAllMocks();
		exitSpy = exitThrows();
		vi.mocked(Col_Repository_GetAllCollections).mockResolvedValue(ALL as never);
		vi.mocked(Main_Repository_GetCollectionRequests).mockResolvedValue([
			REQUEST_MODEL,
		] as never);
	});

	afterEach(() => {
		exitSpy.mockRestore();
		vi.restoreAllMocks();
	});

	// --- Tree walkers ----------------------------------------------------------

	describe("collectLeaves", () => {
		it("collects requests from nested folders with their parent folder id", () => {
			const out: any[] = [];
			collectLeaves(USERS as any, "", out);

			expect(out.map((l) => [l.id, l.folderId])).toEqual([
				["r1", ""],
				["r2", "f1"],
				["r3", "f2"],
			]);
		});

		it("defaults missing method to 'get' and missing url to an empty string", () => {
			const out: any[] = [];
			collectLeaves({ data: [{ id: "x", name: "Bare" }] } as any, "", out);

			expect(out[0]).toMatchObject({ method: "get", url: "" });
		});

		it("does nothing for a node without data", () => {
			const out: any[] = [];
			collectLeaves({} as any, "", out);

			expect(out).toEqual([]);
		});
	});

	describe("findLeafByName", () => {
		it("finds a request by name, ignoring case, and returns its collection", () => {
			const found = findLeafByName(ALL, "GET USER");

			expect(found?.leaf.id).toBe("r1");
			expect(found?.collection).toBe(USERS);
		});

		it("finds a request inside a nested folder", () => {
			expect(findLeafByName(ALL, "health")?.leaf.folderId).toBe("f2");
		});

		it("returns null when no request has that name", () => {
			expect(findLeafByName(ALL, "missing")).toBeNull();
		});
	});

	describe("findLeafById", () => {
		it("finds a request by id and returns its collection", () => {
			const found = findLeafById(ALL, "r2");

			expect(found?.leaf.name).toBe("Create user");
			expect(found?.collection).toBe(USERS);
		});

		it("returns null for an unknown id", () => {
			expect(findLeafById(ALL, "nope")).toBeNull();
		});
	});

	describe("findAllFolders", () => {
		it("returns top-level and nested folders with their collection", () => {
			const result = findAllFolders(ALL);

			expect(result.map((m) => m.folder.id)).toEqual(["f1", "f2"]);
			expect(result.every((m) => m.collection === USERS)).toBe(true);
		});

		it("returns an empty list when there are no folders", () => {
			expect(findAllFolders([EMPTY] as any)).toEqual([]);
		});
	});

	describe("findFolderInCollection", () => {
		it("finds a nested folder by id", () => {
			expect(findFolderInCollection(USERS as any, { id: "f2" })?.name).toBe(
				"Nested",
			);
		});

		it("finds a folder by name, ignoring case", () => {
			expect(findFolderInCollection(USERS as any, { name: "AUTH" })?.id).toBe(
				"f1",
			);
		});

		it("returns null when neither id nor name is given", () => {
			expect(findFolderInCollection(USERS as any, {})).toBeNull();
		});

		it("returns null when the folder does not exist", () => {
			expect(
				findFolderInCollection(USERS as any, { name: "Missing" }),
			).toBeNull();
		});
	});

	// --- Variables -------------------------------------------------------------

	describe("resolveVariableByName", () => {
		it("returns the variable whose name matches, ignoring case", async () => {
			vi.mocked(Var_Repository_FindAll).mockResolvedValue([
				VAR_DEV,
				VAR_PROD,
			] as never);

			expect(await resolveVariableByName("PROD", "key")).toBe(VAR_PROD);
			expect(Var_Repository_FindAll).toHaveBeenCalledWith("key");
		});

		it("returns null when no variable matches", async () => {
			vi.mocked(Var_Repository_FindAll).mockResolvedValue([VAR_DEV] as never);

			expect(await resolveVariableByName("staging", "key")).toBeNull();
		});
	});

	describe("resolveEffectiveForRun", () => {
		it("uses the linked variable when the item has one", async () => {
			vi.mocked(Var_Repository_FindByIdSync).mockResolvedValue(
				VAR_DEV as never,
			);

			const result = await resolveEffectiveForRun("v1", "Users", {}, "key");

			expect(Var_Repository_FindByIdSync).toHaveBeenCalledWith("v1", "key");
			expect(result).toEqual({ effectiveVarId: "v1", variable: VAR_DEV });
		});

		it("prints an info note when a linked item also receives --var-id", async () => {
			const infoSpy = vi.spyOn(console, "info").mockImplementation(() => {});
			vi.mocked(Var_Repository_FindByIdSync).mockResolvedValue(
				VAR_DEV as never,
			);

			await resolveEffectiveForRun("v1", "Users", { varId: "v2" }, "key");

			expect(infoSpy).toHaveBeenCalledWith(
				expect.stringContaining("already linked to variable set 'Dev'"),
			);
			infoSpy.mockRestore();
		});

		it("uses --var-id when the item has no linked variable", async () => {
			vi.mocked(Var_Repository_FindByIdSync).mockResolvedValue(
				VAR_PROD as never,
			);

			const result = await resolveEffectiveForRun(
				"",
				"Users",
				{ varId: "v2" },
				"key",
			);

			expect(result).toEqual({ effectiveVarId: "v2", variable: VAR_PROD });
		});

		it("exits when the --var-id set does not exist", async () => {
			vi.mocked(Var_Repository_FindByIdSync).mockResolvedValue(
				undefined as never,
			);

			await expect(
				resolveEffectiveForRun("", "Users", { varId: "gone" }, "key"),
			).rejects.toThrow("exit:1");

			expect(wrtieConsleError).toHaveBeenCalledWith(
				"Variable set with id 'gone' not found.",
			);
		});

		it("exits when the --var-name set does not exist", async () => {
			vi.mocked(Var_Repository_FindAll).mockResolvedValue([] as never);

			await expect(
				resolveEffectiveForRun("", "Users", { varName: "ghost" }, "key"),
			).rejects.toThrow("exit:1");

			expect(wrtieConsleError).toHaveBeenCalledWith(
				"Variable set named 'ghost' not found.",
			);
		});

		it("uses the named variable when no global variable set exists", async () => {
			vi.mocked(Var_Repository_FindAll).mockResolvedValue([VAR_PROD] as never);
			vi.mocked(Var_Repository_FindById).mockResolvedValue([] as never);

			const result = await resolveEffectiveForRun(
				"",
				"Users",
				{ varName: "prod" },
				"key",
			);

			expect(result).toEqual({ effectiveVarId: "v2", variable: VAR_PROD });
		});

		it("returns no variable when neither linked nor user variable is given", async () => {
			const result = await resolveEffectiveForRun("", "Users", {}, "key");

			expect(result).toEqual({ effectiveVarId: "", variable: null });
			expect(Var_Repository_FindByIdSync).not.toHaveBeenCalled();
		});
	});

	// --- Context resolvers -----------------------------------------------------

	describe("resolveCollectionContexts", () => {
		it("exits when no selector is given", async () => {
			await expect(resolveCollectionContexts({})).rejects.toThrow("exit:1");

			expect(wrtieConsleError).toHaveBeenCalledWith(
				"Provide --all, --name, or --id to identify the collection.",
			);
		});

		it("exits when the id does not match a collection", async () => {
			await expect(resolveCollectionContexts({ id: "nope" })).rejects.toThrow(
				"exit:1",
			);

			expect(wrtieConsleError).toHaveBeenCalledWith(
				"Collection with id 'nope' not found.",
			);
		});

		it("exits when the name does not match a collection", async () => {
			await expect(
				resolveCollectionContexts({ name: "missing" }),
			).rejects.toThrow("exit:1");
		});

		it("matches the collection name case-insensitively and builds its context", async () => {
			vi.mocked(Var_Repository_FindByIdSync).mockResolvedValue(
				VAR_DEV as never,
			);

			const contexts = await resolveCollectionContexts({ name: "users api" });

			expect(contexts).toHaveLength(1);
			expect(contexts[0]).toMatchObject({
				collection: USERS,
				variable: VAR_DEV,
				effectiveVarId: "v1",
			});
			expect(contexts[0].leaves).toHaveLength(3);
			expect(contexts[0].requestMap.get("r1")).toEqual(REQUEST_MODEL);
		});

		it("loads request models for every leaf", async () => {
			vi.mocked(Var_Repository_FindByIdSync).mockResolvedValue(
				VAR_DEV as never,
			);

			await resolveCollectionContexts({ name: "Users API" });

			expect(Main_Repository_GetCollectionRequests).toHaveBeenCalledWith([
				"r1",
				"r2",
				"r3",
			]);
		});

		it("with --all, returns contexts for every collection and skips empty ones", async () => {
			vi.mocked(Var_Repository_FindByIdSync).mockResolvedValue(
				VAR_DEV as never,
			);

			const contexts = await resolveCollectionContexts({ all: true });

			expect(contexts.map((c) => c.collection.id)).toEqual(["c1"]);
			expect(logged()).toContain("Collection 'Empty' is empty, skipping.");
		});
	});

	describe("resolveFolderContext", () => {
		it("exits when neither id nor name is given", async () => {
			await expect(resolveFolderContext({})).rejects.toThrow("exit:1");

			expect(wrtieConsleError).toHaveBeenCalledWith(
				"Provide --name or --id to identify the folder.",
			);
		});

		it("exits when the folder id is not found", async () => {
			await expect(resolveFolderContext({ id: "zzz" })).rejects.toThrow(
				"exit:1",
			);
		});

		it("exits when the folder name is not found", async () => {
			await expect(resolveFolderContext({ name: "zzz" })).rejects.toThrow(
				"exit:1",
			);
		});

		it("resolves a folder by name with its leaves and owning collection", async () => {
			vi.mocked(Var_Repository_FindByIdSync).mockResolvedValue(
				VAR_DEV as never,
			);

			const ctx = await resolveFolderContext({ name: "auth" });

			expect(ctx.folder.id).toBe("f1");
			expect(ctx.collection).toBe(USERS);
			expect(ctx.leaves.map((l) => l.id)).toEqual(["r2", "r3"]);
			expect(ctx.effectiveVarId).toBe("v1");
		});

		it("resolves a folder by id", async () => {
			vi.mocked(Var_Repository_FindByIdSync).mockResolvedValue(
				VAR_DEV as never,
			);

			const ctx = await resolveFolderContext({ id: "f2" });

			expect(ctx.folder.name).toBe("Nested");
			expect(ctx.leaves.map((l) => l.id)).toEqual(["r3"]);
		});
	});

	describe("resolveRequestContext", () => {
		beforeEach(() => {
			vi.mocked(Var_Repository_FindByIdSync).mockResolvedValue(
				VAR_DEV as never,
			);
			vi.mocked(Main_Repository_GetRequestItem).mockResolvedValue(
				REQUEST_MODEL as never,
			);
		});

		it("exits when neither id nor name is given", async () => {
			await expect(resolveRequestContext({})).rejects.toThrow("exit:1");
		});

		it("exits when the request name is not found", async () => {
			await expect(resolveRequestContext({ name: "nope" })).rejects.toThrow(
				"exit:1",
			);
		});

		it("exits when the request id is not found", async () => {
			await expect(resolveRequestContext({ id: "nope" })).rejects.toThrow(
				"exit:1",
			);
		});

		it("resolves a request by name with its folder and collection", async () => {
			const ctx = await resolveRequestContext({ name: "create user" });

			expect(Main_Repository_GetRequestItem).toHaveBeenCalledWith("r2");
			expect(ctx.collection).toBe(USERS);
			expect(ctx.folderId).toBe("f1");
			expect(ctx.request).toEqual(REQUEST_MODEL);
		});

		it("resolves a request by id", async () => {
			const ctx = await resolveRequestContext({ id: "r1" });

			expect(ctx.folderId).toBe("");
		});

		it("exits when the request body is missing from the database", async () => {
			vi.mocked(Main_Repository_GetRequestItem).mockResolvedValue(
				undefined as never,
			);

			await expect(resolveRequestContext({ id: "r1" })).rejects.toThrow(
				"exit:1",
			);

			expect(wrtieConsleError).toHaveBeenCalledWith(
				"Request data not found in DB for id 'r1'.",
			);
		});
	});

	describe("resolveRequestsAcrossCollections", () => {
		it("resolves names and ids to leaves in one collection", async () => {
			const result = await resolveRequestsAcrossCollections([
				"Get user",
				"Health",
			]);

			expect(result.collection).toBe(USERS);
			expect(result.leaves.map((l) => l.id)).toEqual(["r1", "r3"]);
			expect(result.missing).toEqual([]);
		});

		it("reports a non-UUID id as missing, since only UUIDs are matched by id", async () => {
			const result = await resolveRequestsAcrossCollections(["Get user", "r3"]);

			expect(result.leaves.map((l) => l.id)).toEqual(["r1"]);
			expect(result.missing).toEqual(["r3"]);
		});

		it("treats a UUID-shaped identifier as an id", async () => {
			const uuid = "123e4567-e89b-12d3-a456-426614174000";
			const withUuid = [{ ...USERS, data: [{ ...REQ_A, id: uuid }] }] as any[];
			vi.mocked(Col_Repository_GetAllCollections).mockResolvedValue(
				withUuid as never,
			);

			const result = await resolveRequestsAcrossCollections([uuid]);

			expect(result.leaves[0].id).toBe(uuid);
		});

		it("reports identifiers that match nothing as missing", async () => {
			const result = await resolveRequestsAcrossCollections([
				"Get user",
				"ghost",
			]);

			expect(result.missing).toEqual(["ghost"]);
		});

		it("exits when no identifier matches", async () => {
			await expect(resolveRequestsAcrossCollections(["ghost"])).rejects.toThrow(
				"exit:1",
			);

			expect(wrtieConsleError).toHaveBeenCalledWith(
				"None of the --req requests were found: ghost",
			);
		});

		it("exits when the identifiers span more than one collection", async () => {
			vi.mocked(Col_Repository_GetAllCollections).mockResolvedValue([
				USERS,
				OTHER,
			] as never);

			await expect(
				resolveRequestsAcrossCollections(["Get user", "Elsewhere"]),
			).rejects.toThrow("exit:1");

			expect(wrtieConsleError).toHaveBeenCalledWith(
				expect.stringContaining("must belong to the same collection"),
			);
		});

		it("loads the full request map for the owning collection", async () => {
			await resolveRequestsAcrossCollections(["Get user"]);

			expect(Main_Repository_GetCollectionRequests).toHaveBeenCalledWith([
				"r1",
				"r2",
				"r3",
			]);
		});
	});

	// --- File loading ----------------------------------------------------------

	describe("loadCollectionFromFile", () => {
		const IMPORTED = {
			fcCollection: { id: "c1", name: "Imported" },
			fcRequests: [REQUEST_MODEL],
			fcVariables: { id: "v-file", name: "File vars" },
		};

		beforeEach(() => {
			vi.mocked(fs.access).mockResolvedValue(undefined);
			vi.mocked(fs.readFile).mockResolvedValue("{}" as never);
			vi.mocked(fetchClientV2Importer).mockReturnValue(IMPORTED as never);
		});

		it("exits when the collection file does not exist", async () => {
			vi.mocked(fs.access).mockRejectedValue(new Error("ENOENT"));

			await expect(
				loadCollectionFromFile({ file: "missing.json" } as any),
			).rejects.toThrow("exit:1");

			expect(wrtieConsleError).toHaveBeenCalledWith(
				"Collection file not found: missing.json",
			);
		});

		it("exits when the import produces incomplete data", async () => {
			vi.mocked(fetchClientV2Importer).mockReturnValue({
				fcCollection: undefined,
				fcRequests: [],
			} as never);

			await expect(
				loadCollectionFromFile({ file: "c.json" } as any),
			).rejects.toThrow("exit:1");

			expect(wrtieConsleError).toHaveBeenCalledWith(
				"Fetch Client import produced incomplete data.",
			);
		});

		it("returns the imported collection, requests and variable", async () => {
			const result = await loadCollectionFromFile({ file: "c.json" } as any);

			expect(fetchClientV2Importer).toHaveBeenCalledWith({}, true);
			expect(result).toEqual({
				collection: IMPORTED.fcCollection,
				requests: IMPORTED.fcRequests,
				variable: IMPORTED.fcVariables,
			});
		});

		it("replaces the imported variable with one from --var-file", async () => {
			vi.mocked(ImportFCVariable).mockReturnValue({
				id: "v-override",
			} as never);

			const result = await loadCollectionFromFile({
				file: "c.json",
				varFile: "vars.json",
			} as any);

			expect(ImportFCVariable).toHaveBeenCalledWith({}, "test-key");
			expect(result.variable).toEqual({ id: "v-override" });
		});

		it("exits when the variable file does not exist", async () => {
			vi.mocked(fs.access)
				.mockResolvedValueOnce(undefined)
				.mockRejectedValueOnce(new Error("ENOENT"));

			await expect(
				loadCollectionFromFile({ file: "c.json", varFile: "gone.json" } as any),
			).rejects.toThrow("exit:1");

			expect(wrtieConsleError).toHaveBeenCalledWith(
				"Variable file not found: gone.json",
			);
		});
	});
});
