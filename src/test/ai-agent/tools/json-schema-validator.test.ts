import { describe, it, expect } from "vitest";
import {
	compileSchema,
	argumentsMatch,
} from "../../../fetch-client-ai-agent/tools/json-schema-validator";
import type { IJSONSchema } from "../../../fetch-client-ai-agent/types/agent-contracts";

const schema: IJSONSchema = {
	type: "object",
	properties: {
		code: { type: "integer", minimum: 100, maximum: 599 },
		label: { type: "string" },
	},
	required: ["code"],
	additionalProperties: false,
};

describe("compileSchema", () => {
	it("compiles a valid schema", () => {
		expect(typeof compileSchema(schema)).toBe("function");
	});

	it("returns the same compiled function for the same schema object", () => {
		expect(compileSchema(schema)).toBe(compileSchema(schema));
	});

	it("throws for an invalid type in the schema", () => {
		const bad = {
			type: "object",
			properties: { x: { type: "nonsense" } },
		} as unknown as IJSONSchema;
		expect(() => compileSchema(bad)).toThrow();
	});

	it("throws for an unknown keyword in strict mode", () => {
		const bad = {
			type: "object",
			properties: { x: { type: "string", notARealKeyword: true } },
		} as unknown as IJSONSchema;
		expect(() => compileSchema(bad)).toThrow();
	});
});

describe("argumentsMatch", () => {
	const validate = compileSchema(schema);

	it("accepts valid arguments", () => {
		expect(argumentsMatch(validate, { code: 404, label: "Not Found" })).toBe(
			true,
		);
	});

	it("rejects missing required properties", () => {
		expect(argumentsMatch(validate, { label: "x" })).toBe(false);
	});

	it("rejects a wrong type", () => {
		expect(argumentsMatch(validate, { code: "404" })).toBe(false);
	});

	it("does not coerce a string into an integer", () => {
		expect(argumentsMatch(validate, { code: "404" })).toBe(false);
	});

	it("enforces minimum and maximum", () => {
		expect(argumentsMatch(validate, { code: 99 })).toBe(false);
		expect(argumentsMatch(validate, { code: 600 })).toBe(false);
		expect(argumentsMatch(validate, { code: 100 })).toBe(true);
		expect(argumentsMatch(validate, { code: 599 })).toBe(true);
	});

	it("rejects unknown properties when additionalProperties is false", () => {
		expect(argumentsMatch(validate, { code: 200, extra: true })).toBe(false);
	});

	it.each([
		["an array", []],
		["null", null],
		["a string", "text"],
		["undefined", undefined],
	])("rejects %s as arguments", (_label, value) => {
		expect(argumentsMatch(validate, value)).toBe(false);
	});
});
