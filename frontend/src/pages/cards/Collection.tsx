import { useState } from 'react';
import { Link, useSearchParams } from 'react-router';
import { keepPreviousData, useQuery, useQueryClient } from '@tanstack/react-query';
import { Check, PackageOpen, Recycle, X } from 'lucide-react';
import api from '../../services/api';
import { useAuth } from '../../context/AuthContext';
import { useNotification } from '../../context/NotificationContext';
import { CARDS_KEY, refreshCards, useCardSummary } from '../../hooks/useCards';
import { PaginatedList } from '../../types';
import { Achievement, RARITIES, TradingCardDto } from '../../types/cards';
import { isRarity } from '../../utils/cards';
import { count } from '../../utils/cardFormat';
import { MetaTags } from '../../hooks/useMetaTags';
import CardDialog from '../../components/cards/CardDialog';
import ConfirmModal from '../../components/modals/ConfirmModal';
import LoadError from '../../components/LoadError';
import Meter from '../../components/cards/Meter';
import PageStepper from '../../components/PageStepper';
import { RarityPips } from '../../components/cards/RarityMark';
import SignInPrompt from '../../components/SignInPrompt';
import Skeleton from '../../components/Skeleton';
import TradingCard from '../../components/cards/TradingCard';

const PAGE_SIZE = 36;

const SORTS = [
    { id: 'Newest', label: 'Newest' },
    { id: 'Rarity', label: 'Rarest' },
    { id: 'Print', label: 'Lowest print number' },
    { id: 'Image', label: 'Image number' },
];

const AchievementItem = ({ item }: { item: Achievement }) => (
    <li className={`rounded-[1.1rem] p-4 ${item.done ? 'bg-brand-soft' : 'bg-sleeve'}`}>
        <span className="flex items-center justify-between gap-2">
            <span className="font-black">{item.name}</span>
            {item.done && <span className="grid size-5 shrink-0 place-items-center rounded-full bg-success text-background"><Check size={13} strokeWidth={3} aria-label="Done" /></span>}
        </span>
        <span className="mt-0.5 block text-sm text-muted-foreground">{item.description}</span>
        {!item.done && (
            <span className="mt-3 flex items-center gap-3">
                <span className="flex-1"><Meter value={item.progress} max={item.goal} label={item.name} /></span>
                <span className="text-xs font-bold text-muted-foreground tabular">{item.progress.toLocaleString()}/{item.goal.toLocaleString()}</span>
            </span>
        )}
    </li>
);

