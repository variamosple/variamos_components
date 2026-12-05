import { describe, expect, it } from "vitest";
import { notificationTextOf, renderTemplateText } from "./notificationText";

const item = (templateKey: string, variables: Record<string, unknown>) => ({
  id: "n-1",
  templateKey,
  variables,
  metadata: {},
  isRead: false,
  createdAt: "2026-11-14T10:00:00.000Z",
});

describe("renderTemplateText", () => {
  it("replaces every occurrence of each variable", () => {
    expect(renderTemplateText("{{a}} and {{a}}, {{b}}", { a: 1, b: "x" })).toBe(
      "1 and 1, x",
    );
  });

  it("replaces in one pass: a value that holds a placeholder stays as it is", () => {
    expect(
      renderTemplateText("Hello {{body}} / {{title}}", {
        title: "{{body}}",
        body: "X",
      }),
    ).toBe("Hello X / {{body}}");
  });

  it("shows nothing for a missing variable, an object or a list", () => {
    expect(
      renderTemplateText("[{{missing}}][{{object}}][{{list}}][{{no}}]", {
        object: { a: 1 },
        list: [1, 2],
        no: false,
      }),
    ).toBe("[][][][false]");
  });

  it("leaves a name that is not a word as it is", () => {
    expect(renderTemplateText("{{a.b}}", { "a.b": "ok" })).toBe("{{a.b}}");
  });

  it("does not read the variables of the object prototype", () => {
    expect(renderTemplateText("[{{toString}}]", {})).toBe("[]");
  });
});

describe("notificationTextOf", () => {
  it("fills a known template", () => {
    expect(
      notificationTextOf(item("project_created", { projectName: "Demo" })),
    ).toEqual({
      title: "Project Created",
      body: "The project 'Demo' has been created successfully.",
    });
  });

  it("shows an announcement as written by the administrator", () => {
    expect(
      notificationTextOf(
        item("admin_alert", { title: "Maintenance", body: "At 10:00" }),
      ),
    ).toEqual({ title: "Maintenance", body: "At 10:00" });
  });

  it("shows an unknown template without its technical key", () => {
    expect(notificationTextOf(item("other", {}))).toEqual({
      title: "New notification",
      body: "",
    });
  });

  it("shows the title and body that an unknown template gives", () => {
    expect(
      notificationTextOf(
        item("added_later", { title: "Backup done", body: "At 02:00" }),
      ),
    ).toEqual({ title: "Backup done", body: "At 02:00" });
  });
});
