const {execFile}=require('node:child_process');
const chineseNames={
 'Microsoft YaHei UI':'微软雅黑（界面）','Microsoft YaHei':'微软雅黑',DengXian:'等线',
 SimSun:'宋体',NSimSun:'新宋体',STZhongsong:'华文中宋',SimHei:'黑体',KaiTi:'楷体',FangSong:'仿宋',
 'Microsoft JhengHei':'微软正黑体','Microsoft JhengHei UI':'微软正黑体（界面）',
};
const families={
 chinese:Object.keys(chineseNames),
 western:['Segoe UI','Arial','Tahoma','Verdana','Calibri','Cambria','Consolas','Courier New','Times New Roman','Georgia'],
};
const sizes=[10,11,12,13,14,16,18,20,24];
const defaults=()=>({size:12,chinese:{family:families.chinese[0],italic:false},western:{family:'Cambria',italic:true}});
async function installedFonts(){
 const script="[Console]::OutputEncoding=[Text.UTF8Encoding]::new($false);Add-Type -AssemblyName System.Drawing;$collection=[Drawing.Text.InstalledFontCollection]::new();try{ConvertTo-Json -Compress -InputObject @($collection.Families | ForEach-Object {$_.GetName(1033)})}finally{$collection.Dispose()}";
 return new Promise(resolve=>execFile('powershell.exe',['-NoProfile','-NonInteractive','-Command',script],{windowsHide:true,encoding:'utf8',timeout:15000},(error,stdout)=>{try{if(error)throw error;resolve(JSON.parse(stdout.trim()));}catch{resolve([families.chinese[0],families.western[0]]);}}));
}
function normalizeFonts(value,installed){
 const result=defaults();
 if(sizes.includes(value?.size))result.size=value.size;
 for(const key of Object.keys(families)){
  if(!installed.includes(result[key].family)){
   result[key].family=families[key].find(family=>installed.includes(family))||families[key][0];
  }
  const next=value?.[key];if(!next)continue;
  if(families[key].includes(next.family)&&installed.includes(next.family))result[key].family=next.family;
  if(typeof next.italic==='boolean')result[key].italic=next.italic;
 }
 return result;
}
function patchFonts(current,patch,installed){
 if(!patch||typeof patch!=='object'||Array.isArray(patch))throw Error('字体设置无效');
 const next=normalizeFonts(current,installed);
 for(const [key,value]of Object.entries(patch)){
  if(key==='size'){
   if(!sizes.includes(value))throw Error('字号无效');
   next.size=value;continue;
  }
  if(!Object.hasOwn(families,key)||!value||typeof value!=='object'||Array.isArray(value)||Object.keys(value).some(k=>!['family','italic'].includes(k)))throw Error('字体设置无效');
  if(value.family!==undefined){if(!families[key].includes(value.family)||!installed.includes(value.family))throw Error('字体未安装');next[key].family=value.family;}
  if(value.italic!==undefined){if(typeof value.italic!=='boolean')throw Error('斜体设置必须为布尔值');next[key].italic=value.italic;}
 }
 return next;
}
module.exports={sizes,families,chineseNames,defaults,installedFonts,normalizeFonts,patchFonts};
