import type {
	ITool,
	IToolContext,
	ToolErrorCode,
	ToolResult,
} from "../types/agent-contracts";
import type {
	ApprovedToolCall,
	IToolExecutor,
	IToolRegistry,
} from "../types/agent-dependencies";
import { argumentsMatch, compileSchema } from "../tools/json-schema-validator";

function failure(
	toolCallId: string,
	code: ToolErrorCode,
	message: string,
): ToolResult {
	return {
		toolCallId,
		success: false,
		error: { code, message, retryable: false },
	};
}

export class RegistryToolExecutor implements IToolExecutor {
	constructor(private readonly registry: IToolRegistry) {}

	async execute(
		call: ApprovedToolCall,
		context: IToolContext,
	): Promise<ToolResult> {
		const tool: ITool | undefined = this.registry.lookup(call.toolName);
		if (!tool) {
			return failure(call.id, "UNKNOWN_TOOL", `Unknown tool: ${call.toolName}`);
		}

		// Registration already rejects uncompilable schemas, so this branch should
		// be unreachable. It stays as a guard for tools that bypass the registry.
		let validate: ReturnType<typeof compileSchema>;
		try {
			validate = compileSchema(tool.definition.inputSchema);
		} catch {
			return failure(
				call.id,
				"TOOL_EXECUTION_FAILED",
				"The tool definition is invalid.",
			);
		}

		// Execution-time guard. The validator has already checked this on the way in.
		if (!argumentsMatch(validate, call.arguments)) {
			return failure(
				call.id,
				"INVALID_ARGUMENTS",
				"Tool arguments do not match the schema.",
			);
		}

		// The executor owns the id, so the tool always answers this call.
		const callContext: IToolContext = { ...context, toolCallId: call.id };

		try {
			return await tool.execute(call.arguments, callContext);
		} catch {
			// Raw exception text is never logged or returned (see architecture notes).
			return failure(
				call.id,
				"TOOL_EXECUTION_FAILED",
				"The tool failed unexpectedly.",
			);
		}
	}
}
