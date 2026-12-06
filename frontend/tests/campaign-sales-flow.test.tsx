import React from 'react';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { fetchApi } from '../src/api/client';
import { DealsPage } from '../src/pages/DealsPage';
import { KnowledgePage } from '../src/pages/KnowledgePage';
import { CustomerContextPanel } from '../src/components/inbox/CustomerContextPanel';

vi.mock('../src/api/client', () => ({ fetchApi: vi.fn() }));

beforeEach(() => {
  vi.mocked(fetchApi).mockReset();
  vi.stubGlobal('confirm', vi.fn(() => true));
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

test('KnowledgePage supports editing FAQs and editing/deleting documents', async () => {
  vi.mocked(fetchApi).mockImplementation(async (url: string) => {
    if (url === '/api/knowledge/') {
      return {
        faqs: [{ id: 1, category: 'Offers', question: 'Website Offer?', answer: 'Old price', is_active: true, created_at: '2026-01-01' }],
        documents: [{ id: 2, category: 'POLICY', title: 'Offer Sheet', content: 'Starter 4999', is_active: true, created_at: '2026-01-01' }],
        doc_allowance: { count: 1, limit: 20 },
      };
    }
    return { status: 'ok' };
  });

  render(<KnowledgePage />);
  fireEvent.click(await screen.findByRole('button', { name: 'Edit FAQ Website Offer?' }));
  const faqDialog = within(screen.getByRole('dialog', { name: 'Edit FAQ' }));
  fireEvent.change(faqDialog.getByPlaceholderText('We operate Monday to Friday 9 AM to 6 PM IST.'), {
    target: { value: 'Starter ₹3,499, Business ₹6,499, Premium ₹9,999' },
  });
  fireEvent.click(faqDialog.getByRole('button', { name: 'Save FAQ' }));
  await waitFor(() =>
    expect(fetchApi).toHaveBeenCalledWith('/api/knowledge/faqs/1/', expect.objectContaining({
      method: 'PATCH',
      body: expect.stringContaining('3,499'),
    }))
  );

  fireEvent.click(screen.getByRole('button', { name: /Knowledge Documents/ }));
  fireEvent.click(await screen.findByRole('button', { name: 'Edit document Offer Sheet' }));
  const docDialog = within(screen.getByRole('dialog', { name: 'Edit Knowledge Document' }));
  fireEvent.change(docDialog.getByPlaceholderText('Full text content for vector store ingestion...'), {
    target: { value: 'Updated pricing: 3499 / 6499 / 9999' },
  });
  fireEvent.click(docDialog.getByRole('button', { name: 'Save Document' }));
  await waitFor(() =>
    expect(fetchApi).toHaveBeenCalledWith('/api/knowledge/documents/2/', expect.objectContaining({
      method: 'PATCH',
      body: expect.stringContaining('3499 / 6499 / 9999'),
    }))
  );

  fireEvent.click(screen.getByRole('button', { name: 'Delete document Offer Sheet' }));
  await waitFor(() =>
    expect(fetchApi).toHaveBeenCalledWith('/api/knowledge/documents/2/', { method: 'DELETE' })
  );
});

test('DealsPage creates quotes with 0% tax, displays total_amount, and approves via APPROVED status', async () => {
  vi.mocked(fetchApi).mockImplementation(async (url: string, options?: RequestInit) => {
    if (url === '/api/crm/deals/') {
      return {
        stages: [{
          id: 1, name: 'Proposal', order: 1, win_probability: 70, is_won: false, is_lost: false,
          deal_count: 1, total_value: '6499',
          deals: [{ id: 10, title: 'Website Offer — Business', value: '6499', currency: 'INR', win_probability: 70, status: 'OPEN' }],
        }],
      };
    }
    if (url === '/api/crm/contacts/') return { contacts: [] };
    if (url === '/api/crm/deals/10/quotes/' && (!options?.method || options.method === 'GET')) {
      return {
        quotes: [{
          id: 99, quote_number: 'QT-2026-0001', version: 1, title: 'Business Plan',
          status: 'SENT', total_amount: '6499.00', currency: 'INR', valid_until: '2027-01-15', created_at: '2026-12-06',
        }],
      };
    }
    return { status: 'ok' };
  });

  render(<DealsPage />);
  fireEvent.click(await screen.findByRole('button', { name: 'View / Create Quotes' }));
  expect(await screen.findByText(/₹6499\.00/)).toBeInTheDocument();

  fireEvent.click(screen.getByRole('button', { name: 'Approve' }));
  await waitFor(() =>
    expect(fetchApi).toHaveBeenCalledWith('/api/crm/quotes/99/status/', {
      method: 'POST',
      body: JSON.stringify({ status: 'APPROVED' }),
    })
  );

  fireEvent.click(screen.getByRole('button', { name: 'New Quote' }));
  const quoteDialog = within(screen.getByRole('dialog', { name: 'New Versioned Quotation' }));
  const numberInputs = quoteDialog.getAllByRole('spinbutton');
  fireEvent.change(numberInputs[2], { target: { value: '0' } });
  fireEvent.click(quoteDialog.getByRole('button', { name: 'Save & Issue Quote' }));
  await waitFor(() =>
    expect(fetchApi).toHaveBeenCalledWith('/api/crm/deals/10/quotes/', expect.objectContaining({
      method: 'POST',
      body: expect.stringContaining('"tax_percent":0'),
    }))
  );
});

test('CustomerContextPanel renders Meta Ad attribution and supports creating a deal from Inbox', async () => {
  vi.mocked(fetchApi).mockImplementation(async (url: string) => {
    if (url === '/api/crm/contacts/5/') {
      return {
        contact: {
          id: 5,
          name: 'Riya',
          phone_number: '+919876500001',
          email: '',
          lifecycle_stage: 'LEAD',
          lead_score: 40,
          custom_fields: {
            meta_ad_headline: 'Year-End Website Offer',
            meta_ad_body: 'Starter 3499 | Business 6499 | Premium 9999',
            meta_ad_source_id: '120299887766',
          },
          created_at: '2026-12-06',
        },
        notes: [],
        deals: [],
        activities: [],
      };
    }
    return { status: 'created' };
  });

  render(<CustomerContextPanel customerId={5} />);
  expect(await screen.findByText('Meta Ad Attribution')).toBeInTheDocument();
  expect(screen.getByText('Year-End Website Offer')).toBeInTheDocument();

  fireEvent.click(screen.getByRole('button', { name: /Deals \(0\)/ }));
  fireEvent.click(screen.getByRole('button', { name: 'New Deal' }));
  const dealDialog = within(screen.getByRole('dialog', { name: 'Create Deal' }));
  expect((dealDialog.getByLabelText('Deal Title *') as HTMLInputElement).value).toContain('Year-End Website Offer');
  fireEvent.change(dealDialog.getByLabelText('Amount (INR) *'), { target: { value: '6499' } });
  fireEvent.click(dealDialog.getByRole('button', { name: 'Create Deal' }));

  await waitFor(() =>
    expect(fetchApi).toHaveBeenCalledWith('/api/crm/deals/', {
      method: 'POST',
      body: JSON.stringify({
        customer_id: 5,
        title: 'Year-End Website Offer — Riya',
        value: '6499',
      }),
    })
  );
});
