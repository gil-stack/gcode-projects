import { execFileSync } from "node:child_process";
import { lstatSync, readFileSync } from "node:fs";

const [base, ...allowed] = process.argv.slice(2);
if (!/^[0-9a-f]{40}$/.test(base ?? "") || !allowed.length) {
  throw Error("Uso: node scripts/check-scope.mjs SHA archivo [archivo...]");
}
function paths(...args) {
  return execFileSync("git", [...args, "-z"], { encoding: "utf8" })
    .split("\0")
    .filter(Boolean);
}
process.chdir(
  execFileSync("git", ["rev-parse", "--show-toplevel"], { encoding: "utf8" }).trimEnd(),
);
const added = new Set(paths("ls-files", "--others", "--exclude-standard"));
const files = new Set([...paths("diff", "--no-renames", "--name-only", base), ...added]);
const errors = [];
for (const file of files) {
  if (
    !allowed.includes(file) ||
    /(^|\/)(\.env.*|\.t3|.*\.(sqlite|pem|key|log))($|\/)/i.test(file)
  ) {
    errors.push("Fuera de alcance: " + file);
    continue;
  }
  if (!lstatSync(file, { throwIfNoEntry: false })?.isFile()) {
    errors.push("Requiere revisión manual: " + file);
    continue;
  }
  if (/\.[cm]?[jt]sx?$/.test(file)) {
    const code = added.has(file)
      ? readFileSync(file, "utf8")
      : execFileSync(
          "git",
          [
            "--literal-pathspecs",
            "diff",
            "--no-ext-diff",
            "--no-textconv",
            "--no-color",
            "--no-renames",
            "-U0",
            base,
            "--",
            file,
          ],
          { encoding: "utf8" },
        )
          .split("\n")
          .filter((line) => line.startsWith("+") && !line.startsWith("+++ "))
          .map((line) => line.slice(1))
          .join("\n");
    if (
      /@ts-(ignore|nocheck|expect-error)|(?:eslint|oxlint)-disable|\bas\s+any\b|:\s*any\b|\b(?:test|it|describe)\.(?:only|skip)\b|waitForTimeout\(/.test(
        code,
      )
    ) {
      errors.push("Revisar supresión, tipo o prueba: " + file);
    }
  }
}
for (const err of errors) console.error(err);
if (errors.length) process.exitCode = 1;
else console.log("Alcance válido para " + files.size + " archivos.");
