import {
  type RefObject,
  useCallback,
  useEffect,
  useRef,
  useState,
} from "react";
import { Events } from "../Common";
import { hasUnsavedInput, useHasUnsavedInput } from "../Hooks/unsavedInput";
import type { ResponseModel, SessionInfoResponse, SessionUser } from "../Model";
import type { SessionAnswer } from "./sessionAnswer";
import {
  openSessionChannel,
  type SessionBroadcast,
  type SessionChannel,
} from "./sessionChannel";
import {
  type CheckAnswer,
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

interface SessionBroadcastHandlers {
  userRef: RefObject<SessionUser | null>;
  isDegradedRef: RefObject<boolean>;
  dropPendingAnswers: () => void;
  applyAnswer: (answer: SessionAnswer) => void;
  loadAnswer: () => Promise<CheckAnswer>;
  markAccountChanged: () => void;
}

/** Subscribes to cross-tab session events and returns a broadcaster. */
function useSessionBroadcast({
  userRef,
  isDegradedRef,
  dropPendingAnswers,
  applyAnswer,
  loadAnswer,
  markAccountChanged,
}: SessionBroadcastHandlers) {
  const channelRef = useRef<SessionChannel | null>(null);

  useEffect(() => {
    const channel = openSessionChannel((message) => {
      if (message.type === "signed-out") {
        dropPendingAnswers();
        applyAnswer({ kind: "signed-out" });
        return;
      }
      const shown = userRef.current;
      if (shown && shown.id !== message.userId) {
        dropPendingAnswers();
        markAccountChanged();
        return;
      }
      if (!shown || isDegradedRef.current) {
        dropPendingAnswers();
        void loadAnswer().then((answer) => answer && applyAnswer(answer));
      }
    });
    channelRef.current = channel;
    return () => {
      channel?.close();
      if (channelRef.current === channel) channelRef.current = null;
    };
  }, [
    userRef,
    isDegradedRef,
    dropPendingAnswers,
    applyAnswer,
    loadAnswer,
    markAccountChanged,
  ]);

  return useCallback((message: SessionBroadcast) => {
    channelRef.current?.post(message);
  }, []);
}

/** How long a session token lasts when the application does not say. */
export const DEFAULT_SESSION_LIFETIME_MS = 15 * 60_000;

/** Holds the current session state and applies answers from the admin. */
function useSessionState(lifetimeMs: number) {
  const [user, setUser] = useState<SessionUser | null>(null);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [isServerUnreachable, setIsServerUnreachable] = useState(false);
  const [isPastLifetime, setIsPastLifetime] = useState(false);
  const [isSessionClosed, setIsSessionClosed] = useState(false);
  const [isAccountChanged, setIsAccountChanged] = useState(false);
  const confirmedAtRef = useRef(Date.now());
  const userRef = useRef<SessionUser | null>(null);
  const lastAnswerRef = useRef<LastAnswer | undefined>(undefined);
  const lifetimeRef = useRef(lifetimeMs);
  lifetimeRef.current = lifetimeMs;
  const isDegradedRef = useRef(false);
  isDegradedRef.current =
    isSessionClosed || isAccountChanged || isServerUnreachable;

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

  const markAccountChanged = useCallback(() => {
    setIsServerUnreachable(false);
    setIsPastLifetime(false);
    setIsAccountChanged(true);
  }, []);

  const resetState = useCallback(() => {
    setIsServerUnreachable(false);
    setIsPastLifetime(false);
    setIsSessionClosed(false);
    setIsAccountChanged(false);
    keepUser(null);
  }, [keepUser]);

  const finishClosedSession = useCallback(() => {
    setIsSessionClosed(false);
    keepUser(null);
  }, [keepUser]);

  return {
    user,
    isLoading,
    setIsLoading,
    isServerUnreachable,
    isPastLifetime,
    isSessionClosed,
    isAccountChanged,
    userRef,
    lastAnswerRef,
    isDegradedRef,
    takeAnswer,
    markAccountChanged,
    resetState,
    finishClosedSession,
  };
}

/**
 * The session as the admin last described it. Only the admin ends a
 * session: an unavailable answer keeps the user, so that a restart of the
 * admin does not lose the work of the open pages.
 *
 * Past `lifetimeMs` without an answer, the token is dead on the services:
 * the page becomes read only, and keeps its input. When the admin says that
 * the session is over while a form holds unsaved input, the user is kept
 * and the session is marked closed, so that the page stays until the input
 * is copied or dropped; a new sign-in, in another tab, opens it again.
 *
 * When a check or a cross-tab broadcast finds another account than the one
 * shown, the page keeps the account it shows, read only, and says that
 * another account is signed in. The same account again, or the end of the
 * session, ends that state. A sign-in made on the page itself (`applySignIn`)
 * takes the new account.
 */
export function useWatchedSession(
  getSessionInfo: () => Promise<ResponseModel<SessionInfoResponse>>,
  isPageActive: boolean,
  lifetimeMs: number = DEFAULT_SESSION_LIFETIME_MS,
) {
  const {
    user,
    isLoading,
    setIsLoading,
    isServerUnreachable,
    isPastLifetime,
    isSessionClosed,
    isAccountChanged,
    userRef,
    lastAnswerRef,
    isDegradedRef,
    takeAnswer,
    markAccountChanged,
    resetState,
    finishClosedSession,
  } = useSessionState(lifetimeMs);
  const { loadAnswer, dropPendingAnswers } = useSessionRequests(getSessionInfo);

  const applyAnswer = useCallback(
    (answer: SessionAnswer) => takeAnswer(answer, false),
    [takeAnswer],
  );

  const postBroadcast = useSessionBroadcast({
    userRef,
    isDegradedRef,
    dropPendingAnswers,
    applyAnswer,
    loadAnswer,
    markAccountChanged,
  });

  const applySignIn = useCallback(
    (answer: SessionAnswer) => {
      dropPendingAnswers();
      takeAnswer(answer, true);
      if (answer.kind === "signed-in") {
        postBroadcast({ type: "signed-in", userId: answer.user.id });
      }
    },
    [takeAnswer, dropPendingAnswers, postBroadcast],
  );

  useEndWhenInputGone(isSessionClosed, finishClosedSession);

  const checkSession = useSessionChecks(loadAnswer, applyAnswer, {
    isWatching: user !== null || isServerUnreachable,
    isPageActive,
    lifetimeMs,
    lastAnswerRef,
    userRef,
    setIsLoading,
  });

  /**
   * Clears the session on this page and cancels any in-flight session check.
   * When `broadcast` is true (explicit sign-out), other tabs are notified immediately.
   */
  const clearSession = useCallback(
    (options?: { broadcast?: boolean }) => {
      dropPendingAnswers();
      resetState();
      if (options?.broadcast) {
        postBroadcast({ type: "signed-out" });
      }
    },
    [resetState, dropPendingAnswers, postBroadcast],
  );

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
