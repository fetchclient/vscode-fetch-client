import { describe, expect, it } from "vitest";

import { toPerfHtml } from "../../../../fetch-client-core/utils/performanceTestService/perfHtmlExporter";

import type {
	IPerfConfig,
	IPerfEndpointMetrics,
	IPerfMetrics,
	IPerfResultPoint,
} from "../../../../fetch-client-core/types/perfTest.types";

const createConfig = (overrides: Partial<IPerfConfig> = {}): IPerfConfig =>
	({
		scope: "collection",
		loadModel: "fixed",
		...overrides,
	}) as IPerfConfig;

const createMetrics = (
	overrides: Partial<IPerfMetrics> = {},
): IPerfMetrics => ({
	total: 2,
	success: 1,
	failed: 1,
	errorRate: 50,
	avg: 150,
	min: 100,
	max: 200,
	p50: 100,
	p90: 200,
	p95: 200,
	p99: 200,
	rps: 2,
	elapsedSec: 1,
	...overrides,
});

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
		statusText: "OK",
		timestamp: 1000,
		wave: 1,
		vuIndex: 1,
		isError: false,
		...overrides,
	}) as IPerfResultPoint;

const createEndpointMetrics = (
	overrides: Partial<IPerfEndpointMetrics> = {},
): IPerfEndpointMetrics =>
	({
		...createMetrics(),
		requestId: "request-1",
		requestName: "Get Users",
		url: "https://api.example.com/users",
		method: "GET",
		...overrides,
	}) as IPerfEndpointMetrics;

