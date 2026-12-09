import React,{useEffect,useRef,useState} from 'react';
import {fetchApi} from '../../api/client';

export function VoiceRecorder({conversationId,disabled,busy=false,onSent,replyToId}:{conversationId:number;disabled:boolean;busy?:boolean;onSent:()=>void;replyToId?:number}) {
 const [recording,setRecording]=useState(false);
 const [paused,setPaused]=useState(false);
 const [seconds,setSeconds]=useState(0);
 const [preview,setPreview]=useState('');
 const [error,setError]=useState('');
 const [sending,setSending]=useState(false);
 const recorder=useRef<MediaRecorder|null>(null);
 const stream=useRef<MediaStream|null>(null);
 const timer=useRef<ReturnType<typeof setInterval>|null>(null);
 const generation=useRef(0);
 const clip=useRef<Blob|null>(null);
 const previewRef=useRef('');
 const sendAttempted=useRef(false);
 const disabledRef=useRef(disabled);disabledRef.current=disabled;
 const releaseMic=()=>{if(timer.current){clearInterval(timer.current);timer.current=null;}stream.current?.getTracks().forEach(t=>t.stop());stream.current=null;};
 const discard=()=>{
  generation.current++;
  if(recorder.current&&recorder.current.state!=='inactive')recorder.current.stop();
  releaseMic();clip.current=null;sendAttempted.current=false;
  if(previewRef.current)URL.revokeObjectURL(previewRef.current);
  previewRef.current='';setPreview('');setRecording(false);setPaused(false);setSeconds(0);
 };
 useEffect(()=>()=>{generation.current++;if(recorder.current&&recorder.current.state!=='inactive')recorder.current.stop();releaseMic();if(previewRef.current)URL.revokeObjectURL(previewRef.current);},[]);
 useEffect(()=>{if(disabled)discard();},[disabled]);
 const start=async()=>{
  if(disabled||sending||busy)return;
  discard();setError('');
  const current=++generation.current;
  try{
   if(!navigator.mediaDevices?.getUserMedia||typeof MediaRecorder==='undefined')throw new Error('unsupported');
   const input=await navigator.mediaDevices.getUserMedia({audio:true});
   if(current!==generation.current||disabledRef.current){input.getTracks().forEach(t=>t.stop());return;}
   stream.current=input;
   const mime=['audio/webm;codecs=opus','audio/mp4','audio/ogg;codecs=opus'].find(m=>MediaRecorder.isTypeSupported(m));
   if(!mime)throw new Error('unsupported');
   const recordingDevice=new MediaRecorder(input,{mimeType:mime});recorder.current=recordingDevice;
   const chunks:BlobPart[]=[];
   recordingDevice.ondataavailable=e=>{if(e.data.size)chunks.push(e.data);};
   recordingDevice.onstop=()=>{
    if(current!==generation.current)return;
    releaseMic();
    if(disabledRef.current)return;
    setRecording(false);
    const blob=new Blob(chunks,{type:recordingDevice.mimeType||mime});
    if(!blob.size){setError('No audio captured. Please record again.');return;}
    clip.current=blob;previewRef.current=URL.createObjectURL(blob);setPreview(previewRef.current);
   };
   recordingDevice.onerror=()=>{if(current===generation.current){discard();setError('Recording stopped unexpectedly. Please record again.');}};
   recordingDevice.start();setRecording(true);setSeconds(0);
   let elapsed=0;
   timer.current=setInterval(()=>{if(recordingDevice.state!=='recording')return;elapsed++;setSeconds(elapsed);if(elapsed>=120)recordingDevice.stop();},1000);
  }catch{if(current===generation.current){releaseMic();setError('Microphone unavailable. Allow microphone access in your browser, or attach an audio file.');}}
 };
 const send=async()=>{
  if(disabledRef.current||busy||!clip.current||sendAttempted.current)return;
  sendAttempted.current=true;setSending(true);setError('');
  try{
   const data=new FormData();
   const mime=clip.current.type.split(';')[0];
   data.append('file',clip.current,`voice-recording.${mime==='audio/mp4'?'m4a':mime==='audio/ogg'?'ogg':'webm'}`);
   data.append('voice_recording','true');
   if(replyToId)data.append('reply_to_message_id',String(replyToId));
   await fetchApi(`/api/inbox/conversations/${conversationId}/media/`,{method:'POST',body:data});
   discard();onSent();
  }catch{setError('Could not confirm sending. Check the inbox and Delivery Activity before recording or sending again.');}
  finally{setSending(false);}
 };
 return <div style={{display:'flex',gap:'0.5rem',alignItems:'center',flexWrap:'wrap'}}>
  {!recording&&!preview&&<button type="button" className="btn btn-secondary" disabled={disabled||sending||busy} onClick={start}>Record voice</button>}
  {recording&&<><span role="status">{paused?'Paused':'Recording'} {seconds}s / 120s</span><button type="button" className="btn btn-secondary" onClick={()=>{if(paused)recorder.current?.resume();else recorder.current?.pause();setPaused(!paused);}}>{paused?'Resume recording':'Pause recording'}</button><button type="button" className="btn btn-secondary" onClick={()=>recorder.current?.stop()}>Stop recording</button></>}
  {preview&&<><audio aria-label="Voice recording preview" controls src={preview} style={{maxWidth:'15rem'}}/><button type="button" className="btn btn-primary" disabled={disabled||busy||sending||sendAttempted.current} onClick={send}>{sending?'Sending recording…':'Send recording'}</button></>}
  {(recording||preview)&&<button type="button" className="btn btn-secondary" disabled={sending} onClick={discard}>Cancel recording</button>}
  {error&&<small role="alert">{error}</small>}
 </div>;
}
