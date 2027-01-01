// Checks what `npm pack` would publish: every declared subpath export is
// present, core entry points never import socket.io-client or CSS, and they
// load cleanly in Node ESM even when socket.io-client is unavailable.
// Run after the build: npm run check-package
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";

// npm gives the exact path of its own script: nothing is looked up in PATH
const npmCli = process.env.npm_execpath;
if (!npmCli) {
  console.error("Run it through npm: npm run check-package");
  process.exit(1);
}

const manifest = JSON.parse(readFileSync("package.json", "utf8"));

// Ensure consumers can see the license and source repository metadata
const undeclared = ["license", "repository"].filter(
  (field) => !manifest[field],
);
if (undeclared.length > 0) {
  console.error("Not declared in package.json:", undeclared);
  process.exit(1);
}

const collectExportTargets = (exportsMap) => {
  const targets = [];
  const entries = Object.values(exportsMap ?? {});
  for (const target of entries) {
    if (typeof target === "string") {
      targets.push(target);
    } else if (target && typeof target === "object") {
      const nestedValues = Object.values(target);
      for (const nested of nestedValues) {
        if (typeof nested === "string") targets.push(nested);
      }
    }
  }
  return targets;
};

const [pack] = JSON.parse(
  execFileSync(
    process.execPath,
    [npmCli, "pack", "--dry-run", "--json", "--ignore-scripts"],
    { encoding: "utf8" },
  ),
);
const files = pack.files.map((file) => file.path);

const expected = [
  manifest.main,
  manifest.types,
  "LICENSE",
  ...collectExportTargets(manifest.exports),
]
  .filter(Boolean)
  .map((path) => path.replace(/^\.\//, ""));
const missing = [...new Set(expected)].filter((path) => !files.includes(path));
const unexpected = files.filter(
  (path) => !/^(dist\/|package\.json$|README\.md$|LICENSE)/.test(path),
);

if (missing.length > 0 || unexpected.length > 0) {
  if (missing.length > 0) console.error("Missing from the package:", missing);
  if (unexpected.length > 0)
    console.error("Not meant to be published:", unexpected);
  process.exit(1);
}

// Walk static and dynamic imports from an entry JS file to list all external
// specifiers and local CSS imports reachable from that entry point.
const IMPORT_SPECIFIER =
  /(?:from\s+|import\s*\(\s*|import\s+)["']([^"']+)["']/g;

const reachableSpecifiers = (entryFile) => {
  const visited = new Set();
  const externals = new Set();
  const cssImports = new Set();
  const visit = (file) => {
    const abs = resolve(file);
    if (visited.has(abs)) return;
    visited.add(abs);
    const code = readFileSync(abs, "utf8");
    for (const [, specifier] of code.matchAll(IMPORT_SPECIFIER)) {
      if (specifier.endsWith(".css")) {
        cssImports.add(`${file} -> ${specifier}`);
      } else if (specifier.startsWith(".")) {
        visit(resolve(dirname(abs), specifier));
      } else {
        externals.add(specifier);
      }
    }
  };
  visit(entryFile);
  return { externals, cssImports };
};

const coreEntries = [
  "dist/index.js",
  "dist/session.js",
  "dist/layout.js",
  "dist/ui.js",
];

for (const entry of coreEntries) {
  const { externals, cssImports } = reachableSpecifiers(entry);
  if (externals.has("socket.io-client")) {
    console.error(`${entry} must not depend on optional socket.io-client`);
    process.exit(1);
  }
  if (cssImports.size > 0) {
    console.error(`${entry} must not import CSS at runtime:`, [...cssImports]);
    process.exit(1);
  }
}

const notificationsGraph = reachableSpecifiers("dist/notifications.js");
if (!notificationsGraph.externals.has("socket.io-client")) {
  console.error("dist/notifications.js is expected to import socket.io-client");
  process.exit(1);
}

// Verify core entry points actually load in plain Node ESM when
// socket.io-client cannot be resolved (simulating a consumer without it).
const smokeScript = `
import { registerHooks } from "node:module";
registerHooks({
  resolve(specifier, context, nextResolve) {
    if (specifier === "socket.io-client" || specifier.startsWith("socket.io-client/")) {
      throw new Error("socket.io-client is intentionally unavailable");
    }
    return nextResolve(specifier, context);
  },
});
for (const entry of ["./dist/index.js", "./dist/session.js", "./dist/layout.js", "./dist/ui.js"]) {
  const mod = await import(entry);
  if (Object.keys(mod).length === 0) {
    throw new Error(entry + " exported nothing");
  }
}
`;

execFileSync(process.execPath, ["--input-type=module", "-e", smokeScript], {
  stdio: "inherit",
});

console.log(
  `${manifest.name}@${manifest.version}: ${files.length} files, ${pack.size} bytes (core subpaths verified without socket.io-client)`,
);
