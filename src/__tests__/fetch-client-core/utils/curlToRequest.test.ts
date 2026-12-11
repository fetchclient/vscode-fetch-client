// curlConverter.test.ts
import { describe, it, expect, vi } from "vitest";
import { ConvertCurlToRequest } from "../../../fetch-client-core/utils/curlToRequest";
import type { IRequestModel } from "../../../fetch-client-core/types/request.types";

vi.mock("../../../fetch-client-core/helpers/logger/logger", () => ({
	writeLog: vi.fn(),
}));

const convert = (command: string): IRequestModel => {
	const request = ConvertCurlToRequest(command);
	if (!request) {
		throw new Error(`Expected a request for: ${command}`);
	}
	return request;
};

const findHeader = (request: IRequestModel, key: string) =>
	request.headers.find((h) => h.key.toLowerCase() === key.toLowerCase())?.value;

describe("input validation", () => {
	it("returns null for an empty string", () => {
		expect(ConvertCurlToRequest("")).toBeNull();
	});

	it("returns null for whitespace only", () => {
		expect(ConvertCurlToRequest("   \n\t ")).toBeNull();
	});

	it("returns null when the input does not start with curl", () => {
		expect(ConvertCurlToRequest("wget https://example.com")).toBeNull();
	});

	it("accepts leading whitespace and newlines before curl", () => {
		const request = convert("\n  curl https://example.com/users");
		expect(request.url).toBe("https://example.com/users");
	});

	it("accepts an uppercase CURL prefix", () => {
		const request = convert("CURL https://example.com/users");
		expect(request.url).toBe("https://example.com/users");
	});

	it("ignores unknown flags without failing", () => {
		const request = convert("curl https://example.com/a --unknown-flag");
		expect(request.url).toBe("https://example.com/a");
	});
});

describe("url", () => {
	it("reads the URL from a positional argument", () => {
		const request = convert("curl https://api.example.com/users");
		expect(request.url).toBe("https://api.example.com/users");
	});

	it("strips surrounding quotes from a quoted URL", () => {
		const request = convert('curl "https://api.example.com/users?page=2"');
		expect(request.url).toBe("https://api.example.com/users?page=2");
	});

	it("reads the URL from the --url flag", () => {
		const request = convert("curl --url https://api.example.com/users");
		expect(request.url).toBe("https://api.example.com/users");
	});

	it("accepts localhost with a port and no scheme", () => {
		const request = convert("curl localhost:3000/health");
		expect(request.url).toBe("localhost:3000/health");
	});

	it("accepts an IPv4 address", () => {
		const request = convert("curl http://192.168.1.10:8080/status");
		expect(request.url).toBe("http://192.168.1.10:8080/status");
	});

	it("leaves the URL empty when no URL is present", () => {
		const request = convert("curl -X GET");
		expect(request.url).toBe("");
	});
});

describe("method", () => {
	it("defaults to get", () => {
		const request = convert("curl https://example.com");
		expect(request.method).toBe("get");
	});

	it("reads the method from -X", () => {
		const request = convert("curl -X POST https://example.com");
		expect(request.method).toBe("post");
	});

	it("reads the method from --request and lowercases it", () => {
		const request = convert("curl --request PUT https://example.com");
		expect(request.method).toBe("put");
	});

	it("ignores an unsupported method", () => {
		const request = convert("curl -X FOO https://example.com");
		expect(request.method).toBe("get");
	});

	it("sets head for -I", () => {
		const request = convert("curl -I https://example.com");
		expect(request.method).toBe("head");
	});

	it("switches a GET to POST when data is provided", () => {
		const request = convert(
			'curl -H "Content-Type: text/plain" -d "hello" https://example.com',
		);
		expect(request.method).toBe("post");
	});

	it("keeps an explicit method when data is provided", () => {
		const request = convert(
			'curl -X PUT -H "Content-Type: text/plain" -d "hello" https://example.com',
		);
		expect(request.method).toBe("put");
	});
});

