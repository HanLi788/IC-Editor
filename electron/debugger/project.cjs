const fs = require("node:fs/promises");
const path = require("node:path");
const { promisify } = require("node:util");
const { execFile } = require("node:child_process");
const { randomUUID, createHash } = require("node:crypto");
const run = promisify(execFile);
const assets = (root) => path.join(root, "ObjectHostingSystem", "Debugger", "Assets");
const key = (item) =>
  JSON.stringify([
    item.Branch,
    item.Interface,
    item.Params,
    ...(item.Session ? [item.Session, item.ObjectId] : []),
  ]);
const idFor = (item) => "icd." + createHash("sha256").update(key(item)).digest("hex").slice(0, 24);
const interfaceKey = (call) => JSON.stringify([call.Branch, call.Interface]);
const recordsCall = (panel, call, session) => call.Session === session && Number.isSafeInteger(call.ObjectId) &&
  call.recording !== false && (panel.enabledInterfaces === undefined || panel.enabledInterfaces.includes(interfaceKey(call)));
const clearSelections = (layout) => layout.map(panel=>({
  ...panel,enabledInterfaces:[],calls:panel.calls.map(call=>({...call,recording:false})),
}));
async function discover(input) {
  for (const root of [
    input,
    path.join(input, "Content", "Lua"),
    path.join(input, "Lua"),
    ...(["cameraframework", "inputsystem"].includes(path.basename(input).toLowerCase()) ? [path.dirname(input)] : []),
    ...(path.basename(input).toLowerCase() === "assets" ? [path.resolve(input, "../../..")] : []),
  ]) {
    try {
      await fs.access(path.join(assets(root), "Documents.index.json"));
      return await fs.realpath(root);
    } catch {}
  }
  throw Error("请选择 UE 工程目录、Content/Lua 或调试器 Assets 目录");
}
async function readProject(root, exe) {
  try {
    const bridge = path
      .join(__dirname, "activation.lua")
      .replace(/([\\/])app\.asar([\\/])/, "$1app.asar.unpacked$2");
    const { stdout } = await run(exe, [bridge, root], {
      windowsHide: true,
      maxBuffer: 8 * 1024 * 1024,
      timeout: 20000,
    });
    return JSON.parse(stdout);
  } catch (e) {
    throw Error(e.stderr?.trim().split("stack traceback:")[0] || e.message);
  }
}

