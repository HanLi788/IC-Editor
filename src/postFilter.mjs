export const filterCurveChoices=assets=>assets.filter(asset=>asset.type==='Curve'&&asset.data?.ParentType!=='LinearPolyline');

export function filterParameters(asset,processor){
 return {
  Duration:asset?.Blend?.Duration??processor?.Blend?.Duration??0,
  Curve:asset?.Blend?.Curve??processor?.Blend?.Curve,
  Weight:asset?.Weight??processor?.Weight??1,
 };
}
