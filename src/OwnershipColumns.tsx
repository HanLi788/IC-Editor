import type {ReactNode} from 'react';
import {t} from './i18n';

export function PrimaryColumn({toggle,children}:{toggle:ReactNode;children:ReactNode}){
 return <div className="detail-categories" role="group" aria-label={t('一级归属')}>
  <h3>{toggle}{t('一级归属')}</h3>
  <div className="detail-lane-list ownership-category-list">{children}</div>
 </div>;
}

export function Lane({label,meaning,action,children}:{label:string;meaning:string;action?:ReactNode;children:ReactNode}){
 return <section className="detail-lane" aria-label={t(label)}><header title={t(meaning)}><b>{t(label)}</b>{action}</header>
  <div className="detail-lane-list">{children}</div></section>;
}
