# Tool Registry — Day 19

**Phase:** Phase 3 — Tools and Agent Loop
**Session:** Day 19
**Topic:** Tool Registry, Proposed-Call Validation, Security Gate, and Orchestrator Integration
**Status:** Completed

---

## 1. Session Objectives

The objective of this session was to build a controlled, testable path for handling tool calls proposed by an LLM. Tool proposals are treated as untrusted input and must pass validation and security-policy evaluation before execution.

By the end of the session, the agent has the foundational components to:

- Register and discover tools centrally.
- Reject invalid or duplicate tool definitions.
- Validate tool-call proposals and their arguments against JSON Schema.
- Construct runtime-owned tool-call records.
- Evaluate calls through a security-policy gate.
- Fail closed when policy evaluation fails or produces an unexpected decision.
- Integrate these stages into the agent orchestrator.
- Test the components independently and as an integrated flow.

---

## 2. Architecture Overview

The tool-call lifecycle is separated into distinct responsibilities rather than concentrating validation, authorization and execution in a single component.

```mermaid
flowchart TD
    A[LLM proposes tool call] --> B[Proposed-call validator]
    B -->|Invalid| C[Sanitized rejection]
    B -->|Valid| D[Runtime tool-call builder]
    D --> E[Security policy gate]
    E -->|Allow / Warn| F[Tool executor]
    E -->|Approval required| G[Awaiting approval]
    E -->|Block / Policy failure| H[Safe denial]
    F --> I[Tool result]
    C --> J[Agent history]
    G --> J
    H --> J
    I --> J
```

### Lifecycle principles

1. LLM-proposed calls are untrusted.
2. Validation happens before policy evaluation.
3. Runtime identifiers are owned by the agent runtime, not the provider.
4. Security policy is evaluated before dispatch.
5. Only an approved execution path may reach the executor.
6. Policy failure is handled conservatively.
7. History records lifecycle outcomes using safe, sanitized information.

---

## 3. Tool Registry

### Purpose

The `ToolRegistry` provides centralized registration and discovery of tools.

It is responsible for maintaining the collection of registered tools and ensuring that tool definitions are structurally valid before they become available.

### Responsibilities

- Register tools.
- Reject duplicate names.
- Validate tool-definition structure.
- Find a tool by name.
- Check whether a tool exists.
- List registered tools.
- Validate and compile schemas during registration, using the shared schema-validation infrastructure.

### Registry flow

```mermaid
flowchart TD
    A[Register tool] --> B[Validate tool definition]
    B -->|Invalid| C[Reject registration]
    B -->|Valid| D{Duplicate name?}
    D -->|Yes| E[Reject duplicate]
    D -->|No| F[Compile schema]
    F --> G[Register tool]
```

### Design notes

- Registry lookup is exact and case-sensitive.
- Duplicate registrations are rejected.
- Invalid definitions are not registered.
- Registration does not execute tools.
- Schema compilation is performed during registration to catch invalid schemas early.
- The registry supports centralized tool discovery for the agent.

---

## 4. Shared JSON Schema Validation

A shared JSON Schema validation helper was implemented to avoid duplicated schema-compilation logic.

### Design

- Reuse a shared Ajv instance.
- Reuse compiled validators through a cache.
- Cache compiled validators by schema object identity.
- Use consistent validation options across components.
- Avoid coercing argument types.
- Keep the helper independent of the registry, validator and executor.

### Validation helper flow

```mermaid
flowchart TD
    A[JSON Schema] --> B{Cached validator?}
    B -->|Yes| C[Reuse compiled validator]
    B -->|No| D[Compile schema]
    D --> E[Cache validator]
    E --> C
    C --> F[Validate arguments]
    F --> G[Boolean validation result]
```

### Validation characteristics

- Strict schema compilation.
- No automatic type coercion.
- Schema-validator caching.
- Reusable compiled validators.
- Validation failures are represented without exposing raw validation internals to the agent.

---

## 5. Proposed Tool-Call Validation

