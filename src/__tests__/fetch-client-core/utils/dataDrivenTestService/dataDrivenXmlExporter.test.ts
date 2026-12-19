import { describe, expect, it } from "vitest";
import {
	IDataDrivenConfig,
	IDataDrivenRowResult,
	IDataDrivenResult,
} from "../../../../fetch-client-core/utils/dataDrivenTestService/dataDriven.types";
import { toDataDrivenXml } from "../../../../fetch-client-core/utils/dataDrivenTestService/dataDrivenXmlExporter";

const config = {
	fileFormat: "csv",
	stopOnRowFailure: false,
} as unknown as IDataDrivenConfig;

const makeRow = (
	overrides: Partial<IDataDrivenRowResult> = {},
): IDataDrivenRowResult =>
	({
		rowIndex: 1,
		requestName: "Get user",
		method: "get",
		url: "https://api.test/users/1",
		status: 200,
		statusText: "OK",
		duration: 120,
		testTotal: 2,
		testPassed: 2,
		isError: false,
		error: undefined,
		...overrides,
	}) as IDataDrivenRowResult;

const makeResult = (
	rows: IDataDrivenRowResult[] = [makeRow()],
	overrides: Partial<IDataDrivenResult> = {},
): IDataDrivenResult =>
	({
		totalRows: rows.length,
		totalRequests: rows.length,
		passedRequests: rows.filter((r) => !r.isError).length,
		failedRequests: rows.filter((r) => r.isError).length,
		startTime: "2026-01-01 10:00:00",
		endTime: "2026-01-01 10:00:05",
		rows,
		...overrides,
	}) as unknown as IDataDrivenResult;

// Returns the opening <row ...> tag for a given rowIndex so attribute checks stay scoped.
const rowTag = (xml: string, rowIndex: number) => {
	const start = xml.indexOf(`<row rowIndex="${rowIndex}"`);
	return xml.slice(start, xml.indexOf(">", start) + 1);
};

