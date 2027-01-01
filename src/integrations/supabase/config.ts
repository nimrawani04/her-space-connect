const DEFAULT_SUPABASE_URL = "https://syvqiqhyaoohbjbkftaj.supabase.co";
const DEFAULT_SUPABASE_PUBLISHABLE_KEY = "sb_publishable_B8OjiP_STSjviMyhtF_5RQ_D5mRy53U";

type SupabaseConfig = { url: string; key: string };

// The URL and key always come from the same place: a key only works with its own backend.
// Published Lovable builds use a *.lovable.cloud URL, so any https URL is valid.
export function resolveSupabaseConfig(
  envUrl: string | undefined,
  envKey: string | undefined,
): SupabaseConfig {
  const url = envUrl?.trim() ?? "";
  const key = envKey?.trim() ?? "";
  const usable =
    url.startsWith("https://") &&
    !url.includes("<") &&
    key !== "" &&
    !key.startsWith("sb_secret_") &&
    key !== "replace_with_your_supabase_publishable_or_anon_key" &&
    key !== "your_supabase_publishable_or_anon_key";
  return usable
    ? { url, key }
    : { url: DEFAULT_SUPABASE_URL, key: DEFAULT_SUPABASE_PUBLISHABLE_KEY };
}

function currentConfig(): SupabaseConfig {
  return resolveSupabaseConfig(
    import.meta.env.VITE_SUPABASE_URL || process.env.SUPABASE_URL,
    import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY || process.env.SUPABASE_PUBLISHABLE_KEY,
  );
}

export function getSupabaseUrl(): string {
  return currentConfig().url;
}

export function getSupabasePublishableKey(): string {
  return currentConfig().key;
}

export function hasSupabaseBrowserConfig(): boolean {
  const url = getSupabaseUrl();
  const key = getSupabasePublishableKey();

  return Boolean(
    url &&
    key &&
    key !== "replace_with_your_supabase_publishable_or_anon_key" &&
    key !== "your_supabase_publishable_or_anon_key",
  );
}
