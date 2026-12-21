import ScreenFilter from './ScreenFilter';
import { useState, useId } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import SearchableSelect, { Option } from './SearchableSelect';
import api from '../services/api';
import { PaginatedList, Tag, Artist, User, NsfwMode, AnimatedMode, Orientation, Role, ImageOrderBy, ReviewStatusFilter } from '../types';
import { X } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useFilterLabels, rememberLabel } from '../hooks/useFilterLabels';
import { useDebouncedField } from '../hooks/useDebouncedField';
import { COLOR_SWATCHES, DEFAULT_COLOR_TOLERANCE, SINCE_OPTIONS, normalizeHex } from '../utils/imageFilters';

interface FilterSidebarProps {
    searchParams: URLSearchParams;
    setSearchParams: (params: URLSearchParams | ((prev: URLSearchParams) => URLSearchParams)) => void;
    showFilters: boolean;
    setShowFilters: (show: boolean) => void;
    sortOptions: Option[];
}

const FilterSidebar = ({ searchParams, setSearchParams, showFilters, setShowFilters, sortOptions }: FilterSidebarProps) => {
    const { user } = useAuth();
    const queryClient = useQueryClient();
    const isModeratorOrAdmin = user?.role === Role.Moderator || user?.role === Role.Admin;
    const isAdmin = user?.role === Role.Admin;

    const tagsPageSize = 30;
    const artistsPageSize = 30;
    const usersPageSize = 30;

    const idPrefix = useId();
    const [includedIdInput, setIncludedIdInput] = useState('');
    const [excludedIdInput, setExcludedIdInput] = useState('');

    const tagLabels = useFilterLabels('tag', [...searchParams.getAll('includedTags'), ...searchParams.getAll('excludedTags')]);
    const artistLabels = useFilterLabels('artist', [...searchParams.getAll('includedArtists'), ...searchParams.getAll('excludedArtists')]);
    const userLabels = useFilterLabels('user', isModeratorOrAdmin ? [searchParams.get('uploaderId') || ''] : [], isModeratorOrAdmin);

    const loadTags = async (query: string, page: number = 1) => {
        const { data } = await api.get<PaginatedList<Tag>>('/tags', { params: { name: query, pageSize: tagsPageSize, page } });
        return data.items.map(t => ({ id: t.id, name: t.name, slug: t.slug, description: t.description, reviewStatus: t.reviewStatus }));
    };

    const loadArtists = async (query: string, page: number = 1) => {
        const { data } = await api.get<PaginatedList<Artist>>('/artists', { params: { name: query, pageSize: artistsPageSize, page } });
        return data.items.map(a => ({ id: a.id, name: a.name, reviewStatus: a.reviewStatus }));
    };

    const loadUsers = async (query: string, page: number = 1) => {
        if (!isAdmin) {
            return /^\d+$/.test(query) ? [{ id: Number(query), name: `ID: ${query}` }] : [];
        }
        const params: Record<string, string | number> = { pageSize: usersPageSize, page };
        if (query) {
            if (/^\d+$/.test(query)) {
                params.includedIds = query;
            } else {
                params.name = query;
            }
        }
        const { data } = await api.get<PaginatedList<User>>('/users', { params });
        return data.items.map(u => ({ id: u.id, name: u.name }));
    };

    const updateFilter = (key: string, value: string | null) => {
        setSearchParams(prev => {
            if (value) prev.set(key, value);
            else prev.delete(key);
            return prev;
        });
    };

    const handleTagChange = (key: 'includedTags' | 'excludedTags', tag: Option, action: 'add' | 'remove') => {
        const value = tag.slug || tag.id.toString();

        if (action === 'add' && tag.slug) {
            rememberLabel(queryClient, 'tag', tag.slug, { id: tag.id, name: tag.name, slug: tag.slug, reviewStatus: tag.reviewStatus });
        }

        setSearchParams(prev => {
            const current = prev.getAll(key);
            prev.delete(key);
            if (action === 'add' && !current.includes(value)) {
                [...current, value].forEach(t => prev.append(key, t));
            } else if (action === 'remove') {
                current.filter(t => t !== value).forEach(t => prev.append(key, t));
            } else {
                current.forEach(t => prev.append(key, t));
            }
            return prev;
        });
    };

    const handleArtistChange = (key: 'includedArtists' | 'excludedArtists', artist: Option, action: 'add' | 'remove') => {
        const value = artist.id.toString();

        if (action === 'add') {
            rememberLabel(queryClient, 'artist', value, { id: artist.id, name: artist.name, reviewStatus: artist.reviewStatus });
        }

        setSearchParams(prev => {
            const current = prev.getAll(key);
            prev.delete(key);
            if (action === 'add' && !current.includes(value)) {
                [...current, value].forEach(t => prev.append(key, t));
            } else if (action === 'remove') {
                current.filter(t => t !== value).forEach(t => prev.append(key, t));
            } else {
                current.forEach(t => prev.append(key, t));
            }
            return prev;
        });
    };

    const handleIdChange = (key: 'includedIds' | 'excludedIds', id: string, action: 'add' | 'remove') => {
        setSearchParams(prev => {
            const current = prev.getAll(key);
            prev.delete(key);
            if (action === 'add' && !current.includes(id)) {
                [...current, id].forEach(t => prev.append(key, t));
            } else if (action === 'remove') {
                current.filter(t => t !== id).forEach(t => prev.append(key, t));
            } else {
                current.forEach(t => prev.append(key, t));
            }
            return prev;
        });
    };

    const handleIdKeyDown = (e: React.KeyboardEvent<HTMLInputElement>, key: 'includedIds' | 'excludedIds', input: string, setInput: (val: string) => void) => {
        if (e.key === 'Enter' && input.trim()) {
            e.preventDefault();
            if (!/^\d+$/.test(input.trim())) {
                return;
            }
            handleIdChange(key, input.trim(), 'add');
            setInput('');
        }
    };

    const handleIdInputChange = (e: React.ChangeEvent<HTMLInputElement>, setInput: (val: string) => void) => {
        const val = e.target.value;
        if (val === '' || /^\d+$/.test(val)) {
            setInput(val);
        }
    };

    const orderBy = searchParams.get('orderBy') || ImageOrderBy.UploadedAt;
    const isNsfw = searchParams.get('isNsfw') || NsfwMode.False;
    const orientation = searchParams.get('orientation') || Orientation.All;
    const isAnimated = searchParams.get('isAnimated') || AnimatedMode.All;
    const reviewStatus = searchParams.get('reviewStatus') || ReviewStatusFilter.Accepted;

    const includedTagSlugs = searchParams.getAll('includedTags');
    const excludedTagSlugs = searchParams.getAll('excludedTags');
    const includedArtistIds = searchParams.getAll('includedArtists');
    const excludedArtistIds = searchParams.getAll('excludedArtists');
    const includedIds = searchParams.getAll('includedIds');
    const excludedIds = searchParams.getAll('excludedIds');
    const uploaderId = searchParams.get('uploaderId') || '';
    const width = searchParams.get('width') || '';
    const height = searchParams.get('height') || '';
    const byteSize = searchParams.get('byteSize') || '';

    const getSelectedTags = (slugs: string[]): Option[] => {
        return slugs.map(slug => {
            const found = tagLabels.get(slug);
            return found ? { ...found, slug } : { id: slug, name: slug, slug: slug };
        });
    };

    const getSelectedArtists = (ids: string[]): Option[] => {
        return ids.map(id => artistLabels.get(id) || { id: id, name: `ID: ${id}` });
    };

    const getSelectedUploader = (id: string): Option[] => {
        if (!id) return [];
        return [userLabels.get(id) || { id: id, name: `ID: ${id}` }];
    };

    const color = normalizeHex(searchParams.get('color'));
    const tolerance = searchParams.get('colorTolerance') || String(DEFAULT_COLOR_TOLERANCE);
    const since = searchParams.get('since') || 'any';

    const setColor = (hex: string | null) => setSearchParams(prev => {
        if (hex) prev.set('color', hex);
        else {
            prev.delete('color');
            prev.delete('colorTolerance');
        }
        return prev;
    });

    const setSince = (value: string) => setSearchParams(prev => {
        prev.delete('uploadedAfter');
        if (value === 'any') prev.delete('since');
        else prev.set('since', value);
        return prev;
    });

    const customColorField = useDebouncedField(color ? `#${color.toLowerCase()}` : '', (v) => setColor(normalizeHex(v)), 300);
    const toleranceField = useDebouncedField(tolerance, (v) => updateFilter('colorTolerance', v && v !== String(DEFAULT_COLOR_TOLERANCE) ? v : null), 300);

    const widthField = useDebouncedField(width, (v) => updateFilter('width', v || null));
    const heightField = useDebouncedField(height, (v) => updateFilter('height', v || null));
    const byteSizeField = useDebouncedField(byteSize, (v) => updateFilter('byteSize', v || null));

    const ratingOptions = [
        { id: NsfwMode.False, name: 'Safe' },
        { id: NsfwMode.True, name: 'NSFW (18+)' },
        { id: NsfwMode.All, name: 'All Content' }
    ];

    const orientationOptions = [
        { id: Orientation.All, name: 'Any' },
        { id: Orientation.Landscape, name: 'Landscape' },
        { id: Orientation.Portrait, name: 'Portrait' },
        { id: Orientation.Square, name: 'Square' }
    ];

    const animationOptions = [
        { id: AnimatedMode.All, name: 'Any' },
        { id: AnimatedMode.False, name: 'Static Image' },
        { id: AnimatedMode.True, name: 'Animated (GIF)' }
    ];

    const sinceOptions = [
        { id: 'any', name: 'Any time' },
        ...SINCE_OPTIONS.map((o) => ({ id: o.id, name: o.label })),
    ];

    const reviewStatusOptions = [
        { id: ReviewStatusFilter.Accepted, name: 'Accepted' },
        { id: ReviewStatusFilter.Pending, name: 'Pending' },
        { id: ReviewStatusFilter.All, name: 'All' }
    ];

    const idChips = (key: 'includedIds' | 'excludedIds', ids: string[], tone: string) => ids.length > 0 && (
        <div className="mb-2 flex flex-wrap gap-1.5">
            {ids.map(id => (
                <span key={id} className={`inline-flex items-center gap-1 rounded-full py-0.5 pl-2.5 pr-1 text-xs font-bold tabular ${tone}`}>
                    #{id}
                    <button
                        type="button"
                        onClick={() => handleIdChange(key, id, 'remove')}
                        aria-label={`Remove ID ${id}`}
                        className="grid size-5 place-items-center rounded-full transition-colors hover:bg-foreground/10"
                    >
                        <X size={12} aria-hidden="true" />
                    </button>
                </span>
            ))}
        </div>
    );

    return (
        <aside
            aria-label="Filters"
            className={`
                fixed inset-0 z-60 flex flex-col bg-background transition-transform duration-300 ease-out
                md:sticky md:inset-auto md:top-16 md:z-30 md:h-[calc(100dvh-4rem)] md:shrink-0 md:translate-x-0 md:overflow-hidden md:bg-transparent md:transition-[width] lg:top-0 lg:h-dvh
                ${showFilters ? 'translate-x-0 md:w-[21.5rem]' : 'pointer-events-none translate-x-full md:pointer-events-auto md:w-0'}
            `}
            inert={!showFilters || undefined}
        >
            <div className="flex h-16 shrink-0 items-center justify-between border-b border-border px-5 md:hidden">
                <h2 className="text-lg font-bold">Filters</h2>
                <button
                    type="button"
                    onClick={() => setShowFilters(false)}
                    aria-label="Close filters"
                    className="grid size-10 place-items-center rounded-full text-muted-foreground hover:bg-secondary hover:text-foreground"
                >
                    <X size={20} aria-hidden="true" />
                </button>
            </div>

            <div className="w-full flex-1 space-y-7 overflow-y-auto overscroll-contain px-5 py-6 md:my-6 md:mr-6 md:w-80 md:flex-none md:max-h-[calc(100%-3rem)] md:rounded-[var(--radius-panel)] md:bg-sleeve md:shadow-[inset_0_1px_3px_rgb(9_9_11/0.12)] md:dark:shadow-[inset_0_2px_6px_rgb(0_0_0/0.45)]">
                <section className="space-y-4">
                    <SearchableSelect
                        label="Sort by"
                        options={sortOptions}
                        selectedOptions={sortOptions.filter(o => o.id === orderBy)}
                        onSelect={(o) => updateFilter('orderBy', o.id as string)}
                        onRemove={() => {}}
                        isMulti={false}
                        clearable={false}
                    />
                    <SearchableSelect
                        label="Content rating"
                        options={ratingOptions}
                        selectedOptions={ratingOptions.filter(o => o.id === isNsfw)}
                        onSelect={(o) => updateFilter('isNsfw', o.id as string)}
                        onRemove={() => { }}
                        isMulti={false}
                        clearable={false}
                    />
                </section>

                <section className="space-y-4 border-t-2 border-dashed border-border pt-6 md:border-card">
                    <SearchableSelect
                        label="Orientation"
                        options={orientationOptions}
                        selectedOptions={orientationOptions.filter(o => o.id === orientation)}
                        onSelect={(o) => updateFilter('orientation', o.id as string)}
                        onRemove={() => updateFilter('orientation', null)}
                        isMulti={false}
                    />
                    <SearchableSelect
                        label="Type"
                        options={animationOptions}
                        selectedOptions={animationOptions.filter(o => o.id === isAnimated)}
                        onSelect={(o) => updateFilter('isAnimated', o.id as string)}
                        onRemove={() => updateFilter('isAnimated', null)}
                        isMulti={false}
                    />
                    <ScreenFilter params={searchParams} update={setSearchParams} />
                    <fieldset>
                        <legend className="field-label">Dimensions in pixels</legend>
                        <div className="grid grid-cols-2 gap-2">
                            <input
                                type="text"
                                placeholder="Width, e.g. >1920"
                                aria-label="Width"
                                autoComplete="off"
                                {...widthField}
                                className="input"
                            />
                            <input
                                type="text"
                                placeholder="Height, e.g. <1080"
                                aria-label="Height"
                                autoComplete="off"
                                {...heightField}
                                className="input"
                            />
                        </div>
                    </fieldset>
                    <SearchableSelect
                        label="Uploaded"
                        options={sinceOptions}
                        selectedOptions={sinceOptions.filter(o => o.id === since)}
                        onSelect={(o) => setSince(o.id as string)}
                        onRemove={() => setSince('any')}
                        isMulti={false}
                        clearable={false}
                    />
                    <div>
                        <label htmlFor={`${idPrefix}-bytes`} className="field-label">File size in bytes</label>
                        <input
                            id={`${idPrefix}-bytes`}
                            type="text"
                            placeholder="e.g. <1000000"
                            autoComplete="off"
                            {...byteSizeField}
                            className="input"
                        />
                    </div>
                </section>

                <section className="border-t-2 border-dashed border-border pt-6 md:border-card">
                    <fieldset>
                        <legend className="field-label">Dominant color</legend>
                        <div className="grid grid-cols-7 gap-2">
                            {COLOR_SWATCHES.map((swatch) => (
                                <button
                                    key={swatch.hex}
                                    type="button"
                                    title={swatch.name}
                                    aria-label={swatch.name}
                                    aria-pressed={color === swatch.hex}
                                    onClick={() => setColor(color === swatch.hex ? null : swatch.hex)}
                                    style={{ backgroundColor: `#${swatch.hex}` }}
                                    className={`aspect-square rounded-full ring-offset-2 ring-offset-background transition-shadow md:ring-offset-sleeve ${color === swatch.hex ? 'ring-2 ring-foreground' : 'ring-1 ring-foreground/15 hover:ring-foreground/45'}`}
                                />
                            ))}
                        </div>
                        <div className="mt-3 flex items-center gap-2.5">
                            <input
                                id={`${idPrefix}-color`}
                                type="color"
                                {...customColorField}
                                value={customColorField.value || '#888888'}
                                className="size-9 shrink-0 cursor-pointer rounded-full border-0 bg-transparent p-0 [&::-moz-color-swatch]:rounded-full [&::-moz-color-swatch]:border-0 [&::-webkit-color-swatch]:rounded-full [&::-webkit-color-swatch]:border-0 [&::-webkit-color-swatch-wrapper]:p-0"
                            />
                            <label htmlFor={`${idPrefix}-color`} className="text-sm font-bold">
                                {color && !COLOR_SWATCHES.some((s) => s.hex === color) ? <span className="font-mono">#{color}</span> : 'Pick any color'}
                            </label>
                            {color && (
                                <button type="button" onClick={() => setColor(null)} className="btn btn-ghost btn-sm ml-auto">Clear</button>
                            )}
                        </div>
                        {color && (
                            <div className="mt-3">
                                <label htmlFor={`${idPrefix}-tolerance`} className="field-label flex items-center justify-between">
                                    Closeness <span className="font-mono text-xs text-muted-foreground">±{toleranceField.value}%</span>
                                </label>
                                <input
                                    id={`${idPrefix}-tolerance`}
                                    type="range"
                                    min={4}
                                    max={40}
                                    step={1}
                                    {...toleranceField}
                                    className="w-full accent-[var(--brand)]"
                                />
                            </div>
                        )}
                    </fieldset>
                </section>

                <section className="space-y-4 border-t-2 border-dashed border-border pt-6 md:border-card">
                    <SearchableSelect
                        label="Include tags"
                        placeholder="Search tags…"
                        loadOptions={loadTags}
                        selectedOptions={getSelectedTags(includedTagSlugs)}
                        onSelect={(o) => handleTagChange('includedTags', o, 'add')}
                        onRemove={(o) => handleTagChange('includedTags', o, 'remove')}
                        isMulti={true}
                    />
                    <SearchableSelect
                        label="Exclude tags"
                        placeholder="Search tags…"
                        loadOptions={loadTags}
                        selectedOptions={getSelectedTags(excludedTagSlugs)}
                        onSelect={(o) => handleTagChange('excludedTags', o, 'add')}
                        onRemove={(o) => handleTagChange('excludedTags', o, 'remove')}
                        isMulti={true}
                    />
                </section>

                <section className="space-y-4 border-t-2 border-dashed border-border pt-6 md:border-card">
                    <SearchableSelect
                        label="Include artists"
                        placeholder="Search artists…"
                        loadOptions={loadArtists}
                        selectedOptions={getSelectedArtists(includedArtistIds)}
                        onSelect={(o) => handleArtistChange('includedArtists', o, 'add')}
                        onRemove={(o) => handleArtistChange('includedArtists', o, 'remove')}
                        isMulti={true}
                    />
                    <SearchableSelect
                        label="Exclude artists"
                        placeholder="Search artists…"
                        loadOptions={loadArtists}
                        selectedOptions={getSelectedArtists(excludedArtistIds)}
                        onSelect={(o) => handleArtistChange('excludedArtists', o, 'add')}
                        onRemove={(o) => handleArtistChange('excludedArtists', o, 'remove')}
                        isMulti={true}
                    />
                </section>

                {isModeratorOrAdmin && (
                    <section className="space-y-4 border-t-2 border-dashed border-border pt-6 md:border-card">
                        <SearchableSelect
                            label="Review status"
                            options={reviewStatusOptions}
                            selectedOptions={reviewStatusOptions.filter(o => o.id === reviewStatus)}
                            onSelect={(o) => updateFilter('reviewStatus', o.id as string)}
                            onRemove={() => updateFilter('reviewStatus', null)}
                            isMulti={false}
                            clearable={false}
                        />
                        <SearchableSelect
                            label="Uploader"
                            placeholder={isAdmin ? 'Search users by name or ID…' : 'Type a user ID…'}
                            loadOptions={loadUsers}
                            selectedOptions={getSelectedUploader(uploaderId)}
                            onSelect={(o) => {
                                if (!String(o.name).startsWith('ID: ')) {
                                    rememberLabel(queryClient, 'user', o.id.toString(), { id: o.id, name: o.name });
                                }
                                updateFilter('uploaderId', o.id.toString());
                            }}
                            onRemove={() => updateFilter('uploaderId', null)}
                            isMulti={false}
                        />
                    </section>
                )}

                <section className="space-y-4 border-t-2 border-dashed border-border pt-6 md:border-card">
                    <div>
                        <label htmlFor={`${idPrefix}-included-ids`} className="field-label">Include image IDs</label>
                        {idChips('includedIds', includedIds, 'bg-brand-soft text-brand-ink')}
                        <input
                            id={`${idPrefix}-included-ids`}
                            type="text"
                            inputMode="numeric"
                            placeholder="Type an ID and press Enter"
                            value={includedIdInput}
                            onChange={e => handleIdInputChange(e, setIncludedIdInput)}
                            onKeyDown={e => handleIdKeyDown(e, 'includedIds', includedIdInput, setIncludedIdInput)}
                            className="input"
                        />
                    </div>
                    <div>
                        <label htmlFor={`${idPrefix}-excluded-ids`} className="field-label">Exclude image IDs</label>
                        {idChips('excludedIds', excludedIds, 'bg-destructive/10 text-destructive')}
                        <input
                            id={`${idPrefix}-excluded-ids`}
                            type="text"
                            inputMode="numeric"
                            placeholder="Type an ID and press Enter"
                            value={excludedIdInput}
                            onChange={e => handleIdInputChange(e, setExcludedIdInput)}
                            onKeyDown={e => handleIdKeyDown(e, 'excludedIds', excludedIdInput, setExcludedIdInput)}
                            className="input"
                        />
                    </div>
                </section>
            </div>

            <div className="shrink-0 border-t border-border bg-background p-4 pb-[max(1rem,env(safe-area-inset-bottom))] md:hidden">
                <button type="button" onClick={() => setShowFilters(false)} className="btn btn-primary btn-lg w-full">Done</button>
            </div>
        </aside>
    );
};

export default FilterSidebar;