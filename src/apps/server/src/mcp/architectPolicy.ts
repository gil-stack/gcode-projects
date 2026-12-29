import type { ProviderOptionDescriptor, ProviderOptionSelection } from "@t3tools/contracts/model";
import type { ModelSelection } from "@t3tools/contracts/modelSelection";
import type { ServerProvider } from "@t3tools/contracts/server";

const ARCHITECT_PROFILES = ["fast", "balanced", "quality"] as const;
export type ArchitectProfile = (typeof ARCHITECT_PROFILES)[number];

const ARCHITECT_RISKS = ["low", "normal", "high"] as const;
export type ArchitectRisk = (typeof ARCHITECT_RISKS)[number];

export interface ArchitectTargetInput {
  readonly provider: ServerProvider;
  readonly model: string;
  readonly options?: ModelSelection["options"];
  readonly profile: ArchitectProfile;
  readonly risk: ArchitectRisk;
}

export interface ArchitectTarget {
  readonly options: ReadonlyArray<ProviderOptionSelection>;
  readonly reason: string;
}

type SelectDescriptor = Extract<ProviderOptionDescriptor, { type: "select" }>;

const PROFILE_EFFORT: Readonly<
  Record<ArchitectProfile, { readonly id: string; readonly rank: number }>
> = {
  fast: { id: "low", rank: 2 },
  balanced: { id: "medium", rank: 3 },
  quality: { id: "high", rank: 4 },
};

const HIGH_EFFORT_RANK = 4;
const EFFORT_LIKE_OPTION_IDS = new Set([
  "reasoningEffort",
  "reasoning_effort",
  "effort",
  "thought_level",
  "thoughtLevel",
]);
const STANDARD_OFF_BOOLEAN_IDS = new Set(["fastMode", "ultracode"]);

function effortRank(value: string): number | undefined {
  const normalized = value.trim().toLowerCase();
  if (normalized === "none" || normalized === "off" || normalized === "disabled") return 0;
  if (normalized === "minimal" || normalized === "min") return 1;
  if (normalized === "low") return 2;
  if (normalized === "medium" || normalized === "med" || normalized === "mid") return 3;
  if (normalized === "high") return 4;
  if (
    normalized === "xhigh" ||
    normalized === "extra-high" ||
    normalized === "extrahigh" ||
    normalized === "super-high" ||
    normalized === "superhigh"
  ) {
    return 5;
  }
  if (normalized === "max" || normalized === "maximum") return 6;
  if (normalized === "ultra" || normalized === "ultracode" || normalized === "ultrathink") {
    return 7;
  }

  return undefined;
}

function isPermissionOrModeOption(
  id: string,
  descriptor: ProviderOptionDescriptor | undefined,
): boolean {
  if (descriptor?.role === "mode") return true;
  const lower = id.trim().toLowerCase();
  if (lower === "_t3/session-mode") return true;
  const normalized = lower.replace(/[\s_/]+/g, "-");
  if (normalized === "mode" || normalized.endsWith("-mode")) return true;
  if (normalized === "autopilot" || normalized === "yolo") return true;
  return /(?:^|-)(permission|permissions|approval|approvals|sandbox|access|autonomy|approve)(?:-|$)/.test(
    normalized,
  );
}

function findEffortDescriptor(
  provider: ServerProvider,
  descriptors: ReadonlyArray<ProviderOptionDescriptor>,
): SelectDescriptor | undefined {
  const selects = descriptors.filter(
    (descriptor): descriptor is SelectDescriptor => descriptor.type === "select",
  );
  if (provider.driver === "codex") {
    return selects.find((descriptor) => descriptor.id === "reasoningEffort");
  }
  if (provider.driver === "claudeAgent") {
    return selects.find((descriptor) => descriptor.id === "effort");
  }
  return selects.find((descriptor) => descriptor.role === "reasoning");
}

function standardSelectionFor(
  descriptor: ProviderOptionDescriptor,
  effortDescriptorId: string | undefined,
): ProviderOptionSelection | undefined {
  if (descriptor.id === effortDescriptorId) return undefined;
  if (isPermissionOrModeOption(descriptor.id, descriptor)) return undefined;
  if (descriptor.type === "boolean") {
    return STANDARD_OFF_BOOLEAN_IDS.has(descriptor.id)
      ? { id: descriptor.id, value: false }
      : undefined;
  }
  if (descriptor.id === "serviceTier") {
    const choice =
      descriptor.options.find((option) => option.id === "default") ??
      descriptor.options.find((option) => option.id === "standard");
    return choice === undefined ? undefined : { id: descriptor.id, value: choice.id };
  }
  if (!["contextWindow", "cyberAccessProgram"].includes(descriptor.id)) return undefined;
  const standard = descriptor.options.find((option) => option.id === "standard");
  return standard === undefined ? undefined : { id: descriptor.id, value: standard.id };
}

