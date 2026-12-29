import type { OrchestrationV2AppThread } from "@t3tools/contracts/orchestrationV2";

export const projectArchitectEnabled = () => process.env.T3CODE_PROJECT_ARCHITECT === "1";

export function architectProfile(tags: readonly string[] = []) {
  if (tags.includes("gcode:profile:quality")) return "quality";
  if (tags.includes("gcode:profile:fast")) return "fast";
  return "balanced";
}

export function isArchitect(thread: Pick<OrchestrationV2AppThread, "tags" | "lineage">) {
  return (
    thread.tags?.includes("gcode:architect") === true && thread.lineage.parentThreadId === null
  );
}

export function projectContext(thread: OrchestrationV2AppThread) {
  if (!projectArchitectEnabled()) return "";
  if (thread.tags?.includes("gcode:worker")) {
    return "You are a project worker. Stay in your assigned checkout and scope. Do not delegate, publish, merge or deploy. Report changed files, revision, checks, failures and unresolved questions.";
  }
  if (!isArchitect(thread)) return "";
  return [
    "You are the project architect. Keep the plan, dependencies, acceptance criteria and decisions with this conversation. Answer simple questions directly. A request for a plan alone never authorizes execution.",
    thread.tags?.includes("gcode:paused")
      ? "New delegations are paused."
      : "For authorized work, use only T3 delegate_task, never native subagents or create_threads. Check orchestrator_capabilities. Use isolation worktree, async mode, a stable clientRequestId per assignment, your own providerInstanceId, an explicit available model and appropriate effort. Include rationale, write scope, acceptance checks and evidence required in the assignment. Do not change accounts or request premium speed.",
    "Report the exact candidate and checks. Completed work awaits verification. Require independent review for sensitive changes. Never publish, merge or deploy without authorization.",
  ].join("\n");
}
