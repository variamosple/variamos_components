import { fieldOf } from "../Common/fieldOf";

/**
 * Short-lived token used to call the notification service, issued by the
 * admin service to the signed-in user (ADR-0001 of the admin module).
 */
interface KeptToken {
  token: string;
  /** When it is asked again, on the clock of this browser. */
  renewAt: number;
}

/** Address of the token route from the admin API base address. */
export function accessTokenUrl(adminApiUrl: string): string {
  const base = adminApiUrl.replace(/\/+$/, "").replace(/\/v1$/, "");
  return `${base}/v1/notifications/access-token`;
}

/**
 * How long a token lasts, read in the token itself: `exp - iat`, two times
 * of the clock of the admin. The signature is not checked: the token is
 * only kept, the notification service checks it. Null when the token says
 * nothing usable.
 */
export function lifetimeOf(token: string): number | null {
  const payload = token.split(".")[1];
  if (!payload) return null;
  try {
    const claims: unknown = JSON.parse(
      atob(payload.replace(/-/g, "+").replace(/_/g, "/")),
    );
    const issuedAt = fieldOf(claims, "iat");
    const expiresAt = fieldOf(claims, "exp");
    if (typeof issuedAt !== "number" || typeof expiresAt !== "number") {
      return null;
    }
    return expiresAt > issuedAt ? (expiresAt - issuedAt) * 1000 : null;
  } catch {
    return null;
  }
}

export interface AccessTokenProviderOptions {
  url: string;
  fetchImpl?: typeof fetch;
  now?: () => number;
  /**
   * A token is renewed this long before it expires, at most a quarter of
   * its lifetime.
   */
  refreshMarginMs?: number;
}

export interface AccessTokenProvider {
  /** A valid token, or null when the admin service cannot issue one. */
  get(): Promise<string | null>;
  /**
   * Drops a cached token that a service rejected with 401 without cancelling
   * a newer refresh already in flight or replacing a newer cached token.
   */
  invalidate(rejectedToken?: string): void;
  /**
   * Forgets the token and cancels any refresh in flight, for example when
   * the signed-in account changes.
   */
  clear(): void;
}

/**
 * Keeps one token in memory, renews it shortly before it expires, and
 * shares a single request between concurrent callers.
 *
 * The end of a token is counted on the clock of this browser, from the
 * moment it was asked, with the lifetime the token gives: a clock that is
 * late or early no longer makes it used past its end, or asked before every
 * call (CMP-18). A token without that lifetime falls back on `expiresAt`.
 */
export function createAccessTokenProvider({
  url,
  fetchImpl = (...args) => fetch(...args),
  now = Date.now,
  refreshMarginMs = 60_000,
}: AccessTokenProviderOptions): AccessTokenProvider {
  let current: KeptToken | null = null;
  let pending: Promise<string | null> | null = null;
  // Raised by clear(): an answer to an older request is dropped (CMP-01)
  let generation = 0;

  const request = async (): Promise<string | null> => {
    const askedAt = now();
    const askedIn = generation;
    try {
      // The admin service reads the session from its httpOnly cookie
      const response = await fetchImpl(url, { credentials: "include" });
      if (!response.ok) return null;
      const data = fieldOf(await response.json(), "data");
      const token = fieldOf(data, "token");
      if (typeof token !== "string" || askedIn !== generation) return null;
      const lifetime =
        lifetimeOf(token) ??
        Date.parse(String(fieldOf(data, "expiresAt"))) - askedAt;
      if (Number.isNaN(lifetime)) return null;
      // A token that already looks expired is used once, not kept
      if (lifetime > 0) {
        const margin = Math.min(refreshMarginMs, lifetime / 4);
        current = { token, renewAt: askedAt + lifetime - margin };
      }
      return token;
    } catch {
      return null;
    }
  };

  return {
    get() {
      if (current && now() < current.renewAt) {
        return Promise.resolve(current.token);
      }
      if (!pending) {
        const asked = request().finally(() => {
          if (pending === asked) pending = null;
        });
        pending = asked;
      }
      return pending;
    },
    invalidate(rejectedToken?: string) {
      if (
        current &&
        (rejectedToken === undefined || current.token === rejectedToken)
      ) {
        current = null;
      }
    },
    clear() {
      current = null;
      pending = null;
      generation += 1;
    },
  };
}
