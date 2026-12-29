import { useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { Bell, BellRing } from 'lucide-react';
import api from '../services/api';
import { useNotification } from '../context/NotificationContext';
import { useAuthGuard } from '../hooks/useRequireAuth';
import { FOLLOWS_KEY, useFollows } from '../hooks/useCards';

const FollowButton = ({ kind, id, name }: { kind: 'tags' | 'artists'; id: number; name: string }) => {
    const queryClient = useQueryClient();
    const checkAuth = useAuthGuard();
    const { showNotification } = useNotification();
    const follows = useFollows();
    const [busy, setBusy] = useState(false);
    const following = !!follows.data?.[kind].some((entry) => entry.id === id);

    const toggle = async () => {
        if (!checkAuth(`Log in to follow ${name}.`)) return;
        setBusy(true);
        try {
            if (following) await api.delete(`/users/me/follows/${kind}/${id}`);
            else await api.put(`/users/me/follows/${kind}/${id}`);
            await queryClient.invalidateQueries({ queryKey: FOLLOWS_KEY });
            void queryClient.invalidateQueries({ queryKey: ['following'] });
            showNotification('success', following ? `You no longer follow ${name}` : `New images show up under “For you” from now on`);
        } catch {
            return;
        } finally {
            setBusy(false);
        }
    };

    return (
        <button type="button" onClick={toggle} disabled={busy} aria-pressed={following} aria-label={`${following ? 'Unfollow' : 'Follow'} ${name}`} className={`btn btn-sm ${following ? 'bg-brand-soft text-brand-ink' : 'btn-secondary'}`}>
            {following ? <BellRing size={15} aria-hidden="true" /> : <Bell size={15} aria-hidden="true" />}
            {following ? 'Following' : 'Follow'}
        </button>
    );
};

export default FollowButton;
