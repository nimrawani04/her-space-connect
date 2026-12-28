import { supabase } from "@/integrations/supabase/client";

export type Professional = {
  id: string;
  listing_kind?: "mentor" | "service";
  user_id?: string;
  name: string;
  headline: string;
  bio: string | null;
  expertise: string[];
  hourly_rate: number | null;
  location: string;
  avatar_url?: string | null;
  is_verified?: boolean;
  category: string;
  created_at?: string;
};

export const PROFESSIONAL_CATEGORIES = [
  "All",
  "Health & Medicine",
  "Legal & Advocacy",
  "Tech & AI",
  "Therapy & Wellness",
  "Education & Tutoring",
  "Design & Creative",
  "Business & Finance",
] as const;

export function categorizeProfessional(headline: string, expertise: string[] = []): string {
  const text = `${headline} ${expertise.join(" ")}`.toLowerCase();
  if (
    text.includes("doctor") ||
    text.includes("md") ||
    text.includes("health") ||
    text.includes("hormone") ||
    text.includes("fertility") ||
    text.includes("medical") ||
    text.includes("obgyn") ||
    text.includes("clinic")
  ) {
    return "Health & Medicine";
  }
  if (
    text.includes("law") ||
    text.includes("attorney") ||
    text.includes("legal") ||
    text.includes("contract") ||
    text.includes("rights") ||
    text.includes("advocacy")
  ) {
    return "Legal & Advocacy";
  }
  if (
    text.includes("ai") ||
    text.includes("developer") ||
    text.includes("engineer") ||
    text.includes("machine learning") ||
    text.includes("code") ||
    text.includes("tech") ||
    text.includes("python") ||
    text.includes("data science")
  ) {
    return "Tech & AI";
  }
  if (
    text.includes("therap") ||
    text.includes("mental") ||
    text.includes("somatic") ||
    text.includes("psych") ||
    text.includes("counsel") ||
    text.includes("mindful") ||
    text.includes("burnout")
  ) {
    return "Therapy & Wellness";
  }
  if (
    text.includes("tutor") ||
    text.includes("teach") ||
    text.includes("educat") ||
    text.includes("academic") ||
    text.includes("professor") ||
    text.includes("curriculum") ||
    text.includes("intern") ||
    text.includes("student")
  ) {
    return "Education & Tutoring";
  }
  if (
    text.includes("design") ||
    text.includes("ux") ||
    text.includes("brand") ||
    text.includes("figma") ||
    text.includes("art") ||
    text.includes("writer") ||
    text.includes("content")
  ) {
    return "Design & Creative";
  }
  if (
    text.includes("finance") ||
    text.includes("founder") ||
    text.includes("product") ||
    text.includes("business") ||
    text.includes("invest") ||
    text.includes("market") ||
    text.includes("startup") ||
    text.includes("pm")
  ) {
    return "Business & Finance";
  }
  return "Tech & AI";
}

export function isMyProfessional(pro: Professional, currentUserId: string | null): boolean {
  return Boolean(currentUserId && pro.user_id === currentUserId);
}

