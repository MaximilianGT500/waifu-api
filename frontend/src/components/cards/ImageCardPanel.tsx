import { useState } from 'react';
import { Link } from 'react-router';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowLeftRight, Hammer } from 'lucide-react';
import api from '../../services/api';
import { useAuth } from '../../context/AuthContext';
import { useNotification } from '../../context/NotificationContext';
import { CARDS_KEY, refreshCards, useCardRules, usePackStatus } from '../../hooks/useCards';
import { ImageDto } from '../../types';
import { ImageCardInfo, Rarity, TradingCardDto } from '../../types/cards';
import { cardsEnabled } from '../../utils/cards';
import { count } from '../../utils/cardFormat';
import { imgCard } from '../../utils/cfImage';
import Modal from '../Modal';
import RarityMark from './RarityMark';

const CraftDialog = ({ image, onClose }: { image: ImageDto; onClose: () => void }) => {
    const queryClient = useQueryClient();
    const { showNotification } = useNotification();
    const rules = useCardRules();
    const packs = usePackStatus();
    const [rarity, setRarity] = useState<Rarity>('Common');
    const [busy, setBusy] = useState(false);
    const shards = packs.data?.shards ?? 0;
    const cost = rules.data?.rarities.find((rule) => rule.rarity === rarity)?.craftCost ?? 0;

    const craft = async () => {
        setBusy(true);
        try {
            const { data } = await api.post<{ card: TradingCardDto }>('/cards/craft', { imageId: image.id, rarity });
            await refreshCards(queryClient);
            showNotification('success', `${data.card.rarity} card crafted, print No. ${data.card.print}`);
            onClose();
        } catch {
            setBusy(false);
        }
    };

    return (
        <Modal
            isOpen
            onClose={onClose}
            title={`Craft a card of image #${image.id}`}
            footer={
                <div className="flex items-center justify-between gap-3">
                    <p className="text-sm text-muted-foreground tabular">You have {count(shards, 'shard', 'shards')}.</p>
                    <button type="button" onClick={craft} disabled={busy || shards < cost || cost === 0} className="btn btn-primary"><Hammer size={16} aria-hidden="true" /> Craft for {cost.toLocaleString()}</button>
                </div>
            }
        >
            <div className="flex gap-5">
                <img src={imgCard(image.url)} alt="" className="h-40 w-28 shrink-0 rounded-xl object-cover object-[50%_28%]" />
                <fieldset className="min-w-0 flex-1">
                    <legend className="field-label">Rarity</legend>
                    {rules.data?.rarities.map((rule) => (
                        <label key={rule.rarity} className={`flex items-center gap-3 rounded-xl px-2 py-1.5 ${rule.craftCost > shards ? 'opacity-55' : 'cursor-pointer hover:bg-secondary'}`}>
                            <input type="radio" name="craft-rarity" checked={rarity === rule.rarity} onChange={() => setRarity(rule.rarity)} className="size-4 accent-(--brand)" />
                            <RarityMark rarity={rule.rarity} />
                            <span className="ml-auto text-sm font-bold tabular">{rule.craftCost.toLocaleString()}</span>
                        </label>
                    ))}
                </fieldset>
            </div>
            <p className="field-hint mt-4">Recycle cards you do not need to get shards.</p>
        </Modal>
    );
};

const ImageCardPanel = ({ image }: { image: ImageDto }) => {
    const { user } = useAuth();
    const [crafting, setCrafting] = useState(false);
    const info = useQuery({
        queryKey: [...CARDS_KEY, 'image', image.id, user?.id],
        enabled: cardsEnabled(),
        staleTime: 30_000,
        queryFn: async ({ signal }) => (await api.get<ImageCardInfo>(`/images/${image.id}/card`, { signal, skipGlobalErrorHandler: true })).data,
    });
    const data = info.data;
    if (!data) return null;
    const best = data.owned[0];

    return (
        <section aria-labelledby="image-card" className="rounded-[var(--radius-panel)] bg-sleeve p-4 text-sm">
            <h2 id="image-card" className="font-black">As a trading card</h2>
            <p className="mt-1 text-muted-foreground tabular">
                {data.printed === 0 ? 'Never printed. The first card gets the number 1.' : `Printed ${count(data.printed, 'time', 'times')}, owned by ${count(data.collectors, 'collector', 'collectors')}.`}
                {data.arena && <> Rank {data.arena.rank.toLocaleString()} in the <Link to="/cards/arena" className="font-bold text-foreground underline-offset-2 hover:underline">arena</Link> with {data.arena.rating.toLocaleString()} points.</>}
            </p>
            {best && (
                <p className="mt-2 flex flex-wrap items-center gap-x-2">
                    You own <RarityMark rarity={best.rarity} className="text-sm" /> <span className="tabular">No. {best.print}</span>
                    {data.owned.length > 1 && <span className="text-muted-foreground">and {data.owned.length - 1} more</span>}
                </p>
            )}
            {user && (
                <div className="mt-3 flex flex-wrap gap-2">
                    <button type="button" onClick={() => setCrafting(true)} className="btn btn-secondary btn-sm"><Hammer size={15} aria-hidden="true" /> Craft</button>
                    <Link to={`/cards/trades?scope=All&image=${image.id}`} className="btn btn-ghost btn-sm"><ArrowLeftRight size={15} aria-hidden="true" /> Trades</Link>
                </div>
            )}
            {crafting && <CraftDialog image={image} onClose={() => setCrafting(false)} />}
        </section>
    );
};

export default ImageCardPanel;
