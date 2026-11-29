import { describe, it, expect, vi } from "vitest";
import {
	validateProposedToolCall,
	type IProposedToolCall,
} from "../../../../fetch-client-ai-agent/tools/validation/proposed-call-validator";
import { InMemoryToolRegistry } from "../../test-doubles/in-memory-registry";
import type {
	IJSONSchema,
	ITool,
} from "../../../../fetch-client-ai-agent/types/agent-contracts";

const echoSchema: IJSONSchema = {
	type: "object",
	properties: {
		text: { type: "string" },
		count: { type: "integer" },
	},
	required: ["text"],
	additionalProperties: false,
};

function makeEchoTool(execute = vi.fn()): ITool {
	return {
		definition: {
			name: "echo",
			description: "Echo text",
			inputSchema: echoSchema,
			riskLevel: "read",
		},
		execute,
	};
}

describe("validateProposedToolCall", () => {
	it.each([
		["null", null],
		["undefined", undefined],
		["an array", []],
		["a string", "echo"],
		["a number", 42],
		["a boolean", true],
	])("rejects non-object proposal (%s)", (_label, raw) => {
		const registry = new InMemoryToolRegistry().register(makeEchoTool());

		const result = validateProposedToolCall(
			raw as unknown as IProposedToolCall,
			registry,
		);

		expect(result).toEqual({
			ok: false,
			error: {
				code: "INVALID_ARGUMENTS",
				message: "Tool call proposal must be an object.",
				retryable: false,
			},
		});
	});

	it.each([
		["missing", undefined],
		["null", null],
		["a number", 123],
		["empty string", ""],
		["whitespace-only string", "   \t\n  "],
		["an object", {}],
	])("rejects invalid toolName (%s)", (_label, toolName) => {
		const registry = new InMemoryToolRegistry().register(makeEchoTool());

		const result = validateProposedToolCall(
			{ toolName, arguments: { text: "hi" } },
			registry,
		);

		expect(result).toEqual({
			ok: false,
			error: {
				code: "INVALID_ARGUMENTS",
				message: "Tool name must be a non-empty string.",
				retryable: false,
			},
		});
	});

	it.each([
		["null", null],
		["a number", 99],
		["empty string", ""],
		["whitespace-only string", "   "],
		["an object", {}],
	])(
		"rejects invalid providerCallId when present (%s)",
		(_label, providerCallId) => {
			const registry = new InMemoryToolRegistry().register(makeEchoTool());

			const result = validateProposedToolCall(
				{ toolName: "echo", providerCallId, arguments: { text: "hi" } },
				registry,
			);

			expect(result).toEqual({
				ok: false,
				error: {
					code: "INVALID_ARGUMENTS",
					message: "Provider call ID must be a non-empty string when present.",
					retryable: false,
				},
			});
		},
	);

	it.each([
		["null", null],
		["undefined", undefined],
		["an array", ["hi"]],
		["a string", '{"text":"hi"}'],
		["a number", 42],
		["a boolean", false],
	])("rejects non-object arguments (%s)", (_label, args) => {
		const registry = new InMemoryToolRegistry().register(makeEchoTool());

		const result = validateProposedToolCall(
			{ toolName: "echo", arguments: args },
			registry,
		);

		expect(result).toEqual({
			ok: false,
			error: {
				code: "INVALID_ARGUMENTS",
				message: "Tool arguments must be a JSON object.",
				retryable: false,
			},
		});
	});

	it("validates fields before looking up the tool in the registry", () => {
		const registry = new InMemoryToolRegistry();

		const result = validateProposedToolCall(
			{ toolName: "unregistered", arguments: "not-an-object" },
			registry,
		);

		expect(result).toEqual({
			ok: false,
			error: {
				code: "INVALID_ARGUMENTS",
				message: "Tool arguments must be a JSON object.",
				retryable: false,
			},
		});
	});

	it("returns UNKNOWN_TOOL for an unregistered tool name", () => {
		const registry = new InMemoryToolRegistry().register(makeEchoTool());

		const result = validateProposedToolCall(
			{ toolName: "missing", arguments: {} },
			registry,
		);

		expect(result).toEqual({
			ok: false,
			error: {
				code: "UNKNOWN_TOOL",
				message: "The requested tool is not available.",
				retryable: false,
			},
		});
	});

	it("performs exact case-sensitive registry lookup", () => {
		const registry = new InMemoryToolRegistry().register(makeEchoTool());

		const result = validateProposedToolCall(
			{ toolName: "Echo", arguments: { text: "hi" } },
			registry,
		);

		expect(result.ok).toBe(false);
		if (!result.ok) {
			expect(result.error.code).toBe("UNKNOWN_TOOL");
		}
	});

	it("returns UNKNOWN when the tool schema fails to compile", () => {
		const brokenTool: ITool = {
			definition: {
				name: "broken",
				description: "Broken schema",
				inputSchema: {
					type: "object",
					properties: {
						bad: { type: "not-a-type" as unknown as "string" },
					},
				},
				riskLevel: "read",
			},
			execute: vi.fn(),
		};
		const registry = new InMemoryToolRegistry().register(brokenTool);

		const result = validateProposedToolCall(
			{ toolName: "broken", arguments: { bad: "x" } },
			registry,
		);

		expect(result).toEqual({
			ok: false,
			error: {
				code: "UNKNOWN",
				message: "The tool definition is invalid.",
				retryable: false,
			},
		});
	});

	it.each([
		["missing required property", {}],
		["wrong property type", { text: 123 }],
		["uncoerced integer", { text: "hi", count: "2" }],
		["unknown extra property", { text: "hi", extra: true }],
	])("returns INVALID_ARGUMENTS on schema mismatch (%s)", (_label, args) => {
		const execute = vi.fn();
		const registry = new InMemoryToolRegistry().register(makeEchoTool(execute));

		const result = validateProposedToolCall(
			{ toolName: "echo", arguments: args },
			registry,
		);

		expect(result).toEqual({
			ok: false,
			error: {
				code: "INVALID_ARGUMENTS",
				message: "Tool arguments do not match the schema.",
				retryable: false,
			},
		});
		expect(execute).not.toHaveBeenCalled();
	});

	it("returns validated request without providerCallId when omitted and copies top-level arguments", () => {
		const execute = vi.fn();
		const tool = makeEchoTool(execute);
		const registry = new InMemoryToolRegistry().register(tool);
		const originalArgs: Record<string, unknown> = { text: "hello", count: 2 };

		const result = validateProposedToolCall(
			{ toolName: "echo", arguments: originalArgs },
			registry,
		);

		expect(result.ok).toBe(true);
		if (result.ok) {
			expect(result.tool).toBe(tool);
			expect(result.toolName).toBe("echo");
			expect(result.arguments).toEqual({ text: "hello", count: 2 });
			expect(result.arguments).not.toBe(originalArgs);
			expect("providerCallId" in result).toBe(false);

			originalArgs.text = "mutated";
			expect(result.arguments.text).toBe("hello");
		}
		expect(execute).not.toHaveBeenCalled();
	});

	it("preserves valid providerCallId on the validated request", () => {
		const tool = makeEchoTool();
		const registry = new InMemoryToolRegistry().register(tool);

		const result = validateProposedToolCall(
			{
				providerCallId: "prov-call-1",
				toolName: "echo",
				arguments: { text: "hello" },
			},
			registry,
		);

		expect(result).toEqual({
			ok: true,
			tool,
			toolName: "echo",
			arguments: { text: "hello" },
			providerCallId: "prov-call-1",
		});
	});
});
