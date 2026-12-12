import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
	awsGetSecretCached: vi.fn(),
	awsCheck: vi.fn(),
	awsFetchAndCache: vi.fn(),
	awsClear: vi.fn(),

	azureGetSecretCached: vi.fn(),
	azureCheck: vi.fn(),
	azureFetchAndCache: vi.fn(),
	azureClear: vi.fn(),
}));

vi.mock(
	"../../../../fetch-client-core/utils/secretMangerService/awsConnectivityService",
	() => ({
		getSecretCached: mocks.awsGetSecretCached,
		handleAwsCheckConnectivity: mocks.awsCheck,
		handleAwsFetchAndCache: mocks.awsFetchAndCache,
		clearAwsSecretCache: mocks.awsClear,
	}),
);

vi.mock(
	"../../../../fetch-client-core/utils/secretMangerService/azureConnectivityService",
	() => ({
		getSecretCached: mocks.azureGetSecretCached,
		handleAzureCheckConnectivity: mocks.azureCheck,
		handleAzureFetchAndCache: mocks.azureFetchAndCache,
		clearAzureSecretCache: mocks.azureClear,
	}),
);

import {
	clearSecretCache,
	getSecretCached,
	handleCheckConnectivity,
	handleFetchAndCache,
	type SecretTarget,
} from "../../../../fetch-client-core/utils/secretMangerService/secretService";

