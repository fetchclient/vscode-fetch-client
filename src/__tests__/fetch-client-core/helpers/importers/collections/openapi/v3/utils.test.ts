import { describe, expect, it } from "vitest";
import { CheckOpenApiFormat } from "../../../../../../../fetch-client-core/helpers/importers/collections/openapi/v3/utils";

describe("CheckOpenApiFormat", () => {
	it("returns invalid for empty or whitespace-only content", () => {
		expect(CheckOpenApiFormat("")).toEqual({
			isOpenApi: false,
			version: null,
			serialization: "json",
			reason: "Empty content",
		});

		expect(CheckOpenApiFormat("   \n\t  ")).toEqual({
			isOpenApi: false,
			version: null,
			serialization: "json",
			reason: "Empty content",
		});
	});

	it("detects OpenAPI 3.0.x and 3.1.x in JSON", () => {
		const spec30 = JSON.stringify({
			openapi: "3.0.3",
			info: { title: "Users", version: "1.0.0" },
		});
		expect(CheckOpenApiFormat(spec30)).toEqual({
			isOpenApi: true,
			version: "3.0",
			serialization: "json",
			reason: "Detected OpenAPI 3.0.3 (JSON)",
		});

		const spec31 = `  \n{ "openapi": "3.1.0", "info": {} }`;
		expect(CheckOpenApiFormat(spec31)).toEqual({
			isOpenApi: true,
			version: "3.1",
			serialization: "json",
			reason: "Detected OpenAPI 3.1.0 (JSON)",
		});
	});

	it("detects OpenAPI 3.0.x and 3.1.x in YAML", () => {
		const yamlUnquoted = "openapi: 3.0.1\ninfo:\n  title: Pets\n";
		expect(CheckOpenApiFormat(yamlUnquoted)).toEqual({
			isOpenApi: true,
			version: "3.0",
			serialization: "yaml",
			reason: "Detected OpenAPI 3.0.1 (YAML)",
		});

		const yamlQuoted = "openapi: '3.1.0'\ninfo:\n  title: Pets\n";
		expect(CheckOpenApiFormat(yamlQuoted)).toEqual({
			isOpenApi: true,
			version: "3.1",
			serialization: "yaml",
			reason: "Detected OpenAPI 3.1.0 (YAML)",
		});
	});

	it("rejects Swagger 2.0 in both JSON and YAML", () => {
		expect(CheckOpenApiFormat('{"swagger": "2.0", "info": {}}')).toEqual({
			isOpenApi: false,
			version: null,
			serialization: "json",
			reason: "Swagger 2.0 is not supported. Only OpenAPI v3.x is accepted.",
		});

		expect(CheckOpenApiFormat("swagger: '2.0'\ninfo:\n  title: Old\n")).toEqual(
			{
				isOpenApi: false,
				version: null,
				serialization: "yaml",
				reason: "Swagger 2.0 is not supported. Only OpenAPI v3.x is accepted.",
			},
		);
	});

	it("rejects JSON and YAML without an OpenAPI 3.x version in the first 2 KB", () => {
		expect(CheckOpenApiFormat('{"openapi": "2.0.0"}')).toEqual({
			isOpenApi: false,
			version: null,
			serialization: "json",
			reason: 'No "openapi" field with a 3.x version found in the first 2 KB.',
		});

		expect(CheckOpenApiFormat("info:\n  title: Missing OpenAPI\n")).toEqual({
			isOpenApi: false,
			version: null,
			serialization: "yaml",
			reason: "No `openapi: 3.x` field found in the first 2 KB.",
		});

		const paddedJson = `{"pad":"${"a".repeat(2100)}","openapi":"3.0.0"}`;
		expect(CheckOpenApiFormat(paddedJson).isOpenApi).toBe(false);
	});
});
