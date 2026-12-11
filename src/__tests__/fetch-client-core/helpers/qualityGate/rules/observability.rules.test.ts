import { describe, expect, it } from "vitest";
import { IQGRuleEvalContext } from "../../../../../fetch-client-core/helpers/qualityGate/qgEngineTypes";
import { resolveThresholds } from "../../../../../fetch-client-core/helpers/qualityGate/qualityGateEngine";
import { observabilityRules } from "../../../../../fetch-client-core/helpers/qualityGate/rules/observability.rules";
import { ITableData } from "../../../../../fetch-client-core/types/common.types";
import { IReponseModel } from "../../../../../fetch-client-core/types/response.types";

function getRule(id: string) {
	const rule = observabilityRules.find((r) => r.id === id);
	if (!rule) {
		throw new Error(`Rule not found: ${id}`);
	}
	return rule;
}

function createContext(response?: {
	status?: number;
	responseData?: unknown;
	headers?: ITableData[];
}): IQGRuleEvalContext {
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
			},
			response: response
				? ({
						id: "res-1",
						headers: response.headers ?? [],
						cookies: [],
						response: {
							duration: 100,
							isError: false,
							responseData: response.responseData ?? "{}",
							size: "100 B",
							status: response.status ?? 200,
							statusText: "OK",
						},
					} as IReponseModel)
				: undefined,
		},
	};
}

describe("observabilityRules", () => {
	describe("correlation-id", () => {
		const rule = getRule("correlation-id");

		it("is not applicable when there is no response", () => {
			expect(rule.evaluate(createContext())).toEqual({ applicable: false });
		});

		it("passes when any supported correlation header is present", () => {
			for (const headerKey of [
				"X-Request-Id",
				"x-correlation-id",
				"Traceparent",
				"Request-Id",
			]) {
				const ctx = createContext({
					headers: [{ key: headerKey, value: "trace-123" }],
				});
				expect(rule.evaluate(ctx)).toEqual({
					applicable: true,
					passed: true,
					severity: undefined,
					issue: undefined,
				});
			}
		});

		it("fails with Medium severity when no correlation header is present", () => {
			const ctx = createContext({
				headers: [{ key: "Content-Type", value: "application/json" }],
			});
			const outcome = rule.evaluate(ctx);
			expect(outcome.applicable).toBe(true);
			expect(outcome.passed).toBe(false);
			expect(outcome.severity).toBe("Medium");
			expect(outcome.issue?.description).toBe(
				"Response does not include a Correlation ID",
			);
		});
	});

	describe("content-type", () => {
		const rule = getRule("content-type");

		it("is not applicable when there is no response", () => {
			expect(rule.evaluate(createContext())).toEqual({ applicable: false });
		});

		it("passes when Content-Type header is present", () => {
			const ctx = createContext({
				headers: [{ key: "Content-Type", value: "application/json" }],
			});
			expect(rule.evaluate(ctx)).toEqual({
				applicable: true,
				passed: true,
				severity: undefined,
				issue: undefined,
			});
		});

		it("fails with Medium severity when Content-Type header is missing", () => {
			const ctx = createContext({ headers: [] });
			const outcome = rule.evaluate(ctx);
			expect(outcome.applicable).toBe(true);
			expect(outcome.passed).toBe(false);
			expect(outcome.severity).toBe("Medium");
			expect(outcome.issue?.description).toBe(
				"Response missing Content-Type header",
			);
		});
	});

	describe("error-message", () => {
		const rule = getRule("error-message");

		it("is not applicable when there is no response or status is below 400", () => {
			expect(rule.evaluate(createContext())).toEqual({ applicable: false });
			expect(rule.evaluate(createContext({ status: 200 }))).toEqual({
				applicable: false,
			});
			expect(rule.evaluate(createContext({ status: 302 }))).toEqual({
				applicable: false,
			});
		});

		it("passes when a 4xx/5xx response has message, error, or title string", () => {
			for (const responseData of [
				'{"message":"Invalid input"}',
				'{"error":"Unauthorized"}',
				{ title: "Not Found" },
			]) {
				const ctx = createContext({ status: 400, responseData });
				expect(rule.evaluate(ctx)).toEqual({
					applicable: true,
					passed: true,
					severity: undefined,
					issue: undefined,
				});
			}
		});

		it("fails with Low severity when a 4xx/5xx response lacks a descriptive message", () => {
			for (const responseData of [
				'{"code":"E_FAIL"}',
				'{"message":123}',
				"plain text error",
			]) {
				const ctx = createContext({ status: 500, responseData });
				const outcome = rule.evaluate(ctx);
				expect(outcome.applicable).toBe(true);
				expect(outcome.passed).toBe(false);
				expect(outcome.severity).toBe("Low");
				expect(outcome.issue?.description).toBe(
					"Error response missing descriptive message",
				);
			}
		});
	});

	describe("error-code", () => {
		const rule = getRule("error-code");

		it("is not applicable when there is no response or status is below 400", () => {
			expect(rule.evaluate(createContext())).toEqual({ applicable: false });
			expect(rule.evaluate(createContext({ status: 204 }))).toEqual({
				applicable: false,
			});
		});

		it("passes when a 4xx/5xx response includes code or errorCode", () => {
			for (const responseData of [
				'{"code":"ERR_BAD_REQUEST"}',
				'{"errorCode":1001}',
				{ code: 0 },
			]) {
				const ctx = createContext({ status: 422, responseData });
				expect(rule.evaluate(ctx)).toEqual({
					applicable: true,
					passed: true,
					severity: undefined,
					issue: undefined,
				});
			}
		});

		it("fails with Low severity when a 4xx/5xx response lacks code and errorCode", () => {
			const ctx = createContext({
				status: 503,
				responseData: '{"message":"Service unavailable"}',
			});
			const outcome = rule.evaluate(ctx);
			expect(outcome.applicable).toBe(true);
			expect(outcome.passed).toBe(false);
			expect(outcome.severity).toBe("Low");
			expect(outcome.issue?.description).toBe(
				"Error response missing application error code",
			);
		});
	});
});
