import { useEffect, useRef } from 'react';
import { useSearchParams } from 'react-router';
import { ImageOrderBy, NsfwMode, AnimatedMode, Orientation, ReviewStatusFilter } from '../types';
import { effectiveUploadedAfter, normalizeHex } from '../utils/imageFilters';

const DEFAULT_PAGE_SIZE = 36;

export const useGalleryParams = (defaultSort = ImageOrderBy.Random) => {
    const [searchParams, setSearchParams] = useSearchParams();

    const isNsfw = (searchParams.get('isNsfw') as NsfwMode) || NsfwMode.False;
    const orderBy = (searchParams.get('orderBy') as ImageOrderBy) || defaultSort;
    const orientation = (searchParams.get('orientation') as Orientation) || Orientation.All;
    const isAnimated = (searchParams.get('isAnimated') as AnimatedMode) || AnimatedMode.All;
    const height = searchParams.get('height') || '';
    const width = searchParams.get('width') || '';
    const screen = searchParams.get('screen') || undefined;
    const maxCrop = screen ? searchParams.get('maxCrop') || undefined : undefined;
    const byteSize = searchParams.get('byteSize') || '';
    const includedTags = searchParams.getAll('includedTags');
    const excludedTags = searchParams.getAll('excludedTags');
    const includedArtists = searchParams.getAll('includedArtists');
    const excludedArtists = searchParams.getAll('excludedArtists');
    const includedIds = searchParams.getAll('includedIds');
    const excludedIds = searchParams.getAll('excludedIds');
    const uploaderId = searchParams.get('uploaderId') || '';
    const reviewStatus = (searchParams.get('reviewStatus') as ReviewStatusFilter) || ReviewStatusFilter.Accepted;
    const color = normalizeHex(searchParams.get('color')) ?? '';
    const colorTolerance = color ? searchParams.get('colorTolerance') || '' : '';
    const uploadedAfter = effectiveUploadedAfter(searchParams) ?? '';
    const uploadedBefore = searchParams.get('uploadedBefore') || '';

    const pageStr = searchParams.get('page');
    const page = pageStr ? parseInt(pageStr) : 1;

    const pageSizeStr = searchParams.get('pageSize');
    let pageSize = pageSizeStr ? parseInt(pageSizeStr) : DEFAULT_PAGE_SIZE;
    if (isNaN(pageSize) || pageSize < 1) pageSize = DEFAULT_PAGE_SIZE;
    if (pageSize > 100) pageSize = 100;

    const prevFiltersRef = useRef(JSON.stringify({ isNsfw, orderBy, orientation, isAnimated, height, width, byteSize, screen, maxCrop, includedTags, excludedTags, includedArtists, excludedArtists, includedIds, excludedIds, uploaderId, reviewStatus, color, colorTolerance, uploadedAfter, uploadedBefore }));

    useEffect(() => {
        const currentFilters = JSON.stringify({ isNsfw, orderBy, orientation, isAnimated, height, width, byteSize, screen, maxCrop, includedTags, excludedTags, includedArtists, excludedArtists, includedIds, excludedIds, uploaderId, reviewStatus, color, colorTolerance, uploadedAfter, uploadedBefore });
        if (prevFiltersRef.current !== currentFilters) {
            if (page !== 1) setSearchParams(prev => { prev.set('page', '1'); return prev; });
            prevFiltersRef.current = currentFilters;
        }
    }, [isNsfw, orderBy, orientation, isAnimated, height, width, byteSize, screen, maxCrop, includedTags, excludedTags, includedArtists, excludedArtists, includedIds, excludedIds, uploaderId, reviewStatus, color, colorTolerance, uploadedAfter, uploadedBefore, page, setSearchParams]);

    useEffect(() => {
        if (!searchParams.has('orderBy')) setSearchParams(prev => { prev.set('orderBy', defaultSort); return prev; }, { replace: true });
    }, [searchParams, setSearchParams, defaultSort]);

    const setPage = (newPage: number) => setSearchParams(prev => { prev.set('page', newPage.toString()); return prev; });

    const setPageSize = (newSize: number) => setSearchParams(prev => {
        prev.set('pageSize', newSize.toString());
        prev.set('page', '1');
        return prev;
    });

    const filters = {
        isNsfw,
        orderBy,
        orientation: orientation !== Orientation.All ? orientation : undefined,
        isAnimated: isAnimated !== AnimatedMode.All ? isAnimated : undefined,
        width, height, byteSize, screen, maxCrop,
        includedTags, excludedTags, includedArtists, excludedArtists, includedIds, excludedIds,
        uploaderId: uploaderId || undefined,
        reviewStatus: reviewStatus !== ReviewStatusFilter.Accepted ? reviewStatus : undefined,
        color: color || undefined,
        colorTolerance: colorTolerance || undefined,
        uploadedAfter: uploadedAfter || undefined,
        uploadedBefore: uploadedBefore || undefined,
        page, pageSize
    };

    return {
        filters,
        page,
        setPage,
        pageSize,
        setPageSize,
        searchParams,
        setSearchParams,
        isNsfw
    };
};