import { CSSProperties, useCallback, useEffect, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Clock, Eye, Library, PackageOpen, Swords } from 'lucide-react';
import api from '../../services/api';
import { useAuth } from '../../context/AuthContext';
import { CARDS_KEY, setPackStatus, useCardRules, useCountdown, usePackStatus } from '../../hooks/useCards';
import { CardSet, DrawnCard, OpenedPack } from '../../types/cards';
import { PaginatedList } from '../../types';
import { rarityRank } from '../../utils/cards';
import { count, formatCountdown, formatInterval } from '../../utils/cardFormat';
import { effectsEnabled } from '../../utils/motion';
import { sfx } from '../../utils/sfx';
import { MetaTags } from '../../hooks/useMetaTags';
import OddsTable from '../../components/cards/OddsTable';
import Pack, { PackState } from '../../components/cards/Pack';
import SignInPrompt from '../../components/SignInPrompt';
import Skeleton from '../../components/Skeleton';
import TradingCard from '../../components/cards/TradingCard';

const TEAR_MS = 620;
const MIN_SHAKE_MS = 650;
const TAG = /^[a-z0-9-]{1,100}$/;

const wait = (ms: number) => new Promise((resolve) => { window.setTimeout(resolve, ms); });

const describeCard = (card: DrawnCard) =>
    `${card.rarity}${card.isNew ? ', new' : ''}: image #${card.image.id}, print number ${card.print}`;

const RevealCard = ({ card, slot, revealed, onReveal }: { card: DrawnCard; slot: number; revealed: boolean; onReveal: () => void }) => {
    const special = rarityRank(card.rarity) >= 3;
    return (
        <li className="deal relative w-[42vw] max-w-52 sm:w-[28vw] lg:w-[calc(20%-1rem)]" style={{ '--slot': slot } as CSSProperties}>
            <div className="reveal-card">
                <div className="flip-card relative" data-flipped={revealed ? undefined : ''}>
                    <div className="flip-face" inert={!revealed}>
                        <Link to={`/images/${card.image.id}`} className="block rounded-[1.125rem] outline-offset-4" aria-label={`Open ${describeCard(card)}`}>
                            <TradingCard
                                card={{ ...card, copies: 0 }}
                                eager
                                badge={card.isNew ? <span className="rounded-full bg-vivid px-2 py-0.5 text-[0.6875rem] font-black text-vivid-foreground shadow-card">New</span> : undefined}
                            />
                        </Link>
                    </div>
                    <button
                        type="button"
                        inert={revealed}
                        onClick={onReveal}
                        aria-label={`Turn over card ${slot + 1}`}
                        data-face-down={revealed ? undefined : ''}
                        data-rarity={card.rarity}
                        className="flip-face flip-face-back card-back absolute inset-0 grid cursor-pointer place-items-center rounded-[1.125rem] shadow-card outline-offset-4 transition-shadow hover:shadow-lift"
                    >
                        <img src="/logo-96.png?v=20261024-logo-v2" alt="" width={52} height={52} className="size-13 rounded-2xl bg-zinc-50 object-cover p-1" />
                    </button>
                </div>
            </div>
            {revealed && special && <span className="burst" data-rarity={card.rarity} aria-hidden="true" />}
        </li>
    );
};

const ThemePicker = ({ value, onChange, disabled }: { value: string; onChange: (slug: string) => void; disabled: boolean }) => {
    const { user } = useAuth();
    const sets = useQuery({
        queryKey: [...CARDS_KEY, 'themes', user?.id],
        enabled: !!user,
        staleTime: 5 * 60_000,
        queryFn: async ({ signal }) => (await api.get<PaginatedList<CardSet>>('/cards/sets', { params: { orderBy: 'Size', pageSize: 100 }, signal, skipGlobalErrorHandler: true })).data.items.filter((set) => set.canTheme),
    });
    const options = sets.data ?? [];
    if (options.length === 0) return null;
    const known = options.some((set) => set.tag.slug === value);
    return (
        <div>
            <label htmlFor="pack-theme" className="field-label">Theme</label>
            <select id="pack-theme" value={value} onChange={(e) => onChange(e.target.value)} disabled={disabled} className="input pr-8 font-bold">
                <option value="">Any image</option>
                {value && !known && <option value={value}>{value}</option>}
                {options.map((set) => (
                    <option key={set.tag.id} value={set.tag.slug}>{set.tag.name} ({set.owned}/{set.total})</option>
                ))}
            </select>
            <p className="field-hint">A theme pack only holds images with that tag. It costs the same.</p>
        </div>
    );
};

