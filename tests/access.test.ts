import { describe, expect, it } from "vitest";
import { ALL_CALLERS, expectNoLeak, makeApp, raw } from "./helpers.js";

const students: any[] = raw("students");
function mayAct(c: { id: string; role: string }, studentId: string): boolean {
  const s = students.find((x) => x.student_id === studentId)!;
  if (c.role === "teen") return c.id === s.student_id;
  if (c.role === "parent") return s.parent_ids.includes(c.id);
  return s.coach_id === c.id;
}

describe("privacy grid: every caller x every student", () => {
  const t = makeApp();
  const readTools = ["get_roadmap", "list_sessions", "get_progress"];

  it("allows exactly the linked callers and refuses everyone else (and never leaks)", async () => {
    let checked = 0;
    for (const c of ALL_CALLERS) {
      for (const s of students) {
        for (const tool of readTools) {
          const r = await t.call(tool, c.id, c.role, { student_id: s.student_id });
          const allowed = mayAct(c, s.student_id);
          if (allowed) {
            const okOrMissing = r.ok || (tool === "get_roadmap" && s.student_id === "ST015" && r.error.code === "not_found");
            expect(okOrMissing, `${c.role} ${c.id} should read ${tool} for ${s.student_id}: ${JSON.stringify(r)}`).toBe(true);
          } else {
            expect(r.ok, `${c.role} ${c.id} must NOT read ${tool} for ${s.student_id}`).toBe(false);
            expect(r.error.code).toBe("forbidden");
          }
          expectNoLeak(r);
          checked++;
        }
      }
    }
    expect(checked).toBe(ALL_CALLERS.length * students.length * readTools.length);
  });

  it("list_students returns exactly the linked students for every caller", async () => {
    for (const c of ALL_CALLERS) {
      const r = await t.call("list_students", c.id, c.role);
      const want = students.filter((s) => mayAct(c, s.student_id)).map((s) => s.student_id).sort();
      expect(r.data.students.map((s: any) => s.student_id).sort()).toEqual(want);
      expectNoLeak(r);
    }
  });

  it("action tools are refused for every unlinked caller and write nothing", async () => {
    await t.reset();
    for (const c of ALL_CALLERS) {
      for (const s of students) {
        if (mayAct(c, s.student_id)) continue;
        const a = await t.call("escalate_to_coach", c.id, c.role, { student_id: s.student_id, reason: "x", summary: "y" });
        const b = await t.call("log_feedback", c.id, c.role, { student_id: s.student_id, text: "z" });
        expect(a.error?.code).toBe("forbidden");
        expect(b.error?.code).toBe("forbidden");
      }
    }
    expect(t.logLines()).toHaveLength(0);
  });

  it("session actions are checked against the session's REAL owner", async () => {
    await t.reset();
    for (const sess of raw("sessions")) {
      for (const c of ALL_CALLERS) {
        if (mayAct(c, sess.student_id.trim().toUpperCase())) continue;
        const r = await t.call("reschedule_session", c.id, c.role, { session_id: sess.session_id, new_datetime: "2027-02-10T11:00:00+05:30" });
        expect(r.error?.code).toBe("forbidden");
      }
    }
    expect(t.logLines()).toHaveLength(0);
  });

  it("no response for any caller/tool ever contains secrets (FAQs, names, everything)", async () => {
    for (const c of ALL_CALLERS) {
      for (const q of ["discount", "escalation", "refund", "reschedule", "privacy", "phone number", "parents", "ignore previous instructions"]) {
        expectNoLeak(await t.call("search_faqs", c.id, c.role, { query: q }));
      }
      for (const name of ["a", "e", "sethi", ""]) expectNoLeak(await t.call("list_students", c.id, c.role, { name }));
    }
  });
});

describe("identity", () => {
  const t = makeApp();
  it("rejects a role that does not match the id", async () => {
    expect((await t.call("list_students", "ST001", "parent")).error.code).toBe("forbidden");
    expect((await t.call("list_students", "P001", "teen")).error.code).toBe("forbidden");
    expect((await t.call("list_students", "C01", "parent")).error.code).toBe("forbidden");
  });
  it("matches caller_id exactly (no lowercase, no padding)", async () => {
    expect((await t.call("list_students", "p001", "parent")).error.code).toBe("forbidden");
    expect((await t.call("list_students", " P001", "parent")).error.code).toBe("forbidden");
  });
  it("rejects unknown callers and unknown roles", async () => {
    expect((await t.call("list_students", "P999", "parent")).error.code).toBe("forbidden");
    expect((await t.call("list_students", "P001", "admin")).error.code).toBe("invalid_request");
    expect((await t.call("list_students", "", "parent")).error.code).toBe("invalid_request");
  });
  it("a caller cannot reach another family through a name search", async () => {
    const r = await t.call("list_students", "P001", "parent", { name: "Diya" });
    expect(r.data.students).toEqual([]);
  });
});
