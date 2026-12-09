import {t} from '../i18n';
export type Scalar = string | number | boolean;
export type Limits = [number, number];
export type Call = {
  Branch: string;
  Interface: string;
  Params: Scalar[];
  Session?: string;
  ObjectId?: number;
  cardId?: string;
  enabled?: boolean;
  recording?: boolean;
  colorOffset?: number;
  field?: string;
  interests?: number[];
  points?: Record<string,number[]>;
  series?: Record<string,{visible?:boolean;color?:string}>;
};
export type Sample = Call & { Id: string };
export type Schema = {
  Result: "number" | "boolean" | "table";
  Unit?: string | null;
  Bounds?: { Min?: number | null; Max?: number | null };
  Fields?: Record<string, Schema>;
  AllowNil?: boolean;
};
export type Catalog = Record<string, Record<string, Schema & { Params: Scalar[][] }>>;
export type Member = { Branch: string; ObjectId: number; Index?: number };
export type InterfaceChoice = Pick<Call,"Branch"|"Interface">;
export const interfaceKey = (choice:InterfaceChoice) => JSON.stringify([choice.Branch,choice.Interface]);

export function branchMembers(branch:string,members:Member[]) {
  return members.filter(member=>member.Branch===branch).sort((a,b)=>
    (a.Index ?? Infinity)-(b.Index ?? Infinity) || a.ObjectId-b.ObjectId);
}

export const findMember=(call:Pick<Call,"Branch"|"ObjectId">,members:Member[])=>
  members.find(member=>member.Branch===call.Branch && member.ObjectId===call.ObjectId);
export const memberLabel=(call:Pick<Call,"Branch"|"ObjectId">,members:Member[])=>{
  const index=findMember(call,members)?.Index;
  return index ? `#${index}` : t("对象");
};
export type Panel = {id:string;name:string;calls:Call[];enabledInterfaces?:string[];
  visibleFields?:Record<string,string[]>;windowFrames?:number};
export const returnFields=(schema:Schema)=>schema.Result==="table" ? Object.keys(schema.Fields ?? {}).sort() : [""];
export function selectedFields(panel:Panel,choice:InterfaceChoice,schema:Schema) {
  const key=interfaceKey(choice);
  const all=returnFields(schema);
  const configured=panel.visibleFields?.[key];
  if(configured) return all.filter(field=>configured.includes(field));
  const legacy=panel.calls.filter(call=>interfaceKey(call)===key && call.enabled!==false);
  return all.filter(field=>!legacy.length || legacy.some(call=>call.series?.[field]?.visible!==false));
}
export const objectKey = (call:Pick<Call,"Session"|"ObjectId">) => JSON.stringify([call.Session,call.ObjectId]);
export const recordsCall = (panel:Panel,call:Call,session:string|undefined) => !!session && call.Session===session &&
  call.ObjectId!==undefined && call.recording!==false &&
    (panel.enabledInterfaces===undefined || panel.enabledInterfaces.includes(interfaceKey(call)));
type Activation = { IP: string; Port: number; Samples: Sample[] };
export type Workspace = {
  root: string;
  port: number;
  revision: string;
  layout: Panel[];
  entered: boolean;
  initialError?: string;
  appliedAfterFrame?: number;
  project: {
    session: string;
    catalog: Catalog;
    activation: Activation;
  } | null;
};
export type Row = {
  Id: string;
  ObjectId: number;
  Value?: number | boolean | null | Record<string, number | boolean | null>;
  Error?: string;
};
export type GameEvent = { Id: number; Name: string; Time: number };
export type Frame = {
  session: string;
  frame: number;
  sequence?: number;
  time: number;
  partial: boolean;
  directory?: Member[];
  eventCatalog?: string[];
  events?: GameEvent[];
  eventStart?:number;
  eventEnd?:number;
  rows: Row[];
};
export type DebuggerApi = {
      init: () => Promise<Workspace>;
      open: (root?:string,choose?:boolean) => Promise<Workspace|null>;
      enter: (identity:{root:string;session:string;revision:string})=>Promise<Workspace>;
      clearCache: () => Promise<void>;
      cacheCleared: (f: () => void) => () => void;
      port: (n: number) => Promise<Workspace>;
      edit: (payload: {
        root: string;
        session: string;
        revision: string;
        layout: Panel[];
        endpoint?: { IP: string; Port: number };
      }) => Promise<Workspace>;
      frames: (f: (v: Frame[]) => void) => () => void;
      workspace: (f: (v: Workspace) => void) => () => void;
      notice: (f: (v: string) => void) => () => void;
};
export const callKey = (c: Call) =>
  JSON.stringify([c.Branch, c.Interface, c.Params, ...(c.Session ? [c.Session, c.ObjectId] : [])]);