describe("headers", () => {
	it("splits a header on the first ': ' separator", () => {
		const request = convert(
			'curl -H "X-Callback: https://hooks.example.com/a" https://example.com',
		);
		expect(findHeader(request, "X-Callback")).toBe(
			"https://hooks.example.com/a",
		);
	});

	it("reads --header the same way as -H", () => {
		const request = convert(
			'curl --header "Accept: application/json" https://example.com',
		);
		expect(findHeader(request, "Accept")).toBe("application/json");
	});

	it("collects multiple -H headers", () => {
		const request = convert(
			'curl -H "Accept: application/json" -H "X-Trace: abc" https://example.com',
		);
		expect(findHeader(request, "Accept")).toBe("application/json");
		expect(findHeader(request, "X-Trace")).toBe("abc");
	});

	it("skips a header that has no ': ' separator", () => {
		const request = convert('curl -H "Accept:" https://example.com');
		expect(findHeader(request, "Accept")).toBeUndefined();
	});

	it("maps -A to a user-agent header", () => {
		const request = convert('curl -A "my-agent/1.0" https://example.com');
		expect(findHeader(request, "user-agent")).toBe("my-agent/1.0");
	});

	it("maps -e to a Referer header", () => {
		const request = convert(
			'curl -e "https://ref.example.com" https://example.com',
		);
		expect(findHeader(request, "Referer")).toBe("https://ref.example.com");
	});

	it("maps -b to a Cookie header", () => {
		const request = convert('curl -b "session=abc" https://example.com');
		expect(findHeader(request, "Cookie")).toBe("session=abc");
	});

	it("adds Accept-Encoding for --compressed", () => {
		const request = convert("curl --compressed https://example.com");
		expect(findHeader(request, "Accept-Encoding")).toBe("gzip, deflate");
	});

	it("does not duplicate Accept-Encoding when already set", () => {
		const request = convert(
			'curl -H "Accept-Encoding: br" --compressed https://example.com',
		);
		const values = request.headers
			.filter((h) => h.key.toLowerCase() === "accept-encoding")
			.map((h) => h.value);
		expect(values).toEqual(["br"]);
	});
});

describe("auth", () => {
	it("sets basic auth from -u", () => {
		const request = convert("curl -u alice:s3cret https://example.com");
		expect(request.auth.authType).toBe("basic");
		expect(request.auth.userName).toBe("alice");
		expect(request.auth.password).toBe("s3cret");
	});

	it("keeps colons in the password after the first one", () => {
		const request = convert("curl -u alice:pa:ss https://example.com");
		expect(request.auth.userName).toBe("alice");
		expect(request.auth.password).toBe("pa:ss");
	});

	it("reads a Bearer Authorization header as a bearer token", () => {
		const request = convert(
			'curl -H "Authorization: Bearer abc.def.ghi" https://example.com',
		);
		expect(request.auth.authType).toBe("bearertoken");
		expect(request.auth.password).toBe("abc.def.ghi");
		expect(request.auth.tokenPrefix).toBe("Bearer");
		expect(findHeader(request, "Authorization")).toBeUndefined();
	});

	it("reads a Basic Authorization header and decodes it", () => {
		const encoded = Buffer.from("bob:hunter2").toString("base64");
		const request = convert(
			`curl -H "Authorization: Basic ${encoded}" https://example.com`,
		);
		expect(request.auth.authType).toBe("basic");
		expect(request.auth.userName).toBe("bob");
		expect(request.auth.password).toBe("hunter2");
	});

	it("keeps an invalid Basic header as a regular header", () => {
		const encoded = Buffer.from("nocolon").toString("base64");
		const request = convert(
			`curl -H "Authorization: Basic ${encoded}" https://example.com`,
		);
		expect(request.auth.authType).toBe("noauth");
		expect(findHeader(request, "Authorization")).toBe(`Basic ${encoded}`);
	});

	it("sets a bearer token from --oauth2-bearer", () => {
		const request = convert("curl --oauth2-bearer tok123 https://example.com");
		expect(request.auth.authType).toBe("bearertoken");
		expect(request.auth.password).toBe("tok123");
	});
});

