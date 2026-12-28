import {
  createContext,
  type FC,
  type ReactNode,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from "react";
import {
  type AccessTokenProvider,
  accessTokenUrl,
  createAccessTokenProvider,
} from "./notificationAccessToken";
import {
  createNotificationApi,
  type NotificationCounts,
  type NotificationItem,
  type UserNotificationPreferences,
} from "./notificationApi";
import { connectNotificationSocket } from "./notificationSocket";
import { useSession } from "./SessionContext";
import {
  useNotificationChanges,
  useNotificationList,
  useNotificationPreferences,
} from "./useNotificationState";

export type {
  NotificationCounts,
  NotificationItem,
  UserNotificationPreferences,
} from "./notificationApi";

interface NotificationContextType {
  /** The notifications loaded of the folder shown (inbox or trash). */
  notifications: NotificationItem[];
  /**
   * The unread notifications of the inbox, counted by the service whatever
   * page is loaded (CMP-03); from the first page with an older service.
   */
  unreadCount: number;
  /** The counts of the service; null until it answers, or when too old. */
  counts: NotificationCounts | null;
  preferences: UserNotificationPreferences | null;
  /** The first page of the folder shown is on its way. */
  isLoading: boolean;
  /** The next page of the folder shown is on its way. */
  isLoadingMore: boolean;
  /** The folder shown has more notifications than the pages loaded. */
  hasMore: boolean;
  /**
   * The last load of the folder shown failed (refused, no network): the
   * drawer says so instead of showing an empty folder (CMP-04).
   */
  loadFailed: boolean;
  /**
   * The live updates are down (no network, service restarting): the list
   * is loaded again once the socket is back (ADM-N11).
   */
  isOffline: boolean;
  /**
   * Readable error message when a notification action (read, delete, restore,
   * empty trash, preferences) fails; null once dismissed or after a success.
   */
  actionError?: string | null;
  /** Clears the current notification action error message. */
  clearActionError?: () => void;
  /**
   * Shows a folder: page 1 (the default) replaces its list and loads the
   * counts again, a next page is added to it.
   */
  fetchNotifications: (
    folder?: "inbox" | "trash",
    page?: number,
    limit?: number,
  ) => Promise<void>;
  /** Adds the next page of the folder shown. */
  loadMore: () => Promise<void>;
  markAsRead: (id: string) => Promise<void>;
  markAllAsRead: () => Promise<void>;
  emptyTrash: () => Promise<void>;
  deleteNotification: (id: string) => Promise<void>;
  /** Takes a notification out of the trash, back to the inbox. */
  restoreNotification: (id: string) => Promise<void>;
  fetchPreferences: () => Promise<void>;
  updatePreferences: (
    updates: Partial<UserNotificationPreferences>,
  ) => Promise<void>;
}

const NotificationContext = createContext<NotificationContextType | undefined>(
  undefined,
);

export interface NotificationProviderProps {
  apiUrl: string; // e.g., http://localhost:3000
  /**
   * Admin API base address, e.g. https://app.variamos.com/variamos_ms_admin/.
   * When set, requests and the socket carry a notification access token.
   */
  adminApiUrl?: string;
  children: ReactNode;
}

// Headers of the calls to the service: the notification access token when the
// admin service issues one. The session token itself is never sent: it stays
// in the admin cookie.
const headersFrom =
  (tokenProvider: AccessTokenProvider | null) =>
  async (): Promise<Record<string, string>> => {
    const token = await tokenProvider?.get();
    return {
      "Content-Type": "application/json",
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    };
  };

interface NotificationConnection {
  userId: string | undefined;
  apiUrl: string;
  tokenProvider: AccessTokenProvider | null;
  fetchNotifications: (folder?: "inbox" | "trash") => Promise<void>;
  fetchPreferences: () => Promise<void>;
  refresh: () => Promise<void>;
  receive: (item: NotificationItem) => void;
  clear: () => void;
  clearPreferences: () => void;
  clearActionError: () => void;
  setOffline: (isOffline: boolean) => void;
}

function useNotificationConnection({
  userId,
  apiUrl,
  tokenProvider,
  fetchNotifications,
  fetchPreferences,
  refresh,
  receive,
  clear,
  clearPreferences,
  clearActionError,
  setOffline,
}: NotificationConnection) {
  // Connect the socket and load the inbox once signed in; the cleanup closes
  // the socket of the previous user
  useEffect(() => {
    if (!userId) {
      setOffline(false);
      clearActionError();
      clear();
      clearPreferences();
      return;
    }

    const disconnect = connectNotificationSocket(apiUrl, tokenProvider, {
      receive,
      refresh: () => void refresh(),
      setOffline,
    });
    void fetchNotifications("inbox");
    void fetchPreferences();
    return () => {
      disconnect();
      // A request still on its way is not kept for the next account
      tokenProvider?.clear();
    };
  }, [
    userId,
    apiUrl,
    tokenProvider,
    fetchNotifications,
    fetchPreferences,
    refresh,
    receive,
    clear,
    clearPreferences,
    clearActionError,
    setOffline,
  ]);
}

export const NotificationProvider: FC<NotificationProviderProps> = ({
  apiUrl,
  adminApiUrl,
  children,
}) => {
  const session = useSession();
  // While the page still shows an account that is no longer the one of the
  // browser, it has no notifications: the cookie is the one of the other
  // account (CMP-02)
  const userId = session.isAccountChanged ? undefined : session.user?.id;
  // One token per account: the token of the previous account is never
  // used for the next one (CMP-01)
  const tokenProvider = useMemo(
    () =>
      adminApiUrl && userId
        ? createAccessTokenProvider({ url: accessTokenUrl(adminApiUrl) })
        : null,
    [adminApiUrl, userId],
  );
  const api = useMemo(
    () =>
      userId
        ? createNotificationApi({
            apiUrl,
            getHeaders: headersFrom(tokenProvider),
            onUnauthorized: (rejectedToken) =>
              tokenProvider?.invalidate(rejectedToken),
          })
        : null,
    [apiUrl, userId, tokenProvider],
  );
  const [actionError, setActionError] = useState<string | null>(null);
  const clearActionError = useCallback(() => setActionError(null), []);
  const list = useNotificationList(api);
  const changes = useNotificationChanges({
    api,
    dispatch: list.dispatch,
    onActionError: setActionError,
  });
  const { preferences, fetchPreferences, updatePreferences, clearPreferences } =
    useNotificationPreferences(api, setActionError);
  const { fetchNotifications, refresh, receive, clear } = list;
  const [isOffline, setIsOffline] = useState(false);

  useNotificationConnection({
    userId,
    apiUrl,
    tokenProvider,
    fetchNotifications,
    fetchPreferences,
    refresh,
    receive,
    clear,
    clearPreferences,
    clearActionError,
    setOffline: setIsOffline,
  });

  const { view } = list;
  const value = useMemo(
    () => ({
      ...view,
      preferences,
      isOffline,
      actionError,
      clearActionError,
      ...changes,
      fetchPreferences,
      updatePreferences,
    }),
    [
      view,
      preferences,
      isOffline,
      actionError,
      clearActionError,
      changes,
      fetchPreferences,
      updatePreferences,
    ],
  );

  return (
    <NotificationContext.Provider value={value}>
      {children}
    </NotificationContext.Provider>
  );
};

/**
 * Whether a NotificationProvider is around: the header shows the bell and
 * the drawer only then, and works without one (CMP-05).
 */
export const useHasNotifications = (): boolean =>
  useContext(NotificationContext) !== undefined;

export const useNotifications = (): NotificationContextType => {
  const context = useContext(NotificationContext);
  if (context === undefined) {
    throw new Error(
      "useNotifications must be used within a NotificationProvider",
    );
  }
  return context;
};
