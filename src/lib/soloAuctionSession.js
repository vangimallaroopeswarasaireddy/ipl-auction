import { saveLocalSoloRoom } from './localAuctionEngine.js';
import {
  calculateBotDelay,
  createSoloBotLoop,
  createSoloStateManager as createSharedSoloStateManager,
  handleSoloEndAuction as handleSharedSoloEndAuction,
  handleSoloSendMessage,
} from '../../shared/engine/soloSessionHelpers.js';

export { calculateBotDelay, createSoloBotLoop, handleSoloSendMessage };

export function createSoloStateManager({
  initialState,
  isLockHeldRef,
  onSave = saveLocalSoloRoom,
  onStateChange,
}) {
  return createSharedSoloStateManager({
    initialState,
    isLockHeldRef,
    onSave,
    onStateChange,
  });
}

export async function handleSoloEndAuction({
  roomId,
  server,
  isHost,
  updateLocalSoloState,
  saveLocalSoloRoom: saveFn = saveLocalSoloRoom,
  navigate,
  onCloudFallback,
  onPersist,
}) {
  return handleSharedSoloEndAuction({
    roomId,
    server,
    isHost,
    updateLocalSoloState,
    saveLocalSoloRoom: saveFn,
    navigate,
    onCloudFallback,
    onPersist,
  });
}
