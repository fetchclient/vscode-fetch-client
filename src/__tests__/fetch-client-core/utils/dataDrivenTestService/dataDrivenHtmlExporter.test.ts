import { beforeEach, describe, expect, it } from "vitest";
import type {
	IDataDrivenConfig,
	IDataDrivenResult,
	IDataDrivenRowResult,
} from "../../../../fetch-client-core/utils/dataDrivenTestService/dataDriven.types";
import { toDataDrivenHtml } from "../../../../fetch-client-core/utils/dataDrivenTestService/dataDrivenHtmlExporter";

const config = {
	dataFile: "data.csv",
	fileFormat: "csv",
	separator: ",",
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
		rows,
		...overrides,
	}) as unknown as IDataDrivenResult;

// Pull out the <tbody> contents so row assertions don't match the header or CSS.
const tbody = (html: string) =>
	html.slice(html.indexOf("<tbody>"), html.indexOf("</tbody>"));

describe("toDataDrivenHtml", () => {
	beforeEach(() => {
		// no shared state, but kept for consistency with the other suites
	});

	describe("document structure", () => {
		it("returns a complete HTML document", () => {
			const html = toDataDrivenHtml(config, makeResult(), "Login flow");

			expect(html.startsWith("<!DOCTYPE html>")).toBe(true);
			expect(html).toContain('<html lang="en">');
			expect(html).toContain('<meta charset="UTF-8" />');
			expect(html).toContain("</html>");
		});

		it("sets the page title and report heading", () => {
			const html = toDataDrivenHtml(config, makeResult(), "Login flow");

			expect(html).toContain("<title>Fetch Client Data-Driven Report</title>");
			expect(html).toContain("<h1>Fetch Client Data-Driven Report</h1>");
		});
	});

	describe("subtitle", () => {
		it("shows the test name and file format", () => {
			const html = toDataDrivenHtml(config, makeResult(), "Login flow");

			expect(html).toContain("Login flow - format: csv");
		});

		it("appends stop-on-failure only when stopOnRowFailure is true", () => {
			const off = toDataDrivenHtml(config, makeResult(), "t");
			const on = toDataDrivenHtml(
				{ ...config, stopOnRowFailure: true } as IDataDrivenConfig,
				makeResult(),
				"t",
			);

			expect(off).not.toContain("stop-on-failure");
			expect(on).toContain("format: csv, stop-on-failure");
		});

		it("escapes the test name", () => {
			const html = toDataDrivenHtml(
				config,
				makeResult(),
				"<script>alert(1)</script>",
			);

			expect(html).not.toContain("<script>alert(1)</script>");
			expect(html).toContain("&lt;script&gt;");
		});
	});

	describe("summary stats", () => {
		it("renders totals, requests, passed and failed counts", () => {
			const result = makeResult(
				[makeRow(), makeRow({ rowIndex: 2, isError: true })],
				{
					totalRows: 2,
					totalRequests: 5,
					passedRequests: 3,
					failedRequests: 2,
				},
			);
			const html = toDataDrivenHtml(config, result, "t");

			expect(html).toContain(
				'<div class="value">2</div><div class="label">Rows</div>',
			);
			expect(html).toContain(
				'<div class="value">5</div><div class="label">Requests</div>',
			);
			expect(html).toContain(
				'<div class="value">3</div><div class="label">Passed</div>',
			);
			expect(html).toContain(
				'<div class="value">2</div><div class="label">Failed</div>',
			);
		});
	});

	describe("rows", () => {
		it("renders a placeholder row when there are no results", () => {
			const html = toDataDrivenHtml(config, makeResult([]), "t");

			expect(tbody(html)).toContain(
				'<tr><td colspan="8" class="muted">No rows</td></tr>',
			);
		});

		it("renders the row index, request name and duration", () => {
			const html = toDataDrivenHtml(
				config,
				makeResult([
					makeRow({ rowIndex: 7, requestName: "Create order", duration: 345 }),
				]),
				"t",
			);
			const body = tbody(html);

			expect(body).toContain("<td>7</td>");
			expect(body).toContain("<td>Create order</td>");
			expect(body).toContain("<td>345 ms</td>");
		});

		it("uppercases the method and adds a lowercase modifier class", () => {
			const html = toDataDrivenHtml(
				config,
				makeResult([makeRow({ method: "post" })]),
				"t",
			);

			expect(tbody(html)).toContain(
				'<span class="method method-post">POST</span>',
			);
		});

		it("renders an empty method badge when method is missing", () => {
			const html = toDataDrivenHtml(
				config,
				makeResult([makeRow({ method: undefined })]),
				"t",
			);

			expect(tbody(html)).toContain('<span class="method method-"></span>');
		});

		it("shows status code and status text", () => {
			const html = toDataDrivenHtml(
				config,
				makeResult([makeRow({ status: 404, statusText: "Not Found" })]),
				"t",
			);

			expect(tbody(html)).toContain("<td>404 Not Found</td>");
		});

		it("shows ERR in place of a status of 0", () => {
			const html = toDataDrivenHtml(
				config,
				makeResult([makeRow({ status: 0, statusText: "" })]),
				"t",
			);

			expect(tbody(html)).toContain("<td>ERR </td>");
		});

		it("shows passed/total tests when there are tests", () => {
			const html = toDataDrivenHtml(
				config,
				makeResult([makeRow({ testPassed: 1, testTotal: 3 })]),
				"t",
			);

			expect(tbody(html)).toContain("<td>1/3</td>");
		});

		it("shows a dash when there are no tests", () => {
			const html = toDataDrivenHtml(
				config,
				makeResult([makeRow({ testPassed: 0, testTotal: 0 })]),
				"t",
			);

			expect(tbody(html)).toContain("<td>-</td>");
		});
	});

	describe("pass / fail state", () => {
		it("marks a row with all tests passing as Pass with no error class", () => {
			const html = toDataDrivenHtml(config, makeResult([makeRow()]), "t");
			const body = tbody(html);

			expect(body).toContain('<tr class="">');
			expect(body).toContain('<span class="badge badge-pass">Pass</span>');
		});

		it("marks a row with some failing tests as Fail with the error row class", () => {
			const html = toDataDrivenHtml(
				config,
				makeResult([makeRow({ testPassed: 1, testTotal: 2 })]),
				"t",
			);
			const body = tbody(html);

			expect(body).toContain('<tr class="row-error">');
			expect(body).toContain('<span class="badge badge-fail">Fail</span>');
		});

		it("marks a row with isError set as Fail even if its tests passed", () => {
			const html = toDataDrivenHtml(
				config,
				makeResult([makeRow({ isError: true, testPassed: 2, testTotal: 2 })]),
				"t",
			);

			expect(tbody(html)).toContain('<tr class="row-error">');
			expect(tbody(html)).toContain('badge-fail">Fail');
		});

		it("marks a row with no tests and no error as Pass", () => {
			const html = toDataDrivenHtml(
				config,
				makeResult([makeRow({ testTotal: 0, testPassed: 0 })]),
				"t",
			);

			expect(tbody(html)).toContain('badge-pass">Pass');
		});
	});

	describe("error cell", () => {
		it("renders the error text", () => {
			const html = toDataDrivenHtml(
				config,
				makeResult([makeRow({ isError: true, error: "Timeout" })]),
				"t",
			);

			expect(tbody(html)).toContain('<td class="error">Timeout</td>');
		});

		it("renders an empty error cell when there is no error", () => {
			const html = toDataDrivenHtml(config, makeResult([makeRow()]), "t");

			expect(tbody(html)).toContain('<td class="error"></td>');
		});

		it("escapes error text", () => {
			const html = toDataDrivenHtml(
				config,
				makeResult([
					makeRow({ isError: true, error: '<img src=x onerror="a()">' }),
				]),
				"t",
			);

			expect(html).not.toContain('<img src=x onerror="a()">');
			expect(tbody(html)).toContain("&lt;img");
		});
	});

	describe("escaping", () => {
		it("escapes the request name", () => {
			const html = toDataDrivenHtml(
				config,
				makeResult([makeRow({ requestName: "<b>bold</b>" })]),
				"t",
			);

			expect(tbody(html)).not.toContain("<b>bold</b>");
			expect(tbody(html)).toContain("&lt;b&gt;bold&lt;/b&gt;");
		});

		it("escapes the status text", () => {
			const html = toDataDrivenHtml(
				config,
				makeResult([makeRow({ statusText: "<i>x</i>" })]),
				"t",
			);

			expect(tbody(html)).not.toContain("<i>x</i>");
		});

		it("escapes the method in both the class name and the label", () => {
			const html = toDataDrivenHtml(
				config,
				makeResult([makeRow({ method: 'g"e<t' })]),
				"t",
			);

			expect(tbody(html)).not.toContain('g"e<t');
		});
	});
});
