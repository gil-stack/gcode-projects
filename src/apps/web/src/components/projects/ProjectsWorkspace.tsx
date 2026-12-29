import { T, useGT } from "gt-react";
import { useNavigate } from "@tanstack/react-router";
import { CommandId } from "@t3tools/contracts/baseSchemas";
import type { ScopedThreadRef } from "@t3tools/contracts/environment";
import { scopedThreadKey } from "@t3tools/client-runtime/environment";
import { AuthOrchestrationOperateScope } from "@t3tools/contracts/auth";
import { useEnvironmentScope } from "~/state/session";
import {
  SmartphoneIcon,
  FolderOpenIcon,
  SettingsIcon,
  PanelLeftIcon,
  PanelRightIcon,
  PauseIcon,
  PlayIcon,
} from "lucide-react";
import { useState, type CSSProperties, type ReactNode } from "react";
import { useShownThreadRouteTarget } from "~/hooks/useShownThreadRouteTarget";
import { openCommandPalette } from "~/commandPaletteBus";
import { GCODE_NAME, GCODE_DISPLAY_NAME } from "~/branding";
import { HistoryNavigationButton } from "../sidebar/SidebarChrome";
import { openThreadDevice } from "../chat/useRightPanelActions";
import { closeRightPanel } from "~/lib/closeRightPanel";
import {
  selectActiveRightPanelSurface,
  selectThreadRightPanelState,
  selectProjectDeviceSurface,
  useRightPanelStore,
} from "~/rightPanelStore";
import { cn, randomUUID } from "~/lib/utils";
import { useQuietThreadShell, useServerConfigs } from "~/state/entities";
import { orchestrationEnvironment } from "~/state/orchestration";
import { useOrchestrationCommand } from "~/state/use-orchestration-command";
import { buildThreadRouteParams } from "~/threadRoutes";
import { RESIZABLE_WIDTH_PROPERTY, useResizableWidth } from "~/hooks/useResizableWidth";
import { useProjectSidebarCollapsed } from "./useProjectSidebar";
import { RightPanelResizeHandle } from "../preview/RightPanelResizeHandle";
import { ProjectUsageFooter } from "./ProjectUsageFooter";
import { ProjectsSidebar } from "./ProjectsSidebar";
import { ProjectThreadsPanel } from "./ProjectThreadsPanel";

const action =
  "flex min-h-8 shrink-0 items-center gap-1.5 rounded-md px-2 text-xs font-medium hover:bg-accent focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring disabled:opacity-50";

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

