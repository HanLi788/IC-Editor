import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import Icon,{IconButton} from '../Icon';
import {t,tt} from '../i18n';
import {useEditorTheme} from '../editorTheme';
import {
  Call,
  Frame,
  GameEvent,
  History,
  Panel,
  Workspace,
  memberLabel,
  findMember,
  callKey,
  callName,
  interfaceKey,
  objectKey,
  recordsCall,
  selectedFields,
  type InterfaceChoice,
  type Member,
  type DebuggerApi,
} from "./model";
import XYChart from "./XYChart";
import {fieldSeries,sampleRow,seriesLabel,type Series} from "./xy";
import SamplingTree from "./SamplingTree";
import FieldDialog from "./FieldDialog";
import InfoTable from "./InfoTable";
import EventFilter from "./EventFilter";
import {defaultWindowFrames,frameAtTime,timeBounds,windowStart,zoomFrameCount} from "./frameWindow";
import "./debugger.css";

const empty: Frame[] = [];
const emptyEvents:GameEvent[] = [];
const emptyNames:string[] = [];
const emptyMembers:Member[] = [];
function readPref<T>(key: string, standard: T): T {
  try {
    return JSON.parse(localStorage.getItem(key) || "null") ?? standard;
  } catch {
    return standard;
  }
}
type Frozen = {session:string;lastFrame:number;lastEvent:number;now:number};
type Viewport = {scope:string;count:number;start?:number};
export default function DebuggerWorkbench({api,settingsRequest,navigating,onInitialized}: {api:DebuggerApi; settingsRequest:number; navigating:boolean; onInitialized?:(error?:string)=>void}) {
  const theme=useEditorTheme();
  const [controlsCollapsed,setControlsCollapsed]=useState(()=>readPref<unknown>("csd-controls-collapsed",false)===true);
  const [clearedAt,setClearedAt]=useState(0);
  const [cacheVersion,setCacheVersion]=useState(0);
  const [activationAppliedAt,setActivationAppliedAt]=useState(0);
  const [eventSelections,setEventSelections]=useState(()=>readPref<Record<string,string[]>>("csd-visible-events",{}));
  const [ws, setWs] = useState<Workspace | null>(null),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(false);
  const [active, setActive] = useState("main"),
    [settings, setSettings] = useState(false),
    [port, setPort] = useState("19090");
  const [targetIP, setTargetIP] = useState("127.0.0.1"),
    [targetPort, setTargetPort] = useState("19090");
  const [nameAction, setNameAction] = useState<"new" | "rename" | null>(null),
    [windowName, setWindowName] = useState("");
  const [fieldTarget,setFieldTarget]=useState<{scope:string;choice:InterfaceChoice}>();
  const [selectedCurve,setSelectedCurve]=useState<{scope:string;key:string}>();
  const [marking,setMarking]=useState(false);
  const [refreshHz, setRefreshHz] = useState(() => readPref("csd-refresh-hz", 240));
  const [cmPadding,setCmPadding]=useState(()=>{
    const stored=readPref("csd-cm-padding",2);
    return Number.isFinite(stored) && stored>=0 ? stored : 2;
  });
  const [paddingDraft,setPaddingDraft]=useState(String(cmPadding));
  const refreshInterval = useRef(1000 / refreshHz);
  const history = useRef(new History()),
    [generation, setGeneration] = useState(0),
    lastPacket = useRef(0),
    [clock, setClock] = useState(Date.now());
  const [sessionChoice, setSession] = useState(""),
    [focusNumber, setFocus] = useState<number>();
  const [frozen, freeze] = useState<Frozen | null>(null),
    [a, setA] = useState<Frame>(),
    [b, setB] = useState<Frame>(),
    [cursor, setCursor] = useState<"A" | "B">("A");
  const [liveViewport,setLiveViewport]=useState<Viewport>();
  const [pausedViewport,setPausedViewport]=useState<Viewport>();
  const [displayDraft,setDisplayDraft] = useState({session:"",hz:240,frames:defaultWindowFrames});
  const working = useRef(false);
  const enteredSession=useRef("");
  const resetInspection=useCallback(()=>{
    setFocus(undefined);
    setSession("");
    freeze(null);
    setA(undefined);
    setB(undefined);
    setCursor("A");
    setLiveViewport(undefined);
    setPausedViewport(undefined);
    setMarking(false);
  },[]);
  const update = (s: Workspace) => {
    const session=s.entered && s.project ? JSON.stringify([s.root,s.project.session]) : "";
    if(session && enteredSession.current!==session) {
      history.current.clearSession(s.project!.session);
      setCacheVersion(version=>version+1);
    }
    enteredSession.current=session;
    setWs(s);
    if(s.appliedAfterFrame!==undefined) setActivationAppliedAt(Date.now());
    setActive((id) => (s.layout.some((p) => p.id === id) ? id : s.layout[0].id));
  };
  useEffect(() => {
    let mounted = true;
    let paint: number | undefined;
    let nextPaint = 0;
    const redraw = (now: number) => {
      if (now < nextPaint) {
        paint = requestAnimationFrame(redraw);
        return;
      }
      paint = undefined;
      const interval = refreshInterval.current;
      nextPaint = now + interval - ((now - nextPaint) % interval);
      setGeneration((g) => g + 1);
    };
    const disposers = [
      api.workspace(update),
      api.notice(setError),
      api.cacheCleared(()=>{
        history.current.clear();
        resetInspection();
        setClearedAt(Date.now());
        setCacheVersion(version=>version+1);
        setGeneration(g=>g+1);
      }),
      api.frames((batch) => {
        history.current.add(batch);
        lastPacket.current = Date.now();
        if (paint === undefined) paint = requestAnimationFrame(redraw);
      }),
    ];
    api
      .init()
      .then((s) => {
        if (!mounted) return;
        update(s);
        if (s.initialError) setError(s.initialError);
        onInitialized?.(s.initialError||undefined);
      })
      .catch((e) => { if (mounted) { setError(String(e));onInitialized?.(String(e)); } });
    const id = setInterval(()=>setClock(Date.now()),500);
    return () => {
      mounted = false;
      if (paint !== undefined) cancelAnimationFrame(paint);
      disposers.forEach((f) => f());
      clearInterval(id);
    };
  }, [api,resetInspection,onInitialized]);
  useEffect(() => {
    resetInspection();
  }, [ws?.root,ws?.port,ws?.project?.session,ws?.entered,resetInspection]);
  const act=useCallback(async(fn: () => Promise<void>)=>{
    if (working.current) return;
    working.current = true;
    setBusy(true);
    try {
      setError("");
      await fn();
    } catch (e) {
      setError(String(e).replace(/^Error: /, ""));
    } finally {
      working.current = false;
      setBusy(false);
    }
  },[]);
  const project = ws?.project,
    panels = ws?.layout ?? [],
    panel = panels.find((p) => p.id === active) || panels[0];
  const persist = useCallback(async (layout: Panel[], endpoint?: { IP: string; Port: number }) => {
    if (!ws || !project) throw Error(t("请先打开游戏工程"));
    const next = await api.edit({
      root: ws.root,
      session: project.session,
      revision: ws.revision,
      layout,
      endpoint,
    });
    update(next);
  },[api,ws,project]);
  const [samplingPreview,setSamplingPreview]=useState<Panel>();
  const sessions = [...history.current.eventStreams.keys()].reverse();
  const session =
    frozen?.session ||
    (sessions.includes(sessionChoice) ? sessionChoice : project?.session || sessions[0]) || "";
  const frames = history.current.sessions.get(session);
  const stream=history.current.eventStreams.get(session);
  const eventNames=stream?.names;
  const names=useMemo(()=>eventNames ? [...eventNames].sort() : emptyNames,[eventNames,eventNames?.size]);
  const root=ws?.root;
  const savedSelection=eventSelections?.[root || ""];
  const selection=Array.isArray(savedSelection) ? savedSelection : emptyNames;
  const eventSelection=useMemo(()=>new Set(selection),[selection]);
  const toggleEvent=useCallback((name:string, checked:boolean)=>{
    if(!root) return;
    const visible=new Set(selection);
    if(checked) visible.add(name); else visible.delete(name);
    const updated={...eventSelections,[root]:[...visible]};
    setEventSelections(updated);
    localStorage.setItem("csd-visible-events",JSON.stringify(updated));
  },[root,selection,eventSelections]);
  const configuredFrames=panel?.windowFrames ?? defaultWindowFrames;
  const panelScope=JSON.stringify([root,panel?.id]);
  const scope=JSON.stringify([panel?.id,session,configuredFrames]);
  const viewport=frozen ? pausedViewport : liveViewport;
  const activeViewport=viewport?.scope===scope ? viewport : undefined;
  const available=(frozen ? frames?.bound(frame=>frame.frame>frozen.lastFrame) : frames?.length) ?? 0;
  const windowFrames=activeViewport?.count ?? configuredFrames;
  const start=windowStart(activeViewport?.start ?? available-windowFrames,windowFrames,available);
  const endIndex=Math.min(available,start+windowFrames);
  const {timeline,visible,previous,bounds}=useMemo(()=>{
    const timeline=frames?.slice(start,endIndex) ?? empty;
    const first=timeline[0],last=timeline.at(-1);
    return {timeline,visible:timeline.filter(frame=>!frame.events),previous:start>0 ? frames?.at(start-1) : undefined,
      bounds:timeBounds(first && Math.min(first.time,first.eventStart ?? first.time),last && Math.max(last.time,last.eventEnd ?? last.time),
        timeline.length,windowFrames)};
  },[frames,start,endIndex,windowFrames,frozen?0:generation]);
  const [cutoff,end]=bounds;
  const now=frozen?.now ?? stream?.now ?? 0;
  const events=stream?.events;
  const lastEvent=frozen?.lastEvent ?? Infinity;
  const shownEvents=useMemo(()=>{
    if(!events || !eventSelection.size || !timeline.length) return emptyEvents;
    return events.slice(events.bound(event=>event.Time>=cutoff),
      events.bound(event=>event.Time>end || event.Id>lastEvent)).filter(event=>eventSelection.has(event.Name));
  },[events,eventSelection,cutoff,end,lastEvent,timeline,frozen?0:generation]);
  const projectDirectory=history.current.directories.get(project?.session || "");
  const online=!!projectDirectory && clock-projectDirectory.received<3500;
  const projectMembers=online ? projectDirectory.members : emptyMembers;
  const entered=!!ws?.entered;
  const reviewing=!!frozen || session!==project?.session;
  const enterWorkspace=()=>void act(async()=>{
    if(!ws || !project || !online) return;
    update(await api.enter({root:ws.root,session:project.session,revision:ws.revision}));
  });
  const liveFocus =
    !frozen && focusNumber != null ? visible.find((f) => f.frame === focusNumber) : undefined;
  const aFrame = frozen ? a : undefined,
    bFrame = frozen ? b : undefined;
  const sampleMap = new Map(project?.activation.Samples.map((s) => [callKey(s), s.Id]));
  const sampleId = (map: Map<string, string>, c: Call) =>
    map.get(callKey(c)) || map.get(callKey({ ...c, Session: undefined, ObjectId: undefined }));
  const missing = panels.some((p) =>
    p.calls.some((c) => recordsCall(p,c,project?.session) && !sampleId(sampleMap, c)),
  );
  const recording=online && panels.some(p=>p.calls.some(c=>
    recordsCall(p,c,project?.session) && findMember(c,projectMembers) && sampleId(sampleMap,c)));
  const connected = !!lastPacket.current && clock - lastPacket.current < 2500;

  const setViewport=frozen ? setPausedViewport : setLiveViewport;
  const zoomFrames=(fraction:number,factor:number,time?:number)=>{
    setViewport(current=>{
      const old=current?.scope===scope ? current : undefined;
      const oldCount=old?.count ?? configuredFrames;
      const count=zoomFrameCount(oldCount,factor,Math.max(configuredFrames,available));
      if(count===oldCount) return current;
      if(!frozen) return {scope,count};
      const first=windowStart(old?.start ?? available-oldCount,oldCount,available);
      const anchor=frames && time!==undefined ? frameAtTime(frames,first,Math.min(available,first+oldCount),time) : undefined;
      const index=anchor ?? first+(oldCount-1)*fraction;
      return {scope,count,start:windowStart(index-(count-1)*fraction,count,available)};
    });
  };
  const panFrames=(index:number)=>setPausedViewport(current=>{
    const old=current?.scope===scope ? current : undefined;
    const count=old?.count ?? configuredFrames;
    const first=windowStart(old?.start ?? available-count,count,available);
    const next=windowStart(index,count,available);
    return first===next ? current : {scope,count,start:next};
  });
  const togglePause = () => {
    if (frozen) {
      freeze(null);
      setPausedViewport(undefined);
      return;
    }
    if (!frames?.length) return;
    freeze({session,lastFrame:frames.at(-1)!.frame,lastEvent:events?.at(-1)?.Id ?? 0,now});
    setPausedViewport({scope,count:windowFrames,start});
    setA(visible[Math.max(0,visible.length-2)]);
    setB(visible.at(-1));
    setCursor("A");
  };
  const moveCursor=(mark:"A"|"B",frame:Frame)=>{
    (mark==="A" ? setA : setB)(frame);
    setCursor(mark);
  };
  const pick = (f: Frame) => {
    if (!frozen) {
      setFocus(f.frame);
      return;
    }
    moveCursor(cursor,f);
  };
  const newPanel = () => {
    setNameAction("new");
    setWindowName("数据窗口 " + (panels.length + 1));
  };
  const editName = () => {
    if (!panel) return;
    setNameAction("rename");
    setWindowName(panel.name);
  };
  const configuredCurves=useMemo(()=>{
    if(!panel || !project) return [];
    const colors=getComputedStyle(document.documentElement).getPropertyValue('--debug-series-colors').trim().split(/\s+/);
    return panel.calls.flatMap(call=>{
      const schema=project.catalog[call.Branch]?.[call.Interface];
      if(!schema || call.enabled===false || call.Session!==session) return [];
      const fields=selectedFields(panel,call,schema);
      return fieldSeries({call,id:callKey(call),schema},colors).filter(s=>fields.includes(s.key)).map(s=>({
        ...s,key:JSON.stringify([call.cardId,s.key]),
        label:callName(call)+(s.key ? "."+s.key : ""),
      }));
    });
  },[panel,project?.catalog,session,theme]);
  const onlineCurves=useMemo(()=>new Set(panel ? configuredCurves.filter(item=>
    recordsCall(panel,item.call,project?.session) && findMember(item.call,projectMembers)).map(item=>item.key) : []),
    [panel,configuredCurves,project?.session,projectMembers]);
  const drawn=configuredCurves.map(item=>onlineCurves.has(item.key) || history.current.latest(session,item.id) ? "1" : "0").join("");
  const curves=useMemo(()=>configuredCurves.filter((_,index)=>drawn[index]==="1"),[configuredCurves,drawn]);
  const tableCurves=curves.filter(item=>frozen ? !!(sampleRow(aFrame,item) || sampleRow(bFrame,item))
    : reviewing ? !!history.current.latest(session,item.id) : onlineCurves.has(item.key));
  const indexFor=useCallback((item:Series,frame?:Frame)=>{
    if(!frame && !reviewing) return findMember(item.call,projectMembers)?.Index;
    const sample=frame ?? history.current.latest(session,item.id);
    return sample ? history.current.indexAt(sample,item.call) : undefined;
  },[reviewing,session,projectMembers]);
  const colorOffset=(panel?.calls ?? []).reduce((n,call)=>{
    const schema=project?.catalog[call.Branch]?.[call.Interface];
    return Math.max(n,(call.colorOffset ?? 0)+Math.max(1,Object.keys(schema?.Fields ?? {}).length));
  },0);

  const saveSampling=useCallback((next:Panel)=>void act(async()=>{
    setSamplingPreview(next);
    try {await persist(panels.map(item=>item.id===next.id ? next : item));}
    finally {setSamplingPreview(undefined);}
  }),[act,persist,panels]);
  const toggleInterface=useCallback((choice:InterfaceChoice,checked:boolean)=>{
    if(!panel) return;
    const enabledInterfaces=new Set(panel.enabledInterfaces);
    const key=interfaceKey(choice);
    if(checked) enabledInterfaces.add(key); else enabledInterfaces.delete(key);
    saveSampling({...panel,enabledInterfaces:[...enabledInterfaces]});
  },[panel,saveSampling]);
  const toggleObject=useCallback((choice:InterfaceChoice,object:Pick<Call,"Session"|"ObjectId">,checked:boolean)=>{
    if(!panel || !project) return;
    const matches=(call:Call)=>interfaceKey(call)===interfaceKey(choice) && objectKey(call)===objectKey(object);
    let calls=panel.calls.map(call=>matches(call) ? {...call,recording:checked} : call);
    if(checked && !panel.calls.some(matches)) {
      const schema=project.catalog[choice.Branch]?.[choice.Interface];
      if(!schema?.Params.length || object.Session!==project.session ||
        !projectMembers.some(member=>member.Branch===choice.Branch && member.ObjectId===object.ObjectId)) return;
      calls.push({...choice,...object,Params:schema.Params[0],cardId:crypto.randomUUID(),colorOffset});
    }
    saveSampling({...panel,calls});
  },[panel,project,projectMembers,colorOffset,saveSampling]);
  const curve=tableCurves.find(item=>selectedCurve?.scope===panelScope && item.key===selectedCurve.key) ??
    tableCurves.find(item=>item.schema?.Result==="number") ?? tableCurves[0];
  const markCurve=curve?.schema?.Result==="number" ? curve : undefined;
  const selectCurve=(item:Series)=>{
    setSelectedCurve({scope:panelScope,key:item.key});
    setMarking(false);
  };
  useEffect(()=>{
    if(!marking) return;
    const cancel=(e:KeyboardEvent)=>{if(e.key==="Escape") setMarking(false);};
    window.addEventListener("keydown",cancel);
    return ()=>window.removeEventListener("keydown",cancel);
  },[marking]);
  useEffect(()=>{setMarking(false);},[panelScope,markCurve?.key]);
  const changeCurve=(item:Series,change:(call:Call,field:string)=>Call)=>{
    if(!panel) return;
    saveSampling({...panel,calls:panel.calls.map(call=>call.cardId===item.call.cardId ? change(call,item.call.field ?? "") : call)});
  };
  const addPoint=(value:number)=>{
    if(!markCurve || busy) return;
    setMarking(false);
    if(!Number.isFinite(value) || markCurve.points.includes(value)) return;
    changeCurve(markCurve,(call,field)=>({...call,points:{...call.points,[field]:[...markCurve.points,value].sort((a,b)=>a-b)}}));
  };
  const openFields=useCallback((choice:InterfaceChoice)=>{
    if(!busy && project?.catalog[choice.Branch]?.[choice.Interface]) setFieldTarget({scope:panelScope,choice});
  },[panelScope,project?.catalog,busy]);
  const fieldChoice=entered && fieldTarget?.scope===panelScope ? fieldTarget.choice : undefined;
  const fieldSchema=fieldChoice && project?.catalog[fieldChoice.Branch]?.[fieldChoice.Interface];
  const saveFields=(fields:string[],params:Record<string,string>)=>{
    if(!fieldChoice || !fieldSchema || !panel) return;
    const key=interfaceKey(fieldChoice);
    const calls=panel.calls.map(call=>{
      if(interfaceKey(call)!==key) return call;
      const chosen=fieldSchema.Params.find(option=>JSON.stringify(option)===params[call.cardId!]);
      return {...call,enabled:true,Params:chosen ?? call.Params};
    });
    void act(async()=>{
      await persist(panels.map(item=>item.id===panel.id ? {...item,calls,visibleFields:{...item.visibleFields,[key]:fields}} : item));
      setFieldTarget(undefined);
    });
  };
  const latest=visible.at(-1);
  const clearButton=<button className="plot-clear" disabled={busy} title={t("清空本次采样和事件")}
    onClick={()=>void act(()=>api.clearCache())}>{t("清空缓存")}</button>;
  const lastSettingsRequest=useRef(settingsRequest);
  useEffect(()=>{
    if(settingsRequest===lastSettingsRequest.current || !ws || busy) return;
    lastSettingsRequest.current=settingsRequest;
    setPort(String(ws.port || project?.activation.Port || 19090));
    setPaddingDraft(String(cmPadding));
    setDisplayDraft({session:sessionChoice,hz:refreshHz,frames:configuredFrames});
    setTargetIP(project?.activation.IP || '127.0.0.1');
    setTargetPort(String(project?.activation.Port || 19090));
    setSettings(true);
  },[settingsRequest,ws,busy,cmPadding,sessionChoice,refreshHz,configuredFrames,project]);
  const closeDialog = () => {
    setSettings(false);
    setNameAction(null);
  };
  const dialogRef = useRef<HTMLDialogElement>(null);
  const modalOpen = settings || !!nameAction;
  useLayoutEffect(() => {
    if (!modalOpen) return;
    const dialog = dialogRef.current!;
    const opener = document.activeElement;
    dialog.showModal();
    return () => {
      dialog.close();
      if (opener instanceof HTMLElement && opener.isConnected) opener.focus();
    };
  }, [modalOpen]);
  return (
    <div className="debug-workbench" aria-label={t('通用调试器')} inert={navigating}>
      <header className="appbar">
        {entered && <button className="control-toggle endpoint" aria-controls="debug-control-pane" aria-expanded={!controlsCollapsed}
          aria-label={controlsCollapsed ? t("展开控制区") : t("收起控制区")} title={controlsCollapsed ? t("展开控制区") : t("收起控制区")}
          onClick={()=>{
            const next=!controlsCollapsed;
            setControlsCollapsed(next);
            localStorage.setItem("csd-controls-collapsed",JSON.stringify(next));
          }}>
          <svg aria-hidden="true" viewBox="0 0 20 20" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="1.4">
            <rect x="2.5" y="3.5" width="15" height="12" rx="2"/><path d="M8 4v12"/>
          </svg><span>{t("控制")}</span>
        </button>}
        <div className="debug-brand"><Icon name="debug-wave" size={21}/><b>{t('通用调试器')}</b></div>
        {ws && <span className="debug-path" title={ws.root}>{ws.root}</span>}
        <span className="spacer" />
        {entered && <><span className={"lamp " + (connected ? "green" : "")} />
        <span className="connection" role="status">{!online ? t("等待游戏上线") : clock-clearedAt<1500 ? t("已清空") : recording ?
          clock-activationAppliedAt<1500 ? t("游戏配置已生效") : t("正在采样") : t("待勾选")}</span>
        <span className={"mode "+(frozen?"paused":"")} aria-label={frozen?t("已暂停"):t("实时")} title={latest?.partial?t("分包不完整"):undefined}><i /></span>
        <button className="pause endpoint" title={frozen?t("继续"):t("暂停")} aria-label={frozen?t("继续"):t("暂停")}
          onClick={togglePause} disabled={!frozen && !timeline.length}>{frozen?"▶":"Ⅱ"}</button>
        <span className="frame-count" aria-label={t("可见帧数")} data-window-frames={windowFrames}>
          {timeline.length<windowFrames ? timeline.length+" / "+windowFrames : windowFrames}{t("帧")}</span>
        <EventFilter names={names} selected={eventSelection} toggle={toggleEvent}/></>}
        {entered && clearButton}
      </header>
      {error && <div className="message error workspace-error" role="alert">
        <span>{error}</span><button onClick={()=>setError("")} aria-label={t("关闭错误提示")}>×</button>
      </div>}
      {!entered ? <main className="entry-screen" aria-labelledby="entry-title">
        <section className="entry-content">
          <span className="entry-icon"><Icon name="debug-wave" size={44}/></span>
          <h1 id="entry-title" aria-live="polite">{online ? t("游戏已上线") : project ? t("等待游戏上线") : t("请选择游戏工程")}</h1>
          <p>{online ? t('进入调试后，勾选接口和对象开始采集。') : ws?.port ? tt`启动游戏或进入 PIE，正在监听 UDP 端口 ${ws.port}` : t('在「工具 → 调试器设置」中检查监听端口。')}</p>
          <button type="button" className="entry-action" disabled={!project || !online || busy} onClick={enterWorkspace}>{t("进入调试")}</button>
        </section>
      </main> : <div className="workspace" data-controls-collapsed={controlsCollapsed}>
        <section id="debug-control-pane" className="control-pane" aria-label={t("控制区")} hidden={controlsCollapsed}>
          {project && missing && <div className="message pending">{t("采样订阅等待同步。")}<button disabled={busy} onClick={()=>void act(()=>persist(panels))}>{t("同步订阅")}</button>
          </div>}
          <SamplingTree key={JSON.stringify([panelScope,project?.session])}
            panel={samplingPreview?.id===panel?.id ? samplingPreview : panel}
            catalog={project?.catalog ?? {}} session={project?.session ?? ""} members={projectMembers}
            busy={busy || !project} onInterface={toggleInterface} onObject={toggleObject} onFields={openFields}/>
        </section>
        <main className="plot-pane" aria-label={t("绘制区")} data-first-frame={timeline[0]?.frame} data-last-frame={timeline.at(-1)?.frame}>
          <div className="debug-tabbar">
            <div className="debug-tabs" role="tablist" aria-label={t('数据窗口')} onKeyDown={event=>{
              if (!['ArrowLeft','ArrowRight','Home','End'].includes(event.key)) return;
              const tabs=[...event.currentTarget.querySelectorAll<HTMLButtonElement>('[role=tab]')];
              const index=tabs.indexOf(event.target as HTMLButtonElement);
              if(index<0) return;
              event.preventDefault();
              const next=event.key==='Home' ? 0 : event.key==='End' ? tabs.length-1 :
                (index+(event.key==='ArrowRight'?1:tabs.length-1))%tabs.length;
              tabs[next].focus();
              tabs[next].click();
            }}>
              {panels.map(item=>{
                const name=item.id==='main'&&item.name==='数据变化窗口'?t(item.name):item.name;
                return <button key={item.id} id={'debug-tab-'+item.id} role="tab" type="button"
                  tabIndex={item.id===panel?.id?0:-1} aria-selected={item.id===panel?.id} aria-controls="debug-plot"
                  onClick={()=>setActive(item.id)} title={name}>{name}</button>;
              })}
            </div>
            <IconButton icon="plus" label={t('添加数据窗口')} disabled={!project||busy} onClick={newPanel}/>
            <button type="button" disabled={!project||busy} onClick={editName}>{t('重命名')}</button>
            <IconButton icon="close" label={t('关闭数据窗口')} disabled={busy||panels.length<2}
              onClick={()=>void act(()=>persist(panels.filter(item=>item.id!==panel?.id)))}/>
          </div>
          <section className="debug-plot" id="debug-plot" role="tabpanel" aria-labelledby={'debug-tab-'+panel?.id}>
          <section className="plot-stage">
            <aside className="point-rail" aria-label={t("调试打点栏")}>
              <button type="button" className="point-tool" aria-label={t("调试打点")} aria-pressed={marking}
                title={markCurve ? t('调试打点')+' · '+seriesLabel(markCurve,indexFor(markCurve)) : t('选择一条数值曲线')}
                disabled={!markCurve || busy} onClick={()=>setMarking(value=>!value)}>
                <span aria-hidden="true">+</span><strong>{t("调试打点")}</strong>
              </button>
            </aside>
            <XYChart key={JSON.stringify([panelScope,session,cacheVersion,cmPadding,curves.map(s=>[s.key,s.id])])}
              frames={timeline} previous={previous} cutoff={cutoff} end={end} now={now} cmPadding={cmPadding}
              series={curves} paused={!!frozen} focus={liveFocus} a={aFrame} b={bFrame} events={shownEvents}
              onPick={pick} samples={visible} index={indexFor} onCursor={moveCursor} onMark={marking && markCurve && !busy ? addPoint : undefined}
              frameCount={windowFrames} firstFrameIndex={start} onZoom={zoomFrames}
              onPan={frozen && available>windowFrames ? panFrames : undefined}
              onResetZoom={activeViewport ? ()=>setViewport(undefined) : undefined}/>
          </section>
          <InfoTable series={tableCurves} paused={!!frozen} a={aFrame} b={bFrame} selected={curve?.key} busy={busy} index={indexFor}
            latest={item=>history.current.latest(session,item.id)} onSelect={selectCurve}
            onColor={(item,color)=>changeCurve(item,(call,field)=>({...call,series:{...call.series,[field]:{...call.series?.[field],color}}}))}
            onRemovePoint={(item,value)=>changeCurve(item,(call,field)=>({...call,points:{...call.points,[field]:item.points.filter(point=>point!==value)}}))}/>
          </section>
        </main>
      </div>}
      {panel && fieldChoice && fieldSchema && <FieldDialog name={fieldChoice.Interface} schema={fieldSchema}
        selected={selectedFields(panel,fieldChoice,fieldSchema)} busy={busy} close={()=>setFieldTarget(undefined)}
        objects={panel.calls.filter(call=>interfaceKey(call)===interfaceKey(fieldChoice) && call.Session===project?.session && findMember(call,projectMembers))
          .map(call=>({call,label:memberLabel(call,projectMembers)}))}
        save={saveFields}/>}
      {(settings || nameAction) && (
        <dialog ref={dialogRef} className="modal-host" aria-labelledby="dialog-title"
          onCancel={e=>{e.preventDefault();closeDialog();}}
          onKeyDown={e=>{
            if(e.key!=="Tab") return;
            const controls=e.currentTarget.querySelectorAll<HTMLElement>("button:enabled, select:enabled, input:enabled");
            const first=controls[0], last=controls[controls.length-1];
            if(e.shiftKey && document.activeElement===first) {e.preventDefault();last?.focus();}
            if(!e.shiftKey && document.activeElement===last) {e.preventDefault();first?.focus();}
          }}
          onMouseDown={(e) => {
            if (e.target === e.currentTarget) closeDialog();
          }}
        >
          <form
            className="debug-dialog"
            onSubmit={(e) => {
              e.preventDefault();
              void act(async () => {
                if (settings) {
                  if(Number(port)!==ws?.port) {
                    if(project) history.current.directories.delete(project.session);
                    update(await api.port(Number(port)));
                  }
                  if(project) {
                    const endpointChanged=project.activation.IP!==targetIP || project.activation.Port!==Number(targetPort);
                    const framesChanged=panel && configuredFrames!==displayDraft.frames;
                    if(endpointChanged || framesChanged) await persist(
                      panels.map(item=>framesChanged && item.id===panel?.id ? {...item,windowFrames:displayDraft.frames} : item),
                      endpointChanged ? {IP:targetIP,Port:Number(targetPort)} : undefined
                    );
                  }
                  setCmPadding(Number(paddingDraft));
                  localStorage.setItem("csd-cm-padding",String(Number(paddingDraft)));
                  setSession(displayDraft.session);
                  if(displayDraft.session!==sessionChoice) setFocus(undefined);
                  setRefreshHz(displayDraft.hz);
                  refreshInterval.current=1000/displayDraft.hz;
                  localStorage.setItem("csd-refresh-hz",String(displayDraft.hz));
                } else if (nameAction === "new") {
                  const id = crypto.randomUUID();
                  await persist([...panels, { id, name: windowName.trim(), calls: [] }]);
                  setActive(id);
                } else
                  await persist(
                    panels.map((p) => (p.id === active ? { ...p, name: windowName.trim() } : p)),
                  );
                closeDialog();
              });
            }}
          >
            <h2 id="dialog-title">{settings ? t("调试器设置") : nameAction === "new" ? t("添加数据窗口") : t("重命名窗口")}</h2>
            {settings ? <>
            <fieldset className="settings-group"><legend>{t("绘图与会话")}</legend>
              <label>{t("窗口帧数")}<input aria-label={t("窗口帧数")} type="number" required min="2" step="1"
                value={displayDraft.frames || ""} onChange={e=>setDisplayDraft({...displayDraft,frames:+e.target.value})}/></label>
              <label>{t("数据会话")}<select disabled={!!frozen} value={displayDraft.session}
                onChange={e=>setDisplayDraft({...displayDraft,session:e.target.value})}>
                <option value="">{t("自动选择当前会话")}</option>
                {sessions.map(id=><option key={id} value={id}>{id}</option>)}
              </select></label>
              <label>{t("绘图刷新上限")}<select value={displayDraft.hz} onChange={e=>setDisplayDraft({...displayDraft,hz:+e.target.value})}>
                {[10,30,60,120,240].map(n=><option key={n} value={n}>{n} Hz</option>)}
              </select></label>
              <label>{t("位置与长度轴每端留白（cm）")}<input type="number" min="0" step="any" required value={paddingDraft} onChange={e=>setPaddingDraft(e.target.value)}/>
              </label>
            </fieldset>
            <fieldset className="settings-group"><legend>{t("网络连接")}</legend>
              <label>{t("本机监听端口")}<input required type="number" min="1" max="65535" value={port} onChange={e=>setPort(e.target.value)}/>
              </label>
            {project && (
              <>
                <label>{t("游戏发送目标 IPv4")}<input
                    required
                    value={targetIP}
                    onChange={(e) => setTargetIP(e.target.value.trim())}
                  />
                </label>
                <label>{t("游戏发送目标端口")}<input
                    type="number"
                    required
                    min="1"
                    max="65535"
                    value={targetPort}
                    onChange={(e) => setTargetPort(e.target.value)}
                  />
                </label>

              </>
            )}
            </fieldset>
            </> : <label>{t("窗口名称")}<input required maxLength={48} value={windowName} onChange={e=>setWindowName(e.target.value)}/>
            </label>}
            {error && <p role="alert">{error}</p>}
            <div>
              <button type="button" onClick={closeDialog}>{t("取消")}</button>
              <button className="primary" disabled={busy}>{t("确定")}</button>
            </div>
          </form>
        </dialog>
      )}
    </div>
  );
}
