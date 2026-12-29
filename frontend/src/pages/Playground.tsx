import { ReactNode, useEffect, useEffectEvent, useId, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router';
import { useQuery } from '@tanstack/react-query';
import { Book, Check, Copy, KeyRound, Loader2, Minus, Plus, RotateCcw, Send, Sparkles } from 'lucide-react';
import api from '../services/api';
import { AnimatedMode, Artist, ImageDto, ImageOrderBy, NsfwMode, Orientation, PaginatedList, Tag } from '../types';
import { MetaTags } from '../hooks/useMetaTags';
import { useNsfwConsent } from '../hooks/useNsfwConsent';
import { useHotkeys, modKeyLabel } from '../hooks/useHotkeys';
import SearchableSelect, { Option } from '../components/SearchableSelect';
import ExternalLink from '../components/ExternalLink';
import NsfwWarning from '../components/NsfwWarning';
import ThumbGrid from '../components/ThumbGrid';
import CodeTabs from '../components/CodeTabs';
import DirectImagePreview from '../components/DirectImagePreview';
import { CDN_OPTIONS } from '../utils/cdn';
import { getEnv } from '../utils/env';
import { copyText } from '../utils/clipboard';
import { safeExternalUrl } from '../utils/safeUrl';
import { readLocal, writeLocal } from '../utils/storage';
import { COLOR_SWATCHES, colorName } from '../utils/imageFilters';
import { apiUrl, directImageUrl, DirectSize, imageSnippet, ImageSnippet, IMAGE_SNIPPETS, snippet, SNIPPET_LANGUAGES, SnippetLanguage } from '../utils/apiSnippets';
import { DIMENSION_PATTERN, JsonToken, requestParams, tokenizeJson } from '../utils/playground';
import { isBot } from '../utils/bot';

type Answer = 'json' | 'image';
type ChipState = 'off' | 'include' | 'exclude';

interface PlaygroundResponse {
    status: number;
    statusText: string;
    ms: number;
    bytes: number;
    text: string;
    json: unknown;
    remaining: string | null;
    limit: string | null;
    requestId: string | null;
    url: string;
}

const DEFAULTS = 'pageSize=5';
const SIZES: { id: DirectSize; label: string }[] = [
    { id: 'Original', label: 'Original' },
    { id: 'Preview', label: 'Medium' },
    { id: 'Card', label: 'Small' },
];
const NAMED_CDNS = CDN_OPTIONS.filter((option) => option.name);
const RESIZING = getEnv('VITE_IMG_TRANSFORM_ENABLED') === 'true';
const PREVIEW_LIMIT = 12;
const JSON_LINE_LIMIT = 80;

const LANGUAGE_KEY = 'api-snippet-language';

const readLanguage = (): SnippetLanguage => {
    const saved = readLocal(LANGUAGE_KEY);
    return SNIPPET_LANGUAGES.some((l) => l.id === saved) ? (saved as SnippetLanguage) : 'curl';
};

const PRESETS: { label: string; search: string }[] = [
    { label: 'One random portrait', search: 'orientation=Portrait&isAnimated=False&orderBy=Random&pageSize=1' },
    { label: 'Ten newest', search: 'orderBy=UploadedAt&pageSize=10' },
    { label: 'Phone wallpapers', search: 'screen=1080x1920&maxCrop=25&isAnimated=False&pageSize=6' },
    { label: 'Most popular, wide', search: 'orientation=Landscape&width=%3E%3D1920&orderBy=Favorites&pageSize=5' },
];

const TOKEN_CLASS: Record<JsonToken['kind'], string> = {
    key: 'text-foreground',
    string: 'text-info',
    number: 'text-brand-ink',
    literal: 'text-warning',
    plain: 'text-muted-foreground',
};

const CopyButton = ({ text, label }: { text: string; label: string }) => {
    const [copied, setCopied] = useState(false);
    return (
        <button
            type="button"
            onClick={async () => {
                if (!(await copyText(text))) return;
                setCopied(true);
                window.setTimeout(() => setCopied(false), 1600);
            }}
            className="btn btn-ghost btn-sm shrink-0"
            aria-label={copied ? `${label} copied` : `Copy ${label}`}
        >
            {copied ? <Check size={14} className="text-success" aria-hidden="true" /> : <Copy size={14} aria-hidden="true" />}
            <span aria-hidden="true">{copied ? 'Copied' : 'Copy'}</span>
        </button>
    );
};

interface SegmentedProps<T extends string> {
    label: string;
    value: T;
    options: { id: T; label: string }[];
    onChange: (value: T) => void;
}

const Segmented = <T extends string>({ label, value, options, onChange }: SegmentedProps<T>) => {
    const name = useId();
    return (
        <fieldset>
            <legend className="field-label">{label}</legend>
            <div className="flex gap-1 rounded-[1rem] bg-card p-1 shadow-card dark:ring-1 dark:ring-white/6">
                {options.map((option) => (
                    <label
                        key={option.id}
                        className="min-w-0 flex-auto cursor-pointer truncate rounded-[0.75rem] px-2 py-1.5 text-center text-xs font-bold sm:text-[0.8125rem] text-muted-foreground transition-colors hover:text-foreground has-checked:bg-vivid has-checked:text-vivid-foreground has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-ring"
                    >
                        <input type="radio" name={name} value={option.id} checked={value === option.id} onChange={() => onChange(option.id)} className="sr-only" />
                        {option.label}
                    </label>
                ))}
            </div>
        </fieldset>
    );
};

const ChipToggle = ({ label, state, onClick }: { label: string; state: ChipState; onClick: () => void }) => {
    const tone = state === 'include'
        ? 'bg-brand-soft text-brand-ink ring-1 ring-brand/35'
        : state === 'exclude'
            ? 'bg-destructive/10 text-destructive line-through decoration-destructive/60 ring-1 ring-destructive/30'
            : 'bg-card text-card-foreground shadow-card hover:bg-secondary dark:ring-1 dark:ring-white/8';
    const stateLabel = state === 'include' ? 'included' : state === 'exclude' ? 'excluded' : 'not used';
    return (
        <button
            type="button"
            onClick={onClick}
            aria-label={`${label}, ${stateLabel}`}
            className={`inline-flex max-w-full items-center gap-1 rounded-full px-2.5 py-1 text-xs font-bold transition-colors ${tone}`}
        >
            {state === 'include' && <Plus size={12} className="shrink-0" aria-hidden="true" />}
            {state === 'exclude' && <Minus size={12} className="shrink-0" aria-hidden="true" />}
            <span className="truncate">{label}</span>
        </button>
    );
};

const Section = ({ title, hint, children }: { title: string; hint?: string; children: ReactNode }) => (
    <section className="space-y-3 border-t-2 border-dashed border-border pt-5 first:border-t-0 first:pt-0 md:border-card">
        <div>
            <h2 className="text-sm font-black">{title}</h2>
            {hint && <p className="text-xs text-muted-foreground">{hint}</p>}
        </div>
        {children}
    </section>
);

const JsonView = ({ text }: { text: string }) => {
    const [expanded, setExpanded] = useState(false);
    const lines = text.split('\n');
    const clipped = !expanded && lines.length > JSON_LINE_LIMIT;
    const shown = clipped ? lines.slice(0, JSON_LINE_LIMIT).join('\n') : text;
    const tokens = useMemo(() => tokenizeJson(shown), [shown]);
    return (
        <div>
            <pre className="whitespace-pre-wrap break-all px-4 py-4 font-mono text-[0.8125rem] leading-6 sm:px-5" aria-label="Response body">
                <code>
                    {tokens.map((token, i) => <span key={i} className={TOKEN_CLASS[token.kind]}>{token.text}</span>)}
                </code>
            </pre>
            {clipped && (
                <div className="border-t border-dashed border-border px-4 py-3 sm:px-5">
                    <button type="button" onClick={() => setExpanded(true)} className="btn btn-ghost btn-sm">
                        Show all {lines.length} lines
                    </button>
                </div>
            )}
        </div>
    );
};

const positive = (value: unknown) => (typeof value === 'number' && Number.isFinite(value) && value > 0 ? value : 0);

const previewImages = (json: unknown): ImageDto[] => {
    const items = (json as { items?: unknown })?.items;
    if (!Array.isArray(items)) return [];
    const out: ImageDto[] = [];
    for (const raw of items.slice(0, PREVIEW_LIMIT)) {
        const item = (raw ?? {}) as Record<string, unknown>;
        const url = safeExternalUrl(typeof item.url === 'string' ? item.url : undefined);
        if (!url || typeof item.id !== 'number' || !Number.isSafeInteger(item.id) || item.id <= 0) continue;
        const artists = Array.isArray(item.artists)
            ? item.artists.filter((a): a is { name: string } => typeof (a as { name?: unknown })?.name === 'string')
            : [];
        out.push({
            id: item.id,
            url,
            width: positive(item.width),
            height: positive(item.height),
            dominantColor: typeof item.dominantColor === 'string' ? item.dominantColor : null,
            isNsfw: item.isNsfw === true,
            artists,
        } as unknown as ImageDto);
    }
    return out;
};

const splitUrl = (url: string) => {
    try {
        const parsed = new URL(url);
        return { origin: parsed.origin, path: parsed.pathname };
    } catch {
        return { origin: '', path: url.split('?')[0] };
    }
};

const runRequest = async (target: string): Promise<PlaygroundResponse> => {
    const started = performance.now();
    const res = await fetch(target, { headers: { Accept: 'application/json' }, credentials: 'omit', signal: AbortSignal.timeout(20_000) });
    const text = await res.text();
    const ms = Math.round(performance.now() - started);
    let json: unknown = null;
    let pretty = text;
    try {
        json = JSON.parse(text);
        pretty = JSON.stringify(json, null, 2);
    } catch {
        json = null;
    }
    return {
        status: res.status,
        statusText: res.statusText || STATUS_TEXT[res.status] || '',
        ms,
        bytes: new TextEncoder().encode(text).length,
        text: pretty,
        json,
        remaining: res.headers.get('X-RateLimit-Remaining'),
        limit: res.headers.get('X-RateLimit-Limit'),
        requestId: res.headers.get('X-Request-Id'),
        url: target,
    };
};

const STATUS_TEXT: Record<number, string> = {
    200: 'OK',
    304: 'Not Modified',
    400: 'Bad Request',
    401: 'Unauthorized',
    403: 'Forbidden',
    404: 'Not Found',
    429: 'Too Many Requests',
    500: 'Internal Server Error',
    502: 'Bad Gateway',
    503: 'Service Unavailable',
};

const formatBytes = (bytes: number) => (bytes < 1024 ? `${bytes} B` : `${(bytes / 1024).toFixed(1)} KB`);

const statusTone = (status: number) => (status >= 200 && status < 300 ? 'bg-success/12 text-success' : status >= 400 ? 'bg-destructive/12 text-destructive' : 'bg-warning/12 text-warning');

const Playground = () => {
    const [searchParams, setSearchParams] = useSearchParams();
    const [language, setLanguageState] = useState<SnippetLanguage>(readLanguage);
    const [imageLanguage, setImageLanguage] = useState<ImageSnippet>('html');
    const [withKey, setWithKey] = useState(false);
    const [response, setResponse] = useState<PlaygroundResponse | null>(null);
    const [failure, setFailure] = useState<string | null>(null);
    const [sending, setSending] = useState(false);
    const [extraTags, setExtraTags] = useState<Option[]>([]);
    const { showWarning, setShowWarning, grantConsent, hasConsent } = useNsfwConsent(false);
    const docsUrl = getEnv('VITE_DOCS_URL');

    const search = searchParams.toString() ? searchParams : new URLSearchParams(DEFAULTS);
    const params = requestParams(search);
    const answer: Answer = search.get('answer') === 'image' ? 'image' : 'json';
    const direct = answer === 'image';
    const size = SIZES.find((option) => option.id === search.get('size'))?.id ?? 'Original';
    const cdn = NAMED_CDNS.find((option) => option.name === search.get('cdn'))?.name ?? '';
    const url = direct ? directImageUrl(params, size, cdn) : apiUrl('/images', new URLSearchParams(params));
    const shownParams = [...new URL(url, window.location.origin).searchParams];
    const code = direct ? imageSnippet(imageLanguage, url) : snippet(language, url, withKey);
    const codeLabel = (direct ? IMAGE_SNIPPETS.find((l) => l.id === imageLanguage) : SNIPPET_LANGUAGES.find((l) => l.id === language))?.label ?? 'Code';

    const setLanguage = (next: SnippetLanguage) => {
        setLanguageState(next);
        writeLocal(LANGUAGE_KEY, next);
    };
    const stale = !!response && response.url !== url;

    const tags = useQuery({
        queryKey: ['playground-tags'],
        queryFn: async () => (await api.get<PaginatedList<Tag>>('/tags', { params: { pageSize: 18 }, skipGlobalErrorHandler: true })).data.items,
        staleTime: 5 * 60_000,
    });
    const artists = useQuery({
        queryKey: ['playground-artists'],
        queryFn: async () => (await api.get<PaginatedList<Artist>>('/artists', { params: { pageSize: 10 }, skipGlobalErrorHandler: true })).data.items,
        staleTime: 5 * 60_000,
    });

    const update = (mutate: (next: URLSearchParams) => void) => {
        const next = new URLSearchParams(search);
        mutate(next);
        next.delete('page');
        setSearchParams(next, { replace: true });
    };

    const setSingle = (key: string, value: string | null) => update((next) => {
        if (value) next.set(key, value);
        else next.delete(key);
    });

    const chipState = (kind: 'Tags' | 'Artists', value: string): ChipState => {
        if (search.getAll(`included${kind}`).includes(value)) return 'include';
        if (search.getAll(`excluded${kind}`).includes(value)) return 'exclude';
        return 'off';
    };

    const cycleChip = (kind: 'Tags' | 'Artists', value: string) => update((next) => {
        const state = chipState(kind, value);
        const include = next.getAll(`included${kind}`).filter((v) => v !== value);
        const exclude = next.getAll(`excluded${kind}`).filter((v) => v !== value);
        if (state === 'off') include.push(value);
        if (state === 'include') exclude.push(value);
        next.delete(`included${kind}`);
        next.delete(`excluded${kind}`);
        include.forEach((v) => next.append(`included${kind}`, v));
        exclude.forEach((v) => next.append(`excluded${kind}`, v));
    });

    const send = async (target = url) => {
        setSending(true);
        setFailure(null);
        try {
            setResponse(await runRequest(target));
        } catch {
            setFailure('The API could not be reached. Check your connection and send the request again.');
        } finally {
            setSending(false);
        }
    };

    const sendOnce = useEffectEvent(() => {
        if (!response && !sending) void send();
    });
    useEffect(() => {
        if (!direct) sendOnce();
    }, [direct]);

    useHotkeys({
        'mod+Enter': () => {
            if (!sending && !direct) void send();
        },
    });

    const chooseRating = (value: NsfwMode) => {
        if (value !== NsfwMode.False && !hasConsent() && !isBot()) setShowWarning(true);
        setSingle('isNsfw', value === NsfwMode.False ? null : value);
    };

    const loadTags = async (query: string, page = 1) => {
        const { data } = await api.get<PaginatedList<Tag>>('/tags', { params: { name: query, pageSize: 20, page }, skipGlobalErrorHandler: true });
        return data.items.map((t) => ({ id: t.id, name: t.name, slug: t.slug }));
    };

    const knownTags = [...(tags.data ?? []).map((t) => ({ name: t.name, slug: t.slug })), ...extraTags.map((t) => ({ name: t.name, slug: String(t.slug ?? t.id) }))];
    const usedTagSlugs = [...search.getAll('includedTags'), ...search.getAll('excludedTags')];
    const tagChips = [
        ...knownTags.filter((t, i, all) => all.findIndex((o) => o.slug === t.slug) === i),
        ...usedTagSlugs.filter((slug) => !knownTags.some((t) => t.slug === slug)).map((slug) => ({ name: slug, slug })),
    ];
    const artistChips = [
        ...(artists.data ?? []).map((a) => ({ name: a.name, id: String(a.id) })),
        ...[...search.getAll('includedArtists'), ...search.getAll('excludedArtists')]
            .filter((id) => !(artists.data ?? []).some((a) => String(a.id) === id))
            .map((id) => ({ name: `Artist #${id}`, id })),
    ];

    const dimension = (key: 'width' | 'height' | 'byteSize') => {
        const value = search.get(key) ?? '';
        return { value, invalid: value.trim() !== '' && !DIMENSION_PATTERN.test(value.trim()) };
    };

    const cards = response ? previewImages(response.json) : [];
    const json = response?.json as { totalCount?: number; items?: unknown[] } | null;
    const parsedUrl = splitUrl(url);
    const color = search.get('color')?.toUpperCase() ?? '';
    const modLabel = modKeyLabel();

    return (
        <div className="page">
            <MetaTags title="API playground" description="Build a request to the image API, copy it as cURL, JavaScript or Python, and try it right away." />

            <div className="page-header">
                <div>
                    <h1 className="page-title">API playground</h1>
                    <p className="page-lede">Click filters to build a request, copy it as code, and send it to see the live answer.</p>
                </div>
                <div className="flex flex-wrap gap-2">
                    <button type="button" onClick={() => setSearchParams(new URLSearchParams(DEFAULTS), { replace: true })} className="btn btn-secondary">
                        <RotateCcw size={16} aria-hidden="true" /> Reset
                    </button>
                    <ExternalLink href={docsUrl} trusted className="btn btn-secondary">
                        <Book size={16} aria-hidden="true" /> API docs
                    </ExternalLink>
                </div>
            </div>

            <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,24rem)_minmax(0,1fr)] xl:gap-8">
                <form
                    aria-label="Request builder"
                    onSubmit={(e) => { e.preventDefault(); if (!direct) void send(); }}
                    className="sleeve space-y-5 p-4 sm:p-5 lg:sticky lg:top-6 lg:max-h-[calc(100dvh-3rem)] lg:overflow-y-auto lg:overscroll-contain"
                >
                    <Section title="Answer" hint={direct ? 'An address that shows a random matching image. Use it directly in a page or a tool.' : 'A list of matching images with all of their details.'}>
                        <Segmented
                            label="Format"
                            value={answer}
                            options={[{ id: 'json', label: 'JSON' }, { id: 'image', label: 'Image' }]}
                            onChange={(v) => setSingle('answer', v === 'json' ? null : v)}
                        />
                        {direct && RESIZING && (
                            <Segmented label="Image size" value={size} options={SIZES} onChange={(v) => setSingle('size', v === 'Original' ? null : v)} />
                        )}
                        {direct && NAMED_CDNS.length > 0 && (
                            <Segmented
                                label="Image server"
                                value={cdn}
                                options={[{ id: '', label: CDN_OPTIONS[0].label }, ...NAMED_CDNS.map((option) => ({ id: option.name ?? '', label: option.label }))]}
                                onChange={(v) => setSingle('cdn', v || null)}
                            />
                        )}
                    </Section>

                    <Section title="Start from an example">
                        <div className="flex flex-wrap gap-1.5">
                            {PRESETS.map((preset) => (
                                <button
                                    key={preset.label}
                                    type="button"
                                    onClick={() => setSearchParams(new URLSearchParams(direct ? `${preset.search}&answer=image` : preset.search), { replace: true })}
                                    className="inline-flex items-center gap-1 rounded-full bg-card px-2.5 py-1 text-xs font-bold shadow-card transition-colors hover:bg-secondary dark:ring-1 dark:ring-white/8"
                                >
                                    <Sparkles size={12} className="text-brand-ink" aria-hidden="true" /> {preset.label}
                                </button>
                            ))}
                        </div>
                    </Section>

                    <Section title="Content">
                        <Segmented
                            label="Rating"
                            value={(search.get('isNsfw') as NsfwMode) || NsfwMode.False}
                            options={[{ id: NsfwMode.False, label: 'Safe' }, { id: NsfwMode.True, label: 'NSFW' }, { id: NsfwMode.All, label: 'All' }]}
                            onChange={chooseRating}
                        />
                        <Segmented
                            label="Orientation"
                            value={(search.get('orientation') as Orientation) || Orientation.All}
                            options={[{ id: Orientation.All, label: 'Any' }, { id: Orientation.Portrait, label: 'Portrait' }, { id: Orientation.Landscape, label: 'Landscape' }, { id: Orientation.Square, label: 'Square' }]}
                            onChange={(v) => setSingle('orientation', v === Orientation.All ? null : v)}
                        />
                        <Segmented
                            label="Type"
                            value={(search.get('isAnimated') as AnimatedMode) || AnimatedMode.All}
                            options={[{ id: AnimatedMode.All, label: 'Any' }, { id: AnimatedMode.False, label: 'Still' }, { id: AnimatedMode.True, label: 'Animated' }]}
                            onChange={(v) => setSingle('isAnimated', v === AnimatedMode.All ? null : v)}
                        />
                    </Section>

                    <Section title="Tags" hint="Click once to include, twice to exclude, a third time to clear.">
                        <div className="flex flex-wrap gap-1.5">
                            {tags.isPending && <span className="text-xs text-muted-foreground">Loading tags…</span>}
                            {tagChips.map((tag) => (
                                <ChipToggle key={tag.slug} label={tag.name} state={chipState('Tags', tag.slug)} onClick={() => cycleChip('Tags', tag.slug)} />
                            ))}
                        </div>
                        <SearchableSelect
                            label="Find another tag"
                            placeholder="Search tags…"
                            loadOptions={loadTags}
                            selectedOptions={[]}
                            onSelect={(option) => {
                                const slug = String(option.slug ?? option.id);
                                setExtraTags((prev) => (prev.some((t) => t.slug === slug) ? prev : [...prev, option]));
                                if (chipState('Tags', slug) === 'off') cycleChip('Tags', slug);
                            }}
                            onRemove={() => undefined}
                            isMulti={false}
                            clearable={false}
                        />
                    </Section>

                    <Section title="Artists" hint="Same here: include, exclude, clear.">
                        <div className="flex flex-wrap gap-1.5">
                            {artists.isPending && <span className="text-xs text-muted-foreground">Loading artists…</span>}
                            {artistChips.map((artist) => (
                                <ChipToggle key={artist.id} label={artist.name} state={chipState('Artists', artist.id)} onClick={() => cycleChip('Artists', artist.id)} />
                            ))}
                        </div>
                    </Section>

                    <Section title="Color" hint="Images whose main color is close to the one you pick.">
                        <div className="flex flex-wrap gap-1.5">
                            {COLOR_SWATCHES.map((swatch) => {
                                const active = color === swatch.hex;
                                return (
                                    <button
                                        key={swatch.hex}
                                        type="button"
                                        onClick={() => setSingle('color', active ? null : swatch.hex)}
                                        aria-pressed={active}
                                        aria-label={swatch.name}
                                        title={swatch.name}
                                        className={`size-7 rounded-full ring-1 ring-foreground/15 transition-shadow ${active ? 'ring-2 ring-foreground ring-offset-2 ring-offset-card' : 'hover:ring-foreground/40'}`}
                                        style={{ backgroundColor: `#${swatch.hex}` }}
                                    />
                                );
                            })}
                        </div>
                        {color && <p className="text-xs text-muted-foreground">Main color: <span className="font-bold text-foreground">{colorName(color)}</span></p>}
                    </Section>

                    <Section title="Size" hint="Use a number, optionally with >, >=, <, <= or =.">
                        <div className="grid grid-cols-2 gap-2">
                            {(['width', 'height'] as const).map((key) => {
                                const field = dimension(key);
                                return (
                                    <div key={key}>
                                        <label htmlFor={`pg-${key}`} className="field-label capitalize">{key}</label>
                                        <input
                                            id={`pg-${key}`}
                                            value={field.value}
                                            onChange={(e) => setSingle(key, e.target.value)}
                                            placeholder={key === 'width' ? '>=1920' : '<=1080'}
                                            aria-invalid={field.invalid || undefined}
                                            inputMode="numeric"
                                            autoComplete="off"
                                            className="input"
                                        />
                                    </div>
                                );
                            })}
                        </div>
                        {(dimension('width').invalid || dimension('height').invalid) && (
                            <p className="field-error">Use a whole number, optionally after &gt;, &gt;=, &lt;, &lt;= or =. Invalid values are left out of the request.</p>
                        )}
                    </Section>

                    <Section title="Screen fit" hint="Cover a display without enlarging the source. Crop is the maximum percentage of image area lost.">
                        <div className="grid grid-cols-2 gap-2">
                            <label className="field-label">Screen (px)
                                <input className="input" placeholder="1920x1080" value={search.get('screen') ?? ''} onChange={e => setSingle('screen', e.target.value)} />
                            </label>
                            <label className="field-label">Max crop (%)
                                <input className="input" type="number" min={0} max={100} placeholder="35" disabled={!search.get('screen')} value={search.get('maxCrop') ?? ''} onChange={e => setSingle('maxCrop', e.target.value)} />
                            </label>
                        </div>
                        {['screen', 'maxCrop'].some(key => search.get(key) && !params.some(([k]) => k === key)) && (
                            <p className="field-error">Use WIDTHxHEIGHT (1–16384 each) and a whole percentage (0–100). Invalid filters are omitted.</p>
                        )}
                    </Section>

                    {!direct && <Section title="Results">
                        <Segmented
                            label="Order"
                            value={(search.get('orderBy') as ImageOrderBy) || ImageOrderBy.Random}
                            options={[{ id: ImageOrderBy.Random, label: 'Random' }, { id: ImageOrderBy.UploadedAt, label: 'Newest' }, { id: ImageOrderBy.Favorites, label: 'Popular' }, { id: ImageOrderBy.Trending, label: 'Trending' }, { id: ImageOrderBy.Rating, label: 'Arena' }]}
                            onChange={(v) => setSingle('orderBy', v === ImageOrderBy.Random ? null : v)}
                        />
                        <div className="grid grid-cols-2 gap-2">
                            <div>
                                <label htmlFor="pg-size" className="field-label">Page size</label>
                                <input id="pg-size" type="number" min={1} max={100} value={search.get('pageSize') ?? ''} onChange={(e) => setSingle('pageSize', e.target.value)} className="input tabular" />
                            </div>
                            <div>
                                <label htmlFor="pg-page" className="field-label">Page</label>
                                <input
                                    id="pg-page"
                                    type="number"
                                    min={1}
                                    value={search.get('page') ?? ''}
                                    placeholder="1"
                                    onChange={(e) => {
                                        const next = new URLSearchParams(search);
                                        if (e.target.value) next.set('page', e.target.value);
                                        else next.delete('page');
                                        setSearchParams(next, { replace: true });
                                    }}
                                    className="input tabular"
                                />
                            </div>
                        </div>
                    </Section>}
                </form>

                <div className="min-w-0 space-y-6">
                    <section aria-labelledby="pg-request" className="panel overflow-hidden">
                        <div className="flex flex-wrap items-center gap-3 border-b border-dashed border-border px-4 py-3 sm:px-5">
                            <h2 id="pg-request" className="sr-only">Request</h2>
                            <span className="rounded-full bg-success/12 px-2 py-0.5 font-mono text-[0.6875rem] font-bold text-success">GET</span>
                            <code className="min-w-0 flex-1 break-all font-mono text-[0.8125rem] leading-6">
                                <span className="text-muted-foreground">{parsedUrl.origin}</span>
                                <span className="text-foreground">{parsedUrl.path}</span>
                                {shownParams.map(([key, value], i) => (
                                    <span key={`${key}-${i}`}>
                                        <span className="text-muted-foreground">{i === 0 ? '?' : '&'}</span>
                                        <span className="text-foreground">{key}</span>
                                        <span className="text-muted-foreground">=</span>
                                        <span className="text-info">{value}</span>
                                    </span>
                                ))}
                            </code>
                            <CopyButton text={url} label="request URL" />
                        </div>

                        <div className="flex flex-wrap items-center justify-between gap-3 px-4 pt-3 sm:px-5">
                            {direct
                                ? <CodeTabs label="Code format" panelId="pg-code" value={imageLanguage} options={IMAGE_SNIPPETS} onChange={setImageLanguage} />
                                : <CodeTabs label="Code language" panelId="pg-code" value={language} options={SNIPPET_LANGUAGES} onChange={setLanguage} />}
                            <div className="flex items-center gap-1">
                                {!direct && language !== 'url' && (
                                    <button
                                        type="button"
                                        onClick={() => setWithKey(!withKey)}
                                        aria-pressed={withKey}
                                        className={`btn btn-sm ${withKey ? 'bg-brand-soft text-brand-ink' : 'btn-ghost'}`}
                                        title="Show where your API key goes. The playground itself sends requests without a key."
                                    >
                                        <KeyRound size={14} aria-hidden="true" /> API key header
                                    </button>
                                )}
                                <CopyButton text={code} label={code === url ? 'request URL' : `${codeLabel} code`} />
                            </div>
                        </div>
                        <pre id="pg-code" role="tabpanel" aria-label={`${codeLabel} code`} tabIndex={0} className="m-4 whitespace-pre-wrap break-all rounded-[var(--radius-control)] bg-sleeve px-4 py-3.5 font-mono text-[0.8125rem] leading-6 text-foreground sm:mx-5">
                            <code>{code}</code>
                        </pre>

                        {!direct && <div className="flex flex-wrap items-center gap-3 border-t border-dashed border-border px-4 py-3.5 sm:px-5">
                            <button type="button" onClick={() => void send()} disabled={sending} className="btn btn-accent">
                                {sending ? <Loader2 size={16} className="animate-spin" aria-hidden="true" /> : <Send size={16} aria-hidden="true" />}
                                Send request
                            </button>
                            <span className="text-xs text-muted-foreground">
                                <span className="hidden sm:inline"><kbd className="font-sans font-bold">{modLabel}</kbd> + <kbd className="font-sans font-bold">Enter</kbd> sends it too. </span>
                                Requests go out without your login.
                            </span>
                        </div>}
                    </section>

                    {direct ? <DirectImagePreview key={url} url={url} /> : <section aria-labelledby="pg-response" aria-busy={sending} className="panel overflow-hidden">
                        <div className="flex flex-wrap items-center gap-x-4 gap-y-2 border-b border-dashed border-border px-4 py-3 sm:px-5">
                            <h2 id="pg-response" className="font-black">Response</h2>
                            {response && (
                                <>
                                    <span className={`rounded-full px-2 py-0.5 font-mono text-xs font-bold ${statusTone(response.status)}`}>
                                        {response.status} {response.statusText}
                                    </span>
                                    <span className="font-mono text-xs text-muted-foreground tabular">{response.ms} ms</span>
                                    <span className="font-mono text-xs text-muted-foreground tabular">{formatBytes(response.bytes)}</span>
                                    {typeof json?.totalCount === 'number' && (
                                        <span className="font-mono text-xs text-muted-foreground tabular">{json.items?.length ?? 0} of {json.totalCount} images</span>
                                    )}
                                    {response.remaining !== null && (
                                        <span className="font-mono text-xs text-muted-foreground tabular" title="Requests left in the current rate limit window">
                                            {response.remaining}{response.limit ? ` / ${response.limit}` : ''} left
                                        </span>
                                    )}
                                    {response.json !== null && <span className="ml-auto"><CopyButton text={response.text} label="response JSON" /></span>}
                                </>
                            )}
                        </div>

                        <p className="sr-only" role="status">
                            {sending ? 'Sending request' : response ? `Response ${response.status}, ${response.ms} milliseconds` : ''}
                        </p>

                        {stale && !sending && (
                            <p className="flex items-center gap-2 border-b border-dashed border-border bg-warning/8 px-4 py-2.5 text-sm font-bold text-warning sm:px-5">
                                The request changed. Send it again to see the new answer.
                            </p>
                        )}

                        {failure ? (
                            <p className="px-5 py-8 text-sm font-bold text-destructive">{failure}</p>
                        ) : !response ? (
                            <div className="flex items-center gap-3 px-5 py-8 text-sm text-muted-foreground">
                                <Loader2 size={16} className="animate-spin" aria-hidden="true" /> Waiting for the first answer…
                            </div>
                        ) : (
                            <>
                                {cards.length > 0 && (
                                    <div className="border-b border-dashed border-border p-4 sm:p-5" role="group" aria-label="Returned images">
                                        <ThumbGrid items={cards} count={cards.length} />
                                    </div>
                                )}
                                {response.requestId && (
                                    <p className="px-4 pt-3 font-mono text-[0.6875rem] text-muted-foreground sm:px-5">Request ID {response.requestId}</p>
                                )}
                                <JsonView key={response.text.length + response.url} text={response.text} />
                            </>
                        )}
                    </section>}
                </div>
            </div>

            {showWarning && (
                <NsfwWarning
                    variant="modal"
                    onConsent={grantConsent}
                    onDecline={() => {
                        setShowWarning(false);
                        setSingle('isNsfw', null);
                    }}
                />
            )}
        </div>
    );
};

export default Playground;
