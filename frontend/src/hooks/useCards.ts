import { useEffect, useState } from 'react';
import { QueryClient, useQuery } from '@tanstack/react-query';
import api from '../services/api';
import { useAuth } from '../context/AuthContext';
import { cardsEnabled } from '../utils/cards';
import { CardRules, CardSummary, FollowList, PackStatus } from '../types/cards';

export const PACKS_KEY = ['packs'];
export const CARDS_KEY = ['cards'];
export const TRADES_KEY = ['trades'];
export const FOLLOWS_KEY = ['follows'];

export const refreshCards = (queryClient: QueryClient) => Promise.all([
    queryClient.invalidateQueries({ queryKey: PACKS_KEY }),
    queryClient.invalidateQueries({ queryKey: CARDS_KEY }),
    queryClient.invalidateQueries({ queryKey: TRADES_KEY }),
]);

export const useCardRules = () => useQuery({
    queryKey: ['card-rules'],
    enabled: cardsEnabled(),
    staleTime: Infinity,
    queryFn: async ({ signal }) => (await api.get<CardRules>('/packs/rules', { signal, skipGlobalErrorHandler: true })).data,
});

export interface TimedPackStatus extends PackStatus {
    clockOffset: number;
}

const withClock = (status: PackStatus): TimedPackStatus => ({ ...status, clockOffset: Date.parse(status.serverTime) - Date.now() });

export const setPackStatus = (queryClient: QueryClient, userId: number | undefined, status: PackStatus) =>
    queryClient.setQueryData<TimedPackStatus>([...PACKS_KEY, userId], withClock(status));

export const usePackStatus = () => {
    const { user } = useAuth();
    return useQuery({
        queryKey: [...PACKS_KEY, user?.id],
        enabled: !!user && cardsEnabled(),
        staleTime: 60_000,
        queryFn: async ({ signal }) => withClock((await api.get<PackStatus>('/packs', { signal, skipGlobalErrorHandler: true })).data),
    });
};

export const useCardSummary = () => {
    const { user } = useAuth();
    return useQuery({
        queryKey: [...CARDS_KEY, 'summary', user?.id],
        enabled: !!user && cardsEnabled(),
        staleTime: 30_000,
        queryFn: async ({ signal }) => (await api.get<CardSummary>('/cards/summary', { signal })).data,
    });
};

export const useFollows = () => {
    const { user } = useAuth();
    return useQuery({
        queryKey: [...FOLLOWS_KEY, user?.id],
        enabled: !!user,
        staleTime: 60_000,
        queryFn: async ({ signal }) => (await api.get<FollowList>('/users/me/follows', { signal, skipGlobalErrorHandler: true })).data,
    });
};

export const useCountdown = (status: TimedPackStatus | undefined, onDone: () => void) => {
    const target = status?.nextPackAt ? Date.parse(status.nextPackAt) - status.clockOffset : null;
    const [now, setNow] = useState(() => Date.now());
    const left = target === null ? null : Math.max(0, target - now);
    const running = left !== null && left > 0;

    useEffect(() => {
        if (target === null) return;
        const tick = window.setInterval(() => setNow(Date.now()), 1000);
        return () => window.clearInterval(tick);
    }, [target]);

    useEffect(() => {
        if (target === null || running) return;
        const done = window.setTimeout(onDone, 800);
        return () => window.clearTimeout(done);
    }, [target, running, onDone]);

    return left;
};
