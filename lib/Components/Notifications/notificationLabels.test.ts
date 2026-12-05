import { describe, expect, it } from "vitest";
import { bellLabelOf } from "./NotificationBell";
import {
  EMPTY_TRASH_QUESTION,
  emptyTrashQuestionOf,
} from "./NotificationDrawer";

describe("bellLabelOf (CMP-11)", () => {
  it("says the unread count that the badge shows", () => {
    expect(bellLabelOf(0)).toBe("Notifications");
    expect(bellLabelOf(3)).toBe("Notifications, 3 unread");
    // The badge shows "99+", the name the real count
    expect(bellLabelOf(140)).toBe("Notifications, 140 unread");
  });
});

describe("emptyTrashQuestionOf (CMP-03)", () => {
  it("says how many notifications are deleted", () => {
    expect(emptyTrashQuestionOf(1)).toBe(
      "Delete the notification in the trash for good? This cannot be undone.",
    );
    expect(emptyTrashQuestionOf(23)).toBe(
      "Delete the 23 notifications in the trash for good? This cannot be undone.",
    );
  });

  it("asks as before when the service gives no count", () => {
    expect(emptyTrashQuestionOf(null)).toBe(EMPTY_TRASH_QUESTION);
  });
});
