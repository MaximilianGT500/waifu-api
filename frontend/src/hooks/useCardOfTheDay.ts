import { useQuery } from '@tanstack/react-query';
import api from '../services/api';
import { AnimatedMode, ImageDto, ImageOrderBy, NsfwMode, Orientation, PaginatedList } from '../types';

const PREFERRED = { isNsfw: NsfwMode.False, orientation: Orientation.Portrait, isAnimated: AnimatedMode.False, orderBy: ImageOrderBy.UploadedAt };
const FALLBACK = { isNsfw: NsfwMode.False, orderBy: ImageOrderBy.UploadedAt };
const BUCKET = 50;

export const utcDay = (date = new Date()) => date.toISOString().slice(0, 10);

export const dayOfYear = (day: string) => {
    const date = new Date(`${day}T00:00:00Z`);
    const start = Date.UTC(date.getUTCFullYear(), 0, 1);
    return Math.floor((date.getTime() - start) / 86_400_000) + 1;
};

const hash = (value: string) => {
    let h = 0x811c9dc5;
    for (let i = 0; i < value.length; i++) {
        h ^= value.charCodeAt(i);
        h = Math.imul(h, 0x01000193);
    }
    return h >>> 0;
};

const page = async (params: Record<string, string | number>) =>
    (await api.get<PaginatedList<ImageDto>>('/images', { params: { ...params, pageSize: 1 }, skipGlobalErrorHandler: true })).data;

const pick = async (day: string): Promise<ImageDto | null> => {
    for (const filter of [PREFERRED, FALLBACK]) {
        const first = await page({ ...filter, page: 1 });
        const total = first.totalCount;
        if (total === 0) continue;
        const span = total < BUCKET ? total : total - (total % BUCKET);
        const oldest = hash(`waifu-card-${day}`) % span;
        const chosen = await page({ ...filter, page: total - oldest });
        return chosen.items[0] ?? first.items[0] ?? null;
    }
    return null;
};

export const useCardOfTheDay = () => {
    const day = utcDay();
    const query = useQuery({
        queryKey: ['card-of-the-day', day],
        queryFn: () => pick(day),
        staleTime: 60 * 60_000,
        gcTime: 60 * 60_000,
        refetchOnWindowFocus: false,
        retry: 1,
    });
    return { ...query, day };
};
