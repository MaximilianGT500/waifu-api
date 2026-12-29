import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router';
import { keepPreviousData, useQuery, useQueryClient } from '@tanstack/react-query';
import { Heart, RefreshCw, X } from 'lucide-react';
import api from '../services/api';
import { useAuth } from '../context/AuthContext';
import { FOLLOWS_KEY, useFollows } from '../hooks/useCards';
import { ImageDto, PaginatedList } from '../types';
import { FollowList, Recommendations } from '../types/cards';
import { count } from '../utils/cardFormat';
import { MetaTags } from '../hooks/useMetaTags';
import ImageGrid from '../components/ImageGrid';
import PageStepper from '../components/PageStepper';
import SignInPrompt from '../components/SignInPrompt';
import Skeleton from '../components/Skeleton';
import StatusTabs from '../components/StatusTabs';
import TagChip from '../components/TagChip';

type View = 'recommended' | 'following';

const FOLLOWING_PAGE = 36;

const Recommended = () => {
    const { user } = useAuth();
    const list = useQuery({
        queryKey: ['recommended', user?.id],
        staleTime: 5 * 60_000,
        queryFn: async ({ signal }) => (await api.get<Recommendations>('/images/recommended', { params: { pageSize: 36 }, signal, skipGlobalErrorHandler: true })).data,
    });
    const basis = list.data?.basedOn;
    return (
        <>
            <div className="mb-5 flex min-h-9 flex-wrap items-center justify-between gap-3">
                {list.data && (list.data.personalized && basis ? (
                    <div className="flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
                        Because you like
                        {basis.tags.map((tag) => <TagChip key={`t${tag.id}`} label={tag.name} href={`/tags/${encodeURIComponent(tag.slug)}`} />)}
                        {basis.artists.map((artist) => <TagChip key={`a${artist.id}`} label={artist.name} href={`/artists/${artist.id}`} />)}
                    </div>
                ) : (
                    <p className="flex items-center gap-2 text-sm text-muted-foreground"><Heart size={15} aria-hidden="true" /> Favorite a few images and this page adapts to your taste. Until then it shows what is trending.</p>
                ))}
                <button type="button" onClick={() => void list.refetch()} disabled={list.isFetching} className="btn btn-ghost btn-sm ml-auto"><RefreshCw size={15} aria-hidden="true" className={list.isFetching ? 'animate-spin' : ''} /> Refresh</button>
            </div>
            <ImageGrid images={list.data?.items ?? []} isLoading={list.isPending} error={list.error} onRetry={() => void list.refetch()} />
        </>
    );
};

const FollowChips = ({ follows }: { follows: FollowList }) => {
    const queryClient = useQueryClient();
    const [busy, setBusy] = useState(false);
    const remove = async (kind: 'tags' | 'artists', id: number) => {
        setBusy(true);
        try {
            await api.delete(`/users/me/follows/${kind}/${id}`);
            await queryClient.invalidateQueries({ queryKey: FOLLOWS_KEY });
            await queryClient.invalidateQueries({ queryKey: ['following'] });
        } catch {
            return;
        } finally {
            setBusy(false);
        }
    };
    const chip = (kind: 'tags' | 'artists', id: number, name: string, href: string) => (
        <li key={`${kind}${id}`} className="sticker gap-0 overflow-hidden p-0">
            <Link to={href} className="truncate py-1 pl-3 pr-2 hover:bg-foreground/6">{name}</Link>
            <button type="button" onClick={() => void remove(kind, id)} disabled={busy} aria-label={`Unfollow ${name}`} className="self-stretch px-2 text-muted-foreground hover:bg-foreground/6 hover:text-foreground"><X size={13} aria-hidden="true" /></button>
        </li>
    );
    return (
        <ul className="flex flex-wrap gap-2" aria-label="You follow">
            {follows.artists.map((artist) => chip('artists', artist.id, artist.name, `/artists/${artist.id}`))}
            {follows.tags.map((tag) => chip('tags', tag.id, tag.name, `/tags/${encodeURIComponent(tag.slug)}`))}
        </ul>
    );
};

