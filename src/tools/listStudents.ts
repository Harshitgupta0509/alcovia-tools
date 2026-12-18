import { accessibleStudentIds } from "../policy.js";
import { Tool } from "../types.js";

const fold = (s: string) => s.toLowerCase().replace(/\s+/g, " ").trim();

export const listStudents: Tool = {
  name: "list_students",
  description:
    "Lists the students the caller can act for: a teen sees only themselves, a parent sees their own children, " +
    "a coach sees their assigned students. Call this first when you do not know a student_id, or to find a student " +
    "by name. The optional 'name' matches any part of the name, ignoring case. An empty list means nobody " +
    "matched; it is not an error. Never returns students the caller is not linked to.",
  inputSchema: {
    type: "object",
    properties: {
      name: { type: "string", maxLength: 100, description: "Optional. Part of the student's name, e.g. 'aarav'. Case-insensitive." },
    },
    additionalProperties: false,
  },
  run: ({ db, caller, args }) => {
    const wanted = args.name === undefined ? "" : fold(args.name);
    const students = accessibleStudentIds(db, caller)
      .map((id) => db.student(id)!)
      .filter((s) => wanted === "" || fold(s.name).includes(wanted))
      .sort((a, b) => a.student_id.localeCompare(b.student_id))
      .map((s) => ({ student_id: s.student_id, name: s.name, grade: s.grade, coach_id: s.coach_id, status: s.status }));
    return { students };
  },
};
