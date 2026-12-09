import React,{useEffect,useRef,useState} from 'react';

export function AudioMessage({src,name='Voice message'}:{src:string;name?:string}){
 const audio=useRef<HTMLAudioElement>(null);const root=useRef<HTMLDivElement>(null);
 const [playing,setPlaying]=useState(false);const [duration,setDuration]=useState(0);const [time,setTime]=useState(0);
 const [rate,setRate]=useState(1);const [bars,setBars]=useState<number[]>([]);const [error,setError]=useState('');
 useEffect(()=>{
  let stopped=false;const abort=new AbortController();let started=false;
  const decode=async()=>{
   if(started)return;started=true;
   const AudioContextClass=window.AudioContext;
   if(!AudioContextClass)return;
   let context:AudioContext|undefined;
   try{
    const response=await fetch(src,{credentials:'same-origin',signal:abort.signal});
    if(!response.ok||Number(response.headers.get('content-length')||0)>16*1024*1024)return;
    const bytes=await response.arrayBuffer();if(bytes.byteLength>16*1024*1024||stopped)return;
    context=new AudioContextClass();const buffer=await context.decodeAudioData(bytes);
    const data=buffer.getChannelData(0);const values=Array.from({length:42},(_,i)=>{
     const begin=Math.floor(i*data.length/42),end=Math.floor((i+1)*data.length/42);let sum=0,count=0;
     for(let j=begin;j<end;j+=Math.max(1,Math.floor((end-begin)/1000))){sum+=data[j]*data[j];count++;}
     return Math.sqrt(sum/Math.max(1,count));
    });
    const max=Math.max(...values,.001);if(!stopped)setBars(values.map(v=>Math.max(3,Math.round(v/max*28))));
   }catch{/* Playback remains available when waveform decoding is unsupported. */}
   finally{if(context)void context.close();}
  };
  const observer=typeof IntersectionObserver!=='undefined'?new IntersectionObserver(entries=>{if(entries.some(e=>e.isIntersecting)){void decode();observer?.disconnect();}}):null;
  if(observer&&root.current)observer.observe(root.current);
  return()=>{stopped=true;abort.abort();observer?.disconnect();};
 },[src]);
 const format=(value:number)=>`${Math.floor(value/60)}:${String(Math.floor(value%60)).padStart(2,'0')}`;
 return <div className="wa-audio" ref={root}>
  <audio ref={audio} src={src} preload="metadata" aria-label={name}
   onLoadedMetadata={()=>{const n=audio.current?.duration||0;if(Number.isFinite(n))setDuration(n);}}
   onTimeUpdate={()=>setTime(audio.current?.currentTime||0)} onPlay={()=>setPlaying(true)} onPause={()=>setPlaying(false)} onEnded={()=>setPlaying(false)}/>
  <button type="button" className="wa-audio-play" aria-label={playing?'Pause voice message':'Play voice message'} onClick={async()=>{
   if(!audio.current)return;setError('');try{if(playing)audio.current.pause();else await audio.current.play();}catch{setError('Audio unavailable. Try downloading the attachment.');}
  }}>{playing?'Ⅱ':'▶'}</button>
  <div className="wa-audio-track"><div className="wa-wave" aria-hidden="true">{(bars.length?bars:Array(42).fill(4)).map((height,i)=><i key={i} style={{height,opacity:duration&&i/42<=time/duration?1:.4}}/>)}</div>
   <input aria-label="Seek voice message" type="range" min="0" max={duration||1} step="0.1" value={Math.min(time,duration||1)} onChange={e=>{if(audio.current){audio.current.currentTime=Number(e.target.value);setTime(Number(e.target.value));}}}/>
   <small>{format(playing?time:duration)}</small></div>
  <button type="button" className="wa-audio-rate" aria-label="Voice playback speed" onClick={()=>{const next=rate===1?1.5:rate===1.5?2:1;setRate(next);if(audio.current)audio.current.playbackRate=next;}}>{rate}×</button>
  {error&&<small role="alert">{error}</small>}
 </div>;
}
