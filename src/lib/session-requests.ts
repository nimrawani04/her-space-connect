import { supabase } from "@/integrations/supabase/client";
import { notifySessionRequestEmail } from "./session-requests.functions";

export type SessionRequestStatus = "pending" | "accepted" | "declined";

export type SessionRequestRecord = {
  id: string;
  provider_id: string;
  requester_id: string;
  listing_headline: string;
  message: string;
  status: SessionRequestStatus;
  created_at: string;
  updated_at: string;
  other_name: string;
  other_avatar_url: string | null;
};

export type SessionRequestsBundle = {
  incoming: SessionRequestRecord[];
  outgoing: SessionRequestRecord[];
};

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function fetchMySessionRequests(userId: string): Promise<SessionRequestsBundle> {
  if (!userId || !UUID_RE.test(userId)) {
    return { incoming: [], outgoing: [] };
  }

  const { data, error } = await supabase
    .from("session_requests")
    .select("id, provider_id, requester_id, listing_headline, message, status, created_at, updated_at")
    .or(`provider_id.eq.${userId},requester_id.eq.${userId}`)
    .order("created_at", { ascending: false })
    .limit(100);

  if (error) throw error;

  const rows = data ?? [];
  const otherIds = Array.from(
    new Set(
      rows
        .map((r) => (r.provider_id === userId ? r.requester_id : r.provider_id))
        .filter((id): id is string => Boolean(id)),
    ),
  );

  let profilesMap: Record<string, { display_name: string | null; avatar_url: string | null }> = {};
  if (otherIds.length > 0) {
    const { data: profiles } = await supabase
      .from("profiles")
      .select("id, display_name, avatar_url")
      .in("id", otherIds);
    if (profiles) {
      profilesMap = Object.fromEntries(
        profiles.map((p) => [p.id, { display_name: p.display_name, avatar_url: p.avatar_url }]),
      );
    }
  }

  const incoming: SessionRequestRecord[] = [];
  const outgoing: SessionRequestRecord[] = [];

  for (const r of rows) {
    const isIncoming = r.provider_id === userId;
    const otherId = isIncoming ? r.requester_id : r.provider_id;
    const prof = profilesMap[otherId];
    const status: SessionRequestStatus =
      r.status === "accepted" || r.status === "declined" ? r.status : "pending";

    const record: SessionRequestRecord = {
      id: r.id,
      provider_id: r.provider_id,
      requester_id: r.requester_id,
      listing_headline: r.listing_headline,
      message: r.message,
      status,
      created_at: r.created_at,
      updated_at: r.updated_at,
      other_name: prof?.display_name || (isIncoming ? "Community Member" : "Mentor"),
      other_avatar_url: prof?.avatar_url ?? null,
    };

    if (isIncoming) incoming.push(record);
    else outgoing.push(record);
  }

  return { incoming, outgoing };
}

export async function createSessionRequest(input: {
  providerId: string;
  listingHeadline: string;
  message: string;
}): Promise<{ id: string; emailed: boolean }> {
  const { data: authData } = await supabase.auth.getUser();
  const user = authData.user;
  if (!user) throw new Error("Please sign in to send a session request.");

  if (!input.providerId || !UUID_RE.test(input.providerId)) {
    throw new Error("This listing is not linked to an active account yet.");
  }
  if (input.providerId === user.id) {
    throw new Error("You cannot request a session from your own listing.");
  }

  const trimmedMessage = input.message.trim();
  if (!trimmedMessage) {
    throw new Error("Please add a short message before sending.");
  }

  const { data: inserted, error } = await supabase
    .from("session_requests")
    .insert({
      provider_id: input.providerId,
      requester_id: user.id,
      listing_headline: input.listingHeadline.trim(),
      message: trimmedMessage,
      status: "pending",
    })
    .select("id")
    .single();

  if (error) throw error;

  // Lookup requester display name for the email notification
  const { data: meProfile } = await supabase
    .from("profiles")
    .select("display_name")
    .eq("id", user.id)
    .maybeSingle();

  const requesterName =
    meProfile?.display_name ||
    (user.user_metadata?.full_name as string | undefined) ||
    (user.user_metadata?.name as string | undefined) ||
    user.email?.split("@")[0] ||
    "A HerSpace member";

  let emailed = false;
  try {
    const emailRes = await notifySessionRequestEmail({
      data: {
        providerId: input.providerId,
        requesterName,
        listingHeadline: input.listingHeadline.trim(),
        message: trimmedMessage,
      },
    });
    emailed = emailRes.emailed;
  } catch {
    emailed = false;
  }

  return { id: inserted.id, emailed };
}

export async function updateSessionRequestStatus(
  requestId: string,
  status: "accepted" | "declined",
): Promise<void> {
  const { error } = await supabase
    .from("session_requests")
    .update({ status, updated_at: new Date().toISOString() })
    .eq("id", requestId);
  if (error) throw error;
}

export async function deleteSessionRequest(requestId: string): Promise<void> {
  const { error } = await supabase
    .from("session_requests")
    .delete()
    .eq("id", requestId);
  if (error) throw error;
}

export function subscribeToSessionRequests(userId: string, onChange: () => void): () => void {
  if (!userId || !UUID_RE.test(userId)) return () => {};
  const channel = supabase
    .channel(`session-requests-${userId}`)
    .on(
      "postgres_changes",
      {
        event: "*",
        schema: "public",
        table: "session_requests",
      },
      (payload) => {
        const next = (payload.new ?? {}) as { provider_id?: string; requester_id?: string };
        const prev = (payload.old ?? {}) as { provider_id?: string; requester_id?: string };
        if (
          next.provider_id === userId ||
          next.requester_id === userId ||
          prev.provider_id === userId ||
          prev.requester_id === userId
        ) {
          onChange();
        }
      },
    )
    .subscribe();

  return () => {
    void supabase.removeChannel(channel);
  };
}