const Collection = () => {
    const { user, token } = useAuth();
    const queryClient = useQueryClient();
    const { showNotification } = useNotification();
    const [searchParams, setSearchParams] = useSearchParams();
    const [openCard, setOpenCard] = useState<TradingCardDto | null>(null);
    const [recycling, setRecycling] = useState(false);
    const summary = useCardSummary();

    const requestedRarity = searchParams.get('rarity');
    const rarity = isRarity(requestedRarity) ? requestedRarity : null;
    const tag = searchParams.get('tag') ?? '';
    const every = searchParams.get('copies') === 'all';
    const orderBy = SORTS.find((sort) => sort.id === searchParams.get('orderBy'))?.id ?? 'Newest';
    const page = Math.max(1, Number.parseInt(searchParams.get('page') ?? '1', 10) || 1);

    const update = (changes: Record<string, string | null>) => setSearchParams((prev) => {
        prev.delete('page');
        for (const [key, value] of Object.entries(changes)) {
            if (value) prev.set(key, value);
            else prev.delete(key);
        }
        return prev;
    }, { replace: !('page' in changes) });

    const cards = useQuery({
        queryKey: [...CARDS_KEY, 'list', user?.id, { rarity, tag, every, orderBy, page }],
        enabled: !!user,
        placeholderData: keepPreviousData,
        queryFn: async ({ signal }) => (await api.get<PaginatedList<TradingCardDto>>('/cards', {
            params: { rarity: rarity ?? undefined, tag: tag || undefined, unique: every ? undefined : true, orderBy, page, pageSize: PAGE_SIZE },
            signal,
        })).data,
    });

    if (!user) {
        return token ? <Skeleton className="h-64 w-full" /> : <SignInPrompt title="Your collection starts with a free pack">Log in to collect cards, fill sets and trade with other collectors.</SignInPrompt>;
    }

    const s = summary.data;
    const items = cards.data?.items ?? [];
    const filtered = !!rarity || !!tag;

    const recycleDuplicates = async () => {
        try {
            const { data } = await api.post<{ recycled: number; gained: number }>('/cards/recycle', { duplicates: true });
            await refreshCards(queryClient);
            showNotification('success', `${count(data.recycled, 'card', 'cards')} recycled for ${count(data.gained, 'shard', 'shards')}`);
        } catch {
            return;
        } finally {
            setRecycling(false);
        }
    };

    return (
        <>
            <MetaTags title="Your card collection" description="All cards you collected." />
            <div className="page-header">
                <div>
                    <h1 className="page-title">Your collection</h1>
                    <p className="page-lede">
                        {s ? <>You have cards of <strong className="text-foreground tabular">{s.distinct.toLocaleString()}</strong> of {count(s.poolSize, 'image', 'images')}, {count(s.cards, 'card', 'cards')} in total.</> : 'Counting your cards…'}
                    </p>
                </div>
                <div className="flex flex-wrap gap-2">
                    {s && s.duplicates.count > 0 && (
                        <button type="button" onClick={() => setRecycling(true)} className="btn btn-secondary">
                            <Recycle size={16} aria-hidden="true" /> Recycle {count(s.duplicates.count, 'duplicate', 'duplicates')}
                        </button>
                    )}
                    <Link to="/cards" className="btn btn-primary"><PackageOpen size={16} aria-hidden="true" /> {s && s.packs.available > 0 ? `Open packs (${s.packs.available})` : 'Packs'}</Link>
                </div>
            </div>

            <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
                <div role="group" aria-label="Filter by rarity" className="flex flex-wrap gap-1.5">
                    <button type="button" aria-pressed={!rarity} onClick={() => update({ rarity: null })} className={`btn btn-sm ${rarity ? 'btn-ghost' : 'btn-soft'}`}>All</button>
                    {RARITIES.map((name, i) => (
                        <button key={name} type="button" aria-pressed={rarity === name} onClick={() => update({ rarity: rarity === name ? null : name })} className={`btn btn-sm ${rarity === name ? 'btn-soft' : 'btn-ghost'}`}>
                            <RarityPips rarity={name} /> {name} <span className="font-medium text-muted-foreground tabular">{s?.rarities[i]?.count.toLocaleString() ?? ''}</span>
                        </button>
                    ))}
                </div>
                <div className="flex flex-wrap items-center gap-3">
                    <label className="flex cursor-pointer items-center gap-2 text-sm font-bold">
                        <input type="checkbox" checked={every} onChange={(e) => update({ copies: e.target.checked ? 'all' : null })} className="size-4 accent-(--brand)" /> Show duplicates
                    </label>
                    <label className="sr-only" htmlFor="card-sort">Sort by</label>
                    <select id="card-sort" value={orderBy} onChange={(e) => update({ orderBy: e.target.value === 'Newest' ? null : e.target.value })} className="input w-auto py-2 pr-8 font-bold">
                        {SORTS.map((sort) => <option key={sort.id} value={sort.id}>{sort.label}</option>)}
                    </select>
                </div>
            </div>
            {tag && (
                <p className="mb-5">
                    <button type="button" onClick={() => update({ tag: null })} className="sticker gap-1.5 hover:bg-secondary" aria-label={`Remove the tag filter ${tag}`}>Tag: {tag} <X size={13} aria-hidden="true" /></button>
                </p>
            )}

            {cards.isError ? <LoadError what="Your cards" onRetry={() => void cards.refetch()} /> : cards.isPending ? (
                <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-6" aria-busy="true">
                    {Array.from({ length: 12 }, (_, i) => <Skeleton key={i} className="aspect-[5/7.7] rounded-[1.125rem]" />)}
                </div>
            ) : items.length === 0 ? (
                <div className="sleeve flex flex-col items-center px-5 py-14 text-center">
                    <p className="font-bold">{filtered ? 'No card matches this filter' : 'No cards yet'}</p>
                    <p className="mt-1 text-sm text-muted-foreground">{filtered ? 'Try another rarity or remove the filter.' : 'Open your first pack to start the binder.'}</p>
                    {filtered
                        ? <button type="button" onClick={() => update({ rarity: null, tag: null })} className="btn btn-secondary mt-5">Show all cards</button>
                        : <Link to="/cards" className="btn btn-accent mt-5"><PackageOpen size={16} aria-hidden="true" /> Open a pack</Link>}
                </div>
            ) : (
                <ul className={`grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-6 ${cards.isPlaceholderData ? 'opacity-60 transition-opacity' : ''}`}>
                    {items.map((card, i) => (
                        <li key={card.id}><TradingCard card={card} eager={i < 6} onClick={() => setOpenCard(card)} /></li>
                    ))}
                </ul>
            )}
            <PageStepper page={page} totalPages={cards.data?.totalPages ?? 1} onChange={(next) => { update({ page: String(next) }); window.scrollTo({ top: 0 }); }} />

            <section aria-labelledby="achievements" className="mt-16">
                <h2 id="achievements" className="section-title mb-1 text-xl font-black">Achievements</h2>
                <p className="mb-4 text-sm text-muted-foreground">{s ? `${s.achievements.filter((a) => a.done).length} of ${s.achievements.length} reached` : ' '}</p>
                <ul className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
                    {s?.achievements.map((item) => <AchievementItem key={item.key} item={item} />)}
                </ul>
            </section>

            {openCard && <CardDialog card={openCard} onClose={() => setOpenCard(null)} />}
            <ConfirmModal
                isOpen={recycling}
                onClose={() => setRecycling(false)}
                onConfirm={recycleDuplicates}
                title="Recycle all duplicates?"
                message={<p>You get {count(s?.duplicates.shards ?? 0, 'shard', 'shards')} for {count(s?.duplicates.count ?? 0, 'card', 'cards')}. The rarest card of every image stays, and so do cards in your showcase and in open offers.</p>}
                confirmText="Recycle"
                variant="warning"
                icon={Recycle}
            />
        </>
    );
};

export default Collection;
