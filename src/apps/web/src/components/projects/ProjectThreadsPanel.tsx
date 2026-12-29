import { useGT, T } from "gt-react";
import { useAtomValue } from "@effect/atom-react";
import { scopeThreadRef, scopedThreadKey } from "@t3tools/client-runtime/environment";
import { threadKey } from "@t3tools/client-runtime/state/entities";
import type { EnvironmentProject } from "@t3tools/client-runtime/state/models";
import { threadFamilyRead } from "@t3tools/client-runtime/state/threads";
import { deriveThreadSubagentsOverview } from "@t3tools/client-runtime/state/thread-subagents";
import type { ScopedThreadRef } from "@t3tools/contracts/environment";
import type { ServerProvider } from "@t3tools/contracts/server";
import { useNavigate } from "@tanstack/react-router";
import {
  ArrowLeftIcon,
  BotIcon,
  CheckIcon,
  ChevronRightIcon,
  CircleIcon,
  ClockIcon,
  EyeIcon,
  FileDiffIcon,
  GitBranchIcon,
  GitForkIcon,
  ListTodoIcon,
  MessageSquareIcon,
  ShieldCheckIcon,
  TerminalIcon,
} from "lucide-react";
import {
  useId,
  useRef,
  useState,
  type KeyboardEvent as ReactKeyboardEvent,
  type ReactNode,
  type RefCallback,
} from "react";
import { appAtomRegistry } from "~/rpc/atomRegistry";
import { observeResize } from "~/lib/observeResize";
import { textDirection } from "~/textDirection";
import { cn } from "~/lib/utils";

import { ComposerHandleContext } from "../../composerHandleContext";
import type { SideChatParentPanel } from "../../lib/sideChatPane";
import { useEnvironmentProvidersIgnoringCheckedAt } from "../../state/environments";
import {
  useDescendantSubagentShells,
  useHiddenThreadKeys,
  useProjects,
  useQuietThreadProjection,
  useQuietThreadShell,
  useQuietThreadShells,
  useReopenedRemoteTasks,
} from "../../state/entities";
import { threadFamilies } from "../../state/threads";
import { buildThreadRouteParams } from "../../threadRoutes";
import { RelativeTime } from "../RelativeTime";
import ChatMarkdown from "../ChatMarkdown";
import ChatView from "../ChatView";
import { useOpenThreadFamily } from "../ThreadRouteView";
import { BackgroundThreadContext } from "../chat/backgroundThread";
import { EnvironmentSubagentAvatar } from "../chat/V2LifecycleRow";
import { Button } from "../ui/button";
import { AgentElapsed } from "../chat/AgentElapsed";
import { toSubagentElapsedInput } from "../chat/threadSubagentsPanel.logic";
import { Spinner } from "../ui/spinner";
import {
  deriveProjectThreadsContext,
  PROJECT_THREADS_GROUPS,
  projectThreadsPanelStorageKey,
  projectThreadsRowView,
  readProjectThreadsPanelState,
  writeProjectThreadsPanelState,
  type ProjectThreadsContextModel,
  type ProjectThreadsEvidenceItem,
  type ProjectThreadsGroupId,
  type ProjectThreadsPanelStoredScroll,
  type ProjectThreadsPlanCard as ProjectThreadsPlanCardModel,
  type ProjectThreadsRowView,
  type ProjectThreadsStatusTone,
  type ProjectThreadsTab,
} from "./ProjectThreadsPanel.logic";

type ProjectThreadsScrollZone = keyof ProjectThreadsPanelStoredScroll;

const PANEL_CLASS =
  "flex h-full min-h-0 w-full min-w-[320px] max-w-[460px] flex-1 flex-col border-l border-border/60 bg-background text-foreground outline-none";
const CARD_CLASS = "rounded-lg border border-border/60 bg-card/60 shadow-xs/5 dark:bg-card/45";
const MUTED_CARD_CLASS =
  "rounded-lg border border-dashed border-border/70 px-2.5 py-2 text-xs leading-4 text-muted-foreground";

function projectThreadsStatusPillClass(tone: ProjectThreadsStatusTone): string {
  switch (tone) {
    case "info":
      return "bg-info/8 text-info-foreground dark:bg-info/16";
    case "success":
      return "bg-success/8 text-success-foreground dark:bg-success/16";
    case "danger":
      return "bg-destructive/8 text-destructive-foreground dark:bg-destructive/16";
    case "muted":
      return "bg-muted text-muted-foreground";
  }
}

function projectThreadsGroupDotClass(groupId: ProjectThreadsGroupId): string {
  switch (groupId) {
    case "attention":
      return "bg-info";
    case "active":
      return "bg-info/70";
    case "waiting":
      return "bg-muted-foreground/45";
    case "completed":
      return "bg-success";
    case "failed":
      return "bg-destructive";
    case "stopped":
      return "bg-muted-foreground/30";
  }
}

function projectThreadsPlanStatusClass(status: ProjectThreadsPlanCardModel["status"]): string {
  switch (status) {
    case "active":
      return "bg-info/8 text-info-foreground dark:bg-info/16";
    case "completed":
      return "bg-success/8 text-success-foreground dark:bg-success/16";
    case "superseded":
      return "bg-muted text-muted-foreground";
    case "draft":
      return "bg-muted text-muted-foreground";
  }
}

/** Right-hand project panel: deployable threads grouped by state, and the parent's real context. */
export function ProjectThreadsPanel({ threadRef }: { readonly threadRef: ScopedThreadRef }) {
  return <ProjectThreadsPanelContent key={scopedThreadKey(threadRef)} threadRef={threadRef} />;
}

