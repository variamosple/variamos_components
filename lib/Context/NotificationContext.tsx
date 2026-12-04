import {
  createContext,
  type FC,
  type ReactNode,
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
  NotificationItem,
  UserNotificationPreferences,
} from "./notificationApi";

interface NotificationContextType {
  notifications: NotificationItem[];
  unreadCount: number;
  preferences: UserNotificationPreferences | null;
  isLoading: boolean;
  /**
   * The live updates are down (no network, service restarting): the list
   * is loaded again once the socket is back (ADM-N11).
   */
  isOffline: boolean;
  fetchNotifications: (
    folder?: "inbox" | "trash",
    page?: number,
    limit?: number,
  ) => Promise<void>;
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
            onUnauthorized: () => tokenProvider?.clear(),
          })
        : null,
    [apiUrl, userId, tokenProvider],
  );
  const list = useNotificationList(api);
  const changes = useNotificationChanges({ api, ...list });
  const { preferences, fetchPreferences, updatePreferences, clearPreferences } =
    useNotificationPreferences(api);
  const { fetchNotifications, refresh, receive, clear } = list;
  const [isOffline, setIsOffline] = useState(false);

  // Connect the socket and load the inbox once signed in; the cleanup closes
  // the socket of the previous user
  useEffect(() => {
    if (!userId) {
      setIsOffline(false);
      clear();
      clearPreferences();
      return;
    }

    const disconnect = connectNotificationSocket(apiUrl, tokenProvider, {
      receive,
      refresh: () => void refresh(),
      setOffline: setIsOffline,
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
  ]);

  const { notifications, unreadCount, isLoading } = list;
  const value = useMemo(
    () => ({
      notifications,
      unreadCount,
      preferences,
      isLoading,
      isOffline,
      fetchNotifications,
      ...changes,
      fetchPreferences,
      updatePreferences,
    }),
    [
      notifications,
      unreadCount,
      preferences,
      isLoading,
      isOffline,
      fetchNotifications,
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
