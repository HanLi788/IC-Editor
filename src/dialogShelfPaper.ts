type Point=readonly [number,number];
type Facet=readonly [readonly Point[],number,number];

const ballOutline:readonly Point[]=[[-25,-4],[-22,-14],[-14,-21],[-7,-19],[2,-27],[11,-21],[19,-18],[22,-10],[27,-4],[22,4],[24,12],[15,15],[9,23],[1,22],[-7,25],[-15,17],[-21,17],[-22,8]];
const ballFacets:readonly Facet[]=[
 [[[-24,-5],[-13,-20],[-7,-19],[-9,-7]],40,79],
 [[[-7,-19],[2,-27],[11,-21],[6,-9],[-9,-7]],100,66],
 [[[6,-9],[11,-21],[22,-10],[16,-4]],36,70],
 [[[-24,-5],[-9,-7],[-12,3],[-23,8]],78,29],
 [[[-9,-7],[6,-9],[4,2],[-12,3]],94,61],
 [[[6,-9],[16,-4],[4,2]],17,58],
 [[[16,-4],[27,-4],[20,8],[9,10],[4,2]],84,40],
 [[[-23,8],[-12,3],[-7,13],[-15,17],[-21,17]],37,68],
 [[[-12,3],[4,2],[9,10],[-7,13]],82,94],
 [[[9,10],[20,8],[24,12],[9,23],[2,18]],42,13],
 [[[-7,13],[9,10],[2,18],[1,22],[-7,25],[-15,17]],66,36],
];

const sheetFacets:readonly (readonly [readonly Point[],boolean,number])[]=[
 [[[0,.05],[.39,0],[.28,.30],[.04,.41]],true,.32],
 [[[.39,0],[.63,0],[.54,.27],[.28,.30]],false,.43],
 [[[.65,0],[1,0],[.86,.29],[.54,.27]],true,.26],
 [[[.54,.27],[.86,.29],[.72,.53],[.48,.43]],false,.36],
 [[[.86,.29],[1,.14],[1,.73],[.72,.53]],true,.28],
 [[[0,.39],[.28,.30],[.48,.43],[.16,.72],[0,.67]],false,.42],
 [[[.16,.72],[.48,.43],[.72,.53],[.65,.72],[.34,.91]],true,.33],
 [[[.72,.53],[1,.73],[1,1],[.65,.72]],false,.46],
 [[[0,.67],[.16,.72],[.34,.91],[.55,1],[0,1]],true,.30],
 [[[.34,.91],[.65,.72],[1,.95],[.55,1]],true,.18],
];
const sheetCreases:readonly (readonly Point[])[]=[
 [[.03,.4],[.28,.30],[.39,0]],[[.28,.30],[.48,.43],[.54,.27],[.64,0]],
 [[.47,.44],[.72,.53],[.86,.29],[1,.12]],[[.15,.73],[.48,.43]],[[.34,.91],[.65,.72],[.72,.53],[1,.73]],
];

function trace(context:CanvasRenderingContext2D,points:readonly Point[]){
 const [[x,y],...rest]=points;
 context.beginPath();
 context.moveTo(x,y);
 for(const [px,py] of rest)context.lineTo(px,py);
}

export function paintCrumpledPaper(canvas:HTMLCanvasElement){
 const context=canvas.getContext('2d');
 if(!context)return;
 context.setTransform(canvas.width/64,0,0,canvas.height/64,canvas.width/2,canvas.height/2);
 context.clearRect(-32,-32,64,64);
 const styles=getComputedStyle(canvas);
 const bright=styles.getPropertyValue('--shelf-paper-light').trim();
 const dark=styles.getPropertyValue('--shelf-paper-dark').trim();
 const shade=(percent:number)=>`color-mix(in srgb, ${bright} ${percent}%, ${dark})`;
 trace(context,ballOutline);
 context.closePath();
 context.fillStyle=shade(65);
 context.fill();
 context.save();
 context.clip();
 for(const [points,light,shadow] of ballFacets){
  const [[x,y],[nextX,nextY]]=points;
  const tone=context.createLinearGradient(x,y,nextX+6,nextY+8);
  tone.addColorStop(0,shade(light));
  tone.addColorStop(1,shade(shadow));
  trace(context,points);
  context.closePath();
  context.fillStyle=tone;
  context.fill();
 }
 trace(context,[[-13,-20],[-9,-7],[-12,3],[-7,13],[2,18]]);
 context.lineWidth=.9;
 context.strokeStyle=shade(92);
 context.stroke();
 trace(context,[[2,-26],[6,-9],[4,2],[9,10],[20,8]]);
 context.strokeStyle=shade(30);
 context.stroke();
 trace(context,[[-9,-7],[4,2],[16,-4],[22,-10]]);
 context.strokeStyle=shade(97);
 context.stroke();
 context.restore();
 trace(context,ballOutline);
 context.closePath();
 context.lineWidth=.8;
 context.strokeStyle=shade(75);
 context.stroke();
}

export function paintPaperCreases(canvas:HTMLCanvasElement){
 const context=canvas.getContext('2d');
 if(!context)return;
 const {width,height}=canvas;
 const scale=(points:readonly Point[])=>points.map(([x,y]):Point=>[x*width,y*height]);
 const styles=getComputedStyle(canvas);
 const bright=styles.getPropertyValue('--shelf-paper-light').trim();
 const dark=styles.getPropertyValue('--shelf-paper-dark').trim();
 context.clearRect(0,0,width,height);
 for(const [points,lit,opacity] of sheetFacets){
  const vertices=scale(points);
  const [[x,y],[nextX,nextY]]=vertices;
  const tone=context.createLinearGradient(x,y,nextX,nextY+height/5);
  const pigment=lit?bright:dark;
  tone.addColorStop(0,pigment);
  tone.addColorStop(1,`color-mix(in srgb, ${pigment} 18%, transparent)`);
  context.globalAlpha=opacity;
  trace(context,vertices);
  context.closePath();
  context.fillStyle=tone;
  context.fill();
 }
 context.globalAlpha=.48;
 for(const points of sheetCreases){
  trace(context,scale(points));
  context.strokeStyle=dark;
  context.lineWidth=2.4;
  context.stroke();
  context.strokeStyle=bright;
  context.lineWidth=.8;
  context.stroke();
 }
}
