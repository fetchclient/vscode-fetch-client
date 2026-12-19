import EventEmitter from "events";
import fs from "fs";
import http from "http";
import https from "https";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { writeLog } from "../../../fetch-client-core/helpers/logger/logger";
import { ICollections } from "../../../fetch-client-core/types/sidebar.types";
import {
	generateMockFromCollection,
	generateMockFromOpenAPI,
} from "../../../fetch-client-vscode/utils/mockGenerators";

vi.mock("fs", () => ({ default: { readFileSync: vi.fn() } }));
vi.mock("https", () => ({ default: { get: vi.fn() } }));
vi.mock("http", () => ({ default: { get: vi.fn() } }));
vi.mock("uuid", () => ({ v4: () => "test-uuid" }));
vi.mock("../../../fetch-client-core/helpers/logger/logger", () => ({
	writeLog: vi.fn(),
}));

beforeEach(() => {
	vi.clearAllMocks();
});

const req = (overrides: Record<string, unknown> = {}) => ({
	id: "r",
	name: "",
	url: "/users",
	method: "get",
	...overrides,
});

const collection = (data: unknown[]) =>
	({ name: "API", data }) as unknown as ICollections;

const routesFrom = (data: unknown[]) =>
	generateMockFromCollection(collection(data));

const fromFile = (content: string) => {
	vi.mocked(fs.readFileSync).mockReturnValue(content as never);
	return generateMockFromOpenAPI({ source: "file", value: "spec.json" });
};

const fakeGet = (body: string) =>
	vi.fn((_url: string, _opts: unknown, cb: (res: EventEmitter) => void) => {
		const reqEmitter = Object.assign(new EventEmitter(), { destroy: vi.fn() });
		setImmediate(() => {
			const res = new EventEmitter();
			cb(res);
			res.emit("data", body);
			res.emit("end");
		});
		return reqEmitter;
	});

describe("generateMockFromCollection", () => {
	it("maps an absolute url to its path and uppercases the method", () => {
		const [route] = routesFrom([
			req({ name: "List", url: "https://api.test/users?page=2" }),
		]);

		expect(route).toMatchObject({
			id: "test-uuid",
			name: "List",
			method: "GET",
			path: "/users",
			statusCode: 200,
			bodyType: "json",
			delayMs: 0,
			isEnabled: true,
		});
		expect(JSON.parse(route.body)).toEqual({ message: "Mock response" });
	});

	it("keeps the path of a relative url", () => {
		const [route] = routesFrom([req({ url: "/orders/5" })]);

		expect(route.path).toBe("/orders/5");
	});

	it("drops the query string from a relative url", () => {
		const [route] = routesFrom([req({ url: "/search?q=1" })]);

		expect(route.path).toBe("/search");
	});

	it("uses METHOD and path as the name when the request has none", () => {
		const [route] = routesFrom([req({ name: "" })]);

		expect(route.name).toBe("GET /users");
	});

	it("walks nested folders", () => {
		const routes = routesFrom([
			{
				type: "folder",
				data: [{ type: "folder", data: [req({ url: "/a", name: "A" })] }],
			},
		]);

		expect(routes.map((r) => r.path)).toEqual(["/a"]);
	});

	it("handles a folder with no data", () => {
		expect(routesFrom([{ type: "folder" }])).toEqual([]);
	});

	it("skips requests without a url", () => {
		expect(routesFrom([req({ url: "" })])).toEqual([]);
	});

	it("keeps only the first route for the same method and path", () => {
		const routes = routesFrom([
			req({ name: "First" }),
			req({ name: "Second" }),
		]);

		expect(routes).toHaveLength(1);
		expect(routes[0].name).toBe("First");
	});

	it("keeps routes with different methods on the same path", () => {
		const routes = routesFrom([
			req({ method: "get" }),
			req({ method: "post" }),
		]);

		expect(routes.map((r) => r.method)).toEqual(["GET", "POST"]);
	});

	it("returns an empty list when the collection has no data", () => {
		expect(
			generateMockFromCollection({ name: "x" } as unknown as ICollections),
		).toEqual([]);
	});
});

