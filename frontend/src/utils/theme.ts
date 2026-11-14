export type Theme = 'light' | 'dark' | 'midnight' | 'system';

export type ResolvedTheme = 'light' | 'dark' | 'midnight';

export const THEME_KEY = 'theme';

const DARK_QUERY = '(prefers-color-scheme: dark)';

export const parseTheme = (value: string | null): Theme =>
    value === 'light' || value === 'dark' || value === 'midnight' ? value : 'system';

export const systemPrefersDark = () => window.matchMedia(DARK_QUERY).matches;

export const watchSystemDark = (onChange: (dark: boolean) => void) => {
    const query = window.matchMedia(DARK_QUERY);
    const listener = () => onChange(query.matches);
    query.addEventListener('change', listener);
    return () => query.removeEventListener('change', listener);
};

export const resolveTheme = (theme: Theme, systemDark: boolean): ResolvedTheme =>
    theme === 'system' ? (systemDark ? 'dark' : 'light') : theme;

export const appliedTheme = (): ResolvedTheme => {
    const root = document.documentElement;
    if (!root.classList.contains('dark')) return 'light';
    return root.classList.contains('midnight') ? 'midnight' : 'dark';
};

export const themeLabel = (theme: ResolvedTheme) => (theme === 'midnight' ? 'Midnight' : theme === 'dark' ? 'Dark' : 'Light');
