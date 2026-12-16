import { createClient } from "@supabase/supabase-js";

const url = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim();
const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY?.trim();

export function configurationError(): string | null {
  if (!url || !key)
    return "The workspace service has not been configured. Set the Supabase project URL and publishable key for this application.";
  try {
    const parsed = new URL(url);
    if (
      parsed.protocol !== "https:" &&
      !["localhost", "127.0.0.1"].includes(parsed.hostname)
    )
      return "The workspace service must use HTTPS.";
    if (key.startsWith("sb_secret_"))
      return "A private server key was supplied to the browser. Replace it with the project's publishable key.";
    if (key.split(".").length === 3) {
      const payload = JSON.parse(
        atob(key.split(".")[1].replace(/-/g, "+").replace(/_/g, "/")),
      );
      if (payload.role !== "anon")
        return "Use a Supabase publishable or legacy anon key. Private service keys must never be placed in this application.";
    } else if (!key.startsWith("sb_publishable_"))
      return "Enter the Supabase project's publishable key.";
  } catch {
    return "The workspace service configuration is invalid.";
  }
  return null;
}

export const supabase = configurationError()
  ? null
  : createClient(url!, key!, {
      auth: {
        persistSession: true,
        autoRefreshToken: true,
        detectSessionInUrl: true,
        flowType: "pkce",
      },
      global: {
        fetch: (input, init) => fetch(input, { ...init, cache: "no-store" }),
        headers: { "X-Client-Info": "heartbeat-listener-web/1.0" },
      },
    });

export function requireSupabase() {
  if (!supabase)
    throw new Error(
      configurationError() || "The workspace service is unavailable.",
    );
  return supabase;
}
