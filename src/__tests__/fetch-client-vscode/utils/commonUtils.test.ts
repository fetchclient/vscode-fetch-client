import fs from "fs";
import path from "path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { writeLog } from "../../../fetch-client-core/helpers/logger/logger";
import { backupFile } from "../../../fetch-client-vscode/utils/commonUtils";

vi.mock("fs", () => ({
	default: {
		existsSync: vi.fn(),
		mkdirSync: vi.fn(),
		copyFileSync: vi.fn(),
	},
}));

vi.mock("../../../fetch-client-core/helpers/logger/logger", () => ({
	writeLog: vi.fn(),
}));

const TS = "2026-01-02T03-04-05-678Z";
const SRC = "/data/report.json";
const DIR = "/backups";

const existingPaths = (...paths: string[]) =>
	vi.mocked(fs.existsSync).mockImplementation((p) => paths.includes(String(p)));

beforeEach(() => {
	vi.clearAllMocks();
	vi.useFakeTimers();
	vi.setSystemTime(new Date("2026-01-02T03:04:05.678Z"));
});

afterEach(() => {
	vi.useRealTimers();
});

describe("backupFile", () => {
	it("returns an empty string and does nothing when the source is missing", () => {
		existingPaths();

		expect(backupFile(SRC, DIR)).toBe("");
		expect(fs.mkdirSync).not.toHaveBeenCalled();
		expect(fs.copyFileSync).not.toHaveBeenCalled();
		expect(writeLog).not.toHaveBeenCalled();
	});

	it("creates the backup directory recursively when it is missing", () => {
		existingPaths(SRC);

		backupFile(SRC, DIR);

		expect(fs.mkdirSync).toHaveBeenCalledWith(DIR, { recursive: true });
	});

	it("does not recreate an existing backup directory", () => {
		existingPaths(SRC, DIR);

		backupFile(SRC, DIR);

		expect(fs.mkdirSync).not.toHaveBeenCalled();
	});

	it("copies to a timestamped name that keeps the extension", () => {
		existingPaths(SRC, DIR);
		const expected = path.join(DIR, `report_${TS}.json`);

		expect(backupFile(SRC, DIR)).toBe(expected);
		expect(fs.copyFileSync).toHaveBeenCalledWith(SRC, expected);
	});

	it("keeps only the last extension for multi-dot names", () => {
		existingPaths("/data/archive.tar.gz", DIR);

		expect(backupFile("/data/archive.tar.gz", DIR)).toBe(
			path.join(DIR, `archive.tar_${TS}.gz`),
		);
	});

	it("appends the timestamp with no extension when the file has none", () => {
		existingPaths("/data/LICENSE", DIR);

		expect(backupFile("/data/LICENSE", DIR)).toBe(
			path.join(DIR, `LICENSE_${TS}`),
		);
	});

	it("logs the source and destination paths", () => {
		existingPaths(SRC, DIR);
		const expected = path.join(DIR, `report_${TS}.json`);

		backupFile(SRC, DIR);

		expect(writeLog).toHaveBeenCalledWith(`Backed up: ${SRC} -> ${expected}`);
	});

	it("propagates copy errors and does not log a backup", () => {
		existingPaths(SRC, DIR);
		vi.mocked(fs.copyFileSync).mockImplementation(() => {
			throw new Error("EACCES");
		});

		expect(() => backupFile(SRC, DIR)).toThrow("EACCES");
		expect(writeLog).not.toHaveBeenCalled();
	});
});
