import { describe, expect, it } from "vitest";
import type { NotificationItem } from "./notificationApi";
import {
  hasMoreIn,
  INITIAL_NOTIFICATION_LIST,
  type NotificationListAction,
  type NotificationListState,
  notificationListReducer,
} from "./notificationList";

const itemOf = (id: string, isRead = false): NotificationItem => ({
  id,
  templateKey: "project_created",
  variables: {},
  metadata: {},
  isRead,
  createdAt: "2026-12-05T10:00:00.000Z",
});

const pageOf = (from: number, to: number, isRead = false) =>
  Array.from({ length: to - from + 1 }, (_, index) =>
    itemOf(`n-${from + index}`, isRead),
  );

const stateAfter = (
  actions: NotificationListAction[],
  state: NotificationListState = INITIAL_NOTIFICATION_LIST,
) => actions.reduce(notificationListReducer, state);

const counted = (unread: number, inbox: number, trash: number) =>
  ({ type: "counted", counts: { unread, inbox, trash } }) as const;

const ids = (items: NotificationItem[]) => items.map((item) => item.id);

describe("notificationListReducer", () => {
  it("replaces the list with a first page and adds a next one", () => {
    const state = stateAfter([
      {
        type: "loaded",
        folder: "inbox",
        page: 1,
        limit: 2,
        items: pageOf(1, 2),
      },
      {
        type: "loaded",
        folder: "inbox",
        page: 2,
        limit: 2,
        items: pageOf(3, 3),
      },
    ]);

    expect(ids(state.lists.inbox.items)).toEqual(["n-1", "n-2", "n-3"]);
    expect(state.lists.inbox.page).toBe(2);

    const reloaded = stateAfter(
      [
        {
          type: "loaded",
          folder: "inbox",
          page: 1,
          limit: 2,
          items: pageOf(1, 2),
        },
      ],
      state,
    );
    expect(ids(reloaded.lists.inbox.items)).toEqual(["n-1", "n-2"]);
  });

  it("leaves out of a next page what is already shown", () => {
    // A notification arrived meanwhile: the pages moved by one
    const state = stateAfter([
      {
        type: "loaded",
        folder: "inbox",
        page: 1,
        limit: 2,
        items: pageOf(1, 2),
      },
      {
        type: "loaded",
        folder: "inbox",
        page: 2,
        limit: 2,
        items: pageOf(2, 3),
      },
    ]);

    expect(ids(state.lists.inbox.items)).toEqual(["n-1", "n-2", "n-3"]);
  });

  it("keeps the inbox and the trash apart", () => {
    const state = stateAfter([
      { type: "show", folder: "trash" },
      {
        type: "loaded",
        folder: "trash",
        page: 1,
        limit: 10,
        items: [itemOf("t-1", true)],
      },
      // An inbox answer that comes once the trash is shown
      {
        type: "loaded",
        folder: "inbox",
        page: 1,
        limit: 10,
        items: pageOf(1, 2),
      },
    ]);

    expect(state.folder).toBe("trash");
    expect(ids(state.lists.trash.items)).toEqual(["t-1"]);
    expect(ids(state.lists.inbox.items)).toEqual(["n-1", "n-2"]);
  });

  describe("hasMoreIn", () => {
    it("says more after a full page, until the count of the service is reached", () => {
      const full = stateAfter([
        {
          type: "loaded",
          folder: "inbox",
          page: 1,
          limit: 2,
          items: pageOf(1, 2),
        },
      ]);
      expect(hasMoreIn(full, "inbox")).toBe(true);
      expect(hasMoreIn(stateAfter([counted(0, 2, 0)], full), "inbox")).toBe(
        false,
      );
      expect(hasMoreIn(stateAfter([counted(0, 3, 0)], full), "inbox")).toBe(
        true,
      );
    });

    it("says no more after a page that is not full", () => {
      const state = stateAfter([
        {
          type: "loaded",
          folder: "inbox",
          page: 1,
          limit: 2,
          items: pageOf(1, 1),
        },
      ]);
      expect(hasMoreIn(state, "inbox")).toBe(false);
    });
  });

  it("counts the unread of the first page while the service gives no count", () => {
    const page = [...pageOf(1, 3), itemOf("r-1", true)];
    const state = stateAfter([
      { type: "loaded", folder: "inbox", page: 1, limit: 10, items: page },
    ]);
    expect(state.counts.unread).toBe(3);

    // Once the service counted, a page does not change the count
    const known = stateAfter(
      [
        counted(25, 35, 0),
        { type: "loaded", folder: "inbox", page: 1, limit: 10, items: page },
      ],
      state,
    );
    expect(known.counts.unread).toBe(25);
  });

  it("adds a live notification to the inbox only, once", () => {
    const state = stateAfter([
      counted(1, 1, 1),
      { type: "show", folder: "trash" },
      { type: "received", item: itemOf("n-9") },
      { type: "received", item: itemOf("n-9") },
    ]);

    expect(ids(state.lists.inbox.items)).toEqual(["n-9"]);
    expect(state.lists.trash.items).toEqual([]);
    expect(state.counts).toEqual({ unread: 2, inbox: 2, trash: 1 });
  });

  it("counts a notification read once", () => {
    const state = stateAfter([
      counted(1, 2, 0),
      {
        type: "loaded",
        folder: "inbox",
        page: 1,
        limit: 10,
        items: [itemOf("n-1"), itemOf("n-2", true)],
      },
      { type: "read", id: "n-2" },
      { type: "read", id: "n-1" },
      { type: "read", id: "n-1" },
    ]);

    expect(state.counts.unread).toBe(0);
    expect(state.lists.inbox.items.every((item) => item.isRead)).toBe(true);
  });

  it("moves the counts with a notification sent to the trash and back", () => {
    const loaded = stateAfter([
      counted(2, 3, 1),
      {
        type: "loaded",
        folder: "inbox",
        page: 1,
        limit: 10,
        items: [itemOf("n-1"), itemOf("n-2"), itemOf("n-3", true)],
      },
    ]);
    const trashed = stateAfter([{ type: "trashed", id: "n-1" }], loaded);
    expect(ids(trashed.lists.inbox.items)).toEqual(["n-2", "n-3"]);
    expect(trashed.counts).toEqual({ unread: 1, inbox: 2, trash: 2 });

    const restored = stateAfter(
      [
        {
          type: "loaded",
          folder: "trash",
          page: 1,
          limit: 10,
          items: [itemOf("n-1")],
        },
        { type: "restored", id: "n-1" },
      ],
      trashed,
    );
    expect(restored.lists.trash.items).toEqual([]);
    expect(restored.counts).toEqual({ unread: 2, inbox: 3, trash: 1 });
    // The inbox is loaded again when shown, to put it back in its place
    expect(restored.lists.inbox.page).toBe(0);
  });

  it("empties the trash and its count", () => {
    const state = stateAfter([
      counted(0, 0, 3),
      {
        type: "loaded",
        folder: "trash",
        page: 1,
        limit: 10,
        items: pageOf(1, 3),
      },
      { type: "trashEmptied" },
    ]);

    expect(state.lists.trash.items).toEqual([]);
    expect(state.counts.trash).toBe(0);
  });

  it("says a failed load until the next one succeeds", () => {
    const failed = stateAfter([
      { type: "loading", folder: "inbox", page: 1 },
      { type: "failed", folder: "inbox" },
    ]);
    expect(failed.failed.inbox).toBe(true);
    expect(failed.loading.inbox).toBeNull();

    const loaded = stateAfter(
      [{ type: "loaded", folder: "inbox", page: 1, limit: 10, items: [] }],
      failed,
    );
    expect(loaded.failed.inbox).toBe(false);
  });

  it("tells a first load from a next one", () => {
    expect(
      stateAfter([{ type: "loading", folder: "trash", page: 1 }]).loading.trash,
    ).toBe("first");
    expect(
      stateAfter([{ type: "loading", folder: "trash", page: 2 }]).loading.trash,
    ).toBe("more");
  });

  it("forgets everything when cleared", () => {
    const state = stateAfter([
      counted(3, 3, 0),
      { type: "received", item: itemOf("n-1") },
    ]);
    expect(stateAfter([{ type: "cleared" }], state)).toEqual(
      INITIAL_NOTIFICATION_LIST,
    );
  });
});
