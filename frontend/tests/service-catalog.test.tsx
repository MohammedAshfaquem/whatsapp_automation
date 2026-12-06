import React from 'react';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { expect, test, vi } from 'vitest';
import { fetchApi } from '../src/api/client';
import { ServicesPage } from '../src/pages/ServicesPage';
import { PlatformServicesPage } from '../src/pages/PlatformServicesPage';

vi.mock('../src/api/client', () => ({ fetchApi: vi.fn() }));

test('adds a service for the client chosen in the platform console', async () => {
  vi.mocked(fetchApi).mockResolvedValue({ services: [] }).mockResolvedValueOnce({
    clients: [{ id: 3, name: 'North', slug: 'north' }, { id: 7, name: 'South', slug: 'south' }],
  });
  render(<PlatformServicesPage />);
  await screen.findByRole('option', { name: 'South (south)' });
  expect(screen.queryByRole('button', { name: 'Add Service' })).not.toBeInTheDocument();
  fireEvent.change(screen.getByLabelText('Client workspace'), { target: { value: '3' } });
  fireEvent.click(screen.getByRole('button', { name: 'Add Service' }));
  expect(screen.getByRole('dialog', { name: 'Add service for North' })).toBeInTheDocument();
  fireEvent.keyDown(document, { key: 'Escape' });
  fireEvent.change(screen.getByLabelText('Client workspace'), { target: { value: '7' } });
  fireEvent.click(screen.getByRole('button', { name: 'Add Service' }));
  const form = within(screen.getByRole('dialog', { name: 'Add service for South' }));
  fireEvent.change(form.getByLabelText(/Service Name/), { target: { value: 'Installation' } });
  fireEvent.change(form.getByLabelText('Price amount'), { target: { value: '50' } });
  fireEvent.click(form.getByRole('button', { name: 'Add Service' }));
  await waitFor(() => expect(fetchApi).toHaveBeenCalledWith('/api/platform/tenants/7/services/', {
    method: 'POST', body: expect.stringContaining('"name":"Installation"'),
  }));
  expect(fetchApi).not.toHaveBeenCalledWith('/api/platform/tenants/3/services/', expect.objectContaining({ method: 'POST' }));
});

test('keeps inactive services visible and uses the workspace availability API', async () => {
  vi.mocked(fetchApi).mockResolvedValueOnce({ services: [] }).mockResolvedValueOnce({ services: [{
    id: 5, name: 'Installation', category: 'Setup', price_type_display: 'Price Range',
    formatted_price: 'USD 200 - USD 300', is_active: false,
  }] }).mockResolvedValueOnce({ id: 5, is_active: true });

  render(<ServicesPage />);
  await screen.findByText('No active services in catalog yet.');
  fireEvent.click(screen.getByRole('checkbox', { name: 'Show inactive' }));
  expect(await screen.findByText('USD 200 - USD 300')).toBeInTheDocument();
  expect(fetchApi).toHaveBeenCalledWith('/api/services/?include_inactive=1');
  fireEvent.click(screen.getByRole('button', { name: 'Set Active' }));
  expect(await screen.findByRole('button', { name: 'Set Inactive' })).toBeEnabled();
  expect(fetchApi).toHaveBeenCalledWith('/api/services/5/availability/', {
    method: 'PATCH', body: JSON.stringify({ is_active: true }),
  });
});

test('submits both prices, currency, and description when creating a range', async () => {
  vi.mocked(fetchApi).mockResolvedValue({ services: [] });
  render(<ServicesPage />);
  await screen.findByText('No active services in catalog yet.');
  fireEvent.click(screen.getByRole('button', { name: 'Add Service' }));
  const form = within(screen.getByRole('dialog'));
  fireEvent.change(form.getByLabelText(/Service Name/), { target: { value: 'Installation' } });
  fireEvent.change(form.getByLabelText('Price Type'), { target: { value: 'PRICE_RANGE' } });
  fireEvent.change(form.getByLabelText('Minimum price'), { target: { value: '200.50' } });
  fireEvent.change(form.getByLabelText('Maximum price'), { target: { value: '300.50' } });
  fireEvent.change(form.getByLabelText('Currency'), { target: { value: 'usd' } });
  fireEvent.change(form.getByLabelText('Description'), { target: { value: 'Includes setup' } });
  fireEvent.click(form.getByRole('button', { name: 'Add Service' }));

  await waitFor(() => expect(fetchApi).toHaveBeenCalledWith('/api/services/', {
    method: 'POST',
    body: JSON.stringify({ name: 'Installation', category: 'Standard Service', price_type: 'PRICE_RANGE',
      price_amount: '200.50', max_price: '300.50', currency: 'USD', contact_number: '', description: 'Includes setup' }),
  }));
});

test('edits an existing service in place and persists updated pricing via PATCH', async () => {
  vi.mocked(fetchApi)
    .mockResolvedValueOnce({
      services: [{
        id: 11, name: 'Website Development', category: 'IT & Digital Services',
        price_type: 'INSPECTION_REQUIRED', price_type_display: 'Inspection Required',
        price_amount: null, max_price: null, formatted_price: 'Quote after requirements review',
        currency: 'INR', contact_number: '+917736361739', description: 'Old desc', is_active: true,
      }],
    })
    .mockResolvedValueOnce({ status: 'updated' })
    .mockResolvedValueOnce({
      services: [{
        id: 11, name: 'Website Development', category: 'IT & Digital Services',
        price_type: 'STARTING_FROM', price_type_display: 'Starting From',
        price_amount: '3499.00', max_price: null, formatted_price: '₹3,499 onwards',
        currency: 'INR', contact_number: '+917736361739', description: 'Starter ₹3,499 | Business ₹6,499 | Premium ₹9,999', is_active: true,
      }],
    });

  render(<ServicesPage />);
  fireEvent.click(await screen.findByRole('button', { name: 'Edit Website Development' }));
  const form = within(screen.getByRole('dialog', { name: 'Edit Service: Website Development' }));
  fireEvent.change(form.getByLabelText('Price Type'), { target: { value: 'STARTING_FROM' } });
  fireEvent.change(form.getByLabelText('Price amount'), { target: { value: '3499' } });
  fireEvent.change(form.getByLabelText('Description'), { target: { value: 'Starter ₹3,499 | Business ₹6,499 | Premium ₹9,999' } });
  fireEvent.click(form.getByRole('button', { name: 'Save Changes' }));

  await waitFor(() => expect(fetchApi).toHaveBeenCalledWith('/api/services/11/', {
    method: 'PATCH',
    body: JSON.stringify({
      name: 'Website Development',
      category: 'IT & Digital Services',
      price_type: 'STARTING_FROM',
      price_amount: '3499',
      max_price: null,
      currency: 'INR',
      contact_number: '+917736361739',
      description: 'Starter ₹3,499 | Business ₹6,499 | Premium ₹9,999',
    }),
  }));
  expect(await screen.findByText('₹3,499 onwards')).toBeInTheDocument();
});
