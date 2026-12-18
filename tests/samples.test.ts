import { beforeEach, describe, expect, it } from "vitest";
import { makeApp, raw } from "./helpers.js";

const samples = raw("sample_calls");

describe("sample_calls.json", () => {
  const t = makeApp();
  beforeEach(async () => { await t.reset(); });

  for (const s of samples) {
    it(`${s.tool} matches the sample response`, async () => {
      const { caller_id, role, args } = s.request;
      const got = await t.call(s.tool, caller_id, role, args);
      const want = JSON.parse(JSON.stringify(s.response));

      if (s.tool === "escalate_to_coach") {
        expect(got.data.task.task_id).toMatch(/\S+/);
        delete got.data.task.task_id; delete want.data.task.task_id;
      }
      if (s.tool === "log_feedback") {
        expect(got.data.feedback.feedback_id).toMatch(/\S+/);
        delete got.data.feedback.feedback_id; delete want.data.feedback.feedback_id;
      }
      if (s.tool === "search_faqs") {
        expect(got.ok).toBe(true);
        expect(got.data.results[0]).toEqual(want.data.results[0]);
        return;
      }
      expect(got).toEqual(want);
    });
  }
});
