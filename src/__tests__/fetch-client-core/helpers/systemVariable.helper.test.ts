import { afterEach, describe, expect, it, vi } from "vitest";
import { SysVariables } from "../../../fetch-client-core/consts/systemVariables.consts";
import {
    checkSysVariable,
    getSysVariableWithValue,
} from "../../../fetch-client-core/helpers/systemVariable.helper";

afterEach(() => {
    vi.restoreAllMocks();
});

function expectString(value: unknown): asserts value is string {
    expect(typeof value).toBe("string");
}

describe("checkSysVariable", () => {
    it.each([
        ["{{#num,1,10}}", "num,1,10"],
        ["{{#date,YYYY-MM-DD}}", "date,YYYY-MM-DD"],
    ])("parses supported parameterized variable %s", (input, expected) => {
        expect(checkSysVariable(input)).toBe(expected);
    });

    it("recognizes a configured system variable", () => {
        const variable = SysVariables[0];

        expect(variable).toBeDefined();
        expect(checkSysVariable(variable)).toBe(
            variable.replace("{{", "").replace("}}", "").replace("#", "").trim(),
        );
    });

    it("returns null for unsupported or malformed variables", () => {
        expect(checkSysVariable("{{#unknown}}")).toBeNull();
        expect(checkSysVariable("{{#num,1,10}")).toBeNull();
    });
});

describe("getSysVariableWithValue", () => {
    it("returns numbers within the default and requested ranges", () => {
        const random = vi.spyOn(Math, "random").mockReturnValue(0);

        expect(getSysVariableWithValue("num")).toBe(1);
        expect(getSysVariableWithValue("num,4,8")).toBe(4);
        expect(getSysVariableWithValue("num,invalid,8")).toBeNull();

        random.mockRestore();
    });

     it.each(["str", "strnum", "strspl"])(
        "generates a non-empty %s string",
        (type) => {
            const value = getSysVariableWithValue(type);

            expectString(value);
            expect(value.length).toBeGreaterThanOrEqual(1);
            expect(value.length).toBeLessThanOrEqual(15);
        },
    );

    it("generates a single character for char", () => {
        const value = getSysVariableWithValue("char");

        expect(typeof value).toBe("string");
        expect(value).toHaveLength(1);
    });

    it("generates date values", () => {
        expect(getSysVariableWithValue("date")).toBe(new Date().toDateString());
        expect(getSysVariableWithValue("dateISO")).toMatch(
            /^\d{4}-\d{2}-\d{2}T/,
        );
        expect(getSysVariableWithValue("rdate")).toBeInstanceOf(Date);
        expect(typeof getSysVariableWithValue("date,YYYY")).toBe("string");
    });

    it("generates a GUID, boolean, and email", () => {
        expect(getSysVariableWithValue("guid")).toMatch(
            /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i,
        );
        expect([true, false]).toContain(getSysVariableWithValue("bool"));
        expect(getSysVariableWithValue("email")).toMatch(
            /^[a-zA-Z]+@(yahoo|gmail|hotmail|outlook)\.com$/,
        );
    });

    it("returns null for unknown or invalid numeric values", () => {
        expect(getSysVariableWithValue("unknown")).toBeNull();
        expect(getSysVariableWithValue("num,invalid,range")).toBeNull();
    });

    it("uses the default date format when the format is empty", () => {
        expect(getSysVariableWithValue("date,")).toEqual(expect.any(String));
    });
});
