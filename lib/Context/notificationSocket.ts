import { io } from "socket.io-client";
import type { AccessTokenProvider } from "./notificationAccessToken";
import { type NotificationItem, notificationItemOf } from "./notificationApi";

type AuthCallback = (data: object) => void;

export interface NotificationSocketOptions {
  auth: (callback: AuthCallback) => void;
  transports: string[];
  tryAllTransports: boolean;
}

/**
 * Options of the notification socket. The access token is read again on
 * every (re)connection; the room is the user of the token, so no user id
 * is sent (ADR-0001).
 */
export const notificationSocketOptions = (
  tokenProvider: AccessTokenProvider | null,
): NotificationSocketOptions => ({
  auth: (callback) => {
    void (tokenProvider?.get() ?? Promise.resolve(null)).then((token) =>
      callback(token ? { token } : {}),
    );
  },
  // WebSocket first; long polling when a proxy or a network blocks it
  // (ADM-N11). The service accepts both.
  transports: ["websocket", "polling"],
  tryAllTransports: true,
});

export interface NotificationSocketHandlers {
  receive: (item: NotificationItem) => void;
  /** Loads the list shown again, after a reconnection. */
  refresh: () => void;
  setOffline: (isOffline: boolean) => void;
}

/** A connection that lasts this long counts as accepted. */
const ACCEPTED_AFTER_MS = 10_000;

const FIRST_RETRY_MS = 5_000;
const LONGEST_RETRY_MS = 60_000;

/**
 * Time before connecting again after `refusals` refusals in a row: 5 s,
 * 10 s, 20 s, 40 s, then once a minute.
 */
export function reconnectDelay(refusals: number): number {
  const exponent = Math.max(0, refusals - 1);
  return Math.min(FIRST_RETRY_MS * 2 ** exponent, LONGEST_RETRY_MS);
}

/** The part of a socket.io client used here, for the tests. */
export interface NotificationSocketClient {
  readonly active: boolean;
  on(event: string, listener: (...args: never[]) => void): unknown;
  connect(): unknown;
  disconnect(): unknown;
}

type OpenSocket = (
  apiUrl: string,
  options: NotificationSocketOptions,
) => NotificationSocketClient;

const openSocket: OpenSocket = (apiUrl, options) => io(apiUrl, options);

/**
 * Opens the socket of the notifications of a user. A notification sent
 * while the socket was down never comes through it: the list is loaded
 * again on each reconnection, and the page is told while it is down
 * (ADM-N11).
 *
 * The service refuses a connection whose token is missing or expired by
 * disconnecting it, and socket.io then never connects again by itself.
 * After such a refusal, the token is forgotten and the socket connects
 * again with a new one, after 5 s, 10 s, 20 s, 40 s, then once a minute,
 * until a connection lasts (NOT-08). Returns the function that closes it.
 */
export function connectNotificationSocket(
  apiUrl: string,
  tokenProvider: AccessTokenProvider | null,
  { receive, refresh, setOffline }: NotificationSocketHandlers,
  open: OpenSocket = openSocket,
): () => void {
  const socket = open(apiUrl, notificationSocketOptions(tokenProvider));
  let closed = false;
  let refusals = 0;
  let retry: ReturnType<typeof setTimeout> | undefined;
  let accepted: ReturnType<typeof setTimeout> | undefined;

  const connectAgain = () => {
    tokenProvider?.clear();
    refusals += 1;
    clearTimeout(retry);
    retry = setTimeout(() => {
      if (!closed) socket.connect();
    }, reconnectDelay(refusals));
  };

  socket.on("notification", (payload: unknown) => {
    const item = notificationItemOf(payload);
    if (item) receive(item);
  });

  let connectedBefore = false;
  socket.on("connect", () => {
    setOffline(false);
    if (connectedBefore) refresh();
    connectedBefore = true;
    accepted = setTimeout(() => {
      refusals = 0;
    }, ACCEPTED_AFTER_MS);
  });
  // A refusal of the handshake leaves the socket inactive; a network
  // error keeps it active, and socket.io tries again by itself
  socket.on("connect_error", () => {
    setOffline(true);
    if (!socket.active) connectAgain();
  });
  socket.on("disconnect", (reason: string) => {
    clearTimeout(accepted);
    if (reason === "io client disconnect") return;
    setOffline(true);
    if (reason === "io server disconnect") connectAgain();
  });

  return () => {
    closed = true;
    clearTimeout(retry);
    clearTimeout(accepted);
    socket.disconnect();
  };
}
