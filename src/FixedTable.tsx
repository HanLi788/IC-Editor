import type {TableHTMLAttributes,ReactNode} from 'react';

export const tableColumns={
 range:[194,272,200],value:[194,64,244,328,104,160],
 smooth:[194,244,112,160],sensitivity:[194,160,160],
 user:[194,448,112],effect:[180,328,190,216,72],properties:[180,240,96,216],
 post:[200,260,112,64],numericPost:[200,216,188,64],
};
type Props=TableHTMLAttributes<HTMLTableElement>&{columns:number[];children:ReactNode};
export default function FixedTable({columns,children,style,...props}:Props){
 const width=columns.reduce((total,column)=>total+column,0);
 return <table {...props} style={{...style,width:'100%',minWidth:width,maxWidth:'none'}}><colgroup>{columns.map((column,index)=><col key={index} style={{width:(column/width*100)+'%'}}/>)}</colgroup>{children}</table>;
}
