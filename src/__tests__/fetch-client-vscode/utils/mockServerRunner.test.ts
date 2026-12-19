import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { IMockServer } from "../../../fetch-client-core/types/mockServer.types";
import {
	startMockServer,
	stopAllMockServers,
	getActiveServerCount,
	getRequestLogs,
	clearRequestLogs,
	getServerStatus,
	stopMockServer,
} from "../../../fetch-client-vscode/utils/mockServerRunner";

vi.mock("../../../fetch-client-core/helpers/logger/logger", () => ({
	writeLog: vi.fn(),
}));

let nextPort = 9000;

const route = (overrides: Record<string, unknown> = {}) => ({
	id: "r1",
	name: "hello",
	method: "GET",
	path: "/hello",
	statusCode: 200,
	bodyType: "json",
	body: '{"ok":true}',
	headers: [],
	delayMs: 0,
	isEnabled: true,
	bodyMatcher: { enabled: false, matchType: "none", value: "" },
	...overrides,
});

const server = (routes: unknown[], port = nextPort++, id = `srv-${port}`) =>
	({ id, name: "test", port, routes }) as unknown as IMockServer;

const base = (port: number) => `http://127.0.0.1:${port}`;

const onLog = vi.fn();

async function start(routes: unknown[], port?: number) {
	const s = server(routes, port);
	const result = await startMockServer(s, onLog);
	expect(result.success).toBe(true);
	return s;
}

beforeEach(() => {
	vi.clearAllMocks();
});

afterEach(() => {
	stopAllMockServers();
});

describe("startMockServer validation", () => {
	it("rejects ports below the minimum", async () => {
		const result = await startMockServer(server([], 80), onLog);

		expect(result).toEqual({
			success: false,
			error: "Port must be between 1024 and 9999.",
		});
	});

	it("rejects ports above the maximum", async () => {
		const result = await startMockServer(server([], 10000), onLog);

		expect(result.success).toBe(false);
	});

	it("reports success without a second listener when the id is already running", async () => {
		const s = await start([]);

		const again = await startMockServer(s, onLog);

		expect(again.success).toBe(true);
		expect(getActiveServerCount()).toBe(1);
	});

	it("reports a port that is already in use", async () => {
		const s = await start([]);

		const result = await startMockServer(server([], s.port, "other-id"), onLog);

		expect(result).toEqual({
			success: false,
			error: `Port ${s.port} is already in use.`,
		});
	});

	it("refuses to start more servers than the concurrent limit", async () => {
		for (let i = 0; i < 5; i++) {
			await start([]);
		}

		const result = await startMockServer(server([]), onLog);

		expect(getActiveServerCount()).toBe(5);
		expect(result).toEqual({
			success: false,
			error: "Maximum of 5 concurrent mock servers reached.",
		});
	});
});

describe("routing", () => {
	it("serves a matching route with its status, body and headers", async () => {
		const s = await start([
			route({
				statusCode: 201,
				body: '{"id":7}',
				headers: [{ key: "X-Custom", value: "yes" }],
			}),
		]);

		const res = await fetch(`${base(s.port)}/hello`);

		expect(res.status).toBe(201);
		expect(res.headers.get("content-type")).toBe("application/json");
		expect(res.headers.get("x-custom")).toBe("yes");
		expect(res.headers.get("x-mock-server")).toBe("Fetch-Client");
		expect(res.headers.get("access-control-allow-origin")).toBe("*");
		expect(await res.json()).toEqual({ id: 7 });
	});

	it("returns a 404 JSON error when no route matches the path", async () => {
		const s = await start([route()]);

		const res = await fetch(`${base(s.port)}/missing`);

		expect(res.status).toBe(404);
		expect(await res.json()).toEqual({
			error: "No matching mock route found.",
		});
	});

	it("matches only the configured HTTP method", async () => {
		const s = await start([route({ method: "GET" })]);

		const res = await fetch(`${base(s.port)}/hello`, { method: "POST" });

		expect(res.status).toBe(404);
	});

	it("treats the * method as matching every method", async () => {
		const s = await start([route({ method: "*" })]);

		const res = await fetch(`${base(s.port)}/hello`, { method: "POST" });

		expect(res.status).toBe(200);
	});

	it("ignores disabled routes", async () => {
		const s = await start([route({ isEnabled: false })]);

		const res = await fetch(`${base(s.port)}/hello`);

		expect(res.status).toBe(404);
	});

	it("sends an empty body and text/plain for bodyType none", async () => {
		const s = await start([route({ bodyType: "none", body: "ignored" })]);

		const res = await fetch(`${base(s.port)}/hello`);

		expect(await res.text()).toBe("");
		expect(res.headers.get("content-type")).toBe("text/plain");
	});

	it("delays the response by delayMs", async () => {
		const s = await start([route({ delayMs: 100 })]);

		const t0 = Date.now();
		await fetch(`${base(s.port)}/hello`);

		expect(Date.now() - t0).toBeGreaterThanOrEqual(90);
	});
});

