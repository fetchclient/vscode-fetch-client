import type {
	RiskLevel,
	ITool,
	ToolDefinition,
} from "../types/agent-contracts";
import { IToolRegistry } from "../types/agent-dependencies";
import { compileSchema } from "./json-schema-validator";

const RISK_LEVELS: readonly RiskLevel[] = ["read", "write", "destructive"];

export type RegistrationResult =
	| { ok: true; name: string }
	| { ok: false; code: "DUPLICATE_TOOL"; name: string }
	| {
			ok: false;
			code: "INVALID_TOOL";
			name: string;
			reasons: readonly string[];
		};

/**
 * Structural checks on a tool definition. Returns the list of problems;
 * an empty list means the definition is acceptable.
 * Schema compilation (Ajv) is a separate step and is not checked here.
 */
export function findDefinitionProblems(
	definition: ToolDefinition | undefined,
): string[] {
	if (definition === undefined || definition === null) {
		return ["definition is missing"];
	}

	const problems: string[] = [];

	if (
		typeof definition.name !== "string" ||
		definition.name.trim().length === 0
	) {
		problems.push("name must be a non-empty string");
	} else if (definition.name !== definition.name.trim()) {
		problems.push("name must not have leading or trailing whitespace");
	}

	if (
		typeof definition.description !== "string" ||
		definition.description.trim().length === 0
	) {
		problems.push("description must be a non-empty string");
	}

	const schema = definition.inputSchema as { type?: unknown } | undefined;
	if (!schema || typeof schema !== "object" || schema.type !== "object") {
		problems.push('inputSchema must be an object schema with type "object"');
	}

	if (!RISK_LEVELS.includes(definition.riskLevel)) {
		problems.push(`riskLevel must be one of ${RISK_LEVELS.join(", ")}`);
	}

	if (
		definition.requiresApproval !== undefined &&
		typeof definition.requiresApproval !== "boolean"
	) {
		problems.push("requiresApproval must be a boolean when present");
	}

	return problems;
}

export class ToolRegistry implements IToolRegistry {
	private readonly tools = new Map<string, ITool>();

	register(tool: ITool): RegistrationResult {
		const definition = tool?.definition;
		const name = typeof definition?.name === "string" ? definition.name : "";

		// 1. Structural validation
		const problems = findDefinitionProblems(definition);
		if (problems.length > 0) {
			return { ok: false, code: "INVALID_TOOL", name, reasons: problems };
		}

		// 2. Schema compilation. The reason is fixed text: raw Ajv error messages are never returned to callers.
		try {
			compileSchema(definition.inputSchema);
		} catch {
			return {
				ok: false,
				code: "INVALID_TOOL",
				name: definition.name,
				reasons: ["inputSchema does not compile"],
			};
		}

		// 3. Duplicate check
		if (this.tools.has(definition.name)) {
			return { ok: false, code: "DUPLICATE_TOOL", name: definition.name };
		}

		// 4. Register
		this.tools.set(definition.name, tool);
		return { ok: true, name: definition.name };
	}

	lookup(name: string): ITool | undefined {
		return this.tools.get(name);
	}

	definitions(): ToolDefinition[] {
		return [...this.tools.values()].map((t) => t.definition);
	}
}
