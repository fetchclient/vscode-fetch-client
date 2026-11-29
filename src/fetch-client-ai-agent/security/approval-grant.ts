import { createHash } from "node:crypto";
import type { IToolCall } from "../types/agent-contracts";

/** Proof that the user approved one specific call under one policy version. */
export interface ApprovalGrant {
	readonly approvalId: string;
	readonly fingerprint: string;
	readonly policyVersion: string;
}

function canonicalize(value: unknown): unknown {
	if (Array.isArray(value)) {
		return value.map(canonicalize);
	}
	if (value !== null && typeof value === "object") {
		const record = value as Record<string, unknown>;
		const sorted: Record<string, unknown> = {};
		for (const key of Object.keys(record).sort()) {
			sorted[key] = canonicalize(record[key]);
		}
		return sorted;
	}
	return value;
}

/**
 * SHA-256 over the content that will be dispatched. Status and requiresApproval
 * are excluded because they change during the lifecycle. The task ID is included
 * so an approval for one task cannot be replayed in another.
 */
export function fingerprintToolCall(call: IToolCall, taskId: string): string {
	const canonical = JSON.stringify(
		canonicalize({
			taskId,
			id: call.id,
			providerCallId: call.providerCallId ?? null,
			toolName: call.toolName,
			arguments: call.arguments,
		}),
	);
	return createHash("sha256").update(canonical).digest("hex");
}
