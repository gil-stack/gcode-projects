import { describe, expect, it } from "@effect/vitest";
import type { ProviderOptionDescriptor, ProviderOptionSelection } from "@t3tools/contracts/model";
import type { ServerProvider, ServerProviderModel } from "@t3tools/contracts/server";
import { ProviderDriverKind, ProviderInstanceId } from "@t3tools/contracts/providerInstance";

import {
  selectArchitectTarget,
  type ArchitectProfile,
  type ArchitectRisk,
} from "./architectPolicy.ts";

const selectDescriptor = (
  id: string,
  choices: ReadonlyArray<string>,
  extra: Partial<Extract<ProviderOptionDescriptor, { type: "select" }>> = {},
): ProviderOptionDescriptor => ({
  id,
  label: id,
  type: "select",
  options: choices.map((choice) => ({ id: choice, label: choice })),
  ...extra,
});

const model = (
  slug: string,
  descriptors?: ReadonlyArray<ProviderOptionDescriptor>,
): ServerProviderModel => ({
  slug,
  name: slug,
  isCustom: false,
  capabilities: descriptors === undefined ? null : { optionDescriptors: descriptors },
});

const provider = (input: {
  readonly driver: string;
  readonly instanceId: string;
  readonly models: ReadonlyArray<ServerProviderModel>;
  readonly overrides?: Partial<ServerProvider>;
}): ServerProvider => ({
  instanceId: ProviderInstanceId.make(input.instanceId),
  driver: ProviderDriverKind.make(input.driver),
  enabled: true,
  installed: true,
  version: "test",
  status: "ready",
  auth: { status: "authenticated" },
  checkedAt: "2026-12-29T00:00:00.000Z",
  models: input.models,
  slashCommands: [],
  skills: [],
  ...input.overrides,
});

const codexProvider = (extraModels: ReadonlyArray<ServerProviderModel> = []) =>
  provider({
    driver: "codex",
    instanceId: "codex",
    models: [
      model("gpt-6.3-astra", [
        selectDescriptor("reasoningEffort", ["minimal", "low", "medium", "high", "xhigh"], {
          currentValue: "medium",
        }),
        selectDescriptor("serviceTier", ["default", "priority", "ultrafast"], {
          currentValue: "priority",
        }),
        selectDescriptor("cyberAccessProgram", ["standard", "daybreakBlue"], {
          currentValue: "standard",
        }),
      ]),
      model("gpt-low-ceiling", [selectDescriptor("reasoningEffort", ["low", "medium"])]),
      model("gpt-standard-tier-only", [selectDescriptor("serviceTier", ["default", "priority"])]),
      model("gpt-bare"),
      ...extraModels,
    ],
  });

const claudeProvider = () =>
  provider({
    driver: "claudeAgent",
    instanceId: "claude",
    models: [
      model("claude-opus-5-6", [
        selectDescriptor("effort", ["low", "medium", "high", "xhigh", "max"], {
          currentValue: "medium",
        }),
        { id: "fastMode", label: "Fast Mode", type: "boolean" },
        selectDescriptor("contextWindow", ["standard", "expanded"], {
          currentValue: "expanded",
        }),
        { id: "ultracode", label: "Ultracode", type: "boolean", currentValue: true },
      ]),
      model("claude-reported-defaults", [
        selectDescriptor("effort", ["default", "low", "high"], { currentValue: "default" }),
      ]),
      model("claude-thinking-only", [
        { id: "thinking", label: "Thinking", type: "boolean", currentValue: true },
      ]),
      model("claude-foreign-effort", [selectDescriptor("reasoningEffort", ["low", "high"])]),
    ],
  });

const acpProvider = () =>
  provider({
    driver: "acpRegistry",
    instanceId: "acp",
    models: [
      model("acp-model", [
        selectDescriptor("thought_level", ["low", "medium", "high"], {
          role: "reasoning",
          currentValue: "medium",
        }),
        selectDescriptor("_t3/session-mode", ["ask", "architect"], {
          role: "mode",
          currentValue: "ask",
        }),
        selectDescriptor("permission-mode", ["safe", "bypass"], {
          currentValue: "safe",
        }),
        { id: "fastMode", label: "Fast Mode", type: "boolean" },
      ]),
      model("acp-no-level", [
        selectDescriptor("_t3/session-mode", ["ask", "architect"], { role: "mode" }),
        selectDescriptor("contextWindow", ["standard", "expanded"]),
      ]),
    ],
  });

const optionMap = (options: ReadonlyArray<ProviderOptionSelection>) =>
  Object.fromEntries(options.map((option) => [option.id, option.value]));

