import type {
	AgentEvent,
	AgentEventListener,
	AgentMessage,
	AgentStatus,
	IAgent,
	IAgentTask,
	IApprovalRequest,
	IApprovalResponse,
	IAssistantMessage,
	IToolCall,
	IToolContext,
	IToolFailure,
	IToolMessage,
	IUserMessage,
	RiskLevel,
	ToolCallStatus,
	ToolErrorCode,
	ToolResult,
	Unsubscribe,
} from "../types/agent-contracts";
import type {
	ApprovedToolCall,
	IAgentDependencies,
} from "../types/agent-dependencies";
import type { CapabilityRequirements } from "../types/provider-capabilities";
import type { ApprovalGrant } from "../security/approval-grant";
import {
	validateProposedToolCall,
	type IProposedToolCall,
} from "../tools/validation/proposed-call-validator";
import {
	buildRejectedToolCall,
	buildRuntimeToolCall,
	gateToolCall,
	type GateOutcome,
} from "./tool-call-gate";

const MAX_STEPS = 20;
const TASK_FAILED_MESSAGE = "The task failed.";

type TaskOutcome = "completed" | "failed" | "cancelled";

// The agent loop cannot run without native tool calls.
// Cancellation must work, so the provider must honour the abort signal.
export const AGENT_LOOP_REQUIREMENTS: CapabilityRequirements = {
	toolCalling: "native",
	honoursAbortSignal: true,
};

interface PendingApproval {
	readonly taskId: string;
	readonly resolve: (response: IApprovalResponse) => void;
}

interface PreparedProposal {
	/** Runtime record for history. Never executed unless precheck is absent. */
	readonly call: IToolCall;
	/** Set when validation rejected the proposal. */
	readonly precheck?: IToolFailure;
}

interface AssistantReply {
	readonly content: string;
	readonly rawCalls: readonly unknown[];
}

// --------------------------------------------------------------------------
// Small helpers
// --------------------------------------------------------------------------

function newId(): string {
	return globalThis.crypto.randomUUID();
}

function failure(
	toolCallId: string,
	code: ToolErrorCode,
	message: string,
): IToolFailure {
	return {
		toolCallId,
		success: false,
		error: { code, message, retryable: false },
	};
}

// Frozen copy with a different status, used for event payloads only.
function withStatus(call: IToolCall, status: ToolCallStatus): IToolCall {
	return Object.freeze({ ...call, status });
}

// --------------------------------------------------------------------------
// JSON safety and snapshots
// --------------------------------------------------------------------------

// Checks that a value is representable as JSON. Rejects non-finite numbers,
// functions, symbols, class instances, and repeated object references.
function assertJsonValue(
	value: unknown,
	seen: WeakSet<object> = new WeakSet(),
): void {
	if (
		value === null ||
		typeof value === "string" ||
		typeof value === "boolean"
	) {
		return;
	}

	if (typeof value === "number") {
		if (!Number.isFinite(value)) {
			throw new Error("Non-finite numbers are not valid JSON values.");
		}
		return;
	}

	if (typeof value !== "object") {
		throw new Error("Value is not JSON-compatible.");
	}

	if (seen.has(value)) {
		throw new Error("Repeated or circular object reference detected.");
	}
	seen.add(value);

	if (Array.isArray(value)) {
		for (const item of value) {
			assertJsonValue(item, seen);
		}
		return;
	}

	const prototype = Object.getPrototypeOf(value);
	if (prototype !== Object.prototype && prototype !== null) {
		throw new Error("Only plain objects are supported.");
	}

	if (Reflect.ownKeys(value).some((key) => typeof key !== "string")) {
		throw new Error("Symbol properties are not supported.");
	}

	for (const item of Object.values(value)) {
		assertJsonValue(item, seen);
	}
}

function deepFreeze<T>(value: T): T {
	if (value !== null && typeof value === "object") {
		Object.freeze(value);
		for (const child of Object.values(value)) {
			deepFreeze(child);
		}
	}
	return value;
}

// The only place arguments are cloned and frozen. Everything downstream
// (policy, fingerprint, approval display, execution) sees this copy.
function snapshotArguments(
	args: Record<string, unknown>,
): Record<string, unknown> {
	assertJsonValue(args);
	return deepFreeze(structuredClone(args));
}

// --------------------------------------------------------------------------
// Provider output
// --------------------------------------------------------------------------

