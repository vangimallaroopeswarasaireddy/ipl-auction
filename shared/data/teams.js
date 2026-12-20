export const AI_BOT_ROSTER = [
  {
    key: 'sai',
    name: 'Sai',
    personalityKey: 'zigzag',
    personalityLabel: 'Zigzag strategist',
    archetype: 'zigzag',
    description: 'Alternates between aggressive surges and cautious pauses depending on player value and purse.',
  },
  {
    key: 'santhosh',
    name: 'Santhosh',
    personalityKey: 'aggressive',
    personalityLabel: 'Aggressive bidder',
    archetype: 'aggressive',
    description: 'Pushes hard on marquee stars and top-rated talent early and late in bidding wars.',
  },
  {
    key: 'vishnu',
    name: 'Vishnu',
    personalityKey: 'conservative',
    personalityLabel: 'Conservative bidder',
    archetype: 'conservative',
    description: 'Stays disciplined, avoids inflated wars, and protects long-term squad balance.',
  },
  {
    key: 'manish',
    name: 'Manish',
    personalityKey: 'balanced',
    personalityLabel: 'Balanced bidder',
    archetype: 'balanced',
    description: 'Builds evenly across batting, bowling, all-rounders, and wicket-keepers.',
  },
  {
    key: 'shankar',
    name: 'Shankar',
    personalityKey: 'specialist',
    personalityLabel: 'Specialist bidder',
    archetype: 'specialist',
    description: 'Targets scarce high-impact specialists like wicket-keepers, all-rounders, and strike bowlers.',
  },
  {
    key: 'karthik',
    name: 'Karthik',
    personalityKey: 'strategic',
    personalityLabel: 'Strategic bidder',
    archetype: 'strategic',
    description: 'Hunts high-value mid-tier performers while walking away from overpriced marquee battles.',
  },
  {
    key: 'jashwanth',
    name: 'Jashwanth',
    personalityKey: 'competitive',
    personalityLabel: 'Competitive bidder',
    archetype: 'competitive',
    description: 'Raises stubbornly in live bidding duels for proven players and role needs.',
  },
  {
    key: 'rohan',
    name: 'Rohan',
    personalityKey: 'budget',
    personalityLabel: 'Budget-focused bidder',
    archetype: 'budget',
    description: 'Strict purse guardian with tight per-player caps and strong reserves for remaining slots.',
  },
  {
    key: 'phani',
    name: 'Phani',
    personalityKey: 'adaptive',
    personalityLabel: 'Adaptive bidder',
    archetype: 'adaptive',
    description: 'Shifts bidding aggression dynamically based on remaining budget, squad gaps, and stage.',
  },
];

const BOT_BY_NAME = new Map(AI_BOT_ROSTER.map((b) => [b.name.toLowerCase(), b]));

export const getBotProfileByName = (name) => {
  if (!name || typeof name !== 'string') return null;
  return BOT_BY_NAME.get(name.trim().toLowerCase()) || null;
};

/**
 * Assigns the 9 named AI bots uniquely to available franchises without duplicating
 * either team assignments or bot names already present in the room.
 */
export const assignAiBotsToTeams = (availableTeams = [], existingParticipants = []) => {
  const usedNames = new Set(
    (existingParticipants || [])
      .filter((p) => p && (p.isBot || p.is_bot || String(p.id || p.userId || '').startsWith('bot_')))
      .map((p) => String(p.name || p.participant_name || '').trim().toLowerCase())
      .filter(Boolean)
  );
  const unusedRoster = AI_BOT_ROSTER.filter((b) => !usedNames.has(b.name.toLowerCase()));
  let fallbackIdx = 0;

  return (availableTeams || []).map((team, idx) => {
    const profile = unusedRoster[idx] || AI_BOT_ROSTER[(fallbackIdx++) % AI_BOT_ROSTER.length];
    return {
      team,
      bot: profile,
      botName: profile.name,
      personalityKey: profile.personalityKey,
      personalityLabel: profile.personalityLabel,
      archetype: profile.archetype,
    };
  });
};

export const BOT_COACHES = {
  MI: 'Sai',
  CSK: 'Santhosh',
  RCB: 'Vishnu',
  KKR: 'Manish',
  DC: 'Shankar',
  PBKS: 'Karthik',
  RR: 'Jashwanth',
  SRH: 'Rohan',
  GT: 'Phani',
  LSG: 'AI Manager',
};

