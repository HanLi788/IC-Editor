const path = require('node:path');
const fs = require('node:fs/promises');
const {documentReference,extensions,postChannelPath} = require('./asset-protocol.cjs');
const {newIdentity} = require('./manifest.cjs');
const {effectPathOf,blankEffect} = require('./rig-effect.cjs');

const spaces = ['Action','Battle','Idle','Interactive','Preview','Roam'];
const curveFields = new Set(['Curve','ResponseCurve','EscapeCurve','ReturnCurve']);
const postTypes = new Set(['Filter','VirtualInput','MapInput','AreaInput']);

function inside(root, directory) {
  const rel = path.relative(root, directory);
  return !path.isAbsolute(rel) && rel !== '..' && !rel.startsWith('..' + path.sep);
}

async function creationPath(project, directory, type, filename, newDirectory) {
  const outside = '当前目录脱离工作区，请重新选择。';
  if (typeof directory !== 'string' || !path.isAbsolute(directory) || !inside(project.workspaceRoot,directory)) throw Error(outside);
  let missing=false;
  const actual = await fs.realpath(directory).catch(async error => {
    if(error.code!=='ENOENT'||!newDirectory||path.resolve(directory)!==path.resolve(project.root,newDirectory))throw Error('保存目录不存在，请重新选择。');
    missing=true;
    return path.join(await fs.realpath(path.dirname(directory)),path.basename(directory));
  });
  if (!inside(project.workspaceRoot,actual)) throw Error(outside);
  if (!missing && !(await fs.stat(actual)).isDirectory()) throw Error('请选择保存目录。');
  const input = project.module === 'input';
  const roots = input ? ['Assets/'+type] : type==='Filter' ? ['Assets/PostProcessingSystem/Filter','Assets/Shared']
    : postTypes.has(type) ? ['Assets/PostProcessingSystem'] : ['Assets/GameplayCameraSystem','Assets/Shared'];
  if (!roots.some(root => inside(path.join(project.root,root),actual))) {
    const label=roots.map(root=>path.basename(project.root)+'/'+root).join(' 或 ');
    throw Error('请选择 '+label+' 下的目录。');
  }
  if (!filename || filename !== path.basename(filename) || /[\\/]/.test(filename)) throw Error('请输入单个文件名');
  const ext = input ? {IMC:'.imc',Mapping:'.mapping'}[type] : extensions[type];
  if (!ext) throw Error('不支持该资产类型');
  return path.relative(project.root,path.join(actual,filename+ext)).split(path.sep).join('/');
}

function requireAsset(snapshot, id, type, label) {
  const asset = snapshot.assets.find(item=>item.documentId===id && item.type===type);
  if (!asset) throw Error('请选择'+label);
  return asset;
}

