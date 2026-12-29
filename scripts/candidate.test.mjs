import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { mkdtempSync, readFileSync, writeFileSync, rmSync } from "node:fs";
import { fileURLToPath } from "node:url";

test("two independent checkouts produce one reviewable revision and preserve local edits", (t) => {
  const dir = mkdtempSync(join(tmpdir(), "gcode-integration-"));
  t.after(() => rmSync(dir, { force: true, recursive: true }));
  const baseDir = join(dir, "base");
  const git = (cwd, ...args) => execFileSync("git", args, { cwd, encoding: "utf8" }).trim();
  git(dir, "init", "-q", "-b", "main", "base");
  git(baseDir, "config", "user.name", "Pilot");
  git(baseDir, "config", "user.email", "pilot@example.com");
  const commit = (cwd, file, text) => {
    writeFileSync(join(cwd, file), text);
    git(cwd, "add", file);
    git(cwd, "commit", "-qm", "test: fixture");
    return git(cwd, "rev-parse", "HEAD");
  };
  const base = commit(baseDir, "contract", "v1");
  writeFileSync(join(baseDir, "contract"), "local draft");
  const [a, b] = ["api", "web"].map((name) => {
    const path = join(dir, name);
    git(baseDir, "worktree", "add", "-q", "--detach", path, base);
    return path;
  });
  const left = commit(a, "filter", "tenant");
  const right = commit(b, "download", "filtered");
  const run = (...args) =>
    JSON.parse(
      execFileSync(
        process.execPath,
        [fileURLToPath(new URL("./candidate.mjs", import.meta.url)), ...args],
        { cwd: baseDir, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] },
      ),
    );
  const result = run(base, left, right);
  const review = join(dir, "review");
  git(baseDir, "worktree", "add", "-q", "--detach", review, result.sha);
  assert.equal(git(review, "rev-parse", "HEAD^{tree}"), result.tree);
  assert.equal(readFileSync(join(review, "download"), "utf8"), "filtered");
  assert.equal(readFileSync(join(review, "filter"), "utf8"), "tenant");
  assert.equal(readFileSync(join(review, "contract"), "utf8"), "v1");
  const conflict = commit(b, "filter", "other");
  assert.throws(() => run(base, left, conflict), /Conflicto/);
  assert.throws(() => run(right, left, conflict), /base acordada/);
  assert.equal(git(baseDir, "rev-parse", result.ref), result.sha);
  assert.equal(git(baseDir, "rev-parse", "HEAD"), base);
  assert.equal(readFileSync(join(baseDir, "contract"), "utf8"), "local draft");
});
