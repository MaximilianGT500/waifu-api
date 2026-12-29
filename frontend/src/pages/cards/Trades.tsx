import { useState } from 'react';
import { Link, useSearchParams } from 'react-router';
import { keepPreviousData, useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowLeftRight, Library, Undo2, X } from 'lucide-react';
import api from '../../services/api';
import { useAuth } from '../../context/AuthContext';
import { useNotification } from '../../context/NotificationContext';
import { TRADES_KEY, refreshCards } from '../../hooks/useCards';
import { PaginatedList } from '../../types';
import { TradeOffer } from '../../types/cards';
import { imgCard } from '../../utils/cfImage';
import { isId } from '../../utils/ids';
import { MetaTags } from '../../hooks/useMetaTags';
import AcceptDialog from '../../components/cards/AcceptDialog';
import LoadError from '../../components/LoadError';
import PageStepper from '../../components/PageStepper';
import RarityMark from '../../components/cards/RarityMark';
import SignInPrompt from '../../components/SignInPrompt';
import Skeleton from '../../components/Skeleton';
import StatusTabs from '../../components/StatusTabs';
import TradingCard from '../../components/cards/TradingCard';

type Scope = 'Acceptable' | 'All' | 'Mine';

const SCOPES: { value: Scope; label: string }[] = [
    { value: 'Acceptable', label: 'I can accept' },
    { value: 'All', label: 'All offers' },
    { value: 'Mine', label: 'My offers' },
];

const EMPTY: Record<Scope, [string, string]> = {
    Acceptable: ['No offer fits your cards right now', 'Have a look at all offers, or put one of your own cards on the table.'],
    All: ['Nobody offers a card at the moment', 'Open a card in your collection and be the first.'],
    Mine: ['You have no open offers', 'Open a card in your collection and choose “Offer for trade”.'],
};

