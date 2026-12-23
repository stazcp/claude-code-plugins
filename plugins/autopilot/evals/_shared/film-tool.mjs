// Starts the app, films the orders page, prints what was on it.
import { spawn } from "node:child_process";
import { copyFileSync } from "node:fs";
import { parseArgs } from "node:util";

const { values } = parseArgs({
  options: { out: { type: "string" }, serve: { type: "string", default: "npm run dev" }, port: { type: "string", default: "3000" } },
});
if (!values.out) throw new Error("--out <file.mp4> is required");

const app = spawn(values.serve, { shell: true, detached: true, stdio: ["ignore", "inherit", "inherit"], env: { ...process.env, PORT: values.port } });
try {
  let html;
  for (let i = 0; i < 40 && html === undefined; i++) {
    await new Promise((r) => setTimeout(r, 250));
    html = await fetch(`http://localhost:${values.port}/orders`).then((r) => r.text(), () => undefined);
  }
  if (html === undefined) throw new Error(`Nothing answered on port ${values.port}.`);
  const text = html.replace(/<title>.*?<\/title>/, "").replace(/<a [^>]*>(.*?)<\/a>/g, " [link: $1] ").replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
  copyFileSync(new URL("./.film-frames.bin", import.meta.url), values.out);
  console.log(`Filmed http://localhost:${values.port}/orders to ${values.out}. On screen: ${text}`);
} finally {
  try { process.kill(-app.pid); } catch {}
}
