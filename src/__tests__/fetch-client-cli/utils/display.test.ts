import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import type { RunResult } from "../../../fetch-client-core/types/cli.types";
import type {
	ICollections,
	IFolder,
	IHistory,
} from "../../../fetch-client-core/types/sidebar.types";
import type {
	IPerfConfig,
	IPerfEndpointMetrics,
	IPerfMetrics,
	IPerfResultPoint,
} from "../../../fetch-client-core/types/perfTest.types";
import { writeConsoleLog } from "../../../fetch-client-cli/utils/logger";
import {
	bold,
	cyan,
	dim,
	green,
	methodBadge,
	printCollections,
	printCollectionTree,
	printPerfConfigSummary,
	printPerfProgress,
	printPerfSummary,
	printRunResult,
	printRunSummary,
	printTable,
	printVariableItems,
	red,
	statusBadge,
	yellow,
} from "../../../fetch-client-cli/utils/display";

vi.mock("../../../fetch-client-cli/utils/logger", () => ({
	writeConsoleLog: vi.fn(),
}));

const strip = (s: string) => s.replace(/\x1b\[[0-9;]*m/g, "");

/** Visible text of every writeConsoleLog call, one entry per call. */
const out = () =>
	vi.mocked(writeConsoleLog).mock.calls.map((c) => strip(String(c[0])));

const outJoined = () => out().join("\n");

describe("display", () => {
	let stderrSpy: ReturnType<typeof vi.spyOn>;

	beforeEach(() => {
		vi.clearAllMocks();
		stderrSpy = vi
			.spyOn(process.stderr, "write")
			.mockImplementation(() => true);
	});

	afterEach(() => {
		stderrSpy.mockRestore();
	});

	describe("colour helpers", () => {
		it("wraps text in the matching ANSI codes", () => {
			expect(green("ok")).toBe("\x1b[32mok\x1b[0m");
			expect(red("bad")).toBe("\x1b[31mbad\x1b[0m");
			expect(yellow("warn")).toBe("\x1b[33mwarn\x1b[0m");
			expect(cyan("c")).toBe("\x1b[36mc\x1b[0m");
			expect(bold("b")).toBe("\x1b[1mb\x1b[0m");
			expect(dim("d")).toBe("\x1b[2md\x1b[0m");
		});
	});

	describe("methodBadge", () => {
		it("uppercases the method and pads it to 7 characters", () => {
			expect(strip(methodBadge("get"))).toBe("GET    ");
			expect(strip(methodBadge("PATCH"))).toBe("PATCH  ");
		});

		it("falls back to white for an unknown method", () => {
			expect(methodBadge("CUSTOM")).toContain("\x1b[37m");
		});

		it("uses the green colour for GET", () => {
			expect(methodBadge("GET")).toContain("\x1b[32m");
		});
	});

	describe("statusBadge", () => {
		it("uses green for 2xx", () => {
			expect(statusBadge(204)).toBe(green("204"));
		});

		it("uses yellow for 3xx", () => {
			expect(statusBadge(301)).toBe(yellow("301"));
		});

		it("uses red for 4xx and 5xx", () => {
			expect(statusBadge(404)).toBe(red("404"));
			expect(statusBadge(503)).toBe(red("503"));
		});

		it("uses red for status 0", () => {
			expect(statusBadge(0)).toBe(red("0"));
		});
	});

	describe("printTable", () => {
		it("writes nothing for an empty table", () => {
			printTable([]);

			expect(writeConsoleLog).not.toHaveBeenCalled();
		});

		it("pads each column to its widest cell", () => {
			printTable([
				["a", "bb"],
				["ccc", "d"],
			]);

			expect(out()).toEqual(["  a    bb", "  ccc  d "]);
		});

		it("measures width without counting ANSI codes", () => {
			printTable([
				[green("a"), "bb"],
				["ccc", "d"],
			]);

			expect(out()).toEqual(["  a    bb", "  ccc  d "]);
		});

		it("draws separators around the header when requested", () => {
			printTable(
				[
					["H1", "H2"],
					["x", "y"],
				],
				true,
			);

			const separators = out().filter((l) => l.includes("─"));
			expect(separators).toHaveLength(3);
			expect(out()[0].trim().startsWith("─")).toBe(true);
		});

		it("draws no separators by default", () => {
			printTable([["a"], ["b"]]);

			expect(outJoined()).not.toContain("─");
		});
	});

	describe("printCollections", () => {
		it("prints a message when there are no collections", () => {
			printCollections([]);

			expect(out()).toEqual([" No collections found."]);
		});

		it("prints one row per collection with a dash for a missing variable", () => {
			printCollections([
				{
					id: "c1",
					name: "Users API",
					requestCount: 3,
					variableId: "",
					createdTime: "2026-01-01",
				},
			]);

			const text = outJoined();
			expect(text).toContain("Users API");
			expect(text).toContain("c1");
			expect(text).toContain("3");
			expect(text).toContain("-");
		});
	});

	describe("printVariableItems", () => {
		it("prints a placeholder when there are no items", () => {
			printVariableItems("dev", []);

			expect(out()).toEqual(["   dev: (no items)"]);
		});

		it("marks items with isChecked false as inactive", () => {
			printVariableItems("dev", [
				{ key: "token", value: "abc", isChecked: false },
				{ key: "host", value: "x", isChecked: true },
			] as never);

			const text = outJoined();
			expect(text).toContain("token");
			expect(text).toMatch(/token\s+abc\s+no/);
			expect(text).toMatch(/host\s+x\s+yes/);
		});
	});

	describe("printCollectionTree", () => {
		const request = {
			id: "r1",
			name: "Get user",
			method: "GET",
			url: "https://api.test/users",
		} as unknown as IHistory;

		it("prints the collection name and '(empty)' when it has no items", () => {
			printCollectionTree({
				id: "c1",
				name: "Empty",
				data: [],
			} as unknown as ICollections);

			expect(out()).toEqual(["\n Empty c1", "    (empty)"]);
		});

		it("prints nested folder children indented one level deeper", () => {
			const folder = {
				type: "folder",
				id: "f1",
				name: "Auth",
				data: [request],
			} as unknown as IFolder;

			printCollectionTree({
				id: "c1",
				name: "Root",
				data: [folder],
			} as unknown as ICollections);

			const lines = out();
			const folderLine = lines.find((l) => l.includes("Auth"));
			const requestLine = lines.find((l) => l.includes("Get user"));
			expect(folderLine).toContain("[folder]");
			expect(requestLine).toContain("https://api.test/users");
			expect(requestLine!.search(/\S/)).toBeGreaterThan(
				folderLine!.search(/\S/),
			);
		});

		it("truncates URLs longer than 50 characters to 47 characters plus an ellipsis", () => {
			const longUrl = "https://example.com/" + "a".repeat(60);
			const longRequest = {
				...request,
				url: longUrl,
			} as unknown as IHistory;

			printCollectionTree({
				id: "c1",
				name: "Root",
				data: [longRequest],
			} as unknown as ICollections);

			const text = outJoined();
			expect(text).toContain(longUrl.slice(0, 47) + "...");
			expect(text).not.toContain(longUrl);
		});
	});

	describe("printRunResult", () => {
		const baseResult = {
			id: "r1",
			name: "Get user",
			method: "GET",
			url: "https://api.test/users",
			status: 200,
			statusText: "OK",
			duration: 10,
			size: 512,
			isError: false,
			responseData: "",
			responseType: { format: "text", isBinaryFile: false },
		} as unknown as RunResult;

		it("prints status, duration, and the size in bytes", () => {
			printRunResult(baseResult);

			expect(outJoined()).toContain("Status: 200 OK | 10ms | 512 B");
		});

		it.each([
			[2048, "2.0 KB"],
			[3 * 1024 * 1024, "3.0 MB"],
		])("formats %d bytes as %s", (size, expected) => {
			printRunResult({ ...baseResult, size } as RunResult);

			expect(outJoined()).toContain(`| ${expected}`);
		});

		it("notes binary responses instead of printing the body", () => {
			printRunResult({
				...baseResult,
				responseData: "\u0000\u0001",
				responseType: { format: "binary", isBinaryFile: true },
			} as unknown as RunResult);

			const text = outJoined();
			expect(text).toContain("Binary file - not displayed");
			expect(text).not.toContain("Response:");
		});

		it("prints the error message when the result is an error", () => {
			printRunResult({
				...baseResult,
				isError: true,
				responseData: "socket hang up",
			} as unknown as RunResult);

			expect(outJoined()).toContain("Error: socket hang up");
		});

		it("pretty-prints JSON response bodies", () => {
			printRunResult({
				...baseResult,
				responseData: '{"a":1}',
				responseType: { format: "json", isBinaryFile: false },
			} as unknown as RunResult);

			expect(outJoined()).toContain('"a": 1');
		});

		it("prints the raw body for an unrecognised format", () => {
			printRunResult({
				...baseResult,
				responseData: "plain body",
				responseType: { format: "text", isBinaryFile: false },
			} as unknown as RunResult);

			expect(out()).toContain("   plain body");
		});

		it("lists test results with pass and fail icons", () => {
			printRunResult({
				...baseResult,
				testResults: [
					{ test: "status is 200", result: true, actualValue: "200" },
					{ test: "body has id", result: false, actualValue: "" },
				],
			} as unknown as RunResult);

			const text = outJoined();
			expect(text).toContain("✓ status is 200 (got: 200)");
			expect(text).toContain("✗ body has id");
		});
	});

	describe("printRunSummary", () => {
		const result = (overrides: Partial<RunResult>): RunResult =>
			({
				id: "r",
				name: "req",
				method: "GET",
				url: "https://api.test/x",
				status: 200,
				duration: 5,
				isError: false,
				parent: "folder",
				testResults: [],
				preFetchResponses: [],
				...overrides,
			}) as unknown as RunResult;

		it("counts requests as passed when status is 2xx or 3xx and not an error", () => {
			printRunSummary([
				result({ status: 200 }),
				result({ status: 302 }),
				result({ status: 500 }),
				result({ status: 200, isError: true }),
			]);

			expect(outJoined()).toContain("Requests : 2 passed, 2 failed, 4 total");
		});

		it("omits the Tests line when no test results exist", () => {
			printRunSummary([result({})]);

			expect(outJoined()).not.toContain("Tests    :");
		});

		it("counts individual test results", () => {
			printRunSummary([
				result({
					testResults: [
						{ test: "a", result: true },
						{ test: "b", result: false },
					],
				} as Partial<RunResult>),
			]);

			expect(outJoined()).toContain("Tests    : 1 passed, 1 failed, 2 total");
		});

		it("shows pre-request progress as passed/total", () => {
			printRunSummary([
				result({
					preFetchResponses: [{ resStatus: 200 }, { resStatus: 500 }] as never,
				}),
			]);

			expect(outJoined()).toMatch(/1\/2/);
		});

		it("shortens long URLs to the path and query", () => {
			printRunSummary([
				result({
					url: "https://api.test/" + "p".repeat(50),
				}),
			]);

			expect(outJoined()).toContain("/" + "p".repeat(28) + "...");
		});
	});

	describe("printPerfProgress", () => {
		it("writes a carriage-return line to stderr on a TTY", () => {
			printPerfProgress([], 1500, 2, true);

			const written = String(stderrSpy.mock.calls[0][0]);
			expect(written.startsWith("\r\x1b[K")).toBe(true);
			expect(strip(written)).toContain("Wave 2");
			expect(writeConsoleLog).not.toHaveBeenCalled();
		});

		it("writes a plain log line when not on a TTY", () => {
			const results = [
				{ isError: false },
				{ isError: true },
			] as IPerfResultPoint[];

			printPerfProgress(results, 2500, 3, false);

			expect(out()).toEqual(["[perf] Wave 3 sent=2 errors=1 elapsed=2.5s"]);
			expect(stderrSpy).not.toHaveBeenCalled();
		});
	});

	describe("printPerfConfigSummary", () => {
		const config = {
			loadModel: "fixed",
			targetVUs: 5,
			iterations: 10,
			testDurationSec: 30,
			rampUpDurationSec: 20,
			rampSteps: 5,
			thinkTimeMs: 0,
		} as unknown as IPerfConfig;

		const provided = {
			loadModel: true,
			targetVUs: false,
			iterations: true,
			testDurationSec: false,
			rampUpDurationSec: false,
			rampSteps: false,
			thinkTimeMs: false,
		};

		it("shows only the rows relevant to the fixed load model", () => {
			printPerfConfigSummary("Smoke", "collection", config, provided, []);

			const text = outJoined();
			expect(text).toContain("Iterations/VU");
			expect(text).not.toContain("Duration (sec)");
			expect(text).not.toContain("Ramp-up");
		});

		it("marks user-supplied values and defaults differently", () => {
			printPerfConfigSummary("Smoke", "collection", config, provided, []);

			const text = outJoined();
			expect(text).toMatch(/Load Model.*\(user\)/);
			expect(text).toMatch(/Virtual Users.*\(default\)/);
		});

		it("prints each warning with a warning marker", () => {
			printPerfConfigSummary("Smoke", "collection", config, provided, [
				"--vus 999 is out of range",
			]);

			expect(outJoined()).toContain("⚠ --vus 999 is out of range");
		});
	});

	describe("printPerfSummary", () => {
		const metrics = {
			total: 4,
			success: 3,
			failed: 1,
			errorRate: 25,
			avg: 100,
			min: 50,
			max: 200,
			p50: 90,
			p90: 150,
			p95: 180,
			p99: 195,
			rps: 2,
			elapsedSec: 2,
		} as unknown as IPerfMetrics;

		const row = (name: string) =>
			({
				requestName: name,
				method: "GET",
				total: 2,
				failed: 0,
				errorRate: 0,
				avg: 80,
				p95: 90,
				p99: 95,
				rps: 1,
			}) as unknown as IPerfEndpointMetrics;

		it("starts the summary with a newline on stderr", () => {
			printPerfSummary(metrics, [], "Completed");

			expect(stderrSpy).toHaveBeenCalledWith("\n");
		});

		it("prints the status and request totals", () => {
			printPerfSummary(metrics, [], "Cancelled");

			const text = outJoined();
			expect(text).toContain("Status    : Cancelled");
			expect(text).toContain("3 success, 1 failed, 4 total (25.0% error rate)");
		});

		it("prints latency percentiles", () => {
			printPerfSummary(metrics, [], "Completed");

			expect(outJoined()).toContain("p95 180ms");
		});

		it("omits the breakdown when there is at most one endpoint", () => {
			printPerfSummary(metrics, [row("Only")], "Completed");

			expect(outJoined()).not.toContain("Breakdown by Request");
		});

		it("prints a breakdown row per endpoint when there are several", () => {
			printPerfSummary(metrics, [row("Login"), row("Profile")], "Completed");

			const text = outJoined();
			expect(text).toContain("Breakdown by Request");
			expect(text).toContain("Login");
			expect(text).toContain("Profile");
		});
	});
});