The proposed-call validator establishes a boundary between untrusted provider output and validated tool requests.

### Input

The validator receives an untrusted proposal containing:

- Provider call ID (optional).
- Tool name.
- Arguments.

### Validation flow

```mermaid
flowchart TD
    A[Untrusted proposal] --> B{Valid tool name?}
    B -->|No| R[Reject safely]
    B -->|Yes| C{Provider ID valid if present?}
    C -->|No| R
    C -->|Yes| D{Arguments are object?}
    D -->|No| R
    D -->|Yes| E[Registry lookup]
    E --> F{Tool found?}
    F -->|No| R
    F -->|Yes| G[Validate against schema]
    G --> H{Schema valid?}
    H -->|No| R
    H -->|Yes| I[Validated tool request]
```

### Rules

- Tool names must be non-empty strings.
- Whitespace-only tool names are rejected.
- Provider call IDs are optional.
- If present, provider IDs must be non-empty strings.
- `null` is not treated as an absent provider ID.
- Provider IDs are preserved separately from runtime IDs.
- Arguments must be a non-null, non-array object.
- Tool lookup is exact and case-sensitive.
- Arguments must conform to the registered schema.
- Validation errors use safe, fixed messages.
- Raw Ajv errors are not exposed.
- The validator does not execute tools.
- The validator does not evaluate permissions or approval requirements.
- The validator does not construct agent history records.

### Validation result

The validator returns a structured result:

- **Validated request:** the resolved tool, tool name, validated arguments and optional provider ID.
- **Rejected request:** a safe, structured error.

The orchestrator is responsible for converting rejected proposals into appropriate history records.

---

## 6. Runtime Tool-Call Construction

After validation, the orchestrator constructs the runtime `IToolCall`.

### Runtime call construction

```mermaid
flowchart TD
    A[Validated request] --> B[Runtime generates call ID]
    B --> C[Preserve provider ID separately]
    C --> D[Set idSource to runtime]
    D --> E[Set initial status to pending]
    E --> F[Determine approval requirement]
    F --> G[Runtime IToolCall]
```

### Runtime ownership

- The runtime generates the call ID.
- The provider ID is retained as separate metadata.
- `idSource` is set to `runtime`.
- Initial status is `pending`.
- Runtime calls are constructed from validated requests.

### Approval defaults

The approval requirement is conservative:

- Read tools do not require approval by default.
- Read tools may explicitly require approval.
- Write tools require approval.
- Destructive tools require approval.
- A tool definition cannot override the approval requirement for write or destructive tools by setting `requiresApproval` to `false`.

This ensures the tool definition can add an approval requirement but cannot remove the conservative default for non-read tools.

---

## 7. Security Policy Gate

The security-policy gate determines whether a runtime tool call may proceed.

### Gate flow

```mermaid
flowchart TD
    A[Runtime IToolCall] --> B[Evaluate security policy]
    B --> C{Policy action}
    C -->|Allow| D[Execute outcome]
    C -->|Warn| E[Execute with warning]
    C -->|Approve| F[Awaiting approval]
    C -->|Block| G[Denied]
    B -->|Throws| H[Fail closed]
    C -->|Unknown action| H
    H --> G
```

### Policy decisions

| Policy action  | Gate outcome         | Execution                               |
| -------------- | -------------------- | --------------------------------------- |
| `allow`        | Execute              | Eligible for dispatch                   |
| `warn`         | Execute with warning | Eligible for dispatch; warning retained |
| `approve`      | Awaiting approval    | Not executed                            |
| `block`        | Denied               | Not executed                            |
| Policy throws  | Safe denial          | Not executed                            |
| Unknown action | Safe denial          | Not executed                            |

### Fail-closed behavior

- A thrown policy error does not permit execution.
- An unrecognized policy action does not permit execution.
- Policy exceptions are not exposed.
- Fixed safe messages are used for denial and policy-unavailable outcomes.
- Only `execute` outcomes are eligible for executor dispatch.

### Denial and history semantics

