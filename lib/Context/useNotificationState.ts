import {
  type Dispatch,
  useCallback,
  useMemo,
  useReducer,
  useRef,
  useState,
} from "react";
import type {
  NotificationApi,
  NotificationFolder,
  NotificationItem,
  UserNotificationPreferences,
} from "./notificationApi";
import {
  hasMoreIn,
  INITIAL_NOTIFICATION_LIST,
  type NotificationListAction,
  notificationListReducer,
} from "./notificationList";

// A failed call is logged; the drawer keeps what it shows
export async function logFailure(failure: string, action: () => Promise<void>) {
  try {
    await action();
  } catch (error) {
    console.error(failure, error);
  }
}

/** The page size of the drawer. */
const PAGE_SIZE = 10;

/**
 * The inbox and the trash, each in its own list, the counts of the service,
 * and how to load them (CMP-03, CMP-04).
 */
export function useNotificationList(api: NotificationApi | null) {
  const [state, dispatch] = useReducer(
    notificationListReducer,
    INITIAL_NOTIFICATION_LIST,
  );
  // The latest request of each folder and of the counts: an answer that
  // comes after a newer request is dropped, as in useQuery (CMP-04)
  const requestsRef = useRef({ inbox: 0, trash: 0, counts: 0 });
  // The folder shown and its page size, loaded again after a reconnection
  const shownRef = useRef<[NotificationFolder, number]>(["inbox", PAGE_SIZE]);

  const loadCounts = useCallback(async () => {
    if (!api) return;
    requestsRef.current.counts += 1;
    const request = requestsRef.current.counts;
    await logFailure("Failed to count notifications:", async () => {
      const counts = await api.counts();
      if (counts && request === requestsRef.current.counts) {
        dispatch({ type: "counted", counts });
      }
    });
  }, [api]);

  const load = useCallback(
    async (folder: NotificationFolder, page: number, limit: number) => {
      if (!api) return;
      requestsRef.current[folder] += 1;
      const request = requestsRef.current[folder];
      dispatch({ type: "loading", folder, page });
      let items: NotificationItem[] | null = null;
      try {
        items = await api.list({ folder, page, limit });
      } catch (error) {
        console.error("Failed to fetch notifications:", error);
      }
      if (request !== requestsRef.current[folder]) return;
      // A refusal (401, 500) or no network: said, not shown as empty
      dispatch(
        items
          ? { type: "loaded", folder, page, limit, items }
          : { type: "failed", folder },
      );
    },
    [api],
  );

  /**
   * Shows a folder. The first page replaces the list and loads the counts
   * again; a next page is added to it.
   */
  const fetchNotifications = useCallback(
    async (
      folder: NotificationFolder = "inbox",
      page = 1,
      limit = PAGE_SIZE,
    ) => {
      shownRef.current = [folder, limit];
      dispatch({ type: "show", folder });
      if (page === 1) void loadCounts();
      await load(folder, page, limit);
    },
    [load, loadCounts],
  );

  const shownFolder = state.folder;
  const shownPage = state.lists[shownFolder].page;
  /** The next page of the folder shown. */
  const loadMore = useCallback(
    () => load(shownFolder, shownPage + 1, shownRef.current[1]),
    [load, shownFolder, shownPage],
  );

  /**
   * After a reconnection: the counts and the inbox, which the bell shows,
   * and the folder shown when it is the trash (CMP-04).
   */
  const refresh = useCallback(async () => {
    const [shown, limit] = shownRef.current;
    void loadCounts();
    if (shown === "trash") void load("trash", 1, limit);
    await load("inbox", 1, limit);
  }, [load, loadCounts]);

  const receive = useCallback(
    (item: NotificationItem) => dispatch({ type: "received", item }),
    [],
  );

  const clear = useCallback(() => {
    // An answer still on its way belongs to the previous account
    requestsRef.current.inbox += 1;
    requestsRef.current.trash += 1;
    requestsRef.current.counts += 1;
    shownRef.current = ["inbox", PAGE_SIZE];
    dispatch({ type: "cleared" });
  }, []);

  // What the context gives of the lists, the same object while it holds
  const view = useMemo(
    () => ({
      notifications: state.lists[shownFolder].items,
      unreadCount: state.counts.unread,
      counts: state.countsKnown ? state.counts : null,
      isLoading: state.loading[shownFolder] === "first",
      isLoadingMore: state.loading[shownFolder] === "more",
      hasMore: hasMoreIn(state, shownFolder),
      loadFailed: state.failed[shownFolder],
      fetchNotifications,
      loadMore,
    }),
    [state, shownFolder, fetchNotifications, loadMore],
  );

  return { view, dispatch, fetchNotifications, refresh, receive, clear };
}

interface NotificationChanges {
  api: NotificationApi | null;
  dispatch: Dispatch<NotificationListAction>;
}

/** Marking as read and deleting, applied to the lists once the service agrees. */
export function useNotificationChanges({ api, dispatch }: NotificationChanges) {
  const markAsRead = useCallback(
    (id: string) =>
      logFailure("Failed to mark notification as read:", async () => {
        if (await api?.markAsRead(id)) dispatch({ type: "read", id });
      }),
    [api, dispatch],
  );

  const markAllAsRead = useCallback(
    () =>
      logFailure("Failed to mark all notifications as read:", async () => {
        if (await api?.markAllAsRead()) dispatch({ type: "allRead" });
      }),
    [api, dispatch],
  );

  const emptyTrash = useCallback(
    () =>
      logFailure("Failed to empty trash:", async () => {
        if (await api?.emptyTrash()) dispatch({ type: "trashEmptied" });
      }),
    [api, dispatch],
  );

  const deleteNotification = useCallback(
    (id: string) =>
      logFailure("Failed to delete notification:", async () => {
        if (await api?.remove(id)) dispatch({ type: "trashed", id });
      }),
    [api, dispatch],
  );

  // Back to the inbox: it leaves the trash shown, and counts again as
  // unread when it was (ADM-N16)
  const restoreNotification = useCallback(
    (id: string) =>
      logFailure("Failed to restore notification:", async () => {
        if (await api?.restore(id)) dispatch({ type: "restored", id });
      }),
    [api, dispatch],
  );

  return useMemo(
    () => ({
      markAsRead,
      markAllAsRead,
      emptyTrash,
      deleteNotification,
      restoreNotification,
    }),
    [
      markAsRead,
      markAllAsRead,
      emptyTrash,
      deleteNotification,
      restoreNotification,
    ],
  );
}

/** The notification preferences of the signed-in user. */
export function useNotificationPreferences(api: NotificationApi | null) {
  const [preferences, setPreferences] =
    useState<UserNotificationPreferences | null>(null);

  const fetchPreferences = useCallback(
    () =>
      logFailure("Failed to fetch preferences:", async () => {
        const saved = await api?.preferences();
        if (saved) setPreferences(saved);
      }),
    [api],
  );

  const updatePreferences = useCallback(
    (updates: Partial<UserNotificationPreferences>) =>
      logFailure("Failed to update preferences:", async () => {
        const saved = await api?.updatePreferences(updates);
        if (saved) setPreferences(saved);
      }),
    [api],
  );

  const clearPreferences = useCallback(() => setPreferences(null), []);

  return { preferences, fetchPreferences, updatePreferences, clearPreferences };
}
