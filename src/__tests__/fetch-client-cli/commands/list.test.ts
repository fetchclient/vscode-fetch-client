import { describe, it, expect, vi, beforeEach } from "vitest";
import {
	listCollections,
	listFolders,
	listVariables,
} from "../../../fetch-client-cli/commands/list";
import { Col_Repository_GetAllCollections } from "../../../fetch-client-core/db/collectionDB.repository";
import { Var_Repository_FindAll } from "../../../fetch-client-core/db/variableDB.repository";
import {
	printCollections,
	printCollectionTree,
	printFolders,
	printFolderTree,
	printSection,
	printVariableItems,
	printVariables,
} from "../../../fetch-client-cli/utils/display";
import { cliConfig } from "../../../fetch-client-cli/config";

vi.mock("../../../fetch-client-cli/config", () => ({
	cliConfig: { encryptionKey: "test-key" },
}));
vi.mock("../../../fetch-client-core/db/collectionDB.repository", () => ({
	Col_Repository_GetAllCollections: vi.fn(),
}));
vi.mock("../../../fetch-client-core/db/variableDB.repository", () => ({
	Var_Repository_FindAll: vi.fn(),
}));
vi.mock("../../../fetch-client-cli/utils/display", () => ({
	printSection: vi.fn(),
	printCollections: vi.fn(),
	printFolders: vi.fn(),
	printVariables: vi.fn(),
	printCollectionTree: vi.fn(),
	printFolderTree: vi.fn(),
	printVariableItems: vi.fn(),
}));

const REQ_A = { id: "r1", name: "Get user", url: "https://a", method: "GET" };
const REQ_B = {
	id: "r2",
	name: "Create user",
	url: "https://b",
	method: "POST",
};
const REQ_C = { id: "r3", name: "Health", url: "https://c", method: "GET" };

// Collection "Users API": two direct requests and one folder holding one request
// and a nested folder holding one request.
const AUTH_FOLDER = {
	type: "folder",
	id: "f1",
	name: "Auth",
	createdTime: "2026-01-02",
	data: [
		REQ_C,
		{
			type: "folder",
			id: "f2",
			name: "Nested",
			createdTime: "2026-01-03",
			data: [REQ_A],
		},
	],
};

const USERS_COLLECTION = {
	id: "c1",
	name: "Users API",
	variableId: "v1",
	createdTime: "2026-01-01",
	data: [REQ_A, REQ_B, AUTH_FOLDER],
};

const EMPTY_COLLECTION = {
	id: "c2",
	name: "Empty",
	variableId: undefined,
	createdTime: "2026-01-04",
	data: [],
};

const ALL_COLLECTIONS = [USERS_COLLECTION, EMPTY_COLLECTION];

const VARIABLES = [
	{
		id: "v1",
		name: "dev",
		isActive: true,
		createdTime: "2026-01-05",
		data: [{ key: "host" }, { key: "token" }],
	},
	{
		id: "v2",
		name: "prod",
		isActive: false,
		createdTime: "2026-01-06",
		data: undefined,
	},
];

