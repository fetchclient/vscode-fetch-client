import { describe, expect, it } from "vitest";
import {
    executeTests,
    isJson,
    replaceTestWithVariable,
} from "../../../fetch-client-core/helpers/tests.helper";

describe("tests.helper", () => {
    it("identifies valid and invalid JSON", () => {
        expect(isJson('{"ok":true}')).toBe("true");
        expect(isJson("{invalid")).toBe("false");
    });

    it("replaces variables in test values", () => {
        const tests = [
            {
                parameter: "Response",
                customParameter: "{{path}}",
                expectedValue: "{{expected}}",
            },
        ] as any;

        expect(
            replaceTestWithVariable(tests, {
                path: "user.name",
                expected: "Ada",
            }),
        ).toEqual([
            {
                parameter: "Response",
                customParameter: "user.name",
                expectedValue: "Ada",
            },
        ]);
    });

    it("passes a no-condition test", () => {
        const results = executeTests(
            [{ parameter: "noCondition" }] as any,
            {} as any,
            [],
        );

        expect(results).toHaveLength(1);
        expect(results[0].result).toBe(true);
    });

    it("skips tests with an empty parameter", () => {
        const results = executeTests(
            [{ parameter: "" }] as any,
            {} as any,
            [],
        );

        expect(results).toEqual([]);
    });
});