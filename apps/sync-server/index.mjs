// Valoric sync relay server
// Port 4647 (valoric + 7 for sync).

import { WebSocketServer } from "ws";

const PORT = Number(process.env.SYNC_PORT ?? 4647);
const HEARTBEAT_INTERVAL = 30_000;

/** @type {Map<WebSocket, { id: string, room: string | null, isAlive: boolean }>} */
const clients = new Map();
/** @type {Map<string, Set<WebSocket>>} */
const rooms = new Map();

const wss = new WebSocketServer({ port: PORT });

wss.on("connection", (ws) => {
  const id = crypto.randomUUID();
  const client = { id, room: null, isAlive: true };
  clients.set(ws, client);

  ws.on("message", (raw) => {
    let msg;
    try {
      msg = JSON.parse(raw.toString());
    } catch {
      return;
    }

    switch (msg.type) {
      case "join":
        leaveRoom(ws);
        client.room = String(msg.room);
        let members = rooms.get(client.room);
        if (!members) {
          members = new Set();
          rooms.set(client.room, members);
        }
        members.add(ws);
        broadcast(client.room, {
          type: "join",
          room: client.room,
          clientId: id,
          data: msg.data,
        }, ws);
        break;
      case "leave":
        leaveRoom(ws);
        break;
      case "event":
        broadcast(client.room, msg, ws);
        break;
      case "presence":
        broadcast(client.room, { ...msg, clientId: id }, ws);
        break;
    }
  });

  ws.on("close", () => {
    leaveRoom(ws);
    clients.delete(ws);
  });

  ws.on("pong", () => {
    client.isAlive = true;
  });
});

function leaveRoom(ws) {
  const c = clients.get(ws);
  if (!c || !c.room) return;
  const room = rooms.get(c.room);
  if (room) {
    room.delete(ws);
    if (room.size === 0) {
      rooms.delete(c.room);
    } else {
      broadcast(c.room, {
        type: "leave",
        room: c.room,
        clientId: c.id,
        data: null,
      });
    }
  }
  c.room = null;
}

function broadcast(room, msg, exclude) {
  if (!room) return;
  const members = rooms.get(room);
  if (!members) return;
  const data = JSON.stringify(msg);
  for (const ws of members) {
    if (ws !== exclude && ws.readyState === ws.OPEN) {
      ws.send(data);
    }
  }
}

setInterval(() => {
  for (const [ws, client] of clients) {
    if (!client.isAlive) {
      ws.terminate();
      continue;
    }
    client.isAlive = false;
    ws.ping();
  }
}, HEARTBEAT_INTERVAL);

console.log(`Valoric sync relay listening on :${PORT}`);
