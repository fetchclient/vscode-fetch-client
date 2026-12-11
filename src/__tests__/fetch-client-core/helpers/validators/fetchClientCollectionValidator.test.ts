import { describe, expect, it } from "vitest";
import {
	ConditionEntityProxy,
	DataEntityProxy,
	FetchClientDataProxy,
	HeadersEntityProxy,
	PreFetchProxy,
	RequestsEntityProxy,
	TableDataEntity,
} from "../../../../fetch-client-core/helpers/validators/fetchClientCollectionValidator";

function createValidCollectionPayload(overrides: Record<string, unknown> = {}) {
	return {
		app: "Fetch Client",
		id: "col-1",
		name: "Users API",
		version: "1.0",
		type: "collections",
		createdTime: "2026-01-01T00:00:00.000Z",
		exportedDate: "2026-01-02T00:00:00.000Z",
		data: [
			{
				id: "req-1",
				name: "Get Users",
				type: null,
				createdTime: "2026-01-01T00:00:00.000Z",
				url: "https://api.example.com/users",
				method: "GET",
				params: [{ isChecked: true, key: "page", value: "1" }],
				headers: [
					{
						isChecked: true,
						isFixed: false,
						key: "Accept",
						value: "application/json",
					},
				],
				notes: "Fetch all users",
			},
		],
		...overrides,
	};
}

describe("FetchClientDataProxy", () => {
	it("parses a valid collection export JSON string", () => {
		const payload = createValidCollectionPayload();
		const proxy = FetchClientDataProxy.Parse(JSON.stringify(payload));

		expect(proxy).toBeInstanceOf(FetchClientDataProxy);
		expect(proxy.app).toBe("Fetch Client");
		expect(proxy.type).toBe("collections");
		expect(proxy.data).toHaveLength(1);
		expect(proxy.data?.[0]).toBeInstanceOf(DataEntityProxy);
		expect(proxy.data?.[0].params?.[0]).toBeInstanceOf(TableDataEntity);
		expect(proxy.data?.[0].headers?.[0]).toBeInstanceOf(HeadersEntityProxy);
	});

	it("normalizes undefined data and optional request fields to null", () => {
		const proxy = FetchClientDataProxy.Create(
			createValidCollectionPayload({ data: undefined }),
		);

		expect(proxy.data).toBeNull();
	});

	it("throws TypeError for null, undefined, primitive, or array root", () => {
		expect(() => FetchClientDataProxy.Create(null)).toThrow(TypeError);
		expect(() => FetchClientDataProxy.Create(undefined)).toThrow(TypeError);
		expect(() => FetchClientDataProxy.Create(42)).toThrow(TypeError);
		expect(() => FetchClientDataProxy.Create([])).toThrow(TypeError);
	});

	it("throws TypeError when app or type does not match expected constants", () => {
		expect(() =>
			FetchClientDataProxy.Create(
				createValidCollectionPayload({ app: "Wrong App" }),
			),
		).toThrow(TypeError);

		expect(() =>
			FetchClientDataProxy.Create(
				createValidCollectionPayload({ type: "variables" }),
			),
		).toThrow(TypeError);
	});

	it("throws TypeError when required fields or nested data items are invalid", () => {
		expect(() =>
			FetchClientDataProxy.Create(createValidCollectionPayload({ id: 123 })),
		).toThrow(TypeError);

		expect(() =>
			FetchClientDataProxy.Create(
				createValidCollectionPayload({ data: "not-an-array" }),
			),
		).toThrow(TypeError);

		expect(() =>
			FetchClientDataProxy.Create(
				createValidCollectionPayload({ data: [{ id: 123 }] }),
			),
		).toThrow(TypeError);
	});
});

describe("Nested collection proxies", () => {
	it("validates TableDataEntity", () => {
		const entity = TableDataEntity.Parse(
			JSON.stringify({ isChecked: true, key: "limit", value: "10" }),
		);
		expect(entity).toBeInstanceOf(TableDataEntity);
		expect(() =>
			TableDataEntity.Create({ isChecked: true, key: "limit", value: 10 }),
		).toThrow(TypeError);
	});

	it("validates HeadersEntityProxy and normalizes optional isFixed to null", () => {
		const header = HeadersEntityProxy.Create({
			isChecked: true,
			key: "Authorization",
			value: "Bearer token",
		});

		expect(header).toBeInstanceOf(HeadersEntityProxy);
		expect(header.isFixed).toBeNull();
	});

	it("validates PreFetchProxy, RequestsEntityProxy, and ConditionEntityProxy", () => {
		const preFetch = PreFetchProxy.Create({
			requests: [
				{
					reqId: "r1",
					parentId: "p1",
					colId: "c1",
					order: 1,
					condition: [
						{
							parameter: "Response Code",
							action: "equal",
							expectedValue: "200",
						},
					],
				},
			],
		});

		expect(preFetch).toBeInstanceOf(PreFetchProxy);
		expect(preFetch?.requests?.[0]).toBeInstanceOf(RequestsEntityProxy);
		expect(preFetch?.requests?.[0].condition?.[0]).toBeInstanceOf(
			ConditionEntityProxy,
		);
		expect(preFetch?.requests?.[0].condition?.[0].customParameter).toBeNull();
		expect(PreFetchProxy.Create(null)).toBeNull();
	});
});
