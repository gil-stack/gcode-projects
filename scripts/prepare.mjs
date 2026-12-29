import { execFileSync } from "node:child_process";
import { cpSync, mkdirSync, lstatSync, realpathSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const root = realpathSync(fileURLToPath(new URL("../", import.meta.url)));
const work = join(root, "work");
const checkout = join(work, "t3code");
const upstream = "https://github.com/pingdotgg/t3code.git";
const base = "54edf6af83e72fefa86c2977afdd762b9075101c";
mkdirSync(work, { recursive: true });
if (realpathSync(work) !== work) throw Error("Usa un directorio work sin enlaces.");
mkdirSync(checkout);
const git = (...args) => execFileSync("git", args, { cwd: checkout, encoding: "utf8" }).trim();
git(
  "clone",
  "--single-branch",
  "--depth=1",
  "--branch",
  "v0.1.18",
  "-o",
  "upstream",
  upstream,
  ".",
);
if (git("rev-parse", "HEAD") !== base) throw Error("El SHA de origen cambió.");
git("switch", "-c", "gcode/proyectos");
const patch = join(root, "integration.patch");
git("apply", "--check", patch);
git("apply", patch);
cpSync(join(root, "src"), checkout, {
  recursive: true,
  force: false,
  filter: (source, target) => {
    if (
      lstatSync(source).isSymbolicLink() ||
      lstatSync(target, { throwIfNoEntry: false })?.isSymbolicLink()
    ) {
      throw Error("No se admiten enlaces en la superposición.");
    }
    if (!lstatSync(source).isDirectory() && lstatSync(target, { throwIfNoEntry: false })) {
      throw Error("El archivo ya existe en la base.");
    }
    return true;
  },
});
console.log("Copia lista en work/t3code. Revisa git status antes de instalar.");
