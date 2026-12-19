import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import type { MockInstance } from "vitest";
import type { RequestLeaf } from "../../../../fetch-client-cli/types/common.types";
import type { IRequestModel } from "../../../../fetch-client-core/types/request.types";
import type {
	ICollections,
	IVariable,
} from "../../../../fetch-client-core/types/sidebar.types";
import type { IPerfConfig } from "../../../../fetch-client-core/types/perfTest.types";
import type { IPreFetchContextProvider } from "../../../../fetch-client-core/utils/preFetchService/preFetch.types";
import { cliConfig } from "../../../../fetch-client-cli/config";
import {
	computeVUsForWave,
	shouldStopTest,
} from "../../../../fetch-client-core/utils/performanceTestService/perfEngine";
import {
	executeRequest,
	resolveSettings,
} from "../../../../fetch-client-cli/commands/helper";
import { finalizePerfTest } from "../../../../fetch-client-cli/utils/performance/perfReporter";
import { printPerfProgress } from "../../../../fetch-client-cli/utils/display";
import { writeConsoleLog } from "../../../../fetch-client-cli/utils/logger";
import { runPerfEngine } from "../../../../fetch-client-cli/utils/performance/perfRunner";

vi.mock("../../../../fetch-client-cli/config", () => ({
	cliConfig: { encryptionKey: "test-key" },
}));

vi.mock(
	"../../../../fetch-client-core/utils/performanceTestService/perfEngine",
	() => ({
		computeVUsForWave: vi.fn(),
		shouldStopTest: vi.fn(),
	}),
);

vi.mock("../../../../fetch-client-cli/commands/helper", () => ({
	executeRequest: vi.fn(),
	resolveSettings: vi.fn(),
}));

vi.mock("../../../../fetch-client-cli/utils/performance/perfReporter", () => ({
	finalizePerfTest: vi.fn(),
}));

vi.mock("../../../../fetch-client-cli/utils/display", () => ({
	printPerfProgress: vi.fn(),
	yellow: (s: string) => s,
	red: (s: string) => s,
}));

vi.mock("../../../../fetch-client-cli/utils/logger", () => ({
	writeConsoleLog: vi.fn(),
}));

const TEST_NAME = "Checkout load";
const ORIGINAL_IS_TTY = process.stdout.isTTY;
const OK = { status: 200, statusText: "OK", duration: 12, isError: false };

const BASE_CFG = {
	scope: "perf",
	loadModel: "fixed",
	targetVUs: 1,
	iterations: 1,
	testDurationSec: 30,
	rampUpDurationSec: 20,
	rampSteps: 5,
	thinkTimeMs: 0,
} as unknown as IPerfConfig;

const REQUEST = {
	id: "req-1",
	name: "Get users",
	url: "https://api.test/users",
	method: "GET",
} as unknown as IRequestModel;

const LEAF = {
	id: "req-1",
	name: "leaf name",
	url: "leaf-url",
	method: "POST",
	folderId: "folder-1",
} as unknown as RequestLeaf;

const COLLECTION = { name: "Demo" } as unknown as ICollections;
const PROVIDER = {} as IPreFetchContextProvider;
const EXPORT_OPTS = { exportFormat: "csv" as const, exportPath: "/out" };

type RunOverrides = Partial<{
	leaves: RequestLeaf[];
	requestMap: Map<string, IRequestModel>;
	variable: IVariable | null;
	cfg: IPerfConfig;
	exportOpts: { exportFormat?: "csv"; exportPath?: string };
}>;

function run(overrides: RunOverrides = {}) {
	return runPerfEngine(
		TEST_NAME,
		overrides.leaves ?? [LEAF],
		overrides.requestMap ?? new Map([[REQUEST.id, REQUEST]]),
		COLLECTION,
		overrides.variable ?? null,
		"env-1",
		PROVIDER,
		overrides.cfg ?? BASE_CFG,
		overrides.exportOpts ?? EXPORT_OPTS,
	);
}

/** Holds every executeRequest call until the returned function is invoked. */
function holdRequests(): () => void {
	const pending: Array<() => void> = [];
	vi.mocked(executeRequest).mockImplementation(
		() =>
			new Promise((resolve) => {
				pending.push(() => resolve(OK as never));
			}),
	);
	return () => pending.splice(0).forEach((release) => release());
}

