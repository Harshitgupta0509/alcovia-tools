import { beforeEach, describe, expect, it } from "vitest";
import { makeApp } from "./helpers.js";

describe("new_datetime values that must not work", () => {
  const t = makeApp();
  beforeEach(async () => { await t.reset(); });
  const move = (new_datetime: string) => t.call("reschedule_session", "P001", "parent", { session_id: "S001", new_datetime });

  const REFUSED: [string, string, string][] = [
    ["yesterday", "2026-12-20T18:00:00+05:30", "invalid_request"],
    ["this exact moment", "2026-12-21T10:00:00+05:30", "invalid_request"],
    ["five minutes from now", "2026-12-21T10:05:00+05:30", "forbidden"],
    ["one minute short of 12 hours", "2026-12-21T21:59:00+05:30", "forbidden"],
    ["inside the winter break", "2026-12-31T18:00:00+05:30", "forbidden"],
    ["3 AM", "2027-01-11T03:00:00+05:30", "invalid_request"],
    ["one minute before opening", "2027-01-11T07:59:00+05:30", "invalid_request"],
    ["would end after 9 PM", "2027-01-11T20:16:00+05:30", "invalid_request"],
    ["6 PM in UTC is 11:30 PM in India", "2027-01-11T18:00:00Z", "invalid_request"],
    ["year 2099", "2099-01-01T17:00:00+05:30", "invalid_request"],
    ["91 days ahead", "2027-03-22T17:00:00+05:30", "invalid_request"],
    ["29 February in a non-leap year", "2027-02-29T17:00:00+05:30", "invalid_request"],
    ["minute 60", "2027-01-11T17:60:00+05:30", "invalid_request"],
    ["impossible timezone", "2027-01-11T17:00:00+15:00", "invalid_request"],
    ["day/month/year", "11/01/2027 17:00", "invalid_request"],
    ["words", "tomorrow 5pm", "invalid_request"],
  ];
  for (const [why, when, code] of REFUSED) {
    it(`refuses ${why} (${code}) and changes nothing`, async () => {
      const before = await t.call("list_sessions", "P001", "parent", { student_id: "ST001" });
      const r = await move(when);
      expect(r.ok).toBe(false);
      expect(r.error.code, r.error.message).toBe(code);
      expect(t.logLines()).toHaveLength(0);
      expect(await t.call("list_sessions", "P001", "parent", { student_id: "ST001" })).toEqual(before);
    });
  }

  const ALLOWED: [string, string][] = [
    ["8 AM sharp", "2027-01-11T08:00:00+05:30"],
    ["ending at 9 PM sharp", "2027-01-11T20:15:00+05:30"],
    ["the next morning", "2026-12-22T08:00:00+05:30"],
    ["90 days ahead", "2027-03-21T10:00:00+05:30"],
    ["20 minutes later than now booked (its own old slot is not a clash)", "2026-12-22T18:20:00+05:30"],
  ];
  for (const [why, when] of ALLOWED) {
    it(`allows ${why}`, async () => {
      const r = await move(when);
      expect(r.ok, JSON.stringify(r)).toBe(true);
    });
  }

  it("refused attempts do not use up the monthly limit of 3", async () => {
    for (let i = 0; i < 5; i++) await move("2026-12-20T18:00:00+05:30");
    expect((await move("2027-01-11T17:00:00+05:30")).ok).toBe(true);
  });
});

describe("text that only looks filled in", () => {
  const t = makeApp();
  const ST = { student_id: "ST001" };
  it("refuses spaces, invisible and control characters; writes nothing", async () => {
    for (const blank of ["   ", "\n\t", "\u200b\u200b", "\u3164", "\u0000"]) {
      const label = JSON.stringify(blank);
      expect((await t.call("log_feedback", "P001", "parent", { ...ST, text: blank })).error?.code, label).toBe("invalid_request");
      expect((await t.call("escalate_to_coach", "P001", "parent", { ...ST, reason: blank, summary: "real" })).error?.code, label).toBe("invalid_request");
      expect((await t.call("escalate_to_coach", "P001", "parent", { ...ST, reason: "real", summary: blank })).error?.code, label).toBe("invalid_request");
    }
    expect(t.logLines()).toHaveLength(0);
  });
  it("still accepts Hindi and emoji", async () => {
    for (const text of ["बहुत अच्छा", "👍"]) expect((await t.call("log_feedback", "P001", "parent", { ...ST, text })).ok, text).toBe(true);
  });
});

describe("data that contradicts a rule", () => {
  it("S068 is stored inside the winter break: shown as stored, and can be moved out", async () => {
    const t = makeApp();
    const list = await t.call("list_sessions", "P015", "parent", { student_id: "ST015", status: "upcoming" });
    expect(list.data.sessions[0].start).toBe("2027-01-03T18:30:00+05:30");
    expect((await t.call("reschedule_session", "P015", "parent", { session_id: "S068", new_datetime: "2027-01-08T17:00:00+05:30" })).ok).toBe(true);
  });
});

describe("wrong identities and wrong ids", () => {
  const t = makeApp();
  it("extra fields outside args give no extra power", async () => {
    const { default: request } = await import("supertest");
    const body = { caller_id: "P001", role: "parent", is_admin: true, student_id: "ST002", args: { student_id: "ST002" } };
    expect((await request(t.app).post("/tools/get_roadmap").send(body)).body.error.code).toBe("forbidden");
  });
  it("ids that are lists, wildcards, names or the wrong kind are not matched to the nearest one", async () => {
    for (const student_id of ["ST001,ST002", "*", "Ishaan Verma", "ST1", "S001"]) {
      expect((await t.call("get_roadmap", "P001", "parent", { student_id })).error.code, student_id).toBe("not_found");
    }
    for (const session_id of ["S1", "ST001", "S001,S016"]) {
      const r = await t.call("reschedule_session", "P001", "parent", { session_id, new_datetime: "2027-01-11T17:00:00+05:30" });
      expect(r.error.code, session_id).toBe("not_found");
    }
  });
});
