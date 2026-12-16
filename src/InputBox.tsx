import {useRef,useState,type InputHTMLAttributes} from 'react';
import {t} from './i18n';

type Props=Omit<InputHTMLAttributes<HTMLInputElement>,'type'|'onCancel'> & {
 onCancel?: (original:string)=>void;
};

// 普通字段在浏览状态允许选取、复制。双击或键盘 Enter / F2 才开始修改。
export default function InputBox({onCancel,onKeyDown,onBlur,className='',title,readOnly,...props}:Props){
 const [editing,setEditing]=useState(false);
 const original=useRef('');
 function start(input:HTMLInputElement){
  if(readOnly||editing)return;
  original.current=input.value;
  setEditing(true);
  input.select();
 }
 return <input {...props} type="text" className={'plain-input '+className} readOnly={readOnly||!editing}
  title={title??(editing||readOnly?undefined:t('双击编辑'))}
  onDoubleClick={event=>start(event.currentTarget)}
  onBlur={event=>{setEditing(false);onBlur?.(event);}}
  onKeyDown={event=>{
   if(event.nativeEvent.isComposing)return;
   if(!editing&&!readOnly&&(event.key==='Enter'||event.key==='F2')){
    event.preventDefault();event.stopPropagation();start(event.currentTarget);return;
   }
   if(editing&&event.key==='Escape'&&onCancel){
    event.preventDefault();event.stopPropagation();setEditing(false);onCancel(original.current);return;
   }
   onKeyDown?.(event);
   if(editing&&event.key==='Enter'&&!event.defaultPrevented){
    event.preventDefault();event.stopPropagation();event.currentTarget.blur();
   }
  }}/>;
}
