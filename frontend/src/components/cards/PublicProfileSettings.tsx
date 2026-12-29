import { useState } from 'react';
import { Link } from 'react-router';
import { ExternalLink, X } from 'lucide-react';
import api from '../../services/api';
import { useNotification } from '../../context/NotificationContext';
import { useProfileSettings } from '../../hooks/useProfileSettings';
import { ProfileSettings } from '../../types/cards';
import TradingCard from './TradingCard';

const PublicProfileSettings = ({ userId }: { userId: number }) => {
    const { showNotification } = useNotification();
    const profile = useProfileSettings();
    const [busy, setBusy] = useState(false);
    const data = profile.data;

    const save = async (changes: { isPublic?: boolean; showcase?: number[] }, message: string) => {
        setBusy(true);
        try {
            const { data: saved } = await api.put<ProfileSettings>('/users/me/profile', changes);
            profile.set(saved);
            showNotification('success', message);
        } catch {
            return;
        } finally {
            setBusy(false);
        }
    };

    return (
        <section id="profile" aria-labelledby="profile-title" className="mt-14 scroll-mt-24">
            <div className="flex flex-wrap items-start justify-between gap-4">
                <div className="max-w-2xl">
                    <h2 id="profile-title" className="section-title text-xl font-black">Public profile</h2>
                    <p className="mt-1 text-sm text-muted-foreground">
                        {data?.isPublic
                            ? 'Everyone can see your name, your avatar, your card statistics and your showcase.'
                            : 'Off. Nobody sees who you are: offers appear without your name and you are not listed among the collectors.'}
                    </p>
                </div>
                <div className="flex flex-wrap gap-2">
                    {data?.isPublic && <Link to={`/collectors/${userId}`} className="btn btn-secondary btn-sm"><ExternalLink size={15} aria-hidden="true" /> View</Link>}
                    <button
                        type="button"
                        onClick={() => void save({ isPublic: !data?.isPublic }, data?.isPublic ? 'Your profile is private again' : 'Your profile is public now')}
                        disabled={busy || !data}
                        className={`btn btn-sm ${data?.isPublic ? 'btn-secondary' : 'btn-primary'}`}
                    >
                        {data?.isPublic ? 'Make private' : 'Make public'}
                    </button>
                </div>
            </div>
            {data && (
                <div className="mt-5">
                    <h3 className="text-sm font-bold">Showcase <span className="font-medium text-muted-foreground tabular">{data.showcase.length} of 9</span></h3>
                    {data.showcase.length === 0 ? (
                        <p className="mt-2 text-sm text-muted-foreground">Open a card in your <Link to="/cards/collection" className="font-bold text-brand-ink underline-offset-2 hover:underline">collection</Link> and choose “Add to showcase”.</p>
                    ) : (
                        <ul className="mt-3 grid grid-cols-3 gap-3 sm:grid-cols-5 xl:grid-cols-9">
                            {data.showcase.map((card) => (
                                <li key={card.id} className="relative">
                                    <TradingCard card={{ ...card, copies: 0, isOffered: false }} sizes="9rem" />
                                    <button
                                        type="button"
                                        onClick={() => void save({ showcase: data.showcase.filter((c) => c.id !== card.id).map((c) => c.id) }, 'Removed from your showcase')}
                                        disabled={busy}
                                        aria-label={`Remove the card of image #${card.image.id} from the showcase`}
                                        className="absolute right-2.5 top-2.5 grid size-7 place-items-center rounded-full bg-card text-foreground shadow-card hover:bg-secondary"
                                    >
                                        <X size={14} aria-hidden="true" />
                                    </button>
                                </li>
                            ))}
                        </ul>
                    )}
                </div>
            )}
        </section>
    );
};

export default PublicProfileSettings;
