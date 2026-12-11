import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock(
	"../../../../../../fetch-client-core/helpers/dateTime.helper",
	() => ({
		formatDate: vi.fn(() => "2026-01-01 00:00:00"),
	}),
);

import {
	IRawImportRequest,
	buildHistoryEntry,
} from "../../../../../../fetch-client-core/helpers/importers/collections/fetchClient/utils";
import { formatDate } from "../../../../../../fetch-client-core/helpers/dateTime.helper";

describe("buildHistoryEntry", () => {
	const mockFormatDate = vi.mocked(formatDate);

	beforeEach(() => {
		vi.clearAllMocks();
		mockFormatDate.mockReturnValue("2026-01-01 00:00:00");
	});

	it("builds an IHistory entry from id and request metadata", () => {
		const req = {
			id: "old-req-id",
			name: "Get Users",
			method: "get",
			url: "https://api.example.com/users",
			createdTime: "2025-01-01 00:00:00",
			modifiedTime: "2025-01-01 00:00:00",
			notes: "Should not be included",
		} as unknown as IRawImportRequest;

		const result = buildHistoryEntry("new-req-id", req);

		expect(result).toEqual({
			id: "new-req-id",
			method: "get",
			name: "Get Users",
			url: "https://api.example.com/users",
			createdTime: "2026-01-01 00:00:00",
			modifiedTime: "2026-01-01 00:00:00",
		});
		expect(mockFormatDate).toHaveBeenCalledTimes(2);
	});
});
