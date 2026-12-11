import { AssertionTypes, getOperators } from "../../../fetch-client-core/helpers/aiTestCase.helper";
import { buildAIPrompt, buildDocumentationPrompt, buildTestCasePrompt } from "../../../fetch-client-core/helpers/aiPrompt.helper";
import { describe, it, expect, vi } from "vitest";
import type { IAIPromptRequest, IAIPromptResponse } from "../../../fetch-client-core/helpers/aiPrompt.helper";

vi.mock("../../../fetch-client-core/helpers/aiTestCase.helper", () => ({
	AssertionTypes: {
		equal: { hint: "exact match" },
		isJSON: {},
	},
	getOperators: (type: string) =>
		type === "equal" ? ["eq", "neq"] : ["isJSON"],
	buildSampleTestCaseFile: (method: string, url: string) => ({
		requests: [{ method, url, testCases: [] }],
	}),
}));

const makeRequest = (
	overrides: Partial<IAIPromptRequest> = {},
): IAIPromptRequest => ({
	method: "get",
	url: "https://api.example.com/users",
	params: [],
	headers: [],
	authType: "none",
	body: { bodyType: "none" } as any,
	...overrides,
});

const makeResponse = (
	overrides: Partial<IAIPromptResponse> = {},
): IAIPromptResponse => ({
	status: 200,
	statusText: "OK",
	duration: 42,
	headers: [],
	body: "{}",
	...overrides,
});

const NO_TRUNCATE = { truncateResponse: false };

describe("buildAIPrompt", () => {
	it("routes 'testcase' to the test case prompt", () => {
		const prompt = buildAIPrompt("testcase", makeRequest(), makeResponse(), "");
		expect(prompt).toContain("You are an API test engineer");
	});

	it("routes 'documentation' to the documentation prompt", () => {
		const prompt = buildAIPrompt(
			"documentation",
			makeRequest(),
			makeResponse(),
			"",
		);
		expect(prompt).toContain("You are a technical writer");
	});

	it("defaults to truncating the response when no options are given", () => {
		const prompt = buildAIPrompt("testcase", makeRequest(), makeResponse(), "");
		expect(prompt).toContain("Note: large arrays and long strings were shortened");
	});
});

describe("request section", () => {
	it("uppercases the method and shows the URL", () => {
		const prompt = buildDocumentationPrompt(
			makeRequest({ method: "post" }),
			makeResponse(),
			"",
			NO_TRUNCATE,
		);
		expect(prompt).toContain("Method: POST");
		expect(prompt).toContain("URL: https://api.example.com/users");
	});

	it("shows 'none' when authType is empty", () => {
		const prompt = buildDocumentationPrompt(
			makeRequest({ authType: "" }),
			makeResponse(),
			"",
			NO_TRUNCATE,
		);
		expect(prompt).toContain("Auth type: none");
	});

	it("shows '(none)' for empty tables", () => {
		const prompt = buildDocumentationPrompt(
			makeRequest(),
			makeResponse(),
			"",
			NO_TRUNCATE,
		);
		expect(prompt).toContain("Query parameters:\n(none)");
	});

	it("skips unchecked rows and rows without a key", () => {
		const prompt = buildDocumentationPrompt(
			makeRequest({
				params: [
					{ key: "page", value: "2", isChecked: true },
					{ key: "debug", value: "1", isChecked: false },
					{ key: "", value: "orphan", isChecked: true },
				] as any,
			}),
			makeResponse(),
			"",
			NO_TRUNCATE,
		);
		expect(prompt).toContain("- page: 2");
		expect(prompt).not.toContain("debug");
		expect(prompt).not.toContain("orphan");
	});
});