// Checks the shape of the provider's reply. Per-call validation is a separate
// step, so one bad proposal does not fail the whole task.
function readAssistantReply(value: unknown): AssistantReply {
	if (typeof value !== "object" || value === null || Array.isArray(value)) {
		throw new Error("Malformed assistant response.");
	}

	const message = value as Record<string, unknown>;

	if (message.role !== "assistant" || typeof message.content !== "string") {
		throw new Error("Malformed assistant response.");
	}

	if (message.toolCalls !== undefined && !Array.isArray(message.toolCalls)) {
		throw new Error("Malformed tool call list.");
	}

	return {
		content: message.content,
		rawCalls: (message.toolCalls as unknown[] | undefined) ?? [],
	};
}

// --------------------------------------------------------------------------
// Agent Orchestrator
// --------------------------------------------------------------------------

export class AgentOrchestrator implements IAgent {
	private currentStatus: AgentStatus = "idle";

	private activeTask: IAgentTask | undefined;
	private activeAbort: AbortController | undefined;

	private readonly listeners = new Set<AgentEventListener>();

	// approvalId -> the paused run. The frozen call stays in the paused run's
	// closure, so the call that resumes is the call that was shown to the user.
	private readonly pending = new Map<string, PendingApproval>();

	constructor(private readonly deps: IAgentDependencies) {}

	get status(): AgentStatus {
		return this.currentStatus;
	}

	// ----------------------------------------------------------------------
	// Public Agent API
	// ----------------------------------------------------------------------

	async run(description: string): Promise<IAgentTask> {
		if (this.activeTask) {
			throw new Error("Agent is already running a task.");
		}

		const now = Date.now();

		const task: IAgentTask = {
			id: newId(),
			description,
			status: "running",
			createdAt: now,
			updatedAt: now,
		};

		const abort = new AbortController();
		this.activeTask = task;
		this.activeAbort = abort;

		this.emitTask(task);

		const userMessage: IUserMessage = {
			id: newId(),
			role: "user",
			content: description,
			timestamp: now,
			taskId: task.id,
		};

		const history: AgentMessage[] = [userMessage];
		this.emitMessage(userMessage);

		try {
			const answer = await this.loop(task, history, abort.signal);
			this.finish(task, "completed", { result: answer });
		} catch {
			if (abort.signal.aborted) {
				this.finish(task, "cancelled", {});
			} else {
				// The raw error is withheld. Log it through an injected logger later.
				this.emit({
					type: "error",
					error: { code: "TASK_FAILED", message: TASK_FAILED_MESSAGE },
				});
				this.finish(task, "failed", { error: TASK_FAILED_MESSAGE });
			}
		}

		return { ...task };
	}

	cancel(taskId: string): void {
		if (this.activeTask?.id !== taskId) {
			return;
		}

		this.activeAbort?.abort();

		// Unblock any run paused on approval. Each resolves as a rejection, and
		// the loop's abort check then ends the task as cancelled.
		for (const [requestId, entry] of this.pending) {
			this.pending.delete(requestId);
			entry.resolve({
				requestId,
				decision: "reject",
				reason: "Task cancelled.",
				respondedAt: Date.now(),
			});
		}
	}

	respondToApproval(response: IApprovalResponse): void {
		const entry = this.pending.get(response.requestId);

		if (!entry || this.activeTask?.id !== entry.taskId) {
			this.emit({
				type: "error",
				error: {
					code: "UNKNOWN_APPROVAL",
					message: "No pending approval matches this request.",
				},
			});
			return;
		}

		// Remove before resolving, so each approval can be answered only once.
		this.pending.delete(response.requestId);
		entry.resolve(response);
	}

	onEvent(listener: AgentEventListener): Unsubscribe {
		this.listeners.add(listener);
		return () => {
			this.listeners.delete(listener);
		};
	}

	// ----------------------------------------------------------------------
	// Main loop
	// ----------------------------------------------------------------------