function assertProviderAndModel(provider: ServerProvider, model: string) {
  if (provider === null || typeof provider !== "object") {
    throw new Error("Architect target provider must be a ServerProvider snapshot.");
  }
  if (provider.availability === "unavailable") {
    throw new Error(
      `Provider ${provider.instanceId} is unavailable${provider.unavailableReason ? `: ${provider.unavailableReason}` : "."}`,
    );
  }
  if (!provider.enabled) {
    throw new Error(`Provider ${provider.instanceId} is disabled.`);
  }
  if (!provider.installed) {
    throw new Error(`Provider ${provider.instanceId} is not installed.`);
  }
  if (provider.status === "error" || provider.status === "disabled") {
    throw new Error(
      `Provider ${provider.instanceId} cannot run tasks${provider.message ? `: ${provider.message}` : "."}`,
    );
  }
  if (provider.auth?.status === "unauthenticated") {
    throw new Error(`Provider ${provider.instanceId} is not authenticated.`);
  }
  if (typeof model !== "string" || model.length === 0) {
    throw new Error("Architect target model must be a non-empty exact model slug.");
  }
  const advertised = provider.models.find((candidate) => candidate.slug === model);
  if (advertised === undefined) {
    const updateRequired = provider.updateRequiredModels?.find(
      (candidate) => candidate.slug === model,
    );
    throw new Error(
      updateRequired === undefined
        ? `Model ${model} is not in provider ${provider.instanceId}'s exact catalog.`
        : `Model ${model} needs provider ${provider.instanceId} version ${updateRequired.minVersion} or newer.`,
    );
  }
  if (advertised.subProvider !== undefined) {
    const backend = provider.subProviders?.find(
      (candidate) => candidate.name === advertised.subProvider,
    );
    if (backend?.unavailableReason !== undefined) {
      throw new Error(
        `Model ${model} backend ${advertised.subProvider} is unavailable: ${backend.unavailableReason}`,
      );
    }
  }
  return advertised;
}

function validateExplicitOptions(input: {
  readonly provider: ServerProvider;
  readonly model: string;
  readonly options: ModelSelection["options"];
  readonly descriptors: ReadonlyArray<ProviderOptionDescriptor>;
  readonly effortDescriptor: SelectDescriptor | undefined;
}): ReadonlyArray<ProviderOptionSelection> {
  const raw = input.options;
  if (raw === undefined) return [];
  if (!Array.isArray(raw)) {
    throw new Error("Architect target options must be an explicit array of option selections.");
  }
  const seen = new Set<string>();
  const validated: Array<ProviderOptionSelection> = [];
  for (const selection of raw) {
    if (
      selection === null ||
      typeof selection !== "object" ||
      typeof selection.id !== "string" ||
      selection.id.length === 0 ||
      selection.id.trim() !== selection.id ||
      (typeof selection.value !== "string" && typeof selection.value !== "boolean")
    ) {
      throw new Error("Architect target options contain a malformed option selection.");
    }
    if (seen.has(selection.id)) {
      throw new Error(`Option ${selection.id} was specified more than once.`);
    }
    seen.add(selection.id);

    const descriptor = input.descriptors.find((candidate) => candidate.id === selection.id);
    if (descriptor === undefined) {
      const supported = input.descriptors.map((candidate) => candidate.id).join(", ") || "none";
      throw new Error(
        `Option ${selection.id} is unknown for model ${input.model} on provider ${input.provider.instanceId}; supported options: ${supported}.`,
      );
    }
    if (EFFORT_LIKE_OPTION_IDS.has(selection.id) && input.effortDescriptor?.id !== selection.id) {
      throw new Error(
        `Option ${selection.id} is not the reasoning effort option for provider ${input.provider.instanceId} (driver ${input.provider.driver}).`,
      );
    }
    if (descriptor.type === "boolean") {
      if (typeof selection.value !== "boolean") {
        throw new Error(`Option ${selection.id} expects a boolean value.`);
      }
    } else if (
      typeof selection.value !== "string" ||
      !descriptor.options.some((option) => option.id === selection.value)
    ) {
      const choices = descriptor.options.map((option) => option.id).join(", ") || "none";
      throw new Error(`Option ${selection.id} must be one of: ${choices}.`);
    }
    if (isPermissionOrModeOption(selection.id, descriptor)) {
      throw new Error(
        `Option ${selection.id} changes permissions or session mode and is denied for delegated tasks.`,
      );
    }
    if (input.effortDescriptor?.id === selection.id) {
      validated.push({ id: selection.id, value: selection.value });
      continue;
    }
    if (descriptor.type === "boolean" && STANDARD_OFF_BOOLEAN_IDS.has(descriptor.id)) {
      if (selection.value !== false) {
        throw new Error(
          `Option ${selection.id} cannot be enabled; premium or accelerated execution is denied for delegated tasks.`,
        );
      }
      validated.push({ id: selection.id, value: false });
      continue;
    }
    if (descriptor.id === "serviceTier") {
      const standard = standardSelectionFor(descriptor, input.effortDescriptor?.id);
      if (standard === undefined) {
        throw new Error(
          `Option serviceTier has no standard tier for model ${input.model}; non-standard tiers are denied.`,
        );
      }
      if (selection.value !== standard.value) {
        throw new Error(
          `Option serviceTier must be standard (${String(standard.value)}); accelerated tiers are denied for delegated tasks.`,
        );
      }
      validated.push({ id: descriptor.id, value: standard.value });
      continue;
    }
    const standard = standardSelectionFor(descriptor, input.effortDescriptor?.id);
    if (standard === undefined || selection.value !== standard.value) {
      throw new Error(
        `Option ${selection.id} must be standard; premium or non-standard values are denied for delegated tasks.`,
      );
    }
    validated.push({ id: selection.id, value: selection.value });
  }
  return validated;
}

