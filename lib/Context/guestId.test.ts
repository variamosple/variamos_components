import { describe, expect, it, vi } from "vitest";
import {
  forgetGuest,
  GUEST_ID_KEY,
  GUEST_SECRET_KEY,
  keepGuest,
  readGuest,
} from "./guestId";

const blocked = {
  getItem: () => {
    throw new DOMException("denied", "SecurityError");
  },
  setItem: vi.fn(() => {
    throw new DOMException("denied", "SecurityError");
  }),
  removeItem: vi.fn(() => {
    throw new DOMException("denied", "SecurityError");
  }),
};

const storageOf = (entries: Record<string, string> = {}) => {
  const storage = new Map(Object.entries(entries));
  return {
    storage,
    fake: {
      getItem: (key: string) => storage.get(key) ?? null,
      setItem: (key: string, value: string) => void storage.set(key, value),
      removeItem: (key: string) => void storage.delete(key),
    },
  };
};

describe("kept guest", () => {
  it("keeps the id and the secret, and reads them back", () => {
    const { storage, fake } = storageOf();

    keepGuest("guest-7", "secret-7", fake);

    expect(storage.get(GUEST_ID_KEY)).toBe("guest-7");
    expect(storage.get(GUEST_SECRET_KEY)).toBe("secret-7");
    expect(readGuest(fake)).toEqual({ id: "guest-7", secret: "secret-7" });
  });

  it("reads a guest kept before the secrets with a null secret", () => {
    const { fake } = storageOf({ [GUEST_ID_KEY]: "guest-7" });

    expect(readGuest(fake)).toEqual({ id: "guest-7", secret: null });
  });

  it("reads no guest without an id, even with a secret", () => {
    const { fake } = storageOf({ [GUEST_SECRET_KEY]: "secret-7" });

    expect(readGuest(fake)).toBeNull();
  });

  it("drops the secret of the previous guest when the answer has none", () => {
    const { storage, fake } = storageOf({
      [GUEST_ID_KEY]: "guest-6",
      [GUEST_SECRET_KEY]: "secret-6",
    });

    keepGuest("guest-7", undefined, fake);

    expect(storage.get(GUEST_ID_KEY)).toBe("guest-7");
    expect(storage.has(GUEST_SECRET_KEY)).toBe(false);
  });

  it("keeps nothing when the answer has no id", () => {
    const fake = { getItem: () => null, setItem: vi.fn(), removeItem: vi.fn() };

    keepGuest(undefined, "secret-7", fake);

    expect(fake.setItem).not.toHaveBeenCalled();
    expect(fake.removeItem).not.toHaveBeenCalled();
  });

  it("forgets the id and the secret", () => {
    const { storage, fake } = storageOf({
      [GUEST_ID_KEY]: "guest-7",
      [GUEST_SECRET_KEY]: "secret-7",
      other: "kept",
    });

    forgetGuest(fake);

    expect(readGuest(fake)).toBeNull();
    expect([...storage.keys()]).toEqual(["other"]);
  });

  it("does not stop a guest sign in or a sign out when the storage is blocked", () => {
    expect(readGuest(blocked)).toBeNull();
    expect(() => keepGuest("guest-7", "secret-7", blocked)).not.toThrow();
    expect(() => forgetGuest(blocked)).not.toThrow();
  });
});