function standardAsset(type, name, snapshot, options={}) {
  const meta={SchemaVersion:1,Name:name,Description:''};
  if (type==='Curve') {
    const parent=options.parentType || 'Bezier';
    if (!['Bezier','CubicHermiteSpline'].includes(parent)) throw Error('不支持的曲线父类型');
    return require('./curve-template.mjs').curveTemplate(parent);
  }
  if (type==='Pipeline') {
    const space=options.space;
    if (!spaces.includes(space)) throw Error('请选择相机空间');
    const stages=['Input','Effects','Render','Occlusion','Smooth'];
    const flow=space==='Roam'?['Input','Smooth']:['Input','Effects','Render','Smooth'];
    return {SchemaVersion:1,SpaceType:space,Stages:Object.fromEntries(stages.map(stage=>[stage,{Implementation:'Common.'+stage}])),Flow:flow,Disabled:stages.filter(stage=>!flow.includes(stage))};
  }
  if (type==='TransitionInput') {
    const target=requireAsset(snapshot,options.valueId,'Value','过渡目标值');
    if (!target.data.PerformanceType && !target.data.SequenceId) throw Error('目标值需要指定表现类型或序列 ID');
    return {...meta,ValueAssets:[documentReference(target.documentId)]};
  }
  if (type==='Effect') {
    const catalog=snapshot.effectCatalog;
    if (catalog.channelBindings) return {...meta,SchemaVersion:2,Outputs:{}};
    const branch=catalog.branches.find(item=>item.name===options.branch);
    if (!branch?.interfaces.includes(options.method) || !options.filter) throw Error('请选择托管分支、接口和实例筛选');
    const output=catalog.outputs.find(item=>item.name===options.output);
    if (!output) throw Error('请选择输出通道');
    return {...meta,Source:{Branch:branch.name,Interface:options.method,Filter:options.filter,Params:[]},Domain:'{0}',
      Outputs:{[output.name]:{Type:output.type,Range:'{0}',...(output.component?{Reference:'World'}:{})}}};
  }
  if (type==='Filter') {
    const catalog=snapshot.assets.find(asset=>asset.path===postChannelPath);
    if (!catalog||!snapshot.effectCatalog.filterVersion) throw Error('当前工作区缺少 Framework.channel 通道声明');
    return {...meta,SchemaVersion:snapshot.effectCatalog.filterVersion,ChannelCatalog:documentReference(catalog.documentId),Outputs:{}};
  }
  if (postTypes.has(type)) {
    if (!snapshot.assets.find(a=>a.type==='PostProcessing')?.data.Processors?.VirtualInput) throw Error('当前工作区使用 UE 关卡体积管理环境后处理');
    const curve=documentReference(requireAsset(snapshot,options.curveId,'Curve','共享曲线').documentId);
    const blend={Duration:0,Curve:curve};
    return {...meta,Reachability:'Always',BlendIn:blend,BlendOut:blend,Outputs:{},...(type==='MapInput'?{MapId:1,AreaInputs:[],Priority:0}:type==='AreaInput'?{AreaId:1,Priority:0}:{})};
  }
  const template=snapshot.effectCatalog.templates?.[type];
  if (!template) throw Error('当前 Lua 工作区未提供此类型的新建规则：'+type);
  const asset={...structuredClone(template),Name:name};
  if (type==='Input') {
    if (!snapshot.inputCatalog.contexts.some(imc=>imc.name===options.imcName)) throw Error('请选择输入上下文');
    asset.IMCName=options.imcName;
    asset.SensitivityAssets=[];
  }
  if (type==='InputBlend') asset.Rows=[];
  if (type==='Value') {
    asset.Duration=0;
    if (options.sequenceId!=null) asset.SequenceId=options.sequenceId;
    else {
      if (!options.performanceType) throw Error('请选择基础表现类型');
      asset.PerformanceType={BaseName:options.performanceType};
    }
  }
  for (const channel of Object.values(asset.Channels||{})) {
    for (const field of Object.keys(channel).filter(key=>curveFields.has(key))) {
      const curve=requireAsset(snapshot,options.curveId||channel[field],'Curve','有效的曲线');
      channel[field]=documentReference(curve.documentId);
    }
  }
  return asset;
}

function defaultRigSections(protocol, rig, space) {
  const {definitions,basicName,basicFields}=protocol;
  if (basicName) {
    const fields=basicFields.filter(path=>path==='Events' || path==='DefaultReferences'&&rig.Defaults ||
      path.split('.').reduce((v,key)=>v?.[key],rig)!==undefined);
    const sections=[fields.length?{Name:basicName,Fields:fields}:{Name:basicName}];
    for (const def of definitions) {
      const path=def.Via||def.Path;
      if (def.ExceptSpaces?.includes(space) || path[0]==='Processors'&&!Object.hasOwn(rig.Processors,path[1])) continue;
      const field=def.Via?{Path:path.join('.'),ReferencedField:def.Path.join('.')}:path.join('.');
      sections.push({Name:def.Name,Fields:[field]});
    }
    return sections;
  }
  // The preceding Lua protocol still expects symbolic section names.
  if (!Array.isArray(definitions) || definitions[0]?.Name !== 'Basic')
    throw Error('工作区缺少基础配置归属定义，请检查 Editor/RigSections.lua');
  return definitions.filter(section=>!section.ExceptSpaces?.includes(space) &&
    (!section.Processor || Object.hasOwn(rig.Processors, section.Processor)))
    .map(({Name,Processor})=>Processor?{Name,Processor}:{Name});
}

