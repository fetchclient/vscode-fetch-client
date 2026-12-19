import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import * as fs from "fs/promises";
import * as path from "path";
import { resolveExportDirectory, writeReportFile, writeExportReport } from "../../../../fetch-client-cli/utils/export/report";
import { wrtieConsleError } from "../../../../fetch-client-cli/utils/logger";
import { ExportFormat } from "../../../../fetch-client-core/consts/export.consts";
import { slugify, timestampForFilename, buildExportReport, renderReport } from "../../../../fetch-client-core/helpers/exporters/reports/reportBuilder";
import { RunResult } from "../../../../fetch-client-core/types/cli.types";
import { ExportContext } from "../../../../fetch-client-core/types/export.types";

vi.mock(
	"../../../../fetch-client-core/helpers/exporters/reports/reportBuilder",
	() => ({
		buildExportReport: vi.fn(),
		renderReport: vi.fn(),
		slugify: vi.fn(),
		timestampForFilename: vi.fn(),
	}),
);
vi.mock("../../../../fetch-client-cli/config", () => ({
	cliConfig: { dbPath: "/home/user/.fetch-client" },
}));
vi.mock("../../../../fetch-client-core/consts/export.consts", () => ({
	EXTENSION_BY_FORMAT: { json: "json", csv: "csv", md: "md" },
}));
vi.mock("../../../../fetch-client-cli/utils/logger", () => ({
	wrtieConsleError: vi.fn(),
}));
vi.mock("fs/promises", () => ({
	mkdir: vi.fn(),
	writeFile: vi.fn(),
}));

const EXPORT_DIR_NAME = "fetch-client-exports";
const DEFAULT_DIR = path.join("/home/user/.fetch-client", EXPORT_DIR_NAME);
const TIMESTAMP = "20260101-120000";

const results = [{ name: "req-1" }] as unknown as RunResult[];
const context = { scope: "collection", name: "My API" } as ExportContext;
const format = "json" as ExportFormat;

describe("resolveExportDirectory", () => {
	it("returns the resolved custom path when one is provided", async () => {
		const result = await resolveExportDirectory("./my-exports");

		expect(result).toBe(path.resolve("./my-exports"));
	});

	it("returns an absolute custom path unchanged", async () => {
		const absolute = path.resolve("/tmp/exports");

		expect(await resolveExportDirectory(absolute)).toBe(absolute);
	});

	it("falls back to the export folder under cliConfig.dbPath when no custom path is given", async () => {
		expect(await resolveExportDirectory()).toBe(DEFAULT_DIR);
	});

	it("falls back to the default when customPath is an empty string", async () => {
		expect(await resolveExportDirectory("")).toBe(DEFAULT_DIR);
	});
});

describe("writeReportFile", () => {
	beforeEach(() => {
		vi.clearAllMocks();
		vi.mocked(slugify).mockImplementation((value: string) =>
			value.toLowerCase().replace(/\s+/g, "-"),
		);
		vi.mocked(timestampForFilename).mockReturnValue(TIMESTAMP);
		vi.mocked(fs.mkdir).mockResolvedValue(undefined);
		vi.mocked(fs.writeFile).mockResolvedValue(undefined);
	});

	it("creates the target directory recursively", async () => {
		await writeReportFile(
			"content",
			"json",
			{ scope: "collection", name: "My API", format: "json" },
			"/custom/dir",
		);

		expect(fs.mkdir).toHaveBeenCalledWith(path.resolve("/custom/dir"), {
			recursive: true,
		});
	});

	it("builds the file name from scope, slugified name, format, timestamp and extension", async () => {
		const filePath = await writeReportFile(
			"content",
			"csv",
			{ scope: "collection", name: "My API", format: "csv" },
			"/custom/dir",
		);

		expect(slugify).toHaveBeenCalledWith("My API");
		expect(filePath).toBe(
			path.join(
				path.resolve("/custom/dir"),
				`collection-my-api-csv-${TIMESTAMP}.csv`,
			),
		);
	});

	it("writes the content as UTF-8 to the computed path", async () => {
		const filePath = await writeReportFile(
			"hello",
			"md",
			{ scope: "env", name: "Dev", format: "md" },
			"/custom/dir",
		);

		expect(fs.writeFile).toHaveBeenCalledWith(filePath, "hello", "utf-8");
	});

	it("returns the written file path", async () => {
		const filePath = await writeReportFile(
			"content",
			"json",
			{ scope: "collection", name: "X", format: "json" },
			"/custom/dir",
		);

		expect(filePath.endsWith(`.json`)).toBe(true);
		expect(path.dirname(filePath)).toBe(path.resolve("/custom/dir"));
	});

	it("uses the default export directory when no custom path is given", async () => {
		await writeReportFile("content", "json", {
			scope: "collection",
			name: "X",
			format: "json",
		});

		expect(fs.mkdir).toHaveBeenCalledWith(DEFAULT_DIR, { recursive: true });
	});

	it("propagates errors thrown by writeFile", async () => {
		vi.mocked(fs.writeFile).mockRejectedValue(new Error("disk full"));

		await expect(
			writeReportFile("content", "json", {
				scope: "collection",
				name: "X",
				format: "json",
			}),
		).rejects.toThrow("disk full");
	});
});

