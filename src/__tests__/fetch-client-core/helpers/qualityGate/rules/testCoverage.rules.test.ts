import { describe, expect, it } from "vitest";
import { IQGRuleEvalContext } from "../../../../../fetch-client-core/helpers/qualityGate/qgEngineTypes";
import { resolveThresholds } from "../../../../../fetch-client-core/helpers/qualityGate/qualityGateEngine";
import { testCoverageRules } from "../../../../../fetch-client-core/helpers/qualityGate/rules/testCoverage.rules";
import { IRequestModel } from "../../../../../fetch-client-core/types/request.types";
import { IReponseModel } from "../../../../../fetch-client-core/types/response.types";

function getRule(id: string) {
	const rule = testCoverageRules.find((r) => r.id === id);
	if (!rule) {
		throw new Error(`Rule not found: ${id}`);
	}
	return rule;
}

function createContext(
	requestOverrides: Partial<IRequestModel> = {},
	response?: Partial<IReponseModel>,
): IQGRuleEvalContext {
	return {
		reqId: "req-1",
		thresholds: resolveThresholds({}),
		input: {
			request: {
				id: "req-1",
				url: "https://api.example.com/users",
				name: "Get Users",
				createdTime: "",
				modifiedTime: "",
				method: "get",
				params: [],
				auth: {
					authType: "none",
					userName: "",
					password: "",
					addTo: "",
					showPwd: false,
					tokenPrefix: "",
				},
				headers: [],
				body: { bodyType: "none" },
				tests: [],
				setvar: [],
				notes: "",
				preFetch: { requests: [] },
				...requestOverrides,
			},
			response: response as IReponseModel | undefined,
		},
	};
}

describe("testCoverageRules", () => {
	describe("tests-defined", () => {
		const rule = getRule("tests-defined");

		it("passes when at least one non-empty test assertion is defined", () => {
			const ctx = createContext({
				tests: [
					{ parameter: "Response Code", action: "equal", expectedValue: "200" },
				],
			});
			expect(rule.evaluate(ctx)).toEqual({
				applicable: true,
				passed: true,
				severity: undefined,
				issue: undefined,
			});
		});

		it("fails with High severity when tests are missing or have empty parameters", () => {
			for (const tests of [
				undefined,
				[],
				[{ parameter: "", action: "equal", expectedValue: "200" }],
			]) {
				const ctx = createContext({ tests });
				const outcome = rule.evaluate(ctx);
				expect(outcome.applicable).toBe(true);
				expect(outcome.passed).toBe(false);
				expect(outcome.severity).toBe("High");
				expect(outcome.issue?.description).toBe("No test assertions defined");
			}
		});
	});

	describe("status-test", () => {
		const rule = getRule("status-test");

		it("passes when a Response Code assertion is present", () => {
			const ctx = createContext({
				tests: [
					{ parameter: "Response Code", action: "equal", expectedValue: "200" },
				],
			});
			expect(rule.evaluate(ctx)).toEqual({
				applicable: true,
				passed: true,
				severity: undefined,
				issue: undefined,
			});
		});

		it("fails with Medium severity when Response Code assertion is missing", () => {
			const ctx = createContext({
				tests: [
					{
						parameter: "Response Body",
						action: "contains",
						expectedValue: "ok",
					},
				],
			});
			const outcome = rule.evaluate(ctx);
			expect(outcome.applicable).toBe(true);
			expect(outcome.passed).toBe(false);
			expect(outcome.severity).toBe("Medium");
			expect(outcome.issue?.description).toBe("No status code assertion");
		});
	});

	describe("body-test", () => {
		const rule = getRule("body-test");

		it("passes for Response Body, Response JSON Body, or customParameter assertions", () => {
			for (const testCase of [
				{ parameter: "Response Body", action: "contains", expectedValue: "id" },
				{
					parameter: "Response JSON Body",
					action: "equal",
					expectedValue: "true",
				},
				{
					parameter: "Custom",
					action: "equal",
					expectedValue: "1",
					customParameter: "data.id",
				},
			]) {
				const ctx = createContext({ tests: [testCase] });
				expect(rule.evaluate(ctx)).toEqual({
					applicable: true,
					passed: true,
					severity: undefined,
					issue: undefined,
				});
			}
		});

		it("fails with Medium severity when no body assertion is defined", () => {
			const ctx = createContext({
				tests: [
					{ parameter: "Response Code", action: "equal", expectedValue: "200" },
				],
			});
			const outcome = rule.evaluate(ctx);
			expect(outcome.applicable).toBe(true);
			expect(outcome.passed).toBe(false);
			expect(outcome.severity).toBe("Medium");
			expect(outcome.issue?.description).toBe("No response body validation");
		});
	});

	describe("response-time", () => {
		const rule = getRule("response-time");

		it("passes when a Response Time assertion is present", () => {
			const ctx = createContext({
				tests: [
					{
						parameter: "Response Time",
						action: "lessThan",
						expectedValue: "500",
					},
				],
			});
			expect(rule.evaluate(ctx)).toEqual({
				applicable: true,
				passed: true,
				severity: undefined,
				issue: undefined,
			});
		});

		it("fails with Low severity when Response Time assertion is missing", () => {
			const ctx = createContext({ tests: [] });
			const outcome = rule.evaluate(ctx);
			expect(outcome.applicable).toBe(true);
			expect(outcome.passed).toBe(false);
			expect(outcome.severity).toBe("Low");
			expect(outcome.issue?.description).toBe("No response time validation");
		});
	});

	describe("header-test", () => {
		const rule = getRule("header-test");

		it("passes when a Response Header assertion is present", () => {
			const ctx = createContext({
				tests: [
					{
						parameter: "Response Header",
						action: "contains",
						expectedValue: "json",
					},
				],
			});
			expect(rule.evaluate(ctx)).toEqual({
				applicable: true,
				passed: true,
				severity: undefined,
				issue: undefined,
			});
		});

		it("fails with Low severity when Response Header assertion is missing", () => {
			const ctx = createContext({ tests: [] });
			const outcome = rule.evaluate(ctx);
			expect(outcome.applicable).toBe(true);
			expect(outcome.passed).toBe(false);
			expect(outcome.severity).toBe("Low");
			expect(outcome.issue?.description).toBe("No response header validation");
		});
	});

	describe("tests-pass", () => {
		const rule = getRule("tests-pass");

		it("passes when there is no response or all non-empty testResults pass", () => {
			expect(rule.evaluate(createContext())).toEqual({
				applicable: true,
				passed: true,
				severity: undefined,
				issue: undefined,
			});

			const ctx = createContext(
				{},
				{
					testResults: [
						{ test: "Response Code == 200", actualValue: "200", result: true },
						{ test: "", actualValue: "", result: false },
					],
				},
			);
			expect(rule.evaluate(ctx)).toEqual({
				applicable: true,
				passed: true,
				severity: undefined,
				issue: undefined,
			});
		});

		it("fails with Critical severity when one or more tests fail", () => {
			const ctx = createContext(
				{},
				{
					testResults: [
						{ test: "Response Code == 200", actualValue: "500", result: false },
						{ test: "Response Time < 500", actualValue: "700", result: false },
						{ test: "Header present", actualValue: "yes", result: true },
					],
				},
			);
			const outcome = rule.evaluate(ctx);
			expect(outcome.applicable).toBe(true);
			expect(outcome.passed).toBe(false);
			expect(outcome.severity).toBe("Critical");
			expect(outcome.issue?.description).toBe("2 test(s) failed");
		});
	});
});