function chooseAtLeast(
  choices: ReadonlyArray<{ readonly id: string; readonly value: string; readonly rank: number }>,
  minimumRank: number,
): { readonly value: string; readonly rank: number } | undefined {
  let best: { readonly value: string; readonly rank: number } | undefined;
  for (const choice of choices) {
    if (choice.rank < minimumRank) continue;
    if (best === undefined || choice.rank < best.rank) {
      best = { value: choice.value, rank: choice.rank };
    }
  }
  return best;
}

function chooseEffort(input: {
  readonly descriptor: SelectDescriptor;
  readonly profile: ArchitectProfile;
  readonly risk: ArchitectRisk;
  readonly manual: string | undefined;
}): { readonly value: string; readonly detail: string } | undefined {
  const promptInjected = new Set(input.descriptor.promptInjectedValues ?? []);
  const choices = input.descriptor.options.flatMap((option) => {
    if (promptInjected.has(option.id)) return [];
    if (option.id.toLowerCase() === "default") return [];
    const rank = effortRank(option.id);
    return rank === undefined || rank > 6 ? [] : [{ id: option.id, value: option.id, rank }];
  });

  if (input.manual !== undefined) {
    const manualRank = effortRank(input.manual);
    if (manualRank === undefined || promptInjected.has(input.manual) || manualRank > 6)
      throw new Error("Unsupported effort for delegated tasks.");
    if (input.risk !== "high") {
      return {
        value: input.manual,
        detail: `manual ${input.descriptor.id}=${input.manual} respected`,
      };
    }
    if (manualRank !== undefined && manualRank >= HIGH_EFFORT_RANK) {
      return { value: input.manual, detail: "manual high effort" };
    }
    throw new Error("Explicit effort conflicts with the high-risk minimum.");
  }

  const desired =
    PROFILE_EFFORT[
      input.profile === "fast" && input.risk === "normal" ? "balanced" : input.profile
    ];
  if (input.risk === "high") {
    const selected = chooseAtLeast(choices, Math.max(desired.rank, HIGH_EFFORT_RANK));
    if (selected === undefined) {
      throw new Error(
        `Model's ${input.descriptor.id} options cannot meet the high-risk minimum effort (high).`,
      );
    }
    return {
      value: selected.value,
      detail:
        desired.rank >= HIGH_EFFORT_RANK
          ? `profile=${input.profile} selected ${selected.value}`
          : `profile=${input.profile} raised to ${selected.value} for high-risk minimum high`,
    };
  }
  if (choices.length === 0) return undefined;

  const exact =
    choices.find((choice) => choice.id.toLowerCase() === desired.id) ??
    choices.find((choice) => choice.rank === desired.rank);
  if (exact !== undefined) {
    return {
      value: exact.value,
      detail: `profile=${input.profile} selected ${exact.value}`,
    };
  }
  const nearest = choices.toSorted((left, right) => {
    const distance = Math.abs(left.rank - desired.rank) - Math.abs(right.rank - desired.rank);
    return distance !== 0 ? distance : left.rank - right.rank;
  })[0];
  return nearest === undefined
    ? undefined
    : {
        value: nearest.value,
        detail: `profile=${input.profile} selected nearest available ${nearest.value} (wanted ${desired.id})`,
      };
}

