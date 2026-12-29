import * as Schema from "effect/Schema";
import * as Option from "effect/Option";
import type { HostDevice } from "./DeviceHost.ts";

const decodeList = Schema.decodeUnknownOption(
  Schema.fromJsonString(
    Schema.Struct({
      devices: Schema.Record(
        Schema.String,
        Schema.Array(
          Schema.Struct({
            udid: Schema.String,
            name: Schema.String,
            state: Schema.String,
            isAvailable: Schema.Boolean,
          }),
        ),
      ),
    }),
  ),
);

// expo-device-hub 0.26.1 leaves out simulators that have never been booted.
// Keep the hub's entries authoritative and only add missing, available iOS devices.
export function missingIosSimulators(list: string, known: readonly HostDevice[]): HostDevice[] {
  const parsed = decodeList(list);
  if (Option.isNone(parsed)) return [];
  const ids = new Set(known.map((device) => device.id));
  const missing: HostDevice[] = [];
  for (const [runtime, devices] of Object.entries(parsed.value.devices)) {
    const version = /\.SimRuntime\.iOS-(\d+(?:-\d+)*)/.exec(runtime)?.[1];
    if (!version) continue;
    for (const device of devices) {
      if (!device.isAvailable || !device.name.trim() || !device.udid || ids.has(device.udid))
        continue;
      ids.add(device.udid);
      missing.push({
        platform: "ios",
        id: device.udid,
        name: device.name.trim(),
        booted: device.state === "Booted",
        version: "iOS " + version.replaceAll("-", "."),
        physical: false,
      });
    }
  }
  return missing;
}