export const getTeamBotName = (teamOrId) => {
  const id = typeof teamOrId === 'string' ? teamOrId : teamOrId?.id;
  if (id && BOT_COACHES[id]) return BOT_COACHES[id];
  const name = typeof teamOrId === 'object' ? teamOrId?.name : '';
  return name ? `${name} Bot` : 'AI Bot';
};

export const TEAMS = [
  { 
    id: 'MI', 
    name: 'MI', 
    shortName: 'MI',
    botName: BOT_COACHES.MI,
    color: 'bg-blue-600', 
    textColor: 'text-white',
    logo: '/logos/MI.svg'
  },
  { 
    id: 'CSK', 
    name: 'CSK', 
    shortName: 'CSK',
    botName: BOT_COACHES.CSK,
    color: 'bg-yellow-400', 
    textColor: 'text-black',
    logo: '/logos/CSK.svg'
  },
  { 
    id: 'RCB', 
    name: 'RCB', 
    shortName: 'RCB',
    botName: BOT_COACHES.RCB,
    color: 'bg-red-600', 
    textColor: 'text-white',
    logo: '/logos/RCB.svg'
  },
  { 
    id: 'KKR', 
    name: 'KKR', 
    shortName: 'KKR',
    botName: BOT_COACHES.KKR,
    color: 'bg-purple-800', 
    textColor: 'text-white',
    logo: '/logos/KKR.svg'
  },
  { 
    id: 'DC', 
    name: 'DC', 
    shortName: 'DC',
    botName: BOT_COACHES.DC,
    color: 'bg-blue-500', 
    textColor: 'text-white',
    logo: '/logos/DC.svg'
  },
  { 
    id: 'PBKS', 
    name: 'PBKS', 
    shortName: 'PBKS',
    botName: BOT_COACHES.PBKS,
    color: 'bg-red-500', 
    textColor: 'text-white',
    logo: '/logos/PBKS.svg'
  },
  { 
    id: 'RR', 
    name: 'RR', 
    shortName: 'RR',
    botName: BOT_COACHES.RR,
    color: 'bg-pink-600', 
    textColor: 'text-white',
    logo: '/logos/RR.svg'
  },
  { 
    id: 'SRH', 
    name: 'SRH', 
    shortName: 'SRH',
    botName: BOT_COACHES.SRH,
    color: 'bg-orange-500', 
    textColor: 'text-white',
    logo: '/logos/SRH.svg'
  },
  { 
    id: 'GT', 
    name: 'GT', 
    shortName: 'GT',
    botName: BOT_COACHES.GT,
    color: 'bg-slate-700', 
    textColor: 'text-white',
    logo: '/logos/GT.svg'
  },
  { 
    id: 'LSG', 
    name: 'LSG', 
    shortName: 'LSG',
    botName: BOT_COACHES.LSG,
    color: 'bg-pink-800', 
    textColor: 'text-white',
    logo: '/logos/LSG.svg'
  },
];

export const TEAM_THEME = {
  MI: { fullName: 'Mumbai Indians', primary: '#004BA0', accent: '#D1AB3E', text: '#FFFFFF' },
  CSK: { fullName: 'Chennai Super Kings', primary: '#F9CD05', accent: '#0081E9', text: '#111827' },
  RCB: { fullName: 'Royal Challengers Bengaluru', primary: '#EC1C24', accent: '#D4AF37', text: '#FFFFFF' },
  KKR: { fullName: 'Kolkata Knight Riders', primary: '#3A225D', accent: '#B3A123', text: '#FFFFFF' },
  DC: { fullName: 'Delhi Capitals', primary: '#17479E', accent: '#EF1B23', text: '#FFFFFF' },
  PBKS: { fullName: 'Punjab Kings', primary: '#ED1B24', accent: '#DCDDDF', text: '#FFFFFF' },
  RR: { fullName: 'Rajasthan Royals', primary: '#EA1A85', accent: '#254AA5', text: '#FFFFFF' },
  SRH: { fullName: 'Sunrisers Hyderabad', primary: '#FF822A', accent: '#111827', text: '#111827' },
  GT: { fullName: 'Gujarat Titans', primary: '#1B2133', accent: '#B69553', text: '#FFFFFF' },
  LSG: { fullName: 'Lucknow Super Giants', primary: '#A72056', accent: '#0057E2', text: '#FFFFFF' },
};

