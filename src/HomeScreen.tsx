import {Fragment,useEffect,useRef,useState} from 'react';
import Icon from './Icon';
import {t} from './i18n';
import './homeScreen.css';

export type AssetSystem = 'input' | 'gameplay' | 'post';
export type HomeSystem = AssetSystem | 'debugger';

type HomeProps = {
  recent: string[];
  disabled: boolean;
  onEnter: (system: HomeSystem) => void;
  onSplit:(systems:HomeSystem[])=>void;
  onSelect: (root?: string) => void;
};

export const systems = [
  {id: 'input', title: '输入系统', icon: 'keyboard-mouse'},
  {id: 'gameplay', title: '玩法相机系统', icon: 'camera-frustum'},
  {id: 'post', title: '后处理系统', icon: 'post-layers'},
  {id: 'debugger', title: '通用调试器', icon: 'debug-wave'},
] as const;

function ModulePicker({onSplit,onClose,disabled}:Pick<HomeProps,'onSplit'|'disabled'>&{onClose:()=>void}){
 const dialog=useRef<HTMLDialogElement>(null);
 const [selected,setSelected]=useState<HomeSystem[]>(()=>{
  try{const saved=JSON.parse(localStorage.getItem('split-modules')||'null');
   if(Array.isArray(saved)){const valid=systems.filter(s=>saved.includes(s.id)).map(s=>s.id);if(valid.length>=2)return valid;}
  }catch{}
  return ['gameplay','debugger'];
 });
 useEffect(()=>{dialog.current?.showModal();},[]);
 function enter(){
  const modules=systems.filter(s=>selected.includes(s.id)).map(s=>s.id);
  localStorage.setItem('split-modules',JSON.stringify(modules));
  onClose();
  onSplit(modules);
 }
 return <dialog className="modal split-picker" ref={dialog} aria-label={t('选择协作模块')} onCancel={e=>{e.preventDefault();if(!disabled)onClose();}}>
  <h2>{t('选择协作模块')}</h2><p>{t('选择 2 至 4 个模块')}</p>
  {systems.map(s=><label key={s.id}><input type="checkbox" disabled={disabled} checked={selected.includes(s.id)}
   onChange={e=>setSelected(e.target.checked?[...selected,s.id]:selected.filter(id=>id!==s.id))}/><Icon name={s.icon}/>{t(s.title)}</label>)}
  <div className="modal-actions"><button disabled={disabled} onClick={onClose}>{t('取消')}</button><button disabled={disabled||selected.length<2} onClick={enter}>{t('进入协作')}</button></div>
 </dialog>;
}
export default function HomeScreen({recent, disabled, onEnter, onSelect,onSplit}: HomeProps) {
  const [choosing,setChoosing]=useState(false);
  const workspace = recent[0];
  return <div className="home-layout">
    <section className="home-workspace" aria-labelledby="home-workspace-heading">
      <div className="home-current">
        <h1 id="home-workspace-heading"><Icon name="folderOpen"/>{t('当前工作区')}</h1>
        <div className={'home-path'+(workspace?'':' home-path-empty')} title={workspace}>
          {workspace ? workspace.split(/([\\/])/).map((part,index)=>
            index%2 ? <Fragment key={index}>{part}<wbr/></Fragment> : part) : t('未选择工作区')}
        </div>
      </div>
      <div className="home-workspace-actions">
        <label className="home-history">
          <span>{t('最近工作区')}</span>
          <select disabled={disabled || !recent.length} value={workspace || ''}
            onChange={event=>onSelect(event.target.value)}>
            {!workspace && <option value="">—</option>}
            {recent.map(root=><option value={root} key={root}>{root}</option>)}
          </select>
        </label>
        <button className="home-browse" disabled={disabled} onClick={()=>onSelect()}>
          <Icon name="folder"/>{t('浏览…')}
        </button>
      </div>
    </section>
    <nav className="home-modules" aria-label={t('编辑系统')}>
      {systems.map(({id, title, icon})=><button key={id} className={'home-module home-'+id}
        disabled={disabled} onClick={()=>onEnter(id)}>
        <span className="home-module-icon"><Icon name={icon}/></span>
        <span className="home-module-title">{t(title)}</span>
        <Icon name="chevron" className="home-arrow" size={20}/>
      </button>)}
    </nav>
    <button className="split-launch" disabled={disabled} onClick={()=>setChoosing(true)}>{t('分屏协作')}</button>
    {choosing&&<ModulePicker onClose={()=>setChoosing(false)} onSplit={onSplit} disabled={disabled}/>}
  </div>;
}