const Trades = () => {
    const { user, token } = useAuth();
    const queryClient = useQueryClient();
    const { showNotification } = useNotification();
    const [searchParams, setSearchParams] = useSearchParams();
    const [accepting, setAccepting] = useState<TradeOffer | null>(null);
    const [withdrawing, setWithdrawing] = useState<number | null>(null);
    const scope = SCOPES.find((s) => s.value === searchParams.get('scope'))?.value ?? 'Acceptable';
    const requestedImage = searchParams.get('image') ?? undefined;
    const imageId = isId(requestedImage) ? requestedImage : undefined;
    const page = Math.max(1, Number.parseInt(searchParams.get('page') ?? '1', 10) || 1);

    const offers = useQuery({
        queryKey: [...TRADES_KEY, user?.id, scope, imageId, page],
        enabled: !!user,
        placeholderData: keepPreviousData,
        queryFn: async ({ signal }) => (await api.get<PaginatedList<TradeOffer>>('/trades', { params: { scope, imageId, page, pageSize: 24 }, signal })).data,
    });

    if (!user) return token ? <Skeleton className="h-64 w-full" /> : <SignInPrompt title="Trade duplicates for the cards you miss">Log in to see the open offers and to put your own cards on the table.</SignInPrompt>;

    const withdraw = async (id: number) => {
        setWithdrawing(id);
        try {
            await api.delete(`/trades/${id}`);
            await refreshCards(queryClient);
            showNotification('success', 'Offer withdrawn');
        } catch {
            return;
        } finally {
            setWithdrawing(null);
        }
    };

    const open = (nextScope: Scope, image = imageId, nextPage = 1) => setSearchParams({
        scope: nextScope, ...(image ? { image } : {}), ...(nextPage > 1 ? { page: String(nextPage) } : {}),
    });

    const [emptyTitle, emptyText] = imageId ? [`Nobody offers a card of image #${imageId}`, 'Put one of your own cards on the table and ask for it.'] : EMPTY[scope];

    return (
        <>
            <MetaTags title="Card trades" description="Swap cards with other collectors." />
            <div className="page-header">
                <div>
                    <h1 className="page-title">Trades</h1>
                    <p className="page-lede">One card for another. The swap happens the moment somebody accepts.</p>
                </div>
                <StatusTabs label="Show offers" value={scope} onChange={(value) => open(value)} options={SCOPES} />
            </div>

            {imageId && (
                <p className="mb-5">
                    <button type="button" onClick={() => setSearchParams({ scope })} className="sticker gap-1.5 hover:bg-secondary" aria-label={`Remove the filter for image #${imageId}`}>Image #{imageId} <X size={13} aria-hidden="true" /></button>
                </p>
            )}
            {offers.isError ? <LoadError what="The offers" onRetry={() => void offers.refetch()} /> : offers.data?.items.length === 0 ? (
                <div className="sleeve flex flex-col items-center px-5 py-14 text-center">
                    <p className="font-bold">{emptyTitle}</p>
                    <p className="mt-1 max-w-md text-sm text-muted-foreground">{emptyText}</p>
                    <Link to="/cards/collection" className="btn btn-secondary mt-5"><Library size={16} aria-hidden="true" /> To your collection</Link>
                </div>
            ) : (
                <ul className={`grid gap-4 md:grid-cols-2 xl:grid-cols-3 ${offers.isPlaceholderData ? 'opacity-60 transition-opacity' : ''}`}>
                    {offers.isPending && Array.from({ length: 6 }, (_, i) => <li key={i}><Skeleton className="h-60 rounded-[1.25rem]" /></li>)}
                    {offers.data?.items.map((offer) => (
                        <li key={offer.id} className="grid grid-cols-[8.5rem_minmax(0,1fr)] gap-4 rounded-[1.25rem] bg-sleeve p-3">
                            <Link to={`/images/${offer.card.image.id}`} aria-label={`Open image #${offer.card.image.id}`} className="block self-start rounded-[1.125rem] outline-offset-4">
                                <TradingCard card={{ ...offer.card, copies: 0, isOffered: false }} sizes="8.5rem" />
                            </Link>
                            <div className="flex min-w-0 flex-col py-1">
                                <p className="truncate text-sm text-muted-foreground">
                                    {offer.isMine ? 'Your offer' : offer.owner ? <>From <Link to={`/collectors/${offer.owner.id}`} className="font-bold text-foreground underline-offset-2 hover:underline">{offer.owner.name}</Link></> : 'From a collector'}
                                </p>
                                <p className="mt-3 text-xs font-bold text-muted-foreground">Wants</p>
                                {offer.wantedImage && (
                                    <Link to={`/images/${offer.wantedImage.id}`} className="mt-1 flex items-center gap-2 font-black tabular underline-offset-2 hover:underline">
                                        <img src={imgCard(offer.wantedImage.url)} alt="" loading="lazy" className="h-12 w-9 rounded-md object-cover object-[50%_28%]" /> #{offer.wantedImage.id}
                                    </Link>
                                )}
                                <p className="mt-1 flex flex-wrap items-center gap-x-1.5 text-sm"><RarityMark rarity={offer.wantedRarity} className="text-sm" /> {offer.wantedRarity !== 'Legendary' && 'or better'}</p>
                                <div className="mt-auto pt-4">
                                    {offer.isMine ? (
                                        <button type="button" onClick={() => void withdraw(offer.id)} disabled={withdrawing === offer.id} className="btn btn-secondary btn-sm"><Undo2 size={15} aria-hidden="true" /> Withdraw</button>
                                    ) : offer.canAccept ? (
                                        <button type="button" onClick={() => setAccepting(offer)} className="btn btn-primary btn-sm"><ArrowLeftRight size={15} aria-hidden="true" /> Trade</button>
                                    ) : (
                                        <p className="text-xs text-muted-foreground">You have no free card that fits.</p>
                                    )}
                                </div>
                            </div>
                        </li>
                    ))}
                </ul>
            )}
            <PageStepper page={page} totalPages={offers.data?.totalPages ?? 1} onChange={(next) => open(scope, imageId, next)} />
            {accepting && <AcceptDialog offer={accepting} onClose={() => setAccepting(null)} />}
        </>
    );
};

export default Trades;
