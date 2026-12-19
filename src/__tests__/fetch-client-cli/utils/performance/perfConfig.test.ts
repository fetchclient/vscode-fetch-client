import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { wrtieConsleError } from "../../../../fetch-client-cli/utils/logger";
import {
	buildPerfConfig,
	PERF_DEFAULTS,
	MAX_VUS,
	MAX_ITERATIONS,
	MAX_DURATION_SEC,
	MAX_DELAY_MS,
} from "../../../../fetch-client-cli/utils/performance/perfConfig";
import { TestScope } from "../../../../fetch-client-core/types/perfTest.types";

vi.mock("../../../../fetch-client-cli/utils/logger", () => ({
	wrtieConsleError: vi.fn(),
}));

const SCOPE = "collection" as TestScope;

const NO_USER_INPUT = {
	loadModel: false,
	targetVUs: false,
	iterations: false,
	testDurationSec: false,
	rampUpDurationSec: false,
	rampSteps: false,
	thinkTimeMs: false,
};

describe("buildPerfConfig", () => {
	let exitSpy: ReturnType<typeof vi.spyOn>;

	beforeEach(() => {
		vi.clearAllMocks();
		exitSpy = vi
			.spyOn(process, "exit")
			.mockImplementation((() => undefined) as never);
	});

	afterEach(() => {
		exitSpy.mockRestore();
	});

	describe("defaults", () => {
		it("returns the default config when no options are given", () => {
			const { config } = buildPerfConfig(SCOPE, {});

			expect(config).toEqual({
				scope: SCOPE,
				loadModel: PERF_DEFAULTS.loadModel,
				targetVUs: PERF_DEFAULTS.targetVUs,
				iterations: PERF_DEFAULTS.iterations,
				testDurationSec: PERF_DEFAULTS.testDurationSec,
				rampUpDurationSec: PERF_DEFAULTS.rampUpDurationSec,
				rampSteps: PERF_DEFAULTS.rampSteps,
				thinkTimeMs: PERF_DEFAULTS.thinkTimeMs,
			});
		});

		it("marks no fields as user-provided when no options are given", () => {
			const { userProvided } = buildPerfConfig(SCOPE, {});

			expect(userProvided).toEqual(NO_USER_INPUT);
		});

		it("returns no warnings when no options are given", () => {
			const { warnings } = buildPerfConfig(SCOPE, {});

			expect(warnings).toEqual([]);
		});

		it("passes the scope through to the config", () => {
			const { config } = buildPerfConfig("environment" as TestScope, {});

			expect(config.scope).toBe("environment");
		});

		it("caps the default rampSteps at the VU count when vus is lower than the default step count", () => {
			const { config } = buildPerfConfig(SCOPE, { vus: "3" });

			expect(config.rampSteps).toBe(3);
		});
	});

	describe("valid input", () => {
		it("uses explicitly provided numeric values and marks them as user-provided", () => {
			const { config, userProvided, warnings } = buildPerfConfig(SCOPE, {
				loadModel: "combined",
				vus: "10",
				iterations: "50",
				duration: "120",
				rampupDuration: "60",
				rampupSteps: "4",
				thinkTime: "250",
			});

			expect(config).toMatchObject({
				loadModel: "combined",
				targetVUs: 10,
				iterations: 50,
				testDurationSec: 120,
				rampUpDurationSec: 60,
				rampSteps: 4,
				thinkTimeMs: 250,
			});
			expect(userProvided).toEqual({
				loadModel: true,
				targetVUs: true,
				iterations: true,
				testDurationSec: true,
				rampUpDurationSec: true,
				rampSteps: true,
				thinkTimeMs: true,
			});
			expect(warnings).toEqual([
				"--iterations is ignored with --load-model combined.",
			]);
		});

		it.each(["fixed", "duration", "rampup", "combined"])(
			"accepts load model '%s'",
			(loadModel) => {
				const { config } = buildPerfConfig(SCOPE, { loadModel });

				expect(config.loadModel).toBe(loadModel);
				expect(exitSpy).not.toHaveBeenCalled();
			},
		);

		it("accepts a think time of 0", () => {
			const { config, userProvided } = buildPerfConfig(SCOPE, {
				thinkTime: "0",
			});

			expect(config.thinkTimeMs).toBe(0);
			expect(userProvided.thinkTimeMs).toBe(true);
		});

		it("accepts values at the exact maximum bounds", () => {
			const { config, warnings } = buildPerfConfig(SCOPE, {
				loadModel: "combined",
				vus: String(MAX_VUS),
				duration: String(MAX_DURATION_SEC),
				rampupDuration: String(MAX_DURATION_SEC),
				thinkTime: String(MAX_DELAY_MS),
			});

			expect(config.targetVUs).toBe(MAX_VUS);
			expect(config.testDurationSec).toBe(MAX_DURATION_SEC);
			expect(config.rampUpDurationSec).toBe(MAX_DURATION_SEC);
			expect(config.thinkTimeMs).toBe(MAX_DELAY_MS);
			expect(warnings).toEqual([]);
		});
	});

	describe("invalid load model", () => {
		it("logs an error and exits with code 1", () => {
			buildPerfConfig(SCOPE, { loadModel: "bogus" });

			expect(wrtieConsleError).toHaveBeenCalledWith(
				expect.stringContaining("Invalid --load-model 'bogus'"),
			);
			expect(exitSpy).toHaveBeenCalledWith(1);
		});

		it("lists the supported load models in the error message", () => {
			buildPerfConfig(SCOPE, { loadModel: "bogus" });

			expect(wrtieConsleError).toHaveBeenCalledWith(
				expect.stringContaining("fixed, duration, rampup, combined"),
			);
		});

		it("does not exit when the load model is omitted", () => {
			buildPerfConfig(SCOPE, {});

			expect(exitSpy).not.toHaveBeenCalled();
		});
	});

	describe("non-numeric input", () => {
		it("falls back to the default and warns when a value is NaN", () => {
			const { config, userProvided, warnings } = buildPerfConfig(SCOPE, {
				vus: "abc",
			});

			expect(config.targetVUs).toBe(PERF_DEFAULTS.targetVUs);
			expect(userProvided.targetVUs).toBe(false);
			expect(warnings).toEqual([
				`'--vus abc' is not a number - using default (${PERF_DEFAULTS.targetVUs}).`,
			]);
		});

		it("falls back for every numeric flag that is NaN", () => {
			const { config, warnings } = buildPerfConfig(SCOPE, {
				iterations: "x",
				duration: "y",
				rampupDuration: "z",
				thinkTime: "w",
			});

			expect(config.iterations).toBe(PERF_DEFAULTS.iterations);
			expect(config.testDurationSec).toBe(PERF_DEFAULTS.testDurationSec);
			expect(config.rampUpDurationSec).toBe(PERF_DEFAULTS.rampUpDurationSec);
			expect(config.thinkTimeMs).toBe(PERF_DEFAULTS.thinkTimeMs);
			expect(warnings).toEqual(
				expect.arrayContaining([
					`'--iterations x' is not a number - using default (${PERF_DEFAULTS.iterations}).`,
					`'--duration y' is not a number - using default (${PERF_DEFAULTS.testDurationSec}).`,
					`'--rampup-duration z' is not a number - using default (${PERF_DEFAULTS.rampUpDurationSec}).`,
					`'--think-time w' is not a number - using default (${PERF_DEFAULTS.thinkTimeMs}).`,
				]),
			);
		});
	});

	describe("out-of-range input", () => {
		it("clamps vus above the maximum and warns", () => {
			const { config, userProvided, warnings } = buildPerfConfig(SCOPE, {
				vus: "999",
			});

			expect(config.targetVUs).toBe(MAX_VUS);
			expect(userProvided.targetVUs).toBe(true);
			expect(warnings).toEqual([
				`'--vus 999' is out of range (1-${MAX_VUS}) - clamped to ${MAX_VUS}.`,
			]);
		});

		it("clamps vus below the minimum and warns", () => {
			const { config, warnings } = buildPerfConfig(SCOPE, { vus: "0" });

			expect(config.targetVUs).toBe(1);
			expect(warnings).toHaveLength(1);
			expect(warnings[0]).toContain("clamped to 1");
		});

		it("clamps negative think time to 0 and warns", () => {
			const { config, warnings } = buildPerfConfig(SCOPE, {
				thinkTime: "-50",
			});

			expect(config.thinkTimeMs).toBe(0);
			expect(warnings[0]).toContain("'--think-time -50' is out of range");
		});

		it("clamps iterations above the maximum", () => {
			const { config } = buildPerfConfig(SCOPE, {
				iterations: String(MAX_ITERATIONS + 1),
			});

			expect(config.iterations).toBe(MAX_ITERATIONS);
		});

		it("clamps duration above the maximum", () => {
			const { config } = buildPerfConfig(SCOPE, {
				duration: String(MAX_DURATION_SEC + 1),
			});

			expect(config.testDurationSec).toBe(MAX_DURATION_SEC);
		});

		it("clamps rampup duration above the maximum", () => {
			const { config } = buildPerfConfig(SCOPE, {
				rampupDuration: String(MAX_DURATION_SEC + 1),
			});

			expect(config.rampUpDurationSec).toBe(MAX_DURATION_SEC);
		});
	});

	describe("rampSteps", () => {
		it("clamps explicit rampupSteps to the resolved VU count", () => {
			const { config, warnings } = buildPerfConfig(SCOPE, {
				loadModel: "combined",
				vus: "3",
				rampupSteps: "10",
			});

			expect(config.rampSteps).toBe(3);
			expect(warnings).toEqual([
				"'--rampup-steps 10' is out of range (1-3) - clamped to 3.",
			]);
		});

		it("uses the explicit rampupSteps when it fits within the VU count", () => {
			const { config, userProvided } = buildPerfConfig(SCOPE, {
				vus: "10",
				rampupSteps: "2",
			});

			expect(config.rampSteps).toBe(2);
			expect(userProvided.rampSteps).toBe(true);
		});

		it("rejects rampupSteps below 1", () => {
			const { config, warnings } = buildPerfConfig(SCOPE, {
				loadModel: "combined",
				rampupSteps: "0",
			});

			expect(config.rampSteps).toBe(1);
			expect(warnings).toHaveLength(1);
		});

		it("bounds the default rampSteps by the explicit vus value, not the default", () => {
			const { config } = buildPerfConfig(SCOPE, { vus: "1" });

			expect(config.rampSteps).toBe(1);
		});
	});

	describe("ignored flag warnings", () => {
		it("warns that --rampup-duration is ignored for the fixed load model", () => {
			const { warnings } = buildPerfConfig(SCOPE, {
				loadModel: "fixed",
				rampupDuration: "30",
			});

			expect(warnings).toContain(
				"--rampup-duration is ignored with --load-model fixed.",
			);
		});

		it("warns that --rampup-steps is ignored for the duration load model", () => {
			const { warnings } = buildPerfConfig(SCOPE, {
				loadModel: "duration",
				rampupSteps: "2",
			});

			expect(warnings).toContain(
				"--rampup-steps is ignored with --load-model duration.",
			);
		});

		it("warns that --duration is ignored for the rampup load model", () => {
			const { warnings } = buildPerfConfig(SCOPE, {
				loadModel: "rampup",
				duration: "60",
			});

			expect(warnings).toContain(
				"--duration is ignored with --load-model rampup.",
			);
		});

		it("warns that --duration is ignored for the fixed load model", () => {
			const { warnings } = buildPerfConfig(SCOPE, {
				loadModel: "fixed",
				duration: "60",
			});

			expect(warnings).toContain(
				"--duration is ignored with --load-model fixed.",
			);
		});

		it.each(["duration", "rampup", "combined"])(
			"warns that --iterations is ignored for the %s load model",
			(loadModel) => {
				const { warnings } = buildPerfConfig(SCOPE, {
					loadModel,
					iterations: "5",
				});

				expect(warnings).toEqual([
					`--iterations is ignored with --load-model ${loadModel}.`,
				]);
			},
		);

		it("does not warn about --iterations for the fixed load model", () => {
			const { warnings } = buildPerfConfig(SCOPE, {
				loadModel: "fixed",
				iterations: "5",
			});

			expect(warnings).toEqual([]);
		});

		it("does not warn about --duration for the combined load model", () => {
			const { warnings } = buildPerfConfig(SCOPE, {
				loadModel: "combined",
				duration: "60",
			});

			expect(warnings).toEqual([]);
		});

		it("does not warn about rampup flags for the combined load model", () => {
			const { warnings } = buildPerfConfig(SCOPE, {
				loadModel: "combined",
				rampupDuration: "30",
				rampupSteps: "2",
			});

			expect(warnings).toEqual([]);
		});

		it("does not warn about rampup flags for the rampup load model", () => {
			const { warnings } = buildPerfConfig(SCOPE, {
				loadModel: "rampup",
				rampupDuration: "30",
				rampupSteps: "2",
			});

			expect(warnings).toEqual([]);
		});
	});

	describe("warning accumulation", () => {
		it("collects warnings from multiple flags in one call", () => {
			const { warnings } = buildPerfConfig(SCOPE, {
				vus: "abc",
				iterations: "9999",
				thinkTime: "-1",
			});

			expect(warnings).toHaveLength(3);
		});
	});
});
