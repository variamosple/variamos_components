import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { SessionAnswer } from "./sessionAnswer";
import { hiddenCheckInterval, watchSession } from "./sessionChecks";

const signedIn: SessionAnswer = {
  kind: "signed-in",
  user: {
    id: "42",
    user: "ada",
    name: "Ada",
    email: "ada@example.org",
    roles: [],
    permissions: [],
  },
};
const unavailable: SessionAnswer = { kind: "unavailable" };
const signedOut: SessionAnswer = { kind: "signed-out" };

/** A loader that gives the answers in order, then repeats the last one. */
const answersInOrder = (...answers: SessionAnswer[]) => {
  let call = 0;
  return vi.fn(() =>
    Promise.resolve(answers[Math.min(call++, answers.length - 1)]),
  );
};

describe("watchSession", () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("checks at once, then once a minute while the admin answers", async () => {
    const load = answersInOrder(signedIn);
    const apply = vi.fn();
    const stop = watchSession(load, apply);

    await vi.advanceTimersByTimeAsync(0);
    expect(load).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(59_999);
    expect(load).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(1);
    expect(load).toHaveBeenCalledTimes(2);
    expect(apply).toHaveBeenNthCalledWith(2, signedIn);
    stop();
  });

  it("tries again after 5, 10, 20 and 40 s while the admin does not answer", async () => {
    const load = answersInOrder(unavailable);
    const apply = vi.fn();
    const stop = watchSession(load, apply);

    await vi.advanceTimersByTimeAsync(0);
    const calls: number[] = [];
    for (const wait of [5_000, 10_000, 20_000, 40_000, 60_000]) {
      await vi.advanceTimersByTimeAsync(wait - 1);
      calls.push(load.mock.calls.length);
      await vi.advanceTimersByTimeAsync(1);
    }
    expect(calls).toEqual([1, 2, 3, 4, 5]);
    expect(load).toHaveBeenCalledTimes(6);
    expect(apply).toHaveBeenCalledWith(unavailable);
    expect(apply).not.toHaveBeenCalledWith(signedOut);
    stop();
  });

  it("goes back to once a minute when the admin answers again", async () => {
    const load = answersInOrder(unavailable, unavailable, signedIn);
    const apply = vi.fn();
    const stop = watchSession(load, apply);

    await vi.advanceTimersByTimeAsync(0);
    await vi.advanceTimersByTimeAsync(5_000);
    await vi.advanceTimersByTimeAsync(10_000);
    expect(load).toHaveBeenCalledTimes(3);
    expect(apply).toHaveBeenLastCalledWith(signedIn);
    await vi.advanceTimersByTimeAsync(5_000);
    expect(load).toHaveBeenCalledTimes(3);
    await vi.advanceTimersByTimeAsync(55_000);
    expect(load).toHaveBeenCalledTimes(4);
    stop();
  });

  it("keeps checking once a minute after the session is over, until stopped", async () => {
    // A page kept for its input sees a new sign-in made in another tab
    const load = answersInOrder(signedIn, signedOut, signedIn);
    const apply = vi.fn();
    const stop = watchSession(load, apply);

    await vi.advanceTimersByTimeAsync(60_000);
    expect(apply).toHaveBeenLastCalledWith(signedOut);
    await vi.advanceTimersByTimeAsync(60_000);
    expect(apply).toHaveBeenLastCalledWith(signedIn);
    stop();
    await vi.advanceTimersByTimeAsync(10 * 60_000);
    expect(load).toHaveBeenCalledTimes(3);
  });

  it("ignores an answer that arrives after it was stopped", async () => {
    let answer: (value: SessionAnswer) => void = () => {};
    const load = vi.fn(
      () =>
        new Promise<SessionAnswer>((resolve) => {
          answer = resolve;
        }),
    );
    const apply = vi.fn();
    const stop = watchSession(load, apply);

    stop();
    answer(signedOut);
    await vi.advanceTimersByTimeAsync(60_000);
    expect(apply).not.toHaveBeenCalled();
    expect(load).toHaveBeenCalledTimes(1);
  });

  it("waits for the next check after an answer that has just arrived (CMP-06)", async () => {
    const load = answersInOrder(signedIn);
    const stop = watchSession(load, vi.fn(), {
      last: { kind: "signed-in", at: Date.now() - 1_000 },
    });

    await vi.advanceTimersByTimeAsync(58_999);
    expect(load).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1);
    expect(load).toHaveBeenCalledOnce();
    stop();
  });

  it("tries again after 5 s when the admin has just not answered", async () => {
    const load = answersInOrder(unavailable);
    const stop = watchSession(load, vi.fn(), {
      last: { kind: "unavailable", at: Date.now() },
    });

    await vi.advanceTimersByTimeAsync(4_999);
    expect(load).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1);
    expect(load).toHaveBeenCalledOnce();
    // The second failure in a row: 10 s
    await vi.advanceTimersByTimeAsync(9_999);
    expect(load).toHaveBeenCalledOnce();
    await vi.advanceTimersByTimeAsync(1);
    expect(load).toHaveBeenCalledTimes(2);
    stop();
  });

  it("checks at once after an older answer, unless asked to wait", async () => {
    const last = { kind: "signed-in" as const, at: Date.now() - 30_000 };
    const now = answersInOrder(signedIn);
    const stopNow = watchSession(now, vi.fn(), { last });
    await vi.advanceTimersByTimeAsync(0);
    expect(now).toHaveBeenCalledOnce();
    stopNow();

    const due = answersInOrder(signedIn);
    const stopDue = watchSession(due, vi.fn(), {
      last,
      waitForDue: true,
      intervalMs: 60_000,
    });
    await vi.advanceTimersByTimeAsync(29_999);
    expect(due).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1);
    expect(due).toHaveBeenCalledOnce();
    stopDue();
  });

  it("applies no outdated answer, and keeps its rhythm (CMP-07)", async () => {
    const load = vi
      .fn<() => Promise<SessionAnswer | undefined>>()
      .mockResolvedValueOnce(undefined)
      .mockResolvedValue(signedIn);
    const apply = vi.fn();
    const stop = watchSession(load, apply);

    await vi.advanceTimersByTimeAsync(0);
    expect(apply).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(60_000);
    expect(apply).toHaveBeenCalledWith(signedIn);
    stop();
  });

  it("checks a hidden tab a minute before the token ends, once a minute at least", () => {
    expect(hiddenCheckInterval(15 * 60_000)).toBe(14 * 60_000);
    expect(hiddenCheckInterval(90_000)).toBe(60_000);
  });
});
