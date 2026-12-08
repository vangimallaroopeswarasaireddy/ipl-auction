import { WebSocketServer } from 'ws';
import { verifyAccessToken } from '../utils/crypto.js';
import { loadUserAuthContext } from '../middleware/auth.js';

export function createWebSocketHub({ db, config, logger }) {
  const wss = new WebSocketServer({ noServer: true });
  const rooms = new Map(); // roomId -> Set<WebSocket>
  const clientMeta = new Map(); // ws -> { user, roomIds: Set<string>, alive: boolean, msgWindowStart, msgCount }

  let auctionService = null;

  function setAuctionService(svc) {
    auctionService = svc;
  }

  async function isUserBannedInRoom(roomId, userId) {
    if (!roomId || !userId) return false;
    try {
      const [aucRes, partRes] = await Promise.all([
        db.query('SELECT settings FROM auctions WHERE id = $1 LIMIT 1', [roomId]),
        db.query(
          'SELECT is_banned FROM auction_participants WHERE auction_id = $1 AND user_id = $2 LIMIT 1',
          [roomId, userId]
        ),
      ]);
      const bannedIds = aucRes.rows[0]?.settings?.bannedUserIds;
      if (Array.isArray(bannedIds) && bannedIds.includes(userId)) return true;
      if (partRes.rows[0]?.is_banned) return true;
    } catch {
      return false;
    }
    return false;
  }

  async function syncOnlineStatus(roomId, userId, online) {
    if (!roomId || !userId) return;
    try {
      await db.query(
        `UPDATE auction_participants
         SET is_online = $3
         WHERE auction_id = $1 AND user_id = $2 AND is_bot = FALSE`,
        [roomId, userId, Boolean(online)]
      );
    } catch {
      /* ignore presence sync failure on transient shutdown */
    }
  }

  function joinRoomSocket(ws, roomId) {
    if (!roomId) return;
    if (!rooms.has(roomId)) rooms.set(roomId, new Set());
    rooms.get(roomId).add(ws);
    clientMeta.get(ws)?.roomIds.add(roomId);
  }

  function leaveAllRooms(ws) {
    const meta = clientMeta.get(ws);
    if (!meta) return;
    for (const rId of meta.roomIds) {
      const set = rooms.get(rId);
      if (set) {
        set.delete(ws);
        const stillConnected = Array.from(set).some(
          (other) => clientMeta.get(other)?.user?.id === meta.user?.id
        );
        if (!stillConnected && meta.user?.id) {
          void syncOnlineStatus(rId, meta.user.id, false);
        }
        if (set.size === 0) rooms.delete(rId);
      }
    }
    clientMeta.delete(ws);
  }

  function broadcastToRoom(roomId, payload) {
    const clients = rooms.get(roomId);
    if (!clients || clients.size === 0) return;
    const raw = JSON.stringify(payload);
    for (const ws of clients) {
      if (ws.readyState === 1) {
        ws.send(raw);
      }
    }
  }

  function getStats() {
    return {
      connectedClients: clientMeta.size,
      activeRoomsSubscribed: rooms.size,
    };
  }

  async function handleUpgrade(request, socket, head) {
    try {
      const url = new URL(request.url, `http://${request.headers.host || 'localhost'}`);
      if (url.pathname !== '/ws') {
        socket.write('HTTP/1.1 404 Not Found\r\n\r\n');
        socket.destroy();
        return;
      }

      const token = url.searchParams.get('token') || '';
      if (!token) {
        socket.write('HTTP/1.1 401 Unauthorized\r\n\r\n');
        socket.destroy();
        return;
      }

      const decoded = verifyAccessToken(token, config);
      const user = await loadUserAuthContext(db, decoded.sub);
      if (!user) {
        socket.write('HTTP/1.1 401 Unauthorized\r\n\r\n');
        socket.destroy();
        return;
      }

      wss.handleUpgrade(request, socket, head, (ws) => {
        wss.emit('connection', ws, request, user, url.searchParams.get('roomId'));
      });
    } catch {
      socket.write('HTTP/1.1 401 Unauthorized\r\n\r\n');
      socket.destroy();
    }
  }

  wss.on('connection', async (ws, _req, user, initialRoomId) => {
    clientMeta.set(ws, {
      user,
      roomIds: new Set(),
      alive: true,
      msgWindowStart: Date.now(),
      msgCount: 0,
    });

    ws.on('pong', () => {
      const m = clientMeta.get(ws);
      if (m) m.alive = true;
    });

    if (initialRoomId) {
      if (await isUserBannedInRoom(initialRoomId, user.id)) {
        if (ws.readyState === 1) {
          ws.send(JSON.stringify({ type: 'error', code: 'BANNED', error: 'You are banned from this room.' }));
        }
        ws.close(4003, 'Banned from room');
        return;
      }
      joinRoomSocket(ws, initialRoomId);
      await syncOnlineStatus(initialRoomId, user.id, true);
      if (auctionService) {
        const snap = await auctionService.getAuctionSnapshot(initialRoomId).catch(() => null);
        if (snap && ws.readyState === 1) {
          ws.send(JSON.stringify({ type: 'room:snapshot', roomId: initialRoomId, serverTime: Date.now(), data: snap }));
        }
      }
    }

    ws.on('message', async (rawBuf) => {
      const meta = clientMeta.get(ws);
      if (!meta) return;

      // Per-socket frame rate limiting (max 60 messages per 10s)
      const now = Date.now();
      if (now - meta.msgWindowStart > 10_000) {
        meta.msgWindowStart = now;
        meta.msgCount = 0;
      }
      meta.msgCount += 1;
      if (meta.msgCount > 60) {
        ws.send(JSON.stringify({ type: 'error', code: 'RATE_LIMIT', error: 'Too many WebSocket messages' }));
        return;
      }

      let msg;
      try {
        msg = JSON.parse(rawBuf.toString('utf8'));
      } catch {
        return;
      }

      try {
        if (msg.type === 'ping') {
          ws.send(JSON.stringify({ type: 'pong', serverTime: Date.now() }));
          return;
        }
        if (msg.type === 'room:join' && msg.roomId) {
          if (await isUserBannedInRoom(msg.roomId, meta.user.id)) {
            ws.send(JSON.stringify({ type: 'error', code: 'BANNED', error: 'You are banned from this room.' }));
            return;
          }
          joinRoomSocket(ws, msg.roomId);
          await syncOnlineStatus(msg.roomId, meta.user.id, true);
          if (auctionService) {
            const snap = await auctionService.getAuctionSnapshot(msg.roomId);
            if (snap) {
              ws.send(JSON.stringify({ type: 'room:snapshot', roomId: msg.roomId, serverTime: Date.now(), data: snap }));
            }
          }
          return;
        }
        if (msg.type === 'bid:place' && msg.roomId && auctionService) {
          await auctionService.placeBid({
            roomId: msg.roomId,
            userId: meta.user.id,
            amount: msg.amount,
            clientRequestId: msg.clientRequestId,
          });
          return;
        }
        if (msg.type === 'lot:pass' && msg.roomId && auctionService) {
          await auctionService.votePass({ roomId: msg.roomId, userId: meta.user.id });
          return;
        }
        if (msg.type === 'chat:send' && msg.roomId && msg.text && auctionService) {
          await auctionService.sendChatMessage({
            roomId: msg.roomId,
            user: meta.user,
            text: msg.text,
          });
        }
      } catch (err) {
        if (ws.readyState === 1) {
          ws.send(
            JSON.stringify({
              type: 'error',
              code: err?.code || 'WS_ACTION_ERROR',
              error: err?.message || 'Action rejected',
            })
          );
        }
        logger?.warn('WebSocket action error', { userId: meta.user.id, error: err?.message });
      }
    });

    ws.on('close', () => leaveAllRooms(ws));
    ws.on('error', () => leaveAllRooms(ws));
  });

  const heartbeatInterval = setInterval(() => {
    for (const [ws, meta] of clientMeta.entries()) {
      if (!meta.alive) {
        leaveAllRooms(ws);
        ws.terminate();
        continue;
      }
      meta.alive = false;
      ws.ping();
    }
  }, 30_000);
  if (heartbeatInterval.unref) heartbeatInterval.unref();

  const closeAll = () => {
    clearInterval(heartbeatInterval);
    for (const ws of clientMeta.keys()) {
      ws.close();
    }
    wss.close();
  };

  return {
    wss,
    handleUpgrade,
    broadcastToRoom,
    setAuctionService,
    getStats,
    closeAll,
  };
}
