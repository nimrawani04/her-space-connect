import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate } from '@tanstack/react-router';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Bell, BellRing, Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import { supabase } from '@/integrations/supabase/client';
import { usePendingRequestCount, useSessionRequests } from '@/hooks/use-session-requests';
import { Card, CardHeader, CardTitle, CardContent } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { AlertDialog, AlertDialogContent, AlertDialogHeader, AlertDialogTitle, AlertDialogDescription, AlertDialogFooter, AlertDialogCancel, AlertDialogAction } from '@/components/ui/alert-dialog';

function showBrowserNotification(title: string, body: string, onClick?: () => void) {
  if (typeof window === 'undefined' || !('Notification' in window)) return;
  if (Notification.permission !== 'granted') return;
  try {
    const n = new Notification(title, { body });
    if (onClick) {
      n.onclick = () => {
        window.focus();
        onClick();
        n.close();
      };
    }
  } catch {
    // Some browsers disallow Notification constructor in certain contexts.
  }
}

export function RequestNotification() {
  const { data: count = 0, isSuccess } = usePendingRequestCount();
  const navigate = useNavigate();
  const prevCountRef = useRef<number | null>(null);

  useEffect(() => {
    if (!isSuccess) return;
    if (prevCountRef.current !== null && count > prevCountRef.current) {
      const diff = count - prevCountRef.current;
      const body =
        diff === 1
          ? 'Someone sent you a new session request on Mentorship.'
          : `You have ${diff} new session requests on Mentorship.`;
      const openInbox = () => {
        void navigate({ to: '/mentorship', hash: 'session-requests' });
      };
      toast('New session request', {
        description: body,
        action: { label: 'View', onClick: openInbox },
      });
      showBrowserNotification('New HerSpace session request', body, openInbox);
    }
    prevCountRef.current = count;
  }, [count, isSuccess, navigate]);

  return <Link to="/mentorship" hash="session-requests" aria-label={`Session requests${count ? `: ${count} pending` : ''}`} className="relative inline-flex items-center gap-1 rounded-full p-2 text-primary hover:bg-secondary">
    <Bell className="h-5 w-5" />{count > 0 && <span className="rounded-full bg-primary px-1.5 text-xs text-primary-foreground">{count}</span>}
  </Link>;
}

