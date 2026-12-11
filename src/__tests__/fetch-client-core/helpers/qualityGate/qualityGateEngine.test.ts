import { afterEach, describe, expect, it, vi } from "vitest";
import {
	IQGRuleDefinition,
	IQGRuleEvalContext,
} from "../../../../fetch-client-core/helpers/qualityGate/qgEngineTypes";
import {
	computeGateStatus,
	DEFAULT_WEIGHTS,
	parseInlineDisabledRules,
	resetIssueIdCounter,
	resolveThresholds,
	resolveWeights,
	runDimension,
} from "../../../../fetch-client-core/helpers/qualityGate/qualityGateEngine";
import * as ruleRegistry from "../../../../fetch-client-core/helpers/qualityGate/ruleRegistry";
import {
	IQGConfig,
	IQualityGateResult,
} from "../../../../fetch-client-core/types/qualityGate.types";

afterEach(() => {
	vi.restoreAllMocks();
	resetIssueIdCounter();
});

function createEvalContext(reqId = "req-1"): IQGRuleEvalContext {
	return {
		reqId,
		input: {
			request: {
				id: reqId,
				name: "Test Request",
				method: "GET",
				url: "https://api.example.com/items",
			} as unknown as IQGRuleEvalContext["input"]["request"],
			response: {
				status: 200,
				duration: 120,
				size: "512 B",
				headers: [],
				responseData: "{}",
			} as unknown as IQGRuleEvalContext["input"]["response"],
		},
		thresholds: resolveThresholds({}),
	};
}

function createMockResult(
	critical: number,
	high: number,
): IQualityGateResult {
	return {
		requestId: "r1",
		requestName: "Req 1",
		method: "GET",
		url: "https://api.example.com",
		timestamp: "2026-01-01T00:00:00.000Z",
		overallScore: 80,
		verdict: "CONDITIONAL_PASS",
		dimensions: [],
		summary: {
			critical,
			high,
			medium: 0,
			low: 0,
			total: critical + high,
		},
		suppressedIssues: [],
	};
}

describe("DEFAULT_WEIGHTS and resolvers", () => {
	it("has default weights summing to 1", () => {
		const sum = Object.values(DEFAULT_WEIGHTS).reduce((a, b) => a + b, 0);
		expect(sum).toBeCloseTo(1, 5);
	});

	it("resolves default and overridden thresholds", () => {
		expect(resolveThresholds({})).toEqual({
			performance: {
				slowMs: 500,
				verySlowMs: 2000,
				timeoutMs: 5000,
				payloadWarnBytes: 102_400,
				payloadFailBytes: 1_048_576,
				compressionThresholdBytes: 10_240,
			},
			scoring: {
				passScore: 85,
				conditionalScore: 70,
			},
		});

		const custom = resolveThresholds({
			thresholds: {
				performance: { slowMs: 300 },
				scoring: { passScore: 90 },
			},
		});
		expect(custom.performance.slowMs).toBe(300);
		expect(custom.performance.verySlowMs).toBe(2000);
		expect(custom.scoring.passScore).toBe(90);
		expect(custom.scoring.conditionalScore).toBe(70);
	});

	it("resolves default and overridden weights", () => {
		expect(resolveWeights({})).toEqual(DEFAULT_WEIGHTS);
		expect(resolveWeights({ weights: { Security: 0.3 } }).Security).toBe(0.3);
	});
});

describe("parseInlineDisabledRules", () => {
	it("returns an empty set for missing or empty notes", () => {
		expect(parseInlineDisabledRules(undefined).size).toBe(0);
		expect(parseInlineDisabledRules("").size).toBe(0);
	});

	it("extracts rule, dimension, and wildcard disable tags in lowercase", () => {
		const parsed = parseInlineDisabledRules(
			"Ignore @qg-disable Security/No-Auth-Mutation and @qg-disable Performance or @qg-disable *",
		);

		expect(Array.from(parsed)).toEqual([
			"security/no-auth-mutation",
			"performance",
			"*",
		]);
	});
});

