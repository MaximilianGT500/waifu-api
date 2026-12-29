import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router';
import { keepPreviousData, useQuery, useQueryClient } from '@tanstack/react-query';
import { PackageOpen, SkipForward, Trophy } from 'lucide-react';
import api, { httpStatus } from '../../services/api';
import { useAuth } from '../../context/AuthContext';
import { useNotification } from '../../context/NotificationContext';
import { PACKS_KEY } from '../../hooks/useCards';
import { useHotkeys } from '../../hooks/useHotkeys';
import { ImageOrderBy, PaginatedList } from '../../types';
import { ArenaContender, ArenaEntry, ArenaPair, ArenaVoteResult } from '../../types/cards';
import { imgCard, imgCardSrcSet } from '../../utils/cfImage';
import { safeColor } from '../../utils/color';
import { count } from '../../utils/cardFormat';
import { imageAltText } from '../../utils/share';
import { sfx } from '../../utils/sfx';
import { MetaTags } from '../../hooks/useMetaTags';
import LoadError from '../../components/LoadError';
import Meter from '../../components/cards/Meter';
import PageStepper from '../../components/PageStepper';
import SignInPrompt from '../../components/SignInPrompt';
import Skeleton from '../../components/Skeleton';

const RESULT_MS = 750;
const SIZES = '(min-width: 1024px) 24rem, 45vw';

const preload = (pair: ArenaPair | null) => {
    for (const side of pair ? [pair.left, pair.right] : []) {
        const img = new Image();
        img.src = imgCard(side.image.url);
    }
};

const Contender = ({ side, result, change, disabled, hotkey, onPick }: {
    side: ArenaContender; result?: 'won' | 'lost'; change?: number; disabled: boolean; hotkey: string; onPick: () => void;
}) => (
    <div className="min-w-0 flex-1">
        <button
            type="button"
            onClick={onPick}
            disabled={disabled}
            data-result={result}
            aria-label={`Vote for image #${side.image.id}`}
            className="duel-card relative block w-full cursor-pointer rounded-[1.4rem] bg-card p-1.5 shadow-card outline-offset-4 transition-shadow hover:shadow-lift sm:p-2 dark:ring-1 dark:ring-white/8"
        >
            <span className="block aspect-[5/7] overflow-hidden rounded-[1rem] bg-sleeve" style={{ backgroundColor: safeColor(side.image.dominantColor) ?? undefined }}>
                <img
                    src={imgCard(side.image.url)}
                    srcSet={imgCardSrcSet(side.image.url, side.image.width)}
                    sizes={SIZES}
                    alt={imageAltText(side.image)}
                    width={side.image.width}
                    height={side.image.height}
                    className="size-full object-cover object-[50%_28%]"
                />
            </span>
            {change !== undefined && (
                <span className={`absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 rounded-full px-4 py-1.5 text-xl font-black shadow-float tabular ${change > 0 ? 'bg-success text-background' : 'bg-card text-foreground'}`}>
                    {change > 0 ? `+${change}` : change}
                </span>
            )}
        </button>
        <p className="mt-2.5 flex items-center justify-between gap-2 px-1 text-sm">
            <Link to={`/images/${side.image.id}`} className="font-black tabular underline-offset-2 hover:underline">#{side.image.id}</Link>
            <span className="flex items-center gap-2 text-muted-foreground tabular">
                {side.rating.toLocaleString()} points
                <kbd className="hidden rounded-md border border-border px-1.5 font-mono text-xs lg:inline" aria-hidden="true">{hotkey}</kbd>
            </span>
        </p>
    </div>
);

