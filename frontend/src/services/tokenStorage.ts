const TOKEN_KEY = 'token';
const REDIRECT_KEY = 'auth_redirect';
const STATE_PREFIX = 'login_state:';
const OLD_STATE_KEY = 'oauth_states';
const LEGACY_STATE_KEY = 'oauth_state';
const STATE_TTL_MS = 10 * 60_000;
const MAX_STATES = 5;
const STATE_FORMAT = /^[0-9a-f]{64}$/;

function isPlausibleJwt(token: string): boolean {
    return token.length < 4096 && /^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]*$/.test(token);
}

export function getStoredToken(): string | null {
    try {
        const token = localStorage.getItem(TOKEN_KEY);
        if (!token) return null;
        if (!isPlausibleJwt(token)) {
            localStorage.removeItem(TOKEN_KEY);
            return null;
        }
        return token;
    } catch {
        return null;
    }
}

export function storeToken(token: string | null) {
    try {
        if (token && isPlausibleJwt(token)) localStorage.setItem(TOKEN_KEY, token);
        else localStorage.removeItem(TOKEN_KEY);
    } catch {
    }
}

export function clearAuthStorage() {
    try {
        localStorage.removeItem(TOKEN_KEY);
        sessionStorage.removeItem(LEGACY_STATE_KEY);
    } catch {
    }
}

export function decodeJwtPayload(token: string): Record<string, unknown> | null {
    try {
        const parts = token.split('.');
        if (parts.length !== 3) return null;
        const base64 = parts[1].replace(/-/g, '+').replace(/_/g, '/');
        const padded = base64 + '='.repeat((4 - (base64.length % 4)) % 4);
        const json = decodeURIComponent(
            atob(padded)
                .split('')
                .map((c) => '%' + c.charCodeAt(0).toString(16).padStart(2, '0'))
                .join('')
        );
        const payload = JSON.parse(json);
        return payload && typeof payload === 'object' ? payload : null;
    } catch {
        return null;
    }
}

const isFresh = (startedAt: number, now: number) => startedAt > 0 && startedAt <= now && now - startedAt < STATE_TTL_MS;

function pendingLogins(now: number) {
    const logins: { key: string; startedAt: number }[] = [];
    for (const key of Object.keys(localStorage)) {
        if (!key.startsWith(STATE_PREFIX)) continue;
        const startedAt = Number(localStorage.getItem(key));
        if (isFresh(startedAt, now)) logins.push({ key, startedAt });
        else localStorage.removeItem(key);
    }
    return logins.toSorted((a, b) => a.startedAt - b.startedAt);
}

export function createOAuthState(): string | null {
    const bytes = new Uint8Array(32);
    crypto.getRandomValues(bytes);
    const state = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
    const now = Date.now();
    try {
        localStorage.removeItem(OLD_STATE_KEY);
        for (const { key } of pendingLogins(now).slice(0, -(MAX_STATES - 1))) localStorage.removeItem(key);
        localStorage.setItem(STATE_PREFIX + state, String(now));
        return localStorage.getItem(STATE_PREFIX + state) ? state : null;
    } catch {
        return null;
    }
}

export function consumeOAuthState(state: string | null): boolean {
    if (!state || !STATE_FORMAT.test(state)) return false;
    try {
        const startedAt = Number(localStorage.getItem(STATE_PREFIX + state));
        localStorage.removeItem(STATE_PREFIX + state);
        return isFresh(startedAt, Date.now());
    } catch {
        return false;
    }
}

export function storeRedirect(path: string) {
    try {
        localStorage.setItem(REDIRECT_KEY, path);
    } catch {
    }
}

export function takeRedirect(): string | null {
    try {
        const v = localStorage.getItem(REDIRECT_KEY);
        localStorage.removeItem(REDIRECT_KEY);
        return v;
    } catch {
        return null;
    }
}
