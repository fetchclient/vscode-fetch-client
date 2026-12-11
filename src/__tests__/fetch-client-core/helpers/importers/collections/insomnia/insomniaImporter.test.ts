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
import {
	InsomniaImport,
	insomniaImporter,
} from "../../../../../../fetch-client-core/helpers/importers/collections/insomnia/insomniaImporter";
import { writeLog } from "../../../../../../fetch-client-core/helpers/logger/logger";
import {
	ClientAuth,
	GrantType,
} from "../../../../../../fetch-client-core/types/auth.types";
import {
	INSOMNIA_EXPORT_FORMAT_4,
	INSOMNIA_EXPORT_FORMAT_5,
	InsomniaExport,
	InsomniaRequest,
	InsomniaRequestGroup,
	InsomniaResource,
	InsomniaWorkspace,
} from "../../../../../../fetch-client-core/types/insomnia.types";
import { IFolder } from "../../../../../../fetch-client-core/types/sidebar.types";

function makeWorkspace(
	overrides: Partial<InsomniaWorkspace> = {},
): InsomniaWorkspace {
	return {
		_id: "wrk_1",
		_type: "workspace",
		parentId: null,
		name: "My Workspace",
		scope: "collection",
		...overrides,
	};
}

function makeRequest(
	overrides: Partial<InsomniaRequest> = {},
): InsomniaRequest {
	return {
		_id: "req_1",
		_type: "request",
		parentId: "wrk_1",
		name: "Get Items",
		method: "GET",
		url: "https://api.example.com/items",
		body: {},
		headers: [],
		parameters: [],
		authentication: {},
		...overrides,
	};
}

function makeExport(
	resources: InsomniaResource[],
	format: 4 | 5 = INSOMNIA_EXPORT_FORMAT_4,
): InsomniaExport {
	return {
		_type: "export",
		__export_format: format,
		__export_date: "2026-01-01T00:00:00.000Z",
		__export_source: "insomnia.desktop.app:v8.0.0",
		resources,
	};
}

