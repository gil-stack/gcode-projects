import type { ServerProvider } from "@t3tools/contracts/server";
import { planUsageWindows, sortUsageWindows } from "@t3tools/shared/usageLimits";

export function isActiveProvider(
  provider: Pick<ServerProvider, "enabled" | "installed" | "status" | "auth" | "models">,
) {
  return (
    provider.enabled &&
    provider.installed &&
    (provider.status === "ready" || provider.status === "warning") &&
    provider.auth.status === "authenticated" &&
    provider.models.length > 0
  );
}

export function currentUsageWindows(
  { driver, usageLimits }: Pick<ServerProvider, "driver" | "usageLimits">,
  now: number,
) {
  if (
    !usageLimits ||
    usageLimits.needsUsageAccess ||
    usageLimits.unavailable ||
    usageLimits.zeroSpendCap
  )
    return [];
  const windows = planUsageWindows(driver, usageLimits.windows).filter(
    (window) =>
      (!window.resetsAt || Date.parse(window.resetsAt) > now) &&
      Number.isFinite(window.usedPercent),
  );
  const rank = { session: 0, weekly: 1, monthly: 2, other: 3 };
  return [...sortUsageWindows(driver, windows)].sort(
    (a, b) =>
      Number(Boolean(a.modelIds?.length)) - Number(Boolean(b.modelIds?.length)) ||
      rank[a.kind] - rank[b.kind],
  );
}
