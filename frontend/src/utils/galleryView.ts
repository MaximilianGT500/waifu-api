import { createLocalStore, parseJson } from './localStore';
import { readLocal, removeLocal, writeLocal } from './storage';

export type GalleryLayoutMode = 'pages' | 'endless';
export type CardSize = 'small' | 'medium' | 'large';

export interface GalleryView {
    layout: GalleryLayoutMode;
    size: CardSize;
    rememberFilters: boolean;
}

const DEFAULT_GALLERY_VIEW: GalleryView = { layout: 'pages', size: 'medium', rememberFilters: true };

const parseView = (raw: string | null): GalleryView => {
    const value = parseJson(raw) as Partial<GalleryView> | null;
    if (!value || typeof value !== 'object') return DEFAULT_GALLERY_VIEW;
    return {
        layout: value.layout === 'endless' ? 'endless' : 'pages',
        size: value.size === 'small' || value.size === 'large' ? value.size : 'medium',
        rememberFilters: value.rememberFilters !== false,
    };
};

const viewStore = createLocalStore<GalleryView>('gallery-view', parseView, (value) => JSON.stringify(value));

export const useGalleryView = () => {
    const view = viewStore.use();
    const update = (patch: Partial<GalleryView>) => viewStore.set({ ...viewStore.get(), ...patch });
    return [view, update] as const;
};

const FILTERS_KEY = 'gallery-filters';

const REMEMBERED_KEYS = new Set([
    'orderBy', 'isNsfw', 'orientation', 'isAnimated', 'width', 'height', 'byteSize', 'screen', 'maxCrop', 'pageSize',
    'includedTags', 'excludedTags', 'includedArtists', 'excludedArtists', 'includedIds', 'excludedIds',
    'color', 'colorTolerance', 'since',
]);

const MAX_SAVED_LENGTH = 4000;

const rememberable = (params: URLSearchParams) => {
    const out = new URLSearchParams();
    params.forEach((value, key) => {
        if (REMEMBERED_KEYS.has(key) && value.length <= 200) out.append(key, value);
    });
    return out;
};

const isDefaultOnly = (params: URLSearchParams) => {
    for (const [key, value] of params) {
        if (key !== 'orderBy' || value !== 'Random') return false;
    }
    return true;
};

export const saveGalleryFilters = (params: URLSearchParams) => {
    const kept = rememberable(params);
    const raw = kept.toString();
    if (isDefaultOnly(kept) || raw.length > MAX_SAVED_LENGTH) removeLocal(FILTERS_KEY);
    else writeLocal(FILTERS_KEY, raw);
};

export const savedGalleryFilters = (): string | null => {
    const raw = readLocal(FILTERS_KEY);
    if (!raw || raw.length > MAX_SAVED_LENGTH) return null;
    const kept = rememberable(new URLSearchParams(raw));
    return isDefaultOnly(kept) ? null : kept.toString();
};

export const clearGalleryFilters = () => removeLocal(FILTERS_KEY);

export const isDefaultGalleryView = (view: GalleryView) =>
    view.layout === DEFAULT_GALLERY_VIEW.layout && view.size === DEFAULT_GALLERY_VIEW.size && view.rememberFilters === DEFAULT_GALLERY_VIEW.rememberFilters;

export const resetGalleryView = () => {
    clearGalleryFilters();
    viewStore.set(DEFAULT_GALLERY_VIEW);
};

export const describeGalleryView = (view: GalleryView) => [
    view.layout === 'endless' ? 'Endless grid' : 'Album pages',
    `${view.size[0].toUpperCase()}${view.size.slice(1)} cards`,
    view.rememberFilters ? 'filters remembered' : 'filters not remembered',
].join(' · ');

export const FEATURED_IMAGE_SIZES: Record<CardSize, string> = {
    small: '(min-width: 1280px) 18rem, (min-width: 1024px) 22rem, (min-width: 640px) 40vw, 60vw',
    medium: '(min-width: 1280px) 27rem, (min-width: 1024px) 33rem, (min-width: 640px) 62vw, 66vw',
    large: '(min-width: 1280px) 44rem, (min-width: 640px) 60vw, 64vw',
};

export const CARD_IMAGE_SIZES: Record<GalleryLayoutMode, Record<CardSize, string>> = {
    pages: {
        small: '(min-width: 1280px) 9rem, (min-width: 1024px) 11rem, (min-width: 640px) 20vw, 30vw',
        medium: '(min-width: 1280px) 13rem, (min-width: 1024px) 16rem, (min-width: 640px) 30vw, 32vw',
        large: '(min-width: 1280px) 22rem, (min-width: 640px) 30vw, 32vw',
    },
    endless: {
        small: '(min-width: 640px) 10rem, 31vw',
        medium: '(min-width: 640px) 14rem, 47vw',
        large: '(min-width: 640px) 19rem, 92vw',
    },
};
