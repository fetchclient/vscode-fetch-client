import { describe, it, expect } from "vitest";
import { toPerfXml } from "../../../../fetch-client-core/utils/performanceTestService/perfXmlExporter";
import {
	IPerfConfig,
	IPerfEndpointMetrics,
	IPerfMetrics,
	IPerfResultPoint,
} from "../../../../fetch-client-core/types/perfTest.types";

const createConfig = (overrides: Partial<IPerfConfig> = {}): IPerfConfig =>
	({
		scope: "single",
		loadModel: "rampup",
		targetVUs: 10,
		iterations: 100,
		testDurationSec: 60,
		rampUpDurationSec: 10,
		rampSteps: 5,
		thinkTimeMs: 100,
		...overrides,
	}) as IPerfConfig;

const createMetrics = (overrides: Partial<IPerfMetrics> = {}): IPerfMetrics =>
	({
		total: 2,
		success: 1,
		failed: 1,
		errorRate: 50,
		avg: 150.456,
		min: 100,
		max: 200,
		p50: 150,
		p90: 190,
		p95: 195,
		p99: 199,
		rps: 2.345,
		elapsedSec: 1.567,
		...overrides,
	}) as IPerfMetrics;

const createBreakdown = (
	overrides: Partial<IPerfEndpointMetrics> = {},
): IPerfEndpointMetrics =>
	({
		requestId: "request-1",
		requestName: "Get Users",
		url: "https://api.example.com/users",
		method: "GET",
		...createMetrics(),
		...overrides,
	}) as IPerfEndpointMetrics;

const createResult = (
	overrides: Partial<IPerfResultPoint> = {},
): IPerfResultPoint =>
	({
		wave: 1,
		vuIndex: 2,
		requestId: "request-1",
		requestName: "Get Users",
		url: "https://api.example.com/users",
		method: "GET",
		status: 200,
		statusText: "OK",
		duration: 120,
		isError: false,
		timestamp: 1000,
		...overrides,
	}) as IPerfResultPoint;