describe("runDimension", () => {
	it("evaluates rules, records passes/failures, deducts scores, and handles config vs tag suppression", () => {
		resetIssueIdCounter();

		const configSkippedEvaluate = vi.fn(() => ({
			applicable: true,
			passed: false,
		}));

		const mockRules: IQGRuleDefinition[] = [
			{
				id: "skipped-by-config",
				dimension: "Security",
				name: "Config Skipped",
				description: "Skipped via config",
				defaultSeverity: "High",
				evaluate: configSkippedEvaluate,
			},
			{
				id: "not-applicable",
				dimension: "Security",
				name: "Not Applicable",
				description: "Not applicable",
				defaultSeverity: "Low",
				evaluate: () => ({ applicable: false }),
			},
			{
				id: "passing-rule",
				dimension: "Security",
				name: "Passing Rule",
				description: "Passes",
				defaultSeverity: "Medium",
				evaluate: () => ({ applicable: true, passed: true }),
			},
			{
				id: "failing-rule",
				dimension: "Security",
				name: "Failing Rule",
				description: "Fails",
				defaultSeverity: "High",
				evaluate: () => ({
					applicable: true,
					passed: false,
					severity: "Critical",
					issue: {
						description: "Missing auth",
						impact: "Unauthorized access",
						recommendation: "Add auth header",
					},
				}),
			},
			{
				id: "suppressed-by-tag",
				dimension: "Security",
				name: "Tag Suppressed",
				description: "Suppressed by note",
				defaultSeverity: "Medium",
				evaluate: () => ({
					applicable: true,
					passed: false,
					issue: {
						description: "Minor header issue",
						impact: "Low impact",
						recommendation: "Add header",
					},
				}),
			},
		];

		vi.spyOn(ruleRegistry, "getRulesForDimension").mockReturnValue(mockRules);

		const { dim, suppressed } = runDimension(
			"Security",
			createEvalContext("req-1"),
			new Set(["security/skipped-by-config"]),
			new Set(["security/suppressed-by-tag"]),
		);

		expect(configSkippedEvaluate).not.toHaveBeenCalled();
		expect(dim.rules).toEqual([
			{
				ruleId: "security/passing-rule",
				name: "Passing Rule",
				passed: true,
				severity: undefined,
			},
			{
				ruleId: "security/failing-rule",
				name: "Failing Rule",
				passed: false,
				severity: "Critical",
			},
		]);
		expect(dim.issues).toEqual([
			{
				id: "qg_req-1_security_1",
				ruleId: "security/failing-rule",
				severity: "Critical",
				dimension: "Security",
				description: "Missing auth",
				impact: "Unauthorized access",
				recommendation: "Add auth header",
				suggestedFix: undefined,
			},
		]);
		expect(dim.score).toBe(60); // 100 - 40 (Critical)
		expect(suppressed).toEqual([
			{
				id: "qg_req-1_security_2",
				ruleId: "security/suppressed-by-tag",
				severity: "Medium",
				dimension: "Security",
				description: "Minor header issue",
				impact: "Low impact",
				recommendation: "Add header",
				suggestedFix: undefined,
				suppressed: true,
			},
		]);
	});
});

describe("computeGateStatus", () => {
	const scoringThresholds = { passScore: 85, conditionalScore: 70 };

	it("passes when critical, high, and aggregate score are within limits", () => {
		const status = computeGateStatus(
			[createMockResult(0, 2)],
			75,
			{} as IQGConfig,
			scoringThresholds,
		);

		expect(status).toEqual({ passed: true, exitCode: 0, reasons: [] });
	});

	it("fails and collects reasons when critical, high, and minScore thresholds are violated", () => {
		const status = computeGateStatus(
			[createMockResult(1, 3)],
			65,
			{
				failOn: { critical: 0, high: 2, minScore: 70 },
			} as IQGConfig,
			scoringThresholds,
		);

		expect(status.passed).toBe(false);
		expect(status.exitCode).toBe(1);
		expect(status.reasons).toEqual([
			"1 critical issue(s) found (max allowed: 0)",
			"3 high-severity issue(s) found (max allowed: 2)",
			"Aggregate score 65 is below the minimum required 70",
		]);
	});
});
