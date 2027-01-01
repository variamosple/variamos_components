# @variamosple/variamos-components

React components and contexts shared by the VariaMos front ends: session management, navigation menu and header, bug reporting, real-time notifications, and shared UI helpers (paginator, confirmation modal, protected routes, unsaved-input guards).

## Install

```bash
npm install @variamosple/variamos-components
```

Peer dependencies:

- `react` and `react-dom` (`^18.3.1 || ^19.0.0`)
- `react-bootstrap` (`^2.8.0 || ^2.10.0`)
- `react-bootstrap-icons` (`^1.11.5`)
- `bootstrap` (`^5.0.0`, optional peer — install `bootstrap` and import `bootstrap/dist/css/bootstrap.min.css`, or load Bootstrap 5 CSS from a CDN)
- `socket.io-client` (`^4.8.0`, optional peer — required **only** when importing `@variamosple/variamos-components/notifications`)

Import the library stylesheet once in your application entry point:

```tsx
import "@variamosple/variamos-components/styles.css";
```

Then import from the root entry point (session + layout + UI, never pulling `socket.io-client`) or from focused subpath exports:

```tsx
import { Header, SessionProvider } from "@variamosple/variamos-components";
import { NotificationProvider } from "@variamosple/variamos-components/notifications";
```

Only the documented entry points below are part of the public contract; deep paths under `dist/` are not exported.

## Public API

Every runtime export of the package is listed below by subpath. A bidirectional test enforces that the runtime exports of each entry point match this reference exactly.

The root entry point `@variamosple/variamos-components` re-exports all symbols of `/session`, `/layout`, and `/ui`. It deliberately omits `/notifications` so front ends without notifications never pull `socket.io-client`.

### `@variamosple/variamos-components/session`

- `AuthWrapper` (`AuthWrapperProps`)
- `Credentials`
- `NotAuthorized` (`NotAuthorizedProps`)
- `ProtectedRoute` (`ProtectedRouteProps`)
- `ResponseModel`
- `SessionProvider` (`SessionProviderProps`)
- `UserRegistration`
- `useSession`
- Types only: `SessionInfoResponse`, `SessionUser`, `SignInResponse`

### `@variamosple/variamos-components/layout`

- `AnalyticsProvider` (`AnalyticsProviderProps`)
- `DEFAULT_ADMIN_API_URL`
- `DEFAULT_MAIN_CONTENT_ID`
- `Events`
- `Footer` (`FooterProps`)
- `Header` (`HeaderProps`)
- `MenuContext`
- `MenuContextProvider` (`MenuContextProviderProps`)
- `PAGE_VISIT_EVENT`
- `RouterContext` (`RouterContextProps`)
- `getBasePath`
- `isAbsoluteUrl`
- `openBugReport` (`BugReportPrefill`)
- `useMenu`
- `useRouter`
- `withPageVisit`
- Types only: `Menu`, `MenuItem`, `MenuItemBase`, `MenuOption`, `MenuSubItem`, `NavigationTarget`, `SubMenu`, `Target`

### `@variamosple/variamos-components/ui`

- `ConfirmationModal` (`ConfirmationModalProps`)
- `DISCARD_TEXTS`
- `DialogErrorBoundary`
- `DiscardInputPrompt`
- `PagedModel` *(deprecated; prefer a dedicated data-fetching library such as TanStack Query)*
- `Paginator` (`PaginatorProps`)
- `hasUnsavedInput` (`UnsavedInputQuery`)
- `isUnsavedInput`
- `pageText` (`PageTexts`, `PageLanguage`)
- `useDebouncedValue`
- `useDiscardConfirmation`
- `useHasUnsavedInput`
- `usePaginatedQuery` *(deprecated; prefer a dedicated data-fetching library such as TanStack Query)*
- `useUnsavedInput` (`UnsavedInputOptions`)

### `@variamosple/variamos-components/notifications`

Requires the optional peer dependency `socket.io-client`:

- `NotificationBell` (`NotificationBellProps`)
- `NotificationDrawer` (`NotificationDrawerProps`)
- `NotificationProvider` (`NotificationProviderProps`)
- `NotificationSettings`
- `useNotifications`
- Types only: `NotificationCounts`, `NotificationItem`, `UserNotificationPreferences`

### `@variamosple/variamos-components/styles.css`

Consolidated stylesheet for the Header skip-link/account dropdown and Footer layout. Import once in the application entry point.

## Providers

`RouterContext.Provider` goes around the application with the router of the application (`navigate`, `params`, `queryParams`, `pathname`, `basePath`), then `SessionProvider`, then `MenuContextProvider`. `NotificationProvider` (from `@variamosple/variamos-components/notifications`) is optional: inside it, `Header` automatically shows the notification bell and drawer for a signed-in user; without it, `Header` renders without notifications and `socket.io-client` is not required.

```tsx
import "@variamosple/variamos-components/styles.css";
import {
  DEFAULT_ADMIN_API_URL,
  Header,
  MenuContextProvider,
  RouterContext,
  SessionProvider,
} from "@variamosple/variamos-components";
import { NotificationProvider } from "@variamosple/variamos-components/notifications";

<RouterContext.Provider value={router}>
  <SessionProvider loginUrl="/login" getSessionInfo={getSessionInfo} requestLogout={requestLogout}>
    <MenuContextProvider requestMenu={requestMenu}>
      <NotificationProvider apiUrl={notificationsUrl} adminApiUrl={adminUrl}>
        <Header signInUrl="/login" adminApiUrl={DEFAULT_ADMIN_API_URL} />
      </NotificationProvider>
    </MenuContextProvider>
  </SessionProvider>
</RouterContext.Provider>
```

The user menu of the header has the class `variamos-header-options`; its id is generated, so tests and styles should use the class.

Since 0.8.0 the header starts with a "Skip to main content" link, hidden until it has the focus, and the logo is a link to the home of the app (`basePath`). The skip link moves the focus to the element whose id is `mainContentId` (`"main-content"` by default, exported as `DEFAULT_MAIN_CONTENT_ID`) instead of jumping to an anchor, which a hash router would read as a route. Give the main content of each page that id and `tabIndex={-1}`, for example `<main id="main-content" tabIndex={-1}>`.

The session lives in the httpOnly `authToken` cookie of the admin service: requests must send it (`credentials: "include"`, or `withCredentials` with axios). Since 0.4.0 the library never keeps the token in `localStorage`, and `SessionProvider` removes the copy that older versions kept there; a front end should not add an `Authorization` header from that storage.

Only the admin ends a session. `SessionProvider` checks `GET /auth/session-info` once a minute and clears the user only when the admin answers 401 or 403. Since 0.7.0, any other failure (no network, a 5xx while the admin restarts, a proxy error page, an error code that is not a number) keeps the user and the open page: `useSession().isServerUnreachable` becomes `true`, the check is tried again after 5 s, 10 s, 20 s, 40 s, then once a minute, and `AuthWrapper` shows a banner instead of sending the user to the sign-in page. `getSessionInfo` should therefore resolve with the status code of the admin as `errorCode` on 401 and 403; whatever it returns otherwise is read as "the admin did not answer".

## Behavior history

