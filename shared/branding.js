/**
 * Shared brand identity, developer profile, auction modes, and attribution
 * metadata consumed across Web, Android, and iOS platforms.
 */

export const APP_NAME = 'IPL Auction';
export const APP_TAGLINE = 'Multi-Platform Real-Time Cricket Auction Engine';
export const APP_VERSION = '2.0.0';
export const APP_DOMAIN = 'iplauctionlive.com';
export const LEGACY_APP_NAME = 'CrickAuction';

export const DEVELOPER = {
  name: 'Vangimalla Roopeswara Sai Reddy',
  shortName: 'Roopeswara Sai Reddy',
  initials: 'VR',
  projectOwner: 'Vangimalla Roopeswara Sai Reddy',
  projectName: 'IPL Auction',
  projectType: 'Full-Stack Web and Mobile Application',
  role: 'Creator & Developer',
  college: 'Amrita Vishwa Vidyapeetham, Chennai',
  degree: 'B.Tech Computer Science and Engineering',
  batch: '2028',
  graduationYear: '2028',
  academicLine: 'B.Tech Computer Science and Engineering (Graduation Year: 2028) • Amrita Vishwa Vidyapeetham, Chennai',
  contactEmail: 'contact@iplauctionlive.com',
  githubUrl: 'https://github.com/vangimallaroopeswarasaireddy/ipl-auction',
};

export const DOMAIN_ARCHITECTURE = {
  web: 'www.iplauctionlive.com',
  api: 'api.iplauctionlive.com',
  admin: 'admin.iplauctionlive.com',
};

export const DEVELOPER_NOTE = {
  heading: 'NOTE FROM THE DEVELOPER',
  subtitle: `${DEVELOPER.name} | ${DEVELOPER.role}`,
  institutionLine: `${DEVELOPER.degree} • ${DEVELOPER.college} • Batch ${DEVELOPER.batch}`,
  paragraphs: [
    'Welcome to my IPL Auction platform!',
    "I'm a Computer Science and Engineering student passionate about cricket, software development, and building interactive applications.",
    'This platform is designed to deliver an engaging cricket auction experience, allowing users to create teams, participate in bidding, manage budgets, and experience the excitement of an IPL-style auction.',
    "I'm continuously working to improve the platform's performance, user experience, and features.",
    'Thank you for using my project!',
  ],
};

export const WHAT_POWERS_PLATFORM = [
  'Interactive cricket auction experience',
  'Real-time bidding functionality, where supported',
  'Team and player management',
  'Auction budget tracking',
  'Modern web technology',
  'Continuous improvements',
];

export const ATTRIBUTION = {
  license: 'Apache-2.0',
  originalProject: 'CrickAuction',
  originalAuthor: 'Shaurya Upadhyay',
  notice:
    'Licensed under the Apache License, Version 2.0. Based on the original CrickAuction codebase by Shaurya Upadhyay, customized and expanded into IPL Auction by Vangimalla Roopeswara Sai Reddy.',
};

export const AUCTION_MODES = [
  {
    id: 'mini',
    name: 'Mini Auction (IPL 2027)',
    shortName: 'Mini Auction',
    badge: '2027 RETENTIONS',
    budgetCr: 130,
    minSquad: 15,
    maxSquad: 25,
    maxOverseas: 8,
    summary: 'Real-world retained cores and released star pool with flexible salary caps.',
  },
  {
    id: 'mega',
    name: 'Mega Auction',
    shortName: 'Mega Auction',
    badge: 'FULL REBUILD',
    budgetCr: 120,
    minSquad: 15,
    maxSquad: 25,
    maxOverseas: 8,
    summary: 'Clean slate across all 10 franchises from marquee sets to uncapped gems.',
  },
  {
    id: 'sprint11',
    name: 'Classic XI',
    shortName: 'Classic XI',
    badge: '11-PLAYER',
    budgetCr: 90,
    minSquad: 11,
    maxSquad: 11,
    maxOverseas: 4,
    summary: 'Fast tactical draft to build a balanced playing XI under a strict cap.',
  },
  {
    id: 'sprint5',
    name: 'Mini Sprint',
    shortName: 'Mini Sprint',
    badge: '5-A-SIDE',
    budgetCr: 60,
    minSquad: 5,
    maxSquad: 5,
    maxOverseas: 2,
    summary: 'High-stakes 5-player blitz ideal for quick head-to-head battles.',
  },
  {
    id: 'legends',
    name: 'All-Time Legends',
    shortName: 'Legends',
    badge: 'HALL OF FAME',
    budgetCr: 100,
    minSquad: 11,
    maxSquad: 15,
    maxOverseas: 5,
    summary: 'Iconic T20 titans and Hall-of-Fame greats in a focused championship draft.',
  },
];

export const AUCTION_MODE_MAP = Object.fromEntries(
  AUCTION_MODES.map((mode) => [mode.id, mode])
);
