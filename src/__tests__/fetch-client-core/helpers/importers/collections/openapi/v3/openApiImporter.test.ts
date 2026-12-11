import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock(
	"../../../../../../../fetch-client-core/helpers/dateTime.helper",
	() => ({
		formatDate: vi.fn(() => "2026-01-01 00:00:00"),
	}),
);

vi.mock("../../../../../../../fetch-client-core/helpers/logger/logger", () => ({
	writeLog: vi.fn(),
}));

vi.mock("uuid", () => ({
	v4: vi.fn(),
}));

import { v4 as uuidv4 } from "uuid";
import { openApiImporter } from "../../../../../../../fetch-client-core/helpers/importers/collections/openapi/v3/openApiImporter";
import { writeLog } from "../../../../../../../fetch-client-core/helpers/logger/logger";
import {
	ClientAuth,
	GrantType,
} from "../../../../../../../fetch-client-core/types/auth.types";
import { IFolder } from "../../../../../../../fetch-client-core/types/sidebar.types";

describe("openApiImporter (v3)", () => {
	const mockUuid = vi.mocked(uuidv4 as unknown as () => string);
	const mockWriteLog = vi.mocked(writeLog);

	beforeEach(() => {
		vi.clearAllMocks();
		let counter = 0;
		mockUuid.mockImplementation(() => `oa-uuid-${++counter}`);
	});

	it("returns null for empty, invalid, or non-OpenAPI-v3 inputs", () => {
		expect(openApiImporter("")).toBeNull();
		expect(openApiImporter("   ")).toBeNull();
		expect(mockWriteLog).toHaveBeenCalledWith(
			expect.stringContaining("empty or non-string input"),
		);

		vi.clearAllMocks();
		expect(openApiImporter(":::invalid-yaml:::\n  [unclosed")).toBeNull();
		expect(mockWriteLog).toHaveBeenCalledWith(
			expect.stringContaining("parse failed"),
		);

		vi.clearAllMocks();
		expect(
			openApiImporter(
				JSON.stringify({ swagger: "2.0", info: { title: "Old" } }),
			),
		).toBeNull();
		expect(
			openApiImporter(JSON.stringify({ openapi: "3.0.3", info: {} })),
		).toBeNull();
	});

	it("imports a YAML OpenAPI 3.0 spec with server variables and flat untagged requests", () => {
		const yamlSpec = [
			'openapi: "3.0.3"',
			"info:",
			"  title: Pet Store",
			'  version: "1.0.0"',
			"servers:",
			"  - url: https://{env}.pets.test/{version}",
			"    variables:",
			"      env:",
			"        default: api",
			"      version:",
			"        default: v1",
			"paths:",
			"  /pets/{petId}:",
			"    get:",
			"      summary: Get Pet",
			"      parameters:",
			"        - name: petId",
			"          in: path",
			"          required: true",
			"          schema:",
			"            type: string",
			"        - name: expand",
			"          in: query",
			"          deprecated: true",
			"          schema:",
			"            type: boolean",
			"          example: true",
			"      responses:",
			'        "200":',
			"          description: Success",
		].join("\n");

		const result = openApiImporter(yamlSpec);
		expect(result).not.toBeNull();
		const { fcCollection, fcRequests, fcVariable } = result!;

		expect(fcCollection.name).toBe("Pet Store");
		expect(fcVariable).not.toBeNull();
		expect(fcCollection.variableId).toBe(fcVariable!.id);
		expect(fcVariable!.data).toEqual([
			{ isChecked: true, key: "env", value: "api" },
			{ isChecked: true, key: "version", value: "v1" },
		]);

		// All operations are untagged -> flat list (no folder wrapper)
		expect(fcCollection.data).toHaveLength(1);
		expect("type" in fcCollection.data[0]).toBe(false);
		expect(fcCollection.data[0].name).toBe("Get Pet");

		expect(fcRequests).toHaveLength(1);
		expect(fcRequests[0].method).toBe("get");
		expect(fcRequests[0].url).toBe("https://api.pets.test/v1/pets/{{petId}}");
		expect(fcRequests[0].params).toEqual([
			{ isChecked: false, key: "expand", value: "true" },
			{ isChecked: false, key: "", value: "" },
		]);
	});

	it("groups operations into folders by declared tag order, handles server overrides, and merges parameters", () => {
		const spec = {
			openapi: "3.1.0",
			info: { title: "Shop API", version: "2.0.0" },
			servers: [{ url: "https://global.example.com" }],
			tags: [{ name: "Orders" }, { name: "Users" }],
			paths: {
				"/users/{id}": {
					servers: [{ url: "https://path.example.com" }],
					parameters: [
						{
							name: "X-Trace",
							in: "header",
							schema: { type: "string" },
							example: "path-trace",
						},
						{
							name: "limit",
							in: "query",
							schema: { type: "integer" },
							example: 10,
						},
					],
					get: {
						operationId: "getUser",
						tags: ["Users"],
						deprecated: true,
						description: "Fetch a single user",
						servers: [{ url: "https://op.example.com" }],
						parameters: [
							{
								name: "limit",
								in: "query",
								schema: { type: "integer" },
								example: 25,
							},
						],
						responses: {
							"200": { description: "OK" },
						},
					},
				},
				"/orders": {
					post: {
						summary: "Create Order",
						tags: ["Orders"],
						responses: { "201": { description: "Created" } },
					},
				},
				"/health": {
					get: {
						summary: "Health",
						responses: { "200": { description: "OK" } },
					},
				},
			},
		};

		const result = openApiImporter(JSON.stringify(spec));
		expect(result).not.toBeNull();
		const { fcCollection, fcRequests } = result!;

		expect(fcCollection.data).toHaveLength(3);
		expect((fcCollection.data[0] as IFolder).name).toBe("Orders");
		expect((fcCollection.data[1] as IFolder).name).toBe("Users");
		expect((fcCollection.data[2] as IFolder).name).toBe("Untagged");

		const getUser = fcRequests.find((r) => r.name === "getUser")!;
		expect(getUser.url).toBe("https://op.example.com/users/{{id}}");
		expect(getUser.notes).toContain("[DEPRECATED]");
		expect(getUser.params[0]).toEqual({
			isChecked: true,
			key: "limit",
			value: "25",
		});
		expect(getUser.headers[0]).toEqual({
			isChecked: true,
			key: "X-Trace",
			value: "path-trace",
		});
	});

	it("maps security schemes (bearer, basic, apiKey header/query/cookie, oauth2) and respects operation security overrides", () => {
		const spec = {
			openapi: "3.0.3",
			info: { title: "Auth API", version: "1.0.0" },
			security: [{ bearerAuth: [] }],
			components: {
				securitySchemes: {
					bearerAuth: { type: "http", scheme: "bearer" },
					basicAuth: { type: "http", scheme: "basic" },
					apiKeyQuery: { type: "apiKey", in: "query", name: "api_key" },
					cookieAuth: { type: "apiKey", in: "cookie", name: "sid" },
					oauthCC: {
						type: "oauth2",
						flows: {
							clientCredentials: {
								tokenUrl: "https://auth.example.com/token",
								scopes: { read: "Read access" },
							},
						},
					},
				},
			},
			paths: {
				"/global": {
					get: { summary: "GlobalBearer" },
				},
				"/public": {
					get: { summary: "PublicNoAuth", security: [] },
				},
				"/basic": {
					get: { summary: "Basic", security: [{ basicAuth: [] }] },
				},
				"/apikey": {
					get: { summary: "ApiKey", security: [{ apiKeyQuery: [] }] },
				},
				"/cookie": {
					get: { summary: "Cookie", security: [{ cookieAuth: [] }] },
				},
				"/oauth": {
					get: {
						summary: "OAuth",
						security: [{ oauthCC: ["read", "write"] }],
					},
				},
			},
		};

		const result = openApiImporter(JSON.stringify(spec));
		expect(result).not.toBeNull();
		const byName = Object.fromEntries(
			result!.fcRequests.map((r) => [r.name, r.auth]),
		);

		expect(result!.fcCollection.settings.auth.authType).toBe("bearertoken");
		expect(byName.GlobalBearer.authType).toBe("bearertoken");
		expect(byName.PublicNoAuth.authType).toBe("noauth");
		expect(byName.Basic.authType).toBe("basic");
		expect(byName.ApiKey).toMatchObject({
			authType: "apikey",
			userName: "api_key",
			addTo: "queryparams",
		});
		expect(byName.Cookie).toMatchObject({
			authType: "apikey",
			userName: "Cookie",
			addTo: "header",
		});
		expect(byName.OAuth.authType).toBe("oauth2");
		expect(byName.OAuth.oauth).toMatchObject({
			grantType: GrantType.Client_Crd,
			tokenUrl: "https://auth.example.com/token",
			scope: "read write",
			clientAuth: ClientAuth.Header,
		});
	});

	it("builds request bodies from $ref schemas, named examples, xml, formdata, urlencoded, and binary", () => {
		const spec = {
			openapi: "3.0.3",
			info: { title: "Bodies API", version: "1.0.0" },
			components: {
				schemas: {
					UserInput: {
						type: "object",
						properties: {
							name: { type: "string", example: "Alice" },
							age: { type: "integer", default: 30 },
						},
					},
				},
			},
			paths: {
				"/json-schema": {
					post: {
						summary: "JsonSchema",
						requestBody: {
							content: {
								"application/json": {
									schema: { $ref: "#/components/schemas/UserInput" },
								},
							},
						},
					},
				},
				"/json-examples": {
					post: {
						summary: "JsonNamedExample",
						requestBody: {
							"x-fetchclient-default-example": "custom",
							content: {
								"application/json": {
									examples: {
										default: { value: { kind: "default" } },
										custom: { value: { kind: "preferred" } },
									},
								},
							},
						},
					},
				},
				"/xml": {
					post: {
						summary: "XmlSchema",
						requestBody: {
							content: {
								"application/xml": {
									schema: {
										type: "object",
										xml: { name: "user" },
										properties: { id: { type: "integer", example: 7 } },
									},
								},
							},
						},
					},
				},
				"/urlencoded": {
					post: {
						summary: "UrlEncoded",
						requestBody: {
							content: {
								"application/x-www-form-urlencoded": {
									schema: {
										type: "object",
										properties: {
											grant_type: {
												type: "string",
												example: "password",
											},
										},
									},
								},
							},
						},
					},
				},
				"/multipart": {
					post: {
						summary: "Multipart",
						requestBody: {
							content: {
								"multipart/form-data": {
									schema: {
										type: "object",
										properties: {
											file: { type: "string", format: "binary" },
											label: { type: "string", example: "avatar" },
										},
									},
								},
							},
						},
					},
				},
				"/binary": {
					post: {
						summary: "Binary",
						requestBody: {
							content: {
								"application/octet-stream": {
									schema: { type: "string", format: "binary" },
								},
							},
						},
					},
				},
			},
		};

		const result = openApiImporter(JSON.stringify(spec));
		expect(result).not.toBeNull();
		const byName = Object.fromEntries(
			result!.fcRequests.map((r) => [r.name, r.body]),
		);

		expect(byName.JsonSchema.bodyType).toBe("raw");
		expect(byName.JsonSchema.raw?.lang).toBe("json");
		expect(JSON.parse(byName.JsonSchema.raw!.data)).toEqual({
			name: "Alice",
			age: 30,
		});

		expect(byName.JsonNamedExample.bodyType).toBe("raw");
		expect(JSON.parse(byName.JsonNamedExample.raw!.data)).toEqual({
			kind: "preferred",
		});

		expect(byName.XmlSchema.bodyType).toBe("raw");
		expect(byName.XmlSchema.raw?.lang).toBe("xml");
		expect(byName.XmlSchema.raw?.data).toContain("<user>");
		expect(byName.XmlSchema.raw?.data).toContain("7");

		expect(byName.UrlEncoded.bodyType).toBe("formurlencoded");
		expect(byName.UrlEncoded.urlencoded).toEqual([
			{ isChecked: true, key: "grant_type", value: "password" },
			{ isChecked: false, key: "", value: "" },
		]);

		expect(byName.Multipart.bodyType).toBe("formdata");
		expect(byName.Multipart.formdata).toEqual([
			{ isChecked: true, key: "file", value: "", type: "Text" },
			{ isChecked: true, key: "label", value: "avatar", type: "Text" },
			{ isChecked: false, key: "", value: "", type: "Text" },
		]);

		expect(byName.Binary.bodyType).toBe("binary");
		expect(byName.Binary.binary?.contentTypeOption).toBe("manual");
	});
});
