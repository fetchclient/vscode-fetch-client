import { describe, expect, it } from "vitest";
import { IRequestModel } from "../../../../fetch-client-core/types/request.types";
import {
	extractVariablesFromRequest,
	extractSetVarNames,
	collectRequiredVariables,
	validateVariables,
} from "../../../../fetch-client-core/utils/dataDrivenTestService/dataDrivenVariables";

const makeReq = (overrides: Record<string, unknown> = {}) =>
	({
		id: "r1",
		name: "Get user",
		url: "",
		params: [],
		headers: [],
		auth: undefined,
		body: undefined,
		setvar: [],
		preFetch: { requests: [] },
		...overrides,
	}) as unknown as IRequestModel;

describe("extractVariablesFromRequest", () => {
	describe("url and simple fields", () => {
		it("extracts a variable from the url", () => {
			const vars = extractVariablesFromRequest(
				makeReq({ url: "https://{{host}}/users" }),
			);

			expect([...vars]).toEqual(["host"]);
		});

		it("extracts several variables from one string", () => {
			const vars = extractVariablesFromRequest(
				makeReq({ url: "{{scheme}}://{{host}}/{{path}}" }),
			);

			expect([...vars].sort()).toEqual(["host", "path", "scheme"]);
		});

		it("trims whitespace inside the braces", () => {
			const vars = extractVariablesFromRequest(
				makeReq({ url: "{{  host  }}" }),
			);

			expect([...vars]).toEqual(["host"]);
		});

		it("ignores single braces and unclosed placeholders", () => {
			const vars = extractVariablesFromRequest(
				makeReq({ url: "{host} {{host} {{ok}}" }),
			);

			expect([...vars]).toEqual(["ok"]);
		});

		it("skips system variables prefixed with #", () => {
			const vars = extractVariablesFromRequest(
				makeReq({ url: "{{#timestamp}} {{ #guid }} {{user}}" }),
			);

			expect([...vars]).toEqual(["user"]);
		});

		it("returns an empty set when nothing is templated", () => {
			const vars = extractVariablesFromRequest(
				makeReq({ url: "https://api.test/users" }),
			);

			expect(vars.size).toBe(0);
		});

		it("deduplicates a variable used more than once", () => {
			const vars = extractVariablesFromRequest(
				makeReq({ url: "{{host}}/{{host}}" }),
			);

			expect(vars.size).toBe(1);
		});

		it("does not throw when url is missing", () => {
			expect(() =>
				extractVariablesFromRequest(makeReq({ url: undefined })),
			).not.toThrow();
		});
	});

	describe("params and headers", () => {
		it("extracts keys and values of checked params", () => {
			const vars = extractVariablesFromRequest(
				makeReq({
					params: [{ key: "{{pk}}", value: "{{pv}}", isChecked: true }],
				}),
			);

			expect([...vars].sort()).toEqual(["pk", "pv"]);
		});

		it("ignores unchecked params", () => {
			const vars = extractVariablesFromRequest(
				makeReq({
					params: [{ key: "{{pk}}", value: "{{pv}}", isChecked: false }],
				}),
			);

			expect(vars.size).toBe(0);
		});

		it("extracts keys and values of checked headers", () => {
			const vars = extractVariablesFromRequest(
				makeReq({
					headers: [
						{
							key: "Authorization",
							value: "Bearer {{token}}",
							isChecked: true,
						},
					],
				}),
			);

			expect([...vars]).toEqual(["token"]);
		});

		it("ignores unchecked headers", () => {
			const vars = extractVariablesFromRequest(
				makeReq({
					headers: [{ key: "X", value: "{{token}}", isChecked: false }],
				}),
			);

			expect(vars.size).toBe(0);
		});
	});

	describe("auth", () => {
		it("extracts basic auth userName, password and tokenPrefix", () => {
			const vars = extractVariablesFromRequest(
				makeReq({
					auth: {
						userName: "{{user}}",
						password: "{{pass}}",
						tokenPrefix: "{{prefix}}",
					},
				}),
			);

			expect([...vars].sort()).toEqual(["pass", "prefix", "user"]);
		});

		it("extracts AWS auth fields", () => {
			const vars = extractVariablesFromRequest(
				makeReq({
					auth: {
						aws: {
							accessKey: "{{ak}}",
							secretAccessKey: "{{sk}}",
							service: "{{svc}}",
							region: "{{region}}",
							sessionToken: "{{st}}",
						},
					},
				}),
			);

			expect([...vars].sort()).toEqual(["ak", "region", "sk", "st", "svc"]);
		});

		it("extracts OAuth fields, including advancedOpt", () => {
			const vars = extractVariablesFromRequest(
				makeReq({
					auth: {
						oauth: {
							authorizationUrl: "{{authUrl}}",
							username: "{{u}}",
							tokenUrl: "{{tokenUrl}}",
							tokenName: "{{tokenName}}",
							scope: "{{scope}}",
							password: "{{p}}",
							clientSecret: "{{cs}}",
							clientId: "{{cid}}",
							advancedOpt: { audience: "{{aud}}", resource: "{{res}}" },
						},
					},
				}),
			);

			expect(vars.size).toBe(10);
			expect(vars.has("aud")).toBe(true);
			expect(vars.has("res")).toBe(true);
		});

		it("does not throw when advancedOpt is missing", () => {
			expect(() =>
				extractVariablesFromRequest(
					makeReq({ auth: { oauth: { clientId: "{{cid}}" } } }),
				),
			).not.toThrow();
		});
	});

	describe("body", () => {
		it("extracts raw body data when bodyType is raw", () => {
			const vars = extractVariablesFromRequest(
				makeReq({
					body: { bodyType: "raw", raw: { data: '{"id":"{{id}}"}' } },
				}),
			);

			expect([...vars]).toEqual(["id"]);
		});

		it("ignores raw data when bodyType is not raw", () => {
			const vars = extractVariablesFromRequest(
				makeReq({
					body: {
						bodyType: "urlencoded",
						raw: { data: "{{ignored}}" },
						urlencoded: [],
					},
				}),
			);

			expect(vars.has("ignored")).toBe(false);
		});

		it("extracts graphql query and variables when bodyType is graphql", () => {
			const vars = extractVariablesFromRequest(
				makeReq({
					body: {
						bodyType: "graphql",
						graphql: {
							query: "query($id: {{qid}})",
							variables: '{"x":"{{gv}}"}',
						},
					},
				}),
			);

			expect([...vars].sort()).toEqual(["gv", "qid"]);
		});

		it("extracts checked formdata keys and values only", () => {
			const vars = extractVariablesFromRequest(
				makeReq({
					body: {
						bodyType: "formdata",
						formdata: [
							{ key: "{{fk}}", value: "{{fv}}", isChecked: true },
							{ key: "{{skip}}", value: "{{skip2}}", isChecked: false },
						],
					},
				}),
			);

			expect([...vars].sort()).toEqual(["fk", "fv"]);
		});

		it("extracts checked urlencoded keys and values only", () => {
			const vars = extractVariablesFromRequest(
				makeReq({
					body: {
						bodyType: "urlencoded",
						urlencoded: [
							{ key: "{{uk}}", value: "{{uv}}", isChecked: true },
							{ key: "{{skip}}", value: "{{skip2}}", isChecked: false },
						],
					},
				}),
			);

			expect([...vars].sort()).toEqual(["uk", "uv"]);
		});
	});

	describe("combined sources", () => {
		it("collects variables from every source into one set", () => {
			const vars = extractVariablesFromRequest(
				makeReq({
					url: "{{host}}",
					headers: [{ key: "h", value: "{{hv}}", isChecked: true }],
					auth: { userName: "{{user}}" },
				}),
			);

			expect([...vars].sort()).toEqual(["host", "hv", "user"]);
		});
	});
});

