import { createFileRoute, Link } from "@tanstack/react-router";
import { useEffect, useRef, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Sun, Moon, Monitor, RotateCcw, Upload, Trash2, Sparkles, Inbox } from "lucide-react";
import { toast } from "sonner";
import { useTheme, ACCENT_PRESETS, type Background } from "@/components/theme-provider";
import { getAvatarSignedUrl, initials } from "@/lib/avatar";
import {
  deleteSessionRequest,
  fetchMySessionRequests,
  type SessionRequestsBundle,
} from "@/lib/session-requests";

export const Route = createFileRoute("/_authenticated/settings/appearance")({
  head: () => ({ meta: [{ title: "Theme & Appearance · HerSpace" }] }),
  component: AppearancePage,
});

const BACKGROUNDS: { id: Background; name: string; desc: string }[] = [
  { id: "plain", name: "Alabaster", desc: "Warm cashmere linen" },
  { id: "warm", name: "Rose Glow", desc: "Soft terracotta ambient wash" },
  { id: "sage", name: "Eucalyptus", desc: "Botanical sage haze" },
  { id: "dusk", name: "Sunset Silk", desc: "Gentle dusk rose fade" },
  { id: "gradient", name: "Sanctuary", desc: "Harmonious rose & herbal glow" },
  { id: "grain", name: "Fine Silk", desc: "Delicate textured grain" },
];

