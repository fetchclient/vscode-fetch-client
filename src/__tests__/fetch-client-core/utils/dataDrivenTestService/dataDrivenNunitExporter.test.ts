import { describe, expect, it } from "vitest";
import {
	IDataDrivenRowResult,
	IDataDrivenResult,
} from "../../../../fetch-client-core/utils/dataDrivenTestService/dataDriven.types";
import { toDataDrivenNUnit } from "../../../../fetch-client-core/utils/dataDrivenTestService/dataDrivenNunitExporter";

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
		startTime: "2026-01-01T10:00:00Z",
		rows,
		...overrides,
	}) as unknown as IDataDrivenResult;

// Pull the <test-case> block for a given id so assertions stay scoped to one case.
const testCase = (xml: string, id: number) => {
	const start = xml.indexOf(`<test-case id="${id}"`);
	const end = xml.indexOf("</test-case>", start);
	return xml.slice(start, end);
};

// Attribute values from the outer <test-run> tag.
const runTag = (xml: string) =>
	xml.slice(
		xml.indexOf("<test-run"),
		xml.indexOf(">", xml.indexOf("<test-run")),
	);

describe("toDataDrivenNUnit", () => {
	describe("document structure", () => {
		it("starts with an XML declaration and ends with a closed test-run", () => {
			const xml = toDataDrivenNUnit(makeResult(), "Login flow");

			expect(xml.startsWith('<?xml version="1.0" encoding="UTF-8"?>')).toBe(
				true,
			);
			expect(xml.trimEnd().endsWith("</test-run>")).toBe(true);
		});

		it("wraps all test cases in a single test-suite", () => {
			const xml = toDataDrivenNUnit(
				makeResult([makeRow(), makeRow({ rowIndex: 2 })]),
				"t",
			);

			expect(xml.match(/<test-suite /g)).toHaveLength(1);
			expect(xml.match(/<test-case /g)).toHaveLength(2);
		});
	});

	describe("test-run attributes", () => {
		it("uses the test name, row count and start time", () => {
			const xml = toDataDrivenNUnit(
				makeResult([makeRow(), makeRow({ rowIndex: 2 })]),
				"Login flow",
			);
			const tag = runTag(xml);

			expect(tag).toContain('name="Login flow"');
			expect(tag).toContain('testcasecount="2"');
			expect(tag).toContain('total="2"');
			expect(tag).toContain('start-time="2026-01-01T10:00:00Z"');
		});

		it("reports Passed when every row passes", () => {
			const xml = toDataDrivenNUnit(
				makeResult([makeRow(), makeRow({ rowIndex: 2 })]),
				"t",
			);

			expect(runTag(xml)).toContain('result="Passed"');
			expect(runTag(xml)).toContain('passed="2"');
			expect(runTag(xml)).toContain('failed="0"');
		});

		it("reports Failed and counts failures when any row fails", () => {
			const xml = toDataDrivenNUnit(
				makeResult([
					makeRow(),
					makeRow({ rowIndex: 2, testPassed: 1, testTotal: 2 }),
					makeRow({ rowIndex: 3, isError: true }),
				]),
				"t",
			);
			const tag = runTag(xml);

			expect(tag).toContain('result="Failed"');
			expect(tag).toContain('passed="1"');
			expect(tag).toContain('failed="2"');
		});

		it("always reports inconclusive and skipped as 0", () => {
			const xml = toDataDrivenNUnit(makeResult(), "t");

			expect(runTag(xml)).toContain('inconclusive="0"');
			expect(runTag(xml)).toContain('skipped="0"');
		});

		it("sums row durations into seconds with three decimals", () => {
			const xml = toDataDrivenNUnit(
				makeResult([
					makeRow({ duration: 1000 }),
					makeRow({ rowIndex: 2, duration: 234 }),
				]),
				"t",
			);

			expect(runTag(xml)).toContain('duration="1.234"');
		});

		it("escapes the test name", () => {
			const xml = toDataDrivenNUnit(makeResult(), 'Login & "signup"');

			expect(runTag(xml)).toContain('name="Login &amp; &quot;signup&quot;"');
		});
	});

	describe("empty result", () => {
		it("reports zero cases and Passed with no test-case elements", () => {
			const xml = toDataDrivenNUnit(makeResult([]), "t");
			const tag = runTag(xml);

			expect(tag).toContain('testcasecount="0"');
			expect(tag).toContain('result="Passed"');
			expect(tag).toContain('duration="0.000"');
			expect(xml).not.toContain("<test-case ");
		});
	});

	describe("test-suite element", () => {
		it("repeats the test name and counts on the suite", () => {
			const xml = toDataDrivenNUnit(
				makeResult([makeRow(), makeRow({ rowIndex: 2, isError: true })]),
				"Login flow",
			);
			const suite = xml.slice(
				xml.indexOf("<test-suite"),
				xml.indexOf(">", xml.indexOf("<test-suite")),
			);

			expect(suite).toContain('type="TestSuite"');
			expect(suite).toContain('name="Login flow"');
			expect(suite).toContain('fullname="Login flow"');
			expect(suite).toContain('total="2"');
			expect(suite).toContain('passed="1"');
			expect(suite).toContain('failed="1"');
			expect(suite).toContain('result="Failed"');
		});
	});

	describe("test-case attributes", () => {
		it("numbers test cases sequentially from 1", () => {
			const xml = toDataDrivenNUnit(
				makeResult([
					makeRow({ rowIndex: 5 }),
					makeRow({ rowIndex: 9 }),
					makeRow({ rowIndex: 12 }),
				]),
				"t",
			);

			expect(xml).toContain('<test-case id="1"');
			expect(xml).toContain('<test-case id="2"');
			expect(xml).toContain('<test-case id="3"');
		});

		it("builds the name from the row index and request name", () => {
			const xml = toDataDrivenNUnit(
				makeResult([makeRow({ rowIndex: 4, requestName: "Create order" })]),
				"t",
			);

			expect(testCase(xml, 1)).toContain('name="Row 4 - Create order"');
		});

		it("builds the fullname from the uppercased method, url and row index", () => {
			const xml = toDataDrivenNUnit(
				makeResult([
					makeRow({
						rowIndex: 2,
						method: "post",
						url: "https://api.test/orders",
					}),
				]),
				"t",
			);

			expect(testCase(xml, 1)).toContain(
				'fullname="POST https://api.test/orders [row 2]"',
			);
		});

		it("does not throw when method and url are missing", () => {
			const xml = toDataDrivenNUnit(
				makeResult([makeRow({ method: undefined, url: undefined })]),
				"t",
			);

			expect(testCase(xml, 1)).toContain("[row 1]");
		});

		it("sets classname, asserts and duration in seconds", () => {
			const xml = toDataDrivenNUnit(
				makeResult([makeRow({ testTotal: 3, testPassed: 3, duration: 1500 })]),
				"t",
			);
			const tc = testCase(xml, 1);

			expect(tc).toContain('classname="FetchClient.DataDriven"');
			expect(tc).toContain('asserts="3"');
			expect(tc).toContain('duration="1.500"');
		});

		it("escapes the name and fullname", () => {
			const xml = toDataDrivenNUnit(
				makeResult([makeRow({ requestName: "A & B <c>" })]),
				"t",
			);
			const tc = testCase(xml, 1);

			expect(tc).toContain("A &amp; B &lt;c&gt;");
			expect(tc).not.toContain("A & B <c>");
		});
	});

	describe("pass and fail results", () => {
		it("marks a fully passing row as Passed with no failure element", () => {
			const xml = toDataDrivenNUnit(makeResult([makeRow()]), "t");
			const tc = testCase(xml, 1);

			expect(tc).toContain('result="Passed"');
			expect(tc).not.toContain("<failure>");
		});

		it("marks a row with a failing test as Failed", () => {
			const xml = toDataDrivenNUnit(
				makeResult([makeRow({ testPassed: 1, testTotal: 2 })]),
				"t",
			);

			expect(testCase(xml, 1)).toContain('result="Failed"');
		});

		it("marks a row with isError set as Failed even when its tests passed", () => {
			const xml = toDataDrivenNUnit(
				makeResult([makeRow({ isError: true, testPassed: 2, testTotal: 2 })]),
				"t",
			);

			expect(testCase(xml, 1)).toContain('result="Failed"');
		});

		it("uses the row error as the failure message", () => {
			const xml = toDataDrivenNUnit(
				makeResult([makeRow({ isError: true, error: "Timeout after 30s" })]),
				"t",
			);

			expect(testCase(xml, 1)).toContain(
				"<message><![CDATA[Timeout after 30s]]></message>",
			);
		});

		it("reports the number of failed assertions when there is no error text", () => {
			const xml = toDataDrivenNUnit(
				makeResult([makeRow({ testPassed: 1, testTotal: 4 })]),
				"t",
			);

			expect(testCase(xml, 1)).toContain(
				"<message><![CDATA[3/4 assertion(s) failed.]]></message>",
			);
		});

		it("falls back to the status when there are no tests and no error text", () => {
			const xml = toDataDrivenNUnit(
				makeResult([
					makeRow({
						isError: true,
						testTotal: 0,
						testPassed: 0,
						status: 500,
						statusText: "Server Error",
					}),
				]),
				"t",
			);

			expect(testCase(xml, 1)).toContain(
				"<message><![CDATA[Expected status 2xx-3xx, got 500 Server Error]]></message>",
			);
		});
	});

	describe("properties", () => {
		it("writes the row index and the tests passed over total", () => {
			const xml = toDataDrivenNUnit(
				makeResult([makeRow({ rowIndex: 7, testPassed: 1, testTotal: 2 })]),
				"t",
			);
			const tc = testCase(xml, 1);

			expect(tc).toContain('<property name="rowIndex" value="7" />');
			expect(tc).toContain('<property name="testsPassed" value="1/2" />');
		});
	});
});
