import { normId } from "../data.js";
import { checkReschedule, RULES } from "../policy.js";
import { parseInstant, toIST } from "../time.js";
import { Tool, ToolError, safe } from "../types.js";
import { sessionView } from "./views.js";

export const rescheduleSession: Tool = {
  name: "reschedule_session",
  description:
    "ACTION: moves one scheduled mentor session to a new time. Only call it when the user has clearly asked to move a " +
    "specific session at a specific new time. Get session_id from list_sessions first. new_datetime must be ISO 8601 WITH a " +
    `timezone, e.g. '2026-12-28T17:30:00+05:30'. Rules: at least ${RULES.MIN_NOTICE_HOURS} hours' notice, so both the session's ` +
    `current start and the new time must be at least that far away; at most ${RULES.MAX_RESCHEDULES_PER_MONTH} reschedules per student per month; the new time must be in the future, ` +
    `within ${RULES.MAX_DAYS_AHEAD} days, outside the winter break (30 Dec to 3 Jan), between 8 AM and 9 PM IST, and free for both the student and the mentor. ` +
    "Cancelled, completed or past " +
    "sessions cannot be moved. Errors: forbidden = caller not linked to the student, or a programme rule forbids it " +
    "(the message says which; tell the user why and suggest contacting their coach); invalid_request = the requested time " +
    "is unsuitable, so offer another; needs_clarification = new_datetime had no timezone, so ask the user; " +
    "not_found = no such session. On success returns the updated session.",
  inputSchema: {
    type: "object",
    properties: {
      session_id: { type: "string", minLength: 1, maxLength: 20, description: "The session to move, e.g. 'S005'." },
      new_datetime: { type: "string", minLength: 1, maxLength: 40, description: "New start, ISO 8601 with timezone, e.g. '2026-12-28T17:30:00+05:30'." },
    },
    required: ["session_id", "new_datetime"],
    additionalProperties: false,
  },
  subject: ({ db, args }) => {
    const s = db.session(normId(args.session_id));
    if (!s) throw new ToolError("not_found", `No session with id "${safe(normId(args.session_id))}". Use list_sessions to find the right session_id.`);
    return s.student_id;
  },
  run: ({ db, now, caller, args, studentId }) => {
    const session = db.session(normId(args.session_id))!;
    const parsed = parseInstant(args.new_datetime);
    if (parsed.kind === "invalid") {
      throw new ToolError("invalid_request", "new_datetime is not a valid date-time. Use ISO 8601, e.g. 2026-12-28T17:30:00+05:30.");
    }
    if (parsed.kind === "no_timezone") {
      throw new ToolError("needs_clarification", "new_datetime has no timezone. Ask the user for the timezone (usually IST, +05:30) and pass it, e.g. 2026-12-28T17:30:00+05:30.");
    }
    checkReschedule(db, now, session, parsed.ms);

    const from = toIST(session.startMs);
    db.logAction({
      action: "reschedule_session",
      caller_id: caller.id,
      role: caller.role,
      student_id: studentId,
      session_id: session.session_id,
      from,
      to: toIST(parsed.ms),
    });
    session.startMs = parsed.ms;
    return { session: sessionView(session, now) };
  },
};