function rigDocuments(destination, name, snapshot, options) {
  const pipeline=requireAsset(snapshot,options.pipelineId,'Pipeline','兼容的管线');
  const space=pipeline.data.SpaceType;
  const folderSpace=/\/CameraAssets\/(Action|Battle|Idle|Interactive|Preview|Roam)Camera(?:\/|$)/.exec(destination)?.[1];
  if (options.space && options.space!==space) throw Error('所选管线与相机空间不匹配');
  if (folderSpace && space!==folderSpace) throw Error('所选管线与目录所属相机空间不匹配');
  const owned=snapshot.effectCatalog.ownedRigEffects;
  const protocol=snapshot.effectCatalog.rigSections;
  const rig={SchemaVersion:owned?2:1,Name:name,Description:'',...(protocol?.declared?{Sections:[]}:{}),
    Pipelines:[documentReference(pipeline.documentId)],Ranges:[],Processors:{}};
  const documents=new Map([[destination,rig]]);
  const companion=(folder,suffix,type)=>{
    const file=path.posix.join(path.posix.dirname(destination),folder,name+suffix+extensions[type]);
    const asset=standardAsset(type,name+suffix,snapshot,options);
    documents.set(file,asset);
    return {ref:documentReference(newIdentity(file)),asset};
  };
  const processors=rig.Processors;
  if (owned) {
    const file=effectPathOf(destination);
    documents.set(file,blankEffect(destination));
    processors.Effects=[documentReference(newIdentity(file))];
  }
  for (const stage of pipeline.data.Flow) {
    switch(stage) {
      case 'Input': {
        const blend=companion('InputBlendAssets','_Default','InputBlend');
        processors.Input={Assets:[],Blend:blend.ref};
        if (space==='Roam') {
          for (const phase of ['Enter','Exit']) {
            const transition=requireAsset(snapshot,options[phase.toLowerCase()+'Id'],'TransitionInput','序列的进入和退出过渡输入');
            const ref=documentReference(transition.documentId);
            processors.Input[phase]=ref;
            if (!blend.asset.Rows.some(row=>row.InputAsset.$ref.DocumentId===transition.documentId))
              blend.asset.Rows.push({InputAsset:ref,Weights:Object.fromEntries(Object.keys(blend.asset.Channels).map(key=>[key,1]))});
          }
        }
        break;
      }
      case 'Occlusion': processors.Occlusion=[companion('OcclusionAssets','_Default','Occlusion').ref];break;
      case 'Effects': processors.Effects??=[];break;
      case 'Smooth': processors.Smooth=[];break;
      case 'Render': processors.Render={};break;
      case 'Subject': processors.Subject={DepthTolerance:1};break;
      case 'Evaluation':
        processors.Evaluation={bEnabled:false,Horizontal:{Viewpoint:'ViewpointToConnection',Target:'TargetToEqualDepth',Step:1,Limit:180},Vertical:'DistanceThenFOV',Distance:{Solver:'Spring',Step:1,RetractSpeed:1},FOV:{Solver:'Spring',Step:1,RetractSpeed:1},MaxMeasurements:1};
        break;
      default: throw Error('当前工作区未提供该管线阶段的新建规则：'+stage);
    }
  }
  if (space==='Idle') {
    rig.Defaults=Object.fromEntries(Object.entries(snapshot.effectCatalog.templates.Value.Channels).map(([key,channel])=>[key,channel.Value]));
  }
  if (space==='Battle') {
    const bounds=value=>({Left:value,Right:value,Top:value,Bottom:value});
    rig.Anchor={TargetWeight:0.5};
    rig.Screen={Inner:bounds(0.6),Outer:bounds(0.8),NearDepth:10,Tolerance:0.0001};
    if (processors.Evaluation) {
      const range=companion('RangeAssets','_Default','Range');
      Object.assign(range.asset.Channels.Distance,{bEnabled:true,Min:1});
      range.asset.Channels.FOV.bEnabled=true;
      rig.Ranges.push(range.ref);
    }
  }
  if (protocol?.declared) rig.Sections=defaultRigSections(protocol,rig,space);
  return documents;
}

module.exports={creationPath,standardAsset,rigDocuments,defaultRigSections};
