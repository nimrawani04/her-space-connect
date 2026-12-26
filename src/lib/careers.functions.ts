import { createServerFn } from "@tanstack/react-start";
import { generateText } from "ai";
import { createClient } from "@supabase/supabase-js";
import { z } from "zod";
import { getAiModelConfig } from "./ai-gateway.server";
import {
  getCuratedWeeklyBatch,
  getIsoWeekKey,
  getNextWeeklyRefreshDate,
  normalizeOpportunityKey,
  type WeeklyOpportunity,
  type WeeklyRefreshState,
} from "./careers-weekly";

const weeklyInputSchema = z.object({
  force: z.boolean().optional(),
  weekKey: z.string().optional(),
});

const aiOpportunitySchema = z.array(
  z.object({
    type: z.string().min(2).max(40),
    title: z.string().min(4).max(140),
    org: z.string().min(2).max(100),
    region: z.string().min(2).max(60),
    url: z.string().url().nullable().optional(),
  }),
).min(1).max(8);

function extractJsonArray(raw: string): unknown {
  const cleaned = raw.trim().replace(/```json\s*/gi, "").replace(/```\s*/g, "").trim();
  const start = cleaned.indexOf("[");
  const end = cleaned.lastIndexOf("]");
  if (start === -1 || end === -1 || end <= start) {
    throw new Error("No JSON array found in AI response");
  }
  return JSON.parse(cleaned.slice(start, end + 1));
}

async function generateWeeklyWithAi(weekKey: string): Promise<WeeklyOpportunity[] | null> {
  const modelConfig = getAiModelConfig();
  if (!modelConfig) return null;

  try {
    const { text } = await generateText({
      model: modelConfig.provider(modelConfig.modelName),
      system:
        "You curate real, reputable, well-known opportunities for women (Scholarships, Fellowships, Grants, Internships, Competitions). " +
        "Respond with a valid JSON array only. Every item must have: type, title, org, region, url (real https official homepage URL or null). " +
        "Do not invent fake programs or URLs.",
      prompt: `Provide 6 diverse career, fellowship, grant, scholarship, internship, or competition opportunities for women for week ${weekKey}. Include a mix of Global, Remote, Europe, Asia, and North America opportunities.`,
    });

    const parsed = aiOpportunitySchema.parse(extractJsonArray(text));
    return parsed.map((item, idx) => ({
      id: `weekly-${weekKey}-ai-${idx}`,
      type: item.type.trim(),
      title: item.title.trim(),
      org: item.org.trim(),
      region: item.region.trim(),
      url: item.url ?? null,
      source: "ai" as const,
    }));
  } catch (err) {
    console.warn("Weekly careers AI refresh failed; using curated weekly batch:", err);
    return null;
  }
}

async function persistWeeklyBatchIfPrivileged(items: WeeklyOpportunity[]): Promise<number> {
  const supabaseUrl = process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL;
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!supabaseUrl || !serviceRoleKey || items.length === 0) return 0;

  try {
    const admin = createClient(supabaseUrl, serviceRoleKey, {
      auth: { autoRefreshToken: false, persistSession: false },
    });

    const { data: existing, error: fetchErr } = await admin
      .from("opportunities")
      .select("title,org")
      .limit(1000);
    if (fetchErr) return 0;

    const seen = new Set(
      (existing ?? []).map((r) => normalizeOpportunityKey(r.title, r.org)),
    );

    const toInsert = items
      .filter((item) => !seen.has(normalizeOpportunityKey(item.title, item.org)))
      .map((item) => ({
        type: item.type,
        title: item.title,
        org: item.org,
        region: item.region,
        url: item.url,
        created_by: null,
      }));

    if (toInsert.length === 0) return 0;

    const { error: insertErr } = await admin.from("opportunities").insert(toInsert);
    if (insertErr) {
      console.warn("Could not persist weekly opportunities:", insertErr.message);
      return 0;
    }
    return toInsert.length;
  } catch (err) {
    console.warn("Weekly opportunities DB persistence skipped:", err);
    return 0;
  }
}

export const fetchWeeklyOpportunities = createServerFn({ method: "POST" })
  .inputValidator((d: unknown) => weeklyInputSchema.parse(d ?? {}))
  .handler(async ({ data }): Promise<WeeklyRefreshState & { insertedCount: number }> => {
    const now = new Date();
    const weekKey = data.weekKey || getIsoWeekKey(now);
    const refreshedAt = now.toISOString();
    const nextRefreshAt = getNextWeeklyRefreshDate(now).toISOString();

    const aiItems = await generateWeeklyWithAi(weekKey);
    const items = aiItems ?? getCuratedWeeklyBatch(weekKey);
    const source: "ai" | "curated" = aiItems ? "ai" : "curated";

    const insertedCount = await persistWeeklyBatchIfPrivileged(items);

    return {
      weekKey,
      refreshedAt,
      nextRefreshAt,
      source,
      items,
      insertedCount,
    };
  });
