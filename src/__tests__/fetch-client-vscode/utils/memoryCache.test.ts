import { beforeEach, describe, expect, it } from "vitest";
import { MemoryCache } from "../../../fetch-client-vscode/utils/memoryCache";

describe("MemoryCache", () => {
	let cache: MemoryCache<number>;

	beforeEach(() => {
		cache = new MemoryCache<number>();
	});

	it("returns undefined for a missing key", () => {
		expect(cache.get("nope")).toBeUndefined();
	});

	it("stores and returns a value", () => {
		cache.set("a", 1);

		expect(cache.get("a")).toBe(1);
	});

	it("overwrites an existing value", () => {
		cache.set("a", 1);
		cache.set("a", 2);

		expect(cache.get("a")).toBe(2);
	});

	it("stores zero rather than treating it as missing", () => {
		cache.set("zero", 0);

		expect(cache.get("zero")).toBe(0);
	});

	it("keeps null values distinct from missing keys", () => {
		const nullable = new MemoryCache<string | null>();
		nullable.set("k", null);

		expect(nullable.get("k")).toBeNull();
		expect(nullable.get("other")).toBeUndefined();
	});

	it("deletes one key and leaves the others", () => {
		cache.set("a", 1);
		cache.set("b", 2);

		cache.delete("a");

		expect(cache.get("a")).toBeUndefined();
		expect(cache.get("b")).toBe(2);
	});

	it("ignores deleting a missing key", () => {
		expect(() => cache.delete("missing")).not.toThrow();
	});

	it("clear removes every key", () => {
		cache.set("a", 1);
		cache.set("b", 2);

		cache.clear();

		expect(cache.get("a")).toBeUndefined();
		expect(cache.get("b")).toBeUndefined();
	});

	it("keeps separate instances isolated", () => {
		const other = new MemoryCache<number>();
		cache.set("a", 1);

		expect(other.get("a")).toBeUndefined();
	});

	it("treats keys as case-sensitive", () => {
		cache.set("Key", 1);

		expect(cache.get("key")).toBeUndefined();
	});

	it("returns the same reference for object values", () => {
		const objCache = new MemoryCache<{ n: number }>();
		const value = { n: 1 };
		objCache.set("o", value);

		expect(objCache.get("o")).toBe(value);
	});
});
