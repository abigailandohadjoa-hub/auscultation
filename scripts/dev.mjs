import { spawn } from "node:child_process";

const children = [
  "@heartbeat/clinician",
  "@heartbeat/organization",
  "@heartbeat/platform",
].map(
  (name) =>
    // Windows starts npm through npm.cmd, which needs a shell; a shell takes one
    // command string (passing an argument list there is deprecated).
    process.platform === "win32"
      ? spawn(`npm run dev --workspace ${name}`, {
          stdio: "inherit",
          shell: true,
        })
      : spawn("npm", ["run", "dev", "--workspace", name], { stdio: "inherit" }),
);
function stop(signal) {
  for (const child of children) child.kill(signal);
}
process.on("SIGINT", () => stop("SIGINT"));
process.on("SIGTERM", () => stop("SIGTERM"));
for (const child of children)
  child.on("exit", (code) => {
    if (code) {
      stop("SIGTERM");
      process.exitCode = code;
    }
  });
