import type {
	ITool,
	IToolError,
	ToolErrorCode,
} from "../../types/agent-contracts";
import type { IToolRegistry } from "../../types/agent-dependencies";
import { argumentsMatch, compileSchema } from "../json-schema-validator";

/** What the LLM proposed. Untrusted: every field is unknown until checked. */
export interface IProposedToolCall {
	providerCallId?: unknown;
	toolName: unknown;
	arguments: unknown;
}

export interface IValidatedToolRequest {
	ok: true;
	tool: ITool;
	toolName: string;
	arguments: Record<string, unknown>;
	providerCallId?: string;
}

export interface IRejectedToolRequest {
	ok: false;
	error: IToolError;
}

export type ToolRequestValidation =
	| IValidatedToolRequest
	| IRejectedToolRequest;

// Fixed messages only. Nothing from the proposal is echoed back, so the LLM
// never sees raw model text or Ajv output in an error.
const MESSAGES = {
	invalidProposal: "Tool call proposal must be an object.",
	invalidName: "Tool name must be a non-empty string.",
	invalidProviderId:
		"Provider call ID must be a non-empty string when present.",
	invalidArguments: "Tool arguments must be a JSON object.",
	unknownTool: "The requested tool is not available.",
	schemaMismatch: "Tool arguments do not match the schema.",
	brokenDefinition: "The tool definition is invalid.",
} as const;

function reject(code: ToolErrorCode, message: string): IRejectedToolRequest {
	return { ok: false, error: { code, message, retryable: false } };
}

function isJsonObject(value: unknown): value is Record<string, unknown> {
	return typeof value === "object" && value !== null && !Array.isArray(value);
}

/**
 * Validates a proposed tool call. Pure: no execution, no policy, no approval,
 * no history. Check order follows the flowchart: fields, registry lookup, schema.
 */
export function validateProposedToolCall(
	proposal: IProposedToolCall,
	registry: IToolRegistry,
): ToolRequestValidation {
	// 0. The proposal itself is untrusted: reject anything that isn't an object.
	if (!isJsonObject(proposal)) {
		return reject("INVALID_ARGUMENTS", MESSAGES.invalidProposal);
	}

	// 1. Tool name: non-empty and not whitespace-only. Exact match happens at lookup.
	const toolName = proposal.toolName;
	if (typeof toolName !== "string" || toolName.trim().length === 0) {
		return reject("INVALID_ARGUMENTS", MESSAGES.invalidName);
	}

	// 2. Provider call ID: absent is allowed; when present it must be a non-empty string.
	const rawProviderId = proposal.providerCallId;
	let providerCallId: string | undefined;
	if (rawProviderId !== undefined) {
		if (
			typeof rawProviderId !== "string" ||
			rawProviderId.trim().length === 0
		) {
			return reject("INVALID_ARGUMENTS", MESSAGES.invalidProviderId);
		}
		providerCallId = rawProviderId;
	}

	// 3. Arguments: must be a non-null, non-array object.
	const args = proposal.arguments;
	if (!isJsonObject(args)) {
		return reject("INVALID_ARGUMENTS", MESSAGES.invalidArguments);
	}

	// 4. Registry lookup: exact, case-sensitive.
	const tool = registry.lookup(toolName);
	if (!tool) {
		return reject("UNKNOWN_TOOL", MESSAGES.unknownTool);
	}

	// 5. Schema check. Registration guarantees compilation, so a failure here
	//    means an internal invariant broke. Report it as UNKNOWN, not UNKNOWN_TOOL:
	//    the tool was found, and nothing was executed.
	let validate: ReturnType<typeof compileSchema>;
	try {
		validate = compileSchema(tool.definition.inputSchema);
	} catch {
		return reject("UNKNOWN", MESSAGES.brokenDefinition);
	}

	if (!argumentsMatch(validate, args)) {
		return reject("INVALID_ARGUMENTS", MESSAGES.schemaMismatch);
	}

	// 6. Validated. The top-level object is copied so the caller can't replace
	//    top-level keys after checking. Nested values are still shared with the
	//    caller and are not protected.
	const validated: IValidatedToolRequest = {
		ok: true,
		tool,
		toolName,
		arguments: { ...args },
	};
	if (providerCallId !== undefined) {
		validated.providerCallId = providerCallId;
	}
	return validated;
}