	private async loop(
		task: IAgentTask,
		history: AgentMessage[],
		signal: AbortSignal,
	): Promise<string> {
		for (let step = 0; step < MAX_STEPS; step++) {
			this.throwIfAborted(signal);
			this.setStatus("thinking");

			// The provider receives copies and cannot mutate internal history.
			const rawReply: unknown = await this.deps.provider.generateResponse(
				structuredClone(history),
				structuredClone([...this.deps.registry.definitions()]),
				signal,
			);

			// Cancellation wins even if the provider returned a response.
			this.throwIfAborted(signal);

			const reply = readAssistantReply(rawReply);
			const prepared = reply.rawCalls.map((raw) => this.prepareProposal(raw));

			const assistant: IAssistantMessage = {
				id: newId(),
				role: "assistant",
				content: reply.content,
				timestamp: Date.now(),
				taskId: task.id,
				toolCalls: prepared.map((p) => p.call),
			};

			history.push(assistant);
			this.emitMessage(assistant);

			if (prepared.length === 0) {
				return reply.content;
			}

			for (const { call, precheck } of prepared) {
				this.throwIfAborted(signal);

				let result: ToolResult;
				if (precheck !== undefined) {
					result = precheck;
					this.emit({
						type: "tool_call_finished",
						result: structuredClone(result),
					});
				} else {
					result = await this.handleCall(task, call, signal);
				}

				const toolMessage: IToolMessage = {
					id: newId(),
					role: "tool",
					toolResult: result,
					timestamp: Date.now(),
					taskId: task.id,
				};

				history.push(toolMessage);
				this.emitMessage(toolMessage);
			}
		}

		throw new Error("Agent step limit reached.");
	}

	// ----------------------------------------------------------------------
	// Proposal handling
	// ----------------------------------------------------------------------

	// Validates one raw proposal. Returns either a runtime call ready for the
	// gate, or a sanitized rejected record with the failure to report.
	private prepareProposal(raw: unknown): PreparedProposal {
		const validation = validateProposedToolCall(
			raw as IProposedToolCall,
			this.deps.registry,
		);

		if (!validation.ok) {
			return this.rejected(
				raw,
				validation.error.code,
				validation.error.message,
			);
		}

		let args: Record<string, unknown>;
		try {
			args = snapshotArguments(validation.arguments);
		} catch {
			return this.rejected(
				raw,
				"INVALID_ARGUMENTS",
				"Tool arguments must be JSON values.",
			);
		}

		const call = Object.freeze(
			buildRuntimeToolCall({ ...validation, arguments: args }, newId()),
		);

		return { call };
	}

	private rejected(
		raw: unknown,
		code: ToolErrorCode,
		message: string,
	): PreparedProposal {
		const id = newId();
		return {
			call: Object.freeze(buildRejectedToolCall(raw, id)),
			precheck: failure(id, code, message),
		};
	}

	// ----------------------------------------------------------------------
	// Gate and outcome handling
	// ----------------------------------------------------------------------

	private async handleCall(
		task: IAgentTask,
		call: IToolCall,
		signal: AbortSignal,
	): Promise<ToolResult> {
		this.throwIfAborted(signal);

		const outcome = await gateToolCall(call, task.id, this.deps.policy);
		this.throwIfAborted(signal);

		const result = await this.resolveOutcome(task, call, outcome, signal);

		this.emit({ type: "tool_call_finished", result: structuredClone(result) });
		return result;
	}

	private async resolveOutcome(
		task: IAgentTask,
		call: IToolCall,
		outcome: GateOutcome,
		signal: AbortSignal,
	): Promise<ToolResult> {
		switch (outcome.kind) {
			case "denied":
				return failure(call.id, outcome.error.code, outcome.error.message);

			case "execute":
				if (outcome.warning !== undefined) {
					this.recordWarning(task, call, outcome.warning);
				}
				return this.dispatch(task, outcome.call, signal);

			case "awaiting_approval":
				return this.requestApproval(task, call, outcome, signal);
		}
	}

	// Pauses for the user, then re-runs the gate with the grant. The stored
	// call is used throughout. Nothing from the response can change what runs.
	private async requestApproval(
		task: IAgentTask,
		call: IToolCall,
		outcome: Extract<GateOutcome, { kind: "awaiting_approval" }>,
		signal: AbortSignal,
	): Promise<ToolResult> {
		const approvalId = newId();

		const response = await this.waitForApproval(
			task,
			call,
			approvalId,
			outcome.reason,
		);

		this.setStatus("thinking");
		this.setTaskStatus(task, "running");

		// Cancellation wins over a late approval.
		this.throwIfAborted(signal);

		if (response.decision !== "approve") {
			return failure(
				call.id,
				"REJECTED_BY_USER",
				"The user rejected this action.",
			);
		}

		await this.deps.approvals.grant(approvalId, outcome.fingerprint);

		const grant: ApprovalGrant = {
			approvalId,
			fingerprint: outcome.fingerprint,
			policyVersion: outcome.policyVersion,
		};

		// Re-evaluate policy with the grant. A block set after the request still applies.
		const resumed = await gateToolCall(call, task.id, this.deps.policy, grant);
		this.throwIfAborted(signal);

		if (resumed.kind === "denied") {
			return failure(call.id, resumed.error.code, resumed.error.message);
		}

		if (resumed.kind === "awaiting_approval") {
			// The grant did not apply, most likely because the policy version changed.
			// Fail closed rather than asking again in a loop.
			return failure(
				call.id,
				"PERMISSION_DENIED",
				"The approval no longer applies to this action.",
			);
		}

		if (!(await this.deps.approvals.verify(approvalId, outcome.fingerprint))) {
			return failure(
				call.id,
				"PERMISSION_DENIED",
				"The approval no longer matches this action.",
			);
		}

		if (resumed.warning !== undefined) {
			this.recordWarning(task, call, resumed.warning);
		}

		return this.dispatch(task, resumed.call, signal);
	}

