import {createContext,useContext,useEffect,useRef} from 'react';

type Path = (string|number)[];
export const DraftPreview = createContext<((parts:Path,value:unknown)=>void)|null>(null);

export function useFieldPreview(parts?:Path){
 const send=useContext(DraftPreview),clear=useRef<null|(()=>void)>(null);
 const key=JSON.stringify(parts);
 useEffect(()=>()=>{clear.current?.();clear.current=null;},[key]);
 return (value:unknown)=>{
  if(value===null){clear.current?.();clear.current=null;}
  else if(send&&parts){send(parts,value);clear.current=()=>send(parts,null);}
 };
}
