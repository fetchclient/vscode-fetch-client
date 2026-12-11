import { describe, expect, it } from "vitest";
import {
	evaluateExpression,
	evaluateExpressionValue,
	evaluateTableExpression,
} from "../../../fetch-client-core/helpers/expression.helper";
import { ITableData } from "../../../fetch-client-core/types/common.types";

describe("evaluateExpression", () => {
	it("evaluates arithmetic, comparison, and logical expressions", () => {
		expect(evaluateExpression("10 + 7 == 17")).toBe(true);
		expect(evaluateExpression("(10 + 5) * 2 > 25")).toBe(true);
		expect(evaluateExpression("true && false")).toBe(false);
		expect(evaluateExpression("true || false")).toBe(true);
		expect(evaluateExpression("!(10 > 5)")).toBe(false);
	});

	it("evaluates duration and date helper functions", () => {
		expect(evaluateExpression("seconds(5) == 5000")).toBe(true);
		expect(evaluateExpression("minutes(2) == 120000")).toBe(true);
		expect(evaluateExpression("hours(1) == 3600000")).toBe(true);
		expect(evaluateExpression("days(1) == 86400000")).toBe(true);
		expect(evaluateExpression("now() > 0")).toBe(true);
		expect(
			evaluateExpression(
				"date('2026-07-20T00:00:00Z') == parseDate('2026-07-20T00:00:00Z')",
			),
		).toBe(true);
		expect(
			evaluateExpression(
				"addDays(parseDate('2026-07-20T00:00:00'), 7) > parseDate('2026-07-20T00:00:00')",
			),
		).toBe(true);
		expect(
			evaluateExpression(
				"addHours(parseDate('2026-07-20T00:00:00'), 12) > parseDate('2026-07-20T00:00:00')",
			),
		).toBe(true);
		expect(
			evaluateExpression(
				"addMinutes(parseDate('2026-07-20T00:00:00'), 30) > parseDate('2026-07-20T00:00:00')",
			),
		).toBe(true);
	});

	it("evaluates utility functions empty, exists, contains, matches, and between", () => {
		expect(evaluateExpression('empty("")')).toBe(true);
		expect(evaluateExpression('empty("abc")')).toBe(false);
		expect(evaluateExpression('exists("abc")')).toBe(true);
		expect(evaluateExpression('contains("hello world", "world")')).toBe(true);
		expect(evaluateExpression('matches("user@gmail.com", ".*@gmail\\\\.com$")')).toBe(
			true,
		);
		expect(evaluateExpression('matches("user", "[")')).toBe(false);
		expect(evaluateExpression("between(25, 18, 60)")).toBe(true);
		expect(evaluateExpression("between(10, 18, 60)")).toBe(false);
	});
});

describe("evaluateTableExpression", () => {
	const variables: ITableData[] = [
		{ key: "status", value: "ACTIVE" },
		{ key: "name", value: "John Doe" },
		{ key: "email", value: "john@gmail.com" },
		{ key: "token", value: "abc123" },
		{ key: "emptyVal", value: "" },
	];

	it("evaluates expressions against table variables", () => {
		expect(evaluateTableExpression('status == "ACTIVE"', variables)).toBe(true);
		expect(
			evaluateTableExpression(
				'contains(name, "John") && exists(token) && !empty(token)',
				variables,
			),
		).toBe(true);
		expect(evaluateTableExpression("empty(emptyVal)", variables)).toBe(true);
		expect(evaluateTableExpression("exists(missingVar)", variables)).toBe(
			false,
		);
		expect(
			evaluateTableExpression('matches(email, ".*@gmail\\\\.com$")', variables),
		).toBe(true);
	});
});

describe("evaluateExpressionValue", () => {
	it("returns the evaluated result for valid expressions", () => {
		expect(evaluateExpressionValue<number>("(10 + 5) * 2")).toBe(30);
		expect(evaluateExpressionValue<string>('"Hello"')).toBe("Hello");
		expect(
			evaluateExpressionValue<string>(
				"formatDate(parseDate('2026-07-20T05:06:07'), 'yyyy-MM-dd HH:mm:ss')",
			),
		).toBe("2026-07-20 05:06:07");
		expect(
			evaluateExpressionValue<string>(
				"formatDate(parseDate('2026-07-20T05:06:07'), 'dd/MM/yyyy')",
			),
		).toBe("20/07/2026");
		expect(evaluateExpressionValue<string>("nowString()")).toMatch(
			/^\d{4}-\d{2}-\d{2}T/,
		);
		expect(typeof evaluateExpressionValue<string>("today()")).toBe("string");
	});

	it("returns an empty string when expression evaluation throws", () => {
		expect(evaluateExpressionValue("10 + * 5")).toBe("");
	});
});
