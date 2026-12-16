import { describe, expect, it } from "vitest";
import {
	getHeader,
	parseSizeBytes,
	safeParseJson,
} from "../../../../fetch-client-core/helpers/qualityGate/qgHelpers";

describe("getHeader", () => {
	const headers = [
		{ key: "Content-Type", value: "application/json" },
		{ key: "X-Request-Id", value: "abc-123" },
	];

	it("finds header values case-insensitively", () => {
		expect(getHeader(headers, "content-type")).toBe("application/json");
		expect(getHeader(headers, "X-REQUEST-ID")).toBe("abc-123");
	});

	it("returns undefined when header is not present", () => {
		expect(getHeader(headers, "Authorization")).toBeUndefined();
		expect(getHeader([], "Content-Type")).toBeUndefined();
	});
});

describe("safeParseJson", () => {
	it("returns object inputs as-is", () => {
		const obj = { ok: true, count: 3 };
		expect(safeParseJson(obj)).toBe(obj);
	});

	it("parses valid JSON strings", () => {
		expect(safeParseJson('{"status":"ok","code":200}')).toEqual({
			status: "ok",
			code: 200,
		});
	});

	it("returns an empty object for invalid, empty, or non-object inputs", () => {
		expect(safeParseJson("{invalid}")).toEqual({});
		expect(safeParseJson("   ")).toEqual({});
		expect(safeParseJson("")).toEqual({});
		expect(safeParseJson(null)).toEqual({});
		expect(safeParseJson(undefined)).toEqual({});
		expect(safeParseJson(123)).toEqual({});
	});
});

describe("parseSizeBytes", () => {
	it("parses plain byte values", () => {
		expect(parseSizeBytes("512 B")).toBe(512);
		expect(parseSizeBytes("256")).toBe(256);
	});

	it("parses KB and MB values case-insensitively", () => {
		expect(parseSizeBytes("2 KB")).toBe(2048);
		expect(parseSizeBytes("2 kb")).toBe(2048);
		expect(parseSizeBytes("1.5 MB")).toBe(1.5 * 1_048_576);
		expect(parseSizeBytes("1 mb")).toBe(1_048_576);
	});

	it("strips commas before parsing", () => {
		expect(parseSizeBytes("1,024 KB")).toBe(1_048_576);
	});
});
