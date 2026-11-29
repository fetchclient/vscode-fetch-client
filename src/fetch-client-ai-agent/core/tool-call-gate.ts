import type { IToolCall, IToolError } from "../types/agent-contracts";
import type {
	ApprovedToolCall,
	ISecurityPolicy,
	PolicyDecision,
} from "../types/agent-dependencies";
import type { IValidatedToolRequest } from "../tools/validation/proposed-call-validator";
import {
	fingerprintToolCall,
	type ApprovalGrant,
} from "../security/approval-grant";

export type GateOutcome =
	| { kind: "execute"; call: ApprovedToolCall; warning?: string }
	| {
			kind: "awaiting_approval";
			reason: string;
			fingerprint: string;
			policyVersion: string;
		}
	| { kind: "denied"; error: IToolError };

// Fixed messages. Policy reasons and raw exceptions never reach the LLM.
const DENIED: IToolError = {
	code: "PERMISSION_DENIED",
	message: "This tool call is not permitted.",
	retryable: false,
};

const POLICY_UNAVAILABLE: IToolError = {
	code: "UNKNOWN",
	message: "The security policy could not evaluate this tool call.",
	retryable: false,
};

const MAX_RECORDED_NAME_LENGTH = 64;
const MAX_RECORDED_PROVIDER_ID_LENGTH = 128;

function denied(error: IToolError): GateOutcome {
	return { kind: "denied", error };
}

/** Builds the runtime call from a validated request. The provider ID is preserved and never used as the runtime ID. */
export function buildRuntimeToolCall(
	request: IValidatedToolRequest,
	id: string,
): IToolCall {
	const definition = request.tool.definition;
	// Informational only. The policy decides approval, and a grant can never bypass it.
	const requiresApproval =
		definition.riskLevel !== "read" || definition.requiresApproval === true;

	return {
		id,
		...(request.providerCallId !== undefined
			? { providerCallId: request.providerCallId }
			: {}),
		idSource: "runtime",
		toolName: request.toolName,
		arguments: request.arguments,
		status: "pending",
		requiresApproval,
	};
}

/**
 * Builds a history record for a rejected proposal. The input is untrusted, so
 * every field is sanitized and arguments are never stored. The record is
 * never executed.
 */
export function buildRejectedToolCall(raw: unknown, id: string): IToolCall {
	const record =
		typeof raw === "object" && raw !== null
			? (raw as Record<string, unknown>)
			: {};

	const toolName =
		typeof record.toolName === "string"
			? record.toolName.slice(0, MAX_RECORDED_NAME_LENGTH)
			: "invalid";

	const providerId =
		typeof record.providerCallId === "string" &&
		record.providerCallId.trim().length > 0
			? record.providerCallId.slice(0, MAX_RECORDED_PROVIDER_ID_LENGTH)
			: undefined;

	return {
		id,
		...(providerId !== undefined ? { providerCallId: providerId } : {}),
		idSource: "runtime",
		toolName,
		arguments: {},
		status: "failed",
		requiresApproval: false,
	};
}

/**
 * The single authorization point. Returns "execute" only when policy allows the
 * call, or when policy requires approval and a grant matches this exact call
 * and the current policy version. Fails closed on any error or unknown action.
 */
export async function gateToolCall(
	call: IToolCall,
	taskId: string,
	policy: ISecurityPolicy,
	grant?: ApprovalGrant,
): Promise<GateOutcome> {
	const fingerprint = fingerprintToolCall(call, taskId);

	// A grant for different content is never reused.
	if (grant !== undefined && grant.fingerprint !== fingerprint) {
		return denied(DENIED);
	}

	// A grant from an older policy version does not count. The user is asked again.
	const policyVersion = policy.policyVersion;
	const activeGrant =
		grant !== undefined && grant.policyVersion === policyVersion
			? grant
			: undefined;

	let decision: PolicyDecision;
	try {
		decision = await policy.evaluate(call, activeGrant);
	} catch {
		return denied(POLICY_UNAVAILABLE);
	}

	switch (decision?.action) {
		case "allow":
			return { kind: "execute", call: asApproved(call) };

		case "warn":
			return {
				kind: "execute",
				call: asApproved(call),
				warning: decision.reason,
			};

		case "approve":
			if (activeGrant !== undefined) {
				return { kind: "execute", call: asApproved(call) };
			}
			return {
				kind: "awaiting_approval",
				reason: decision.reason,
				fingerprint,
				policyVersion,
			};

		case "block":
			// A grant never overrides a block.
			return denied(DENIED);

		default:
			return denied(POLICY_UNAVAILABLE);
	}
}

// The brand is compile-time only. This cast is the single point where a call
// becomes ApprovedToolCall, and it is reached only on allow, warn, or a valid grant.
function asApproved(call: IToolCall): ApprovedToolCall {
	return call as ApprovedToolCall;
}
