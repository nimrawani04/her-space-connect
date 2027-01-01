import { render, screen, fireEvent, waitFor, cleanup } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
const mocks = vi.hoisted(() => ({ query: vi.fn(), pending: vi.fn(), navigate: vi.fn(), toast: vi.fn(), update: vi.fn(), remove: vi.fn(), single: vi.fn() }));
vi.mock('@tanstack/react-router', () => ({ Link: ({ children, ...props }: any) => <a {...props}>{children}</a>, useNavigate: () => mocks.navigate }));
vi.mock('sonner', () => ({ toast: Object.assign(mocks.toast, { success: vi.fn(), error: vi.fn() }) }));
vi.mock('@/hooks/use-session-requests', () => ({ useSessionRequests: mocks.query, usePendingRequestCount: mocks.pending }));
vi.mock('@/integrations/supabase/client', () => ({ supabase: { from: () => ({ update: mocks.update, delete: mocks.remove }) } }));
import { RequestNotification, SessionRequests } from './SessionRequests';
const row = { id: 'test-id', listing_headline: 'Tutoring session', message: 'Please help me prepare.', created_at: '2026-12-27T12:00:00Z', status: 'pending', requester: { display_name: 'Requester' }, provider: { display_name: 'Provider' } };
afterEach(cleanup);
beforeEach(() => { vi.clearAllMocks(); mocks.pending.mockReturnValue({ data: 0, isSuccess: true }); mocks.query.mockImplementation((direction: string) => ({ data: { rows: [row], count: 1 }, isLoading: false, isError: false })); const chain = { eq: () => chain, select: () => chain, single: mocks.single }; mocks.update.mockReturnValue(chain); mocks.remove.mockReturnValue(chain); mocks.single.mockResolvedValue({ data: { id: 'test-id' }, error: null }); });
function open() { render(<QueryClientProvider client={new QueryClient()}><SessionRequests /></QueryClientProvider>); }
it('lets the receiver accept the saved request', async () => { open(); fireEvent.click(screen.getByRole('button', { name: 'Accept request' })); await waitFor(() => expect(mocks.update).toHaveBeenCalledWith({ status: 'accepted' })); });
it('lets the receiver decline the saved request', async () => { open(); fireEvent.click(screen.getByRole('button', { name: 'Decline request' })); await waitFor(() => expect(mocks.update).toHaveBeenCalledWith({ status: 'declined' })); });
it('lets the sender remove a mistaken request only after confirmation', async () => { open(); fireEvent.click(screen.getByRole('button', { name: 'My requests' })); expect(screen.queryByRole('button', { name: 'Accept request' })).toBeNull(); fireEvent.click(screen.getByRole('button', { name: 'Delete request' })); expect(mocks.remove).not.toHaveBeenCalled(); fireEvent.click(screen.getByRole('button', { name: 'Remove request' })); await waitFor(() => expect(mocks.remove).toHaveBeenCalledOnce()); });
it('opens saved sent requests directly on the profile', () => {
  render(<QueryClientProvider client={new QueryClient()}><SessionRequests initialDirection="sent" /></QueryClientProvider>);
  expect(mocks.query).toHaveBeenCalledWith('sent', 0);
  expect(screen.getByRole('button', { name: 'Delete request' })).toBeVisible();
  expect(screen.queryByRole('button', { name: 'Accept request' })).toBeNull();
});
it('shows a pending count badge on Received requests', () => {
  mocks.pending.mockReturnValue({ data: 2, isSuccess: true });
  open();
  expect(screen.getByRole('button', { name: /Received requests.*2/ })).toBeVisible();
});
it('shows an in-app toast when a new pending request arrives', () => {
  const { rerender } = render(<RequestNotification />);
  expect(mocks.toast).not.toHaveBeenCalled();
  mocks.pending.mockReturnValue({ data: 1, isSuccess: true });
  rerender(<RequestNotification />);
  expect(mocks.toast).toHaveBeenCalledWith('New session request', expect.objectContaining({
    description: 'Someone sent you a new session request on Mentorship.',
  }));
});
