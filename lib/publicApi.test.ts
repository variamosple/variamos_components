import { describe, expect, it } from "vitest";
import readme from "../README.md?raw";
import * as library from "./main";

/**
 * Names in code in the README that are not exports of the library: fields,
 * events, variables of other projects, HTTP terms.
 */
const NOT_EXPORTS = new Set([
  "Authorization",
  "isReadOnly",
  "isSessionClosed",
  "isAccountChanged",
  "isServerUnreachable",
  "isOffline",
  "isLoadingMore",
  "hasMore",
  "openReportBugModal",
  "VARIAMOS_JWT_EXP_IN_SECONDS",
  "VITE_ADMIN_API_URL",
  "withCredentials",
  "FORBIDDEN",
  "UNAUTHORIZED_ACCESS",
  "LICENSE",
  "GET",
  "PATCH",
  "POST",
]);

/** A component, a hook, a helper or a constant, by the way it is named. */
const API_NAME =
  /^([A-Z][A-Za-z0-9]+|(use|is|has|open|with)[A-Z][A-Za-z0-9]*|[A-Z][A-Z0-9_]{2,})$/;

const FENCE = /```[\s\S]*?```/g;
const IMPORT_OF_PACKAGE =
  /import\s*{([^}]+)}\s*from\s*"@variamosple\/variamos-components"/g;

const namesOfReadme = () => {
  const names = new Set<string>();
  // The imports of the examples, then the names in code of the text
  for (const [, list] of readme.matchAll(IMPORT_OF_PACKAGE)) {
    const imported = (list ?? "").split(",");
    for (const name of imported) names.add(name.trim());
  }
  const text = readme.replace(FENCE, "");
  for (const [, code] of text.matchAll(/`([^`]+)`/g)) {
    const name = /^[A-Za-z_][A-Za-z0-9_]*/.exec(code ?? "")?.[0];
    if (name && API_NAME.test(name) && !NOT_EXPORTS.has(name)) names.add(name);
  }
  return [...names].sort((a, b) => a.localeCompare(b));
};

describe("the public API (CMP-05)", () => {
  it("finds the names of the README", () => {
    expect(namesOfReadme()).toEqual(
      expect.arrayContaining([
        "ConfirmationModal",
        "Header",
        "SessionProvider",
      ]),
    );
  });

  it.each(namesOfReadme())("exports %s, which the README cites", (name) => {
    expect(library).toHaveProperty(name);
  });

  it("exports ConfirmationModal as a component", () => {
    expect(typeof library.ConfirmationModal).toBe("function");
  });
});
