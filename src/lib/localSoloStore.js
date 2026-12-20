export const SCHEMA_VERSION = 1;
export const MAX_SOLO_SAVES = 5;
export const LEGACY_STORAGE_PREFIX = 'crickauction_solo_';
export const STORAGE_PREFIX = 'ipl_auction_solo_';
export const LEGACY_STORAGE_INDEX_KEY = 'crickauction_solo_index';
export const STORAGE_INDEX_KEY = 'ipl_auction_solo_index';
export const LEGACY_STORAGE_LOCK_PREFIX = 'crickauction_solo_lock_';
export const STORAGE_LOCK_PREFIX = 'ipl_auction_solo_lock_';

export function isLocalRoom(roomId, serverOrParams, hasLocalStore = false) {
  if (!roomId) return false;

  let serverVal = null;
  if (typeof serverOrParams === 'string') {
    serverVal = serverOrParams;
  } else if (serverOrParams && typeof serverOrParams.get === 'function') {
    serverVal = serverOrParams.get('server');
  }

  // An explicit cloud server parameter ALWAYS overrides a stale local store
  if (serverVal && serverVal !== 'local') {
    return false;
  }
  if (serverVal === 'local') {
    return true;
  }
  if (typeof roomId === 'string' && roomId.startsWith('SOLO-')) {
    return true;
  }
  return Boolean(hasLocalStore);
}

function getStorage() {
  if (typeof window !== 'undefined' && window.localStorage) {
    return window.localStorage;
  }
  return null;
}

function readMergedIndex(storage) {
  let primary = [];
  let legacy = [];
  try {
    primary = JSON.parse(storage.getItem(STORAGE_INDEX_KEY) || '[]') || [];
  } catch {
    primary = [];
  }
  try {
    legacy = JSON.parse(storage.getItem(LEGACY_STORAGE_INDEX_KEY) || '[]') || [];
  } catch {
    legacy = [];
  }
  const seen = new Set(primary);
  legacy.forEach((id) => {
    if (!seen.has(id)) {
      primary.unshift(id);
      seen.add(id);
    }
  });
  return primary;
}

export function loadLocalSoloRoom(roomId) {
  const storage = getStorage();
  if (!storage || !roomId) return null;

  try {
    const raw =
      storage.getItem(STORAGE_PREFIX + roomId) ||
      storage.getItem(LEGACY_STORAGE_PREFIX + roomId);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (!parsed || parsed.version !== SCHEMA_VERSION || !parsed.data) {
      return null;
    }
    return parsed.data;
  } catch (err) {
    console.warn(`[localEngine] Could not load local solo room ${roomId}:`, err);
    return null;
  }
}

export function saveLocalSoloRoom(roomIdOrState, stateArg, synced = false) {
  const storage = getStorage();
  if (!storage || !roomIdOrState) return false;

  let roomId = null;
  let state = null;
  let isSynced = Boolean(synced);

  if (typeof roomIdOrState === 'string') {
    roomId = roomIdOrState;
    state = stateArg;
  } else if (roomIdOrState && typeof roomIdOrState === 'object') {
    state = roomIdOrState;
    roomId = state.id;
    if (typeof stateArg === 'boolean') {
      isSynced = stateArg;
    }
  }

  if (!roomId || !state) return false;

  try {
    const record = {
      version: SCHEMA_VERSION,
      roomId,
      savedAt: Date.now(),
      synced: isSynced,
      data: state,
    };

    let index = [];
    try {
      const indexRaw = storage.getItem(STORAGE_INDEX_KEY);
      if (indexRaw) index = JSON.parse(indexRaw) || [];
    } catch {
      index = [];
    }

    index = index.filter((id) => id !== roomId);
    index.push(roomId);

    while (index.length > MAX_SOLO_SAVES) {
      let candidateIndex = -1;
      for (let i = 0; i < index.length; i++) {
        const idToCheck = index[i];
        if (idToCheck === roomId) continue;
        try {
          const rawCheck =
            storage.getItem(STORAGE_PREFIX + idToCheck) ||
            storage.getItem(LEGACY_STORAGE_PREFIX + idToCheck);
          if (rawCheck) {
            const parsedCheck = JSON.parse(rawCheck);
            if (parsedCheck?.data?.status === 'completed' && !parsedCheck?.synced) {
              continue;
            }
          }
          candidateIndex = i;
          break;
        } catch {
          candidateIndex = i;
          break;
        }
      }

      if (candidateIndex === -1) {
        break;
      }

      const [removedId] = index.splice(candidateIndex, 1);
      try {
        storage.removeItem(STORAGE_PREFIX + removedId);
        storage.removeItem(LEGACY_STORAGE_PREFIX + removedId);
      } catch {
        /* best-effort */
      }
    }

    storage.setItem(STORAGE_PREFIX + roomId, JSON.stringify(record));
    storage.setItem(STORAGE_INDEX_KEY, JSON.stringify(index));
    return true;
  } catch (err) {
    console.warn(`[localEngine] Could not save local solo room ${roomId}:`, err);
    return false;
  }
}

