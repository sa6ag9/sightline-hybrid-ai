/**
 * probe.js — Chrome Prompt API availability probe. No Firebase imports, so
 * demo mode can use it too. Never throws.
 *
 * Returns one of OnDeviceAvailability: "available" | "downloadable" |
 * "downloading" | "unavailable" | "api-missing" | "unknown".
 */
import { OnDeviceAvailability } from "./router.js";

export async function probeOnDevice() {
  try {
    if (typeof LanguageModel === "undefined") {
      return OnDeviceAvailability.API_MISSING;
    }
    const availability = await LanguageModel.availability({
      expectedInputs: [{ type: "text", languages: ["en"] }],
      expectedOutputs: [{ type: "text", languages: ["en"] }],
    });
    return availability ?? OnDeviceAvailability.UNKNOWN;
  } catch {
    return OnDeviceAvailability.UNKNOWN;
  }
}
