// fakeDataSchema.test.ts
import { describe, it, expect } from "vitest";
import {
	FAKE_DATA_TYPES,
	MAX_FAKE_DATA_ROWS,
	parseFakeDataSchema,
} from "../../../../fetch-client-core/utils/fakeDataService/fakeDataSchemaParser";

describe("constants", () => {
	it("exposes the supported fake data types", () => {
		expect(FAKE_DATA_TYPES).toEqual([
			"name",
			"email",
			"phone",
			"uuid",
			"address",
			"date",
			"number",
			"boolean",
			"company",
			"url",
			"ip",
			"color",
			"sentence",
			"paragraph",
			"city",
			"country",
			"creditcard",
			"regex",
		]);
	});

	it("caps generated rows at 100", () => {
		expect(MAX_FAKE_DATA_ROWS).toBe(100);
	});
});

describe("CSV schema", () => {
	it("parses names from row 1 and types from row 2", () => {
		const csv = "first,email\nname,email";
		const result = parseFakeDataSchema(csv, "csv");

		expect(result.error).toBeUndefined();
		expect(result.columns).toEqual([
			{ column: "first", type: "name" },
			{ column: "email", type: "email" },
		]);
	});

	it("strips surrounding quotes from headers and types", () => {
		const csv = `"first","email"\n"name","email"`;
		const result = parseFakeDataSchema(csv, "csv");

		expect(result.columns.map((c) => c.column)).toEqual(["first", "email"]);
		expect(result.columns.map((c) => c.type)).toEqual(["name", "email"]);
	});

	it("respects a custom separator", () => {
		const csv = "first;email\nname;email";
		const result = parseFakeDataSchema(csv, "csv", ";");

		expect(result.columns).toHaveLength(2);
		expect(result.columns[0]).toEqual({ column: "first", type: "name" });
	});

	it("ignores blank lines", () => {
		const csv = "\n\nfirst\n\nname\n\n";
		const result = parseFakeDataSchema(csv, "csv");

		expect(result.columns).toEqual([{ column: "first", type: "name" }]);
	});

	it("handles CRLF line endings", () => {
		const csv = "first,email\r\nname,email";
		const result = parseFakeDataSchema(csv, "csv");

		expect(result.columns).toHaveLength(2);
	});

	it("is case-insensitive for types", () => {
		const csv = "a\nNAME";
		const result = parseFakeDataSchema(csv, "csv");

		expect(result.columns[0].type).toBe("name");
	});

	it("reports an empty file", () => {
		const result = parseFakeDataSchema("", "csv");
		expect(result.columns).toEqual([]);
		expect(result.error).toBe("File is empty.");
	});

	it("reports a missing type row", () => {
		const result = parseFakeDataSchema("first,email", "csv");
		expect(result.columns).toEqual([]);
		expect(result.error).toMatch(/Missing type row/);
	});

	it("reports an unsupported type with the column name", () => {
		const result = parseFakeDataSchema("first\nbogus", "csv");
		expect(result.columns).toEqual([]);
		expect(result.error).toBe('Column "first": unsupported type "bogus".');
	});

	it("reports every bad column, not just the first", () => {
		const result = parseFakeDataSchema("a,b\nbad1,bad2", "csv");
		expect(result.error).toContain('Column "a"');
		expect(result.error).toContain('Column "b"');
	});

	it("reports a missing type for a column with no spec", () => {
		const result = parseFakeDataSchema("a,b\nname", "csv");
		expect(result.columns).toEqual([]);
		expect(result.error).toMatch(/Column "b"/);
	});
});

