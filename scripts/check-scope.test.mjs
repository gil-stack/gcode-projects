import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { mkdtempSync, writeFileSync, rmSync } from "node:fs";
import { fileURLToPath } from "node:url";

test("scope checks staged edits, new files and forbidden additions, ignoring inherited lines", (t) => {
  const cwd = mkdtempSync(join(tmpdir(), "scope-"));
  t.after(() => rmSync(cwd, { force: true, recursive: true }));
  const opts = { cwd, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] };
  const git = (...args) => execFileSync("git", args, opts).trim();
  git("init", "-q", "-b", "main");
  const save = (name, body) => writeFileSync(join(cwd, name), body);
  const original = "const legacy: any = 1;\n";
  save("owned.ts", original);
  git("add", "owned.ts");
  git("-c", "user.name=Pilot", "-c", "user.email=pilot@example.com", "commit", "-qm", "base");
  const base = git("rev-parse", "HEAD");
  const check = (...allowed) =>
    execFileSync(
      process.execPath,
      [fileURLToPath(new URL("./check-scope.mjs", import.meta.url)), base, "owned.ts", ...allowed],
      opts,
    );
  save("owned.ts", original + "export const x = 1;\n");
  git("add", "owned.ts");
  assert.match(check(), /válido/);
  save("other.ts", "export const y = 1;");
  assert.throws(() => check(), /Fuera de alcance/);
  assert.match(check("other.ts"), /válido/);
  save("other.ts", "// @ts-ignore");
  assert.throws(() => check("other.ts"), /supresión/);
  git("add", "other.ts");
  assert.throws(() => check("other.ts"), /supresión/);
});
