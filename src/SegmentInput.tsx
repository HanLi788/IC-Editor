import type {ComponentPropsWithRef} from 'react';
import './formattedInput.css';

// Text slots never receive native number steppers or wheel handlers.
export default function SegmentInput({onFocus,...props}:Omit<ComponentPropsWithRef<'input'>,'type'>){
 return <input {...props} type="text" autoComplete="off" spellCheck={false}
  onFocus={event=>{onFocus?.(event);event.currentTarget.select();}}
  onMouseDown={event=>{
   const input=event.currentTarget;
   if(event.button===0&&input!==document.activeElement){event.preventDefault();input.focus();input.select();}
  }}/>;
}
