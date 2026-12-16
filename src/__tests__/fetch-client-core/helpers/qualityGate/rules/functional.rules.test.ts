import { describe, expect, it } from "vitest";
import { IQGRuleEvalContext } from "../../../../../fetch-client-core/helpers/qualityGate/qgEngineTypes";
import { resolveThresholds } from "../../../../../fetch-client-core/helpers/qualityGate/qualityGateEngine";
import { functionalRules } from "../../../../../fetch-client-core/helpers/qualityGate/rules/functional.rules";
import { IRequestModel } from "../../../../../fetch-client-core/types/request.types";
import {
	IReponseModel,
	ITestResult,
} from "../../../../../fetch-client-core/types/response.types";

function getRule(id: string) {
	const rule = functionalRules.find((r) => r.id === id);
	if (!rule) {
		throw new Error(`Rule not found: ${id}`);
	}
	return rule;
}

function createContext(
	requestOverrides: Partial<IRequestModel> = {},
	response?: {
		status?: number;
		isError?: boolean;
		responseData?: unknown;
		testResults?: ITestResult[];
	},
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
			response: response
				? ({
						id: "res-1",
						headers: [],
						cookies: [],
						testResults: response.testResults,
						response: {
							duration: 120,
							isError: response.isError ?? false,
							responseData:
								response.responseData !== undefined
									? response.responseData
									: '{"ok":true}',
							size: "128 B",
							status: response.status ?? 200,
							statusText: "OK",
						},
					} as IReponseModel)
				: undefined,
		},
	};
}

