import { fieldOf } from "../Common/fieldOf";

export interface NotificationItem {
  id: string;
  templateKey: string;
  variables: Record<string, unknown>;
  metadata: Record<string, unknown>;
  isRead: boolean;
  createdAt: string;
}

export interface UserNotificationPreferences {
  emailEnabled: boolean;
  inAppEnabled: boolean;
  mutedEventTypes: string[];
}

export type NotificationFolder = "inbox" | "trash";

const recordOf = (value: unknown): Record<string, unknown> =>
  typeof value === "object" && value !== null
    ? Object.fromEntries(Object.entries(value))
    : {};

/** A notification sent by the service, or null if a field is missing. */
export function notificationItemOf(value: unknown): NotificationItem | null {
  const id = fieldOf(value, "id");
  const templateKey = fieldOf(value, "templateKey");
  const isRead = fieldOf(value, "isRead");
  const createdAt = fieldOf(value, "createdAt");
  if (
    typeof id !== "string" ||
    typeof templateKey !== "string" ||
    typeof isRead !== "boolean" ||
    typeof createdAt !== "string"
  ) {
    return null;
  }
  return {
    id,
    templateKey,
    variables: recordOf(fieldOf(value, "variables")),
    metadata: recordOf(fieldOf(value, "metadata")),
    isRead,
    createdAt,
  };
}

/** The preferences sent by the service, or null if a field is missing. */
export function preferencesOf(
  value: unknown,
): UserNotificationPreferences | null {
  const emailEnabled = fieldOf(value, "emailEnabled");
  const inAppEnabled = fieldOf(value, "inAppEnabled");
  const muted = fieldOf(value, "mutedEventTypes");
  if (
    typeof emailEnabled !== "boolean" ||
    typeof inAppEnabled !== "boolean" ||
    !Array.isArray(muted)
  ) {
    return null;
  }
  return {
    emailEnabled,
    inAppEnabled,
    mutedEventTypes: muted.filter((type) => typeof type === "string"),
  };
}

export interface NotificationApiOptions {
  apiUrl: string;
  getHeaders: () => Promise<Record<string, string>>;
  /**
   * Called when the service refuses the access token (401), before the
   * call is sent once more with new headers (CMP-18).
   */
  onUnauthorized?: () => void;
  fetchImpl?: typeof fetch;
}

export interface NotificationPage {
  folder: NotificationFolder;
  page: number;
  limit: number;
}

/**
 * Calls to the notification service. Each one resolves to null (or false)
 * when the service refuses; a network error rejects.
 */
export function createNotificationApi({
  apiUrl,
  getHeaders,
  onUnauthorized,
  fetchImpl = fetch,
}: NotificationApiOptions) {
  // The recipient is the user of the access token: the service reads it
  // there, never from the address
  const call = async (path: string, method?: string, body?: string) =>
    fetchImpl(`${apiUrl}/notifications${path}`, {
      method,
      headers: await getHeaders(),
      body,
    });
  const send = async (path: string, method?: string, body?: string) => {
    let response = await call(path, method, body);
    // An expired token (late clock, admin restarted): a new one, once
    if (response.status === 401 && onUnauthorized) {
      onUnauthorized();
      response = await call(path, method, body);
    }
    return response.ok ? response : null;
  };
  const readJson = async (response: Response | null): Promise<unknown> =>
    response ? response.json() : null;

  return {
    async list({
      folder,
      page,
      limit,
    }: NotificationPage): Promise<NotificationItem[] | null> {
      const data = await readJson(
        await send(`?page=${page}&limit=${limit}&folder=${folder}`),
      );
      if (!Array.isArray(data)) return null;
      return data
        .map(notificationItemOf)
        .filter((item): item is NotificationItem => item !== null);
    },
    async markAsRead(id: string): Promise<boolean> {
      return (await send(`/${id}/read`, "PATCH")) !== null;
    },
    async markAllAsRead(): Promise<boolean> {
      return (await send("/read-all", "PATCH")) !== null;
    },
    async emptyTrash(): Promise<boolean> {
      return (await send("/trash", "DELETE")) !== null;
    },
    async remove(id: string): Promise<boolean> {
      return (await send(`/${id}`, "DELETE")) !== null;
    },
    async restore(id: string): Promise<boolean> {
      return (await send(`/${id}/restore`, "PATCH")) !== null;
    },
    async preferences(): Promise<UserNotificationPreferences | null> {
      return preferencesOf(await readJson(await send("/preferences")));
    },
    async updatePreferences(
      updates: Partial<UserNotificationPreferences>,
    ): Promise<UserNotificationPreferences | null> {
      return preferencesOf(
        await readJson(
          await send("/preferences", "PATCH", JSON.stringify(updates)),
        ),
      );
    },
  };
}

export type NotificationApi = ReturnType<typeof createNotificationApi>;
