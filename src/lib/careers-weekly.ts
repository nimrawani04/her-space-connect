export type WeeklyOpportunity = {
  id: string;
  type: string;
  title: string;
  org: string;
  region: string;
  url: string | null;
  source?: "ai" | "curated";
};

export type WeeklyRefreshState = {
  weekKey: string;
  refreshedAt: string;
  nextRefreshAt: string;
  source: "ai" | "curated";
  items: WeeklyOpportunity[];
};

export const WEEK_MS = 7 * 24 * 60 * 60 * 1000;
export const CAREERS_WEEKLY_STORAGE_KEY = "herspace.careers.weeklyRefresh.v1";

/**
 * Returns the ISO week identifier (e.g. "2026-W52") in UTC so every user
 * rotates into a fresh weekly batch together at the start of the week.
 */
export function getIsoWeekKey(date: Date = new Date()): string {
  const d = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()));
  const dayNum = d.getUTCDay() || 7;
  d.setUTCDate(d.getUTCDate() + 4 - dayNum);
  const yearStart = new Date(Date.UTC(d.getUTCFullYear(), 0, 1));
  const weekNo = Math.ceil((((d.getTime() - yearStart.getTime()) / 86400000) + 1) / 7);
  return `${d.getUTCFullYear()}-W${String(weekNo).padStart(2, "0")}`;
}

/**
 * Returns the start of the next ISO week (Monday 00:00 UTC).
 */
export function getNextWeeklyRefreshDate(from: Date = new Date()): Date {
  const next = new Date(Date.UTC(from.getUTCFullYear(), from.getUTCMonth(), from.getUTCDate()));
  const day = next.getUTCDay() || 7; // Monday = 1 ... Sunday = 7
  const daysUntilNextMonday = 8 - day;
  next.setUTCDate(next.getUTCDate() + daysUntilNextMonday);
  return next;
}

/**
 * Returns true if there is no saved refresh timestamp, if 7+ days have passed,
 * or if the current ISO week key differs from the saved week key.
 */
export function isWeeklyRefreshDue(
  state: Pick<WeeklyRefreshState, "weekKey" | "refreshedAt"> | null | undefined,
  now: Date = new Date(),
): boolean {
  if (!state?.refreshedAt || !state?.weekKey) return true;
  if (state.weekKey !== getIsoWeekKey(now)) return true;
  const elapsed = now.getTime() - new Date(state.refreshedAt).getTime();
  return !Number.isFinite(elapsed) || elapsed >= WEEK_MS;
}

export function normalizeOpportunityKey(title: string, org: string): string {
  return `${title.trim().toLowerCase()}::${org.trim().toLowerCase()}`;
}

/**
 * Curated multi-week catalog of reputable scholarships, fellowships, grants,
 * internships, and competitions for women. Rotated deterministically each week
 * so fresh items surface automatically even when no AI gateway key is set.
 */
