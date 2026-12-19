import { describe, it, expect, vi, beforeEach } from "vitest";
import { printPerfSummary } from "../../../../fetch-client-cli/utils/display";
import { writeReportFile } from "../../../../fetch-client-cli/utils/export/report";
import { writeConsoleLog } from "../../../../fetch-client-cli/utils/logger";
import { finalizePerfTest } from "../../../../fetch-client-cli/utils/performance/perfReporter";
import { ExportFormat } from "../../../../fetch-client-core/consts/export.consts";
import { IPerfConfig, IPerfResultPoint, IPerfMetrics, IPerfEndpointMetrics } from "../../../../fetch-client-core/types/perfTest.types";
import { computeMetrics, computeEndpointBreakdown, exportPerfCSV, exportPerfHtml, exportPerfXml, exportPerfJson } from "../../../../fetch-client-core/utils/performanceTestService/perfHelper";

vi.mock(
	"../../../../fetch-client-core/utils/performanceTestService/perfHelper",
	() => ({
		computeMetrics: vi.fn(),
		computeEndpointBreakdown: vi.fn(),
		exportPerfJson: vi.fn(),
		exportPerfCSV: vi.fn(),
		exportPerfHtml: vi.fn(),
		exportPerfXml: vi.fn(),
	}),
);
vi.mock("../../../../fetch-client-cli/utils/display", () => ({
	printPerfSummary: vi.fn(),
}));
vi.mock("../../../../fetch-client-cli/utils/logger", () => ({
	writeConsoleLog: vi.fn(),
}));
vi.mock("../../../../fetch-client-cli/utils/export/report", () => ({
	writeReportFile: vi.fn(),
}));

const TEST_NAME = "Checkout load";
const ELAPSED = 42;
const config = { scope: "perf", loadModel: "fixed" } as unknown as IPerfConfig;
const results = [{ name: "GET /cart" }] as unknown as IPerfResultPoint[];
const metrics = { totalRequests: 1 } as unknown as IPerfMetrics;
const breakdown = [{ name: "GET /cart" }] as unknown as IPerfEndpointMetrics[];

