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
import { postmanImporter } from "../../../../../../fetch-client-core/helpers/importers/collections/postman/postmanImporter_2_1";
import { writeLog } from "../../../../../../fetch-client-core/helpers/logger/logger";
import {
	ClientAuth,
	GrantType,
} from "../../../../../../fetch-client-core/types/auth.types";
import { POSTMAN_SCHEMA_V2_1 } from "../../../../../../fetch-client-core/types/postman_2_1.types";
import { IFolder } from "../../../../../../fetch-client-core/types/sidebar.types";

describe("postmanImporter (v2.1)", () => {
	const mockUuid = vi.mocked(uuidv4 as unknown as () => string);
	const mockWriteLog = vi.mocked(writeLog);

	beforeEach(() => {
		vi.clearAllMocks();
		let counter = 0;
		mockUuid.mockImplementation(() => `pm-uuid-${++counter}`);
	});

	it("returns null for invalid JSON or non-v2.1 schema and logs parse errors", () => {
		expect(postmanImporter("{bad-json")).toBeNull();
		expect(mockWriteLog).toHaveBeenCalledWith(
			expect.stringContaining("error::postmanImporter():"),
		);

		vi.clearAllMocks();
		expect(
			postmanImporter(
				JSON.stringify({
					info: { name: "Wrong", schema: "https://schema.getpostman.com/v2.0" },
					item: [],
				}),
			),
		).toBeNull();
		expect(mockWriteLog).not.toHaveBeenCalled();
	});

	it("imports collection, variables, nested folders, pre-request links, and leftover notes", () => {
		const payload = {
			info: { name: "Shop API", schema: POSTMAN_SCHEMA_V2_1 },
			auth: {
				type: "bearer",
				bearer: [{ key: "token", value: "col-token" }],
			},
			variable: [
				{ key: "baseUrl", value: "https://api.shop.test" },
				{ key: "disabledVar", value: "x", disabled: true },
				{ value: "no-key" },
			],
			item: [
				{
					name: "Auth",
					auth: {
						type: "basic",
						basic: [
							{ key: "username", value: "u" },
							{ key: "password", value: "p" },
						],
					},
					item: [
						{
							name: "Login",
							request: {
								method: "POST",
								url: {
									protocol: "https",
									host: ["api", "shop", "test"],
									path: ["users", ":userId"],
									query: [
										{ key: "active", value: "true" },
										{ key: "ignored", value: "1", disabled: true },
									],
									variable: [{ key: "userId", value: "42" }],
								},
								header: [
									{ key: "Accept", value: "application/json" },
									{ key: "X-Off", value: "0", disabled: true },
								],
								body: {
									mode: "raw",
									raw: '{"name":"alice"}',
								},
							},
						},
					],
				},
				{
					name: "Get Order",
					event: [
						{
							listen: "prerequest",
							script: {
								exec: [
									'const x = 1;',
									'pm.sendRequest("https://api.shop.test/users/{{userId}}?active=true")',
								],
							},
						},
						{
							listen: "test",
							script: {
								exec: ["pm.response.to.have.status(200);"],
							},
						},
					],
					request: {
						method: "GET",
						url: "https://api.shop.test/orders",
					},
				},
			],
		};

		const result = postmanImporter(JSON.stringify(payload));

		expect(result).not.toBeNull();
		// uuid-1: collectionId, uuid-2: Auth folder, uuid-3: Login req, uuid-4: Get Order req, uuid-5: variable
		expect(result!.fcCollection.id).toBe("pm-uuid-1");
		expect(result!.fcCollection.name).toBe("Shop API");
		expect(result!.fcCollection.variableId).toBe("pm-uuid-5");
		expect(result!.fcCollection.settings.auth).toMatchObject({
			authType: "bearertoken",
			password: "col-token",
		});
		expect(result!.fcCollection.settings.headers).toEqual([
			{ key: "User-Agent", value: "Fetch Client", isChecked: true },
			{ isChecked: false, key: "", value: "" },
		]);

		expect(result!.fcVariables).toEqual({
			id: "pm-uuid-5",
			name: "Shop API",
			createdTime: "2026-01-01 00:00:00",
			modifiedTime: "2026-01-01 00:00:00",
			isActive: true,
			data: [
				{ isChecked: true, key: "baseUrl", value: "https://api.shop.test" },
				{ isChecked: false, key: "disabledVar", value: "x" },
			],
		});

		const folder = result!.fcCollection.data![0] as IFolder;
		expect(folder.type).toBe("folder");
		expect(folder.settings.auth).toMatchObject({
			authType: "basic",
			userName: "u",
			password: "p",
		});

		const loginReq = result!.fcRequests.find((r) => r.name === "Login")!;
		expect(loginReq.url).toBe(
			"https://api.shop.test/users/{{userId}}?active=true",
		);
		expect(loginReq.auth.authType).toBe("inherit");
		expect(loginReq.params).toEqual([
			{ key: "active", value: "true", isChecked: true },
			{ key: "ignored", value: "1", isChecked: false },
			{ isChecked: false, key: "", value: "" },
		]);
		expect(loginReq.headers).toEqual([
			{ key: "Accept", value: "application/json", isChecked: true },
			{ key: "X-Off", value: "0", isChecked: false },
			{ isChecked: false, key: "", value: "" },
		]);
		expect(loginReq.body).toMatchObject({
			bodyType: "raw",
			raw: { data: '{"name":"alice"}', lang: "json" },
		});

		const orderReq = result!.fcRequests.find((r) => r.name === "Get Order")!;
		expect(orderReq.preFetch).toEqual({
			requests: [
				{
					reqId: "pm-uuid-3",
					parentId: "pm-uuid-2",
					colId: "pm-uuid-1",
					order: 0,
					condition: [
						{ parameter: "noCondition", action: "", expectedValue: "" },
					],
				},
			],
		});
		expect(orderReq.notes).toBe(
			"Imported pre-request script (not auto-convertible):\nconst x = 1;",
		);
		expect(orderReq.tests).toEqual([
			{ parameter: "Response Code", action: "equal", expectedValue: "200" },
			{ parameter: "", action: "", expectedValue: "" },
		]);
	});

	it("maps apikey, awsv4, and oauth2 auth types", () => {
		const payload = {
			info: { name: "Auths", schema: POSTMAN_SCHEMA_V2_1 },
			item: [
				{
					name: "ApiKey Query",
					request: {
						method: "GET",
						url: "https://example.com",
						auth: {
							type: "apikey",
							apikey: [
								{ key: "key", value: "api_key" },
								{ key: "value", value: "123" },
								{ key: "in", value: "query" },
							],
						},
					},
				},
				{
					name: "AWS",
					request: {
						method: "GET",
						url: "https://example.com",
						auth: {
							type: "awsv4",
							awsv4: [
								{ key: "accessKey", value: "AK" },
								{ key: "secretKey", value: "SK" },
								{ key: "service", value: "execute-api" },
								{ key: "region", value: "eu-west-1" },
								{ key: "sessionToken", value: "ST" },
							],
						},
					},
				},
				{
					name: "OAuth2",
					request: {
						method: "GET",
						url: "https://example.com",
						auth: {
							type: "oauth2",
							oauth2: [
								{ key: "grant_type", value: "password_credentials" },
								{ key: "client_authentication", value: "body" },
								{ key: "clientId", value: "cid" },
								{ key: "clientSecret", value: "csec" },
								{ key: "username", value: "bob" },
								{ key: "password", value: "pw" },
								{ key: "scope", value: "openid" },
								{ key: "accessTokenUrl", value: "https://auth.test/token" },
								{ key: "resource", value: { val: "res-1" } },
								{ key: "audience", value: { val: "aud-1" } },
							],
						},
					},
				},
				{
					name: "OAuth2 Unsupported Grant",
					request: {
						method: "GET",
						url: "https://example.com",
						auth: {
							type: "oauth2",
							oauth2: [{ key: "grant_type", value: "implicit" }],
						},
					},
				},
			],
		};

		const result = postmanImporter(JSON.stringify(payload))!;
		expect(result.fcVariables).toBeNull();

		const [apiKeyReq, awsReq, oauthReq, unsupportedOAuthReq] =
			result.fcRequests;

		expect(apiKeyReq.auth).toMatchObject({
			authType: "apikey",
			userName: "api_key",
			password: "123",
			addTo: "queryparams",
		});
		expect(awsReq.auth).toMatchObject({
			authType: "aws",
			aws: {
				accessKey: "AK",
				secretAccessKey: "SK",
				service: "execute-api",
				region: "eu-west-1",
				sessionToken: "ST",
			},
		});
		expect(oauthReq.auth).toMatchObject({
			authType: "oauth2",
			oauth: {
				clientAuth: ClientAuth.Body,
				clientId: "cid",
				clientSecret: "csec",
				grantType: GrantType.PWD_Crd,
				username: "bob",
				password: "pw",
				scope: "openid",
				tokenUrl: "https://auth.test/token",
				advancedOpt: { resource: "res-1", audience: "aud-1" },
			},
		});
		expect(unsupportedOAuthReq.auth.authType).toBe("noauth");
	});

	it("maps formdata, urlencoded, graphql, file, and raw body languages", () => {
		const payload = {
			info: { name: "Bodies", schema: POSTMAN_SCHEMA_V2_1 },
			item: [
				{
					name: "FormData",
					request: {
						method: "POST",
						url: "https://example.com",
						body: {
							mode: "formdata",
							formdata: [
								{ key: "title", value: "hello", type: "text" },
								{ key: "doc", src: ["/path/to/file.pdf"], type: "file" },
							],
						},
					},
				},
				{
					name: "UrlEncoded",
					request: {
						method: "POST",
						url: "https://example.com",
						body: {
							mode: "urlencoded",
							urlencoded: [{ key: "a", value: "1", disabled: true }],
						},
					},
				},
				{
					name: "GraphQL",
					request: {
						method: "POST",
						url: "https://example.com/graphql",
						body: {
							mode: "graphql",
							graphql: {
								query: "{ me { id } }",
								variables: { id: 1 },
							},
						},
					},
				},
				{
					name: "Binary",
					request: {
						method: "POST",
						url: "https://example.com/upload",
						body: {
							mode: "file",
							file: { src: "/tmp/archive.zip", content: "zip-bytes" },
						},
					},
				},
				{
					name: "Raw Explicit JS",
					request: {
						method: "POST",
						url: "https://example.com",
						body: {
							mode: "raw",
							raw: "console.log(1)",
							options: { raw: { language: "js" } },
						},
					},
				},
				{
					name: "Raw Auto XML",
					request: {
						method: "POST",
						url: "https://example.com",
						body: {
							mode: "raw",
							raw: "<root><id>1</id></root>",
						},
					},
				},
			],
		};

		const result = postmanImporter(JSON.stringify(payload))!;
		const [formReq, urlReq, gqlReq, binReq, jsReq, xmlReq] = result.fcRequests;

		expect(formReq.body).toMatchObject({
			bodyType: "formdata",
			formdata: [
				{ isChecked: true, key: "title", value: "hello", type: "Text" },
				{
					isChecked: true,
					key: "doc",
					value: "path/to/file.pdf",
					type: "File",
				},
				{ isChecked: false, key: "", value: "", type: "Text" },
			],
		});
		expect(urlReq.body).toMatchObject({
			bodyType: "formurlencoded",
			urlencoded: [
				{ isChecked: false, key: "a", value: "1" },
				{ isChecked: false, key: "", value: "" },
			],
		});
		expect(gqlReq.body).toMatchObject({
			bodyType: "graphql",
			graphql: {
				query: "{ me { id } }",
				variables: JSON.stringify({ id: 1 }, null, 2),
			},
		});
		expect(binReq.body).toMatchObject({
			bodyType: "binary",
			binary: {
				data: "zip-bytes",
				fileName: "tmp/archive.zip",
				contentTypeOption: "manual",
			},
		});
		expect(jsReq.body).toMatchObject({
			bodyType: "raw",
			raw: { data: "console.log(1)", lang: "javascript" },
		});
		expect(xmlReq.body).toMatchObject({
			bodyType: "raw",
			raw: { data: "<root><id>1</id></root>", lang: "xml" },
		});
	});
});
