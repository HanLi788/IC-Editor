const ranges={western:'U+0000-2E7F,U+A000-F8FF,U+FB00-FE0F,U+FE70-FEFF,U+FFF0-1FFFF',chinese:'U+2E80-9FFF,U+F900-FAFF,U+FE10-FE6F,U+FF00-FFEF,U+20000-323AF'};
// A regular face tagged as italic prevents synthesis for that character range.
// Separate families let each character range independently opt into synthesis.
export function applyFonts(fonts:any){
 if(!fonts)return;
 document.documentElement.style.fontSize=String(fonts.size??12)+'px';
 let style=document.getElementById('editor-font-faces') as HTMLStyleElement;
 if(!style){style=document.createElement('style');style.id='editor-font-faces';document.head.append(style);}
 style.textContent=Object.entries(ranges).map(([key,range])=>{
  const option=fonts[key];if(!option)return '';
  const name=JSON.stringify(String(option.family)),family=key==='western'?'EditorWestern':'EditorChinese';
  if(key==='western'&&option.family==='Cambria'&&option.italic){
   return `@font-face{font-family:${family};src:local("Cambria Italic"),local("Cambria-Italic");font-style:italic;unicode-range:${range};font-display:swap;}\n@font-face{font-family:${family};src:local("Cambria Bold Italic"),local("Cambria-BoldItalic");font-weight:700;font-style:italic;unicode-range:${range};font-display:swap;}`;
  }
  return `@font-face{font-family:${family};src:local(${name});font-style:${option.italic?'normal':'italic'};unicode-range:${range};font-display:swap;}`;
 }).join('\n');
 document.documentElement.classList.add('editor-fonts');
 requestAnimationFrame(()=>document.fonts.ready.then(()=>window.dispatchEvent(new Event('editor-fonts-changed'))));
}