const Packs = () => {
    const { user, token } = useAuth();
    const queryClient = useQueryClient();
    const rules = useCardRules();
    const status = usePackStatus();
    const [searchParams, setSearchParams] = useSearchParams();
    const requested = searchParams.get('theme') ?? '';
    const theme = TAG.test(requested) ? requested : '';
    const [state, setState] = useState<PackState>('sealed');
    const [drawn, setDrawn] = useState<OpenedPack | null>(null);
    const [turned, setTurned] = useState<ReadonlySet<number>>(() => new Set());
    const [announcement, setAnnouncement] = useState('');
    const tableRef = useRef<HTMLElement>(null);
    const { refetch } = status;
    const onReady = useCallback(() => { void refetch(); }, [refetch]);
    const left = useCountdown(status.data, onReady);

    const cards = drawn?.cards ?? [];
    const allTurned = cards.length > 0 && turned.size === cards.length;

    useEffect(() => {
        if (drawn) tableRef.current?.focus({ preventScroll: true });
    }, [drawn]);

    const turn = (index: number) => {
        const card = cards[index];
        if (!card || turned.has(index)) return;
        setTurned(new Set([...turned, index]));
        const table = tableRef.current;
        const next = [...(table?.querySelectorAll<HTMLElement>('[data-face-down]') ?? [])].find((el) => !el.closest('li')?.matches(`:nth-child(${index + 1})`));
        (next ?? table)?.focus({ preventScroll: true });
        setAnnouncement(describeCard(card));
        if (rarityRank(card.rarity) >= 3) sfx(card.rarity === 'Legendary' ? 'KIRAAA!' : 'KIRA!', tableRef.current);
    };

    const turnAll = () => {
        setAnnouncement(cards.map(describeCard).join('. '));
        setTurned(new Set(cards.map((_, i) => i)));
        tableRef.current?.focus({ preventScroll: true });
    };

    const open = async () => {
        if (state !== 'sealed') return;
        setDrawn(null);
        setTurned(new Set());
        setAnnouncement('Opening the pack');
        setState('shaking');
        const effects = effectsEnabled();
        try {
            const [{ data }] = await Promise.all([
                api.post<OpenedPack>('/packs/open', theme ? { tag: theme } : {}),
                wait(effects ? MIN_SHAKE_MS : 0),
            ]);
            if (effects) {
                setState('tearing');
                sfx('BIRI!', document.querySelector('.pack'));
                await wait(TEAR_MS);
            }
            setPackStatus(queryClient, user?.id, data.packs);
            void queryClient.invalidateQueries({ queryKey: CARDS_KEY });
            setDrawn(data);
            setAnnouncement(`${data.cards.length} cards are face down on the table`);
        } catch {
            void status.refetch();
        } finally {
            setState('sealed');
        }
    };

    const setTheme = (slug: string) => setSearchParams((prev) => {
        if (slug) prev.set('theme', slug);
        else prev.delete('theme');
        return prev;
    }, { replace: true });

    const available = status.data?.available ?? 0;
    const busy = state !== 'sealed';
    const fresh = cards.filter((card) => card.isNew).length;
    const interval = rules.data ? formatInterval(rules.data.packIntervalSeconds) : '…';

    return (
        <>
            <MetaTags title="Card packs" description="Open free packs of trading cards made from the images of the gallery." />
            <p className="sr-only" aria-live="polite">{announcement}</p>

            {drawn ? (
                <section ref={tableRef} tabIndex={-1} aria-label="Your new cards" className="outline-hidden">
                    <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
                        <div>
                            <h1 className="page-title">{allTurned ? (fresh > 0 ? `${count(fresh, 'new card', 'new cards')}` : 'All duplicates this time') : 'Turn them over'}</h1>
                            <p className="page-lede">
                                {allTurned
                                    ? 'They are in your collection. Recycle duplicates there to get shards.'
                                    : 'The last card is always Rare or better.'}
                            </p>
                        </div>
                        <div className="flex flex-wrap gap-2">
                            {!allTurned && (
                                <button type="button" onClick={turnAll} className="btn btn-secondary"><Eye size={16} aria-hidden="true" /> Turn all over</button>
                            )}
                            {allTurned && (
                                <>
                                    <Link to="/cards/collection" className="btn btn-secondary"><Library size={16} aria-hidden="true" /> Collection</Link>
                                    {available > 0
                                        ? <button type="button" onClick={() => { setDrawn(null); void open(); }} className="btn btn-accent"><PackageOpen size={16} aria-hidden="true" /> Open another ({available})</button>
                                        : <button type="button" onClick={() => setDrawn(null)} className="btn btn-primary">Done</button>}
                                </>
                            )}
                        </div>
                    </div>
                    <ul className="sleeve flex flex-wrap justify-center gap-4 px-3 py-6 sm:px-6 sm:py-9">
                        {cards.map((card, i) => (
                            <RevealCard key={card.id} card={card} slot={i} revealed={turned.has(i)} onReveal={() => turn(i)} />
                        ))}
                    </ul>
                </section>
            ) : (
                <section className="grid items-center gap-x-14 gap-y-10 md:grid-cols-[auto_minmax(0,1fr)]">
                    <div className="mx-auto w-[min(44vw,15rem)] md:mx-0 md:ml-6 md:w-64">
                        <Pack state={state} empty={!!user && !!status.data && available === 0 && !busy} label={theme ? 'Theme pack' : `${rules.data?.cardsPerPack ?? 5} cards`} />
                    </div>
                    <div className="max-w-xl">
                        <h1 className="page-title">
                            {!user ? 'Collect the gallery, card by card'
                                : !status.data ? 'Your packs'
                                    : available > 0 ? `${count(available, 'pack is', 'packs are')} waiting`
                                        : 'No pack left right now'}
                        </h1>
                        <p className="page-lede">
                            Every pack holds {rules.data?.cardsPerPack ?? 5} cards made from images of the gallery. You get a free one every {interval}, and up to {rules.data?.maxStoredPacks ?? 2} are kept for you. Packs are never sold.
                        </p>

                        {user && status.data ? (
                            <div className="mt-7 space-y-6">
                                <ThemePicker value={theme} onChange={setTheme} disabled={busy} />
                                <div className="flex flex-wrap items-center gap-3">
                                    <button type="button" onClick={() => void open()} disabled={busy || available === 0} aria-busy={busy} className="btn btn-accent btn-lg min-w-44">
                                        <PackageOpen size={18} aria-hidden="true" /> {busy ? 'Opening…' : 'Open a pack'}
                                    </button>
                                    {left !== null && (
                                        <p className="inline-flex items-center gap-2 text-sm font-bold text-muted-foreground tabular" role="timer">
                                            <Clock size={15} aria-hidden="true" /> Next free pack in {formatCountdown(left)}
                                        </p>
                                    )}
                                </div>
                                <ul className="space-y-1.5 text-sm text-muted-foreground">
                                    {status.data.bonus > 0 && <li><strong className="text-foreground">{count(status.data.bonus, 'bonus pack', 'bonus packs')}</strong> included. They do not expire.</li>}
                                    <li>
                                        {status.data.packsUntilLegendary === 1
                                            ? 'Your next pack contains a Legendary card for sure.'
                                            : `A Legendary card is guaranteed within the next ${status.data.packsUntilLegendary} packs.`}
                                    </li>
                                    {status.data.arenaVotesForBonusPack > 0 && (
                                        <li>
                                            Decide {count(status.data.arenaVotesForBonusPack, 'more duel', 'more duels')} in the arena today for a bonus pack.{' '}
                                            <Link to="/cards/arena" className="inline-flex items-center gap-1 font-bold text-brand-ink underline-offset-2 hover:underline"><Swords size={13} aria-hidden="true" /> To the arena</Link>
                                        </li>
                                    )}
                                </ul>
                            </div>
                        ) : user || token ? (
                            status.isError
                                ? <button type="button" onClick={() => void status.refetch()} className="btn btn-secondary mt-7">Your packs could not be loaded. Retry</button>
                                : <Skeleton className="mt-7 h-12 w-48 rounded-full" />
                        ) : (
                            <div className="mt-7">
                                <SignInPrompt title={`${(rules.data?.maxStoredPacks ?? 2) + 1} packs are ready for new collectors`}>Log in and open them right away. They cost nothing.</SignInPrompt>
                            </div>
                        )}
                    </div>
                </section>
            )}

            <details className="panel mt-14 px-5 py-4 sm:px-6">
                <summary className="cursor-pointer text-base font-black">Odds, shards and crafting</summary>
                <div className="mt-3 space-y-4">
                    <p className="text-sm text-muted-foreground">
                        Rarity is drawn for each card, not for the image, so every image exists in every rarity. The print number counts the cards ever made of an image: No. 1 exists exactly once.
                    </p>
                    <OddsTable />
                </div>
            </details>
        </>
    );
};

export default Packs;
