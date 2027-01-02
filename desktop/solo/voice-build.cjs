const { execFileSync } = require("node:child_process");
const { mkdirSync } = require("node:fs");
if (process.platform === "darwin") {
  process.chdir(__dirname);
  mkdirSync("build", { recursive: true });
  execFileSync(
    "xcrun",
    ["swiftc", "-O", "game-speech.swift", "-o", "build/game-speech"],
    { stdio: "inherit" },
  );
}
process.chdir(__dirname);
execFileSync(
  "uv",
  [
    "run",
    "--no-project",
    "python",
    "build_fast.py",
    process.platform === "win32" ? "win" : "mac",
  ],
  { stdio: "inherit" },
);