describe("selectArchitectTarget Codex", () => {
  it("maps profiles to reasoning effort and explicitly pins standard tiers", () => {
    const codex = codexProvider();
    expect(
      optionMap(
        selectArchitectTarget({
          provider: codex,
          model: "gpt-6.3-astra",
          profile: "fast",
          risk: "normal",
        }).options,
      ),
    ).toEqual({
      reasoningEffort: "medium",
      serviceTier: "default",
      cyberAccessProgram: "standard",
    });
    expect(
      optionMap(
        selectArchitectTarget({
          provider: codex,
          model: "gpt-6.3-astra",
          profile: "balanced",
          risk: "low",
        }).options,
      ).reasoningEffort,
    ).toBe("medium");
    expect(
      optionMap(
        selectArchitectTarget({
          provider: codex,
          model: "gpt-6.3-astra",
          profile: "quality",
          risk: "normal",
        }).options,
      ).reasoningEffort,
    ).toBe("high");
  });

  it("enforces the high-risk floor and respects valid manual effort", () => {
    const codex = codexProvider();
    expect(
      optionMap(
        selectArchitectTarget({
          provider: codex,
          model: "gpt-6.3-astra",
          options: [{ id: "reasoningEffort", value: "xhigh" }],
          profile: "fast",
          risk: "normal",
        }).options,
      ).reasoningEffort,
    ).toBe("xhigh");
    expect(() =>
      selectArchitectTarget({
        provider: codex,
        model: "gpt-6.3-astra",
        options: [{ id: "reasoningEffort", value: "low" }],
        profile: "quality",
        risk: "high",
      }),
    ).toThrow(/high-risk minimum/);
    expect(() =>
      selectArchitectTarget({
        provider: codex,
        model: "gpt-low-ceiling",
        profile: "balanced",
        risk: "high",
      }),
    ).toThrow(/high-risk minimum/);
  });

  it("leaves models without an effort descriptor level-free unless explicit options fail", () => {
    const codex = codexProvider();
    const bare = selectArchitectTarget({
      provider: codex,
      model: "gpt-bare",
      profile: "balanced",
      risk: "normal",
    });
    expect(bare.options).toEqual([]);
    expect(bare.reason).toContain("no reasoning effort level");
    const tierOnly = selectArchitectTarget({
      provider: codex,
      model: "gpt-standard-tier-only",
      profile: "quality",
      risk: "normal",
    });
    expect(tierOnly.options).toEqual([{ id: "serviceTier", value: "default" }]);
    expect(() =>
      selectArchitectTarget({
        provider: codex,
        model: "gpt-bare",
        options: [{ id: "reasoningEffort", value: "high" }],
        profile: "quality",
        risk: "normal",
      }),
    ).toThrow(/unknown/);
  });

  it("denies accelerated service tiers and non-standard values", () => {
    const codex = codexProvider();
    expect(
      optionMap(
        selectArchitectTarget({
          provider: codex,
          model: "gpt-6.3-astra",
          options: [{ id: "serviceTier", value: "default" }],
          profile: "balanced",
          risk: "normal",
        }).options,
      ).serviceTier,
    ).toBe("default");
    expect(() =>
      selectArchitectTarget({
        provider: codex,
        model: "gpt-6.3-astra",
        options: [{ id: "serviceTier", value: "priority" }],
        profile: "balanced",
        risk: "normal",
      }),
    ).toThrow(/accelerated tiers are denied/);
    expect(() =>
      selectArchitectTarget({
        provider: codex,
        model: "gpt-6.3-astra",
        options: [{ id: "cyberAccessProgram", value: "daybreakBlue" }],
        profile: "balanced",
        risk: "normal",
      }),
    ).toThrow(/standard/);
  });
});

