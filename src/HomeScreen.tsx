import Icon from './Icon';
import {t} from './i18n';
import './homeScreen.css';

type HomeProps = {
  recent: string[];
  disabled: boolean;
  onEnter: (module: 'camera' | 'input') => void;
  onSelect: (root?: string) => void;
};

const modules = [
  {id: 'camera', title: '相机编辑器', action: '进入相机编辑'},
  {id: 'input', title: '输入编辑器', action: '进入输入编辑'},
] as const;

export default function HomeScreen({recent, disabled, onEnter, onSelect}: HomeProps) {
  const workspace = recent[0];
  return <div className="home-layout">
    <h1>{t('工作台')}</h1>
    <section className="home-workspace" aria-label={t('当前工作区')}>
      <div className="home-current">
        <span>{t('当前工作区')}</span>
        <span className="home-path" title={workspace}>{workspace || t('未选择工作区')}</span>
      </div>
      <label className="home-history">
        <span>{t('最近工作区')}</span>
        <select disabled={disabled || !recent.length} value={workspace || ''}
          aria-label={t('最近工作区')} onChange={e=>onSelect(e.target.value)}>
          {!workspace && <option value="">—</option>}
          {recent.map(root=><option value={root} key={root}>{root}</option>)}
        </select>
      </label>
      <button className="home-browse" disabled={disabled} onClick={()=>onSelect()}>{t('浏览…')}</button>
    </section>
    <div className="home-modules">
      {modules.map(({id, title, action}) => <button key={id} className={'home-module home-'+id}
        disabled={disabled} aria-label={t(action)} onClick={()=>onEnter(id)}>
        <span className="home-art" aria-hidden="true"/>
        <span className="home-module-footer">
          <Icon name={id}/>
          <span>{t(title)}</span>
          <span className="home-arrow" aria-hidden="true">→</span>
        </span>
      </button>)}
    </div>
  </div>;
}
