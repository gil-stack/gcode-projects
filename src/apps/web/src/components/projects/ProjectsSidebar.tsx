import { useGT, T } from "gt-react";
import { scopeThreadRef, scopedThreadKey } from "@t3tools/client-runtime/environment";
import {
  presentThreadShell,
  type EnvironmentThreadShell,
} from "@t3tools/client-runtime/state/shell";
import { threadRuntimeCanArchive } from "@t3tools/client-runtime/state/models";
import { AuthOrchestrationOperateScope } from "@t3tools/contracts/auth";
import { CommandId, type ProjectId } from "@t3tools/contracts/baseSchemas";
import type { ScopedThreadRef } from "@t3tools/contracts/environment";
import { DEFAULT_PROVIDER_INTERACTION_MODE } from "@t3tools/contracts/providerPolicy";
import {
  FolderPlusIcon,
  SettingsIcon,
  ArchiveIcon,
  PlusIcon,
  PinIcon,
  TargetIcon,
  Undo2Icon,
} from "lucide-react";
import { useId, useRef, useState } from "react";
import { useNavigate } from "@tanstack/react-router";
import { openCommandPalette } from "~/commandPaletteBus";
import { resolveProviderInstanceDisplayName } from "@t3tools/client-runtime/state/provider-instance-display";
import { useArchivedThreadSnapshots } from "~/lib/archivedThreadsState";
import { cn, newThreadId, randomUUID } from "~/lib/utils";
import { useEnvironmentProviders, useEnvironments } from "~/state/environments";
import { useProjects, useQuietThreadShells, waitForThreadShell } from "~/state/entities";
import { orchestrationEnvironment } from "~/state/orchestration";
import { useEnvironmentsWithScope } from "~/state/session";
import { useOrchestrationCommand } from "~/state/use-orchestration-command";
import { getNewProjectPathPreview } from "@t3tools/client-runtime/operations/projects";
import { useNewProject } from "~/hooks/useNewProject";
import { Select, SelectItem, SelectPopup, SelectTrigger, SelectValue } from "../ui/select";
import { Button } from "../ui/button";
import { Spinner } from "../ui/spinner";
import { Input } from "../ui/input";
import { Dialog, DialogHeader, DialogPanel, DialogPopup, DialogTitle } from "../ui/dialog";

function isRootThread(thread: EnvironmentThreadShell) {
  return (
    thread.lineage.parentThreadId === null &&
    thread.lineage.relationshipToParent === null &&
    !thread.lineage.sideChat &&
    !thread.lineage.workflowStep &&
    !thread.delegatedFrom &&
    !thread.workflowRun
  );
}

const tag = "gcode:architect";
const refOf = (thread: EnvironmentThreadShell) => scopeThreadRef(thread.environmentId, thread.id);
const keyOf = (thread: EnvironmentThreadShell) => scopedThreadKey(refOf(thread));
const marked = (thread: EnvironmentThreadShell) => thread.source.tags?.includes(tag);

function ProjectSelect({
  label,
  options,
  value,
  disabled,
  onChange,
}: {
  label: string;
  options: ReadonlyArray<{ value: string; label: string; isNew?: boolean }>;
  value: string | null;
  disabled: boolean;
  onChange: (value: string) => void;
}) {
  const labelId = useId();
  return (
    <div className="grid min-w-0 gap-1">
      <span id={labelId}>{label}</span>
      <Select
        items={options}
        value={value}
        disabled={disabled || !options.length}
        onValueChange={(next) => {
          if (next !== null) onChange(next);
        }}
      >
        <SelectTrigger aria-labelledby={labelId} className="min-w-0">
          <SelectValue />
        </SelectTrigger>
        <SelectPopup
          alignItemWithTrigger={false}
          collisionAvoidance={{ side: "none", align: "shift" }}
          className="w-(--anchor-width) max-h-[min(10rem,var(--available-height))]"
        >
          {options.map((item) => (
            <SelectItem key={item.value} value={item.value} label={item.label}>
              <span className="flex items-center gap-2">
                {item.isNew && <FolderPlusIcon aria-hidden className="shrink-0" />}
                <span className="truncate">{item.label}</span>
              </span>
            </SelectItem>
          ))}
        </SelectPopup>
      </Select>
    </div>
  );
}

