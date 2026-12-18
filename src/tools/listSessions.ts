import { resolveStudent } from "../policy.js";
import { Tool } from "../types.js";
import { sessionView } from "./views.js";

export const listSessions: Tool = {
  name: "list_sessions",
  description:
    "Lists a student's mentor sessions, earliest first. status 'upcoming' = scheduled sessions that have not started yet; " +
    "'past' = sessions whose start time has passed; omit status for all sessions, including cancelled ones. " +
    "Use it for 'when is the next session?' and to find the session_id needed by reschedule_session. " +
    "Each session has session_id, mentor_name, start (IST), duration_min, status and 'summary' " +
    "(a note written for the family, or null). Get student_id from list_students if you do not know it. " +
    "forbidden = the caller is not linked to that student; not_found = no student has that id; " +
    "needs_clarification = student_id is missing and the caller has several students, so ask which one.",
  inputSchema: {
    type: "object",
    properties: {
      student_id: { type: "string", minLength: 1, maxLength: 20, description: "The student's id, e.g. 'ST001'." },
      status: { type: "string", enum: ["upcoming", "past"], description: "Optional. Omit for all sessions." },
    },
    required: ["student_id"],
    additionalProperties: false,
  },
  subject: ({ db, caller, args }) => resolveStudent(db, caller, args.student_id),
  run: ({ db, now, studentId, args }) => {
    const sessions = db.sessions
      .filter((s) => s.student_id === studentId)
      .filter((s) => {
        if (args.status === "upcoming") return s.status === "scheduled" && s.startMs >= now;
        if (args.status === "past") return s.startMs < now;
        return true;
      })
      .sort((a, b) => a.startMs - b.startMs || a.session_id.localeCompare(b.session_id))
      .map((s) => sessionView(s, now));
    return { sessions };
  },
};
