import { useCallback, useEffect, useRef, useState } from "react";
import { Events } from "../Common";
import { hasUnsavedInput, useHasUnsavedInput } from "../Hooks/unsavedInput";
import type { ResponseModel, SessionInfoResponse, SessionUser } from "../Model";
import type { SessionAnswer } from "./sessionAnswer";
import {
  type LastAnswer,
  useSessionChecks,
  useSessionRequests,
} from "./sessionChecks";

/** A scheme other than http(s): "javascript:", "data:"… (FRS-23). */
const OTHER_SCHEME = /^(?!https?:)[a-z][a-z\d+.-]*:/i;

/**
 * Asks the application to go to an address (sign-in page, redirection): a
 * path, or a web address. Any other scheme is refused, whoever sent it.
 */
export const publishNavigation = (location?: string) => {
  if (!location) {
    return;
  }
  if (OTHER_SCHEME.test(location.trim())) {
    console.warn("Navigation refused: not a web address");
    return;
  }

  Events.publish("variamosNavigate", location);
};

/** The input copied or dropped, a closed session ends as any other. */
function useEndWhenInputGone(isSessionClosed: boolean, end: () => void) {
  const holdsInput = useHasUnsavedInput();
  const endRef = useRef(end);
  endRef.current = end;
  useEffect(() => {
    if (isSessionClosed && !holdsInput) endRef.current();
  }, [isSessionClosed, holdsInput]);
}

/** How long a session token lasts when the application does not say. */
export const DEFAULT_SESSION_LIFETIME_MS = 15 * 60_000;

/**
 * The session as the admin last described it. Only the admin ends a
 * session: an unavailable answer keeps the user, so that a restart of the
 * admin does not lose the work of the open pages (ADM-N09).
 *
 * Past `lifetimeMs` without an answer, the token is dead on the services:
 * the page becomes read only, and keeps its input (TRV-65). When the admin
 * says that the session is over while a form holds unsaved input, the user
 * is kept and the session is marked closed, so that the page stays until
 * the input is copied or dropped; a new sign-in, in another tab, opens it
 * again.
 *
 * When a check finds another account than the one shown (a sign-in made in
 * another tab), the page keeps the account it shows, read only, and says
 * that another account is signed in: what it shows, and what a form holds,
 * belong to the previous one (CMP-02). The same account again, or the end
 * of the session, ends that state. A sign-in made on the page itself
 * (`applySignIn`) takes the new account.
 */
export function useWatchedSession(
  getSessionInfo: () => Promise<ResponseModel<SessionInfoResponse>>,
  isPageActive: boolean,
  lifetimeMs: number = DEFAULT_SESSION_LIFETIME_MS,
) {
  const [user, setUser] = useState<SessionUser | null>(null);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [isServerUnreachable, setIsServerUnreachable] = useState(false);
  const [isPastLifetime, setIsPastLifetime] = useState(false);
  const [isSessionClosed, setIsSessionClosed] = useState(false);
  const [isAccountChanged, setIsAccountChanged] = useState(false);
  // When the admin last said that the session was open
  const confirmedAtRef = useRef(Date.now());
  const userRef = useRef<SessionUser | null>(null);
  const lastAnswerRef = useRef<LastAnswer | undefined>(undefined);
  // Read when an answer comes: a new value does not read the session again
  const lifetimeRef = useRef(lifetimeMs);
  lifetimeRef.current = lifetimeMs;
  const { loadAnswer, dropPendingAnswers } = useSessionRequests(getSessionInfo);

  const keepUser = useCallback((next: SessionUser | null) => {
    userRef.current = next;
    setUser(next);
  }, []);

  const takeAnswer = useCallback(
    (answer: SessionAnswer, mayChangeAccount: boolean) => {
      lastAnswerRef.current = { kind: answer.kind, at: Date.now() };
      setIsServerUnreachable(answer.kind === "unavailable");
      if (answer.kind === "signed-in") {
        confirmedAtRef.current = Date.now();
        setIsPastLifetime(false);
        const shown = userRef.current;
        if (!mayChangeAccount && shown && shown.id !== answer.user.id) {
          setIsAccountChanged(true);
          return;
        }
        setIsAccountChanged(false);
        setIsSessionClosed(false);
        keepUser(answer.user);
        publishNavigation(answer.redirect);
      } else if (answer.kind === "signed-out") {
        setIsPastLifetime(false);
        setIsAccountChanged(false);
        if (userRef.current && hasUnsavedInput()) {
          setIsSessionClosed(true);
        } else {
          setIsSessionClosed(false);
          keepUser(null);
        }
      } else if (Date.now() - confirmedAtRef.current >= lifetimeRef.current) {
        setIsPastLifetime(true);
      }
    },
    [keepUser],
  );

  /** An answer of a check of the session: the account shown is kept. */
  const applyAnswer = useCallback(
    (answer: SessionAnswer) => takeAnswer(answer, false),
    [takeAnswer],
  );

  /**
   * The answer after a sign-in on this page: it may be another account. A
   * check asked before it would bring back the previous state: it is dropped.
   */
  const applySignIn = useCallback(
    (answer: SessionAnswer) => {
      dropPendingAnswers();
      takeAnswer(answer, true);
    },
    [takeAnswer, dropPendingAnswers],
  );

  useEndWhenInputGone(isSessionClosed, () => {
    setIsSessionClosed(false);
    keepUser(null);
  });

  const checkSession = useSessionChecks(loadAnswer, applyAnswer, {
    isWatching: user !== null || isServerUnreachable,
    isPageActive,
    lifetimeMs,
    lastAnswerRef,
    userRef,
    setIsLoading,
  });

  /**
   * Forgets the session on this page, after a sign out: a check on the way
   * would show the user again (CMP-07).
   */
  const clearSession = useCallback(() => {
    dropPendingAnswers();
    setIsServerUnreachable(false);
    setIsPastLifetime(false);
    setIsSessionClosed(false);
    setIsAccountChanged(false);
    keepUser(null);
  }, [keepUser, dropPendingAnswers]);

  return {
    user,
    isLoading,
    setIsLoading,
    isServerUnreachable,
    isReadOnly:
      isSessionClosed ||
      isAccountChanged ||
      (isServerUnreachable && isPastLifetime),
    isSessionClosed,
    isAccountChanged,
    applySignIn,
    checkSession,
    clearSession,
  };
}