describe("finalizePerfTest", () => {
	beforeEach(() => {
		vi.clearAllMocks();
		vi.mocked(computeMetrics).mockReturnValue(metrics);
		vi.mocked(computeEndpointBreakdown).mockReturnValue(breakdown);
		vi.mocked(exportPerfCSV).mockReturnValue("csv-content");
		vi.mocked(exportPerfHtml).mockReturnValue("html-content");
		vi.mocked(exportPerfXml).mockReturnValue("xml-content");
		vi.mocked(exportPerfJson).mockReturnValue({ report: true } as never);
		vi.mocked(writeReportFile).mockResolvedValue("/out/report.file");
	});

	describe("metrics and summary", () => {
		it("computes metrics and breakdown from the results and elapsed time", async () => {
			await finalizePerfTest(
				TEST_NAME,
				config,
				results,
				ELAPSED,
				"Completed",
				{},
			);

			expect(computeMetrics).toHaveBeenCalledWith(results, ELAPSED);
			expect(computeEndpointBreakdown).toHaveBeenCalledWith(results, ELAPSED);
		});

		it("prints the summary with the status, even when no export is requested", async () => {
			await finalizePerfTest(
				TEST_NAME,
				config,
				results,
				ELAPSED,
				"Cancelled",
				{},
			);

			expect(printPerfSummary).toHaveBeenCalledWith(
				metrics,
				breakdown,
				"Cancelled",
			);
		});
	});

	describe("no export requested", () => {
		it("does not write a report when exportFormat is missing", async () => {
			await finalizePerfTest(
				TEST_NAME,
				config,
				results,
				ELAPSED,
				"Completed",
				{},
			);

			expect(writeReportFile).not.toHaveBeenCalled();
			expect(writeConsoleLog).not.toHaveBeenCalled();
		});
	});

	describe("empty results", () => {
		it("logs that there is nothing to export and writes no file", async () => {
			await finalizePerfTest(TEST_NAME, config, [], ELAPSED, "Completed", {
				exportFormat: "json",
			});

			expect(writeConsoleLog).toHaveBeenCalledWith(
				"Nothing to export - no requests were run.",
			);
			expect(writeReportFile).not.toHaveBeenCalled();
		});

		it("still prints the summary when results are empty", async () => {
			await finalizePerfTest(TEST_NAME, config, [], ELAPSED, "Completed", {
				exportFormat: "csv",
			});

			expect(printPerfSummary).toHaveBeenCalled();
		});
	});

	describe("building export content", () => {
		it("uses the CSV exporter for csv", async () => {
			await finalizePerfTest(TEST_NAME, config, results, ELAPSED, "Completed", {
				exportFormat: "csv",
			});

			expect(exportPerfCSV).toHaveBeenCalledWith(metrics, breakdown, TEST_NAME);
			expect(writeReportFile).toHaveBeenCalledWith(
				"csv-content",
				"csv",
				expect.anything(),
				undefined,
			);
		});

		it("uses the HTML exporter for html", async () => {
			await finalizePerfTest(TEST_NAME, config, results, ELAPSED, "Completed", {
				exportFormat: "html",
			});

			expect(exportPerfHtml).toHaveBeenCalledWith(
				config,
				results,
				metrics,
				breakdown,
				TEST_NAME,
			);
			expect(writeReportFile).toHaveBeenCalledWith(
				"html-content",
				"html",
				expect.anything(),
				undefined,
			);
		});

		it("uses the XML exporter for xml", async () => {
			await finalizePerfTest(TEST_NAME, config, results, ELAPSED, "Completed", {
				exportFormat: "xml",
			});

			expect(exportPerfXml).toHaveBeenCalledWith(
				config,
				results,
				metrics,
				breakdown,
				TEST_NAME,
			);
			expect(writeReportFile).toHaveBeenCalledWith(
				"xml-content",
				"xml",
				expect.anything(),
				undefined,
			);
		});

		it("serializes the JSON export with two-space indentation", async () => {
			await finalizePerfTest(TEST_NAME, config, results, ELAPSED, "Completed", {
				exportFormat: "json",
			});

			expect(exportPerfJson).toHaveBeenCalledWith(
				config,
				results,
				metrics,
				breakdown,
				TEST_NAME,
			);
			expect(writeReportFile).toHaveBeenCalledWith(
				JSON.stringify({ report: true }, null, 2),
				"json",
				expect.anything(),
				undefined,
			);
		});

		it("throws for an unsupported format and writes no file", async () => {
			await expect(
				finalizePerfTest(TEST_NAME, config, results, ELAPSED, "Completed", {
					exportFormat: "pdf" as ExportFormat,
				}),
			).rejects.toThrow("Unsupported perf export format: pdf");

			expect(writeReportFile).not.toHaveBeenCalled();
		});
	});

	describe("writing the report", () => {
		it("passes the perf scope, test name and format to writeReportFile", async () => {
			await finalizePerfTest(TEST_NAME, config, results, ELAPSED, "Completed", {
				exportFormat: "csv",
			});

			expect(writeReportFile).toHaveBeenCalledWith(
				expect.any(String),
				"csv",
				{ scope: "perf", name: TEST_NAME, format: "csv" },
				undefined,
			);
		});

		it("forwards a custom export path", async () => {
			await finalizePerfTest(TEST_NAME, config, results, ELAPSED, "Completed", {
				exportFormat: "csv",
				exportPath: "/custom/dir",
			});

			expect(writeReportFile).toHaveBeenCalledWith(
				expect.any(String),
				"csv",
				expect.anything(),
				"/custom/dir",
			);
		});

		it("logs the path of the exported file", async () => {
			await finalizePerfTest(TEST_NAME, config, results, ELAPSED, "Completed", {
				exportFormat: "csv",
			});

			expect(writeConsoleLog).toHaveBeenCalledWith(
				"Report exported to: /out/report.file",
			);
		});

		it("propagates errors from writeReportFile", async () => {
			vi.mocked(writeReportFile).mockRejectedValue(new Error("disk full"));

			await expect(
				finalizePerfTest(TEST_NAME, config, results, ELAPSED, "Completed", {
					exportFormat: "csv",
				}),
			).rejects.toThrow("disk full");
		});
	});
});
