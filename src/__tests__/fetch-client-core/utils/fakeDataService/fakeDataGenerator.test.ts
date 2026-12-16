// fakeData.test.ts
import { describe, it, expect } from "vitest";
import { generateFakeData } from "../../../../fetch-client-core/utils/fakeDataService/fakeDataGenerator";
import type { IFakeDataColumn } from "../../../../fetch-client-core/utils/fakeDataService/fakeData.types";

const col = (
	type: string,
	extra: Partial<IFakeDataColumn> = {},
): IFakeDataColumn =>
	({ column: `${type}_col`, type, ...extra }) as IFakeDataColumn;

const generateOne = (c: IFakeDataColumn) =>
	generateFakeData([c], 1).rows[0][c.column];

describe("generateFakeData structure", () => {
	it("returns the requested number of rows", () => {
		const result = generateFakeData([col("name")], 7);
		expect(result.rows).toHaveLength(7);
	});

	it("returns column names in the order given", () => {
		const result = generateFakeData(
			[col("name", { column: "a" }), col("email", { column: "b" })],
			1,
		);
		expect(result.columns).toEqual(["a", "b"]);
	});

	it("populates every column in every row", () => {
		const result = generateFakeData(
			[col("name", { column: "n" }), col("uuid", { column: "u" })],
			5,
		);
		for (const row of result.rows) {
			expect(Object.keys(row).sort()).toEqual(["n", "u"]);
		}
	});

	it("returns empty rows when rowCount is 0", () => {
		const result = generateFakeData([col("name")], 0);
		expect(result.rows).toEqual([]);
		expect(result.columns).toEqual(["name_col"]);
	});

	it("returns empty rows and columns for no columns", () => {
		const result = generateFakeData([], 3);
		expect(result.rows).toEqual([{}, {}, {}]);
		expect(result.columns).toEqual([]);
	});

	it("returns empty string for an unknown type", () => {
		expect(generateOne(col("nonexistent"))).toBe("");
	});
});

describe("text generators", () => {
	it.each([
		"name",
		"email",
		"address",
		"city",
		"company",
		"url",
		"sentence",
		"paragraph",
	])("%s produces a non-empty string", (type) => {
		const value = generateOne(col(type));
		expect(typeof value).toBe("string");
		expect(value.length).toBeGreaterThan(0);
	});

	it("email contains an @ sign", () => {
		expect(generateOne(col("email"))).toContain("@");
	});

	it("url starts with http", () => {
		expect(generateOne(col("url"))).toMatch(/^https?:\/\//);
	});

	it("country returns a full country name", () => {
		const value = generateOne(col("country"));
		expect(value.length).toBeGreaterThan(2);
	});
});

describe("uuid", () => {
	it("produces a valid GUID format", () => {
		expect(generateOne(col("uuid"))).toMatch(
			/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i,
		);
	});
});

describe("ip and color", () => {
	it("ip is a dotted IPv4 address", () => {
		expect(generateOne(col("ip"))).toMatch(
			/^(25[0-5]|2[0-4]\d|1?\d?\d)(\.(25[0-5]|2[0-4]\d|1?\d?\d)){3}$/,
		);
	});

	it("color is a hex string", () => {
		expect(generateOne(col("color"))).toMatch(/^#[0-9a-f]{6}$/i);
	});
});

describe("boolean", () => {
	it("returns 'true' or 'false'", () => {
		const values = new Set(
			generateFakeData([col("boolean")], 200).rows.map((r) => r["boolean_col"]),
		);
		for (const v of values) {
			expect(["true", "false"]).toContain(v);
		}
	});
});

describe("number", () => {
	it("stays within the default range 0 to 100", () => {
		const rows = generateFakeData([col("number")], 200).rows;
		for (const r of rows) {
			const n = Number(r["number_col"]);
			expect(Number.isInteger(n)).toBe(true);
			expect(n).toBeGreaterThanOrEqual(0);
			expect(n).toBeLessThanOrEqual(100);
		}
	});

	it("respects min and max", () => {
		const rows = generateFakeData(
			[col("number", { min: 5, max: 7 })],
			200,
		).rows;
		for (const r of rows) {
			const n = Number(r["number_col"]);
			expect(n).toBeGreaterThanOrEqual(5);
			expect(n).toBeLessThanOrEqual(7);
		}
	});

	it("allows min equal to max", () => {
		expect(generateOne(col("number", { min: 42, max: 42 }))).toBe("42");
	});
});

describe("phone", () => {
	it("uses chance phone when no format is given", () => {
		expect(generateOne(col("phone"))).toMatch(/\S/);
	});

	it("replaces each # with a digit when a format is given", () => {
		const value = generateOne(col("phone", { format: "+1-###-###-####" }));
		expect(value).toMatch(/^\+1-\d{3}-\d{3}-\d{4}$/);
	});

	it("leaves non-# characters untouched", () => {
		expect(generateOne(col("phone", { format: "(##) x##" }))).toMatch(
			/^\(\d{2}\) x\d{2}$/,
		);
	});
});

describe("date", () => {
	it("formats with the default YYYY-MM-DD pattern", () => {
		expect(generateOne(col("date"))).toMatch(/^\d{4}-\d{2}-\d{2}$/);
	});

	it("uses a custom moment format", () => {
		expect(generateOne(col("date", { format: "DD/MM/YYYY" }))).toMatch(
			/^\d{2}\/\d{2}\/\d{4}$/,
		);
	});

	it("year falls between 1990 and the current year", () => {
		const currentYear = new Date().getFullYear();
		const rows = generateFakeData([col("date")], 100).rows;
		for (const r of rows) {
			const year = Number(r["date_col"].slice(0, 4));
			expect(year).toBeGreaterThanOrEqual(1990);
			expect(year).toBeLessThanOrEqual(currentYear);
		}
	});
});

describe("creditcard", () => {
	it("produces a digits-only card number", () => {
		expect(generateOne(col("creditcard"))).toMatch(/^\d{12,19}$/);
	});
});

describe("regex", () => {
	it("generates a string that matches the pattern", () => {
		const value = generateOne(col("regex", { pattern: "^[A-Z]{3}-\\d{2}$" }));
		expect(value).toMatch(/^[A-Z]{3}-\d{2}$/);
	});

	it("returns empty string when no pattern is given", () => {
		expect(generateOne(col("regex"))).toBe("");
	});

	it("returns empty string for an invalid pattern", () => {
		expect(generateOne(col("regex", { pattern: "([" }))).toBe("");
	});
});
