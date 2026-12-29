import { useCardRules } from '../../hooks/useCards';
import { formatChance } from '../../utils/cardFormat';
import RarityMark from './RarityMark';

const OddsTable = () => {
    const { data: rules } = useCardRules();
    if (!rules) return null;
    return (
        <div className="overflow-x-auto">
            <table className="w-full min-w-[26rem] text-sm tabular">
                <thead>
                    <tr className="text-left text-xs text-muted-foreground">
                        <th scope="col" className="py-2 pr-3 font-bold">Rarity</th>
                        <th scope="col" className="px-3 py-2 text-right font-bold">Cards 1 to {rules.cardsPerPack - 1}</th>
                        <th scope="col" className="px-3 py-2 text-right font-bold">Last card</th>
                        <th scope="col" className="px-3 py-2 text-right font-bold">Recycling gives</th>
                        <th scope="col" className="py-2 pl-3 text-right font-bold">Crafting costs</th>
                    </tr>
                </thead>
                <tbody className="divide-y-2 divide-dashed divide-border">
                    {rules.rarities.map((rule) => (
                        <tr key={rule.rarity}>
                            <th scope="row" className="py-2.5 pr-3 text-left"><RarityMark rarity={rule.rarity} /></th>
                            <td className="px-3 py-2.5 text-right">{formatChance(rule.chance)}</td>
                            <td className="px-3 py-2.5 text-right">{formatChance(rule.lastCardChance)}</td>
                            <td className="px-3 py-2.5 text-right">{rule.recycleValue.toLocaleString()}</td>
                            <td className="py-2.5 pl-3 text-right">{rule.craftCost.toLocaleString()}</td>
                        </tr>
                    ))}
                </tbody>
            </table>
        </div>
    );
};

export default OddsTable;