describe("list", () => {
	beforeEach(() => {
		vi.clearAllMocks();
		vi.mocked(Col_Repository_GetAllCollections).mockResolvedValue(
			ALL_COLLECTIONS as never,
		);
		vi.mocked(Var_Repository_FindAll).mockResolvedValue(VARIABLES as never);
	});

	describe("listCollections", () => {
		it("prints a Collections section with one row per collection", async () => {
			await listCollections({});

			expect(printSection).toHaveBeenCalledWith("Collections");
			expect(printCollections).toHaveBeenCalledWith([
				{
					id: "c1",
					name: "Users API",
					requestCount: 4,
					variableId: "v1",
					createdTime: "2026-01-01",
				},
				{
					id: "c2",
					name: "Empty",
					requestCount: 0,
					variableId: "-",
					createdTime: "2026-01-04",
				},
			]);
		});

		it("counts requests recursively through nested folders", async () => {
			await listCollections({});

			const [rows] = vi.mocked(printCollections).mock.calls[0];
			expect(rows[0].requestCount).toBe(4);
		});

		it("does not print contents when no filter is given", async () => {
			await listCollections({});

			expect(printCollectionTree).not.toHaveBeenCalled();
			expect(printSection).not.toHaveBeenCalledWith("Contents");
		});

		it("filters by id and prints the matching collection's tree", async () => {
			await listCollections({ id: "c1" });

			const [rows] = vi.mocked(printCollections).mock.calls[0];
			expect(rows.map((r: any) => r.id)).toEqual(["c1"]);
			expect(printSection).toHaveBeenCalledWith("Contents");
			expect(printCollectionTree).toHaveBeenCalledWith(USERS_COLLECTION);
		});

		it("filters by name case-insensitively using a substring match", async () => {
			await listCollections({ name: "USERS" });

			const [rows] = vi.mocked(printCollections).mock.calls[0];
			expect(rows.map((r: any) => r.name)).toEqual(["Users API"]);
			expect(printCollectionTree).toHaveBeenCalledWith(USERS_COLLECTION);
		});

		it("prints no contents when the filter matches nothing", async () => {
			await listCollections({ name: "nothing-matches" });

			const [rows] = vi.mocked(printCollections).mock.calls[0];
			expect(rows).toEqual([]);
			expect(printCollectionTree).not.toHaveBeenCalled();
			expect(printSection).not.toHaveBeenCalledWith("Contents");
		});

		it("prefers the id filter when both id and name are given", async () => {
			await listCollections({ id: "c2", name: "Users" });

			const [rows] = vi.mocked(printCollections).mock.calls[0];
			expect(rows.map((r: any) => r.id)).toEqual(["c2"]);
		});

		it("prints the tree of each matching collection", async () => {
			await listCollections({ name: "e" });

			expect(printCollectionTree).toHaveBeenCalledTimes(2);
		});
	});

	describe("listFolders", () => {
		it("lists folders from every collection at any depth", async () => {
			await listFolders({});

			const [rows] = vi.mocked(printFolders).mock.calls[0];
			expect(rows.map((r: any) => r.id)).toEqual(["f1", "f2"]);
		});

		it("records the owning collection name and folder request count", async () => {
			await listFolders({});

			const [rows] = vi.mocked(printFolders).mock.calls[0];
			expect(rows[0]).toEqual({
				id: "f1",
				name: "Auth",
				collectionName: "Users API",
				requestCount: 2,
				createdTime: "2026-01-02",
			});
			expect(rows[1]).toMatchObject({
				id: "f2",
				requestCount: 1,
			});
		});

		it("filters folders by id", async () => {
			await listFolders({ id: "f2" });

			const [rows] = vi.mocked(printFolders).mock.calls[0];
			expect(rows.map((r: any) => r.id)).toEqual(["f2"]);
			expect(printFolderTree).toHaveBeenCalledWith(
				expect.objectContaining({ id: "f2" }),
				"Users API",
			);
		});

		it("filters folders by name case-insensitively", async () => {
			await listFolders({ name: "auth" });

			const [rows] = vi.mocked(printFolders).mock.calls[0];
			expect(rows.map((r: any) => r.name)).toEqual(["Auth"]);
		});

		it("prints no contents without a filter", async () => {
			await listFolders({});

			expect(printFolderTree).not.toHaveBeenCalled();
		});

		it("prints an empty list when there are no folders", async () => {
			vi.mocked(Col_Repository_GetAllCollections).mockResolvedValue([
				EMPTY_COLLECTION,
			] as never);

			await listFolders({});

			expect(printFolders).toHaveBeenCalledWith([]);
		});
	});

	describe("listVariables", () => {
		it("maps each variable to a row with active flag and item count", async () => {
			await listVariables({});

			expect(printVariables).toHaveBeenCalledWith([
				{
					id: "v1",
					name: "dev",
					active: true,
					varCount: 2,
					createdTime: "2026-01-05",
				},
				{
					id: "v2",
					name: "prod",
					active: false,
					varCount: 0,
					createdTime: "2026-01-06",
				},
			]);
		});

		it("reads variables with the CLI encryption key", async () => {
			await listVariables({});

			expect(Var_Repository_FindAll).toHaveBeenCalledWith("test-key");
			expect(cliConfig.encryptionKey).toBe("test-key");
		});

		it("filters variables by id and prints their items", async () => {
			await listVariables({ id: "v1" });

			const [rows] = vi.mocked(printVariables).mock.calls[0];
			expect(rows.map((r: any) => r.id)).toEqual(["v1"]);
			expect(printSection).toHaveBeenCalledWith("Contents");
			expect(printVariableItems).toHaveBeenCalledWith("dev", [
				{ key: "host" },
				{ key: "token" },
			]);
		});

		it("filters variables by name case-insensitively", async () => {
			await listVariables({ name: "PROD" });

			const [rows] = vi.mocked(printVariables).mock.calls[0];
			expect(rows.map((r: any) => r.name)).toEqual(["prod"]);
		});

		it("passes an empty item list when a variable has no data", async () => {
			await listVariables({ name: "prod" });

			expect(printVariableItems).toHaveBeenCalledWith("prod", []);
		});

		it("prints no contents without a filter", async () => {
			await listVariables({});

			expect(printVariableItems).not.toHaveBeenCalled();
		});
	});
});