const CURATED_POOL: Array<Omit<WeeklyOpportunity, "id" | "source">> = [
  {
    type: "Fellowship",
    title: "AAUW International Fellowships",
    org: "American Association of University Women",
    region: "Global",
    url: "https://www.aauw.org/resources/programs/fellowships-grants/",
  },
  {
    type: "Grant",
    title: "Cartier Women's Initiative",
    org: "Cartier",
    region: "Global",
    url: "https://www.cartierwomensinitiative.com",
  },
  {
    type: "Scholarship",
    title: "Google Women Techmakers Scholars",
    org: "Google",
    region: "Global",
    url: "https://www.womentechmakers.com/scholars",
  },
  {
    type: "Fellowship",
    title: "Obama Foundation Scholars Program",
    org: "Obama Foundation",
    region: "Global",
    url: "https://www.obama.org/programs/scholars/",
  },
  {
    type: "Grant",
    title: "Amber Grant for Women",
    org: "WomensNet",
    region: "North America",
    url: "https://ambergrantsforwomen.com",
  },
  {
    type: "Competition",
    title: "Women in AI Global Awards",
    org: "Women in AI",
    region: "Global",
    url: "https://www.womeninai.co",
  },
  {
    type: "Scholarship",
    title: "Schwarzman Scholars",
    org: "Tsinghua University",
    region: "Global",
    url: "https://www.schwarzmanscholars.org",
  },
  {
    type: "Fellowship",
    title: "Mozilla Technology Fellowships",
    org: "Mozilla Foundation",
    region: "Remote",
    url: "https://foundation.mozilla.org/en/what-we-fund/fellowships/",
  },
  {
    type: "Internship",
    title: "DeepMind Research Internships",
    org: "Google DeepMind",
    region: "Europe",
    url: "https://deepmind.google/careers",
  },
  {
    type: "Grant",
    title: "IFundWomen Universal Grant",
    org: "IFundWomen",
    region: "Global",
    url: "https://www.ifundwomen.com/grants",
  },
  {
    type: "Scholarship",
    title: "Chevening Scholarships",
    org: "UK Foreign, Commonwealth & Development Office",
    region: "Europe",
    url: "https://www.chevening.org/scholarships/",
  },
  {
    type: "Fellowship",
    title: "Fulbright Foreign Student Program",
    org: "Fulbright",
    region: "Global",
    url: "https://foreign.fulbrightonline.org",
  },
  {
    type: "Grant",
    title: "Women Have Wings Courage Awards",
    org: "Women Have Wings",
    region: "Global",
    url: "https://www.womenhavewings.org",
  },
  {
    type: "Scholarship",
    title: "MPOWER Women in STEM Scholarship",
    org: "MPOWER Financing",
    region: "North America",
    url: "https://www.mpowerfinancing.com/scholarships/women-in-stem",
  },
  {
    type: "Fellowship",
    title: "L'Oréal-UNESCO For Women in Science",
    org: "L'Oréal & UNESCO",
    region: "Global",
    url: "https://www.forwomeninscience.com",
  },
  {
    type: "Internship",
    title: "Outreachy Paid Remote Internships",
    org: "Outreachy",
    region: "Remote",
    url: "https://www.outreachy.org",
  },
  {
    type: "Grant",
    title: "Tory Burch Foundation Fellows",
    org: "Tory Burch Foundation",
    region: "North America",
    url: "https://www.toryburchfoundation.org/fellows/",
  },
  {
    type: "Scholarship",
    title: "Adobe Women-in-Technology Scholarship",
    org: "Adobe",
    region: "Global",
    url: "https://www.adobe.com/corporate-responsibility/education/women-in-tech.html",
  },
  {
    type: "Fellowship",
    title: "Echoing Green Fellowship",
    org: "Echoing Green",
    region: "Global",
    url: "https://echoinggreen.org/fellowship/",
  },
  {
    type: "Competition",
    title: "Grace Hopper Celebration Scholarships",
    org: "AnitaB.org",
    region: "Global",
    url: "https://ghc.anitab.org",
  },
  {
    type: "Grant",
    title: "Global Fund for Women Grants",
    org: "Global Fund for Women",
    region: "Global",
    url: "https://www.globalfundforwomen.org/apply-for-a-grant/",
  },
  {
    type: "Scholarship",
    title: "Gates Cambridge Scholarship",
    org: "University of Cambridge",
    region: "Europe",
    url: "https://www.gatescambridge.org",
  },
  {
    type: "Fellowship",
    title: "Margaret McNamara Education Grants",
    org: "MMEG",
    region: "Global",
    url: "https://www.mmeg.org",
  },
  {
    type: "Internship",
    title: "UN Women Internships & Fellowships",
    org: "UN Women",
    region: "Global",
    url: "https://www.unwomen.org/en/about-us/employment",
  },
];

function weekNumberFromKey(weekKey: string): number {
  const match = weekKey.match(/(\d{4})-W(\d{2})/);
  if (!match) return 0;
  return Number(match[1]) * 53 + Number(match[2]);
}

/**
 * Returns a rotating batch of 6 opportunities for the given ISO week.
 */
export function getCuratedWeeklyBatch(weekKey: string = getIsoWeekKey(), count = 6): WeeklyOpportunity[] {
  const total = CURATED_POOL.length;
  const seed = weekNumberFromKey(weekKey);
  const start = (seed * count) % total;
  const items: WeeklyOpportunity[] = [];
  for (let i = 0; i < Math.min(count, total); i++) {
    const raw = CURATED_POOL[(start + i) % total];
    items.push({
      id: `weekly-${weekKey}-${i}`,
      ...raw,
      source: "curated",
    });
  }
  return items;
}

export function loadWeeklyRefreshState(): WeeklyRefreshState | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.localStorage.getItem(CAREERS_WEEKLY_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as WeeklyRefreshState;
    if (!parsed || typeof parsed.weekKey !== "string" || !Array.isArray(parsed.items)) return null;
    return parsed;
  } catch {
    return null;
  }
}

export function saveWeeklyRefreshState(state: WeeklyRefreshState): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(CAREERS_WEEKLY_STORAGE_KEY, JSON.stringify(state));
  } catch {
    // Ignore storage quota errors
  }
}
