import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
    computeGateStatus: vi.fn(),
    parseInlineDisabledRules: vi.fn(),
    resetIssueIdCounter: vi.fn(),
    resolveThresholds: vi.fn(),
    resolveWeights: vi.fn(),
    runDimension: vi.fn(),
}));

vi.mock("../../../fetch-client-core/helpers/qualityGate/qualityGateEngine", () => ({
    computeGateStatus: mocks.computeGateStatus,
    parseInlineDisabledRules: mocks.parseInlineDisabledRules,
    resetIssueIdCounter: mocks.resetIssueIdCounter,
    resolveThresholds: mocks.resolveThresholds,
    resolveWeights: mocks.resolveWeights,
    runDimension: mocks.runDimension,
}));

vi.mock("../../../fetch-client-core/helpers/qualityGate/ruleRegistry", () => ({
    ALL_DIMENSIONS: ["security", "reliability"],
}));

import {
    runQualityGate,
    runQualityGateForCollection,
} from "../../../fetch-client-core/helpers/qualityGateAnalyzer";

function makeInput(id = "request-1", notes = ""): any {
    return {
        request: {
            id,
            name: `Request ${id}`,
            method: "get",
            url: "https://example.com",
            notes,
        },
    };
}

describe("qualityGateAnalyzer", () => {
    beforeEach(() => {
        vi.clearAllMocks();

        mocks.resolveThresholds.mockReturnValue({
            scoring: { conditionalScore: 70, passScore: 85 },
        });
        mocks.resolveWeights.mockReturnValue({
            security: 0.6,
            reliability: 0.4,
        });
        mocks.parseInlineDisabledRules.mockReturnValue(new Set(["tag-rule"]));
        mocks.computeGateStatus.mockReturnValue({ status: "PASS" });

        mocks.runDimension.mockImplementation(
            (dimension: string, ctx: any) => {
                const id = ctx.input.request.id;
                const score = id === "low" ? 60 : dimension === "security" ? 80 : 100;
                const issues =
                    id === "critical" && dimension === "security"
                        ? [{ severity: "Critical" }]
                        : [];

                return {
                    dim: { dimension, score, issues },
                    suppressed: [],
                };
            },
        );
    });

    it("runs dimensions and returns request metadata, weighted score, and summary", () => {
        const result = runQualityGate(makeInput());

        expect(result).toMatchObject({
            requestId: "request-1",
            requestName: "Request request-1",
            method: "GET",
            url: "https://example.com",
            overallScore: 88,
            verdict: "PASS",
            summary: {
                critical: 0,
                high: 0,
                medium: 0,
                low: 0,
                total: 0,
            },
        });
        expect(result.timestamp).toEqual(expect.any(String));
        expect(result.dimensions).toHaveLength(2);
        expect(mocks.resetIssueIdCounter).toHaveBeenCalledOnce();
    });

    it("fails the verdict when a critical issue is present", () => {
        const result = runQualityGate(makeInput("critical"));

        expect(result.verdict).toBe("FAIL");
        expect(result.summary).toMatchObject({ critical: 1, total: 1 });
    });

    it("passes normalized config-disabled rules and parsed tag-disabled rules to each dimension", () => {
        runQualityGate(makeInput("request-1", "disable tag-rule"), {
            disabledRules: ["RULE-A"],
        });

        expect(mocks.parseInlineDisabledRules).toHaveBeenCalledWith(
            "disable tag-rule",
        );
        expect(mocks.runDimension).toHaveBeenCalledTimes(2);

        for (const call of mocks.runDimension.mock.calls) {
            expect([...call[2]]).toEqual(["rule-a"]);
            expect([...call[3]]).toEqual(["tag-rule"]);
        }
    });

    it("aggregates collection scores and computes gate status", () => {
        const report = runQualityGateForCollection("Example", [
            makeInput("request-1"),
            makeInput("low"),
        ]);

        expect(report).toMatchObject({
            name: "Example",
            aggregateScore: 74,
            aggregateVerdict: "CONDITIONAL_PASS",
            results: expect.arrayContaining([
                expect.objectContaining({ requestId: "request-1" }),
                expect.objectContaining({ requestId: "low" }),
            ]),
            gateStatus: { status: "PASS" },
        });
        expect(mocks.computeGateStatus).toHaveBeenCalledOnce();
    });

    it("returns a failing zero-score report for an empty collection", () => {
        const report = runQualityGateForCollection("Empty", []);

        expect(report.aggregateScore).toBe(0);
        expect(report.aggregateVerdict).toBe("FAIL");
        expect(report.results).toEqual([]);
        expect(mocks.computeGateStatus).toHaveBeenCalledOnce();
    });
});