describe("toDataDrivenXml", () => {
	describe("document structure", () => {
		it("starts with an XML declaration and ends with the root close tag", () => {
			const xml = toDataDrivenXml(config, makeResult(), "Login flow");

			expect(xml.startsWith('<?xml version="1.0" encoding="UTF-8"?>')).toBe(
				true,
			);
			expect(xml.trimEnd().endsWith("</dataDrivenReport>")).toBe(true);
		});

		it("sets the report name and config attributes on the root element", () => {
			const xml = toDataDrivenXml(config, makeResult(), "Login flow");

			expect(xml).toContain(
				'<dataDrivenReport name="Login flow" fileFormat="csv" stopOnRowFailure="false">',
			);
		});

		it("renders stopOnRowFailure as true when enabled", () => {
			const xml = toDataDrivenXml(
				{ ...config, stopOnRowFailure: true } as IDataDrivenConfig,
				makeResult(),
				"t",
			);

			expect(xml).toContain('stopOnRowFailure="true"');
		});

		it("coerces a missing stopOnRowFailure to false", () => {
			const xml = toDataDrivenXml(
				{ fileFormat: "json" } as unknown as IDataDrivenConfig,
				makeResult(),
				"t",
			);

			expect(xml).toContain('stopOnRowFailure="false"');
		});
	});

	describe("summary", () => {
		it("writes the totals, timestamps and self-closing summary element", () => {
			const result = makeResult(
				[makeRow(), makeRow({ rowIndex: 2, isError: true })],
				{
					totalRows: 2,
					totalRequests: 5,
					passedRequests: 3,
					failedRequests: 2,
				},
			);
			const xml = toDataDrivenXml(config, result, "t");

			expect(xml).toContain(
				'<summary totalRows="2" totalRequests="5" passedRequests="3" failedRequests="2" startTime="2026-01-01 10:00:00" endTime="2026-01-01 10:00:05" />',
			);
		});
	});

	describe("rows", () => {
		it("writes one row element per result in order", () => {
			const xml = toDataDrivenXml(
				config,
				makeResult([makeRow({ rowIndex: 1 }), makeRow({ rowIndex: 2 })]),
				"t",
			);

			expect(xml.match(/<row /g)).toHaveLength(2);
			expect(xml.indexOf('rowIndex="1"')).toBeLessThan(
				xml.indexOf('rowIndex="2"'),
			);
		});

		it("writes no row elements when there are no results", () => {
			const xml = toDataDrivenXml(config, makeResult([]), "t");

			expect(xml).not.toContain("<row ");
			expect(xml).toContain("</dataDrivenReport>");
		});

		it("writes the row attributes from the result", () => {
			const xml = toDataDrivenXml(
				config,
				makeResult([
					makeRow({
						rowIndex: 4,
						requestName: "Create order",
						method: "post",
						url: "https://api.test/orders",
						status: 201,
						statusText: "Created",
						duration: 345,
						testPassed: 1,
						testTotal: 3,
					}),
				]),
				"t",
			);

			expect(rowTag(xml, 4)).toBe(
				'<row rowIndex="4" requestName="Create order" method="post" url="https://api.test/orders" status="201" statusText="Created" durationMs="345" testsPassed="1" testsTotal="3" result="Failed">',
			);
		});

		it("reports Passed for a row whose tests all pass", () => {
			const xml = toDataDrivenXml(config, makeResult([makeRow()]), "t");

			expect(rowTag(xml, 1)).toContain('result="Passed"');
		});

		it("reports Passed for a row with no tests and no error", () => {
			const xml = toDataDrivenXml(
				config,
				makeResult([makeRow({ testTotal: 0, testPassed: 0 })]),
				"t",
			);

			expect(rowTag(xml, 1)).toContain('result="Passed"');
		});

		it("reports Failed for a row with a failing test", () => {
			const xml = toDataDrivenXml(
				config,
				makeResult([makeRow({ testPassed: 1, testTotal: 2 })]),
				"t",
			);

			expect(rowTag(xml, 1)).toContain('result="Failed"');
		});

		it("reports Failed for a row with isError set even when its tests passed", () => {
			const xml = toDataDrivenXml(
				config,
				makeResult([makeRow({ isError: true, testPassed: 2, testTotal: 2 })]),
				"t",
			);

			expect(rowTag(xml, 1)).toContain('result="Failed"');
		});

		it("writes an empty method and url when they are missing", () => {
			const xml = toDataDrivenXml(
				config,
				makeResult([makeRow({ method: undefined, url: undefined })]),
				"t",
			);

			expect(rowTag(xml, 1)).toContain('method=""');
			expect(rowTag(xml, 1)).toContain('url=""');
		});

		it("writes an empty statusText when it is missing", () => {
			const xml = toDataDrivenXml(
				config,
				makeResult([makeRow({ statusText: undefined as unknown as string })]),
				"t",
			);

			expect(rowTag(xml, 1)).toContain('statusText=""');
		});
	});

	describe("error element", () => {
		it("writes an error child element when the row has an error", () => {
			const xml = toDataDrivenXml(
				config,
				makeResult([makeRow({ isError: true, error: "Timeout" })]),
				"t",
			);

			expect(xml).toContain("<error>Timeout</error>");
		});

		it("omits the error element when the row has no error", () => {
			const xml = toDataDrivenXml(config, makeResult([makeRow()]), "t");

			expect(xml).not.toContain("<error>");
		});

		it("places the error element inside its row", () => {
			const xml = toDataDrivenXml(
				config,
				makeResult([makeRow({ isError: true, error: "Boom" })]),
				"t",
			);
			const rowStart = xml.indexOf("<row ");
			const errorStart = xml.indexOf("<error>");
			const rowEnd = xml.indexOf("</row>");

			expect(errorStart).toBeGreaterThan(rowStart);
			expect(errorStart).toBeLessThan(rowEnd);
		});
	});

	describe("escaping", () => {
		it("escapes the report name", () => {
			const xml = toDataDrivenXml(config, makeResult(), 'Login & "signup"');

			expect(xml).toContain('name="Login &amp; &quot;signup&quot;"');
		});

		it("escapes the request name, url and status text attributes", () => {
			const xml = toDataDrivenXml(
				config,
				makeResult([
					makeRow({
						requestName: "A & B <c>",
						url: "https://x/?a=1&b=2",
						statusText: 'say "ok"',
					}),
				]),
				"t",
			);
			const tag = rowTag(xml, 1);

			expect(tag).toContain('requestName="A &amp; B &lt;c&gt;"');
			expect(tag).toContain('url="https://x/?a=1&amp;b=2"');
			expect(tag).toContain('statusText="say &quot;ok&quot;"');
		});

		it("escapes the error text", () => {
			const xml = toDataDrivenXml(
				config,
				makeResult([makeRow({ isError: true, error: "<script>x</script>" })]),
				"t",
			);

			expect(xml).toContain("<error>&lt;script&gt;x&lt;/script&gt;</error>");
			expect(xml).not.toContain("<script>");
		});

		it("escapes the file format and timestamps", () => {
			const xml = toDataDrivenXml(
				{
					fileFormat: 'c"sv',
					stopOnRowFailure: false,
				} as unknown as IDataDrivenConfig,
				makeResult([], { startTime: "a&b", endTime: "<end>" }),
				"t",
			);

			expect(xml).toContain('fileFormat="c&quot;sv"');
			expect(xml).toContain('startTime="a&amp;b"');
			expect(xml).toContain('endTime="&lt;end&gt;"');
		});
	});

	describe("well-formedness", () => {
		it("does not emit raw ampersands or angle brackets from user data", () => {
			const xml = toDataDrivenXml(
				config,
				makeResult([
					makeRow({ requestName: "x & y", isError: true, error: "a < b" }),
				]),
				"t",
			);

			expect(xml).not.toMatch(/&(?!amp;|lt;|gt;|quot;|apos;|#)/);
			expect(xml).not.toContain("a < b");
		});
	});
});
