import { afterEach, describe, expect, it, vi } from "vitest";
import { responseTypes } from "../../../fetch-client-core/consts/requestTypes.consts";
import {
	deepClone,
	FormatBytes,
	getErrorResponse,
	getFileType,
	getRandomNumber,
	isFileType,
	isFolder,
	isValidJson,
} from "../../../fetch-client-core/helpers/common.helper";

afterEach(() => {
	vi.restoreAllMocks();
});

describe("isFileType", () => {
	it("returns false when content-type header is missing", () => {
		expect(isFileType([{ key: "accept", value: "*/*" }])).toBe(false);
	});

	it.each([
		"application/json",
		"Application/JSON; charset=utf-8",
		"application/ld+json",
		"application/vnd.api+json",
		"application/xml",
		"text/javascript",
		"application/javascript",
		"text/html",
		"text/css",
		"text/plain",
	])("returns false for text content-type %s", (contentType) => {
		expect(isFileType([{ key: "Content-Type", value: contentType }])).toBe(
			false,
		);
	});

	it.each(["application/pdf", "image/png", "application/octet-stream"])(
		"returns true for binary content-type %s",
		(contentType) => {
			expect(isFileType([{ key: "content-type", value: contentType }])).toBe(
				true,
			);
		},
	);
});

describe("getFileType", () => {
	it("returns an empty string when content-type header is missing", () => {
		expect(getFileType([])).toBe("");
	});

	it("resolves known MIME types ignoring parameters and case", () => {
		expect(
			getFileType([
				{ key: "Content-Type", value: "application/json; charset=utf-8" },
			]),
		).toBe("json");
		expect(getFileType([{ key: "content-type", value: "IMAGE/PNG" }])).toBe(
			"png",
		);
		expect(getFileType([{ key: "content-type", value: "text/plain" }])).toBe(
			"plaintext",
		);
	});

	it("returns an empty string for unknown MIME types", () => {
		expect(
			getFileType([{ key: "content-type", value: "application/x-unknown" }]),
		).toBe("");
	});
});

describe("FormatBytes", () => {
	it("formats zero bytes", () => {
		expect(FormatBytes(0)).toBe("0 Bytes");
	});

	it("formats bytes, KB, and MB with default and custom decimals", () => {
		expect(FormatBytes(500)).toBe("500 Bytes");
		expect(FormatBytes(1024)).toBe("1 KB");
		expect(FormatBytes(1536)).toBe("1.5 KB");
		expect(FormatBytes(1048576)).toBe("1 MB");
		expect(FormatBytes(1234, 0)).toBe("1 KB");
		expect(FormatBytes(1536, -1)).toBe("2 KB");
	});
});

describe("getRandomNumber", () => {
	it("returns the requested number of fractional digits", () => {
		vi.spyOn(Math, "random").mockReturnValue(0.1234);

		expect(getRandomNumber(4)).toBe("1234");
	});
});

describe("isFolder", () => {
	it("returns true when data is defined and false otherwise", () => {
		expect(isFolder({ data: [] })).toBe(true);
		expect(isFolder({ data: {} })).toBe(true);
		expect(isFolder({ url: "https://example.com" })).toBe(false);
		expect(isFolder({ data: undefined })).toBe(false);
	});
});

describe("getErrorResponse", () => {
	it("returns the default error response structure", () => {
		expect(getErrorResponse()).toEqual({
			type: responseTypes.apiResponse,
			response: {
				responseData: "",
				status: 0,
				statusText: "",
				size: "0",
				duration: 0,
				isError: true,
				responseType: {
					isBinaryFile: false,
					format: "",
				},
			},
			headers: [],
			cookies: [],
		});
	});
});

describe("deepClone", () => {
	it("creates an independent deep copy of nested objects and arrays", () => {
		const original = { a: 1, nested: { items: [1, 2, 3] } };
		const cloned = deepClone(original);

		cloned.nested.items.push(4);

		expect(cloned).toEqual({ a: 1, nested: { items: [1, 2, 3, 4] } });
		expect(original.nested.items).toEqual([1, 2, 3]);
	});
});

describe("isValidJson", () => {
	it("returns true for JSON objects and arrays", () => {
		expect(isValidJson("{}")).toBe(true);
		expect(isValidJson('{"a": 1}')).toBe(true);
		expect(isValidJson("[1, 2, 3]")).toBe(true);
	});

	it("returns false for JSON primitives, null, and invalid JSON", () => {
		expect(isValidJson("null")).toBe(false);
		expect(isValidJson("123")).toBe(false);
		expect(isValidJson('"hello"')).toBe(false);
		expect(isValidJson("true")).toBe(false);
		expect(isValidJson("{invalid}")).toBe(false);
		expect(isValidJson("")).toBe(false);
	});
});
