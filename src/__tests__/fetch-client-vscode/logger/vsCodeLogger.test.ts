import { beforeEach, describe, expect, it, vi } from "vitest";
import { VSCodeLogger } from "../../../fetch-client-vscode/logger/vsCodeLogger";

const vscodeMock = vi.hoisted(() => {
	const channel = {
		appendLine: vi.fn(),
		show: vi.fn(),
		hide: vi.fn(),
		dispose: vi.fn(),
	};
	return {
		channel,
		createOutputChannel: vi.fn(() => channel),
		showErrorMessage: vi.fn(),
	};
});

vi.mock("vscode", () => ({
	window: {
		createOutputChannel: vscodeMock.createOutputChannel,
		showErrorMessage: vscodeMock.showErrorMessage,
	},
}));

const { channel, createOutputChannel, showErrorMessage } = vscodeMock;

const lines = () => channel.appendLine.mock.calls.map((c) => c[0]);

beforeEach(() => {
	vi.clearAllMocks();
});

describe("VSCodeLogger", () => {
	describe("construction", () => {
		it("creates a log output channel named Fetch Client with log mode enabled", () => {
			new VSCodeLogger();

			expect(createOutputChannel).toHaveBeenCalledWith("Fetch Client", {
				log: true,
			});
		});
	});

	describe("showLog", () => {
		it("shows the channel on the first call", () => {
			const logger = new VSCodeLogger();

			logger.showLog();

			expect(channel.show).toHaveBeenCalledTimes(1);
			expect(channel.hide).not.toHaveBeenCalled();
		});

		it("hides the channel on the second call", () => {
			const logger = new VSCodeLogger();

			logger.showLog();
			logger.showLog();

			expect(channel.hide).toHaveBeenCalledTimes(1);
		});

		it("alternates between show and hide on each call", () => {
			const logger = new VSCodeLogger();

			logger.showLog();
			logger.showLog();
			logger.showLog();

			expect(channel.show).toHaveBeenCalledTimes(2);
			expect(channel.hide).toHaveBeenCalledTimes(1);
		});
	});

	describe("info and warn", () => {
		it.each(["info", "warn"])(
			"writes each argument on its own line for %s",
			(level) => {
				const logger = new VSCodeLogger();

				logger.log(level, "first", "second");

				expect(lines()).toEqual(["first", "second"]);
			},
		);

		it("does not write the category name", () => {
			const logger = new VSCodeLogger();

			logger.log("info", "message");

			expect(lines()).not.toContain("info");
		});

		it("writes nothing when there are no arguments", () => {
			const logger = new VSCodeLogger();

			logger.log("info");

			expect(channel.appendLine).not.toHaveBeenCalled();
		});

		it("does not show an error dialog", () => {
			const logger = new VSCodeLogger();

			logger.log("warn", "careful");

			expect(showErrorMessage).not.toHaveBeenCalled();
		});
	});

	describe("error", () => {
		it("writes the message to the channel and shows a modal error dialog", () => {
			const logger = new VSCodeLogger();

			logger.log("error", "Request failed");

			expect(lines()).toEqual(["Request failed"]);
			expect(showErrorMessage).toHaveBeenCalledWith("Request failed", {
				modal: true,
			});
		});

		it("joins multiple arguments with no separator", () => {
			const logger = new VSCodeLogger();

			logger.log("error", "Status ", 500, " on ", "/users");

			expect(lines()).toEqual(["Status 500 on /users"]);
			expect(showErrorMessage).toHaveBeenCalledWith("Status 500 on /users", {
				modal: true,
			});
		});

		it("formats object arguments before joining", () => {
			const logger = new VSCodeLogger();

			logger.log("error", { code: 401 });

			expect(lines()).toEqual(["code: 401\n"]);
		});

		it("does not write the category name", () => {
			const logger = new VSCodeLogger();

			logger.log("error", "boom");

			expect(lines()).not.toContain("error");
		});

		it("shows an empty dialog when called with no arguments", () => {
			const logger = new VSCodeLogger();

			logger.log("error");

			expect(lines()).toEqual([""]);
			expect(showErrorMessage).toHaveBeenCalledWith("", { modal: true });
		});
	});

	describe("category matching", () => {
		it.each(["INFO", "Warn", "ERROR"])(
			"matches the category %s regardless of case",
			(category) => {
				const logger = new VSCodeLogger();

				logger.log(category, "x");

				if (category.toLowerCase() === "error") {
					expect(showErrorMessage).toHaveBeenCalled();
				} else {
					expect(showErrorMessage).not.toHaveBeenCalled();
					expect(lines()).toEqual(["x"]);
				}
			},
		);

		it("treats an unknown category as a message and logs it with its arguments", () => {
			const logger = new VSCodeLogger();

			logger.log("Started", "step 1", "step 2");

			expect(lines()).toEqual(["Started", "step 1", "step 2"]);
			expect(showErrorMessage).not.toHaveBeenCalled();
		});

		it("logs an unknown category alone when there are no arguments", () => {
			const logger = new VSCodeLogger();

			logger.log("Done");

			expect(lines()).toEqual(["Done"]);
		});
	});

	describe("value formatting", () => {
		it("writes undefined and null as their names", () => {
			const logger = new VSCodeLogger();

			logger.log("info", undefined, null);

			expect(lines()).toEqual(["undefined", "null"]);
		});

		it("writes strings unchanged", () => {
			const logger = new VSCodeLogger();

			logger.log("info", "  spaced  ");

			expect(lines()).toEqual(["  spaced  "]);
		});

		it("writes numbers and booleans as text", () => {
			const logger = new VSCodeLogger();

			logger.log("info", 0, 42, false, true);

			expect(lines()).toEqual(["0", "42", "false", "true"]);
		});

		it("writes bigints and symbols through String()", () => {
			const logger = new VSCodeLogger();

			logger.log("info", 10n, Symbol("tag"));

			expect(lines()).toEqual(["10", "Symbol(tag)"]);
		});

		it("writes each property of an object as key: value with a trailing newline", () => {
			const logger = new VSCodeLogger();

			logger.log("info", { method: "GET", status: 200 });

			expect(lines()).toEqual(["method: GET\nstatus: 200\n"]);
		});

		it("writes an empty string for an empty object", () => {
			const logger = new VSCodeLogger();

			logger.log("info", {});

			expect(lines()).toEqual([""]);
		});

		it("writes nested objects as [object Object]", () => {
			const logger = new VSCodeLogger();

			logger.log("info", { headers: { accept: "json" } });

			expect(lines()).toEqual(["headers: [object Object]\n"]);
		});

		it("writes array indexes as keys", () => {
			const logger = new VSCodeLogger();

			logger.log("info", ["a", "b"]);

			expect(lines()).toEqual(["0: a\n1: b\n"]);
		});
	});

	describe("dispose", () => {
		it("disposes the output channel", () => {
			const logger = new VSCodeLogger();

			logger.dispose();

			expect(channel.dispose).toHaveBeenCalledTimes(1);
		});
	});
});
