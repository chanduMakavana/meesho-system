import { createClient } from '@supabase/supabase-js';

const STORAGE_KEY = 'meesho_supabase_config_v1';
const REMEMBER_DEVICE_KEY = 'meesho_remember_device_v1';
const REMEMBERED_LOGIN_KEY = 'meesho_remembered_login_v1';

export function getRememberDevicePref() {
  if (typeof window === 'undefined') return true;
  try {
    const val = window.localStorage.getItem(REMEMBER_DEVICE_KEY);
    return val !== '0';
  } catch {
    return true;
  }
}

export function setRememberDevicePref(remember) {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(REMEMBER_DEVICE_KEY, remember ? '1' : '0');
    if (!remember) {
      window.localStorage.removeItem(REMEMBERED_LOGIN_KEY);
    }
  } catch {
    // Ignore storage quota errors
  }
}

export function getRememberedLoginIdentifier() {
  if (typeof window === 'undefined') return '';
  try {
    if (!getRememberDevicePref()) return '';
    return window.localStorage.getItem(REMEMBERED_LOGIN_KEY) || '';
  } catch {
    return '';
  }
}

export function setRememberedLoginIdentifier(identifier) {
  if (typeof window === 'undefined') return;
  try {
    if (!getRememberDevicePref()) {
      window.localStorage.removeItem(REMEMBERED_LOGIN_KEY);
      return;
    }
    const clean = String(identifier || '').trim();
    if (clean) {
      window.localStorage.setItem(REMEMBERED_LOGIN_KEY, clean);
    }
  } catch {
    // Ignore storage quota errors
  }
}

const dynamicAuthStorage = {
  getItem(key) {
    if (typeof window === 'undefined') return null;
    try {
      return window.localStorage.getItem(key) ?? window.sessionStorage.getItem(key);
    } catch {
      return null;
    }
  },
  setItem(key, value) {
    if (typeof window === 'undefined') return;
    try {
      if (getRememberDevicePref()) {
        window.sessionStorage.removeItem(key);
        window.localStorage.setItem(key, value);
      } else {
        window.localStorage.removeItem(key);
        window.sessionStorage.setItem(key, value);
      }
    } catch {
      // Ignore storage quota errors
    }
  },
  removeItem(key) {
    if (typeof window === 'undefined') return;
    try {
      window.localStorage.removeItem(key);
      window.sessionStorage.removeItem(key);
    } catch {
      // Ignore storage errors
    }
  },
};

export function getEnvSupabaseConfig() {
  const url = (import.meta.env && import.meta.env.VITE_SUPABASE_URL ? import.meta.env.VITE_SUPABASE_URL : '').trim();
  const anonKey = (import.meta.env && import.meta.env.VITE_SUPABASE_ANON_KEY ? import.meta.env.VITE_SUPABASE_ANON_KEY : '').trim();
  if (!url || !anonKey) return null;
  return { url, anonKey };
}

export function getSavedSupabaseConfig() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (parsed?.url && parsed?.anonKey) return parsed;
    return null;
  } catch {
    return null;
  }
}

export function getActiveSupabaseConfig() {
  return getEnvSupabaseConfig() || getSavedSupabaseConfig();
}

export function isEnvSupabaseConfigured() {
  return Boolean(getEnvSupabaseConfig());
}

export function parseSupabaseCredentials(urlInput, keyInput) {
  let url = String(urlInput || '').trim();
  try {
    const u = new URL(url);
    url = `${u.protocol}//${u.host}`;
  } catch {
    url = url.replace(/\/+$/, '');
  }
  const anonKey = String(keyInput || '').trim();
  if (!/^https:\/\/[a-z0-9-]+\.supabase\.co$/i.test(url) && !/^https?:\/\/.+/i.test(url)) {
    throw new Error('Please enter a valid Supabase Project URL (e.g. https://xyzcompany.supabase.co).');
  }
  if (anonKey.length < 20) {
    throw new Error('Please enter a valid Supabase Anon / Publishable Key.');
  }
  return { url, anonKey };
}

let cachedClient = null;
let cachedKey = '';

export function getSupabaseClient() {
  const cfg = getActiveSupabaseConfig();
  if (!cfg) return null;
  const sig = `${cfg.url}|${cfg.anonKey}`;
  if (cachedClient && cachedKey === sig) return cachedClient;

  cachedClient = createClient(cfg.url, cfg.anonKey, {
    auth: {
      storage: dynamicAuthStorage,
      persistSession: true,
      autoRefreshToken: true,
      detectSessionInUrl: true,
    },
  });
  cachedKey = sig;
  return cachedClient;
}

export function saveAndInitSupabaseConfig(cfg) {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(cfg));
  cachedClient = null;
  cachedKey = '';
  return getSupabaseClient();
}

export function normalizeIndianPhone(raw) {
  let digits = String(raw || '').replace(/\D/g, '');
  if (digits.length === 12 && digits.startsWith('91')) {
    digits = digits.slice(2);
  } else if (digits.length === 11 && digits.startsWith('0')) {
    digits = digits.slice(1);
  } else if (digits.length > 10) {
    digits = digits.slice(-10);
  }
  return digits;
}

export function clearSavedSupabaseConfig() {
  localStorage.removeItem(STORAGE_KEY);
  cachedClient = null;
  cachedKey = '';
}
