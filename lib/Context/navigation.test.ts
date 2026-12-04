import { afterEach, describe, expect, it, vi } from "vitest";
import { Events } from "../Common";
import { isAbsoluteUrl } from "./RouterContext";
import { publishNavigation } from "./useWatchedSession";

describe("isAbsoluteUrl (FRS-23)", () => {
  it.each([
    "https://variamos.example/app/",
    "http://localhost:3000/login",
    "HTTPS://VARIAMOS.EXAMPLE",
  ])("takes the web address %s", (url) => {
    expect(isAbsoluteUrl(url)).toBe(true);
  });

  it.each([
    "javascript://host/%0Ago()",
    "data://text/html,x",
    "ftp://files.example/x",
    "/login",
    "#/my-account",
  ])("does not take %s", (url) => {
    expect(isAbsoluteUrl(url)).toBe(false);
  });
});

describe("publishNavigation (FRS-23)", () => {
  const navigation = vi.fn();
  const onNavigate = (event: CustomEvent<string>) => navigation(event.detail);

  afterEach(() => {
    Events.unsubscribe("variamosNavigate", onNavigate);
    navigation.mockClear();
    vi.restoreAllMocks();
  });

  it("publishes a path or a web address", () => {
    Events.subscribe("variamosNavigate", onNavigate);
    publishNavigation("/login");
    publishNavigation("https://variamos.example/app/");
    expect(navigation.mock.calls).toEqual([
      ["/login"],
      ["https://variamos.example/app/"],
    ]);
  });

  it.each([
    "javascript:alert(1)",
    " javascript://host/%0Ago()",
    "data:text/html,x",
  ])("refuses %s", (location) => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    Events.subscribe("variamosNavigate", onNavigate);
    publishNavigation(location);
    expect(navigation).not.toHaveBeenCalled();
    expect(warn).toHaveBeenCalledWith("Navigation refused: not a web address");
  });
});
