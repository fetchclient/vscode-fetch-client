import { describe, expect, it } from "vitest";
import { InitialSettings } from "../../../fetch-client-core/consts/initialValues.consts";
import {
    defaultSettings,
    findParentSettings,
    resolveParentSettings,
} from "../../../fetch-client-core/helpers/settings.helper";

describe("settings.helper", () => {
    it("returns a deep copy of the initial settings", () => {
        const settings = defaultSettings();

        expect(settings).toEqual(InitialSettings);
        expect(settings).not.toBe(InitialSettings);
    });

    it("resolves collection settings when no folder ID is supplied", () => {
        const settings = { auth: { authType: "basic" } } as any;
        const collection = { settings, data: [] } as any;

        expect(resolveParentSettings(collection, "")).toBe(settings);
    });

    it("falls back to defaults when collection or folder settings are missing", () => {
        expect(resolveParentSettings({ data: [] } as any, "")).toEqual(
            InitialSettings,
        );
        expect(resolveParentSettings({ data: [] } as any, "missing")).toEqual(
            InitialSettings,
        );
    });

    it("returns a direct item's settings", () => {
        const itemSettings = { auth: { authType: "basic" } };
        const source = {
            settings: { auth: { authType: "none" } },
            data: [{ id: "request-1", settings: itemSettings }],
        };

        expect(findParentSettings(source, "request-1")).toBe(itemSettings);
    });

    it("inherits parent settings when the matching item has no settings", () => {
        const parentSettings = { auth: { authType: "basic" } };
        const source = {
            settings: parentSettings,
            data: [{ id: "request-1" }],
        };

        expect(findParentSettings(source, "request-1")).toBe(parentSettings);
    });

    it("resolves inherited auth through nested folders", () => {
        const parentAuth = { authType: "basic", username: "user" };
        const childSettings = { auth: { authType: "inherit" } };
        const source = {
            settings: { auth: parentAuth },
            data: [
                {
                    type: "folder",
                    settings: { auth: { authType: "inherit" } },
                    data: [{ id: "request-1", settings: childSettings }],
                },
            ],
        };

        expect(findParentSettings(source, "request-1")).toBe(childSettings);
        expect(childSettings.auth).toBe(parentAuth);
    });

    it("returns null when the ID is not found", () => {
        expect(findParentSettings({ data: [] }, "missing")).toBeNull();
    });
});
