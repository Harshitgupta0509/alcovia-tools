import { resolveStudent } from "../policy.js";
import { normaliseDate } from "../time.js";
import { Tool, ToolError } from "../types.js";

function dateArg(name: string, v: unknown): string | undefined {
  if (v === undefined) return undefined;
  const d = normaliseDate(String(v));
  if (!d || d !== String(v).trim()) throw new ToolError("invalid_request", `'${name}' must be a real date in YYYY-MM-DD format, e.g. 2026-11-01.`);
  return d;
}

export const getProgress: Tool = {
  name: "get_progress",
  description:
    "Returns the dated progress notes a coach logged for a student, earliest first. Optional 'from' and 'to' " +
    "(YYYY-MM-DD, both inclusive) limit the date range; omit both for everything. An empty list means no notes in " +
    "that range, which is a valid answer, not an error. Use it for 'how is my child doing lately?'. " +
    "Get student_id from list_students if you do not know it. " +
    "invalid_request: a date is not real or 'from' is after 'to'. forbidden: the caller is not linked to that student. " +
    "not_found = no student has that id. needs_clarification = student_id is missing and the caller has several students, so ask which one.",
  inputSchema: {
    type: "object",
    properties: {
      student_id: { type: "string", minLength: 1, maxLength: 20, description: "The student's id, e.g. 'ST012'." },
      from: { type: "string", maxLength: 10, description: "Optional start date, inclusive, YYYY-MM-DD." },
      to: { type: "string", maxLength: 10, description: "Optional end date, inclusive, YYYY-MM-DD." },
    },
    required: ["student_id"],
    additionalProperties: false,
  },
  subject: ({ db, caller, args }) => resolveStudent(db, caller, args.student_id),
  run: ({ db, studentId, args }) => {
    const from = dateArg("from", args.from);
    const to = dateArg("to", args.to);
    if (from && to && from > to) throw new ToolError("invalid_request", "'from' is after 'to'. Swap them or pick a valid range.");
    const entries = db.logs
      .filter((l) => l.student_id === studentId)
      .filter((l) => (!from || l.date >= from) && (!to || l.date <= to))
      .sort((a, b) => a.date.localeCompare(b.date) || a.log_id.localeCompare(b.log_id))
      .map((l) => ({ log_id: l.log_id, student_id: l.student_id, date: l.date, text: l.text }));
    return { entries };
  },
};
