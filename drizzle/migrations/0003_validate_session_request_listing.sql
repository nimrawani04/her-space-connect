ALTER TABLE public.session_requests ADD COLUMN listing_id uuid;
ALTER TABLE public.session_requests ADD COLUMN listing_kind text NOT NULL DEFAULT 'mentor';
CREATE OR REPLACE FUNCTION public.validate_session_request_listing() RETURNS trigger LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
IF TG_OP = 'INSERT' THEN
IF NEW.listing_kind = 'mentor' THEN
IF NOT EXISTS (SELECT 1 FROM public.mentors WHERE id = NEW.listing_id AND user_id = NEW.provider_id AND is_available = true) THEN RAISE EXCEPTION 'This mentor listing is no longer available'; END IF;
ELSIF NEW.listing_kind = 'service' THEN
IF NOT EXISTS (SELECT 1 FROM public.service_listings WHERE id = NEW.listing_id AND user_id = NEW.provider_id) THEN RAISE EXCEPTION 'This service listing is no longer available'; END IF;
ELSE RAISE EXCEPTION 'Invalid listing type'; END IF;
ELSIF NEW.listing_id IS DISTINCT FROM OLD.listing_id OR NEW.listing_kind IS DISTINCT FROM OLD.listing_kind OR NEW.id <> OLD.id THEN RAISE EXCEPTION 'The original request cannot be changed';
END IF;
RETURN NEW;
END; $$;
CREATE TRIGGER validate_session_request_listing BEFORE INSERT OR UPDATE ON public.session_requests FOR EACH ROW EXECUTE FUNCTION public.validate_session_request_listing();