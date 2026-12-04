import { describe, expect, it, vi } from "vitest";
import { BUG_COMPONENTS } from "./bugComponents";
import {
  ATTACHMENT_TOO_LARGE,
  bugReportUrl,
  serverRefused,
  submitBugReport,
} from "./submitBugReport";

const report = { title: "Crash", description: "It fails", category: "Model" };

const answer = (ok: boolean, body: unknown) =>
  vi.fn<typeof fetch>(() =>
    Promise.resolve(
      new Response(JSON.stringify(body), { status: ok ? 201 : 400 }),
    ),
  );

describe("bugReportUrl", () => {
  it.each([
    "https://app.variamos.com/variamos_ms_admin/v1",
    "https://app.variamos.com/variamos_ms_admin/",
    "https://app.variamos.com/variamos_ms_admin",
  ])("puts the route next to the API of %s", (base) => {
    expect(bugReportUrl(base)).toBe(
      "https://app.variamos.com/variamos_ms_admin/bugs",
    );
  });
});

describe("submitBugReport", () => {
  it("sends the form with the session cookie and resolves to null", async () => {
    const fetchImpl = answer(true, { data: {} });

    const result = await submitBugReport(report, undefined, {
      adminApiUrl: "/v1",
      reporterEmail: "someone@example.com",
      fetchImpl,
    });

    expect(result).toBeNull();
    const [url, init] = fetchImpl.mock.calls[0] ?? [];
    expect(url).toBe("/bugs");
    expect(init?.credentials).toBe("include");
    expect(init?.headers).toBeUndefined();
    const form = init?.body;
    if (!(form instanceof FormData)) throw new Error("No form was sent");
    expect(form.get("category")).toBe("Model");
    expect(form.get("reporterEmail")).toBe("someone@example.com");
  });

  it("sends the component chosen, and none when it is not specified", async () => {
    const formOf = async (component: string) => {
      const fetchImpl = answer(true, { data: {} });
      await submitBugReport({ ...report, component }, undefined, {
        adminApiUrl: "/v1",
        fetchImpl,
      });
      const form = fetchImpl.mock.calls[0]?.[1]?.body;
      if (!(form instanceof FormData)) throw new Error("No form was sent");
      return form;
    };

    expect((await formOf("model")).get("component")).toBe("model");
    expect((await formOf("")).has("component")).toBe(false);
  });

  it("gives the message of the server when it refuses", async () => {
    const result = await submitBugReport(report, undefined, {
      adminApiUrl: "/v1",
      fetchImpl: answer(false, { errorCode: 400, message: "Title too long" }),
    });
    expect(result).toBe("Title too long");
  });

  it("gives a default message for an error code without message", async () => {
    const result = await submitBugReport(report, undefined, {
      adminApiUrl: "/v1",
      fetchImpl: answer(true, { errorCode: 500 }),
    });
    expect(result).toBe("Failed to submit bug. Please try again.");
  });

  it("gives a default message when the request fails", async () => {
    const errors = vi.spyOn(console, "error").mockReturnValue(undefined);
    const result = await submitBugReport(report, undefined, {
      adminApiUrl: "/v1",
      fetchImpl: vi.fn<typeof fetch>(() =>
        Promise.reject(new TypeError("offline")),
      ),
    });
    expect(result).toBe("Failed to submit bug. Please try again.");
    expect(errors).toHaveBeenCalledOnce();
    errors.mockRestore();
  });
});

describe("BUG_COMPONENTS", () => {
  // The admin service refuses a value outside its list (BugComponent.ts)
  it("offers the values the admin service accepts", () => {
    expect(BUG_COMPONENTS.map(({ value }) => value)).toEqual([
      "language",
      "model",
      "microservice",
      "admin",
      "other",
    ]);
  });

  it.each([
    [
      "the 413 page of the proxy",
      new Response("<html>413 Request Entity Too Large</html>", {
        status: 413,
      }),
      ATTACHMENT_TOO_LARGE,
    ],
    [
      "the JSON 413 of the admin",
      Response.json(
        { errorCode: 413, message: "File too large" },
        {
          status: 413,
        },
      ),
      ATTACHMENT_TOO_LARGE,
    ],
    [
      "a proxy error page",
      new Response("<html>Bad gateway</html>", { status: 502 }),
      serverRefused(502),
    ],
  ])("says why with %s (CMP-13)", async (_case, response, message) => {
    const consoleError = vi
      .spyOn(console, "error")
      .mockImplementation(() => undefined);
    const fetchImpl = vi.fn<typeof fetch>(() => Promise.resolve(response));

    const result = await submitBugReport(
      report,
      new File(["x"], "capture.png"),
      { adminApiUrl: "/v1", fetchImpl },
    );

    expect(result).toBe(message);
    expect(consoleError).not.toHaveBeenCalled();
    consoleError.mockRestore();
  });
});
