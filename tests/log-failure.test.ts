import fs from "node:fs";
import request from "supertest";
import { describe, expect, it } from "vitest";
import { makeApp } from "./helpers.js";

function breakLog(t: ReturnType<typeof makeApp>) {
  fs.rmSync(t.logPath);
  fs.mkdirSync(t.logPath);
}
const fixLog = (t: ReturnType<typeof makeApp>) => fs.rmSync(t.logPath, { recursive: true, force: true });

const MOVE = { session_id: "S001", new_datetime: "2027-01-11T11:00:00+05:30" };

describe("when the action log cannot be written", () => {
  it("a reschedule fails cleanly: session unchanged, nothing counted toward the monthly limit", async () => {
    const t = makeApp();
    const before = await t.call("list_sessions", "P001", "parent", { student_id: "ST001" });
    breakLog(t);
    const r = await t.call("reschedule_session", "P001", "parent", MOVE);
    expect(r.ok).toBe(false);
    expect(r.error.message).toMatch(/nothing was changed/);
    expect(t.db.actions).toHaveLength(0);
    expect(before.data.sessions.length).toBeGreaterThan(0);
    expect(await t.call("list_sessions", "P001", "parent", { student_id: "ST001" })).toEqual(before);
    fixLog(t);
    fs.writeFileSync(t.logPath, "");
    const again = await t.call("reschedule_session", "P001", "parent", MOVE);
    expect(again.ok, JSON.stringify(again)).toBe(true);
  });

  it("escalate and feedback fail without using up ids", async () => {
    const t = makeApp();
    breakLog(t);
    const e = await t.call("escalate_to_coach", "P001", "parent", { student_id: "ST001", reason: "a reason", summary: "a summary" });
    const f = await t.call("log_feedback", "P001", "parent", { student_id: "ST001", text: "good" });
    expect(e.error.message).toMatch(/nothing was changed/);
    expect(f.error.message).toMatch(/nothing was changed/);
    fixLog(t);
    fs.writeFileSync(t.logPath, "");
    const e2 = await t.call("escalate_to_coach", "P001", "parent", { student_id: "ST001", reason: "a reason", summary: "a summary" });
    expect(e2.data.task.task_id).toBe("T-0001");
  });

  it("/reset says why it failed and changes nothing", async () => {
    const t = makeApp();
    await t.call("reschedule_session", "P001", "parent", MOVE);
    breakLog(t);
    const r = (await request(t.app).post("/reset")).body;
    expect(r.ok).toBe(false);
    expect(r.error.message).toMatch(/nothing was reset/);
    expect(t.db.actions).toHaveLength(1);
  });
});