describe("redaction", () => {
	it("redacts sensitive header values", () => {
		const prompt = buildDocumentationPrompt(
			makeRequest({
				headers: [
					{ key: "Authorization", value: "Bearer abc", isChecked: true },
					{ key: "Accept", value: "application/json", isChecked: true },
				] as any,
			}),
			makeResponse(),
			"",
			NO_TRUNCATE,
		);
		expect(prompt).toContain("- Authorization: <redacted>");
		expect(prompt).toContain("- Accept: application/json");
		expect(prompt).not.toContain("Bearer abc");
	});

	it("keeps variable references in sensitive headers", () => {
		const prompt = buildDocumentationPrompt(
			makeRequest({
				headers: [
					{ key: "Authorization", value: "{{token}}", isChecked: true },
				] as any,
			}),
			makeResponse(),
			"",
			NO_TRUNCATE,
		);
		expect(prompt).toContain("- Authorization: {{token}}");
	});

	it("redacts sensitive keys in JSON response bodies", () => {
		const prompt = buildDocumentationPrompt(
			makeRequest(),
			makeResponse({ body: '{"token":"abc","name":"Ada"}' }),
			"",
			NO_TRUNCATE,
		);
		expect(prompt).toContain('"token": "<redacted>"');
		expect(prompt).toContain('"name": "Ada"');
		expect(prompt).not.toContain('"abc"');
	});

	it("redacts key=value pairs in non-JSON text bodies", () => {
		const prompt = buildDocumentationPrompt(
			makeRequest(),
			makeResponse({ body: "access_token=abc123&page=1" }),
			"",
			NO_TRUNCATE,
		);
		expect(prompt).toContain("access_token=<redacted>&page=1");
		expect(prompt).not.toContain("abc123");
	});

	it("redacts JWTs embedded in text", () => {
		const jwt = "eyJhbGciOi.eyJzdWIiOi.sig123";
		const prompt = buildDocumentationPrompt(
			makeRequest(),
			makeResponse({ body: `issued ${jwt} today` }),
			"",
			NO_TRUNCATE,
		);
		expect(prompt).toContain("issued <redacted> today");
		expect(prompt).not.toContain(jwt);
	});

	it("strips credentials from the URL and redacts sensitive query params", () => {
		const prompt = buildDocumentationPrompt(
			makeRequest({
				url: "https://user:pass@api.example.com/x?api_key=123&page=2",
			}),
			makeResponse(),
			"",
			NO_TRUNCATE,
		);
		expect(prompt).toContain(
			"URL: https://<redacted>@api.example.com/x?api_key=<redacted>&page=2",
		);
	});
});

describe("request body formatting", () => {
	it("formats raw bodies with the language and pretty-prints JSON", () => {
		const prompt = buildDocumentationPrompt(
			makeRequest({
				body: { bodyType: "raw", raw: { data: '{"a":1}', lang: "json" } } as any,
			}),
			makeResponse(),
			"",
			NO_TRUNCATE,
		);
		expect(prompt).toContain("Type: raw (json)");
		expect(prompt).toContain('"a": 1');
	});

	it("shows '(none)' for raw bodies without data", () => {
		const prompt = buildDocumentationPrompt(
			makeRequest({
				body: { bodyType: "raw", raw: { data: "", lang: "text" } } as any,
			}),
			makeResponse(),
			"",
			NO_TRUNCATE,
		);
		expect(prompt).toContain("Body:\n(none)");
	});

	it("formats x-www-form-urlencoded bodies", () => {
		const prompt = buildDocumentationPrompt(
			makeRequest({
				body: {
					bodyType: "formurlencoded",
					urlencoded: [{ key: "grant", value: "code", isChecked: true }],
				} as any,
			}),
			makeResponse(),
			"",
			NO_TRUNCATE,
		);
		expect(prompt).toContain("Type: x-www-form-urlencoded");
		expect(prompt).toContain("- grant: code");
	});

	it("formats form-data bodies", () => {
		const prompt = buildDocumentationPrompt(
			makeRequest({
				body: {
					bodyType: "formdata",
					formdata: [{ key: "file", value: "a.txt", isChecked: true }],
				} as any,
			}),
			makeResponse(),
			"",
			NO_TRUNCATE,
		);
		expect(prompt).toContain("Type: form-data");
		expect(prompt).toContain("- file: a.txt");
	});

	it("formats GraphQL bodies and redacts sensitive variables", () => {
		const prompt = buildDocumentationPrompt(
			makeRequest({
				body: {
					bodyType: "graphql",
					graphql: {
						query: "{ user { id } }",
						variables: '{"password":"s3cret"}',
					},
				} as any,
			}),
			makeResponse(),
			"",
			NO_TRUNCATE,
		);
		expect(prompt).toContain("Type: graphql");
		expect(prompt).toContain("{ user { id } }");
		expect(prompt).toContain('"password": "<redacted>"');
		expect(prompt).not.toContain("s3cret");
	});

	it("describes binary bodies by file name", () => {
		const prompt = buildDocumentationPrompt(
			makeRequest({
				body: { bodyType: "binary", binary: { fileName: "a.png" } } as any,
			}),
			makeResponse(),
			"",
			NO_TRUNCATE,
		);
		expect(prompt).toContain("Type: binary file (a.png)");
	});
});

