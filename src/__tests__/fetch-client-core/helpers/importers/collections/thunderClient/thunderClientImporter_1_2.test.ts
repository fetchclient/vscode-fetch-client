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
	InitialAuth,
	InitialBody,
	InitialRequestHeaders,
	InitialSettings,
} from "../../../../../../fetch-client-core/consts/initialValues.consts";
import {
	ThunderClientImport,
	thunderClientImporter,
} from "../../../../../../fetch-client-core/helpers/importers/collections/thunderClient/thunderClientImporter_1_2";
import { writeLog } from "../../../../../../fetch-client-core/helpers/logger/logger";
import {
	ClientAuth,
	GrantType,
} from "../../../../../../fetch-client-core/types/auth.types";
import { IFolder } from "../../../../../../fetch-client-core/types/sidebar.types";
import {
	BodyEntity,
	RequestsEntity,
	ThunderClient_Schema_1_2,
} from "../../../../../../fetch-client-core/types/thunderClient_1_2_types";

function makeBaseCollection(
	overrides: Partial<ThunderClient_Schema_1_2> = {},
): ThunderClient_Schema_1_2 {
	return {
		clientName: "Thunder Client",
		collectionName: "Orders API",
		collectionId: "tc-col-1",
		dateExported: "2026-01-01T00:00:00.000Z",
		version: "1.2",
		folders: [],
		requests: [],
		settings: {
			auth: { type: "none" },
			headers: [],
		},
		ref: "",
		...overrides,
	};
}

function makeBaseRequest(
	overrides: Partial<RequestsEntity> = {},
): RequestsEntity {
	return {
		_id: "tc-req-1",
		colId: "tc-col-1",
		containerId: "",
		name: "Get Orders",
		url: "https://api.example.com/orders",
		method: "GET",
		sortNum: 10000,
		created: "2026-01-01T00:00:00.000Z",
		modified: "2026-01-01T00:00:00.000Z",
		...overrides,
	};
}

