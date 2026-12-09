export function wheelZoomFactor(delta:number, mode:number, plotHeight:number) {
  const pixels=delta*(mode===1 ? 16 : mode===2 ? plotHeight : 1);
  return Math.exp(Math.max(-2,Math.min(2,pixels/360)));
}
