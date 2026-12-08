import AsyncStorage from '@react-native-async-storage/async-storage';
import {
  SCHEMA_VERSION,
  MAX_SOLO_SAVES,
  STORAGE_PREFIX,
  STORAGE_INDEX_KEY,
  localAuctionReducer,
} from '../../../shared/index.js';

export interface SavedSoloRoomSummary {
  roomId: string;
  savedAt: number;
  synced: boolean;
  state: Record<string, any>;
}

export async function loadLocalSoloRoomAsync(roomId: string): Promise<Record<string, any> | null> {
  if (!roomId) return null;
  try {
    const raw = await AsyncStorage.getItem(STORAGE_PREFIX + roomId);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (!parsed || parsed.version !== SCHEMA_VERSION || !parsed.data) return null;
    return parsed.data;
  } catch {
    return null;
  }
}

export async function saveLocalSoloRoomAsync(
  state: Record<string, any>,
  synced = false
): Promise<boolean> {
  const roomId = state?.id;
  if (!roomId) return false;
  try {
    let index: string[] = [];
    const indexRaw = await AsyncStorage.getItem(STORAGE_INDEX_KEY);
    if (indexRaw) {
      index = JSON.parse(indexRaw) || [];
    }
    index = index.filter((id) => id !== roomId);
    index.push(roomId);

    while (index.length > MAX_SOLO_SAVES) {
      const oldest = index.shift();
      if (oldest) {
        await AsyncStorage.removeItem(STORAGE_PREFIX + oldest).catch(() => {});
      }
    }

    await AsyncStorage.setItem(
      STORAGE_PREFIX + roomId,
      JSON.stringify({
        version: SCHEMA_VERSION,
        roomId,
        savedAt: Date.now(),
        synced: Boolean(synced),
        data: state,
      })
    );
    await AsyncStorage.setItem(STORAGE_INDEX_KEY, JSON.stringify(index));
    return true;
  } catch {
    return false;
  }
}

export async function deleteLocalSoloRoomAsync(roomId: string): Promise<void> {
  if (!roomId) return;
  try {
    await AsyncStorage.removeItem(STORAGE_PREFIX + roomId);
    const indexRaw = await AsyncStorage.getItem(STORAGE_INDEX_KEY);
    if (indexRaw) {
      const index: string[] = JSON.parse(indexRaw) || [];
      await AsyncStorage.setItem(
        STORAGE_INDEX_KEY,
        JSON.stringify(index.filter((id) => id !== roomId))
      );
    }
  } catch {
    // Ignore
  }
}

export async function listLocalSoloRoomsAsync(): Promise<SavedSoloRoomSummary[]> {
  try {
    const indexRaw = await AsyncStorage.getItem(STORAGE_INDEX_KEY);
    const index: string[] = indexRaw ? JSON.parse(indexRaw) || [] : [];
    const entries = await Promise.all(
      index.map(async (roomId) => {
        try {
          const raw = await AsyncStorage.getItem(STORAGE_PREFIX + roomId);
          if (!raw) return null;
          const parsed = JSON.parse(raw);
          if (!parsed || parsed.version !== SCHEMA_VERSION || !parsed.data) return null;
          return {
            roomId: parsed.data.id || roomId,
            savedAt: parsed.savedAt || 0,
            synced: Boolean(parsed.synced),
            state: parsed.data,
          };
        } catch {
          return null;
        }
      })
    );
    return entries
      .filter((item): item is SavedSoloRoomSummary => Boolean(item))
      .sort((a, b) => b.savedAt - a.savedAt);
  } catch {
    return [];
  }
}

export { localAuctionReducer };
