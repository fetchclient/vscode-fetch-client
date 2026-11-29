import Ajv, { type ValidateFunction } from "ajv";
import type { IJSONSchema } from "../types/agent-contracts";

// One instance and one options object for the whole agent. Registration,
// the validator and the executor all compile through this, so a schema
// that compiles at registration compiles the same way at execution.
const ajv = new Ajv({ strict: true, coerceTypes: false, allErrors: false });

// Keyed by schema object identity. Two tools sharing a schema object compile once.
const cache = new WeakMap<IJSONSchema, ValidateFunction>();

/**
 * Compiles a tool's input schema. Throws if the schema itself is invalid
 * (unknown keyword in strict mode, bad type, etc.). Does not check any arguments.
 */
export function compileSchema(schema: IJSONSchema): ValidateFunction {
	const cached = cache.get(schema);
	if (cached) {
		return cached;
	}

	const validate = ajv.compile(schema);
	cache.set(schema, validate);
	return validate;
}

/**
 * Checks arguments against an already-compiled schema. Returns a boolean only,
 * so raw Ajv error text cannot reach results, the LLM, or history.
 */
export function argumentsMatch(
	validate: ValidateFunction,
	args: unknown,
): boolean {
	return validate(args) === true;
}
