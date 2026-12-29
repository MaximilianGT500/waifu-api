import { getEnv } from './env';
import { RARITIES, Rarity } from '../types/cards';

const OFF = /^(?:false|f|0)$/i;

export const cardsEnabled = () => !OFF.test(getEnv('VITE_CARDS_ENABLED') ?? '');

export const rarityRank = (rarity: Rarity) => RARITIES.indexOf(rarity);

export const isRarity = (value: string | null): value is Rarity => RARITIES.includes(value as Rarity);