describe("body", () => {
	it("parses JSON data when Content-Type is application/json", () => {
		const request = convert(
			`curl -H "Content-Type: application/json" -d '{"name":"Ada"}' https://example.com`,
		);
		expect(request.body.bodyType).toBe("raw");
		expect(request.body.raw.lang).toBe("json");
		expect(request.body.raw.data).toEqual({ name: "Ada" });
	});

	it("infers JSON and adds a Content-Type header when none is given", () => {
		const request = convert(`curl -d '{"a":1}' https://example.com`);
		expect(request.body.raw.lang).toBe("json");
		expect(request.body.raw.data).toEqual({ a: 1 });
		expect(findHeader(request, "Content-Type")).toBe("application/json");
	});

	it("keeps invalid JSON as text when Content-Type is application/json", () => {
		const request = convert(
			`curl -H "Content-Type: application/json" -d 'not json' https://example.com`,
		);
		expect(request.body.raw.data).toBe("not json");
	});

	it("parses form-urlencoded data into rows with a trailing blank row", () => {
		const request = convert(
			`curl -H "Content-Type: application/x-www-form-urlencoded" -d "grant=code&client=abc" https://example.com`,
		);
		expect(request.body.bodyType).toBe("formurlencoded");
		expect(request.body.urlencoded).toEqual([
			{ isChecked: true, key: "grant", value: "code" },
			{ isChecked: true, key: "client", value: "abc" },
			{ isChecked: false, key: "", value: "" },
		]);
	});

	it("keeps text/plain data as raw text", () => {
		const request = convert(
			`curl -H "Content-Type: text/plain" -d "hello world" https://example.com`,
		);
		expect(request.body.bodyType).toBe("raw");
		expect(request.body.raw.lang).toBe("text");
		expect(request.body.raw.data).toBe("hello world");
	});

	it("detects XML data and sets the xml language", () => {
		const request = convert(
			`curl -H "Content-Type: application/xml" -d "<user><id>1</id></user>" https://example.com`,
		);
		expect(request.body.raw.lang).toBe("xml");
		expect(request.body.raw.data).toBe("<user><id>1</id></user>");
	});

	it("splits -F fields into text and file entries", () => {
		const request = convert(
			`curl -F "title=Report" -F "avatar=@photo.png" https://example.com`,
		);
		expect(request.body.bodyType).toBe("formdata");
		expect(request.body.formdata).toEqual([
			{ isChecked: true, key: "title", value: "Report", type: "Text" },
			{ isChecked: true, key: "avatar", value: "photo.png", type: "File" },
			{ isChecked: false, key: "", value: "" },
		]);
	});

	it("sets a binary body from --data-binary with @ prefix stripped", () => {
		const request = convert(
			"curl --data-binary @payload.bin https://example.com",
		);
		expect(request.body.bodyType).toBe("binary");
		expect(request.body.binary.data).toBe("payload.bin");
	});
});

describe("GET with -G", () => {
	it("moves data into query params and clears the body", () => {
		const request = convert('curl -G https://example.com -d "page=2&size=10"');
		expect(request.params).toEqual(
			expect.arrayContaining([
				{ isChecked: true, key: "page", value: "2" },
				{ isChecked: true, key: "size", value: "10" },
			]),
		);
		expect(request.body.bodyType).toBe("none");
	});
});

describe("trailing rows", () => {
	it("always ends params with a blank row", () => {
		const request = convert("curl https://example.com?x=1");
		expect(request.params.at(-1)).toEqual({
			isChecked: false,
			key: "",
			value: "",
		});
	});

	it("always ends headers with a blank row", () => {
		const request = convert('curl -H "Accept: */*" https://example.com');
		expect(request.headers.at(-1)).toEqual({
			isChecked: false,
			key: "",
			value: "",
		});
	});
});
