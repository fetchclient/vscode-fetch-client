import { describe, expect, it } from "vitest";
import {
	AssertionTypes,
	buildSampleTestCaseFile,
	convertAITestCases,
	getOperators,
} from "../../../fetch-client-core/helpers/aiTestCase.helper";
import {
	AI_TESTCASE_SCHEMA,
	AI_TESTCASE_VERSION,
} from "../../../fetch-client-core/types/aiTestCase.types";

describe("AssertionTypes", () => {
	it("defines all supported assertion types", () => {
		expect(Object.keys(AssertionTypes)).toEqual([
			"statusCode",
			"responseTime",
			"body",
			"header",
			"jsonPath",
		]);
		expect(AssertionTypes.header.requires).toBe("name");
		expect(AssertionTypes.jsonPath.requires).toBe("path");
	});
});

describe("getOperators", () => {
	it("returns supported operators without empty placeholder entries", () => {
		const statusOperators = getOperators("statusCode");
		expect(statusOperators).toContain("equal");
		expect(statusOperators).toContain(">=");
		expect(statusOperators).not.toContain("");

		expect(getOperators("body")).toContain("isJSON");
		expect(getOperators("header")).toContain("contains");
		expect(getOperators("jsonPath")).toContain("type");
		expect(getOperators("responseTime")).toContain("<");
	});

	it("returns an empty array for an unknown assertion type", () => {
		expect(getOperators("unknownType")).toEqual([]);
	});
});

describe("buildSampleTestCaseFile", () => {
	it("builds a sample test case file with uppercased method and schema metadata", () => {
		const sample = buildSampleTestCaseFile(
			"get",
			"https://api.example.com/users/1",
		);

		expect(sample.schema).toBe(AI_TESTCASE_SCHEMA);
		expect(sample.version).toBe(AI_TESTCASE_VERSION);
		expect(sample.requests).toHaveLength(1);
		expect(sample.requests[0].method).toBe("GET");
		expect(sample.requests[0].url).toBe("https://api.example.com/users/1");
		expect(sample.requests[0].testCases.length).toBeGreaterThanOrEqual(2);
	});
});

describe("convertAITestCases", () => {
	const targetUrl = "https://api.example.com/users/1";

	it("converts a valid sample test case file into ITest entries", () => {
		const sample = buildSampleTestCaseFile("get", targetUrl);
		const result = convertAITestCases(JSON.stringify(sample), {
			method: "GET",
			url: targetUrl,
		});

		expect(result.error).toBeUndefined();
		expect(result.warnings).toEqual([]);
		expect(result.tests).toEqual(
			expect.arrayContaining([
				{
					parameter: "Response Code",
					action: "equal",
					expectedValue: "200",
					customParameter: "",
				},
				{
					parameter: "Header",
					action: "contains",
					expectedValue: "application/json",
					customParameter: "Content-Type",
				},
				{
					parameter: "Response Body",
					action: "isJSON",
					expectedValue: "",
					customParameter: "",
				},
				{
					parameter: "JSON",
					action: "equal",
					expectedValue: "1",
					customParameter: "data.id",
				},
			]),
		);
	});

	it("matches requests case-insensitively and normalizes trailing slashes, query strings, and hashes", () => {
		const sample = buildSampleTestCaseFile(
			"post",
			"https://api.example.com/users/?foo=bar#section",
		);

		const result = convertAITestCases(JSON.stringify(sample), {
			method: "POST",
			url: "https://api.example.com/users",
		});

		expect(result.error).toBeUndefined();
		expect(result.tests.length).toBeGreaterThan(0);
	});

	it("converts null expected values to 'null'", () => {
		const file = {
			schema: AI_TESTCASE_SCHEMA,
			version: AI_TESTCASE_VERSION,
			requests: [
				{
					method: "GET",
					url: targetUrl,
					testCases: [
						{
							name: "Nullable field",
							assertions: [
								{
									type: "jsonPath",
									path: "data.deletedAt",
									operator: "equal",
									expected: null,
								},
							],
						},
					],
				},
			],
		};

		const result = convertAITestCases(JSON.stringify(file), {
			method: "GET",
			url: targetUrl,
		});

		expect(result.error).toBeUndefined();
		expect(result.tests).toEqual([
			{
				parameter: "JSON",
				action: "equal",
				expectedValue: "null",
				customParameter: "data.deletedAt",
			},
		]);
	});

	it("returns an error for invalid JSON", () => {
		expect(
			convertAITestCases("{not-json", { method: "GET", url: targetUrl }),
		).toEqual({
			tests: [],
			warnings: [],
			error: "The file is not valid JSON.",
		});
	});

	it("returns an error for an unrecognised schema", () => {
		const result = convertAITestCases(
			JSON.stringify({
				schema: "other-schema",
				version: AI_TESTCASE_VERSION,
				requests: [],
			}),
			{ method: "GET", url: targetUrl },
		);

		expect(result).toEqual({
			tests: [],
			warnings: [],
			error: `Unrecognised file. Expected schema "${AI_TESTCASE_SCHEMA}".`,
		});
	});

	it("returns an error for an unsupported major version", () => {
		const result = convertAITestCases(
			JSON.stringify({
				schema: AI_TESTCASE_SCHEMA,
				version: "2.0",
				requests: [],
			}),
			{ method: "GET", url: targetUrl },
		);

		expect(result).toEqual({
			tests: [],
			warnings: [],
			error: 'Unsupported version "2.0".',
		});
	});

	it("returns an error when requests array is missing or empty", () => {
		const result = convertAITestCases(
			JSON.stringify({
				schema: AI_TESTCASE_SCHEMA,
				version: AI_TESTCASE_VERSION,
				requests: [],
			}),
			{ method: "GET", url: targetUrl },
		);

		expect(result).toEqual({
			tests: [],
			warnings: [],
			error: "No requests found in the file.",
		});
	});

	it("returns formatted schema errors when the file violates the JSON schema", () => {
		const invalidFile = {
			schema: AI_TESTCASE_SCHEMA,
			version: AI_TESTCASE_VERSION,
			requests: [
				{
					method: "",
					url: "",
					testCases: [],
				},
			],
		};

		const result = convertAITestCases(JSON.stringify(invalidFile), {
			method: "GET",
			url: targetUrl,
		});

		expect(result.tests).toEqual([]);
		expect(result.error).toContain(
			"The test case file does not match the expected format:",
		);
	});

	it("returns an error when no request matches the current method and URL", () => {
		const sample = buildSampleTestCaseFile("GET", targetUrl);

		const result = convertAITestCases(JSON.stringify(sample), {
			method: "DELETE",
			url: targetUrl,
		});

		expect(result).toEqual({
			tests: [],
			warnings: [],
			error:
				"The test cases in this file are for a different request. Nothing was imported.",
		});
	});
});
