export declare const APP_NAME: string;
export declare const APP_TAGLINE: string;
export declare const APP_VERSION: string;
export declare const APP_DOMAIN: string;
export declare const LEGACY_APP_NAME: string;

export interface DeveloperProfile {
  name: string;
  shortName: string;
  initials: string;
  projectOwner: string;
  projectName: string;
  role: string;
  college: string;
  degree: string;
  batch: string;
  academicLine: string;
  contactEmail: string;
  githubUrl: string;
}

export declare const DEVELOPER: DeveloperProfile;

export declare const DEVELOPER_NOTE: {
  heading: string;
  subtitle: string;
  institutionLine: string;
  paragraphs: string[];
};

export declare const WHAT_POWERS_PLATFORM: string[];

export declare const ATTRIBUTION: {
  license: string;
  originalProject: string;
  originalAuthor: string;
  notice: string;
};

export type AuctionModeId = 'mini' | 'mega' | 'sprint11' | 'sprint5' | 'legends';

export interface AuctionModeInfo {
  id: AuctionModeId;
  name: string;
  shortName: string;
  badge: string;
  budgetCr: number;
  minSquad: number;
  maxSquad: number;
  maxOverseas: number;
  summary: string;
}

export declare const AUCTION_MODES: AuctionModeInfo[];
export declare const AUCTION_MODE_MAP: Record<string, AuctionModeInfo>;

export interface PlayerRecord {
  id: string;
  name: string;
  country?: string;
  role?: string;
  basePrice?: number;
  pool?: string;
  set?: string;
  image?: string;
  age?: number;
  matches?: number;
  runs?: number;
  wickets?: number;
  strikeRate?: number;
  economy?: number;
  battingStyle?: string;
  bowlingStyle?: string;
  isOverseas?: boolean;
  isCapped?: boolean;
  isLegend?: boolean;
  points?: number;
  overall?: number;
  stats?: Record<string, unknown>;
}

export declare const IPL_PLAYERS: PlayerRecord[];

export interface RetentionPlayerEntry {
  id: string;
  playerId?: string;
  name: string;
  price: number;
  role?: string;
  country?: string;
  isOverseas?: boolean;
  isTraded?: boolean;
}

export interface RetentionTeamRecord {
  name: string;
  totalSpent: number;
  retentionDeduction: number;
  remainingPurse: number;
  players: RetentionPlayerEntry[];
}

export declare const TOTAL_SALARY_CAP_CR: number;
export declare const IPL_2027_RETENTIONS: Record<string, RetentionTeamRecord>;
export declare const IPL_2027_RELEASED_PLAYERS: unknown[];
export declare function getOfficialRetentions(teamId: string): RetentionTeamRecord | null;
export declare function buildRetentionLookup(
  retentions?: Record<string, RetentionTeamRecord | RetentionPlayerEntry[]>
): Map<string, { teamId: string; price: number }>;
export declare function calculateCustomTeamState(
  teamId: string,
  customRetainedPlayerIds?: string[] | null
): {
  retainedSquad: Array<Record<string, unknown>>;
  releasedPlayers: Array<Record<string, unknown>>;
  retentionDeduction?: number;
  remainingPurse: number;
  totalSpent: number;
};
export declare function getMiniAuctionPoolIndices(userReleasedPlayerIds?: string[]): number[];

export interface TeamInfo {
  id: string;
  name: string;
  shortName: string;
  botName: string;
  color: string;
  textColor: string;
  logo: string;
}

export interface TeamThemeInfo {
  fullName: string;
  primary: string;
  accent: string;
  text: string;
}

export interface AiBotProfile {
  key: string;
  name: string;
  personalityKey: string;
  personalityLabel: string;
  archetype: string;
  description: string;
}

export declare const AI_BOT_ROSTER: AiBotProfile[];
export declare function getBotProfileByName(name?: string | null): AiBotProfile | null;
export declare function assignAiBotsToTeams(
  availableTeams?: TeamInfo[],
  existingParticipants?: Array<Record<string, unknown>>
): Array<{
  team: TeamInfo;
  bot: AiBotProfile;
  botName: string;
  personalityKey: string;
  personalityLabel: string;
  archetype: string;
}>;
export declare const BOT_COACHES: Record<string, string>;
export declare function getTeamBotName(teamOrId: string | { id?: string; name?: string }): string;
export declare const TEAMS: TeamInfo[];
export declare const TEAM_THEME: Record<string, TeamThemeInfo>;
export declare const TEAM_SLOGANS: Record<string, { slogan: string; hashtag?: string } | string>;

