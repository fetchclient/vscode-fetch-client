import { beforeEach, describe, expect, it, vi } from "vitest";
import { formatDate } from "../../../../fetch-client-core/helpers/dateTime.helper";
import { toDataDrivenHtml } from "../../../../fetch-client-core/utils/dataDrivenTestService/dataDrivenHtmlExporter";
import { toDataDrivenNUnit } from "../../../../fetch-client-core/utils/dataDrivenTestService/dataDrivenNunitExporter";
import { toDataDrivenXml } from "../../../../fetch-client-core/utils/dataDrivenTestService/dataDrivenXmlExporter";
import {
	IDataDrivenConfig,
	IDataDrivenResult,
} from "../../../../fetch-client-core/utils/dataDrivenTestService/dataDriven.types";
import {
	exportDataDrivenJson,
	exportDataDrivenCSV,
	exportDataDrivenHtml,
	exportDataDrivenXml,
	exportDataDrivenNUnit,
	exportDataDrivenTemplate,
} from "../../../../fetch-client-core/utils/dataDrivenTestService/dataDrivenExport";

vi.mock("../../../../fetch-client-core/helpers/dateTime.helper", () => ({
	formatDate: vi.fn(() => "2026-01-01 10:00:00"),
}));

vi.mock("../../../../fetch-client-core/utils/dataDrivenTestService/dataDrivenHtmlExporter", () => ({
	toDataDrivenHtml: vi.fn(() => "<html>mock</html>"),
}));

vi.mock("../../../../fetch-client-core/utils/dataDrivenTestService/dataDrivenNunitExporter", () => ({
	toDataDrivenNUnit: vi.fn(() => "<nunit>mock</nunit>"),
}));

vi.mock("../../../../fetch-client-core/utils/dataDrivenTestService/dataDrivenXmlExporter", () => ({
	toDataDrivenXml: vi.fn(() => "<xml>mock</xml>"),
}));

const config = {
	dataFile: "data.csv",
	separator: ",",
} as unknown as IDataDrivenConfig;

const makeRow = (overrides: Record<string, unknown> = {}) => ({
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
	fullResponse: { body: "big payload" },
	...overrides,
});

const makeResult = (
	rows: ReturnType<typeof makeRow>[] = [makeRow()],
): IDataDrivenResult =>
	({
		totalRows: rows.length,
		totalRequests: rows.length,
		passedRequests: rows.filter((r) => !r.isError).length,
		failedRequests: rows.filter((r) => r.isError).length,
		rows,
	}) as unknown as IDataDrivenResult;

describe("exportDataDrivenJson", () => {
	beforeEach(() => {
		vi.clearAllMocks();
	});

	it("returns pretty-printed JSON with app metadata and the test name", () => {
		const out = exportDataDrivenJson(makeResult(), config, "Login flow");
		const parsed = JSON.parse(out);

		expect(out).toContain("\n  ");
		expect(parsed.app).toBe("Fetch Client");
		expect(parsed.testType).toBe("Data-Driven Test");
		expect(parsed.testName).toBe("Login flow");
		expect(parsed.exportedDate).toBe("2026-01-01 10:00:00");
		expect(formatDate).toHaveBeenCalled();
	});

	it("includes the config and the summary counts", () => {
		const result = makeResult([
			makeRow(),
			makeRow({ rowIndex: 2, isError: true }),
		]);
		const parsed = JSON.parse(exportDataDrivenJson(result, config, "t"));

		expect(parsed.config).toEqual(config);
		expect(parsed.summary).toEqual({
			totalRows: 2,
			totalRequests: 2,
			passedRequests: 1,
			failedRequests: 1,
		});
	});

	it("strips fullResponse from every result row", () => {
		const parsed = JSON.parse(exportDataDrivenJson(makeResult(), config, "t"));

		expect(parsed.results).toHaveLength(1);
		expect(parsed.results[0]).not.toHaveProperty("fullResponse");
		expect(parsed.results[0].url).toBe("https://api.test/users/1");
	});

	it("does not mutate the source result rows", () => {
		const result = makeResult();
		exportDataDrivenJson(result, config, "t");

		expect(result.rows[0]).toHaveProperty("fullResponse");
	});
});

