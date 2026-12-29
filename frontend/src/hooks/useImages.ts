import { useEffect, useMemo } from 'react';
import { useInfiniteQuery, useQuery, useQueryClient } from '@tanstack/react-query';
import api from '../services/api';
import { ImageDto, PaginatedList, NsfwMode, AnimatedMode, Orientation, ImageOrderBy, ReviewStatusFilter, User } from '../types';
import { useAuth } from '../context/AuthContext';
import { canModerate } from '../utils/roles';
import { buildQueryParams } from '../utils/queryParams';
import { useGalleryView } from '../utils/galleryView';

export interface ImageFilters {
  isNsfw?: NsfwMode;
  includedTags?: string[];
  excludedTags?: string[];
  includedArtists?: string[];
  excludedArtists?: string[];
  includedIds?: string[];
  excludedIds?: string[];
  isAnimated?: AnimatedMode;
  orientation?: Orientation;
  orderBy?: ImageOrderBy;
  page?: number;
  pageSize?: number;
  width?: string;
  height?: string;
  byteSize?: string;
  screen?: string;
  maxCrop?: string;
  albumId?: string;
  albumUserId?: string;
  shareToken?: string;
  enabled?: boolean;
  uploaderId?: string;
  reviewStatus?: ReviewStatusFilter;
  color?: string;
  colorTolerance?: string;
  uploadedAfter?: string;
  uploadedBefore?: string;
  mine?: boolean;
  includeMyPending?: boolean;
}

const PREFETCH_FRESH_MS = 30_000;

const imagesKey = (filters: ImageFilters, user: User | null) => ['images', filters, user?.id];

async function fetchImages(filters: ImageFilters, user: User | null, signal?: AbortSignal) {
  const includeMyPendingChildren = user && !canModerate(user) ? true : undefined;
  const params = buildQueryParams({
    params: {
      isNsfw: filters.isNsfw,
      isAnimated: filters.isAnimated,
      orderBy: filters.orderBy,
      orientation: filters.orientation,
      width: filters.width,
      height: filters.height,
      byteSize: filters.byteSize,
      screen: filters.screen,
      maxCrop: filters.maxCrop,
      page: filters.page,
      pageSize: filters.pageSize,
      uploaderId: filters.uploaderId,
      reviewStatus: filters.reviewStatus,
      color: filters.color,
      colorTolerance: filters.colorTolerance,
      uploadedAfter: filters.uploadedAfter,
      uploadedBefore: filters.uploadedBefore,
      mine: filters.mine || undefined,
      includeMyPending: filters.includeMyPending || undefined,
      includeMyPendingChildren,
    },
    arrays: {
      includedTags: filters.includedTags,
      excludedTags: filters.excludedTags,
      includedArtists: filters.includedArtists,
      excludedArtists: filters.excludedArtists,
      includedIds: filters.includedIds,
      excludedIds: filters.excludedIds,
    },
  });

  const albumUser = filters.albumUserId || 'me';
  const endpoint = filters.shareToken
      ? `/shared/${filters.shareToken}/images`
      : filters.albumId
          ? `/users/${albumUser}/albums/${filters.albumId}/images`
          : '/images';

  const { data } = await api.get<PaginatedList<ImageDto>>(endpoint, { params, signal });
  return data;
}

const canFetch = (filters: ImageFilters, user: User | null) =>
  (filters.enabled !== undefined ? filters.enabled : true) && (!filters.albumId || !!user);

export const useImages = (filters: ImageFilters) => {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const isEnabled = filters.enabled !== undefined ? filters.enabled : true;

  const query = useQuery({
    queryKey: imagesKey(filters, user),
    queryFn: ({ signal }) => fetchImages(filters, user, signal),
    enabled: canFetch(filters, user),
    staleTime: 0,
    refetchOnWindowFocus: false,
  });

  const hasNextPage = !!query.data?.hasNextPage;
  const deterministic = filters.orderBy !== undefined && filters.orderBy !== ImageOrderBy.Random;
  const filtersKey = JSON.stringify(filters);
  useEffect(() => {
    if (!hasNextPage || !deterministic || !isEnabled) return;
    const current = JSON.parse(filtersKey) as ImageFilters;
    const next = { ...current, page: (current.page ?? 1) + 1 };
    const handle = window.setTimeout(() => {
      void queryClient.prefetchQuery({
        queryKey: imagesKey(next, user),
        queryFn: ({ signal }) => fetchImages(next, user, signal),
        staleTime: PREFETCH_FRESH_MS,
      });
    }, 350);
    return () => window.clearTimeout(handle);
  }, [hasNextPage, deterministic, isEnabled, filtersKey, user, queryClient]);

  return query;
};

