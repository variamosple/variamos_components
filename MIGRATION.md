# Migration

What an application changes when it updates the package. The full public API reference is listed in [README.md](README.md).

## Breaking changes: 0.18 to 1.0

Version 1.0 locks down the public surface with explicit subpath exports, makes `socket.io-client` an optional peer dependency, and moves styles to an explicit CSS export. Review these points when upgrading:

1. **Import library CSS explicitly**: automatic JS-injected CSS has been removed so JavaScript entry points load cleanly in Node ESM without a CSS loader. Add a single stylesheet import to your application entry point (e.g. `src/main.tsx` or `src/index.tsx`):

   ```tsx
   import "@variamosple/variamos-components/styles.css";
   ```

2. **Notifications moved to `@variamosple/variamos-components/notifications` + optional `socket.io-client`**:
   - Applications that **do not** use notifications (such as PLE, Languages, and Laboratory) no longer install `socket.io-client` (nor `engine.io-client` / `ws`). Keep importing from `@variamosple/variamos-components` or from `@variamosple/variamos-components/session`, `/layout`, and `/ui`.
   - Applications that **do** use notifications (such as Admin) must install `socket.io-client` (`^4.8.0`) as a direct dependency and import `NotificationProvider`, `useNotifications`, `NotificationBell`, `NotificationDrawer`, and `NotificationSettings` from `@variamosple/variamos-components/notifications`. `Header` continues to render the bell and drawer automatically whenever wrapped in `NotificationProvider`.

3. **Deep `dist/*` imports removed**: `@variamosple/variamos-components/dist/*` is no longer exported. Replace any deep import (including test mocks using `dist/...`) with the root entry point or a subpath export (`/session`, `/layout`, `/ui`, `/notifications`).

4. **`singInResponse` renamed to `SignInResponse`**: replace `import type { singInResponse }` with `import type { SignInResponse }` (exported from `@variamosple/variamos-components` and `@variamosple/variamos-components/session`).

5. **`useQuery` removed from the public API; `usePaginatedQuery` / `PagedModel` deprecated**:
   - `useQuery` is now internal to `MenuContextProvider` and no longer exported. Migrate data fetching to a dedicated query library such as `@tanstack/react-query`.
   - `usePaginatedQuery` and `PagedModel` remain exported from `@variamosple/variamos-components` and `@variamosple/variamos-components/ui` in `1.x` as `@deprecated` to give consumers time to migrate.

6. **Internal constants and helpers removed from public exports**: internal text tables, retry schedules, and helpers that previously leaked through `export *` (`SESSION_TEXTS`, `SERVER_UNREACHABLE_SIGNED_IN`, `SERVER_UNREACHABLE_FIRST_LOAD`, `DIALOG_ERROR_TEXTS`, `dialogErrorReport`, `EMPTY_TRASH_QUESTION`, `emptyTrashQuestionOf`, `LIVE_UPDATES_PAUSED`, `LOAD_FAILED`, `TRASH_RETENTION_NOTE`, `bellLabelOf`, `MENU_RETRY_DELAYS_MS`, `confirmationModalDefaultProps`, `filterOfPage`, `mapToWebTarget`, `pageLanguage`, `useHasNotifications`, `usePageVisibility`, `AnalyticsContext`) are no longer exported.

7. **`ResponseModel.errorCode` widened to `number | string`**: `ResponseModel.errorCode` and `withError(errorCode, errorMessage)` now accept both numeric HTTP statuses and domain string error codes (such as `"UNAUTHORIZED_ACCESS"` and `"FORBIDDEN"`). Narrow `response.errorCode` with `typeof` if your code strictly requires a `number`.

8. **Peer dependency widened for `react-bootstrap`**: `peerDependencies["react-bootstrap"]` is now `^2.8.0 || ^2.10.0`, removing peer conflicts for React 18 applications still on `react-bootstrap` 2.8.x.

## 0.17 to 0.18

Nothing is required: all changes are backward compatible with React 18 and React 19, and the new fields on `useNotifications()` are optional. Check these points:

1. **Tests that mock `useNotifications()`**: `actionError` (`string | null`) and `clearActionError` (`() => void`) are declared optional on the context type, so existing mocks keep compiling without changes. Update mocks only if you test notification action error banners.
2. **Cross-tab session sync**: `SessionProvider` now uses the browser broadcast channel `"variamos-session"` (guarded when unavailable) to notify other tabs immediately on sign-in and sign-out. Pages holding unsaved input switch to `isReadOnly` right away instead of waiting for the next polling interval.
3. **`useQuery` and `usePaginatedQuery` errors**: raw transport error messages (e.g. `"Network Error"`, timeout strings, runtime `TypeError` text) are replaced by localized user-facing messages (`en`, `es`, `fr`). Tests asserting raw axios error strings should expect the localized message or return a domain error message from the mocked response.
4. **`isUnsavedInput` values**: Date, Set, and Map fields are now compared by value (timestamp or entries), so editing them properly flags unsaved input.

## 0.16 to 0.17

Nothing is required: `useNotifications()` gives more, and nothing it gave changes of type. Check these points:

1. **Service of the notifications**: the bell reads its count from `GET /notifications/counts` of `variamos_ms_notifications`. Deploy a version of the service that exposes that route first, or keep an older one: its 404 leaves the count of the first page, as in 0.16. The calls go through the same access token and the same rate limit (120 per minute and per user); the drawer asks the counts once per opening or change of folder.
2. **Tests of the application** that mock `useNotifications()` with a full object of its type add the new fields: `counts: null`, `hasMore: false`, `isLoadingMore: false`, `loadFailed: false`, `loadMore: vi.fn()`. A test that finds the bell by its name `"Notifications"` finds it while nothing is unread; with unread notifications, its name is `"Notifications, 3 unread"`. The name does not single the bell out: a menu entry "Notifications" of the header is a button with the same name (the admin of VariaMos has one), and `/^Notifications/` finds both. The bell is the only one of them named by its `aria-label`: look for the label, among the buttons. With Testing Library, `screen.getByLabelText(/^Notifications(, \d+ unread)?$/, { selector: "button" })`; with Playwright, `page.getByRole("button").and(page.getByLabel(/^Notifications(, \d+ unread)?$/))`.
3. **`fetchNotifications(folder, page, limit)`** keeps its signature. Page 1 replaces the list of the folder and loads the counts again; a next page is added to the list instead of replacing it.
4. **Notification texts**: a template that used a variable with a dot (`{{a.b}}`) shows it as it is; no template of VariaMos does. A missing variable shows nothing instead of `{{name}}`.

## 0.15 to 0.16

Nothing is required for an application that uses the package as the README shows, except point 8 when the `navigate` of the application relies on `isAbsoluteUrl`. Check these points:

1. **Imports**: the package declares `exports`. Import from `@variamosple/variamos-components`; the paths under `dist/` (`.../dist/Model/ResponseModel.js`, with or without `.js`) still resolve. Any other deep path (`lib/`, `src/`) is refused by Vite, webpack 5 and Node.
2. **Menus and routes**: an empty `allowedRoles` or `allowedPermissions` now asks nothing. An entry with `allowedRoles: []` and permissions was hidden from everyone; it is now shown to the users who have one of the permissions. Look for `allowedRoles: []` in the menus of the application (the admin of VariaMos uses only `allowedPermissions`).
3. **`ProtectedRoute`** calls `navigate(notAuthorizedPath, { replace: true })`. A `navigate` of the `RouterContext` that ignores its options still works; give `replace` to the router of the application (`navigate(path, { replace })` of react-router) so that "Back" skips the refused page. A test that expected `navigate("/403")` expects `navigate("/403", { replace: true })`.
4. **`checkSession()`** resolves to a boolean. A mock of `useSession` in the tests of the application should resolve one (`vi.fn().mockResolvedValue(true)`).
5. **`redirectTo`** of the sign-in page is encoded once (it was encoded twice). A sign-in page that decoded it twice by hand should decode it once; `URLSearchParams` does it.
6. **Bootstrap**: `bootstrap` 5 is an optional peer dependency. An application that loads the CSS from a CDN needs nothing; one that installs `bootstrap` gets a warning from npm if its version is not 5.
7. **`Header` without `NotificationProvider`** no longer throws; an application that added a provider only for the header may remove it if it shows no notification.
8. **`isAbsoluteUrl`** is `true` for `http:` and `https:` addresses only. It was `true` for any `scheme://host`, `javascript://x` included. An application whose `navigate` opens with `window.open` what `isAbsoluteUrl` accepts and routes the rest now routes another scheme in the router: `javascript://x%0a…` becomes a route of a hash router. Nothing runs, but nothing says that the address was refused either. The library refuses another scheme only in the redirects it asks for (sign-in page, `redirect` of the admin). The header gives the address of a menu entry, which comes from the admin, to the `navigate` of the application as it is, and so do the `variamosNavigate` events: that `navigate` must refuse the other schemes itself (`mailto:` included). The admin of VariaMos does since its update to 0.16:

   ```ts
   /** A scheme other than http(s): "javascript:", "data:", "mailto:"... */
   const OTHER_SCHEME = /^(?!https?:)[a-z][a-z\d+.-]*:/i;

   const navigateTo = (url: string, options?: { replace?: boolean; target?: string }) => {
     if (OTHER_SCHEME.test(url.trim())) {
       console.warn("Navigation refused: not a web address");
       return;
     }
     // then as before: isAbsoluteUrl(url) and another site: window.open; otherwise navigate
   };
   ```

