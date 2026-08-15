// Test runner for the geometry package — no workspace deps, pure TS + Node.
// Compiles the geometry source + test to JS, then runs under node --test.

import { execSync } from "node:child_process";
import { mkdtempSync, mkdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const pkg = resolve(fileURLToPath(new URL("..", import.meta.url)));
const tmp = mkdtempSync(join(tmpdir(), "valoric-geometry-test-"));

try {
  execSync(
    [
      "npx", "tsc",
      join(pkg, "src/index.ts"),
      join(pkg, "src/geometry.test.ts"),
      "--outDir", tmp,
      "--rootDir", join(pkg, "src"),
      "--module", "nodenext",
      "--moduleResolution", "nodenext",
      "--target", "ES2023",
      "--lib", "ES2023,DOM,DOM.Iterable",
      "--strict",
      "--skipLibCheck",
      "--moduleDetection", "force",
      "--declaration",
    ].join(" "),
    { cwd: pkg, stdio: "inherit" },
  );

  execSync(
    `node --test ${join(tmp, "geometry.test.js")}`,
    { cwd: tmp, stdio: "inherit" },
  );
} finally {
  rmSync(tmp, { recursive: true, force: true });
}
