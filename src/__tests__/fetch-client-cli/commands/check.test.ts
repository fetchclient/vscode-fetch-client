import { describe, it, expect, vi, beforeEach } from "vitest";
import { existsSync, statSync } from "fs";
import {
	mainDBPath,
	collectionDBPath,
	historyDBPath,
	variableDBPath,
	cookieDBPath,
	responseDBPath,
	getExtDbPath,
} from "../../../fetch-client-core/db/dbHelper";
import {
	printSection,
	printTable,
} from "../../../fetch-client-cli/utils/display";
import { writeConsoleLog } from "../../../fetch-client-cli/utils/logger";
import { checkDbFiles } from "../../../fetch-client-cli/commands/check";

vi.mock("fs", () => ({
	existsSync: vi.fn(),
	statSync: vi.fn(),
}));

vi.mock("../../../fetch-client-core/db/dbHelper", () => ({
	mainDBPath: vi.fn(),
	collectionDBPath: vi.fn(),
	historyDBPath: vi.fn(),
	variableDBPath: vi.fn(),
	cookieDBPath: vi.fn(),
	responseDBPath: vi.fn(),
	getExtDbPath: vi.fn(),
}));

vi.mock("../../../fetch-client-cli/utils/display", () => ({
	printSection: vi.fn(),
	printTable: vi.fn(),
}));

vi.mock("../../../fetch-client-cli/utils/logger", () => ({
	writeConsoleLog: vi.fn(),
}));

const strip = (s: string) => s.replace(/\x1b\[[0-9;]*m/g, "");

/** Visible text of every writeConsoleLog call. */
const logged = () =>
	vi.mocked(writeConsoleLog).mock.calls.map((c) => strip(String(c[0])));

/** Table rows passed to printTable, with ANSI codes removed. */
const tableRows = () =>
	vi.mocked(printTable).mock.calls[0][0].map((row) => row.map(strip));

describe("checkDbFiles", () => {
	beforeEach(() => {
		vi.clearAllMocks();

		vi.mocked(getExtDbPath).mockReturnValue("/db");
		vi.mocked(mainDBPath).mockReturnValue("/db/main.db");
		vi.mocked(collectionDBPath).mockReturnValue("/db/collection.db");
		vi.mocked(historyDBPath).mockReturnValue("/db/history.db");
		vi.mocked(variableDBPath).mockReturnValue("/db/variable.db");
		vi.mocked(cookieDBPath).mockReturnValue("/db/cookie.db");
		vi.mocked(responseDBPath).mockReturnValue("/db/response.db");

		vi.mocked(existsSync).mockReturnValue(true);
		vi.mocked(statSync).mockReturnValue({ size: 1024 } as never);
	});

	describe("header", () => {
		it("prints the section title", () => {
			checkDbFiles();

			expect(printSection).toHaveBeenCalledWith("Fetch Client DB Check");
		});

		it("prints the DB directory", () => {
			checkDbFiles();

			expect(logged()[0]).toContain("DB directory: /db");
		});
	});

	describe("table", () => {
		it("prints a header row followed by one row per DB file", () => {
			checkDbFiles();

			const rows = tableRows();
			expect(rows).toHaveLength(7);
			expect(rows[0]).toEqual(["File", "Path", "Status", "Size"]);
			expect(rows.slice(1).map((r) => r[0])).toEqual([
				"Main DB",
				"Collections DB",
				"History DB",
				"Variables DB",
				"Cookies DB",
				"Response DB",
			]);
		});

		it("shows each file's path", () => {
			checkDbFiles();

			expect(tableRows()[1][1]).toBe("/db/main.db");
			expect(tableRows()[3][1]).toBe("/db/history.db");
		});

		it("checks each DB file exactly once", () => {
			checkDbFiles();

			expect(existsSync).toHaveBeenCalledTimes(6);
			expect(existsSync).toHaveBeenCalledWith("/db/main.db");
			expect(existsSync).toHaveBeenCalledWith("/db/response.db");
		});

		it("marks existing files as found and shows their size in KB", () => {
			vi.mocked(statSync).mockReturnValue({ size: 1536 } as never);

			checkDbFiles();

			const row = tableRows()[1];
			expect(row[2]).toBe("✓ Found");
			expect(row[3]).toBe("1.5 KB");
		});

		it("marks missing files as missing, shows a dash for size, and does not stat them", () => {
			vi.mocked(existsSync).mockReturnValue(false);

			checkDbFiles();

			const row = tableRows()[1];
			expect(row[2]).toBe("✗ Missing");
			expect(row[3]).toBe("-");
			expect(statSync).not.toHaveBeenCalled();
		});

		it("stats only the files that exist", () => {
			vi.mocked(existsSync).mockImplementation((p) => p !== "/db/history.db");

			checkDbFiles();

			expect(statSync).toHaveBeenCalledTimes(5);
			expect(statSync).not.toHaveBeenCalledWith("/db/history.db");
		});
	});

	describe("summary message", () => {
		it("reports that all DB files are present when none are missing", () => {
			checkDbFiles();

			expect(logged()).toContain("  All DB files are present.");
		});

		it("reports missing files and explains they are created automatically", () => {
			vi.mocked(existsSync).mockImplementation((p) => p !== "/db/cookie.db");

			checkDbFiles();

			const text = logged();
			expect(text).toContain("  One or more DB files are missing.");
			expect(text).toContain(
				"  Missing files will be created automatically when the VS Code extension runs.",
			);
			expect(text).not.toContain("  All DB files are present.");
		});

		it("reports missing files when every file is absent", () => {
			vi.mocked(existsSync).mockReturnValue(false);

			checkDbFiles();

			expect(logged()).toContain("  One or more DB files are missing.");
		});
	});
});
