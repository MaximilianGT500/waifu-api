import { useEffect, useEffectEvent } from 'react';
import { useParams } from 'react-router';
import { useQuery } from '@tanstack/react-query';
import api, { httpStatus } from '../services/api';
import { ImageOrderBy, NsfwMode } from '../types';
import { SharedAlbumDto } from '../types/cards';
import { useGalleryImages } from '../hooks/useImages';
import { useGalleryParams } from '../hooks/useGalleryParams';
import { useNsfwConsent } from '../hooks/useNsfwConsent';
import { MetaTags } from '../hooks/useMetaTags';
import { count } from '../utils/cardFormat';
import { GalleryLayout } from '../components/layout/GalleryLayout';
import LoadError from '../components/LoadError';
import NsfwWarning from '../components/NsfwWarning';
import Skeleton from '../components/Skeleton';
import NotFound from './NotFound';

const TOKEN = /^[A-Za-z0-9_-]{22}$/;

const SORTS = [
    { id: ImageOrderBy.AddedToAlbum, name: 'Date Added' },
    { id: ImageOrderBy.UploadedAt, name: 'Newest Upload' },
    { id: ImageOrderBy.Favorites, name: 'Most Popular' },
    { id: ImageOrderBy.Random, name: 'Random Shuffle' },
];

const SharedAlbum = () => {
    const { token } = useParams<{ token: string }>();
    if (!token || !TOKEN.test(token)) return <NotFound />;
    return <SharedAlbumView token={token} />;
};

const SharedAlbumView = ({ token }: { token: string }) => {
    const { filters, page, setPage, searchParams, setSearchParams, isNsfw } = useGalleryParams(ImageOrderBy.AddedToAlbum);
    const { showWarning, setShowWarning, grantConsent, hasConsent } = useNsfwConsent(false);
    const album = useQuery({
        queryKey: ['shared-album', token],
        queryFn: async ({ signal }) => (await api.get<SharedAlbumDto>(`/shared/${token}`, { signal, skipGlobalErrorHandler: true })).data,
    });
    const gallery = useGalleryImages({ ...filters, shareToken: token, enabled: album.isSuccess });

    const checkConsent = useEffectEvent((mode: NsfwMode) => {
        if (mode !== NsfwMode.False && !hasConsent()) setShowWarning(true);
    });
    useEffect(() => {
        checkConsent(isNsfw);
    }, [isNsfw]);

    if (httpStatus(album.error) === 404) return <NotFound />;
    if (album.isError) return <div className="page"><LoadError what="The album" onRetry={() => void album.refetch()} /></div>;
    const data = album.data;
    const setNsfw = (mode: NsfwMode) => setSearchParams((prev) => { prev.set('isNsfw', mode); return prev; });

    return (
        <>
            <MetaTags title={data?.name ?? 'Shared album'} description={data ? data.description || `An album with ${data.imageCount} images.` : undefined} />
            <GalleryLayout
                images={gallery.images}
                isLoading={album.isPending || gallery.isLoading}
                error={gallery.error}
                refetch={gallery.refetch}
                page={page}
                totalPages={gallery.totalPages}
                setPage={setPage}
                searchParams={searchParams}
                setSearchParams={setSearchParams}
                sortOptions={SORTS}
                totalCount={gallery.totalCount}
                endless={gallery.endless}
                apiRequest={{ path: `/shared/${token}/images`, defaults: { pageSize: String(filters.pageSize ?? 36) } }}
                readOnly
                headerContent={
                    <div>
                        <p className="text-sm font-bold text-muted-foreground">Shared album</p>
                        {data ? <h1 className="page-title wrap-break-word">{data.name}</h1> : <Skeleton className="mt-1 h-10 w-56 rounded-full" />}
                        {data?.description && <p className="page-lede whitespace-pre-wrap wrap-break-word">{data.description}</p>}
                        {data && (
                            <p className="mt-2 text-sm text-muted-foreground tabular">
                                {count(data.imageCount, 'image', 'images')}
                                {data.nsfwCount > 0 && isNsfw === NsfwMode.False && (
                                    <>, {data.nsfwCount} hidden as NSFW. <button type="button" onClick={() => setNsfw(NsfwMode.All)} className="font-bold text-brand-ink underline-offset-2 hover:underline">Show all</button></>
                                )}
                            </p>
                        )}
                    </div>
                }
                emptyState={<p className="sleeve px-5 py-14 text-center text-sm text-muted-foreground">There is nothing to see in this album yet.</p>}
            />
            {showWarning && <NsfwWarning variant="modal" onConsent={grantConsent} onDecline={() => { setNsfw(NsfwMode.False); setShowWarning(false); }} />}
        </>
    );
};

export default SharedAlbum;
