import { ReactNode, useState } from 'react';
import { ArrowLeftRight, ImageOff } from 'lucide-react';
import { useHolo } from '../../hooks/useHolo';
import { imgCard, imgCardSrcSet } from '../../utils/cfImage';
import { safeColor } from '../../utils/color';
import { imageAltText } from '../../utils/share';
import { TradingCardDto } from '../../types/cards';
import { rarityRank } from '../../utils/cards';
import { RarityPips } from './RarityMark';

type CardFace = Pick<TradingCardDto, 'rarity' | 'print' | 'image'> & Partial<Pick<TradingCardDto, 'copies' | 'isOffered'>>;

interface TradingCardProps {
    card: CardFace;
    sizes?: string;
    eager?: boolean;
    badge?: ReactNode;
    onClick?: () => void;
    label?: string;
    selected?: boolean;
}

const SIZES = '(min-width: 1280px) 13rem, (min-width: 640px) 24vw, 45vw';

const TradingCard = ({ card, sizes = SIZES, eager = false, badge, onClick, label, selected }: TradingCardProps) => {
    const holo = useHolo<HTMLElement>(8);
    const [broken, setBroken] = useState(false);
    const { image, rarity, print } = card;
    const rank = rarityRank(rarity);
    const name = label ?? `${rarity} card of image #${image.id}, print number ${print}`;

    const face = (
        <>
            <span
                className="relative block aspect-[5/7] overflow-hidden rounded-[0.8rem] bg-sleeve"
                style={{ backgroundColor: safeColor(image.dominantColor) ?? undefined }}
                data-nsfw={image.isNsfw ? '' : undefined}
            >
                {broken ? (
                    <span className="absolute inset-0 grid place-items-center bg-sleeve text-muted-foreground"><ImageOff size={22} aria-hidden="true" /></span>
                ) : (
                    <img
                        src={imgCard(image.url)}
                        srcSet={imgCardSrcSet(image.url, image.width)}
                        sizes={sizes}
                        alt={onClick ? '' : imageAltText(image)}
                        width={image.width}
                        height={image.height}
                        loading={eager ? 'eager' : 'lazy'}
                        decoding="async"
                        onError={() => setBroken(true)}
                        className="size-full object-cover object-[50%_28%]"
                    />
                )}
                {rank >= 2 && <span className="holo-foil" data-always={rank === 4 ? '' : rank === 3 ? 'soft' : undefined} aria-hidden="true" />}
                {(badge || card.isOffered) && (
                    <span className="absolute left-1.5 top-1.5 flex flex-wrap gap-1">
                        {badge}
                        {card.isOffered && (
                            <span className="inline-flex items-center gap-1 rounded-full bg-card px-2 py-0.5 text-[0.6875rem] font-black text-foreground shadow-card">
                                <ArrowLeftRight size={11} aria-hidden="true" /> Offered
                            </span>
                        )}
                    </span>
                )}
                {(card.copies ?? 0) > 1 && (
                    <span className="absolute bottom-1.5 right-1.5 rounded-full bg-card px-2 py-0.5 text-[0.6875rem] font-black text-foreground shadow-card tabular" title={`You own ${card.copies} cards of this image`}>
                        ×{card.copies}
                    </span>
                )}
            </span>
            <span className="flex items-center justify-between gap-2 px-1 pb-0.5 pt-2">
                <span data-rarity={rarity} className="flex min-w-0 items-center gap-1.5 text-xs font-black text-(--rarity)">
                    <span className="hidden @[9.5rem]:inline-flex"><RarityPips rarity={rarity} /></span>
                    <span className="truncate">{rarity}</span>
                </span>
                <span className="shrink-0 text-xs font-bold text-muted-foreground tabular" title={`Print number ${print} of this image`}>No. {print}</span>
            </span>
        </>
    );

    const shared = {
        'data-rarity': rarity,
        onPointerMove: holo.onPointerMove,
        onPointerLeave: holo.onPointerLeave,
    };
    if (!onClick) return <div {...shared} className="tcard holo-card @container">{face}</div>;
    return (
        <button
            type="button"
            {...shared}
            onClick={onClick}
            aria-label={name}
            aria-pressed={selected}
            className={`tcard holo-card @container cursor-pointer text-left outline-offset-4 ${selected ? 'outline-3! outline-solid outline-brand!' : ''}`}
        >
            {face}
        </button>
    );
};

export default TradingCard;
