import { resolveStudent } from "../policy.js";
import { Tool, ToolError, isBlank } from "../types.js";

export const logFeedback: Tool = {
  name: "log_feedback",
  description:
    "ACTION: records feedback or a complaint about the programme from the user, about a student (e.g. 'the workshop was too " +
    "fast'). It is only stored for the team to read; it does not notify the coach (use escalate_to_coach when someone must act). " +
    "Pass the user's own words in 'text'. Get student_id from list_students if you do not know it. " +
    "Returns the feedback_id. forbidden = caller not linked to that student; invalid_request = text empty or too long. " +
    "not_found = no student has that id. needs_clarification = student_id is missing and the caller has several students, so ask which one.",
  inputSchema: {
    type: "object",
    properties: {
      student_id: { type: "string", minLength: 1, maxLength: 20, description: "The student the feedback is about, e.g. 'ST010'." },
      text: { type: "string", minLength: 1, maxLength: 2000, description: "The feedback, in the user's own words." },
    },
    required: ["student_id", "text"],
    additionalProperties: false,
  },
  subject: ({ db, caller, args }) => resolveStudent(db, caller, args.student_id),
  run: ({ db, caller, args, studentId }) => {
    const text = String(args.text).trim();
    if (isBlank(text)) throw new ToolError("invalid_request", "text must not be blank.");
    const feedbackId = db.nextFeedbackId();
    db.logAction({
      action: "log_feedback",
      caller_id: caller.id,
      role: caller.role,
      student_id: studentId,
      feedback_id: feedbackId,
      text,
    });
    return { feedback: { feedback_id: feedbackId, student_id: studentId } };
  },
};
