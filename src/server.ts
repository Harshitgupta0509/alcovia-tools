import http from "node:http";
import { buildApp } from "./app.js";

const port = Number(process.env.PORT ?? 3000);
const server = http.createServer();

server.on("error", (err: NodeJS.ErrnoException) => {
  console.error(
    err.code === "EADDRINUSE"
      ? `Port ${port} is already in use (is another copy running?). Stop it, or start this one with PORT=<another port>.`
      : `Could not start the server: ${err.message}`,
  );
  process.exit(1);
});

server.listen(port, () => {
  try {
    server.on("request", buildApp());
  } catch (err) {
    console.error(`Could not start: ${(err as Error).message}. Is actions_log.jsonl open in another program?`);
    process.exit(1);
  }
  console.log(`Alcovia tool layer listening on http://localhost:${port}  (GET /tools, POST /tools/<name>, POST /reset)`);
});
