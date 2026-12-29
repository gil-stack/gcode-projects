import * as Schema from "effect/Schema";
import { useLocalStorage } from "~/hooks/useLocalStorage";
import { useServerConfigs } from "~/state/entities";
import { isElectron } from "~/env";

export function useProjectsMode() {
  const configs = useServerConfigs();
  return isElectron || [...configs.values()].some((config) => config.projectArchitectV1 === true);
}

export function useProjectSidebarCollapsed() {
  return useLocalStorage("gcode.projects.collapsed", false, Schema.Boolean);
}
