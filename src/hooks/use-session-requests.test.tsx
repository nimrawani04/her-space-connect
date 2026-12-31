import { renderHook, waitFor, act, cleanup } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { afterEach, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({ on: vi.fn(), subscribe: vi.fn(), remove: vi.fn(), count: 0 }));
vi.mock('@/integrations/supabase/client', () => ({ supabase: {
  auth: { getUser: async () => ({ data: { user: { id: 'provider-id' } }, error: null }) },
  channel: () => {
    const channel = { on: mocks.on, subscribe: mocks.subscribe };
    mocks.on.mockReturnValue(channel);
    mocks.subscribe.mockReturnValue(channel);
    return channel;
  },
  removeChannel: mocks.remove,
  from: () => ({ select: () => ({ eq: () => ({ eq: async () => ({ count: mocks.count, error: null }) }) }) }),
} }));
import { usePendingRequestCount } from './use-session-requests';

afterEach(() => { cleanup(); vi.clearAllMocks(); mocks.count = 0; });
it('updates the provider bell on a new request without opening the inbox', async () => {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const { result, unmount } = renderHook(() => usePendingRequestCount(), {
    wrapper: ({ children }) => <QueryClientProvider client={client}>{children}</QueryClientProvider>,
  });
  await waitFor(() => expect(result.current.data).toBe(0));
  const insert = mocks.on.mock.calls.find(call => call[1].event === 'INSERT');
  expect(insert?.[1].filter).toBe('provider_id=eq.provider-id');
  mocks.count = 1;
  act(() => { insert?.[2](); });
  await waitFor(() => expect(result.current.data).toBe(1));
  unmount();
  expect(mocks.remove).toHaveBeenCalledOnce();
});