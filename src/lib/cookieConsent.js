export const COOKIE_CONSENT_KEY = 'cookie_consent_status';
export const COOKIE_CONSENT_EVENT = 'cookie-consent-updated';
export const COOKIE_PREFERENCES_EVENT = 'open-cookie-preferences';

export function getCookieConsent() {
  if (typeof window === 'undefined') return null;
  try {
    const val = window.localStorage.getItem(COOKIE_CONSENT_KEY);
    return val === 'accepted' || val === 'declined' ? val : null;
  } catch {
    return null;
  }
}

export function hasOptionalConsent() {
  return getCookieConsent() === 'accepted';
}

export function setCookieConsent(status) {
  const normalized = status === 'accepted' ? 'accepted' : 'declined';
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.setItem(COOKIE_CONSENT_KEY, normalized);
    } catch {
      // Ignore private-mode storage restrictions
    }
    window.dispatchEvent(
      new CustomEvent(COOKIE_CONSENT_EVENT, { detail: normalized })
    );
  }
  return normalized;
}

export function openCookiePreferences() {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent(COOKIE_PREFERENCES_EVENT));
  }
}

export function subscribeCookieConsent(callback) {
  if (typeof window === 'undefined') return () => {};
  const handleCustom = (event) => {
    const next =
      event?.detail === 'accepted' || event?.detail === 'declined'
        ? event.detail
        : getCookieConsent();
    callback(next);
  };
  const handleStorage = (event) => {
    if (event.key === COOKIE_CONSENT_KEY) {
      callback(getCookieConsent());
    }
  };
  window.addEventListener(COOKIE_CONSENT_EVENT, handleCustom);
  window.addEventListener('storage', handleStorage);
  return () => {
    window.removeEventListener(COOKIE_CONSENT_EVENT, handleCustom);
    window.removeEventListener('storage', handleStorage);
  };
}