describe("exportDataDrivenCSV", () => {
	it("writes the header row first", () => {
		const lines = exportDataDrivenCSV(makeResult()).split("\n");

		expect(lines[0]).toBe(
			"Row,Request Name,Method,URL,Status,Status Text,Duration (ms),Tests (passed/total),Pass,Error",
		);
	});

	it("uppercases the method and formats tests as passed/total", () => {
		const line = exportDataDrivenCSV(makeResult()).split("\n")[1];

		expect(line).toBe(
			`1,"Get user",GET,"https://api.test/users/1",200,OK,120,2/2,PASS,`,
		);
	});

	it("escapes double quotes in quoted fields by doubling them", () => {
		const result = makeResult([
			makeRow({ requestName: 'say "hi"', url: 'https://x/?q="a"' }),
		]);
		const line = exportDataDrivenCSV(result).split("\n")[1];

		expect(line).toContain('"say ""hi"""');
		expect(line).toContain('"https://x/?q=""a"""');
	});

	it("labels a row FAIL when isError is set", () => {
		const result = makeResult([
			makeRow({ isError: true, testPassed: 2, testTotal: 2 }),
		]);
		const cols = exportDataDrivenCSV(result).split("\n")[1].split(",");

		expect(cols[8]).toBe("FAIL");
	});

	it("labels a row FAIL when some tests did not pass", () => {
		const result = makeResult([makeRow({ testPassed: 1, testTotal: 2 })]);
		const line = exportDataDrivenCSV(result).split("\n")[1];

		expect(line).toContain(",1/2,FAIL,");
	});

	it("labels a row PASS when there are no tests", () => {
		const result = makeResult([makeRow({ testTotal: 0, testPassed: 0 })]);
		const line = exportDataDrivenCSV(result).split("\n")[1];

		expect(line).toContain(",-,PASS,");
	});

	it("writes the error text with quotes escaped", () => {
		const result = makeResult([
			makeRow({ isError: true, error: 'Timeout: "slow"' }),
		]);
		const line = exportDataDrivenCSV(result).split("\n")[1];

		expect(line.endsWith(',"Timeout: ""slow"""')).toBe(true);
	});

	it("handles missing requestName, method, and url without throwing", () => {
		const result = makeResult([
			makeRow({ requestName: undefined, method: undefined, url: undefined }),
		]);
		const line = exportDataDrivenCSV(result).split("\n")[1];

		expect(line.startsWith('1,"",,"",')).toBe(true);
	});

	it("emits one line per row plus the header", () => {
		const result = makeResult([makeRow(), makeRow({ rowIndex: 2 })]);

		expect(exportDataDrivenCSV(result).split("\n")).toHaveLength(3);
	});
});

describe("exportDataDrivenHtml / Xml / NUnit", () => {
	beforeEach(() => {
		vi.clearAllMocks();
	});

	it("delegates HTML export to toDataDrivenHtml with the same arguments", () => {
		const result = makeResult();
		const out = exportDataDrivenHtml(result, config, "t");

		expect(toDataDrivenHtml).toHaveBeenCalledWith(config, result, "t");
		expect(out).toBe("<html>mock</html>");
	});

	it("delegates XML export to toDataDrivenXml with the same arguments", () => {
		const result = makeResult();
		const out = exportDataDrivenXml(result, config, "t");

		expect(toDataDrivenXml).toHaveBeenCalledWith(config, result, "t");
		expect(out).toBe("<xml>mock</xml>");
	});

	it("delegates NUnit export to toDataDrivenNUnit without config", () => {
		const result = makeResult();
		const out = exportDataDrivenNUnit(result, "t");

		expect(toDataDrivenNUnit).toHaveBeenCalledWith(result, "t");
		expect(out).toBe("<nunit>mock</nunit>");
	});
});

describe("exportDataDrivenTemplate", () => {
	it("returns a JSON array with one sample object of empty strings", () => {
		const out = exportDataDrivenTemplate(["id", "name"], "json", ",");

		expect(JSON.parse(out)).toEqual([{ id: "", name: "" }]);
	});

	it("returns a header line and an empty sample line for CSV", () => {
		const out = exportDataDrivenTemplate(["id", "name"], "csv", ",");

		expect(out).toBe("id,name\n,");
	});

	it("uses the given separator for delimited formats", () => {
		const out = exportDataDrivenTemplate(["id", "name", "role"], "csv", ";");

		expect(out).toBe("id;name;role\n;;");
	});

	it("returns a header and sample row with a single column", () => {
		const out = exportDataDrivenTemplate(["id"], "csv", ",");

		expect(out).toBe("id\n");
	});
});