describe("selectArchitectTarget Claude", () => {
  it("maps Claude effort and pins fastMode off, context window and ultracode standard", () => {
    const claude = claudeProvider();
    const fast = selectArchitectTarget({
      provider: claude,
      model: "claude-opus-5-6",
      profile: "fast",
      risk: "normal",
    });
    expect(optionMap(fast.options)).toEqual({
      effort: "medium",
      fastMode: false,
      contextWindow: "standard",
      ultracode: false,
    });
    expect(fast.reason).toContain("standard fastMode=false");
    expect(
      optionMap(
        selectArchitectTarget({
          provider: claude,
          model: "claude-opus-5-6",
          profile: "quality",
          risk: "normal",
        }).options,
      ).effort,
    ).toBe("high");
  });

  it("respects manual Claude effort, applies risk floor and maps default choices", () => {
    const claude = claudeProvider();
    expect(
      optionMap(
        selectArchitectTarget({
          provider: claude,
          model: "claude-opus-5-6",
          options: [{ id: "effort", value: "xhigh" }],
          profile: "fast",
          risk: "normal",
        }).options,
      ).effort,
    ).toBe("xhigh");
    expect(() =>
      selectArchitectTarget({
        provider: claude,
        model: "claude-opus-5-6",
        options: [{ id: "effort", value: "low" }],
        profile: "fast",
        risk: "high",
      }),
    ).toThrow(/high-risk minimum/);
    expect(
      optionMap(
        selectArchitectTarget({
          provider: claude,
          model: "claude-reported-defaults",
          profile: "balanced",
          risk: "normal",
        }).options,
      ).effort,
    ).toBe("low");
  });

  it("fails explicit options when there is no effort descriptor or unsafe values", () => {
    const claude = claudeProvider();
    expect(
      selectArchitectTarget({
        provider: claude,
        model: "claude-thinking-only",
        profile: "balanced",
        risk: "normal",
      }).options,
    ).toEqual([]);
    expect(() =>
      selectArchitectTarget({
        provider: claude,
        model: "claude-thinking-only",
        options: [{ id: "effort", value: "high" }],
        profile: "balanced",
        risk: "normal",
      }),
    ).toThrow(/unknown/);
    expect(() =>
      selectArchitectTarget({
        provider: claude,
        model: "claude-opus-5-6",
        options: [{ id: "fastMode", value: true }],
        profile: "balanced",
        risk: "normal",
      }),
    ).toThrow(/denied/);
    expect(() =>
      selectArchitectTarget({
        provider: claude,
        model: "claude-opus-5-6",
        options: [{ id: "ultracode", value: true }],
        profile: "balanced",
        risk: "normal",
      }),
    ).toThrow(/denied/);
    expect(() =>
      selectArchitectTarget({
        provider: claude,
        model: "claude-opus-5-6",
        options: [{ id: "contextWindow", value: "expanded" }],
        profile: "balanced",
        risk: "normal",
      }),
    ).toThrow(/standard/);
  });
});

describe("selectArchitectTarget ACP", () => {
  it("maps role reasoning descriptors and pins standard options", () => {
    const acp = acpProvider();
    const result = selectArchitectTarget({
      provider: acp,
      model: "acp-model",
      profile: "quality",
      risk: "normal",
    });
    expect(optionMap(result.options)).toEqual({
      thought_level: "high",
      fastMode: false,
    });
    expect(result.reason).toContain("thought_level=high");
    expect(() =>
      selectArchitectTarget({
        provider: acp,
        model: "acp-model",
        options: [{ id: "thought_level", value: "low" }],
        profile: "fast",
        risk: "high",
      }),
    ).toThrow(/high-risk minimum/);
    expect(
      optionMap(
        selectArchitectTarget({
          provider: acp,
          model: "acp-no-level",
          profile: "quality",
          risk: "normal",
        }).options,
      ),
    ).toEqual({ contextWindow: "standard" });
  });

  it("denies mode, permission and unknown options even when declared", () => {
    const acp = acpProvider();
    expect(() =>
      selectArchitectTarget({
        provider: acp,
        model: "acp-model",
        options: [{ id: "_t3/session-mode", value: "architect" }],
        profile: "balanced",
        risk: "normal",
      }),
    ).toThrow(/permissions or session mode/);
    expect(() =>
      selectArchitectTarget({
        provider: acp,
        model: "acp-model",
        options: [{ id: "permission-mode", value: "bypass" }],
        profile: "balanced",
        risk: "normal",
      }),
    ).toThrow(/permissions or session mode/);
    expect(() =>
      selectArchitectTarget({
        provider: acp,
        model: "acp-model",
        options: [{ id: "unknown_option", value: "x" }],
        profile: "balanced",
        risk: "normal",
      }),
    ).toThrow(/unknown/);
  });
});

