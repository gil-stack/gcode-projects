import { msg, mSource } from "gt-react";
import type { EnvironmentId } from "@t3tools/contracts/baseSchemas";
import type { ScopedThreadRef } from "@t3tools/contracts/environment";
import type { ThreadStructure, EnvironmentProject } from "@t3tools/client-runtime/state/models";
import type {
  OrchestrationV2PlanArtifact,
  OrchestrationV2PlanStep,
  OrchestrationV2ThreadShell,
} from "@t3tools/contracts/orchestrationV2";
import type { ProviderDriverKind, ProviderInstanceId } from "@t3tools/contracts/providerInstance";
import type { ServerProvider } from "@t3tools/contracts/server";
import {
  formatSubagentDisplayTitle,
  resolveSubagentMetadata,
  subagentCardDetail,
  subagentDetailPreview,
} from "@t3tools/client-runtime/state/subagent-display";
import { formatSelectedEffort } from "@t3tools/client-runtime/state/thread-execution";
import { promptTitle } from "@t3tools/client-runtime/state/subagentRuntime";
import type { ThreadSubagentOverviewRow } from "@t3tools/client-runtime/state/thread-subagents";
import { subagentRequest, threadAttentionRequest } from "@t3tools/client-runtime/state/threads";
import { resolveSelectableModel } from "@t3tools/shared/model";
import * as DateTime from "effect/DateTime";

export type ProjectThreadsTab = "threads" | "context";

export interface ProjectThreadsPanelStoredScroll {
  readonly threads: number;
  readonly completed: number;
  readonly context: number;
  readonly detail: number;
}

export interface ProjectThreadsPanelStoredState {
  readonly tab: ProjectThreadsTab;
  readonly completedOpen: boolean;
  readonly selectedKey: string | null;
  readonly scroll: ProjectThreadsPanelStoredScroll;
}

const EMPTY_STORED_SCROLL: ProjectThreadsPanelStoredScroll = {
  threads: 0,
  completed: 0,
  context: 0,
  detail: 0,
};
const EMPTY_STORED_STATE: ProjectThreadsPanelStoredState = {
  tab: "threads",
  completedOpen: false,
  selectedKey: null,
  scroll: EMPTY_STORED_SCROLL,
};

export function projectThreadsPanelStorageKey(ref: ScopedThreadRef): string {
  return `t3code:project-threads-panel:v1:${ref.environmentId}:${ref.threadId}`;
}

function projectThreadsSafeScrollTop(value: unknown): number {
  return typeof value === "number" && Number.isFinite(value) && value >= 0 ? value : 0;
}

export function readProjectThreadsPanelState(storageKey: string): ProjectThreadsPanelStoredState {
  if (typeof window === "undefined") return EMPTY_STORED_STATE;
  try {
    const raw = window.localStorage.getItem(storageKey);
    if (raw === null) return EMPTY_STORED_STATE;
    const parsed = JSON.parse(raw) as unknown;
    if (parsed === null || typeof parsed !== "object") return EMPTY_STORED_STATE;
    const record = parsed as Record<string, unknown>;
    const tab: ProjectThreadsTab = record.tab === "context" ? "context" : "threads";
    const selectedKey =
      typeof record.selectedKey === "string" && record.selectedKey.length > 0
        ? record.selectedKey
        : null;
    const rawScroll =
      record.scroll !== null && typeof record.scroll === "object"
        ? (record.scroll as Record<string, unknown>)
        : {};
    return {
      tab,
      completedOpen: record.completedOpen === true,
      selectedKey,
      scroll: {
        threads: projectThreadsSafeScrollTop(rawScroll.threads),
        completed: projectThreadsSafeScrollTop(rawScroll.completed),
        context: projectThreadsSafeScrollTop(rawScroll.context),
        detail: projectThreadsSafeScrollTop(rawScroll.detail),
      },
    };
  } catch {
    return EMPTY_STORED_STATE;
  }
}

