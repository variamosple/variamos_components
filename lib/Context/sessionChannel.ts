import { fieldOf } from "../Common/fieldOf";

const SESSION_CHANNEL_NAME = "variamos-session";

export type SessionBroadcast =
  { type: "signed-in"; userId: string } | { type: "signed-out" };

export interface SessionChannel {
  post(message: SessionBroadcast): void;
  close(): void;
}

function parseBroadcast(data: unknown): SessionBroadcast | null {
  const type = fieldOf(data, "type");
  if (type === "signed-out") return { type: "signed-out" };
  const userId = fieldOf(data, "userId");
  if (type === "signed-in" && typeof userId === "string" && userId.length > 0) {
    return { type: "signed-in", userId };
  }
  return null;
}

/**
 * Opens a cross-tab channel to propagate sign-in and sign-out events
 * immediately across open tabs on the same origin. Returns null when
 * BroadcastChannel is unavailable in the runtime environment.
 */
export function openSessionChannel(
  onMessage: (message: SessionBroadcast) => void,
): SessionChannel | null {
  if (typeof BroadcastChannel !== "function") return null;
  let channel: BroadcastChannel;
  try {
    channel = new BroadcastChannel(SESSION_CHANNEL_NAME);
  } catch {
    return null;
  }
  channel.onmessage = (event: MessageEvent<unknown>) => {
    const message = parseBroadcast(event.data);
    if (message) onMessage(message);
  };
  return {
    post(message) {
      try {
        channel.postMessage(message);
      } catch {
        // Ignore post errors if the channel is closing or restricted.
      }
    },
    close() {
      channel.onmessage = null;
      channel.close();
    },
  };
}
