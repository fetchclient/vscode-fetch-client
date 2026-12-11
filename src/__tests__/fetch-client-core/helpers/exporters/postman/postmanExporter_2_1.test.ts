import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("uuid", () => ({
	v4: vi.fn(),
}));

import { v4 as uuidv4 } from "uuid";
import {
	InitialAuth,
	InitialBody,
	InitialPreFetch,
	InitialSetVar,
	InitialTest,
} from "../../../../../fetch-client-core/consts/initialValues.consts";
import { ExportBuilderPostman2_1 } from "../../../../../fetch-client-core/helpers/exporters/postman/postmanExporter_2_1";
import {
	ClientAuth,
	GrantType,
} from "../../../../../fetch-client-core/types/auth.types";
import {
	AuthType,
	Mode,
	POSTMAN_SCHEMA_V2_1,
	RequestObject,
	VariableType,
} from "../../../../../fetch-client-core/types/postman_2_1.types";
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
		params: [],
		headers: [],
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
			headers: [],
			preFetch: { requests: [] },
		},
		...overrides,
	};
}

describe("ExportBuilderPostman2_1", () => {
	const mockUuid = vi.mocked(uuidv4 as unknown as () => string);

	beforeEach(() => {
		vi.clearAllMocks();
		let counter = 0;
		mockUuid.mockImplementation(() => `pm-var-${++counter}`);
	});

	it("exports collection info, collection-level auth, and variables", () => {
		const col = makeCollection({
			name: "Default",
			settings: {
				auth: {
					...InitialAuth,
					authType: "bearertoken",
					password: "col-tok",
					tokenPrefix: "Bearer",
				},
				headers: [],
				preFetch: { requests: [] },
			},
		});
		const variable: IVariable = {
			id: "var-1",
			name: "Env",
			createdTime: "2026-01-01",
			modifiedTime: "2026-01-01",
			isActive: true,
			data: [
				{ isChecked: true, key: "host", value: "api.test" },
				{ isChecked: false, key: "debug", value: "0" },
				{ isChecked: true, key: "  ", value: "ignored" },
			],
		};

		const exported = ExportBuilderPostman2_1(
			col,
			makeApiRequestsMock([]),
			"",
			"",
			variable,
		);

		expect(exported.info._postman_id).toBe("col-1");
		expect(exported.info.name).toBe("Default Export");
		expect(exported.info.schema).toBe(POSTMAN_SCHEMA_V2_1);
		expect(exported.auth).toEqual({
			type: AuthType.Bearer,
			bearer: [{ key: "token", value: "col-tok", type: "string" }],
		});
		expect(exported.variable).toEqual([
			{
				id: "pm-var-1",
				key: "host",
				value: "api.test",
				type: VariableType.String,
				disabled: false,
				description: "",
			},
			{
				id: "pm-var-2",
				key: "debug",
				value: "0",
				type: VariableType.String,
				disabled: true,
				description: "",
			},
		]);
	});

	it("supports full, folder-only, single-request, and missing-DB-request fallback exports", () => {
		const r1 = makeRequest({ id: "req-1", name: "Login", method: "post" });
		const folder: IFolder = {
			id: "fld-1",
			name: "Auth",
			type: "folder",
			createdTime: "2026-01-01",
			modifiedTime: "2026-01-01",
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
			settings: {
				auth: { ...InitialAuth },
				headers: [
					{ isChecked: true, key: "X-Col", value: "col" },
					{ isChecked: true, key: "X-Folder", value: "overridden" },
				],
				preFetch: { requests: [] },
			},
			data: [
				folder,
				{
					id: "missing-req",
					name: "Ghost",
					method: "delete",
					url: "https://api.example.com/ghost",
					createdTime: "2026-01-01",
					modifiedTime: "2026-01-01",
				},
			],
		});

		const full = ExportBuilderPostman2_1(
			col,
			makeApiRequestsMock([r1]),
			"",
			"",
			null as unknown as IVariable,
		);
		expect(full.item).toHaveLength(2);
		expect(full.item[0].name).toBe("Auth");
		// inherit auth is omitted on folder
		expect(full.item[0].auth).toBeUndefined();
		expect((full.item[0].item![0].request as RequestObject).header).toEqual([
			{ key: "X-Col", value: "col" },
			{ key: "X-Folder", value: "1" },
		]);
		expect(full.item[1]).toEqual({
			name: "Ghost",
			request: { method: "DELETE", url: "https://api.example.com/ghost" },
		});

		const folderOnly = ExportBuilderPostman2_1(
			col,
			makeApiRequestsMock([r1]),
			"",
			"fld-1",
			null as unknown as IVariable,
		);
		expect(folderOnly.item).toHaveLength(1);
		expect(folderOnly.item[0].id).toBe("fld-1");

		const singleInFolder = ExportBuilderPostman2_1(
			col,
			makeApiRequestsMock([r1]),
			"req-1",
			"fld-1",
			null as unknown as IVariable,
		);
		expect(singleInFolder.item).toHaveLength(1);
		expect(singleInFolder.item[0].item).toHaveLength(1);

		const single = ExportBuilderPostman2_1(
			col,
			makeApiRequestsMock([r1]),
			"req-1",
			"",
			null as unknown as IVariable,
		);
		expect(single.item).toHaveLength(1);
		expect(single.item[0].id).toBe("req-1");
	});

	it("maps URL parts, atomic {{var}} tokens, path variables, and merged query params", () => {
		const req = makeRequest({
			url: "https://{{sub.host}}.example.com/{{apiVer}}/users/:userId?page=1&sort=asc",
			params: [
				{ isChecked: true, key: "sort", value: "desc" },
				{ isChecked: false, key: "debug", value: "true" },
			],
		});
		const col = makeCollection({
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

		const exported = ExportBuilderPostman2_1(
			col,
			makeApiRequestsMock([req]),
			"",
			"",
			null as unknown as IVariable,
		);
		const url = (exported.item[0].request as RequestObject).url as Record<
			string,
			unknown
		>;

		expect(url.protocol).toBe("https");
		expect(url.host).toEqual(["{{sub.host}}", "example", "com"]);
		expect(url.path).toEqual(["{{apiVer}}", "users", ":userId"]);
		expect(url.variable).toEqual([{ key: "userId" }]);
		expect(url.query).toEqual([
			{ key: "page", value: "1" },
			{ key: "sort", value: "desc" },
			{ key: "debug", value: "true", disabled: true },
		]);
		expect(url.raw).toBe(
			"https://{{sub.host}}.example.com/{{apiVer}}/users/:userId?page=1&sort=desc",
		);
	});

	it("maps all auth schemes including custom bearer prefix header injection", () => {
		const requests = [
			makeRequest({
				id: "a-inherit",
				auth: { ...InitialAuth, authType: "inherit" },
			}),
			makeRequest({
				id: "a-basic",
				auth: {
					...InitialAuth,
					authType: "basic",
					userName: "u",
					password: "p",
					showPwd: true,
				},
			}),
			makeRequest({
				id: "a-custom-bearer",
				auth: {
					...InitialAuth,
					authType: "bearertoken",
					password: "secret",
					tokenPrefix: "Token",
				},
			}),
			makeRequest({
				id: "a-apikey",
				auth: {
					...InitialAuth,
					authType: "apikey",
					userName: "api_key",
					password: "k1",
					addTo: "query",
				},
			}),
			makeRequest({
				id: "a-aws",
				auth: {
					...InitialAuth,
					authType: "aws",
					aws: {
						accessKey: "AK",
						secretAccessKey: "SK",
						region: "us-east-1",
						service: "s3",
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
						authorizationUrl: "",
						codeChallengeMethod: "S256" as never,
						clientAuth: ClientAuth.Body,
						clientId: "cid",
						clientSecret: "csec",
						grantType: GrantType.PWD_Crd,
						password: "pw",
						scope: "read",
						tokenName: "tok",
						tokenUrl: "https://auth/token",
						username: "usr",
						advancedOpt: { audience: "aud", resource: "res" },
					},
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

		const exported = ExportBuilderPostman2_1(
			col,
			makeApiRequestsMock(requests),
			"",
			"",
			null as unknown as IVariable,
		);
		const byId = Object.fromEntries(
			exported.item.map((i) => [i.id!, i.request as RequestObject]),
		);

		expect(byId["a-inherit"].auth).toBeUndefined();
		expect(byId["a-basic"].auth).toEqual({
			type: AuthType.Basic,
			basic: [
				{ key: "username", value: "u", type: "string" },
				{ key: "password", value: "p", type: "string" },
				{ key: "showPassword", value: true, type: "boolean" },
			],
		});
		expect(byId["a-custom-bearer"].auth).toEqual({ type: AuthType.Noauth });
		expect(byId["a-custom-bearer"].header).toContainEqual({
			key: "Authorization",
			value: "Token secret",
		});
		expect(byId["a-apikey"].auth).toEqual({
			type: AuthType.Apikey,
			apikey: [
				{ key: "key", value: "api_key", type: "string" },
				{ key: "value", value: "k1", type: "string" },
				{ key: "in", value: "query", type: "string" },
			],
		});
		expect(byId["a-aws"].auth?.type).toBe(AuthType.Awsv4);
		expect(byId["a-aws"].auth?.awsv4).toHaveLength(5);
		expect(byId["a-oauth"].auth?.type).toBe(AuthType.Oauth2);
		expect(byId["a-oauth"].auth?.oauth2).toEqual(
			expect.arrayContaining([
				{ key: "username", value: "usr", type: "string" },
				{ key: "password", value: "pw", type: "string" },
				{ key: "audience", value: "aud", type: "string" },
				{ key: "resource", value: "res", type: "string" },
			]),
		);
	});

	it("maps all body modes and injects Content-Type for raw and graphql when absent", () => {
		const requests = [
			makeRequest({
				id: "b-form",
				body: {
					...InitialBody,
					bodyType: "formdata",
					formdata: [
						{ isChecked: true, key: "name", value: "A", type: "text" },
						{ isChecked: false, key: "doc", value: "/a.pdf", type: "file" },
					],
				},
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
					raw: { data: '{"a":1}', lang: "json" },
				},
			}),
			makeRequest({
				id: "b-bin",
				body: {
					...InitialBody,
					bodyType: "binary",
					binary: {
						fileName: "/tmp/file.bin",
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
					graphql: { query: "{ me { id } }", variables: "not-json" },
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

		const exported = ExportBuilderPostman2_1(
			col,
			makeApiRequestsMock(requests),
			"",
			"",
			null as unknown as IVariable,
		);
		const byId = Object.fromEntries(
			exported.item.map((i) => [i.id!, i.request as RequestObject]),
		);

		expect(byId["b-form"].body).toEqual({
			mode: Mode.Formdata,
			formdata: [
				{ key: "name", type: "text", value: "A" },
				{ key: "doc", type: "file", src: "/a.pdf", disabled: true },
			],
		});
		expect(byId["b-url"].body).toEqual({
			mode: Mode.Urlencoded,
			urlencoded: [{ key: "k", value: "v", disabled: true }],
		});
		expect(byId["b-raw"].body).toEqual({
			mode: Mode.Raw,
			raw: '{"a":1}',
			options: { raw: { language: "json" } },
		});
		expect(byId["b-raw"].header).toContainEqual({
			key: "Content-Type",
			value: "application/json",
		});
		expect(byId["b-bin"].body).toEqual({
			mode: Mode.File,
			file: { src: "/tmp/file.bin" },
		});
		expect(byId["b-gql"].body).toEqual({
			mode: Mode.Graphql,
			graphql: { query: "{ me { id } }", variables: "{}" },
		});
		expect(byId["b-gql"].header).toContainEqual({
			key: "Content-Type",
			value: "application/json",
		});
	});

	it("generates Postman test and set-variable scripts", () => {
		const req = makeRequest({
			notes: "  Verify user  ",
			setvar: [
				{ parameter: "Response Body", key: "", variableName: "rawBody" },
				{ parameter: "JSON", key: "data[0].id", variableName: "firstId" },
				{ parameter: "JSON", key: "[0].name", variableName: "firstName" },
				{ parameter: "Header", key: "X-Token", variableName: "tok" },
				{ parameter: "Variable", key: "envKey", variableName: "copied" },
			],
			tests: [
				{ parameter: "Response Code", action: "equal", expectedValue: "200" },
				{ parameter: "Response Time", action: "<", expectedValue: "500" },
				{ parameter: "Response Body", action: "isJSON", expectedValue: "" },
				{
					parameter: "Header",
					customParameter: "X-Req",
					action: "contains",
					expectedValue: "abc",
				},
				{
					parameter: "JSON",
					customParameter: "items",
					action: "length",
					expectedValue: "3",
				},
				{
					parameter: "JSON",
					customParameter: "active",
					action: "type",
					expectedValue: "boolean",
				},
			],
		});
		const col = makeCollection({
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

		const exported = ExportBuilderPostman2_1(
			col,
			makeApiRequestsMock([req]),
			"",
			"",
			null as unknown as IVariable,
		);
		const item = exported.item[0];
		expect(item.description).toBe("Verify user");
		expect(item.event).toHaveLength(1);

		const exec = item.event![0].script!.exec as string[];
		expect(exec).toContain(
			'pm.collectionVariables.set("rawBody", pm.response.text());',
		);
		expect(exec).toContain(
			'pm.collectionVariables.set("firstId", pm.response.json().data[0].id);',
		);
		expect(exec).toContain(
			'pm.collectionVariables.set("firstName", pm.response.json()[0].name);',
		);
		expect(exec).toContain(
			'pm.collectionVariables.set("tok", pm.response.headers.get("X-Token"));',
		);
		expect(exec).toContain(
			'pm.collectionVariables.set("copied", pm.variables.get("envKey"));',
		);
		expect(exec).toContain("    pm.response.to.have.status(200);");
		expect(exec).toContain(
			"    pm.expect(pm.response.responseTime).to.be.at.below(500);",
		);
		expect(exec).toContain(
			"    pm.expect(function(){ pm.response.json(); }).to.not.throw();",
		);
		expect(exec).toContain(
			'    pm.expect(pm.response.headers.get("X-Req")).to.contain("abc");',
		);
		// const json = pm.response.json(); emitted only once for multiple JSON tests
		expect(
			exec.filter((line) => line === "const json = pm.response.json();"),
		).toHaveLength(1);
		expect(exec).toContain("    pm.expect(json.items.length).to.eql(3);");
		expect(exec).toContain('    pm.expect(json.active).to.be.a("boolean");');
	});
});