function ProjectThreadsPanelContent({ threadRef }: { readonly threadRef: ScopedThreadRef }) {
  const gt = useGT();

  const { environmentId, threadId } = threadRef;
  const navigate = useNavigate();
  const storageKey = projectThreadsPanelStorageKey(threadRef);
  const [initialState] = useState(() => readProjectThreadsPanelState(storageKey));
  const [tab, setTab] = useState<ProjectThreadsTab>(initialState.tab);
  const completedListId = useId();
  const [completedOpen, setCompletedOpen] = useState(initialState.completedOpen);
  const [selectedKey, setSelectedKey] = useState<string | null>(initialState.selectedKey);
  const scrollPositionsRef = useRef<ProjectThreadsPanelStoredScroll>(initialState.scroll);
  const pendingFocusKeyRef = useRef<string | null>(null);
  const focusDetail = useRef(false);
  const restoreList = (list: HTMLDivElement | null, zone: "threads" | "completed") => {
    if (!list) return;
    const top = scrollPositionsRef.current[zone];
    list.scrollTop = top;
    if (pendingFocusKeyRef.current !== null) {
      for (const item of list.querySelectorAll<HTMLElement>("[data-project-threads-row]")) {
        if (item.dataset.projectThreadsRow === pendingFocusKeyRef.current) {
          item.focus({ preventScroll: true });
          item.scrollIntoView({ block: "nearest" });
          pendingFocusKeyRef.current = null;
          return;
        }
      }
    }
    // The usage footer can mount after the list and reduce its viewport on reload.
    const clamped = list.scrollTop;
    if (clamped >= top || !list.clientHeight) return;
    const initialHeight = list.clientHeight;
    const stop = observeResize(list, () => {
      if (list.clientHeight === initialHeight) return;
      stop();
      if (list.scrollTop === clamped) list.scrollTop = top;
    });
    return stop;
  };
  const contextScrollRef = (node: HTMLDivElement | null) => {
    if (node) node.scrollTop = scrollPositionsRef.current.context;
  };
  const detailScrollRef = (node: HTMLDivElement | null) => {
    if (node) node.scrollTop = scrollPositionsRef.current.detail;
  };
  const detailBackRef = (node: HTMLButtonElement | null) => {
    if (node && focusDetail.current) {
      focusDetail.current = false;
      node.focus({ preventScroll: true });
    }
  };

  useOpenThreadFamily(threadRef, true);
  const familyReadState = threadFamilyRead(
    useAtomValue(threadFamilies.familyAtom(environmentId, threadId)),
  );
  const projection = useQuietThreadProjection(threadRef)?.projection ?? null;
  const currentShell = useQuietThreadShell(threadRef);
  const descendantShells = useDescendantSubagentShells(threadRef);
  const threads = useQuietThreadShells();
  const providersByEnvironment = useEnvironmentProvidersIgnoringCheckedAt();
  const hiddenKeys = useHiddenThreadKeys();
  const allProjects = useProjects();
  const reopenedRemoteTasks = useReopenedRemoteTasks(threadRef);

  const currentThread = projection?.thread ?? currentShell?.source ?? null;
  const overview = deriveThreadSubagentsOverview({
    currentThreadId: threadId,
    projection,
    shells: descendantShells,
    projectLaunches: currentThread
      ? { projectId: currentThread.projectId, environmentId, threads }
      : undefined,
    reopenedRemoteTaskIds: reopenedRemoteTasks,
    isThreadHidden: (targetId) => hiddenKeys.has(threadKey({ environmentId, threadId: targetId })),
    childShellsComplete: familyReadState === "settled",
  });

  const projectsById = new Map<string, EnvironmentProject>();
  for (const project of allProjects) {
    if (project.environmentId === environmentId) projectsById.set(project.id, project);
  }
  const currentProject =
    currentThread?.projectId !== undefined ? projectsById.get(currentThread.projectId) : undefined;
  const providers = providersByEnvironment.get(environmentId);
  const providersByInstanceId = new Map<string, ServerProvider>();
  for (const provider of providers ?? []) {
    providersByInstanceId.set(provider.instanceId, provider);
  }

  const rowViews = overview.rows.map((row) =>
    projectThreadsRowView(row, {
      environmentId,
      providersByInstanceId,
      projectsById,
      currentThread,
      currentProject,
    }),
  );
  const completed = rowViews.filter((view) => view.groupId === "completed");
  const openCount = rowViews.length - completed.length;
  const groupedViews = PROJECT_THREADS_GROUPS.map((group) => ({
    group,
    views: rowViews.filter((view) => view.groupId === group.id),
  })).filter((entry) => entry.views.length > 0);
  const selectedView =
    selectedKey !== null ? (rowViews.find((view) => view.key === selectedKey) ?? null) : null;

  const contextModel = tab === "context" ? deriveProjectThreadsContext(projection) : null;

  const workspaceRoot = currentThread?.worktreePath ?? currentProject?.workspaceRoot;

  const loadingEmpty =
    rowViews.length === 0 &&
    (familyReadState === "pending" ||
      (familyReadState !== "failed" &&
        ((currentShell?.runningSubagentCount ?? 0) > 0 ||
          (currentShell?.pendingBackgroundTasks.some((task) => task.kind === "subagent") ??
            false))));

  const remember = (nextTab: ProjectThreadsTab, key: string | null, expanded = completedOpen) => {
    setCompletedOpen(expanded);
    setTab(nextTab);
    setSelectedKey(key);
    writeProjectThreadsPanelState(storageKey, {
      tab: nextTab,
      completedOpen: expanded,
      selectedKey: key,
      scroll: scrollPositionsRef.current,
    });
  };
  const handleScroll = (zone: ProjectThreadsScrollZone, top: number) => {
    scrollPositionsRef.current = { ...scrollPositionsRef.current, [zone]: top };
    writeProjectThreadsPanelState(storageKey, {
      tab,
      completedOpen,
      selectedKey,
      scroll: scrollPositionsRef.current,
    });
  };
  const closeDetail = () => {
    if (selectedKey === null) return;
    pendingFocusKeyRef.current = selectedKey;
    remember("threads", null, completedOpen || selectedView?.groupId === "completed");
  };

  const openDetail = (key: string) => {
    pendingFocusKeyRef.current = null;
    focusDetail.current = true;
    remember("threads", key);
  };

  const handleKeyDownCapture = (event: ReactKeyboardEvent<HTMLDivElement>) => {
    if (event.key !== "Escape" || selectedKey === null) return;
    if (event.defaultPrevented) return;
    const target = event.target;
    if (
      target instanceof Element &&
      target.closest(
        '[role="dialog"],[role="alertdialog"],[role="menu"],[data-slot="popover-content"]',
      ) !== null
    ) {
      return;
    }
    event.preventDefault();
    event.stopPropagation();
    closeDetail();
  };

  const refresh = () => {
    threadFamilies.refresh(appAtomRegistry, environmentId, threadId);
  };
  const openFullThread = (targetRef: ScopedThreadRef) => {
    // The diff panel and terminal drawer live on the full thread view, as in WorkflowThreadPane.
    void navigate({
      to: "/$environmentId/$threadId",
      params: buildThreadRouteParams(targetRef),
    });
  };

  return (
    <div
      data-testid="project-threads-panel"
      data-project-threads-ref={`${environmentId}:${threadId}`}
      className={PANEL_CLASS}
      onKeyDownCapture={handleKeyDownCapture}
    >
      {selectedView !== null ? (
        <ProjectThreadsDetail
          view={selectedView}
          threadRef={threadRef}
          onBack={closeDetail}
          backButtonRef={detailBackRef}
          detailScrollRef={detailScrollRef}
          onScroll={handleScroll}
          openFullThread={openFullThread}
        />
      ) : (
        <>
          <ProjectThreadsHeader
            tab={tab}
            rowCount={openCount}
            onTabChange={(next) => remember(next, null)}
          />
          {tab === "threads" ? (
            rowViews.length === 0 ? (
              <ProjectThreadsEmptyState
                loading={loadingEmpty}
                failed={familyReadState === "failed"}
                onRetry={refresh}
              />
            ) : (
              <div
                ref={(node) => restoreList(node, "threads")}
                data-testid="project-threads-list-scroll"
                onScroll={(event) => handleScroll("threads", event.currentTarget.scrollTop)}
                className={cn(
                  "min-h-0 flex-1 overflow-y-auto overscroll-contain [scrollbar-width:thin]",
                  (openCount > 0 || familyReadState === "failed") && "px-1.5 pt-1.5 pb-2",
                )}
              >
                {openCount === 0 && !completedOpen && familyReadState === "settled" ? (
                  <p className="flex h-full items-center justify-center px-3 text-sm text-muted-foreground">
                    <T>Sin hilos pendientes</T>
                  </p>
                ) : null}
                <div
                  role="list"
                  aria-label={gt`Hilos del proyecto`}
                  className="flex flex-col gap-2"
                >
                  {groupedViews.map(({ group, views }) => (
                    <section key={group.id} aria-label={group.label} className="flex flex-col">
                      <div className="flex items-center gap-1.5 px-2 pt-0.5 pb-1">
                        <span
                          aria-hidden
                          className={cn(
                            "size-1.5 shrink-0 rounded-full",
                            projectThreadsGroupDotClass(group.id),
                          )}
                        />
                        <h3 className="text-2xs font-semibold tracking-wide text-muted-foreground uppercase">
                          {group.label}
                        </h3>
                        <span className="ml-auto text-2xs tabular-nums text-muted-foreground/75">
                          {views.length}
                        </span>
                      </div>
                      <div className="flex flex-col gap-0.5">
                        {views.map((view) => (
                          <ProjectThreadsRow
                            key={view.key}
                            view={view}
                            environmentId={environmentId}
                            onOpen={openDetail}
                          />
                        ))}
                      </div>
                    </section>
                  ))}
                </div>
                {familyReadState === "failed" ? (
                  <div className="mx-1 mt-2 flex items-center justify-between gap-2 rounded-lg border border-border/60 px-2.5 py-1.5 text-xs text-muted-foreground">
                    <span className="min-w-0 truncate">
                      <T>No se pudieron cargar todos los hilos</T>
                    </span>
                    <Button size="xs" variant="outline" onClick={refresh}>
                      <T>Reintentar</T>
                    </Button>
                  </div>
                ) : null}
              </div>
            )
          ) : (
            <ProjectThreadsContextView
              model={contextModel}
              loading={projection === null && familyReadState !== "failed"}
              failed={projection === null && familyReadState === "failed"}
              threadRef={threadRef}
              cwd={workspaceRoot}
              scrollRef={contextScrollRef}
              onScroll={handleScroll}
            />
          )}
          {tab === "threads" && completed.length > 0 ? (
            <section
              className={cn(
                "flex min-h-0 flex-col border-t border-border/70 bg-sidebar",
                (openCount > 0 || familyReadState === "failed") && "max-h-[50%]",
              )}
            >
              <button
                type="button"
                id={completedListId + "-toggle"}
                aria-expanded={completedOpen}
                aria-controls={completedListId}
                onClick={() => remember("threads", null, !completedOpen)}
                className="flex h-9 w-full shrink-0 items-center gap-1 px-3.5 text-xs font-semibold text-muted-foreground hover:bg-accent/55 hover:text-foreground focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring/70"
              >
                <T>Completados</T>
                <ChevronRightIcon
                  aria-hidden
                  className={cn("size-3.5", completedOpen && "rotate-90")}
                />
                <span className="ml-auto font-normal tabular-nums">{completed.length}</span>
              </button>
              <div
                id={completedListId}
                aria-labelledby={completedListId + "-toggle"}
                hidden={!completedOpen}
                role="list"
                ref={(node) => (completedOpen ? restoreList(node, "completed") : undefined)}
                onScroll={(event) => handleScroll("completed", event.currentTarget.scrollTop)}
                className="min-h-0 overflow-y-auto overscroll-contain px-1.5 pb-1.5 [scrollbar-width:thin]"
              >
                {completedOpen &&
                  completed.map((view) => (
                    <ProjectThreadsRow
                      key={view.key}
                      view={view}
                      environmentId={environmentId}
                      onOpen={openDetail}
                    />
                  ))}
              </div>
            </section>
          ) : null}
        </>
      )}
    </div>
  );
}

