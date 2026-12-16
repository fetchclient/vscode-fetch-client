import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ITableData } from "../../../fetch-client-core/types/common.types";
import { FCCipher } from "../../../fetch-client-packages/crypto/index";

describe("FCCipher", () => {
	const secretKey = "test-secret-key";
	let cipher: FCCipher;
	let consoleSpy: ReturnType<typeof vi.spyOn>;

	const createRecord = (value: string): ITableData =>
		({
			key: `key-${value}`,
			value,
		}) as ITableData;

	beforeEach(() => {
		cipher = new FCCipher(secretKey);
		consoleSpy = vi.spyOn(console, "log").mockImplementation(() => {});
	});

	afterEach(() => {
		vi.restoreAllMocks();
	});

	describe("EncryptData", () => {
		it("should encrypt plain text", () => {
			const result = cipher.EncryptData("Hello World");

			expect(result).toBeTruthy();
			expect(result).not.toBe("Hello World");
		});

		it("should return an encrypted value in Base64 format", () => {
			const result = cipher.EncryptData("Hello World");

			expect(() => Buffer.from(result, "base64")).not.toThrow();
			expect(Buffer.from(result, "base64").toString("utf8")).toMatch(
				/^[0-9a-f]+$/,
			);
		});

		it("should return the same encrypted value for the same input and key", () => {
			const first = cipher.EncryptData("Hello World");
			const second = cipher.EncryptData("Hello World");

			expect(first).toBe(second);
		});

		it("should return an empty string for empty input", () => {
			expect(cipher.EncryptData("")).toBe("");
		});

		it("should return an empty string for whitespace-only input", () => {
			expect(cipher.EncryptData("   \t\n  ")).toBe("");
		});

		it("should trim input before encryption", () => {
			const encrypted = cipher.EncryptData("  Hello World  ");
			const expected = cipher.EncryptData("Hello World");

			expect(encrypted).toBe(expected);
		});

		it("should encrypt special characters", () => {
			const input = `Hello !@#$%^&*()_+-=[]{};':",./<>?`;

			const encrypted = cipher.EncryptData(input);

			expect(encrypted).toBeTruthy();
			expect(cipher.DecryptData(encrypted)).toBe(input);
		});

		it("should encrypt Unicode characters", () => {
			const input = "Hello 世界 வணக்கம் 🚀";

			const encrypted = cipher.EncryptData(input);

			expect(encrypted).toBeTruthy();
			expect(cipher.DecryptData(encrypted)).toBe(input);
		});

		it("should encrypt multiline text", () => {
			const input = "Line 1\nLine 2\nLine 3";

			const encrypted = cipher.EncryptData(input);

			expect(cipher.DecryptData(encrypted)).toBe(input);
		});
	});

	describe("DecryptData", () => {
		it("should decrypt previously encrypted text", () => {
			const original = "Hello World";

			const encrypted = cipher.EncryptData(original);
			const decrypted = cipher.DecryptData(encrypted);

			expect(decrypted).toBe(original);
		});

		it("should return an empty string for empty input", () => {
			expect(cipher.DecryptData("")).toBe("");
		});

		it("should return an empty string for whitespace-only input", () => {
			expect(cipher.DecryptData("   ")).toBe("");
		});

		it("should trim encrypted input before decryption", () => {
			const encrypted = cipher.EncryptData("Hello World");

			expect(cipher.DecryptData(`  ${encrypted}  `)).toBe("Hello World");
		});

		it("should return an empty string when decryption fails", () => {
			const anotherCipher = new FCCipher("different-secret-key");
			const encrypted = anotherCipher.EncryptData("Hello World");

			const result = cipher.DecryptData(encrypted);

			expect(result).toBe("");
		});

		it("should log an error when decryption fails", () => {
			const anotherCipher = new FCCipher("different-secret-key");
			const encrypted = anotherCipher.EncryptData("Hello World");

			cipher.DecryptData(encrypted);

			expect(consoleSpy).toHaveBeenCalledWith(
				expect.stringContaining("error::DecryptData():"),
			);
		});

		it("should return an empty string for invalid ciphertext", () => {
			const result = cipher.DecryptData("invalid-ciphertext");

			expect(result).toBe("");
		});
	});

	describe("EncryptBulkData", () => {
		it("should encrypt all record values", () => {
			const records = [
				createRecord("value-1"),
				createRecord("value-2"),
				createRecord("value-3"),
			];

			const result = cipher.EncryptBulkData(records);

			expect(result).toBe(records);

			expect(result[0].value).not.toBe("value-1");
			expect(result[1].value).not.toBe("value-2");
			expect(result[2].value).not.toBe("value-3");

			expect(cipher.DecryptData(result[0].value)).toBe("value-1");
			expect(cipher.DecryptData(result[1].value)).toBe("value-2");
			expect(cipher.DecryptData(result[2].value)).toBe("value-3");
		});

		it("should mutate the original records", () => {
			const records = [createRecord("secret")];
			const originalRecord = records[0];

			cipher.EncryptBulkData(records);

			expect(records[0]).toBe(originalRecord);
			expect(records[0].value).not.toBe("secret");
		});

		it("should handle an empty records array", () => {
			const records: ITableData[] = [];

			const result = cipher.EncryptBulkData(records);

			expect(result).toBe(records);
			expect(result).toEqual([]);
		});

		it("should handle records containing empty values", () => {
			const records = [
				createRecord(""),
				createRecord("   "),
				createRecord("secret"),
			];

			const result = cipher.EncryptBulkData(records);

			expect(result[0].value).toBe("");
			expect(result[1].value).toBe("");
			expect(cipher.DecryptData(result[2].value)).toBe("secret");
		});

		it("should preserve other record properties", () => {
			const record = {
				key: "test-key",
				value: "secret",
				type: "string",
			} as unknown as ITableData;

			const result = cipher.EncryptBulkData([record]);

			expect(result[0].key).toBe("test-key");
			expect((result[0] as unknown as { type: string }).type).toBe("string");
		});
	});

	describe("DecryptBulkData", () => {
		it("should decrypt all valid record values", () => {
			const records = [
				createRecord(cipher.EncryptData("value-1")),
				createRecord(cipher.EncryptData("value-2")),
				createRecord(cipher.EncryptData("value-3")),
			];

			const result = cipher.DecryptBulkData(records);

			expect(result).toBe(records);
			expect(result[0].value).toBe("value-1");
			expect(result[1].value).toBe("value-2");
			expect(result[2].value).toBe("value-3");
		});

		it("should mutate the original records", () => {
			const encrypted = cipher.EncryptData("secret");
			const records = [createRecord(encrypted)];

			const result = cipher.DecryptBulkData(records);

			expect(result).toBe(records);
			expect(records[0].value).toBe("secret");
		});

		it("should preserve invalid encrypted values", () => {
			const invalidValue = "invalid-ciphertext";
			const records = [createRecord(invalidValue)];

			const result = cipher.DecryptBulkData(records);

			expect(result[0].value).toBe(invalidValue);
		});

		it("should preserve ciphertext encrypted with a different key", () => {
			const anotherCipher = new FCCipher("different-secret-key");
			const encrypted = anotherCipher.EncryptData("secret");
			const records = [createRecord(encrypted)];

			const result = cipher.DecryptBulkData(records);

			expect(result[0].value).toBe(encrypted);
		});

		it("should handle empty record values", () => {
			const records = [createRecord(""), createRecord("   ")];

			const result = cipher.DecryptBulkData(records);

			expect(result[0].value).toBe("");
			expect(result[1].value).toBe("");
		});

		it("should continue processing records when one value cannot be decrypted", () => {
			const encrypted = cipher.EncryptData("valid-secret");

			const records = [
				createRecord(encrypted),
				createRecord("invalid-ciphertext"),
				createRecord(cipher.EncryptData("another-secret")),
			];

			const result = cipher.DecryptBulkData(records);

			expect(result[0].value).toBe("valid-secret");
			expect(result[1].value).toBe("invalid-ciphertext");
			expect(result[2].value).toBe("another-secret");
		});

		it("should handle an empty records array", () => {
			const records: ITableData[] = [];

			const result = cipher.DecryptBulkData(records);

			expect(result).toBe(records);
			expect(result).toEqual([]);
		});

		it("should not log errors for invalid records", () => {
			cipher.DecryptBulkData([createRecord("invalid-ciphertext")]);

			expect(consoleSpy).not.toHaveBeenCalled();
		});
	});

	describe("Different cipher instances", () => {
		it("should not decrypt data encrypted with a different key", () => {
			const firstCipher = new FCCipher("first-key");
			const secondCipher = new FCCipher("second-key");

			const encrypted = firstCipher.EncryptData("secret");

			expect(secondCipher.DecryptData(encrypted)).toBe("");
		});

		it("should decrypt data using another instance with the same key", () => {
			const firstCipher = new FCCipher(secretKey);
			const secondCipher = new FCCipher(secretKey);

			const encrypted = firstCipher.EncryptData("secret");

			expect(secondCipher.DecryptData(encrypted)).toBe("secret");
		});
	});
});
