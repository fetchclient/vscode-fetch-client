import { beforeEach, describe, expect, it, vi } from "vitest";
import { formatDate } from "../../../../fetch-client-core/helpers/dateTime.helper";
import {
	computeMetrics,
	computeEndpointBreakdown,
	exportPerfJson,
	exportPerfCSV,
	exportPerfHtml,
	exportPerfXml,
} from "../../../../fetch-client-core/utils/performanceTestService/perfHelper";
import { toPerfHtml } from "../../../../fetch-client-core/utils/performanceTestService/perfHtmlExporter";
import { toPerfXml } from "../../../../fetch-client-core/utils/performanceTestService/perfXmlExporter";

import type {
	IPerfConfig,
	IPerfEndpointMetrics,
	IPerfMetrics,
	IPerfResultPoint,
} from "../../../../fetch-client-core/types/perfTest.types";

vi.mock("../../../../fetch-client-core/helpers/dateTime.helper", () => ({
	formatDate: vi.fn(),
}));

vi.mock(
	"../../../../fetch-client-core/utils/performanceTestService/perfHtmlExporter",
	() => ({
		toPerfHtml: vi.fn(),
	}),
);

vi.mock(
	"../../../../fetch-client-core/utils/performanceTestService/perfXmlExporter",
	() => ({
		toPerfXml: vi.fn(),
	}),
);

const createResult = (
	overrides: Partial<IPerfResultPoint> = {},
): IPerfResultPoint =>
	({
		requestId: "request-1",
		requestName: "Get Users",
		url: "https://api.example.com/users",
		method: "GET",
		duration: 100,
		status: 200,
		isError: false,
		...overrides,
	}) as IPerfResultPoint;

const createMetrics = (
	overrides: Partial<IPerfMetrics> = {},
): IPerfMetrics => ({
	total: 2,
	success: 2,
	failed: 0,
	errorRate: 0,
	avg: 100,
	min: 80,
	max: 120,
	p50: 80,
	p90: 120,
	p95: 120,
	p99: 120,
	rps: 2,
	elapsedSec: 1,
	...overrides,
});

const createEndpointMetrics = (
	overrides: Partial<IPerfEndpointMetrics> = {},
): IPerfEndpointMetrics => ({
	...createMetrics(),
	requestId: "request-1",
	requestName: "Get Users",
	url: "https://api.example.com/users",
	method: "GET",
	...overrides,
});

describe("computeMetrics", () => {
	it("should calculate metrics for successful results", () => {
		const results = [
			createResult({ duration: 100 }),
			createResult({ duration: 200 }),
			createResult({ duration: 300 }),
		];

		const result = computeMetrics(results, 2);

		expect(result).toEqual({
			total: 3,
			success: 3,
			failed: 0,
			errorRate: 0,
			avg: 200,
			min: 100,
			max: 300,
			p50: 200,
			p90: 300,
			p95: 300,
			p99: 300,
			rps: 1.5,
			elapsedSec: 2,
		});
	});

	it("should count results with isError as failed", () => {
		const results = [
			createResult({ status: 200 }),
			createResult({ status: 200, isError: true }),
		];

		const result = computeMetrics(results, 1);

		expect(result.success).toBe(1);
		expect(result.failed).toBe(1);
		expect(result.errorRate).toBe(50);
	});

	it("should count HTTP status codes >= 400 as failed", () => {
		const results = [
			createResult({ status: 200 }),
			createResult({ status: 400 }),
			createResult({ status: 500 }),
		];

		const result = computeMetrics(results, 1);

		expect(result.success).toBe(1);
		expect(result.failed).toBe(2);
		expect(result.errorRate).toBeCloseTo(66.6667, 3);
	});

	it("should count status zero as failed", () => {
		const result = computeMetrics(
			[createResult({ status: 200 }), createResult({ status: 0 })],
			1,
		);

		expect(result.failed).toBe(1);
		expect(result.success).toBe(1);
	});

	it("should calculate average, minimum and maximum durations", () => {
		const result = computeMetrics(
			[
				createResult({ duration: 300 }),
				createResult({ duration: 100 }),
				createResult({ duration: 200 }),
			],
			1,
		);

		expect(result.avg).toBe(200);
		expect(result.min).toBe(100);
		expect(result.max).toBe(300);
	});

	it("should calculate percentiles using sorted durations", () => {
		const result = computeMetrics(
			Array.from({ length: 100 }, (_, i) => createResult({ duration: i + 1 })),
			10,
		);

		expect(result.p50).toBe(50);
		expect(result.p90).toBe(90);
		expect(result.p95).toBe(95);
		expect(result.p99).toBe(99);
	});

	it("should calculate requests per second", () => {
		const result = computeMetrics(
			[createResult(), createResult(), createResult(), createResult()],
			2,
		);

		expect(result.rps).toBe(2);
	});

	it("should return zero RPS when elapsed time is zero", () => {
		const result = computeMetrics([createResult(), createResult()], 0);

		expect(result.rps).toBe(0);
	});

	it("should return zero metrics for empty results", () => {
		expect(computeMetrics([], 10)).toEqual({
			total: 0,
			success: 0,
			failed: 0,
			errorRate: 0,
			avg: 0,
			min: 0,
			max: 0,
			p50: 0,
			p90: 0,
			p95: 0,
			p99: 0,
			rps: 0,
			elapsedSec: 10,
		});
	});

	it("should return zero error rate when there are no results", () => {
		const result = computeMetrics([], 1);

		expect(result.errorRate).toBe(0);
	});

	it("should handle all failed results", () => {
		const result = computeMetrics(
			[createResult({ status: 500 }), createResult({ status: 404 })],
			1,
		);

		expect(result.success).toBe(0);
		expect(result.failed).toBe(2);
		expect(result.errorRate).toBe(100);
	});
});