- Policy denial is recorded as a failed call with `PERMISSION_DENIED`.
- A policy failure is represented with a safe internal/unavailable error.
- Policy denial is not the same as a user rejecting an approval.
- The `rejected` status is reserved for a user rejection in the approval lifecycle.
- Raw policy exceptions are not returned to the LLM or exposed through the gate's safe outcome.

---

## 8. Orchestrator Integration

The orchestrator coordinates the stages without absorbing their internal responsibilities.

### Integrated flow

```mermaid
sequenceDiagram
    participant LLM
    participant O as Orchestrator
    participant V as Validator
    participant R as Registry
    participant G as Security Gate
    participant P as Policy
    participant E as Executor
    participant H as History

    LLM->>O: Proposed tool call
    O->>V: Validate proposal
    V->>R: Find tool
    R-->>V: Registered tool
    V-->>O: Validated request / rejection

    alt Proposal rejected
        O->>H: Record sanitized failure
    else Proposal valid
        O->>O: Build runtime call
        O->>G: Gate runtime call
        G->>P: Evaluate policy
        P-->>G: Decision
        G-->>O: Gate outcome

        alt Allowed or warning
            O->>E: Execute approved call
            E-->>O: Tool result
            O->>H: Record result
        else Approval required
            O->>H: Record pending approval
        else Denied or policy failure
            O->>H: Record safe failure
        end
    end
```

### Orchestrator responsibilities

- Receive model-proposed tool calls.
- Invoke the proposed-call validator.
- Construct sanitized failure history for invalid proposals.
- Generate runtime call IDs.
- Build runtime `IToolCall` records.
- Invoke the security gate.
- Dispatch only eligible execution outcomes.
- Record approval-pending outcomes.
- Record policy denials and failures.
- Handle tool results and errors.
- Continue the agent lifecycle without delegating policy or validation responsibilities to the executor.

---

## 9. Approval Lifecycle — Architectural Boundary

The approval outcome is a foundation for the later approval lifecycle, not a complete approval system.

```mermaid
flowchart TD
    A[Policy requests approval] --> B[Store pending call]
    B --> C[Present exact call to user]
    C --> D{User decision}
    D -->|Reject| E[Record user rejection]
    D -->|Approve| F[Record approval bound to call]
    F --> G[Re-evaluate authorization]
    G --> H{Authorization valid?}
    H -->|Yes| I[Dispatch matching call]
    H -->|No| J[Do not dispatch]
```

### Future approval requirements

Approval should be bound to the exact call and relevant execution context.

The approval lifecycle should eventually address:

- Exact tool name.
- Exact arguments.
- Runtime call ID.
- Approval identity and decision.
- Approval expiry.
- Changes to call contents after approval.
- Policy re-evaluation at resume/dispatch.
- Preventing approval reuse for a different call.

**These are future lifecycle considerations, not claims that the complete approval workflow was implemented in Day 19.**

---

## 10. Error Handling and Trust Boundaries

The session reinforced a distinction between untrusted input, internal failures and execution outcomes.

| Boundary                 | Handling                                       |
| ------------------------ | ---------------------------------------------- |
| Invalid tool name        | Safe validation rejection                      |
| Unknown tool             | Safe validation rejection                      |
| Invalid arguments        | Safe validation rejection                      |
| Invalid provider ID      | Safe validation rejection                      |
| Invalid schema           | Registration failure or safe internal failure  |
| Policy block             | Safe permission-denied outcome                 |
| Policy exception         | Fail closed                                    |
| Unexpected policy action | Fail closed                                    |
| Tool execution error     | Handled by the executor/orchestrator lifecycle |

### Security principles established

- Don't trust LLM-proposed tool names or arguments.
- Don't expose raw validator errors.
- Don't expose raw policy exceptions.
- Don't let policy failures bypass authorization.
- Don't execute calls that are awaiting approval.
- Don't conflate policy denial with user rejection.
- Keep runtime identifiers separate from provider identifiers.
- Keep validation, authorization and execution responsibilities distinct.

---

