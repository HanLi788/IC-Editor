import type {TableHTMLAttributes,ReactNode} from 'react';

export const tableColumns={
 effect:[72,180,328,190,216],properties:[192,164,224,96,216],
};
type Props=TableHTMLAttributes<HTMLTableElement>&{columns:number[];children:ReactNode;stretchLastColumn?:boolean};
export default function FixedTable({columns,children,style,stretchLastColumn=false,...props}:Props){
 const width=columns.reduce((total,column)=>total+column,0);
 return <table {...props} style={{...style,width:'100%',minWidth:(width/12)+'rem',maxWidth:'none'}}><colgroup>{columns.map((column,index)=>
  <col key={index} style={{width:stretchLastColumn&&index===columns.length-1?'auto':(column/12)+'rem'}}/>)}</colgroup>{children}</table>;
}