export declare function setRuntimeEnv(env?: Record<string, unknown>): void;
export declare function getRuntimeEnv(explicitEnv?: Record<string, unknown> | null): Record<string, unknown>;
export declare function readEnvVar(
  env: Record<string, unknown> | null | undefined,
  viteKey: string,
  expoKey?: string | null,
  fallback?: string
): string;

export declare function isUserAdmin(user: { email?: string | null } | null | undefined, adminEmail?: string): boolean;

export declare function toFiniteNumber(value: unknown, fallback?: number): number;
export declare function r2(value: number): number;
export declare function isOverseasPlayer(player: { country?: string } | null | undefined): boolean;
export declare function resolveSquadPlayer(entry: unknown, playerIndex?: Record<string, PlayerRecord> | PlayerRecord[]): PlayerRecord | null;
export declare function countOverseas(squad: unknown, playerIndex?: Record<string, PlayerRecord> | PlayerRecord[]): number;
export declare function formatCrores(value: number, digits?: number): string;
export declare function computeTeamSpent(team?: { budget?: number; budgetRemaining?: number; spent?: number }): number;
export declare function pausedRemainingMs(live: Record<string, unknown> | null | undefined): number;
export declare function clampTimer(secondsLeft: number, totalSeconds: number): number;
export declare function timerProgress(secondsLeft: number, totalSeconds: number): number;
export declare function shouldStickToBottom(metrics: Record<string, number>): boolean;
export declare function getPlayerAvatar(name?: string): string;
export declare function computeSquadDepartmentBalance(playersWithInfo?: unknown[], isDisqualified?: boolean): Record<string, unknown>;
export declare const computeBalancedSquadRating: typeof computeSquadDepartmentBalance;
export declare function extractSnapshotCursor(snap: Record<string, unknown> | null | undefined): Record<string, unknown> | null;
export declare function shouldAcceptAuctionSnapshot(
  incomingSnap: Record<string, unknown> | null | undefined,
  prevCursor: Record<string, unknown> | null | undefined
): { accept: boolean; nextCursor: Record<string, unknown> | null; reason?: string };
export declare function formatBidErrorMessage(err: unknown): string;

export declare const MIN_TEAMS_TO_START: number;
export declare function shuffleArray<T>(array: T[]): T[];
export declare function generatePlayerOrder(auctionType?: string, options?: Record<string, unknown>): number[];
export declare function getNextUnsoldPlayerIndex(playerOrder: number[], currentPlayerId: number, teamsOrSoldIds: unknown): number;
export declare function normalizeSquad<T = unknown>(squad: unknown): T[];
export declare function getSquadEntryId(entry: unknown): string | null;
export declare function mapRoomPlayers<T = unknown, R = unknown>(players: unknown, mapper: (entry: T, idx: number) => R): R[];
export declare function countAuctionTeams(players: unknown): number;
export declare function getNextBidAmount(player: { basePrice?: number } | null | undefined, currentBid: number): number;
export declare function getSquadConstraintError(params: Record<string, unknown>): string | null;
export declare function mergeRoomPlayer(players: unknown, player: Record<string, unknown>): Record<string, unknown>[];
export declare function getStartDisposition(room: Record<string, unknown>, live: Record<string, unknown>): string;
export declare function finalizedLotRecoveryDelay(status: string): number | null;
export declare function shouldArmDisconnectPause(params: Record<string, unknown>): boolean;
export declare function resolveDisconnectAction(params: Record<string, unknown>): string | null;

export interface AuctionServerMeta {
  id: string;
  label: string;
  shortLabel: string;
  description: string;
  databaseUrl?: string;
  projectId?: string;
  isLocal?: boolean;
}

export declare const SERVER_1: string;
export declare const SERVER_2: string;
export declare const SERVER_3: string;
export declare const SERVER_4: string;
export declare const SERVER_5: string;
export declare const SERVER_6: string;
export declare const SERVER_7: string;
export declare const SERVER_LOCAL: string;
export declare const PRIMARY_SERVER: string;
export declare const SECONDARY_SERVER: string;
export declare const DEFAULT_AUCTION_SERVER: string;
export declare const LOCAL_SERVER_META: AuctionServerMeta;
export declare const PREFERRED_SERVER_KEY: string;
export declare const LEGACY_PREFERRED_SERVER_KEY: string;
export declare const AUCTION_SERVERS: readonly AuctionServerMeta[];

