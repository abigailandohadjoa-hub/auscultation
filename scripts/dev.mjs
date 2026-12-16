import { spawn } from "node:child_process";

const children = [
  "@heartbeat/clinician",
  "@heartbeat/organization",
  "@heartbeat/platform",
].map(
  (name) =>
    spawn("npm", ["run", "dev", "--workspace", name], { stdio: "inherit" }),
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
