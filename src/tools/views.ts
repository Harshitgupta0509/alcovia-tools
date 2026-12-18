import { Session } from "../data.js";
import { toIST } from "../time.js";

export function sessionView(s: Session, now: number) {
  const status = s.status === "scheduled" && s.startMs < now ? "completed" : s.status;
  return {
    session_id: s.session_id,
    student_id: s.student_id,
    type: s.type,
    mentor_name: s.mentor_name,
    start: toIST(s.startMs),
    duration_min: s.duration_min,
    status,
    summary: s.summary_for_family.trim() === "" ? null : s.summary_for_family,
  };
}