export declare function deriveProjectId(databaseUrl: string): string;
export declare function buildAuctionServers(explicitEnv?: Record<string, unknown> | null): AuctionServerMeta[];
export declare function isValidServer(value: unknown, servers?: readonly AuctionServerMeta[]): boolean;
export declare function normalizeServer(value: unknown, fallback?: string | null, servers?: readonly AuctionServerMeta[]): string | null;
export declare function getServerMeta(value: unknown, servers?: readonly AuctionServerMeta[]): AuctionServerMeta;
export declare function getAuctionServer(record: Record<string, unknown> | null | undefined, servers?: readonly AuctionServerMeta[]): string;
export declare function getServerFromSearch(search?: string, servers?: readonly AuctionServerMeta[]): string | null;
export declare function withServerParam(path: string, server: unknown, servers?: readonly AuctionServerMeta[]): string;

export declare function transactBid(currentData: Record<string, unknown> | null, params: Record<string, unknown>): Record<string, unknown> | undefined;
export declare function transactSale(currentData: Record<string, unknown> | null, now: number): Record<string, unknown> | undefined;
export declare function transactTeamSale(currentTeam: Record<string, unknown> | null, params: Record<string, unknown>): Record<string, unknown> | undefined;
export declare function transactRoomPlayersSale(currentRoom: Record<string, unknown> | null, params: Record<string, unknown>): Record<string, unknown> | undefined;
export declare function transactAdvance(currentLive: Record<string, unknown> | null, params: Record<string, unknown>): Record<string, unknown> | undefined;

export declare function computeBotValuation(params: Record<string, unknown>): number;
export declare function resolveZigzagPhase(params: Record<string, unknown>): 'aggressive' | 'cautious';
export declare function evaluateBotAction(params: Record<string, unknown>): Record<string, unknown>;
export declare function evaluateBotBid(params: Record<string, unknown>): Record<string, unknown> | null;
export declare function isSoloBotRoom(players: unknown): boolean;
export declare function simulateBotLot(params: Record<string, unknown>): Record<string, unknown>;
export declare function simulateRemainingAuction(params: Record<string, unknown>): Record<string, unknown>;

export declare const CAPACITY_WARNING_PATTERNS: readonly RegExp[];
export declare const CAPACITY: string;
export declare const UNREACHABLE: string;
export declare function isCapacityWarning(text: string): boolean;
export declare function describeConsoleArgs(args?: unknown[]): string;
export declare function resolveProblemReason(current: string | null, sawCapacityWarning: boolean): string | null;
export declare function shouldReportConnectionTrouble(params: { socketConnected: boolean; auctionLoaded: boolean }): boolean;

export declare const SCHEMA_VERSION: number;
export declare const MAX_SOLO_SAVES: number;
export declare const STORAGE_PREFIX: string;
export declare const LEGACY_STORAGE_PREFIX: string;
export declare const STORAGE_INDEX_KEY: string;
export declare const LEGACY_STORAGE_INDEX_KEY: string;
export declare const STORAGE_LOCK_PREFIX: string;
export declare const LEGACY_STORAGE_LOCK_PREFIX: string;
export declare function isLocalRoom(roomId: string, serverOrParams: unknown, hasLocalStore?: boolean): boolean;
export declare function createSeededRng(seed?: number): () => number;
export declare function localAuctionReducer(state: Record<string, unknown> | null, action: { type: string; [key: string]: unknown }): Record<string, unknown>;
export declare function buildSoloPersistPayload(state: Record<string, unknown>): { auction: Record<string, unknown>; teams: Record<string, unknown>[] } | null;

export declare function isQuotaError(error: unknown): boolean;
export declare function generateRoomCode(length?: number, random?: () => number): string;
export declare function normalizeRoomCode(value: unknown): string;
export declare function generateSoloRoomCode(random?: () => number): string;
export declare function createServerSessionTracker(): Record<string, unknown>;

export declare function calculateBotDelay(params: Record<string, unknown>): number;
export declare function createSoloBotLoop(params: Record<string, unknown>): { start: () => void; stop: () => void };
export declare function createSoloStateManager(params: Record<string, unknown>): {
  updateState: (action: { type: string; [key: string]: unknown }) => Record<string, unknown> | null;
  getState: () => Record<string, unknown>;
};
export declare function handleSoloEndAuction(params: Record<string, unknown>): Promise<Record<string, unknown>>;
export declare function handleSoloSendMessage(params: Record<string, unknown>): Promise<Record<string, unknown>>;
