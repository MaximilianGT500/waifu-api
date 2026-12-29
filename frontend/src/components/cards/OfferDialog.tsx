import { useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { ArrowLeftRight } from 'lucide-react';
import api from '../../services/api';
import { ImageDto } from '../../types';
import { RARITIES, Rarity, TradingCardDto } from '../../types/cards';
import { useNotification } from '../../context/NotificationContext';
import { refreshCards } from '../../hooks/useCards';
import Modal from '../Modal';
import ImagePicker from './ImagePicker';
import RarityMark from './RarityMark';
import TradingCard from './TradingCard';

const OfferDialog = ({ card, onClose, onDone }: { card: TradingCardDto; onClose: () => void; onDone: () => void }) => {
    const queryClient = useQueryClient();
    const { showNotification } = useNotification();
    const [rarity, setRarity] = useState<Rarity>(card.rarity);
    const [image, setImage] = useState<ImageDto | null>(null);
    const [busy, setBusy] = useState(false);

    const submit = async () => {
        setBusy(true);
        try {
            await api.post('/trades', { cardId: card.id, wantedRarity: rarity, wantedImageId: image?.id });
            await refreshCards(queryClient);
            showNotification('success', 'Your offer is on the table. You keep the card until somebody accepts.');
            onDone();
        } catch {
            setBusy(false);
        }
    };

    return (
        <Modal
            isOpen
            onClose={onClose}
            title="Offer this card"
            maxWidth="max-w-xl"
            zIndex={70}
            footer={
                <div className="flex justify-end gap-2">
                    <button type="button" onClick={onClose} className="btn btn-secondary">Cancel</button>
                    <button type="button" onClick={submit} disabled={busy} className="btn btn-primary"><ArrowLeftRight size={16} aria-hidden="true" /> Offer card</button>
                </div>
            }
        >
            <div className="grid gap-6 sm:grid-cols-[9rem_minmax(0,1fr)]">
                <div className="mx-auto w-36 sm:mx-0"><TradingCard card={{ ...card, copies: 0 }} sizes="9rem" /></div>
                <div className="space-y-5">
                    <fieldset>
                        <legend className="field-label">You want a card of at least</legend>
                        <div className="space-y-1">
                            {RARITIES.map((name) => (
                                <label key={name} className="flex cursor-pointer items-center gap-3 rounded-xl px-2 py-1.5 hover:bg-secondary">
                                    <input type="radio" name="wanted-rarity" value={name} checked={rarity === name} onChange={() => setRarity(name)} className="size-4 accent-(--brand)" />
                                    <RarityMark rarity={name} />
                                </label>
                            ))}
                        </div>
                    </fieldset>
                    <ImagePicker value={image} onChange={setImage} />
                </div>
            </div>
        </Modal>
    );
};

export default OfferDialog;
