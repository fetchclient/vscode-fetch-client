import { describe, it, expect, vi } from "vitest";
import {
	buildRejectedToolCall,
	buildRuntimeToolCall,
	gateToolCall,
} from "../../../fetch-client-ai-agent/core/tool-call-gate";
import {
	fingerprintToolCall,
	type ApprovalGrant,
} from "../../../fetch-client-ai-agent/security/approval-grant";
import type { IValidatedToolRequest } from "../../../fetch-client-ai-agent/tools/validation/proposed-call-validator";
import type {
	ITool,
	IToolCall,
	RiskLevel,
} from "../../../fetch-client-ai-agent/types/agent-contracts";
import type {
	ISecurityPolicy,
	PolicyDecision,
} from "../../../fetch-client-ai-agent/types/agent-dependencies";

function makeValidatedRequest(
	overrides: {
		riskLevel?: RiskLevel;
		requiresApproval?: boolean;
		providerCallId?: string;
		toolName?: string;
		arguments?: Record<string, unknown>;
	} = {},
): IValidatedToolRequest {
	const toolName = overrides.toolName ?? "echo";
	const tool: ITool = {
		definition: {
			name: toolName,
			description: "Test tool",
			inputSchema: { type: "object", properties: {} },
			riskLevel: overrides.riskLevel ?? "read",
			...(overrides.requiresApproval !== undefined
				? { requiresApproval: overrides.requiresApproval }
				: {}),
		},
		execute: vi.fn(),
	};

	return {
		ok: true,
		tool,
		toolName,
		arguments: overrides.arguments ?? { text: "hello" },
		...(overrides.providerCallId !== undefined
			? { providerCallId: overrides.providerCallId }
			: {}),
	};
}

function makeCall(overrides: Partial<IToolCall> = {}): IToolCall {
	return {
		id: "runtime-1",
		idSource: "runtime",
		toolName: "echo",
		arguments: { text: "hello" },
		status: "pending",
		requiresApproval: false,
		...overrides,
	};
}

function makePolicy(
	evaluate: ISecurityPolicy["evaluate"],
	policyVersion = "v1",
): ISecurityPolicy {
	return {
		policyVersion,
		evaluate,
	};
}

describe("buildRuntimeToolCall", () => {
	it("builds a pending runtime call without providerCallId when omitted", () => {
		const request = makeValidatedRequest({
			toolName: "read_file",
			arguments: { path: "a.txt" },
			riskLevel: "read",
		});

		const call = buildRuntimeToolCall(request, "rt-1");

		expect(call).toEqual({
			id: "rt-1",
			idSource: "runtime",
			toolName: "read_file",
			arguments: { path: "a.txt" },
			status: "pending",
			requiresApproval: false,
		});
		expect("providerCallId" in call).toBe(false);
	});

	it("preserves providerCallId without using it as runtime id", () => {
		const request = makeValidatedRequest({
			providerCallId: "llm-call-99",
		});

		const call = buildRuntimeToolCall(request, "rt-2");

		expect(call.id).toBe("rt-2");
		expect(call.providerCallId).toBe("llm-call-99");
		expect(call.idSource).toBe("runtime");
	});

	it.each<[RiskLevel, boolean | undefined, boolean]>([
		["read", undefined, false],
		["read", false, false],
		["read", true, true],
		["write", undefined, true],
		["write", false, true],
		["write", true, true],
		["destructive", undefined, true],
		["destructive", false, true],
		["destructive", true, true],
	])(
		"sets requiresApproval for riskLevel=%s, definition.requiresApproval=%s -> %s",
		(riskLevel, requiresApproval, expected) => {
			const request = makeValidatedRequest({ riskLevel, requiresApproval });
			const call = buildRuntimeToolCall(request, "rt-1");
			expect(call.requiresApproval).toBe(expected);
		},
	);
});

describe("buildRejectedToolCall", () => {
	it("builds a failed record with empty arguments for non-object input", () => {
		expect(buildRejectedToolCall(null, "rt-1")).toEqual({
			id: "rt-1",
			idSource: "runtime",
			toolName: "invalid",
			arguments: {},
			status: "failed",
			requiresApproval: false,
		});

		expect(buildRejectedToolCall("not-an-object", "rt-2")).toEqual({
			id: "rt-2",
			idSource: "runtime",
			toolName: "invalid",
			arguments: {},
			status: "failed",
			requiresApproval: false,
		});
	});

	it("sanitizes toolName, strips arguments, and truncates long names and providerCallIds", () => {
		const longName = "a".repeat(100);
		const longProviderId = "p".repeat(200);

		const call = buildRejectedToolCall(
			{
				toolName: longName,
				providerCallId: longProviderId,
				arguments: { secret: "should-not-be-stored" },
			},
			"rt-3",
		);

		expect(call).toEqual({
			id: "rt-3",
			providerCallId: "p".repeat(128),
			idSource: "runtime",
			toolName: "a".repeat(64),
			arguments: {},
			status: "failed",
			requiresApproval: false,
		});
	});

	it("uses 'invalid' when toolName is not a string and omits blank providerCallId", () => {
		const call = buildRejectedToolCall(
			{
				toolName: 123,
				providerCallId: "   ",
				arguments: { x: 1 },
			},
			"rt-4",
		);

		expect(call).toEqual({
			id: "rt-4",
			idSource: "runtime",
			toolName: "invalid",
			arguments: {},
			status: "failed",
			requiresApproval: false,
		});
		expect("providerCallId" in call).toBe(false);
	});
});