export function deleteLocalSoloRoom(roomId) {
  const storage = getStorage();
  if (!storage || !roomId) return;

  try {
    storage.removeItem(STORAGE_PREFIX + roomId);
    storage.removeItem(LEGACY_STORAGE_PREFIX + roomId);
    const indexRaw = storage.getItem(STORAGE_INDEX_KEY);
    if (indexRaw) {
      const index = JSON.parse(indexRaw) || [];
      storage.setItem(
        STORAGE_INDEX_KEY,
        JSON.stringify(index.filter((id) => id !== roomId))
      );
    }
    const legacyIndexRaw = storage.getItem(LEGACY_STORAGE_INDEX_KEY);
    if (legacyIndexRaw) {
      const legacyIndex = JSON.parse(legacyIndexRaw) || [];
      storage.setItem(
        LEGACY_STORAGE_INDEX_KEY,
        JSON.stringify(legacyIndex.filter((id) => id !== roomId))
      );
    }
  } catch (err) {
    console.warn(`[localEngine] Error deleting local solo room ${roomId}:`, err);
  }
}

export function listLocalSoloRooms() {
  const storage = getStorage();
  if (!storage) return [];

  const index = readMergedIndex(storage);
  const rooms = [];
  index.forEach((roomId) => {
    try {
      const raw =
        storage.getItem(STORAGE_PREFIX + roomId) ||
        storage.getItem(LEGACY_STORAGE_PREFIX + roomId);
      if (!raw) return;
      const parsed = JSON.parse(raw);
      if (!parsed || parsed.version !== SCHEMA_VERSION || !parsed.data) return;
      rooms.push({
        roomId: parsed.data.id || roomId,
        savedAt: parsed.savedAt || 0,
        synced: Boolean(parsed.synced),
        state: parsed.data,
      });
    } catch {
      // Corrupt row: skip it rather than blocking the whole list.
    }
  });

  return rooms.sort((a, b) => b.savedAt - a.savedAt);
}