describe("toPerfHtml", () => {
	const config = createConfig();
	const metrics = createMetrics();

	it("should generate a valid HTML document", () => {
		const result = toPerfHtml(config, [], metrics, [], "Smoke Test");

		expect(result).toContain("<!DOCTYPE html>");
		expect(result).toContain('<html lang="en">');
		expect(result).toContain("<head>");
		expect(result).toContain("</head>");
		expect(result).toContain("<body>");
		expect(result).toContain("</body>");
		expect(result).toContain("</html>");
	});

	it("should include the report title", () => {
		const result = toPerfHtml(config, [], metrics, [], "Smoke Test");

		expect(result).toContain("<title>Fetch Client Performance Report</title>");
		expect(result).toContain("<h1>Fetch Client Performance Report</h1>");
	});

	it("should include the test name in the subtitle", () => {
		const result = toPerfHtml(config, [], metrics, [], "API Load Test");

		expect(result).toContain("API Load Test");
	});

	it("should include the configuration scope and load model", () => {
		const result = toPerfHtml(
			createConfig({
				scope: "single",
				loadModel: "rampup",
			}),
			[],
			metrics,
			[],
			"Test",
		);

		expect(result).toContain("scope: single");
		expect(result).toContain("load model: rampup");
	});

	describe("Summary metrics", () => {
		it("should render all summary metrics", () => {
			const result = toPerfHtml(config, [], metrics, [], "Test");

			expect(result).toContain('<div class="label">Total</div>');
			expect(result).toContain('<div class="label">Success</div>');
			expect(result).toContain('<div class="label">Failed</div>');
			expect(result).toContain('<div class="label">Error Rate</div>');
			expect(result).toContain('<div class="label">Avg</div>');
			expect(result).toContain('<div class="label">P95</div>');
			expect(result).toContain('<div class="label">P99</div>');
			expect(result).toContain('<div class="label">Req/s</div>');
		});

		it("should render the correct summary values", () => {
			const result = toPerfHtml(
				config,
				[],
				createMetrics({
					total: 100,
					success: 90,
					failed: 10,
					errorRate: 10.25,
					avg: 125.6,
					p95: 450.7,
					p99: 600.8,
					rps: 25.45,
				}),
				[],
				"Test",
			);

			expect(result).toContain('<div class="value">100</div>');
			expect(result).toContain('<div class="value">90</div>');
			expect(result).toContain('<div class="value">10</div>');
			expect(result).toContain('<div class="value">10.3%</div>');
			expect(result).toContain('<div class="value">126 ms</div>');
			expect(result).toContain('<div class="value">451 ms</div>');
			expect(result).toContain('<div class="value">601 ms</div>');
			expect(result).toContain('<div class="value">25.4</div>');
		});

		it("should render zero values correctly", () => {
			const result = toPerfHtml(
				config,
				[],
				createMetrics({
					total: 0,
					success: 0,
					failed: 0,
					errorRate: 0,
					avg: 0,
					p95: 0,
					p99: 0,
					rps: 0,
				}),
				[],
				"Empty Test",
			);

			expect(result).toContain('<div class="value">0</div>');
			expect(result).toContain('<div class="value">0.0%</div>');
			expect(result).toContain('<div class="value">0 ms</div>');
		});
	});

	describe("Response Time Trend", () => {
		it("should render the response time trend section", () => {
			const result = toPerfHtml(config, [], metrics, [], "Test");

			expect(result).toContain("Response Time Trend");
			expect(result).toContain('<div class="chart-container">');
		});

		it("should render No data when there are no results", () => {
			const result = toPerfHtml(config, [], metrics, [], "Test");

			expect(result).toContain('<p class="muted">No data</p>');
		});

		it("should render an SVG chart when results exist", () => {
			const result = toPerfHtml(config, [createResult()], metrics, [], "Test");

			expect(result).toContain('<svg viewBox="0 0 700 160"');
			expect(result).toContain('<polyline points="');
			expect(result).toContain('stroke="#7fd0ff"');
			expect(result).toContain('stroke-width="2"');
		});

		it("should render chart coordinates for a single result", () => {
			const result = toPerfHtml(
				config,
				[createResult({ duration: 100 })],
				metrics,
				[],
				"Test",
			);

			expect(result).toContain('points="10.0,10.0"');
		});

		it("should render chart coordinates for multiple results", () => {
			const result = toPerfHtml(
				config,
				[createResult({ duration: 100 }), createResult({ duration: 200 })],
				metrics,
				[],
				"Test",
			);

			expect(result).toContain('points="10.0,80.0 690.0,10.0"');
		});

		it("should handle zero-duration results", () => {
			const result = toPerfHtml(
				config,
				[createResult({ duration: 0 }), createResult({ duration: 0 })],
				metrics,
				[],
				"Test",
			);

			expect(result).toContain('<polyline points="');
			expect(result).toContain("10.0,150.0");
		});
	});

	describe("Endpoint Breakdown", () => {
		it("should render the endpoint breakdown section", () => {
			const result = toPerfHtml(config, [], metrics, [], "Test");

			expect(result).toContain("Endpoint Breakdown");
		});

		it("should render endpoint table headers", () => {
			const result = toPerfHtml(config, [], metrics, [], "Test");

			expect(result).toContain("<th>Request</th>");
			expect(result).toContain("<th>Method</th>");
			expect(result).toContain("<th>Total</th>");
			expect(result).toContain("<th>Failed</th>");
			expect(result).toContain("<th>Error Rate</th>");
			expect(result).toContain("<th>Avg</th>");
			expect(result).toContain("<th>P95</th>");
			expect(result).toContain("<th>RPS</th>");
		});

		it("should render No breakdown available when breakdown is empty", () => {
			const result = toPerfHtml(config, [], metrics, [], "Test");

			expect(result).toContain(
				'<td colspan="8" class="muted">No breakdown available</td>',
			);
		});

		it("should render endpoint details", () => {
			const breakdown = [
				createEndpointMetrics({
					requestName: "Create User",
					method: "POST",
					total: 10,
					failed: 2,
					errorRate: 20,
					avg: 125.6,
					p95: 250.7,
					rps: 5.5,
				}),
			];

			const result = toPerfHtml(config, [], metrics, breakdown, "Test");

			expect(result).toContain("Create User");
			expect(result).toContain("POST");
			expect(result).toContain("method-post");
			expect(result).toContain("<td>10</td>");
			expect(result).toContain("<td>2</td>");
			expect(result).toContain("<td>20.0%</td>");
			expect(result).toContain("<td>126 ms</td>");
			expect(result).toContain("<td>251 ms</td>");
			expect(result).toContain("<td>5.5</td>");
		});

		it("should render multiple endpoint rows", () => {
			const breakdown = [
				createEndpointMetrics({
					requestId: "request-1",
					requestName: "Get Users",
					method: "GET",
				}),
				createEndpointMetrics({
					requestId: "request-2",
					requestName: "Create User",
					method: "POST",
				}),
			];

			const result = toPerfHtml(config, [], metrics, breakdown, "Test");

			expect(result).toContain("Get Users");
			expect(result).toContain("Create User");
			expect(result).toContain("method-get");
			expect(result).toContain("method-post");
		});

		it("should convert HTTP methods to uppercase for display", () => {
			const result = toPerfHtml(
				config,
				[],
				metrics,
				[
					createEndpointMetrics({
						method: "get",
					}),
				],
				"Test",
			);

			expect(result).toContain("GET");
			expect(result).toContain("method-get");
		});
	});

	describe("Raw Results", () => {
		it("should render the raw results section", () => {
			const result = toPerfHtml(config, [], metrics, [], "Test");

			expect(result).toContain("Raw Results");
		});

		it("should render raw results table headers", () => {
			const result = toPerfHtml(config, [], metrics, [], "Test");

			expect(result).toContain("<th>Wave</th>");
			expect(result).toContain("<th>VU</th>");
			expect(result).toContain("<th>Request</th>");
			expect(result).toContain("<th>Method</th>");
			expect(result).toContain("<th>Status</th>");
			expect(result).toContain("<th>Duration</th>");
			expect(result).toContain("<th>Timestamp</th>");
			expect(result).toContain("<th>Outcome</th>");
		});

		it("should render No results when results are empty", () => {
			const result = toPerfHtml(config, [], metrics, [], "Test");

			expect(result).toContain('<td colspan="8" class="muted">No results</td>');
		});

		it("should render successful raw result rows", () => {
			const result = toPerfHtml(
				config,
				[
					createResult({
						wave: 3,
						vuIndex: 5,
						requestName: "Get Products",
						method: "GET",
						status: 200,
						statusText: "OK",
						duration: 150,
						timestamp: 5000,
					}),
				],
				metrics,
				[],
				"Test",
			);

			expect(result).toContain("<td>3</td>");
			expect(result).toContain("<td>5</td>");
			expect(result).toContain("Get Products");
			expect(result).toContain("GET");
			expect(result).toContain("<td>200 OK</td>");
			expect(result).toContain("<td>150 ms</td>");
			expect(result).toContain("<td>5000 ms</td>");
			expect(result).toContain('<span class="badge badge-pass">OK</span>');
		});

		it("should render failed raw result rows with error styling", () => {
			const result = toPerfHtml(
				config,
				[
					createResult({
						status: 500,
						statusText: "Internal Server Error",
						isError: true,
					}),
				],
				metrics,
				[],
				"Test",
			);

			expect(result).toContain('class="row-error"');
			expect(result).toContain("<td>500 Internal Server Error</td>");
			expect(result).toContain('<span class="badge badge-fail">Error</span>');
		});

		it("should render multiple raw result rows", () => {
			const results = [
				createResult({
					requestName: "Get Users",
					status: 200,
				}),
				createResult({
					requestName: "Create User",
					method: "POST",
					status: 201,
					statusText: "Created",
				}),
			];

			const result = toPerfHtml(config, results, metrics, [], "Test");

			expect(result).toContain("Get Users");
			expect(result).toContain("Create User");
			expect(result).toContain("200 OK");
			expect(result).toContain("201 Created");
		});

		it("should uppercase the HTTP method in raw results", () => {
			const result = toPerfHtml(
				config,
				[
					createResult({
						method: "post",
					}),
				],
				metrics,
				[],
				"Test",
			);

			expect(result).toContain("POST");
			expect(result).toContain("method-post");
		});
	});

	describe("HTML escaping", () => {
		it("should escape HTML in the test name", () => {
			const result = toPerfHtml(
				config,
				[],
				metrics,
				[],
				'<script>alert("XSS")</script>',
			);

			expect(result).not.toContain('<script>alert("XSS")</script>');
			expect(result).toContain("&lt;script&gt;");
		});

		it("should escape HTML in the configuration scope", () => {
			const html = toPerfHtml(
				createConfig({ scope: "collection" }),
				[],
				createMetrics(),
				[],
				"<script>alert(1)</script>",
			);

			expect(html).toContain("&lt;script&gt;alert(1)&lt;/script&gt;");
			expect(html).not.toContain("<script>alert(1)</script>");
		});

		it("should escape HTML in the load model", () => {
			const html = toPerfHtml(
				createConfig(),
				[],
				createMetrics(),
				[],
				'<img src=x onerror="alert(1)">',
			);

			expect(html).toContain("&lt;img src=x onerror=&quot;alert(1)&quot;&gt;");
			expect(html).not.toContain('<img src=x onerror="alert(1)">');
		});

		it("should escape HTML in endpoint request names", () => {
			const result = toPerfHtml(
				config,
				[],
				metrics,
				[
					createEndpointMetrics({
						requestName: "<script>alert(1)</script>",
					}),
				],
				"Test",
			);

			expect(result).not.toContain("<script>alert(1)</script>");
			expect(result).toContain("&lt;script&gt;");
		});

		it("should escape HTML in raw result request names", () => {
			const result = toPerfHtml(
				config,
				[
					createResult({
						requestName: "<img src=x onerror=alert(1)>",
					}),
				],
				metrics,
				[],
				"Test",
			);

			expect(result).not.toContain("<img src=x onerror=alert(1)>");
			expect(result).toContain("&lt;img");
		});

		it("should escape HTML in HTTP status text", () => {
			const result = toPerfHtml(
				config,
				[
					createResult({
						statusText: "<script>alert(1)</script>",
					}),
				],
				metrics,
				[],
				"Test",
			);

			expect(result).not.toContain("<script>alert(1)</script>");
			expect(result).toContain("&lt;script&gt;");
		});

		it("should escape HTML in HTTP methods", () => {
			const result = toPerfHtml(
				config,
				[
					createResult({
						method: "<script>alert(1)</script>",
					}),
				],
				metrics,
				[],
				"Test",
			);

			expect(result).not.toContain("<script>alert(1)</script>");
		});

		it("should escape HTML in endpoint HTTP methods", () => {
			const result = toPerfHtml(
				config,
				[],
				metrics,
				[
					createEndpointMetrics({
						method: "<script>alert(1)</script>",
					}),
				],
				"Test",
			);

			expect(result).not.toContain("<script>alert(1)</script>");
		});
	});

	describe("HTML structure and styling", () => {
		it("should include responsive chart styling", () => {
			const result = toPerfHtml(config, [], metrics, [], "Test");

			expect(result).toContain(".chart-container");
			expect(result).toContain(".chart");
		});

		it("should include raw results scrolling styles", () => {
			const result = toPerfHtml(config, [], metrics, [], "Test");

			expect(result).toContain(".raw-scroll");
			expect(result).toContain("max-height: 500px");
			expect(result).toContain("overflow-y: auto");
		});

		it("should include success and failure styling", () => {
			const result = toPerfHtml(config, [], metrics, [], "Test");

			expect(result).toContain(".badge-pass");
			expect(result).toContain(".badge-fail");
			expect(result).toContain(".row-error");
		});

		it("should include UTF-8 character encoding", () => {
			const result = toPerfHtml(config, [], metrics, [], "Test");

			expect(result).toContain('<meta charset="UTF-8" />');
		});
	});
});
