import { useEffect } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';

export function useRequestIdentity() {
  return useQuery({ queryKey: ['request-identity'], queryFn: async () => {
    const { data, error } = await supabase.auth.getUser();
    if (error) throw error;
    return data.user?.id ?? null;
  }, staleTime: 60_000 });
}

export function useSessionRequests(direction: 'received' | 'sent', page = 0) {
  const { data: uid } = useRequestIdentity();
  useRequestUpdates(uid, direction);
  return useQuery({
    queryKey: ['session-requests', direction, uid, page], enabled: Boolean(uid), refetchInterval: 15_000,
    queryFn: async () => {
      const { data, count, error } = await supabase.from('session_requests')
        .select('*', { count: 'exact' })
        .eq(direction === 'received' ? 'provider_id' : 'requester_id', uid!)
        .order('created_at', { ascending: false }).order('id', { ascending: false }).range(page * 10, page * 10 + 9);
      if (error) throw error;
      const rows = data ?? [];
      // Names are looked up separately: not every deployment's database links requests to profiles,
      // and a missing name must never hide the request itself.
      const ids = [...new Set(rows.map(r => (direction === 'received' ? r.requester_id : r.provider_id)))];
      const { data: people } = ids.length
        ? await supabase.from('profiles').select('id, display_name').in('id', ids)
        : { data: [] };
      const names = new Map((people ?? []).map(p => [p.id, p.display_name]));
      return {
        rows: rows.map(r => ({ ...r, other_name: names.get(direction === 'received' ? r.requester_id : r.provider_id) ?? null })),
        count: count ?? 0,
      };
    },
  });
}

function useRequestUpdates(uid: string | null | undefined, direction: 'received' | 'sent') {
  const qc = useQueryClient();
  useEffect(() => {
    if (!uid) return;
    const channel = supabase.channel(`requests-${direction}-${uid}-${Math.random().toString(36).slice(2)}`)
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'session_requests', filter: `${direction === 'received' ? 'provider_id' : 'requester_id'}=eq.${uid}` }, () => { qc.invalidateQueries({ queryKey: ['session-requests'] }); })
      .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'session_requests', filter: `${direction === 'received' ? 'provider_id' : 'requester_id'}=eq.${uid}` }, () => { qc.invalidateQueries({ queryKey: ['session-requests'] }); })
      .subscribe(() => { qc.invalidateQueries({ queryKey: ['session-requests'] }); });
    return () => { void supabase.removeChannel(channel); };
  }, [direction, uid, qc]);
}

export function usePendingRequestCount() {
  const { data: uid } = useRequestIdentity();
  useRequestUpdates(uid, 'received');
  return useQuery({ queryKey: ['session-requests', 'pending-count', uid], enabled: Boolean(uid), refetchInterval: 15_000,
    queryFn: async () => {
      const { count, error } = await supabase.from('session_requests').select('id', { count: 'exact', head: true }).eq('provider_id', uid!).eq('status', 'pending');
      if (error) throw error;
      return count ?? 0;
    },
  });
}
