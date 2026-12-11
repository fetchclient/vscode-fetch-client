// src/fetch-client-core/helpers/mockGeneratorHelper.test.ts
import { describe, expect, it } from "vitest";
import { generateMockFromCollection } from "../../../fetch-client-core/helpers/mockGeneratorHelper";
import type { ICollections } from "../../../fetch-client-core/types/sidebar.types";

function collectionWith(data?: any[]): ICollections {
    return { data } as ICollections;
}

describe("generateMockFromCollection", () => {
    it("generates a route with default mock response settings", () => {
        const routes = generateMockFromCollection(
            collectionWith([
                {
                    name: "Get users",
                    method: "get",
                    url: "https://api.example.com/users?active=true",
                },
            ]),
        );

        expect(routes).toHaveLength(1);
        expect(routes[0]).toMatchObject({
            name: "Get users",
            method: "GET",
            path: "/users",
            statusCode: 200,
            bodyType: "json",
            body: JSON.stringify({ message: "Mock response" }, null, 2),
            headers: [{ key: "Content-Type", value: "application/json" }],
            delayMs: 0,
            isEnabled: true,
            bodyMatcher: {
                enabled: false,
                matchType: "none",
                value: "",
            },
        });
        expect(routes[0].id).toEqual(expect.any(String));
    });

    it("processes nested folders and supports relative URLs", () => {
        const routes = generateMockFromCollection(
            collectionWith([
                {
                    type: "folder",
                    data: [
                        {
                            method: "post",
                            url: "v1/items",
                        },
                    ],
                },
            ]),
        );

        expect(routes).toHaveLength(1);
        expect(routes[0]).toMatchObject({
            name: "POST /v1/items",
            method: "POST",
            path: "/v1/items",
        });
    });

    it("deduplicates routes by method and path", () => {
        const routes = generateMockFromCollection(
            collectionWith([
                { method: "get", url: "/users?active=true" },
                { method: "GET", url: "/users?active=false" },
                { method: "post", url: "/users" },
            ]),
        );

        expect(routes).toHaveLength(2);
        expect(routes.map(({ method, path }) => `${method}:${path}`)).toEqual([
            "GET:/users",
            "POST:/users",
        ]);
    });

    it("uses the root path when a URL cannot be parsed", () => {
        const routes = generateMockFromCollection(
            collectionWith([{ method: "get", url: "http://[invalid" }]),
        );

        expect(routes).toHaveLength(1);
        expect(routes[0]).toMatchObject({
            name: "GET /",
            path: "/",
        });
    });

    it("returns an empty list when collection data is missing", () => {
        expect(generateMockFromCollection(collectionWith())).toEqual([]);
    });
});