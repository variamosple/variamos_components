/** Key under which the id of the last guest account is kept. */
export const GUEST_ID_KEY = "guestId";

/**
 * Key of the secret the admin hands to a guest: with it only, the admin
 * signs the same guest in again (EV-146, SEC-14).
 */
export const GUEST_SECRET_KEY = "guestSecret";

type GuestStorage = Pick<Storage, "getItem" | "setItem" | "removeItem">;

/** The guest account of this browser, as kept after its last sign in. */
export interface KeptGuest {
  id: string;
  /** Null for a guest kept before the admin handed secrets. */
  secret: string | null;
}

/**
 * The last guest account of this browser, so that a guest finds their work
 * again; null when the storage is blocked (private window, policy) or
 * empty (ADM-N14).
 */
export function readGuest(
  storage: GuestStorage | undefined = globalThis.localStorage,
): KeptGuest | null {
  try {
    const id = storage?.getItem(GUEST_ID_KEY);
    if (!id) return null;
    return { id, secret: storage?.getItem(GUEST_SECRET_KEY) || null };
  } catch {
    return null;
  }
}

/**
 * Keeps the guest account and its secret, when the storage allows it. An
 * answer without a secret drops the one kept: it belonged to another guest.
 */
export function keepGuest(
  id: string | undefined,
  secret: string | undefined,
  storage: GuestStorage | undefined = globalThis.localStorage,
): void {
  if (!id) return;
  try {
    storage?.setItem(GUEST_ID_KEY, id);
    if (secret) {
      storage?.setItem(GUEST_SECRET_KEY, secret);
    } else {
      storage?.removeItem(GUEST_SECRET_KEY);
    }
  } catch {
    // Storage blocked: the next guest sign in creates another account
  }
}

/**
 * Forgets the guest account of this browser, after a sign out: on a shared
 * computer, the next guest gets an account of their own (CMP-16).
 */
export function forgetGuest(
  storage: GuestStorage | undefined = globalThis.localStorage,
): void {
  try {
    storage?.removeItem(GUEST_ID_KEY);
    storage?.removeItem(GUEST_SECRET_KEY);
  } catch {
    // Storage blocked: nothing was kept
  }
}
