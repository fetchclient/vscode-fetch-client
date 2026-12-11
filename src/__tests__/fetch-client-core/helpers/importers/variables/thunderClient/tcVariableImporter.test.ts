import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock(
	"../../../../../../fetch-client-core/utils/commonConfig",
	() => ({
		getVariableEncryptionConfiguration: vi.fn(),
	}),
);

vi.mock(
	"../../../../../../fetch-client-core/utils/vscodeConfig",
	() => ({
		getVariableEncryptionKey: vi.fn(),
	}),
);

vi.mock(
	"../../../../../../fetch-client-core/helpers/dateTime.helper",
	() => ({
		formatDate: vi.fn(() => "2026-01-01 00:00:00"),
	}),
);

vi.mock("uuid", () => ({
	v4: vi.fn(() => "mock-uuid-123"),
}));

import { ImporTCVariable } from "../../../../../../fetch-client-core/helpers/importers/variables/thunderClient/tcVariableImporter";
import { getVariableEncryptionConfiguration } from "../../../../../../fetch-client-core/utils/commonConfig";
import { getVariableEncryptionKey } from "../../../../../../fetch-client-core/utils/vscodeConfig";
import { FCCipher } from "../../../../../../fetch-client-packages/crypto";

describe("ImporTCVariable", () => {
	const mockGetEncryptConfig = vi.mocked(getVariableEncryptionConfiguration);
	const mockGetEncryptKey = vi.mocked(getVariableEncryptionKey);

	beforeEach(() => {
		vi.clearAllMocks();
		mockGetEncryptConfig.mockReturnValue(false);
		mockGetEncryptKey.mockReturnValue("test-secret-key-1234567890123456");
	});

	it("imports Thunder Client variables without encryption and skips empty names", () => {
		const input = JSON.stringify({
			clientName: "Thunder Client",
			environmentName: "Staging",
			environmentId: "env-1",
			dateExported: "2026-01-01",
			version: "1.2",
			ref: "",
			variables: [
				{ name: "baseUrl", value: "https://staging.example.com" },
				{ name: "", value: "ignored" },
				{ name: "apiKey", value: "abc-123" },
			],
		});

		const result = ImporTCVariable(input);

		expect(result).toEqual({
			id: "mock-uuid-123",
			createdTime: "2026-01-01 00:00:00",
			modifiedTime: "2026-01-01 00:00:00",
			name: "Staging",
			isActive: true,
			data: [
				{
					isChecked: true,
					key: "baseUrl",
					value: "https://staging.example.com",
				},
				{
					isChecked: true,
					key: "apiKey",
					value: "abc-123",
				},
			],
		});
	});

	it("encrypts variable values when variable encryption is enabled", () => {
		const key = "test-secret-key-1234567890123456";
		mockGetEncryptConfig.mockReturnValue(true);
		mockGetEncryptKey.mockReturnValue(key);

		const input = JSON.stringify({
			clientName: "Thunder Client",
			environmentName: "Prod",
			environmentId: "env-2",
			dateExported: "2026-01-01",
			version: "1.2",
			ref: "",
			variables: [{ name: "token", value: "super-secret" }],
		});

		const result = ImporTCVariable(input);
		const cipher = new FCCipher(key);

		expect(result.data).toHaveLength(1);
		expect(result.data[0].key).toBe("token");
		expect(result.data[0].value).not.toBe("super-secret");
		expect(cipher.DecryptData(result.data[0].value)).toBe("super-secret");
	});

	it("returns empty data array when variables field is missing", () => {
		const input = JSON.stringify({
			clientName: "Thunder Client",
			environmentName: "Empty",
			environmentId: "env-3",
			dateExported: "2026-01-01",
			version: "1.2",
			ref: "",
		});

		const result = ImporTCVariable(input);
		expect(result.name).toBe("Empty");
		expect(result.data).toEqual([]);
	});

	it("throws on invalid JSON input", () => {
		expect(() => ImporTCVariable("{invalid json")).toThrow();
	});
});