describe("computeEndpointBreakdown", () => {
	it("should group results by request ID", () => {
		const results = [
			createResult({ requestId: "request-1", duration: 100 }),
			createResult({ requestId: "request-2", duration: 200 }),
			createResult({ requestId: "request-1", duration: 300 }),
		];

		const result = computeEndpointBreakdown(results, 2);

		expect(result).toHaveLength(2);
		expect(result.map((item) => item.requestId)).toEqual([
			"request-1",
			"request-2",
		]);
	});

	it("should calculate metrics independently for each endpoint", () => {
		const results = [
			createResult({ requestId: "request-1", duration: 100 }),
			createResult({ requestId: "request-1", duration: 300 }),
			createResult({ requestId: "request-2", duration: 500 }),
		];

		const result = computeEndpointBreakdown(results, 2);

		const first = result.find((item) => item.requestId === "request-1");
		const second = result.find((item) => item.requestId === "request-2");

		expect(first?.total).toBe(2);
		expect(first?.avg).toBe(200);
		expect(second?.total).toBe(1);
		expect(second?.avg).toBe(500);
	});

	it("should use endpoint metadata from the first result", () => {
		const results = [
			createResult({
				requestId: "request-1",
				requestName: "Create User",
				url: "https://api.example.com/users",
				method: "POST",
			}),
			createResult({
				requestId: "request-1",
				requestName: "Different Name",
			}),
		];

		const result = computeEndpointBreakdown(results, 1);

		expect(result[0]).toMatchObject({
			requestId: "request-1",
			requestName: "Create User",
			url: "https://api.example.com/users",
			method: "POST",
		});
	});

	it("should sort endpoints alphabetically by request name", () => {
		const results = [
			createResult({ requestId: "1", requestName: "Zebra" }),
			createResult({ requestId: "2", requestName: "Apple" }),
			createResult({ requestId: "3", requestName: "Mango" }),
		];

		const result = computeEndpointBreakdown(results, 1);

		expect(result.map((item) => item.requestName)).toEqual([
			"Apple",
			"Mango",
			"Zebra",
		]);
	});

	it("should return an empty array when results are empty", () => {
		expect(computeEndpointBreakdown([], 1)).toEqual([]);
	});

	it("should calculate endpoint error rates", () => {
		const results = [
			createResult({ requestId: "request-1", status: 200 }),
			createResult({ requestId: "request-1", status: 500 }),
		];

		const result = computeEndpointBreakdown(results, 1);

		expect(result[0].success).toBe(1);
		expect(result[0].failed).toBe(1);
		expect(result[0].errorRate).toBe(50);
	});

	it("should pass elapsed time to endpoint metrics", () => {
		const result = computeEndpointBreakdown(
			[
				createResult({ requestId: "request-1" }),
				createResult({ requestId: "request-1" }),
			],
			2,
		);

		expect(result[0].elapsedSec).toBe(2);
		expect(result[0].rps).toBe(1);
	});
});

describe("exportPerfJson", () => {
	const config = {} as IPerfConfig;
	const results = [createResult()];
	const metrics = createMetrics();
	const breakdown = [createEndpointMetrics()];

	beforeEach(() => {
		vi.mocked(formatDate).mockReturnValue("2026-12-12");
	});

	it("should export the complete performance test JSON", () => {
		const result = exportPerfJson(
			config,
			results,
			metrics,
			breakdown,
			"Smoke Test",
		);

		expect(result).toEqual({
			app: "Fetch Client",
			testType: "Performance Test",
			testName: "Smoke Test",
			exportedDate: "2026-12-12",
			config,
			summary: metrics,
			endpointBreakdown: breakdown,
			rawResults: results,
		});
	});

	it("should call formatDate when exporting JSON", () => {
		exportPerfJson(config, results, metrics, breakdown, "Test");

		expect(formatDate).toHaveBeenCalledOnce();
	});

	it("should preserve the original config and results references", () => {
		const result = exportPerfJson(config, results, metrics, breakdown, "Test");

		expect(result.config).toBe(config);
		expect(result.rawResults).toBe(results);
		expect(result.summary).toBe(metrics);
		expect(result.endpointBreakdown).toBe(breakdown);
	});

	it("should support empty results and breakdown", () => {
		const result = exportPerfJson(
			config,
			[],
			createMetrics({ total: 0 }),
			[],
			"Empty Test",
		);

		expect(result.rawResults).toEqual([]);
		expect(result.endpointBreakdown).toEqual([]);
	});
});

