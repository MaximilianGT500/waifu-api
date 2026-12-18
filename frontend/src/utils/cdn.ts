import { createLocalStore } from './localStore';
import { getEnv } from './env';

export interface CdnOption {
    name?: string;
    label: string;
    url: string;
}

const CDN_PREFERENCE_KEY = 'cdn-base-url';

function parseBaseUrl(value: string | undefined): URL | null {
    if (!value) return null;
    try {
        const url = new URL(value);
        if (!['https:', 'http:'].includes(url.protocol) || url.username || url.password || url.search || url.hash) return null;
        url.pathname = url.pathname.replace(/\/+$/, '') || '/';
        return url;
    } catch {
        return null;
    }
}

function parseCdnOptions(value: string | undefined): CdnOption[] {
    if (!value) return [];
    const options: CdnOption[] = [];
    const seen = new Set<string>();

    for (const entry of value.split(';')) {
        const divider = entry.indexOf('|');
        if (divider < 1) continue;
        const label = entry.slice(0, divider).trim();
        const url = parseBaseUrl(entry.slice(divider + 1).trim());
        if (!label || !url) continue;
        const normalized = `${url.origin}${url.pathname === '/' ? '' : url.pathname}`;
        if (seen.has(normalized)) continue;
        seen.add(normalized);
        options.push({ label, url: normalized });
    }

    return options;
}

function parseConfiguredEndpoints(value: string | undefined): CdnOption[] {
    if (!value) return [];
    const options: CdnOption[] = [];

    for (const entry of value.split(';')) {
        const parts = entry.split('|');
        if (parts.length !== 3) continue;
        const [name, rawLabel, rawUrl] = parts.map((part) => part.trim());
        const url = parseBaseUrl(rawUrl);
        if (!/^[a-z0-9][a-z0-9_]{0,31}$/.test(name) || !rawLabel || !url) continue;
        options.push({ name, label: rawLabel, url: `${url.origin}${url.pathname === '/' ? '' : url.pathname}` });
    }

    return options;
}

function baseUrlValue(url: URL): string {
    return `${url.origin}${url.pathname === '/' ? '' : url.pathname}`;
}

const primaryBase = parseBaseUrl(getEnv('VITE_CDN_BASE_URL') || getEnv('VITE_CDN_ORIGIN'));
const mirrorOptions = [
    ...parseConfiguredEndpoints(getEnv('VITE_CDN_ENDPOINTS')),
    ...parseCdnOptions(getEnv('VITE_CDN_OPTIONS')),
];
const seenCdnUrls = new Set<string>();
export const CDN_OPTIONS: CdnOption[] = primaryBase ? [
    { label: getEnv('VITE_CDN_PRIMARY_LABEL')?.trim() || 'Main CDN', url: baseUrlValue(primaryBase) },
    ...mirrorOptions.filter((option) => {
        if (seenCdnUrls.has(option.url) || option.url === baseUrlValue(primaryBase)) return false;
        seenCdnUrls.add(option.url);
        return true;
    }),
] : [];

const selectedCdn = createLocalStore<string>(
    CDN_PREFERENCE_KEY,
    (value) => CDN_OPTIONS.some((option) => option.url === value) ? value! : CDN_OPTIONS[0]?.url ?? '',
    (value) => CDN_OPTIONS.some((option) => option.url === value) ? value : null,
);

export const useSelectedCdn = () => selectedCdn.use();
export const getSelectedCdn = () => selectedCdn.get();

export function setSelectedCdn(url: string) {
    if (CDN_OPTIONS.some((option) => option.url === url)) selectedCdn.set(url);
}

export function cdnUrl(imageUrl: string): string {
    const configuredBase = primaryBase;
    const selectedBase = parseBaseUrl(getSelectedCdn());
    if (!configuredBase || !selectedBase) return imageUrl;

    try {
        const source = new URL(imageUrl);
        if (source.origin !== configuredBase.origin) return imageUrl;

        const basePath = configuredBase.pathname.replace(/\/+$/, '');
        if (basePath && source.pathname !== basePath && !source.pathname.startsWith(`${basePath}/`)) return imageUrl;

        const imagePath = basePath ? source.pathname.slice(basePath.length) : source.pathname;
        const targetPrefix = selectedBase.pathname.replace(/\/+$/, '');
        const path = `${targetPrefix}${imagePath.startsWith('/') ? imagePath : `/${imagePath}`}`;
        return `${selectedBase.origin}${path}${source.search}${source.hash}`;
    } catch {
        return imageUrl;
    }
}
