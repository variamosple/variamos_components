import type { NotificationItem } from "../../Context/notificationApi";

// Client-side template catalog matching backend template keys for fallbacks
const CLIENT_TEMPLATES: Record<string, { title: string; body: string }> = {
  review_assigned: {
    title: "Language Review Assigned",
    body: "You have been assigned to review the translation for {{languageName}}.",
  },
  project_created: {
    title: "Project Created",
    body: "The project '{{projectName}}' has been created successfully.",
  },
  test_template: {
    title: "Notification Test",
    body: "Hello {{name}}, this is a real-time notification test.",
  },
  admin_alert: {
    title: "{{title}}",
    body: "{{body}}",
  },
};

/** {{name}}: a word of letters, digits and underscores. */
const VARIABLE = /\{\{(\w+)\}\}/g;

/** A value as text: a string, a number or a boolean; nothing otherwise. */
const textOf = (value: unknown): string => {
  if (typeof value === "string") return value;
  if (typeof value === "number" || typeof value === "boolean") {
    return String(value);
  }
  return "";
};

/**
 * Fills the {{name}} of a template with the variables, in one pass: a value
 * that holds a {{name}} itself is shown as it is (CMP-14). A missing
 * variable, an object or a list gives an empty text, never "{{name}}" or
 * "[object Object]".
 */
export function renderTemplateText(
  template: string,
  variables: Record<string, unknown>,
): string {
  // Own variables only: "{{toString}}" reads nothing of the prototype
  return template.replace(VARIABLE, (_, name: string) =>
    textOf(Object.getOwnPropertyDescriptor(variables, name)?.value),
  );
}

/** Shown for a template this version does not know. */
export const UNKNOWN_TEMPLATE_TITLE = "New notification";

/**
 * The title and body shown for a notification. A template unknown to this
 * version (added in the service since) shows the title and body given in
 * its variables, if any, and never its technical key (CMP-14).
 */
export function notificationTextOf(item: NotificationItem) {
  const template = CLIENT_TEMPLATES[item.templateKey];
  if (!template) {
    return {
      title: textOf(item.variables.title) || UNKNOWN_TEMPLATE_TITLE,
      body: textOf(item.variables.body),
    };
  }
  return {
    title: renderTemplateText(template.title, item.variables),
    body: renderTemplateText(template.body, item.variables),
  };
}
