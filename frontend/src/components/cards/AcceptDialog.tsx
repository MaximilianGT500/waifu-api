import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowLeftRight } from 'lucide-react';
import api, { httpStatus } from '../../services/api';
import { useNotification } from '../../context/NotificationContext';
import { CARDS_KEY, TRADES_KEY, refreshCards } from '../../hooks/useCards';
import { PaginatedList } from '../../types';
import { TradeOffer, TradingCardDto } from '../../types/cards';
import Modal from '../Modal';
import PageStepper from '../PageStepper';
import Skeleton from '../Skeleton';
import TradingCard from './TradingCard';

const AcceptDialog = ({ offer, onClose }: { offer: TradeOffer; onClose: () => void }) => {
    const queryClient = useQueryClient();
    const { showNotification } = useNotification();
    const [chosen, setChosen] = useState<TradingCardDto | null>(null);
    const [page, setPage] = useState(1);
    const [busy, setBusy] = useState(false);

    const cards = useQuery({
        queryKey: [...CARDS_KEY, 'tradable', offer.id, page],
        queryFn: async ({ signal }) => (await api.get<PaginatedList<TradingCardDto>>('/cards', {
            params: { minRarity: offer.wantedRarity, imageId: offer.wantedImage?.id, tradable: true, orderBy: 'Spare', page, pageSize: 12 },
            signal,
        })).data,
    });
    const items = cards.data?.items ?? [];

    const accept = async () => {
        if (!chosen) return;
        setBusy(true);
        try {
            await api.post(`/trades/${offer.id}/accept`, { cardId: chosen.id });
            await refreshCards(queryClient);
            showNotification('success', `Deal! The ${offer.card.rarity} card of image #${offer.card.image.id} is yours.`);
            onClose();
        } catch (error) {
            if (httpStatus(error) === 404) {
                void queryClient.invalidateQueries({ queryKey: TRADES_KEY });
                onClose();
            }
            setBusy(false);
        }
    };

    return (
        <Modal
            isOpen
            onClose={onClose}
            title="Choose a card to give"
            maxWidth="max-w-3xl"
            footer={
                <div className="flex flex-wrap items-center justify-between gap-3">
                    <p className="text-sm text-muted-foreground" aria-live="polite">
                        {chosen ? <>You give <strong className="text-foreground">{chosen.rarity} #{chosen.image.id}</strong> and get <strong className="text-foreground">{offer.card.rarity} #{offer.card.image.id}</strong>.</> : 'Pick one of your cards.'}
                    </p>
                    <button type="button" onClick={accept} disabled={!chosen || busy} className="btn btn-primary"><ArrowLeftRight size={16} aria-hidden="true" /> Trade</button>
                </div>
            }
        >
            <p className="mb-4 text-sm text-muted-foreground">
                The offer asks for {offer.wantedImage ? `a card of image #${offer.wantedImage.id}, ` : 'any card, '}{offer.wantedRarity} or better. Duplicates come first.
            </p>
            {cards.isPending ? (
                <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">{Array.from({ length: 4 }, (_, i) => <Skeleton key={i} className="aspect-[5/7.7] rounded-[1.125rem]" />)}</div>
            ) : items.length === 0 ? (
                <p className="sleeve px-5 py-10 text-center text-sm text-muted-foreground">You have no free card that fits.</p>
            ) : (
                <ul className="grid grid-cols-2 gap-3 p-1 sm:grid-cols-4">
                    {items.map((card) => (
                        <li key={card.id}><TradingCard card={card} sizes="10rem" selected={chosen?.id === card.id} onClick={() => setChosen(chosen?.id === card.id ? null : card)} /></li>
                    ))}
                </ul>
            )}
            <PageStepper page={page} totalPages={cards.data?.totalPages ?? 1} onChange={(next) => { setPage(next); setChosen(null); }} />
        </Modal>
    );
};

export default AcceptDialog;
