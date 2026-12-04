import { createContext, useContext } from "react";
import type { Target } from "../Model";

export interface RouterContextProps {
  navigate: (
    path: string,
    options?: { replace?: boolean; target?: Target },
  ) => void;
  params: Record<string, string | undefined>;
  queryParams: URLSearchParams;
  pathname: string;
  basePath: string;
}

export const RouterContext = createContext<RouterContextProps | undefined>(
  undefined,
);

export const getBasePath = () =>
  document.querySelector("base")?.getAttribute("href") || "/";

/**
 * Whether the address leaves the application: a web address (http or
 * https) with a host. "javascript://…" and "data://…" are not: a router
 * that opens the absolute addresses never runs them (FRS-23).
 */
export const isAbsoluteUrl = (url: string) => /^https?:\/\/[^/]+/i.test(url);

export const useRouter = (): RouterContextProps => {
  const context = useContext(RouterContext);
  if (!context) {
    throw new Error("useRouter must be used within a RouterProvider");
  }
  return context;
};
