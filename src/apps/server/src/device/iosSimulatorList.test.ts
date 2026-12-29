import { expect, it } from "@effect/vitest";
import { missingIosSimulators } from "./iosSimulatorList.ts";

it("adds unused iPhones only once without changing a live hub device", () => {
  const phone = { udid: "new", name: "QA", state: "Shutdown", isAvailable: true };
  const existing = {
    id: "live",
    name: "Active",
    version: "iOS",
    platform: "ios",
    booted: true,
    physical: false,
  } as const;
  const list = JSON.stringify({
    devices: {
      "com.apple.CoreSimulator.SimRuntime.iOS-27-2": [
        phone,
        phone,
        { ...phone, udid: "live" },
        { ...phone, udid: "old", isAvailable: false },
      ],
      "com.apple.CoreSimulator.SimRuntime.watchOS-27": [{ ...phone, udid: "watch" }],
    },
  });
  expect(missingIosSimulators(list, [existing])).toEqual([
    { ...existing, id: "new", name: "QA", booted: false, version: "iOS 27.2" },
  ]);
  expect(missingIosSimulators("not JSON", [existing])).toEqual([]);
});
