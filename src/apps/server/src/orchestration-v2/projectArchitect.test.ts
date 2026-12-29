import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import { RunId, ThreadId } from "@t3tools/contracts/baseSchemas";
import { buildCodexAdditionalContext } from "../provider/CodexDeveloperInstructions.ts";
import {
  inlineWorkerQuestions,
  isDirectThreadRequest,
  projectContext,
} from "./projectArchitect.ts";

const root = {
  parentThreadId: null,
  relationshipToParent: null,
  rootThreadId: ThreadId.make("root"),
};
const child = {
  ...root,
  parentThreadId: root.rootThreadId,
  relationshipToParent: "subagent" as const,
};
const architect = { tags: ["gcode:architect"], lineage: root };

describe("projectContext", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("leads with a self-contained delegation even for a read-only question", () => {
    vi.stubEnv("T3CODE_PROJECT_ARCHITECT", "1");
    const instructions = projectContext(architect);
    expect(instructions.split("\n")[0]).toContain("even a simple question");
    expect(instructions.split("\n")[0]).toContain("delegate it before");
    for (const rule of [
      "read-only",
      "acceptance criteria",
      "Validación funcional real",
      "delegate_task",
      "isolation worktree",
      "mode async",
      "clientRequestId",
      "taskId",
      "task_status",
      "reuse on retry",
      "requests not to delegate",
    ]) {
      expect(instructions).toContain(rule);
    }
  });

  it("handles a delegated update without repeating launch instructions or changing a pause", () => {
    vi.stubEnv("T3CODE_PROJECT_ARCHITECT", "1");
    const update = {
      role: "user",
      createdBy: "agent",
      text: "Abre un hilo",
      notification: {
        source: { kind: "delegated_task", taskIds: [] },
        outcome: "updated",
        summary: "Question",
      },
    } as const;
    const context = projectContext(architect, update);
    expect(context).toContain("ask the user once");
    expect(
      projectContext(architect, {
        role: "user",
        createdBy: "agent",
        text: "Task result",
        delegatedCompletion: { parentRunId: RunId.make("run:parent"), generation: 1, taskIds: [] },
      }),
    ).toBe(context);
    expect(context).not.toContain("delegate_task");
    expect(context).not.toContain("t3_thread_launch");
    expect(
      projectContext({ ...architect, tags: [...architect.tags, "gcode:paused"] }, update),
    ).toContain("paused");
    expect(projectContext({ lineage: child, tags: ["gcode:worker"] })).toContain(
      "structured question",
    );
  });

  it("inlines complete short forms only, preserving choice values and excluding prefilled data", () => {
    const option = { label: "Table", description: "Columns", value: "table" };
    const question = { id: "format", header: "Output", question: "Format?", options: [option] };
    expect(inlineWorkerQuestions([question])).toBe(JSON.stringify([question]));
    expect(inlineWorkerQuestions([])).toBeNull();
    expect(inlineWorkerQuestions([question, { ...question, initialAnswer: "private" }])).toBeNull();
    expect(
      inlineWorkerQuestions([{ ...question, options: [{ ...option, preview: "private" }] }]),
    ).toBeNull();
    expect(inlineWorkerQuestions([{ ...question, question: "x".repeat(1501) }])).toBeNull();
  });

  it("launches the requested conversation with its message, without a helper assignment", () => {
    vi.stubEnv("T3CODE_PROJECT_ARCHITECT", "1");
    const request = {
      createdBy: "user",
      role: "user",
      text: "Abre un hilo nuevo de DeepSeek y dile hola y test",
    } as const;
    const instructions = projectContext(architect, request);
    expect(instructions).toContain("t3_thread_launch");
    expect(instructions).toContain("message on that same launch");
    expect(instructions).not.toContain("delegate_task");
    expect(
      projectContext({ ...architect, tags: [...architect.tags, "gcode:paused"] }, request),
    ).not.toContain("t3_thread_launch");
    expect(isDirectThreadRequest({ ...request, createdBy: "agent" })).toBe(false);
    for (const text of [
      "¿Cómo se abre un hilo?",
      "Investiga cómo crear un hilo",
      "Delega la revisión a QA",
      "No abras un hilo",
    ]) {
      expect(projectContext(architect, { ...request, text })).toContain("delegate_task");
    }
  });

  it("keeps delegation first for Astra at xhigh even with native subagents available", () => {
    vi.stubEnv("T3CODE_PROJECT_ARCHITECT", "1");
    const context = buildCodexAdditionalContext(
      { model: "gpt-6.3-astra", reasoningEffort: "xhigh" },
      { browser: true, device: true, nativeSubagents: true },
    );
    const rules = context.t3_code_orchestration_01?.value;
    expect(rules).toContain("delegate_task first");
    expect(rules).toContain("t3_thread_launch once");
    expect(rules).not.toContain("Ordinary coding tasks need no T3 tools");
    expect(rules).not.toContain("spawn_agent");
  });

  it("never prompts for a new delegation during a pause or inside a worker", () => {
    vi.stubEnv("T3CODE_PROJECT_ARCHITECT", "1");
    const paused = projectContext({ lineage: root, tags: [...architect.tags, "gcode:paused"] });
    const worker = projectContext({ lineage: child, tags: ["gcode:worker"] });
    expect(paused).toContain("paused");
    expect(worker).toContain("Do not delegate");
    expect(paused + worker).not.toContain("delegate_task");
    expect(projectContext({ ...architect, lineage: child })).toBe("");
    expect(projectContext({ lineage: root, tags: [] })).toBe("");
  });

  it("keeps project instructions out of other apps", () => {
    vi.stubEnv("T3CODE_PROJECT_ARCHITECT", "0");
    expect(projectContext(architect)).toBe("");
  });
});
