-- Ensure session_requests exists and has complete RLS policies for both
-- requesters (send, view, delete/cancel) and providers (view, accept/decline, delete).

CREATE TABLE IF NOT EXISTS public.session_requests (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  provider_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  requester_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  listing_headline text NOT NULL DEFAULT '',
  message text NOT NULL DEFAULT '',
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'accepted', 'declined')),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

GRANT SELECT, INSERT, UPDATE, DELETE ON public.session_requests TO authenticated;
GRANT ALL ON public.session_requests TO service_role;

CREATE INDEX IF NOT EXISTS idx_session_requests_provider_id
  ON public.session_requests (provider_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_session_requests_requester_id
  ON public.session_requests (requester_id, created_at DESC);

ALTER TABLE public.session_requests ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "session_requests select own" ON public.session_requests;
CREATE POLICY "session_requests select own"
  ON public.session_requests FOR SELECT TO authenticated
  USING ((select auth.uid()) = provider_id OR (select auth.uid()) = requester_id);

DROP POLICY IF EXISTS "session_requests insert requester" ON public.session_requests;
CREATE POLICY "session_requests insert requester"
  ON public.session_requests FOR INSERT TO authenticated
  WITH CHECK ((select auth.uid()) = requester_id);

DROP POLICY IF EXISTS "session_requests update provider" ON public.session_requests;
CREATE POLICY "session_requests update provider"
  ON public.session_requests FOR UPDATE TO authenticated
  USING ((select auth.uid()) = provider_id)
  WITH CHECK ((select auth.uid()) = provider_id);

DROP POLICY IF EXISTS "session_requests delete own" ON public.session_requests;
CREATE POLICY "session_requests delete own"
  ON public.session_requests FOR DELETE TO authenticated
  USING ((select auth.uid()) = requester_id OR (select auth.uid()) = provider_id);
