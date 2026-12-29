import { Link } from 'react-router';
import { ArrowRight } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { usePackStatus } from '../hooks/useCards';
import { cardsEnabled } from '../utils/cards';
import { count } from '../utils/cardFormat';
import Pack from './cards/Pack';

const PacksBanner = () => {
    const { user, token } = useAuth();
    const { data: status } = usePackStatus();
    if (!cardsEnabled() || (!user && token) || (user && (!status || status.available === 0))) return null;
    return (
        <section aria-labelledby="packs-banner" className="sleeve mt-14 flex flex-wrap items-center gap-x-8 gap-y-5 overflow-hidden px-6 py-6 sm:flex-nowrap sm:px-9">
            <div className="w-24 shrink-0 -rotate-6 sm:w-28"><Pack label="Free" /></div>
            <div className="min-w-0 flex-1">
                <h2 id="packs-banner" className="section-title text-2xl font-black">
                    {user && status ? `${count(status.available, 'card pack is', 'card packs are')} waiting for you` : 'The gallery is now a trading card game'}
                </h2>
                <p className="mt-1.5 max-w-xl text-muted-foreground">
                    {user ? 'Five cards each, made from images of the gallery. The last one is always Rare or better.' : 'Open free packs, fill sets, trade with others and let images duel in the arena.'}
                </p>
            </div>
            <Link to="/cards" className="btn btn-accent shrink-0">{user ? 'Open packs' : 'Get your first packs'} <ArrowRight size={16} aria-hidden="true" /></Link>
        </section>
    );
};

export default PacksBanner;