describe("Secret Manager Service", () => {
	const awsTarget: SecretTarget = {
		variableId: "var-1",
		variableName: "AWS_TOKEN",
		provider: "aws",
		profile: "default",
		secretName: "my-secret",
	};

	const azureTarget: SecretTarget = {
		variableId: "var-2",
		variableName: "AZURE_TOKEN",
		provider: "azure",
		profile: "my-vault",
		secretName: "my-secret",
	};

	beforeEach(() => {
		vi.clearAllMocks();

		mocks.awsGetSecretCached.mockResolvedValue({
			ok: true,
			raw: "aws-secret-value",
			cached: true,
		});

		mocks.azureGetSecretCached.mockResolvedValue({
			ok: true,
			raw: "azure-secret-value",
			cached: true,
		});

		mocks.awsCheck.mockImplementation(async (targets) =>
			targets.map((target: SecretTarget) => ({
				...target,
				ok: true,
				provider: "aws",
			})),
		);

		mocks.azureCheck.mockImplementation(async (targets) =>
			targets.map((target: SecretTarget) => ({
				...target,
				ok: true,
				provider: "azure",
			})),
		);

		mocks.awsFetchAndCache.mockImplementation(async (targets) =>
			targets.map((target: SecretTarget) => ({
				...target,
				ok: true,
				provider: "aws",
			})),
		);

		mocks.azureFetchAndCache.mockImplementation(async (targets) =>
			targets.map((target: SecretTarget) => ({
				...target,
				ok: true,
				provider: "azure",
			})),
		);

		mocks.awsClear.mockImplementation((targets) =>
			targets.map((target: SecretTarget) => ({
				...target,
				ok: true,
				provider: "aws",
			})),
		);

		mocks.azureClear.mockImplementation((targets) =>
			targets.map((target: SecretTarget) => ({
				...target,
				ok: true,
				provider: "azure",
			})),
		);
	});

	describe("getSecretCached", () => {
		it("should load AWS provider and return cached secret", async () => {
			const result = await getSecretCached("aws", "default", "my-secret");

			expect(result).toEqual({
				ok: true,
				raw: "aws-secret-value",
				cached: true,
			});

			expect(mocks.awsGetSecretCached).toHaveBeenCalledWith(
				"default",
				"my-secret",
			);

			expect(mocks.azureGetSecretCached).not.toHaveBeenCalled();
		});

		it("should load Azure provider and return cached secret", async () => {
			const result = await getSecretCached("azure", "my-vault", "my-secret");

			expect(result).toEqual({
				ok: true,
				raw: "azure-secret-value",
				cached: true,
			});

			expect(mocks.azureGetSecretCached).toHaveBeenCalledWith(
				"my-vault",
				"my-secret",
			);

			expect(mocks.awsGetSecretCached).not.toHaveBeenCalled();
		});

		it("should return an error result when provider throws", async () => {
			mocks.awsGetSecretCached.mockRejectedValue(
				new Error("AWS connection failed"),
			);

			const result = await getSecretCached("aws", "default", "my-secret");

			expect(result).toEqual({
				ok: false,
				raw: "AWS connection failed",
				cached: false,
			});
		});

		it("should handle non-Error exceptions", async () => {
			mocks.awsGetSecretCached.mockRejectedValue("Unexpected error");

			const result = await getSecretCached("aws", "default", "my-secret");

			expect(result).toEqual({
				ok: false,
				raw: "Unexpected error",
				cached: false,
			});
		});
	});

	describe("handleCheckConnectivity", () => {
		it("should route AWS targets to AWS provider", async () => {
			const result = await handleCheckConnectivity([awsTarget]);

			expect(mocks.awsCheck).toHaveBeenCalledWith([awsTarget]);
			expect(mocks.azureCheck).not.toHaveBeenCalled();

			expect(result).toEqual([
				{
					...awsTarget,
					ok: true,
					provider: "aws",
				},
			]);
		});

		it("should route Azure targets to Azure provider", async () => {
			const result = await handleCheckConnectivity([azureTarget]);

			expect(mocks.azureCheck).toHaveBeenCalledWith([azureTarget]);
			expect(mocks.awsCheck).not.toHaveBeenCalled();

			expect(result).toEqual([
				{
					...azureTarget,
					ok: true,
					provider: "azure",
				},
			]);
		});

		it("should group targets by provider", async () => {
			const targets = [
				awsTarget,
				azureTarget,
				{
					...awsTarget,
					variableId: "var-3",
					variableName: "AWS_TOKEN_2",
				},
				{
					...azureTarget,
					variableId: "var-4",
					variableName: "AZURE_TOKEN_2",
				},
			];

			await handleCheckConnectivity(targets);

			expect(mocks.awsCheck).toHaveBeenCalledTimes(1);
			expect(mocks.azureCheck).toHaveBeenCalledTimes(1);

			expect(mocks.awsCheck).toHaveBeenCalledWith([targets[0], targets[2]]);

			expect(mocks.azureCheck).toHaveBeenCalledWith([targets[1], targets[3]]);
		});

		it("should preserve original target order in results", async () => {
			const targets = [azureTarget, awsTarget];

			const result = await handleCheckConnectivity(targets);

			expect(result[0]).toMatchObject({
				variableId: "var-2",
				provider: "azure",
			});

			expect(result[1]).toMatchObject({
				variableId: "var-1",
				provider: "aws",
			});
		});

		it("should default provider to AWS when provider is undefined", async () => {
			const target: SecretTarget = {
				...awsTarget,
				provider: undefined,
			};

			await handleCheckConnectivity([target]);

			expect(mocks.awsCheck).toHaveBeenCalledWith([target]);
			expect(mocks.azureCheck).not.toHaveBeenCalled();
		});

		it("should return an empty array for empty targets", async () => {
			const result = await handleCheckConnectivity([]);

			expect(result).toEqual([]);
			expect(mocks.awsCheck).not.toHaveBeenCalled();
			expect(mocks.azureCheck).not.toHaveBeenCalled();
		});

		it("should return error results when a provider throws", async () => {
			mocks.awsCheck.mockRejectedValue(new Error("AWS connectivity failed"));

			const result = await handleCheckConnectivity([awsTarget]);

			expect(result).toEqual([
				{
					...awsTarget,
					provider: "aws",
					ok: false,
					error: "AWS connectivity failed",
				},
			]);
		});

		it("should handle non-Error provider exceptions", async () => {
			mocks.azureCheck.mockRejectedValue("Azure unavailable");

			const result = await handleCheckConnectivity([azureTarget]);

			expect(result).toEqual([
				{
					...azureTarget,
					provider: "azure",
					ok: false,
					error: "Azure unavailable",
				},
			]);
		});

		it("should allow one provider to fail without affecting another", async () => {
			mocks.awsCheck.mockRejectedValue(new Error("AWS connectivity failed"));

			const result = await handleCheckConnectivity([awsTarget, azureTarget]);

			expect(result[0]).toMatchObject({
				ok: false,
				error: "AWS connectivity failed",
			});

			expect(result[1]).toMatchObject({
				ok: true,
				provider: "azure",
			});
		});
	});

	describe("handleFetchAndCache", () => {
		it("should route AWS targets to AWS fetch implementation", async () => {
			const result = await handleFetchAndCache([awsTarget]);

			expect(mocks.awsFetchAndCache).toHaveBeenCalledWith([awsTarget]);

			expect(result).toEqual([
				{
					...awsTarget,
					ok: true,
					provider: "aws",
				},
			]);
		});

		it("should route Azure targets to Azure fetch implementation", async () => {
			const result = await handleFetchAndCache([azureTarget]);

			expect(mocks.azureFetchAndCache).toHaveBeenCalledWith([azureTarget]);

			expect(result).toEqual([
				{
					...azureTarget,
					ok: true,
					provider: "azure",
				},
			]);
		});

		it("should group mixed provider targets", async () => {
			await handleFetchAndCache([awsTarget, azureTarget]);

			expect(mocks.awsFetchAndCache).toHaveBeenCalledWith([awsTarget]);
			expect(mocks.azureFetchAndCache).toHaveBeenCalledWith([azureTarget]);
		});

		it("should preserve original result order", async () => {
			const targets = [azureTarget, awsTarget];

			const result = await handleFetchAndCache(targets);

			expect(result[0]).toMatchObject({
				variableId: "var-2",
				provider: "azure",
			});

			expect(result[1]).toMatchObject({
				variableId: "var-1",
				provider: "aws",
			});
		});

		it("should return error results when fetch implementation throws", async () => {
			mocks.azureFetchAndCache.mockRejectedValue(
				new Error("Azure fetch failed"),
			);

			const result = await handleFetchAndCache([azureTarget]);

			expect(result).toEqual([
				{
					...azureTarget,
					provider: "azure",
					ok: false,
					error: "Azure fetch failed",
				},
			]);
		});

		it("should return an empty array for empty targets", async () => {
			const result = await handleFetchAndCache([]);

			expect(result).toEqual([]);
			expect(mocks.awsFetchAndCache).not.toHaveBeenCalled();
			expect(mocks.azureFetchAndCache).not.toHaveBeenCalled();
		});
	});

	describe("clearSecretCache", () => {
		it("should route AWS targets to AWS cache clearing", async () => {
			const result = await clearSecretCache([awsTarget]);

			expect(mocks.awsClear).toHaveBeenCalledWith([awsTarget]);
			expect(mocks.azureClear).not.toHaveBeenCalled();

			expect(result).toEqual([
				{
					...awsTarget,
					ok: true,
					provider: "aws",
				},
			]);
		});

		it("should route Azure targets to Azure cache clearing", async () => {
			const result = await clearSecretCache([azureTarget]);

			expect(mocks.azureClear).toHaveBeenCalledWith([azureTarget]);
			expect(mocks.awsClear).not.toHaveBeenCalled();

			expect(result).toEqual([
				{
					...azureTarget,
					ok: true,
					provider: "azure",
				},
			]);
		});

		it("should clear caches for mixed providers", async () => {
			await clearSecretCache([awsTarget, azureTarget]);

			expect(mocks.awsClear).toHaveBeenCalledWith([awsTarget]);
			expect(mocks.azureClear).toHaveBeenCalledWith([azureTarget]);
		});

		it("should preserve result order for mixed providers", async () => {
			const targets = [azureTarget, awsTarget];

			const result = await clearSecretCache(targets);

			expect(result[0]).toMatchObject({
				variableId: "var-2",
				provider: "azure",
			});

			expect(result[1]).toMatchObject({
				variableId: "var-1",
				provider: "aws",
			});
		});

		it("should return error results when cache clearing throws", async () => {
			mocks.awsClear.mockImplementation(() => {
				throw new Error("Unable to clear AWS cache");
			});

			const result = await clearSecretCache([awsTarget]);

			expect(result).toEqual([
				{
					...awsTarget,
					provider: "aws",
					ok: false,
					error: "Unable to clear AWS cache",
				},
			]);
		});

		it("should return an empty array for empty targets", async () => {
			const result = await clearSecretCache([]);

			expect(result).toEqual([]);
			expect(mocks.awsClear).not.toHaveBeenCalled();
			expect(mocks.azureClear).not.toHaveBeenCalled();
		});
	});

	describe("Provider loading", () => {
		it("should reuse the loaded provider implementation", async () => {
			await getSecretCached("aws", "default", "secret-1");
			await getSecretCached("aws", "default", "secret-2");

			expect(mocks.awsGetSecretCached).toHaveBeenCalledTimes(2);
		});

		it("should support loading both providers", async () => {
			await getSecretCached("aws", "default", "secret-1");
			await getSecretCached("azure", "vault-1", "secret-2");

			expect(mocks.awsGetSecretCached).toHaveBeenCalledTimes(1);
			expect(mocks.azureGetSecretCached).toHaveBeenCalledTimes(1);
		});
	});
});
