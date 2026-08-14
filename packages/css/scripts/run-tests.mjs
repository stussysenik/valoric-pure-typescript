// Test runner for the CSS engine. Same rationale as the core harness: Node 26
// can't resolve workspace specifiers under --experimental-strip-types, so we
// compile the test graph to a temp dir, shim the workspace packages + unocss
// deps to their real locations, and run the compiled JS under `node --test`.
//
// Workspace deps (@valoric/*) are compiled from SOURCE (their exports map
// points at ./src) into the temp dir — never symlinked from dist, so `pnpm
// test` works from a clean tree with no prebuild.

import { execSync } from "node:child_process";
import { mkdtempSync, mkdirSync, symlinkSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(fileURLToPath(new URL("../../..", import.meta.url)));
const pkg = resolve(root, "packages/css");
const here = resolve(fileURLToPath(new URL(".", import.meta.url)));

const tmp = mkdtempSync(join(tmpdir(), "valoric-css-test-"));
const nm = join(tmp, "node_modules");
mkdirSync(nm, { recursive: true });

// Compile test + src graph into the temp dir.
execSync(
  [
    "npx", "tsc", join(here, "../test/css-engine.test.ts"),
    "--outDir", tmp, "--rootDir", pkg,
    "--module", "nodenext", "--moduleResolution", "nodenext",
    "--target", "ES2023", "--lib", "ES2023,DOM,DOM.Iterable",
    "--strict", "--skipLibCheck", "--moduleDetection", "force",
  ].join(" "),
  { cwd: root, stdio: "inherit" },
);

// Compile each workspace dep from SOURCE into its own temp build dir, then
// shim @valoric/<m> → that build dir. The dep's exports map points at src, so
// tsc follows the graph and emits plain JS we can run.
for (const m of ["tokens"]) {
  const depPkg = resolve(root, `packages/${m}`);
  const buildDir = join(tmp, "build", m);
  mkdirSync(buildDir, { recursive: true });
  execSync(
    [
      "npx", "tsc", join(depPkg, "src/index.ts"),
      "--outDir", buildDir, "--rootDir", join(depPkg, "src"),
      "--module", "nodenext", "--moduleResolution", "nodenext",
      "--target", "ES2023", "--lib", "ES2023,DOM,DOM.Iterable",
      "--strict", "--skipLibCheck", "--moduleDetection", "force",
      "--declaration",
    ].join(" "),
    { cwd: root, stdio: "inherit" },
  );
  const dir = join(nm, "@valoric", m);
  mkdirSync(dir, { recursive: true });
  symlinkSync(buildDir, join(dir, "dist"));
  execSync(
    `printf '%s' '${JSON.stringify({ name: `@valoric/${m}`, version: "0.1.0", type: "module", exports: { ".": { types: "./dist/index.d.ts", default: "./dist/index.js" } } })}' > ${join(dir, "package.json")}`,
  );
}

// Shim unocss deps → the versions pnpm linked into the css package. pnpm makes
// @unocss/core and @unocss/preset-mini symlinks inside the @unocss dir, so we
// link the whole @unocss dir and the unocss package in one shot.
symlinkSync(resolve(pkg, "node_modules/unocss"), join(nm, "unocss"));
symlinkSync(resolve(pkg, "node_modules/@unocss"), join(nm, "@unocss"));

try {
  execSync(`node --test ${join(tmp, "test", "css-engine.test.js")}`, {
    cwd: tmp,
    stdio: "inherit",
  });
} finally {
  rmSync(tmp, { recursive: true, force: true });
}