function ProjectThreadsHeader(props: {
  readonly tab: ProjectThreadsTab;
  readonly rowCount: number;
  readonly onTabChange: (tab: ProjectThreadsTab) => void;
}) {
  const gt = useGT();

  const tabClass = (active: boolean) =>
    cn(
      "inline-flex h-6.5 cursor-pointer items-center gap-1.5 rounded-md border-0 px-2.5 text-xs font-medium outline-none transition-colors focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring/70",
      active
        ? "bg-background text-foreground shadow-xs"
        : "bg-transparent text-muted-foreground hover:text-foreground",
    );
  return (
    <div className="flex h-10 shrink-0 items-center gap-2 border-b border-border/60 px-2.5">
      <div
        role="tablist"
        aria-label={gt`Panel de hilos del proyecto`}
        className="inline-flex min-w-0 items-center gap-0.5 rounded-lg border border-border/60 bg-muted/40 p-0.5"
      >
        <button
          type="button"
          role="tab"
          aria-selected={props.tab === "threads"}
          data-testid="project-threads-tab-threads"
          className={tabClass(props.tab === "threads")}
          onClick={() => props.onTabChange("threads")}
        >
          <BotIcon aria-hidden className="size-3.5" />
          <T>Hilos</T>
          {props.rowCount > 0 ? (
            <span
              className={cn(
                "rounded-full px-1 text-2xs leading-4 tabular-nums",
                props.tab === "threads"
                  ? "bg-muted text-muted-foreground"
                  : "bg-background/60 text-muted-foreground/80",
              )}
            >
              {props.rowCount}
            </span>
          ) : null}
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={props.tab === "context"}
          data-testid="project-threads-tab-context"
          className={tabClass(props.tab === "context")}
          onClick={() => props.onTabChange("context")}
        >
          <ListTodoIcon aria-hidden className="size-3.5" />
          <T>Contexto</T>
        </button>
      </div>
    </div>
  );
}

