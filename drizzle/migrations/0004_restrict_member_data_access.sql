-- Safety alerts: verification is an admin decision
DROP POLICY "Members can report alerts" ON public.safety_alerts;
CREATE POLICY "Members can report alerts" ON public.safety_alerts
  FOR INSERT TO authenticated WITH CHECK (is_verified = false);

-- Community posts and comments: direct reads limited to the author
DROP POLICY "Posts readable by authenticated" ON public.community_posts;
CREATE POLICY "Authors read own posts" ON public.community_posts
  FOR SELECT TO authenticated USING (author_id = (select auth.uid()));
DROP POLICY "Comments readable" ON public.community_comments;
CREATE POLICY "Authors read own comments" ON public.community_comments
  FOR SELECT TO authenticated USING (author_id = (select auth.uid()));

CREATE FUNCTION private.community_feed(_category text, _limit integer)
RETURNS TABLE(id uuid, category text, title text, body text, is_anonymous boolean, is_mine boolean, created_at timestamptz, like_count integer, comment_count integer)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
AS $$
  SELECT p.id, p.category, p.title, p.body, p.is_anonymous, p.author_id = auth.uid(), p.created_at, p.like_count, p.comment_count
  FROM public.community_posts p
  WHERE auth.uid() IS NOT NULL AND (_category IS NULL OR p.category = _category)
  ORDER BY p.created_at DESC, p.id
  LIMIT least(greatest(coalesce(_limit, 60), 1), 100)
$$;

CREATE FUNCTION private.community_post_count()
RETURNS bigint
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
AS $$ SELECT count(*) FROM public.community_posts WHERE auth.uid() IS NOT NULL $$;

CREATE FUNCTION private.community_post_comments(_post_id uuid)
RETURNS TABLE(id uuid, post_id uuid, body text, is_anonymous boolean, is_mine boolean, created_at timestamptz)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
AS $$
  SELECT c.id, c.post_id, c.body, c.is_anonymous, c.author_id = auth.uid(), c.created_at
  FROM public.community_comments c
  JOIN public.community_posts p ON p.id = c.post_id
  WHERE auth.uid() IS NOT NULL
    AND c.post_id = _post_id
    AND (NOT starts_with(c.body, '[PRIVATE_TO_AUTHOR]') OR c.author_id = auth.uid() OR p.author_id = auth.uid())
  ORDER BY c.created_at, c.id
$$;

-- Circles: catalogue without identities
DROP POLICY "jm read" ON public.journey_members;
CREATE POLICY "Members read own memberships" ON public.journey_members
  FOR SELECT TO authenticated USING (user_id = (select auth.uid()));
DROP POLICY "journeys read" ON public.journeys;
CREATE POLICY "Creators and members read circles" ON public.journeys
  FOR SELECT TO authenticated USING (
    created_by = (select auth.uid())
    OR id IN (SELECT m.journey_id FROM public.journey_members m WHERE m.user_id = (select auth.uid()))
  );

CREATE FUNCTION private.circle_directory(_offset integer, _limit integer)
RETURNS TABLE(id uuid, title text, tags text[], member_count bigint, joined boolean)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
AS $$
  SELECT j.id, j.title, j.tags,
    (SELECT count(*) FROM public.journey_members m WHERE m.journey_id = j.id),
    EXISTS (SELECT 1 FROM public.journey_members m WHERE m.journey_id = j.id AND m.user_id = auth.uid())
  FROM public.journeys j
  WHERE auth.uid() IS NOT NULL
  ORDER BY j.created_at DESC, j.id
  OFFSET greatest(coalesce(_offset, 0), 0)
  LIMIT least(greatest(coalesce(_limit, 20), 1), 100)
$$;

