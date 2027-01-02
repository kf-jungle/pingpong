// 빌드 호스트의 Python과 분리해 Windows x64 런타임과 잠금 파일의 휠만 준비한다.
const { execFileSync } = require("node:child_process");
const {
  mkdirSync,
  mkdtempSync,
  renameSync,
  existsSync,
  rmSync,
} = require("node:fs");

process.chdir(__dirname);
mkdirSync("build", { recursive: true });
const run = (...args) => execFileSync("uv", args, { stdio: "inherit" });
run(
  "python",
  "install",
  "cpython-3.12.16-windows-x86_64-none",
  "--install-dir",
  "build/windows-python",
  "--no-bin",
  "--no-registry",
);
run(
  "export",
  "--locked",
  "--no-dev",
  "--group",
  "lab",
  "--no-emit-project",
  "-o",
  "build/windows-requirements.txt",
  "--quiet",
);
const stage = mkdtempSync("build/portable-");
run(
  "pip",
  "install",
  "--python-platform",
  "x86_64-pc-windows-msvc",
  "--python-version",
  "3.12",
  "--target",
  stage,
  "--only-binary",
  ":all:",
  "--require-hashes",
  "-r",
  "build/windows-requirements.txt",
);
const previous = stage + "-previous";
if (existsSync("build/windows-libs"))
  renameSync("build/windows-libs", previous);
renameSync(stage, "build/windows-libs");
if (existsSync(previous)) rmSync(previous, { recursive: true });
run("run", "--no-project", "python", "build_fast.py", "win");
