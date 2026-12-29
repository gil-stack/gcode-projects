import { T, useGT } from "gt-react";
import { useNavigate } from "@tanstack/react-router";
import { CommandId } from "@t3tools/contracts/baseSchemas";
import type { ScopedThreadRef } from "@t3tools/contracts/environment";
import { scopedThreadKey } from "@t3tools/client-runtime/environment";
import { AuthOrchestrationOperateScope } from "@t3tools/contracts/auth";
import { useEnvironmentScope } from "~/state/session";
import * as Schema from "effect/Schema";
import { Columns3Icon, PanelRightIcon, PauseIcon, PlayIcon } from "lucide-react";
import { useState, type ReactNode } from "react";
import { useLocalStorage } from "~/hooks/useLocalStorage";
import { useThreadRouteRef } from "~/hooks/useThreadRouteTarget";
import { cn, randomUUID } from "~/lib/utils";
import { useQuietThreadShell, useServerConfigs } from "~/state/entities";
import { orchestrationEnvironment } from "~/state/orchestration";
import { useOrchestrationCommand } from "~/state/use-orchestration-command";
import { buildThreadRouteParams } from "~/threadRoutes";
import { ProjectsSidebar } from "./ProjectsSidebar";
import { ProjectThreadsPanel } from "./ProjectThreadsPanel";

export function useProjectsMode() {
  const [enabled, setEnabled] = useLocalStorage("gcode.projects.v1", false, Schema.Boolean);
  const configs = useServerConfigs();
  const available = [...configs.values()].some((config) => config.projectArchitectV1 === true);
  return { available, enabled: enabled && available, setEnabled };
}

const action =
  "flex min-h-8 shrink-0 items-center gap-1.5 rounded-md px-2 text-xs font-medium hover:bg-accent focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring disabled:opacity-50";

export function ProjectsEntry({ onClick }: { onClick: () => void }) {
  return (
    <button
      type="button"
      className={cn(action, "mx-2 mb-2 border bg-background")}
      onClick={onClick}
    >
      <Columns3Icon size={15} /> <T>Proyectos</T>
    </button>
  );
}

function ProjectControls({
  threadRef,
  tags,
}: {
  threadRef: ScopedThreadRef;
  tags: readonly string[];
}) {
  const gt = useGT();

  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(false);
  const dispatch = useOrchestrationCommand(orchestrationEnvironment.v2.dispatchCommand);
  const permission = useEnvironmentScope(threadRef.environmentId, AuthOrchestrationOperateScope);
  const [closing, setClosing] = useState(false);
  const shell = useQuietThreadShell(threadRef);
  const active =
    !!shell?.runningSubagentCount ||
    !!shell?.hasPendingApprovals ||
    !!shell?.hasPendingUserInput ||
    shell?.runtime?.status === "running";
  const paused = tags.includes("gcode:paused");
  const profile = tags.find((tag) => tag.startsWith("gcode:profile:")) ?? "gcode:profile:balanced";
  async function update(tag: string, tagged: boolean, stop = false) {
    if (!permission || busy) return;
    setBusy(true);
    const result = await dispatch({
      environmentId: threadRef.environmentId,
      input: {
        type: "thread.tag.set",
        threadId: threadRef.threadId,
        commandId: CommandId.make(randomUUID()),
        tag,
        tagged,
      },
    });
    if (stop && result._tag === "Success") {
      const stopped = await dispatch({
        environmentId: threadRef.environmentId,
        input: {
          type: "thread.stop",
          threadId: threadRef.threadId,
          commandId: CommandId.make(randomUUID()),
          stopDelegatedTasks: true,
        },
      });
      setClosing(stopped._tag === "Success");
      setError(stopped._tag === "Failure");
    } else {
      setClosing(false);
      setError(result._tag === "Failure");
    }
    setBusy(false);
  }
  return (
    <>
      <select
        disabled={busy || !permission}
        aria-label={gt`Prioridad`}
        value={profile}
        className="min-w-0 truncate rounded-md border bg-background px-1.5 py-1 text-xs"
        onChange={(e) => void update(e.target.value, true)}
      >
        <option value="gcode:profile:fast">
          <T>Rápido</T>
        </option>
        <option value="gcode:profile:balanced">
          <T>Equilibrado</T>
        </option>
        <option value="gcode:profile:quality">
          <T>Calidad</T>
        </option>
      </select>
      <button
        type="button"
        className={action}
        disabled={busy || !permission || (closing && active)}
        onClick={() => void update("gcode:paused", !paused)}
        aria-description={paused ? gt`Reanudar nuevas tareas` : gt`Pausar nuevas tareas`}
      >
        {paused ? <PlayIcon size={14} /> : <PauseIcon size={14} />}
        {paused ? gt`Reanudar` : gt`Pausar`}
      </button>
      {active && (
        <button
          type="button"
          disabled={busy || !permission || closing}
          className={action}
          onClick={() => void update("gcode:paused", true, true)}
        >
          {closing ? gt`Detención por confirmar` : gt`Detener proyecto`}
        </button>
      )}
      {error && (
        <span role="alert" className="text-xs text-destructive">
          <T>No se guardó el cambio.</T>
        </span>
      )}
    </>
  );
}

