
import { useEffect, useId, useRef, useState } from 'react';

const GOOGLE_SCRIPT_URL = 'https://accounts.google.com/gsi/client';
const SCRIPT_LOAD_TIMEOUT_MS = 15_000;

let googleScriptPromise = null;
let initializedClientId = null;

// Google Identity Services is initialized once for the whole page. Its single
// callback dispatches credentials to the button that initiated the flow.
const credentialHandlers = new Map();

function dispatchGoogleCredential(response) {
  const state = response?.state;
  const handler = state
    ? credentialHandlers.get(state)
    : credentialHandlers.size === 1
    ? credentialHandlers.values().next().value
    : null;

  handler?.(response);
}

function findGoogleScript() {
  return Array.from(document.scripts).find(
    (script) => script.src === GOOGLE_SCRIPT_URL
  );
}

function loadGoogleIdentity() {
  if (typeof window === 'undefined' || typeof document === 'undefined') {
    return Promise.reject(
      new Error('Google sign-in is only available in a browser.')
    );
  }

  if (window.google?.accounts?.id) {
    return Promise.resolve(window.google);
  }

  if (googleScriptPromise) {
    return googleScriptPromise;
  }

  let script = findGoogleScript();

  if (script?.dataset.iplGoogleIdentityState === 'failed') {
    script.remove();
    script = null;
  }

  googleScriptPromise = new Promise((resolve, reject) => {
    const finish = () => {
      script?.removeEventListener('load', handleLoad);
      script?.removeEventListener('error', handleError);
      window.clearTimeout(timeoutId);
    };

    const fail = (message) => {
      finish();
      if (script) script.dataset.iplGoogleIdentityState = 'failed';
      googleScriptPromise = null;
      reject(new Error(message));
    };

    const handleLoad = () => {
      if (!window.google?.accounts?.id) {
        fail('Google sign-in loaded, but could not be initialized. Please try again.');
        return;
      }

      finish();
      if (script) script.dataset.iplGoogleIdentityState = 'loaded';
      resolve(window.google);
    };

    const handleError = () => {
      fail('Unable to load Google sign-in. Check your internet connection and try again.');
    };

    const timeoutId = window.setTimeout(() => {
      fail('Google sign-in took too long to load. Check your internet connection and try again.');
    }, SCRIPT_LOAD_TIMEOUT_MS);

    if (!script) {
      script = document.createElement('script');
      script.src = GOOGLE_SCRIPT_URL;
      script.async = true;
      script.defer = true;
      script.dataset.iplGoogleIdentityState = 'loading';
      document.head.appendChild(script);
    }

    script.addEventListener('load', handleLoad, { once: true });
    script.addEventListener('error', handleError, { once: true });

    // The script may have completed between the initial check and listeners
    // being attached, especially during React Strict Mode remounts.
    if (window.google?.accounts?.id) {
      handleLoad();
    } else if (script.dataset.iplGoogleIdentityState === 'loaded') {
      handleLoad();
    }
  });

  return googleScriptPromise;
}

function initializeGoogleIdentity(google, clientId) {
  if (initializedClientId === clientId) return;

  if (initializedClientId && initializedClientId !== clientId) {
    throw new Error(
      'Google sign-in is already configured for a different client ID. Refresh the page and try again.'
    );
  }

  google.accounts.id.initialize({
    client_id: clientId,
    callback: dispatchGoogleCredential,
  });

  initializedClientId = clientId;
}