describe("thunderClientImporter (v1.2)", () => {
	const mockUuid = vi.mocked(uuidv4 as unknown as () => string);
	const mockWriteLog = vi.mocked(writeLog);

	beforeEach(() => {
		vi.clearAllMocks();
		let counter = 0;
		mockUuid.mockImplementation(() => `tc-uuid-${++counter}`);
	});

	it("returns null and logs on invalid JSON, and returns null without logging for non-Thunder Client exports", () => {
		expect(thunderClientImporter("{invalid-json")).toBeNull();
		expect(mockWriteLog).toHaveBeenCalledWith(
			expect.stringContaining("error::thunderClientImporter():"),
		);

		vi.clearAllMocks();
		expect(
			thunderClientImporter(
				JSON.stringify(makeBaseCollection({ clientName: "Postman" })),
			),
		).toBeNull();
		expect(mockWriteLog).not.toHaveBeenCalled();
	});

	it("imports collection, nested folders, folder/root requests, and settings", () => {
		const payload = makeBaseCollection({
			settings: {
				auth: {
					type: "bearer",
					bearer: "col-token",
					bearerPrefix: "Token",
				},
				headers: [{ name: "X-Col", value: "1" }],
			},
			folders: [
				{
					_id: "f-root",
					name: "Auth",
					containerId: "",
					created: "2026-01-01T00:00:00.000Z",
					sortNum: 10000,
					settings: {
						auth: {
							type: "basic",
							basic: { username: "admin", password: "secret" },
						},
						headers: [{ name: "X-Folder", value: "true" }],
					},
				},
				{
					_id: "f-child",
					name: "Tokens",
					containerId: "f-root",
					created: "2026-01-01T00:00:00.000Z",
					sortNum: 20000,
					settings:
						undefined as unknown as ThunderClient_Schema_1_2["settings"],
				},
			],
			requests: [
				makeBaseRequest({
					_id: "r-nested",
					containerId: "f-child",
					name: "Refresh Token",
					method: "POST",
					url: "https://api.example.com/auth/refresh",
				}),
				makeBaseRequest({
					_id: "r-root",
					containerId: "",
					name: "Health Check",
					method: "GET",
					url: "https://api.example.com/health",
				}),
			],
		});

		const result = thunderClientImporter(JSON.stringify(payload));
		expect(result).not.toBeNull();
		const { fcCollection, fcRequests } = result!;

		expect(fcCollection.name).toBe("Orders API");
		expect(fcCollection.settings.auth.authType).toBe("bearertoken");
		expect(fcCollection.settings.auth.password).toBe("col-token");
		expect(fcCollection.settings.auth.tokenPrefix).toBe("Token");
		expect(fcCollection.settings.headers[0]).toEqual({
			isChecked: true,
			key: "X-Col",
			value: "1",
		});

		expect(fcCollection.data).toHaveLength(2);
		const rootFolder = fcCollection.data[0] as IFolder;
		expect(rootFolder.type).toBe("folder");
		expect(rootFolder.name).toBe("Auth");
		expect(rootFolder.settings.auth.authType).toBe("basic");
		expect(rootFolder.settings.auth.userName).toBe("admin");

		const childFolder = rootFolder.data[0] as IFolder;
		expect(childFolder.type).toBe("folder");
		expect(childFolder.name).toBe("Tokens");
		expect(childFolder.settings).toEqual(InitialSettings);
		expect(childFolder.data).toHaveLength(1);
		expect(childFolder.data[0].name).toBe("Refresh Token");

		expect(fcCollection.data[1].name).toBe("Health Check");
		expect(fcRequests).toHaveLength(2);
		expect(fcRequests[0].method).toBe("post");
		expect(fcRequests[1].method).toBe("get");
	});

	it("falls back to InitialSettings on collection when settings is absent", () => {
		const payload = makeBaseCollection({
			settings: undefined as unknown as ThunderClient_Schema_1_2["settings"],
		});

		const result = thunderClientImporter(JSON.stringify(payload));
		expect(result).not.toBeNull();
		expect(result!.fcCollection.settings).toEqual(InitialSettings);
	});

	describe("getParams & getHeaders", () => {
		const importer = new ThunderClientImport(makeBaseCollection());

		it("maps enabled and disabled query params and appends an empty row", () => {
			const params = importer.getParams([
				{ name: "page", value: "1", isPath: false },
				{ name: "debug", value: "true", isPath: false, isDisabled: true },
			]);

			expect(params).toEqual([
				{ key: "page", value: "1", isChecked: true },
				{ key: "debug", value: "true", isChecked: false },
				{ key: "", value: "", isChecked: false },
			]);
		});

		it("returns cloned InitialRequestHeaders when headers are missing or empty", () => {
			expect(importer.getHeaders(undefined)).toEqual(InitialRequestHeaders);
			expect(importer.getHeaders([])).toEqual(InitialRequestHeaders);
		});

		it("filters unnamed headers, maps disabled state, and appends an empty row", () => {
			const headers = importer.getHeaders([
				{ name: "Accept", value: "application/json" },
				{ name: "", value: "ignored" },
				{ name: "X-Skip", value: "1", isDisabled: true },
			]);

			expect(headers).toEqual([
				{ isChecked: true, key: "Accept", value: "application/json" },
				{ isChecked: false, key: "X-Skip", value: "1" },
				{ isChecked: false, key: "", value: "" },
			]);
		});
	});

	describe("getAuthDetails", () => {
		const importer = new ThunderClientImport(makeBaseCollection());

		it("returns inherit when auth is undefined and noauth for unknown or incomplete auth", () => {
			expect(importer.getAuthDetails(undefined).authType).toBe("inherit");
			expect(importer.getAuthDetails({ type: "none" })).toEqual(InitialAuth);
			expect(importer.getAuthDetails({ type: "aws" })).toEqual(InitialAuth);
			expect(importer.getAuthDetails({ type: "basic" })).toEqual(InitialAuth);
			expect(importer.getAuthDetails({ type: "bearer" })).toEqual(InitialAuth);
			expect(importer.getAuthDetails({ type: "oauth2" })).toEqual(InitialAuth);
		});

		it("maps aws, basic, and bearer auth", () => {
			const aws = importer.getAuthDetails({
				type: "aws",
				aws: {
					accessKeyId: "AKIA",
					secretKey: "SECRET",
					service: "s3",
					sessionToken: "TOK",
					region: "us-east-1",
				},
			});
			expect(aws.authType).toBe("aws");
			expect(aws.aws).toEqual({
				accessKey: "AKIA",
				secretAccessKey: "SECRET",
				service: "s3",
				sessionToken: "TOK",
				region: "us-east-1",
			});

			const basic = importer.getAuthDetails({
				type: "basic",
				basic: { username: "alice", password: "pw" },
			});
			expect(basic.authType).toBe("basic");
			expect(basic.userName).toBe("alice");
			expect(basic.password).toBe("pw");

			const bearer = importer.getAuthDetails({
				type: "bearer",
				bearer: "jwt-123",
			});
			expect(bearer.authType).toBe("bearertoken");
			expect(bearer.password).toBe("jwt-123");
			expect(bearer.tokenPrefix).toBe("Bearer");
		});

		it("maps oauth2 client_credentials and password grants and skips unsupported grants", () => {
			const cc = importer.getAuthDetails({
				type: "oauth2",
				oauth2: {
					grantType: "client_credentials",
					tokenUrl: "https://auth.example.com/token",
					clientId: "cid",
					clientSecret: "csec",
					clientAuth: "in-header",
					scope: "read write",
					username: "",
					password: "",
					tokenPrefix: "Bearer",
					audience: "aud",
					resource: "res",
				},
			});
			expect(cc.authType).toBe("oauth2");
			expect(cc.oauth?.grantType).toBe(GrantType.Client_Crd);
			expect(cc.oauth?.clientAuth).toBe(ClientAuth.Header);
			expect(cc.oauth?.advancedOpt).toEqual({
				resource: "res",
				audience: "aud",
			});

			const pwd = importer.getAuthDetails({
				type: "oauth2",
				oauth2: {
					grantType: "password",
					tokenUrl: "https://auth.example.com/token",
					clientId: "cid",
					clientSecret: "csec",
					clientAuth: "in-body",
					scope: "openid",
					username: "u",
					password: "p",
					tokenPrefix: "Bearer",
					audience: "",
					resource: "",
				},
			});
			expect(pwd.authType).toBe("oauth2");
			expect(pwd.oauth?.grantType).toBe(GrantType.PWD_Crd);
			expect(pwd.oauth?.clientAuth).toBe(ClientAuth.Body);
			expect(pwd.oauth?.username).toBe("u");
			expect(pwd.oauth?.password).toBe("p");

			const unsupported = importer.getAuthDetails({
				type: "oauth2",
				oauth2: {
					grantType: "authorization_code",
					tokenUrl: "",
					clientId: "",
					clientSecret: "",
					clientAuth: "",
					scope: "",
					username: "",
					password: "",
					tokenPrefix: "",
					audience: "",
					resource: "",
				},
			});
			expect(unsupported.authType).toBe("noauth");
		});
	});

	describe("getBody & getRawBodyType", () => {
		const importer = new ThunderClientImport(makeBaseCollection());

		it("returns InitialBody when body is undefined or has unknown type", () => {
			expect(importer.getBody(undefined as unknown as BodyEntity)).toEqual(
				InitialBody,
			);
			expect(importer.getBody({ type: "unknown", raw: "" })).toEqual(
				InitialBody,
			);
		});

		it("maps formdata (fields and files) and formencoded bodies", () => {
			const formdata = importer.getBody({
				type: "formdata",
				raw: "",
				form: [{ name: "title", value: "hello" }],
				files: [{ name: "avatar", value: "/tmp/a.png", isDisabled: true }],
			});
			expect(formdata.bodyType).toBe("formdata");
			expect(formdata.formdata).toEqual([
				{ isChecked: true, key: "title", value: "hello", type: "Text" },
				{ isChecked: false, key: "avatar", value: "/tmp/a.png", type: "File" },
				{ isChecked: false, key: "", value: "", type: "Text" },
			]);

			const encoded = importer.getBody({
				type: "formencoded",
				raw: "",
				form: [{ name: "grant_type", value: "client_credentials" }],
			});
			expect(encoded.bodyType).toBe("formurlencoded");
			expect(encoded.urlencoded).toEqual([
				{ isChecked: true, key: "grant_type", value: "client_credentials" },
				{ isChecked: false, key: "", value: "" },
			]);
		});

		it("maps graphql, binary, and raw bodies (string, array, object)", () => {
			const missingGql = importer.getBody({ type: "graphql", raw: "" });
			expect(missingGql).toEqual(InitialBody);

			const gql = importer.getBody({
				type: "graphql",
				raw: "",
				graphql: { query: "{ users { id } }", variables: '{"limit":10}' },
			});
			expect(gql.bodyType).toBe("graphql");
			expect(gql.graphql?.query).toBe(JSON.stringify("{ users { id } }"));
			expect(gql.graphql?.variables).toBe(JSON.stringify('{"limit":10}'));

			const bin = importer.getBody({
				type: "binary",
				raw: "",
				binary: "/tmp/doc.pdf",
			});
			expect(bin.bodyType).toBe("binary");
			expect(bin.binary?.fileName).toBe("/tmp/doc.pdf");
			expect(bin.binary?.contentTypeOption).toBe("manual");

			const rawArr = importer.getBody({
				type: "text",
				raw: ["line1", "line2"] as unknown as string,
			});
			expect(rawArr.bodyType).toBe("raw");
			expect(rawArr.raw).toEqual({ data: "line1\nline2", lang: "text" });

			const rawObj = importer.getBody({
				type: "json",
				raw: { ok: true } as unknown as string,
			});
			expect(rawObj.bodyType).toBe("raw");
			expect(rawObj.raw).toEqual({
				data: JSON.stringify({ ok: true }, null, 2),
				lang: "json",
			});
		});

		it("detects raw body types for json, xml, html, and plain text", () => {
			expect(importer.getRawBodyType('{"a":1}')).toBe("json");
			expect(importer.getRawBodyType("<root><item>1</item></root>")).toBe(
				"xml",
			);
			expect(importer.getRawBodyType("<!DOCTYPE html><p>Hi<br>there</p>")).toBe(
				"html",
			);
			expect(importer.getRawBodyType("plain text")).toBe("text");
		});
	});

	describe("getTests & getSetVariables", () => {
		const importer = new ThunderClientImport(makeBaseCollection());

		it("returns default empty rows when tests array is empty", () => {
			expect(importer.getTests([])).toEqual([
				{ parameter: "", action: "", expectedValue: "" },
			]);
			expect(importer.getSetVariables([])).toEqual([
				{ parameter: "", key: "", variableName: "" },
			]);
		});

		it("maps supported tests, action aliases, json-query paths, and skips unsupported entries", () => {
			const tests = importer.getTests([
				{ type: "res-code", custom: "", action: "equal", value: "200" },
				{ type: "res-body", custom: "", action: "isJSON", value: "" },
				{
					type: "custom-header",
					custom: "X-Req-Id",
					action: "istype",
					value: "string",
				},
				{
					type: "json-query",
					custom: "json.data.id",
					action: "equal",
					value: "42",
				},
				{ type: "unknown-type", custom: "", action: "equal", value: "1" },
				{ type: "res-time", custom: "", action: "bad-action", value: "100" },
			]);

			expect(tests).toEqual([
				{
					parameter: "Response Code",
					action: "equal",
					expectedValue: "200",
					customParameter: "",
				},
				{
					parameter: "Response Body",
					action: "isJSON",
					expectedValue: "",
					customParameter: "",
				},
				{
					parameter: "Header",
					action: "type",
					expectedValue: "string",
					customParameter: "X-Req-Id",
				},
				{
					parameter: "JSON",
					action: "equal",
					expectedValue: "42",
					customParameter: "data.id",
				},
				{ parameter: "", action: "", expectedValue: "" },
			]);
		});

		it("extracts set-env-var entries with json. prefix and strips variable braces", () => {
			const vars = importer.getSetVariables([
				{
					type: "set-env-var",
					custom: "json.user.token",
					action: "setto",
					value: "{{authToken}}",
				},
				{
					type: "set-env-var",
					custom: "header.X-Id",
					action: "setto",
					value: "{{xId}}",
				},
			]);

			expect(vars).toEqual([
				{
					parameter: "JSON",
					key: "user.token",
					variableName: "authToken",
				},
				{ parameter: "", key: "", variableName: "" },
			]);
		});
	});
});
