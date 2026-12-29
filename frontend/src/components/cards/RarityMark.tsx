import { RARITIES, Rarity } from '../../types/cards';
import { rarityRank } from '../../utils/cards';

export const RarityPips = ({ rarity }: { rarity: Rarity }) => (
    <span className="rarity-pips" data-rarity={rarity} aria-hidden="true">
        {RARITIES.map((name, i) => <span key={name} data-on={i <= rarityRank(rarity) ? '' : undefined} />)}
    </span>
);

const RarityMark = ({ rarity, className = '' }: { rarity: Rarity; className?: string }) => (
    <span data-rarity={rarity} className={`inline-flex items-center gap-1.5 text-xs font-black text-(--rarity) ${className}`}>
        <RarityPips rarity={rarity} />
        {rarity}
    </span>
);

export default RarityMark;
