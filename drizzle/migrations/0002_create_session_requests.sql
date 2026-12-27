CREATE TABLE public.session_requests (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  requester_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  provider_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  listing_headline text NOT NULL DEFAULT '',
  message text NOT NULL DEFAULT '',
  status text NOT NULL DEFAULT 'pending',
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT session_requests_status_check CHECK (status IN ('pending','accepted','declined')),
  CONSTRAINT session_requests_not_self CHECK (requester_id <> provider_id),
  CONSTRAINT session_requests_message_len CHECK (char_length(message) <= 2000),
  CONSTRAINT session_requests_headline_len CHECK (char_length(listing_headline) <= 300),
  CONSTRAINT session_requests_unique_pair UNIQUE (requester_id, provider_id)
);

CREATE INDEX session_requests_provider_idx ON public.session_requests (provider_id, created_at DESC);
CREATE INDEX session_requests_requester_idx ON public.session_requests (requester_id, created_at DESC);

GRANT SELECT, INSERT, UPDATE, DELETE ON public.session_requests TO authenticated;
GRANT ALL ON public.session_requests TO service_role;

ALTER TABLE public.session_requests ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Session requests visible to both sides" ON public.session_requests
  FOR SELECT TO authenticated
  USING (requester_id = (select auth.uid()) OR provider_id = (select auth.uid()));

CREATE POLICY "Members send their own session requests" ON public.session_requests
  FOR INSERT TO authenticated
  WITH CHECK (requester_id = (select auth.uid()) AND provider_id <> (select auth.uid()) AND status = 'pending');

CREATE POLICY "Receiver answers session requests" ON public.session_requests
  FOR UPDATE TO authenticated
  USING (provider_id = (select auth.uid()))
  WITH CHECK (provider_id = (select auth.uid()));

CREATE POLICY "Either side can remove a session request" ON public.session_requests
  FOR DELETE TO authenticated
  USING (requester_id = (select auth.uid()) OR provider_id = (select auth.uid()));

CREATE OR REPLACE FUNCTION public.session_requests_guard_update()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $$
BEGIN
  IF NEW.requester_id <> OLD.requester_id
     OR NEW.provider_id <> OLD.provider_id
     OR NEW.message <> OLD.message
     OR NEW.listing_headline <> OLD.listing_headline
     OR NEW.created_at <> OLD.created_at THEN
    RAISE EXCEPTION 'Only the status of a session request can be changed';
  END IF;
  NEW.updated_at := now();
  RETURN NEW;
END;
$$;

CREATE TRIGGER session_requests_guard_update
  BEFORE UPDATE ON public.session_requests
  FOR EACH ROW EXECUTE FUNCTION public.session_requests_guard_update();

ALTER PUBLICATION supabase_realtime ADD TABLE public.session_requests;