const Duel = () => {
    const { user } = useAuth();
    const queryClient = useQueryClient();
    const { showNotification } = useNotification();
    const [pair, setPair] = useState<ArenaPair | null>(null);
    const [failed, setFailed] = useState<string | null>(null);
    const [result, setResult] = useState<ArenaVoteResult | null>(null);
    const [busy, setBusy] = useState(true);
    const timer = useRef<number | undefined>(undefined);

    const load = async (skip = false) => {
        setBusy(true);
        setFailed(null);
        try {
            const { data } = await api.get<ArenaPair>('/arena/pair', { params: skip ? { skip: true } : undefined, skipGlobalErrorHandler: true });
            setPair(data);
        } catch (error) {
            setFailed(httpStatus(error) === 409 ? 'The arena needs at least two images.' : 'The duel could not be loaded.');
        } finally {
            setBusy(false);
        }
    };

    useEffect(() => {
        void load();
        return () => window.clearTimeout(timer.current);
    }, [user?.id]);

    const vote = async (winner: ArenaContender, loser: ArenaContender) => {
        if (busy || !pair) return;
        setBusy(true);
        sfx('BAM!', document.querySelector('[data-duel]'));
        try {
            const { data } = await api.post<ArenaVoteResult>('/arena/votes', { winnerId: winner.image.id, loserId: loser.image.id }, { skipGlobalErrorHandler: true });
            setResult(data);
            preload(data.next);
            if (data.bonusPack) {
                showNotification('success', 'Daily goal reached. A bonus pack is waiting for you.');
                void queryClient.invalidateQueries({ queryKey: PACKS_KEY });
            }
            timer.current = window.setTimeout(() => {
                setResult(null);
                if (data.next) {
                    setPair(data.next);
                    setBusy(false);
                } else void load();
            }, RESULT_MS);
        } catch (error) {
            if (httpStatus(error) !== 409) showNotification('error', 'Your vote could not be saved');
            void load();
        }
    };

    useHotkeys({
        ArrowLeft: () => { if (pair) void vote(pair.left, pair.right); },
        ArrowRight: () => { if (pair) void vote(pair.right, pair.left); },
        s: () => { if (!busy) void load(true); },
    });

    if (failed) return <LoadError what="The duel" onRetry={() => void load()} />;
    if (!pair) return <div className="flex gap-4"><Skeleton className="aspect-[5/7] flex-1 rounded-[1.4rem]" /><Skeleton className="aspect-[5/7] flex-1 rounded-[1.4rem]" /></div>;

    const stateOf = (side: ArenaContender) => {
        if (!result) return {};
        const won = result.winner.imageId === side.image.id;
        const change = won ? result.winner : result.loser;
        return { result: won ? 'won' as const : 'lost' as const, change: change.after - change.before };
    };

    return (
        <div className="grid gap-8 lg:grid-cols-[minmax(0,46rem)_minmax(0,1fr)] lg:gap-12">
            <div data-duel="">
                <div className="flex items-start gap-3 sm:gap-6">
                    <Contender key={`l-${pair.left.image.id}`} side={pair.left} {...stateOf(pair.left)} disabled={busy} hotkey="←" onPick={() => void vote(pair.left, pair.right)} />
                    <Contender key={`r-${pair.right.image.id}`} side={pair.right} {...stateOf(pair.right)} disabled={busy} hotkey="→" onPick={() => void vote(pair.right, pair.left)} />
                </div>
            </div>
            <div className="space-y-6 lg:pt-2">
                <div>
                    <p className="text-lg font-black">{pair.votesForBonusPack > 0 ? 'Bonus pack of the day' : 'Bonus pack earned'}</p>
                    <p className="mt-1 text-sm text-muted-foreground">
                        {pair.votesForBonusPack > 0
                            ? `${count(pair.votesForBonusPack, 'duel', 'duels')} to go. The counter starts again at midnight UTC.`
                            : 'You reached the goal for today. Votes still count for the ranking.'}
                    </p>
                    <div className="mt-3 flex items-center gap-3">
                        <span className="flex-1"><Meter value={Math.min(pair.votesToday, pair.dailyGoal)} max={pair.dailyGoal} label="Duels for the bonus pack" /></span>
                        <span className="text-sm font-bold text-muted-foreground tabular">{Math.min(pair.votesToday, pair.dailyGoal)}/{pair.dailyGoal}</span>
                    </div>
                </div>
                <div className="flex flex-wrap gap-2">
                    <button type="button" onClick={() => void load(true)} disabled={busy} className="btn btn-secondary"><SkipForward size={16} aria-hidden="true" /> Skip</button>
                    {pair.availablePacks > 0 && <Link to="/cards" className="btn btn-secondary"><PackageOpen size={16} aria-hidden="true" /> {count(pair.availablePacks, 'pack', 'packs')} to open</Link>}
                </div>
                <p className="text-sm text-muted-foreground tabular">You decided {count(pair.totalVotes, 'duel', 'duels')} so far.</p>
            </div>
        </div>
    );
};

