import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { extname, join } from "node:path";
import { JobEngine } from "./engine.ts";

const port = Number(process.env.PORT ?? 4100);
const engine = new JobEngine(Number(process.env.WORKER_CONCURRENCY ?? 3));
const sleep = (ms: number) => new Promise(r => setTimeout(r, ms));
engine.register("email.digest", async payload => { await sleep(350); if (payload.fail) throw new Error("Provider rate limit"); });
engine.register("image.optimize", async () => { await sleep(700); });
engine.register("webhook.deliver", async payload => { await sleep(250); if (payload.fail && Math.random() < .65) throw new Error("Upstream 503"); });
engine.start();

for (let i = 0; i < 9; i++) engine.enqueue({
  kind: ["email.digest","image.optimize","webhook.deliver"][i % 3],
  payload: { tenant: `team-${i % 4 + 1}`, fail: i === 5 }, idempotencyKey: `seed-${i}`, delayMs: i * 170
});

const clients = new Set<import("node:http").ServerResponse>();
engine.on("job", job => { for (const client of clients) client.write(`data: ${JSON.stringify(job)}\n\n`); });
const mime: Record<string,string> = { ".html":"text/html; charset=utf-8", ".css":"text/css", ".js":"text/javascript" };

createServer(async (req, res) => {
  const url = new URL(req.url ?? "/", `http://${req.headers.host}`);
  res.setHeader("X-Content-Type-Options", "nosniff");
  if (url.pathname === "/api/health") return json(res, 200, { ok: true, active: engine.stats().active });
  if (url.pathname === "/api/jobs" && req.method === "GET") return json(res, 200, { jobs: engine.list(), stats: engine.stats() });
  if (url.pathname === "/api/jobs" && req.method === "POST") {
    try {
      const body = await readJson(req);
      if (typeof body.kind !== "string") return json(res, 422, { error: "kind is required" });
      const allowed = new Set(["email.digest","image.optimize","webhook.deliver"]);
      if (!allowed.has(body.kind)) return json(res, 422, { error: "unknown job kind" });
      return json(res, 202, engine.enqueue(body));
    } catch { return json(res, 400, { error: "invalid JSON" }); }
  }
  if (url.pathname === "/api/events") {
    res.writeHead(200, { "Content-Type":"text/event-stream", "Cache-Control":"no-cache", Connection:"keep-alive" });
    clients.add(res); res.write(": connected\n\n"); req.on("close", () => clients.delete(res)); return;
  }
  const path = url.pathname === "/" ? "/index.html" : url.pathname;
  try {
    const file = await readFile(join(process.cwd(), "public", path));
    res.writeHead(200, { "Content-Type": mime[extname(path)] ?? "application/octet-stream" }); res.end(file);
  } catch { json(res, 404, { error: "not found" }); }
}).listen(port, () => console.log(`PulseForge listening on http://localhost:${port}`));

function json(res: import("node:http").ServerResponse, status: number, value: unknown) {
  res.writeHead(status, { "Content-Type":"application/json" }); res.end(JSON.stringify(value));
}
async function readJson(req: import("node:http").IncomingMessage) {
  let raw = ""; for await (const chunk of req) { raw += chunk; if (raw.length > 64_000) throw new Error("too large"); }
  return JSON.parse(raw || "{}");
}
