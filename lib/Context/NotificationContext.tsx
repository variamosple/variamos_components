import {
  type FC,
  type ReactNode,
  useCallback,
  useEffect,
  useMemo,
  useState,
} from "react";
import { NotificationBell } from "../Components/Notifications/NotificationBell";
import { NotificationDrawer } from "../Components/Notifications/NotificationDrawer";
import {
  type AccessTokenProvider,
  accessTokenUrl,
  createAccessTokenProvider,
} from "./notificationAccessToken";
import {
  createNotificationApi,
  type NotificationItem,
} from "./notificationApi";
import { NotificationContext } from "./notificationContextValue";
import {
  type NotificationHeaderSlotComponent,
  NotificationHeaderSlotContext,
} from "./notificationHeaderSlot";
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
export { useNotifications } from "./notificationContextValue";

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

const NotificationHeaderControls: NotificationHeaderSlotComponent = ({
  className,
}) => {
  const [showDrawer, setShowDrawer] = useState(false);
  return (
    <>
      <NotificationBell
        onClick={() => setShowDrawer(true)}
        className={className}
      />
      <NotificationDrawer
        show={showDrawer}
        onClose={() => setShowDrawer(false)}
      />
    </>
  );
};

export const NotificationProvider: FC<NotificationProviderProps> = ({
  apiUrl,
  adminApiUrl,
  children,
}) => {
  const session = useSession();
  // While the page still shows an account that is no longer the one of the
  // browser, it has no notifications: the cookie is the one of the other
  // account
  const userId = session.isAccountChanged ? undefined : session.user?.id;
  // One token per account: the token of the previous account is never
  // used for the next one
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
      <NotificationHeaderSlotContext.Provider
        value={NotificationHeaderControls}
      >
        {children}
      </NotificationHeaderSlotContext.Provider>
    </NotificationContext.Provider>
  );
};
