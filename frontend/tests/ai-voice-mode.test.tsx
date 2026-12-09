import React from 'react';
import {render,screen,fireEvent,waitFor} from '@testing-library/react';
import {test,expect,vi} from 'vitest';
import {SettingsPage} from '../src/pages/SettingsPage';
import {fetchApi} from '../src/api/client';
vi.mock('../src/context/AuthContext',()=>({useAuth:()=>({tenant:null,reloadBootstrap:vi.fn()})}));
vi.mock('../src/api/client',()=>({fetchApi:vi.fn()}));

test('Voice Mode defaults off and saves and reloads the tenant audio-only preference',async()=>{
 let enabled=false;
 vi.mocked(fetchApi).mockImplementation(async(path:any,options:any)=>{
  if(path==='/api/settings/whatsapp/'&&options?.method==='POST'){
   enabled=JSON.parse(String(options.body)).voice_mode_enabled;return {status:'saved'};
  }
  if(path==='/api/settings/whatsapp/')return {phone_number_id:'12345',is_enabled:true,voice_mode_enabled:enabled};
  if(path==='/api/settings/workspace/')return {name:'Client',timezone:'Asia/Kolkata'};
  if(String(path).includes('/media/'))return {configured:true,url:''};
  return {profile:{},meta_info:{},vertical_choices:[]};
 });
 render(<SettingsPage/>);
 fireEvent.click(await screen.findByRole('button',{name:'Meta API & Connection'}));
 const toggle=screen.getByRole('checkbox',{name:/AI Voice Mode/});
 expect(toggle).not.toBeChecked();
 fireEvent.click(toggle);
 fireEvent.click(screen.getByRole('button',{name:'Save Meta Credentials'}));
 await waitFor(()=>expect(enabled).toBe(true));
 await waitFor(()=>expect(screen.getByRole('checkbox',{name:/AI Voice Mode/})).toBeChecked());
 expect(screen.getByText(/Failed audio waits for retry/)).toBeInTheDocument();
});
