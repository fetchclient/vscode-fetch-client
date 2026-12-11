import { describe, expect, it } from "vitest";
import { IQGRuleEvalContext } from "../../../../../fetch-client-core/helpers/qualityGate/qgEngineTypes";
import { resolveThresholds } from "../../../../../fetch-client-core/helpers/qualityGate/qualityGateEngine";
import { performanceRules } from "../../../../../fetch-client-core/helpers/qualityGate/rules/performance.rules";
import { ITableData } from "../../../../../fetch-client-core/types/common.types";
import { IRequestModel } from "../../../../../fetch-client-core/types/request.types";
import { IReponseModel } from "../../../../../fetch-client-core/types/response.types";

function getRule(id: string) {
	const rule = performanceRules.find((r) => r.id === id);
	if (!rule) {
		throw new Error(`Rule not found: ${id}`);
	}
	return rule;
}

function createContext(
	requestOverrides: Partial<IRequestModel> = {},
	response?: {
		duration?: number;
		size?: string;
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
							duration: response.duration ?? 100,
							isError: false,
							responseData: "{}",
							size: response.size ?? "512 B",
							status: 200,
							statusText: "OK",
						},
					} as IReponseModel)
				: undefined,
		},
	};
}

describe("performanceRules", () => {
	describe("timeout-exceeded", () => {
		const rule = getRule("timeout-exceeded");

		it("is not applicable without a response", () => {
			expect(rule.evaluate(createContext())).toEqual({ applicable: false });
		});

		it("passes when duration is within timeoutMs", () => {
			expect(rule.evaluate(createContext({}, { duration: 5000 }))).toEqual({
				applicable: true,
				passed: true,
				severity: undefined,
				issue: undefined,
			});
		});

		it("fails with Critical severity when duration exceeds timeoutMs", () => {
			const outcome = rule.evaluate(createContext({}, { duration: 5500 }));
			expect(outcome.applicable).toBe(true);
			expect(outcome.passed).toBe(false);
			expect(outcome.severity).toBe("Critical");
			expect(outcome.issue?.description).toContain("5500ms exceeds the 5000ms");
		});
	});

	describe("slow-response", () => {
		const rule = getRule("slow-response");

		it("is not applicable without a response", () => {
			expect(rule.evaluate(createContext())).toEqual({ applicable: false });
		});

		it("passes when duration is within slowMs", () => {
			expect(rule.evaluate(createContext({}, { duration: 500 }))).toEqual({
				applicable: true,
				passed: true,
				severity: undefined,
				issue: undefined,
			});
		});

		it("fails with Medium severity when duration is between slowMs and verySlowMs", () => {
			const outcome = rule.evaluate(createContext({}, { duration: 1200 }));
			expect(outcome.applicable).toBe(true);
			expect(outcome.passed).toBe(false);
			expect(outcome.severity).toBe("Medium");
			expect(outcome.issue?.description).toBe(
				"Response time 1200ms exceeds 500ms",
			);
		});

		it("fails with High severity and issue when duration is between verySlowMs and timeoutMs", () => {
			const outcome = rule.evaluate(createContext({}, { duration: 3000 }));
			expect(outcome.applicable).toBe(true);
			expect(outcome.passed).toBe(false);
			expect(outcome.severity).toBe("High");
			expect(outcome.issue?.description).toBe(
				"Response time 3000ms exceeds 2000ms",
			);
		});

		it("fails with High severity and undefined issue when timeoutMs is also exceeded", () => {
			const outcome = rule.evaluate(createContext({}, { duration: 6000 }));
			expect(outcome.applicable).toBe(true);
			expect(outcome.passed).toBe(false);
			expect(outcome.severity).toBe("High");
			expect(outcome.issue).toBeUndefined();
		});
	});

	describe("payload-size", () => {
		const rule = getRule("payload-size");

		it("is not applicable without a response", () => {
			expect(rule.evaluate(createContext())).toEqual({ applicable: false });
		});

		it("passes when payload size is within payloadWarnBytes", () => {
			expect(rule.evaluate(createContext({}, { size: "50 KB" }))).toEqual({
				applicable: true,
				passed: true,
				severity: undefined,
				issue: undefined,
			});
		});

		it("fails with Medium severity when payload exceeds payloadWarnBytes", () => {
			const outcome = rule.evaluate(createContext({}, { size: "200 KB" }));
			expect(outcome.applicable).toBe(true);
			expect(outcome.passed).toBe(false);
			expect(outcome.severity).toBe("Medium");
			expect(outcome.issue?.description).toBe(
				"Payload size 200 KB exceeds 100KB",
			);
		});

		it("fails with High severity when payload exceeds payloadFailBytes", () => {
			const outcome = rule.evaluate(createContext({}, { size: "2 MB" }));
			expect(outcome.applicable).toBe(true);
			expect(outcome.passed).toBe(false);
			expect(outcome.severity).toBe("High");
			expect(outcome.issue?.description).toBe("Payload size 2 MB exceeds 1MB");
			expect(outcome.issue?.suggestedFix).toBeDefined();
		});
	});

	describe("no-cache-control", () => {
		const rule = getRule("no-cache-control");

		it("is not applicable without a response or for non-GET requests", () => {
			expect(rule.evaluate(createContext())).toEqual({ applicable: false });
			expect(
				rule.evaluate(createContext({ method: "post" }, { headers: [] })),
			).toEqual({ applicable: false });
		});

		it("passes when GET response includes Cache-Control", () => {
			const ctx = createContext(
				{ method: "get" },
				{ headers: [{ key: "Cache-Control", value: "max-age=60" }] },
			);
			expect(rule.evaluate(ctx)).toEqual({
				applicable: true,
				passed: true,
				severity: undefined,
				issue: undefined,
			});
		});

		it("fails with Medium severity when GET response lacks Cache-Control", () => {
			const outcome = rule.evaluate(
				createContext({ method: "get" }, { headers: [] }),
			);
			expect(outcome.applicable).toBe(true);
			expect(outcome.passed).toBe(false);
			expect(outcome.severity).toBe("Medium");
			expect(outcome.issue?.description).toBe(
				"No Cache-Control header on GET response",
			);
		});
	});

	describe("no-etag", () => {
		const rule = getRule("no-etag");

		it("is not applicable without a response or for non-GET requests", () => {
			expect(rule.evaluate(createContext())).toEqual({ applicable: false });
			expect(
				rule.evaluate(createContext({ method: "put" }, { headers: [] })),
			).toEqual({ applicable: false });
		});

		it("passes when GET response includes ETag or Last-Modified", () => {
			for (const header of [
				{ key: "ETag", value: '"abc"' },
				{ key: "Last-Modified", value: "Wed, 21 Oct 2015 07:28:00 GMT" },
			]) {
				expect(
					rule.evaluate(
						createContext({ method: "get" }, { headers: [header] }),
					),
				).toEqual({
					applicable: true,
					passed: true,
					severity: undefined,
					issue: undefined,
				});
			}
		});

		it("fails with Low severity when neither ETag nor Last-Modified is present", () => {
			const outcome = rule.evaluate(
				createContext({ method: "get" }, { headers: [] }),
			);
			expect(outcome.applicable).toBe(true);
			expect(outcome.passed).toBe(false);
			expect(outcome.severity).toBe("Low");
			expect(outcome.issue?.description).toBe(
				"No ETag or Last-Modified header on GET response",
			);
		});
	});

	describe("no-compression", () => {
		const rule = getRule("no-compression");

		it("is not applicable without a response or for non-GET requests", () => {
			expect(rule.evaluate(createContext())).toEqual({ applicable: false });
			expect(
				rule.evaluate(createContext({ method: "post" }, { size: "50 KB" })),
			).toEqual({ applicable: false });
		});

		it("passes for small payloads or when Content-Encoding is present", () => {
			expect(
				rule.evaluate(
					createContext({ method: "get" }, { size: "5 KB", headers: [] }),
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
						{ method: "get" },
						{
							size: "50 KB",
							headers: [{ key: "Content-Encoding", value: "gzip" }],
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

		it("fails with Medium severity when large GET response is uncompressed", () => {
			const outcome = rule.evaluate(
				createContext({ method: "get" }, { size: "50 KB", headers: [] }),
			);
			expect(outcome.applicable).toBe(true);
			expect(outcome.passed).toBe(false);
			expect(outcome.severity).toBe("Medium");
			expect(outcome.issue?.description).toBe(
				"Response body (50 KB) is not compressed",
			);
		});
	});

	describe("missing-pagination", () => {
		const rule = getRule("missing-pagination");

		it("is not applicable without a response", () => {
			expect(rule.evaluate(createContext())).toEqual({ applicable: false });
		});

		it("passes for non-list URLs or list URLs with pagination params", () => {
			expect(
				rule.evaluate(
					createContext({ url: "https://api.example.com/users/1" }, {}),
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
						{
							url: "https://api.example.com/items",
							params: [{ key: "limit", value: "20" }],
						},
						{},
					),
				),
			).toEqual({
				applicable: true,
				passed: true,
				severity: undefined,
				issue: undefined,
			});
		});

		it("fails with Medium severity when list endpoint has no pagination params", () => {
			for (const path of ["/list", "/all", "/items", "/results", "/search"]) {
				const outcome = rule.evaluate(
					createContext(
						{ url: `https://api.example.com${path}`, params: [] },
						{},
					),
				);
				expect(outcome.applicable).toBe(true);
				expect(outcome.passed).toBe(false);
				expect(outcome.severity).toBe("Medium");
				expect(outcome.issue?.description).toBe(
					"List endpoint detected without pagination parameters",
				);
			}
		});
	});
});
