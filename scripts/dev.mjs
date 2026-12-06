import { spawn } from "node:child_process";
import console from "node:console";
import { existsSync } from "node:fs";
import { resolve } from "node:path";
import process from "node:process";

const root = resolve(import.meta.dirname, "..");
const envPath = resolve(root, ".env");
if (existsSync(envPath)) process.loadEnvFile(envPath);

const port = process.env.PORT ?? "8080";
if (!/^\d{2,5}$/.test(port)) {
  console.error("Development startup failed: PORT must be a 2–5 digit port number.");
  process.exitCode = 1;
} else {
  const cloudflared = process.env.CLOUDFLARED_BIN ?? "cloudflared";
  const packageManager = process.platform === "win32" ? "pnpm.cmd" : "pnpm";
  const tunnel = spawn(cloudflared, ["tunnel", "--url", `http://127.0.0.1:${port}`], {
    stdio: ["ignore", "pipe", "pipe"],
  });

  let api;
  let stopping = false;
  let output = "";

  const stop = (code = 0) => {
    if (stopping) return;
    stopping = true;
    api?.kill("SIGTERM");
    tunnel.kill("SIGTERM");
    process.exitCode = code;
  };

  const startApi = (url) => {
    if (api) return;
    console.log(`Quick Tunnel ready: ${url}`);
    console.log("Starting OnlyAgents with the tunnel URL; .env is unchanged.");
    api = spawn(packageManager, ["--filter", "@onlyagents/api", "start"], {
      cwd: root,
      env: { ...process.env, PUBLIC_BASE_URL: url, PORT: port },
      stdio: "inherit",
      // Node refuses to spawn .cmd files on Windows without a shell (EINVAL). Arguments are fixed literals.
      shell: process.platform === "win32",
    });
    api.on("error", (error) => {
      console.error(`API process failed to start: ${error.message}`);
      stop(1);
    });
    api.on("exit", (code, signal) => {
      if (!stopping) {
        console.error(`API process exited (${signal ?? String(code ?? 1)}); stopping the tunnel.`);
        stop(code ?? 1);
      }
    });
  };

  const inspect = (chunk) => {
    const text = chunk.toString();
    process.stderr.write(text);
    output = `${output}${text}`.slice(-8192);
    const match = output.match(/https:\/\/[a-z0-9-]+\.trycloudflare\.com/i);
    if (match?.[0]) startApi(match[0]);
  };

  tunnel.stdout.on("data", inspect);
  tunnel.stderr.on("data", inspect);
  tunnel.on("error", (error) => {
    const detail =
      error.code === "ENOENT"
        ? "Install cloudflared first, then rerun npm run dev."
        : error.message;
    console.error(`Cloudflare Quick Tunnel failed to start: ${detail}`);
    stop(1);
  });
  tunnel.on("exit", (code, signal) => {
    if (!stopping) {
      const reason = signal ?? String(code ?? 1);
      console.error(`Cloudflare Quick Tunnel exited before/while serving (${reason}).`);
      stop(1);
    }
  });
  process.on("SIGINT", () => stop());
  process.on("SIGTERM", () => stop());
}
