import express from "express";
import { Db } from "./data.js";
import { Envelope, runTool } from "./pipeline.js";
import { verifyRulesAgainstFaq } from "./policy.js";
import { TOOL_LIST, TOOLS } from "./tools/index.js";

export function buildApp(db: Db = new Db()) {
  for (const w of [...db.warnings, ...verifyRulesAgainstFaq(db)]) console.warn(`[data] ${w}`);

  const app = express();
  app.disable("x-powered-by");
  app.use(express.raw({ type: () => true, limit: "100kb" }));

  app.get("/tools", (_req, res) => {
    res.json({
      tools: TOOL_LIST.map((t) => ({ name: t.name, description: t.description, input_schema: t.inputSchema })),
    });
  });

  app.post("/reset", (_req, res) => {
    try {
      db.reset();
      res.json({ ok: true, data: { reset: true } });
    } catch (err) {
      console.error("Reset failed:", (err as Error).message);
      res.json({
        ok: false,
        error: { code: "invalid_request", message: "The action log could not be cleared (is actions_log.jsonl open in another program?), so nothing was reset." },
      });
    }
  });

  app.post("/tools/:name", (req, res) => {
    let body: unknown;
    const raw = Buffer.isBuffer(req.body) ? req.body.toString("utf8") : "";
    try {
      body = raw === "" ? undefined : JSON.parse(raw);
    } catch {
      const bad: Envelope = { ok: false, error: { code: "invalid_request", message: "Request body is not valid JSON." } };
      res.json(bad);
      return;
    }
    res.json(runTool(db, TOOLS, req.params.name as string, body));
  });

  app.use((_req, res) => {
    res.status(404).json({ ok: false, error: { code: "not_found", message: "No such endpoint. Use GET /tools, POST /tools/<name> or POST /reset." } });
  });
  app.use((err: any, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
    if (err?.type === "entity.too.large") {
      res.status(413).json({ ok: false, error: { code: "invalid_request", message: "Request body is too large." } });
    } else if (err?.status >= 400 && err?.status < 500) {
      res.status(400).json({ ok: false, error: { code: "invalid_request", message: "The request could not be read." } });
    } else {
      console.error("Unexpected error:", err);
      res.status(500).json({ ok: false, error: { code: "invalid_request", message: "The request could not be processed." } });
    }
  });
  return app;
}