describe("insomniaImporter", () => {
	const mockUuid = vi.mocked(uuidv4 as unknown as () => string);
	const mockWriteLog = vi.mocked(writeLog);

	beforeEach(() => {
		vi.clearAllMocks();
		let counter = 0;
		mockUuid.mockImplementation(() => `ins-uuid-${++counter}`);
	});

	it("returns null and logs on invalid JSON or missing workspace, and returns null silently for unsupported formats", () => {
		expect(insomniaImporter("{bad-json")).toBeNull();
		expect(mockWriteLog).toHaveBeenCalledWith(
			expect.stringContaining("error::insomniaImporter():"),
		);

		vi.clearAllMocks();
		expect(
			insomniaImporter(
				JSON.stringify({ _type: "export", __export_format: 3, resources: [] }),
			),
		).toBeNull();
		expect(mockWriteLog).not.toHaveBeenCalled();

		expect(insomniaImporter(JSON.stringify(makeExport([])))).toBeNull();
		expect(mockWriteLog).toHaveBeenCalledWith(
			expect.stringContaining("No workspace resource found"),
		);
	});

	it("throws when resource count exceeds MAX_RESOURCES (10,000)", () => {
		const resources: InsomniaResource[] = [makeWorkspace()];
		for (let i = 0; i < 10_000; i++) {
			resources.push(makeRequest({ _id: `req_${i}` }));
		}

		expect(() => new InsomniaImport(makeExport(resources))).toThrow(
			/exceeds the limit of 10000/,
		);
	});

	it("resolves workspace priority (collection > no scope > first) and imports v5 exports", () => {
		const designWrk = makeWorkspace({
			_id: "wrk_design",
			name: "Design Spec",
			scope: "design",
		});
		const legacyWrk = makeWorkspace({
			_id: "wrk_legacy",
			name: "Legacy",
			scope: undefined,
		});
		const colWrk = makeWorkspace({
			_id: "wrk_col",
			name: "Primary Collection",
			scope: "collection",
		});

		const result = insomniaImporter(
			JSON.stringify(
				makeExport(
					[
						designWrk,
						legacyWrk,
						colWrk,
						makeRequest({ parentId: "wrk_col", name: "Ping" }),
					],
					INSOMNIA_EXPORT_FORMAT_5,
				),
			),
		);

		expect(result).not.toBeNull();
		expect(result!.fcCollection.name).toBe("Primary Collection");
		expect(result!.fcRequests).toHaveLength(1);
		expect(result!.fcRequests[0].name).toBe("Ping");
	});

	it("imports base environment variables, normalises template vars, and filters blocked keys", () => {
		const data: Record<string, unknown> = {
			baseUrl: "https://{{ host }}/v1",
			nullable: null,
			nested: { token: "{{ rawToken }}" },
			"": "empty-key",
		};
		Object.defineProperty(data, "prototype", { value: "bad", enumerable: true });
		Object.defineProperty(data, "constructor", {
			value: "bad",
			enumerable: true,
		});

		const exp = makeExport([
			makeWorkspace({ name: "Shop" }),
			{
				_id: "env_base",
				_type: "environment",
				parentId: "wrk_1",
				name: "Base Environment",
				isPrivate: false,
				data,
			},
			{
				_id: "env_sub",
				_type: "environment",
				parentId: "env_base",
				name: "Prod",
				data: { baseUrl: "https://prod.example.com" },
			},
		]);

		const result = insomniaImporter(JSON.stringify(exp));
		expect(result).not.toBeNull();
		const { fcVariables, fcCollection } = result!;
		expect(fcVariables).not.toBeNull();
		expect(fcVariables!.name).toBe("Shop");
		expect(fcCollection.variableId).toBe(fcVariables!.id);
		expect(fcVariables!.data).toEqual([
			{ isChecked: true, key: "baseUrl", value: "https://{{host}}/v1" },
			{ isChecked: true, key: "nullable", value: "" },
			{
				isChecked: true,
				key: "nested",
				value: '{"token":"{{rawToken}}"}',
			},
		]);
	});

	it("sorts children by metaSortKey, builds nested folders, and skips unsupported resources", () => {
		const exp = makeExport([
			makeWorkspace(),
			{
				_id: "fld_1",
				_type: "request_group",
				parentId: "wrk_1",
				name: "Users",
				metaSortKey: 2,
				authentication: {
					type: "bearer",
					token: "{{ folderToken }}",
					prefix: "JWT",
				},
			} as InsomniaRequestGroup,
			makeRequest({
				_id: "req_first",
				parentId: "wrk_1",
				name: "First",
				metaSortKey: 1,
				method: "HEAD",
			}),
			makeRequest({
				_id: "req_in_folder",
				parentId: "fld_1",
				name: "Create User",
				method: "POST",
			}),
			{
				_id: "grpc_1",
				_type: "grpc_request",
				parentId: "wrk_1",
				name: "Skipped gRPC",
			},
			{
				_id: "ws_1",
				_type: "websocket_request",
				parentId: "wrk_1",
				name: "Skipped WS",
			},
		]);

		const result = insomniaImporter(JSON.stringify(exp));
		expect(result).not.toBeNull();
		const { fcCollection, fcRequests } = result!;

		expect(fcCollection.data).toHaveLength(2);
		expect(fcCollection.data[0].name).toBe("First");
		expect(fcRequests[0].method).toBe("get"); // unsupported HEAD falls back to get

		const folder = fcCollection.data[1] as IFolder;
		expect(folder.type).toBe("folder");
		expect(folder.name).toBe("Users");
		expect(folder.settings.auth.authType).toBe("bearertoken");
		expect(folder.settings.auth.password).toBe("{{folderToken}}");
		expect(folder.settings.auth.tokenPrefix).toBe("JWT");
		expect(folder.data).toHaveLength(1);
		expect(folder.data[0].name).toBe("Create User");
	});

	it("guards against cyclic parentId graphs and excessive nesting depth (> 50)", () => {
		const cyclicExp = makeExport([
			makeWorkspace(),
			{
				_id: "fld_a",
				_type: "request_group",
				parentId: "wrk_1",
				name: "A",
			},
			{
				_id: "fld_a",
				_type: "request_group",
				parentId: "fld_a",
				name: "A-dup",
			},
		]);

		const cyclicRes = insomniaImporter(JSON.stringify(cyclicExp));
		expect(cyclicRes).not.toBeNull();
		expect(mockWriteLog).toHaveBeenCalledWith(
			expect.stringContaining("cyclic reference detected"),
		);

		vi.clearAllMocks();
		const deepResources: InsomniaResource[] = [makeWorkspace()];
		let parent = "wrk_1";
		for (let i = 0; i <= 52; i++) {
			const id = `fld_${i}`;
			deepResources.push({
				_id: id,
				_type: "request_group",
				parentId: parent,
				name: `Depth ${i}`,
			});
			parent = id;
		}
		const deepRes = insomniaImporter(JSON.stringify(makeExport(deepResources)));
		expect(deepRes).not.toBeNull();
		expect(mockWriteLog).toHaveBeenCalledWith(
			expect.stringContaining("max depth 50 exceeded"),
		);
	});

	it("sanitises CRLF in headers and normalises template vars in URL, headers, and params", () => {
		const exp = makeExport([
			makeWorkspace(),
			makeRequest({
				url: "https://{{ baseUrl }}/users/{{ userId }}",
				headers: [
					{
						name: "X-Custom\r\nInjected",
						value: "val\r\nX-Evil: 1 {{ tok }}",
					},
					{ name: "X-Disabled", value: "off", disabled: true },
					{ name: "", value: "ignored" },
				],
				parameters: [
					{ name: "q", value: "{{ search }}" },
					{ name: "off", value: "1", disabled: true },
				],
				description: "Fetch user profile",
			}),
		]);

		const result = insomniaImporter(JSON.stringify(exp));
		expect(result).not.toBeNull();
		const req = result!.fcRequests[0];

		expect(req.url).toBe("https://{{baseUrl}}/users/{{userId}}");
		expect(req.notes).toBe("Fetch user profile");
		expect(req.headers).toEqual([
			{
				isChecked: true,
				key: "X-CustomInjected",
				value: "valX-Evil: 1 {{tok}}",
			},
			{ isChecked: false, key: "X-Disabled", value: "off" },
			{ isChecked: false, key: "", value: "" },
		]);
		expect(req.params).toEqual([
			{ isChecked: true, key: "q", value: "{{search}}" },
			{ isChecked: false, key: "off", value: "1" },
			{ isChecked: false, key: "", value: "" },
		]);
	});

	it("maps all supported auth types and skips disabled or unsupported auth", () => {
		const exp = makeExport([
			makeWorkspace(),
			makeRequest({
				_id: "r_disabled",
				name: "Disabled",
				authentication: { type: "basic", disabled: true, username: "u" },
			}),
			makeRequest({
				_id: "r_basic",
				name: "Basic",
				authentication: { type: "digest", username: "u", password: "p" },
			}),
			makeRequest({
				_id: "r_apikey_q",
				name: "ApiKeyQuery",
				authentication: {
					type: "apikey",
					key: "api_key",
					value: "{{ key }}",
					addTo: "queryParams",
				},
			}),
			makeRequest({
				_id: "r_oauth_cc",
				name: "OAuthCC",
				authentication: {
					type: "oauth2",
					grantType: "client_credentials",
					clientId: "{{ cid }}",
					clientSecret: "csec",
					accessTokenUrl: "https://auth.test/token",
					scope: "read",
					credentialsInBody: true,
					audience: "aud",
					resource: "res",
				},
			}),
			makeRequest({
				_id: "r_oauth_bad",
				name: "OAuthUnsupported",
				authentication: {
					type: "oauth2",
					grantType: "authorization_code",
				},
			}),
			makeRequest({
				_id: "r_aws",
				name: "AWS",
				authentication: {
					type: "awsv4",
					accessKeyId: "AKIA",
					secretAccessKey: "SEC",
					region: "us-east-1",
					service: "execute-api",
					sessionToken: "ST",
				},
			}),
		]);

		const result = insomniaImporter(JSON.stringify(exp));
		expect(result).not.toBeNull();
		const byName = Object.fromEntries(
			result!.fcRequests.map((r) => [r.name, r.auth]),
		);

		expect(byName.Disabled.authType).toBe("noauth");
		expect(byName.Basic.authType).toBe("basic");
		expect(byName.Basic.userName).toBe("u");
		expect(byName.ApiKeyQuery).toMatchObject({
			authType: "apikey",
			userName: "api_key",
			password: "{{key}}",
			addTo: "queryparams",
		});
		expect(byName.OAuthCC.authType).toBe("oauth2");
		expect(byName.OAuthCC.oauth).toMatchObject({
			grantType: GrantType.Client_Crd,
			clientId: "{{cid}}",
			clientSecret: "csec",
			tokenUrl: "https://auth.test/token",
			scope: "read",
			clientAuth: ClientAuth.Body,
			advancedOpt: { audience: "aud", resource: "res" },
		});
		expect(byName.OAuthUnsupported.authType).toBe("noauth");
		expect(byName.AWS.authType).toBe("aws");
		expect(byName.AWS.aws).toEqual({
			accessKey: "AKIA",
			secretAccessKey: "SEC",
			region: "us-east-1",
			service: "execute-api",
			sessionToken: "ST",
		});
	});

	it("maps multipart, urlencoded, graphql, binary, empty, and raw bodies", () => {
		const exp = makeExport([
			makeWorkspace(),
			makeRequest({
				_id: "b_mp",
				name: "Multipart",
				body: {
					mimeType: "multipart/form-data; boundary=---",
					params: [
						{ name: "field", value: "{{ v }}" },
						{
							name: "file",
							value: "",
							type: "file",
							fileName: "/tmp/f.txt",
							disabled: true,
						},
					],
				},
			}),
			makeRequest({
				_id: "b_url",
				name: "UrlEncoded",
				body: {
					mimeType: "application/x-www-form-urlencoded",
					params: [{ name: "a", value: "1" }],
				},
			}),
			makeRequest({
				_id: "b_gql_json",
				name: "GraphQLJson",
				body: {
					mimeType: "application/json",
					text: JSON.stringify({
						query: "query { me { id } }",
						variables: { id: 1 },
					}),
				},
			}),
			makeRequest({
				_id: "b_gql_raw",
				name: "GraphQLRaw",
				body: {
					mimeType: "application/graphql",
					text: "{ hello }",
				},
			}),
			makeRequest({
				_id: "b_json",
				name: "RawJson",
				body: {
					mimeType: "application/json; charset=utf-8",
					text: '{"name":"{{ user }}"}',
				},
			}),
			makeRequest({
				_id: "b_xml",
				name: "RawXml",
				body: {
					mimeType: "application/xml",
					text: "<root><id>1</id></root>",
				},
			}),
			makeRequest({
				_id: "b_bin",
				name: "Binary",
				body: {
					mimeType: "application/octet-stream",
					fileName: "/tmp/archive.zip",
				},
			}),
			makeRequest({
				_id: "b_empty",
				name: "Empty",
				body: { mimeType: "" },
			}),
		]);

		const result = insomniaImporter(JSON.stringify(exp));
		expect(result).not.toBeNull();
		const byName = Object.fromEntries(
			result!.fcRequests.map((r) => [r.name, r.body]),
		);

		expect(byName.Multipart.bodyType).toBe("formdata");
		expect(byName.Multipart.formdata).toEqual([
			{ isChecked: true, key: "field", value: "{{v}}", type: "Text" },
			{
				isChecked: false,
				key: "file",
				value: "/tmp/f.txt",
				type: "File",
			},
			{ isChecked: false, key: "", value: "", type: "Text" },
		]);

		expect(byName.UrlEncoded.bodyType).toBe("formurlencoded");
		expect(byName.UrlEncoded.urlencoded).toEqual([
			{ isChecked: true, key: "a", value: "1" },
			{ isChecked: false, key: "", value: "" },
		]);

		expect(byName.GraphQLJson.bodyType).toBe("graphql");
		expect(byName.GraphQLJson.graphql).toEqual({
			query: "query { me { id } }",
			variables: '{"id":1}',
		});

		expect(byName.GraphQLRaw.bodyType).toBe("graphql");
		expect(byName.GraphQLRaw.graphql).toEqual({
			query: "{ hello }",
			variables: "",
		});

		expect(byName.RawJson.bodyType).toBe("raw");
		expect(byName.RawJson.raw).toEqual({
			data: '{"name":"{{user}}"}',
			lang: "json",
		});

		expect(byName.RawXml.bodyType).toBe("raw");
		expect(byName.RawXml.raw).toEqual({
			data: "<root><id>1</id></root>",
			lang: "xml",
		});

		expect(byName.Binary.bodyType).toBe("binary");
		expect(byName.Binary.binary).toEqual({
			data: "",
			fileName: "/tmp/archive.zip",
			contentTypeOption: "manual",
		});

		expect(byName.Empty.bodyType).toBe("none");
	});
});
