import { describe, expect, it } from "vitest";
import { convertXmlToJson } from "../../../fetch-client-core/helpers/xml.helper";

describe("convertXmlToJson", () => {
    it("converts nested XML and attributes to formatted JSON", () => {
        const result = convertXmlToJson(
            '<user id="7"><name>Ada</name><active>true</active></user>',
        );

        expect(JSON.parse(result)).toEqual({
            user: {
                "@_id": 7,
                name: "Ada",
                active: true,
            },
        });
    });

    it("preserves repeated elements as an array", () => {
        const result = convertXmlToJson("<items><item>A</item><item>B</item></items>");

        expect(JSON.parse(result).items.item).toEqual(["A", "B"]);
    });

    it("handles self-closing elements", () => {
        const result = convertXmlToJson("<root><empty /></root>");

        expect(JSON.parse(result).root.empty).toBe("");
    });
});
