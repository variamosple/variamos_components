import { act, renderHook, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import type {
  NotificationApi,
  NotificationItem,
  NotificationPage,
} from "./notificationApi";
import { useNotificationList } from "./useNotificationState";

const itemOf = (id: string): NotificationItem => ({
  id,
  templateKey: "project_created",
  variables: {},
  metadata: {},
  isRead: false,
  createdAt: "2026-12-05T10:00:00.000Z",
});

type ListAnswer = NotificationItem[] | null;

/**
 * An API whose list answers when the test says, in any order: each call
 * waits in `pending` with its page.
 */
function slowApi() {
  const pending: {
    page: NotificationPage;
    answer: (items: ListAnswer) => void;
    fail: (error: Error) => void;
  }[] = [];
  const api = {
    list: vi.fn(
      (page: NotificationPage) =>
        new Promise<ListAnswer>((answer, fail) => {
          pending.push({ page, answer, fail });
        }),
    ),
    counts: vi.fn(() => Promise.resolve(null)),
  } as unknown as NotificationApi;
  return { api, pending };
}

const shown = (result: { current: ReturnType<typeof useNotificationList> }) =>
  result.current.view.notifications.map((item) => item.id);

describe("useNotificationList (CMP-04)", () => {
  it("drops an answer that comes after a newer request of the folder", async () => {
    const { api, pending } = slowApi();
    const { result } = renderHook(() => useNotificationList(api));

    act(() => void result.current.fetchNotifications("inbox"));
    act(() => void result.current.fetchNotifications("inbox"));
    await act(async () => pending[1]?.answer([itemOf("new")]));
    await act(async () => pending[0]?.answer([itemOf("old")]));

    expect(shown(result)).toEqual(["new"]);
  });

  it("shows the trash when the inbox answers after a switch to it", async () => {
    const { api, pending } = slowApi();
    const { result } = renderHook(() => useNotificationList(api));

    act(() => void result.current.fetchNotifications("inbox"));
    act(() => void result.current.fetchNotifications("trash"));
    await act(async () => pending[1]?.answer([itemOf("t-1")]));
    await act(async () => pending[0]?.answer([itemOf("n-1")]));

    expect(shown(result)).toEqual(["t-1"]);
    act(() => void result.current.fetchNotifications("inbox"));
    // The inbox loaded before shows at once, while it is loaded again
    expect(shown(result)).toEqual(["n-1"]);
  });

  it("says a refusal and a network error instead of an empty folder", async () => {
    const { api, pending } = slowApi();
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    const { result } = renderHook(() => useNotificationList(api));

    act(() => void result.current.fetchNotifications("inbox"));
    await act(async () => pending[0]?.answer(null));
    expect(result.current.view.loadFailed).toBe(true);

    act(() => void result.current.fetchNotifications("inbox"));
    await act(async () => pending[1]?.answer([itemOf("n-1")]));
    expect(result.current.view.loadFailed).toBe(false);

    act(() => void result.current.fetchNotifications("inbox"));
    await act(async () => pending[2]?.fail(new Error("offline")));
    expect(result.current.view.loadFailed).toBe(true);
    expect(shown(result)).toEqual(["n-1"]);
  });

  it("keeps no answer of the previous account once cleared", async () => {
    const { api, pending } = slowApi();
    const { result } = renderHook(() => useNotificationList(api));

    act(() => void result.current.fetchNotifications("inbox"));
    act(() => result.current.clear());
    await act(async () => pending[0]?.answer([itemOf("n-1")]));

    expect(shown(result)).toEqual([]);
  });

  it("loads the next page of the folder shown", async () => {
    const { api, pending } = slowApi();
    const { result } = renderHook(() => useNotificationList(api));

    act(() => void result.current.fetchNotifications("trash", 1, 2));
    await act(async () => pending[0]?.answer([itemOf("t-1"), itemOf("t-2")]));
    expect(result.current.view.hasMore).toBe(true);

    act(() => void result.current.view.loadMore());
    expect(result.current.view.isLoadingMore).toBe(true);
    expect(pending[1]?.page).toEqual({ folder: "trash", page: 2, limit: 2 });
    await act(async () => pending[1]?.answer([itemOf("t-3")]));

    await waitFor(() => expect(shown(result)).toEqual(["t-1", "t-2", "t-3"]));
    expect(result.current.view.hasMore).toBe(false);
  });

  it("loads the counts, the inbox and the trash shown after a reconnection", async () => {
    const { api, pending } = slowApi();
    const { result } = renderHook(() => useNotificationList(api));

    act(() => void result.current.fetchNotifications("trash"));
    await act(async () => pending[0]?.answer([]));
    vi.mocked(api.counts).mockClear();
    act(() => void result.current.refresh());

    expect(api.counts).toHaveBeenCalledOnce();
    const folders = pending.slice(1).map(({ page }) => page.folder);
    expect(folders).toHaveLength(2);
    expect(folders).toEqual(expect.arrayContaining(["inbox", "trash"]));
  });
});
