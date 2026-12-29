import { execFileSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { pathToFileURL } from "node:url";

const git = (...args) =>
  execFileSync("git", args, {
    encoding: "utf8",
    stdio: ["ignore", "pipe", "pipe"],
    timeout: 30000,
  }).trim();

// Only the integrator calls this, in a synthetic repository. Never checks out a branch.
export function candidate(base, left, right) {
  const revisions = [base, left, right];
  if (revisions.some((id) => !/^[0-9a-f]{40}$/.test(id)) || new Set(revisions).size !== 3) {
    throw Error("Se requieren tres SHA completos distintos.");
  }
  for (const revision of revisions) {
    if (git("cat-file", "-t", revision) !== "commit") throw Error("Se requiere un commit.");
  }
  if (git("merge-base", "--all", left, right) !== base) {
    throw Error("Los escritores no comparten la base acordada.");
  }
  const paths = (head) =>
    git("diff", "--name-only", "--no-renames", "-z", base, head).split("\0").filter(Boolean);
  const first = new Set(paths(left));
  const second = paths(right);
  if (!first.size || !second.length) throw Error("Falta un cambio de un escritor.");
  if (second.some((path) => first.has(path)))
    throw Error("Conflicto de alcance. Requiere revisión.");
  const tree = git("merge-tree", "--write-tree", left, right);
  if (!/^[0-9a-f]{40}$/.test(tree)) throw Error("Integración sin resolver.");
  const sha = git(
    "commit-tree",
    tree,
    "-p",
    left,
    "-p",
    right,
    "-m",
    "test: GCode review candidate",
  );
  const ref = "refs/heads/gcode/candidate/" + randomUUID();
  git("update-ref", ref, sha, "0".repeat(40));
  return { base, left, right, tree, sha, ref, paths: [...first, ...second] };
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  console.log(JSON.stringify(candidate(...process.argv.slice(2)), null, 2));
}
