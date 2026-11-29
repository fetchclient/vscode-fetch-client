import { describe, it, expect } from "vitest";
import { fingerprintToolCall } from "../../../fetch-client-ai-agent/security/approval-grant";
import type { IToolCall } from "../../../fetch-client-ai-agent/types/agent-contracts";

function makeCall(overrides: Partial<IToolCall> = {}): IToolCall {
	return {
		id: "call-1",
		providerCallId: "provider-1",
		idSource: "runtime",
		toolName: "http_request",
		arguments: { method: "GET", url: "https://example.com" },
		status: "pending",
		requiresApproval: false,
		...overrides,
	};
}

describe("fingerprintToolCall", () => {
	it("returns a 64-character lowercase hex SHA-256 digest", () => {
		const fp = fingerprintToolCall(makeCall(), "task-1");
		expect(fp).toMatch(/^[0-9a-f]{64}$/);
	});

	it("is deterministic for identical call and taskId", () => {
		const a = fingerprintToolCall(makeCall(), "task-1");
		const b = fingerprintToolCall(makeCall(), "task-1");
		expect(a).toBe(b);
	});

	it("ignores lifecycle fields (status, requiresApproval, idSource)", () => {
		const pending = makeCall({
			status: "pending",
			requiresApproval: false,
			idSource: "runtime",
		});
		const approved = makeCall({
			status: "approved",
			requiresApproval: true,
		});
		expect(fingerprintToolCall(pending, "task-1")).toBe(
			fingerprintToolCall(approved, "task-1"),
		);
	});

	it("changes when taskId changes", () => {
		const call = makeCall();
		expect(fingerprintToolCall(call, "task-1")).not.toBe(
			fingerprintToolCall(call, "task-2"),
		);
	});

	it("changes when call id changes", () => {
		expect(fingerprintToolCall(makeCall({ id: "call-1" }), "task-1")).not.toBe(
			fingerprintToolCall(makeCall({ id: "call-2" }), "task-1"),
		);
	});

	it("changes when providerCallId changes, and treats omitted and undefined identically", () => {
		const withProvider = makeCall({ providerCallId: "prov-1" });
		const withOtherProvider = makeCall({ providerCallId: "prov-2" });
		const withUndefined = makeCall({ providerCallId: undefined });
		const omitted: IToolCall = {
			id: "call-1",
			idSource: "runtime",
			toolName: "http_request",
			arguments: { method: "GET", url: "https://example.com" },
			status: "pending",
			requiresApproval: false,
		};

		expect(fingerprintToolCall(withProvider, "task-1")).not.toBe(
			fingerprintToolCall(withOtherProvider, "task-1"),
		);
		expect(fingerprintToolCall(withProvider, "task-1")).not.toBe(
			fingerprintToolCall(withUndefined, "task-1"),
		);
		expect(fingerprintToolCall(withUndefined, "task-1")).toBe(
			fingerprintToolCall(omitted, "task-1"),
		);
	});

	it("changes when toolName changes", () => {
		expect(
			fingerprintToolCall(makeCall({ toolName: "tool_a" }), "task-1"),
		).not.toBe(fingerprintToolCall(makeCall({ toolName: "tool_b" }), "task-1"));
	});

	it("changes when arguments change", () => {
		expect(
			fingerprintToolCall(makeCall({ arguments: { a: 1 } }), "task-1"),
		).not.toBe(
			fingerprintToolCall(makeCall({ arguments: { a: 2 } }), "task-1"),
		);
	});

	it("canonicalizes object key order at top level, nested objects, and objects inside arrays", () => {
		const callA = makeCall({
			arguments: {
				b: 2,
				a: 1,
				nested: { z: true, y: false },
				items: [{ second: "2", first: "1" }],
			},
		});
		const callB = makeCall({
			arguments: {
				a: 1,
				nested: { y: false, z: true },
				items: [{ first: "1", second: "2" }],
				b: 2,
			},
		});

		expect(fingerprintToolCall(callA, "task-1")).toBe(
			fingerprintToolCall(callB, "task-1"),
		);
	});

	it("preserves array element order", () => {
		const callA = makeCall({ arguments: { list: [1, 2] } });
		const callB = makeCall({ arguments: { list: [2, 1] } });

		expect(fingerprintToolCall(callA, "task-1")).not.toBe(
			fingerprintToolCall(callB, "task-1"),
		);
	});
});
