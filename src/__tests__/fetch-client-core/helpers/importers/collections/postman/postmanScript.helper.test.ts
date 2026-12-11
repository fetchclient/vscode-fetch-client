import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("uuid", () => ({
	v4: vi.fn(),
}));

import { v4 as uuidv4 } from "uuid";
import { PostmanScriptParser } from "../../../../../../fetch-client-core/helpers/importers/collections/postman/postmanScript.helper";
import {
	Event,
	Items,
} from "../../../../../../fetch-client-core/types/postman_2_1.types";

function makeReqItem(name: string, url: string, method = "GET"): Items {
	return {
		name,
		request: {
			url,
			method,
		},
	} as unknown as Items;
}

describe("PostmanScriptParser", () => {
	const mockUuid = vi.mocked(uuidv4 as unknown as () => string);
	let parser: PostmanScriptParser;

	beforeEach(() => {
		vi.clearAllMocks();
		let counter = 0;
		mockUuid.mockImplementation(() => `id-${++counter}`);
		parser = new PostmanScriptParser();
	});

	describe("precomputeIds and getId", () => {
		it("assigns ids recursively and tracks parentId and colId", () => {
			const childReq = makeReqItem("Child", "https://api.example.com/child");
			const folder = { name: "Auth", item: [childReq] } as unknown as Items;
			const rootReq = makeReqItem("Root", "https://api.example.com/root");

			parser.precomputeIds(
				[folder, rootReq],
				"",
				"col-1",
				(item) => (item.request as { url: string })?.url ?? "",
				(item) => (item.request as { method: string })?.method ?? "get",
			);

			expect(parser.getId(folder)).toEqual({
				id: "id-1",
				parentId: "",
				colId: "col-1",
			});
			expect(parser.getId(childReq)).toEqual({
				id: "id-2",
				parentId: "id-1",
				colId: "col-1",
			});
			expect(parser.getId(rootReq)).toEqual({
				id: "id-3",
				parentId: "",
				colId: "col-1",
			});
		});

		it("throws when requesting id for an unknown item", () => {
			const unseen = makeReqItem("Unseen", "https://example.com");
			expect(() => parser.getId(unseen)).toThrow(
				"PostmanScriptParser: id requested for an item not seen during precomputeIds()",
			);
		});
	});

	describe("getEventScript", () => {
		it("returns empty string when events are missing or disabled", () => {
			expect(parser.getEventScript(undefined, "test")).toBe("");
			expect(
				parser.getEventScript(
					[
						{ listen: "test", disabled: true, script: { exec: ["a"] } },
					] as Event[],
					"test",
				),
			).toBe("");
		});

		it("concatenates multiple enabled scripts of the matching listen type", () => {
			const events = [
				{
					listen: "test",
					script: { exec: ["line1", "line2"] },
				},
				{
					listen: "prerequest",
					script: { exec: "pre()" },
				},
				{
					listen: "test",
					script: { exec: "line3" },
				},
			] as unknown as Event[];

			expect(parser.getEventScript(events, "test")).toBe(
				"line1\nline2\n// --- next event ---\nline3",
			);
			expect(parser.getEventScript(events, "prerequest")).toBe("pre()");
		});
	});

	describe("parsePostmanTests", () => {
		it("returns only the empty placeholder row for empty scripts", () => {
			expect(parser.parsePostmanTests("")).toEqual([
				{ parameter: "", action: "", expectedValue: "" },
			]);
		});

		it("parses status, responseTime, headers, body, and status aliases while ignoring comments", () => {
			const script = `
				// pm.response.to.have.status(404);
				/* pm.response.to.have.status(500); */
				pm.response.to.have.status(200);
				pm.expect(pm.response.code).to.eql(200);
				pm.expect(pm.response.code).to.not.eql(500);
				pm.expect(pm.response.code).to.be.at.least(200);
				pm.expect(pm.response.code).to.be.at.most(299);
				pm.expect(pm.response.responseTime).to.be.below(300);
				pm.response.responseTime > 10;
				pm.response.to.be.json;
				pm.response.to.have.header("Content-Type", "application/json");
				pm.response.to.have.header("X-Trace");
				pm.expect(pm.response.headers.get("X-Custom")).to.include("abc");
				pm.expect(pm.response.headers.get("X-Custom")).to.not.eql("bad");
				pm.expect(pm.response.text()).to.include("hello");
				pm.expect(pm.response.text()).to.eql("hello world");
				pm.response.to.be.success;
				pm.response.to.be.error;
			`;

			const tests = parser.parsePostmanTests(script);

			expect(tests).toEqual([
				{ parameter: "Response Code", action: "equal", expectedValue: "200" },
				{
					parameter: "Response Code",
					action: "notEqual",
					expectedValue: "500",
				},
				{ parameter: "Response Code", action: ">=", expectedValue: "200" },
				{ parameter: "Response Code", action: "<=", expectedValue: "299" },
				{ parameter: "Response Time", action: "<", expectedValue: "300" },
				{ parameter: "Response Time", action: ">", expectedValue: "10" },
				{ parameter: "Response Body", action: "isJSON", expectedValue: "" },
				{
					parameter: "Content-Type",
					action: "equal",
					expectedValue: "application/json",
				},
				{
					parameter: "Header",
					action: "contains",
					expectedValue: "",
					customParameter: "X-Trace",
				},
				{
					parameter: "Header",
					action: "contains",
					expectedValue: "abc",
					customParameter: "X-Custom",
				},
				{
					parameter: "Header",
					action: "notEqual",
					expectedValue: "bad",
					customParameter: "X-Custom",
				},
				{
					parameter: "Response Body",
					action: "contains",
					expectedValue: "hello",
				},
				{
					parameter: "Response Body",
					action: "equal",
					expectedValue: "hello world",
				},
				{ parameter: "Response Code", action: ">=", expectedValue: "400" },
				{ parameter: "", action: "", expectedValue: "" },
			]);
		});

		it("parses JSON path assertions for jsonData, custom variables, and direct pm.response.json()", () => {
			const script = `
				const body = pm.response.json();
				pm.expect(body.users[0]["user-name"]).to.eql("Alice");
				pm.expect(jsonData.active).to.be.true;
				pm.expect(jsonData.deletedAt).to.be.null;
				pm.expect(pm.response.json().token).to.exist;
				pm.expect(body.count).to.be.at.least(1);
				pm.expect(body.count).to.be.at.most(10);
				pm.expect(function() { pm.response.json(); }).to.not.throw();
			`;

			const tests = parser.parsePostmanTests(script);

			expect(tests).toEqual([
				{
					parameter: "JSON",
					action: "equal",
					expectedValue: "Alice",
					customParameter: "users[0].user-name",
				},
				{
					parameter: "JSON",
					action: "equal",
					expectedValue: "true",
					customParameter: "active",
				},
				{
					parameter: "JSON",
					action: "equal",
					expectedValue: "null",
					customParameter: "deletedAt",
				},
				{
					parameter: "JSON",
					action: "type",
					expectedValue: "",
					customParameter: "token",
				},
				{
					parameter: "JSON",
					action: ">=",
					expectedValue: "1",
					customParameter: "count",
				},
				{
					parameter: "JSON",
					action: "<=",
					expectedValue: "10",
					customParameter: "count",
				},
				{
					parameter: "Response Body",
					action: "isJSON",
					expectedValue: "true",
				},
				{ parameter: "", action: "", expectedValue: "" },
			]);
		});
	});

	describe("parsePostmanSetVars", () => {
		it("returns empty placeholder for empty script", () => {
			expect(parser.parsePostmanSetVars("")).toEqual([
				{ parameter: "", key: "", variableName: "" },
			]);
		});

		it("extracts collectionVariables and globals from JSON, headers, body, and literals", () => {
			const script = `
				pm.collectionVariables.set("authToken", jsonData.data.token);
				pm.collectionVariables.set("rawBody", pm.response.text());
				pm.collectionVariables.set("traceId", pm.response.headers.get("X-Trace-Id"));
				pm.globals.set("envName", "staging");
				pm.globals.set("endpoint", \`\${host}/api\`);
			`;

			expect(parser.parsePostmanSetVars(script)).toEqual([
				{ parameter: "JSON", key: "data.token", variableName: "authToken" },
				{ parameter: "Response Body", key: "", variableName: "rawBody" },
				{ parameter: "Header", key: "X-Trace-Id", variableName: "traceId" },
				{ parameter: "Variable", key: "staging", variableName: "envName" },
				{
					parameter: "Variable",
					key: "`${host}/api`",
					variableName: "endpoint",
				},
				{ parameter: "", key: "", variableName: "" },
			]);
		});
	});

	describe("parsePreRequestScript", () => {
		it("returns empty result for empty script", () => {
			expect(parser.parsePreRequestScript("")).toEqual({
				runRequests: [],
				leftover: [],
			});
		});

		it("resolves pm.sendRequest calls with URL normalization and keeps unresolved/other code in leftover", () => {
			const loginReq = makeReqItem(
				"Login",
				"https://api.example.com:443/auth/",
				"POST",
			);
			const usersReq = makeReqItem(
				"Users",
				"https://{{host}}/users?b=2&a=1",
				"GET",
			);

			parser.precomputeIds(
				[loginReq, usersReq],
				"",
				"col-1",
				(item) => (item.request as { url: string })?.url ?? "",
				(item) => (item.request as { method: string })?.method ?? "get",
			);

			const script = `
				const ts = Date.now();
				pm.sendRequest("http://API.EXAMPLE.COM/auth#frag")
				pm.sendRequest({
					url: "https://other-host/users?a=1&b=2",
					method: "POST"
				}, function (err, res) {
					console.log(res.json());
				})
				pm.sendRequest("https://unknown.example.com/miss");
			`;

			const result = parser.parsePreRequestScript(script);

			expect(result.runRequests).toEqual([
				{
					reqId: "id-1",
					parentId: "",
					colId: "col-1",
					order: 0,
					condition: [
						{ parameter: "noCondition", action: "", expectedValue: "" },
					],
				},
				{
					reqId: "id-2",
					parentId: "",
					colId: "col-1",
					order: 1,
					condition: [
						{ parameter: "noCondition", action: "", expectedValue: "" },
					],
				},
			]);
			expect(result.leftover).toEqual([
				"const ts = Date.now();",
				'pm.sendRequest("https://unknown.example.com/miss");',
			]);
		});
	});
});