describe("type specs in CSV", () => {
	it("parses number range", () => {
		const result = parseFakeDataSchema("n\nnumber:5-10", "csv");
		expect(result.columns[0]).toEqual({
			column: "n",
			type: "number",
			min: 5,
			max: 10,
		});
	});

	it("defaults number range to 0-100 when no spec is given", () => {
		const result = parseFakeDataSchema("n\nnumber", "csv");
		expect(result.columns[0]).toMatchObject({ min: 0, max: 100 });
	});

	it("uses the default min when only a max is given", () => {
		const result = parseFakeDataSchema("n\nnumber:-50", "csv");
		expect(result.columns[0]).toMatchObject({ min: 0, max: 50 });
	});

	it("uses the default max when only a min is given", () => {
		const result = parseFakeDataSchema("n\nnumber:20-", "csv");
		expect(result.columns[0]).toMatchObject({ min: 20, max: 100 });
	});

	it("parses a date format", () => {
		const result = parseFakeDataSchema("d\ndate:DD/MM/YYYY", "csv");
		expect(result.columns[0]).toEqual({
			column: "d",
			type: "date",
			format: "DD/MM/YYYY",
		});
	});

	it("parses a phone format", () => {
		const result = parseFakeDataSchema("p\nphone:+1-###-###-####", "csv");
		expect(result.columns[0]).toMatchObject({ format: "+1-###-###-####" });
	});

	it("ignores a format for types that do not use one", () => {
		const result = parseFakeDataSchema("e\nemail:whatever", "csv");
		expect(result.columns[0]).toEqual({ column: "e", type: "email" });
	});

	it("parses a regex pattern", () => {
		const result = parseFakeDataSchema("r\nregex:^[A-Z]{3}\\d{4}$", "csv");
		expect(result.columns[0]).toMatchObject({
			type: "regex",
			pattern: "^[A-Z]{3}\\d{4}$",
		});
	});

	it("requires a pattern for regex", () => {
		const result = parseFakeDataSchema("r\nregex", "csv");
		expect(result.columns).toEqual([]);
		expect(result.error).toMatch(/regex type requires a pattern/);
	});

	it("keeps colons inside a regex pattern", () => {
		const result = parseFakeDataSchema("r\nregex:a:b", "csv");
		expect(result.columns[0]).toMatchObject({ pattern: "a:b" });
	});
});

describe("JSON schema", () => {
	it("parses a valid array", () => {
		const json = JSON.stringify([
			{ column: "name", type: "name" },
			{ column: "n", type: "number", min: 1, max: 5 },
		]);
		const result = parseFakeDataSchema(json, "json");

		expect(result.error).toBeUndefined();
		expect(result.columns).toHaveLength(2);
		expect(result.columns[1]).toMatchObject({ min: 1, max: 5 });
	});

	it("lowercases the type", () => {
		const json = JSON.stringify([{ column: "c", type: "EMAIL" }]);
		const result = parseFakeDataSchema(json, "json");
		expect(result.columns[0].type).toBe("email");
	});

	it("reports invalid JSON", () => {
		const result = parseFakeDataSchema("{not json", "json");
		expect(result.columns).toEqual([]);
		expect(result.error).toMatch(/^Invalid JSON:/);
	});

	it("rejects a non-array root", () => {
		const result = parseFakeDataSchema('{"column":"a"}', "json");
		expect(result.columns).toEqual([]);
		expect(result.error).toMatch(/Expected an array/);
	});

	it("reports an empty array", () => {
		const result = parseFakeDataSchema("[]", "json");
		expect(result.error).toBe("No columns found in JSON schema.");
	});

	it("reports a missing column name", () => {
		const result = parseFakeDataSchema('[{"type":"name"}]', "json");
		expect(result.error).toBe('Entry 1: missing "column" name.');
	});

	it("reports an unsupported type", () => {
		const result = parseFakeDataSchema(
			'[{"column":"a","type":"nope"}]',
			"json",
		);
		expect(result.error).toBe('Column "a": unsupported type "nope".');
	});

	it("requires a pattern for regex", () => {
		const result = parseFakeDataSchema(
			'[{"column":"r","type":"regex"}]',
			"json",
		);
		expect(result.error).toMatch(/requires a "pattern" property/);
	});

	it("accepts regex with a pattern", () => {
		const result = parseFakeDataSchema(
			'[{"column":"r","type":"regex","pattern":"[a-z]+"}]',
			"json",
		);
		expect(result.error).toBeUndefined();
		expect(result.columns[0]).toMatchObject({ pattern: "[a-z]+" });
	});

	it("reports every bad entry, numbering from 1", () => {
		const result = parseFakeDataSchema(
			'[{"type":"name"},{"column":"b","type":"bad"}]',
			"json",
		);
		expect(result.error).toContain('Entry 1: missing "column" name.');
		expect(result.error).toContain('Column "b": unsupported type "bad".');
	});
});
