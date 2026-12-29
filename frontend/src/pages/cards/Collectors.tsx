import { useState } from 'react';
import { Link } from 'react-router';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import api from '../../services/api';
import { useAuth } from '../../context/AuthContext';
import { useProfileSettings } from '../../hooks/useProfileSettings';
import { PaginatedList } from '../../types';
import { CollectorEntry } from '../../types/cards';
import { MetaTags } from '../../hooks/useMetaTags';
import Avatar from '../../components/Avatar';
import LoadError from '../../components/LoadError';
import PageStepper from '../../components/PageStepper';
import Skeleton from '../../components/Skeleton';
import StatusTabs from '../../components/StatusTabs';

type Order = 'Distinct' | 'Legendaries';

const Collectors = () => {
    const { user } = useAuth();
    const profile = useProfileSettings();
    const [orderBy, setOrderBy] = useState<Order>('Distinct');
    const [page, setPage] = useState(1);
    const board = useQuery({
        queryKey: ['collectors', orderBy, page],
        staleTime: 30_000,
        placeholderData: keepPreviousData,
        queryFn: async ({ signal }) => (await api.get<PaginatedList<CollectorEntry>>('/profiles', { params: { orderBy, page, pageSize: 20 }, signal })).data,
    });

    return (
        <>
            <MetaTags title="Collectors" description="The largest card collections." />
            <div className="page-header">
                <div>
                    <h1 className="page-title">Collectors</h1>
                    <p className="page-lede">
                        Only collectors with a public profile are listed.{' '}
                        {user && profile.data && !profile.data.isPublic && <Link to="/account#profile" className="font-bold text-brand-ink underline-offset-2 hover:underline">Turn yours on</Link>}
                        {user && profile.data?.isPublic && <Link to={`/collectors/${user.id}`} className="font-bold text-brand-ink underline-offset-2 hover:underline">Open your profile</Link>}
                    </p>
                </div>
                <StatusTabs label="Rank by" value={orderBy} onChange={(value) => { setOrderBy(value); setPage(1); }} options={[{ value: 'Distinct', label: 'Images' }, { value: 'Legendaries', label: 'Legendary cards' }]} />
            </div>
            {board.isError ? <LoadError what="The list" onRetry={() => void board.refetch()} /> : board.data?.totalCount === 0 ? (
                <p className="sleeve px-5 py-12 text-center text-sm text-muted-foreground">Nobody has a public profile yet.</p>
            ) : (
                <ol className={`divide-y-2 divide-dashed divide-border ${board.isPlaceholderData ? 'opacity-60 transition-opacity' : ''}`}>
                    {board.isPending && Array.from({ length: 8 }, (_, i) => <li key={i} className="py-3"><Skeleton className="h-9 w-full" /></li>)}
                    {board.data?.items.map((entry) => (
                        <li key={entry.user.id} className="flex items-center gap-3 py-3 sm:gap-4">
                            <span className={`w-10 text-center text-lg font-black tabular ${entry.rank <= 3 ? 'text-brand-ink' : 'text-muted-foreground'}`}>{entry.rank}</span>
                            <Avatar url={entry.user.avatarUrl} />
                            <Link to={`/collectors/${entry.user.id}`} className="min-w-0 flex-1 truncate font-bold underline-offset-4 hover:underline">
                                {entry.user.name}{entry.user.id === user?.id && <span className="ml-2 font-medium text-muted-foreground">you</span>}
                            </Link>
                            <span className="shrink-0 text-right text-sm tabular">
                                <strong>{(orderBy === 'Distinct' ? entry.distinct : entry.legendaries).toLocaleString()}</strong>{' '}
                                <span className="text-muted-foreground">{orderBy === 'Distinct' ? 'images' : 'Legendary'}</span>
                            </span>
                        </li>
                    ))}
                </ol>
            )}
            <PageStepper page={page} totalPages={board.data?.totalPages ?? 1} onChange={setPage} />
        </>
    );
};

export default Collectors;
