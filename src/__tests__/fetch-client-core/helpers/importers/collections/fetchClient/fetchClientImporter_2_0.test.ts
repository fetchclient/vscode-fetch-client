import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("../../../../../../fetch-client-core/helpers/dateTime.helper", () => ({
	formatDate: vi.fn(() => "2026-01-01 00:00:00"),
}));

vi.mock("../../../../../../fetch-client-core/helpers/logger/logger", () => ({
	writeLog: vi.fn(),
}));

vi.mock("uuid", () => ({
	v4: vi.fn(),
}));

import { v4 as uuidv4 } from "uuid";
import {
	fetchClientV2Importer,
	isFetchClientV2,
} from "../../../../../../fetch-client-core/helpers/importers/collections/fetchClient/fetchClientImporter_2_0";
import { writeLog } from "../../../../../../fetch-client-core/helpers/logger/logger";
import {
	ClientAuth,
	CodeChallengeMethod,
	GrantType,
} from "../../../../../../fetch-client-core/types/auth.types";
import {
	IExportRequest,
	IFetchClientExportV2,
} from "../../../../../../fetch-client-core/types/fetchClient_2_0_types";
import { IFolder } from "../../../../../../fetch-client-core/types/sidebar.types";

function makeBaseRequest(
	overrides: Partial<IExportRequest> = {},
): IExportRequest {
	return {
		id: "req-1",
		name: "Get Users",
		createdAt: "2026-01-01T00:00:00.000Z",
		order: 1,
		type: "request",
		method: "GET",
		url: "https://api.example.com/users",
		auth: { type: "noauth" },
		body: { type: "none" },
		...overrides,
	};
}

function makeBaseExport(
	overrides: Partial<IFetchClientExportV2> = {},
): IFetchClientExportV2 {
	return {
		schemaVersion: 2,
		metadata: {
			id: "col-1",
			name: "Sample Collection",
			createdAt: "2026-01-01T00:00:00.000Z",
			exportedAt: "2026-01-02T00:00:00.000Z",
			generator: "Fetch Client 2.0",
		},
		settings: {
			auth: { type: "noauth" },
		},
		items: [],
		...overrides,
	};
}

describe("isFetchClientV2", () => {
	it("returns true for a valid v2 export object", () => {
		expect(isFetchClientV2(makeBaseExport())).toBe(true);
	});

	it("returns false for non-objects, null, wrong schemaVersion, or missing metadata/items", () => {
		expect(isFetchClientV2(null)).toBe(false);
		expect(isFetchClientV2(undefined)).toBe(false);
		expect(isFetchClientV2("string")).toBe(false);
		expect(isFetchClientV2(123)).toBe(false);
		expect(isFetchClientV2({ ...makeBaseExport(), schemaVersion: 1 })).toBe(
			false,
		);
		expect(isFetchClientV2({ ...makeBaseExport(), schemaVersion: "2" })).toBe(
			false,
		);
		expect(isFetchClientV2({ ...makeBaseExport(), metadata: "bad" })).toBe(
			false,
		);
		expect(isFetchClientV2({ ...makeBaseExport(), items: {} })).toBe(false);
	});
});