function needsActivation(activation, desired, owned, endpoint) {
  if (endpoint && (endpoint.IP !== activation.IP || endpoint.Port !== activation.Port)) return true;
  const active = new Set(activation.Samples.map(key));
  const wanted = new Set(desired.map(key));
  return desired.some(call => !active.has(key(call)) && !active.has(key({ ...call, Session: undefined }))) ||
    activation.Samples.some(sample => Object.hasOwn(owned, sample.Id) && owned[sample.Id] && !wanted.has(key(sample)));
}
async function signature(root) {
  const files = [
    "Documents.wal",
    "Editor.wal",
    "Documents.index.json",
    "Activation.json",
    "Catalog.json",
    "../../ObjectHostingConfig.lua",
  ];
  return (
    await Promise.all(
      files.map(async (name) => {
        const s = await fs.stat(path.join(assets(root), name));
        return [s.mtimeMs, s.size];
      }),
    )
  )
    .flat()
    .join("/");
}
function migrateLayout(layout) {
  return layout.filter(panel=>panel.kind!=="capture").map(panel=>{
    const {timeRange,yRange,kind,...saved}=panel;
    saved.enabledInterfaces ??= [...new Set(panel.calls.filter(call=>call.recording!==false && call.ObjectId!==undefined).map(interfaceKey))];
    // Legacy time ranges were typically tuned against a 60 Hz game session.
    const legacyFrames=Array.isArray(timeRange) && Math.round((timeRange[1]-timeRange[0])*60);
    if(saved.windowFrames===undefined && Number.isSafeInteger(legacyFrames) && legacyFrames>=2) saved.windowFrames=legacyFrames;
    const curves=new Set(panel.calls.filter(call=>call.axis!=="x").map(key));
    const used=new Set(panel.calls.map(c=>c.cardId).filter(Boolean));
    return {...saved,calls:panel.calls.filter(call=>call.axis!=="x" || !curves.has(key(call))).map((call,i)=>{
      const {axis,limits,...curve}=call;
      if(curve.cardId) return curve;
      let cardId=panel.id+"-curve-"+(i+1);
      while(used.has(cardId)) cardId+="-";
      used.add(cardId);
      return {...curve,cardId};
    })};
  });
}
function selectCalls(layout, catalog, session) {
  if (!Array.isArray(layout) || !layout.length) throw Error("数据窗口数量无效");
  const calls = new Map(),
    windowIds = new Set();
  for (const panel of layout) {
    if (
      typeof panel.id !== "string" ||
      windowIds.has(panel.id) ||
      typeof panel.name !== "string" ||
      !panel.name.trim() ||
      !Array.isArray(panel.calls)
    )
      throw Error("窗口配置无效");
    if(panel.windowFrames!==undefined && (!Number.isSafeInteger(panel.windowFrames) || panel.windowFrames<2))
      throw Error("窗口帧数必须是大于等于 2 的整数");
    if(panel.enabledInterfaces!==undefined && (!Array.isArray(panel.enabledInterfaces) ||
      !panel.enabledInterfaces.every(id=>typeof id==="string"))) throw Error("接口启用设置无效");
    windowIds.add(panel.id);
    const rows=new Set();
    for (const call of panel.calls) {
      if (typeof call.cardId!=="string" || rows.has(call.cardId)) throw Error("曲线标识重复或无效");
      rows.add(call.cardId);
      if (!recordsCall(panel,call,session)) continue;
      const entry = catalog[call.Branch]?.[call.Interface];
      if (!entry || !entry.Params.some((p) => JSON.stringify(p) === JSON.stringify(call.Params)))
        throw Error("接口目录已变化，请重新选择接口");
      calls.set(key(call), {
        Id: idFor(call),
        Branch: call.Branch,
        Interface: call.Interface,
        Params: call.Params,
        ...(call.Session ? { Session: call.Session, ObjectId: call.ObjectId } : {}),
      });
    }
  }
  return [...calls.values()];
}

function sampleRoutes(layout,project) {
  const routes=new Map();
  if(!project) return routes;
  const active=new Map(project.activation.Samples.map(sample=>[key(sample),sample.Id]));
  for(const panel of layout) for(const call of panel.calls) {
    if(!recordsCall(panel,call,project.session)) continue;
    const local=key(call);
    const incoming=active.get(local) ?? active.get(key({...call,Session:undefined}));
    if(incoming===undefined) continue;
    if(!routes.has(incoming)) routes.set(incoming,new Map());
    routes.get(incoming).set(call.ObjectId,{id:local,branch:call.Branch});
  }
  return routes;
}

function sampledFrames(frames,session,routes,online) {
  const recording=[...routes.values()].some(targets=>[...targets].some(([id,target])=>online.get(target.branch)?.has(id)));
  return frames.flatMap(frame=>{
    if(frame.session!==session) return [];
    if(frame.directory || frame.eventCatalog) return [frame];
    if(!recording) return [];
    if(frame.events) return [frame];
    const rows=frame.rows.flatMap(row=>{
      const target=routes.get(row.Id)?.get(row.ObjectId);
      return target && online.get(target.branch)?.has(row.ObjectId) ? [{...row,Id:target.id}] : [];
    });
    return rows.length ? [{...frame,rows}] : [];
  });
}

module.exports = { discover, readProject, signature, key, idFor, selectCalls, needsActivation, migrateLayout,
  clearSelections, sampleRoutes, sampledFrames, randomUUID };
