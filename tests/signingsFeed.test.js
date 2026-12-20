import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

import { normalizePlatformStats, normalizeSoldSignings } from '../src/lib/directoryApi.js';

test('normalizeSoldSignings keeps SOLD signings only, removes Room IDs, prevents duplicates, and sorts newest first', () => {
  const mixed = [
    {
      id: 'res_1',
      kind: 'sold',
      auctionId: 'SECRET_ROOM_1',
      playerId: 'p_1',
      playerName: 'Virat Kohli',
      playerImage: 'https://example.com/vk.jpg',
      teamId: 'RCB',
      teamName: 'Royal Challengers Bengaluru',
      priceCr: 15.5,
      timestamp: 1000,
    },
    {
      id: 'res_1',
      kind: 'sold',
      auctionId: 'SECRET_ROOM_1',
      playerId: 'p_1',
      playerName: 'Virat Kohli',
      teamId: 'RCB',
      teamName: 'Royal Challengers Bengaluru',
      priceCr: 15.5,
      timestamp: 1000,
    },
    {
      id: 'res_unsold_2',
      kind: 'unsold',
      status: 'UNSOLD',
      auctionId: 'SECRET_ROOM_1',
      playerId: 'p_2',
      playerName: 'Unsold Player',
      teamId: null,
      priceCr: 0,
      timestamp: 2000,
    },
    {
      id: 'bid_3',
      kind: 'bid',
      auctionId: 'SECRET_ROOM_1',
      playerId: 'p_3',
      playerName: 'Pending Player',
      teamId: 'MI',
      priceCr: 5.0,
      timestamp: 3000,
    },
    {
      id: 'room_4',
      kind: 'room',
      auctionId: 'SECRET_ROOM_1',
      timestamp: 4000,
    },
    {
      id: 'res_5',
      kind: 'sold',
      auctionId: 'SECRET_ROOM_2',
      playerId: 'p_5',
      playerName: 'Jasprit Bumrah',
      playerImage: 'https://example.com/jb.jpg',
      teamId: 'MI',
      teamName: 'Mumbai Indians',
      priceCr: 18.0,
      timestamp: 5000,
    },
  ];

  const clean = normalizeSoldSignings(mixed);
  assert.equal(clean.length, 2);
  assert.equal(clean[0].playerName, 'Jasprit Bumrah');
  assert.equal(clean[0].teamName, 'Mumbai Indians');
  assert.equal(clean[0].status, 'SOLD');
  assert.equal(clean[0].playerImage, 'https://example.com/jb.jpg');
  assert.equal(clean[1].playerName, 'Virat Kohli');
  assert.ok(clean.every((entry) => entry.auctionId === undefined));

  const stats = normalizePlatformStats({ liveFeed: mixed });
  assert.equal(stats.recentSignings.length, 2);
  assert.equal(stats.liveFeed.length, 2);
});

test('AuctionActivityFeed renders empty state "No players sold yet." and contains no Room ID display', async () => {
  const here = path.dirname(fileURLToPath(import.meta.url));
  const src = await fs.readFile(path.join(here, '../src/components/AuctionActivityFeed.jsx'), 'utf8');

  assert.match(src, /No players sold yet\./);
  assert.equal(src.includes('auctionId'), false);
  assert.equal(src.includes('roomEventType'), false);
});
