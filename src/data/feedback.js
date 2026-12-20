/**
 * Developer Note configuration consumed by src/components/community/DevNote.jsx.
 */

import {
  DEVELOPER,
  DEVELOPER_NOTE,
  WHAT_POWERS_PLATFORM,
} from '../../shared/branding.js';

export const DEV_NOTE_CONFIG = {
  name: DEVELOPER.name,
  initials: DEVELOPER.initials,
  role: DEVELOPER.role,
  institutionLine: DEVELOPER_NOTE.institutionLine,
  avatarUrl: import.meta.env.VITE_DEV_AVATAR_URL || '',
  heading: DEVELOPER_NOTE.heading,
  subtitle: DEVELOPER_NOTE.subtitle,
  paragraphs: DEVELOPER_NOTE.paragraphs,
  copy: DEVELOPER_NOTE.paragraphs.join(' '),
  chips: WHAT_POWERS_PLATFORM,
  feedbackBtnText: 'Send feedback',
};
