/**
 * Real Local API & WebSocket Latency / Concurrency Benchmark
 * Measures observed timings against the Node.js + Express + ws server with pg-mem.
 * Usage: node server/scripts/benchmark.js
 */

import http from 'node:http';
import { performance } from 'node:perf_hooks';
import { newDb } from 'pg-mem';
import WebSocket from 'ws';

import { loadServerConfig } from '../src/config.js';
import { createLogger } from '../src/utils/logger.js';
import { runMigrations } from '../src/db/migrate.js';
import { seedDatabase } from '../src/db/seed.js';
import { createServerApp } from '../src/app.js';

function percentile(sorted, p) {
  if (sorted.length === 0) return 0;
  const idx = Math.min(sorted.length - 1, Math.ceil((p / 100) * sorted.length) - 1);
  return Number(sorted[Math.max(0, idx)].toFixed(2));
}

function summarize(name, samples) {
  const sorted = [...samples].sort((a, b) => a - b);
  const avg = samples.reduce((a, b) => a + b, 0) / Math.max(1, samples.length);
  return {
    name,
    count: samples.length,
    minMs: Number((sorted[0] || 0).toFixed(2)),
    avgMs: Number(avg.toFixed(2)),
    p50Ms: percentile(sorted, 50),
    p95Ms: percentile(sorted, 95),
    p99Ms: percentile(sorted, 99),
    maxMs: Number((sorted[sorted.length - 1] || 0).toFixed(2)),
  };
}