export function ProjectsWorkspace({ children, width }: { children: ReactNode; width: number }) {
  const gt = useGT();

  const { shownTarget, modalOpen } = useShownThreadRouteTarget();
  const ref = shownTarget?.kind === "server" ? shownTarget.threadRef : null;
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
  const [collapsed, setCollapsed] = useProjectSidebarCollapsed();
  const [hidden, setHidden] = useState(false);
  const mobile = width < 900;
  const compact = width < 1200;
  const left = mobile ? tab === "projects" : !collapsed;
  const activeSurface = useRightPanelStore((state) =>
    selectActiveRightPanelSurface(state.byThreadKey, root),
  );
  const deviceOpen = activeSurface?.kind === "device";
  const right =
    !!root && (mobile ? tab === "threads" : !deviceOpen && !hidden && (!compact || !left));
  const chat = !mobile || tab === "chat";
  const maxSidebar = Math.min(520, width - (right ? 320 : 0) - 440);
  const sidebar = useResizableWidth({
    storageKey: "gcode.projects.width",
    defaultWidth: 264,
    minWidth: 210,
    maxWidth: Math.max(210, maxSidebar),
    edge: "right",
  });
  const maxPanel = Math.max(320, Math.min(600, width - (left ? sidebar.width : 0) - 440));
  const panel = useResizableWidth({
    storageKey: "gcode.panel.width",
    defaultWidth: 410,
    minWidth: 320,
    maxWidth: maxPanel,
    edge: "left",
  });
  function select(next: ScopedThreadRef) {
    if (!mobile && compact) setCollapsed(true);
    setTab("chat");
    void navigate({ to: "/$environmentId/$threadId", params: buildThreadRouteParams(next) });
  }
  function toggleDevice() {
    if (!root) return;
    if (deviceOpen) {
      closeRightPanel(root, activeSurface);
      return;
    }
    const store = useRightPanelStore.getState();
    const existing = selectProjectDeviceSurface(
      selectThreadRightPanelState(store.byThreadKey, root),
    );
    if (existing) store.activateSurface(root, existing.id);
    else openThreadDevice(root, configs.get(root.environmentId)?.settings ?? null);
  }
  const toggle = (
    <button
      type="button"
      className={action}
      aria-controls="projects-sidebar"
      aria-expanded={left}
      aria-label={left ? gt`Toggle Sidebar` : gt`Show sidebar`}
      onClick={() => setCollapsed(!collapsed)}
    >
      <PanelLeftIcon size={16} />
    </button>
  );
  const inset = { paddingLeft: "max(8px, var(--workspace-controls-left, 8px))" };
  return (
    <div className="flex h-dvh w-full min-w-0 flex-col overflow-hidden bg-background text-foreground">
      {mobile && (
        <nav
          aria-label={gt`Vistas del proyecto`}
          className="drag-region flex shrink-0 items-center gap-1 border-b p-1"
          style={{ paddingLeft: "var(--workspace-controls-left, 4px)" }}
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
          id="projects-sidebar"
          style={
            {
              [RESIZABLE_WIDTH_PROPERTY]: `${sidebar.width}px`,
              width: mobile ? "100%" : `var(${RESIZABLE_WIDTH_PROPERTY})`,
            } as CSSProperties
          }
          className={cn(
            "relative min-h-0 shrink-0 flex-col border-r bg-sidebar",
            left ? "flex" : "hidden",
          )}
        >
          {!mobile && (
            <div
              className="drag-region flex h-[var(--workspace-topbar-height)] shrink-0 items-center gap-1 pr-2"
              style={inset}
            >
              {toggle}
              <strong className="truncate text-sm font-semibold">{GCODE_NAME}</strong>
              {sidebar.width >= 244 && (
                <div className="ml-auto flex">
                  <HistoryNavigationButton direction="back" onBackdrop={false} />
                  <HistoryNavigationButton direction="forward" onBackdrop={false} />
                </div>
              )}
            </div>
          )}
          <ProjectsSidebar active={root} onSelect={select} />
          {!mobile && (
            <RightPanelResizeHandle
              handlers={sidebar.handlers}
              className="left-auto -right-1 outline-none [&>span]:left-1/2 [&>span]:translate-x-0 [&:hover>span]:bg-primary/60"
              label={gt`Resize Sidebar`}
              tabIndex={0}
              aria-valuenow={sidebar.width}
              aria-valuemin={210}
              aria-valuemax={maxSidebar}
              onKeyDown={(event) => {
                if (event.key === "ArrowLeft" || event.key === "ArrowRight") {
                  event.preventDefault();
                  sidebar.setWidth(sidebar.width + (event.key === "ArrowLeft" ? -20 : 20));
                }
              }}
            />
          )}
        </div>
        <section
          aria-label={gt`Arquitecto`}
          className={cn(
            "min-h-0 min-w-0 flex-1 flex-col overflow-hidden",
            chat ? "flex" : "hidden",
          )}
        >
          {!mobile && (
            <div
              className="drag-region flex h-[var(--workspace-topbar-height)] shrink-0 items-center gap-2 px-3"
              style={left ? undefined : inset}
            >
              {!left && toggle}
              <span className="mr-auto truncate text-sm font-semibold">
                {root && shell ? shell.title : GCODE_DISPLAY_NAME}
              </span>
              {!root && (
                <button
                  type="button"
                  className={action}
                  onClick={() => void navigate({ to: "/settings/devices" })}
                >
                  <SmartphoneIcon size={15} />
                  <T>Móvil</T>
                </button>
              )}
              {!left && (
                <button
                  type="button"
                  className={action}
                  aria-label={gt`Ajustes`}
                  onClick={() => void navigate({ to: "/settings" })}
                >
                  <SettingsIcon size={16} />
                </button>
              )}
              {root && (
                <button
                  type="button"
                  aria-label={right ? gt`Ocultar hilos` : gt`Mostrar hilos`}
                  aria-expanded={right}
                  className={action}
                  onClick={() => {
                    if (deviceOpen) closeRightPanel(root, activeSurface);
                    setHidden(right);
                    if (compact && !right) setCollapsed(true);
                    setTab("chat");
                  }}
                >
                  <PanelRightIcon size={16} />
                </button>
              )}
            </div>
          )}
          {root && shell ? (
            <>
              <div className="flex min-h-11 shrink-0 flex-wrap items-center gap-2 border-b px-3">
                <span className="truncate text-sm font-semibold">
                  <T>Arquitecto</T>
                </span>
                <button
                  type="button"
                  aria-pressed={deviceOpen}
                  onClick={toggleDevice}
                  className={cn(
                    action,
                    "mr-auto",
                    deviceOpen && "bg-accent text-accent-foreground",
                  )}
                >
                  <SmartphoneIcon size={15} />
                  <T>Móvil</T>
                </button>
                <ProjectControls
                  key={scopedThreadKey(root)}
                  threadRef={root}
                  tags={shell.source.tags ?? []}
                />
              </div>
              <div className="relative flex min-h-0 flex-1 overflow-hidden [contain:layout] [&_[data-slot=sidebar-inset]]:h-full!">
                {children}
              </div>
            </>
          ) : (
            <div className="m-auto max-w-sm p-6 text-center">
              {modalOpen && (
                <div className="absolute inset-0 -z-10 overflow-hidden">{children}</div>
              )}
              <img src="/gcode.png" alt="" className="mx-auto mb-4 size-16" />
              <h1 className="text-lg font-semibold">
                <T>Elige un proyecto</T>
              </h1>
              <p className="my-2 text-sm text-muted-foreground">
                <T>Abre una carpeta para empezar o elige un proyecto de la barra lateral.</T>
              </p>
              <button
                type="button"
                className={cn(action, "mx-auto mt-4 border bg-sidebar px-3")}
                onClick={() => openCommandPalette({ open: "add-project" })}
              >
                <FolderOpenIcon size={15} />
                <T>Abrir carpeta</T>
              </button>
            </div>
          )}
        </section>
        {root && (
          <aside
            aria-label={gt`Hilos del proyecto`}
            className={cn("relative min-h-0 shrink-0 flex-col border-l", right ? "flex" : "hidden")}
            style={
              {
                [RESIZABLE_WIDTH_PROPERTY]: `${panel.width}px`,
                width: mobile ? "100%" : `var(${RESIZABLE_WIDTH_PROPERTY})`,
                maxWidth: mobile ? "100%" : "calc(100% - 440px)",
              } as CSSProperties
            }
          >
            {!mobile && (
              <RightPanelResizeHandle
                handlers={panel.handlers}
                className="-left-1 outline-none [&>span]:left-[3px] [&>span]:translate-x-0 [&:hover>span]:bg-primary/60"
                label={gt`Ancho de hilos`}
                tabIndex={0}
                aria-valuemin={320}
                aria-valuemax={maxPanel}
                aria-valuenow={panel.width}
                onKeyDown={(event) => {
                  if (event.key === "ArrowLeft" || event.key === "ArrowRight") {
                    event.preventDefault();
                    panel.setWidth(panel.width + (event.key === "ArrowLeft" ? 20 : -20));
                  }
                }}
              />
            )}
            <ProjectThreadsPanel key={scopedThreadKey(root)} threadRef={root} />
          </aside>
        )}
      </div>
      <ProjectUsageFooter />
    </div>
  );
}