export async function acquireSoloRoomLock(
  roomId,
  tabId = Math.random().toString(36).slice(2),
  onSteal = null
) {
  let channel = null;
  const channelName = `ipl_auction_solo_tab_${roomId}`;

  if (typeof BroadcastChannel !== 'undefined') {
    try {
      channel = new BroadcastChannel(channelName);
      channel.onmessage = (e) => {
        if (e.data?.type === 'takeover' && e.data?.tabId !== tabId) {
          if (onSteal) onSteal();
        }
      };
    } catch {
      // BroadcastChannel unavailable
    }
  }

  if (typeof navigator !== 'undefined' && navigator.locks?.request) {
    try {
      let releaseLock = null;
      const lockName = `ipl_auction_lock_${roomId}`;

      return await new Promise((resolve) => {
        navigator.locks.request(lockName, { ifAvailable: true }, async (lock) => {
          if (!lock) {
            try {
              channel?.close();
              channel = null;
            } catch {
              /* ignore */
            }
            resolve({
              acquired: false,
              steal: async () => {
                try {
                  const ch = new BroadcastChannel(channelName);
                  ch.postMessage({ type: 'takeover', tabId });
                  ch.close();
                } catch {
                  /* ignore */
                }
                return await new Promise((resSteal) => {
                  navigator.locks.request(lockName, { steal: true }, async () => {
                    const stolenCh =
                      typeof BroadcastChannel !== 'undefined'
                        ? new BroadcastChannel(channelName)
                        : null;
                    if (stolenCh && onSteal) {
                      stolenCh.onmessage = (e) => {
                        if (e.data?.type === 'takeover' && e.data?.tabId !== tabId) {
                          onSteal();
                        }
                      };
                    }
                    resSteal({
                      acquired: true,
                      release: async () => {
                        if (releaseLock) releaseLock();
                        try {
                          stolenCh?.close();
                        } catch {
                          /* ignore */
                        }
                      },
                    });
                    await new Promise((r) => {
                      releaseLock = r;
                    });
                  });
                });
              },
              release: async () => {
                try {
                  channel?.close();
                } catch {
                  /* ignore */
                }
              },
            });
            return;
          }

          resolve({
            acquired: true,
            release: async () => {
              if (releaseLock) releaseLock();
              try {
                channel?.close();
              } catch {
                /* ignore */
              }
              await new Promise((r) => setTimeout(r, 20));
            },
          });

          try {
            await new Promise((r) => {
              releaseLock = r;
            });
          } finally {
            if (onSteal) onSteal();
          }
        });
      });
    } catch {
      // Fall back to storage heartbeat
    }
  }

  const storage = getStorage();
  if (!storage) {
    return {
      acquired: true,
      release: async () => {
        try {
          channel?.close();
        } catch {
          /* ignore */
        }
      },
    };
  }

  const lockKey = STORAGE_LOCK_PREFIX + roomId;
  const now = Date.now();
  const currentLockRaw = storage.getItem(lockKey);

  if (currentLockRaw) {
    try {
      const currentLock = JSON.parse(currentLockRaw);
      if (currentLock.tabId !== tabId && now - currentLock.timestamp < 5000) {
        try {
          channel?.close();
          channel = null;
        } catch {
          /* ignore */
        }
        return {
          acquired: false,
          steal: async () => {
            try {
              const ch = new BroadcastChannel(channelName);
              ch.postMessage({ type: 'takeover', tabId });
              ch.close();
            } catch {
              /* ignore */
            }
            storage.setItem(lockKey, JSON.stringify({ tabId, timestamp: Date.now() }));
            return {
              acquired: true,
              release: async () => {
                try {
                  storage.removeItem(lockKey);
                } catch {
                  /* ignore */
                }
              },
            };
          },
          release: async () => {
            try {
              channel?.close();
            } catch {
              /* ignore */
            }
          },
        };
      }
    } catch {
      // Corrupt lock, take over
    }
  }

  storage.setItem(lockKey, JSON.stringify({ tabId, timestamp: now }));

  const heartbeat = setInterval(() => {
    storage.setItem(lockKey, JSON.stringify({ tabId, timestamp: Date.now() }));
  }, 2000);
  if (heartbeat.unref) heartbeat.unref();

  return {
    acquired: true,
    release: async () => {
      clearInterval(heartbeat);
      try {
        channel?.close();
      } catch {
        /* ignore */
      }
      try {
        const cur = storage.getItem(lockKey);
        if (cur && JSON.parse(cur).tabId === tabId) {
          storage.removeItem(lockKey);
        }
      } catch {
        // Ignore
      }
    },
  };
}
