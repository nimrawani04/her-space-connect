import { supabase } from '@/integrations/supabase/client';
import { z } from 'zod';

export const sessionRequestInput = z.object({
  provider_id: z.string().uuid(),
  listing_id: z.string().uuid(),
  listing_kind: z.enum(['mentor', 'service']),
  listing_headline: z.string().trim().min(1).max(300),
  message: z.string().trim().min(1, 'Please write a message.').max(2000),
});

export async function sendSessionRequest(input: z.infer<typeof sessionRequestInput>) {
  const values = sessionRequestInput.parse(input);
  const { data: auth, error: authError } = await supabase.auth.getUser();
  if (authError || !auth.user) throw new Error('Sign in to send a request.');
  if (auth.user.id === values.provider_id) throw new Error('You cannot request your own service.');
  const { data, error } = await supabase.from('session_requests').insert({ ...values, requester_id: auth.user.id }).select('id').single();
  if (error?.code === '23505') throw new Error('You already have a request with this provider. View it in My requests, or delete it before sending another.');
  if (error) throw new Error(error.message);
  return data;
}