describe("functionalRules", () => {
	describe("no-response", () => {
		const rule = getRule("no-response");

		it("passes when a response is recorded", () => {
			expect(rule.evaluate(createContext({}, { status: 200 }))).toEqual({
				applicable: true,
				passed: true,
				severity: undefined,
				issue: undefined,
			});
		});

		it("fails with High severity when no response is recorded", () => {
			const outcome = rule.evaluate(createContext());
			expect(outcome.applicable).toBe(true);
			expect(outcome.passed).toBe(false);
			expect(outcome.severity).toBe("High");
			expect(outcome.issue?.description).toBe(
				"No response recorded for this request",
			);
		});
	});

	describe("network-error", () => {
		const rule = getRule("network-error");

		it("is not applicable without a response", () => {
			expect(rule.evaluate(createContext())).toEqual({ applicable: false });
		});

		it("passes when status is non-zero and isError is false", () => {
			expect(
				rule.evaluate(createContext({}, { status: 200, isError: false })),
			).toEqual({
				applicable: true,
				passed: true,
				severity: undefined,
				issue: undefined,
			});
		});

		it("fails with Critical severity on status 0 or isError true", () => {
			for (const res of [
				{ status: 0, isError: false },
				{ status: 200, isError: true },
			]) {
				const outcome = rule.evaluate(createContext({}, res));
				expect(outcome.applicable).toBe(true);
				expect(outcome.passed).toBe(false);
				expect(outcome.severity).toBe("Critical");
				expect(outcome.issue?.description).toBe(
					"Network / connection error - status code is 0",
				);
			}
		});
	});

	describe("server-error", () => {
		const rule = getRule("server-error");

		it("is not applicable without a response", () => {
			expect(rule.evaluate(createContext())).toEqual({ applicable: false });
		});

		it("passes for status codes below 500", () => {
			for (const status of [200, 404, 499]) {
				expect(rule.evaluate(createContext({}, { status }))).toEqual({
					applicable: true,
					passed: true,
					severity: undefined,
					issue: undefined,
				});
			}
		});

		it("fails with Critical severity for 5xx status codes", () => {
			const outcome = rule.evaluate(createContext({}, { status: 503 }));
			expect(outcome.applicable).toBe(true);
			expect(outcome.passed).toBe(false);
			expect(outcome.severity).toBe("Critical");
			expect(outcome.issue?.description).toContain("Server error 503");
		});
	});

	describe("client-error", () => {
		const rule = getRule("client-error");

		it("is not applicable without a response", () => {
			expect(rule.evaluate(createContext())).toEqual({ applicable: false });
		});

		it("passes for non-4xx status codes", () => {
			for (const status of [200, 304, 500]) {
				expect(rule.evaluate(createContext({}, { status }))).toEqual({
					applicable: true,
					passed: true,
					severity: undefined,
					issue: undefined,
				});
			}
		});

		it("fails with High severity for 4xx status codes", () => {
			const outcome = rule.evaluate(createContext({}, { status: 404 }));
			expect(outcome.applicable).toBe(true);
			expect(outcome.passed).toBe(false);
			expect(outcome.severity).toBe("High");
			expect(outcome.issue?.description).toBe("Client error 404 returned");
		});
	});

	describe("no-tests-defined", () => {
		const rule = getRule("no-tests-defined");

		it("is not applicable without a response", () => {
			expect(rule.evaluate(createContext())).toEqual({ applicable: false });
		});

		it("passes when at least one non-empty test is defined", () => {
			const ctx = createContext(
				{
					tests: [
						{
							parameter: "Response Code",
							action: "equal",
							expectedValue: "200",
						},
					],
				},
				{ status: 200 },
			);
			expect(rule.evaluate(ctx)).toEqual({
				applicable: true,
				passed: true,
				severity: undefined,
				issue: undefined,
			});
		});

		it("fails with Medium severity when no valid test assertions exist", () => {
			const ctx = createContext(
				{ tests: [{ parameter: "", action: "equal", expectedValue: "200" }] },
				{ status: 200 },
			);
			const outcome = rule.evaluate(ctx);
			expect(outcome.applicable).toBe(true);
			expect(outcome.passed).toBe(false);
			expect(outcome.severity).toBe("Medium");
			expect(outcome.issue?.description).toBe(
				"No test assertions defined for this request",
			);
		});
	});

	describe("failing-tests", () => {
		const rule = getRule("failing-tests");

		it("is not applicable without a response", () => {
			expect(rule.evaluate(createContext())).toEqual({ applicable: false });
		});

		it("passes when all non-empty testResults pass", () => {
			const ctx = createContext(
				{},
				{
					status: 200,
					testResults: [
						{ test: "Status == 200", actualValue: "200", result: true },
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

		it("fails with High severity when one or more tests fail", () => {
			const ctx = createContext(
				{},
				{
					status: 500,
					testResults: [
						{ test: "Status == 200", actualValue: "500", result: false },
						{ test: "Body has id", actualValue: "null", result: false },
					],
				},
			);
			const outcome = rule.evaluate(ctx);
			expect(outcome.applicable).toBe(true);
			expect(outcome.passed).toBe(false);
			expect(outcome.severity).toBe("High");
			expect(outcome.issue?.description).toBe(
				"2 test assertion(s) are currently failing",
			);
			expect(outcome.issue?.suggestedFix).toBe(
				"Failed: Status == 200; Body has id",
			);
		});
	});

	describe("empty-body-2xx", () => {
		const rule = getRule("empty-body-2xx");

		it("is not applicable without a response", () => {
			expect(rule.evaluate(createContext())).toEqual({ applicable: false });
		});

		it("passes for 2xx with body, 204, non-2xx, HEAD, and DELETE requests", () => {
			const cases: Array<[Partial<IRequestModel>, number, unknown]> = [
				[{ method: "get" }, 200, '{"id":1}'],
				[{ method: "get" }, 204, ""],
				[{ method: "get" }, 404, ""],
				[{ method: "head" }, 200, ""],
				[{ method: "delete" }, 200, ""],
			];
			for (const [req, status, responseData] of cases) {
				expect(
					rule.evaluate(createContext(req, { status, responseData })),
				).toEqual({
					applicable: true,
					passed: true,
					severity: undefined,
					issue: undefined,
				});
			}
		});

		it("fails with Medium severity for 2xx non-204 GET/POST with empty body", () => {
			const outcome = rule.evaluate(
				createContext({ method: "get" }, { status: 200, responseData: "" }),
			);
			expect(outcome.applicable).toBe(true);
			expect(outcome.passed).toBe(false);
			expect(outcome.severity).toBe("Medium");
			expect(outcome.issue?.description).toBe(
				"Empty response body on a successful (2xx) response",
			);
		});
	});
});