function ProjectThreadsEmptyState(props: {
  readonly loading: boolean;
  readonly failed: boolean;
  readonly onRetry: () => void;
}) {
  const gt = useGT();

  return (
    <div className="flex min-h-0 flex-1 flex-col items-center justify-center gap-2 p-6 text-center">
      {props.loading ? (
        <>
          <Spinner size="sm" />
          <p className="text-xs text-muted-foreground">
            <T>Cargando hilos…</T>
          </p>
        </>
      ) : (
        <>
          <BotIcon aria-hidden className="size-6 text-muted-foreground/50" />
          <p className="text-sm font-medium">
            {props.failed ? gt`No se pudieron cargar los hilos` : gt`Aún no hay hilos`}
          </p>
          <p className="max-w-56 text-xs leading-4 text-muted-foreground">
            {props.failed
              ? gt`Revisa la conexión con el entorno e inténtalo de nuevo.`
              : gt`Los hilos delegados y subagentes de este objetivo aparecerán aquí.`}
          </p>
          {props.failed ? (
            <Button size="xs" variant="outline" onClick={props.onRetry}>
              <T>Reintentar</T>
            </Button>
          ) : null}
        </>
      )}
    </div>
  );
}

function ProjectThreadStatus({ view }: { readonly view: ProjectThreadsRowView }) {
  const { row, attention } = view;
  const running = attention === null && row.status === "running";
  const completed = attention === null && row.status === "completed";
  return (
    <span
      className={cn(
        "ml-auto inline-flex shrink-0 items-center gap-1 rounded-full px-1.5 py-px text-2xs leading-4 font-medium",
        projectThreadsStatusPillClass(view.statusTone),
      )}
    >
      {running ? (
        <Spinner aria-hidden size="xs" />
      ) : completed ? (
        <CheckIcon aria-hidden className="size-3" />
      ) : attention || row.status === "waiting" || row.status === "pending" ? (
        <ClockIcon aria-hidden className="size-3" />
      ) : null}
      {view.statusLabel}
      {running || (completed && row.completedAt !== null) ? (
        <AgentElapsed agent={toSubagentElapsedInput(row)} compact />
      ) : null}
    </span>
  );
}