function assertValidProfileAndRisk(profile: unknown, risk: unknown) {
  if (!ARCHITECT_PROFILES.includes(profile as ArchitectProfile)) {
    throw new Error(`Unknown architect profile ${String(profile)}.`);
  }
  if (!ARCHITECT_RISKS.includes(risk as ArchitectRisk)) {
    throw new Error(`Unknown architect risk ${String(risk)}.`);
  }
}

export function selectArchitectTarget(input: ArchitectTargetInput): ArchitectTarget {
  assertValidProfileAndRisk(input.profile, input.risk);
  const model = assertProviderAndModel(input.provider, input.model);
  const descriptors = model.capabilities?.optionDescriptors ?? [];
  const effortDescriptor = findEffortDescriptor(input.provider, descriptors);

  const explicit = validateExplicitOptions({
    provider: input.provider,
    model: input.model,
    options: input.options,
    descriptors,
    effortDescriptor,
  });

  if (input.risk === "high" && !effortDescriptor)
    throw new Error("No effort descriptor for high-risk minimum.");
  if (
    descriptors.some(
      (d) => d.id === "serviceTier" && !standardSelectionFor(d, effortDescriptor?.id),
    )
  )
    throw new Error("No standard service tier available.");
  const manualEffort = explicit.find((selection) => selection.id === effortDescriptor?.id)?.value;
  const effort =
    effortDescriptor === undefined
      ? undefined
      : chooseEffort({
          descriptor: effortDescriptor,
          profile: input.profile,
          risk: input.risk,
          manual: typeof manualEffort === "string" ? manualEffort : undefined,
        });

  const resolved = new Map<string, ProviderOptionSelection>();
  for (const selection of explicit) {
    if (selection.id === effortDescriptor?.id) continue;
    resolved.set(selection.id, { id: selection.id, value: selection.value });
  }
  if (effortDescriptor !== undefined && effort !== undefined) {
    resolved.set(effortDescriptor.id, { id: effortDescriptor.id, value: effort.value });
  }
  for (const descriptor of descriptors) {
    const standard = standardSelectionFor(descriptor, effortDescriptor?.id);
    if (standard !== undefined) resolved.set(descriptor.id, standard);
  }

  const options: Array<ProviderOptionSelection> = [];
  const emitted = new Set<string>();
  for (const descriptor of descriptors) {
    if (emitted.has(descriptor.id)) continue;
    const selection = resolved.get(descriptor.id);
    if (selection === undefined) continue;
    emitted.add(descriptor.id);
    options.push({ id: selection.id, value: selection.value });
  }

  const details: Array<string> = [];
  if (effortDescriptor === undefined) {
    details.push("no reasoning effort level selected (model has no matching effort descriptor)");
  } else if (effort === undefined) {
    details.push(
      `no reasoning effort level selected (${effortDescriptor.id} has no usable levels)`,
    );
  } else {
    details.push(`effort ${effortDescriptor.id}=${effort.value} (${effort.detail})`);
  }
  for (const selection of options) {
    if (selection.id === effortDescriptor?.id) continue;
    if (STANDARD_OFF_BOOLEAN_IDS.has(selection.id) && selection.value === false) {
      details.push(`standard ${selection.id}=false`);
    } else if (
      selection.id === "serviceTier" ||
      descriptors.some(
        (descriptor) =>
          descriptor.id === selection.id &&
          descriptor.type === "select" &&
          descriptor.options.some((option) => option.id === "standard"),
      )
    ) {
      details.push(`standard ${selection.id}=${String(selection.value)}`);
    }
  }

  return {
    options,
    reason: `profile=${input.profile} risk=${input.risk}: ${details.join("; ")}`,
  };
}
