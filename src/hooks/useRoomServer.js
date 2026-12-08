import { useMemo } from 'react';
import {
  DEFAULT_AUCTION_SERVER,
  SERVER_LOCAL,
  getServerFromSearch,
} from '../lib/auctionServers';
import { isLocalRoom, loadLocalSoloRoom } from '../lib/localAuctionEngine';

/**
 * Resolves whether an auction room runs device-local solo mode or against
 * the independent IPL Auction backend server.
 */
export default function useRoomServer(roomId) {
  return useMemo(() => {
    if (!roomId) {
      return { server: null, ready: false, error: null };
    }

    const searchStr = typeof window !== 'undefined' ? window.location.search : '';
    const hint = getServerFromSearch(searchStr);

    if (isLocalRoom(roomId, hint, Boolean(loadLocalSoloRoom(roomId)))) {
      return {
        server: SERVER_LOCAL,
        ready: true,
        error: null,
      };
    }

    return {
      server: DEFAULT_AUCTION_SERVER,
      ready: true,
      error: null,
    };
  }, [roomId]);
}
