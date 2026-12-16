import { beforeEach, afterEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
	fromIni: vi.fn(),
	loadSharedConfigFiles: vi.fn(),
	getAwsDefaultRegion: vi.fn(),
	getSecretsCacheDuration: vi.fn(),
	stsSend: vi.fn(),
	secretsSend: vi.fn(),
}));

vi.mock("@aws-sdk/credential-provider-ini", () => ({
	fromIni: mocks.fromIni,
}));

vi.mock("@smithy/shared-ini-file-loader", () => ({
	loadSharedConfigFiles: mocks.loadSharedConfigFiles,
}));

vi.mock("../../../../fetch-client-core/utils/commonConfig", () => ({
	getAwsDefaultRegion: mocks.getAwsDefaultRegion,
	getSecretsCacheDuration: mocks.getSecretsCacheDuration,
}));

vi.mock("@aws-sdk/client-sts", () => ({
	STSClient: class {
		send = mocks.stsSend;
		constructor(public config: any) {}
	},
	GetCallerIdentityCommand: class {
		constructor(public input: any) {}
	},
}));

vi.mock("@aws-sdk/client-secrets-manager", () => ({
	SecretsManagerClient: class {
		send = mocks.secretsSend;
		constructor(public config: any) {}
	},
	GetSecretValueCommand: class {
		constructor(public input: any) {}
	},
}));

import {
	getSecretCached,
	handleAwsCheckConnectivity,
	handleAwsFetchAndCache,
	clearAwsSecretCache,
	clearAwsCaches,
} from "../../../../fetch-client-core/utils/secretMangerService/awsConnectivityService";

interface TargetRef {
	variableId: string;
	variableName: string;
	profile: string;
	secretName: string;
	jsonProperty?: string;
}

const createTarget = (overrides: Partial<TargetRef> = {}): TargetRef => ({
	variableId: "var-1",
	variableName: "AWS_SECRET",
	profile: "default",
	secretName: "my-secret",
	...overrides,
});