	// ----------------------------------------------------------------------
	// Dispatch
	// ----------------------------------------------------------------------

	// Only called with an ApprovedToolCall, which the gate produces.
	private async dispatch(
		task: IAgentTask,
		call: ApprovedToolCall,
		signal: AbortSignal,
	): Promise<ToolResult> {
		this.throwIfAborted(signal);

		this.setStatus("executing");

		this.emit({
			type: "tool_call_started",
			toolCall: withStatus(call, "running"),
		});

		const context: IToolContext = {
			taskId: task.id,
			toolCallId: call.id,
			signal,
		};

		return this.deps.executor.execute(call, context);
	}

	// ----------------------------------------------------------------------
	// Approval UI
	// ----------------------------------------------------------------------

	// The summary is built from the stored call, so the user sees what will run.
	private waitForApproval(
		task: IAgentTask,
		call: IToolCall,
		approvalId: string,
		policyReason: string,
	): Promise<IApprovalResponse> {
		const request: IApprovalRequest = {
			id: approvalId,
			toolCallId: call.id,
			summary: `${call.toolName}: ${policyReason}\n\n${JSON.stringify(
				call.arguments,
				null,
				2,
			)}`,
			riskLevel: this.riskOf(call),
			createdAt: Date.now(),
		};

		this.setTaskStatus(task, "waiting_for_approval");
		this.setStatus("waiting_for_approval");

		return new Promise((resolve) => {
			this.pending.set(approvalId, { taskId: task.id, resolve });
			this.emit({
				type: "approval_requested",
				request: { ...request },
			});
		});
	}

	// Unknown tools default to the stricter level.
	private riskOf(call: IToolCall): Exclude<RiskLevel, "read"> {
		const risk = this.deps.registry
			.definitions()
			.find((definition) => definition.name === call.toolName)?.riskLevel;

		return risk === "destructive" ? "destructive" : "write";
	}

	private recordWarning(
		task: IAgentTask,
		call: IToolCall,
		reason: string,
	): void {
		this.deps.state.set(`warning:${task.id}:${call.id}`, {
			toolCallId: call.id,
			reason,
		});
	}

	// ----------------------------------------------------------------------
	// Lifecycle helpers
	// ----------------------------------------------------------------------

	private finish(
		task: IAgentTask,
		outcome: TaskOutcome,
		details: { result?: string; error?: string },
	): void {
		const now = Date.now();

		task.status = outcome;
		task.updatedAt = now;
		task.completedAt = now;
		Object.assign(task, details);

		this.activeTask = undefined;
		this.activeAbort = undefined;

		this.emitTask(task);
		this.setStatus("idle");
	}

	private setTaskStatus(task: IAgentTask, status: IAgentTask["status"]): void {
		task.status = status;
		task.updatedAt = Date.now();
		this.emitTask(task);
	}

	private setStatus(status: AgentStatus): void {
		if (this.currentStatus === status) {
			return;
		}

		this.currentStatus = status;
		this.emit({ type: "status_changed", status });
	}

	private throwIfAborted(signal: AbortSignal): void {
		if (signal.aborted) {
			throw new Error("Task cancelled.");
		}
	}

	// ----------------------------------------------------------------------
	// Event emission
	// ----------------------------------------------------------------------

	private emitTask(task: IAgentTask): void {
		this.emit({ type: "task_updated", task: { ...task } });
	}

	private emitMessage(message: AgentMessage): void {
		this.emit({ type: "message_added", message: structuredClone(message) });
	}

	// A throwing listener must not stop the agent.
	private emit(event: AgentEvent): void {
		for (const listener of this.listeners) {
			try {
				listener(event);
			} catch {
				// Ignored for now. Route through an injected logger later.
			}
		}
	}
}
