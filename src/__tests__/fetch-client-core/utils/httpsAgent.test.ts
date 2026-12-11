// httpsAgent.test.ts
import { describe, it, expect, vi, beforeEach } from "vitest";
import * as fs from "fs/promises";
import { getSSLCheck, getTLSCertificates } from "../../../fetch-client-core/utils/commonConfig";
import type { ITlsCertificate } from "../../../fetch-client-core/types/common.types";
import { clearHttpsAgentCache, getHttpsAgent, findCertificate } from "../../../fetch-client-core/utils/httpsAgent";

vi.mock("../../../fetch-client-core/utils/commonConfig", () => ({
	getSSLCheck: vi.fn(),
	getTLSCertificates: vi.fn(),
}));

vi.mock("fs/promises", () => ({
	readFile: vi.fn(),
}));

// Records constructor options so tests can inspect what was passed to https.Agent.
vi.mock("https", () => ({
	Agent: class MockAgent {
		options: Record<string, unknown>;
		constructor(options: Record<string, unknown>) {
			this.options = options;
		}
	},
}));

const makeCert = (
	overrides: Partial<ITlsCertificate> = {},
): ITlsCertificate =>
	({
		host: "api.example.com",
		type: "pem",
		certPath: "/certs/client.crt",
		keyPath: "/certs/client.key",
		pfxPath: "",
		passphrase: "",
		enabled: true,
		...overrides,
	}) as ITlsCertificate;

const readFileMock = vi.mocked(fs.readFile);

beforeEach(() => {
	vi.clearAllMocks();
	clearHttpsAgentCache();
	vi.mocked(getSSLCheck).mockReturnValue(true);
	vi.mocked(getTLSCertificates).mockReturnValue([]);
	readFileMock.mockImplementation(async (path) =>
		Buffer.from(`content:${String(path)}`),
	);
});

describe("getHttpsAgent", () => {
	it("returns undefined for http URLs", async () => {
		const agent = await getHttpsAgent("http://api.example.com/users");
		expect(agent).toBeUndefined();
	});

	it("throws for an invalid URL", async () => {
		await expect(getHttpsAgent("not a url")).rejects.toThrow(TypeError);
	});

	it("returns a default agent when no certificates are configured", async () => {
		const agent = (await getHttpsAgent("https://api.example.com")) as any;
		expect(agent.options).toEqual({ rejectUnauthorized: true });
		expect(readFileMock).not.toHaveBeenCalled();
	});

	it("returns a default agent when no certificate matches the host", async () => {
		vi.mocked(getTLSCertificates).mockReturnValue([
			makeCert({ host: "other.example.com" }),
		]);
		const agent = (await getHttpsAgent("https://api.example.com")) as any;
		expect(agent.options).toEqual({ rejectUnauthorized: true });
		expect(readFileMock).not.toHaveBeenCalled();
	});

	it("passes rejectUnauthorized from the SSL check setting", async () => {
		vi.mocked(getSSLCheck).mockReturnValue(false);
		const agent = (await getHttpsAgent("https://api.example.com")) as any;
		expect(agent.options.rejectUnauthorized).toBe(false);
	});

	it("builds a PEM agent with cert, key and passphrase", async () => {
		vi.mocked(getTLSCertificates).mockReturnValue([
			makeCert({ passphrase: "pw" }),
		]);
		const agent = (await getHttpsAgent("https://api.example.com")) as any;

		expect(readFileMock).toHaveBeenCalledWith("/certs/client.crt");
		expect(readFileMock).toHaveBeenCalledWith("/certs/client.key");
		expect(agent.options).toEqual({
			rejectUnauthorized: true,
			cert: Buffer.from("content:/certs/client.crt"),
			key: Buffer.from("content:/certs/client.key"),
			passphrase: "pw",
		});
		expect(agent.options).not.toHaveProperty("pfx");
	});

	it("builds a PFX agent when type is not pem", async () => {
		vi.mocked(getTLSCertificates).mockReturnValue([
			makeCert({
				type: "pfx",
				certPath: "",
				keyPath: "",
				pfxPath: "/certs/client.pfx",
				passphrase: "pw",
			}),
		]);
		const agent = (await getHttpsAgent("https://api.example.com")) as any;

		expect(readFileMock).toHaveBeenCalledWith("/certs/client.pfx");
		expect(agent.options).toEqual({
			rejectUnauthorized: true,
			pfx: Buffer.from("content:/certs/client.pfx"),
			passphrase: "pw",
		});
		expect(agent.options).not.toHaveProperty("cert");
	});

	it("throws when a PEM certificate is missing certPath or keyPath", async () => {
		vi.mocked(getTLSCertificates).mockReturnValue([
			makeCert({ keyPath: "" }),
		]);
		await expect(
			getHttpsAgent("https://api.example.com"),
		).rejects.toThrow("Invalid PEM certificate configuration for 'api.example.com'.");
	});

	it("throws when a PFX certificate is missing pfxPath", async () => {
		vi.mocked(getTLSCertificates).mockReturnValue([
			makeCert({ type: "pfx", pfxPath: "" }),
		]);
		await expect(
			getHttpsAgent("https://api.example.com"),
		).rejects.toThrow("Invalid PFX certificate configuration for 'api.example.com'.");
	});

	it("wraps file read errors with the host name", async () => {
		vi.mocked(getTLSCertificates).mockReturnValue([makeCert()]);
		readFileMock.mockRejectedValue(new Error("ENOENT"));
		await expect(
			getHttpsAgent("https://api.example.com"),
		).rejects.toThrow("Unable to load certificate 'api.example.com': ENOENT");
	});

	it("reuses the cached agent for the same certificate", async () => {
		vi.mocked(getTLSCertificates).mockReturnValue([makeCert()]);
		const first = await getHttpsAgent("https://api.example.com");
		const second = await getHttpsAgent("https://api.example.com");

		expect(second).toBe(first);
		expect(readFileMock).toHaveBeenCalledTimes(2);
	});

	it("reuses the default agent for the same rejectUnauthorized value", async () => {
		const first = await getHttpsAgent("https://api.example.com");
		const second = await getHttpsAgent("https://other.example.com");
		expect(second).toBe(first);
	});

	it("returns a different default agent when rejectUnauthorized changes", async () => {
		const strict = await getHttpsAgent("https://api.example.com");
		vi.mocked(getSSLCheck).mockReturnValue(false);
		const lax = await getHttpsAgent("https://api.example.com");
		expect(lax).not.toBe(strict);
	});

	it("creates a new agent after the cache is cleared", async () => {
		vi.mocked(getTLSCertificates).mockReturnValue([makeCert()]);
		const first = await getHttpsAgent("https://api.example.com");
		clearHttpsAgentCache();
		const second = await getHttpsAgent("https://api.example.com");
		expect(second).not.toBe(first);
	});
});

