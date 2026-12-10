import {useEffect,useRef} from 'react';
import {t} from './i18n';
import Icon from './Icon';
import './workspaceLoading.css';

export default function WorkspaceLoading({label='正在加载工作区…'}:{label?:string}){
 const panel=useRef<HTMLDivElement>(null);
 useEffect(()=>{const previous=document.activeElement as HTMLElement|null;panel.current?.focus();return()=>{if(previous?.isConnected)previous.focus();};},[]);
 return <div className="workspace-loading" ref={panel} tabIndex={-1} role="status" aria-live="polite" aria-busy="true" aria-label={t(label)} onKeyDown={event=>{if(event.key==='Tab')event.preventDefault();}}>
  <div className="workspace-loading-panel">
   <div className="workspace-loading-title"><Icon name="camera" size={24}/><h1>{t(label)}</h1></div>
   <div className="workspace-loading-progress" role="progressbar" aria-label={t('加载进度')}><span/></div>
  </div>
 </div>;
}