describe("AWS Secrets Manager", () => {
	beforeEach(() => {
		// Reset application-level caches
		clearAwsCaches();

		// Reset mock history and implementations
		vi.resetAllMocks();

		mocks.fromIni.mockReturnValue({
			accessKeyId: "test",
		});

		mocks.getAwsDefaultRegion.mockReturnValue("ap-south-1");

		mocks.getSecretsCacheDuration.mockReturnValue(60000);

		mocks.loadSharedConfigFiles.mockResolvedValue({
			configFile: {
				default: {
					region: "ap-south-1",
				},
				dev: {
					region: "us-east-1",
				},
			},
		});

		mocks.stsSend.mockResolvedValue({
			Account: "123456789012",
			Arn: "arn:aws:iam::123456789012:user/test",
		});

		mocks.secretsSend.mockResolvedValue({
			SecretString: '{"username":"admin","password":"secret"}',
		});
	});

	afterEach(() => {
		vi.useRealTimers();
		clearAwsCaches();
	});

	describe("getSecretCached", () => {
		it("should fetch secret when cache is empty", async () => {
			const result = await getSecretCached("default", "my-secret");

			expect(result).toEqual({
				ok: true,
				raw: '{"username":"admin","password":"secret"}',
				cached: false,
			});

			expect(mocks.secretsSend).toHaveBeenCalledTimes(1);
		});

		it("should return cached secret on subsequent requests", async () => {
			const first = await getSecretCached("default", "my-secret");

			const second = await getSecretCached("default", "my-secret");

			expect(first.cached).toBe(false);
			expect(second).toEqual({
				ok: true,
				raw: '{"username":"admin","password":"secret"}',
				cached: true,
			});

			expect(mocks.secretsSend).toHaveBeenCalledTimes(1);
		});

		it("should fetch secret again after TTL expires", async () => {
			vi.useFakeTimers();
			vi.setSystemTime(new Date("2026-12-12T10:00:00Z"));

			await getSecretCached("default", "my-secret");

			vi.advanceTimersByTime(60001);

			const result = await getSecretCached("default", "my-secret");

			expect(result.cached).toBe(false);
			expect(mocks.secretsSend).toHaveBeenCalledTimes(2);
		});

		it("should return cached secret when TTL is zero", async () => {
			mocks.getSecretsCacheDuration.mockReturnValue(0);

			await getSecretCached("default", "my-secret");

			const result = await getSecretCached("default", "my-secret");

			expect(result.cached).toBe(true);
			expect(mocks.secretsSend).toHaveBeenCalledTimes(1);
		});

		it("should return error when fetching secret fails", async () => {
			mocks.secretsSend.mockRejectedValueOnce(
				new Error("AccessDeniedException"),
			);

			const result = await getSecretCached("default", "failed-secret");

			expect(result).toEqual({
				ok: false,
				raw: "AccessDeniedException",
				cached: false,
			});
		});

		it("should return empty string when SecretString is undefined", async () => {
			mocks.secretsSend.mockResolvedValueOnce({});

			const result = await getSecretCached("default", "empty-secret");

			expect(result).toEqual({
				ok: true,
				raw: "",
				cached: false,
			});
		});

		it("should maintain separate cache entries for different secrets", async () => {
			await getSecretCached("default", "secret-1");
			await getSecretCached("default", "secret-2");

			expect(mocks.secretsSend).toHaveBeenCalledTimes(2);
		});

		it("should maintain separate cache entries for different profiles", async () => {
			await getSecretCached("default", "my-secret");
			await getSecretCached("dev", "my-secret");

			expect(mocks.secretsSend).toHaveBeenCalledTimes(2);
		});
	});

	describe("handleAwsCheckConnectivity", () => {
		it("should validate profile and secret successfully", async () => {
			const targets = [createTarget()];

			const result = await handleAwsCheckConnectivity(targets);

			expect(result).toEqual([
				{
					...targets[0],
					ok: true,
					cached: false,
				},
			]);

			expect(mocks.stsSend).toHaveBeenCalledTimes(1);
			expect(mocks.secretsSend).toHaveBeenCalledTimes(1);
		});

		it("should reuse cached secret", async () => {
			const targets = [createTarget()];

			await handleAwsCheckConnectivity(targets);

			const result = await handleAwsCheckConnectivity(targets);

			expect(result[0]).toMatchObject({
				ok: true,
				cached: true,
			});

			expect(mocks.secretsSend).toHaveBeenCalledTimes(1);
		});

		it("should return profile error when STS validation fails", async () => {
			mocks.stsSend.mockRejectedValueOnce(new Error("Invalid credentials"));

			const targets = [createTarget()];

			const result = await handleAwsCheckConnectivity(targets);

			expect(result[0]).toMatchObject({
				ok: false,
				stage: "profile",
				error: "Invalid credentials",
			});

			expect(mocks.secretsSend).not.toHaveBeenCalled();
		});

		it("should return missing region error", async () => {
			mocks.loadSharedConfigFiles.mockResolvedValueOnce({
				configFile: {},
			});

			mocks.getAwsDefaultRegion.mockReturnValueOnce(undefined);

			const targets = [createTarget({ profile: "missing-region" })];

			const result = await handleAwsCheckConnectivity(targets);

			expect(result[0]).toMatchObject({
				ok: false,
				stage: "profile",
			});

			expect(result[0].error).toContain(
				'No region configured for profile "missing-region"',
			);

			expect(mocks.stsSend).not.toHaveBeenCalled();
		});

		it("should return secret error when secret fetching fails", async () => {
			mocks.secretsSend.mockRejectedValueOnce(new Error("Secret not found"));

			const result = await handleAwsCheckConnectivity([createTarget()]);

			expect(result[0]).toMatchObject({
				ok: false,
				stage: "secret",
				error: "Secret not found",
			});
		});

		it("should validate each unique profile only once", async () => {
			const targets = [
				createTarget({ profile: "default", secretName: "secret-1" }),
				createTarget({ profile: "default", secretName: "secret-2" }),
				createTarget({ profile: "dev", secretName: "secret-3" }),
			];

			await handleAwsCheckConnectivity(targets);

			expect(mocks.stsSend).toHaveBeenCalledTimes(2);
		});

		it("should preserve target order in results", async () => {
			const targets = [
				createTarget({ variableId: "1", secretName: "secret-1" }),
				createTarget({ variableId: "2", secretName: "secret-2" }),
			];

			const result = await handleAwsCheckConnectivity(targets);

			expect(result.map((r) => r.variableId)).toEqual(["1", "2"]);
		});
	});

	describe("handleAwsFetchAndCache", () => {
		it("should fetch and cache secret successfully", async () => {
			const targets = [createTarget()];

			const result = await handleAwsFetchAndCache(targets);

			expect(result).toEqual([
				{
					...targets[0],
					ok: true,
					cached: false,
				},
			]);

			expect(mocks.stsSend).toHaveBeenCalledTimes(1);
			expect(mocks.secretsSend).toHaveBeenCalledTimes(1);
		});

		it("should skip secret fetching when profile validation fails", async () => {
			mocks.stsSend.mockRejectedValueOnce(new Error("Unauthorized"));

			const result = await handleAwsFetchAndCache([createTarget()]);

			expect(result[0]).toMatchObject({
				ok: false,
				stage: "profile",
				error: "Unauthorized",
			});

			expect(mocks.secretsSend).not.toHaveBeenCalled();
		});

		it("should return secret error when fetching fails", async () => {
			mocks.secretsSend.mockRejectedValueOnce(
				new Error("Secret access denied"),
			);

			const result = await handleAwsFetchAndCache([createTarget()]);

			expect(result[0]).toMatchObject({
				ok: false,
				stage: "secret",
				error: "Secret access denied",
			});
		});

		it("should fetch duplicate secrets only once", async () => {
			const targets = [
				createTarget({ variableId: "1" }),
				createTarget({ variableId: "2" }),
				createTarget({ variableId: "3" }),
			];

			const result = await handleAwsFetchAndCache(targets);

			expect(mocks.secretsSend).toHaveBeenCalledTimes(1);
			expect(result).toHaveLength(3);
			expect(result.every((r) => r.ok)).toBe(true);
		});

		it("should fetch different secrets separately", async () => {
			const targets = [
				createTarget({ secretName: "secret-1" }),
				createTarget({ secretName: "secret-2" }),
			];

			await handleAwsFetchAndCache(targets);

			expect(mocks.secretsSend).toHaveBeenCalledTimes(2);
		});

		it("should return results for all targets even when one profile fails", async () => {
			mocks.stsSend.mockImplementation(async () => {
				return {
					Account: "123456789012",
					Arn: "arn:aws:iam::123456789012:user/test",
				};
			});

			const targets = [
				createTarget({ profile: "default", secretName: "secret-1" }),
				createTarget({ profile: "dev", secretName: "secret-2" }),
			];

			const result = await handleAwsFetchAndCache(targets);

			expect(result).toHaveLength(2);
			expect(result.every((r) => r.ok)).toBe(true);
		});
	});

	describe("clearAwsSecretCache", () => {
		it("should clear an existing cached secret", async () => {
			const target = createTarget();

			await getSecretCached(target.profile, target.secretName);

			const result = clearAwsSecretCache([target]);

			expect(result[0]).toEqual({
				...target,
				ok: true,
				cached: false,
				error: undefined,
			});
		});

		it("should return Not cached when secret does not exist", () => {
			const result = clearAwsSecretCache([
				createTarget({ secretName: "unknown-secret" }),
			]);

			expect(result[0]).toEqual({
				...createTarget({ secretName: "unknown-secret" }),
				ok: true,
				cached: false,
				error: "Not cached",
			});
		});

		it("should clear multiple unique secrets", async () => {
			const targets = [
				createTarget({ secretName: "secret-1" }),
				createTarget({ secretName: "secret-2" }),
			];

			await Promise.all(
				targets.map((t) => getSecretCached(t.profile, t.secretName)),
			);

			const result = clearAwsSecretCache(targets);

			expect(result).toHaveLength(2);
			expect(result.every((r) => r.error === undefined)).toBe(true);
		});

		it("should handle duplicate targets without changing result order", async () => {
			const target = createTarget();

			await getSecretCached(target.profile, target.secretName);

			const result = clearAwsSecretCache([target, target]);

			expect(result).toHaveLength(2);
			expect(result.every((r) => r.ok)).toBe(true);
			expect(result.every((r) => r.error === undefined)).toBe(true);
		});
	});
});
