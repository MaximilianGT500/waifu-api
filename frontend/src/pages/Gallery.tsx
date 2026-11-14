import { useEffect, useEffectEvent, useState } from 'react';
import { useLocation, useNavigate } from 'react-router';
import { BookmarkCheck, RotateCcw } from 'lucide-react';
import { useGalleryImages } from '../hooks/useImages';
import { GalleryLayout } from '../components/layout/GalleryLayout';
import { useGalleryParams } from '../hooks/useGalleryParams';
import { useAlternativeSearch } from '../hooks/useAlternativeSearch';
import { useNsfwConsent } from '../hooks/useNsfwConsent';
import EmptyState from '../components/EmptyState';
import NsfwWarning from '../components/NsfwWarning';
import { NsfwMode } from '../types';
import { MetaTags } from '../hooks/useMetaTags';
import { isBot } from '../utils/bot';
import { clearGalleryFilters, saveGalleryFilters, savedGalleryFilters, useGalleryView } from '../utils/galleryView';

const Gallery = () => {
    const location = useLocation();
    const navigate = useNavigate();
    const [view] = useGalleryView();
    const [pendingRestore, setPendingRestore] = useState(() => (view.rememberFilters && !location.search ? savedGalleryFilters() : null));
    const { filters, page, setPage, pageSize, setPageSize, searchParams, setSearchParams, isNsfw } = useGalleryParams();
    const { showWarning: showNsfwWarning, setShowWarning: setShowNsfwWarning, grantConsent, hasConsent } = useNsfwConsent(false);

    const gallery = useGalleryImages({ ...filters, enabled: !pendingRestore });
    const isLoading = !!pendingRestore || gallery.isLoading;

    const { alternativeCount, isCheckingAlternatives } = useAlternativeSearch(
        isLoading,
        gallery.images,
        isNsfw,
        filters
    );

    useEffect(() => {
        if (!pendingRestore) return;
        navigate({ search: `?${pendingRestore}` }, { replace: true, state: { restoredFilters: true } });
        setPendingRestore(null);
    }, [pendingRestore, navigate]);

    useEffect(() => {
        if (view.rememberFilters && !pendingRestore) saveGalleryFilters(searchParams);
    }, [searchParams, view.rememberFilters, pendingRestore]);

    const checkConsent = useEffectEvent((mode: NsfwMode) => {
        if (mode !== NsfwMode.False && !hasConsent() && !isBot()) setShowNsfwWarning(true);
    });

    useEffect(() => {
        checkConsent(isNsfw);
    }, [isNsfw]);

    const handleEnableNsfw = () => {
        setSearchParams(prev => {
            prev.set('isNsfw', NsfwMode.All);
            return prev;
        });
    };

    const resetFilters = () => {
        clearGalleryFilters();
        setSearchParams(new URLSearchParams());
    };

    const restored = !!(location.state as { restoredFilters?: boolean } | null)?.restoredFilters;
    const hasNsfwContent = isNsfw !== NsfwMode.False;

    return (
        <>
            <MetaTags
              title="Gallery"
              description="Browse thousands of categorized anime illustrations."
              isNsfw={hasNsfwContent}
            />
            <GalleryLayout
                images={gallery.images}
                isLoading={isLoading}
                error={gallery.error}
                refetch={gallery.refetch}
                page={page}
                totalPages={gallery.totalPages}
                setPage={setPage}
                pageSize={pageSize}
                setPageSize={setPageSize}
                searchParams={searchParams}
                setSearchParams={setSearchParams}
                totalCount={gallery.totalCount}
                apiRequest={{ path: '/images', defaults: { pageSize: String(pageSize) } }}
                endless={gallery.endless}
                allowRememberFilters
                notice={restored ? (
                    <div className="flex flex-wrap items-center gap-x-3 gap-y-2 rounded-[var(--radius-panel)] bg-brand-soft px-4 py-2.5 text-sm" role="status">
                        <BookmarkCheck size={17} className="shrink-0 text-brand-ink" aria-hidden="true" />
                        <span className="font-bold text-brand-ink">Your last filters are applied again.</span>
                        <button type="button" onClick={resetFilters} className="btn btn-ghost btn-sm -my-1 ml-auto">
                            <RotateCcw size={14} aria-hidden="true" /> Reset filters
                        </button>
                    </div>
                ) : undefined}
                emptyState={
                    <EmptyState
                        isCheckingAlternatives={isCheckingAlternatives}
                        alternativeCount={alternativeCount}
                        onEnableNsfw={handleEnableNsfw}
                        onClearFilters={() => { resetFilters(); gallery.refetch(); }}
                    />
                }
            />

            {showNsfwWarning && (
                <NsfwWarning
                    variant="modal"
                    onConsent={grantConsent}
                    onDecline={() => {
                        setSearchParams(prev => { prev.set('isNsfw', NsfwMode.False); return prev; });
                        setShowNsfwWarning(false);
                    }}
                />
            )}
        </>
    );
};

export default Gallery;
