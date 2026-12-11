import { describe, expect, it } from "vitest";
import { IQGRuleEvalContext } from "../../../../../fetch-client-core/helpers/qualityGate/qgEngineTypes";
import { resolveThresholds } from "../../../../../fetch-client-core/helpers/qualityGate/qualityGateEngine";
import { securityRules } from "../../../../../fetch-client-core/helpers/qualityGate/rules/security.rules";
import { ITableData } from "../../../../../fetch-client-core/types/common.types";
import { IRequestModel } from "../../../../../fetch-client-core/types/request.types";
import { IReponseModel } from "../../../../../fetch-client-core/types/response.types";

function getRule(id: string) {
	const rule = securityRules.find((r) => r.id === id);
	if (!rule) {
		throw new Error(`Rule not found: ${id}`);
	}
	return rule;
}

function createContext(
	requestOverrides: Partial<IRequestModel> = {},
	response?: {
		responseData?: unknown;
		headers?: ITableData[];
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
						headers: response.headers ?? [],
						cookies: [],
						response: {
							duration: 100,
							isError: false,
							responseData: response.responseData ?? "{}",
							size: "100 B",
							status: 200,
							statusText: "OK",
						},
					} as IReponseModel)
				: undefined,
		},
	};
}

describe("securityRules", () => {
	describe("credentials-over-http", () => {
		const rule = getRule("credentials-over-http");

		it("passes for HTTPS URLs or HTTP URLs without auth", () => {
			expect(
				rule.evaluate(
					createContext({
						url: "https://api.example.com/users",
						auth: {
							authType: "bearertoken",
							userName: "",
							password: "{{token}}",
							addTo: "",
							showPwd: false,
							tokenPrefix: "",
						},
					}),
				),
			).toEqual({
				applicable: true,
				passed: true,
				severity: undefined,
				issue: undefined,
			});

			expect(
				rule.evaluate(
					createContext({
						url: "http://api.example.com/health",
						auth: {
							authType: "none",
							userName: "",
							password: "",
							addTo: "",
							showPwd: false,
							tokenPrefix: "",
						},
					}),
				),
			).toEqual({
				applicable: true,
				passed: true,
				severity: undefined,
				issue: undefined,
			});
		});

		it("fails with Critical severity when auth is configured over plain HTTP", () => {
			const outcome = rule.evaluate(
				createContext({
					url: "http://api.example.com/users",
					auth: {
						authType: "basic",
						userName: "u",
						password: "p",
						addTo: "",
						showPwd: false,
						tokenPrefix: "",
					},
				}),
			);
			expect(outcome.applicable).toBe(true);
			expect(outcome.passed).toBe(false);
			expect(outcome.severity).toBe("Critical");
			expect(outcome.issue?.description).toBe(
				"Credentials transmitted over plain HTTP (not HTTPS)",
			);
		});
	});

	describe("secret-in-query-param", () => {
		const rule = getRule("secret-in-query-param");

		it("passes when query parameters do not contain sensitive names", () => {
			const ctx = createContext({
				params: [{ key: "page", value: "1" }],
			});
			expect(rule.evaluate(ctx)).toEqual({
				applicable: true,
				passed: true,
				severity: undefined,
				issue: undefined,
			});
		});

		it("fails with High severity when a sensitive parameter name is present", () => {
			for (const key of ["apiKey", "token", "access_token", "password"]) {
				const outcome = rule.evaluate(
					createContext({ params: [{ key, value: "abc" }] }),
				);
				expect(outcome.applicable).toBe(true);
				expect(outcome.passed).toBe(false);
				expect(outcome.severity).toBe("High");
				expect(outcome.issue?.description).toBe(
					"API key or secret passed as a query parameter",
				);
			}
		});
	});

	describe("sensitive-keyword-in-path", () => {
		const rule = getRule("sensitive-keyword-in-path");

		it("passes when URL path contains no sensitive keywords", () => {
			const ctx = createContext({
				url: "https://api.example.com/users?token=ignored-in-path-check",
			});
			expect(rule.evaluate(ctx)).toEqual({
				applicable: true,
				passed: true,
				severity: undefined,
				issue: undefined,
			});
		});

		it("fails with Critical severity when URL path contains password, secret, token, or credential", () => {
			for (const segment of ["password", "secret", "token", "credential"]) {
				const outcome = rule.evaluate(
					createContext({ url: `https://api.example.com/users/${segment}` }),
				);
				expect(outcome.applicable).toBe(true);
				expect(outcome.passed).toBe(false);
				expect(outcome.severity).toBe("Critical");
				expect(outcome.issue?.description).toBe(
					"Sensitive keyword detected in the URL path",
				);
			}
		});
	});

	describe("no-auth-mutation", () => {
		const rule = getRule("no-auth-mutation");

		it("passes for GET, GraphQL endpoints, or authenticated mutations", () => {
			expect(rule.evaluate(createContext({ method: "get" }))).toEqual({
				applicable: true,
				passed: true,
				severity: undefined,
				issue: undefined,
			});

			expect(
				rule.evaluate(
					createContext({
						method: "post",
						url: "https://api.example.com/graphql",
					}),
				),
			).toEqual({
				applicable: true,
				passed: true,
				severity: undefined,
				issue: undefined,
			});

			expect(
				rule.evaluate(
					createContext({
						method: "post",
						auth: {
							authType: "bearertoken",
							userName: "",
							password: "{{tok}}",
							addTo: "",
							showPwd: false,
							tokenPrefix: "",
						},
					}),
				),
			).toEqual({
				applicable: true,
				passed: true,
				severity: undefined,
				issue: undefined,
			});
		});

		it("fails with High severity for unauthenticated POST/PUT/PATCH/DELETE endpoints", () => {
			for (const method of ["post", "put", "patch", "delete"] as const) {
				const outcome = rule.evaluate(createContext({ method }));
				expect(outcome.applicable).toBe(true);
				expect(outcome.passed).toBe(false);
				expect(outcome.severity).toBe("High");
				expect(outcome.issue?.description).toBe(
					"No authentication on a state-changing endpoint",
				);
			}
		});
	});

	describe("hardcoded-bearer-token", () => {
		const rule = getRule("hardcoded-bearer-token");

		it("passes when token uses a {{variable}} or auth is not bearertoken", () => {
			expect(
				rule.evaluate(
					createContext({
						auth: {
							authType: "bearertoken",
							userName: "",
							password: "{{accessToken}}",
							addTo: "",
							showPwd: false,
							tokenPrefix: "",
						},
					}),
				),
			).toEqual({
				applicable: true,
				passed: true,
				severity: undefined,
				issue: undefined,
			});
		});

		it("fails with High severity when bearertoken value is hardcoded", () => {
			const outcome = rule.evaluate(
				createContext({
					auth: {
						authType: "bearertoken",
						userName: "",
						password: "raw-token-value",
						addTo: "",
						showPwd: false,
						tokenPrefix: "",
					},
				}),
			);
			expect(outcome.applicable).toBe(true);
			expect(outcome.passed).toBe(false);
			expect(outcome.severity).toBe("High");
			expect(outcome.issue?.description).toContain(
				"Bearer token appears hardcoded",
			);
		});
	});

	describe("weak-auth-scheme", () => {
		const rule = getRule("weak-auth-scheme");

		it("passes when authType is not basic", () => {
			expect(
				rule.evaluate(
					createContext({
						auth: {
							authType: "oauth2",
							userName: "",
							password: "",
							addTo: "",
							showPwd: false,
							tokenPrefix: "",
						},
					}),
				),
			).toEqual({
				applicable: true,
				passed: true,
				severity: undefined,
				issue: undefined,
			});
		});

		it("fails with Medium severity when authType is basic", () => {
			const outcome = rule.evaluate(
				createContext({
					auth: {
						authType: "basic",
						userName: "u",
						password: "p",
						addTo: "",
						showPwd: false,
						tokenPrefix: "",
					},
				}),
			);
			expect(outcome.applicable).toBe(true);
			expect(outcome.passed).toBe(false);
			expect(outcome.severity).toBe("Medium");
			expect(outcome.issue?.description).toBe("Basic Authentication in use");
		});
	});

	describe("missing-header-x-content-type-options", () => {
		const rule = getRule("missing-header-x-content-type-options");

		it("is not applicable without a response", () => {
			expect(rule.evaluate(createContext())).toEqual({ applicable: false });
		});

		it("passes when header is present and fails with Medium severity when missing", () => {
			expect(
				rule.evaluate(
					createContext(
						{},
						{
							headers: [{ key: "X-Content-Type-Options", value: "nosniff" }],
						},
					),
				),
			).toEqual({
				applicable: true,
				passed: true,
				severity: undefined,
				issue: undefined,
			});

			const outcome = rule.evaluate(createContext({}, { headers: [] }));
			expect(outcome.applicable).toBe(true);
			expect(outcome.passed).toBe(false);
			expect(outcome.severity).toBe("Medium");
		});
	});

	describe("missing-header-x-frame-options", () => {
		const rule = getRule("missing-header-x-frame-options");

		it("is not applicable without a response", () => {
			expect(rule.evaluate(createContext())).toEqual({ applicable: false });
		});

		it("passes when header is present and fails with Medium severity when missing", () => {
			expect(
				rule.evaluate(
					createContext(
						{},
						{ headers: [{ key: "X-Frame-Options", value: "DENY" }] },
					),
				),
			).toEqual({
				applicable: true,
				passed: true,
				severity: undefined,
				issue: undefined,
			});

			const outcome = rule.evaluate(createContext({}, { headers: [] }));
			expect(outcome.applicable).toBe(true);
			expect(outcome.passed).toBe(false);
			expect(outcome.severity).toBe("Medium");
		});
	});

	describe("missing-header-hsts", () => {
		const rule = getRule("missing-header-hsts");

		it("is not applicable without a response", () => {
			expect(rule.evaluate(createContext())).toEqual({ applicable: false });
		});

		it("passes when header is present and fails with Medium severity when missing", () => {
			expect(
				rule.evaluate(
					createContext(
						{},
						{
							headers: [
								{
									key: "Strict-Transport-Security",
									value: "max-age=31536000",
								},
							],
						},
					),
				),
			).toEqual({
				applicable: true,
				passed: true,
				severity: undefined,
				issue: undefined,
			});

			const outcome = rule.evaluate(createContext({}, { headers: [] }));
			expect(outcome.applicable).toBe(true);
			expect(outcome.passed).toBe(false);
			expect(outcome.severity).toBe("Medium");
		});
	});

	describe("stack-trace-exposed", () => {
		const rule = getRule("stack-trace-exposed");

		it("passes when response body has no stack trace", () => {
			expect(
				rule.evaluate(
					createContext({}, { responseData: '{"error":"Not found"}' }),
				),
			).toEqual({
				applicable: true,
				passed: true,
				severity: undefined,
				issue: undefined,
			});
		});

		it("fails with High severity when response body contains a stack trace", () => {
			const outcome = rule.evaluate(
				createContext({}, { responseData: "Error: boom\n\tat src/app.ts:42" }),
			);
			expect(outcome.applicable).toBe(true);
			expect(outcome.passed).toBe(false);
			expect(outcome.severity).toBe("High");
			expect(outcome.issue?.description).toBe(
				"Stack trace exposed in the response body",
			);
		});
	});

	describe("sensitive-data-leak", () => {
		const rule = getRule("sensitive-data-leak");

		it("passes when response body contains no secret patterns", () => {
			expect(
				rule.evaluate(createContext({}, { responseData: '{"user":"alice"}' })),
			).toEqual({
				applicable: true,
				passed: true,
				severity: undefined,
				issue: undefined,
			});
		});

		it("fails with Critical severity when AWS key, JWT, private key, or secret field is exposed", () => {
			const samples: Array<[string, string]> = [
				["AKIA1234567890ABCDEF", "AWS access key ID"],
				["eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxMjM0NTY3ODkwIn0.abcdefghijk", "JWT"],
				["-----BEGIN RSA PRIVATE KEY-----", "private key"],
				['{"api_key":"supersecret123"}', "API key/secret field"],
			];
			for (const [responseData, label] of samples) {
				const outcome = rule.evaluate(createContext({}, { responseData }));
				expect(outcome.applicable).toBe(true);
				expect(outcome.passed).toBe(false);
				expect(outcome.severity).toBe("Critical");
				expect(outcome.issue?.description).toBe(
					`Potential ${label} exposed in the response body`,
				);
			}
		});
	});

	describe("cors-wildcard-mutation", () => {
		const rule = getRule("cors-wildcard-mutation");

		it("passes on GET requests or when CORS origin is specific", () => {
			expect(
				rule.evaluate(
					createContext(
						{ method: "get" },
						{
							headers: [{ key: "Access-Control-Allow-Origin", value: "*" }],
						},
					),
				),
			).toEqual({
				applicable: true,
				passed: true,
				severity: undefined,
				issue: undefined,
			});

			expect(
				rule.evaluate(
					createContext(
						{ method: "post" },
						{
							headers: [
								{
									key: "Access-Control-Allow-Origin",
									value: "https://app.example.com",
								},
							],
						},
					),
				),
			).toEqual({
				applicable: true,
				passed: true,
				severity: undefined,
				issue: undefined,
			});
		});

		it("fails with Medium severity when CORS wildcard is used on a mutation", () => {
			const outcome = rule.evaluate(
				createContext(
					{ method: "post" },
					{
						headers: [{ key: "Access-Control-Allow-Origin", value: "*" }],
					},
				),
			);
			expect(outcome.applicable).toBe(true);
			expect(outcome.passed).toBe(false);
			expect(outcome.severity).toBe("Medium");
			expect(outcome.issue?.description).toBe(
				"CORS wildcard (*) on a non-GET (state-changing) endpoint",
			);
		});
	});

	describe("cors-wildcard-credentials", () => {
		const rule = getRule("cors-wildcard-credentials");

		it("passes when wildcard is not combined with Access-Control-Allow-Credentials: true", () => {
			expect(
				rule.evaluate(
					createContext(
						{},
						{
							headers: [
								{ key: "Access-Control-Allow-Origin", value: "*" },
								{ key: "Access-Control-Allow-Credentials", value: "false" },
							],
						},
					),
				),
			).toEqual({
				applicable: true,
				passed: true,
				severity: undefined,
				issue: undefined,
			});
		});

		it("fails with Critical severity when wildcard origin is combined with credentials: true", () => {
			const outcome = rule.evaluate(
				createContext(
					{},
					{
						headers: [
							{ key: "Access-Control-Allow-Origin", value: "*" },
							{ key: "Access-Control-Allow-Credentials", value: "true" },
						],
					},
				),
			);
			expect(outcome.applicable).toBe(true);
			expect(outcome.passed).toBe(false);
			expect(outcome.severity).toBe("Critical");
			expect(outcome.issue?.description).toBe(
				"CORS wildcard origin combined with Access-Control-Allow-Credentials: true",
			);
		});
	});
});