const Leaderboard = () => {
    const [page, setPage] = useState(1);
    const board = useQuery({
        queryKey: ['arena-leaderboard', page],
        staleTime: 30_000,
        placeholderData: keepPreviousData,
        queryFn: async ({ signal }) => (await api.get<PaginatedList<ArenaEntry>>('/arena/leaderboard', { params: { page, pageSize: 18 }, signal, skipGlobalErrorHandler: true })).data,
    });
    if (board.isError) return <LoadError what="The ranking" onRetry={() => void board.refetch()} />;
    if (board.data?.totalCount === 0) return <p className="sleeve px-5 py-12 text-center text-sm text-muted-foreground">No duel has been decided yet.</p>;
    return (
        <>
            <ol className={`grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-6 ${board.isPlaceholderData ? 'opacity-60 transition-opacity' : ''}`}>
                {board.isPending && Array.from({ length: 12 }, (_, i) => <li key={i}><Skeleton className="aspect-[5/8] rounded-[1rem]" /></li>)}
                {board.data?.items.map((entry) => (
                    <li key={entry.image.id}>
                        <Link to={`/images/${entry.image.id}`} className="relative block rounded-[1rem] bg-card p-1 shadow-card transition-shadow hover:shadow-lift dark:ring-1 dark:ring-white/6">
                            <span className="block aspect-[5/7] overflow-hidden rounded-[0.75rem]" style={{ backgroundColor: safeColor(entry.image.dominantColor) ?? undefined }}>
                                <img src={imgCard(entry.image.url)} srcSet={imgCardSrcSet(entry.image.url, entry.image.width)} sizes="(min-width: 1024px) 13rem, 45vw" alt={imageAltText(entry.image)} width={entry.image.width} height={entry.image.height} loading="lazy" decoding="async" className="size-full object-cover object-[50%_28%]" />
                            </span>
                            <span className={`absolute left-2.5 top-2.5 rounded-full px-2.5 py-0.5 text-sm font-black shadow-card tabular ${entry.rank <= 3 ? 'bg-vivid text-vivid-foreground' : 'bg-card text-foreground'}`}>{entry.rank}</span>
                            <span className="flex items-baseline justify-between gap-1 px-1.5 pb-1 pt-1.5 text-xs tabular">
                                <span className="text-sm font-black">{entry.rating.toLocaleString()}</span>
                                <span className="text-muted-foreground" title={`${entry.wins} won, ${entry.losses} lost`}>{entry.wins} : {entry.losses}</span>
                            </span>
                        </Link>
                    </li>
                ))}
            </ol>
            <PageStepper page={page} totalPages={board.data?.totalPages ?? 1} onChange={setPage} />
        </>
    );
};

const Arena = () => {
    const { user, token } = useAuth();
    return (
        <>
            <MetaTags title="Arena" description="Two images, one vote. The arena ranks the gallery." />
            <div className="page-header">
                <div>
                    <h1 className="page-title">Which one wins?</h1>
                    <p className="page-lede">Pick the image you like better. Every vote moves both in the ranking below.</p>
                </div>
            </div>
            {user ? <Duel /> : token ? <Skeleton className="h-96 w-full" /> : <SignInPrompt title="Log in to decide duels">A handful of votes a day also earns you a bonus card pack.</SignInPrompt>}
            <section aria-labelledby="ranking" className="mt-16">
                <div className="mb-4 flex flex-wrap items-baseline justify-between gap-3">
                    <h2 id="ranking" className="section-title flex items-center gap-2 text-xl font-black"><Trophy size={19} aria-hidden="true" className="text-brand" /> Ranking</h2>
                    <Link to={`/gallery?orderBy=${ImageOrderBy.Rating}`} className="text-sm font-bold text-muted-foreground transition-colors hover:text-foreground">Open in the gallery</Link>
                </div>
                <Leaderboard />
            </section>
        </>
    );
};

export default Arena;
