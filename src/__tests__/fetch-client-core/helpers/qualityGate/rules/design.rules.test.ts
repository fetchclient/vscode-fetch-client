import { describe, expect, it } from "vitest";
import { IQGRuleEvalContext } from "../../../../../fetch-client-core/helpers/qualityGate/qgEngineTypes";
import { resolveThresholds } from "../../../../../fetch-client-core/helpers/qualityGate/qualityGateEngine";
import { designRules } from "../../../../../fetch-client-core/helpers/qualityGate/rules/design.rules";
import { ITableData } from "../../../../../fetch-client-core/types/common.types";
import { IRequestModel } from "../../../../../fetch-client-core/types/request.types";
import { IReponseModel } from "../../../../../fetch-client-core/types/response.types";

function getRule(id: string) {
	const rule = designRules.find((r) => r.id === id);
	if (!rule) {
		throw new Error(`Rule not found: ${id}`);
	}
	return rule;
}

function createContext(
	requestOverrides: Partial<IRequestModel> = {},
	response?: {
		status?: number;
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
				url: "https://api.example.com/v1/users",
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
							status: response.status ?? 200,
							statusText: "OK",
						},
					} as IReponseModel)
				: undefined,
		},
	};
}

describe("designRules", () => {
	describe("uppercase-path", () => {
		const rule = getRule("uppercase-path");

		it("passes when URL path is lowercase (ignoring query params)", () => {
			const ctx = createContext({
				url: "https://api.example.com/v1/users?SortBy=Name",
			});
			expect(rule.evaluate(ctx)).toEqual({
				applicable: true,
				passed: true,
				severity: undefined,
				issue: undefined,
			});
		});

		it("fails with Medium severity when URL path contains uppercase letters", () => {
			const outcome = rule.evaluate(
				createContext({ url: "https://api.example.com/v1/Users" }),
			);
			expect(outcome.applicable).toBe(true);
			expect(outcome.passed).toBe(false);
			expect(outcome.severity).toBe("Medium");
			expect(outcome.issue?.suggestedFix).toBe(
				"Suggested: https://api.example.com/v1/users",
			);
		});
	});

	describe("underscore-path", () => {
		const rule = getRule("underscore-path");

		it("passes when URL path uses hyphens instead of underscores", () => {
			const ctx = createContext({
				url: "https://api.example.com/user-profiles?user_id=1",
			});
			expect(rule.evaluate(ctx)).toEqual({
				applicable: true,
				passed: true,
				severity: undefined,
				issue: undefined,
			});
		});

		it("fails with Low severity when URL path segment contains underscores", () => {
			const outcome = rule.evaluate(
				createContext({ url: "https://api.example.com/user_profiles" }),
			);
			expect(outcome.applicable).toBe(true);
			expect(outcome.passed).toBe(false);
			expect(outcome.severity).toBe("Low");
			expect(outcome.issue?.description).toBe(
				"Underscores used in URL path segments",
			);
		});
	});

	describe("no-api-version", () => {
		const rule = getRule("no-api-version");

		it("passes when version is in URL path or Api-Version header", () => {
			expect(
				rule.evaluate(
					createContext({ url: "https://api.example.com/v2/users" }),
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
						url: "https://api.example.com/users",
						headers: [{ key: "Api-Version", value: "2024-01" }],
					}),
				),
			).toEqual({
				applicable: true,
				passed: true,
				severity: undefined,
				issue: undefined,
			});
		});

		it("fails with Medium severity when no API version is detected", () => {
			const outcome = rule.evaluate(
				createContext({ url: "https://api.example.com/users", headers: [] }),
			);
			expect(outcome.applicable).toBe(true);
			expect(outcome.passed).toBe(false);
			expect(outcome.severity).toBe("Medium");
			expect(outcome.issue?.description).toBe(
				"No API versioning detected in URL path or headers",
			);
		});
	});

	describe("get-with-body", () => {
		const rule = getRule("get-with-body");

		it("is not applicable for non-GET methods", () => {
			expect(
				rule.evaluate(
					createContext({
						method: "post",
						body: { bodyType: "raw", raw: { data: '{"a":1}', lang: "json" } },
					}),
				),
			).toEqual({ applicable: false });
		});

		it("passes when GET request has no body", () => {
			expect(
				rule.evaluate(
					createContext({ method: "get", body: { bodyType: "none" } }),
				),
			).toEqual({
				applicable: true,
				passed: true,
				severity: undefined,
				issue: undefined,
			});
		});

		it("fails with High severity when GET request has raw, formdata, or urlencoded body", () => {
			for (const body of [
				{ bodyType: "raw", raw: { data: '{"a":1}', lang: "json" } },
				{ bodyType: "formdata", formdata: [{ key: "file", value: "a" }] },
				{ bodyType: "urlencoded", urlencoded: [{ key: "q", value: "1" }] },
			]) {
				const outcome = rule.evaluate(createContext({ method: "get", body }));
				expect(outcome.applicable).toBe(true);
				expect(outcome.passed).toBe(false);
				expect(outcome.severity).toBe("High");
				expect(outcome.issue?.description).toBe(
					"GET request has a request body",
				);
			}
		});
	});

	describe("mutation-verb-in-get", () => {
		const rule = getRule("mutation-verb-in-get");

		it("passes for non-GET requests or safe GET URLs", () => {
			expect(
				rule.evaluate(
					createContext({
						method: "post",
						url: "https://api.example.com/users/create",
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
						method: "get",
						url: "https://api.example.com/v1/users",
					}),
				),
			).toEqual({
				applicable: true,
				passed: true,
				severity: undefined,
				issue: undefined,
			});
		});

		it("fails with High severity when GET URL contains a mutation keyword", () => {
			const outcome = rule.evaluate(
				createContext({
					method: "get",
					url: "https://api.example.com/v1/deleteUser",
				}),
			);
			expect(outcome.applicable).toBe(true);
			expect(outcome.passed).toBe(false);
			expect(outcome.severity).toBe("High");
			expect(outcome.issue?.description).toBe(
				"State-changing keyword detected in a GET endpoint",
			);
		});
	});

	describe("verb-in-path", () => {
		const rule = getRule("verb-in-path");

		it("passes for resource-oriented noun paths", () => {
			expect(
				rule.evaluate(
					createContext({ url: "https://api.example.com/v1/users/123" }),
				),
			).toEqual({
				applicable: true,
				passed: true,
				severity: undefined,
				issue: undefined,
			});
		});

		it("fails with Medium severity for camelCase verb segments", () => {
			const outcome = rule.evaluate(
				createContext({ url: "https://api.example.com/v1/getUsers" }),
			);
			expect(outcome.applicable).toBe(true);
			expect(outcome.passed).toBe(false);
			expect(outcome.severity).toBe("Medium");
			expect(outcome.issue?.description).toBe(
				"URL path uses a verb-style segment instead of a resource noun",
			);
		});
	});

	describe("tech-specific-extension", () => {
		const rule = getRule("tech-specific-extension");

		it("passes for clean URLs without server file extensions", () => {
			expect(
				rule.evaluate(
					createContext({ url: "https://api.example.com/v1/users" }),
				),
			).toEqual({
				applicable: true,
				passed: true,
				severity: undefined,
				issue: undefined,
			});
		});

		it("fails with Medium severity when URL includes .php, .asp, .aspx, .jsp, or .cfm", () => {
			for (const ext of [".php", ".asp", ".aspx", ".jsp", ".cfm"]) {
				const outcome = rule.evaluate(
					createContext({ url: `https://api.example.com/users${ext}` }),
				);
				expect(outcome.applicable).toBe(true);
				expect(outcome.passed).toBe(false);
				expect(outcome.severity).toBe("Medium");
				expect(outcome.issue?.description).toBe(
					"Technology-specific file extension in URL",
				);
			}
		});
	});

	describe("delete-missing-id", () => {
		const rule = getRule("delete-missing-id");

		it("is not applicable for non-DELETE methods", () => {
			expect(
				rule.evaluate(
					createContext({
						method: "post",
						url: "https://api.example.com/users",
					}),
				),
			).toEqual({ applicable: false });
		});

		it("passes when DELETE URL includes a template param, numeric id, or UUID-like id", () => {
			for (const url of [
				"https://api.example.com/users/{id}",
				"https://api.example.com/users/42",
				"https://api.example.com/users/550e8400-e29b-41d4-a716-446655440000",
			]) {
				expect(rule.evaluate(createContext({ method: "delete", url }))).toEqual(
					{
						applicable: true,
						passed: true,
						severity: undefined,
						issue: undefined,
					},
				);
			}
		});

		it("fails with Medium severity when DELETE URL has no resource identifier", () => {
			const outcome = rule.evaluate(
				createContext({
					method: "delete",
					url: "https://api.example.com/users",
				}),
			);
			expect(outcome.applicable).toBe(true);
			expect(outcome.passed).toBe(false);
			expect(outcome.severity).toBe("Medium");
			expect(outcome.issue?.description).toBe(
				"DELETE endpoint appears to be missing a resource identifier",
			);
		});
	});

	describe("inconsistent-content-type", () => {
		const rule = getRule("inconsistent-content-type");

		it("is not applicable when raw body is missing or not valid JSON", () => {
			expect(
				rule.evaluate(createContext({ body: { bodyType: "none" } })),
			).toEqual({ applicable: false });
			expect(
				rule.evaluate(
					createContext({
						body: {
							bodyType: "raw",
							raw: { data: "plain text", lang: "text" },
						},
					}),
				),
			).toEqual({ applicable: false });
		});

		it("passes when JSON body has a JSON Content-Type header", () => {
			const ctx = createContext({
				headers: [{ key: "Content-Type", value: "application/json" }],
				body: {
					bodyType: "raw",
					raw: { data: '{"name":"Ada"}', lang: "json" },
				},
			});
			expect(rule.evaluate(ctx)).toEqual({
				applicable: true,
				passed: true,
				severity: undefined,
				issue: undefined,
			});
		});

		it("fails with Medium severity when JSON body has missing or non-JSON Content-Type", () => {
			const outcome = rule.evaluate(
				createContext({
					headers: [{ key: "Content-Type", value: "text/plain" }],
					body: {
						bodyType: "raw",
						raw: { data: '{"name":"Ada"}', lang: "json" },
					},
				}),
			);
			expect(outcome.applicable).toBe(true);
			expect(outcome.passed).toBe(false);
			expect(outcome.severity).toBe("Medium");
			expect(outcome.issue?.description).toBe("JSON body without Content-Type");
		});
	});

	describe("non-standard-error-shape", () => {
		const rule = getRule("non-standard-error-shape");

		it("is not applicable when response is missing, status < 400, or endpoint is GraphQL", () => {
			expect(rule.evaluate(createContext())).toEqual({ applicable: false });
			expect(rule.evaluate(createContext({}, { status: 200 }))).toEqual({
				applicable: false,
			});
			expect(
				rule.evaluate(
					createContext(
						{ url: "https://api.example.com/graphql" },
						{ status: 400, responseData: "{}" },
					),
				),
			).toEqual({ applicable: false });
		});

		it("passes when error response uses application/problem+json or { code, message }", () => {
			expect(
				rule.evaluate(
					createContext(
						{},
						{
							status: 400,
							headers: [
								{ key: "Content-Type", value: "application/problem+json" },
							],
							responseData: '{"title":"Bad Request"}',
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
						{},
						{
							status: 500,
							responseData: '{"code":"ERR_500","message":"Internal error"}',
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

		it("fails with Low severity when error response lacks standard shape", () => {
			const outcome = rule.evaluate(
				createContext({}, { status: 400, responseData: '{"err":"bad"}' }),
			);
			expect(outcome.applicable).toBe(true);
			expect(outcome.passed).toBe(false);
			expect(outcome.severity).toBe("Low");
			expect(outcome.issue?.description).toBe(
				"Error response does not follow a consistent schema",
			);
		});
	});
});
