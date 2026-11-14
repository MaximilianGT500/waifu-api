import { useSyncExternalStore } from 'react';
import { readLocal, removeLocal, writeLocal } from './storage';

export interface LocalStore<T> {
    get: () => T;
    set: (value: T) => void;
    use: () => T;
}

export function createLocalStore<T>(key: string, parse: (raw: string | null) => T, serialize: (value: T) => string | null): LocalStore<T> {
    const listeners = new Set<() => void>();
    let memory: string | null = null;
    let cache: { raw: string | null; value: T } | null = null;

    const get = () => {
        const raw = readLocal(key) ?? memory;
        if (!cache || cache.raw !== raw) cache = { raw, value: parse(raw) };
        return cache.value;
    };

    const set = (value: T) => {
        const raw = serialize(value);
        memory = raw;
        if (raw === null) removeLocal(key);
        else writeLocal(key, raw);
        listeners.forEach((listener) => listener());
    };

    const subscribe = (listener: () => void) => {
        listeners.add(listener);
        const onStorage = (e: StorageEvent) => {
            if (e.key === key || e.key === null) listener();
        };
        window.addEventListener('storage', onStorage);
        return () => {
            listeners.delete(listener);
            window.removeEventListener('storage', onStorage);
        };
    };

    const use = () => useSyncExternalStore(subscribe, get, get);

    return { get, set, use };
}

export function parseJson(raw: string | null): unknown {
    if (!raw) return null;
    try {
        return JSON.parse(raw);
    } catch {
        return null;
    }
}
