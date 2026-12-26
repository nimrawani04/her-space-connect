import { createFileRoute } from "@tanstack/react-router";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { RefreshCw, CalendarClock } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { useMutation, useQueryClient, useInfiniteQuery, useQuery } from "@tanstack/react-query";
import { toast } from "sonner";
import { fetchWeeklyOpportunities } from "@/lib/careers.functions";
import {
  getCuratedWeeklyBatch,
  getIsoWeekKey,
  getNextWeeklyRefreshDate,
  isWeeklyRefreshDue,
  loadWeeklyRefreshState,
  normalizeOpportunityKey,
  saveWeeklyRefreshState,
  type WeeklyRefreshState,
} from "@/lib/careers-weekly";

export const Route = createFileRoute("/_authenticated/careers")({
  head: () => ({ meta: [{ title: "Careers · HerSpace" }] }),
  component: Careers,
});

const PAGE_SIZE = 12;

// Rotating profession labels shown inside skeleton rows so the loading state
// feels like the sisterhood scrolling past — not a generic spinner.
const PROFESSIONS = [
  "Engineer", "Researcher", "Designer", "Founder", "Doctor",
  "Architect", "Lawyer", "Journalist", "Artist", "Scientist",
  "Educator", "Analyst", "Diplomat", "Chef", "Filmmaker", "Pilot",
];

function ProfessionSkeletonRow({ i }: { i: number }) {
  const label = PROFESSIONS[i % PROFESSIONS.length];
  const initial = label[0];
  return (
    <div
      className="flex items-center justify-between border-b border-border pb-3 last:border-0 motion-reduce:animate-none animate-fade-in"
      style={{ animationDelay: `${i * 60}ms` }}
      aria-hidden="true"
    >
      <div className="flex items-center gap-3 min-w-0 flex-1">
        <div
          className="h-10 w-10 shrink-0 rounded-full bg-gradient-to-br from-sand to-muted flex items-center justify-center text-earth font-serif italic text-lg relative overflow-hidden border border-border"
        >
          <span className="relative z-10">{initial}</span>
          <span className="absolute inset-0 -translate-x-full bg-gradient-to-r from-transparent via-background/70 to-transparent motion-reduce:animate-none animate-[shimmer_1.6s_ease-in-out_infinite]" />
        </div>
        <div className="min-w-0 flex-1 space-y-2">
          <div className="flex gap-2">
            <span className="h-4 w-16 rounded-full bg-muted/80 overflow-hidden relative">
              <span className="absolute inset-0 -translate-x-full bg-gradient-to-r from-transparent via-background/70 to-transparent motion-reduce:animate-none animate-[shimmer_1.6s_ease-in-out_infinite]" />
            </span>
            <span className="h-4 w-20 rounded-full bg-muted/70 overflow-hidden relative">
              <span className="absolute inset-0 -translate-x-full bg-gradient-to-r from-transparent via-background/70 to-transparent motion-reduce:animate-none animate-[shimmer_1.6s_ease-in-out_infinite]" />
            </span>
          </div>
          <div className="h-4 rounded bg-muted/80 relative overflow-hidden" style={{ width: `${55 + ((i * 13) % 35)}%` }}>
            <span className="absolute inset-0 -translate-x-full bg-gradient-to-r from-transparent via-background/70 to-transparent motion-reduce:animate-none animate-[shimmer_1.6s_ease-in-out_infinite]" />
          </div>
          <div className="h-3 w-24 rounded bg-muted/60 relative overflow-hidden">
            <span className="absolute inset-0 -translate-x-full bg-gradient-to-r from-transparent via-background/70 to-transparent motion-reduce:animate-none animate-[shimmer_1.6s_ease-in-out_infinite]" />
          </div>
        </div>
      </div>
      <span className="ml-3 text-[10px] uppercase tracking-[0.18em] text-earth/80 font-medium hidden sm:inline">
        {label}
      </span>
    </div>
  );
}

function CareersSkeleton({ count = 4 }: { count?: number }) {
  return (
    <div className="space-y-3" role="status" aria-label="Loading more opportunities">
      {Array.from({ length: count }).map((_, i) => <ProfessionSkeletonRow key={i} i={i} />)}
    </div>
  );
}

function usePrevious<T>(value: T) {
  const ref = useRef<T>(value);
  useEffect(() => { ref.current = value; });
  return ref.current;
}

