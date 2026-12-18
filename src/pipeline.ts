import { Ajv, ErrorObject, ValidateFunction } from "ajv";
import { Db } from "./data.js";
import { authorize, identify, resolveStudent } from "./policy.js";
import { ROLES, Role, Tool, ToolError, safe } from "./types.js";

export type Envelope =
  | { ok: true; data: unknown }
  | { ok: false; error: { code: string; message: string } };

const fail = (code: string, message: string): Envelope => ({ ok: false, error: { code, message } });

const ajv = new Ajv({ allErrors: false, strict: true });
const validators = new Map<string, ValidateFunction>();

function validatorFor(tool: Tool): ValidateFunction {
  let v = validators.get(tool.name);
  if (!v) {
    v = ajv.compile(tool.inputSchema);
    validators.set(tool.name, v);
  }
  return v;
}

function describeSchemaError(e: ErrorObject, tool: Tool): string {
  const field = e.instancePath.replace(/^\//, "") || (e.params as any).missingProperty || "args";
  switch (e.keyword) {
    case "additionalProperties": {
      const allowed = Object.keys((tool.inputSchema as any).properties ?? {}).join(", ") || "none";
      return `Unknown argument "${safe((e.params as any).additionalProperty)}". Allowed arguments: ${allowed}.`;
    }
    case "required":
      return `Missing required argument "${(e.params as any).missingProperty}".`;
    case "type":
      return `Argument "${field}" must be a ${(e.params as any).type}.`;
    case "enum":
      return `Argument "${field}" must be one of: ${((e.params as any).allowedValues as unknown[]).join(", ")}.`;
    case "maxLength":
      return `Argument "${field}" is too long (max ${(e.params as any).limit} characters).`;
    case "minLength":
      return `Argument "${field}" must not be empty.`;
    default:
      return `Invalid argument "${field}": ${e.message}.`;
  }
}

const isPlainObject = (x: unknown): x is Record<string, unknown> =>
  typeof x === "object" && x !== null && !Array.isArray(x);

export function runTool(db: Db, tools: Record<string, Tool>, toolName: string, body: unknown): Envelope {
  try {
    const tool = Object.hasOwn(tools, toolName) ? tools[toolName] : undefined;
    if (!tool) return fail("not_found", "Unknown tool. Call GET /tools for the list of tool names.");

    if (!isPlainObject(body)) return fail("invalid_request", "Request body must be a JSON object with caller_id, role and args.");
    const { caller_id, role } = body;
    if (typeof role !== "string" || !ROLES.includes(role as Role)) {
      return fail("invalid_request", `role must be one of: ${ROLES.join(", ")}.`);
    }
    if (typeof caller_id !== "string" || caller_id.length === 0 || caller_id.length > 64) {
      return fail("invalid_request", "caller_id must be a non-empty string.");
    }

    const caller = identify(db, role as Role, caller_id);

    const rawArgs = body.args ?? {};
    if (!isPlainObject(rawArgs)) return fail("invalid_request", "args must be a JSON object.");
    const args: Record<string, any> = {};
    for (const [k, v] of Object.entries(rawArgs)) if (v !== null) args[k] = v;
    const validate = validatorFor(tool);
    if (!validate(args)) {
      const e = validate.errors![0];
      if (e.keyword === "required" && e.params.missingProperty === "student_id") resolveStudent(db, caller, undefined);
      return fail("invalid_request", describeSchemaError(e, tool));
    }

    const base = { caller, args, db, now: db.now };
    let studentId = "";
    if (tool.subject) {
      studentId = tool.subject(base);
      authorize(db, caller, studentId);
    }

    return { ok: true, data: tool.run({ ...base, studentId }) };
  } catch (err) {
    if (err instanceof ToolError) return fail(err.code, err.message);
    console.error("Unexpected error:", err);
    return fail("invalid_request", "The request could not be processed.");
  }
}
