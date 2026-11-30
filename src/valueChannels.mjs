import {rangeChannels,rangeError} from './rangeChannels.mjs';
export const valueLabels={Scalar:'标量',Angle:'角度',Vector:'向量',OnlyAtStart:'仅开始时',EveryFrame:'每帧'};
export const valueTypes=name=>(name==='AnchorLocOffset'||name==='CameraLoc')?['Vector']:['RotationYaw','RotationPitch','RotationRoll'].includes(name)?['Angle']:['Scalar'];
export const valueReferences=(kind,_sequence=false,catalog)=>catalog?.[kind]??(kind==='IdleAnchorDefaults'?catalog?.IdleDefaults:undefined)??[];
export function valueError(name,reference,value){return rangeError(reference==='Absolute'?name:'',value,value);}
export function changeReference(channel,reference){
  const next={...channel,Reference:reference};
  delete next.Base;delete next.Origin;delete next.Rotation;
  delete next.bUseSocketRotation;
  return next;
}

export function transitionChannels(mode){
  if(mode!=='Inverse')return rangeChannels;
  return [['CameraLoc','相机位置','axisX'],...rangeChannels.filter(([name])=>name!=='Distance'&&name!=='AnchorLocOffset')];
}

export function changePoseMode(asset, mode){
  if(mode===(asset.PoseMode??'Forward'))return asset;
  const channels={...asset.Channels};
  const source=mode==='Inverse'?channels.AnchorLocOffset:channels.CameraLoc;
  const channel=(ValueType,Reference,Value)=>({
    bEnabled:false,ValueType,Reference,Value,
    Sample:source?.Sample??'OnlyAtStart',
    Curve:source?.Curve??{$ref:{DocumentId:'Shared/CurveAssets/Bezier/EaseInOut.curve',Pointer:''}}
  });
  if(mode==='Inverse'){
    delete channels.AnchorLocOffset;
    delete channels.Distance;
    channels.CameraLoc=channel('Vector','World',[0,0,0]);
    for(const name of ['RotationPitch','RotationYaw','RotationRoll']){
      if(channels[name])channels[name]=changeReference(channels[name],'World');
    }
  }else{
    delete channels.CameraLoc;
    channels.AnchorLocOffset=channel('Vector','World',[0,0,0]);
    channels.Distance=channel('Scalar','Absolute',600);
  }
  return {...asset,PoseMode:mode,Channels:channels};
}
