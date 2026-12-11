// escape.test.ts
import { describe, it, expect } from "vitest";
import { escapeHtml, escapeXml } from "../../../fetch-client-core/utils/escapeHelpers";

describe("escapeHtml", () => {
	it("escapes all five HTML special characters", () => {
		expect(escapeHtml(`&<>"'`)).toBe("&amp;&lt;&gt;&quot;&#39;");
	});

	it("escapes ampersands before other entities so they are not double-escaped", () => {
		expect(escapeHtml("&lt;")).toBe("&amp;lt;");
	});

	it("escapes script tags", () => {
		expect(escapeHtml("<script>alert(1)</script>")).toBe(
			"&lt;script&gt;alert(1)&lt;/script&gt;",
		);
	});

	it("escapes attribute-breaking quotes", () => {
		expect(escapeHtml(`" onmouseover="x`)).toBe(
			"&quot; onmouseover=&quot;x",
		);
	});

	it("leaves plain text unchanged", () => {
		expect(escapeHtml("Hello world 123")).toBe("Hello world 123");
	});

	it("returns an empty string for an empty input", () => {
		expect(escapeHtml("")).toBe("");
	});

	it("returns an empty string for null and undefined", () => {
		expect(escapeHtml(null)).toBe("");
		expect(escapeHtml(undefined)).toBe("");
	});

	it("converts numbers to strings before escaping", () => {
		expect(escapeHtml(42)).toBe("42");
		expect(escapeHtml(0)).toBe("0");
	});

	it("handles repeated special characters", () => {
		expect(escapeHtml("<<>>")).toBe("&lt;&lt;&gt;&gt;");
	});
});

describe("escapeXml", () => {
	it("escapes all five XML special characters", () => {
		expect(escapeXml(`&<>"'`)).toBe("&amp;&lt;&gt;&quot;&apos;");
	});

	it("uses &apos; rather than &#39; for single quotes", () => {
		expect(escapeXml("'")).toBe("&apos;");
		expect(escapeXml("'")).not.toBe("&#39;");
	});

	it("escapes ampersands before other entities so they are not double-escaped", () => {
		expect(escapeXml("&quot;")).toBe("&amp;quot;");
	});

	it("escapes a tag-like payload", () => {
		expect(escapeXml("<user name='a'>&</user>")).toBe(
			"&lt;user name=&apos;a&apos;&gt;&amp;&lt;/user&gt;",
		);
	});

	it("leaves plain text unchanged", () => {
		expect(escapeXml("Hello world 123")).toBe("Hello world 123");
	});

	it("returns an empty string for an empty input", () => {
		expect(escapeXml("")).toBe("");
	});

	it("returns an empty string for null and undefined", () => {
		expect(escapeXml(null)).toBe("");
		expect(escapeXml(undefined)).toBe("");
	});

	it("converts numbers to strings before escaping", () => {
		expect(escapeXml(3.14)).toBe("3.14");
	});
});

describe("escapeHtml vs escapeXml", () => {
	it("differs only in how single quotes are encoded", () => {
		const input = `it's & <ok>`;
		expect(escapeHtml(input)).toBe("it&#39;s &amp; &lt;ok&gt;");
		expect(escapeXml(input)).toBe("it&apos;s &amp; &lt;ok&gt;");
	});
});