export function ProjectsSidebar({
  active,
  onSelect,
}: {
  active: ScopedThreadRef | null;
  onSelect: (ref: ScopedThreadRef) => void;
}) {
  const gt = useGT();
  const navigate = useNavigate();

  const { environments } = useEnvironments();
  const enabled = environments.filter((env) => env.serverConfig?.projectArchitectV1);
  const writable = useEnvironmentsWithScope(enabled, AuthOrchestrationOperateScope);
  const providers = useEnvironmentProviders();
  const spaces = useProjects().filter(
    (project) =>
      !project.archivedAt &&
      writable.has(project.environmentId) &&
      enabled.some(
        (env) =>
          env.environmentId === project.environmentId && env.connection.phase === "connected",
      ),
  );
  const live = useQuietThreadShells().filter(
    (thread) =>
      isRootThread(thread) &&
      !thread.archivedAt &&
      enabled.some((env) => env.environmentId === thread.environmentId),
  );
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState(false);
  const [showArchived, setShowArchived] = useState(false);
  const archive = useArchivedThreadSnapshots(
    showArchived ? enabled.map((env) => env.environmentId) : [],
  );
  const [spaceKey, setSpaceKey] = useState("");
  const [name, setName] = useState("");
  const [choice, setChoice] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [newId, setNewId] = useState(newThreadId);
  const dispatch = useOrchestrationCommand(orchestrationEnvironment.v2.dispatchCommand);
  const titleRef = useRef<HTMLHeadingElement>(null);
  const createFolder = useNewProject();
  const destinations = enabled.filter(
    (env) =>
      writable.has(env.environmentId) &&
      env.connection.phase === "connected" &&
      env.serverConfig?.newProjectsRoot,
  );
  const newFolders = destinations.map((env) => ({
    value: JSON.stringify([env.environmentId, null]),
    label:
      destinations.length > 1
        ? gt`Carpeta nueva · ${{ environment: env.label }}`
        : gt`Carpeta nueva`,
    environmentId: env.environmentId,
    root: env.serverConfig?.newProjectsRoot,
    isNew: true,
    project: null,
  }));
  const folders = spaces.map((project) => ({
    value: JSON.stringify([project.environmentId, project.id]),
    label: project.title,
    environmentId: project.environmentId,
    project,
    root: null,
    isNew: false,
  }));
  const options = [...newFolders, ...folders];
  const folder = spaceKey
    ? options.find((item) => item.value === spaceKey)
    : (folders[0] ?? newFolders[0]);
  const space = folder?.project;
  const models = folder
    ? (providers.get(folder.environmentId) ?? [])
        .filter(
          (p) =>
            p.enabled &&
            p.installed &&
            p.status !== "error" &&
            p.status !== "disabled" &&
            p.auth.status !== "unauthenticated",
        )
        .flatMap((p) => p.models.map((m) => ({ instanceId: p.instanceId, model: m.slug })))
    : [];
  const modelLabels = new Map(
    (folder ? (providers.get(folder.environmentId) ?? []) : []).map((p) => [
      p.instanceId,
      resolveProviderInstanceDisplayName(p),
    ]),
  );
  const model =
    models.find((m) => JSON.stringify(m) === choice) ??
    models.find(
      (m) =>
        m.instanceId === space?.defaultModelSelection?.instanceId &&
        m.model === space.defaultModelSelection.model,
    ) ??
    models[0];
  const archived = archive.snapshots
    .flatMap(({ environmentId, snapshot }) =>
      snapshot.threads.filter((t) => t.archivedAt).map((t) => presentThreadShell(environmentId, t)),
    )
    .filter(isRootThread);
  const rows = (showArchived ? archived : live)
    .filter(
      (t) => marked(t) && t.title.toLocaleLowerCase().includes(query.toLocaleLowerCase().trim()),
    )
    .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  const groups = showArchived
    ? [{ title: gt`Archivados`, items: rows }]
    : [
        { title: gt`Fijados`, items: rows.filter((t) => t.pinnedAt) },
        { title: gt`Recientes`, items: rows.filter((t) => !t.pinnedAt) },
      ];

  async function create() {
    if (!folder || busy || !name.trim() || !model) return;
    const environmentId = folder.environmentId;
    const threadId = newId;
    const commandId = CommandId.make("gcode:create:" + newId);
    setBusy(true);
    setError("");
    const submit = async (projectId: ProjectId) => {
      const result = await dispatch({
        environmentId,
        input: {
          type: "thread.create",
          projectArchitect: true,
          commandId,
          threadId,
          projectId,
          title: name.trim(),
          titleRenamed: true,
          modelSelection: model,
          runtimeMode: "approval-required",
          interactionMode: DEFAULT_PROVIDER_INTERACTION_MODE,
          branch: null,
          worktreePath: null,
          createdBy: "user",
          creationSource: "web",
        },
      });
      if (result._tag === "Failure") {
        setError(gt`No se pudo guardar el proyecto. Revisa la conexión y los permisos.`);
        return;
      }
      const ref = scopeThreadRef(environmentId, threadId);
      if (!(await waitForThreadShell(ref))) {
        setError(gt`Alta recibida. Espera a que se sincronice la lista.`);
        return;
      }
      setOpen(false);
      onSelect(ref);
    };
    const save = async () => {
      if (space) {
        await submit(space.id);
      } else {
        const created = await createFolder(
          {
            environmentId,
            name: name.trim(),
            publishTo: null,
            // Keep the destination even if sync times out or the architect needs a retry.
            onCreated: ({ projectId }) => setSpaceKey(JSON.stringify([environmentId, projectId])),
          },
          ({ projectId }) => submit(projectId),
        );
        if (!created) setError(gt`No se pudo crear la carpeta.`);
      }
    };
    await save().finally(() => setBusy(false));
  }

  async function modify(
    thread: EnvironmentThreadShell,
    type: "thread.archive" | "thread.unarchive" | "thread.pin" | "thread.unpin",
  ) {
    if (busy) return;
    setBusy(true);
    const result = await dispatch({
      environmentId: thread.environmentId,
      input: { type, threadId: thread.id, commandId: CommandId.make(randomUUID()) },
    });
    setBusy(false);
    setError(result._tag === "Failure" ? gt`No se pudo actualizar el proyecto.` : "");
    archive.refresh();
  }

  return (
    <>
      <header className="grid h-9 shrink-0 grid-cols-[1fr_auto_1fr] items-center px-3">
        <strong className="truncate text-sm">
          <T>Proyectos</T>
        </strong>
        <Button
          size="icon-sm"
          variant="ghost"
          aria-label={gt`Abrir carpeta`}
          title={gt`Abrir carpeta`}
          onClick={() => openCommandPalette({ open: "add-project" })}
        >
          <FolderPlusIcon />
        </Button>
      </header>
      <div className="grid gap-2 p-3">
        <Button
          onClick={() => {
            setName("");
            setSpaceKey("");
            setChoice("");
            setError("");
            setNewId(newThreadId());
            setOpen(true);
          }}
        >
          <PlusIcon />
          <T>Nuevo proyecto</T>
        </Button>
        <div className="relative">
          <Input
            aria-label={gt`Buscar proyectos`}

            placeholder={gt`Buscar proyectos`}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
        </div>
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto px-2">
        {groups
          .filter((g) => g.items.length > 0)
          .map((g) => (
            <section key={g.title}>
              <h2 className="px-2 py-2 text-xs font-medium text-muted-foreground">{g.title}</h2>
              {g.items.map((thread) => {
                const selected = active && scopedThreadKey(active) === keyOf(thread);
                const disabled = busy || !writable.has(thread.environmentId);
                const needsDecision =
                  thread.hasPendingApprovals ||
                  thread.hasPendingUserInput ||
                  !!thread.pendingSubagentRequest;
                const working =
                  !needsDecision &&
                  ((thread.runningSubagentCount ?? 0) > 0 ||
                    (thread.runtime?.status === "running" && !thread.blockedOnThreadWait));
                const status = needsDecision
                  ? gt`Requiere decisión`
                  : working
                    ? gt`Trabajando`
                    : thread.source.tags?.includes("gcode:paused")
                      ? gt`En pausa`
                      : thread.blockedOnThreadWait
                        ? gt`En espera`
                        : "";
                return (
                  <div
                    key={keyOf(thread)}
                    className={cn(
                      "mb-1 flex items-center gap-0.5 rounded-lg px-1 hover:bg-accent",
                      selected && "bg-accent",
                    )}
                  >
                    <button
                      type="button"
                      aria-current={selected ? "page" : undefined}
                      disabled={showArchived ? disabled : false}
                      className="flex min-w-0 flex-1 items-center gap-2 rounded-md px-1 py-2.5 text-left text-sm focus-visible:ring-2 focus-visible:ring-inset"
                      onClick={() =>
                        showArchived
                          ? void modify(thread, "thread.unarchive")
                          : onSelect(refOf(thread))
                      }
                    >
                      {working ? (
                        <Spinner aria-hidden size="md" className="shrink-0" />
                      ) : (
                        <TargetIcon className="size-4 shrink-0 text-muted-foreground" />
                      )}
                      <span className="min-w-0">
                        <span className="block truncate">{thread.title}</span>
                        {status && (
                          <span
                            className={cn(
                              "block truncate text-xs",
                              working ? "text-info-foreground" : "text-muted-foreground",
                            )}
                          >
                            {status}
                          </span>
                        )}
                      </span>
                    </button>
                    {!showArchived && (
                      <Button
                        variant="ghost"
                        size="icon-sm"
                        aria-label={thread.pinnedAt ? gt`Desfijar` : gt`Fijar`}
                        disabled={disabled}
                        onClick={() =>
                          void modify(thread, thread.pinnedAt ? "thread.unpin" : "thread.pin")
                        }
                      >
                        <PinIcon className={thread.pinnedAt ? "fill-current" : ""} />
                      </Button>
                    )}
                    <Button
                      variant="ghost"
                      size="icon-sm"
                      aria-label={showArchived ? gt`Restaurar` : gt`Archivar`}
                      disabled={
                        disabled ||
                        (!showArchived &&
                          (!threadRuntimeCanArchive(thread.runtime) ||
                            !!thread.source.runningSubagentCount))
                      }
                      onClick={() =>
                        void modify(thread, showArchived ? "thread.unarchive" : "thread.archive")
                      }
                    >
                      {showArchived ? <Undo2Icon /> : <ArchiveIcon />}
                    </Button>
                  </div>
                );
              })}
            </section>
          ))}
        {!rows.length && (
          <p className="p-3 text-xs text-muted-foreground">
            {archive.isLoading
              ? gt`Cargando…`
              : showArchived
                ? gt`Sin proyectos archivados`
                : query
                  ? gt`Sin coincidencias`
                  : gt`Crea tu primer proyecto.`}
          </p>
        )}
        {!open && (error || archive.error) && <p role="alert">{error || archive.error}</p>}
      </div>
      <footer className="grid shrink-0 gap-0.5 border-t p-2">
        <Button
          variant="ghost"
          className="justify-start"
          onClick={() => setShowArchived(!showArchived)}
        >
          <ArchiveIcon />
          {showArchived ? gt`Ver activos` : gt`Archivados`}
        </Button>
        <Button
          variant="ghost"
          className="justify-start"
          onClick={() => void navigate({ to: "/settings" })}
        >
          <SettingsIcon />
          <T>Ajustes</T>
        </Button>
      </footer>
      <Dialog
        open={open}
        onOpenChange={(next) => {
          if (!busy) setOpen(next);
        }}
      >
        <DialogPopup initialFocus={titleRef} bottomStickOnMobile={false}>
          <DialogHeader>
            <DialogTitle ref={titleRef} tabIndex={-1}>
              <T>Nuevo proyecto</T>
            </DialogTitle>
          </DialogHeader>
          <DialogPanel>
            {!options.length ? (
              <div className="grid gap-3">
                <p>
                  {writable.size > 0
                    ? gt`Abre una carpeta para usarla como espacio de trabajo.`
                    : gt`Necesitas permisos de escritura para crear proyectos.`}
                </p>
                {writable.size > 0 && (
                  <Button
                    onClick={() => {
                      setOpen(false);
                      openCommandPalette({ open: "add-project" });
                    }}
                  >
                    <PlusIcon />
                    <T>Abrir carpeta</T>
                  </Button>
                )}
              </div>
            ) : (
              <form
                className="grid gap-4 text-sm"
                onSubmit={(e) => {
                  e.preventDefault();
                  void create();
                }}
              >
                <ProjectSelect
                  label={gt`Carpeta del proyecto`}
                  value={folder?.value ?? null}
                  options={options}
                  disabled={busy}
                  onChange={(key) => {
                    setSpaceKey(key);
                    setError("");
                    if (
                      options.find((item) => item.value === key)?.environmentId !==
                      folder?.environmentId
                    ) {
                      setChoice("");
                    }
                  }}
                />
                <label className="grid gap-1">
                  <T>Nombre</T>
                  <Input
                    required
                    disabled={busy}
                    maxLength={120}
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder={gt`Nombre del proyecto`}
                  />
                </label>
                {folder?.root && (
                  <p className="-mt-2 wrap-anywhere text-xs text-muted-foreground">
                    {name.trim() ? getNewProjectPathPreview(folder.root, name.trim()) : folder.root}
                  </p>
                )}
                <ProjectSelect
                  label={gt`Modelo del arquitecto`}
                  value={model ? JSON.stringify(model) : null}
                  options={models.map((m) => ({
                    value: JSON.stringify(m),
                    label: `${modelLabels.get(m.instanceId) ?? m.instanceId} · ${m.model}`,
                  }))}
                  disabled={busy}
                  onChange={setChoice}
                />
                {!folder ? (
                  <p role="alert">{gt`Selecciona una carpeta disponible.`}</p>
                ) : (
                  !model && (
                    <p role="alert">
                      <T>No hay modelos disponibles.</T>
                    </p>
                  )
                )}
                {error && <p role="alert">{error}</p>}
                <Button disabled={busy || !name.trim() || !model} type="submit">
                  <T>Crear proyecto</T>
                </Button>
              </form>
            )}
          </DialogPanel>
        </DialogPopup>
      </Dialog>
    </>
  );
}
