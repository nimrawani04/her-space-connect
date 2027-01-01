-- Add listing_id and listing_kind columns to session_requests to match
-- drizzle/migrations/0003_validate_session_request_listing.sql and the app client.

ALTER TABLE public.session_requests
  ADD COLUMN IF NOT EXISTS listing_id uuid;

ALTER TABLE public.session_requests
  ADD COLUMN IF NOT EXISTS listing_kind text NOT NULL DEFAULT 'mentor';

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conname = 'session_requests_listing_kind_check'
      AND conrelid = 'public.session_requests'::regclass
  ) THEN
    ALTER TABLE public.session_requests
      ADD CONSTRAINT session_requests_listing_kind_check
      CHECK (listing_kind IN ('mentor', 'service'));
  END IF;
END $$;

-- Refresh PostgREST schema cache so the new columns are immediately visible.
NOTIFY pgrst, 'reload schema';
