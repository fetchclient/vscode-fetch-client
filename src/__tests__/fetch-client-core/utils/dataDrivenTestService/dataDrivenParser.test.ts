import { describe, expect, it } from "vitest";
import {
	parseDataFile,
	MAX_DATA_ROWS,
} from "../../../../fetch-client-core/utils/dataDrivenTestService/dataDrivenParser";

const csvWithRows = (count: number, header = "a,b") =>
	[header, ...Array.from({ length: count }, (_, i) => `${i},x`)].join("\n");

describe("parseDataFile", () => {
	describe("format dispatch", () => {
		it("parses csv content with the default comma separator", () => {
			const result = parseDataFile("a,b\n1,2", "csv");

			expect(result.columns).toEqual(["a", "b"]);
			expect(result.rows).toEqual([{ a: "1", b: "2" }]);
		});

		it("uses the given separator for csv content", () => {
			const result = parseDataFile("a;b\n1;2", "csv", ";");

			expect(result.rows).toEqual([{ a: "1", b: "2" }]);
		});

		it("parses json content when the format is json", () => {
			const result = parseDataFile('[{"a":"1"}]', "json");

			expect(result.rows).toEqual([{ a: "1" }]);
		});

		it("ignores the separator for json content", () => {
			const result = parseDataFile('[{"a":"1","b":"2"}]', "json", ";");

			expect(result.columns).toEqual(["a", "b"]);
		});
	});

	describe("csv parsing", () => {
		it("maps each data line to a record keyed by the header", () => {
			const result = parseDataFile("id,name\n1,Ana\n2,Ben", "csv");

			expect(result.columns).toEqual(["id", "name"]);
			expect(result.rows).toEqual([
				{ id: "1", name: "Ana" },
				{ id: "2", name: "Ben" },
			]);
			expect(result.rowCount).toBe(2);
			expect(result.error).toBeUndefined();
		});

		it("trims whitespace around headers and values", () => {
			const result = parseDataFile(" id , name \n 1 , Ana ", "csv");

			expect(result.columns).toEqual(["id", "name"]);
			expect(result.rows).toEqual([{ id: "1", name: "Ana" }]);
		});

		it("strips surrounding double and single quotes from headers and values", () => {
			const result = parseDataFile(`"id",'name'\n"1",'Ana'`, "csv");

			expect(result.columns).toEqual(["id", "name"]);
			expect(result.rows).toEqual([{ id: "1", name: "Ana" }]);
		});

		it("keeps a separator that appears inside quotes", () => {
			const result = parseDataFile(`a,b\n"x,y",z`, "csv");

			expect(result.rows).toEqual([{ a: "x,y", b: "z" }]);
		});

		it("keeps quotes inside a value when they are not at the edges", () => {
			const result = parseDataFile(`a\n"say ""hi"" now"`, "csv");

			expect(result.rows).toEqual([{ a: 'say "hi" now' }]);
		});

		// Known issue: the final cleanup strips any quote at the start or end of a value,
		// so an escaped quote at the edge is lost. `"say ""hi"""` should yield `say "hi"`.
		// Once fixed, change this to `it`.
		it.fails("keeps an escaped quote at the end of a value", () => {
			const result = parseDataFile(`a\n"say ""hi"""`, "csv");

			expect(result.rows).toEqual([{ a: 'say "hi"' }]);
		});

		it("handles CRLF line endings", () => {
			const result = parseDataFile("a,b\r\n1,2\r\n3,4", "csv");

			expect(result.rows).toEqual([
				{ a: "1", b: "2" },
				{ a: "3", b: "4" },
			]);
		});

		it("skips blank and whitespace-only lines", () => {
			const result = parseDataFile("a,b\n\n1,2\n   \n3,4\n", "csv");

			expect(result.rowCount).toBe(2);
			expect(result.rows[1]).toEqual({ a: "3", b: "4" });
		});

		it("fills missing trailing values with empty strings", () => {
			const result = parseDataFile("a,b,c\n1,2", "csv");

			expect(result.rows).toEqual([{ a: "1", b: "2", c: "" }]);
		});

		it("drops values beyond the header width", () => {
			const result = parseDataFile("a,b\n1,2,3", "csv");

			expect(result.rows).toEqual([{ a: "1", b: "2" }]);
		});

		it("keeps empty fields as empty strings", () => {
			const result = parseDataFile("a,b,c\n1,,3", "csv");

			expect(result.rows).toEqual([{ a: "1", b: "", c: "3" }]);
		});

		it("returns a header-only file with no rows and no error", () => {
			const result = parseDataFile("a,b", "csv");

			expect(result.columns).toEqual(["a", "b"]);
			expect(result.rows).toEqual([]);
			expect(result.rowCount).toBe(0);
			expect(result.error).toBeUndefined();
		});
	});

	describe("csv errors", () => {
		it("reports an empty file", () => {
			const result = parseDataFile("", "csv");

			expect(result).toEqual({
				rows: [],
				columns: [],
				rowCount: 0,
				error: "File is empty.",
			});
		});

		it("treats whitespace-only content as an empty file", () => {
			const result = parseDataFile("   \n\n  ", "csv");

			expect(result.error).toBe("File is empty.");
		});

		it("reports a header with no usable column names", () => {
			const result = parseDataFile('""\n1', "csv");

			expect(result.error).toBe("No columns found in CSV header.");
			expect(result.rows).toEqual([]);
		});

		it("accepts exactly MAX_DATA_ROWS data rows", () => {
			const result = parseDataFile(csvWithRows(MAX_DATA_ROWS), "csv");

			expect(result.error).toBeUndefined();
			expect(result.rowCount).toBe(MAX_DATA_ROWS);
			expect(result.rows).toHaveLength(MAX_DATA_ROWS);
		});

		it("rejects more than MAX_DATA_ROWS data rows and keeps the columns", () => {
			const result = parseDataFile(csvWithRows(MAX_DATA_ROWS + 1), "csv");

			expect(result.error).toBe(
				`File contains ${MAX_DATA_ROWS + 1} rows. Maximum allowed is ${MAX_DATA_ROWS}.`,
			);
			expect(result.rows).toEqual([]);
			expect(result.rowCount).toBe(MAX_DATA_ROWS + 1);
			expect(result.columns).toEqual(["a", "b"]);
		});
	});

	describe("json parsing", () => {
		it("reads a top-level array of objects", () => {
			const result = parseDataFile(
				'[{"id":1,"name":"Ana"},{"id":2,"name":"Ben"}]',
				"json",
			);

			expect(result.columns).toEqual(["id", "name"]);
			expect(result.rows).toEqual([
				{ id: "1", name: "Ana" },
				{ id: "2", name: "Ben" },
			]);
			expect(result.rowCount).toBe(2);
		});

		it("converts null and undefined values to empty strings", () => {
			const result = parseDataFile('[{"a":null}]', "json");

			expect(result.rows).toEqual([{ a: "" }]);
		});

		it("converts numbers and booleans to strings", () => {
			const result = parseDataFile('[{"n":42,"ok":true,"zero":0}]', "json");

			expect(result.rows).toEqual([{ n: "42", ok: "true", zero: "0" }]);
		});

		it("reads rows from a data property", () => {
			const result = parseDataFile('{"data":[{"a":"1"}]}', "json");

			expect(result.rows).toEqual([{ a: "1" }]);
		});

		it("reads rows from a rows property", () => {
			const result = parseDataFile('{"rows":[{"a":"1"}]}', "json");

			expect(result.rows).toEqual([{ a: "1" }]);
		});

		it("wraps a single object as one row", () => {
			const result = parseDataFile('{"a":"1","b":"2"}', "json");

			expect(result.rows).toEqual([{ a: "1", b: "2" }]);
			expect(result.rowCount).toBe(1);
		});

		it("rejects a top-level string or number", () => {
			expect(parseDataFile('"hello"', "json").error).toBe(
				"Invalid JSON structure. Expected an array of objects.",
			);
			expect(parseDataFile("42", "json").error).toBe(
				"Invalid JSON structure. Expected an array of objects.",
			);
		});

		it("rejects null as a top-level value", () => {
			const result = parseDataFile("null", "json");

			expect(result.error).toBe(
				"Invalid JSON structure. Expected an array of objects.",
			);
		});

		it("reports an empty array", () => {
			const result = parseDataFile("[]", "json");

			expect(result).toEqual({
				rows: [],
				columns: [],
				rowCount: 0,
				error: "No rows found in JSON.",
			});
		});

		it("rejects more than MAX_DATA_ROWS rows and keeps the columns", () => {
			const rows = Array.from({ length: MAX_DATA_ROWS + 1 }, (_, i) => ({
				id: i,
			}));
			const result = parseDataFile(JSON.stringify(rows), "json");

			expect(result.error).toBe(
				`File contains ${MAX_DATA_ROWS + 1} rows. Maximum allowed is ${MAX_DATA_ROWS}.`,
			);
			expect(result.rows).toEqual([]);
			expect(result.columns).toEqual(["id"]);
		});

		it("accepts exactly MAX_DATA_ROWS rows", () => {
			const rows = Array.from({ length: MAX_DATA_ROWS }, (_, i) => ({ id: i }));
			const result = parseDataFile(JSON.stringify(rows), "json");

			expect(result.error).toBeUndefined();
			expect(result.rowCount).toBe(MAX_DATA_ROWS);
		});

		it("reports malformed JSON with the parser message", () => {
			const result = parseDataFile("[{", "json");

			expect(result.rows).toEqual([]);
			expect(result.error).toMatch(/^Invalid JSON: /);
		});

		it("returns an error instead of throwing when data is not an array", () => {
			const result = parseDataFile('{"data":5}', "json");

			expect(result.rows).toEqual([]);
			expect(result.error).toBeDefined();
		});
	});
});