function setTTY(value: boolean) {
	Object.defineProperty(process.stdout, "isTTY", {
		value,
		configurable: true,
	});
}

describe("runPerfEngine", () => {
	let processOn: MockInstance;
	let processRemoveListener: MockInstance;
	let exitSpy: MockInstance;

	beforeEach(() => {
		vi.useFakeTimers();
		vi.resetAllMocks();
		setTTY(false);

		vi.mocked(computeVUsForWave).mockReturnValue(1);
		// Default: run exactly one wave, then stop.
		vi.mocked(shouldStopTest).mockImplementation(
			(_model, waveIndex) => waveIndex >= 1,
		);
		vi.mocked(resolveSettings).mockReturnValue({ timeout: 5000 } as never);
		vi.mocked(executeRequest).mockResolvedValue(OK as never);
		vi.mocked(finalizePerfTest).mockResolvedValue(undefined);

		processOn = vi.spyOn(process, "on");
		processRemoveListener = vi.spyOn(process, "removeListener");
		exitSpy = vi
			.spyOn(process, "exit")
			.mockImplementation((() => undefined) as never);
	});

	afterEach(() => {
		vi.clearAllTimers();
		vi.useRealTimers();
		vi.restoreAllMocks();
		Object.defineProperty(process.stdout, "isTTY", {
			value: ORIGINAL_IS_TTY,
			configurable: true,
		});
	});

	function getSigintHandler(): () => void {
		const call = processOn.mock.calls.find(([event]) => event === "SIGINT");
		if (!call) {
			throw new Error("SIGINT handler was not registered");
		}
		return call[1] as () => void;
	}

	describe("stop condition and VU computation", () => {
		it("passes the load model, wave index, elapsed time, iterations, and durations to shouldStopTest", async () => {
			await run();

			expect(shouldStopTest).toHaveBeenNthCalledWith(
				1,
				"fixed",
				0,
				0,
				1,
				30000,
				20000,
			);
		});

		it("passes the load model, VU count, elapsed time, ramp-up duration, and ramp steps to computeVUsForWave", async () => {
			await run({ cfg: { ...BASE_CFG, targetVUs: 4, rampSteps: 2 } });

			expect(computeVUsForWave).toHaveBeenCalledWith("fixed", 4, 0, 20000, 2);
		});

		it("runs no waves when shouldStopTest is true from the start", async () => {
			vi.mocked(shouldStopTest).mockReturnValue(true);

			await run();

			expect(executeRequest).not.toHaveBeenCalled();
			expect(finalizePerfTest).toHaveBeenCalledWith(
				TEST_NAME,
				BASE_CFG,
				[],
				0,
				"Completed",
				EXPORT_OPTS,
			);
		});
	});

	describe("wave fan-out", () => {
		it("fires every leaf for every VU in each wave", async () => {
			const leafB = {
				...LEAF,
				id: "req-2",
			} as unknown as RequestLeaf;
			const requestMap = new Map<string, IRequestModel>([
				[REQUEST.id, REQUEST],
				["req-2", { ...REQUEST, id: "req-2" } as unknown as IRequestModel],
			]);
			vi.mocked(computeVUsForWave).mockReturnValue(3);

			const results = await (async () => {
				await run({ leaves: [LEAF, leafB], requestMap });
				return vi.mocked(finalizePerfTest).mock.calls[0][2];
			})();

			expect(executeRequest).toHaveBeenCalledTimes(6);
			expect(results.filter((r) => r.vuIndex === 2)).toHaveLength(2);
		});

		it("tags each result with the wave index that produced it", async () => {
			vi.mocked(shouldStopTest).mockImplementation(
				(_model, waveIndex) => waveIndex >= 2,
			);

			await run();

			const results = vi.mocked(finalizePerfTest).mock.calls[0][2];
			expect(results.map((r) => r.wave)).toEqual([0, 1]);
		});
	});

	describe("result shape", () => {
		it("builds a successful result from the request model and response", async () => {
			await run();

			const [result] = vi.mocked(finalizePerfTest).mock.calls[0][2];
			expect(result).toEqual({
				wave: 0,
				vuIndex: 0,
				requestId: "req-1",
				requestName: "Get users",
				url: "https://api.test/users",
				method: "GET",
				timestamp: 0,
				status: 200,
				statusText: "OK",
				duration: 12,
				isError: false,
			});
		});

		it("records a missing request as a failed result without calling executeRequest", async () => {
			const leaf = {
				id: "missing",
				name: "Leaf name",
				url: "https://leaf",
				method: "DELETE",
				folderId: "folder-1",
			} as unknown as RequestLeaf;

			await run({ leaves: [leaf], requestMap: new Map() });

			const [result] = vi.mocked(finalizePerfTest).mock.calls[0][2];
			expect(executeRequest).not.toHaveBeenCalled();
			expect(result).toMatchObject({
				requestId: "missing",
				requestName: "Leaf name",
				url: "https://leaf",
				method: "DELETE",
				status: 0,
				statusText: "Request data not found",
				duration: 0,
				isError: true,
			});
		});

		it("falls back to 'unknown' when a missing request also has no leaf metadata", async () => {
			const leaf = { id: "missing" } as unknown as RequestLeaf;

			await run({ leaves: [leaf], requestMap: new Map() });

			const [result] = vi.mocked(finalizePerfTest).mock.calls[0][2];
			expect(result).toMatchObject({
				requestName: "unknown",
				url: "unknown",
				method: "unknown",
			});
		});

		it("records a thrown error as a failed result using the error message", async () => {
			vi.mocked(executeRequest).mockRejectedValue(new Error("socket hang up"));

			await run();

			const [result] = vi.mocked(finalizePerfTest).mock.calls[0][2];
			expect(result).toMatchObject({
				status: 0,
				statusText: "socket hang up",
				duration: 0,
				isError: true,
			});
		});

		it("reports zero duration when the response is flagged as an error", async () => {
			vi.mocked(executeRequest).mockResolvedValue({
				status: 500,
				statusText: "Server Error",
				duration: 99,
				isError: true,
			} as never);

			await run();

			const [result] = vi.mocked(finalizePerfTest).mock.calls[0][2];
			expect(result).toMatchObject({
				status: 500,
				duration: 0,
				isError: true,
			});
		});
	});

	describe("request execution", () => {
		it("resolves settings from the collection and the leaf's folder", async () => {
			await run();

			expect(resolveSettings).toHaveBeenCalledWith(COLLECTION, "folder-1");
		});

		it("passes the variable data, settings, environment, and encryption key to executeRequest", async () => {
			const variable = { data: [{ key: "a" }] } as unknown as IVariable;

			await run({ variable });

			expect(executeRequest).toHaveBeenCalledWith(
				REQUEST,
				[{ key: "a" }],
				{ timeout: 5000 },
				"env-1",
				"Demo",
				"test-key",
				PROVIDER,
			);
		});

		it("passes an empty variable list when no variable is set", async () => {
			await run({ variable: null });

			expect(executeRequest).toHaveBeenCalledWith(
				REQUEST,
				[],
				expect.anything(),
				"env-1",
				"Demo",
				cliConfig.encryptionKey,
				PROVIDER,
			);
		});
	});

	describe("finalization", () => {
		it("reports elapsed time in seconds based on the fake clock", async () => {
			vi.mocked(executeRequest).mockImplementation(async () => {
				vi.advanceTimersByTime(2000);
				return OK as never;
			});

			await run();

			expect(finalizePerfTest).toHaveBeenCalledWith(
				TEST_NAME,
				BASE_CFG,
				expect.any(Array),
				2,
				"Completed",
				EXPORT_OPTS,
			);
		});

		it("passes the export options through to finalizePerfTest", async () => {
			await run({ exportOpts: { exportFormat: "csv", exportPath: "/x" } });

			expect(finalizePerfTest).toHaveBeenCalledWith(
				TEST_NAME,
				BASE_CFG,
				expect.any(Array),
				expect.any(Number),
				"Completed",
				{ exportFormat: "csv", exportPath: "/x" },
			);
		});
	});

	describe("progress output", () => {
		it("prints progress after each wave when stdout is not a TTY", async () => {
			vi.mocked(shouldStopTest).mockImplementation(
				(_model, waveIndex) => waveIndex >= 2,
			);

			await run();

			expect(printPerfProgress).toHaveBeenCalledTimes(2);
			expect(printPerfProgress).toHaveBeenNthCalledWith(
				1,
				expect.any(Array),
				expect.any(Number),
				1,
				false,
			);
			expect(printPerfProgress).toHaveBeenNthCalledWith(
				2,
				expect.any(Array),
				expect.any(Number),
				2,
				false,
			);
		});

		it("refreshes progress on a 500ms ticker in a TTY and stops the ticker when the run ends", async () => {
			setTTY(true);
			vi.mocked(executeRequest).mockImplementation(async () => {
				vi.advanceTimersByTime(1200);
				return OK as never;
			});

			await run();

			expect(printPerfProgress).toHaveBeenCalledTimes(2);
			expect(printPerfProgress).toHaveBeenNthCalledWith(
				1,
				expect.any(Array),
				500,
				0,
				true,
			);
			expect(printPerfProgress).toHaveBeenNthCalledWith(
				2,
				expect.any(Array),
				1000,
				0,
				true,
			);

			await vi.advanceTimersByTimeAsync(5000);
			expect(printPerfProgress).toHaveBeenCalledTimes(2);
		});
	});

	describe("think time", () => {
		it("waits thinkTimeMs between waves", async () => {
			vi.mocked(shouldStopTest).mockImplementation(
				(_model, waveIndex) => waveIndex >= 2,
			);
			const done = run({ cfg: { ...BASE_CFG, thinkTimeMs: 100 } });

			await vi.advanceTimersByTimeAsync(0);
			expect(shouldStopTest).toHaveBeenCalledTimes(1);

			await vi.advanceTimersByTimeAsync(99);
			expect(shouldStopTest).toHaveBeenCalledTimes(1);

			await vi.advanceTimersByTimeAsync(1);
			expect(shouldStopTest).toHaveBeenCalledTimes(2);

			// The engine also sleeps after the second wave before its next stop check.
			await vi.runAllTimersAsync();
			await done;

			expect(shouldStopTest).toHaveBeenCalledTimes(3);
			expect(executeRequest).toHaveBeenCalledTimes(2);
		});

		it("schedules no timers when thinkTimeMs is 0", async () => {
			vi.mocked(shouldStopTest).mockImplementation(
				(_model, waveIndex) => waveIndex >= 2,
			);

			await run();

			expect(vi.getTimerCount()).toBe(0);
		});
	});

	describe("SIGINT handling", () => {
		it("registers a SIGINT handler and removes the same handler when the run ends", async () => {
			await run();

			const handler = getSigintHandler();
			expect(processRemoveListener).toHaveBeenCalledWith("SIGINT", handler);
		});

		it("finishes the in-flight wave on the first SIGINT and reports Cancelled", async () => {
			const release = holdRequests();
			vi.mocked(shouldStopTest).mockReturnValue(false);

			const done = run();
			getSigintHandler()();
			release();
			await done;

			expect(shouldStopTest).toHaveBeenCalledTimes(1);
			expect(writeConsoleLog).toHaveBeenCalledWith(
				expect.stringContaining("Stopping after in-flight wave finishes"),
			);
			expect(finalizePerfTest).toHaveBeenCalledWith(
				TEST_NAME,
				BASE_CFG,
				expect.any(Array),
				expect.any(Number),
				"Cancelled",
				EXPORT_OPTS,
			);
		});

		it("force-exits with code 130 on a second SIGINT", async () => {
			const release = holdRequests();
			vi.mocked(shouldStopTest).mockReturnValue(false);

			const done = run();
			const handler = getSigintHandler();
			handler();
			handler();
			release();
			await done;

			expect(exitSpy).toHaveBeenCalledWith(130);
			expect(writeConsoleLog).toHaveBeenCalledWith(
				expect.stringContaining("Forced exit."),
			);
		});

		it("force-exits with code 130 if the in-flight wave does not finish within 5 seconds", async () => {
			const release = holdRequests();
			vi.mocked(shouldStopTest).mockReturnValue(false);

			const done = run();
			getSigintHandler()();

			await vi.advanceTimersByTimeAsync(4999);
			expect(exitSpy).not.toHaveBeenCalled();

			await vi.advanceTimersByTimeAsync(1);
			expect(exitSpy).toHaveBeenCalledWith(130);
			expect(writeConsoleLog).toHaveBeenCalledWith(
				expect.stringContaining("Wave did not finish in time"),
			);

			release();
			await done;
		});
	});
});