describe("exportPerfCSV", () => {
	const metrics = createMetrics();
	const breakdown = [createEndpointMetrics()];

	beforeEach(() => {
		vi.mocked(formatDate).mockReturnValue("2026-12-12");
	});

	it("should export CSV metadata and summary", () => {
		const result = exportPerfCSV(metrics, breakdown, "Smoke Test");

		expect(result).toContain("app,Fetch Client");
		expect(result).toContain("testType,Performance Test");
		expect(result).toContain("testName,Smoke Test");
		expect(result).toContain("exportedDate,2026-12-12");
		expect(result).toContain("Summary");
		expect(result).toContain("Endpoint Breakdown");
	});

	it("should export summary headers", () => {
		const result = exportPerfCSV(metrics, breakdown, "Test");

		expect(result).toContain(
			"Total,Success,Failed,ErrorRate(%),Avg(ms),Min(ms),Max(ms),P50(ms),P90(ms),P95(ms),P99(ms),RPS,Elapsed(s)",
		);
	});

	it("should export summary metric values", () => {
		const result = exportPerfCSV(metrics, [], "Test");

		expect(result).toContain(
			"2,2,0,0.00,100.00,80,120,80,120,120,120,2.00,1.00",
		);
	});

	it("should export endpoint breakdown headers and values", () => {
		const result = exportPerfCSV(metrics, breakdown, "Test");

		expect(result).toContain(
			"Request,Total,Success,Failed,ErrorRate(%),Avg(ms),P95(ms),RPS",
		);
		expect(result).toContain("Get Users,2,2,0,0.00,100.00,120,2.00");
	});

	it("should export multiple endpoints", () => {
		const result = exportPerfCSV(
			metrics,
			[
				createEndpointMetrics({ requestName: "Get Users" }),
				createEndpointMetrics({
					requestId: "request-2",
					requestName: "Create User",
				}),
			],
			"Test",
		);

		expect(result).toContain("Get Users");
		expect(result).toContain("Create User");
	});

	it("should handle empty endpoint breakdown", () => {
		const result = exportPerfCSV(metrics, [], "Test");

		expect(result).toContain("Endpoint Breakdown");
		expect(result).toContain(
			"Request,Total,Success,Failed,ErrorRate(%),Avg(ms),P95(ms),RPS",
		);
	});

	it("should format decimal metrics to two decimal places", () => {
		const result = exportPerfCSV(
			createMetrics({
				errorRate: 12.345,
				avg: 10.456,
				rps: 2.345,
				elapsedSec: 1.234,
			}),
			[],
			"Test",
		);

		expect(result).toContain("12.35,10.46");
		expect(result).toContain("2.35,1.23");
	});

	it("should call formatDate when exporting CSV", () => {
		exportPerfCSV(metrics, [], "Test");

		expect(formatDate).toHaveBeenCalledOnce();
	});
});

describe("exportPerfHtml", () => {
	const config = {} as IPerfConfig;
	const results = [createResult()];
	const metrics = createMetrics();
	const breakdown = [createEndpointMetrics()];

	beforeEach(() => {
		vi.mocked(toPerfHtml).mockReturnValue("<html>Performance Report</html>");
	});

	it("should delegate HTML export to toPerfHtml", () => {
		const result = exportPerfHtml(
			config,
			results,
			metrics,
			breakdown,
			"Smoke Test",
		);

		expect(result).toBe("<html>Performance Report</html>");
		expect(toPerfHtml).toHaveBeenCalledWith(
			config,
			results,
			metrics,
			breakdown,
			"Smoke Test",
		);
	});

	it("should return the HTML exporter result", () => {
		vi.mocked(toPerfHtml).mockReturnValue("<html>Custom</html>");

		expect(exportPerfHtml(config, results, metrics, breakdown, "Test")).toBe(
			"<html>Custom</html>",
		);
	});
});

describe("exportPerfXml", () => {
	const config = {} as IPerfConfig;
	const results = [createResult()];
	const metrics = createMetrics();
	const breakdown = [createEndpointMetrics()];

	beforeEach(() => {
		vi.mocked(toPerfXml).mockReturnValue("<report>Performance Report</report>");
	});

	it("should delegate XML export to toPerfXml", () => {
		const result = exportPerfXml(
			config,
			results,
			metrics,
			breakdown,
			"Smoke Test",
		);

		expect(result).toBe("<report>Performance Report</report>");
		expect(toPerfXml).toHaveBeenCalledWith(
			config,
			results,
			metrics,
			breakdown,
			"Smoke Test",
		);
	});

	it("should return the XML exporter result", () => {
		vi.mocked(toPerfXml).mockReturnValue("<report>Custom</report>");

		expect(exportPerfXml(config, results, metrics, breakdown, "Test")).toBe(
			"<report>Custom</report>",
		);
	});
});
