import { cleanup } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import {
  createDefaultStep3Draft,
  loadSavedFinanceProfile,
  removeSavedFinanceProfile,
  SAVED_PROFILE_STORAGE_KEY,
  saveFinanceProfile,
  sanitizeStep3DraftForStorage,
} from "../lib/storage";

afterEach(() => {
  cleanup();
  window.localStorage.removeItem(SAVED_PROFILE_STORAGE_KEY);
  window.localStorage.removeItem("unrelated_app_key");
});

describe("Legacy profile storage privacy sanitization", () => {
  it("sanitizes stored Step3Draft to exclude images/base64/keys and deletes selectively", () => {
    window.localStorage.setItem("unrelated_app_key", "must-stay");

    const baseDraft = createDefaultStep3Draft();
    baseDraft.initialBalanceText = "18.500.000";
    baseDraft.reserveFloorText = "6.000.000";

    const poisonedInput = {
      ...baseDraft,
      images: [{ data_base64: "SECRET_BASE64" }],
      GEMINI_API_KEY: "should-never-persist",
    };

    const sanitized = sanitizeStep3DraftForStorage(poisonedInput);
    expect(sanitized).not.toBeNull();
    expect(JSON.stringify(sanitized)).not.toContain("SECRET_BASE64");
    expect(JSON.stringify(sanitized)).not.toContain("GEMINI_API_KEY");

    const envelope = saveFinanceProfile(sanitized!);
    expect(envelope).not.toBeNull();
    expect(loadSavedFinanceProfile()?.step3Draft.initialBalanceText).toBe("18.500.000");

    // Corrupted JSON never crashes load
    window.localStorage.setItem(SAVED_PROFILE_STORAGE_KEY, "{not-valid-json");
    expect(loadSavedFinanceProfile()).toBeNull();

    // Selective delete leaves unrelated keys intact
    saveFinanceProfile(sanitized!);
    removeSavedFinanceProfile();
    expect(window.localStorage.getItem(SAVED_PROFILE_STORAGE_KEY)).toBeNull();
    expect(window.localStorage.getItem("unrelated_app_key")).toBe("must-stay");
  });
});
