import { ProviderDriverKind } from "@t3tools/contracts/providerInstance";
import { expect, it } from "vite-plus/test";
import { currentUsageWindows, isActiveProvider } from "./projectUsage";

it("shows only enabled, authenticated providers with usable models", () => {
  const active = {
    enabled: true,
    installed: true,
    status: "ready",
    auth: { status: "authenticated" },
    models: [{ slug: "demo", name: "Demo", isCustom: false, capabilities: null }],
  } as const;
  expect(isActiveProvider(active)).toBe(true);
  for (const override of [
    { enabled: false },
    { installed: false },
    { status: "disabled" },
    { status: "error" },
    { auth: { status: "unknown" } },
    { auth: { status: "unauthenticated" } },
    { models: [] },
  ] as const) {
    expect(isActiveProvider({ ...active, ...override })).toBe(false);
  }
});
it("uses the current session before weekly usage and never fabricates missing percentages", () => {
  const driver = ProviderDriverKind.make("codex");
  const checkedAt = "2026-12-01T01:00:00Z";
  const now = Date.parse(checkedAt);
  const usageLimits = {
    checkedAt,
    windows: [
      { id: "secondary", kind: "weekly", label: "Week", usedPercent: 82 },
      { id: "expired", kind: "session", label: "Expired", usedPercent: 100, resetsAt: checkedAt },
      { id: "primary", kind: "session", label: "Session", usedPercent: 0 },
    ],
  } as const;
  expect(currentUsageWindows({ driver, usageLimits }, now).map((w) => w.usedPercent)).toEqual([
    0, 82,
  ]);
  expect(currentUsageWindows({ driver }, now)).toEqual([]);
  expect(
    currentUsageWindows({ driver, usageLimits: { ...usageLimits, needsUsageAccess: true } }, now),
  ).toEqual([]);
  expect(
    currentUsageWindows(
      { driver, usageLimits: { ...usageLimits, unavailable: { reason: "probeFailed" } } },
      now,
    ),
  ).toEqual([]);
});
