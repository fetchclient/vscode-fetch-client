import { describe, expect, it } from "vitest";
import { IQGRuleEvalContext } from "../../../../../fetch-client-core/helpers/qualityGate/qgEngineTypes";
import { resolveThresholds } from "../../../../../fetch-client-core/helpers/qualityGate/qualityGateEngine";
import { maintainabilityRules } from "../../../../../fetch-client-core/helpers/qualityGate/rules/maintainability.rules";
import { IRequestModel } from "../../../../../fetch-client-core/types/request.types";

function getRule(id: string) {
	const rule = maintainabilityRules.find((r) => r.id === id);
	if (!rule) {
		throw new Error(`Rule not found: ${id}`);
	}
	return rule;
}

function createContext(
	requestOverrides: Partial<IRequestModel> = {},
): IQGRuleEvalContext {
	return {
		reqId: "req-1",
		thresholds: resolveThresholds({}),
		input: {
			request: {
				id: "req-1",
				url: "{{baseUrl}}/users",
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
				notes: "Fetches user list",
				preFetch: { requests: [] },
				...requestOverrides,
			},
		},
	};
}

describe("maintainabilityRules", () => {
	describe("request-name", () => {
		const rule = getRule("request-name");

		it("passes when request name is non-empty", () => {
			expect(rule.evaluate(createContext({ name: "List Users" }))).toEqual({
				applicable: true,
				passed: true,
				severity: undefined,
				issue: undefined,
			});
		});

		it("fails with Medium severity when request name is empty or whitespace", () => {
			for (const name of ["", "   "]) {
				const outcome = rule.evaluate(createContext({ name }));
				expect(outcome.applicable).toBe(true);
				expect(outcome.passed).toBe(false);
				expect(outcome.severity).toBe("Medium");
				expect(outcome.issue?.description).toBe("Request name is empty");
			}
		});
	});

	describe("request-notes", () => {
		const rule = getRule("request-notes");

		it("passes when request notes are non-empty", () => {
			expect(
				rule.evaluate(createContext({ notes: "Returns paginated users" })),
			).toEqual({
				applicable: true,
				passed: true,
				severity: undefined,
				issue: undefined,
			});
		});

		it("fails with Low severity when request notes are missing or whitespace", () => {
			for (const notes of ["", "   ", undefined]) {
				const outcome = rule.evaluate(createContext({ notes }));
				expect(outcome.applicable).toBe(true);
				expect(outcome.passed).toBe(false);
				expect(outcome.severity).toBe("Low");
				expect(outcome.issue?.description).toBe("Request has no documentation");
			}
		});
	});

	describe("url-variable", () => {
		const rule = getRule("url-variable");

		it("passes when URL contains a {{variable}} placeholder", () => {
			expect(
				rule.evaluate(createContext({ url: "{{baseUrl}}/api/v1/users" })),
			).toEqual({
				applicable: true,
				passed: true,
				severity: undefined,
				issue: undefined,
			});
		});

		it("fails with Medium severity when URL has no {{variable}} placeholder", () => {
			const outcome = rule.evaluate(
				createContext({ url: "https://api.example.com/users" }),
			);
			expect(outcome.applicable).toBe(true);
			expect(outcome.passed).toBe(false);
			expect(outcome.severity).toBe("Medium");
			expect(outcome.issue?.description).toBe(
				"Request URL contains hardcoded values",
			);
		});
	});

	describe("token-variable", () => {
		const rule = getRule("token-variable");

		it("passes when auth is not bearertoken, token is empty, or token uses a variable", () => {
			for (const auth of [
				{
					authType: "none",
					userName: "",
					password: "",
					addTo: "",
					showPwd: false,
					tokenPrefix: "",
				},
				{
					authType: "bearertoken",
					userName: "",
					password: "",
					addTo: "",
					showPwd: false,
					tokenPrefix: "",
				},
				{
					authType: "bearertoken",
					userName: "",
					password: "{{accessToken}}",
					addTo: "",
					showPwd: false,
					tokenPrefix: "",
				},
			]) {
				expect(rule.evaluate(createContext({ auth }))).toEqual({
					applicable: true,
					passed: true,
					severity: undefined,
					issue: undefined,
				});
			}
		});

		it("fails with High severity when bearertoken password is hardcoded", () => {
			const outcome = rule.evaluate(
				createContext({
					auth: {
						authType: "bearertoken",
						userName: "",
						password: "hardcoded-secret-token",
						addTo: "",
						showPwd: false,
						tokenPrefix: "",
					},
				}),
			);
			expect(outcome.applicable).toBe(true);
			expect(outcome.passed).toBe(false);
			expect(outcome.severity).toBe("High");
			expect(outcome.issue?.description).toBe("Bearer token is hardcoded");
		});
	});

	describe("empty-headers", () => {
		const rule = getRule("empty-headers");

		it("passes when all enabled headers have non-empty keys and values", () => {
			const ctx = createContext({
				headers: [
					{ key: "Accept", value: "application/json", isChecked: true },
					{ key: "", value: "", isChecked: false },
				],
			});
			expect(rule.evaluate(ctx)).toEqual({
				applicable: true,
				passed: true,
				severity: undefined,
				issue: undefined,
			});
		});

		it("fails with Low severity when enabled headers have empty key or value", () => {
			const ctx = createContext({
				headers: [
					{ key: "X-Custom", value: "   ", isChecked: true },
					{ key: "", value: "123" },
				],
			});
			const outcome = rule.evaluate(ctx);
			expect(outcome.applicable).toBe(true);
			expect(outcome.passed).toBe(false);
			expect(outcome.severity).toBe("Low");
			expect(outcome.issue?.description).toBe("2 empty header(s) found");
		});
	});
});
