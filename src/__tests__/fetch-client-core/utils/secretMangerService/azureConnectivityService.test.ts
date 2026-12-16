import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
	getSecretsCacheDuration: vi.fn(),
	getToken: vi.fn(),
	getSecret: vi.fn(),
	secretClientConstructor: vi.fn(),
	credentialConstructor: vi.fn(),
}));

vi.mock("../../../../fetch-client-core/utils/commonConfig", () => ({
	getSecretsCacheDuration: mocks.getSecretsCacheDuration,
}));

vi.mock("@azure/identity", () => ({
	DefaultAzureCredential: class {
		constructor() {
			mocks.credentialConstructor();
		}

		getToken = mocks.getToken;
	},
}));

vi.mock("@azure/keyvault-secrets", () => ({
	SecretClient: class {
		constructor(url: string, credential: unknown) {
			mocks.secretClientConstructor(url, credential);
		}

		getSecret = mocks.getSecret;
	},
}));

import {
	getSecretCached,
	handleAzureCheckConnectivity,
	handleAzureFetchAndCache,
	clearAzureSecretCache,
	clearAzureCaches,
} from "../../../../fetch-client-core/utils/secretMangerService/azureConnectivityService";

interface TargetRef {
	variableId: string;
	variableName: string;
	provider?: string;
	profile: string;
	secretName: string;
	jsonProperty?: string;
}

const createTarget = (overrides: Partial<TargetRef> = {}): TargetRef => ({
	variableId: "var-1",
	variableName: "AZURE_SECRET",
	provider: "azure",
	profile: "my-vault",
	secretName: "my-secret",
	...overrides,
});