describe("fetchClientV2Importer", () => {
	const mockUuid = vi.mocked(uuidv4 as unknown as () => string);
	const mockWriteLog = vi.mocked(writeLog);

	beforeEach(() => {
		vi.clearAllMocks();
		let counter = 0;
		mockUuid.mockImplementation(() => `new-uuid-${++counter}`);
	});

	it("generates new ids by default and preserves ids when preserveIds is true", () => {
		const exportData = makeBaseExport({
			items: [makeBaseRequest({ id: "old-req-1" })],
			variables: {
				id: "old-var-1",
				name: "Env Vars",
				items: [
					{ key: "baseUrl", value: "https://api.example.com", enabled: true },
				],
			},
		});

		const generated = fetchClientV2Importer(exportData, false);
		expect(generated).not.toBeNull();
		expect(generated!.fcCollection.id).toBe("new-uuid-2");
		expect(generated!.fcRequests[0].id).toBe("new-uuid-1");
		expect(generated!.fcVariables?.id).toBe("new-uuid-3");
		expect(generated!.fcCollection.variableId).toBe("new-uuid-3");

		const preserved = fetchClientV2Importer(exportData, true);
		expect(preserved).not.toBeNull();
		expect(preserved!.fcCollection.id).toBe("col-1");
		expect(preserved!.fcRequests[0].id).toBe("old-req-1");
		expect(preserved!.fcVariables?.id).toBe("old-var-1");
		expect(preserved!.fcCollection.variableId).toBe("old-var-1");
		expect(preserved!.fcVariables?.isActive).toBe(true);
		expect(preserved!.fcVariables?.data).toEqual([
			{ key: "baseUrl", value: "https://api.example.com", isChecked: true },
		]);
	});

	it("returns fcVariables as null when variables are omitted", () => {
		const result = fetchClientV2Importer(makeBaseExport());

		expect(result).not.toBeNull();
		expect(result!.fcVariables).toBeNull();
		expect(result!.fcCollection.variableId).toBe("");
	});

	it("reconstructs nested folders and sorts root and child items by order", () => {
		const exportData = makeBaseExport({
			items: [
				makeBaseRequest({ id: "r-root-2", name: "Root Second", order: 2 }),
				{
					id: "f-1",
					name: "Folder One",
					createdAt: "2026-01-01T00:00:00.000Z",
					order: 1,
					type: "folder",
					defaults: {
						auth: { type: "inherit" },
						headers: [{ key: "X-Folder", value: "yes", enabled: true }],
					},
				},
				makeBaseRequest({
					id: "r-child-2",
					name: "Child Second",
					parentId: "f-1",
					order: 2,
					method: "POST",
				}),
				makeBaseRequest({
					id: "r-child-1",
					name: "Child First",
					parentId: "f-1",
					order: 1,
					method: "DELETE",
				}),
			],
		});

		const result = fetchClientV2Importer(exportData, true);

		expect(result).not.toBeNull();
		expect(result!.fcCollection.data).toHaveLength(2);
		const folder = result!.fcCollection.data![0] as IFolder;
		expect(folder.id).toBe("f-1");
		expect(folder.type).toBe("folder");
		expect(folder.settings.auth.authType).toBe("inherit");
		expect(folder.settings.headers).toEqual([
			{ key: "X-Folder", value: "yes", isChecked: true },
			{ key: "", value: "", isChecked: false },
		]);
		expect(folder.data!.map((item) => item.id)).toEqual([
			"r-child-1",
			"r-child-2",
		]);
		expect(result!.fcCollection.data![1].id).toBe("r-root-2");
		expect(result!.fcRequests.map((r) => [r.id, r.method])).toEqual([
			["r-child-1", "delete"],
			["r-child-2", "post"],
			["r-root-2", "get"],
		]);
	});

	it("maps all supported auth types", () => {
		const exportData = makeBaseExport({
			items: [
				makeBaseRequest({ id: "a-none", order: 1, auth: { type: "noauth" } }),
				makeBaseRequest({
					id: "a-inherit",
					order: 2,
					auth: { type: "inherit" },
				}),
				makeBaseRequest({
					id: "a-basic",
					order: 3,
					auth: {
						type: "basic",
						credentials: { username: "alice", password: "secret" },
					},
				}),
				makeBaseRequest({
					id: "a-bearer",
					order: 4,
					auth: {
						type: "bearertoken",
						credentials: { token: "jwt-123", prefix: "Token" },
					},
				}),
				makeBaseRequest({
					id: "a-apikey",
					order: 5,
					auth: {
						type: "apikey",
						credentials: { key: "x-api-key", value: "k-123", addTo: "header" },
					},
				}),
				makeBaseRequest({
					id: "a-aws",
					order: 6,
					auth: {
						type: "aws",
						credentials: {
							service: "s3",
							region: "us-east-1",
							accessKey: "AKIA",
							secretAccessKey: "SECRET",
						},
					},
				}),
				makeBaseRequest({
					id: "a-oauth2",
					order: 7,
					auth: {
						type: "oauth2",
						credentials: {
							tokenName: "access_token",
							tokenUrl: "https://auth.example.com/token",
							clientId: "cid",
							clientSecret: "csec",
							scope: "read",
							grantType: "client_credentials",
							clientAuth: "header",
							advanced: { audience: "api://default" },
						},
					},
				}),
			],
		});

		const result = fetchClientV2Importer(exportData, true)!;
		const byId = new Map(result.fcRequests.map((r) => [r.id, r.auth]));

		expect(byId.get("a-none")?.authType).toBe("noauth");
		expect(byId.get("a-inherit")?.authType).toBe("inherit");
		expect(byId.get("a-basic")).toMatchObject({
			authType: "basic",
			userName: "alice",
			password: "secret",
		});
		expect(byId.get("a-bearer")).toMatchObject({
			authType: "bearertoken",
			password: "jwt-123",
			tokenPrefix: "Token",
		});
		expect(byId.get("a-apikey")).toMatchObject({
			authType: "apikey",
			userName: "x-api-key",
			password: "k-123",
			addTo: "header",
		});
		expect(byId.get("a-aws")?.aws).toEqual({
			service: "s3",
			region: "us-east-1",
			accessKey: "AKIA",
			secretAccessKey: "SECRET",
			sessionToken: "",
		});
		expect(byId.get("a-oauth2")?.oauth).toEqual({
			authorizationUrl: "",
			codeChallengeMethod: CodeChallengeMethod.S256,
			clientAuth: ClientAuth.Header,
			clientId: "cid",
			clientSecret: "csec",
			grantType: GrantType.Client_Crd,
			scope: "read",
			tokenName: "access_token",
			tokenUrl: "https://auth.example.com/token",
			username: "",
			password: "",
			advancedOpt: { audience: "api://default", resource: "" },
		});
	});

	it("maps all supported body types with scaffold defaults", () => {
		const exportData = makeBaseExport({
			items: [
				makeBaseRequest({ id: "b-none", order: 1, body: { type: "none" } }),
				makeBaseRequest({
					id: "b-form",
					order: 2,
					body: {
						type: "formdata",
						fields: [{ key: "file", value: "a.png", enabled: true }],
					},
				}),
				makeBaseRequest({
					id: "b-url",
					order: 3,
					body: {
						type: "formurlencoded",
						fields: [{ key: "a", value: "1", enabled: false }],
					},
				}),
				makeBaseRequest({
					id: "b-raw",
					order: 4,
					body: { type: "raw", content: '{"ok":true}', language: "json" },
				}),
				makeBaseRequest({
					id: "b-bin",
					order: 5,
					body: {
						type: "binary",
						fileName: "doc.pdf",
						contentType: "application/pdf",
						contentTypeOption: "auto",
					},
				}),
				makeBaseRequest({
					id: "b-gql",
					order: 6,
					body: {
						type: "graphql",
						query: "{ users { id } }",
						variables: '{"limit":10}',
					},
				}),
			],
		});

		const result = fetchClientV2Importer(exportData, true)!;
		const byId = new Map(result.fcRequests.map((r) => [r.id, r.body]));

		expect(byId.get("b-none")?.bodyType).toBe("none");
		expect(byId.get("b-form")).toMatchObject({
			bodyType: "formdata",
			formdata: [
				{ key: "file", value: "a.png", isChecked: true },
				{ key: "", value: "", isChecked: false },
			],
		});
		expect(byId.get("b-url")).toMatchObject({
			bodyType: "formurlencoded",
			urlencoded: [
				{ key: "a", value: "1", isChecked: false },
				{ key: "", value: "", isChecked: false },
			],
		});
		expect(byId.get("b-raw")).toMatchObject({
			bodyType: "raw",
			raw: { data: '{"ok":true}', lang: "json" },
		});
		expect(byId.get("b-bin")).toMatchObject({
			bodyType: "binary",
			binary: {
				fileName: "doc.pdf",
				data: {},
				contentTypeOption: "auto",
			},
		});
		expect(byId.get("b-gql")).toMatchObject({
			bodyType: "graphql",
			graphql: { query: "{ users { id } }", variables: '{"limit":10}' },
		});
	});

	it("maps assertions, variable extractors, and empty placeholders", () => {
		const exportData = makeBaseExport({
			items: [
				makeBaseRequest({
					id: "r-tests",
					assertions: [
						{
							source: "response.status",
							action: "equal",
							expectedValue: "200",
						},
						{
							source: "response.body",
							action: "contains",
							expectedValue: "ok",
						},
						{ source: "response.duration", action: "<", expectedValue: "500" },
						{
							source: "headers.Content-Type",
							action: "contains",
							expectedValue: "json",
						},
						{
							source: "headers.Content-Length",
							action: ">",
							expectedValue: "0",
						},
						{
							source: "headers.Content-Encoding",
							action: "equal",
							expectedValue: "gzip",
						},
						{
							source: "headers.custom",
							path: "X-Req-Id",
							action: "equal",
							expectedValue: "abc",
						},
						{
							source: "body.jsonPath",
							path: "$.id",
							action: "equal",
							expectedValue: "42",
						},
						{
							source: "variable",
							path: "token",
							action: "notEqual",
							expectedValue: "",
						},
					],
					variableExtractors: [
						{
							source: "body.jsonPath",
							path: "$.token",
							variableName: "authToken",
						},
						{ source: "response.status", variableName: "lastStatus" },
					],
				}),
				makeBaseRequest({ id: "r-empty", order: 2 }),
			],
		});

		const result = fetchClientV2Importer(exportData, true)!;
		const withTests = result.fcRequests.find((r) => r.id === "r-tests")!;
		const emptyReq = result.fcRequests.find((r) => r.id === "r-empty")!;

		expect(withTests.tests).toEqual([
			{ parameter: "Response Code", action: "equal", expectedValue: "200" },
			{ parameter: "Response Body", action: "contains", expectedValue: "ok" },
			{ parameter: "Response Time", action: "<", expectedValue: "500" },
			{ parameter: "Content-Type", action: "contains", expectedValue: "json" },
			{ parameter: "Content-Length", action: ">", expectedValue: "0" },
			{ parameter: "Content-Encoding", action: "equal", expectedValue: "gzip" },
			{
				parameter: "Header",
				customParameter: "X-Req-Id",
				action: "equal",
				expectedValue: "abc",
			},
			{
				parameter: "JSON",
				customParameter: "$.id",
				action: "equal",
				expectedValue: "42",
			},
			{
				parameter: "Variable",
				customParameter: "token",
				action: "notEqual",
				expectedValue: "",
			},
			{ parameter: "", action: "", expectedValue: "" },
		]);

		expect(withTests.setvar).toEqual([
			{ parameter: "JSON", key: "$.token", variableName: "authToken" },
			{ parameter: "Response Code", key: "", variableName: "lastStatus" },
			{ parameter: "", key: "", variableName: "" },
		]);

		expect(emptyReq.tests).toEqual([
			{ parameter: "", action: "", expectedValue: "" },
		]);
		expect(emptyReq.setvar).toEqual([
			{ parameter: "", key: "", variableName: "" },
		]);
		expect(emptyReq.params).toEqual([{ key: "", value: "", isChecked: false }]);
		expect(emptyReq.headers).toEqual([
			{ key: "", value: "", isChecked: false },
		]);
		expect(emptyReq.notes).toBe("");
	});

	it("rewrites preRunRequests ids, resolves parentId/colId, and drops missing targets", () => {
		const exportData = makeBaseExport({
			settings: {
				auth: { type: "noauth" },
				preRunRequests: [
					{ requestId: "old-root-req", order: 1 },
					{ requestId: "missing-req", order: 2 },
				],
			},
			items: [
				{
					id: "old-folder",
					name: "Auth Folder",
					createdAt: "2026-01-01T00:00:00.000Z",
					order: 1,
					type: "folder",
					defaults: { auth: { type: "inherit" } },
				},
				makeBaseRequest({
					id: "old-folder-req",
					name: "Login",
					parentId: "old-folder",
					order: 1,
				}),
				makeBaseRequest({
					id: "old-root-req",
					name: "Profile",
					order: 2,
					preRunRequests: [
						{
							requestId: "old-folder-req",
							order: 1,
							condition: {
								source: "body.jsonPath",
								path: "$.ok",
								action: "equal",
								expectedValue: "true",
							},
						},
						{ requestId: "stale-id", order: 2 },
					],
				}),
			],
		});

		const result = fetchClientV2Importer(exportData, false)!;
		// Pass 1 uuid order: old-folder -> uuid-1, old-folder-req -> uuid-2, old-root-req -> uuid-3
		// Collection uuid -> uuid-4
		expect(result.fcCollection.id).toBe("new-uuid-4");
		expect(result.fcCollection.settings.preFetch).toEqual({
			requests: [
				{
					reqId: "new-uuid-3",
					parentId: "",
					colId: "new-uuid-4",
					order: 1,
					condition: [{ parameter: "", action: "", expectedValue: "" }],
				},
			],
		});

		const profileReq = result.fcRequests.find((r) => r.name === "Profile")!;
		expect(profileReq.preFetch).toEqual({
			requests: [
				{
					reqId: "new-uuid-2",
					parentId: "new-uuid-1",
					colId: "new-uuid-4",
					order: 1,
					condition: [
						{
							parameter: "JSON",
							customParameter: "$.ok",
							action: "equal",
							expectedValue: "true",
						},
					],
				},
			],
		});
	});

	it("logs error and returns null when import throws", () => {
		const result = fetchClientV2Importer(
			null as unknown as IFetchClientExportV2,
		);

		expect(result).toBeNull();
		expect(mockWriteLog).toHaveBeenCalledTimes(1);
		expect(mockWriteLog).toHaveBeenCalledWith(
			expect.stringContaining("error::fetchClientV2Importer() -"),
		);
	});
});
