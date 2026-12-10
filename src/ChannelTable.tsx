import type {CSSProperties,ReactNode} from 'react';
import FixedTable from './FixedTable';
import {t} from './i18n';

const enableWidth=48,channelWidth=174;
const parameterColumns={
 range:[292,200],value:[64,276,328,104,160],smooth:[250,128,160],
 sensitivity:[160,160],user:[448,128],
};

export default function ChannelTable({kind,className='',headings,children}:{
 kind:keyof typeof parameterColumns;className?:string;headings:ReactNode;children:ReactNode;
}){
 return <FixedTable className={'range-table channel-switch-table '+className} stretchLastColumn
  columns={[enableWidth,channelWidth,...parameterColumns[kind]]} style={{'--channel-enable-width':(enableWidth/12)+'rem'} as CSSProperties}>
  <thead><tr><th scope="col">{t('启用')}</th><th scope="col">{t('通道')}</th>{headings}</tr></thead>
  <tbody>{children}</tbody>
 </FixedTable>;
}

export function ChannelEnabledCell({name,enabled,onField}:{
 name:string;enabled:boolean;onField:(parts:string[],value:boolean,previous:boolean)=>void;
}){
 return <td><input type="checkbox" aria-label={name+'.bEnabled'} checked={enabled===true}
  onChange={event=>onField(['Channels',name,'bEnabled'],event.target.checked,enabled)}/></td>;
}
