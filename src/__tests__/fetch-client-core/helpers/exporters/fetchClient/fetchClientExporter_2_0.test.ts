import { describe, expect, it } from "vitest";
import {
	InitialAuth,
	InitialBody,
	InitialPreFetch,
	InitialSetVar,
	InitialTest,
} from "../../../../../fetch-client-core/consts/initialValues.consts";
import { ExportBuilderV2 } from "../../../../../fetch-client-core/helpers/exporters/fetchClient/fetchClientExporter_2_0";
import {
	ClientAuth,
	CodeChallengeMethod,
	GrantType,
} from "../../../../../fetch-client-core/types/auth.types";
import {
	IExportFolder,
	IExportRequest,
} from "../../../../../fetch-client-core/types/fetchClient_2_0_types";
import { IRequestModel } from "../../../../../fetch-client-core/types/request.types";
import {
	ICollections,
	IFolder,
	IVariable,
} from "../../../../../fetch-client-core/types/sidebar.types";

function makeApiRequestsMock(
	requests: IRequestModel[],
): Collection<IRequestModel> {
	return {
		chain: () => ({
			find: (query: { id?: { $in?: string[] } }) => ({
				data: () => {
					const ids = query.id?.$in ?? [];
					return requests.filter((r) => ids.includes(r.id));
				},
			}),
		}),
	} as unknown as Collection<IRequestModel>;
}

function makeRequest(overrides: Partial<IRequestModel> = {}): IRequestModel {
	return {
		id: "req-1",
		name: "Get Users",
		url: "https://api.example.com/users",
		method: "get",
		createdTime: "2026-01-01T00:00:00.000Z",
		modifiedTime: "2026-01-01T00:00:00.000Z",
		params: [{ isChecked: false, key: "", value: "" }],
		headers: [{ isChecked: false, key: "", value: "" }],
		auth: { ...InitialAuth },
		body: { ...InitialBody },
		tests: [...InitialTest],
		setvar: [...InitialSetVar],
		preFetch: { ...InitialPreFetch, requests: [] },
		notes: "",
		...overrides,
	};
}

function makeCollection(overrides: Partial<ICollections> = {}): ICollections {
	return {
		id: "col-1",
		name: "Shop API",
		createdTime: "2026-01-01T00:00:00.000Z",
		modifiedTime: "2026-01-01T00:00:00.000Z",
		variableId: "",
		data: [],
		settings: {
			auth: { ...InitialAuth },
			headers: [{ isChecked: false, key: "", value: "" }],
			preFetch: { requests: [] },
		},
		...overrides,
	};
}

