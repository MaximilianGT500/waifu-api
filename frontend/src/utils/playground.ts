import { parseScreen, validCrop } from './screen.ts';

export const DIMENSION_PATTERN = /^(>=|<=|>|<|=)?\d{1,9}$/;

const LIST_KEYS = ['includedTags', 'excludedTags', 'includedArtists', 'excludedArtists'];

const ORDER: string[] = ['isNsfw', 'orientation', 'isAnimated', ...LIST_KEYS, 'width', 'height', 'byteSize', 'screen', 'maxCrop', 'color', 'colorTolerance', 'orderBy', 'page', 'pageSize'];
const NUMERIC = new Set(['page', 'pageSize', 'colorTolerance']);
const DIMENSIONS = new Set(['width', 'height', 'byteSize']);
const HEX = /^[0-9A-Fa-f]{6}$/;

export const requestParams = (search: URLSearchParams): [string, string][] => {
    const entries: [string, string][] = [];
    for (const key of ORDER) {
        for (const value of search.getAll(key)) {
            const trimmed = value.trim();
            if (!trimmed) continue;
            if (DIMENSIONS.has(key) && !DIMENSION_PATTERN.test(trimmed)) continue;
            if (NUMERIC.has(key) && !/^\d{1,4}$/.test(trimmed)) continue;
            if (key === 'screen' && !parseScreen(trimmed)) continue;
            if (key === 'maxCrop' && (!parseScreen(search.get('screen')) || !validCrop(trimmed))) continue;
            if (key === 'color' && !HEX.test(trimmed)) continue;
            entries.push([key, trimmed]);
        }
    }
    return entries;
};

export type JsonToken = { text: string; kind: 'key' | 'string' | 'number' | 'literal' | 'plain' };

const JSON_TOKEN = /("(?:\\.|[^"\\])*")(\s*:)?|\b(true|false|null)\b|(-?\d+(?:\.\d+)?(?:[eE][+-]?\d+)?)/g;

export const tokenizeJson = (text: string): JsonToken[] => {
    const tokens: JsonToken[] = [];
    let last = 0;
    for (const match of text.matchAll(JSON_TOKEN)) {
        const index = match.index ?? 0;
        if (index > last) tokens.push({ text: text.slice(last, index), kind: 'plain' });
        if (match[1] !== undefined) {
            tokens.push({ text: match[1], kind: match[2] ? 'key' : 'string' });
            if (match[2]) tokens.push({ text: match[2], kind: 'plain' });
        } else if (match[3] !== undefined) {
            tokens.push({ text: match[3], kind: 'literal' });
        } else {
            tokens.push({ text: match[0], kind: 'number' });
        }
        last = index + match[0].length;
    }
    if (last < text.length) tokens.push({ text: text.slice(last), kind: 'plain' });
    return tokens;
};
