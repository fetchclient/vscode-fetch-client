import { describe, expect, it } from "vitest";
import {
	DataEntityProxy,
	FetchClientVariableProxy,
} from "../../../../fetch-client-core/helpers/validators/fetchClientVariableValidator";

function createValidVariablePayload(overrides: Record<string, unknown> = {}) {
	return {
		app: "Fetch Client",
		id: "var-1",
		name: "Development",
		version: "1.0",
		type: "variables",
		createdTime: "2026-01-01T00:00:00.000Z",
		exportedDate: "2026-01-02T00:00:00.000Z",
		isActive: true,
		data: [
			{ isChecked: true, key: "BASE_URL", value: "https://api.example.com" },
			{ isChecked: false, key: "TIMEOUT", value: 5000 },
		],
		...overrides,
	};
}

describe("FetchClientVariableProxy", () => {
	it("parses a valid variable export JSON string", () => {
		const payload = createValidVariablePayload();
		const proxy = FetchClientVariableProxy.Parse(JSON.stringify(payload));

		expect(proxy).toBeInstanceOf(FetchClientVariableProxy);
		expect(proxy.app).toBe("Fetch Client");
		expect(proxy.type).toBe("variables");
		expect(proxy.isActive).toBe(true);
		expect(proxy.data).toHaveLength(2);
		expect(proxy.data?.[0]).toBeInstanceOf(DataEntityProxy);
		expect(proxy.data?.[1].value).toBe(5000);
	});

	it("normalizes undefined data to null", () => {
		const payload = createValidVariablePayload({ data: undefined });
		const proxy = FetchClientVariableProxy.Create(payload);

		expect(proxy.data).toBeNull();
	});

	it("accepts null data", () => {
		const payload = createValidVariablePayload({ data: null });
		const proxy = FetchClientVariableProxy.Create(payload);

		expect(proxy.data).toBeNull();
	});

	it("throws TypeError for null, undefined, primitive, or array root", () => {
		expect(() => FetchClientVariableProxy.Create(null)).toThrow(TypeError);
		expect(() => FetchClientVariableProxy.Create(undefined)).toThrow(TypeError);
		expect(() => FetchClientVariableProxy.Create("invalid")).toThrow(TypeError);
		expect(() => FetchClientVariableProxy.Create([])).toThrow(TypeError);
	});

	it("throws TypeError when app or type does not match expected constants", () => {
		expect(() =>
			FetchClientVariableProxy.Create(
				createValidVariablePayload({ app: "Other App" }),
			),
		).toThrow(TypeError);

		expect(() =>
			FetchClientVariableProxy.Create(
				createValidVariablePayload({ type: "collections" }),
			),
		).toThrow(TypeError);
	});

	it("throws TypeError when required fields have invalid types", () => {
		expect(() =>
			FetchClientVariableProxy.Create(
				createValidVariablePayload({ isActive: "true" }),
			),
		).toThrow(TypeError);

		expect(() =>
			FetchClientVariableProxy.Create(
				createValidVariablePayload({ data: "not-an-array" }),
			),
		).toThrow(TypeError);
	});
});

describe("DataEntityProxy", () => {
	it("parses valid entries with string or number values", () => {
		const strEntity = DataEntityProxy.Parse(
			JSON.stringify({ isChecked: true, key: "TOKEN", value: "abc" }),
		);
		const numEntity = DataEntityProxy.Create({
			isChecked: false,
			key: "PORT",
			value: 8080,
		});

		expect(strEntity.key).toBe("TOKEN");
		expect(strEntity.value).toBe("abc");
		expect(numEntity.value).toBe(8080);
	});

	it("throws TypeError for invalid entry fields or root types", () => {
		expect(() => DataEntityProxy.Create(null)).toThrow(TypeError);
		expect(() => DataEntityProxy.Create([])).toThrow(TypeError);
		expect(() =>
			DataEntityProxy.Create({ isChecked: "yes", key: "K", value: "V" }),
		).toThrow(TypeError);
		expect(() =>
			DataEntityProxy.Create({ isChecked: true, key: 123, value: "V" }),
		).toThrow(TypeError);
		expect(() =>
			DataEntityProxy.Create({ isChecked: true, key: "K", value: true }),
		).toThrow(TypeError);
	});
});