describe("gateToolCall", () => {
	it("returns execute when policy allows the call", async () => {
		const call = makeCall();
		const evaluate = vi.fn<ISecurityPolicy["evaluate"]>(async () => ({
			action: "allow",
		}));
		const policy = makePolicy(evaluate);

		const outcome = await gateToolCall(call, "task-1", policy);

		expect(outcome).toEqual({ kind: "execute", call });
		expect(evaluate).toHaveBeenCalledWith(call, undefined);
	});

	it("returns execute with warning when policy warns", async () => {
		const call = makeCall();
		const policy = makePolicy(async () => ({
			action: "warn",
			reason: "Proceed carefully",
		}));

		const outcome = await gateToolCall(call, "task-1", policy);

		expect(outcome).toEqual({
			kind: "execute",
			call,
			warning: "Proceed carefully",
		});
	});

	it("returns awaiting_approval with fingerprint and policyVersion when no grant is provided", async () => {
		const call = makeCall();
		const policy = makePolicy(
			async () => ({ action: "approve", reason: "Needs user sign-off" }),
			"v3",
		);

		const outcome = await gateToolCall(call, "task-1", policy);

		expect(outcome).toEqual({
			kind: "awaiting_approval",
			reason: "Needs user sign-off",
			fingerprint: fingerprintToolCall(call, "task-1"),
			policyVersion: "v3",
		});
	});

	it("returns execute when policy requires approval and a matching grant is provided", async () => {
		const call = makeCall();
		const grant: ApprovalGrant = {
			approvalId: "appr-1",
			fingerprint: fingerprintToolCall(call, "task-1"),
			policyVersion: "v2",
		};
		const evaluate = vi.fn<ISecurityPolicy["evaluate"]>(async () => ({
			action: "approve",
			reason: "Needs user sign-off",
		}));
		const policy = makePolicy(evaluate, "v2");

		const outcome = await gateToolCall(call, "task-1", policy, grant);

		expect(outcome).toEqual({ kind: "execute", call });
		expect(evaluate).toHaveBeenCalledWith(call, grant);
	});

	it("denies immediately without calling policy when grant fingerprint does not match", async () => {
		const call = makeCall({ arguments: { text: "modified" } });
		const otherCall = makeCall({ arguments: { text: "original" } });
		const grant: ApprovalGrant = {
			approvalId: "appr-1",
			fingerprint: fingerprintToolCall(otherCall, "task-1"),
			policyVersion: "v1",
		};
		const evaluate = vi.fn<ISecurityPolicy["evaluate"]>(async () => ({
			action: "allow",
		}));
		const policy = makePolicy(evaluate, "v1");

		const outcome = await gateToolCall(call, "task-1", policy, grant);

		expect(outcome).toEqual({
			kind: "denied",
			error: {
				code: "PERMISSION_DENIED",
				message: "This tool call is not permitted.",
				retryable: false,
			},
		});
		expect(evaluate).not.toHaveBeenCalled();
	});

	it("ignores grant from an older policyVersion and asks for approval again", async () => {
		const call = makeCall();
		const staleGrant: ApprovalGrant = {
			approvalId: "appr-1",
			fingerprint: fingerprintToolCall(call, "task-1"),
			policyVersion: "v1",
		};
		const evaluate = vi.fn<ISecurityPolicy["evaluate"]>(async () => ({
			action: "approve",
			reason: "Policy updated",
		}));
		const policy = makePolicy(evaluate, "v2");

		const outcome = await gateToolCall(call, "task-1", policy, staleGrant);

		expect(evaluate).toHaveBeenCalledWith(call, undefined);
		expect(outcome).toEqual({
			kind: "awaiting_approval",
			reason: "Policy updated",
			fingerprint: staleGrant.fingerprint,
			policyVersion: "v2",
		});
	});

	it("denies with fixed message when policy blocks, even if a matching grant is provided", async () => {
		const call = makeCall();
		const grant: ApprovalGrant = {
			approvalId: "appr-1",
			fingerprint: fingerprintToolCall(call, "task-1"),
			policyVersion: "v1",
		};
		const policy = makePolicy(
			async () => ({
				action: "block",
				reason: "Sensitive internal block reason",
			}),
			"v1",
		);

		const outcome = await gateToolCall(call, "task-1", policy, grant);

		expect(outcome).toEqual({
			kind: "denied",
			error: {
				code: "PERMISSION_DENIED",
				message: "This tool call is not permitted.",
				retryable: false,
			},
		});
	});

	it("fails closed with UNKNOWN when policy.evaluate throws", async () => {
		const call = makeCall();
		const policy = makePolicy(async () => {
			throw new Error("internal policy crash at /secret");
		});

		const outcome = await gateToolCall(call, "task-1", policy);

		expect(outcome).toEqual({
			kind: "denied",
			error: {
				code: "UNKNOWN",
				message: "The security policy could not evaluate this tool call.",
				retryable: false,
			},
		});
	});

	it("fails closed with UNKNOWN when policy returns an unrecognized action", async () => {
		const call = makeCall();
		const policy = makePolicy(
			async () => ({ action: "unexpected" }) as unknown as PolicyDecision,
		);

		const outcome = await gateToolCall(call, "task-1", policy);

		expect(outcome).toEqual({
			kind: "denied",
			error: {
				code: "UNKNOWN",
				message: "The security policy could not evaluate this tool call.",
				retryable: false,
			},
		});
	});
});
