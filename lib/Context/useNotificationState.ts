import {
  type Dispatch,
  useCallback,
  useMemo,
  useReducer,
  useRef,
  useState,
} from "react";
import { type PageTexts, pageText } from "../Common/pageText";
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

// cspell:disable -- texts in Spanish and French
export const NOTIFICATION_ACTION_ERRORS = Object.freeze({
  markAsRead: {
    en: "Could not mark the notification as read. Please try again.",
    es: "No se pudo marcar la notificación como leída. Inténtelo de nuevo.",
    fr: "Impossible de marquer la notification comme lue. Veuillez réessayer.",
  },
  markAllAsRead: {
    en: "Could not mark all notifications as read. Please try again.",
    es: "No se pudieron marcar todas las notificaciones como leídas. Inténtelo de nuevo.",
    fr: "Impossible de marquer toutes les notifications comme lues. Veuillez réessayer.",
  },
  emptyTrash: {
    en: "Could not empty the trash. Please try again.",
    es: "No se pudo vaciar la papelera. Inténtelo de nuevo.",
    fr: "Impossible de vider la corbeille. Veuillez réessayer.",
  },
  deleteNotification: {
    en: "Could not move the notification to the trash. Please try again.",
    es: "No se pudo mover la notificación a la papelera. Inténtelo de nuevo.",
    fr: "Impossible de déplacer la notification dans la corbeille. Veuillez réessayer.",
  },
  restoreNotification: {
    en: "Could not restore the notification. Please try again.",
    es: "No se pudo restaurar la notificación. Inténtelo de nuevo.",
    fr: "Impossible de restaurer la notification. Veuillez réessayer.",
  },
  fetchPreferences: {
    en: "Could not load notification preferences. Please try again.",
    es: "No se pudieron cargar las preferencias de notificación. Inténtelo de nuevo.",
    fr: "Impossible de charger les préférences de notification. Veuillez réessayer.",
  },
  updatePreferences: {
    en: "Could not save notification preferences. Please try again.",
    es: "No se pudieron guardar las preferencias de notificación. Inténtelo de nuevo.",
    fr: "Impossible d'enregistrer les préférences de notification. Veuillez réessayer.",
  },
} satisfies Record<string, PageTexts>);
// cspell:enable

// A failed background call is logged; the drawer keeps what it shows
async function logFailure(failure: string, action: () => Promise<void>) {
  try {
    await action();
  } catch (error) {
    console.error(failure, error);
  }
}

async function runAction(
  failure: string,
  errorText: PageTexts,
  onActionError: ((error: string | null) => void) | undefined,
  action: () => Promise<boolean>,
) {
  try {
    const succeeded = await action();
    if (succeeded) {
      onActionError?.(null);
    } else {
      console.error(failure);
      onActionError?.(pageText(errorText));
    }
  } catch (error) {
    console.error(failure, error);
    onActionError?.(pageText(errorText));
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
  onActionError?: (error: string | null) => void;
}

/** Marking as read and deleting, applied to the lists once the service agrees. */
export function useNotificationChanges({
  api,
  dispatch,
  onActionError,
}: NotificationChanges) {
  const markAsRead = useCallback(
    async (id: string) => {
      if (!api) return;
      await runAction(
        "Failed to mark notification as read:",
        NOTIFICATION_ACTION_ERRORS.markAsRead,
        onActionError,
        async () => {
          const ok = await api.markAsRead(id);
          if (ok) dispatch({ type: "read", id });
          return ok;
        },
      );
    },
    [api, dispatch, onActionError],
  );

  const markAllAsRead = useCallback(async () => {
    if (!api) return;
    await runAction(
      "Failed to mark all notifications as read:",
      NOTIFICATION_ACTION_ERRORS.markAllAsRead,
      onActionError,
      async () => {
        const ok = await api.markAllAsRead();
        if (ok) dispatch({ type: "allRead" });
        return ok;
      },
    );
  }, [api, dispatch, onActionError]);

  const emptyTrash = useCallback(async () => {
    if (!api) return;
    await runAction(
      "Failed to empty trash:",
      NOTIFICATION_ACTION_ERRORS.emptyTrash,
      onActionError,
      async () => {
        const ok = await api.emptyTrash();
        if (ok) dispatch({ type: "trashEmptied" });
        return ok;
      },
    );
  }, [api, dispatch, onActionError]);

  const deleteNotification = useCallback(
    async (id: string) => {
      if (!api) return;
      await runAction(
        "Failed to delete notification:",
        NOTIFICATION_ACTION_ERRORS.deleteNotification,
        onActionError,
        async () => {
          const ok = await api.remove(id);
          if (ok) dispatch({ type: "trashed", id });
          return ok;
        },
      );
    },
    [api, dispatch, onActionError],
  );

  // Back to the inbox: it leaves the trash shown, and counts again as
  // unread when it was
  const restoreNotification = useCallback(
    async (id: string) => {
      if (!api) return;
      await runAction(
        "Failed to restore notification:",
        NOTIFICATION_ACTION_ERRORS.restoreNotification,
        onActionError,
        async () => {
          const ok = await api.restore(id);
          if (ok) dispatch({ type: "restored", id });
          return ok;
        },
      );
    },
    [api, dispatch, onActionError],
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
export function useNotificationPreferences(
  api: NotificationApi | null,
  onActionError?: (error: string | null) => void,
) {
  const [preferences, setPreferences] =
    useState<UserNotificationPreferences | null>(null);

  const fetchPreferences = useCallback(async () => {
    if (!api) return;
    await runAction(
      "Failed to fetch preferences:",
      NOTIFICATION_ACTION_ERRORS.fetchPreferences,
      onActionError,
      async () => {
        const saved = await api.preferences();
        if (saved) setPreferences(saved);
        return saved !== null;
      },
    );
  }, [api, onActionError]);

  const updatePreferences = useCallback(
    async (updates: Partial<UserNotificationPreferences>) => {
      if (!api) return;
      await runAction(
        "Failed to update preferences:",
        NOTIFICATION_ACTION_ERRORS.updatePreferences,
        onActionError,
        async () => {
          const saved = await api.updatePreferences(updates);
          if (saved) setPreferences(saved);
          return saved !== null;
        },
      );
    },
    [api, onActionError],
  );

  const clearPreferences = useCallback(() => setPreferences(null), []);

  return { preferences, fetchPreferences, updatePreferences, clearPreferences };
}
