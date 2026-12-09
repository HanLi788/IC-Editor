import {Fragment} from 'react';
import Icon from './Icon';
import {t} from './i18n';
import './homeScreen.css';

export type AssetSystem = 'input' | 'gameplay' | 'post';
export type HomeSystem = AssetSystem | 'debugger';

type HomeProps = {
  recent: string[];
  disabled: boolean;
  onEnter: (system: HomeSystem) => void;
  onSelect: (root?: string) => void;
};

const systems = [
  {id: 'input', title: '输入系统', icon: 'keyboard-mouse'},
  {id: 'gameplay', title: '玩法相机系统', icon: 'camera-frustum'},
  {id: 'post', title: '后处理系统', icon: 'post-layers'},
  {id: 'debugger', title: '通用调试器', icon: 'debug-wave'},
] as const;

export default function HomeScreen({recent, disabled, onEnter, onSelect}: HomeProps) {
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
  </div>;
}