function AppearancePage() {
  const { mode, setMode, accent, setAccent, resetAccent, background, setBackground, animation, setAnimation } = useTheme();
  const [displayName, setDisplayName] = useState("");
  const [avatarPath, setAvatarPath] = useState<string | null>(null);
  const [avatarUrl, setAvatarUrl] = useState<string | null>(null);
  const [uploading, setUploading] = useState(false);
  const [requestsBundle, setRequestsBundle] = useState<SessionRequestsBundle>({ incoming: [], outgoing: [] });
  const [deletingReqId, setDeletingReqId] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const { data: u } = await supabase.auth.getUser();
      if (!u.user) return;
      const [{ data }, reqs] = await Promise.all([
        supabase
          .from("profiles")
          .select("display_name, avatar_url")
          .eq("id", u.user.id)
          .maybeSingle(),
        fetchMySessionRequests(u.user.id).catch(() => ({ incoming: [], outgoing: [] })),
      ]);
      if (cancelled) return;
      setRequestsBundle(reqs);
      if (!data) return;
      setDisplayName(data.display_name ?? "");
      setAvatarPath(data.avatar_url ?? null);
      setAvatarUrl(await getAvatarSignedUrl(data.avatar_url));
    })();
    return () => { cancelled = true; };
  }, []);

  async function handleDeleteRequest(id: string) {
    setDeletingReqId(id);
    try {
      await deleteSessionRequest(id);
      setRequestsBundle((prev) => ({
        incoming: prev.incoming.filter((r) => r.id !== id),
        outgoing: prev.outgoing.filter((r) => r.id !== id),
      }));
      toast.success("Request deleted.");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not delete request.");
    } finally {
      setDeletingReqId(null);
    }
  }

  async function handleUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 5 * 1024 * 1024) { toast.error("Image must be under 5 MB."); return; }
    setUploading(true);
    try {
      const { data: u } = await supabase.auth.getUser();
      if (!u.user) { toast.error("Sign in required"); return; }
      const ext = file.name.split(".").pop()?.toLowerCase() || "jpg";
      const path = `${u.user.id}/avatar-${Date.now()}.${ext}`;
      const { error: upErr } = await supabase.storage.from("avatars").upload(path, file, {
        cacheControl: "3600", upsert: true, contentType: file.type,
      });
      if (upErr) throw upErr;
      // remove the previous file
      if (avatarPath && avatarPath !== path) {
        await supabase.storage.from("avatars").remove([avatarPath]);
      }
      const { error: profErr } = await supabase.from("profiles").update({ avatar_url: path }).eq("id", u.user.id);
      if (profErr) throw profErr;
      setAvatarPath(path);
      setAvatarUrl(await getAvatarSignedUrl(path));
      toast.success("Profile picture updated.");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Upload failed.");
    } finally {
      setUploading(false);
      if (fileRef.current) fileRef.current.value = "";
    }
  }

  async function removeAvatar() {
    if (!avatarPath) return;
    const { data: u } = await supabase.auth.getUser();
    if (!u.user) return;
    await supabase.storage.from("avatars").remove([avatarPath]);
    await supabase.from("profiles").update({ avatar_url: null }).eq("id", u.user.id);
    setAvatarPath(null); setAvatarUrl(null);
    toast.success("Picture removed.");
  }

  function resetAll() {
    setMode("light");
    resetAccent();
    setBackground("plain");
    toast.success("Appearance reset to defaults.");
  }

  return (
    <div className="max-w-5xl mx-auto space-y-8">
      <header className="relative rounded-3xl bg-card/90 border border-border/80 p-6 sm:p-8 backdrop-blur-md shadow-xs overflow-hidden">
        <div className="flex items-center gap-2 mb-2">
          <span className="w-2 h-2 rounded-full bg-primary animate-pulse" />
          <p className="text-xs uppercase tracking-[0.2em] text-primary font-semibold">Customization Sanctuary</p>
        </div>
        <h1 className="text-3xl sm:text-4xl md:text-5xl font-serif italic text-foreground tracking-tight">Theme &amp; Appearance</h1>
        <div className="mt-2 flex flex-wrap items-start justify-between gap-4">
          <p className="text-muted-foreground max-w-2xl text-sm sm:text-base leading-relaxed font-light">
            Tune HerSpace to feel like yours. Choose your sanctuary palette, mood, and floral glow. Everything syncs to your profile.
          </p>
          <Button
            variant="outline"
            size="sm"
            onClick={resetAll}
            className="rounded-full gap-2 shrink-0 hover:bg-destructive/10 hover:text-destructive hover:border-destructive/30"
          >
            <RotateCcw className="h-3.5 w-3.5" /> Reset to defaults
          </Button>
        </div>
      </header>

      <div className="grid lg:grid-cols-3 gap-6">
        {/* Profile + avatar */}
        <Card className="lg:col-span-1">
          <CardHeader><CardTitle className="font-serif italic">You</CardTitle></CardHeader>
          <CardContent className="space-y-4">
            <div className="flex items-center gap-4">
              <Avatar className="h-20 w-20 ring-2 ring-border">
                {avatarUrl && <AvatarImage src={avatarUrl} alt="Your profile picture" />}
                <AvatarFallback className="bg-sand text-earth font-serif italic text-xl">
                  {initials(displayName)}
                </AvatarFallback>
              </Avatar>
              <div className="flex-1 space-y-2">
                <input
                  ref={fileRef}
                  type="file"
                  accept="image/png,image/jpeg,image/webp"
                  className="hidden"
                  onChange={handleUpload}
                />
                <Button size="sm" variant="outline" className="rounded-full gap-2 w-full" onClick={() => fileRef.current?.click()} disabled={uploading}>
                  <Upload className="h-3.5 w-3.5" /> {uploading ? "Uploading…" : avatarPath ? "Replace photo" : "Upload photo"}
                </Button>
                {avatarPath && (
                  <Button size="sm" variant="ghost" className="rounded-full gap-2 w-full text-muted-foreground" onClick={removeAvatar}>
                    <Trash2 className="h-3.5 w-3.5" /> Remove
                  </Button>
                )}
              </div>
            </div>
            <p className="text-xs text-muted-foreground">
              Your photo appears in the header and across HerSpace.
            </p>
          </CardContent>
        </Card>

        {/* Appearance controls */}
        <Card className="lg:col-span-2">
          <CardHeader><CardTitle className="font-serif italic">Theme</CardTitle></CardHeader>
          <CardContent className="space-y-6">
            <section>
              <Label className="text-xs uppercase tracking-[0.16em] text-muted-foreground">Appearance</Label>
              <div className="mt-2 grid grid-cols-3 gap-2 max-w-md">
                {([
                  { v: "light", icon: Sun, label: "Light" },
                  { v: "dark", icon: Moon, label: "Dark" },
                  { v: "system", icon: Monitor, label: "Auto" },
                ] as const).map((o) => (
                  <button
                    key={o.v}
                    onClick={() => setMode(o.v)}
                    className={`flex flex-col items-center gap-1 rounded-xl border py-3 text-xs transition-colors ${
                      mode === o.v ? "border-primary bg-accent" : "border-border hover:bg-accent"
                    }`}
                    aria-pressed={mode === o.v}
                  >
                    <o.icon className="h-4 w-4" />
                    {o.label}
                  </button>
                ))}
              </div>
            </section>

            <section>
              <div className="flex items-center justify-between mb-2">
                <Label className="text-xs uppercase tracking-[0.16em] text-muted-foreground">Accent color</Label>
                <Button variant="ghost" size="sm" className="h-7 gap-1.5 text-xs text-muted-foreground" onClick={resetAccent}>
                  <RotateCcw className="h-3 w-3" /> Reset
                </Button>
              </div>
              <div className="grid grid-cols-8 gap-2 max-w-md">
                {ACCENT_PRESETS.map((p) => (
                  <button
                    key={p.hex}
                    onClick={() => setAccent(p.hex)}
                    title={p.name}
                    aria-label={p.name}
                    className={`h-9 w-9 rounded-full border-2 transition-transform hover:scale-110 ${
                      accent.toLowerCase() === p.hex.toLowerCase() ? "border-foreground" : "border-transparent"
                    }`}
                    style={{ backgroundColor: p.hex }}
                  />
                ))}
              </div>
              <div className="mt-3 flex items-center gap-2 max-w-md">
                <Input type="color" value={accent} onChange={(e) => setAccent(e.target.value)} className="h-10 w-14 p-1 cursor-pointer" aria-label="Custom accent color" />
                <Input
                  value={accent}
                  onChange={(e) => /^#[a-f\d]{6}$/i.test(e.target.value) && setAccent(e.target.value)}
                  className="h-10 flex-1 font-mono text-sm"
                  maxLength={7}
                />
              </div>
            </section>

            <section>
              <Label className="text-xs uppercase tracking-[0.16em] text-muted-foreground">Background</Label>
              <div className="mt-2 grid sm:grid-cols-3 gap-3">
                {BACKGROUNDS.map((b) => (
                  <button
                    key={b.id}
                    onClick={() => setBackground(b.id)}
                    className={`text-left rounded-xl border p-3 transition-colors ${
                      background === b.id ? "border-primary ring-2 ring-primary/20" : "border-border hover:bg-accent"
                    }`}
                    aria-pressed={background === b.id}
                  >
                    <BackgroundSwatch variant={b.id} />
                    <div className="mt-2 flex items-center justify-between">
                      <p className="text-sm font-medium">{b.name}</p>
                      {background === b.id && <Badge variant="outline" className="text-[10px]">Active</Badge>}
                    </div>
                    <p className="text-xs text-muted-foreground mt-0.5">{b.desc}</p>
                  </button>
                ))}
              </div>
            </section>

            <section>
              <div className="flex items-center justify-between">
                <div>
                  <Label className="text-xs uppercase tracking-[0.16em] text-muted-foreground">Ambient Motion</Label>
                  <p className="text-xs text-muted-foreground mt-0.5">Control background animations for legibility, battery, or phone performance.</p>
                </div>
              </div>
              <div className="mt-2 grid sm:grid-cols-3 gap-3">
                {[
                  { id: "subtle", name: "Subtle (Recommended)", desc: "Soft ambient aura, highest text contrast, smooth on all devices" },
                  { id: "bloom", name: "Rich Bloom", desc: "Vibrant botanical jellyfish bloom" },
                  { id: "off", name: "Off / Static", desc: "No animations, saves battery and fastest speed on mobile" },
                ].map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => setAnimation(item.id as any)}
                    className={`text-left rounded-xl border p-3 transition-colors ${
                      animation === item.id ? "border-primary ring-2 ring-primary/20 bg-primary/5" : "border-border hover:bg-accent"
                    }`}
                  >
                    <div className="flex items-center justify-between">
                      <p className="text-sm font-medium">{item.name}</p>
                      {animation === item.id && <Badge variant="outline" className="text-[10px]">Active</Badge>}
                    </div>
                    <p className="text-xs text-muted-foreground mt-1">{item.desc}</p>
                  </button>
                ))}
              </div>
            </section>
          </CardContent>
        </Card>

        {/* Live preview */}
        <Card className="lg:col-span-3">
          <CardHeader>
            <CardTitle className="font-serif italic flex items-center gap-2">
              <Sparkles className="h-4 w-4 text-earth" /> Live preview
            </CardTitle>
          </CardHeader>
          <CardContent>
            <div className="rounded-2xl border border-border overflow-hidden">
              <div className="p-6 md:p-8 space-y-4" style={{ backgroundColor: "var(--background)" }}>
                <div className="flex items-center gap-3">
                  <Avatar className="h-10 w-10">
                    {avatarUrl && <AvatarImage src={avatarUrl} />}
                    <AvatarFallback className="bg-sand text-earth">{initials(displayName)}</AvatarFallback>
                  </Avatar>
                  <div>
                    <p className="font-serif italic text-xl leading-none">Hello, {displayName || "Sister"}.</p>
                    <p className="text-xs text-muted-foreground mt-1">This is how your space feels.</p>
                  </div>
                </div>
                <div className="flex flex-wrap gap-2">
                  <Button className="rounded-full bg-earth text-earth-foreground hover:brightness-110">Primary action</Button>
                  <Button variant="outline" className="rounded-full">Secondary</Button>
                  <Badge>Tag</Badge>
                  <Badge variant="outline">Outline</Badge>
                </div>
                <Card>
                  <CardContent className="p-4 text-sm">
                    Cards, inputs, and links all pick up your accent color automatically.
                    Try a <Link to="/dashboard" className="text-earth underline underline-offset-4">link to your dashboard</Link>.
                  </CardContent>
                </Card>
              </div>
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Session Requests Summary on Profile */}
      <Card className="rounded-3xl bg-card/90 border border-border/80 shadow-xs">
        <CardHeader className="pb-3 flex flex-row items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-full bg-primary/10 text-primary flex items-center justify-center shrink-0">
              <Inbox className="w-4 h-4" />
            </div>
            <div>
              <CardTitle className="font-serif italic text-xl">Your Session Requests</CardTitle>
              <p className="text-xs text-muted-foreground">
                {requestsBundle.incoming.length} received · {requestsBundle.outgoing.length} sent
              </p>
            </div>
          </div>
          <Button asChild size="sm" variant="outline" className="rounded-full text-xs">
            <Link to="/mentorship">Manage in Mentorship</Link>
          </Button>
        </CardHeader>
        <CardContent className="space-y-4">
          {requestsBundle.incoming.length === 0 && requestsBundle.outgoing.length === 0 ? (
            <p className="text-xs text-muted-foreground">
              No session requests yet. Incoming and sent mentorship/service requests will appear here.
            </p>
          ) : (
            <div className="grid md:grid-cols-2 gap-4">
              <div className="space-y-2">
                <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">Received</p>
                {requestsBundle.incoming.length === 0 ? (
                  <p className="text-xs text-muted-foreground">None received yet.</p>
                ) : (
                  requestsBundle.incoming.slice(0, 5).map((r) => (
                    <div key={r.id} className="rounded-2xl border border-border/70 bg-secondary/20 p-3 flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="text-xs font-semibold text-foreground truncate">{r.other_name}</p>
                        <p className="text-[11px] text-muted-foreground truncate">{r.listing_headline}</p>
                        <Badge variant="outline" className="mt-1 rounded-full text-[10px] capitalize">{r.status}</Badge>
                      </div>
                      <Button
                        size="icon"
                        variant="ghost"
                        disabled={deletingReqId === r.id}
                        onClick={() => handleDeleteRequest(r.id)}
                        className="h-7 w-7 rounded-full text-muted-foreground hover:text-destructive hover:bg-destructive/10 shrink-0 cursor-pointer"
                        aria-label="Delete received request"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </Button>
                    </div>
                  ))
                )}
              </div>
              <div className="space-y-2">
                <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">Sent by me</p>
                {requestsBundle.outgoing.length === 0 ? (
                  <p className="text-xs text-muted-foreground">None sent yet.</p>
                ) : (
                  requestsBundle.outgoing.slice(0, 5).map((r) => (
                    <div key={r.id} className="rounded-2xl border border-border/70 bg-secondary/20 p-3 flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="text-xs font-semibold text-foreground truncate">{r.other_name}</p>
                        <p className="text-[11px] text-muted-foreground truncate">{r.listing_headline}</p>
                        <Badge variant="outline" className="mt-1 rounded-full text-[10px] capitalize">{r.status}</Badge>
                      </div>
                      <Button
                        size="icon"
                        variant="ghost"
                        disabled={deletingReqId === r.id}
                        onClick={() => handleDeleteRequest(r.id)}
                        className="h-7 w-7 rounded-full text-muted-foreground hover:text-destructive hover:bg-destructive/10 shrink-0 cursor-pointer"
                        aria-label="Delete sent request"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </Button>
                    </div>
                  ))
                )}
              </div>
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}

function BackgroundSwatch({ variant }: { variant: Background }) {
  const styles: Record<Background, React.CSSProperties> = {
    plain: { background: "var(--background)" },
    warm: { backgroundImage: "radial-gradient(at 20% 0%, color-mix(in oklab, var(--earth) 30%, transparent), transparent 60%), radial-gradient(at 100% 100%, color-mix(in oklab, var(--sand) 80%, transparent), transparent 60%)", backgroundColor: "var(--background)" },
    sage: { backgroundImage: "radial-gradient(at 80% 10%, color-mix(in oklab, var(--sage) 35%, transparent), transparent 60%), radial-gradient(at 0% 100%, color-mix(in oklab, var(--sand) 80%, transparent), transparent 60%)", backgroundColor: "var(--background)" },
    dusk: { backgroundImage: "linear-gradient(180deg, color-mix(in oklab, var(--earth) 18%, var(--background)) 0%, var(--background) 80%)" },
    gradient: { backgroundImage: "linear-gradient(135deg, color-mix(in oklab, var(--earth) 25%, var(--background)) 0%, var(--background) 50%, color-mix(in oklab, var(--sage) 30%, var(--background)) 100%)" },
    grain: { backgroundColor: "var(--background)", backgroundImage: "radial-gradient(color-mix(in oklab, var(--foreground) 25%, transparent) 1px, transparent 1px)", backgroundSize: "5px 5px" },
  };
  return <div className="h-16 w-full rounded-lg border border-border" style={styles[variant]} />;
}