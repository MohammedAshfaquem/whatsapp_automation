import React from 'react';
import {render,screen,fireEvent,waitFor} from '@testing-library/react';
import {test,expect,vi,beforeEach} from 'vitest';
import {SettingsPage} from '../src/pages/SettingsPage';
import {PlatformTenantsPage} from '../src/pages/PlatformTenantsPage';
import {fetchApi} from '../src/api/client';
const reload=vi.hoisted(()=>vi.fn());
vi.mock('../src/context/AuthContext',()=>({useAuth:()=>({tenant:{meta_setup_required:true,meta_setup_ready:false,whatsapp_number:'+919876543210'},membership:{is_owner:true},reloadBootstrap:reload})}));
vi.mock('../src/api/client',()=>({fetchApi:vi.fn()}));
const api=vi.mocked(fetchApi);
beforeEach(()=>{vi.clearAllMocks();api.mockImplementation(async (url:any)=>url.includes('/verify/')?{status:'ok',provider_status:'VERIFIED',message:'Connected'}:url.includes('/tenants/')?{tenants:[]}:url.includes('/whatsapp/profile/')?{profile:{},meta_info:{},vertical_choices:[]}:url.includes('/whatsapp/')?{configured:false,credentials_present:true,is_enabled:true,expected_number:'+919876543210'}:{} as any);});
test('starts new clients with credentials and refreshes bootstrap only after actual provider verification',async()=>{
 render(<SettingsPage/>);expect(await screen.findByRole('heading',{name:'Meta Cloud API Credentials'})).toBeInTheDocument();
 expect(screen.getByLabelText('Business WhatsApp number *')).toHaveValue('+919876543210');
 fireEvent.click(screen.getByRole('button',{name:'Verify and Unlock'}));await waitFor(()=>expect(reload).toHaveBeenCalledTimes(1));
});
test('client provisioning requires a valid business WhatsApp number', async () => {
 render(<PlatformTenantsPage onNavigate={() => {}} />);
 fireEvent.click(await screen.findByRole('button', { name: /Provision Client Workspace/ }));
 const input = screen.getByLabelText('WhatsApp Number *');
 expect(input).toBeRequired();
 expect(input).toHaveAttribute('pattern', '\\+[1-9][0-9]{7,14}');
 fireEvent.change(screen.getByPlaceholderText('e.g. Apex Dental Clinic'), { target: { value: 'Example' } });
 fireEvent.change(screen.getByPlaceholderText('owner@client.com'), { target: { value: 'owner@example.com' } });
 fireEvent.submit(screen.getByRole('button', { name: 'Create Client' }).closest('form')!);
 expect(screen.getByText(/valid business WhatsApp number/)).toBeInTheDocument();
 expect(api).not.toHaveBeenCalledWith('/api/platform/tenants/', expect.objectContaining({ method: 'POST' }));
});

test('provisioning posts client workspace details with business WhatsApp number and optional Meta config', async () => {
 api.mockImplementation(async (url: any, options: any) =>
  options?.method === 'POST'
   ? {
      status: 'ok',
      tenant: { id: 1, name: 'Example', slug: 'example', owner_username: 'owner' },
      activation_url: 'https://wapp.neorizsolutions.com/activate/tok/',
      message: 'Created',
     }
   : ({ tenants: [] } as any)
 );
 render(<PlatformTenantsPage onNavigate={() => {}} />);
 fireEvent.click(await screen.findByRole('button', { name: 'Provision Client Workspace' }));
 fireEvent.change(screen.getByPlaceholderText('e.g. Apex Dental Clinic'), { target: { value: 'Example' } });
 fireEvent.change(screen.getByLabelText('WhatsApp Number *'), { target: { value: '+919876543210' } });
 fireEvent.change(screen.getByPlaceholderText('owner@client.com'), { target: { value: 'owner@example.com' } });
 fireEvent.click(screen.getByRole('button', { name: 'Create Client' }));
 await waitFor(() =>
  expect(api).toHaveBeenCalledWith(
   '/api/platform/tenants/',
   expect.objectContaining({
    method: 'POST',
    body: expect.stringContaining('"whatsapp_number":"+919876543210"'),
   })
  )
 );
 const payload = JSON.parse(String(api.mock.calls.find(([, options]) => options?.method === 'POST')?.[1]?.body));
 expect(payload).toMatchObject({
  name: 'Example',
  whatsapp_number: '+919876543210',
  contact_email: 'owner@example.com',
  admin_email: 'owner@example.com',
  plan: 'GROWTH',
  admin_mode: 'new',
 });
 expect(payload.meta_config).toBeDefined();
 expect(await screen.findByRole('heading', { name: 'Client Access & Activation' })).toBeInTheDocument();
});