describe("writeExportReport", () => {
	let exitSpy: ReturnType<typeof vi.spyOn>;

	beforeEach(() => {
		vi.clearAllMocks();
		exitSpy = vi
			.spyOn(process, "exit")
			.mockImplementation((() => undefined) as never);

		vi.mocked(buildExportReport).mockReturnValue({ title: "report" } as never);
		vi.mocked(renderReport).mockReturnValue("rendered-content");
		vi.mocked(slugify).mockImplementation((value: string) =>
			value.toLowerCase().replace(/\s+/g, "-"),
		);
		vi.mocked(timestampForFilename).mockReturnValue(TIMESTAMP);
		vi.mocked(fs.mkdir).mockResolvedValue(undefined);
		vi.mocked(fs.writeFile).mockResolvedValue(undefined);
	});

	afterEach(() => {
		exitSpy.mockRestore();
	});

	it("builds the report from the results and context", async () => {
		await writeExportReport(results, format, context, "/custom/dir");

		expect(buildExportReport).toHaveBeenCalledWith(results, context);
	});

	it("renders the built report in the requested format", async () => {
		const report = { title: "report" };
		vi.mocked(buildExportReport).mockReturnValue(report as never);

		await writeExportReport(results, format, context, "/custom/dir");

		expect(renderReport).toHaveBeenCalledWith(report, format);
	});

	it("creates the resolved directory recursively", async () => {
		await writeExportReport(results, format, context, "/custom/dir");

		expect(fs.mkdir).toHaveBeenCalledWith(path.resolve("/custom/dir"), {
			recursive: true,
		});
	});

	it("uses the default directory when no custom path is given", async () => {
		await writeExportReport(results, format, context);

		expect(fs.mkdir).toHaveBeenCalledWith(DEFAULT_DIR, { recursive: true });
	});

	it("names the file using scope, slugified name, format, timestamp and extension", async () => {
		const filePath = await writeExportReport(
			results,
			format,
			context,
			"/custom/dir",
		);

		expect(slugify).toHaveBeenCalledWith("My API");
		expect(path.basename(filePath)).toBe(
			`collection-my-api-json-${TIMESTAMP}.json`,
		);
	});

	it("writes the rendered content as UTF-8 to the computed path", async () => {
		const filePath = await writeExportReport(
			results,
			format,
			context,
			"/custom/dir",
		);

		expect(fs.writeFile).toHaveBeenCalledWith(
			filePath,
			"rendered-content",
			"utf-8",
		);
	});

	it("returns the path of the written file", async () => {
		const filePath = await writeExportReport(
			results,
			format,
			context,
			"/custom/dir",
		);

		expect(filePath).toBe(
			path.join(
				path.resolve("/custom/dir"),
				`collection-my-api-json-${TIMESTAMP}.json`,
			),
		);
	});

	it("logs the error and exits with code 1 when writing fails", async () => {
		const error = new Error("EACCES: permission denied");
		vi.mocked(fs.writeFile).mockRejectedValue(error);

		await writeExportReport(results, format, context, "/custom/dir");

		expect(wrtieConsleError).toHaveBeenCalledWith(error);
		expect(exitSpy).toHaveBeenCalledWith(1);
	});

	it("logs the error and exits when mkdir fails", async () => {
		const error = new Error("ENOSPC");
		vi.mocked(fs.mkdir).mockRejectedValue(error);

		await writeExportReport(results, format, context, "/custom/dir");

		expect(wrtieConsleError).toHaveBeenCalledWith(error);
		expect(exitSpy).toHaveBeenCalledWith(1);
	});

	it("logs and exits when report rendering throws", async () => {
		const error = new Error("render failed");
		vi.mocked(renderReport).mockImplementation(() => {
			throw error;
		});

		await writeExportReport(results, format, context, "/custom/dir");

		expect(wrtieConsleError).toHaveBeenCalledWith(error);
		expect(exitSpy).toHaveBeenCalledWith(1);
		expect(fs.writeFile).not.toHaveBeenCalled();
	});
});
