import { ReactNode, useEffect, useEffectEvent, useRef, useState } from 'react';
import { useLocation } from 'react-router';
import { ArrowUp, Loader2, Shuffle } from 'lucide-react';
import { ImageDto, Role } from '../types';
import { useAuth } from '../context/AuthContext';
import ImageCard from './ImageCard';
import { GridError, ImageGridProps, PocketSkeleton } from './ImageGrid';
import { CARD_IMAGE_SIZES, CardSize } from '../utils/galleryView';
import { saveBrowseContext } from '../utils/browseContext';
import { effectsEnabled } from '../utils/motion';
import type { EndlessSource } from '../hooks/useImages';

type EndlessGridProps = Omit<ImageGridProps, 'size' | 'forceOverlay'> & Omit<EndlessSource, 'loadedPages' | 'totalPages'> & {
    size: CardSize;
    emptyState?: ReactNode;
};

const AUTO_BATCHES = 6;

const COLUMNS: Record<CardSize, string> = {
    small: '[--card:6rem] sm:[--card:8.5rem]',
    medium: '[--card:9rem] sm:[--card:11.5rem]',
    large: '[--card:12rem] sm:[--card:15rem]',
};

const GRID = 'grid grid-cols-[repeat(auto-fill,minmax(min(var(--card),100%),1fr))] items-start gap-3 sm:gap-4';

const EndlessGrid = ({
    images, isLoading, error, onRetry, hasMore, isLoadingMore, loadMore, total, shuffled, onReshuffle,
    onEdit, onSuggest, onDelete, onRemove, emptyState, readOnly = false, showTags = false, size,
    browseSource, selection,
}: EndlessGridProps) => {
    const { user } = useAuth();
    const isAdminOrModerator = user && (user.role === Role.Admin || user.role === Role.Moderator);
    const isAdmin = user && user.role === Role.Admin;
    const location = useLocation();
    const sentinel = useRef<HTMLDivElement>(null);
    const [autoLeft, setAutoLeft] = useState(AUTO_BATCHES);

    const rememberList = () => saveBrowseContext({ ids: images.map((img) => img.id), from: `${location.pathname}${location.search}`, source: browseSource });

    const onNearEnd = useEffectEvent(() => {
        if (isLoadingMore || !hasMore || autoLeft <= 0) return;
        setAutoLeft((n) => n - 1);
        loadMore();
    });

    useEffect(() => {
        const el = sentinel.current;
        if (!el || !hasMore || autoLeft <= 0 || isLoadingMore) return;
        const observer = new IntersectionObserver((entries) => {
            if (entries.some((entry) => entry.isIntersecting)) onNearEnd();
        }, { rootMargin: '0px 0px 900px 0px' });
        observer.observe(el);
        return () => observer.disconnect();
    }, [hasMore, autoLeft, isLoadingMore, images.length]);

    if (isLoading) {
        return (
            <div className={`${GRID} ${COLUMNS[size]} pb-6`} aria-busy="true" aria-label="Loading images">
                {Array.from({ length: 12 }, (_, i) => <PocketSkeleton key={i} />)}
            </div>
        );
    }

    if (error && images.length === 0) return <GridError onRetry={onRetry} />;

    if (images.length === 0) {
        return emptyState || (
            <div className="sleeve flex min-h-64 flex-col items-center justify-center text-muted-foreground">
                <p>No images found.</p>
            </div>
        );
    }

    const sawEverything = total !== null && images.length >= total;

    return (
        <div className="pb-6">
            <div className={`${GRID} ${COLUMNS[size]}`}>
                {images.map((img: ImageDto, i) => (
                    <ImageCard
                        key={img.id}
                        image={img}
                        eager={i < 8}
                        priority={i < 2}
                        onDelete={isAdmin ? onDelete : undefined}
                        onRemove={onRemove}
                        onEdit={isAdminOrModerator ? onEdit : undefined}
                        onSuggest={user && !isAdminOrModerator ? onSuggest : undefined}
                        readOnly={readOnly}
                        showTags={showTags}
                        onOpen={rememberList}
                        selected={selection?.selected.has(img.id)}
                        onToggleSelect={selection?.toggle}
                        sizes={CARD_IMAGE_SIZES.endless[size]}
                    />
                ))}
                {isLoadingMore && Array.from({ length: 4 }, (_, i) => <PocketSkeleton key={`more-${i}`} />)}
            </div>

            <div ref={sentinel} className="flex flex-col items-center gap-3 py-10 text-center">
                <p className="text-sm font-bold text-muted-foreground tabular" aria-live="polite">
                    {total !== null ? `${images.length} of ${total} cards` : `${images.length} cards`}
                </p>
                {hasMore ? (
                    <button
                        type="button"
                        onClick={() => {
                            setAutoLeft(AUTO_BATCHES);
                            loadMore();
                        }}
                        disabled={isLoadingMore}
                        className="btn btn-secondary"
                    >
                        {isLoadingMore && <Loader2 size={16} className="animate-spin" aria-hidden="true" />}
                        {isLoadingMore ? 'Loading cards…' : 'Load more cards'}
                    </button>
                ) : (
                    <>
                        <p className="max-w-sm text-sm text-muted-foreground">
                            {sawEverything || !shuffled
                                ? 'That is every card for these filters.'
                                : 'You have seen nearly every card for these filters. Shuffle to deal a fresh stack.'}
                        </p>
                        <div className="flex flex-wrap justify-center gap-2">
                            {shuffled && (
                                <button type="button" onClick={onReshuffle} className="btn btn-secondary">
                                    <Shuffle size={16} aria-hidden="true" /> Shuffle again
                                </button>
                            )}
                            <button
                                type="button"
                                onClick={() => {
                                    window.scrollTo({ top: 0, behavior: effectsEnabled() ? 'smooth' : 'auto' });
                                    document.getElementById('main-content')?.focus({ preventScroll: true });
                                }}
                                className="btn btn-ghost"
                            >
                                <ArrowUp size={16} aria-hidden="true" /> Back to top
                            </button>
                        </div>
                    </>
                )}
            </div>
        </div>
    );
};

export default EndlessGrid;