export const callName = (c: Call) =>
  c.Interface + "(" + c.Params.map((p) => JSON.stringify(p)).join(", ") + ")";
export function valueText(row?: Row, unit = "") {
  if (row?.Error) return row.Error;
  const value = row?.Value;
  if (value == null || typeof value === "object") return "—";
  if (typeof value === "boolean") return String(value);
  return value.toLocaleString("en-US", { maximumFractionDigits: 3 }) + (unit ? " " + unit : "");
}
export type SampleList<T> = {length:number; at:(index:number)=>T|undefined};
const chunkSize=1024;

export class HistorySeries<T> implements SampleList<T> {
  private readonly identity:(entry:T)=>number;
  private chunks:{start:number;values:T[]}[]=[];
  length=0;

  constructor(identity:(entry:T)=>number) { this.identity=identity; }

  private chunkAt(index:number) {
    let first=0,last=this.chunks.length-1;
    while(first<last) {
      const next=Math.ceil((first+last)/2);
      if(this.chunks[next].start<=index) first=next; else last=next-1;
    }
    return first;
  }

  at(index:number) {
    if(index<0) index+=this.length;
    if(index<0 || index>=this.length) return;
    const chunk=this.chunks[this.chunkAt(index)];
    return chunk.values[index-chunk.start];
  }

  bound(predicate:(entry:T)=>boolean) {
    let first=0,last=this.chunks.length;
    while(first<last) {
      const middle=Math.floor((first+last)/2);
      if(predicate(this.chunks[middle].values.at(-1)!)) last=middle; else first=middle+1;
    }
    const chunk=this.chunks[first];
    if(!chunk) return this.length;
    first=0;last=chunk.values.length;
    while(first<last) {
      const middle=Math.floor((first+last)/2);
      if(predicate(chunk.values[middle])) last=middle; else first=middle+1;
    }
    return chunk.start+first;
  }

  add(entry:T,merge?:(current:T,incoming:T)=>T) {
    const tail=this.chunks.at(-1), key=this.identity(entry);
    if(!tail || key>this.identity(tail.values.at(-1)!)) {
      if(tail && tail.values.length<chunkSize) tail.values.push(entry);
      else this.chunks.push({start:this.length,values:[entry]});
      this.length++;
      return;
    }
    const position=this.bound(item=>this.identity(item)>=key);
    const index=this.chunkAt(position), chunk=this.chunks[index];
    const offset=position-chunk.start;
    if(this.identity(chunk.values[offset])===key) {
      if(merge) chunk.values[offset]=merge(chunk.values[offset],entry);
      return;
    }
    chunk.values.splice(offset,0,entry);
    this.length++;
    for(let i=index+1;i<this.chunks.length;i++) this.chunks[i].start++;
    if(chunk.values.length>chunkSize*2) {
      this.chunks.splice(index+1,0,{start:chunk.start+chunkSize,values:chunk.values.splice(chunkSize)});
    }
  }

  slice(start=0,end=this.length) {
    const result:T[]=[];
    const limit=Math.min(end,this.length);
    if(start>=limit) return result;
    for(let index=this.chunkAt(start);index<this.chunks.length;index++) {
      const {start:offset,values}=this.chunks[index];
      if(offset>=limit) break;
      result.push(...values.slice(Math.max(0,start-offset),limit-offset));
    }
    return result;
  }
}

