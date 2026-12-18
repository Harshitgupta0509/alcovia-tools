import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { normaliseDate, parseStored } from "./time.js";
import { ToolError } from "./types.js";

export interface Student {
  student_id: string;
  name: string;
  grade: number;
  coach_id: string;
  parent_ids: string[];
  status: string;
}
export interface Parent { parent_id: string; student_ids: string[] }
export interface Coach { coach_id: string; student_ids: string[] }
export interface Milestone { milestone_id: string; title: string; status: string; due_date: string }
export interface Goal { goal_id: string; title: string; milestones: Milestone[] }
export interface Roadmap { student_id: string; updated_at: string; goals: Goal[] }
export interface Session {
  session_id: string;
  student_id: string;
  mentor_id: string;
  mentor_name: string;
  type: string;
  startMs: number;
  duration_min: number;
  status: string;
  summary_for_family: string;
}
export interface ProgressLog { log_id: string; student_id: string; date: string; text: string }
export interface Faq {
  faq_id: string;
  question: string;
  answer: string;
  updated_at: string;
  audience: string;
}
export interface ActionEntry { ts: string; action: string; caller_id: string; role: string; student_id: string; [k: string]: unknown }

export const normId = (s: string): string => s.trim().toUpperCase();

const HERE = path.dirname(fileURLToPath(import.meta.url));

export class Db {
  students: Student[] = [];
  parents: Parent[] = [];
  coaches: Coach[] = [];
  roadmaps: Roadmap[] = [];
  sessions: Session[] = [];
  logs: ProgressLog[] = [];
  faqs: Faq[] = [];
  now = 0;
  nowIso = "";
  warnings: string[] = [];
  actions: ActionEntry[] = [];

  constructor(
    private dataDir = path.resolve(HERE, "../data"),
    private logPath = process.env.ACTIONS_LOG ?? path.resolve(process.cwd(), "actions_log.jsonl"),
  ) {
    this.reset();
  }

  reset(): void {
    fs.writeFileSync(this.logPath, "");
    this.warnings = [];
    this.actions = [];
    this.load();
  }

  private read<T>(file: string): T {
    return JSON.parse(fs.readFileSync(path.join(this.dataDir, file), "utf8")) as T;
  }

  private load(): void {
    const meta = this.read<{ now: string }>("meta.json");
    this.nowIso = meta.now;
    this.now = parseStored(meta.now);

    this.students = this.read<any[]>("students.json").map((s) => ({
      student_id: normId(s.student_id),
      name: String(s.name).trim().replace(/\s+/g, " "),
      grade: s.grade,
      coach_id: s.coach_id,
      parent_ids: s.parent_ids,
      status: s.status,
    }));
    this.parents = this.read<any[]>("parents.json").map((p) => ({
      parent_id: p.parent_id,
      student_ids: p.student_ids.map(normId),
    }));
    this.coaches = this.read<any[]>("coaches.json").map((c) => ({
      coach_id: c.coach_id,
      student_ids: c.student_ids.map(normId),
    }));

    this.roadmaps = this.read<any[]>("roadmaps.json").map((r) => ({
      student_id: normId(r.student_id),
      updated_at: r.updated_at,
      goals: r.goals.map((g: any) => ({
        goal_id: g.goal_id,
        title: g.title,
        milestones: g.milestones.map((m: any) => ({
          milestone_id: m.milestone_id,
          title: m.title,
          status: m.status,
          due_date: m.due_date,
        })),
      })),
    }));

    const seen = new Map<string, string>();
    this.sessions = [];
    for (const s of this.read<any[]>("sessions.json")) {
      const fingerprint = JSON.stringify(s);
      if (seen.has(s.session_id)) {
        this.warnings.push(
          seen.get(s.session_id) === fingerprint
            ? `Session ${s.session_id} appears twice with identical content; kept one.`
            : `Session ${s.session_id} appears twice with DIFFERENT content; kept the first.`,
        );
        continue;
      }
      seen.set(s.session_id, fingerprint);
      this.sessions.push({
        session_id: s.session_id,
        student_id: normId(s.student_id),
        mentor_id: s.mentor_id,
        mentor_name: s.mentor_name,
        type: s.type,
        startMs: parseStored(s.start),
        duration_min: s.duration_min,
        status: s.status,
        summary_for_family: s.summary_for_family ?? "",
      });
    }

    this.logs = [];
    for (const l of this.read<any[]>("progress_logs.json")) {
      const date = normaliseDate(String(l.date));
      if (!date) {
        this.warnings.push(`Progress log ${l.log_id} has an unreadable date (${l.date}); skipped.`);
        continue;
      }
      if (date !== l.date) this.warnings.push(`Progress log ${l.log_id}: date "${l.date}" read as ${date}.`);
      if (l.student_id !== normId(l.student_id)) this.warnings.push(`Progress log ${l.log_id}: student_id "${l.student_id}" normalised.`);
      this.logs.push({ log_id: l.log_id, student_id: normId(l.student_id), date, text: l.text });
    }

    this.faqs = this.read<any[]>("faqs.json").map((f) => ({
      faq_id: f.faq_id,
      question: f.question,
      answer: f.answer,
      updated_at: f.updated_at,
      audience: f.audience,
    }));
  }

  student(id: string): Student | undefined {
    return this.students.find((s) => s.student_id === id);
  }
  session(id: string): Session | undefined {
    return this.sessions.find((s) => s.session_id === id);
  }

  nextTaskId(): string {
    const n = this.actions.filter((a) => a.action === "escalate_to_coach").length + 1;
    return `T-${String(n).padStart(4, "0")}`;
  }
  nextFeedbackId(): string {
    const n = this.actions.filter((a) => a.action === "log_feedback").length + 1;
    return `FB-${String(n).padStart(4, "0")}`;
  }

  logAction(entry: Omit<ActionEntry, "ts">): void {
    const full = { ts: this.nowIso, ...entry } as ActionEntry;
    try {
      fs.appendFileSync(this.logPath, JSON.stringify(full) + "\n");
    } catch (err) {
      console.error("Could not write the action log:", (err as Error).message);
      throw new ToolError("invalid_request", "The action could not be recorded, so nothing was changed. Try again shortly.");
    }
    this.actions.push(full);
  }
}
