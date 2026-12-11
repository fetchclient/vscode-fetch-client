import { afterEach, describe, expect, it, vi } from "vitest";
import {
	formatDate,
	formatDateWithMs,
	getDays,
	GetResponseTime,
} from "../../../fetch-client-core/helpers/dateTime.helper";

afterEach(() => {
	vi.useRealTimers();
});

describe("formatDate", () => {
	it("formats a provided date string with zero-padded components", () => {
		expect(formatDate("2026-01-05T07:08:09")).toBe("05-Jan-2026 07:08:09");
		expect(formatDate("2026-12-25T15:30:45")).toBe("25-Dec-2026 15:30:45");
	});

	it("uses the current date when no value is provided", () => {
		vi.useFakeTimers();
		vi.setSystemTime(new Date(2026, 2, 9, 4, 5, 6));

		expect(formatDate()).toBe("09-Mar-2026 04:05:06");
	});
});

describe("formatDateWithMs", () => {
	it("formats a provided date string including 4-digit padded milliseconds", () => {
		expect(formatDateWithMs("2026-03-05T07:08:09.042")).toBe(
			"05-Mar-2026 07:08:09:0042",
		);
	});

	it("uses the current date when no value is provided", () => {
		vi.useFakeTimers();
		vi.setSystemTime(new Date(2026, 10, 9, 4, 5, 6, 7));

		expect(formatDateWithMs()).toBe("09-Nov-2026 04:05:06:0007");
	});
});

describe("getDays", () => {
	const reference = new Date(2026, 6, 20, 12, 0, 0); // 2026-07-20

	it("returns Today when both dates fall on the same day", () => {
		expect(getDays("2026-07-20T00:00:00", reference)).toBe("Today");
	});

	it("returns Yesterday when the difference is 1 day", () => {
		expect(getDays("2026-07-19T00:00:00", reference)).toBe("Yesterday");
	});

	it("returns days ago for differences between 2 and 7 days", () => {
		expect(getDays("2026-07-15T00:00:00", reference)).toBe("5 days ago");
		expect(getDays("2026-07-13T00:00:00", reference)).toBe("7 days ago");
	});

	it("returns weeks ago for differences between 8 and 30 days", () => {
		expect(getDays("2026-07-12T00:00:00", reference)).toBe("1 week ago");
		expect(getDays("2026-07-06T00:00:00", reference)).toBe("2 weeks ago");
	});

	it("returns months ago for differences between 31 and 365 days", () => {
		expect(getDays("2026-06-19T00:00:00", reference)).toBe("1 month ago");
		expect(getDays("2026-05-16T00:00:00", reference)).toBe("2 months ago");
	});

	it("returns years ago for differences greater than 365 days", () => {
		expect(getDays("2025-07-19T00:00:00", reference)).toBe("1 year ago");
		expect(getDays("2024-07-18T00:00:00", reference)).toBe("2 years ago");
	});
});

describe("GetResponseTime", () => {
	it("returns an empty string for zero or negative durations", () => {
		expect(GetResponseTime(0)).toBe("");
		expect(GetResponseTime(-50)).toBe("");
	});

	it("formats sub-second durations in milliseconds", () => {
		expect(GetResponseTime(450)).toBe("450 ms");
	});

	it("formats durations of at least one second in seconds", () => {
		expect(GetResponseTime(1250)).toBe("1.250 secs");
	});

	it("formats durations of at least one minute in minutes", () => {
		expect(GetResponseTime(65432)).toBe("1:5.432 mins");
	});
});
