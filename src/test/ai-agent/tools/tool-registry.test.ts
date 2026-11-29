import { describe, it, expect, vi } from "vitest";
import { ToolRegistry } from "../../../fetch-client-ai-agent/tools/tool-registry";
import type {
	ITool,
	ToolDefinition,
} from "../../../fetch-client-ai-agent/types/agent-contracts";
import { compileSchema } from "../../../fetch-client-ai-agent/tools/json-schema-validator";

function makeDefinition(
	overrides: Partial<ToolDefinition> = {},
): ToolDefinition {
	return {
		name: "describe_http_status",
		description: "Describes an HTTP status code.",
		inputSchema: { type: "object", properties: {}, required: [] },
		riskLevel: "read",
		...overrides,
	} as ToolDefinition;
}

function makeTool(overrides: Partial<ToolDefinition> = {}) {
	const execute = vi.fn();
	const tool = {
		definition: makeDefinition(overrides),
		execute,
	} as unknown as ITool;
	return { tool, execute };
}

describe("ToolRegistry", () => {
	it("accepts a valid tool and lookups it by name", () => {
		const registry = new ToolRegistry();
		const { tool } = makeTool();

		expect(registry.register(tool)).toEqual({
			ok: true,
			name: "describe_http_status",
		});
		expect(registry.lookup("describe_http_status")).toBe(tool);
		expect(registry.lookup("describe_http_status")).not.toBeUndefined();
	});

	it("returns undefined for a nonexistent tool", () => {
		const registry = new ToolRegistry();
		expect(registry.lookup("missing")).toBeUndefined();
	});

	it("rejects a second tool with the same name", () => {
		const registry = new ToolRegistry();
		registry.register(makeTool().tool);

		expect(registry.register(makeTool().tool)).toEqual({
			ok: false,
			code: "DUPLICATE_TOOL",
			name: "describe_http_status",
		});
		expect(registry.definitions()).toHaveLength(1);
	});

	it("definitionss all registered tools and returns a copy", () => {
		const registry = new ToolRegistry();
		registry.register(makeTool({ name: "a_tool" }).tool);
		registry.register(makeTool({ name: "b_tool" }).tool);

		const definitionsed = registry.definitions();
		expect(definitionsed.map((t) => t.name)).toEqual(["a_tool", "b_tool"]);

		definitionsed.pop();
		expect(registry.definitions()).toHaveLength(2);
	});

	it("does not execute the tool during registration", () => {
		const registry = new ToolRegistry();
		const { tool, execute } = makeTool();
		registry.register(tool);
		expect(execute).not.toHaveBeenCalled();
	});

	it("matches names exactly and case-sensitively", () => {
		const registry = new ToolRegistry();
		registry.register(makeTool().tool);
		expect(registry.lookup("Describe_Http_Status")).toBeUndefined();
	});

	it("lists all registered definitions and returns a copy", () => {
		const registry = new ToolRegistry();
		registry.register(makeTool({ name: "a_tool" }).tool);
		registry.register(makeTool({ name: "b_tool" }).tool);

		const listed = registry.definitions();
		expect(listed.map((d) => d.name)).toEqual(["a_tool", "b_tool"]);

		listed.pop();
		expect(registry.definitions()).toHaveLength(2);
	});

	describe("invalid tool rejection", () => {
		it.each([
			["empty name", { name: "" }, "name must be a non-empty string"],
			[
				"whitespace-padded name",
				{ name: " tool " },
				"leading or trailing whitespace",
			],
			["empty description", { description: "  " }, "description must be"],
			[
				"non-object schema",
				{ inputSchema: { type: "string" } as never },
				'type "object"',
			],
			[
				"unknown risk level",
				{ riskLevel: "dangerous" as never },
				"riskLevel must be one of",
			],
			[
				"non-boolean requiresApproval",
				{ requiresApproval: "yes" as never },
				"requiresApproval must be a boolean",
			],
		])("rejects %s", (_label, overrides, expectedReason) => {
			const registry = new ToolRegistry();
			const result = registry.register(makeTool(overrides).tool);

			expect(result.ok).toBe(false);
			expect(result.ok).toBe(false);
			if (result.ok || result.code !== "INVALID_TOOL") {
				throw new Error(`expected INVALID_TOOL, got ${JSON.stringify(result)}`);
			}
			expect(result.reasons.some((r) => r.includes(expectedReason))).toBe(true);
			expect(registry.definitions()).toHaveLength(0);
		});

		it("rejects a tool with no definition without throwing", () => {
			const registry = new ToolRegistry();
			const result = registry.register({} as ITool);
			expect(result).toMatchObject({ ok: false, code: "INVALID_TOOL" });
		});
	});

	describe("ToolRegistry schema compilation", () => {
		it("rejects a tool whose schema fails to compile", () => {
			const registry = new ToolRegistry();
			const badSchema = {
				type: "object",
				properties: { x: { type: "string", notARealKeyword: true } },
			} as unknown as ToolDefinition["inputSchema"];

			const result = registry.register(
				makeTool({ inputSchema: badSchema }).tool,
			);

			expect(result).toEqual({
				ok: false,
				code: "INVALID_TOOL",
				name: "describe_http_status",
				reasons: ["inputSchema does not compile"],
			});
			expect(registry.lookup("describe_http_status")).toBeUndefined();
		});

		it("does not expose raw Ajv error text in the reasons", () => {
			const registry = new ToolRegistry();
			const badSchema = {
				type: "object",
				properties: { x: { type: "not-a-type" } },
			} as unknown as ToolDefinition["inputSchema"];

			const result = registry.register(
				makeTool({ inputSchema: badSchema }).tool,
			);

			expect(result.ok).toBe(false);
			if (result.ok) {
				return;
			}
			for (const reason of result.code === "INVALID_TOOL"
				? result.reasons
				: []) {
				expect(reason).not.toMatch(/strict|keyword|schema must|type/i);
			}
		});

		it("reports INVALID_TOOL, not DUPLICATE_TOOL, when a duplicate name has a bad schema", () => {
			const registry = new ToolRegistry();
			registry.register(makeTool().tool);

			const badSchema = {
				type: "object",
				properties: { x: { type: "nonsense" } },
			} as unknown as ToolDefinition["inputSchema"];
			const result = registry.register(
				makeTool({ inputSchema: badSchema }).tool,
			);

			expect(result).toMatchObject({ ok: false, code: "INVALID_TOOL" });
			expect(registry.definitions()).toHaveLength(1);
		});

		it("reuses the cached compiled validator for a schema already compiled", () => {
			const schema = {
				type: "object",
				properties: {},
				required: [],
			} as ToolDefinition["inputSchema"];
			const before = compileSchema(schema);

			const registry = new ToolRegistry();
			const result = registry.register(makeTool({ inputSchema: schema }).tool);

			expect(result.ok).toBe(true);
			expect(compileSchema(schema)).toBe(before);
		});
	});
});
