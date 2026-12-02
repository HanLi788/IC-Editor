import Icon from './Icon';
import {t} from './i18n';
import './homeScreen.css';

type HomeProps = {
  recent: string[];
  disabled: boolean;
  gameState: 'ready' | 'starting' | 'running';
  onEnter: (module: 'camera' | 'input') => void;
  onSelect: (root?: string) => void;
  onLaunch: () => void;
};

const modules = [
  {id: 'camera', title: '相机编辑器', action: '进入相机编辑'},
  {id: 'input', title: '输入编辑器', action: '进入输入编辑'},
] as const;

export default function HomeScreen({recent, disabled, gameState, onEnter, onSelect, onLaunch}: HomeProps) {
  const workspace = recent[0];
  const shortPath = workspace?.split(/[\\/]/).filter(Boolean).slice(-2).join(' / ');
  return <div className="home-layout">
    <h1>{t('工作台')}</h1>
    <div className="home-modules">
      {modules.map(({id, title, action}) => <button key={id} className={'home-module home-'+id}
        disabled={disabled} aria-label={t(action)} onClick={()=>onEnter(id)}>
        <span className="home-art" aria-hidden="true"/>
        <span className="home-module-footer">
          <span className="home-module-name"><Icon name={id}/>{t(title)}</span>
          <span className="home-action">{t(action)} <span aria-hidden="true">→</span></span>
        </span>
      </button>)}
    </div>
    <div className="home-utilities">
      <section className="home-workspace">
        <h2>{t('当前工作区')}</h2>
        <div className="home-workspace-row">
          <Icon name="folder"/>
          <span className="home-selected" title={workspace}>{shortPath || t('未选择工作区')}</span>
          <label className="home-history" title={t('最近工作区')}>
            <Icon name="down"/>
            <select aria-label={t('最近工作区')} disabled={disabled || !recent.length} value={workspace||''}
              onChange={e=>onSelect(e.target.value)}>
              {recent.map(root=><option value={root} key={root}>{root}</option>)}
            </select>
          </label>
          <button className="home-browse" disabled={disabled} onClick={()=>onSelect()}>{t('浏览…')}</button>
        </div>
        {workspace && <div className="home-path" title={workspace}>{workspace}</div>}
      </section>
      <section className="home-game">
        <h2>VoxeLibre</h2>
        <button disabled={gameState!=='ready'} onClick={onLaunch}>
          {t(gameState==='running'?'VoxeLibre 运行中':gameState==='starting'?'正在启动 VoxeLibre…':'启动游戏')}
          {gameState==='ready' && <span aria-hidden="true">↗</span>}
        </button>
      </section>
    </div>
  </div>;
}
