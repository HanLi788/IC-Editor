const dgram = require('node:dgram');
const fs = require('node:fs/promises');
const {randomUUID} = require('node:crypto');

// Match DatabaseSystem.Journal.WAL.Checksum on the UTF-8 bytes the UE file adapter reads.
function sourceStamp(text) {
  const bytes = Buffer.from(text.replace(/^\uFEFF/, ''));
  let a = 1, b = 0;
  for (const byte of bytes) {
    a = (a + byte) % 65521;
    b = (b + a) % 65521;
  }
  return bytes.length + '-' + (b * 65536 + a).toString(16).padStart(8, '0');
}

async function readSession(project) {
  const handle = await fs.open(await project.resolve('Assets/Editor.wal'), 'r');
  try {
    const buffer = Buffer.alloc(2048);
    const {bytesRead} = await handle.read(buffer);
    const text = buffer.toString('utf8', 0, bytesRead);
    const header = JSON.parse(text.slice(0, text.indexOf('\n')).replace(/^\uFEFF/, ''));
    if (header.Format === 'DatabaseSystem.EditorWAL' && header.SchemaVersion === 1 &&
        header.IndexPath === 'Documents.index.json' && typeof header.SessionId === 'string') return header.SessionId;
  } finally { await handle.close(); }
}

function sessionPort(session) {
  let slot = 0;
  for (const byte of Buffer.from(session)) slot = (31 * slot + byte) % 16000;
  return 32000 + slot;
}

function publish(session, batch) {
  if (!session) return Promise.resolve({viewStatus:'unconfirmed'});
  const port = sessionPort(session);
  const id = randomUUID();
  const packet = Buffer.from(JSON.stringify({Id:id, Session:session, Method:'PublishSavedDocuments', Batch:batch}));
  if (packet.length > 65507) return Promise.resolve({viewStatus:'rejected',viewError:'单次同步的文档数量超过传输上限'});
  return new Promise(resolve => {
    const socket = dgram.createSocket('udp4');
    let finished = false;
    let timer;
    function finish(viewStatus, viewError) {
      if (finished) return;
      finished = true;
      clearTimeout(timer);
      socket.close();
      resolve({viewStatus,viewError});
    }
    function timeout(ms) {
      clearTimeout(timer);
      timer = setTimeout(() => finish('unconfirmed'), ms);
    }
    timeout(1500);
    socket.on('error', () => finish('unconfirmed'));
    socket.on('message', (data, peer) => {
      if (peer.address !== '127.0.0.1' || peer.port !== port) return;
      let reply;
      try { reply = JSON.parse(data); } catch { return; }
      if (reply?.Id !== id || reply.Session !== session) return;
      if (reply.Status === 'Received') timeout(30000);
      else if (reply.Status === 'Published' || reply.Status === 'NoChange') finish('published');
      else if (reply.Status === 'Rejected') finish('rejected', reply.Error);
    });
    socket.connect(port, '127.0.0.1', () => socket.send(packet, error => { if (error) finish('unconfirmed'); }));
  });
}

async function publishSavedDocuments(project, files, written={}) {
  const positions = new Map(project.current.documentIndex.Documents.map((entry,i)=>['Assets/'+entry.Path,i+1]));
  const assets = files.filter(file => positions.has(file.path));
  const missing = files.find(file => file.viewOnly && !positions.has(file.path));
  if (missing) {
    for (const file of files.filter(f=>f.viewOnly || positions.has(f.path))) {
      Object.assign(file,{viewStatus:'rejected',viewError:'文档已移出索引：'+missing.path});
    }
    return;
  }
  if (!assets.length) return;
  let receipt;
  try {
    const session = await readSession(project);
    receipt = await publish(session, {
      Index:sourceStamp(project.base.texts.get('Assets/Documents.index.json')),
      Documents:assets.map(file=>({Position:positions.get(file.path),Stamp:sourceStamp(written[file.path] ?? file.text)})),
    });
  } catch (error) {
    receipt = {viewStatus:'unconfirmed',viewError:error.code === 'ENOENT' ? undefined : error.message};
  }
  for (const file of assets) Object.assign(file,receipt);
}

module.exports = {sourceStamp, readSession, sessionPort, publishSavedDocuments};