describe("Azure Key Vault Service", () => {
	beforeEach(() => {
		clearAzureCaches();
		vi.resetAllMocks();

		mocks.getSecretsCacheDuration.mockReturnValue(60000);

		mocks.getToken.mockResolvedValue({
			token: "mock-access-token",
			expiresOnTimestamp: Date.now() + 3600000,
		});

		mocks.getSecret.mockResolvedValue({
			value: '{"username":"admin","password":"secret"}',
		});
	});

	afterEach(() => {
		clearAzureCaches();
		vi.useRealTimers();
	});

	// --------------------------------------------------
	// getSecretCached
	// --------------------------------------------------

	describe("getSecretCached", () => {
		it("should fetch secret when cache is empty", async () => {
			const result = await getSecretCached("my-vault", "my-secret");

			expect(result).toEqual({
				ok: true,
				raw: '{"username":"admin","password":"secret"}',
				cached: false,
			});

			expect(mocks.getSecret).toHaveBeenCalledTimes(1);
		});

		it("should return cached secret on subsequent requests", async () => {
			const first = await getSecretCached("my-vault", "my-secret");

			const second = await getSecretCached("my-vault", "my-secret");

			expect(first.cached).toBe(false);

			expect(second).toEqual({
				ok: true,
				raw: '{"username":"admin","password":"secret"}',
				cached: true,
			});

			expect(mocks.getSecret).toHaveBeenCalledTimes(1);
		});

		it("should fetch secret again after TTL expires", async () => {
			vi.useFakeTimers();
			vi.setSystemTime(new Date("2026-12-12T10:00:00Z"));

			await getSecretCached("my-vault", "my-secret");

			vi.advanceTimersByTime(60001);

			const result = await getSecretCached("my-vault", "my-secret");

			expect(result.cached).toBe(false);
			expect(mocks.getSecret).toHaveBeenCalledTimes(2);
		});

		it("should keep cached secret when TTL is zero", async () => {
			mocks.getSecretsCacheDuration.mockReturnValue(0);

			await getSecretCached("my-vault", "my-secret");

			const result = await getSecretCached("my-vault", "my-secret");

			expect(result).toEqual({
				ok: true,
				raw: '{"username":"admin","password":"secret"}',
				cached: true,
			});

			expect(mocks.getSecret).toHaveBeenCalledTimes(1);
		});

		it("should return error when secret fetching fails", async () => {
			mocks.getSecret.mockRejectedValueOnce(new Error("Secret not found"));

			const result = await getSecretCached("my-vault", "failed-secret");

			expect(result).toEqual({
				ok: false,
				raw: "Secret not found",
				cached: false,
			});
		});

		it("should return empty string when secret value is undefined", async () => {
			mocks.getSecret.mockResolvedValueOnce({
				value: undefined,
			});

			const result = await getSecretCached("my-vault", "empty-secret");

			expect(result).toEqual({
				ok: true,
				raw: "",
				cached: false,
			});
		});

		it("should use cached secret for case-insensitive vault names", async () => {
			await getSecretCached("My-Vault", "my-secret");

			const result = await getSecretCached("my-vault", "my-secret");

			expect(result.cached).toBe(true);
			expect(mocks.getSecret).toHaveBeenCalledTimes(1);
		});

		it("should maintain separate cache entries for different vaults", async () => {
			await getSecretCached("my-vault", "my-secret");
			await getSecretCached("another-vault", "my-secret");

			expect(mocks.getSecret).toHaveBeenCalledTimes(2);
		});

		it("should maintain separate cache entries for different secrets", async () => {
			await getSecretCached("my-vault", "secret-one");
			await getSecretCached("my-vault", "secret-two");

			expect(mocks.getSecret).toHaveBeenCalledTimes(2);
		});

		it("should reject invalid vault names", async () => {
			const result = await getSecretCached("invalid_vault", "my-secret");

			expect(result.ok).toBe(false);
			expect(result.raw).toContain("Invalid Key Vault name");
			expect(mocks.secretClientConstructor).not.toHaveBeenCalled();
		});

		it("should reject invalid secret names", async () => {
			const result = await getSecretCached("my-vault", "invalid_secret");

			expect(result.ok).toBe(false);
			expect(result.raw).toContain("Invalid secret name");
			expect(mocks.getSecret).not.toHaveBeenCalled();
		});
	});

	// --------------------------------------------------
	// Azure credential and client caching
	// --------------------------------------------------

	describe("Azure credential and client caching", () => {
		it("should create credential only once", async () => {
			await getSecretCached("my-vault", "secret-one");
			await getSecretCached("my-vault", "secret-two");

			expect(mocks.credentialConstructor).toHaveBeenCalledTimes(1);
		});

		it("should reuse Key Vault client for the same vault", async () => {
			await getSecretCached("my-vault", "secret-one");
			await getSecretCached("my-vault", "secret-two");

			expect(mocks.secretClientConstructor).toHaveBeenCalledTimes(1);
		});

		it("should create separate clients for different vaults", async () => {
			await getSecretCached("my-vault", "my-secret");
			await getSecretCached("another-vault", "my-secret");

			expect(mocks.secretClientConstructor).toHaveBeenCalledTimes(2);
		});

		it("should reuse Key Vault client for case-insensitive vault names", async () => {
			await getSecretCached("My-Vault", "secret-one");
			await getSecretCached("my-vault", "secret-two");

			expect(mocks.secretClientConstructor).toHaveBeenCalledTimes(1);
		});

		it("should use the expected Key Vault URL", async () => {
			await getSecretCached("my-vault", "my-secret");

			expect(mocks.secretClientConstructor).toHaveBeenCalledWith(
				"https://my-vault.vault.azure.net",
				expect.any(Object),
			);
		});

		it("should retry credential initialization after failure", async () => {
			mocks.getToken.mockResolvedValue({
				token: "mock-access-token",
			});

			mocks.credentialConstructor
				.mockImplementationOnce(() => {
					throw new Error("Credential initialization failed");
				})
				.mockImplementation(() => undefined);

			const first = await getSecretCached("my-vault", "secret-one");

			expect(first.ok).toBe(false);
			expect(first.raw).toContain("Credential initialization failed");

			const second = await getSecretCached("my-vault", "secret-one");

			expect(second.ok).toBe(true);
			expect(mocks.credentialConstructor).toHaveBeenCalledTimes(2);
		});

		it("should retry client initialization after failure", async () => {
			mocks.credentialConstructor.mockImplementation(() => undefined);

			mocks.secretClientConstructor
				.mockImplementationOnce(() => {
					throw new Error("Client initialization failed");
				})
				.mockImplementation(() => undefined);

			const first = await getSecretCached("my-vault", "secret-one");

			expect(first.ok).toBe(false);

			const second = await getSecretCached("my-vault", "secret-one");

			expect(second.ok).toBe(true);
			expect(mocks.secretClientConstructor).toHaveBeenCalledTimes(2);
		});
	});

	// --------------------------------------------------
	// handleAzureCheckConnectivity
	// --------------------------------------------------

	describe("handleAzureCheckConnectivity", () => {
		it("should validate vault and secret successfully", async () => {
			const targets = [createTarget()];

			const result = await handleAzureCheckConnectivity(targets);

			expect(result).toEqual([
				{
					...targets[0],
					ok: true,
					cached: false,
				},
			]);

			expect(mocks.getToken).toHaveBeenCalledTimes(1);
			expect(mocks.getSecret).toHaveBeenCalledTimes(1);
		});

		it("should return cached secret on subsequent connectivity checks", async () => {
			const targets = [createTarget()];

			await handleAzureCheckConnectivity(targets);

			const result = await handleAzureCheckConnectivity(targets);

			expect(result[0]).toMatchObject({
				ok: true,
				cached: true,
			});

			expect(mocks.getSecret).toHaveBeenCalledTimes(1);
		});

		it("should return vault error when authentication fails", async () => {
			mocks.getToken.mockRejectedValueOnce(new Error("Authentication failed"));

			const targets = [createTarget()];

			const result = await handleAzureCheckConnectivity(targets);

			expect(result[0]).toMatchObject({
				ok: false,
				stage: "vault",
				error: "Authentication failed",
			});

			expect(mocks.getSecret).not.toHaveBeenCalled();
		});

		it("should return vault error for invalid vault name", async () => {
			const targets = [createTarget({ profile: "invalid_vault" })];

			const result = await handleAzureCheckConnectivity(targets);

			expect(result[0]).toMatchObject({
				ok: false,
				stage: "vault",
			});

			expect(result[0].error).toContain("Invalid Key Vault name");
		});

		it("should return secret error when fetching fails", async () => {
			mocks.getSecret.mockRejectedValueOnce(new Error("Secret access denied"));

			const result = await handleAzureCheckConnectivity([createTarget()]);

			expect(result[0]).toMatchObject({
				ok: false,
				stage: "secret",
				error: "Secret access denied",
			});
		});

		it("should validate each unique vault only once", async () => {
			const targets = [
				createTarget({
					variableId: "1",
					secretName: "secret-one",
				}),
				createTarget({
					variableId: "2",
					secretName: "secret-two",
				}),
				createTarget({
					variableId: "3",
					profile: "another-vault",
				}),
			];

			await handleAzureCheckConnectivity(targets);

			expect(mocks.getToken).toHaveBeenCalledTimes(2);
		});

		it("should preserve target order in results", async () => {
			const targets = [
				createTarget({ variableId: "1" }),
				createTarget({
					variableId: "2",
					secretName: "secret-two",
				}),
			];

			const result = await handleAzureCheckConnectivity(targets);

			expect(result.map((r) => r.variableId)).toEqual(["1", "2"]);
		});

		it("should return empty array for empty targets", async () => {
			const result = await handleAzureCheckConnectivity([]);

			expect(result).toEqual([]);
			expect(mocks.getToken).not.toHaveBeenCalled();
		});
	});

	// --------------------------------------------------
	// handleAzureFetchAndCache
	// --------------------------------------------------

	describe("handleAzureFetchAndCache", () => {
		it("should fetch and cache secret successfully", async () => {
			const targets = [createTarget()];

			const result = await handleAzureFetchAndCache(targets);

			expect(result).toEqual([
				{
					...targets[0],
					ok: true,
					cached: false,
				},
			]);

			expect(mocks.getToken).toHaveBeenCalledTimes(1);
			expect(mocks.getSecret).toHaveBeenCalledTimes(1);
		});

		it("should skip fetching when vault validation fails", async () => {
			mocks.getToken.mockRejectedValueOnce(new Error("Unauthorized"));

			const result = await handleAzureFetchAndCache([createTarget()]);

			expect(result[0]).toMatchObject({
				ok: false,
				stage: "vault",
				error: "Unauthorized",
			});

			expect(mocks.getSecret).not.toHaveBeenCalled();
		});

		it("should return secret error when fetching fails", async () => {
			mocks.getSecret.mockRejectedValueOnce(new Error("Secret not found"));

			const result = await handleAzureFetchAndCache([createTarget()]);

			expect(result[0]).toMatchObject({
				ok: false,
				stage: "secret",
				error: "Secret not found",
			});
		});

		it("should fetch duplicate secrets only once", async () => {
			const targets = [
				createTarget({ variableId: "1" }),
				createTarget({ variableId: "2" }),
				createTarget({ variableId: "3" }),
			];

			const result = await handleAzureFetchAndCache(targets);

			expect(result).toHaveLength(3);
			expect(result.every((r) => r.ok)).toBe(true);
			expect(mocks.getSecret).toHaveBeenCalledTimes(1);
		});

		it("should fetch different secrets separately", async () => {
			const targets = [
				createTarget({ secretName: "secret-one" }),
				createTarget({ secretName: "secret-two" }),
			];

			await handleAzureFetchAndCache(targets);

			expect(mocks.getSecret).toHaveBeenCalledTimes(2);
		});

		it("should skip failed vaults and continue processing other vaults", async () => {
			mocks.getToken.mockImplementation(async () => {
				return { token: "mock-access-token" };
			});

			const targets = [
				createTarget({
					variableId: "1",
					profile: "invalid_vault",
				}),
				createTarget({
					variableId: "2",
					profile: "another-vault",
				}),
			];

			const result = await handleAzureFetchAndCache(targets);

			expect(result).toHaveLength(2);

			expect(result[0]).toMatchObject({
				ok: false,
				stage: "vault",
			});

			expect(result[1]).toMatchObject({
				ok: true,
				cached: false,
			});
		});

		it("should return empty array for empty targets", async () => {
			const result = await handleAzureFetchAndCache([]);

			expect(result).toEqual([]);
		});

		it("should cache fetched secrets for subsequent requests", async () => {
			await handleAzureFetchAndCache([createTarget()]);

			const result = await getSecretCached("my-vault", "my-secret");

			expect(result.cached).toBe(true);
			expect(mocks.getSecret).toHaveBeenCalledTimes(1);
		});
	});

	// --------------------------------------------------
	// clearAzureSecretCache
	// --------------------------------------------------

	describe("clearAzureSecretCache", () => {
		it("should clear an existing cached secret", async () => {
			const target = createTarget();

			await getSecretCached(target.profile, target.secretName);

			const result = clearAzureSecretCache([target]);

			expect(result[0]).toEqual({
				...target,
				ok: true,
				cached: false,
				error: undefined,
			});
		});

		it("should return Not cached when secret does not exist", () => {
			const target = createTarget({
				secretName: "unknown-secret",
			});

			const result = clearAzureSecretCache([target]);

			expect(result[0]).toEqual({
				...target,
				ok: true,
				cached: false,
				error: "Not cached",
			});
		});

		it("should clear multiple secrets", async () => {
			const targets = [
				createTarget({ secretName: "secret-one" }),
				createTarget({ secretName: "secret-two" }),
			];

			for (const target of targets) {
				await getSecretCached(target.profile, target.secretName);
			}

			const result = clearAzureSecretCache(targets);

			expect(result).toHaveLength(2);
			expect(result.every((r) => r.error === undefined)).toBe(true);
		});

		it("should handle duplicate targets", async () => {
			const target = createTarget();

			await getSecretCached(target.profile, target.secretName);

			const result = clearAzureSecretCache([target, target]);

			expect(result).toHaveLength(2);
			expect(result.every((r) => r.ok)).toBe(true);
			expect(result.every((r) => r.error === undefined)).toBe(true);
		});

		it("should clear cache case-insensitively by vault name", async () => {
			await getSecretCached("My-Vault", "my-secret");

			const result = clearAzureSecretCache([
				createTarget({
					profile: "my-vault",
				}),
			]);

			expect(result[0].error).toBeUndefined();

			const second = await getSecretCached("my-vault", "my-secret");

			expect(second.cached).toBe(false);
		});
	});

	// --------------------------------------------------
	// clearAzureCaches
	// --------------------------------------------------

	describe("clearAzureCaches", () => {
		it("should clear secret, client and credential caches", async () => {
			await getSecretCached("my-vault", "my-secret");

			clearAzureCaches();

			await getSecretCached("my-vault", "my-secret");

			expect(mocks.credentialConstructor).toHaveBeenCalledTimes(2);
			expect(mocks.secretClientConstructor).toHaveBeenCalledTimes(2);
			expect(mocks.getSecret).toHaveBeenCalledTimes(2);
		});

		it("should not throw when caches are empty", () => {
			expect(() => clearAzureCaches()).not.toThrow();
		});
	});
});
