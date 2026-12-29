import { useState } from 'react';
import { Link } from 'react-router';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { PackageOpen } from 'lucide-react';
import api from '../../services/api';
import { useAuth } from '../../context/AuthContext';
import { CARDS_KEY } from '../../hooks/useCards';
import { PaginatedList } from '../../types';
import { CardSet } from '../../types/cards';
import { MetaTags } from '../../hooks/useMetaTags';
import LoadError from '../../components/LoadError';
import Meter from '../../components/cards/Meter';
import PageStepper from '../../components/PageStepper';
import SignInPrompt from '../../components/SignInPrompt';
import Skeleton from '../../components/Skeleton';
import StatusTabs from '../../components/StatusTabs';

type Order = 'Progress' | 'Remaining' | 'Size';

const ORDERS: { value: Order; label: string }[] = [
    { value: 'Progress', label: 'Most complete' },
    { value: 'Remaining', label: 'Fewest missing' },
    { value: 'Size', label: 'Largest' },
];

const percent = (set: CardSet) => {
    if (set.owned === set.total) return '100%';
    const value = (set.owned / set.total) * 100;
    return `${value > 0 && value < 1 ? '<1' : Math.floor(value)}%`;
};

const Sets = () => {
    const { user, token } = useAuth();
    const [orderBy, setOrderBy] = useState<Order>('Progress');
    const [page, setPage] = useState(1);
    const sets = useQuery({
        queryKey: [...CARDS_KEY, 'sets', user?.id, orderBy, page],
        enabled: !!user,
        placeholderData: keepPreviousData,
        queryFn: async ({ signal }) => (await api.get<PaginatedList<CardSet>>('/cards/sets', { params: { orderBy, page, pageSize: 30 }, signal })).data,
    });

    if (!user) return token ? <Skeleton className="h-64 w-full" /> : <SignInPrompt title="Every tag is a set">Log in to see how far you are with each one.</SignInPrompt>;

    return (
        <>
            <MetaTags title="Card sets" description="Every tag of the gallery is a set of cards." />
            <div className="page-header">
                <div>
                    <h1 className="page-title">Sets</h1>
                    <p className="page-lede">Every tag is a set. Own one card of each of its images to complete it. A theme pack only holds images of one set.</p>
                </div>
                <StatusTabs label="Sort sets" value={orderBy} onChange={(value) => { setOrderBy(value); setPage(1); }} options={ORDERS} />
            </div>
            {sets.isError ? <LoadError what="The sets" onRetry={() => void sets.refetch()} /> : (
                <ul className={`grid gap-3 md:grid-cols-2 xl:grid-cols-3 ${sets.isPlaceholderData ? 'opacity-60 transition-opacity' : ''}`}>
                    {sets.isPending && Array.from({ length: 9 }, (_, i) => <li key={i}><Skeleton className="h-28 rounded-[1.1rem]" /></li>)}
                    {sets.data?.items.map((set) => (
                        <li key={set.tag.id} className="rounded-[1.1rem] bg-card p-4 shadow-card dark:ring-1 dark:ring-white/6">
                            <div className="flex items-baseline justify-between gap-3">
                                <Link to={`/cards/collection?tag=${encodeURIComponent(set.tag.slug)}`} className="min-w-0 truncate font-black underline-offset-4 hover:underline">{set.tag.name}</Link>
                                <span className="shrink-0 text-sm font-bold text-muted-foreground tabular">{set.owned.toLocaleString()} / {set.total.toLocaleString()}</span>
                            </div>
                            <div className="mt-3"><Meter value={set.owned} max={set.total} label={`Progress of the set ${set.tag.name}`} /></div>
                            <div className="mt-2.5 flex items-center justify-between gap-3 text-sm">
                                <span className="text-muted-foreground">{set.owned === set.total ? 'Complete' : percent(set)}</span>
                                {set.canTheme && set.owned < set.total && (
                                    <Link to={`/cards?theme=${encodeURIComponent(set.tag.slug)}`} className="inline-flex items-center gap-1.5 font-bold text-brand-ink underline-offset-2 hover:underline">
                                        <PackageOpen size={14} aria-hidden="true" /> Theme pack
                                    </Link>
                                )}
                            </div>
                        </li>
                    ))}
                </ul>
            )}
            {sets.data?.items.length === 0 && <p className="sleeve px-5 py-12 text-center text-sm text-muted-foreground">There are no tagged images yet.</p>}
            <PageStepper page={page} totalPages={sets.data?.totalPages ?? 1} onChange={setPage} />
        </>
    );
};

export default Sets;
