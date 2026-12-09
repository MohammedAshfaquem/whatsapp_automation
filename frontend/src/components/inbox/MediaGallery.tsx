import React,{useEffect,useRef,useState} from 'react';
import {fetchApi} from '../../api/client';
import {AudioMessage} from './AudioMessage';
interface Item{id:number;text:string;media_type:string;media_name:string;media_url:string;timestamp:string}
export function MediaGallery({conversationId,onClose,onJump}:{conversationId:number;onClose:()=>void;onJump:(id:number)=>void}){
 const [kind,setKind]=useState('all');const [items,setItems]=useState<Item[]>([]);const [before,setBefore]=useState<number|null>(null);
 const [busy,setBusy]=useState(false);const [error,setError]=useState('');const request=useRef(0);
 const load=async(older?:number)=>{
  const token=++request.current;setBusy(true);setError('');
  try{
   const data=await fetchApi<{results:Item[];next_before:number|null}>(`/api/inbox/conversations/${conversationId}/gallery/?kind=${kind}${older?`&before=${older}`:''}`);
   if(token!==request.current)return;
   setItems(prev=>older?[...prev,...data.results]:data.results);setBefore(data.next_before);
  }catch{if(token===request.current)setError('Could not load this gallery. Please try again.');}
  finally{if(token===request.current)setBusy(false);}
 };
 useEffect(()=>{setItems([]);void load();return()=>{request.current++;};},[conversationId,kind]);
 return <aside className="wa-gallery" aria-label="Chat media gallery"><header><h3>Shared media</h3><button type="button" aria-label="Close media gallery" onClick={onClose}>✕</button></header>
  <nav aria-label="Gallery filters">{[['all','All'],['image','Photos'],['video','Videos'],['audio','Audio'],['document','Docs'],['sticker','Stickers'],['starred','Starred']].map(([value,label])=><button type="button" key={value} className={kind===value?'active':''} onClick={()=>setKind(value)}>{label}</button>)}</nav>
  <div className="wa-gallery-items">{items.map(item=><article key={item.id}>
   {item.media_type==='image'||item.media_type==='sticker'?<a href={item.media_url} target="_blank" rel="noreferrer"><img loading="lazy" src={item.media_url} alt={item.media_name||'Shared image'}/></a>:
    item.media_type==='video'?<video controls preload="metadata" src={item.media_url}/>:
    item.media_type==='audio'?<AudioMessage src={item.media_url}/>:
    item.media_url?<a href={item.media_url} target="_blank" rel="noreferrer">📄 {item.media_name}</a>:<p>{item.text}</p>}
   <footer><time>{new Date(item.timestamp).toLocaleDateString()}</time><button type="button" onClick={()=>onJump(item.id)}>View in chat</button></footer>
  </article>)}{!busy&&!items.length&&<p className="wa-empty-small">No {kind==='starred'?'starred messages':'shared files'} here yet.</p>}
  {error&&<p role="alert">{error}<button type="button" onClick={()=>load()}>Retry</button></p>}
  {busy&&<p role="status">Loading…</p>}{before&&!busy&&<button type="button" className="btn btn-secondary" onClick={()=>load(before)}>Load older files</button>}</div>
 </aside>;
}