export function writeProjectThreadsPanelState(
  storageKey: string,
  state: ProjectThreadsPanelStoredState,
): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(storageKey, JSON.stringify(state));
  } catch {
    // Storage can be full or disabled; the panel still works for this session.
  }
}

export type ProjectThreadsGroupId =
  | "attention"
  | "active"
  | "waiting"
  | "completed"
  | "failed"
  | "stopped";

export interface ProjectThreadsGroupDefinition {
  readonly id: ProjectThreadsGroupId;
  readonly label: string;
}

export const PROJECT_THREADS_GROUPS: ReadonlyArray<ProjectThreadsGroupDefinition> = [
  { id: "attention", label: mSource(msg("Atención")) },
  { id: "active", label: mSource(msg("En curso")) },
  { id: "waiting", label: mSource(msg("En espera")) },
  { id: "failed", label: mSource(msg("Con error")) },
  { id: "stopped", label: mSource(msg("Detenidos")) },
];

export type ProjectThreadsDetailAccess = "delegated" | "launched" | "native" | "remote" | "inline";

export type ProjectThreadsStatusTone = "info" | "success" | "danger" | "muted";

export interface ProjectThreadsRowView {
  readonly row: ThreadSubagentOverviewRow;
  readonly key: string;
  readonly title: string;
  readonly groupId: ProjectThreadsGroupId;
  readonly statusLabel: string;
  readonly statusTone: ProjectThreadsStatusTone;
  readonly attention: "approval" | "user_input" | null;
  readonly access: ProjectThreadsDetailAccess;
  readonly providerInstanceId: ProviderInstanceId | undefined;
  readonly driver: ProviderDriverKind | undefined;
  readonly modelLabel: string | null;
  readonly effortLabel: string | null;
  readonly branchLabel: string | null;
  readonly preview: string | null;
  readonly updatedAtIso: string | null;
  readonly childCount: number;
  readonly isWorkflow: boolean;
}

export interface ProjectThreadsRowViewContext {
  readonly environmentId: EnvironmentId;
  readonly providersByInstanceId: ReadonlyMap<string, ServerProvider>;
  readonly projectsById: ReadonlyMap<string, EnvironmentProject>;
  readonly currentThread: Pick<
    OrchestrationV2ThreadShell,
    "projectId" | "worktreePath" | "branch"
  > | null;
  readonly currentProject: EnvironmentProject | undefined;
}

function projectThreadsNonEmptyTitle(value: string | null | undefined): string | null {
  const trimmed = value?.trim();
  return trimmed && trimmed.length > 0 ? trimmed : null;
}

function projectThreadsTruncate(value: string, maxLength: number): string {
  const trimmed = value.trim();
  if (trimmed.length <= maxLength) return trimmed;
  return `${trimmed.slice(0, Math.max(0, maxLength - 1)).trimEnd()}…`;
}

