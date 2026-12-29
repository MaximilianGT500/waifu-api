import { Link, useParams } from 'react-router';
import { useQuery } from '@tanstack/react-query';
import { Check, ChevronLeft } from 'lucide-react';
import api, { httpStatus } from '../services/api';
import { CollectorProfile as Profile } from '../types/cards';
import { isId } from '../utils/ids';
import { cardsEnabled } from '../utils/cards';
import { MetaTags } from '../hooks/useMetaTags';
import Avatar from '../components/Avatar';
import LoadError from '../components/LoadError';
import Skeleton from '../components/Skeleton';
import TradingCard from '../components/cards/TradingCard';
import NotFound from './NotFound';

const CollectorProfile = () => {
    const { id } = useParams<{ id: string }>();
    if (!isId(id) || !cardsEnabled()) return <NotFound />;
    return <ProfileView id={id} />;
};

const ProfileView = ({ id }: { id: string }) => {
    const profile = useQuery({
        queryKey: ['collector', id],
        staleTime: 30_000,
        queryFn: async ({ signal }) => (await api.get<Profile>(`/profiles/${id}`, { signal, skipGlobalErrorHandler: true })).data,
    });
    if (httpStatus(profile.error) === 404) return <NotFound />;
    if (profile.isError) return <div className="page"><LoadError what="The profile" onRetry={() => void profile.refetch()} /></div>;
    const data = profile.data;
    const stats = data ? [
        ['Images', data.stats.distinct], ['Cards', data.stats.cards], ['Legendary cards', data.stats.legendaries], ['Packs opened', data.stats.packsOpened],
        ['Trades', data.stats.trades], ['Arena votes', data.stats.arenaVotes], ['Uploads', data.stats.uploads],
    ] as const : [];

    return (
        <div className="page">
            <MetaTags title={data ? data.user.name : 'Collector'} description={data ? `The card collection of ${data.user.name}.` : undefined} />
            <Link to="/cards/collectors" className="btn btn-ghost btn-sm -ml-3 mb-5"><ChevronLeft size={15} aria-hidden="true" /> All collectors</Link>
            <div className="flex items-center gap-4">
                {data ? <Avatar url={data.user.avatarUrl} className="size-16" /> : <Skeleton className="size-16 rounded-full" />}
                {data ? <h1 className="page-title min-w-0 truncate">{data.user.name}</h1> : <Skeleton className="h-10 w-56" />}
            </div>
            <dl className="mt-8 grid grid-cols-2 gap-x-8 gap-y-5 sm:grid-cols-4 xl:grid-cols-7">
                {data ? stats.map(([label, value]) => (
                    <div key={label} className="flex flex-col-reverse border-t-2 border-dashed border-border pt-3">
                        <dt className="text-sm font-bold text-muted-foreground">{label}</dt>
                        <dd className="text-2xl font-black tabular">{value.toLocaleString()}</dd>
                    </div>
                )) : Array.from({ length: 7 }, (_, i) => <Skeleton key={i} className="h-16" />)}
            </dl>
            {data && (
                <section aria-labelledby="showcase" className="mt-12">
                    <h2 id="showcase" className="section-title mb-4 text-xl font-black">Showcase</h2>
                    {data.showcase.length === 0 ? (
                        <p className="sleeve px-5 py-12 text-center text-sm text-muted-foreground">No cards on display yet.</p>
                    ) : (
                        <ul className="sleeve grid grid-cols-2 gap-3 p-3 sm:grid-cols-3 sm:gap-4 sm:p-4 lg:w-[46rem]">
                            {data.showcase.map((card) => (
                                <li key={card.id}><Link to={`/images/${card.image.id}`} aria-label={`Open image #${card.image.id}`} className="block rounded-[1.125rem] outline-offset-4"><TradingCard card={card} /></Link></li>
                            ))}
                        </ul>
                    )}
                </section>
            )}
            {data && data.achievements.length > 0 && (
                <section aria-labelledby="done" className="mt-12">
                    <h2 id="done" className="section-title mb-4 text-xl font-black">Achievements</h2>
                    <ul className="flex flex-wrap gap-2">
                        {data.achievements.map((item) => (
                            <li key={item.key} title={item.description} className="sticker py-1.5 text-sm"><Check size={14} strokeWidth={3} aria-hidden="true" className="text-success" /> {item.name}</li>
                        ))}
                    </ul>
                </section>
            )}
        </div>
    );
};

export default CollectorProfile;
