const net = require("node:net");
const { randomUUID } = require("node:crypto");

const maxBytes = 8 * 1024 * 1024;

function sessionPort(session) {
  let slot = 0;
  for (const byte of Buffer.from(session)) slot = (31 * slot + byte) % 12000;
  return 20000 + slot;
}

function submitActivation(session, changes) {
  const id = randomUUID();
  const request = JSON.stringify({ ...changes, id, session }) + "\n";
  if (Buffer.byteLength(request) > maxBytes) throw Error("订阅配置超过传输上限");

  return new Promise((resolve, reject) => {
    const socket = net.createConnection({ host: "127.0.0.1", port: sessionPort(session) });
    const chunks = [];
    let bytes = 0;
    let sent = false;
    const timeout = setTimeout(() => socket.destroy(Error("等待游戏确认超时，请同步工程后重试")), 5000);
    socket.on("close", () => clearTimeout(timeout));
    socket.on("error", error => {
      if (error.code === "ECONNREFUSED") reject(Error("未连接到游戏的订阅服务，请启动支持实时订阅的游戏会话"));
      else reject(Object.assign(error, { deliveryUnknown: sent }));
    });
    socket.on("connect", () => {
      sent = true;
      socket.write(request);
    });
    socket.on("data", chunk => {
      bytes += chunk.length;
      if (bytes > maxBytes) socket.destroy(Error("游戏回执超过传输上限"));
      else chunks.push(chunk);
    });
    socket.on("end", () => {
      try {
        const reply = JSON.parse(Buffer.concat(chunks).toString("utf8"));
        if (reply?.id !== id || reply.session !== session) throw Error("游戏会话已切换，请同步工程后重试");
        if (reply.error) throw Error(reply.error);
        if (!reply.activation || !Number.isSafeInteger(reply.frame) || reply.frame < 0)
          throw Error("游戏回执格式无效");
        resolve(reply);
      } catch (error) {
        reject(error instanceof SyntaxError
          ? Object.assign(Error("游戏连接已关闭，请同步工程后重试"), { deliveryUnknown: sent }) : error);
      }
    });
  });
}

module.exports = { submitActivation };