const GoogleSignInButton = ({
  onCredential,
  onError,
  width = 280,
  disabled = false,
}) => {
  const buttonRef = useRef(null);
  const containerRef = useRef(null);
  const callbacksRef = useRef({ onCredential, onError });
  const reactId = useId().replace(/[^a-zA-Z0-9_-]/g, '');
  const buttonState = `ipl-google-button-${reactId}`;
  const clientId = String(import.meta.env.VITE_GOOGLE_CLIENT_ID || '').trim();

  const [retryCount, setRetryCount] = useState(0);
  const [loadState, setLoadState] = useState(() => ({
    status: !clientId
      ? 'unconfigured'
      : typeof window !== 'undefined' && window.google?.accounts?.id
      ? 'ready'
      : 'loading',
    message: !clientId
      ? 'Google sign-in is unavailable until VITE_GOOGLE_CLIENT_ID is configured.'
      : '',
  }));

  // Parent components can create new callbacks on each render. Keeping the
  // latest versions in a ref avoids tearing down and reinitializing GIS.
  useEffect(() => {
    callbacksRef.current = { onCredential, onError };
  }, [onCredential, onError]);

  useEffect(() => {
    const buttonElement = buttonRef.current;

    if (!clientId || !buttonElement) {
      return undefined;
    }

    let cancelled = false;
    let isRegistered = false;

    const handleCredential = (response) => {
      if (!response?.credential) {
        callbacksRef.current.onError?.(
          new Error('Google sign-in did not return a valid credential. Please try again.')
        );
        return;
      }

      Promise.resolve()
        .then(() => callbacksRef.current.onCredential?.(response.credential))
        .catch((error) => {
          callbacksRef.current.onError?.(error);
        });
    };

    loadGoogleIdentity()
      .then((google) => {
        if (cancelled) return;

        initializeGoogleIdentity(google, clientId);
        credentialHandlers.set(buttonState, handleCredential);
        isRegistered = true;

        const maxAvailableWidth = containerRef.current?.clientWidth || width;
        const resolvedWidth = Math.max(200, Math.min(width, maxAvailableWidth, 400));

        buttonElement.replaceChildren();
        google.accounts.id.renderButton(buttonElement, {
          type: 'standard',
          theme: 'filled_black',
          size: 'large',
          text: 'continue_with',
          shape: 'rectangular',
          width: resolvedWidth,
          logo_alignment: 'left',
          state: buttonState,
        });

        setLoadState({ status: 'ready', message: '' });
      })
      .catch((error) => {
        if (!cancelled) {
          const message =
            error instanceof Error
              ? error.message
              : 'Google sign-in could not be initialized. Please try again.';
          setLoadState({ status: 'error', message });
          callbacksRef.current.onError?.(
            error instanceof Error ? error : new Error(message)
          );
        }
      });

    return () => {
      cancelled = true;
      if (isRegistered) credentialHandlers.delete(buttonState);
      buttonElement.replaceChildren();
    };
  }, [buttonState, clientId, width, retryCount]);

  const handleRetry = () => {
    setLoadState({ status: 'loading', message: '' });
    setRetryCount((count) => count + 1);
  };

  if (loadState.status === 'unconfigured') {
    return (
      <div className="w-full rounded-xl border border-amber-500/25 bg-amber-500/10 px-4 py-3 text-center text-[11px] font-semibold text-amber-200">
        {loadState.message}
      </div>
    );
  }

  return (
    <div ref={containerRef} className="w-full flex flex-col items-center gap-2">
      {loadState.status === 'loading' && (
        <div
          aria-busy="true"
          className="h-10 w-full max-w-[300px] rounded bg-white/5 border border-white/10 flex items-center justify-center text-[11px] font-bold uppercase tracking-wider text-slate-400 animate-pulse"
        >
          Loading Google Sign-In...
        </div>
      )}

      <div
        className={`flex justify-center transition-opacity ${
          disabled ? 'pointer-events-none opacity-60' : ''
        } ${loadState.status === 'error' ? 'hidden' : ''}`}
      >
        <div ref={buttonRef} />
      </div>

      {loadState.status === 'error' && (
        <button
          type="button"
          onClick={handleRetry}
          className="w-full max-w-[300px] h-10 rounded-xl bg-white/10 hover:bg-white/15 border border-white/15 text-xs font-bold text-white transition-colors cursor-pointer"
        >
          Retry Google Sign-In
        </button>
      )}
    </div>
  );
};

export default GoogleSignInButton;
