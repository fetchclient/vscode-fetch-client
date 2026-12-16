import { describe, expect, it } from "vitest";
import {
	ALL_DIMENSIONS,
	getAllRuleDefinitions,
	getRuleMetas,
	getRulesForDimension,
} from "../../../../fetch-client-core/helpers/qualityGate/ruleRegistry";
import { QGDimension } from "../../../../fetch-client-core/types/qualityGate.types";

describe("ruleRegistry", () => {
	it("registers all seven quality gate dimensions", () => {
		expect(ALL_DIMENSIONS).toEqual([
			"Functional",
			"Security",
			"Performance",
			"Design",
			"Observability",
			"TestCoverage",
			"Maintainability",
		]);
	});

	it("returns rules matching each registered dimension", () => {
		for (const dimension of ALL_DIMENSIONS) {
			const rules = getRulesForDimension(dimension);
			expect(rules.length).toBeGreaterThan(0);
			for (const rule of rules) {
				expect(rule.dimension).toBe(dimension);
				expect(typeof rule.evaluate).toBe("function");
			}
		}
	});

	it("returns an empty array for an unknown dimension", () => {
		expect(getRulesForDimension("Unknown" as QGDimension)).toEqual([]);
	});

	it("returns all rule definitions with unique dimension/id identifiers", () => {
		const allRules = getAllRuleDefinitions();
		const ids = allRules.map((r) => `${r.dimension.toLowerCase()}/${r.id}`);

		expect(allRules.length).toBeGreaterThan(0);
		expect(new Set(ids).size).toBe(ids.length);
	});

	it("maps rule definitions to metadata objects in getRuleMetas", () => {
		const allRules = getAllRuleDefinitions();
		const metas = getRuleMetas();

		expect(metas).toHaveLength(allRules.length);
		expect(metas[0]).toEqual({
			ruleId: `${allRules[0].dimension.toLowerCase()}/${allRules[0].id}`,
			dimension: allRules[0].dimension,
			name: allRules[0].name,
			description: allRules[0].description,
			defaultSeverity: allRules[0].defaultSeverity,
		});
	});
});
