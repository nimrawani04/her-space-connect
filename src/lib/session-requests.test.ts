import { beforeEach, describe, expect, it, vi } from 'vitest';
const mock = vi.hoisted(() => ({ getUser: vi.fn(), from: vi.fn(), insert: vi.fn(), select: vi.fn(), single: vi.fn() }));
vi.mock('@/integrations/supabase/client', () => ({ supabase: { auth: { getUser: mock.getUser }, from: mock.from } }));
import { sendSessionRequest } from './session-requests';
const requester = '11111111-1111-4111-8111-111111111111';
const input = { provider_id: '22222222-2222-4222-8222-222222222222', listing_id: '33333333-3333-4333-8333-333333333333', listing_kind: 'mentor' as const, listing_headline: 'Tutoring', message: 'I would like a session.' };
beforeEach(() => { vi.resetAllMocks(); mock.getUser.mockResolvedValue({ data: { user: { id: requester } }, error: null }); mock.from.mockReturnValue({ insert: mock.insert }); mock.insert.mockReturnValue({ select: mock.select }); mock.select.mockReturnValue({ single: mock.single }); mock.single.mockResolvedValue({ data: { id: 'saved-id' }, error: null }); });
describe('session requests', () => {
 it('persists the request with the signed-in sender and selected listing', async () => { expect(await sendSessionRequest(input)).toEqual({ id: 'saved-id' }); expect(mock.insert).toHaveBeenCalledWith({ ...input, requester_id: requester }); });
 it('never claims success when saving fails', async () => { mock.single.mockResolvedValue({ data: null, error: { message: 'Save failed' } }); await expect(sendSessionRequest(input)).rejects.toThrow('Save failed'); });
 it('explains how to remove a duplicate request', async () => { mock.single.mockResolvedValue({ data: null, error: { code: '23505' } }); await expect(sendSessionRequest(input)).rejects.toThrow('delete it before sending another'); });
 it('rejects self requests', async () => { await expect(sendSessionRequest({ ...input, provider_id: requester })).rejects.toThrow('own service'); expect(mock.from).not.toHaveBeenCalled(); });
 it('requires a signed-in account', async () => { mock.getUser.mockResolvedValue({ data: { user: null }, error: null }); await expect(sendSessionRequest(input)).rejects.toThrow('Sign in'); expect(mock.from).not.toHaveBeenCalled(); });
 it('rejects an empty message before saving', async () => { await expect(sendSessionRequest({ ...input, message: '  ' })).rejects.toThrow(); expect(mock.from).not.toHaveBeenCalled(); });
 it('still saves the request where the database has no listing columns', async () => {
  mock.single.mockResolvedValueOnce({ data: null, error: { code: 'PGRST204', message: "Could not find the 'listing_id' column" } });
  expect(await sendSessionRequest(input)).toEqual({ id: 'saved-id' });
  expect(mock.insert).toHaveBeenLastCalledWith({ provider_id: input.provider_id, listing_headline: input.listing_headline, message: input.message, requester_id: requester });
 });
});
