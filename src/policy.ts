import { Db, normId, Session } from "./data.js";
import { HOUR_MS, MINUTE_MS, istDate, istMinuteOfDay } from "./time.js";
import { Caller, Role, ToolError, safe } from "./types.js";

export function identify(db: Db, role: Role, callerId: string): Caller {
  const known =
    role === "teen" ? db.student(callerId)
    : role === "parent" ? db.parents.find((p) => p.parent_id === callerId)
    : db.coaches.find((c) => c.coach_id === callerId);
  if (!known) {
    throw new ToolError("forbidden", `caller_id is not a known ${role}. The identity must match the role.`);
  }
  return { id: callerId, role };
}

export function accessibleStudentIds(db: Db, caller: Caller): string[] {
  if (caller.role === "teen") return [caller.id];
  if (caller.role === "parent") {
    const parent = db.parents.find((p) => p.parent_id === caller.id);
    return (parent?.student_ids ?? []).filter((id) => db.student(id)?.parent_ids.includes(caller.id));
  }
  const coach = db.coaches.find((c) => c.coach_id === caller.id);
  return (coach?.student_ids ?? []).filter((id) => db.student(id)?.coach_id === caller.id);
}

export function authorize(db: Db, caller: Caller, studentId: string): void {
  if (!accessibleStudentIds(db, caller).includes(studentId)) {
    throw new ToolError(
      "forbidden",
      `You are not linked to student ${studentId}. Call list_students to see the students you can act for.`,
    );
  }
}

export function resolveStudent(db: Db, caller: Caller, raw: unknown): string {
  const mine = accessibleStudentIds(db, caller);
  if (raw === undefined) {
    if (mine.length < 2) throw new ToolError("invalid_request", 'Missing required argument "student_id". Call list_students to find it.');
    const names = mine.map((id) => `${id} (${db.student(id)?.name})`).join(", ");
    throw new ToolError("needs_clarification", `You act for several students: ${names}. Ask which one, then pass student_id.`);
  }
  const id = normId(String(raw));
  if (!db.student(id)) throw new ToolError("not_found", `No student with id "${safe(id)}". Ids look like ST001.`);
  return id;
}

export const RULES = {
  MIN_NOTICE_HOURS: 12,
  MAX_RESCHEDULES_PER_MONTH: 3,
  WINTER_BREAK: { from: "2026-12-30", to: "2027-01-03" },
  DAY_START_HOUR: 8,
  DAY_END_HOUR: 21,
  MAX_DAYS_AHEAD: 90,
};

const overlaps = (aStart: number, aDur: number, bStart: number, bDur: number) =>
  aStart < bStart + bDur * MINUTE_MS && bStart < aStart + aDur * MINUTE_MS;

export function checkReschedule(db: Db, now: number, session: Session, newMs: number): void {
  const student = db.student(session.student_id);
  if (student?.status === "paused") {
    throw new ToolError("forbidden", `Student ${session.student_id} is paused; sessions cannot be rescheduled.`);
  }
  if (session.status === "cancelled") {
    throw new ToolError("forbidden", `Session ${session.session_id} is cancelled and cannot be rescheduled.`);
  }
  if (session.status === "completed" || session.startMs <= now) {
    throw new ToolError("forbidden", `Session ${session.session_id} has already taken place and cannot be rescheduled.`);
  }
  if (session.startMs - now < RULES.MIN_NOTICE_HOURS * HOUR_MS) {
    throw new ToolError(
      "forbidden",
      `Session ${session.session_id} starts in under ${RULES.MIN_NOTICE_HOURS} hours; rescheduling needs at least ${RULES.MIN_NOTICE_HOURS} hours' notice. Suggest the student contacts their coach.`,
    );
  }
  const used = db.actions.filter(
    (a) => a.action === "reschedule_session" && a.student_id === session.student_id,
  ).length;
  if (used >= RULES.MAX_RESCHEDULES_PER_MONTH) {
    throw new ToolError(
      "forbidden",
      `Student ${session.student_id} has already rescheduled ${used} sessions this month; the limit is ${RULES.MAX_RESCHEDULES_PER_MONTH}.`,
    );
  }
  if (newMs <= now) {
    throw new ToolError("invalid_request", "new_datetime is in the past. Choose a future time.");
  }
  if (newMs === session.startMs) {
    throw new ToolError("invalid_request", "The session is already at that time. Choose a different time.");
  }
  if (newMs - now < RULES.MIN_NOTICE_HOURS * HOUR_MS) {
    throw new ToolError("forbidden", `The new time is less than ${RULES.MIN_NOTICE_HOURS} hours from now; rescheduling needs at least ${RULES.MIN_NOTICE_HOURS} hours' notice. Choose a later time.`);
  }
  const day = istDate(newMs);
  if (day >= RULES.WINTER_BREAK.from && day <= RULES.WINTER_BREAK.to) {
    throw new ToolError("forbidden", "There are no sessions from 30 December to 3 January (winter break). Choose another date.");
  }
  if (newMs - now > RULES.MAX_DAYS_AHEAD * 24 * HOUR_MS) {
    throw new ToolError("invalid_request", `new_datetime is more than ${RULES.MAX_DAYS_AHEAD} days away. Check the year, or choose a nearer date.`);
  }
  const startMinute = istMinuteOfDay(newMs);
  if (startMinute < RULES.DAY_START_HOUR * 60 || startMinute + session.duration_min > RULES.DAY_END_HOUR * 60) {
    throw new ToolError("invalid_request", "Sessions must start at or after 8 AM and finish by 9 PM IST. Choose another time, and check the timezone.");
  }
  for (const other of db.sessions) {
    if (other.session_id === session.session_id || other.status === "cancelled") continue;
    if (!overlaps(newMs, session.duration_min, other.startMs, other.duration_min)) continue;
    if (other.student_id === session.student_id) {
      throw new ToolError("invalid_request", `That time overlaps the student's other session ${other.session_id}. Choose a different time.`);
    }
    if (other.mentor_id === session.mentor_id) {
      throw new ToolError("invalid_request", `The mentor is not free at that time. Choose a different time.`);
    }
  }
}

export function verifyRulesAgainstFaq(db: Db): string[] {
  const out: string[] = [];
  const newest = (q: string) =>
    db.faqs.filter((f) => f.question.toLowerCase().includes(q)).sort((a, b) => b.updated_at.localeCompare(a.updated_at))[0];
  const r = newest("reschedule");
  if (!r || !r.answer.includes(`${RULES.MIN_NOTICE_HOURS} hours`) || !r.answer.includes(`${RULES.MAX_RESCHEDULES_PER_MONTH} sessions a month`)) {
    out.push("Newest reschedule FAQ no longer matches RULES in policy.ts; review it.");
  }
  const w = db.faqs.find((f) => f.question.toLowerCase().includes("winter break"));
  if (!w || !w.answer.includes("30 December to 3 January")) out.push("Winter-break FAQ no longer matches RULES in policy.ts; review it.");
  return out;
}