describe("extractSetVarNames", () => {
	it("returns the variable names set by the request", () => {
		const names = extractSetVarNames(
			makeReq({
				setvar: [{ variableName: "token" }, { variableName: "userId" }],
			}),
		);

		expect([...names]).toEqual(["token", "userId"]);
	});

	it("skips setvar entries with an empty name", () => {
		const names = extractSetVarNames(
			makeReq({ setvar: [{ variableName: "" }, { variableName: "ok" }] }),
		);

		expect([...names]).toEqual(["ok"]);
	});

	it("returns an empty set when there are no setvars", () => {
		expect(extractSetVarNames(makeReq({ setvar: undefined })).size).toBe(0);
	});
});

describe("collectRequiredVariables", () => {
	it("returns the variables of the given requests, sorted", () => {
		const req = makeReq({ url: "{{zeta}}/{{alpha}}" });

		expect(collectRequiredVariables([req], new Map())).toEqual([
			"alpha",
			"zeta",
		]);
	});

	it("includes variables used by a pre-request found in the map", () => {
		const login = makeReq({ id: "login", url: "{{loginUser}}" });
		const req = makeReq({
			preFetch: { requests: [{ reqId: "login" }] },
		});

		const vars = collectRequiredVariables([req], new Map([["login", login]]));

		expect(vars).toEqual(["loginUser"]);
	});

	it("includes setvar outputs of a pre-request", () => {
		const login = makeReq({
			id: "login",
			setvar: [{ variableName: "token" }],
		});
		const req = makeReq({
			preFetch: { requests: [{ reqId: "login" }] },
		});

		const vars = collectRequiredVariables([req], new Map([["login", login]]));

		expect(vars).toContain("token");
	});

	it("includes setvar outputs of the request itself", () => {
		const req = makeReq({ setvar: [{ variableName: "orderId" }] });

		expect(collectRequiredVariables([req], new Map())).toEqual(["orderId"]);
	});

	it("skips pre-request ids that are not in the map", () => {
		const req = makeReq({
			url: "{{host}}",
			preFetch: { requests: [{ reqId: "missing" }] },
		});

		expect(collectRequiredVariables([req], new Map())).toEqual(["host"]);
	});

	it("ignores empty and 'undefined' pre-request ids", () => {
		const req = makeReq({
			preFetch: {
				requests: [{ reqId: "" }, { reqId: "undefined" }, { reqId: undefined }],
			},
		});
		const requestMap = new Map([["undefined", makeReq({ url: "{{bad}}" })]]);

		expect(collectRequiredVariables([req], requestMap)).toEqual([]);
	});

	it("collects across several requests and deduplicates", () => {
		const a = makeReq({ id: "a", url: "{{host}}" });
		const b = makeReq({ id: "b", url: "{{host}}/{{id}}" });

		expect(collectRequiredVariables([a, b], new Map())).toEqual(["host", "id"]);
	});

	// Documents current behavior: only direct pre-requests are traversed. A pre-request's
	// own pre-requests are not followed, so their variables are not collected.
	it("does not follow pre-requests of pre-requests", () => {
		const deep = makeReq({ id: "deep", url: "{{deepVar}}" });
		const login = makeReq({
			id: "login",
			preFetch: { requests: [{ reqId: "deep" }] },
		});
		const req = makeReq({ preFetch: { requests: [{ reqId: "login" }] } });

		const vars = collectRequiredVariables(
			[req],
			new Map([
				["login", login],
				["deep", deep],
			]),
		);

		expect(vars).not.toContain("deepVar");
	});
});