export function ProjectsWorkspace({
  children,
  width,
  onClassic,
}: {
  children: ReactNode;
  width: number;
  onClassic: () => void;
}) {
  const gt = useGT();

  const ref = useThreadRouteRef();
  const shell = useQuietThreadShell(ref);
  const configs = useServerConfigs();
  const root =
    ref &&
    shell &&
    !shell.lineage.parentThreadId &&
    !shell.archivedAt &&
    shell.source.tags?.includes("gcode:architect") &&
    configs.get(ref.environmentId)?.projectArchitectV1
      ? ref
      : null;
  const navigate = useNavigate();
  const [tab, setTab] = useState<"projects" | "chat" | "threads">(root ? "chat" : "projects");
  const [hidden, setHidden] = useState(false);
  const [panelWidth, setPanelWidth] = useLocalStorage("gcode.panel.width", 460, Schema.Number);
  const mobile = width < 900;
  const compact = width < 1200;
  const left = !compact || tab === "projects";
  const right = !!root && (mobile ? tab === "threads" : !hidden && (!compact || !left));
  const chat = !mobile || tab === "chat";
  function select(next: ScopedThreadRef) {
    setTab("chat");
    void navigate({ to: "/$environmentId/$threadId", params: buildThreadRouteParams(next) });
  }
  return (
    <div className="flex h-dvh w-full min-w-0 flex-col overflow-hidden bg-background text-foreground">
      {compact && (
        <nav
          aria-label={gt`Vistas del proyecto`}
          className="flex shrink-0 items-center gap-1 border-b p-1"
        >
          {(["projects", "chat", "threads"] as const).map((key, i) => (
            <button
              key={key}
              type="button"
              className={cn(action, "flex-1 justify-center", tab === key && "bg-accent")}
              aria-pressed={tab === key}
              disabled={key === "threads" && !root}
              onClick={() => {
                setTab(key);
                setHidden(false);
              }}
            >
              {["Proyectos", "Arquitecto", "Hilos"][i]}
            </button>
          ))}
        </nav>
      )}
      <div className="flex min-h-0 flex-1">
        <div
          className={cn(
            "min-h-0 shrink-0 flex-col border-r bg-sidebar",
            mobile ? "w-full" : "w-60",
            left ? "flex" : "hidden",
          )}
        >
          <ProjectsSidebar active={root} onClassic={onClassic} onSelect={select} />
        </div>
        <section
          aria-label={gt`Arquitecto`}
          className={cn(
            "min-h-0 min-w-0 flex-1 flex-col overflow-hidden",
            chat ? "flex" : "hidden",
          )}
        >
          {root && shell ? (
            <>
              <div className="flex min-h-11 shrink-0 flex-wrap items-center gap-2 border-b px-3">
                <span className="mr-auto truncate text-sm font-semibold">
                  <T>Arquitecto</T>
                </span>
                <ProjectControls
                  key={scopedThreadKey(root)}
                  threadRef={root}
                  tags={shell.source.tags ?? []}
                />
                {!mobile && (
                  <button
                    type="button"
                    aria-label={right ? gt`Ocultar hilos` : gt`Mostrar hilos`}
                    className={action}
                    onClick={() => {
                      setHidden(right);
                      setTab("chat");
                    }}
                  >
                    <PanelRightIcon size={16} />
                  </button>
                )}
              </div>
              <div className="relative flex min-h-0 flex-1 overflow-hidden [contain:layout] [&_[data-slot=sidebar-inset]]:h-full!">
                {children}
              </div>
            </>
          ) : (
            <div className="m-auto max-w-sm p-6 text-center">
              <Columns3Icon className="mx-auto mb-4 text-muted-foreground" />
              <h1 className="text-lg font-semibold">
                <T>Elige un proyecto</T>
              </h1>
              <p className="my-2 text-sm text-muted-foreground">
                <T>Crea un objetivo o elige una conversación para trabajar con su arquitecto.</T>
              </p>
              <button
                type="button"
                className={cn(action, "mx-auto mt-4 border")}
                onClick={onClassic}
              >
                <T>Volver al chat clásico</T>
              </button>
            </div>
          )}
        </section>
        {root && (
          <aside
            aria-label={gt`Hilos del proyecto`}
            className={cn("relative min-h-0 shrink-0 flex-col border-l", right ? "flex" : "hidden")}
            style={{
              width: mobile
                ? "100%"
                : Math.max(320, Math.min(panelWidth, width - (left ? 240 : 0) - 530)),
            }}
          >
            {!mobile && (
              <input
                aria-label={gt`Ancho de hilos`}
                type="range"
                min={320}
                max={600}
                value={panelWidth}
                className="absolute -left-1 top-0 z-10 h-full w-2 cursor-col-resize opacity-0 focus-visible:opacity-100 [writing-mode:vertical-lr]"
                onKeyDown={(event) => {
                  if (event.key === "ArrowLeft" || event.key === "ArrowRight") {
                    event.preventDefault();
                    setPanelWidth(
                      Math.min(
                        600,
                        Math.max(320, panelWidth + (event.key === "ArrowLeft" ? 20 : -20)),
                      ),
                    );
                  }
                }}
                onPointerDown={(event) => event.currentTarget.setPointerCapture(event.pointerId)}
                onPointerMove={(e) => {
                  if (e.currentTarget.hasPointerCapture(e.pointerId))
                    setPanelWidth(Math.max(320, Math.min(600, width - e.clientX)));
                }}
                readOnly
              />
            )}
            <ProjectThreadsPanel key={scopedThreadKey(root)} threadRef={root} />
          </aside>
        )}
      </div>
    </div>
  );
}