describe("ExportBuilderV2", () => {
	it("exports full collection metadata, renames Default collection, and maps variables", () => {
		const req = makeRequest();
		const col = makeCollection({
			name: " default ",
			createdTime: "not-a-valid-date",
			data: [
				{
					id: req.id,
					name: req.name,
					method: req.method,
					url: req.url,
					createdTime: req.createdTime,
					modifiedTime: req.modifiedTime,
				},
			],
		});
		const variable: IVariable = {
			id: "var-1",
			name: "Prod",
			createdTime: "2026-01-01T00:00:00.000Z",
			modifiedTime: "2026-01-01T00:00:00.000Z",
			isActive: true,
			data: [{ isChecked: false, key: "baseUrl", value: "https://api.test" }],
		};

		const exported = ExportBuilderV2(
			col,
			makeApiRequestsMock([req]),
			"",
			"",
			variable,
		);

		expect(exported.schemaVersion).toBe(2);
		expect(exported.metadata.id).toBe("col-1");
		expect(exported.metadata.name).toBe("Default Export");
		expect(exported.metadata.createdAt).toBe("not-a-valid-date");
		expect(exported.metadata.generator).toMatch(/^Fetch Client /);
		expect(exported.variables).toEqual({
			id: "var-1",
			name: "Prod",
			items: [{ key: "baseUrl", value: "https://api.test", enabled: true }],
		});
		expect(exported.items).toHaveLength(1);
	});

	it("flattens nested folders, exports folder-only scope, and throws when folderId is missing", () => {
		const r1 = makeRequest({ id: "req-1", name: "Login", method: "post" });
		const r2 = makeRequest({ id: "req-2", name: "Root Ping" });
		const folder: IFolder = {
			id: "fld-1",
			name: "Auth",
			type: "folder",
			createdTime: "2026-01-01T00:00:00.000Z",
			modifiedTime: "2026-01-01T00:00:00.000Z",
			settings: {
				auth: { ...InitialAuth, authType: "inherit" },
				headers: [{ isChecked: true, key: "X-Folder", value: "1" }],
				preFetch: { requests: [] },
			},
			data: [
				{
					id: r1.id,
					name: r1.name,
					method: r1.method,
					url: r1.url,
					createdTime: r1.createdTime,
					modifiedTime: r1.modifiedTime,
				},
			],
		};
		const col = makeCollection({
			data: [
				folder,
				{
					id: r2.id,
					name: r2.name,
					method: r2.method,
					url: r2.url,
					createdTime: r2.createdTime,
					modifiedTime: r2.modifiedTime,
				},
			],
		});

		const full = ExportBuilderV2(
			col,
			makeApiRequestsMock([r1, r2]),
			"",
			"",
			null as unknown as IVariable,
		);
		expect(full.variables).toBeNull();
		expect(full.items).toHaveLength(3);
		expect(full.items[0]).toMatchObject({
			id: "fld-1",
			type: "folder",
			order: 1,
		});
		expect((full.items[0] as IExportFolder).defaults.headers).toEqual([
			{ key: "X-Folder", value: "1", enabled: true },
		]);
		expect(full.items[1]).toMatchObject({
			id: "req-1",
			parentId: "fld-1",
			order: 1,
			method: "POST",
		});
		expect(full.items[2]).toMatchObject({ id: "req-2", order: 2 });

		const folderOnly = ExportBuilderV2(
			col,
			makeApiRequestsMock([r1, r2]),
			"",
			"fld-1",
			null as unknown as IVariable,
		);
		expect(folderOnly.items).toHaveLength(2);
		expect(folderOnly.items.map((i) => i.id)).toEqual(["fld-1", "req-1"]);

		expect(() =>
			ExportBuilderV2(
				col,
				makeApiRequestsMock([r1]),
				"",
				"missing-fld",
				null as unknown as IVariable,
			),
		).toThrow('Item with id "missing-fld" not found.');
	});

	it("exports a single request standalone (omitting preRunRequests) or wrapped in a folder, and prunes dangling preRunRequests", () => {
		const r1 = makeRequest({
			id: "req-1",
			preFetch: {
				requests: [
					{
						reqId: "req-2",
						parentId: "",
						colId: "",
						order: 1,
						condition: [
							{
								parameter: "Response Code",
								action: "equal",
								expectedValue: "200",
							},
						],
					},
					{
						reqId: "external-req",
						parentId: "",
						colId: "",
						order: 2,
						condition: [],
					},
				],
			},
		});
		const r2 = makeRequest({ id: "req-2", name: "Setup" });
		const folder: IFolder = {
			id: "fld-1",
			name: "Auth",
			type: "folder",
			createdTime: "2026-01-01T00:00:00.000Z",
			modifiedTime: "2026-01-01T00:00:00.000Z",
			settings: {
				auth: { ...InitialAuth },
				headers: [],
				preFetch: {
					requests: [
						{
							reqId: "req-1",
							parentId: "",
							colId: "",
							order: 1,
							condition: [],
						},
						{
							reqId: "external-req",
							parentId: "",
							colId: "",
							order: 2,
							condition: [],
						},
					],
				},
			},
			data: [
				{
					id: r1.id,
					name: r1.name,
					method: r1.method,
					url: r1.url,
					createdTime: r1.createdTime,
					modifiedTime: r1.modifiedTime,
				},
				{
					id: r2.id,
					name: r2.name,
					method: r2.method,
					url: r2.url,
					createdTime: r2.createdTime,
					modifiedTime: r2.modifiedTime,
				},
			],
		};
		const col = makeCollection({
			settings: {
				auth: { ...InitialAuth },
				headers: [],
				preFetch: {
					requests: [
						{
							reqId: "external-req",
							parentId: "",
							colId: "",
							order: 1,
							condition: [],
						},
					],
				},
			},
			data: [folder],
		});

		// Full export prunes external-req everywhere
		const full = ExportBuilderV2(
			col,
			makeApiRequestsMock([r1, r2]),
			"",
			"",
			null as unknown as IVariable,
		);
		expect(full.settings.preRunRequests).toBeUndefined();
		expect((full.items[0] as IExportFolder).defaults.preRunRequests).toEqual([
			{ requestId: "req-1", order: 1 },
		]);
		expect((full.items[1] as IExportRequest).preRunRequests).toEqual([
			{
				requestId: "req-2",
				order: 1,
				condition: {
					source: "response.status",
					action: "equal",
					expectedValue: "200",
				},
			},
		]);

		// Single request standalone deletes preRunRequests
		const single = ExportBuilderV2(
			col,
			makeApiRequestsMock([r1]),
			"req-1",
			"",
			null as unknown as IVariable,
		);
		expect(single.items).toHaveLength(1);
		expect((single.items[0] as IExportRequest).preRunRequests).toBeUndefined();

		// Single request wrapped in folder
		const singleInFolder = ExportBuilderV2(
			col,
			makeApiRequestsMock([r1]),
			"req-1",
			"fld-1",
			null as unknown as IVariable,
		);
		expect(singleInFolder.items).toHaveLength(2);
		expect(singleInFolder.items[1]).toMatchObject({
			id: "req-1",
			parentId: "fld-1",
		});

		expect(() =>
			ExportBuilderV2(
				col,
				makeApiRequestsMock([r1]),
				"req-1",
				"missing-fld",
				null as unknown as IVariable,
			),
		).toThrow('Item with id "missing-fld" not found.');
	});

	it("maps all auth types (basic, bearertoken, apikey, aws, oauth2, inherit, unknown)", () => {
		const requests = [
			makeRequest({
				id: "a-basic",
				auth: {
					...InitialAuth,
					authType: "basic",
					userName: "u",
					password: "p",
				},
			}),
			makeRequest({
				id: "a-bearer",
				auth: {
					...InitialAuth,
					authType: "bearertoken",
					password: "tok",
					tokenPrefix: "JWT",
				},
			}),
			makeRequest({
				id: "a-apikey",
				auth: {
					...InitialAuth,
					authType: "apikey",
					userName: "X-Key",
					password: "val",
					addTo: "header",
				},
			}),
			makeRequest({
				id: "a-aws",
				auth: {
					...InitialAuth,
					authType: "aws",
					aws: {
						service: "s3",
						region: "us-east-1",
						accessKey: "AK",
						secretAccessKey: "SK",
						sessionToken: "ST",
					},
				},
			}),
			makeRequest({
				id: "a-oauth",
				auth: {
					...InitialAuth,
					authType: "oauth2",
					oauth: {
						authorizationUrl: "https://auth/authorize",
						codeChallengeMethod: CodeChallengeMethod.S256,
						clientAuth: ClientAuth.Header,
						clientId: "cid",
						clientSecret: "csec",
						grantType: GrantType.Authorization_Code_PKCE,
						password: "",
						scope: "read",
						tokenName: "access_token",
						tokenUrl: "https://auth/token",
						username: "",
						advancedOpt: { audience: "aud", resource: "res" },
					},
				},
			}),
			makeRequest({
				id: "a-unknown",
				auth: { ...InitialAuth, authType: "custom-unknown" },
			}),
		];

		const col = makeCollection({
			data: requests.map((r) => ({
				id: r.id,
				name: r.name,
				method: r.method,
				url: r.url,
				createdTime: r.createdTime,
				modifiedTime: r.modifiedTime,
			})),
		});

		const exported = ExportBuilderV2(
			col,
			makeApiRequestsMock(requests),
			"",
			"",
			null as unknown as IVariable,
		);
		const byId = Object.fromEntries(
			(exported.items as IExportRequest[]).map((r) => [r.id, r.auth]),
		);

		expect(byId["a-basic"]).toEqual({
			type: "basic",
			credentials: { username: "u", password: "p" },
		});
		expect(byId["a-bearer"]).toEqual({
			type: "bearertoken",
			credentials: { token: "tok", prefix: "JWT" },
		});
		expect(byId["a-apikey"]).toEqual({
			type: "apikey",
			credentials: { key: "X-Key", value: "val", addTo: "header" },
		});
		expect(byId["a-aws"]).toEqual({
			type: "aws",
			credentials: {
				service: "s3",
				region: "us-east-1",
				accessKey: "AK",
				secretAccessKey: "SK",
				sessionToken: "ST",
			},
		});
		expect(byId["a-oauth"]).toEqual({
			type: "oauth2",
			credentials: {
				authorizationUrl: "https://auth/authorize",
				codeChallengeMethod: CodeChallengeMethod.S256,
				tokenName: "access_token",
				tokenUrl: "https://auth/token",
				clientId: "cid",
				clientSecret: "csec",
				scope: "read",
				grantType: GrantType.Authorization_Code_PKCE,
				clientAuth: ClientAuth.Header,
				advanced: { audience: "aud", resource: "res" },
			},
		});
		expect(byId["a-unknown"]).toEqual({ type: "noauth" });
	});

	it("maps all body types, assertions, variable extractors, and notes", () => {
		const requests = [
			makeRequest({
				id: "b-form",
				notes: "  Important note  ",
				body: {
					...InitialBody,
					bodyType: "formdata",
					formdata: [
						{ isChecked: true, key: "name", value: "Alice", type: "Text" },
						{ isChecked: false, key: "", value: "", type: "Text" },
					],
				},
				tests: [
					{
						parameter: "Response Code",
						action: "equal",
						expectedValue: "200",
					},
					{
						parameter: "Header",
						customParameter: "X-Req-Id",
						action: "contains",
						expectedValue: "abc",
					},
					{
						parameter: "JSON",
						customParameter: "data.id",
						action: "equal",
						expectedValue: "42",
					},
					{ parameter: "", action: "", expectedValue: "" },
				],
				setvar: [
					{
						parameter: "JSON",
						key: "token",
						variableName: "authToken",
					},
					{ parameter: "", key: "", variableName: "" },
				],
			}),
			makeRequest({
				id: "b-url",
				body: {
					...InitialBody,
					bodyType: "formurlencoded",
					urlencoded: [{ isChecked: false, key: "k", value: "v" }],
				},
			}),
			makeRequest({
				id: "b-raw",
				body: {
					...InitialBody,
					bodyType: "raw",
					raw: { data: '{"ok":true}', lang: "json" },
				},
			}),
			makeRequest({
				id: "b-bin-auto",
				body: {
					...InitialBody,
					bodyType: "binary",
					binary: {
						fileName: "/tmp/payload.json",
						data: {},
						contentTypeOption: "auto",
					},
				},
			}),
			makeRequest({
				id: "b-bin-manual",
				body: {
					...InitialBody,
					bodyType: "binary",
					binary: {
						fileName: "/tmp/payload.json",
						data: {},
						contentTypeOption: "manual",
					},
				},
			}),
			makeRequest({
				id: "b-gql",
				body: {
					...InitialBody,
					bodyType: "graphql",
					graphql: { query: "{ me { id } }", variables: "{}" },
				},
			}),
		];

		const col = makeCollection({
			data: requests.map((r) => ({
				id: r.id,
				name: r.name,
				method: r.method,
				url: r.url,
				createdTime: r.createdTime,
				modifiedTime: r.modifiedTime,
			})),
		});

		const exported = ExportBuilderV2(
			col,
			makeApiRequestsMock(requests),
			"",
			"",
			null as unknown as IVariable,
		);
		const byId = Object.fromEntries(
			(exported.items as IExportRequest[]).map((r) => [r.id, r]),
		);

		expect(byId["b-form"].notes).toBe("Important note");
		expect(byId["b-form"].body).toEqual({
			type: "formdata",
			fields: [{ key: "name", value: "Alice", enabled: true }],
		});
		expect(byId["b-form"].assertions).toEqual([
			{ source: "response.status", action: "equal", expectedValue: "200" },
			{
				source: "headers.custom",
				path: "X-Req-Id",
				action: "contains",
				expectedValue: "abc",
			},
			{
				source: "body.jsonPath",
				path: "data.id",
				action: "equal",
				expectedValue: "42",
			},
		]);
		expect(byId["b-form"].variableExtractors).toEqual([
			{
				source: "body.jsonPath",
				path: "token",
				variableName: "authToken",
			},
		]);

		expect(byId["b-url"].body).toEqual({
			type: "formurlencoded",
			fields: [{ key: "k", value: "v", enabled: false }],
		});
		expect(byId["b-raw"].body).toEqual({
			type: "raw",
			content: '{"ok":true}',
			language: "json",
		});
		expect(byId["b-bin-auto"].body).toEqual({
			type: "binary",
			fileName: "/tmp/payload.json",
			contentType: "application/json",
			contentTypeOption: "auto",
		});
		expect(byId["b-bin-manual"].body).toEqual({
			type: "binary",
			fileName: "/tmp/payload.json",
			contentType: "application/octet-stream",
			contentTypeOption: "manual",
		});
		expect(byId["b-gql"].body).toEqual({
			type: "graphql",
			query: "{ me { id } }",
			variables: "{}",
		});
	});
});