describe("toPerfXml", () => {
	const config = createConfig();
	const metrics = createMetrics();

	it("should generate a valid XML document structure", () => {
		const result = toPerfXml(config, [], metrics, [], "Performance Test");

		expect(result).toContain('<?xml version="1.0" encoding="UTF-8"?>');
		expect(result).toContain("<perfTestReport");
		expect(result).toContain("</perfTestReport>");
	});

	it("should include the report name", () => {
		const result = toPerfXml(config, [], metrics, [], "My Performance Test");

		expect(result).toContain('name="My Performance Test"');
	});

	it("should escape special XML characters in the test name", () => {
		const result = toPerfXml(config, [], metrics, [], "Users & <Orders>");

		expect(result).toContain("Users &amp; &lt;Orders&gt;");
		expect(result).not.toContain("Users & <Orders>");
	});

	it("should include the configuration scope and load model", () => {
		const result = toPerfXml(
			createConfig({
				scope: "single",
				loadModel: "rampup",
			}),
			[],
			metrics,
			[],
			"Test",
		);

		expect(result).toContain('scope="single"');
		expect(result).toContain('loadModel="rampup"');
	});

	it("should include all configuration attributes", () => {
		const result = toPerfXml(config, [], metrics, [], "Test");

		expect(result).toContain('targetVUs="10"');
		expect(result).toContain('iterations="100"');
		expect(result).toContain('testDurationSec="60"');
		expect(result).toContain('rampUpDurationSec="10"');
		expect(result).toContain('rampSteps="5"');
		expect(result).toContain('thinkTimeMs="100"');
	});

	it("should include the summary metrics", () => {
		const result = toPerfXml(config, [], metrics, [], "Test");

		expect(result).toContain("<summary");
		expect(result).toContain('total="2"');
		expect(result).toContain('success="1"');
		expect(result).toContain('failed="1"');
		expect(result).toContain('errorRate="50.00"');
		expect(result).toContain('avg="150.46"');
		expect(result).toContain('min="100"');
		expect(result).toContain('max="200"');
		expect(result).toContain('p50="150"');
		expect(result).toContain('p90="190"');
		expect(result).toContain('p95="195"');
		expect(result).toContain('p99="199"');
		expect(result).toContain('rps="2.35"');
		expect(result).toContain('elapsedSec="1.57"');
	});

	it("should render endpoint breakdown when data is available", () => {
		const breakdown = [createBreakdown()];

		const result = toPerfXml(config, [], metrics, breakdown, "Test");

		expect(result).toContain("<endpointBreakdown>");
		expect(result).toContain("</endpointBreakdown>");
		expect(result).toContain("<endpoint ");
		expect(result).toContain('requestId="request-1"');
		expect(result).toContain('requestName="Get Users"');
		expect(result).toContain('url="https://api.example.com/users"');
		expect(result).toContain('method="GET"');
	});

	it("should escape XML characters in endpoint attributes", () => {
		const breakdown = [
			createBreakdown({
				requestName: "Users & Orders",
				url: "https://example.com/search?a=1&b=2",
			}),
		];

		const result = toPerfXml(config, [], metrics, breakdown, "Test");

		expect(result).toContain("Users &amp; Orders");
		expect(result).toContain("a=1&amp;b=2");
	});

	it("should omit endpoint breakdown when the array is empty", () => {
		const result = toPerfXml(config, [], metrics, [], "Test");

		expect(result).not.toContain("<endpointBreakdown>");
		expect(result).not.toContain("<endpoint ");
	});

	it("should render raw results when data is available", () => {
		const results = [createResult()];

		const result = toPerfXml(config, results, metrics, [], "Test");

		expect(result).toContain("<rawResults>");
		expect(result).toContain("</rawResults>");
		expect(result).toContain("<result ");
		expect(result).toContain('wave="1"');
		expect(result).toContain('vuIndex="2"');
		expect(result).toContain('requestId="request-1"');
		expect(result).toContain('requestName="Get Users"');
		expect(result).toContain('status="200"');
		expect(result).toContain('statusText="OK"');
		expect(result).toContain('duration="120"');
		expect(result).toContain('isError="false"');
		expect(result).toContain('timestamp="1000"');
	});

	it("should escape XML characters in raw result attributes", () => {
		const results = [
			createResult({
				requestName: "Users & Orders",
				statusText: "Bad <Response>",
				url: "https://example.com/?a=1&b=2",
			}),
		];

		const result = toPerfXml(config, results, metrics, [], "Test");

		expect(result).toContain("Users &amp; Orders");
		expect(result).toContain("Bad &lt;Response&gt;");
		expect(result).toContain("a=1&amp;b=2");
	});

	it("should render error results correctly", () => {
		const results = [
			createResult({
				status: 500,
				statusText: "Internal Server Error",
				isError: true,
			}),
		];

		const result = toPerfXml(config, results, metrics, [], "Test");

		expect(result).toContain('status="500"');
		expect(result).toContain('isError="true"');
		expect(result).toContain('statusText="Internal Server Error"');
	});

	it("should omit raw results when the array is empty", () => {
		const result = toPerfXml(config, [], metrics, [], "Test");

		expect(result).not.toContain("<rawResults>");
		expect(result).not.toContain("<result ");
	});

	it("should support multiple endpoint breakdown entries", () => {
		const breakdown = [
			createBreakdown(),
			createBreakdown({
				requestId: "request-2",
				requestName: "Create User",
				method: "POST",
			}),
		];

		const result = toPerfXml(config, [], metrics, breakdown, "Test");

		expect(result).toContain('requestId="request-1"');
		expect(result).toContain('requestId="request-2"');
		expect(result).toContain('requestName="Create User"');
		expect(result).toContain('method="POST"');
	});

	it("should support multiple raw result entries", () => {
		const results = [
			createResult(),
			createResult({
				wave: 2,
				vuIndex: 3,
				requestId: "request-2",
				status: 201,
				statusText: "Created",
			}),
		];

		const result = toPerfXml(config, results, metrics, [], "Test");

		expect(result).toContain('wave="1"');
		expect(result).toContain('wave="2"');
		expect(result).toContain('status="201"');
		expect(result).toContain('statusText="Created"');
	});

	it("should generate a report with empty breakdown and results", () => {
		const result = toPerfXml(config, [], metrics, [], "Empty Test");

		expect(result).toContain("<perfTestReport");
		expect(result).toContain("<summary");
		expect(result).not.toContain("<endpointBreakdown>");
		expect(result).not.toContain("<rawResults>");
	});

	it("should support zero-valued metrics", () => {
		const zeroMetrics = createMetrics({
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
			elapsedSec: 0,
		});

		const result = toPerfXml(config, [], zeroMetrics, [], "Zero Test");

		expect(result).toContain('total="0"');
		expect(result).toContain('errorRate="0.00"');
		expect(result).toContain('avg="0.00"');
		expect(result).toContain('rps="0.00"');
		expect(result).toContain('elapsedSec="0.00"');
	});

	it("should end the XML document with a newline", () => {
		const result = toPerfXml(config, [], metrics, [], "Test");

		expect(result.endsWith("\n")).toBe(true);
	});
});