function ProjectThreadsRow(props: {
  readonly view: ProjectThreadsRowView;
  readonly environmentId: ScopedThreadRef["environmentId"];
  readonly onOpen: (key: string) => void;
}) {
  const { view, environmentId } = props;
  const row = view.row;
  const failed = row.status === "failed";
  return (
    <button
      type="button"
      role="listitem"
      data-project-threads-row={view.key}
      data-testid={`project-threads-row-${view.key}`}
      onClick={() => props.onOpen(view.key)}
      className="group/thread-row flex w-full cursor-pointer items-start gap-2.5 rounded-lg border border-transparent bg-transparent px-2 py-2 text-left outline-none transition-colors hover:bg-accent/55 focus-visible:bg-accent/55 focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-inset focus-visible:ring-ring/70"
    >
      <span className="mt-0.5 flex size-6 shrink-0 items-center justify-center">
        {view.providerInstanceId !== undefined ? (
          <EnvironmentSubagentAvatar
            environmentId={environmentId}
            providerInstanceId={view.providerInstanceId}
            driver={view.driver}
            remote={row.subagent?.remoteChild}
            status={row.status}
          />
        ) : (
          <span className="flex size-6 items-center justify-center rounded-full border border-border/70 bg-muted">
            <BotIcon aria-hidden className="size-3.5 text-muted-foreground" />
          </span>
        )}
      </span>
      <span className="min-w-0 flex-1">
        <span className="flex min-w-0 items-center gap-1.5">
          <span
            className="min-w-0 truncate text-sm leading-5 font-medium text-foreground"
            dir={textDirection(view.title)}
          >
            {view.title}
          </span>
          {view.isWorkflow || row.childCount > 0 ? (
            <span className="inline-flex shrink-0 items-center gap-0.5 text-2xs text-muted-foreground">
              <GitForkIcon aria-hidden className="size-3" />
              {row.childCount > 0 ? <span className="tabular-nums">{row.childCount}</span> : null}
            </span>
          ) : null}
          <ProjectThreadStatus view={view} />
        </span>
        <span className="mt-0.5 flex min-w-0 items-center gap-1.5 text-2xs leading-4 text-muted-foreground">
          {view.modelLabel !== null ? (
            <span className="max-w-[48%] truncate">{view.modelLabel}</span>
          ) : (
            <span className="shrink-0">
              <T>Modelo no reportado</T>
            </span>
          )}
          {view.effortLabel !== null ? (
            <span className="shrink-0 rounded bg-muted px-1 py-px text-3xs leading-3.5 font-medium text-muted-foreground">
              {view.effortLabel}
            </span>
          ) : null}
          {view.branchLabel !== null ? (
            <span className="inline-flex min-w-0 items-center gap-0.5 font-mono text-2xs">
              <GitBranchIcon aria-hidden className="size-2.5 shrink-0" />
              <span className="truncate">{view.branchLabel}</span>
            </span>
          ) : null}
          {view.updatedAtIso !== null ? (
            <span className="ml-auto shrink-0 whitespace-nowrap tabular-nums text-muted-foreground/70">
              <RelativeTime timestamp={view.updatedAtIso} />
            </span>
          ) : null}
        </span>
        {view.preview ? (
          <span
            className={cn(
              "mt-0.5 line-clamp-2 text-xs leading-4",
              failed ? "text-destructive/85" : "text-muted-foreground/90",
            )}
            dir="auto"
          >
            {view.preview}
          </span>
        ) : null}
      </span>
      <ChevronRightIcon
        aria-hidden
        className="mt-1 size-3.5 shrink-0 text-muted-foreground/35 transition-colors group-hover/thread-row:text-muted-foreground/70"
      />
    </button>
  );
}