describe("generateMockFromOpenAPI (file source)", () => {
	it("reads a JSON spec and builds routes from operations", async () => {
		const spec = {
			paths: {
				"/users/{id}": {
					get: {
						operationId: "getUser",
						responses: {
							"200": {
								content: {
									"application/json": { example: { id: 1 } },
								},
							},
						},
					},
				},
			},
		};

		const [route] = await fromFile(JSON.stringify(spec));

		expect(route).toMatchObject({
			name: "getUser",
			method: "GET",
			path: "/users/:id",
			statusCode: 200,
			bodyType: "json",
			headers: [{ key: "Content-Type", value: "application/json" }],
		});
		expect(JSON.parse(route.body)).toEqual({ id: 1 });
	});

	it("reads a YAML spec when the content does not start with a bracket", async () => {
		const yamlSpec = [
			"openapi: 3.0.0",
			"paths:",
			"  /ping:",
			"    get:",
			"      summary: Ping server",
			"      responses:",
			'        "200":',
			"          description: ok",
		].join("\n");

		const [route] = await fromFile(yamlSpec);

		expect(route).toMatchObject({ name: "Ping server", path: "/ping" });
	});

	it("uses METHOD and path as the name when there is no operationId or summary", async () => {
		const spec = { paths: { "/x": { delete: { responses: {} } } } };

		const [route] = await fromFile(JSON.stringify(spec));

		expect(route.name).toBe("DELETE /x");
	});

	it("uses 201 when 200 is absent", async () => {
		const spec = {
			paths: {
				"/x": { post: { responses: { "201": { description: "created" } } } },
			},
		};

		const [route] = await fromFile(JSON.stringify(spec));

		expect(route.statusCode).toBe(201);
	});

	it("uses the first 2xx status when no common success code is present", async () => {
		const spec = {
			paths: {
				"/x": { get: { responses: { "207": { description: "multi" } } } },
			},
		};

		const [route] = await fromFile(JSON.stringify(spec));

		expect(route.statusCode).toBe(207);
	});

	it("defaults to 200 when the operation has no responses", async () => {
		const spec = { paths: { "/x": { get: {} } } };

		const [route] = await fromFile(JSON.stringify(spec));

		expect(route.statusCode).toBe(200);
		expect(route.body).toBe("{}");
	});

	it("uses the first named example's value", async () => {
		const spec = {
			paths: {
				"/x": {
					get: {
						responses: {
							"200": {
								content: {
									"application/json": {
										examples: { a: { value: { x: 1 } } },
									},
								},
							},
						},
					},
				},
			},
		};

		const [route] = await fromFile(JSON.stringify(spec));

		expect(JSON.parse(route.body)).toEqual({ x: 1 });
	});

	it("builds the body from the schema's property types", async () => {
		const schema = {
			type: "object",
			properties: {
				name: { type: "string" },
				count: { type: "integer" },
				ok: { type: "boolean" },
				tags: { type: "array", items: { type: "string" } },
			},
		};
		const spec = {
			paths: {
				"/x": {
					get: {
						responses: {
							"200": { content: { "application/json": { schema } } },
						},
					},
				},
			},
		};

		const [route] = await fromFile(JSON.stringify(spec));

		expect(JSON.parse(route.body)).toEqual({
			name: "string",
			count: 0,
			ok: true,
			tags: ["string"],
		});
	});

	it("uses the first enum value from a schema", async () => {
		const spec = {
			paths: {
				"/x": {
					get: {
						responses: {
							"200": {
								content: {
									"application/json": {
										schema: { type: "string", enum: ["a", "b"] },
									},
								},
							},
						},
					},
				},
			},
		};

		const [route] = await fromFile(JSON.stringify(spec));

		expect(JSON.parse(route.body)).toBe("a");
	});

	it.each([
		["application/xml", "xml"],
		["text/html", "html"],
		["text/plain", "text"],
	])("maps %s to body type %s", async (contentType, bodyType) => {
		const spec = {
			paths: {
				"/x": {
					get: {
						responses: {
							"200": {
								content: { [contentType]: { example: "x" } },
							},
						},
					},
				},
			},
		};

		const [route] = await fromFile(JSON.stringify(spec));

		expect(route.bodyType).toBe(bodyType);
		expect(route.headers).toEqual([
			{ key: "Content-Type", value: contentType },
		]);
	});

	it("converts every {param} to :param", async () => {
		const spec = { paths: { "/a/{x}/b/{y}": { get: {} } } };

		const [route] = await fromFile(JSON.stringify(spec));

		expect(route.path).toBe("/a/:x/b/:y");
	});

	it("rejects and logs when the file cannot be read", async () => {
		vi.mocked(fs.readFileSync).mockImplementation(() => {
			throw new Error("ENOENT");
		});

		await expect(
			generateMockFromOpenAPI({ source: "file", value: "missing.json" }),
		).rejects.toThrow("ENOENT");
		expect(writeLog).toHaveBeenCalledWith(
			"error::generateMockFromOpenAPI(): Error: ENOENT",
		);
	});

	it("rejects malformed JSON that starts with a brace", async () => {
		await expect(fromFile("{ not json")).rejects.toThrow();
	});

	it.fails("resolves $ref in response schemas", async () => {
		const spec = {
			paths: {
				"/x": {
					get: {
						responses: {
							"200": {
								content: {
									"application/json": {
										schema: { $ref: "#/components/schemas/User" },
									},
								},
							},
						},
					},
				},
			},
			components: {
				schemas: {
					User: { type: "object", properties: { id: { type: "integer" } } },
				},
			},
		};

		const [route] = await fromFile(JSON.stringify(spec));

		expect(JSON.parse(route.body)).toEqual({ id: 0 });
	});
});

describe("generateMockFromOpenAPI (url source)", () => {
	const spec = JSON.stringify({ paths: { "/ping": { get: {} } } });

	it("fetches https urls with https.get", async () => {
		vi.mocked(https.get).mockImplementation(fakeGet(spec) as never);

		const routes = await generateMockFromOpenAPI({
			source: "url",
			value: "https://example.com/spec.json",
		});

		expect(https.get).toHaveBeenCalledWith(
			"https://example.com/spec.json",
			{ timeout: 10000 },
			expect.any(Function),
		);
		expect(http.get).not.toHaveBeenCalled();
		expect(routes).toHaveLength(1);
	});

	it("fetches http urls with http.get", async () => {
		vi.mocked(http.get).mockImplementation(fakeGet(spec) as never);

		await generateMockFromOpenAPI({
			source: "url",
			value: "http://example.com/spec.json",
		});

		expect(http.get).toHaveBeenCalled();
		expect(https.get).not.toHaveBeenCalled();
	});

	it("rejects when the request fails", async () => {
		vi.mocked(https.get).mockImplementation((() => {
			const reqEmitter = new EventEmitter();
			setImmediate(() => reqEmitter.emit("error", new Error("ECONNREFUSED")));
			return reqEmitter;
		}) as never);

		await expect(
			generateMockFromOpenAPI({
				source: "url",
				value: "https://example.com/spec.json",
			}),
		).rejects.toThrow("ECONNREFUSED");
	});
});
