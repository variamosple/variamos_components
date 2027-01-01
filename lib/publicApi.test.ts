import { describe, expect, it } from "vitest";
import readme from "../README.md?raw";
import * as rootEntry from "./index";
import * as layoutEntry from "./layout";
import * as notificationsEntry from "./notifications";
import * as sessionEntry from "./session";
import * as uiEntry from "./ui";

const SUBPATH_ENTRIES = {
  "@variamosple/variamos-components/session": sessionEntry,
  "@variamosple/variamos-components/layout": layoutEntry,
  "@variamosple/variamos-components/ui": uiEntry,
  "@variamosple/variamos-components/notifications": notificationsEntry,
} as const;

type SubpathName = keyof typeof SUBPATH_ENTRIES;

/**
 * Extracts documented runtime exports from each `### \`@variamosple/...\``
 * bullet list inside the "## Public API" section of README.md.
 * Bullets starting with "Types only:" are type-level declarations and skipped.
 */
const documentedExportsBySubpath = (): Record<SubpathName, string[]> => {
  const apiStart = readme.indexOf("## Public API");
  if (apiStart === -1) {
    throw new Error("README.md is missing a '## Public API' section");
  }
  const rest = readme.slice(apiStart + "## Public API".length);
  const nextSection = rest.search(/\n## /);
  const apiSection = nextSection === -1 ? rest : rest.slice(0, nextSection);

  const result = {} as Record<SubpathName, string[]>;
  const sectionPattern =
    /### `(@variamosple\/variamos-components\/[a-z]+)`([\s\S]*?)(?=\n### |\n## |$)/g;

  for (const [, subpath, body] of apiSection.matchAll(sectionPattern)) {
    if (!(subpath in SUBPATH_ENTRIES)) continue;
    const names: string[] = [];
    for (const line of body.split("\n")) {
      const match = /^- `([A-Za-z_][A-Za-z0-9_]*)`/.exec(line.trim());
      if (match?.[1]) names.push(match[1]);
    }
    result[subpath as SubpathName] = names.sort((a, b) => a.localeCompare(b));
  }
  return result;
};

const sortedKeys = (mod: Record<string, unknown>) =>
  Object.keys(mod).sort((a, b) => a.localeCompare(b));

describe("the public API contract", () => {
  const documented = documentedExportsBySubpath();

  it.each(Object.keys(SUBPATH_ENTRIES) as SubpathName[])(
    "matches documented runtime exports bidirectionally for %s",
    (subpath) => {
      const actual = sortedKeys(SUBPATH_ENTRIES[subpath]);
      expect(actual).toEqual(documented[subpath]);
    },
  );

  it("re-exports session, layout, and ui from the root entry without notifications", () => {
    const expectedRoot = [
      ...sortedKeys(sessionEntry),
      ...sortedKeys(layoutEntry),
      ...sortedKeys(uiEntry),
    ].sort((a, b) => a.localeCompare(b));

    expect(sortedKeys(rootEntry)).toEqual(expectedRoot);

    for (const notificationExport of sortedKeys(notificationsEntry)) {
      expect(rootEntry).not.toHaveProperty(notificationExport);
    }
  });

  it("does not leak removed internal helpers or legacy symbols", () => {
    const removed = [
      "useQuery",
      "useHasNotifications",
      "usePageVisibility",
      "AnalyticsContext",
      "MENU_RETRY_DELAYS_MS",
      "SESSION_TEXTS",
      "SERVER_UNREACHABLE_FIRST_LOAD",
      "SERVER_UNREACHABLE_SIGNED_IN",
      "DIALOG_ERROR_TEXTS",
      "dialogErrorReport",
      "EMPTY_TRASH_QUESTION",
      "emptyTrashQuestionOf",
      "LIVE_UPDATES_PAUSED",
      "LOAD_FAILED",
      "TRASH_RETENTION_NOTE",
      "bellLabelOf",
      "confirmationModalDefaultProps",
      "filterOfPage",
      "mapToWebTarget",
      "pageLanguage",
    ];
    for (const symbol of removed) {
      expect(rootEntry).not.toHaveProperty(symbol);
      expect(notificationsEntry).not.toHaveProperty(symbol);
    }
  });

  it("exports ConfirmationModal as a component", () => {
    expect(typeof rootEntry.ConfirmationModal).toBe("function");
    expect(typeof uiEntry.ConfirmationModal).toBe("function");
  });
});
