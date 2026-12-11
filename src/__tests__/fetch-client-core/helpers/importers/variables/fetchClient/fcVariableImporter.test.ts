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
	v4: vi.fn(() => "mock-uuid-789"),
}));

import { ImportFCVariable } from "../../../../../../fetch-client-core/helpers/importers/variables/fetchClient/fcVariableImporter";
import { getVariableEncryptionConfiguration } from "../../../../../../fetch-client-core/utils/commonConfig";
import { getVariableEncryptionKey } from "../../../../../../fetch-client-core/utils/vscodeConfig";
import { FCCipher } from "../../../../../../fetch-client-packages/crypto";

describe("ImportFCVariable", () => {
	const mockGetEncryptConfig = vi.mocked(getVariableEncryptionConfiguration);
	const mockGetEncryptKey = vi.mocked(getVariableEncryptionKey);

	beforeEach(() => {
		vi.clearAllMocks();
		mockGetEncryptConfig.mockReturnValue(false);
		mockGetEncryptKey.mockReturnValue("local-encrypt-key-12345678901234");
	});

	it("imports plain variables when secretVariables and encryption are both disabled", () => {
		const input = JSON.stringify({
			name: "Local",
			isActive: true,
			secretVariables: false,
			data: [{ isChecked: true, key: "baseUrl", value: "http://localhost:3000" }],
		});

		const result = ImportFCVariable(input, "");

		expect(result).toEqual({
			id: "mock-uuid-789",
			createdTime: "2026-01-01 00:00:00",
			modifiedTime: "2026-01-01 00:00:00",
			name: "Local",
			isActive: true,
			data: [
				{ isChecked: true, key: "baseUrl", value: "http://localhost:3000" },
			],
		});
	});

	it("decrypts secretVariables using decryptKey when local encryption is disabled", () => {
		const exportKey = "export-decrypt-key-1234567890123";
		const encryptedValue = new FCCipher(exportKey).EncryptData("my-api-secret");

		const input = JSON.stringify({
			name: "Shared",
			isActive: false,
			secretVariables: true,
			data: [{ isChecked: true, key: "apiSecret", value: encryptedValue }],
		});

		const result = ImportFCVariable(input, exportKey);

		expect(result.isActive).toBe(false);
		expect(result.data[0].value).toBe("my-api-secret");
	});

	it("encrypts plain variables using local encryption key when encryption is enabled", () => {
		const localKey = "local-encrypt-key-12345678901234";
		mockGetEncryptConfig.mockReturnValue(true);
		mockGetEncryptKey.mockReturnValue(localKey);

		const input = JSON.stringify({
			name: "EncryptedLocal",
			isActive: true,
			secretVariables: false,
			data: [{ isChecked: true, key: "token", value: "plain-token" }],
		});

		const result = ImportFCVariable(input, "");

		expect(result.data[0].value).not.toBe("plain-token");
		expect(new FCCipher(localKey).DecryptData(result.data[0].value)).toBe(
			"plain-token",
		);
	});

	it("decrypts with decryptKey and re-encrypts with local key when both are enabled", () => {
		const exportKey = "export-decrypt-key-1234567890123";
		const localKey = "local-encrypt-key-12345678901234";
		mockGetEncryptConfig.mockReturnValue(true);
		mockGetEncryptKey.mockReturnValue(localKey);

		const encryptedExport = new FCCipher(exportKey).EncryptData("rotated-key");
		const input = JSON.stringify({
			name: "ReEncrypted",
			isActive: true,
			secretVariables: true,
			data: [{ isChecked: true, key: "secret", value: encryptedExport }],
		});

		const result = ImportFCVariable(input, exportKey);

		expect(result.data[0].value).not.toBe(encryptedExport);
		expect(result.data[0].value).not.toBe("rotated-key");
		expect(new FCCipher(localKey).DecryptData(result.data[0].value)).toBe(
			"rotated-key",
		);
	});

	it("throws on invalid JSON input", () => {
		expect(() => ImportFCVariable("{bad", "key")).toThrow();
	});
});
