async function flushFields(selector:string,event:string,path?:string){
  const jobs:Promise<unknown>[]=[];
  document.querySelectorAll<HTMLElement>(selector).forEach(el=>{
    if(el.closest('dialog[data-shelf-draft]:not([open])'))return;
    if(path&&(el.closest('[role="tabpanel"]')?.getAttribute('aria-label')||el.closest('[data-numeric-document]')?.getAttribute('data-numeric-document'))!==path)return;
    el.dispatchEvent(new CustomEvent(event,{detail:jobs}));
  });
  await Promise.all(jobs);
}

export function flushWheelEdits(path?:string){return flushFields('[data-wheel-edit]','commit-wheel',path);}
// Save and navigation also include any text still being typed.
export async function flushRangeEdits(path?:string){
 await flushWheelEdits(path);
 await flushFields('[data-range-interval]','commit-range',path);
}
