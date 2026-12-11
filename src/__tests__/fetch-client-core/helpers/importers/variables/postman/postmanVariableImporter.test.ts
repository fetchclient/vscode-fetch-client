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

vi.mock(
	"../../../../../../fetch-client-core/helpers/logger/logger",
	() => ({
		writeLog: vi.fn(),
	}),
);

vi.mock("uuid", () => ({
	v4: vi.fn(() => "mock-uuid-456"),
}));

import { ImportPostmanVariables } from "../../../../../../fetch-client-core/helpers/importers/variables/postman/postmanVariableImporter";
import { writeLog } from "../../../../../../fetch-client-core/helpers/logger/logger";
import { getVariableEncryptionConfiguration } from "../../../../../../fetch-client-core/utils/commonConfig";
import { getVariableEncryptionKey } from "../../../../../../fetch-client-core/utils/vscodeConfig";
import { FCCipher } from "../../../../../../fetch-client-packages/crypto";

describe("ImportPostmanVariables", () => {
	const mockGetEncryptConfig = vi.mocked(getVariableEncryptionConfiguration);
	const mockGetEncryptKey = vi.mocked(getVariableEncryptionKey);
	const mockWriteLog = vi.mocked(writeLog);

	beforeEach(() => {
		vi.clearAllMocks();
		mockGetEncryptConfig.mockReturnValue(false);
		mockGetEncryptKey.mockReturnValue("test-secret-key-1234567890123456");
	});

	it("imports Postman environment variables without encryption and skips empty keys", () => {
		const input = JSON.stringify({
			id: "pm-1",
			name: "Dev Environment",
			_postman_variable_scope: "environment",
			_postman_exported_at: "2026-01-01T00:00:00.000Z",
			_postman_exported_using: "Postman/10.0.0",
			values: [
				{ key: "host", value: "https://dev.example.com", enabled: true },
				{ key: "", value: "ignored", enabled: true },
				{ key: "debug", value: "false", enabled: false },
			],
		});

		const result = ImportPostmanVariables(input);

		expect(result).toEqual({
			id: "mock-uuid-456",
			createdTime: "2026-01-01 00:00:00",
			modifiedTime: "2026-01-01 00:00:00",
			name: "Dev Environment",
			isActive: true,
			data: [
				{
					isChecked: true,
					key: "host",
					value: "https://dev.example.com",
				},
				{
					isChecked: false,
					key: "debug",
					value: "false",
				},
			],
		});
	});

	it("encrypts variable values when variable encryption is enabled", () => {
		const key = "test-secret-key-1234567890123456";
		mockGetEncryptConfig.mockReturnValue(true);
		mockGetEncryptKey.mockReturnValue(key);

		const input = JSON.stringify({
			id: "pm-2",
			name: "Prod Environment",
			_postman_variable_scope: "environment",
			_postman_exported_at: "2026-01-01T00:00:00.000Z",
			_postman_exported_using: "Postman/10.0.0",
			values: [{ key: "apiToken", value: "secret-val", enabled: true }],
		});

		const result = ImportPostmanVariables(input);
		const cipher = new FCCipher(key);

		expect(result.data).toHaveLength(1);
		expect(result.data[0].value).not.toBe("secret-val");
		expect(cipher.DecryptData(result.data[0].value)).toBe("secret-val");
	});

	it("throws and logs an error when Postman metadata is invalid", () => {
		const invalidExporter = JSON.stringify({
			id: "pm-3",
			name: "Invalid",
			_postman_variable_scope: "environment",
			_postman_exported_using: "OtherTool/1.0",
			values: [],
		});

		expect(() => ImportPostmanVariables(invalidExporter)).toThrow(
			"Could not import the variable - Invalid data.",
		);
		expect(mockWriteLog).toHaveBeenCalledTimes(1);

		const invalidScope = JSON.stringify({
			id: "pm-4",
			name: "Invalid",
			_postman_variable_scope: "globals",
			_postman_exported_using: "Postman/10.0.0",
			values: [],
		});

		expect(() => ImportPostmanVariables(invalidScope)).toThrow(
			"Could not import the variable - Invalid data.",
		);
		expect(mockWriteLog).toHaveBeenCalledTimes(2);
	});

	it("throws on invalid JSON input", () => {
		expect(() => ImportPostmanVariables("not json")).toThrow();
	});
});
