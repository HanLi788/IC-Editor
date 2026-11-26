import {t} from './i18n';
export default function MountTable({title,columns=['资产'],children,actions,kind}:any){
 const widths=columns.map((column:string)=>column===''?24:column==='顺序'?40:column==='资产'?344:96);
 return <section className="mount-table-section" style={{width:'100%',minWidth:widths.reduce((a:number,b:number)=>a+b,0)}} data-mount-kind={kind}>
  <div className="mount-table-heading"><h3>{t(title)}</h3>{actions}</div>
  <table className="mount-table" aria-label={t(title)} style={{width:'100%'}}>
   <colgroup>{columns.map((column:string,index:number)=><col key={column} style={index===columns.length-1?undefined:{width:widths[index]}}/>)}</colgroup>
   <thead><tr>{columns.map((column:string)=><th key={column} scope="col" aria-label={column?undefined:t('排序')}>{column&&t(column)}</th>)}</tr></thead><tbody>{children}</tbody>
  </table>
 </section>;
}