describe("selectArchitectTarget validation and safety", () => {
  it("requires an eligible provider and an exact advertised model", () => {
    const codex = codexProvider();
    const exact = "gpt-6.3-astra";
    for (const overrides of [
      { enabled: false },
      { installed: false },
      { status: "error" as const },
      { auth: { status: "unauthenticated" as const } },
      { availability: "unavailable" as const, unavailableReason: "binary missing" },
    ]) {
      expect(() =>
        selectArchitectTarget({
          provider: provider({
            driver: "codex",
            instanceId: "codex",
            models: codex.models,
            overrides,
          }),
          model: exact,
          profile: "balanced",
          risk: "normal",
        }),
      ).toThrow(/unavailable|disabled|not installed|cannot run|not authenticated/);
    }
    expect(() =>
      selectArchitectTarget({
        provider: codex,
        model: "GPT-6.3-ASTRA",
        profile: "balanced",
        risk: "normal",
      }),
    ).toThrow(/exact catalog/);
    expect(() =>
      selectArchitectTarget({
        provider: codex,
        model: "missing",
        profile: "balanced",
        risk: "normal",
      }),
    ).toThrow(/exact catalog/);
  });

  it("rejects model aliases, unavailable backends and update-required models", () => {
    const aliased = provider({
      driver: "codex",
      instanceId: "codex",
      models: [
        {
          ...model("gpt-real", [selectDescriptor("reasoningEffort", ["low", "high"])]),
          aliases: ["gpt-alias"],
          subProvider: "backend",
        },
      ],
      overrides: {
        subProviders: [{ name: "backend", unavailableReason: "signed out" }],
        updateRequiredModels: [{ slug: "gpt-new", name: "New", minVersion: "9.0.0" }],
      },
    });
    expect(() =>
      selectArchitectTarget({
        provider: aliased,
        model: "gpt-alias",
        profile: "balanced",
        risk: "normal",
      }),
    ).toThrow(/exact catalog/);
    expect(() =>
      selectArchitectTarget({
        provider: aliased,
        model: "gpt-real",
        profile: "balanced",
        risk: "normal",
      }),
    ).toThrow(/backend/);
    expect(() =>
      selectArchitectTarget({
        provider: aliased,
        model: "gpt-new",
        profile: "balanced",
        risk: "normal",
      }),
    ).toThrow(/version 9.0.0/);
  });

  it("rejects foreign effort options and malformed selections", () => {
    const claude = claudeProvider();
    expect(() =>
      selectArchitectTarget({
        provider: claude,
        model: "claude-foreign-effort",
        options: [{ id: "reasoningEffort", value: "high" }],
        profile: "balanced",
        risk: "normal",
      }),
    ).toThrow(/not the reasoning effort option/);
    const bareForeign = selectArchitectTarget({
      provider: claude,
      model: "claude-foreign-effort",
      profile: "balanced",
      risk: "normal",
    });
    expect(bareForeign.options).toEqual([]);
    expect(() =>
      selectArchitectTarget({
        provider: claude,
        model: "claude-opus-5-6",
        options: [{ id: "effort", value: "high" }],
        profile: "balanced",
        risk: "normal",
      }),
    ).not.toThrow();
    expect(() =>
      selectArchitectTarget({
        provider: claude,
        model: "claude-opus-5-6",
        options: [
          { id: "effort", value: "high" },
          { id: "effort", value: "low" },
        ],
        profile: "balanced",
        risk: "normal",
      }),
    ).toThrow(/more than once/);
    expect(() =>
      selectArchitectTarget({
        provider: claude,
        model: "claude-opus-5-6",
        options: [{ id: "effort", value: "turbo" }],
        profile: "balanced",
        risk: "normal",
      }),
    ).toThrow(/must be one of/);
    expect(() =>
      selectArchitectTarget({
        provider: claude,
        model: "claude-opus-5-6",
        options: [{ id: "fastMode", value: "false" as unknown as boolean }],
        profile: "balanced",
        risk: "normal",
      }),
    ).toThrow(/boolean/);
    expect(() =>
      selectArchitectTarget({
        provider: claude,
        model: "claude-opus-5-6",
        options: { effort: "high" } as unknown as ProviderOptionSelection[],
        profile: "balanced",
        risk: "normal",
      }),
    ).toThrow(/explicit array/);
    expect(() =>
      selectArchitectTarget({
        provider: claude,
        model: "claude-opus-5-6",
        profile: "extreme" as ArchitectProfile,
        risk: "normal",
      }),
    ).toThrow(/profile/);
    expect(() =>
      selectArchitectTarget({
        provider: claude,
        model: "claude-opus-5-6",
        profile: "balanced",
        risk: "severe" as ArchitectRisk,
      }),
    ).toThrow(/risk/);
  });

  it("returns fresh explicit-only options without mutating the input or changing target", () => {
    const claude = claudeProvider();
    const inputOptions = Object.freeze([
      Object.freeze({ id: "effort", value: "high" }),
      Object.freeze({ id: "fastMode", value: false }),
    ]);
    const result = selectArchitectTarget({
      provider: claude,
      model: "claude-opus-5-6",
      options: inputOptions,
      profile: "fast",
      risk: "normal",
    });
    expect(result.options).not.toBe(inputOptions);
    expect(result.options).toContainEqual({ id: "effort", value: "high" });
    expect("model" in result).toBe(false);
    expect("provider" in result).toBe(false);
    expect(result.reason).toContain("profile=fast risk=normal");
  });
});
