import { createContext, useContext } from "react";

export const ClearSessionContext = createContext<(() => void) | undefined>(
  undefined,
);

/** Internal hook used by AuthWrapper to clear stale session state before redirecting. */
export const useClearSession = (): (() => void) | undefined =>
  useContext(ClearSessionContext);
