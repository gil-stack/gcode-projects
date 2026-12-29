import { Tooltip, TooltipTrigger, TooltipPopup } from "../ui/tooltip";
import { useEffect, useEffectEvent } from "react";
import { useNavigate } from "@tanstack/react-router";
import { T, useGT } from "gt-react";
import { ChartNoAxesColumnIcon } from "lucide-react";
import { resolveProviderInstanceDisplayName } from "@t3tools/client-runtime/state/provider-instance-display";
import { environmentIdsKey, refreshUsageLimits } from "@t3tools/client-runtime/state/usage";
import { useNowMinute } from "~/hooks/useNowMinute";
import { useEnvironmentProviders, useEnvironments } from "~/state/environments";
import { serverEnvironment } from "~/state/server";
import { useAtomCommand } from "~/state/use-atom-command";
import { ProviderInstanceIcon } from "../chat/ProviderInstanceIcon";
import { readUsagePagePreferences, saveUsagePagePreferences } from "../usage/usagePagePreferences";
import { currentUsageWindows, isActiveProvider } from "./projectUsage";

export function ProjectUsageFooter() {
  const gt = useGT();
  const navigate = useNavigate();
  const providers = useEnvironmentProviders();
  const { environments } = useEnvironments();
  const active = environments
    .filter((env) => env.connection.phase === "connected" && env.serverConfig?.projectArchitectV1)
    .flatMap(({ environmentId }) =>
      (providers.get(environmentId) ?? [])
        .filter(isActiveProvider)
        .map((provider) => ({ provider, environmentId })),
    );
  const targets = new Set(active.map((entry) => entry.environmentId));
  const targetKey = environmentIdsKey(targets);
  const minute = useNowMinute();
  const now = Date.parse(`${minute}:00Z`);
  const refreshProviders = useAtomCommand(serverEnvironment.refreshProviders, {
    reportFailure: false,
  });
  const refresh = useEffectEvent(() => {
    if (document.hidden) return;
    // Share the Usage page's per-environment cooldown and never force a sign-in or a probe.
    void Promise.allSettled(
      [...targets].map((environmentId) =>
        refreshUsageLimits(
          environmentId,
          () => refreshProviders({ environmentId, input: { limitsOnly: true, fresh: false } }),
          true,
        ),
      ),
    );
  });
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- read provider quotas from the server on connection and at the shared refresh cadence
  useEffect(() => {
    if (!targetKey) return;
    refresh();
    const timer = window.setInterval(() => refresh(), 5 * 60_000);
    document.addEventListener("visibilitychange", refresh);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", refresh);
    };
  }, [targetKey]);
  if (!active.length) return null;
  return (
    <footer
      aria-label={gt`Uso de proveedores activos`}
      className="flex h-9 shrink-0 items-center gap-1 border-t bg-sidebar px-2 text-xs"
    >
      <button
        type="button"
        className="flex h-7 shrink-0 items-center gap-1.5 rounded-md px-2 font-medium hover:bg-accent focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
        onClick={() => {
          saveUsagePagePreferences({ ...readUsagePagePreferences(), metric: "limits" });
          void navigate({ to: "/usage" });
        }}
      >
        <ChartNoAxesColumnIcon size={14} />
        <T>Uso</T>
      </button>
      <div className="flex min-w-0 items-center gap-1 overflow-x-auto border-l pl-1">
        {active.map(({ provider, environmentId }) => {
          const name = resolveProviderInstanceDisplayName(provider);
          const windows = currentUsageWindows(provider, now);
          const first = windows[0];
          const detail = windows.length
            ? windows.map((w) => w.label + " · " + Math.round(w.usedPercent) + "%").join("\n")
            : provider.usageLimits?.needsUsageAccess
              ? gt`Autoriza el acceso a la cuota en Uso.`
              : gt`Porcentaje de uso no disponible.`;
          return (
            <Tooltip key={JSON.stringify([environmentId, provider.instanceId])}>
              <TooltipTrigger
                render={
                  <button
                    type="button"
                    aria-description={detail}
                    onClick={() =>
                      void navigate({
                        to: "/settings/providers",
                        search: { environmentId, instanceId: provider.instanceId },
                      })
                    }
                    className="flex h-7 shrink-0 items-center gap-1.5 rounded-md px-2 hover:bg-accent focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
                  >
                    <ProviderInstanceIcon
                      driverKind={provider.driver}
                      displayName={name}
                      acpRegistryIconUrl={provider.iconUrl}
                      iconClassName="size-3.5 shrink-0"
                    />
                    <span className="max-w-32 truncate">{name}</span>
                    <span className="tabular-nums text-muted-foreground">
                      {first ? Math.round(first.usedPercent) + "%" : gt`Sin dato`}
                    </span>
                  </button>
                }
              />
              <TooltipPopup className="whitespace-pre-line">{detail}</TooltipPopup>
            </Tooltip>
          );
        })}
      </div>
    </footer>
  );
}
