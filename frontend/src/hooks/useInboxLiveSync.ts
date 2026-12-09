import {useEffect,useRef,useState} from 'react';
import {useVisibleAutoSync} from './useVisibleAutoSync';

/** SSE invalidations with single-flight refresh and a polling fallback. */
export function useInboxLiveSync(sync:()=>Promise<unknown>,workspaceId?:number){
 const [connected,setConnected]=useState(false);
 const polling=useVisibleAutoSync(sync,connected?45000:2500);
 const refresh=useRef(polling.refresh);refresh.current=polling.refresh;
 useEffect(()=>{
  setConnected(false);
  if(typeof EventSource==='undefined')return;
  const stream=new EventSource('/api/inbox/events/');let timer:ReturnType<typeof setTimeout>|undefined;
  const update=()=>{if(timer)clearTimeout(timer);timer=setTimeout(()=>{void refresh.current();},150);};
  stream.addEventListener('ready',()=>{setConnected(true);update();});
  stream.addEventListener('inbox.changed',update);
  stream.onerror=()=>setConnected(false);
  return()=>{if(timer)clearTimeout(timer);stream.close();};
 },[workspaceId]);
 return {...polling,connected};
}