export async function fetchAllProfessionals(): Promise<Professional[]> {
  const result: Professional[] = [];
  const seenIds = new Set<string>();

  // 1. Fetch from Supabase mentors table (real-time data)
  try {
    const { data: mentorsData, error: mErr } = await supabase
      .from("mentors")
      .select("*")
      .order("created_at", { ascending: false })
      .limit(100);

    if (!mErr && mentorsData && mentorsData.length > 0) {
      const userIds = mentorsData.map((m: any) => m.user_id).filter(Boolean);
      let profilesMap: Record<string, any> = {};

      if (userIds.length > 0) {
        const { data: profilesData } = await supabase
          .from("profiles")
          .select("id, display_name, city, country, avatar_url, is_verified")
          .in("id", userIds);

        if (profilesData) {
          profilesMap = Object.fromEntries(profilesData.map((p: any) => [p.id, p]));
        }
      }

      for (const m of mentorsData as any[]) {
        const prof = profilesMap[m.user_id];
        const name = prof?.display_name || "Sister Mentor";
        const location = prof?.city
          ? prof.country
            ? `${prof.city}, ${prof.country}`
            : prof.city
          : "Remote";
        const cat = categorizeProfessional(m.headline || "", m.expertise || []);

        result.push({
          id: m.id,
          listing_kind: "mentor",
          user_id: m.user_id,
          name,
          headline: m.headline,
          bio: m.bio,
          expertise: Array.isArray(m.expertise) ? m.expertise : [],
          hourly_rate: m.hourly_rate ?? null,
          location,
          avatar_url: prof?.avatar_url ?? null,
          is_verified: Boolean(prof?.is_verified),
          category: cat,
          created_at: m.created_at,
        });
        seenIds.add(m.id);
      }
    }
  } catch (err) {
    console.warn("Could not load remote mentors:", err);
  }

  // 2. Also incorporate service_listings (former marketplace) so existing real entries stay available
  try {
    const { data: svcData, error: sErr } = await supabase
      .from("service_listings")
      .select("*")
      .order("created_at", { ascending: false })
      .limit(50);

    if (!sErr && svcData) {
      for (const s of svcData as any[]) {
        if (seenIds.has(s.id)) continue;

        const numericRate = s.price ? parseInt(s.price.replace(/[^\d]/g, ""), 10) : null;
        const tags = Array.isArray(s.tags) ? s.tags : [];
        const locationTag =
          tags.find((t: string) => /remote|york|london|sf|berlin|paris|tokyo|toronto/i.test(t)) ||
          "Remote";
        const cat = categorizeProfessional(s.craft || "", tags);

        result.push({
          id: s.id,
          listing_kind: "service",
          user_id: s.user_id,
          name: s.provider_name || "Sister Craft",
          headline: s.craft,
          bio: `Services offered: ${s.craft}. Price: ${s.price}.`,
          expertise: tags.filter((t: string) => t !== locationTag),
          hourly_rate: Number.isFinite(numericRate) ? numericRate : null,
          location: locationTag,
          category: cat,
          created_at: s.created_at,
        });
        seenIds.add(s.id);
      }
    }
  } catch {}

  return result;
}

export async function saveMentorProfile(input: {
  name: string;
  headline: string;
  expertise: string;
  hourly_rate: string;
  location: string;
  bio: string;
}): Promise<Professional> {
  const { data: u, error: authError } = await supabase.auth.getUser();
  if (authError || !u.user) throw new Error("Sign in to publish a listing. Demo listings are not shared.");
  const expertiseList = input.expertise.split(",").map(s => s.trim()).filter(Boolean);
  const digits = input.hourly_rate.replace(/[^\d.]/g, "");
  const rateNum = digits ? Math.round(Number(digits)) : null;
  const { error: profileError } = await supabase.from("profiles").upsert({ id: u.user.id, display_name: input.name.trim(), city: input.location.trim() });
  if (profileError) throw profileError;
  const { data, error } = await supabase.from("mentors").upsert({ user_id: u.user.id, headline: input.headline.trim(), bio: input.bio.trim() || null, expertise: expertiseList, hourly_rate: rateNum, is_available: true }, { onConflict: "user_id" }).select().single();
  if (error) throw error;
  window.dispatchEvent(new Event("herspace_mentors_changed"));
  return { id: data.id, listing_kind: "mentor", user_id: u.user.id, name: input.name.trim(), headline: data.headline, bio: data.bio, expertise: data.expertise, hourly_rate: data.hourly_rate, location: input.location.trim(), category: categorizeProfessional(data.headline, data.expertise) };
}

export async function deleteMentorProfile(id: string, _userId?: string): Promise<void> {
  const { data: u } = await supabase.auth.getUser();
  if (!u.user) throw new Error("Sign in required.");
  for (const table of ["mentors", "service_listings"] as const) {
    const { error } = await supabase.from(table).delete().eq("id", id).eq("user_id", u.user.id);
    if (error) throw error;
  }
  window.dispatchEvent(new Event("herspace_mentors_changed"));
}

export function subscribeToProfessionals(onChange: () => void) {
  // 1. Subscribe to Supabase Realtime channel
  const channel = supabase
    .channel("realtime-mentors-channel")
    .on(
      "postgres_changes",
      { event: "*", schema: "public", table: "mentors" },
      () => {
        onChange();
      }
    )
    .on(
      "postgres_changes",
      { event: "*", schema: "public", table: "service_listings" },
      () => {
        onChange();
      }
    )
    .on(
      "postgres_changes",
      { event: "*", schema: "public", table: "profiles" },
      () => {
        onChange();
      }
    )
    .subscribe();

  // 2. Local window event listener (for immediate cross-component sync)
  const localListener = () => onChange();
  if (typeof window !== "undefined") {
    window.addEventListener("herspace_mentors_changed", localListener);
  }

  return () => {
    supabase.removeChannel(channel);
    if (typeof window !== "undefined") {
      window.removeEventListener("herspace_mentors_changed", localListener);
    }
  };
}