describe("response section", () => {
	it("shows status, status text and duration", () => {
		const prompt = buildDocumentationPrompt(
			makeRequest(),
			makeResponse({ status: 404, statusText: "Not Found", duration: 15 }),
			"",
			NO_TRUNCATE,
		);
		expect(prompt).toContain("Status: 404 Not Found");
		expect(prompt).toContain("Time: 15 ms");
	});

	it("omits low-value response headers and rate-limit headers", () => {
		const prompt = buildDocumentationPrompt(
			makeRequest(),
			makeResponse({
				headers: [
					{ key: "Date", value: "now", isChecked: true },
					{ key: "X-RateLimit-Remaining", value: "9", isChecked: true },
					{ key: "Content-Type", value: "application/json", isChecked: true },
				] as any,
			}),
			"",
			NO_TRUNCATE,
		);
		expect(prompt).not.toContain("- Date:");
		expect(prompt).not.toContain("X-RateLimit-Remaining");
		expect(prompt).toContain("- Content-Type: application/json");
	});

	it("keeps rate-limit headers in the request section", () => {
		const prompt = buildDocumentationPrompt(
			makeRequest({
				headers: [
					{ key: "X-RateLimit-Remaining", value: "9", isChecked: true },
				] as any,
			}),
			makeResponse(),
			"",
			NO_TRUNCATE,
		);
		expect(prompt).toContain("- X-RateLimit-Remaining: 9");
	});

	it("serializes non-string bodies", () => {
		const prompt = buildDocumentationPrompt(
			makeRequest(),
			makeResponse({ body: { ok: true } as any }),
			"",
			NO_TRUNCATE,
		);
		expect(prompt).toContain('"ok": true');
	});

	it("does not add the shortening note when truncation is off", () => {
		const prompt = buildDocumentationPrompt(
			makeRequest(),
			makeResponse(),
			"",
			NO_TRUNCATE,
		);
		expect(prompt).not.toContain("Note: large arrays");
	});

	it("shortens arrays beyond 3 items when truncation is on", () => {
		const prompt = buildDocumentationPrompt(
			makeRequest(),
			makeResponse({ body: '{"items":[1,2,3,4,5]}' }),
			"",
			{ truncateResponse: true },
		);
		expect(prompt).toContain('"...[2 more items, total 5]"');
		expect(prompt).not.toContain("\n    5");
		expect(prompt).toContain("Note: large arrays and long strings were shortened");
	});

	it("shortens strings longer than 200 characters when truncation is on", () => {
		const long = "a".repeat(250);
		const prompt = buildDocumentationPrompt(
			makeRequest(),
			makeResponse({ body: JSON.stringify({ text: long }) }),
			"",
			{ truncateResponse: true },
		);
		expect(prompt).toContain(`"${"a".repeat(200)}...[truncated]"`);
		expect(prompt).not.toContain("a".repeat(201));
	});

	it("truncates non-JSON bodies to 12000 characters when shrinking", () => {
		const prompt = buildDocumentationPrompt(
			makeRequest(),
			makeResponse({ body: "y".repeat(20000) }),
			"",
			{ truncateResponse: true },
		);
		expect(prompt).toContain("\n...[truncated]");
		expect(prompt).not.toContain("y".repeat(12001));
	});

	it("truncates long bodies to 20000 characters without shrinking", () => {
		const prompt = buildDocumentationPrompt(
			makeRequest(),
			makeResponse({ body: "x".repeat(25000) }),
			"",
			NO_TRUNCATE,
		);
		expect(prompt).toContain("\n...[truncated]");
		expect(prompt).not.toContain("x".repeat(20001));
	});
});

describe("buildTestCasePrompt", () => {
	it("lists every allowed assertion type with its operators", () => {
		const prompt = buildTestCasePrompt(
			makeRequest(),
			makeResponse(),
			"",
			NO_TRUNCATE,
		);
		expect(prompt).toContain('"requests"');

		for (const type of Object.keys(AssertionTypes)) {
			const operators = getOperators(type).join(", ");
			expect(prompt).toContain(`- type "${type}" -> operators: ${operators}`);
		}
	});

	it("includes the strict JSON output rules", () => {
		const prompt = buildTestCasePrompt(
			makeRequest(),
			makeResponse(),
			"",
			NO_TRUNCATE,
		);
		expect(prompt).toContain("Return only valid JSON");
		expect(prompt).toContain('Copy "method" and "url" of the request exactly');
	});
});

describe("additional instructions", () => {
	it("adds trimmed notes under a dedicated heading", () => {
		const prompt = buildDocumentationPrompt(
			makeRequest(),
			makeResponse(),
			"  Focus on error handling.  ",
			NO_TRUNCATE,
		);
		expect(prompt).toContain(
			"## Additional instructions\nFocus on error handling.",
		);
	});

	it("omits the heading when notes are blank", () => {
		const prompt = buildTestCasePrompt(
			makeRequest(),
			makeResponse(),
			"   ",
			NO_TRUNCATE,
		);
		expect(prompt).not.toContain("## Additional instructions");
	});
});