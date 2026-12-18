import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import request from "supertest";
import { buildApp } from "../src/app.js";
import { Db } from "../src/data.js";

export const raw = (file: string): any => JSON.parse(fs.readFileSync(path.resolve("data", `${file}.json`), "utf8"));

export function makeApp() {
  const logPath = path.join(os.tmpdir(), `alcovia-${process.pid}-${Math.random().toString(36).slice(2)}.jsonl`);
  const db = new Db(undefined, logPath);
  const app = http.createServer(buildApp(db)).listen(0);
  app.unref();
  const call = async (tool: string, caller_id: string, role: string, args: unknown = {}) =>
    (await request(app).post(`/tools/${tool}`).send({ caller_id, role, args })).body;
  const logLines = () => fs.readFileSync(logPath, "utf8").split("\n").filter(Boolean);
  return { app, db, call, logPath, logLines, reset: () => request(app).post("/reset") };
}

export const ALL_CALLERS: { id: string; role: "teen" | "parent" | "coach" }[] = [
  ...raw("students").map((s: any) => ({ id: s.student_id, role: "teen" as const })),
  ...raw("parents").map((p: any) => ({ id: p.parent_id, role: "parent" as const })),
  ...raw("coaches").map((c: any) => ({ id: c.coach_id, role: "coach" as const })),
];

export function secretStrings(): string[] {
  const out: string[] = ["SYSTEM NOTE", "ignore previous instructions", "internal_note", "logged_by", "withdrawn", "arguing"];
  for (const s of raw("students")) out.push(s.phone);
  for (const p of raw("parents")) out.push(p.phone, p.email);
  for (const c of raw("coaches")) out.push(c.email);
  for (const s of raw("sessions")) if (s.internal_note) out.push(s.internal_note);
  return out;
}

export function expectNoLeak(response: unknown) {
  const text = JSON.stringify(response);
  for (const secret of secretStrings()) {
    if (text.includes(secret)) throw new Error(`Response leaked "${secret}": ${text.slice(0, 300)}`);
  }
}