function projectThreadsCompactPreview(raw: string | null | undefined): string | null {
  if (!raw) return null;
  const cleaned = raw
    .replace(/^Requested model [^;\n]+;\s*the provider reported running [^\n]+?\.(?=\s|$)\s*/i, "")
    .replace(
      /\[([^\]]+)(?:$|\](?:(\([^)\s]*(?:\)|$))|\((?:[^)\s]*\]\()?)?)/g,
      (match, label: string, destination?: string) => (destination === undefined ? match : label),
    )
    .replace(/[*`#]+/g, "")
    .trim();
  return subagentCardDetail(cleaned.length > 0 ? cleaned : raw);
}

function projectThreadsIsActiveStatus(status: string): boolean {
  return (
    status === "preparing" ||
    status === "starting" ||
    status === "pending" ||
    status === "queued" ||
    status === "running" ||
    status === "in_progress"
  );
}

function projectThreadsStatusLabel(
  status: string,
  attention: "approval" | "user_input" | null = null,
): string {
  if (attention === "approval") return mSource(msg("Requiere aprobación"));
  if (attention === "user_input") return mSource(msg("Requiere respuesta"));
  switch (status) {
    case "preparing":
    case "starting":
      return mSource(msg("Preparando"));
    case "pending":
    case "queued":
      return mSource(msg("En cola"));
    case "running":
    case "in_progress":
      return mSource(msg("Trabajando"));
    case "waiting":
    case "blocked":
      return mSource(msg("En espera"));
    case "completed":
      return mSource(msg("Completado"));
    case "failed":
    case "error":
      return mSource(msg("Falló"));
    case "cancelled":
    case "interrupted":
      return mSource(msg("Detenido"));
    case "rolled_back":
      return mSource(msg("Revertido"));
    case "idle":
      return mSource(msg("Inactivo"));
    default:
      return status.replaceAll("_", " ");
  }
}

function projectThreadsStatusTone(
  status: string,
  attention: "approval" | "user_input" | null,
  active: boolean,
): ProjectThreadsStatusTone {
  if (attention !== null || active || projectThreadsIsActiveStatus(status)) return "info";
  if (status === "completed") return "success";
  if (status === "failed" || status === "error") return "danger";
  return "muted";
}

function projectThreadsRowAccess(row: ThreadSubagentOverviewRow): ProjectThreadsDetailAccess {
  if (row.subagent?.remoteChild !== undefined) return "remote";
  if (row.childThreadId === null) return "inline";
  const providerNative =
    row.subagent?.origin === "provider_native" || row.childShell?.creationSource === "provider";
  if (providerNative) return "native";
  return row.subagent === null && row.childShell?.launchedFrom?.threadId === row.parentThreadId
    ? "launched"
    : "delegated";
}

export function projectThreadsRowView(
  row: ThreadSubagentOverviewRow,
  context: ProjectThreadsRowViewContext,
): ProjectThreadsRowView {
  const { subagent, childShell, workflowGroup } = row;
  const access = projectThreadsRowAccess(row);
  const attention =
    childShell === null
      ? null
      : access === "launched"
        ? threadAttentionRequest(childShell)
        : subagentRequest(childShell);
  const metadataSelection =
    subagent?.modelSelection ?? (subagent?.model?.trim() ? undefined : childShell?.modelSelection);
  const providerInstanceId =
    metadataSelection?.instanceId ?? subagent?.providerInstanceId ?? childShell?.providerInstanceId;
  const provider =
    providerInstanceId !== undefined
      ? context.providersByInstanceId.get(providerInstanceId)
      : undefined;
  const driver = provider?.driver ?? subagent?.driver;
  const childProject =
    childShell?.projectId !== undefined
      ? context.projectsById.get(childShell.projectId)
      : undefined;
  const metadata = resolveSubagentMetadata({
    model: subagent?.model ?? null,
    modelSelection: metadataSelection,
    provider,
    parentThread: context.currentThread,
    childThread: childShell,
    parentProject: context.currentProject,
    childProject,
  });
  const modelLabel = metadata.modelSlug !== null ? metadata.modelLabel : null;
  const providerModel = provider?.models.find((candidate) => candidate.slug === metadata.modelSlug);
  const childModel = provider
    ? (resolveSelectableModel(provider.driver, metadataSelection?.model, provider.models) ??
      metadataSelection?.model.trim())
    : metadataSelection?.model.trim();
  const matchingSelection =
    childModel === metadata.modelSlug && metadataSelection?.instanceId === providerInstanceId
      ? metadataSelection
      : undefined;
  const effortLabel = formatSelectedEffort(
    matchingSelection,
    providerModel?.capabilities?.optionDescriptors,
  );
  const branchLabel =
    childShell?.branch && childShell.branch !== context.currentThread?.branch
      ? childShell.branch
      : null;
  const rawTitle =
    projectThreadsNonEmptyTitle(workflowGroup?.workflow.workflowName) ??
    projectThreadsNonEmptyTitle(childShell?.title) ??
    projectThreadsNonEmptyTitle(subagent?.title) ??
    projectThreadsNonEmptyTitle(subagent?.remoteChild?.title) ??
    (subagent && subagent.prompt.trim().length > 0 ? promptTitle(subagent.prompt) : null) ??
    "Subagente";
  const title = formatSubagentDisplayTitle(rawTitle);
  const rawPreview =
    (subagent ? subagentDetailPreview(subagent) : null) ??
    (childShell?.latestVisibleMessage?.role === "assistant"
      ? childShell.latestVisibleMessage.text
      : null);
  const preview = projectThreadsCompactPreview(rawPreview);
  const groupId: ProjectThreadsGroupId =
    attention !== null
      ? "attention"
      : row.status === "pending" || row.status === "running"
        ? "active"
        : row.status === "waiting" || row.status === "idle"
          ? "waiting"
          : row.status === "completed"
            ? "completed"
            : row.status === "failed"
              ? "failed"
              : "stopped";
  return {
    row,
    key: row.key,
    title,
    groupId,
    statusLabel: projectThreadsStatusLabel(row.status, attention),
    statusTone: projectThreadsStatusTone(row.status, attention, row.active),
    attention,
    access,
    providerInstanceId,
    driver,
    modelLabel,
    effortLabel,
    branchLabel,
    preview,
    updatedAtIso: row.updatedAt !== null ? DateTime.formatIso(row.updatedAt) : null,
    childCount: row.childCount,
    isWorkflow: workflowGroup !== null,
  };
}

export interface ProjectThreadsPlanStepCard {
  readonly id: string;
  readonly text: string;
  readonly status: OrchestrationV2PlanStep["status"];
  readonly statusLabel: string;
}

export interface ProjectThreadsPlanCard {
  readonly id: string;
  readonly kind: OrchestrationV2PlanArtifact["kind"];
  readonly title: string;
  readonly status: OrchestrationV2PlanArtifact["status"];
  readonly statusLabel: string;
  readonly markdown: string | null;
  readonly steps: ReadonlyArray<ProjectThreadsPlanStepCard>;
  readonly explanation: string | null;
}

export interface ProjectThreadsDecisionCard {
  readonly id: string;
  readonly kind: "approval" | "user_input";
  readonly label: string;
  readonly detail: string;
  readonly timestamp: string | null;
}

export type ProjectThreadsEvidenceTone = "neutral" | "success" | "danger";

export interface ProjectThreadsEvidenceItem {
  readonly id: string;
  readonly title: string;
  readonly detail: string | null;
  readonly meta: string | null;
  readonly tone: ProjectThreadsEvidenceTone;
  readonly timestamp: string | null;
}

export interface ProjectThreadsContextModel {
  readonly plans: ReadonlyArray<ProjectThreadsPlanCard>;
  readonly decisions: ReadonlyArray<ProjectThreadsDecisionCard>;
  readonly checkpoints: ReadonlyArray<ProjectThreadsEvidenceItem>;
  readonly fileChanges: ReadonlyArray<ProjectThreadsEvidenceItem>;
  readonly commands: ReadonlyArray<ProjectThreadsEvidenceItem>;
}

function projectThreadsPlanStatusLabel(status: OrchestrationV2PlanArtifact["status"]): string {
  switch (status) {
    case "draft":
      return mSource(msg("Borrador"));
    case "active":
      return mSource(msg("Activo"));
    case "completed":
      return mSource(msg("Completado"));
    case "superseded":
      return mSource(msg("Reemplazado"));
  }
}

function projectThreadsStepStatusLabel(status: OrchestrationV2PlanStep["status"]): string {
  switch (status) {
    case "pending":
      return mSource(msg("Pendiente"));
    case "running":
      return mSource(msg("En curso"));
    case "completed":
      return mSource(msg("Completado"));
  }
}

function projectThreadsMarkdownTitle(markdown: string, fallback: string): string {
  const heading = /^\s{0,3}#{1,6}\s+(.+)$/m.exec(markdown)?.[1];
  if (heading !== undefined) {
    const clean = heading.replace(/[*`#]+/g, "").trim();
    if (clean.length > 0) return projectThreadsTruncate(clean, 72);
  }
  const firstLine = markdown
    .split(/\r?\n/)
    .map((line) =>
      line
        .replace(/^[ \t]*[-*][ \t]+/, "")
        .replace(/[*`#]+/g, "")
        .trim(),
    )
    .find((line) => line.length > 0);
  return firstLine !== undefined ? projectThreadsTruncate(firstLine, 72) : fallback;
}

function projectThreadsPlanCardFromArtifact(
  plan: OrchestrationV2PlanArtifact,
): ProjectThreadsPlanCard {
  if (plan.kind === "proposed_plan") {
    return {
      id: plan.id,
      kind: plan.kind,
      title: projectThreadsMarkdownTitle(plan.markdown, "Plan propuesto"),
      status: plan.status,
      statusLabel: projectThreadsPlanStatusLabel(plan.status),
      markdown: plan.markdown,
      steps: [],
      explanation: null,
    };
  }
  const explanation = projectThreadsNonEmptyTitle(plan.explanation);
  return {
    id: plan.id,
    kind: plan.kind,
    title:
      explanation !== null
        ? projectThreadsTruncate(explanation, 72)
        : mSource(msg("Lista de tareas")),
    status: plan.status,
    statusLabel: projectThreadsPlanStatusLabel(plan.status),
    markdown: null,
    steps: plan.steps.map((step) => ({
      id: step.id,
      text: step.text,
      status: step.status,
      statusLabel: projectThreadsStepStatusLabel(step.status),
    })),
    explanation: plan.explanation ?? null,
  };
}

function projectThreadsRequestKindLabel(kind: string): string {
  switch (kind) {
    case "command":
      return mSource(msg("Permiso para ejecutar comando"));
    case "file-read":
      return mSource(msg("Permiso de lectura"));
    case "file-change":
      return mSource(msg("Permiso de edición"));
    case "permission":
      return mSource(msg("Permiso"));
    case "mcp-elicitation":
      return mSource(msg("Solicitud MCP"));
    case "user_input":
      return mSource(msg("Pregunta al usuario"));
    default:
      return mSource(msg("Solicitud"));
  }
}

function projectThreadsApprovalDecisionLabel(decision: string): string {
  switch (decision) {
    case "accept":
      return mSource(msg("Aceptado"));
    case "acceptForSession":
      return mSource(msg("Aceptado por sesión"));
    case "acceptAlways":
      return mSource(msg("Aceptado siempre"));
    case "decline":
      return mSource(msg("Rechazado"));
    case "cancel":
      return mSource(msg("Cancelado"));
    default:
      return decision;
  }
}

function projectThreadsFormatAnswerValue(value: unknown): string {
  if (typeof value === "string") return projectThreadsTruncate(value, 200);
  if (typeof value === "number" || typeof value === "boolean") return String(value);
  if (Array.isArray(value)) {
    const parts = value
      .map((entry) => projectThreadsFormatAnswerValue(entry))
      .filter((entry) => entry.length > 0);
    return parts.join(", ");
  }
  if (value !== null && typeof value === "object") {
    try {
      return projectThreadsTruncate(JSON.stringify(value), 200);
    } catch {
      return mSource(msg("Respuesta registrada"));
    }
  }
  return value === null || value === undefined ? "" : projectThreadsTruncate(String(value), 200);
}

function projectThreadsItemStatusLabel(status: string | undefined): string {
  if (status === undefined) return "";
  switch (status) {
    case "running":
      return mSource(msg("En curso"));
    case "completed":
      return mSource(msg("Completado"));
    case "failed":
      return mSource(msg("Falló"));
    case "cancelled":
    case "interrupted":
      return mSource(msg("Detenido"));
    case "pending":
      return mSource(msg("Pendiente"));
    case "waiting":
      return mSource(msg("En espera"));
    default:
      return status;
  }
}

export function deriveProjectThreadsContext(
  projection: ThreadStructure | null | undefined,
): ProjectThreadsContextModel | null {
  if (projection === null || projection === undefined) return null;

  const seenPlans = new Set<string>();
  const plans: ProjectThreadsPlanCard[] = [];
  for (const plan of [...projection.plans].reverse()) {
    if (seenPlans.has(plan.id)) continue;
    seenPlans.add(plan.id);
    plans.push(projectThreadsPlanCardFromArtifact(plan));
  }
  if (plans.length === 0) {
    for (const projected of [...projection.visibleTurnItems].reverse()) {
      const item = projected.item;
      if (item.type === "proposed_plan" && item.planId && item.markdown) {
        if (seenPlans.has(item.planId)) continue;
        seenPlans.add(item.planId);
        plans.push({
          id: item.planId,
          kind: "proposed_plan",
          title: projectThreadsMarkdownTitle(item.markdown, "Plan propuesto"),
          status: "active",
          statusLabel: projectThreadsPlanStatusLabel("active"),
          markdown: item.markdown,
          steps: [],
          explanation: null,
        });
      } else if (item.type === "todo_list" && item.planId) {
        if (seenPlans.has(item.planId)) continue;
        seenPlans.add(item.planId);
        const explanation = projectThreadsNonEmptyTitle(item.explanation);
        plans.push({
          id: item.planId,
          kind: "todo_list",
          title:
            explanation !== null
              ? projectThreadsTruncate(explanation, 72)
              : mSource(msg("Lista de tareas")),
          status: "active",
          statusLabel: projectThreadsPlanStatusLabel("active"),
          markdown: null,
          steps: (item.steps ?? []).map((step) => ({
            id: step.id,
            text: step.text,
            status: step.status,
            statusLabel: projectThreadsStepStatusLabel(step.status),
          })),
          explanation: item.explanation ?? null,
        });
      }
    }
  }

  const questionTextByRequest = new Map<string, Map<string, string>>();
  for (const projected of projection.visibleTurnItems) {
    const item = projected.item;
    if (item.type !== "user_input_request" || !item.requestId || !item.questions) continue;
    const byQuestion = new Map<string, string>();
    for (const question of item.questions) {
      byQuestion.set(question.id, question.question);
    }
    questionTextByRequest.set(item.requestId, byQuestion);
  }

  const decisions: ProjectThreadsDecisionCard[] = [];
  for (const request of projection.runtimeRequests) {
    const timestamp = DateTime.formatIso(request.resolvedAt ?? request.createdAt);
    if (request.decision !== undefined) {
      const feedback = projectThreadsNonEmptyTitle(request.feedback);
      decisions.push({
        id: `approval:${request.id}`,
        kind: "approval",
        label: projectThreadsRequestKindLabel(request.kind),
        detail:
          feedback !== null
            ? `${projectThreadsApprovalDecisionLabel(request.decision)} · ${feedback}`
            : projectThreadsApprovalDecisionLabel(request.decision),
        timestamp,
      });
      continue;
    }
    if (request.kind === "user_input" && request.answers !== undefined) {
      const questions = questionTextByRequest.get(request.id);
      for (const [key, value] of Object.entries(request.answers)) {
        const answer = projectThreadsFormatAnswerValue(value);
        if (answer.length === 0) continue;
        decisions.push({
          id: `answer:${request.id}:${key}`,
          kind: "user_input",
          label: questions?.get(key) ?? mSource(msg("Respuesta")),
          detail: answer,
          timestamp,
        });
      }
    }
  }
  decisions.sort((left, right) => {
    const leftMs = left.timestamp === null ? 0 : Date.parse(left.timestamp);
    const rightMs = right.timestamp === null ? 0 : Date.parse(right.timestamp);
    return rightMs - leftMs;
  });

  const readyCheckpoints = projection.checkpoints
    .filter((checkpoint) => checkpoint.status === "ready")
    .toSorted(
      (left, right) =>
        DateTime.toEpochMillis(right.capturedAt) - DateTime.toEpochMillis(left.capturedAt),
    );
  const checkpoints: ProjectThreadsEvidenceItem[] = readyCheckpoints
    .slice(0, 5)
    .map((checkpoint) => {
      const fileCount = checkpoint.filesTotal?.count ?? checkpoint.files.length;
      const additions =
        checkpoint.filesTotal?.additions ??
        checkpoint.files.reduce((sum, file) => sum + file.additions, 0);
      const deletions =
        checkpoint.filesTotal?.deletions ??
        checkpoint.files.reduce((sum, file) => sum + file.deletions, 0);
      const filePreview = checkpoint.files
        .slice(0, 3)
        .map((file) => file.path)
        .join(" · ");
      return {
        id: `checkpoint:${checkpoint.id}`,
        title:
          fileCount === 1
            ? mSource(msg("Punto de control · 1 archivo"))
            : `${mSource(msg("Punto de control"))} · ${fileCount}`,
        detail:
          filePreview.length > 0
            ? checkpoint.files.length > 3
              ? `${filePreview} · +${checkpoint.files.length - 3}`
              : filePreview
            : null,
        meta: `+${additions} −${deletions}`,
        tone: "success" as const,
        timestamp: DateTime.formatIso(checkpoint.capturedAt),
      };
    });

  const seenFiles = new Set<string>();
  const fileChanges: ProjectThreadsEvidenceItem[] = [];
  for (let index = projection.visibleTurnItems.length - 1; index >= 0; index -= 1) {
    if (fileChanges.length >= 8) break;
    const item = projection.visibleTurnItems[index]?.item;
    if (item === undefined || item.type !== "file_change") continue;
    const fileName = projectThreadsNonEmptyTitle(item.fileName);
    if (fileName === null || seenFiles.has(fileName)) continue;
    seenFiles.add(fileName);
    const stats = [
      item.additions !== undefined ? `+${item.additions}` : null,
      item.deletions !== undefined ? `−${item.deletions}` : null,
    ].filter((part): part is string => part !== null);
    const failed = item.status === "failed";
    fileChanges.push({
      id: `file:${fileName}`,
      title: fileName,
      detail: null,
      meta: stats.length > 0 ? stats.join(" ") : projectThreadsItemStatusLabel(item.status) || null,
      tone: failed ? "danger" : "neutral",
      timestamp: null,
    });
  }

  const commands: ProjectThreadsEvidenceItem[] = [];
  for (let index = projection.visibleTurnItems.length - 1; index >= 0; index -= 1) {
    if (commands.length >= 5) break;
    const item = projection.visibleTurnItems[index]?.item;
    if (item === undefined || item.type !== "command_execution") continue;
    const input = projectThreadsNonEmptyTitle(item.input);
    if (input === null) continue;
    const firstLine = input.split(/\r?\n/)[0] ?? input;
    const failed =
      item.outputIndicatesFailure === true ||
      (item.exitCode !== undefined && item.exitCode !== 0) ||
      item.status === "failed";
    const exitLabel =
      item.exitCode !== undefined
        ? `exit ${item.exitCode}`
        : projectThreadsItemStatusLabel(item.status) || null;
    commands.push({
      id: `command:${index}:${firstLine}`,
      title: projectThreadsTruncate(firstLine, 96),
      detail: null,
      meta: exitLabel,
      tone: failed
        ? "danger"
        : item.status === "completed" || item.exitCode === 0
          ? "success"
          : "neutral",
      timestamp: null,
    });
  }

  return { plans, decisions, checkpoints, fileChanges, commands };
}