const ids = (pages: PaginatedList<ImageDto>[]) => new Set(pages.flatMap((p) => p.items.map((i) => i.id)));

interface EndlessParam {
  mode: 'page' | 'random' | 'sweep';
  n: number;
}

const SWEEP_PAGE_SIZE = 100;
const SWEEP_LIMIT = 1000;

const shuffled = <T,>(items: T[]) => {
  const out = [...items];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
};

export const useInfiniteImages = (filters: ImageFilters) => {
  const { user } = useAuth();
  const random = filters.orderBy === ImageOrderBy.Random;
  const base = { ...filters, page: undefined, enabled: undefined };

  return useInfiniteQuery({
    queryKey: ['images', 'endless', base, user?.id],
    queryFn: async ({ pageParam, signal }) => {
      if (pageParam.mode === 'sweep') {
        const data = await fetchImages({ ...base, orderBy: ImageOrderBy.UploadedAt, page: pageParam.n, pageSize: SWEEP_PAGE_SIZE }, user, signal);
        return { ...data, items: shuffled(data.items) };
      }
      return fetchImages({ ...base, page: pageParam.mode === 'random' ? 1 : pageParam.n }, user, signal);
    },
    initialPageParam: { mode: random ? 'random' : 'page', n: 1 } as EndlessParam,
    getNextPageParam: (last, pages, lastParam): EndlessParam | undefined => {
      if (lastParam.mode === 'page') return last.hasNextPage && last.items.length > 0 ? { mode: 'page', n: lastParam.n + 1 } : undefined;
      const total = pages[0]?.totalCount ?? 0;
      if (ids(pages).size >= total) return undefined;
      if (lastParam.mode === 'sweep') return last.hasNextPage ? { mode: 'sweep', n: lastParam.n + 1 } : undefined;
      if (last.items.length === 0) return undefined;
      if (pages.length > 1) {
        const before = ids(pages.slice(0, -1));
        const fresh = last.items.filter((i) => !before.has(i.id)).length;
        if (fresh < Math.max(1, last.items.length / 4)) return total <= SWEEP_LIMIT ? { mode: 'sweep', n: 1 } : undefined;
      }
      return { mode: 'random', n: lastParam.n + 1 };
    },
    enabled: canFetch(filters, user),
    staleTime: Infinity,
    refetchOnWindowFocus: false,
  });
};

export const uniqueImages = (pages: PaginatedList<ImageDto>[] | undefined): ImageDto[] => {
  if (!pages) return [];
  const seen = new Set<number>();
  const out: ImageDto[] = [];
  for (const page of pages) {
    for (const image of page.items) {
      if (seen.has(image.id)) continue;
      seen.add(image.id);
      out.push(image);
    }
  }
  return out;
};

export interface EndlessSource {
  hasMore: boolean;
  isLoadingMore: boolean;
  loadMore: () => void;
  total: number | null;
  shuffled: boolean;
  onReshuffle: () => void;
  loadedPages: number;
  totalPages: number;
}

export const useGalleryImages = (filters: ImageFilters) => {
  const [view] = useGalleryView();
  const queryClient = useQueryClient();
  const endlessMode = view.layout === 'endless';
  const enabled = filters.enabled !== undefined ? filters.enabled : true;
  const paged = useImages({ ...filters, enabled: enabled && !endlessMode });
  const endless = useInfiniteImages({ ...filters, enabled: enabled && endlessMode });
  const endlessImages = useMemo(() => uniqueImages(endless.data?.pages), [endless.data]);

  if (!endlessMode) {
    return {
      images: paged.data?.items ?? [],
      isLoading: paged.isLoading,
      error: paged.error,
      refetch: () => { void paged.refetch(); },
      totalPages: paged.data?.totalPages || 1,
      totalCount: paged.data?.totalCount,
      endless: undefined,
    };
  }

  const first = endless.data?.pages[0];
  const source: EndlessSource = {
    hasMore: !!endless.hasNextPage,
    isLoadingMore: endless.isFetchingNextPage,
    loadMore: () => { void endless.fetchNextPage(); },
    total: first?.totalCount ?? null,
    shuffled: filters.orderBy === ImageOrderBy.Random,
    onReshuffle: () => {
      window.scrollTo({ top: 0, behavior: 'instant' as ScrollBehavior });
      void queryClient.resetQueries({ queryKey: ['images', 'endless'] });
    },
    loadedPages: endless.data?.pages.length ?? 0,
    totalPages: first?.totalPages || 1,
  };

  return {
    images: endlessImages,
    isLoading: endless.isLoading,
    error: endless.error,
    refetch: () => { void endless.refetch(); },
    totalPages: first?.totalPages || 1,
    totalCount: first?.totalCount,
    endless: source,
  };
};