REVOKE ALL ON FUNCTION private.community_feed(text, integer), private.community_post_count(), private.community_post_comments(uuid), private.circle_directory(integer, integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION private.community_feed(text, integer), private.community_post_count(), private.community_post_comments(uuid), private.circle_directory(integer, integer) TO authenticated;

CREATE FUNCTION public.get_community_feed(_category text DEFAULT NULL, _limit integer DEFAULT 60)
RETURNS TABLE(id uuid, category text, title text, body text, is_anonymous boolean, is_mine boolean, created_at timestamptz, like_count integer, comment_count integer)
LANGUAGE sql STABLE SECURITY INVOKER SET search_path = ''
AS $$ SELECT * FROM private.community_feed(_category, _limit) $$;
CREATE FUNCTION public.get_community_post_count() RETURNS bigint
LANGUAGE sql STABLE SECURITY INVOKER SET search_path = ''
AS $$ SELECT private.community_post_count() $$;
CREATE FUNCTION public.get_community_comments(_post_id uuid)
RETURNS TABLE(id uuid, post_id uuid, body text, is_anonymous boolean, is_mine boolean, created_at timestamptz)
LANGUAGE sql STABLE SECURITY INVOKER SET search_path = ''
AS $$ SELECT * FROM private.community_post_comments(_post_id) $$;
CREATE FUNCTION public.get_circles(_offset integer DEFAULT 0, _limit integer DEFAULT 20)
RETURNS TABLE(id uuid, title text, tags text[], member_count bigint, joined boolean)
LANGUAGE sql STABLE SECURITY INVOKER SET search_path = ''
AS $$ SELECT * FROM private.circle_directory(_offset, _limit) $$;

REVOKE ALL ON FUNCTION public.get_community_feed(text, integer), public.get_community_post_count(), public.get_community_comments(uuid), public.get_circles(integer, integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_community_feed(text, integer), public.get_community_post_count(), public.get_community_comments(uuid), public.get_circles(integer, integer) TO authenticated;

-- Live feed: content-free signal instead of rows that carry the author
ALTER PUBLICATION supabase_realtime DROP TABLE public.community_posts;
CREATE FUNCTION public.notify_community_feed() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
BEGIN
  PERFORM realtime.send('{}'::jsonb, 'changed', 'community_feed', true);
  RETURN NULL;
END $$;
REVOKE ALL ON FUNCTION public.notify_community_feed() FROM PUBLIC, anon, authenticated;
CREATE TRIGGER notify_community_feed AFTER INSERT OR UPDATE OR DELETE ON public.community_posts
  FOR EACH STATEMENT EXECUTE FUNCTION public.notify_community_feed();
CREATE POLICY "Members hear community feed changes" ON realtime.messages
  FOR SELECT TO authenticated USING ((select realtime.topic()) = 'community_feed' AND extension = 'broadcast');

-- Mentors: owner access stays in "Own mentor profile"
DROP POLICY "Mentors readable" ON public.mentors;
CREATE POLICY "Available mentors readable" ON public.mentors
  FOR SELECT TO authenticated USING (is_available);

-- Profiles: self, available mentors, and people you share a request or connection with
DROP POLICY "Profiles are viewable by authenticated users" ON public.profiles;
CREATE POLICY "Profiles visible to self and connected members" ON public.profiles
  FOR SELECT TO authenticated USING (
    id = (select auth.uid())
    OR id IN (SELECT m.user_id FROM public.mentors m WHERE m.is_available)
    OR id IN (SELECT s.requester_id FROM public.session_requests s WHERE s.provider_id = (select auth.uid()))
    OR id IN (SELECT s.provider_id FROM public.session_requests s WHERE s.requester_id = (select auth.uid()))
    OR id IN (SELECT c.from_user FROM public.travel_connections c WHERE c.to_user = (select auth.uid()))
    OR id IN (SELECT c.to_user FROM public.travel_connections c WHERE c.from_user = (select auth.uid()))
  );

-- Travel
DROP POLICY "Members can browse travel requests" ON public.travel_requests;
CREATE POLICY "Travel requests visible to owner and connections" ON public.travel_requests
  FOR SELECT TO authenticated USING (
    user_id = (select auth.uid())
    OR id IN (SELECT c.request_id FROM public.travel_connections c WHERE c.from_user = (select auth.uid()) OR c.to_user = (select auth.uid()))
  );
DROP POLICY "th read" ON public.travel_hosts;
CREATE POLICY "Hosts read own entry" ON public.travel_hosts
  FOR SELECT TO authenticated USING (user_id = (select auth.uid()));

-- Profile photos
DROP POLICY "Avatars readable by authenticated" ON storage.objects;
CREATE POLICY "Users read their own avatar" ON storage.objects
  FOR SELECT TO authenticated USING (
    bucket_id = 'avatars' AND (storage.foldername(name))[1] = (select auth.uid())::text
  );