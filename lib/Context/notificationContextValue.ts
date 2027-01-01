import { createContext, useContext } from "react";
import type {
  NotificationCounts,
  NotificationItem,
  UserNotificationPreferences,
} from "./notificationApi";

export interface NotificationContextType {
  /** The notifications loaded of the folder shown (inbox or trash). */
  notifications: NotificationItem[];
  /**
   * The unread notifications of the inbox, counted by the service whatever
   * page is loaded; from the first page with an older service.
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
   * drawer says so instead of showing an empty folder.
   */
  loadFailed: boolean;
  /**
   * The live updates are down (no network, service restarting): the list
   * is loaded again once the socket is back.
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

export const NotificationContext = createContext<
  NotificationContextType | undefined
>(undefined);

export const useNotifications = (): NotificationContextType => {
  const context = useContext(NotificationContext);
  if (context === undefined) {
    throw new Error(
      "useNotifications must be used within a NotificationProvider",
    );
  }
  return context;
};
