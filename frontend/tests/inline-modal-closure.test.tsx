import React from 'react';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { NewChatModal } from '../src/components/inbox/NewChatModal';
import { PlatformTenantsPage } from '../src/pages/PlatformTenantsPage';
import { fetchApi } from '../src/api/client';

vi.mock('../src/api/client', () => ({ fetchApi: vi.fn(async () => ({ contacts: [], templates: [], tenants: [] })) }));
vi.mock('../src/context/AuthContext', () => ({ useAuth: () => ({ inspectTenant: vi.fn() }) }));
afterEach(() => { cleanup(); vi.clearAllMocks(); });

describe('inline modal dismissal', () => {
  for (const action of ['close', 'Escape', 'backdrop']) {
    it(`dismisses New Chat using ${action} without submitting`, async () => {
      const onClose = vi.fn();
      render(<NewChatModal isOpen onClose={onClose} onConversationCreated={vi.fn()} />);
      await waitFor(() => expect(fetchApi).toHaveBeenCalledTimes(2));
      const calls = vi.mocked(fetchApi).mock.calls.length;
      if (action === 'close') fireEvent.click(screen.getByRole('button', { name: 'Close New WhatsApp Conversation' }));
      if (action === 'Escape') fireEvent.keyDown(document, { key: 'Escape' });
      if (action === 'backdrop') fireEvent.click(screen.getByRole('dialog').parentElement!);
      expect(onClose).toHaveBeenCalledTimes(1);
      expect(fetchApi).toHaveBeenCalledTimes(calls);
    });
  }

  it('opens the client creation page from the workspace directory', async () => {
    const onNavigate = vi.fn();
    render(<PlatformTenantsPage onNavigate={onNavigate} />);
    fireEvent.click(await screen.findByRole('button', { name: 'Add client' }));
    expect(onNavigate).toHaveBeenCalledWith('/app/platform/tenants/new');
    expect(screen.queryByRole('dialog')).toBeNull();
  });
});