- **0.9.0 – 0.9.1**: accessible names for `ConfirmationModal`, the bug report modal and notification drawer; `withPageVisit` recorded alongside `AnalyticsProvider`; `MenuContextProvider` retry backoff (2 s, 5 s, 15 s); `useSession().logout()` returning a boolean; guarded guest `localStorage`; `Header` `adminApiUrl` defaulting to `/v1` (`DEFAULT_ADMIN_API_URL`); notification socket long-polling fallback, `isOffline`, trash confirmation and `restoreNotification`; bug report attachment handling and lock while submitting.
- **0.10.0 – 0.12.0**: unsaved-input protection (`useUnsavedInput`, `isUnsavedInput`, `hasUnsavedInput`, `useHasUnsavedInput`, `useDiscardConfirmation`, `DiscardInputPrompt`), read-only degraded session state (`isReadOnly`, `isSessionClosed`, `checkSession`), `<html lang>` localization (`en`, `es`, `fr`), dialog-hosted banners, `reason=session-expired` redirect query, `openBugReport`, `DialogErrorBoundary`, logout confirmation on unsaved input, and `keptOnNavigation`.
- **0.13.0 – 0.15.0**: second-factor authentication (`requestSignInMfa`, `verifySecondFactor`), dynamic bug categories (`GET /bugs/categories` with fallback), guest secret persistence, text error codes `"UNAUTHORIZED_ACCESS"` and `"FORBIDDEN"`, cross-tab account change detection (`isAccountChanged`), per-account notification access token lifecycle and reconnect backoff, guest cleanup on logout.
- **0.16.0 – 0.17.0**: stale session answer dropping, hidden-tab renewal before token expiry, `AuthWrapper` keeping forms mounted, strict `http(s)` `isAbsoluteUrl`, `Header` working without `NotificationProvider`, `ProtectedRoute` `allowedRoles` and history replacement, `GET /notifications/counts`, paginated notification drawer (`loadMore`, `hasMore`, `isLoadingMore`, `loadFailed`), single-pass notification variable interpolation, and accessible bell/card labels.
- **0.18.0**: `logout()` handling `"UNAUTHORIZED_ACCESS"` and `"FORBIDDEN"` and synchronous `clearSession` before navigation; single-flight `GET /auth/session-info`; `"variamos-session"` `BroadcastChannel` cross-tab sync; targeted 401 notification token invalidation and URL-encoded notification IDs; optional `actionError` / `clearActionError` and localized Retry in `NotificationSettings`; sanitized query errors; structural `Date` / `Set` / `Map` comparison in `isUnsavedInput`.
- **1.0.0 preparation** (see [MIGRATION.md](MIGRATION.md)): memoized `SessionProvider`, `MenuContextProvider`, and `AnalyticsProvider` context values; curated subpath exports (`/session`, `/layout`, `/ui`, `/notifications`, `/styles.css`); `socket.io-client` moved to an optional peer dependency loaded exclusively by `/notifications`; `react-bootstrap` peer widened to `^2.8.0 || ^2.10.0`; `SignInResponse` replacing `singInResponse`; `ResponseModel.errorCode` typed as `number | string`; removal of `dist/*` deep exports, `useQuery`, and internal helpers from the public API.

## Development

Requires Node 26 (`.nvmrc`, `.mise.toml`). `npm install` sets up the Git hooks: Biome and cspell on staged files before a commit, conventional commit validation, and typecheck, lint and tests before a push.

| Command | What it does |
| --- | --- |
| `npm run dev` | Demo page (`src/`), built from the library sources |
| `npm run typecheck` | Types of the library, the demo and the Vite configuration |
| `npm run lint` | Biome (shared configuration) and check that no rule is silenced in a comment |
| `npm run format` | Formats the code with Biome |
| `npm run spell` | Spelling (cspell) |
| `npm run find-deadcode` | Unused files, exports and dependencies (knip) |
| `npm test` | Unit and render tests (Vitest, jsdom, Testing Library, axe), with coverage thresholds |
| `npm run build` | Builds `dist/` (5 ESM entry points, `.d.ts` files, and `styles.css`) |
| `npm run check-package` | Verifies packed files, optional `socket.io-client` isolation in Node ESM, and `publint --strict` |

The CI runs the same commands on every pull request, and runs the tests once more with React 18 (versions locked in `ci/react-18/package-lock.json`).

The package is published to npm by hand, from `main` once the release pull request is merged: `npm publish` (with a one-time code), then tag the published commit (`git tag vX.Y.Z && git push origin vX.Y.Z`). The package is under the MIT license (`LICENSE`).

Render tests use `test/renderWithContexts.tsx`: the real session and notification providers over a fake session-info and a fake notification service, and the router and menu given by the test. `axeViolations` lists what axe finds in an element (color contrast aside: jsdom computes no style).
