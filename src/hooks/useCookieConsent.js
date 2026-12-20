import { useEffect, useState } from 'react';
import { getCookieConsent, subscribeCookieConsent } from '../lib/cookieConsent';

export function useCookieConsent() {
  const [consent, setConsent] = useState(() => getCookieConsent());

  useEffect(() => subscribeCookieConsent(setConsent), []);

  return consent;
}

export function useOptionalConsent() {
  return useCookieConsent() === 'accepted';
}
