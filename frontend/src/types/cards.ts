import { ImageDto, PaginatedList, UserMinimal } from '.';

export const RARITIES = ['Common', 'Uncommon', 'Rare', 'Epic', 'Legendary'] as const;

export type Rarity = (typeof RARITIES)[number];

export interface TradingCardDto {
    id: number;
    rarity: Rarity;
    print: number;
    source: 'Pack' | 'Crafted' | 'Trade';
    obtainedAt: string;
    copies: number;
    isOffered: boolean;
    recycleValue: number;
    image: ImageDto;
}

export interface DrawnCard extends TradingCardDto {
    isNew: boolean;
}

export interface RarityRule {
    rarity: Rarity;
    chance: number;
    lastCardChance: number;
    recycleValue: number;
    craftCost: number;
}

export interface CardRules {
    enabled: boolean;
    cardsPerPack: number;
    packIntervalSeconds: number;
    maxStoredPacks: number;
    packsToLegendary: number;
    arenaDailyGoal: number;
    themeMinImages: number;
    rarities: RarityRule[];
}

export interface PackStatus {
    available: number;
    stored: number;
    maxStored: number;
    bonus: number;
    nextPackAt: string | null;
    serverTime: string;
    shards: number;
    packsOpened: number;
    packsUntilLegendary: number;
    arenaVotesToday: number;
    arenaVotesForBonusPack: number;
}

export interface OpenedPack {
    cards: DrawnCard[];
    theme: string | null;
    packs: PackStatus;
}

export interface Achievement {
    key: string;
    name: string;
    description: string;
    progress: number;
    goal: number;
    done: boolean;
}

export interface CardSummary {
    cards: number;
    distinct: number;
    poolSize: number;
    rarities: { rarity: Rarity; count: number }[];
    duplicates: { count: number; shards: number };
    openTrades: number;
    packs: PackStatus;
    achievements: Achievement[];
}

export interface TagRef {
    id: number;
    name: string;
    slug: string;
}

export interface CardSet {
    tag: TagRef;
    owned: number;
    total: number;
    canTheme: boolean;
}

export interface TradeOffer {
    id: number;
    card: TradingCardDto;
    wantedRarity: Rarity;
    wantedImage: ImageDto | null;
    owner: UserMinimal | null;
    isMine: boolean;
    canAccept: boolean;
    createdAt: string;
}

export interface ArenaContender {
    rating: number;
    image: ImageDto;
}

export interface ArenaPair {
    left: ArenaContender;
    right: ArenaContender;
    votesToday: number;
    dailyGoal: number;
    votesForBonusPack: number;
    totalVotes: number;
    availablePacks: number;
}

export interface ArenaChange {
    imageId: number;
    before: number;
    after: number;
}

export interface ArenaVoteResult {
    winner: ArenaChange;
    loser: ArenaChange;
    bonusPack: boolean;
    next: ArenaPair | null;
}

export interface ArenaEntry {
    rank: number;
    rating: number;
    wins: number;
    losses: number;
    image: ImageDto;
}

export interface ImageCardInfo {
    imageId: number;
    printed: number;
    collectors: number;
    rarities: { rarity: Rarity; count: number }[];
    arena: { rating: number; wins: number; losses: number; rank: number } | null;
    owned: { id: number; rarity: Rarity; print: number }[];
}

export interface CollectorEntry {
    rank: number;
    user: UserMinimal;
    distinct: number;
    legendaries: number;
}

export interface CollectorProfile {
    user: UserMinimal;
    stats: {
        cards: number;
        distinct: number;
        legendaries: number;
        packsOpened: number;
        trades: number;
        arenaVotes: number;
        uploads: number;
    };
    showcase: TradingCardDto[];
    achievements: Achievement[];
}

export interface ProfileSettings {
    isPublic: boolean;
    showcase: TradingCardDto[];
}

export interface FollowList {
    tags: (TagRef & { followedAt: string })[];
    artists: { id: number; name: string; followedAt: string }[];
    newImages: number;
    seenAt: string | null;
}

export interface Recommendations extends PaginatedList<ImageDto> {
    personalized: boolean;
    basedOn: { tags: TagRef[]; artists: { id: number; name: string }[] };
}

export interface ImageSearchResult {
    perceptualHash: string;
    dominantColor: string;
    width: number;
    height: number;
    hiddenNsfwMatches: number;
    items: { match: 'Same' | 'Close' | 'Similar'; distance: number; similarity: number; image: ImageDto }[];
}

export interface AlbumShare {
    isShared: boolean;
    token: string | null;
    url: string | null;
    createdAt: string | null;
}

export interface SharedAlbumDto {
    name: string;
    description: string;
    imageCount: number;
    nsfwCount: number;
    sharedAt: string;
}