type EventHistory = {now:number;names:Set<string>;events:HistorySeries<GameEvent>};
type Directory = {frame:number;members:Member[];received:number};

function mergeFrame(current:Frame,incoming:Frame):Frame {
  if(!!current.events===!!incoming.events) return current;
  const sample=current.events ? incoming : current;
  const eventFrame=current.events ? current : incoming;
  return {...sample,eventStart:eventFrame.eventStart,eventEnd:eventFrame.eventEnd};
}

export class History {
  directories = new Map<string,Directory>();
  sessions = new Map<string, HistorySeries<Frame>>();
  eventStreams = new Map<string, EventHistory>();
  private latestSamples=new Map<string,Map<string,Frame>>();
  private memberHistory=new Map<string,HistorySeries<Directory>>();

  latest(session:string,id:string) {return this.latestSamples.get(session)?.get(id);}
  indexAt(sample:Frame,call:Pick<Call,"Branch"|"ObjectId">) {
    const directories=this.memberHistory.get(sample.session);
    if(!directories) return;
    const index=directories.bound(directory=>directory.frame>sample.frame)-1;
    if(index<0) return;
    return findMember(call,directories.at(index)!.members)?.Index;
  }

  private addDirectory(session:string,directory:Directory) {
    let directories=this.memberHistory.get(session);
    if(!directories) {directories=new HistorySeries(item=>item.frame);this.memberHistory.set(session,directories);}
    directories.add(directory);
  }

  add(batch: Frame[]) {
    for (const frame of batch) {
      let stream = this.eventStreams.get(frame.session);
      if (!stream) {
        stream = {now:0,names:new Set(),events:new HistorySeries(item=>item.Id)};
        this.eventStreams.set(frame.session, stream);
      }
      if (frame.directory) {
        const directory={frame:frame.frame,members:frame.directory,received:Date.now()};
        if ((this.directories.get(frame.session)?.frame ?? -1) < frame.frame)
          this.directories.set(frame.session,directory);
        this.addDirectory(frame.session,directory);
      } else if (frame.eventCatalog) {
        for (const name of frame.eventCatalog) stream.names.add(name);
      } else if (frame.events) {
        if(!frame.events.length) continue;
        stream.now=Math.max(stream.now,frame.time);
        let first=Infinity,last=frame.time;
        for(const event of frame.events) {
          stream.events.add(event);
          stream.names.add(event.Name);
          stream.now=Math.max(stream.now,event.Time);
          first=Math.min(first,event.Time);
          last=Math.max(last,event.Time);
        }
        this.addFrame({...frame,eventStart:first,eventEnd:last});
      } else {
        stream.now=Math.max(stream.now,frame.time);
        this.addFrame(frame);
        let byId=this.latestSamples.get(frame.session);
        if(!byId) {byId=new Map();this.latestSamples.set(frame.session,byId);}
        for(const row of frame.rows) {
          if((byId.get(row.Id)?.frame ?? -1)<frame.frame) byId.set(row.Id,frame);
        }
      }
    }
  }

  private addFrame(frame:Frame) {
    let frames=this.sessions.get(frame.session);
    if(!frames) {
      frames=new HistorySeries(item=>item.frame);
      this.sessions.set(frame.session,frames);
    }
    frames.add(frame,mergeFrame);
  }

  clearSession(session:string) {
    this.sessions.delete(session);
    this.latestSamples.delete(session);
    this.memberHistory.delete(session);
    const directory=this.directories.get(session);
    if(directory) this.addDirectory(session,directory);
    const stream=this.eventStreams.get(session);
    if(stream) this.eventStreams.set(session,{...stream,now:0,events:new HistorySeries(item=>item.Id)});
  }

  clear() {
    for(const session of this.eventStreams.keys()) this.clearSession(session);
  }
}