export function Careers() {
  const qc = useQueryClient();
  const [form, setForm] = useState({ type: "", title: "", org: "", region: "", url: "" });
  const [search, setSearch] = useState("");
  const [typeFilter, setTypeFilter] = useState<string>("all");
  const [regionFilter, setRegionFilter] = useState<string>("all");
  const [announcement, setAnnouncement] = useState("");
  const [weeklyState, setWeeklyState] = useState<WeeklyRefreshState | null>(() => loadWeeklyRefreshState());
  const [isRefreshingWeekly, setIsRefreshingWeekly] = useState(false);

  const performWeeklyRefresh = useCallback(async (force = false) => {
    setIsRefreshingWeekly(true);
    try {
      const result = await fetchWeeklyOpportunities({ data: { force, weekKey: getIsoWeekKey() } });
      const nextState: WeeklyRefreshState = {
        weekKey: result.weekKey,
        refreshedAt: result.refreshedAt,
        nextRefreshAt: result.nextRefreshAt,
        source: result.source,
        items: result.items,
      };
      setWeeklyState(nextState);
      saveWeeklyRefreshState(nextState);
      await qc.invalidateQueries({ queryKey: ["opportunities"] });
      if (force) {
        toast.success(
          result.insertedCount > 0
            ? `Refreshed — ${result.insertedCount} new opportunit${result.insertedCount === 1 ? "y" : "ies"} added.`
            : "Weekly opportunities refreshed.",
        );
      }
    } catch {
      const now = new Date();
      const weekKey = getIsoWeekKey(now);
      const fallbackState: WeeklyRefreshState = {
        weekKey,
        refreshedAt: now.toISOString(),
        nextRefreshAt: getNextWeeklyRefreshDate(now).toISOString(),
        source: "curated",
        items: getCuratedWeeklyBatch(weekKey),
      };
      setWeeklyState(fallbackState);
      saveWeeklyRefreshState(fallbackState);
      if (force) {
        toast.success("Loaded this week's curated opportunities.");
      }
    } finally {
      setIsRefreshingWeekly(false);
    }
  }, [qc]);

  // Automatically check on mount and hourly while open if a weekly refresh is due.
  useEffect(() => {
    if (isWeeklyRefreshDue(loadWeeklyRefreshState())) {
      void performWeeklyRefresh(false);
    }
    const interval = window.setInterval(() => {
      if (isWeeklyRefreshDue(loadWeeklyRefreshState())) {
        void performWeeklyRefresh(false);
      }
    }, 60 * 60 * 1000);
    return () => window.clearInterval(interval);
  }, [performWeeklyRefresh]);

  // Load distinct types/regions for filter dropdowns (data-driven).
  const { data: facets } = useQuery({
    queryKey: ["opportunities", "facets"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("opportunities")
        .select("type,region")
        .limit(1000);
      if (error) throw error;
      const weeklyItems = weeklyState?.items ?? [];
      const types = Array.from(
        new Set([...(data ?? []), ...weeklyItems].map((r) => r.type).filter(Boolean)),
      ).sort();
      const regions = Array.from(
        new Set([...(data ?? []), ...weeklyItems].map((r) => r.region).filter(Boolean)),
      ).sort();
      return { types, regions };
    },
  });

  const { data, isLoading, isFetching, fetchNextPage, hasNextPage, isFetchingNextPage } = useInfiniteQuery({
    queryKey: ["opportunities", { search, typeFilter, regionFilter }],
    initialPageParam: 0,
    queryFn: async ({ pageParam }) => {
      const from = pageParam * PAGE_SIZE;
      const to = from + PAGE_SIZE - 1;
      let q = supabase
        .from("opportunities")
        .select("id,type,title,org,region,url")
        .order("created_at", { ascending: false })
        .range(from, to);
      if (typeFilter !== "all") q = q.eq("type", typeFilter);
      if (regionFilter !== "all") q = q.eq("region", regionFilter);
      if (search.trim()) {
        const s = search.trim().replace(/[%,]/g, "");
        q = q.or(`title.ilike.%${s}%,org.ilike.%${s}%`);
      }
      const { data, error } = await q;
      if (error) throw error;
      return data ?? [];
    },
    getNextPageParam: (last, all) => (last.length < PAGE_SIZE ? undefined : all.length),
  });
  const dbOpps = useMemo(() => data?.pages.flat() ?? [], [data]);
  const opps = useMemo(() => {
    const seen = new Set(dbOpps.map((o) => normalizeOpportunityKey(o.title, o.org)));
    const term = search.trim().toLowerCase();
    const extraWeekly = (weeklyState?.items ?? []).filter((w) => {
      if (seen.has(normalizeOpportunityKey(w.title, w.org))) return false;
      if (typeFilter !== "all" && w.type !== typeFilter) return false;
      if (regionFilter !== "all" && w.region !== regionFilter) return false;
      if (term) {
        return w.title.toLowerCase().includes(term) || w.org.toLowerCase().includes(term);
      }
      return true;
    });
    return [...dbOpps, ...extraWeekly];
  }, [dbOpps, weeklyState, search, typeFilter, regionFilter]);

  const formattedLastRefresh = weeklyState?.refreshedAt
    ? new Date(weeklyState.refreshedAt).toLocaleDateString(undefined, { month: "short", day: "numeric" })
    : null;
  const formattedNextRefresh = weeklyState?.nextRefreshAt
    ? new Date(weeklyState.nextRefreshAt).toLocaleDateString(undefined, { month: "short", day: "numeric" })
    : null;

  // Auto-load next page when sentinel scrolls into view.
  const sentinelRef = useRef<HTMLDivElement | null>(null);
  useEffect(() => {
    const el = sentinelRef.current;
    if (!el || !hasNextPage) return;
    const io = new IntersectionObserver(
      (entries) => {
        if (entries[0]?.isIntersecting && !isFetchingNextPage) fetchNextPage();
      },
      { rootMargin: "400px 0px" },
    );
    io.observe(el);
    return () => io.disconnect();
  }, [hasNextPage, isFetchingNextPage, fetchNextPage, opps.length]);

  const activeFilters = useMemo(
    () => (typeFilter !== "all" ? 1 : 0) + (regionFilter !== "all" ? 1 : 0) + (search.trim() ? 1 : 0),
    [typeFilter, regionFilter, search],
  );

  const wasLoading = usePrevious(isLoading);
  useEffect(() => {
    if (wasLoading && !isLoading && activeFilters > 0) {
      setAnnouncement(opps.length === 0 ? "No opportunities match your filters." : "Search results updated.");
    }
  }, [wasLoading, isLoading, opps.length, activeFilters]);

  useEffect(() => {
    if (!hasNextPage && opps.length > PAGE_SIZE) {
      setAnnouncement("No more opportunities.");
    }
  }, [hasNextPage, opps.length]);

  const addOpp = useMutation({
    mutationFn: async () => {
      const uid = (await supabase.auth.getUser()).data.user?.id;
      if (!uid) throw new Error("Sign in required");
      if (!form.title.trim() || !form.type.trim()) throw new Error("Type and title required");
      const { error } = await supabase.from("opportunities").insert({
        type: form.type.trim(), title: form.title.trim(), org: form.org.trim() || "—",
        region: form.region.trim() || "Global", url: form.url.trim() || null, created_by: uid,
      });
      if (error) throw error;
    },
    onSuccess: () => {
      setForm({ type: "", title: "", org: "", region: "", url: "" });
      qc.invalidateQueries({ queryKey: ["opportunities"] });
      toast.success("Opportunity shared");
    },
    onError: (e: any) => toast.error(e.message),
  });

  return (
    <div className="max-w-6xl mx-auto space-y-8">
      <div className="sr-only" aria-live="polite" aria-atomic="true">
        {announcement}
      </div>
      <header className="relative rounded-3xl bg-card border border-border/80 p-5 sm:p-7 md:p-8 shadow-xs overflow-hidden">
        <div className="flex items-center gap-2 mb-2">
          <span className="w-2 h-2 rounded-full bg-primary" />
          <p className="text-xs uppercase tracking-[0.2em] text-primary font-semibold">Opportunity & Growth</p>
        </div>
        <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4">
          <div className="flex-1 min-w-0">
            <h1 className="text-2xl sm:text-3xl md:text-3xl lg:text-4xl xl:text-5xl font-serif italic text-foreground tracking-tight break-normal whitespace-normal [hyphens:none]">Careers &amp; Opportunity</h1>
            <p className="text-muted-foreground mt-2 max-w-2xl text-sm sm:text-base leading-relaxed font-light">Internships, scholarships, fellowships, grants, and competitions shared by the community — for women, by women.</p>
          </div>
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-secondary/60 border border-border/70 text-xs text-muted-foreground font-medium">
              <CalendarClock className="w-3.5 h-3.5 text-primary" />
              {formattedLastRefresh
                ? `Auto-refreshes weekly · Updated ${formattedLastRefresh}${formattedNextRefresh ? ` · Next ${formattedNextRefresh}` : ""}`
                : "Auto-refreshes weekly"}
            </span>
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="rounded-full gap-1.5 text-xs cursor-pointer"
              disabled={isRefreshingWeekly}
              onClick={() => void performWeeklyRefresh(true)}
            >
              <RefreshCw className={`w-3.5 h-3.5 ${isRefreshingWeekly ? "animate-spin" : ""}`} />
              {isRefreshingWeekly ? "Refreshing…" : "Refresh now"}
            </Button>
          </div>
        </div>
      </header>

      <div className="grid md:grid-cols-3 gap-6">
        <Card className="md:col-span-2 space-y-4">
          <CardHeader>
            <CardTitle className="font-serif italic text-2xl">Open opportunities</CardTitle>
            <div className="flex flex-col sm:flex-row flex-wrap gap-2 pt-4">
              <Input
                placeholder="Search title or organization…"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                className="flex-1 min-w-[180px]"
              />
              <Select value={typeFilter} onValueChange={setTypeFilter}>
                <SelectTrigger className="w-full sm:w-[150px]"><SelectValue placeholder="Type" /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All types</SelectItem>
                  {facets?.types.map((t) => <SelectItem key={t} value={t}>{t}</SelectItem>)}
                </SelectContent>
              </Select>
              <Select value={regionFilter} onValueChange={setRegionFilter}>
                <SelectTrigger className="w-full sm:w-[150px]"><SelectValue placeholder="Region" /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All regions</SelectItem>
                  {facets?.regions.map((r) => <SelectItem key={r} value={r}>{r}</SelectItem>)}
                </SelectContent>
              </Select>
              <Button
                variant="ghost"
                className="rounded-full w-full sm:w-auto"
                disabled={activeFilters === 0}
                onClick={() => { setSearch(""); setTypeFilter("all"); setRegionFilter("all"); }}
              >
                Clear{activeFilters ? ` (${activeFilters})` : ""}
              </Button>
            </div>
          </CardHeader>
          <CardContent className="space-y-3" aria-busy={isLoading || isFetching}>
            {(isLoading || (isFetching && !isFetchingNextPage)) && (
              <CareersSkeleton count={5} />
            )}
            {!isLoading && !isFetching && opps.length === 0 && (
              <p className="text-sm text-muted-foreground">
                {activeFilters ? "No opportunities match your filters." : "No opportunities yet — share the first."}
              </p>
            )}
            {!(isFetching && !isFetchingNextPage) && opps.map((o) => (
              <div key={o.id} className="flex items-center justify-between gap-3 border-b border-border pb-3 last:border-0">
                <div className="min-w-0 pr-2">
                  <div className="flex flex-wrap gap-1.5 mb-1"><Badge variant="outline">{o.type}</Badge><Badge variant="outline">{o.region}</Badge></div>
                  <p className="font-medium break-words">{o.title}</p>
                  <p className="text-xs text-muted-foreground break-words">{o.org}</p>
                </div>
                <Button asChild size="sm" variant="outline" className="rounded-full shrink-0" disabled={!o.url}>
                  <a href={o.url ?? "#"} target="_blank" rel="noopener noreferrer">View</a>
                </Button>
              </div>
            ))}
            {isFetchingNextPage && <CareersSkeleton count={3} />}
            {hasNextPage && (
              <div ref={sentinelRef} className="pt-2">
                <Button
                  variant="outline"
                  className="rounded-full w-full"
                  onClick={() => fetchNextPage()}
                  disabled={isFetchingNextPage}
                >
                  {isFetchingNextPage ? "Loading more…" : "Load more"}
                </Button>
              </div>
            )}
            {!hasNextPage && opps.length > PAGE_SIZE && (
              <p className="text-center text-xs text-muted-foreground pt-2">You've reached the end.</p>
            )}
          </CardContent>
        </Card>
        <Card className="bg-sand/40 self-start">
          <CardHeader><CardTitle className="font-serif italic">Share an opportunity</CardTitle></CardHeader>
          <CardContent className="space-y-2">
            <Input placeholder="Type (Scholarship, Grant…)" value={form.type} onChange={(e) => setForm({ ...form, type: e.target.value })} />
            <Input placeholder="Title" value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} />
            <Input placeholder="Organization" value={form.org} onChange={(e) => setForm({ ...form, org: e.target.value })} />
            <Input placeholder="Region" value={form.region} onChange={(e) => setForm({ ...form, region: e.target.value })} />
            <Input placeholder="Link (https://…)" value={form.url} onChange={(e) => setForm({ ...form, url: e.target.value })} />
            <Button onClick={() => addOpp.mutate()} disabled={addOpp.isPending} className="rounded-full w-full">Share</Button>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}