function ProjectThreadsContextView(props: {
  readonly model: ProjectThreadsContextModel | null;
  readonly loading: boolean;
  readonly failed: boolean;
  readonly threadRef: ScopedThreadRef;
  readonly cwd: string | undefined;
  readonly scrollRef: RefCallback<HTMLDivElement>;
  readonly onScroll: (zone: ProjectThreadsScrollZone, top: number) => void;
}) {
  const gt = useGT();

  if (props.model === null) {
    return (
      <div className="flex min-h-0 flex-1 flex-col items-center justify-center gap-2 p-6 text-center">
        {props.loading ? (
          <>
            <Spinner size="sm" />
            <p className="text-xs text-muted-foreground">
              <T>Cargando contexto…</T>
            </p>
          </>
        ) : (
          <>
            <ListTodoIcon aria-hidden className="size-6 text-muted-foreground/50" />
            <p className="text-sm font-medium">
              {props.failed ? gt`No se pudo cargar el contexto` : gt`Sin contexto todavía`}
            </p>
            <p className="max-w-56 text-xs leading-4 text-muted-foreground">
              {props.failed
                ? gt`No se pudo cargar el contexto.`
                : gt`Cuando el objetivo genere un plan, decisiones o evidencia, aparecerán aquí.`}
            </p>
          </>
        )}
      </div>
    );
  }
  const { model } = props;
  const evidenceCount = model.checkpoints.length + model.fileChanges.length + model.commands.length;
  return (
    <div
      ref={props.scrollRef}
      data-testid="project-threads-context-scroll"
      onScroll={(event) => props.onScroll("context", event.currentTarget.scrollTop)}
      className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-2.5 pt-3 pb-4 [scrollbar-width:thin]"
    >
      <div className="flex flex-col gap-4">
        <ProjectThreadsSection
          title={gt`Plan`}
          icon={<ListTodoIcon aria-hidden className="size-3" />}
          count={model.plans.length}
        >
          {model.plans.length === 0 ? (
            <p className={MUTED_CARD_CLASS}>
              <T>El arquitecto aún no ha registrado un plan.</T>
            </p>
          ) : (
            model.plans.map((plan) => (
              <ProjectThreadsPlanCard
                key={plan.id}
                plan={plan}
                threadRef={props.threadRef}
                cwd={props.cwd}
              />
            ))
          )}
        </ProjectThreadsSection>

        <ProjectThreadsSection
          title={gt`Decisiones`}
          icon={<ShieldCheckIcon aria-hidden className="size-3" />}
          count={model.decisions.length}
        >
          {model.decisions.length === 0 ? (
            <p className={MUTED_CARD_CLASS}>
              <T>Aún no hay decisiones registradas.</T>
            </p>
          ) : (
            model.decisions.map((decision) => (
              <article
                key={decision.id}
                className={cn(CARD_CLASS, "flex items-start gap-2 px-2.5 py-2")}
              >
                <span className="mt-0.5 flex size-5 shrink-0 items-center justify-center rounded-md bg-muted/70 text-muted-foreground">
                  {decision.kind === "approval" ? (
                    <ShieldCheckIcon aria-hidden className="size-3" />
                  ) : (
                    <MessageSquareIcon aria-hidden className="size-3" />
                  )}
                </span>
                <div className="min-w-0 flex-1">
                  <div className="flex items-start gap-2">
                    <p className="min-w-0 flex-1 text-xs leading-4 font-medium break-words text-foreground">
                      {decision.label}
                    </p>
                    {decision.timestamp !== null ? (
                      <span className="shrink-0 text-2xs tabular-nums text-muted-foreground/70">
                        <RelativeTime timestamp={decision.timestamp} />
                      </span>
                    ) : null}
                  </div>
                  <p className="mt-0.5 text-xs leading-4 break-words whitespace-pre-wrap text-muted-foreground">
                    {decision.detail}
                  </p>
                </div>
              </article>
            ))
          )}
        </ProjectThreadsSection>

        <ProjectThreadsSection
          title={gt`Evidencia`}
          icon={<ShieldCheckIcon aria-hidden className="size-3" />}
          count={evidenceCount}
        >
          {evidenceCount === 0 ? (
            <p className={MUTED_CARD_CLASS}>
              <T>Aún no hay pruebas o cambios registrados.</T>
            </p>
          ) : (
            <div className="flex flex-col gap-2.5">
              {model.checkpoints.length > 0 ? (
                <ProjectThreadsEvidenceGroup
                  label={gt`Puntos de control`}
                  items={model.checkpoints}
                />
              ) : null}
              {model.fileChanges.length > 0 ? (
                <ProjectThreadsEvidenceGroup
                  label={gt`Archivos modificados`}
                  items={model.fileChanges}
                />
              ) : null}
              {model.commands.length > 0 ? (
                <ProjectThreadsEvidenceGroup label={gt`Comandos`} items={model.commands} />
              ) : null}
            </div>
          )}
        </ProjectThreadsSection>
      </div>
    </div>
  );
}

function ProjectThreadsSection(props: {
  readonly title: string;
  readonly icon: ReactNode;
  readonly count: number;
  readonly children: ReactNode;
}) {
  return (
    <section className="flex flex-col gap-1.5">
      <div className="flex items-center gap-1.5 px-0.5">
        <span className="flex size-5 shrink-0 items-center justify-center rounded-md bg-muted/70 text-muted-foreground">
          {props.icon}
        </span>
        <h3 className="text-2xs font-semibold tracking-wide text-muted-foreground uppercase">
          {props.title}
        </h3>
        {props.count > 0 ? (
          <span className="ml-auto text-2xs tabular-nums text-muted-foreground/75">
            {props.count}
          </span>
        ) : null}
      </div>
      {props.children}
    </section>
  );
}

function ProjectThreadsPlanCard(props: {
  readonly plan: ProjectThreadsPlanCardModel;
  readonly threadRef: ScopedThreadRef;
  readonly cwd: string | undefined;
}) {
  const gt = useGT();

  const { plan } = props;
  return (
    <article className={cn(CARD_CLASS, "px-2.5 py-2")}>
      <div className="flex items-start gap-2">
        <div className="min-w-0 flex-1">
          <h4 className="text-xs leading-4 font-medium break-words text-foreground">
            {plan.title}
          </h4>
          <p className="mt-0.5 text-2xs text-muted-foreground">
            {plan.kind === "proposed_plan" ? gt`Plan propuesto` : gt`Lista de tareas`}
          </p>
        </div>
        <span
          className={cn(
            "shrink-0 rounded-full px-1.5 py-px text-2xs leading-4 font-medium",
            projectThreadsPlanStatusClass(plan.status),
          )}
        >
          {plan.statusLabel}
        </span>
      </div>
      {plan.kind === "todo_list" ? (
        <ol className="mt-2 flex flex-col gap-1">
          {plan.steps.length === 0 ? (
            <li className="text-xs text-muted-foreground">
              <T>Sin pasos registrados.</T>
            </li>
          ) : (
            plan.steps.map((step) => (
              <li
                key={step.id}
                className="flex items-start gap-1.5 text-xs leading-4 text-foreground/85"
              >
                {step.status === "completed" ? (
                  <CheckIcon aria-hidden className="mt-0.5 size-3 shrink-0 text-success" />
                ) : step.status === "running" ? (
                  <ClockIcon aria-hidden className="mt-0.5 size-3 shrink-0 text-info" />
                ) : (
                  <CircleIcon
                    aria-hidden
                    className="mt-0.5 size-3 shrink-0 text-muted-foreground/50"
                  />
                )}
                <span
                  className={cn(
                    "min-w-0 flex-1 break-words",
                    step.status === "completed" && "text-muted-foreground line-through",
                  )}
                >
                  {step.text}
                </span>
                <span className="sr-only">{step.statusLabel}</span>
              </li>
            ))
          )}
        </ol>
      ) : plan.markdown !== null ? (
        <div className="mt-2 max-h-56 overflow-y-auto rounded-md border border-border/50 bg-background/60 px-2.5 py-2 [scrollbar-width:thin]">
          <ChatMarkdown
            text={plan.markdown}
            cwd={props.cwd}
            environmentId={props.threadRef.environmentId}
            threadRef={props.threadRef}
            isStreaming={false}
            headingLevelOffset={4}
            className="text-xs leading-relaxed"
          />
        </div>
      ) : null}
    </article>
  );
}

