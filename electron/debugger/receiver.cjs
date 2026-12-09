const dgram = require("node:dgram");
const integer = (n) => Number.isSafeInteger(n) && n > 0;
const kinds = ["Directory", "Samples", "EventCatalog", "Events"];
const eventName = (name) => typeof name === "string" && name.length > 0 && name.length <= 256;
function decode(bytes) {
  if (bytes.length > 65507) return null;
  let p;
  try {
    p = JSON.parse(bytes);
  } catch {
    return null;
  }
  if (
    !p ||
    (p.Version !== 1 && !(p.Version === 2 && kinds.includes(p.Kind))) ||
    typeof p.Session !== "string" ||
    !p.Session.length ||
    p.Session.length > 160 ||
    !integer(p.Frame) ||
    (p.Sequence !== undefined && !integer(p.Sequence)) ||
    !integer(p.Part) ||
    p.Part > 4096 ||
    typeof p.Last !== "boolean" ||
    !Number.isFinite(p.Time) ||
    p.Time < 0 ||
    !Array.isArray(p[p.Version === 1 ? "Samples" : p.Kind]) ||
    p[p.Version === 1 ? "Samples" : p.Kind].length > 2048
  )
    return null;
  if (p.Version === 2 && p.Kind === "Directory")
    return p.Directory.every(
      (r) => r && typeof r.Branch === "string" && r.Branch.length && integer(r.ObjectId) &&
        (r.Index===undefined || integer(r.Index)),
    )
      ? p
      : null;
  if (p.Version === 2 && p.Kind === "EventCatalog") return p.EventCatalog.every(eventName) ? p : null;
  if (p.Version === 2 && p.Kind === "Events")
    return p.Events.every(row => row && integer(row.Id) && eventName(row.Name) && Number.isFinite(row.Time) && row.Time >= 0)
      ? p
      : null;
  for (const row of p.Samples) {
    if (
      !row ||
      typeof row.Id !== "string" ||
      !row.Id.length ||
      row.Id.length > 128 ||
      !integer(row.ObjectId)
    )
      return null;
    if (
      !(
        row.Value === null ||
        typeof row.Value === "boolean" ||
        Number.isFinite(row.Value) ||
        (p.Version === 2 &&
          row.Value &&
          typeof row.Value === "object" &&
          !Array.isArray(row.Value) &&
          Object.values(row.Value).every(
            (v) => v === null || typeof v === "boolean" || Number.isFinite(v),
          )) ||
        ["CallFailed", "InvalidResult"].includes(row.Error)
      )
    )
      return null;
  }
  return p;
}
class Assembler {
  waiting = new Map();
  recent = new Map();
  ready = [];
  push(p, now = Date.now()) {
    const kind = p.Version === 1 ? "Samples" : p.Kind;
    const key = JSON.stringify([p.Session, p.Frame, kind]);
    if (this.recent.has(key)) return;
    let frame = this.waiting.get(key);
    if (!frame) {
      if (this.waiting.size >= 256) this.finish(this.waiting.keys().next().value);
      frame = {
        kind,
        session: p.Session,
        frame: p.Frame,
        sequence: p.Sequence,
        time: p.Time,
        parts: new Map(),
        last: 0,
        start: now,
      };
      this.waiting.set(key, frame);
    }
    if (frame.time !== p.Time || frame.sequence !== p.Sequence || frame.parts.has(p.Part) || (frame.last && p.Part > frame.last)) return;
    frame.parts.set(p.Part, p[kind]);
    if (p.Last) frame.last = p.Part;
    if (frame.last && frame.parts.size === frame.last) this.finish(key);
  }
  finish(key) {
    const f = this.waiting.get(key);
    this.waiting.delete(key);
    this.recent.set(key, true);
    if (this.recent.size > 8192) this.recent.delete(this.recent.keys().next().value);
    const rows = [...f.parts.keys()].sort((a, b) => a - b).flatMap((n) => f.parts.get(n));
    const partial = !f.last || f.last !== f.parts.size;
    if (partial && (f.kind === "Directory" || f.kind === "EventCatalog")) return;
    this.ready.push({
      session: f.session,
      frame: f.frame,
      sequence: f.sequence,
      time: f.time,
      partial,
      rows: f.kind === "Samples" ? rows : [],
      ...(f.kind === "Directory" ? { directory: rows } : {}),
      ...(f.kind === "EventCatalog" ? { eventCatalog: rows } : {}),
      ...(f.kind === "Events" ? { events: rows } : {}),
    });
  }

  clear() {
    for (const key of this.waiting.keys()) this.recent.set(key, true);
    while (this.recent.size > 8192) this.recent.delete(this.recent.keys().next().value);
    this.waiting.clear();
    this.ready.length=0;
  }
  drain(now = Date.now()) {
    for (const [key, f] of this.waiting) if (now - f.start >= 220) this.finish(key);
    return this.ready.splice(0);
  }
}
class Receiver {
  constructor(onError) {
    this.onError = onError;
    this.buffer = new Assembler();
    this.port = 0;
    this.invalid = 0;
  }
  async listen(port) {
    if (!integer(port) || port > 65535) throw Error("端口必须为 1–65535");
    if (this.port === port && this.socket) return;
    const s = dgram.createSocket("udp4");
    await new Promise((resolve, reject) => {
      function fail(err) {
        s.close();
        reject(err);
      }
      s.once("error", fail);
      s.bind(port, "0.0.0.0", () => {
        s.off("error", fail);
        resolve();
      });
    });
    this.close();
    this.socket = s;
    this.port = port;
    this.invalid = 0;
    s.on("error", (e) => this.onError(e.message));
    s.on("message", (bytes) => {
      const p = decode(bytes);
      if (p) this.buffer.push(p);
      else this.invalid++;
    });
  }
  close() {
    if (this.socket) this.socket.close();
    this.socket = null;
    this.port = 0;
  }
}
module.exports = { Assembler, Receiver, decode };