## 11. Testing Completed

Unit tests and integration test cases were completed for the Day 19 components.

### Tool Registry

- Registration.
- Duplicate registration.
- Invalid definitions.
- Lookup and listing.
- Case-sensitive lookup.
- Registration behavior.
- Schema compilation during registration.

### Shared JSON Schema Validation

- Schema compilation.
- Compiled-validator cache.
- Strict compilation behavior.
- Valid and invalid arguments.
- Required properties.
- Type validation.
- No type coercion.
- Numeric boundaries.
- Additional properties.
- Non-object argument rejection.

### Proposed-Call Validator

- Valid proposal.
- Unknown tool.
- Invalid tool names.
- Invalid arguments.
- Schema mismatch.
- Additional properties.
- Provider ID omission.
- Provider ID preservation.
- Malformed provider IDs.
- Safe schema-compilation failure handling.
- Tool-execution isolation.
- Argument-copy behavior.
- Defensive handling of invalid proposals, as applicable.

### Runtime Call Builder and Gate

- Runtime call construction.
- Runtime ID ownership.
- Provider ID preservation and omission.
- Pending initial status.
- Approval defaults for read/write/destructive tools.
- Explicit approval for read tools.
- `allow`.
- `warn`.
- `approve`.
- `block`.
- Policy exception.
- Unknown policy action.
- Safe error messages.
- Denied-call status.

### Orchestrator Integration

Integration tests were completed for the orchestrator's tool-call flow and the interaction of validation, runtime call construction, policy-gate outcomes and execution lifecycle.

### Final quality checks

The final verification checklist:

- [x] Component test cases completed.
- [x] Gate test cases completed.
- [x] Orchestrator integration test cases completed.
- [ ] Full test-suite result recorded (if not already recorded in the session).
- [ ] TypeScript type-check result recorded (if not already recorded in the session).
- [ ] Lint result recorded (if not already recorded in the session).

> The last three checks are listed for recording completeness. This session summary does not invent their results.

---

## 12. Architecture and Design Patterns Practiced

| Pattern / principle            | How it was applied                                                           |
| ------------------------------ | ---------------------------------------------------------------------------- |
| Registry pattern               | Centralized tool registration and discovery                                  |
| Adapter / abstraction boundary | Tool and provider contracts separate implementations from orchestration      |
| Dependency injection           | Registry, policy and executor dependencies are provided to orchestration     |
| Separation of concerns         | Validation, gating, execution and history are distinct responsibilities      |
| Fail-closed security           | Policy failures and unknown decisions don't permit execution                 |
| Pure-function design           | Proposal validation and runtime-call construction are independently testable |
| Defensive validation           | LLM output is treated as untrusted                                           |
| Unit and integration testing   | Components are tested independently and then in the integrated flow          |

---

## 13. Day 19 Learning Outcomes

At the end of this session, the agent architecture has a controlled tool-call path:

**Proposal → Validation → Runtime call → Policy evaluation → Execution / Approval / Denial → History**

The key learning is that a tool-using agent is not simply an LLM that invokes functions. It is a system that must establish explicit boundaries around what the model proposes, what the application accepts, what the security policy authorizes and what
the executor actually performs.

This session established those boundaries in a modular and testable way.

---

## 14. Day 19 Completion

**Phase:** Phase 3 — Tools and Agent Loop
**Session:** Day 19 — Tool Registry, Proposed-Call Validation, Security Gate and Orchestrator Integration
**Status:** Completed

### Deliverables

- Tool registry.
- Definition validation.
- Shared JSON Schema validation infrastructure.
- Schema compilation at registration.
- Proposed-call validator.
- Runtime tool-call construction.
- Security-policy gate.
- Conservative approval defaults.
- Fail-closed policy handling.
- Orchestrator integration.
- Unit tests and integration test cases.

### Milestone

Day 18 introduced the first tool.

Day 19 established the controlled architecture for registering, validating, authorizing and orchestrating tool calls.

**The foundation of a safer tool-using agent is now in place.**