describe("body matchers", () => {
	const postItems = (port: number, body: string) =>
		fetch(`${base(port)}/items`, { method: "POST", body });

	const matcherServer = (matcher: Record<string, unknown>) =>
		start([
			route({
				id: "matched",
				method: "POST",
				path: "/items",
				statusCode: 201,
				bodyMatcher: matcher,
			}),
			route({
				id: "fallback",
				method: "POST",
				path: "/items",
				statusCode: 400,
			}),
		]);

	it("matches an exact body", async () => {
		const s = await matcherServer({
			enabled: true,
			matchType: "exact",
			value: '{"a":1}',
		});

		expect((await postItems(s.port, '{"a":1}')).status).toBe(201);
		expect((await postItems(s.port, '{"a":2}')).status).toBe(400);
	});

	it("matches a body that contains the value", async () => {
		const s = await matcherServer({
			enabled: true,
			matchType: "contains",
			value: "needle",
		});

		expect((await postItems(s.port, "xx needle xx")).status).toBe(201);
		expect((await postItems(s.port, "no match")).status).toBe(400);
	});

	it("matches JSON when the request contains the expected fields", async () => {
		const s = await matcherServer({
			enabled: true,
			matchType: "json",
			value: '{"user":{"role":"admin"}}',
		});

		expect(
			(await postItems(s.port, '{"user":{"role":"admin","id":5}}')).status,
		).toBe(201);
		expect((await postItems(s.port, '{"user":{"role":"guest"}}')).status).toBe(
			400,
		);
	});

	it("does not match a JSON matcher against a body that is not JSON", async () => {
		const s = await matcherServer({
			enabled: true,
			matchType: "json",
			value: '{"a":1}',
		});

		expect((await postItems(s.port, "not json")).status).toBe(400);
	});
});

describe("request logs", () => {
	it("records each request with method, path, status and matched route", async () => {
		const s = await start([route()]);

		await fetch(`${base(s.port)}/hello`);

		const [log] = getRequestLogs(s.id);
		expect(log).toMatchObject({
			method: "GET",
			path: "/hello",
			statusCode: 200,
			matchedRouteId: "r1",
		});
		expect(typeof log.durationMs).toBe("number");
		expect(onLog).toHaveBeenCalledWith(
			s.id,
			expect.objectContaining({ statusCode: 200, matchedRouteId: "r1" }),
		);
	});

	it("records a null matchedRouteId for 404 responses", async () => {
		const s = await start([route()]);

		await fetch(`${base(s.port)}/missing`);

		expect(getRequestLogs(s.id)[0]).toMatchObject({
			statusCode: 404,
			matchedRouteId: null,
		});
	});

	it("keeps only the most recent 200 entries", async () => {
		const s = await start([route()]);

		for (let i = 0; i < 201; i++) {
			const res = await fetch(`${base(s.port)}/hello?n=${i}`);
			await res.text();
		}

		const logs = getRequestLogs(s.id);
		expect(logs).toHaveLength(200);
		expect(logs[199].path).toBe("/hello?n=200");
	});

	it("clearRequestLogs empties the log for a server", async () => {
		const s = await start([route()]);
		await (await fetch(`${base(s.port)}/hello`)).text();

		clearRequestLogs(s.id);

		expect(getRequestLogs(s.id)).toEqual([]);
	});

	it("returns an empty list for an unknown server", () => {
		expect(getRequestLogs("unknown")).toEqual([]);
	});
});

describe("status", () => {
	it("reports running after start and stopped right after stop", async () => {
		const s = await start([]);
		expect(getServerStatus(s.id)).toBe("running");

		stopMockServer(s.id);

		expect(getServerStatus(s.id)).toBe("stopped");
		expect(getActiveServerCount()).toBe(0);
	});

	it("reports stopped for an unknown server", () => {
		expect(getServerStatus("unknown")).toBe("stopped");
	});
});