describe("findCertificate", () => {
	it("matches an exact host case-insensitively", () => {
		const cert = makeCert({ host: "API.Example.com" });
		expect(findCertificate("api.example.COM", [cert])).toBe(cert);
	});

	it("ignores disabled certificates on exact match", () => {
		const disabled = makeCert({ host: "api.example.com", enabled: false });
		expect(findCertificate("api.example.com", [disabled])).toBeUndefined();
	});

	it("treats a certificate without enabled set as enabled", () => {
		const cert = makeCert({ enabled: undefined });
		expect(findCertificate("api.example.com", [cert])).toBe(cert);
	});

	it("matches a wildcard host", () => {
		const cert = makeCert({ host: "*.example.com" });
		expect(findCertificate("api.example.com", [cert])).toBe(cert);
	});

	it("does not match a wildcard against the bare domain", () => {
		const cert = makeCert({ host: "*.example.com" });
		expect(findCertificate("example.com", [cert])).toBeUndefined();
	});

	it("prefers the most specific wildcard", () => {
		const broad = makeCert({ host: "*.company.com" });
		const specific = makeCert({ host: "*.api.company.com" });
		expect(
			findCertificate("v1.api.company.com", [broad, specific]),
		).toBe(specific);
	});

	it("prefers an exact match over a wildcard", () => {
		const wildcard = makeCert({ host: "*.example.com" });
		const exact = makeCert({ host: "api.example.com" });
		expect(findCertificate("api.example.com", [wildcard, exact])).toBe(exact);
	});

	it("skips disabled wildcards", () => {
		const disabled = makeCert({ host: "*.example.com", enabled: false });
		expect(findCertificate("api.example.com", [disabled])).toBeUndefined();
	});

	it("falls back to a wildcard when the exact match is disabled", () => {
		const wildcard = makeCert({ host: "*.example.com" });
		const disabledExact = makeCert({
			host: "api.example.com",
			enabled: false,
		});
		expect(
			findCertificate("api.example.com", [disabledExact, wildcard]),
		).toBe(wildcard);
	});

	it("returns undefined when nothing matches", () => {
		expect(
			findCertificate("api.example.com", [makeCert({ host: "other.io" })]),
		).toBeUndefined();
	});
});
