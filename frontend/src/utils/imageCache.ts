import { InfiniteData, QueryClient } from '@tanstack/react-query';
import { ImageDto, PaginatedList } from '../types';

type ImagePage = PaginatedList<ImageDto>;
type CachedImages = ImagePage | InfiniteData<ImagePage>;

const patchPage = (page: ImagePage, id: number, patch: Partial<ImageDto>): ImagePage => {
    if (!Array.isArray(page?.items) || !page.items.some((item) => item.id === id)) return page;
    return { ...page, items: page.items.map((item) => (item.id === id ? { ...item, ...patch } : item)) };
};

export function patchCachedImage(queryClient: QueryClient, id: number, patch: Partial<ImageDto>) {
    queryClient.setQueriesData<CachedImages>({ queryKey: ['images'] }, (old) => {
        if (!old) return old;
        if ('pages' in old && Array.isArray(old.pages)) {
            const pages = old.pages.map((page) => patchPage(page, id, patch));
            return pages.some((page, i) => page !== old.pages[i]) ? { ...old, pages } : old;
        }
        return patchPage(old as ImagePage, id, patch);
    });
    queryClient.setQueriesData<ImageDto>({ queryKey: ['image', String(id)] }, (old) => (old ? { ...old, ...patch } : old));
}