const Following = () => {
    const { user } = useAuth();
    const queryClient = useQueryClient();
    const follows = useFollows();
    const [page, setPage] = useState(1);
    const [fresh, setFresh] = useState(0);
    const newImages = follows.data?.newImages ?? 0;
    const list = useQuery({
        queryKey: ['following', user?.id, page],
        placeholderData: keepPreviousData,
        queryFn: async ({ signal }) => (await api.get<PaginatedList<ImageDto>>('/users/me/following/images', { params: { page, pageSize: FOLLOWING_PAGE }, signal, skipGlobalErrorHandler: true })).data,
    });
    const loaded = list.isSuccess && !list.isPlaceholderData && page === 1;

    useEffect(() => {
        if (!loaded || newImages === 0) return;
        setFresh(newImages);
        api.post('/users/me/following/seen', undefined, { skipGlobalErrorHandler: true })
            .then(() => queryClient.setQueryData<FollowList>([...FOLLOWS_KEY, user?.id], (old) => old && { ...old, newImages: 0 }))
            .catch(() => undefined);
    }, [loaded, newImages, queryClient, user?.id]);

    const nothing = follows.data && follows.data.tags.length + follows.data.artists.length === 0;
    if (nothing) {
        return (
            <div className="sleeve flex flex-col items-center px-5 py-14 text-center">
                <p className="font-bold">You do not follow anything yet</p>
                <p className="mt-1 max-w-md text-sm text-muted-foreground">Open a tag or an artist and press Follow. New images then show up here.</p>
                <div className="mt-5 flex flex-wrap justify-center gap-2">
                    <Link to="/tags" className="btn btn-secondary">Browse tags</Link>
                    <Link to="/artists" className="btn btn-secondary">Browse artists</Link>
                </div>
            </div>
        );
    }
    return (
        <>
            <div className="mb-5 space-y-3">
                {follows.data && <FollowChips follows={follows.data} />}
                {fresh > 0 && <p className="text-sm font-bold text-brand-ink" role="status">{count(fresh, 'new image', 'new images')} since your last visit</p>}
            </div>
            <ImageGrid
                images={list.data?.items ?? []}
                isLoading={list.isPending}
                error={list.error}
                onRetry={() => void list.refetch()}
                browseSource={list.data && list.data.items.length > 0 ? {
                    path: '/users/me/following/images', params: `pageSize=${FOLLOWING_PAGE}`, firstPage: page, lastPage: page,
                    totalPages: Math.max(list.data.totalPages, 1), pageSize: FOLLOWING_PAGE, totalCount: list.data.totalCount,
                } : undefined}
            />
            <PageStepper page={page} totalPages={list.data?.totalPages ?? 1} onChange={(next) => { setPage(next); window.scrollTo({ top: 0 }); }} />
        </>
    );
};

const ForYou = () => {
    const { user, token } = useAuth();
    const follows = useFollows();
    const [searchParams, setSearchParams] = useSearchParams();
    const view: View = searchParams.get('view') === 'following' ? 'following' : 'recommended';
    const fresh = follows.data?.newImages ?? 0;
    return (
        <div className="page">
            <MetaTags title="For you" description="Images picked from your favorites and the tags and artists you follow." />
            <div className="page-header">
                <div>
                    <h1 className="page-title">For you</h1>
                    <p className="page-lede">{view === 'following' ? 'The newest images of the tags and artists you follow.' : 'Images that match your favorites and are not in your albums yet.'}</p>
                </div>
                {user && (
                    <StatusTabs
                        label="Choose a list"
                        value={view}
                        onChange={(value) => setSearchParams(value === 'following' ? { view: 'following' } : {})}
                        options={[{ value: 'recommended', label: 'Recommended' }, { value: 'following', label: fresh > 0 && view !== 'following' ? `Following (${fresh > 99 ? '99+' : fresh})` : 'Following' }]}
                    />
                )}
            </div>
            {user ? (view === 'following' ? <Following /> : <Recommended />)
                : token ? <Skeleton className="h-64 w-full" />
                    : <SignInPrompt title="A gallery that knows your taste">Log in, favorite a few images and follow the tags and artists you like.</SignInPrompt>}
        </div>
    );
};

export default ForYou;
