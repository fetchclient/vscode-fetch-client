import { appendFile, stat, writeFile } from "fs/promises";
import { beforeEach, describe, expect, it, vi } from "vitest";
import {
	createLogFile,
	writeLog,
} from "../../../../fetch-client-core/helpers/logger/logger";
import { formatDate } from "../../../../fetch-client-core/helpers/dateTime.helper";
import { getExtDbPath } from "../../../../fetch-client-core/db/dbHelper";
import { logPath } from "../../../../fetch-client-core/helpers/logger/constants";
import { writeFileSync } from "fs";
import path from "path";
import type { Stats } from "fs";

vi.mock("fs/promises", () => ({
	appendFile: vi.fn(),
	stat: vi.fn(),
	writeFile: vi.fn(),
}));

vi.mock("fs", () => ({
	writeFileSync: vi.fn(),
}));

vi.mock("../../../../fetch-client-core/db/dbHelper", () => ({
	getExtDbPath: vi.fn(() => "/ext/db"),
}));

vi.mock("../../../../fetch-client-core/helpers/dateTime.helper", () => ({
	formatDate: vi.fn(() => "2026-01-01 10:00:00"),
}));

vi.mock("../../../../fetch-client-core/helpers/logger/constants", () => ({
	logPath: "app.log",
}));

const MB = 1024 * 1024;
const expectedLogPath = path.resolve("/ext/db", "app.log");

const statWithSize = (size: number) => ({ size }) as unknown as Stats;

describe("createLogFile", () => {
	beforeEach(() => {
		vi.clearAllMocks();
	});

	it("creates an empty log file at the resolved log path", () => {
		createLogFile();

		expect(writeFileSync).toHaveBeenCalledTimes(1);
		expect(writeFileSync).toHaveBeenCalledWith(expectedLogPath, "");
	});

	it("resolves the path using getExtDbPath and logPath", () => {
		createLogFile();

		expect(getExtDbPath).toHaveBeenCalled();
		expect(writeFileSync).toHaveBeenCalledWith(
			path.resolve(getExtDbPath(), logPath),
			"",
		);
	});
});

describe("writeLog", () => {
	beforeEach(() => {
		vi.clearAllMocks();
		vi.mocked(stat).mockResolvedValue(statWithSize(0));
		vi.mocked(appendFile).mockResolvedValue(undefined);
		vi.mocked(writeFile).mockResolvedValue(undefined);
	});

	it("appends a timestamped, newline-wrapped error message", async () => {
		await writeLog(new Error("boom"));

		expect(formatDate).toHaveBeenCalled();
		expect(appendFile).toHaveBeenCalledWith(
			expectedLogPath,
			"\n2026-01-01 10:00:00  Error: boom\n",
		);
	});

	it("converts non-Error values to strings", async () => {
		await writeLog("plain string failure");

		expect(appendFile).toHaveBeenCalledWith(
			expectedLogPath,
			"\n2026-01-01 10:00:00  plain string failure\n",
		);
	});

	it("does not clear the log when it is under the size limit", async () => {
		vi.mocked(stat).mockResolvedValue(statWithSize(MB / 2));

		await writeLog(new Error("small"));

		expect(writeFile).not.toHaveBeenCalled();
		expect(appendFile).toHaveBeenCalledTimes(1);
	});

	it("does not clear the log when it is exactly at the size limit", async () => {
		vi.mocked(stat).mockResolvedValue(statWithSize(MB));

		await writeLog(new Error("edge"));

		expect(writeFile).not.toHaveBeenCalled();
		expect(appendFile).toHaveBeenCalledTimes(1);
	});

	it("clears the log before appending when it exceeds the size limit", async () => {
		vi.mocked(stat).mockResolvedValue(statWithSize(MB + 1));
		const callOrder: string[] = [];
		vi.mocked(writeFile).mockImplementation(async () => {
			callOrder.push("writeFile");
		});
		vi.mocked(appendFile).mockImplementation(async () => {
			callOrder.push("appendFile");
		});

		await writeLog(new Error("after rotation"));

		expect(writeFile).toHaveBeenCalledWith(expectedLogPath, "");
		expect(callOrder).toEqual(["writeFile", "appendFile"]);
		expect(appendFile).toHaveBeenCalledWith(
			expectedLogPath,
			"\n2026-01-01 10:00:00  Error: after rotation\n",
		);
	});

	it("still appends when the log file does not exist yet", async () => {
		vi.mocked(stat).mockRejectedValue(
			Object.assign(new Error("ENOENT"), { code: "ENOENT" }),
		);

		await writeLog(new Error("first entry"));

		expect(writeFile).not.toHaveBeenCalled();
		expect(appendFile).toHaveBeenCalledWith(
			expectedLogPath,
			"\n2026-01-01 10:00:00  Error: first entry\n",
		);
	});

	it("swallows errors from appendFile without throwing", async () => {
		vi.mocked(appendFile).mockRejectedValue(new Error("disk full"));

		await expect(writeLog(new Error("x"))).resolves.toBeUndefined();
	});

	it("still appends when rotation fails, because clearLogIfOversized swallows the error", async () => {
		vi.mocked(stat).mockResolvedValue(statWithSize(2 * MB));
		vi.mocked(writeFile).mockRejectedValue(new Error("permission denied"));

		await expect(writeLog(new Error("x"))).resolves.toBeUndefined();

		expect(writeFile).toHaveBeenCalledWith(expectedLogPath, "");
		expect(appendFile).toHaveBeenCalledWith(
			expectedLogPath,
			"\n2026-01-01 10:00:00  Error: x\n",
		);
	});
});
