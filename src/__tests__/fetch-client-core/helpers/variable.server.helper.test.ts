import { describe, expect, it, vi } from "vitest";
import { replaceDataWithVariable } from "../../../fetch-client-core/helpers/variable.server.helper";

vi.mock("../../utils/secretMangerService/secretService", () => ({
    getSecretCached: vi.fn(),
}));

vi.mock("../../utils/secretMangerService/secretRef", () => ({
    parseSecretKey: vi.fn(),
}));

describe("variable.server.helper", () => {
    it("replaces plain variables", async () => {
        await expect(
            replaceDataWithVariable("Hello {{name}}", { name: "Ada" }),
        ).resolves.toBe("Hello Ada");
    });

    it("replaces repeated and nested variables", async () => {
        await expect(
            replaceDataWithVariable("{{first}} {{first}}", {
                first: "{{last}}",
                last: "Lovelace",
            }),
        ).resolves.toBe("Lovelace Lovelace");
    });

    it("leaves unknown variables unchanged", async () => {
        await expect(
            replaceDataWithVariable("{{missing}}", {}),
        ).resolves.toBe("{{missing}}");
    });

    it("returns input without variables unchanged", async () => {
        await expect(
            replaceDataWithVariable("no variables", {}),
        ).resolves.toBe("no variables");
    });
});
