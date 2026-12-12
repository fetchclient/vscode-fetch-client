import { describe, it, expect } from "vitest";
import {
	computeVUsForWave,
	shouldStopTest,
	percentile,
} from "../../../../fetch-client-core/utils/performanceTestService/perfEngine";
import type { LoadModel } from "../../../../fetch-client-core/types/perfTest.types";

describe("computeVUsForWave", () => {
	it("should return target VUs for fixed load model", () => {
		expect(computeVUsForWave("fixed", 100, 500, 1000, 5)).toBe(100);
	});

	it("should return target VUs for duration load model", () => {
		expect(computeVUsForWave("duration", 100, 500, 1000, 5)).toBe(100);
	});

	it("should return target VUs when ramp-up duration is zero", () => {
		expect(computeVUsForWave("rampup", 100, 500, 0, 5)).toBe(100);
	});

	it("should return target VUs when ramp steps are zero", () => {
		expect(computeVUsForWave("rampup", 100, 500, 1000, 0)).toBe(100);
	});

	it("should return target VUs when ramp-up duration is negative", () => {
		expect(computeVUsForWave("rampup", 100, 500, -100, 5)).toBe(100);
	});

	it("should return target VUs when ramp steps are negative", () => {
		expect(computeVUsForWave("rampup", 100, 500, 1000, -5)).toBe(100);
	});

	it("should calculate first ramp-up step", () => {
		expect(computeVUsForWave("rampup", 100, 0, 1000, 5)).toBe(20);
	});

	it("should calculate second ramp-up step", () => {
		expect(computeVUsForWave("rampup", 100, 200, 1000, 5)).toBe(40);
	});

	it("should calculate middle ramp-up step", () => {
		expect(computeVUsForWave("rampup", 100, 400, 1000, 5)).toBe(60);
	});

	it("should calculate final ramp-up step", () => {
		expect(computeVUsForWave("rampup", 100, 800, 1000, 5)).toBe(100);
	});

	it("should return target VUs after ramp-up completes", () => {
		expect(computeVUsForWave("rampup", 100, 1500, 1000, 5)).toBe(100);
	});

	it("should return at least one VU during ramp-up", () => {
		expect(computeVUsForWave("rampup", 1, 0, 1000, 10)).toBe(1);
	});

	it("should round calculated VUs to the nearest integer", () => {
		expect(computeVUsForWave("rampup", 10, 0, 1000, 4)).toBe(3);
	});

	it("should return target VUs for combined model after ramp-up", () => {
		expect(computeVUsForWave("combined", 100, 1000, 1000, 5)).toBe(100);
	});

	it("should calculate VUs for combined model during ramp-up", () => {
		expect(computeVUsForWave("combined", 100, 400, 1000, 5)).toBe(60);
	});

	it("should cap calculated VUs at target VUs", () => {
		expect(computeVUsForWave("combined", 100, 2000, 1000, 5)).toBe(100);
	});

	it("should handle a single ramp-up step", () => {
		expect(computeVUsForWave("rampup", 50, 0, 1000, 1)).toBe(50);
	});
});

