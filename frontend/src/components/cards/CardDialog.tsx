import { useState } from 'react';
import { Link } from 'react-router';
import { useQueryClient } from '@tanstack/react-query';
import { ArrowLeftRight, ImageIcon, Recycle, Star } from 'lucide-react';
import api from '../../services/api';
import { ProfileSettings, TradingCardDto } from '../../types/cards';
import { useNotification } from '../../context/NotificationContext';
import { useProfileSettings } from '../../hooks/useProfileSettings';
import { refreshCards } from '../../hooks/useCards';
import { rarityRank } from '../../utils/cards';
import { count } from '../../utils/cardFormat';
import Modal from '../Modal';
import ConfirmModal from '../modals/ConfirmModal';
import OfferDialog from './OfferDialog';
import TradingCard from './TradingCard';

const SHOWCASE_MAX = 9;

const SOURCES: Record<TradingCardDto['source'], string> = { Pack: 'From a pack', Crafted: 'Crafted', Trade: 'From a trade' };

const Fact = ({ label, children }: { label: string; children: string }) => (
    <div className="flex items-baseline justify-between gap-4 py-2.5">
        <dt className="text-muted-foreground">{label}</dt>
        <dd className="text-right font-bold tabular">{children}</dd>
    </div>
);

const CardDialog = ({ card, onClose }: { card: TradingCardDto; onClose: () => void }) => {
    const queryClient = useQueryClient();
    const { showNotification } = useNotification();
    const profile = useProfileSettings();
    const [offering, setOffering] = useState(false);
    const [recycling, setRecycling] = useState(false);
    const [saving, setSaving] = useState(false);

    const showcase = profile.data?.showcase.map((c) => c.id) ?? [];
    const shown = showcase.includes(card.id);

    const recycle = async () => {
        try {
            const { data } = await api.post<{ gained: number }>('/cards/recycle', { cardIds: [card.id] });
            await refreshCards(queryClient);
            showNotification('success', `Recycled for ${count(data.gained, 'shard', 'shards')}`);
            onClose();
        } catch {
            setRecycling(false);
        }
    };

    const toggleShowcase = async () => {
        if (!shown && showcase.length >= SHOWCASE_MAX) {
            showNotification('warning', `The showcase holds ${SHOWCASE_MAX} cards. Take one out first.`);
            return;
        }
        setSaving(true);
        try {
            const next = shown ? showcase.filter((id) => id !== card.id) : [...showcase, card.id];
            const { data } = await api.put<ProfileSettings>('/users/me/profile', { showcase: next });
            profile.set(data);
            showNotification('success', shown ? 'Removed from your showcase' : data.isPublic ? 'Added to your showcase' : 'Added to your showcase. Turn on your public profile on the account page to show it.');
        } catch {
            return;
        } finally {
            setSaving(false);
        }
    };

    return (
        <>
            <Modal isOpen onClose={onClose} title={`Image #${card.image.id}`} maxWidth="max-w-2xl">
                <div className="grid gap-6 sm:grid-cols-[15rem_minmax(0,1fr)]">
                    <div className="mx-auto w-60 max-w-full sm:mx-0"><TradingCard card={{ ...card, copies: 0 }} sizes="15rem" eager /></div>
                    <div className="flex min-w-0 flex-col">
                        <dl className="divide-y-2 divide-dashed divide-border text-sm">
                            <Fact label="Rarity">{card.rarity}</Fact>
                            <Fact label="Print number">{`No. ${card.print.toLocaleString()}`}</Fact>
                            <Fact label="Your copies">{card.copies.toLocaleString()}</Fact>
                            <Fact label="Origin">{SOURCES[card.source]}</Fact>
                            <Fact label="In your collection since">{new Date(card.obtainedAt).toLocaleDateString()}</Fact>
                        </dl>
                        <div className="mt-6 flex flex-wrap gap-2">
                            <Link to={`/images/${card.image.id}`} className="btn btn-primary btn-sm"><ImageIcon size={15} aria-hidden="true" /> Open image</Link>
                            {card.isOffered ? (
                                <Link to="/cards/trades?scope=Mine" className="btn btn-secondary btn-sm"><ArrowLeftRight size={15} aria-hidden="true" /> See the offer</Link>
                            ) : (
                                <button type="button" onClick={() => setOffering(true)} className="btn btn-secondary btn-sm"><ArrowLeftRight size={15} aria-hidden="true" /> Offer for trade</button>
                            )}
                            <button type="button" onClick={toggleShowcase} disabled={saving || !profile.data} aria-pressed={shown} className="btn btn-secondary btn-sm">
                                <Star size={15} aria-hidden="true" className={shown ? 'fill-current text-brand-ink' : ''} /> {shown ? 'In your showcase' : 'Add to showcase'}
                            </button>
                            {!card.isOffered && (
                                <button type="button" onClick={() => setRecycling(true)} className="btn btn-ghost btn-sm"><Recycle size={15} aria-hidden="true" /> Recycle for {card.recycleValue}</button>
                            )}
                        </div>
                    </div>
                </div>
            </Modal>
            {offering && <OfferDialog card={card} onClose={() => setOffering(false)} onDone={onClose} />}
            <ConfirmModal
                isOpen={recycling}
                onClose={() => setRecycling(false)}
                onConfirm={recycle}
                title={rarityRank(card.rarity) >= 3 ? `Recycle this ${card.rarity} card?` : 'Recycle this card?'}
                message={<p>You get {count(card.recycleValue, 'shard', 'shards')}. The card and its print number are gone for good.{card.copies === 1 ? ' It is your only card of this image.' : ''}</p>}
                confirmText="Recycle"
                variant="warning"
                icon={Recycle}
                zIndex={70}
            />
        </>
    );
};

export default CardDialog;
