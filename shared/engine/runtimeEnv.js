/**
 * Runtime environment registry for isomorphic shared code running on
 * Vite Web (`import.meta.env`), Expo React Native (`process.env.EXPO_PUBLIC_*`),
 * and Node test runners (`process.env`).
 */

let customRuntimeEnv = {};

export function setRuntimeEnv(env = {}) {
  if (!env || typeof env !== 'object') return;
  customRuntimeEnv = { ...customRuntimeEnv, ...env };
}

export function getRuntimeEnv(explicitEnv = null) {
  const processEnv =
    typeof process !== 'undefined' && process && process.env ? process.env : {};
  if (explicitEnv && typeof explicitEnv === 'object') {
    return { ...processEnv, ...customRuntimeEnv, ...explicitEnv };
  }
  return { ...processEnv, ...customRuntimeEnv };
}

export function readEnvVar(env, viteKey, expoKey = null, fallback = '') {
  const source = getRuntimeEnv(env);
  if (viteKey && source[viteKey] !== undefined && source[viteKey] !== '') {
    return String(source[viteKey]).trim();
  }
  if (expoKey && source[expoKey] !== undefined && source[expoKey] !== '') {
    return String(source[expoKey]).trim();
  }
  return fallback;
}
