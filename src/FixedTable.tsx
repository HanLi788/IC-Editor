import type {TableHTMLAttributes,ReactNode} from 'react';

export const tableColumns={
 range:[194,292,200],value:[194,64,276,328,104,160],
 smooth:[194,250,128,160],sensitivity:[194,160,160],
 user:[194,448,128],effect:[180,328,190,216,72],properties:[192,164,224,96,216],
};
type Props=TableHTMLAttributes<HTMLTableElement>&{columns:number[];children:ReactNode};
export default function FixedTable({columns,children,style,...props}:Props){
 const width=columns.reduce((total,column)=>total+column,0);
 return <table {...props} style={{...style,width:'100%',minWidth:(width/12)+'rem',maxWidth:'none'}}><colgroup>{columns.map((column,index)=><col key={index} style={{width:(column/width*100)+'%'}}/>)}</colgroup>{children}</table>;
}