export function SessionRequests({ initialDirection = 'received' }: { initialDirection?: 'received' | 'sent' }) {
  const [direction, setDirection] = useState<'received' | 'sent'>(initialDirection);
  const [page, setPage] = useState(0);
  const [removeId, setRemoveId] = useState<string | null>(null);
  const [notifPermission, setNotifPermission] = useState<NotificationPermission | 'unsupported'>(() =>
    typeof window === 'undefined' || !('Notification' in window) ? 'unsupported' : Notification.permission,
  );
  const requests = useSessionRequests(direction, page);
  const { data: pendingCount = 0 } = usePendingRequestCount();
  const qc = useQueryClient();

  async function enableBrowserNotifications() {
    if (notifPermission === 'unsupported' || typeof window === 'undefined' || !('Notification' in window)) return;
    const next = await Notification.requestPermission();
    setNotifPermission(next);
    if (next === 'granted') {
      toast.success('Browser alerts enabled for new session requests.');
      showBrowserNotification('HerSpace alerts enabled', "We'll notify you when someone requests your service.");
    }
  }

  const change = useMutation({ mutationFn: async ({ id, status }: { id: string; status?: 'accepted' | 'declined' }) => {
    const result = status
      ? await supabase.from('session_requests').update({ status }).eq('id', id).select('id').single()
      : await supabase.from('session_requests').delete().eq('id', id).select('id').single();
    if (result.error) throw result.error;
  }, onSuccess: () => { setRemoveId(null); void qc.invalidateQueries({ queryKey: ['session-requests'] }); toast.success('Request updated.'); },
    onError: () => toast.error('Could not update this request. Please try again.') });
  const rows = requests.data?.rows ?? [];
  return <Card id="session-requests" className="rounded-3xl">
    <CardHeader><div className="flex flex-wrap items-start justify-between gap-2"><div><CardTitle className="font-serif text-2xl">Your session &amp; service requests</CardTitle>
      <p className="text-sm text-muted-foreground">Private between you and the other woman. No payment or booking is made by sending a request.</p></div>
      {notifPermission === 'default' && (
        <Button type="button" size="sm" variant="outline" className="rounded-full gap-1.5 text-xs" onClick={enableBrowserNotifications}>
          <BellRing className="h-3.5 w-3.5" /> Enable alerts
        </Button>
      )}</div>
      <div className="flex flex-wrap gap-2 pt-2">
        <Button variant={direction === 'received' ? 'default' : 'outline'} onClick={() => { setDirection('received'); setPage(0); }}>
          Received requests
          {pendingCount > 0 && (
            <span className="ml-2 rounded-full bg-primary-foreground/20 px-1.5 py-0.5 text-[11px] font-semibold leading-none">
              {pendingCount}
            </span>
          )}
        </Button>
        <Button variant={direction === 'sent' ? 'default' : 'outline'} onClick={() => { setDirection('sent'); setPage(0); }}>My requests</Button>
      </div>
    </CardHeader>
    <CardContent className="space-y-3">
      {requests.isLoading && <p role="status">Loading requests…</p>}
      {requests.isError && <div role="alert"><p>Could not load requests.</p><Button variant="outline" onClick={() => requests.refetch()}>Try again</Button></div>}
      {!requests.isLoading && !requests.isError && rows.length === 0 && <p className="text-sm text-muted-foreground">{direction === 'received' ? 'No received requests yet. Requests for your listings will appear here.' : 'You have no saved requests. Send one from a listing in Mentorship.'}</p>}
      {rows.map(r => <article key={r.id} className="rounded-2xl border border-border p-4 space-y-3">
        <div className="flex flex-wrap justify-between gap-2"><div className="min-w-0"><h3 className="font-semibold break-words">{r.listing_headline}</h3>
          <p className="text-sm text-muted-foreground">{direction === 'received' ? 'From' : 'To'} {r.other_name || 'HerSpace member'} · {new Date(r.created_at).toLocaleDateString()}</p></div><Badge variant="secondary">{r.status}</Badge></div>
        <p className="text-sm whitespace-pre-wrap break-words">{r.message}</p>
        <div className="flex flex-wrap gap-2">
          {direction === 'received' && r.status === 'pending' && <><Button size="sm" disabled={change.isPending} onClick={() => change.mutate({ id: r.id, status: 'accepted' })}>Accept request</Button><Button size="sm" variant="outline" disabled={change.isPending} onClick={() => change.mutate({ id: r.id, status: 'declined' })}>Decline request</Button></>}
          <Button size="sm" variant="outline" disabled={change.isPending} onClick={() => setRemoveId(r.id)}><Trash2 className="h-3.5 w-3.5 mr-1" />{direction === 'sent' ? 'Delete request' : 'Dismiss request'}</Button>
        </div>
      </article>)}
      {(requests.data?.count ?? 0) > 10 && <div className="flex items-center gap-3"><Button variant="outline" disabled={page === 0} onClick={() => setPage(p => p - 1)}>Previous requests</Button><span className="text-sm">Page {page + 1}</span><Button variant="outline" disabled={(page + 1) * 10 >= (requests.data?.count ?? 0)} onClick={() => setPage(p => p + 1)}>Next requests</Button></div>}
    </CardContent>
    <AlertDialog open={Boolean(removeId)} onOpenChange={open => { if (!open) setRemoveId(null); }}><AlertDialogContent><AlertDialogHeader><AlertDialogTitle>Remove this request?</AlertDialogTitle><AlertDialogDescription>This removes it for both of you. It cannot be undone. You can send a new request later.</AlertDialogDescription></AlertDialogHeader><AlertDialogFooter><AlertDialogCancel>Keep request</AlertDialogCancel><AlertDialogAction disabled={change.isPending} onClick={e => { e.preventDefault(); if (removeId) change.mutate({ id: removeId }); }}>{change.isPending ? 'Removing…' : 'Remove request'}</AlertDialogAction></AlertDialogFooter></AlertDialogContent></AlertDialog>
  </Card>;
}
