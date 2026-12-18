import { resolveStudent } from "../policy.js";
import { Tool, ToolError, isBlank } from "../types.js";

export const escalateToCoach: Tool = {
  name: "escalate_to_coach",
  description:
    "ACTION: creates a task for the student's coach when something needs a human: a complaint, a request the assistant cannot " +
    "do (e.g. change mentor, a session needed within 12 hours, a worry about the student). Nothing is sent to anyone; the task is " +
    "recorded for the coach. Call it only when the user wants this raised, or when you cannot help. 'reason' is a short label " +
    "(e.g. 'mentor_change'); 'summary' is a clear description of the situation for the coach, written so the coach need not ask " +
    "again. Get student_id from list_students if you do not know it. Returns the new task with its coach_id. " +
    "forbidden = caller not linked to that student; invalid_request = reason or summary empty or too long. " +
    "not_found = no student has that id. needs_clarification = student_id is missing and the caller has several students, so ask which one.",
  inputSchema: {
    type: "object",
    properties: {
      student_id: { type: "string", minLength: 1, maxLength: 20, description: "The student this is about, e.g. 'ST009'." },
      reason: { type: "string", minLength: 1, maxLength: 100, description: "Short label, e.g. 'mentor_change' or 'complaint'." },
      summary: { type: "string", minLength: 1, maxLength: 2000, description: "What happened and what is being asked, in plain words." },
    },
    required: ["student_id", "reason", "summary"],
    additionalProperties: false,
  },
  subject: ({ db, caller, args }) => resolveStudent(db, caller, args.student_id),
  run: ({ db, caller, args, studentId }) => {
    const reason = String(args.reason).trim();
    const summary = String(args.summary).trim();
    if (isBlank(reason)) throw new ToolError("invalid_request", "reason must not be blank.");
    if (isBlank(summary)) throw new ToolError("invalid_request", "summary must not be blank.");
    const coachId = db.student(studentId)!.coach_id;
    const taskId = db.nextTaskId();
    db.logAction({
      action: "escalate_to_coach",
      caller_id: caller.id,
      role: caller.role,
      student_id: studentId,
      task_id: taskId,
      coach_id: coachId,
      reason,
      summary,
    });
    return { task: { task_id: taskId, student_id: studentId, coach_id: coachId, reason } };
  },
};