function ProjectThreadsEvidenceGroup(props: {
  readonly label: string;
  readonly items: ReadonlyArray<ProjectThreadsEvidenceItem>;
}) {
  return (
    <div className="flex flex-col gap-1">
      <h4 className="px-0.5 text-2xs font-medium text-muted-foreground/80">{props.label}</h4>
      {props.items.map((item) => (
        <ProjectThreadsEvidenceRow key={item.id} item={item} />
      ))}
    </div>
  );
}

function ProjectThreadsEvidenceRow({ item }: { readonly item: ProjectThreadsEvidenceItem }) {
  const Icon = item.id.startsWith("file:")
    ? FileDiffIcon
    : item.id.startsWith("command:")
      ? TerminalIcon
      : ClockIcon;
  const mono = item.id.startsWith("file:") || item.id.startsWith("command:");
  return (
    <div className={cn(CARD_CLASS, "flex items-start gap-2 px-2.5 py-1.5")}>
      <Icon
        aria-hidden
        className={cn(
          "mt-0.5 size-3.5 shrink-0",
          item.tone === "danger"
            ? "text-destructive"
            : item.tone === "success"
              ? "text-success"
              : "text-muted-foreground",
        )}
      />
      <div className="min-w-0 flex-1">
        <div className="flex min-w-0 items-start gap-2">
          <p
            className={cn(
              "min-w-0 flex-1 text-xs leading-4 break-words text-foreground",
              mono ? "font-mono" : "font-medium",
            )}
          >
            {item.title}
          </p>
          {item.meta !== null ? (
            <span
              className={cn(
                "shrink-0 font-mono text-2xs leading-4 tabular-nums",
                item.tone === "danger" ? "text-destructive" : "text-muted-foreground",
              )}
            >
              {item.meta}
            </span>
          ) : null}
        </div>
        {item.detail !== null ? (
          <p className="mt-0.5 font-mono text-2xs leading-4 break-words text-muted-foreground/80">
            {item.detail}
          </p>
        ) : null}
        {item.timestamp !== null ? (
          <p className="mt-0.5 text-2xs leading-4 text-muted-foreground/70">
            <RelativeTime timestamp={item.timestamp} />
          </p>
        ) : null}
      </div>
    </div>
  );
}

