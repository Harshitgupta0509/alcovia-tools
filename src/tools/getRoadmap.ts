import { resolveStudent } from "../policy.js";
import { Tool, ToolError } from "../types.js";

export const getRoadmap: Tool = {
  name: "get_roadmap",
  description:
    "Returns a student's roadmap: their goals, and for each goal its milestones with status " +
    "(done, in_progress or not_started) and due date. Use it for questions like 'what is left on the roadmap?'. " +
    "Statuses are reported exactly as stored; a milestone may be in_progress even though its due date has passed. " +
    "'updated_at' is when the roadmap was last edited: if it is old, also call get_progress, because a newer coach note may " +
    "contradict a milestone's status; if so, tell the user both rather than picking one. " +
    "Get student_id from list_students if you do not know it. " +
    "not_found = no student has that id, or the student has no roadmap yet (the message says which); do not guess its contents. " +
    "needs_clarification = student_id is missing and the caller has several students, so ask which one. " +
    "forbidden means the caller is not linked to that student.",
  inputSchema: {
    type: "object",
    properties: {
      student_id: { type: "string", minLength: 1, maxLength: 20, description: "The student's id, e.g. 'ST001'." },
    },
    required: ["student_id"],
    additionalProperties: false,
  },
  subject: ({ db, caller, args }) => resolveStudent(db, caller, args.student_id),
  run: ({ db, studentId }) => {
    const r = db.roadmaps.find((x) => x.student_id === studentId);
    if (!r) throw new ToolError("not_found", `${studentId} has no roadmap yet. Do not guess its contents; suggest asking their coach.`);
    return r;
  },
};
