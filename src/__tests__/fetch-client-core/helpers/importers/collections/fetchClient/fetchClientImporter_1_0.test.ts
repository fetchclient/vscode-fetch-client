import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock(
	"../../../../../../fetch-client-core/helpers/dateTime.helper",
	() => ({
		formatDate: vi.fn(() => "2026-01-01 00:00:00"),
	}),
);

vi.mock(
	"../../../../../../fetch-client-core/helpers/logger/logger",
	() => ({
		writeLog: vi.fn(),
	}),
);

vi.mock("uuid", () => ({
	v4: vi.fn(),
}));

import { v4 as uuidv4 } from "uuid";
import { InitialSettings } from "../../../../../../fetch-client-core/consts/initialValues.consts";
import { fetchClientImporter } from "../../../../../../fetch-client-core/helpers/importers/collections/fetchClient/fetchClientImporter_1_0";
import { writeLog } from "../../../../../../fetch-client-core/helpers/logger/logger";

describe("fetchClientImporter (v1.0)", () => {
	const mockUuid = vi.mocked(uuidv4 as unknown as () => string);
	const mockWriteLog = vi.mocked(writeLog);

	beforeEach(() => {
		vi.clearAllMocks();
		let counter = 0;
		mockUuid.mockImplementation(() => `uuid-${++counter}`);
	});

	it("imports a collection with root-level requests and default settings", () => {
		const rawCollection = {
			name: "Users API",
			data: [
				{
					id: "orig-req-1",
					name: "List Users",
					url: "https://api.example.com/users",
					method: "get",
					modifiedTime: "2025-05-01 10:00:00",
					params: [{ key: "page", value: "1", isChecked: true }],
					headers: [],
					auth: {
						authType: "noauth",
						userName: "",
						password: "",
						addTo: "queryparams",
						showPwd: false,
						tokenPrefix: "Bearer",
					},
					body: { bodyType: "none" },
					tests: [],
					setvar: [],
					notes: "Fetch users",
				},
			],
		} as unknown as Parameters<typeof fetchClientImporter>[0];

		const result = fetchClientImporter(rawCollection);

		expect(result).not.toBeNull();
		expect(result!.fcCollection).toEqual({
			id: "uuid-1",
			name: "Users API",
			createdTime: "2026-01-01 00:00:00",
			modifiedTime: "2026-01-01 00:00:00",
			variableId: "",
			data: [
				{
					id: "uuid-2",
					method: "get",
					name: "List Users",
					url: "https://api.example.com/users",
					createdTime: "2026-01-01 00:00:00",
					modifiedTime: "2026-01-01 00:00:00",
				},
			],
			settings: InitialSettings,
		});
		expect(result!.fcCollection.settings).not.toBe(InitialSettings);
		expect(result!.fcRequests).toHaveLength(1);
		expect(result!.fcRequests[0]).toMatchObject({
			id: "uuid-2",
			name: "List Users",
			url: "https://api.example.com/users",
			method: "get",
			createdTime: "2026-01-01 00:00:00",
			modifiedTime: "2026-01-01 00:00:00",
			notes: "Fetch users",
		});
	});

	it("imports nested folders recursively and deep-clones provided settings", () => {
		const collectionSettings = {
			...InitialSettings,
			headers: [{ key: "X-Col", value: "1", isChecked: true }],
		};
		const folderSettings = {
			...InitialSettings,
			headers: [{ key: "X-Folder", value: "2", isChecked: true }],
		};

		const rawCollection = {
			name: "Nested Collection",
			settings: collectionSettings,
			data: [
				{
					name: "Auth",
					type: "folder" as const,
					settings: folderSettings,
					data: [
						{
							name: "Nested",
							type: "folder" as const,
							data: [
								{
									name: "Login",
									url: "https://api.example.com/login",
									method: "post",
									modifiedTime: "2025-05-01 10:00:00",
									params: [],
									headers: [],
									auth: {
										authType: "noauth",
										userName: "",
										password: "",
										addTo: "queryparams",
										showPwd: false,
										tokenPrefix: "Bearer",
									},
									body: { bodyType: "none" },
									tests: [],
									setvar: [],
									notes: "",
								},
							],
						},
					],
				},
			],
		} as unknown as Parameters<typeof fetchClientImporter>[0];

		const result = fetchClientImporter(rawCollection);

		expect(result).not.toBeNull();
		expect(result!.fcCollection.id).toBe("uuid-1");
		expect(result!.fcCollection.settings).toEqual(collectionSettings);
		expect(result!.fcCollection.settings).not.toBe(collectionSettings);

		const topFolder = result!.fcCollection.data![0] as {
			id: string;
			name: string;
			type: string;
			settings: typeof folderSettings;
			data: Array<{
				id: string;
				name: string;
				type: string;
				settings: typeof InitialSettings;
				data: Array<{ id: string; name: string }>;
			}>;
		};
		expect(topFolder.id).toBe("uuid-2");
		expect(topFolder.name).toBe("Auth");
		expect(topFolder.type).toBe("folder");
		expect(topFolder.settings).toEqual(folderSettings);
		expect(topFolder.settings).not.toBe(folderSettings);

		const nestedFolder = topFolder.data[0];
		expect(nestedFolder.id).toBe("uuid-3");
		expect(nestedFolder.name).toBe("Nested");
		expect(nestedFolder.type).toBe("folder");
		expect(nestedFolder.settings).toEqual(InitialSettings);
		expect(nestedFolder.data).toEqual([
			{
				id: "uuid-4",
				method: "post",
				name: "Login",
				url: "https://api.example.com/login",
				createdTime: "2026-01-01 00:00:00",
				modifiedTime: "2026-01-01 00:00:00",
			},
		]);

		expect(result!.fcRequests).toHaveLength(1);
		expect(result!.fcRequests[0].id).toBe("uuid-4");
	});

	it("logs error and returns null when input data is invalid", () => {
		const result = fetchClientImporter(
			null as unknown as Parameters<typeof fetchClientImporter>[0],
		);

		expect(result).toBeNull();
		expect(mockWriteLog).toHaveBeenCalledTimes(1);
		expect(mockWriteLog).toHaveBeenCalledWith(
			expect.stringContaining("error::fetchClientImporter() -"),
		);
	});
});