function ProjectThreadsDetail(props: {
  readonly view: ProjectThreadsRowView;
  readonly threadRef: ScopedThreadRef;
  readonly onBack: () => void;
  readonly backButtonRef: RefCallback<HTMLButtonElement>;
  readonly detailScrollRef: RefCallback<HTMLDivElement>;
  readonly onScroll: (zone: ProjectThreadsScrollZone, top: number) => void;
  readonly openFullThread: (targetRef: ScopedThreadRef) => void;
}) {
  const gt = useGT();

  const { view, threadRef } = props;
  const row = view.row;
  const remote = row.subagent?.remoteChild;

  const chatRef =
    row.childThreadId !== null
      ? scopeThreadRef(threadRef.environmentId, row.childThreadId)
      : remote !== undefined
        ? scopeThreadRef(remote.environmentId, remote.threadId)
        : null;
  const canChat =
    chatRef !== null &&
    (view.access === "delegated" || view.access === "launched") &&
    remote === undefined;
  const readOnlyNotice =
    view.access === "native" || view.access === "inline" || view.access === "remote";
  const noticeText =
    view.access === "remote"
      ? "Hilo de otro entorno · solo lectura."
      : view.access === "launched"
        ? gt`Hilo abierto por el arquitecto · sin tarea delegada.`
        : view.access === "delegated"
          ? "Hilo delegado · puedes responder desde aquí."
          : view.access === "inline" && row.subagent?.origin !== "provider_native"
            ? "Hilo delegado sin conversación propia todavía."
            : "Subagente nativo · solo lectura.";
  const embeddedPanel: SideChatParentPanel = {
    hostRef: threadRef,
    openToolDiff: () => {
      if (chatRef !== null) props.openFullThread(chatRef);
    },
    runShellCommand: () => {
      if (chatRef !== null) props.openFullThread(chatRef);
    },
  };
  return (
    <div className="flex min-h-0 flex-1 flex-col" data-testid="project-threads-detail">
      <div className="flex h-10 shrink-0 items-center gap-1.5 border-b border-border/60 pr-2 pl-1.5">
        <Button
          ref={props.backButtonRef}
          variant="ghost"
          size="icon-xs"
          aria-label={gt`Volver a hilos`}
          data-testid="project-threads-back"
          onClick={props.onBack}
        >
          <ArrowLeftIcon />
        </Button>
        <div className="flex min-w-0 flex-1 flex-col">
          <h2
            className="truncate text-xs leading-4 font-semibold text-foreground"
            dir={textDirection(view.title)}
          >
            {view.title}
          </h2>
          <span className="flex min-w-0 items-center gap-1 text-2xs leading-4 text-muted-foreground">
            {view.modelLabel !== null ? (
              <span className="truncate">{view.modelLabel}</span>
            ) : (
              <span className="truncate">
                <T>Modelo no reportado</T>
              </span>
            )}
            {view.effortLabel !== null ? (
              <span className="shrink-0 rounded bg-muted px-1 text-3xs leading-3.5 font-medium">
                {view.effortLabel}
              </span>
            ) : null}
          </span>
        </div>
        <ProjectThreadStatus view={view} />
      </div>
      <div
        className={cn(
          "flex shrink-0 items-start gap-1.5 border-b border-border/50 px-2.5 py-1.5 text-xs leading-4",
          readOnlyNotice ? "bg-muted/35 text-muted-foreground" : "bg-info/5 text-info-foreground",
        )}
      >
        {readOnlyNotice ? (
          <EyeIcon aria-hidden className="mt-0.5 size-3.5 shrink-0" />
        ) : (
          <MessageSquareIcon aria-hidden className="mt-0.5 size-3.5 shrink-0" />
        )}
        <span className="min-w-0 flex-1">{noticeText}</span>
      </div>
      {row.rawSubagent?.projectAssignment && (
        <details className="shrink-0 border-b px-3 py-2 text-xs">
          <summary className="cursor-pointer">
            <T>Asignación y versión</T>
          </summary>
          <p className="mt-2 break-words">
            <T>Solicitado ·</T> {row.rawSubagent.projectAssignment.requested.model} ·{" "}
            {view.effortLabel ?? gt`esfuerzo predeterminado`}
          </p>
          <p>
            <T>Reportado ·</T> {row.rawSubagent.executedModel ?? gt`sin confirmar`}
          </p>
          <p className="break-words">{row.rawSubagent.projectAssignment.reason}</p>
          <code className="break-all">Base · {row.rawSubagent.projectAssignment.baseCommit}</code>
        </details>
      )}
      {canChat && chatRef !== null ? (
        <div
          data-side-chat-pane={chatRef.threadId}
          data-testid="project-threads-detail-chat"
          className="flex min-h-0 flex-1 flex-col overflow-hidden"
        >
          <BackgroundThreadContext value>
            <ComposerHandleContext value={null}>
              <ChatView
                key={`${chatRef.environmentId}:${chatRef.threadId}`}
                environmentId={chatRef.environmentId}
                threadId={chatRef.threadId}
                routeKind="server"
                embedded={embeddedPanel}
              />
            </ComposerHandleContext>
          </BackgroundThreadContext>
        </div>
      ) : (
        <div
          ref={props.detailScrollRef}
          data-testid="project-threads-detail-scroll"
          onScroll={(event) => props.onScroll("detail", event.currentTarget.scrollTop)}
          className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-3 py-3 [scrollbar-width:thin]"
        >
          <ProjectThreadsInlineBody view={view} />
        </div>
      )}
    </div>
  );
}

function ProjectThreadsInlineBody({ view }: { readonly view: ProjectThreadsRowView }) {
  const gt = useGT();

  const subagent = view.row.subagent ?? view.row.rawSubagent;
  const remote = subagent?.remoteChild;
  const prompt = subagent?.prompt?.trim() ?? "";
  const progress = subagent?.progress?.trim() ?? "";
  const result = subagent?.result?.trim() ?? "";
  const lastProgress = progress.length > 0 ? progress : view.preview;
  return (
    <div className="flex flex-col gap-2.5">
      {remote !== undefined ? (
        <p className="rounded-lg border border-border/60 bg-muted/30 px-2.5 py-2 text-xs leading-4 text-muted-foreground">
          <T>Se ejecuta en</T> <span className="font-medium text-foreground">{remote.label}</span>.
        </p>
      ) : null}
      {prompt.length > 0 ? (
        <ProjectThreadsDetailTextCard label={gt`Instrucción`} text={prompt} />
      ) : null}
      {lastProgress !== null && lastProgress.length > 0 ? (
        <ProjectThreadsDetailTextCard label={gt`Último avance`} text={lastProgress} />
      ) : null}
      {result.length > 0 ? (
        <ProjectThreadsDetailTextCard label={gt`Resultado`} text={result} />
      ) : null}
      {prompt.length === 0 &&
      (lastProgress === null || lastProgress.length === 0) &&
      result.length === 0 ? (
        <p className={MUTED_CARD_CLASS}>
          <T>Este hilo aún no tiene avances.</T>
        </p>
      ) : null}
    </div>
  );
}

function ProjectThreadsDetailTextCard(props: { readonly label: string; readonly text: string }) {
  return (
    <section className={cn(CARD_CLASS, "px-2.5 py-2")}>
      <h3 className="text-2xs font-semibold tracking-wide text-muted-foreground uppercase">
        {props.label}
      </h3>
      <p
        className="mt-1 text-xs leading-4 break-words whitespace-pre-wrap text-foreground/85"
        dir="auto"
      >
        {props.text}
      </p>
    </section>
  );
}
