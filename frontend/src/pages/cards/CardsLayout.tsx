import { Suspense, useEffect, useRef } from 'react';
import { NavLink, Outlet, useLocation } from 'react-router';
import { Gem } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { usePackStatus } from '../../hooks/useCards';
import { cardsEnabled } from '../../utils/cards';
import PageLoader from '../../components/PageLoader';
import NotFound from '../NotFound';

const TABS = [
    { to: '/cards', label: 'Packs', end: true },
    { to: '/cards/collection', label: 'Collection' },
    { to: '/cards/sets', label: 'Sets' },
    { to: '/cards/trades', label: 'Trades' },
    { to: '/cards/arena', label: 'Arena' },
    { to: '/cards/collectors', label: 'Collectors' },
];

const CardsLayout = () => {
    const { user } = useAuth();
    const { data: status } = usePackStatus();
    const { pathname } = useLocation();
    const navRef = useRef<HTMLElement>(null);

    useEffect(() => {
        const nav = navRef.current;
        const active = nav?.querySelector<HTMLElement>('[aria-current="page"]');
        if (nav && active) nav.scrollLeft = active.offsetLeft - (nav.clientWidth - active.offsetWidth) / 2;
    }, [pathname]);

    if (!cardsEnabled()) return <NotFound />;
    return (
        <div className="page">
            <div className="mb-8 flex flex-wrap items-center justify-between gap-x-6 gap-y-3">
                <nav ref={navRef} aria-label="Trading cards" className="relative flex max-w-full gap-1 overflow-x-auto rounded-full bg-sleeve p-1 shadow-[inset_0_1px_2px_rgb(9_9_11/0.1)]">
                    {TABS.map(({ to, label, end }) => (
                        <NavLink
                            key={to}
                            to={to}
                            end={end}
                            className="shrink-0 rounded-full px-4 py-1.5 text-sm font-bold text-muted-foreground transition-colors hover:text-foreground aria-[current=page]:bg-card aria-[current=page]:text-foreground aria-[current=page]:shadow-card"
                        >
                            {label}
                        </NavLink>
                    ))}
                </nav>
                {user && status && (
                    <p className="sticker tabular" title="Shards come from recycled cards and pay for crafted ones">
                        <Gem size={14} aria-hidden="true" className="text-brand-ink" /> {status.shards.toLocaleString()} {status.shards === 1 ? 'shard' : 'shards'}
                    </p>
                )}
            </div>
            <Suspense fallback={<PageLoader />}>
                <Outlet />
            </Suspense>
        </div>
    );
};

export default CardsLayout;
