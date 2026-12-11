import { describe, expect, it } from "vitest";
import { generateJsonSchema } from "../../../fetch-client-core/helpers/json.helper";

describe("generateJsonSchema", () => {
	it("generates a JSON schema for a valid JSON object", async () => {
		const schemaText = await generateJsonSchema(
			JSON.stringify({ id: 1, name: "Ada", active: true }),
		);
		const schema = JSON.parse(schemaText);

		expect(schema).toHaveProperty("$schema");
		expect(schema.definitions?.Root ?? schema).toMatchObject({
			type: "object",
			properties: {
				id: expect.objectContaining({ type: "integer" }),
				name: expect.objectContaining({ type: "string" }),
				active: expect.objectContaining({ type: "boolean" }),
			},
		});
	});

	it("generates a JSON schema for a JSON array", async () => {
		const schemaText = await generateJsonSchema(
			JSON.stringify([{ code: 200, message: "OK" }]),
		);
		const schema = JSON.parse(schemaText);

		expect(schema).toHaveProperty("$schema");
		expect(schemaText).toContain("code");
		expect(schemaText).toContain("message");
	});

	it("rejects when given invalid JSON", async () => {
		await expect(generateJsonSchema("{invalid}")).rejects.toThrow();
	});
});
