import crypto from 'node:crypto';
import { WebSocketServer } from 'ws';
import { verifyAccessToken } from '../utils/crypto.js';
import { loadUserAuthContext } from '../middleware/auth.js';

export function createWebSocketHub({ db, config, logger, nowFn = () => Date.now() }) {
  const wss = new WebSocketServer({ noServer: true, maxPayload: 64 * 1024 });
  wss.on('error', (err) => {
    logger?.warn('WebSocketServer error', { error: err?.message || String(err) });
  });
  const rooms = new Map(); // roomId -> Set<WebSocket>
  const clientMeta = new Map(); // ws -> { connectionId, user, platform, tokenExpMs, roomIds: Set<string>, alive, lastPongAt, lastDbLeaseAt, closing, msgWindowStart, msgCount }
  const activityListeners = new Set();
  const closeHooks = new Set();

  const instanceId = config.instanceId || `srv_${crypto.randomUUID().slice(0, 8)}`;
  const heartbeatIntervalMs = Math.max(100, Number(config.wsHeartbeatIntervalMs || 10_000));
  const heartbeatTimeoutMs = Math.max(200, Number(config.wsHeartbeatTimeoutMs || 25_000));
  const connectionLeaseMs = Math.max(500, Number(config.wsConnectionLeaseMs || 45_000));
  const leaseSyncIntervalMs = Math.max(500, Number(config.wsLeaseSyncIntervalMs || 10_000));

  let auctionService = null;
  let shuttingDown = false;

  function setAuctionService(svc) {
    auctionService = svc;
  }

  function subscribeActivity(listener) {
    if (typeof listener !== 'function') return () => {};
    activityListeners.add(listener);
    return () => activityListeners.delete(listener);
  }

  function notifyGlobalActivity(eventInfo = {}) {
    for (const listener of activityListeners) {
      try {
        listener(eventInfo);
      } catch {
        // Ignore subscriber errors
      }
    }
  }

  function onClose(hook) {
    if (typeof hook !== 'function') return () => {};
    closeHooks.add(hook);
    return () => closeHooks.delete(hook);
  }

  const STAFF_WS_ROLES = ['super_admin', 'admin', 'moderator'];

  async function checkRoomJoinEligibility(roomId, user) {
    const userId = user?.id;
    if (!roomId || !userId) {
      return {
        ok: false,
        closeCode: 4004,
        code: 'NOT_FOUND',
        error: 'Auction room not found.',
      };
    }

    try {
      const res = await db.query(
        `SELECT a.id, a.status, a.is_public, a.host_user_id, a.created_by_user_id, a.settings,
                ap.id AS participant_id, ap.is_banned
         FROM auctions a
         LEFT JOIN auction_participants ap
           ON ap.auction_id = a.id AND ap.user_id = $2 AND ap.is_bot = FALSE
         WHERE a.id = $1
         LIMIT 1`,
        [roomId, userId]
      );
      const row = res.rows[0];
      if (!row) {
        return {
          ok: false,
          closeCode: 4004,
          code: 'NOT_FOUND',
          error: 'Auction room not found.',
        };
      }

      const bannedIds = row.settings?.bannedUserIds;
      if (row.is_banned || (Array.isArray(bannedIds) && bannedIds.includes(userId))) {
        return {
          ok: false,
          closeCode: 4003,
          code: 'BANNED',
          error: 'You are banned from this room.',
        };
      }

      if (row.status === 'expired' || row.status === 'offline') {
        return {
          ok: false,
          closeCode: 4010,
          code: 'ROOM_EXPIRED',
          roomStatus: row.status,
          error: 'This auction room expired due to inactivity or creator offline timeout.',
        };
      }
      if (row.status === 'cancelled') {
        return {
          ok: false,
          closeCode: 4010,
          code: 'ROOM_CANCELLED',
          roomStatus: row.status,
          error: 'This auction room was closed by the host.',
        };
      }
      if (row.is_public === false && row.status !== 'waiting') {
        const isHostOrCreator =
          row.host_user_id === userId || row.created_by_user_id === userId;
        const isStaff =
          Array.isArray(user?.roles) && user.roles.some((r) => STAFF_WS_ROLES.includes(r));
        if (!isHostOrCreator && !row.participant_id && !isStaff) {
          return {
            ok: false,
            closeCode: 4003,
            code: 'PRIVATE_ROOM',
            error: 'This is a private auction room. Only participants can connect.',
          };
        }
      }
      return { ok: true, auction: row };
    } catch (err) {
      logger?.warn('WebSocket room eligibility check failed', { roomId, userId, error: err?.message });
      return {
        ok: false,
        closeCode: 4000,
        code: 'ELIGIBILITY_CHECK_FAILED',
        error: 'Unable to verify room access right now. Please retry.',
      };
    }
  }

  function joinRoomSocket(ws, roomId) {
    if (!roomId) return;
    if (!rooms.has(roomId)) rooms.set(roomId, new Set());
    rooms.get(roomId).add(ws);
    clientMeta.get(ws)?.roomIds.add(roomId);
  }

  async function registerDbConnection({ meta, roomId, now }) {
    const connKey = `${meta.connectionId}:${roomId}`;
    const expiresAt = new Date(now + connectionLeaseMs);
    const seenAt = new Date(now);
    try {
      await db.query(
        `INSERT INTO room_connections (
           connection_id, auction_id, user_id, instance_id, platform, connected_at, last_seen_at, expires_at
         ) VALUES ($1, $2, $3, $4, $5, $6, $6, $7)
         ON CONFLICT (connection_id) DO UPDATE SET
           last_seen_at = EXCLUDED.last_seen_at,
           expires_at = EXCLUDED.expires_at,
           instance_id = EXCLUDED.instance_id,
           platform = EXCLUDED.platform`,
        [connKey, roomId, meta.user.id, instanceId, meta.platform || 'web', seenAt, expiresAt]
      );
      return true;
    } catch (err) {
      if (!shuttingDown) {
        logger?.error('Failed to register DB room connection', {
          roomId,
          userId: meta.user?.id,
          error: err?.message,
        });
      }
      return false;
    }
  }

  async function removeDbConnection(connId, roomId) {
    try {
      await db.query(`DELETE FROM room_connections WHERE connection_id = $1`, [`${connId}:${roomId}`]);
    } catch {
      /* ignore transient delete failure on teardown */
    }
  }

  async function handleJoinRoom(ws, roomId, { closeOnReject = false } = {}) {
    const meta = clientMeta.get(ws);
    if (!meta || meta.closing || !roomId) return;

    const eligibility = await checkRoomJoinEligibility(roomId, meta.user);
    if (meta.closing || ws.readyState !== 1) return;
    if (!eligibility.ok) {
      if (ws.readyState === 1) {
        ws.send(
          JSON.stringify({
            type: eligibility.code === 'ROOM_EXPIRED' ? 'room:expired' : 'error',
            code: eligibility.code,
            status: eligibility.roomStatus,
            roomId,
            error: eligibility.error,
          })
        );
      }
      if (closeOnReject) {
        ws.close(eligibility.closeCode || 4010, eligibility.error);
      }
      return;
    }

    const now = nowFn();
    const registered = await registerDbConnection({ meta, roomId, now });
    if (!registered) {
      if (ws.readyState === 1) {
        ws.send(JSON.stringify({ type: 'error', code: 'PRESENCE_DB_ERROR', error: 'Unable to track room connection.' }));
      }
      if (closeOnReject && ws.readyState === 1) ws.close(4000, 'Connection tracking error');
      return;
    }
    if (meta.closing || ws.readyState !== 1) {
      await removeDbConnection(meta.connectionId, roomId);
      return;
    }

    let snap = null;
    if (auctionService?.handleUserConnected) {
      const res = await auctionService
        .handleUserConnected({ roomId, userId: meta.user.id, now })
        .catch((err) => {
          logger?.warn('handleUserConnected failed', { roomId, userId: meta.user.id, error: err?.message });
          return null;
        });
      if (res?.rejected) {
        await removeDbConnection(meta.connectionId, roomId);
        if (ws.readyState === 1) {
          ws.send(
            JSON.stringify({
              type: 'room:expired',
              code: 'ROOM_EXPIRED',
              status: res.status || 'expired',
              roomId,
              error: 'This auction room is closed.',
            })
          );
        }
        if (closeOnReject) ws.close(4010, 'Room expired');
        return;
      }
      snap = res?.snapshot || null;
    }

    if (meta.closing || ws.readyState !== 1) {
      await removeDbConnection(meta.connectionId, roomId);
      if (meta.user?.id && auctionService?.handleUserDisconnected) {
        await auctionService.handleUserDisconnected({
          roomId,
          userId: meta.user.id,
          immediateOffline: false,
          reason: 'early_close',
          now: nowFn(),
        }).catch(() => {});
      }
      return;
    }

    joinRoomSocket(ws, roomId);

    if (!snap && auctionService) {
      snap = await auctionService.getAuctionSnapshot(roomId).catch(() => null);
    }
    if (snap && ws.readyState === 1 && !meta.closing) {
      ws.send(
        JSON.stringify({
          type: 'room:snapshot',
          roomId,
          serverTime: snap.serverTime || nowFn(),
          data: snap,
        })
      );
    }
  }

  async function leaveAllRooms(ws, { immediateOffline = false, reason = 'disconnect' } = {}) {
    const meta = clientMeta.get(ws);
    if (!meta || meta.closing) return;
    meta.closing = true;
    const roomIds = Array.from(meta.roomIds);
    meta.roomIds.clear();

    for (const rId of roomIds) {
      const set = rooms.get(rId);
      if (set) {
        set.delete(ws);
        if (set.size === 0) rooms.delete(rId);
      }
    }
    clientMeta.delete(ws);

    if (shuttingDown || reason === 'server_shutdown') {
      return;
    }

    const now = nowFn();
    for (const rId of roomIds) {
      await removeDbConnection(meta.connectionId, rId);
      if (meta.user?.id && auctionService?.handleUserDisconnected) {
        await auctionService
          .handleUserDisconnected({
            roomId: rId,
            userId: meta.user.id,
            immediateOffline,
            reason,
            now,
          })
          .catch(() => {});
      }
    }
  }

  function broadcastToRoom(roomId, payload) {
    notifyGlobalActivity({ type: payload?.type || 'room:updated', roomId });
    const clients = rooms.get(roomId);
    if (!clients || clients.size === 0) return;
    const raw = JSON.stringify(payload);
    for (const ws of clients) {
      if (ws.readyState === 1) {
        ws.send(raw);
      }
    }
  }

  function closeRoomSockets(roomId, payload = {}) {
    notifyGlobalActivity({ type: 'room:expired', roomId });
    const clients = rooms.get(roomId);
    const frame = JSON.stringify({
      type: 'room:expired',
      roomId,
      serverTime: nowFn(),
      data: payload,
    });
    if (clients) {
      for (const ws of Array.from(clients)) {
        const meta = clientMeta.get(ws);
        if (meta) {
          meta.roomIds.delete(roomId);
        }
        clients.delete(ws);
        try {
          if (ws.readyState === 1) {
            ws.send(frame);
            ws.close(4010, payload?.reason === 'creator_offline' ? 'Creator offline timeout' : 'Room expired');
          }
        } catch {
          // Ignore socket send/close error
        }
      }
      rooms.delete(roomId);
    }
    void db.query(`DELETE FROM room_connections WHERE auction_id = $1`, [roomId]).catch(() => {});
  }

  function closeUserRoomSockets(roomId, userId, { reason = 'kicked', code = 4003 } = {}) {
    if (!roomId || !userId) return;
    const clients = rooms.get(roomId);
    if (!clients || clients.size === 0) return;
    for (const ws of Array.from(clients)) {
      const meta = clientMeta.get(ws);
      if (meta?.user?.id !== userId) continue;
      meta.roomIds.delete(roomId);
      clients.delete(ws);
      try {
        if (ws.readyState === 1) {
          ws.close(code, reason);
        }
      } catch {
        // Ignore close error
      }
    }
    if (clients.size === 0) rooms.delete(roomId);
  }

  function getStats() {
    return {
      instanceId,
      connectedClients: clientMeta.size,
      activeRoomsSubscribed: rooms.size,
    };
  }

  function isAllowedWsOrigin(origin, hostHeader) {
    if (!origin) return true;
    if (Array.isArray(config.corsOrigins) && config.corsOrigins.includes(origin)) {
      return true;
    }
    try {
      const originHost = new URL(origin).host.toLowerCase();
      if (hostHeader && originHost === String(hostHeader).toLowerCase()) {
        return true;
      }
      if (config.appBaseUrl && originHost === new URL(config.appBaseUrl).host.toLowerCase()) {
        return true;
      }
    } catch {
      return false;
    }
    if (
      !config.isProd &&
      (config.corsOrigins?.includes('*') ||
        origin.startsWith('http://localhost:') ||
        origin.startsWith('http://127.0.0.1:'))
    ) {
      return true;
    }
    return false;
  }

  async function handleUpgrade(request, socket, head) {
    socket.on('error', () => {
      // Prevent unhandled socket ECONNRESET during upgrade handshakes
    });
    try {
      const origin = request.headers.origin;
      if (origin && !isAllowedWsOrigin(origin, request.headers.host)) {
        if (!socket.destroyed) socket.write('HTTP/1.1 403 Forbidden\r\n\r\n');
        socket.destroy();
        return;
      }

      const url = new URL(request.url, `http://${request.headers.host || 'localhost'}`);
      if (url.pathname !== '/ws') {
        if (!socket.destroyed) socket.write('HTTP/1.1 404 Not Found\r\n\r\n');
        socket.destroy();
        return;
      }

      const token = url.searchParams.get('token') || '';
      if (!token) {
        if (!socket.destroyed) socket.write('HTTP/1.1 401 Unauthorized\r\n\r\n');
        socket.destroy();
        return;
      }

      const decoded = verifyAccessToken(token, config);
      const user = await loadUserAuthContext(db, decoded.sub);
      if (!user) {
        if (!socket.destroyed) socket.write('HTTP/1.1 401 Unauthorized\r\n\r\n');
        socket.destroy();
        return;
      }

      const tokenExpMs = typeof decoded.exp === 'number' ? decoded.exp * 1000 : null;
      const platformHeader = String(url.searchParams.get('platform') || '').trim().toLowerCase();
      const platform = ['web', 'android', 'ios'].includes(platformHeader) ? platformHeader : 'web';

      if (socket.destroyed) return;
      wss.handleUpgrade(request, socket, head, (ws) => {
        wss.emit('connection', ws, request, user, url.searchParams.get('roomId'), {
          tokenExpMs,
          platform,
        });
      });
    } catch {
      if (!socket.destroyed) socket.write('HTTP/1.1 401 Unauthorized\r\n\r\n');
      socket.destroy();
    }
  }

  wss.on('connection', async (ws, _req, user, initialRoomId, connOpts = {}) => {
    const now = nowFn();
    const meta = {
      connectionId: `conn_${crypto.randomUUID()}`,
      user,
      platform: connOpts.platform || 'web',
      tokenExpMs: connOpts.tokenExpMs || null,
      roomIds: new Set(),
      alive: true,
      lastPongAt: now,
      lastDbLeaseAt: now,
      closing: false,
      msgWindowStart: now,
      msgCount: 0,
    };
    clientMeta.set(ws, meta);

    ws.on('pong', () => {
      const m = clientMeta.get(ws);
      if (m) {
        m.alive = true;
        m.lastPongAt = nowFn();
      }
    });

    ws.on('close', () => {
      void leaveAllRooms(ws, { immediateOffline: false, reason: 'ws_close' });
    });
    ws.on('error', () => {
      void leaveAllRooms(ws, { immediateOffline: false, reason: 'ws_error' });
    });

    ws.on('message', async (rawBuf) => {
      const currentMeta = clientMeta.get(ws);
      if (!currentMeta || currentMeta.closing) return;

      const msgNow = nowFn();
      if (msgNow - currentMeta.msgWindowStart > 10_000) {
        currentMeta.msgWindowStart = msgNow;
        currentMeta.msgCount = 0;
      }
      currentMeta.msgCount += 1;
      if (currentMeta.msgCount > 60) {
        ws.send(JSON.stringify({ type: 'error', code: 'RATE_LIMIT', error: 'Too many WebSocket messages' }));
        return;
      }

      let msg;
      try {
        msg = JSON.parse(rawBuf.toString('utf8'));
      } catch {
        return;
      }

      let reqRoomId = null;
      let reqClientRequestId = null;
      try {
        if (msg.type === 'ping') {
          currentMeta.alive = true;
          currentMeta.lastPongAt = msgNow;
          if (currentMeta.roomIds.size > 0 && msgNow - currentMeta.lastDbLeaseAt >= leaseSyncIntervalMs) {
            const seenAt = new Date(msgNow);
            const nextLease = new Date(msgNow + connectionLeaseMs);
            const connIds = Array.from(currentMeta.roomIds).map((rId) => `${currentMeta.connectionId}:${rId}`);
            const placeholders = connIds.map((_, idx) => `$${idx + 3}`).join(', ');
            await db
              .query(
                `UPDATE room_connections SET last_seen_at = $1, expires_at = $2 WHERE connection_id IN (${placeholders})`,
                [seenAt, nextLease, ...connIds]
              )
              .catch(() => {});
            currentMeta.lastDbLeaseAt = msgNow;
          }
          ws.send(JSON.stringify({ type: 'pong', serverTime: msgNow }));
          return;
        }
        reqRoomId = msg.roomId || null;
        reqClientRequestId = msg.clientRequestId || null;
        if (msg.type === 'auth:refresh' && typeof msg.token === 'string' && msg.token.length <= 4096) {
          const decoded = verifyAccessToken(msg.token, config);
          if (decoded.sub !== currentMeta.user.id) {
            throw Object.assign(new Error('Token subject mismatch'), { code: 'UNAUTHORIZED' });
          }
          const refreshedUser = await loadUserAuthContext(db, decoded.sub);
          if (!refreshedUser) {
            throw Object.assign(new Error('Account inactive or invalid'), { code: 'UNAUTHORIZED' });
          }
          currentMeta.user = refreshedUser;
          currentMeta.tokenExpMs = typeof decoded.exp === 'number' ? decoded.exp * 1000 : currentMeta.tokenExpMs;
          currentMeta.alive = true;
          currentMeta.lastPongAt = msgNow;
          return;
        }
        if (msg.type === 'room:join' && typeof msg.roomId === 'string' && msg.roomId) {
          await handleJoinRoom(ws, msg.roomId, { closeOnReject: false });
          return;
        }
        if (msg.type === 'bid:place' && msg.roomId && auctionService) {
          const bidResult = await auctionService.placeBid({
            roomId: msg.roomId,
            userId: currentMeta.user.id,
            amount: msg.amount,
            clientRequestId: msg.clientRequestId,
          });
          if (ws.readyState === 1) {
            ws.send(
              JSON.stringify({
                type: 'bid:ack',
                roomId: msg.roomId,
                clientRequestId: reqClientRequestId,
                serverTime: bidResult?.serverTime || nowFn(),
                data: bidResult,
              })
            );
          }
          return;
        }
        if (msg.type === 'auction:pause' && msg.roomId && auctionService) {
          const pauseResult = await auctionService.togglePause({
            roomId: msg.roomId,
            userId: currentMeta.user.id,
            action: msg.action === 'pause' || msg.action === 'resume' ? msg.action : null,
          });
          if (ws.readyState === 1) {
            ws.send(
              JSON.stringify({
                type: 'pause:ack',
                roomId: msg.roomId,
                clientRequestId: reqClientRequestId,
                serverTime: pauseResult?.serverTime || nowFn(),
                data: pauseResult,
              })
            );
          }
          return;
        }
        if (msg.type === 'lot:pass' && msg.roomId && auctionService) {
          await auctionService.votePass({ roomId: msg.roomId, userId: currentMeta.user.id });
          return;
        }
        if (msg.type === 'chat:send' && typeof msg.roomId === 'string' && msg.roomId && typeof msg.text === 'string' && msg.text.trim() && auctionService) {
          await auctionService.sendChatMessage({
            roomId: msg.roomId,
            user: currentMeta.user,
            text: msg.text,
          });
        }
      } catch (err) {
        if (ws.readyState === 1) {
          ws.send(
            JSON.stringify({
              type: 'error',
              roomId: reqRoomId,
              clientRequestId: reqClientRequestId,
              status: err?.status || 400,
              code: err?.code || 'WS_ACTION_ERROR',
              error: err?.message || 'Action rejected',
            })
          );
        }
        logger?.warn('WebSocket action error', { userId: currentMeta.user.id, error: err?.message });
      }
    });

    if (initialRoomId) {
      await handleJoinRoom(ws, initialRoomId, { closeOnReject: true });
    }
  });

  async function runHeartbeatCheck() {
    if (shuttingDown) return;
    const now = nowFn();
    const expiredTokenSockets = [];
    const staleSockets = [];
    const leaseKeysToRefresh = [];
    const refreshedMetas = [];

    for (const [ws, meta] of clientMeta.entries()) {
      if (meta.closing) continue;

      if (meta.tokenExpMs && now >= meta.tokenExpMs) {
        expiredTokenSockets.push(ws);
        continue;
      }

      if (!meta.alive || now - meta.lastPongAt > heartbeatTimeoutMs) {
        staleSockets.push(ws);
        continue;
      }

      meta.alive = false;
      try {
        if (ws.readyState === 1) {
          ws.ping();
        }
      } catch {
        staleSockets.push(ws);
        continue;
      }

      if (meta.roomIds.size > 0 && now - meta.lastDbLeaseAt >= leaseSyncIntervalMs) {
        for (const rId of meta.roomIds) {
          leaseKeysToRefresh.push(`${meta.connectionId}:${rId}`);
        }
        refreshedMetas.push(meta);
      }
    }

    for (const ws of expiredTokenSockets) {
      try {
        if (ws.readyState === 1) {
          ws.send(JSON.stringify({ type: 'error', code: 'TOKEN_EXPIRED', error: 'Session expired. Re-authenticating.' }));
          ws.close(4001, 'Token expired');
        }
      } catch {
        // Ignore close error
      }
      await leaveAllRooms(ws, { immediateOffline: true, reason: 'token_expired' });
    }

    for (const ws of staleSockets) {
      await leaveAllRooms(ws, { immediateOffline: true, reason: 'heartbeat_timeout' });
      try {
        ws.terminate();
      } catch {
        // Ignore terminate error
      }
    }

    if (leaseKeysToRefresh.length > 0 && !shuttingDown) {
      const seenAt = new Date(now);
      const nextLease = new Date(now + connectionLeaseMs);
      const placeholders = leaseKeysToRefresh.map((_, idx) => `$${idx + 3}`).join(', ');
      try {
        await db.query(
          `UPDATE room_connections
           SET last_seen_at = $1, expires_at = $2
           WHERE connection_id IN (${placeholders})`,
          [seenAt, nextLease, ...leaseKeysToRefresh]
        );
        for (const m of refreshedMetas) {
          m.lastDbLeaseAt = now;
        }
      } catch (err) {
        logger?.warn('Lease refresh failed', { error: err?.message });
      }
    }
  }

  const heartbeatInterval = setInterval(() => {
    void runHeartbeatCheck();
  }, heartbeatIntervalMs);
  if (heartbeatInterval.unref) heartbeatInterval.unref();

  const closeAll = ({ isShutdown = true } = {}) => {
    shuttingDown = Boolean(isShutdown);
    clearInterval(heartbeatInterval);
    for (const hook of Array.from(closeHooks)) {
      try {
        hook();
      } catch {
        // Ignore SSE / cleanup hook failure during shutdown
      }
    }
    closeHooks.clear();
    activityListeners.clear();
    for (const ws of Array.from(clientMeta.keys())) {
      try {
        ws.close();
      } catch {
        // Ignore close errors
      }
    }
    clientMeta.clear();
    rooms.clear();
    wss.close();
    if (shuttingDown && db) {
      return db.query('DELETE FROM room_connections WHERE instance_id = $1', [instanceId]).catch(() => {});
    }
    return Promise.resolve();
  };

  return {
    wss,
    instanceId,
    handleUpgrade,
    broadcastToRoom,
    closeRoomSockets,
    closeUserRoomSockets,
    setAuctionService,
    subscribeActivity,
    notifyGlobalActivity,
    onClose,
    runHeartbeatCheck,
    getStats,
    closeAll,
  };
}
