import { useQuery, useQueryClient } from '@tanstack/react-query';
import api from '../services/api';
import { useAuth } from '../context/AuthContext';
import { cardsEnabled } from '../utils/cards';
import { ProfileSettings } from '../types/cards';

export const useProfileSettings = () => {
    const { user } = useAuth();
    const queryClient = useQueryClient();
    const key = ['profile-settings', user?.id];
    const query = useQuery({
        queryKey: key,
        enabled: !!user && cardsEnabled(),
        staleTime: 30_000,
        queryFn: async ({ signal }) => (await api.get<ProfileSettings>('/users/me/profile', { signal, skipGlobalErrorHandler: true })).data,
    });
    return { data: query.data, isError: query.isError, set: (value: ProfileSettings) => queryClient.setQueryData(key, value) };
};