## From 0.0.x to 0.16

For the PLE, the Laboratory and the Languages front end (`^0.0.23`, react-scripts 5, TypeScript 4.9). Checked on a copy of their `main` of 2026-12-05: with 0.16.0, `tsc --noEmit` and `react-scripts build` pass without a change of code.

1. **Update**: `npm install @variamosple/variamos-components@^0.16.0`. The peer dependencies are already met (React 18, `react-bootstrap` 2, `react-bootstrap-icons` 1); `bootstrap` is optional, the CSS from a CDN is enough. The import `@variamosple/variamos-components/dist/Context/SessionContext` of the Laboratory still resolves, to the same module as the package: better import `useSession` from the package itself.
2. **Session, in production: nothing to change.** The session is the httpOnly `authToken` cookie of the admin; keep `withCredentials: true` on every axios client. `SessionProvider` removes the `authToken` that 0.0.x kept in `localStorage`, so the interceptors that add `Authorization: Bearer` from that storage send nothing any more: remove them. In production they already sent nothing, as the admin gives the token in the cookie only.
3. **Session, in local development**: previously, a front end run alone on `localhost` against the production admin received the token in the URL (`?authToken=`, a temporary exception that has since been removed) and 0.0.x kept it in `localStorage`. 0.16 removes it from the address without keeping it: such a front end has no session on the services. Run it in the development kit (`variamos_dev_kit`: `./kit up`, then `./kit dev ple|languages-ui|laboratory-ui PORT` for hot reload), where the front ends and the admin share one origin and its cookie.
4. **Navigation**: the `RouterProvider` of the three front ends calls `isAbsoluteUrl`, which accepts `http(s)` only (point 8 above). Add the refusal of the other schemes to its `navigateTo`.
5. **`adminApiUrl` of `Header`**: give it the address of the admin API that the application already has in its configuration, such as `<Header signInUrl={...} adminApiUrl={ADMIN_API_URL} />`. "Report a problem" of the user menu did nothing with 0.0.x; it now opens a form. Without `adminApiUrl`, the form sends the report to `/bugs` at the root of the site of the page instead of the admin, and the report is lost.
6. **Nothing else to change**: `getSessionInfo` and `requestLogout` already resolve with the body of the admin (its `errorCode` on 401 and 403); the sign-in page and its `redirectTo` are those of the admin. `checkSession`, `requestSignInAsGuest`, `NotificationProvider`, `ProtectedRoute` and `allowedRoles` are not used by these front ends.
7. **What users see** (README, from 0.7.0 on): when the admin does not answer, the page stays with a banner instead of going to the sign-in page; past the lifetime of the token without an answer, the page becomes read only and keeps its input; a page whose session ended goes to the sign-in page with `reason=session-expired`; the texts of the components follow `<html lang>` (en, es, fr).
