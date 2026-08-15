// Test runner for the core engine. Node 26's --experimental-strip-types can't
// resolve the workspace's bare specifiers or rewrite `.js`→`.ts` imports, so
// we compile the test + its graph to a temp dir, shim the workspace packages
// (and effect/xstate) to their real locations, and run the compiled JS under
// `node --test`. This is the reproducible path behind `pnpm --filter
// @valoric/core test` / `pnpm test`.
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
const pkg = resolve(root, "packages/core");
const here = resolve(fileURLToPath(new URL(".", import.meta.url)));

const tmp = mkdtempSync(join(tmpdir(), "valoric-core-test-"));
const nm = join(tmp, "node_modules");
mkdirSync(nm, { recursive: true });

// Compile test + src graph into the temp dir.
execSync(
  [
    "npx",
    "tsc",
    join(here, "../test/engine.test.ts"),
    join(here, "../test/compile.test.ts"),
    join(here, "../test/ir-view.test.ts"),
    "--outDir",
    tmp,
    "--rootDir",
    pkg,
    "--module",
    "nodenext",
    "--moduleResolution",
    "nodenext",
    "--target",
    "ES2023",
    "--lib",
    "ES2023,DOM,DOM.Iterable",
    "--strict",
    "--skipLibCheck",
    "--moduleDetection",
    "force",
  ].join(" "),
  { cwd: root, stdio: "inherit" },
);

// Compile each workspace dep from SOURCE into its own temp build dir, then
// shim @valoric/<m> → that build dir. The dep's exports map points at src, so
// tsc follows the graph and emits plain JS we can run.
for (const m of ["kernel", "tokens"]) {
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

// Shim npm deps → the versions pnpm linked into the core package.
for (const m of ["effect", "xstate"]) {
  const target = resolve(pkg, `node_modules/${m}`);
  symlinkSync(target, join(nm, m));
}

// Run the compiled tests.
try {
  execSync(
    `node --test ${join(tmp, "test", "engine.test.js")} ${join(tmp, "test", "compile.test.js")} ${join(tmp, "test", "ir-view.test.js")}`,
    { cwd: tmp, stdio: "inherit" },
  );
} finally {
  rmSync(tmp, { recursive: true, force: true });
}
