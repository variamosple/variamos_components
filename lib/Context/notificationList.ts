import type {
  NotificationCounts,
  NotificationFolder,
  NotificationItem,
} from "./notificationApi";

/** The pages of one folder loaded so far. */
export interface FolderList {
  items: NotificationItem[];
  /** The last page loaded; 0 before the first one. */
  page: number;
  /** The last page loaded was full: there may be a next one. */
  lastPageFull: boolean;
}

/**
 * The inbox and the trash, each with its own list (CMP-04), and the counts
 * of the service (CMP-03).
 */
export interface NotificationListState {
  /** The folder shown by the drawer. */
  folder: NotificationFolder;
  lists: Record<NotificationFolder, FolderList>;
  counts: NotificationCounts;
  /**
   * Whether the counts come from the service. A service older than its
   * `GET /notifications/counts` gives none: the badge then counts the
   * unread of the first page of the inbox, as before 0.17.
   */
  countsKnown: boolean;
  /** The last load of the folder failed: refused or no network. */
  failed: Record<NotificationFolder, boolean>;
  /** A load on its way: of the first page, or of the next one. */
  loading: Record<NotificationFolder, "first" | "more" | null>;
}

export type NotificationListAction =
  | { type: "show"; folder: NotificationFolder }
  | { type: "loading"; folder: NotificationFolder; page: number }
  | {
      type: "loaded";
      folder: NotificationFolder;
      page: number;
      limit: number;
      items: NotificationItem[];
    }
  | { type: "failed"; folder: NotificationFolder }
  | { type: "counted"; counts: NotificationCounts }
  | { type: "received"; item: NotificationItem }
  | { type: "read"; id: string }
  | { type: "allRead" }
  | { type: "trashed"; id: string }
  | { type: "restored"; id: string }
  | { type: "trashEmptied" }
  | { type: "cleared" };

const EMPTY_LIST: FolderList = { items: [], page: 0, lastPageFull: false };

export const INITIAL_NOTIFICATION_LIST: NotificationListState = {
  folder: "inbox",
  lists: { inbox: EMPTY_LIST, trash: EMPTY_LIST },
  counts: { unread: 0, inbox: 0, trash: 0 },
  countsKnown: false,
  failed: { inbox: false, trash: false },
  loading: { inbox: null, trash: null },
};

const countUnread = (items: NotificationItem[]) =>
  items.filter((item) => !item.isRead).length;

/** A page added after the others: a notification already shown once is
 * left out, as one that arrived meanwhile shifts the pages. */
const append = (shown: NotificationItem[], page: NotificationItem[]) => {
  const ids = new Set(shown.map((item) => item.id));
  return [...shown, ...page.filter((item) => !ids.has(item.id))];
};

const less = (count: number) => Math.max(0, count - 1);

function loaded(
  state: NotificationListState,
  {
    folder,
    page,
    limit,
    items,
  }: Extract<NotificationListAction, { type: "loaded" }>,
): NotificationListState {
  const shown = page === 1 ? items : append(state.lists[folder].items, items);
  const lastPageFull = items.length >= limit;
  const firstInbox = folder === "inbox" && page === 1;
  return {
    ...state,
    lists: { ...state.lists, [folder]: { items: shown, page, lastPageFull } },
    failed: { ...state.failed, [folder]: false },
    loading: { ...state.loading, [folder]: null },
    counts:
      firstInbox && !state.countsKnown
        ? { ...state.counts, unread: countUnread(items) }
        : state.counts,
  };
}

function withList(
  state: NotificationListState,
  folder: NotificationFolder,
  change: (items: NotificationItem[]) => NotificationItem[],
): Record<NotificationFolder, FolderList> {
  const list = state.lists[folder];
  return { ...state.lists, [folder]: { ...list, items: change(list.items) } };
}

function moved(
  state: NotificationListState,
  id: string,
  from: NotificationFolder,
): NotificationListState {
  const to: NotificationFolder = from === "inbox" ? "trash" : "inbox";
  const wasUnread =
    state.lists[from].items.find((item) => item.id === id)?.isRead === false;
  const counts = { ...state.counts };
  counts[from] = less(counts[from]);
  counts[to] += 1;
  // Into the inbox, an unread one counts again; out of it, no more
  if (wasUnread) {
    counts.unread = to === "inbox" ? counts.unread + 1 : less(counts.unread);
  }
  return {
    ...state,
    lists: {
      ...withList(state, from, (items) =>
        items.filter((item) => item.id !== id),
      ),
      // Loaded again when shown: it has to take its place by date
      [to]: EMPTY_LIST,
    },
    counts,
  };
}

/**
 * Whether the folder has more to load: its last page was full, and the
 * count of the service, when known, says that some are not shown yet. Read
 * from the state, as the counts may come after the page.
 */
export function hasMoreIn(
  state: NotificationListState,
  folder: NotificationFolder,
): boolean {
  const list = state.lists[folder];
  return (
    list.lastPageFull &&
    (!state.countsKnown || list.items.length < state.counts[folder])
  );
}

/** How the notifications shown change, for each event. */
export function notificationListReducer(
  state: NotificationListState,
  action: NotificationListAction,
): NotificationListState {
  switch (action.type) {
    case "show":
      return { ...state, folder: action.folder };
    case "loading":
      return {
        ...state,
        loading: {
          ...state.loading,
          [action.folder]: action.page === 1 ? "first" : "more",
        },
      };
    case "loaded":
      return loaded(state, action);
    case "failed":
      return {
        ...state,
        failed: { ...state.failed, [action.folder]: true },
        loading: { ...state.loading, [action.folder]: null },
      };
    case "counted":
      return { ...state, counts: action.counts, countsKnown: true };
    case "received": {
      // Live, a notification arrives in the inbox only, whatever is shown
      if (state.lists.inbox.items.some((item) => item.id === action.item.id)) {
        return state;
      }
      const { counts } = state;
      return {
        ...state,
        lists: withList(state, "inbox", (items) => [action.item, ...items]),
        counts: {
          ...counts,
          inbox: counts.inbox + 1,
          unread: counts.unread + (action.item.isRead ? 0 : 1),
        },
      };
    }
    case "read": {
      const wasUnread =
        state.lists.inbox.items.find((item) => item.id === action.id)
          ?.isRead === false;
      return {
        ...state,
        lists: withList(state, "inbox", (items) =>
          items.map((item) =>
            item.id === action.id ? { ...item, isRead: true } : item,
          ),
        ),
        counts: wasUnread
          ? { ...state.counts, unread: less(state.counts.unread) }
          : state.counts,
      };
    }
    case "allRead":
      return {
        ...state,
        lists: withList(state, "inbox", (items) =>
          items.map((item) => ({ ...item, isRead: true })),
        ),
        counts: { ...state.counts, unread: 0 },
      };
    case "trashed":
      return moved(state, action.id, "inbox");
    case "restored":
      return moved(state, action.id, "trash");
    case "trashEmptied":
      return {
        ...state,
        lists: { ...state.lists, trash: EMPTY_LIST },
        counts: { ...state.counts, trash: 0 },
      };
    case "cleared":
      return INITIAL_NOTIFICATION_LIST;
  }
}
