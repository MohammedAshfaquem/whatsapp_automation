import React from 'react';
import {render,screen,fireEvent,waitFor,act} from '@testing-library/react';
import {test,expect,vi,beforeEach} from 'vitest';
import {VoiceRecorder} from '../src/components/inbox/VoiceRecorder';
import {fetchApi} from '../src/api/client';
vi.mock('../src/api/client',()=>({fetchApi:vi.fn()}));
let stopTrack=vi.fn();
let getMicrophone=vi.fn();
class Recorder {
 static isTypeSupported=()=>true;
 state='inactive';mimeType='audio/webm';ondataavailable:any;onstop:any;onerror:any;
 constructor(_input:any,_options:any){}
 start(){this.state='recording';}
 pause(){this.state='paused';}
 resume(){this.state='recording';}
 stop(){this.state='inactive';this.ondataavailable?.({data:new Blob(['human voice'],{type:this.mimeType})});this.onstop?.();}
}
beforeEach(()=>{
 vi.clearAllMocks();stopTrack=vi.fn();getMicrophone=vi.fn().mockResolvedValue({getTracks:()=>[{stop:stopTrack}]});
 Object.defineProperty(navigator,'mediaDevices',{configurable:true,value:{getUserMedia:getMicrophone}});
 vi.stubGlobal('MediaRecorder',Recorder);
 URL.createObjectURL=vi.fn(()=> 'blob:voice');URL.revokeObjectURL=vi.fn();
 vi.mocked(fetchApi).mockResolvedValue({});
});

test('recording can pause and resume without sending and retains the quoted target',async()=>{
 render(<VoiceRecorder conversationId={7} disabled={false} replyToId={42} onSent={vi.fn()}/>);
 fireEvent.click(screen.getByRole('button',{name:'Record voice'}));
 fireEvent.click(await screen.findByRole('button',{name:'Pause recording'}));
 expect(screen.getByRole('status')).toHaveTextContent('Paused');
 expect(fetchApi).not.toHaveBeenCalled();
 fireEvent.click(screen.getByRole('button',{name:'Resume recording'}));
 expect(screen.getByRole('status')).toHaveTextContent('Recording');
 fireEvent.click(screen.getByRole('button',{name:'Stop recording'}));
 fireEvent.click(screen.getByRole('button',{name:'Send recording'}));
 await waitFor(()=>expect(fetchApi).toHaveBeenCalledTimes(1));
 expect((vi.mocked(fetchApi).mock.calls[0][1]?.body as FormData).get('reply_to_message_id')).toBe('42');
});

test('recording is previewed and sent only after explicit Send recording',async()=>{
 const sent=vi.fn();render(<VoiceRecorder conversationId={7} disabled={false} onSent={sent}/>);
 fireEvent.click(screen.getByRole('button',{name:'Record voice'}));
 fireEvent.click(await screen.findByRole('button',{name:'Stop recording'}));
 expect(screen.getByLabelText('Voice recording preview')).toBeInTheDocument();
 expect(fetchApi).not.toHaveBeenCalled();expect(stopTrack).toHaveBeenCalled();
 fireEvent.click(screen.getByRole('button',{name:'Send recording'}));
 await waitFor(()=>expect(sent).toHaveBeenCalledTimes(1));
 const [url,options]=vi.mocked(fetchApi).mock.calls[0];
 expect(url).toBe('/api/inbox/conversations/7/media/');
 expect((options?.body as FormData).get('voice_recording')).toBe('true');
 expect((options?.body as FormData).get('file')).toBeInstanceOf(File);
});

test('Bot Mode disables the microphone and mode changes discard the recording',async()=>{
 const {rerender}=render(<VoiceRecorder conversationId={7} disabled={false} onSent={vi.fn()}/>);
 fireEvent.click(screen.getByRole('button',{name:'Record voice'}));
 await screen.findByRole('button',{name:'Stop recording'});
 rerender(<VoiceRecorder conversationId={7} disabled={true} onSent={vi.fn()}/>);
 expect(screen.getByRole('button',{name:'Record voice'})).toBeDisabled();
 expect(screen.queryByLabelText('Voice recording preview')).toBeNull();
 expect(stopTrack).toHaveBeenCalled();expect(fetchApi).not.toHaveBeenCalled();
});

test('permission rejection is visible and sends nothing',async()=>{
 getMicrophone.mockRejectedValueOnce(new Error('permission denied'));
 render(<VoiceRecorder conversationId={7} disabled={false} onSent={vi.fn()}/>);
 fireEvent.click(screen.getByRole('button',{name:'Record voice'}));
 expect(await screen.findByRole('alert')).toHaveTextContent('Allow microphone access');
 expect(fetchApi).not.toHaveBeenCalled();
});

test('a temporary composer upload preserves the recorded draft',async()=>{
 const {rerender}=render(<VoiceRecorder conversationId={7} disabled={false} onSent={vi.fn()}/>);
 fireEvent.click(screen.getByRole('button',{name:'Record voice'}));
 fireEvent.click(await screen.findByRole('button',{name:'Stop recording'}));
 rerender(<VoiceRecorder conversationId={7} disabled={false} busy={true} onSent={vi.fn()}/>);
 expect(screen.getByLabelText('Voice recording preview')).toBeInTheDocument();
 expect(screen.getByRole('button',{name:'Send recording'})).toBeDisabled();
 expect(fetchApi).not.toHaveBeenCalled();
});

test('a late microphone permission result cannot start recording in Bot Mode',async()=>{
 let resolve:any;getMicrophone.mockReturnValueOnce(new Promise(r=>{resolve=r;}));
 const {rerender}=render(<VoiceRecorder conversationId={7} disabled={false} onSent={vi.fn()}/>);
 fireEvent.click(screen.getByRole('button',{name:'Record voice'}));
 rerender(<VoiceRecorder conversationId={7} disabled={true} onSent={vi.fn()}/>);
 await act(async()=>{resolve({getTracks:()=>[{stop:stopTrack}]});});
 expect(stopTrack).toHaveBeenCalled();expect(screen.queryByRole('button',{name:'Stop recording'})).toBeNull();
 expect(fetchApi).not.toHaveBeenCalled();
});
