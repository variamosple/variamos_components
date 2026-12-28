import { type RefObject, useCallback, useEffect, useRef } from "react";
import type { ResponseModel, SessionInfoResponse, SessionUser } from "../Model";
import {
  readSessionAnswer,
  retryDelay,
  SESSION_CHECK_INTERVAL_MS,
  type SessionAnswer,
} from "./sessionAnswer";

export const UNAVAILABLE_ANSWER: SessionAnswer = { kind: "unavailable" };

/**
 * The answer of a check, or undefined when a newer check, a sign-in or a
 * sign out came since it was asked: an older answer is never applied over a
 * newer state (CMP-07).
 */
export type CheckAnswer = SessionAnswer | undefined;

/** The last answer applied to the page, and when. */
export interface LastAnswer {
  kind: SessionAnswer["kind"];
  at: number;
}

/** An answer this recent is not asked again at once (CMP-06). */
export const FRESH_ANSWER_MS = 5_000;

/**
 * Before a session token ends, a hidden tab checks the session once, so that
 * the admin renews the token that the timers of the page still use (CMP-17).
 */
export const RENEW_BEFORE_END_MS = 60_000;

/** Time between two checks of a hidden tab, for a token of `lifetimeMs`. */
export const hiddenCheckInterval = (lifetimeMs: number) =>
  Math.max(lifetimeMs - RENEW_BEFORE_END_MS, SESSION_CHECK_INTERVAL_MS);

export interface WatchOptions {
  /** Time between two checks while the admin answers: a minute. */
  intervalMs?: number;
  /** The last answer applied: a recent one is not asked again at once. */
  last?: LastAnswer;
  /** Waits until the next check is due, even after an old answer. */
  waitForDue?: boolean;
}

/** Time before the first check, from the last answer applied. */
function firstDelay(
  next: (failures: number) => number,
  { last, waitForDue = false }: WatchOptions,
): { delay: number; failures: number } {
  if (!last) return { delay: 0, failures: 0 };
  const elapsed = Date.now() - last.at;
  if (!waitForDue && elapsed >= FRESH_ANSWER_MS) {
    return { delay: 0, failures: 0 };
  }
  const failures = last.kind === "unavailable" ? 1 : 0;
  return { delay: Math.max(0, next(failures) - elapsed), failures };
}

/**
 * Checks the session until it is stopped: once a minute (`intervalMs`) while
 * the admin answers, even to say that the session is over (a page kept for
 * its input sees a new sign-in made in another tab); after 5 s, 10 s, 20 s,
 * 40 s, then once a minute while it does not answer. The first check is at
 * once, unless an answer has just arrived. Returns the function that stops
 * the checks; an answer that arrives after it is ignored.
 */
export function watchSession(
  loadAnswer: () => Promise<CheckAnswer>,
  applyAnswer: (answer: SessionAnswer) => void,
  options: WatchOptions = {},
): () => void {
  const { intervalMs = SESSION_CHECK_INTERVAL_MS } = options;
  const next = (count: number) => (count > 0 ? retryDelay(count) : intervalMs);
  const start = firstDelay(next, options);
  let failures = start.failures;
  let stopped = false;
  let timer: ReturnType<typeof setTimeout> | undefined;

  const check = () => {
    void loadAnswer().then((answer) => {
      if (stopped) return;
      // An outdated answer: a newer one was applied, the rhythm stays
      if (answer) {
        applyAnswer(answer);
        failures = answer.kind === "unavailable" ? failures + 1 : 0;
      }
      timer = setTimeout(check, next(failures));
    });
  };

  if (start.delay > 0) {
    timer = setTimeout(check, start.delay);
  } else {
    check();
  }
  return () => {
    stopped = true;
    clearTimeout(timer);
  };
}

/**
 * The requests of GET /auth/session-info, numbered and deduplicated in flight:
 * concurrent callers share one in-flight promise (single-flight), while
 * `dropPendingAnswers` invalidates any check started before a sign-in or sign-out.
 * The latest `getSessionInfo` is kept in a ref so a new callback per render
 * does not trigger extra requests or unmount the page.
 */
export function useSessionRequests(
  getSessionInfo: () => Promise<ResponseModel<SessionInfoResponse>>,
) {
  const getSessionInfoRef = useRef(getSessionInfo);
  getSessionInfoRef.current = getSessionInfo;
  const requestRef = useRef(0);
  const inFlightRef = useRef<Promise<CheckAnswer> | null>(null);

  const loadAnswer = useCallback((): Promise<CheckAnswer> => {
    const current = inFlightRef.current;
    if (current !== null) return current;
    const request = ++requestRef.current;
    const promise = getSessionInfoRef
      .current()
      .then(readSessionAnswer, () => UNAVAILABLE_ANSWER)
      .then((answer) => (request === requestRef.current ? answer : undefined))
      .finally(() => {
        if (inFlightRef.current === promise) inFlightRef.current = null;
      });
    inFlightRef.current = promise;
    return promise;
  }, []);

  const dropPendingAnswers = useCallback(() => {
    requestRef.current++;
    inFlightRef.current = null;
  }, []);

  return { loadAnswer, dropPendingAnswers };
}

interface SessionChecks {
  /** A session is shown, or the admin did not answer yet. */
  isWatching: boolean;
  isPageActive: boolean;
  lifetimeMs: number;
  lastAnswerRef: RefObject<LastAnswer | undefined>;
  /** The account shown by the page. */
  userRef: RefObject<SessionUser | null>;
  setIsLoading: (isLoading: boolean) => void;
}

/**
 * Reads the session when the page opens, then checks it while it is
 * watched: once a minute while the tab is shown, once before the token ends
 * while it is hidden. A tab shown again checks at once, even with no session
 * (a sign-in made in another tab).
 */
export function useSessionChecks(
  loadAnswer: () => Promise<CheckAnswer>,
  applyAnswer: (answer: SessionAnswer) => void,
  {
    isWatching,
    isPageActive,
    lifetimeMs,
    lastAnswerRef,
    userRef,
    setIsLoading,
  }: SessionChecks,
) {
  useEffect(() => {
    setIsLoading(true);
    void loadAnswer()
      .then((answer) => answer && applyAnswer(answer))
      .finally(() => setIsLoading(false));
  }, [loadAnswer, applyAnswer, setIsLoading]);

  useEffect(() => {
    if (!isWatching) return;
    const last = lastAnswerRef.current;
    return watchSession(
      loadAnswer,
      applyAnswer,
      isPageActive
        ? { last }
        : {
            intervalMs: hiddenCheckInterval(lifetimeMs),
            last,
            waitForDue: true,
          },
    );
  }, [
    isWatching,
    isPageActive,
    lifetimeMs,
    loadAnswer,
    applyAnswer,
    lastAnswerRef,
  ]);

  const wasActiveRef = useRef(isPageActive);
  useEffect(() => {
    const isBack = isPageActive && !wasActiveRef.current;
    wasActiveRef.current = isPageActive;
    if (isBack && !isWatching) {
      void loadAnswer().then((answer) => answer && applyAnswer(answer));
    }
  }, [isPageActive, isWatching, loadAnswer, applyAnswer]);

  /**
   * Checks the session now, after a refusal of a service (401). Resolves to
   * true when the session is open for the account shown: the request
   * refused can then be sent again once (CMP-17).
   */
  return useCallback(
    (): Promise<boolean> =>
      loadAnswer().then((answer) => {
        if (!answer) return false;
        applyAnswer(answer);
        return (
          answer.kind === "signed-in" && userRef.current?.id === answer.user.id
        );
      }),
    [loadAnswer, applyAnswer, userRef],
  );
}
