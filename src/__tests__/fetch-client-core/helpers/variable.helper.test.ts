import { describe, expect, it, vi } from "vitest";

vi.mock("../../../fetch-client-core/helpers/systemVariable.helper", () => ({
    checkSysVariable: vi.fn(() => undefined),
    getSysVariableWithValue: vi.fn(),
}));

import {
    replaceDataWithVariable,
    replacePlainVariable,
    replaceSysVariable,
} from "../../../fetch-client-core/helpers/variable.helper";

describe("variable.helper", () => {
    it("replaces a plain variable", () => {
        expect(replaceDataWithVariable("Hello {{ name }}", { name: "Ada" })).toBe(
            "Hello Ada",
        );
    });

    it("replaces repeated and nested variables", () => {
        expect(
            replaceDataWithVariable("{{first}} {{first}}", {
                first: "{{last}}",
                last: "Lovelace",
            }),
        ).toBe("Lovelace Lovelace");
    });

    it("leaves an unknown variable unchanged", () => {
        expect(replaceDataWithVariable("{{missing}}", {})).toBe("{{missing}}");
    });

    it("leaves system variables unchanged when they are not recognized", () => {
        expect(replaceSysVariable("{{#unknown}}", "{{#unknown}}")).toBe(
            "{{#unknown}}",
        );
    });

    it("does not replace a plain variable when its value is missing", () => {
        expect(replacePlainVariable("{{missing}}", "{{missing}}", {})).toBe(
            "{{missing}}",
        );
    });
});