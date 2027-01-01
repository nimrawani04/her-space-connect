import { expect, it } from "vitest";
import { resolveSupabaseConfig } from "./config";

it("keeps the published site's own backend address with its own key", () => {
  const url = "https://c--example-prod.lovable.cloud";
  expect(resolveSupabaseConfig(url, "sb_publishable_own")).toEqual({ url, key: "sb_publishable_own" });
});

it("never mixes a key from one backend with the address of another", () => {
  const fallback = resolveSupabaseConfig(undefined, undefined);
  expect(resolveSupabaseConfig(undefined, "sb_publishable_own")).toEqual(fallback);
  expect(resolveSupabaseConfig("https://own.supabase.co", undefined)).toEqual(fallback);
});