describe("shouldStopTest", () => {
	it("should stop fixed load test when wave index reaches iterations", () => {
		expect(shouldStopTest("fixed", 10, 0, 10, 5000, 1000)).toBe(true);
	});

	it("should not stop fixed load test before iterations complete", () => {
		expect(shouldStopTest("fixed", 9, 0, 10, 5000, 1000)).toBe(false);
	});

	it("should stop fixed load test when wave index exceeds iterations", () => {
		expect(shouldStopTest("fixed", 11, 0, 10, 5000, 1000)).toBe(true);
	});

	it("should stop duration test when elapsed time reaches test duration", () => {
		expect(shouldStopTest("duration", 0, 5000, 10, 5000, 1000)).toBe(true);
	});

	it("should not stop duration test before test duration", () => {
		expect(shouldStopTest("duration", 0, 4999, 10, 5000, 1000)).toBe(false);
	});

	it("should stop duration test when elapsed time exceeds test duration", () => {
		expect(shouldStopTest("duration", 0, 6000, 10, 5000, 1000)).toBe(true);
	});

	it("should stop rampup test when elapsed time reaches ramp-up duration", () => {
		expect(shouldStopTest("rampup", 0, 1000, 10, 5000, 1000)).toBe(true);
	});

	it("should not stop rampup test before ramp-up duration", () => {
		expect(shouldStopTest("rampup", 0, 999, 10, 5000, 1000)).toBe(false);
	});

	it("should stop rampup test when elapsed time exceeds ramp-up duration", () => {
		expect(shouldStopTest("rampup", 0, 1500, 10, 5000, 1000)).toBe(true);
	});

	it("should stop combined test when elapsed time reaches ramp-up plus test duration", () => {
		expect(shouldStopTest("combined", 0, 6000, 10, 5000, 1000)).toBe(true);
	});

	it("should not stop combined test before total duration", () => {
		expect(shouldStopTest("combined", 0, 5999, 10, 5000, 1000)).toBe(false);
	});

	it("should stop combined test when elapsed time exceeds total duration", () => {
		expect(shouldStopTest("combined", 0, 7000, 10, 5000, 1000)).toBe(true);
	});

	it("should return true for an unsupported load model", () => {
		expect(
			shouldStopTest("unsupported" as LoadModel, 0, 0, 10, 5000, 1000),
		).toBe(true);
	});

	it("should handle zero iterations for fixed load model", () => {
		expect(shouldStopTest("fixed", 0, 0, 0, 5000, 1000)).toBe(true);
	});

	it("should handle zero duration for duration load model", () => {
		expect(shouldStopTest("duration", 0, 0, 10, 0, 1000)).toBe(true);
	});
});

describe("percentile", () => {
	it("should return zero for an empty array", () => {
		expect(percentile([], 50)).toBe(0);
	});

	it("should return the median for an odd number of values", () => {
		expect(percentile([10, 20, 30, 40, 50], 50)).toBe(30);
	});

	it("should return the nearest-rank percentile for an even number of values", () => {
		expect(percentile([10, 20, 30, 40], 50)).toBe(20);
	});

	it("should return the 90th percentile", () => {
		expect(percentile([10, 20, 30, 40, 50, 60, 70, 80, 90, 100], 90)).toBe(90);
	});

	it("should return the 95th percentile", () => {
		expect(percentile([10, 20, 30, 40, 50, 60, 70, 80, 90, 100], 95)).toBe(100);
	});

	it("should return the 99th percentile", () => {
		expect(percentile([10, 20, 30, 40, 50, 60, 70, 80, 90, 100], 99)).toBe(100);
	});

	it("should return the minimum value for the 0th percentile", () => {
		expect(percentile([10, 20, 30, 40, 50], 0)).toBe(10);
	});

	it("should return the maximum value for the 100th percentile", () => {
		expect(percentile([10, 20, 30, 40, 50], 100)).toBe(50);
	});

	it("should clamp negative percentiles to the minimum value", () => {
		expect(percentile([10, 20, 30, 40, 50], -10)).toBe(10);
	});

	it("should clamp percentiles above 100 to the maximum value", () => {
		expect(percentile([10, 20, 30, 40, 50], 110)).toBe(50);
	});

	it("should return the only value for a single-element array", () => {
		expect(percentile([42], 50)).toBe(42);
	});

	it("should handle duplicate values", () => {
		expect(percentile([10, 10, 20, 20, 30], 50)).toBe(20);
	});

	it("should handle decimal values", () => {
		expect(percentile([1.5, 2.5, 3.5, 4.5], 50)).toBe(2.5);
	});

	it("should handle zero values", () => {
		expect(percentile([0, 10, 20, 30, 40], 50)).toBe(20);
	});

	it("should handle negative values", () => {
		expect(percentile([-50, -30, -10, 0, 10], 50)).toBe(-10);
	});
});