describe("validateVariables", () => {
	it("is valid when every required variable is a column", () => {
		const req = makeReq({ url: "{{host}}/{{id}}" });

		const result = validateVariables([req], new Map(), ["host", "id", "extra"]);

		expect(result).toEqual({
			valid: true,
			missingVars: [],
			presentVars: ["host", "id"],
		});
	});

	it("lists missing variables and marks the result invalid", () => {
		const req = makeReq({ url: "{{host}}/{{id}}" });

		const result = validateVariables([req], new Map(), ["host"]);

		expect(result.valid).toBe(false);
		expect(result.missingVars).toEqual(["id"]);
		expect(result.presentVars).toEqual(["host"]);
	});

	it("is valid when no variables are used", () => {
		const req = makeReq({ url: "https://api.test" });

		const result = validateVariables([req], new Map(), []);

		expect(result).toEqual({ valid: true, missingVars: [], presentVars: [] });
	});

	it("treats column names as case-sensitive", () => {
		const req = makeReq({ url: "{{Host}}" });

		const result = validateVariables([req], new Map(), ["host"]);

		expect(result.missingVars).toEqual(["Host"]);
	});

	it("accepts a pre-request setvar output that is provided as a column", () => {
		const login = makeReq({ id: "login", setvar: [{ variableName: "token" }] });
		const req = makeReq({
			url: "{{host}}",
			preFetch: { requests: [{ reqId: "login" }] },
		});

		const result = validateVariables([req], new Map([["login", login]]), [
			"host",
			"token",
		]);

		expect(result.valid).toBe(true);
	});

	// Known issue: `{{ }}` matches the pattern, and trimming leaves an empty name, which
	// is then reported as a missing variable. Once the source skips empty names, change
	// this to `it`.
	it.fails("does not report an empty placeholder as a variable", () => {
		const req = makeReq({ url: "{{ }}" });

		const vars = extractVariablesFromRequest(req);

		expect(vars.has("")).toBe(false);
	});
});
