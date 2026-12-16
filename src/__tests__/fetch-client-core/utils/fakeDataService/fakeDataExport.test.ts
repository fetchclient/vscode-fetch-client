import { describe, it, expect } from "vitest";
import {
	exportFakeDataCSV,
	exportFakeDataJSON,
} from "../../../../fetch-client-core/utils/fakeDataService/fakeDataExport";

describe("exportFakeDataCSV", () => {
	it("should export CSV with comma separator by default", () => {
		const rows = [
			{ name: "John", age: "25" },
			{ name: "Jane", age: "30" },
		];

		const result = exportFakeDataCSV(rows, ["name", "age"]);

		expect(result).toBe("name,age\nJohn,25\nJane,30");
	});

	it("should export CSV with custom separator", () => {
		const rows = [
			{ name: "John", age: "25" },
			{ name: "Jane", age: "30" },
		];

		const result = exportFakeDataCSV(rows, ["name", "age"], ";");

		expect(result).toBe("name;age\nJohn;25\nJane;30");
	});

	it("should escape values containing the separator", () => {
		const rows = [{ name: "John,Doe", age: "25" }];

		const result = exportFakeDataCSV(rows, ["name", "age"]);

		expect(result).toBe('name,age\n"John,Doe",25');
	});

	it("should escape values containing double quotes", () => {
		const rows = [{ message: 'He said "Hello"' }];

		const result = exportFakeDataCSV(rows, ["message"]);

		expect(result).toBe('message\n"He said ""Hello"""');
	});

	it("should escape values containing newline characters", () => {
		const rows = [{ message: "Hello\nWorld" }];

		const result = exportFakeDataCSV(rows, ["message"]);

		expect(result).toBe('message\n"Hello\nWorld"');
	});

	it("should escape column names containing separators", () => {
		const rows = [{ "first,name": "John" }];

		const result = exportFakeDataCSV(rows, ["first,name"]);

		expect(result).toBe('"first,name"\nJohn');
	});

	it("should escape column names containing double quotes", () => {
		const rows = [{ 'user"name': "John" }];

		const result = exportFakeDataCSV(rows, ['user"name']);

		expect(result).toBe('"user""name"\nJohn');
	});

	it("should handle missing column values as empty strings", () => {
		const rows = [{ name: "John" }, { age: "30" }];

		const result = exportFakeDataCSV(rows, ["name", "age"]);

		expect(result).toBe("name,age\nJohn,\n,30");
	});

	it("should handle empty string values", () => {
		const rows = [{ name: "", age: "25" }];

		const result = exportFakeDataCSV(rows, ["name", "age"]);

		expect(result).toBe("name,age\n,25");
	});

	it("should handle empty rows", () => {
		const result = exportFakeDataCSV([], ["name", "age"]);

		expect(result).toBe("name,age");
	});

	it("should handle empty columns", () => {
		const result = exportFakeDataCSV([{ name: "John" }], []);

		expect(result).toBe("\n");
	});

	it("should handle empty rows and columns", () => {
		const result = exportFakeDataCSV([], []);

		expect(result).toBe("");
	});

	it("should preserve column order", () => {
		const rows = [{ name: "John", age: "25", city: "Chennai" }];

		const result = exportFakeDataCSV(rows, ["city", "name", "age"]);

		expect(result).toBe("city,name,age\nChennai,John,25");
	});

	it("should escape values using a custom separator", () => {
		const rows = [{ name: "John;Doe", age: "25" }];

		const result = exportFakeDataCSV(rows, ["name", "age"], ";");

		expect(result).toBe('name;age\n"John;Doe";25');
	});

	it("should escape values containing both quotes and separators", () => {
		const rows = [{ message: 'Hello, "John"' }];

		const result = exportFakeDataCSV(rows, ["message"]);

		expect(result).toBe('message\n"Hello, ""John"""');
	});
});

describe("exportFakeDataJSON", () => {
	it("should export rows as formatted JSON", () => {
		const rows = [
			{ name: "John", age: "25" },
			{ name: "Jane", age: "30" },
		];

		const result = exportFakeDataJSON(rows);

		expect(result).toBe(JSON.stringify(rows, null, 2));
	});

	it("should export an empty array", () => {
		const result = exportFakeDataJSON([]);

		expect(result).toBe("[]");
	});

	it("should preserve empty string values", () => {
		const rows = [{ name: "", age: "25" }];

		const result = exportFakeDataJSON(rows);

		expect(JSON.parse(result)).toEqual(rows);
	});

	it("should preserve special characters", () => {
		const rows = [{ message: 'Hello "World"\nWelcome' }];

		const result = exportFakeDataJSON(rows);

		expect(JSON.parse(result)).toEqual(rows);
	});

	it("should preserve Unicode characters", () => {
		const rows = [{ name: "தமிழ்", city: "Chennai" }];

		const result = exportFakeDataJSON(rows);

		expect(JSON.parse(result)).toEqual(rows);
	});

	it("should preserve multiple columns and rows", () => {
		const rows = [
			{ id: "1", name: "John", status: "active" },
			{ id: "2", name: "Jane", status: "inactive" },
		];

		const result = exportFakeDataJSON(rows);

		expect(JSON.parse(result)).toEqual(rows);
	});
});
