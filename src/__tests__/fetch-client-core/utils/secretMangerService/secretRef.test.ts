import { describe, expect, it } from "vitest";

import {
	parseSecretKey,
	type ParsedSecretKey,
} from "../../../../fetch-client-core/utils/secretMangerService/secretRef";

describe("parseSecretKey", () => {
	describe("Valid secret keys", () => {
		it("should parse AWS secret key", () => {
			const result = parseSecretKey("aws:default:my-secret");

			expect(result).toEqual({
				provider: "aws",
				scope: "default",
				secretName: "my-secret",
				jsonProperty: undefined,
			});
		});

		it("should parse AWS secret key with JSON property", () => {
			const result = parseSecretKey("aws:default:my-secret:password");

			expect(result).toEqual({
				provider: "aws",
				scope: "default",
				secretName: "my-secret",
				jsonProperty: "password",
			});
		});

		it("should parse Azure secret key", () => {
			const result = parseSecretKey("azure:my-vault:database-secret");

			expect(result).toEqual({
				provider: "azure",
				scope: "my-vault",
				secretName: "database-secret",
				jsonProperty: undefined,
			});
		});

		it("should parse Azure secret key with JSON property", () => {
			const result = parseSecretKey("azure:my-vault:database-secret:username");

			expect(result).toEqual({
				provider: "azure",
				scope: "my-vault",
				secretName: "database-secret",
				jsonProperty: "username",
			});
		});

		it("should trim leading and trailing whitespace", () => {
			const result = parseSecretKey("  aws:default:my-secret  ");

			expect(result).toMatchObject({
				provider: "aws",
				scope: "default",
				secretName: "my-secret",
			});
		});

		it("should preserve internal whitespace", () => {
			const result = parseSecretKey("aws:my profile:my secret");

			expect(result).toMatchObject({
				provider: "aws",
				scope: "my profile",
				secretName: "my secret",
			});
		});

		it("should preserve case sensitivity of values", () => {
			const result = parseSecretKey("azure:MyVault:DatabaseSecret:Password");

			expect(result).toEqual({
				provider: "azure",
				scope: "MyVault",
				secretName: "DatabaseSecret",
				jsonProperty: "Password",
			});
		});

		it("should support numeric scope and secret names", () => {
			const result = parseSecretKey("aws:123:456");

			expect(result).toMatchObject({
				provider: "aws",
				scope: "123",
				secretName: "456",
			});
		});
	});

	describe("Invalid secret keys", () => {
		it("should return null for empty string", () => {
			expect(parseSecretKey("")).toBeNull();
		});

		it("should return null for whitespace", () => {
			expect(parseSecretKey("   ")).toBeNull();
		});

		it("should return null for null input at runtime", () => {
			expect(parseSecretKey(null as unknown as string)).toBeNull();
		});

		it("should return null for undefined input at runtime", () => {
			expect(parseSecretKey(undefined as unknown as string)).toBeNull();
		});

		it("should reject unsupported provider", () => {
			expect(parseSecretKey("gcp:default:my-secret")).toBeNull();
		});

		it("should reject missing provider", () => {
			expect(parseSecretKey(":default:my-secret")).toBeNull();
		});

		it("should reject missing scope", () => {
			expect(parseSecretKey("aws::my-secret")).toBeNull();
		});

		it("should reject missing secret name", () => {
			expect(parseSecretKey("aws:default:")).toBeNull();
		});

		it("should reject missing JSON property", () => {
			expect(parseSecretKey("aws:default:my-secret:")).toBeNull();
		});

		it("should reject additional segments", () => {
			expect(parseSecretKey("aws:default:my-secret:password:extra")).toBeNull();
		});

		it("should reject missing separators", () => {
			expect(parseSecretKey("aws-default-my-secret")).toBeNull();
		});

		it("should reject uppercase provider", () => {
			expect(parseSecretKey("AWS:default:my-secret")).toBeNull();
		});

		it("should reject provider with mixed case", () => {
			expect(parseSecretKey("Azure:my-vault:my-secret")).toBeNull();
		});

		it("should reject values containing braces", () => {
			expect(parseSecretKey("aws:default:{my-secret}")).toBeNull();
		});

		it("should reject values containing additional colons", () => {
			expect(parseSecretKey("aws:default:secret:name:extra")).toBeNull();
		});
	});

	describe("Provider-specific parsing", () => {
		it.each([
			["aws:default:secret", "aws"],
			["azure:my-vault:secret", "azure"],
		] as const)("should identify provider for %s", (key, provider) => {
			const result = parseSecretKey(key);

			expect(result?.provider).toBe(provider);
		});
	});

	describe("Return type", () => {
		it("should return ParsedSecretKey or null", () => {
			const result: ParsedSecretKey | null =
				parseSecretKey("aws:default:secret");

			expect(result).not.toBeNull();
		});

		it("should return all expected properties", () => {
			const result = parseSecretKey("azure:my-vault:my-secret:password");

			expect(Object.keys(result!)).toEqual([
				"provider",
				"scope",
				"secretName",
				"jsonProperty",
			]);
		});
	});
});
