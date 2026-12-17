import {useSyncExternalStore} from 'react';

const listeners=new Set<()=>void>();
// Graphite is the base CSS palette. The main process selects the startup theme.
const readTheme=()=>document.documentElement.dataset.editorTheme||'graphite';
const subscribe=(listener:()=>void)=>{
 listeners.add(listener);
 return ()=>{listeners.delete(listener);};
};

export function applyTheme(id:string){
 if(id===readTheme())return;
 if(id==='graphite')delete document.documentElement.dataset.editorTheme;
 else document.documentElement.dataset.editorTheme=id;
 listeners.forEach(listener=>listener());
}

export function useEditorTheme(){return useSyncExternalStore(subscribe,readTheme);}