async function runBenchmark() {
  const mem = newDb({ autoCreateForeignKeyIndices: true, noAstCoverageCheck: true });
  const pgAdapter = mem.adapters.createPg();
  const pool = new pgAdapter.Pool();
  const db = {
    query: (text, params) => pool.query(text, params),
    connect: () => pool.connect(),
    execScript: (sql) => mem.public.none(sql),
    end: () => pool.end(),
  };

  const config = loadServerConfig({
    NODE_ENV: 'test',
    JWT_ACCESS_SECRET: 'benchmark_access_secret_key_for_verification_123456',
    JWT_REFRESH_SECRET: 'benchmark_refresh_secret_key_for_verification_123456',
    ADMIN_EMAIL: 'bench.admin@iplauctionlive.com',
    ADMIN_PASSWORD: 'BenchPassword123!',
    RATE_LIMIT_MAX_REQUESTS: '5000',
    AUTH_RATE_LIMIT_MAX: '500',
  });
  const logger = createLogger({ silent: true });

  await runMigrations(db, { logger });
  await seedDatabase(db, { config, logger });

  const { app, wsHub } = createServerApp({ db, config, logger });
  const server = http.createServer(app);
  server.on('upgrade', (req, sock, head) => wsHub.handleUpgrade(req, sock, head));
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();
  const baseUrl = `http://127.0.0.1:${port}`;
  const wsBaseUrl = `ws://127.0.0.1:${port}/ws`;

  const req = async (path, { method = 'GET', token = null, body = null } = {}) => {
    const t0 = performance.now();
    const res = await fetch(`${baseUrl}${path}`, {
      method,
      headers: {
        ...(body ? { 'Content-Type': 'application/json' } : {}),
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      body: body ? JSON.stringify(body) : undefined,
    });
    await res.json().catch(() => ({}));
    return { status: res.status, ms: performance.now() - t0 };
  };

  const jsonReq = async (path, opts) => {
    const res = await fetch(`${baseUrl}${path}`, {
      method: opts?.method || 'GET',
      headers: {
        ...(opts?.body ? { 'Content-Type': 'application/json' } : {}),
        ...(opts?.token ? { Authorization: `Bearer ${opts.token}` } : {}),
      },
      body: opts?.body ? JSON.stringify(opts.body) : undefined,
    });
    return res.json();
  };

  try {
    const memStart = process.memoryUsage();

    // Warmup
    await req('/health');
    await req('/api/players?limit=50');

    // 1. Health endpoint latency (100 sequential requests)
    const healthTimes = [];
    for (let i = 0; i < 100; i++) {
      healthTimes.push((await req('/health')).ms);
    }

    // 2. Players catalog query latency (100 sequential requests)
    const playersTimes = [];
    for (let i = 0; i < 100; i++) {
      playersTimes.push((await req('/api/players?limit=50')).ms);
    }

    // 3. Provision 10 users (MI..LSG) and 5 concurrent rooms
    const teams = ['MI', 'CSK', 'RCB', 'KKR', 'DC', 'PBKS', 'RR', 'SRH', 'GT', 'LSG'];
    const users = [];
    for (let i = 0; i < teams.length; i++) {
      const reg = await jsonReq('/api/auth/register', {
        method: 'POST',
        body: {
          email: `bench${i}@example.com`,
          password: 'Password123!',
          displayName: `Bench Manager ${teams[i]}`,
          platform: i % 3 === 0 ? 'web' : i % 3 === 1 ? 'android' : 'ios',
        },
      });
      users.push({ token: reg.accessToken, teamId: teams[i] });
    }

    const created = await jsonReq('/api/auctions', {
      method: 'POST',
      token: users[0].token,
      body: { auctionType: 'mega', isPublic: true, teamId: teams[0], bidTimerSec: 30 },
    });
    const roomId = created.auction.id;

    for (let i = 1; i < users.length; i++) {
      await jsonReq(`/api/auctions/${roomId}/team`, {
        method: 'PATCH',
        token: users[i].token,
        body: { teamId: users[i].teamId },
      });
    }

    // Connect 10 WebSocket subscribers simultaneously
    const sockets = await Promise.all(
      users.map(
        (u) =>
          new Promise((resolve, reject) => {
            const ws = new WebSocket(`${wsBaseUrl}?token=${encodeURIComponent(u.token)}&roomId=${roomId}`);
            ws.once('open', () => resolve(ws));
            ws.once('error', reject);
          })
      )
    );

    // Create 4 more parallel waiting rooms to validate multi-room overhead
    const extraRooms = await Promise.all(
      [1, 2, 3, 4].map((idx) =>
        jsonReq('/api/auctions', {
          method: 'POST',
          token: users[idx].token,
          body: { auctionType: 'sprint5', isPublic: true, teamId: users[idx].teamId },
        })
      )
    );

    await jsonReq(`/api/auctions/${roomId}/start`, {
      method: 'POST',
      token: users[0].token,
    });

    // 4. Sequential atomic REST bid + 10-client WS fanout RTT (20 alternating bids)
    const bidTimes = [];
    const wsFanoutTimes = [];
    for (let i = 0; i < 20; i++) {
      const bidder = users[i % users.length];
      let recvCount = 0;
      const tWsStart = performance.now();
      const waitFanout = new Promise((resolve) => {
        let settled = false;
        const listeners = [];
        const finish = (elapsed) => {
          if (settled) return;
          settled = true;
          listeners.forEach(({ ws, handler }) => ws.off('message', handler));
          resolve(elapsed);
        };
        for (const ws of sockets) {
          const handler = (raw) => {
            const msg = JSON.parse(raw.toString());
            if (msg.type === 'bid:placed' && msg.data?.auction?.live_state?.bidSeq === i + 1) {
              recvCount += 1;
              if (recvCount === sockets.length) {
                finish(performance.now() - tWsStart);
              }
            }
          };
          ws.on('message', handler);
          listeners.push({ ws, handler });
        }
        setTimeout(() => finish(performance.now() - tWsStart), 2000);
      });

      const res = await req(`/api/auctions/${roomId}/bid`, {
        method: 'POST',
        token: bidder.token,
        body: { clientRequestId: `bench_bid_${i}` },
      });
      if (res.status === 200) {
        bidTimes.push(res.ms);
        wsFanoutTimes.push(await waitFanout);
      }
    }

    for (const ws of sockets) ws.close();

    const memEnd = process.memoryUsage();
    const report = {
      environment: {
        nodeVersion: process.version,
        platform: process.platform,
        arch: process.arch,
        dbEngine: 'pg-mem (in-memory SQL engine)',
      },
      concurrencyScale: {
        connectedWsClients: sockets.length,
        simultaneousRooms: 1 + extraRooms.length,
        registeredUsers: users.length,
      },
      benchmarks: [
        summarize('GET /health (x100)', healthTimes),
        summarize('GET /api/players?limit=50 (x100)', playersTimes),
        summarize('POST /api/auctions/:id/bid (atomic tx, x20)', bidTimes),
        summarize('WS 10-client room fanout RTT (bid:placed, x20)', wsFanoutTimes),
      ],
      memoryMb: {
        rssStart: Number((memStart.rss / (1024 * 1024)).toFixed(2)),
        rssEnd: Number((memEnd.rss / (1024 * 1024)).toFixed(2)),
        heapUsedEnd: Number((memEnd.heapUsed / (1024 * 1024)).toFixed(2)),
      },
    };

    console.log(JSON.stringify(report, null, 2));
  } finally {
    wsHub.closeAll();
    await new Promise((resolve) => server.close(resolve));
    await db.end();
  }
}

runBenchmark().catch((err) => {
  console.error(err);
  process.exit(1);
});
