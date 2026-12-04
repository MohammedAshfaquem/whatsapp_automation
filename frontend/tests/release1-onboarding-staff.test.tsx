import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { vi, test, expect, beforeEach } from 'vitest';
import { TeamPage } from '../src/pages/TeamPage';
import { OnboardingPage } from '../src/pages/OnboardingPage';
import { fetchApi } from '../src/api/client';

vi.mock('../src/api/client', () => ({
  fetchApi: vi.fn(),
  APIError: class extends Error {},
}));

beforeEach(() => {
  vi.resetAllMocks();
});

test('TeamPage supports direct staff creation and password reset without old password', async () => {
  vi.mocked(fetchApi).mockImplementation(async (url: string, opts?: any) => {
    if (url === '/api/team/') {
      return {
        members: [
          {
            id: 10,
            user_id: 10,
            username: 'desk_staff',
            full_name: 'Desk Staff',
            email: '',
            internal_identifier: 'risal@neorizsolutions.com',
            is_synthetic_identifier: true,
            recovery_email: '',
            recovery_email_verified: false,
            skip_mailbox_gate: true,
            role: 'STAFF',
            role_display: 'Tenant Staff',
            is_active: true,
            is_shared_account: false,
            can_manage: true,
            joined_at: '2026-11-25T10:00:00Z',
          },
        ],
        invitations: [],
        staff_requests: [],
        audit_logs: [{ id: 1, action: 'STAFF_CREATED', summary: 'Created team member desk_staff', actor: 'owner', created_at: '2026-11-25T10:00:00Z' }],
        actor_role: 'OWNER',
        seat_summary: { allocated: 5, used: 1, can_add: true },
      };
    }
    if (url === '/api/team/members/10/reset-password/' && opts?.method === 'POST') {
      return { status: 'password_reset', message: 'Password updated for @desk_staff and 1 active session(s) revoked.' };
    }
    return { status: 'ok' };
  });

  render(<TeamPage />);
  expect(await screen.findByText('Desk Staff')).toBeInTheDocument();
  expect(screen.getByRole('button', { name: /Add Staff Member/i })).toBeInTheDocument();

  fireEvent.click(screen.getByRole('button', { name: /Reset Password/i }));
  expect(screen.queryByLabelText(/Current password/i)).not.toBeInTheDocument();

  fireEvent.change(screen.getByLabelText('New Password *'), { target: { value: 'StrongResetPass99!' } });
  fireEvent.change(screen.getByLabelText('Confirm New Password *'), { target: { value: 'StrongResetPass99!' } });
  fireEvent.click(screen.getByRole('button', { name: /Reset Password & Revoke Sessions/i }));

  await waitFor(() =>
    expect(fetchApi).toHaveBeenCalledWith(
      '/api/team/members/10/reset-password/',
      expect.objectContaining({
        method: 'POST',
        body: JSON.stringify({ new_password: 'StrongResetPass99!', confirm_password: 'StrongResetPass99!' }),
      })
    )
  );
});

test('client onboarding checklist keeps unverified Meta setup incomplete', async () => {
  vi.mocked(fetchApi).mockResolvedValue({
    current_step: 'WHATSAPP', is_completed: false, completed_steps_count: 0, steps: [],
    checklist: {
      items: [{ key: 'meta', title: 'Verify WhatsApp connection', completed: false, optional: false, href: '/app/settings' }],
      completed_count: 0, total_count: 1, required_completed_count: 0, required_total_count: 1, all_required_done: false,
    },
  });
  render(<OnboardingPage />);
  expect(await screen.findByRole('link', { name: /Verify WhatsApp connection/ })).toHaveAttribute('href', '/app/settings');
  expect(screen.getByText('0 of 1 Required Complete')).toBeInTheDocument();
  expect(screen.queryByRole('button', { name: /Mark.*verified/i })).not.toBeInTheDocument();
  expect(fetchApi).toHaveBeenCalledWith('/api/onboarding/status/');
});
