import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router';
import { useQuery } from '@tanstack/react-query';
import { ArrowLeft, ArrowRight, Code2, Copy, Images, Monitor, Shuffle, Smartphone, Wallpaper } from 'lucide-react';
import api from '../services/api';
import { ImageDto, PaginatedList, ReviewStatus } from '../types';
import { MetaTags } from '../hooks/useMetaTags';
import { apiUrl } from '../utils/apiSnippets';
import { imgCard } from '../utils/cfImage';
import { copyText } from '../utils/clipboard';
import { isId } from '../utils/ids';
import { COLOR_SWATCHES } from '../utils/imageFilters';
import { currentDesign } from '../utils/design';
import { canRender, fits, frame, parseScreen, presets, readFraming, sizeKey, validCrop, type Size } from '../utils/screen';
import WallpaperEditor from '../components/WallpaperEditor';
import './studio.css';

const orders = { UploadedAt: 'Newest', Favorites: 'Popular', Trending: 'Trending', Random: 'Random' };
const safeStill = (item: ImageDto) => item.isNsfw === false && item.isAnimated === false && item.reviewStatus === ReviewStatus.Accepted;

function Dimensions({ size, apply }: { size: Size; apply: (size: Size) => void }) {
    const [w, setW] = useState(String(size.width));
    const [h, setH] = useState(String(size.height));
    const custom = parseScreen(`${w}x${h}`);
    const valid = custom && canRender(custom);
    return <form className="ws-dim" onSubmit={e => { e.preventDefault(); if (valid) apply(custom); }}>
        <label>Width<input required inputMode="numeric" maxLength={4} value={w} onChange={e => setW(e.target.value)} /></label>
        <span>×</span>
        <label>Height<input required inputMode="numeric" maxLength={4} value={h} onChange={e => setH(e.target.value)} /></label>
        <button disabled={!valid} type="submit">Apply</button>
        {!valid && <small role="alert">64–4096 px per side, up to 12 MP and a 4:1 ratio.</small>}
    </form>;
}

function Target({ size, apply }: { size: Size; apply: (size: Size) => void }) {
    return <section className="ws-panel">
        <h2>{size.width < size.height ? <Smartphone /> : <Monitor />} Target screen</h2>
        <select aria-label="Device preset" value={sizeKey(size)} onChange={e => apply(parseScreen(e.target.value)!)}>
            {!presets.some(p => sizeKey(p) === sizeKey(size)) && <option value={sizeKey(size)}>Custom · {size.width} × {size.height}</option>}
            {presets.map(p => <option key={p.name} value={sizeKey(p)}>{p.name} · {p.width} × {p.height}</option>)}
        </select>
        <Dimensions key={sizeKey(size)} size={size} apply={apply} />
    </section>;
}

// Use only public image lists, even for a signed-in moderator opening a shared link.
function useStills(params: URLSearchParams) {
    const query = params.toString();
    return useQuery({
        queryKey: ['studio', query], staleTime: 30_000, refetchOnWindowFocus: false, retry: false,
        queryFn: async ({ signal }) => (await api.get<PaginatedList<ImageDto>>('/images', {
            params: new URLSearchParams(query), skipAuth: true, signal, skipGlobalErrorHandler: true,
        })).data,
    });
}

const publicFilters = { isAnimated: 'False', isNsfw: 'False' };

function OpenImage({ id, size, params, apply, back }: {
    id: string; size: Size; params: URLSearchParams; apply: (size: Size) => void; back: string;
}) {
    const result = useStills(new URLSearchParams({ ...publicFilters, includedIds: id, pageSize: '1' }));
    const image = result.data?.items.find(i => String(i.id) === id && safeStill(i));
    return <>
        <Link className="ws-link" to={back}><ArrowLeft /> Find wallpapers</Link>
        {result.isLoading ? <p role="status">Opening image…</p> : result.isError ? <button onClick={() => void result.refetch()}>Could not load the image. Retry</button> : !image ?
            <p role="alert">Image unavailable. Only public, approved, safe stills can be opened here.</p> :
            <WallpaperEditor image={image} target={size} initial={readFraming(params)} apply={apply}
                targetPanel={<Target size={size} apply={apply} />} />}
    </>;
}

type Update = (patch: Record<string, string | null>) => void;
function Discover({ params, size, change, apply }: { params: URLSearchParams; size: Size; change: Update; apply: (size: Size) => void }) {
    const crop = params.get('maxCrop') || '35';
    const rawOrder = params.get('orderBy') || '';
    const order = Object.hasOwn(orders, rawOrder) ? rawOrder : 'UploadedAt';
    const color = COLOR_SWATCHES.find(s => s.hex === params.get('color'));
    const rawPage = params.get('page') || '';
    const page = order !== 'Random' && /^[1-9]\d{0,4}$/.test(rawPage) ? Number(rawPage) : 1;
    const query = new URLSearchParams({ ...publicFilters, screen: sizeKey(size), maxCrop: validCrop(crop) ? crop : '35', orderBy: order, page: String(page), pageSize: '12' });
    if (color) query.set('color', color.hex);
    const result = useStills(query);
    const [notice, setNotice] = useState('');
    const items = result.data?.items.filter(i => safeStill(i) && fits(i, size)) ?? [];
    const loss = query.get('maxCrop')!;
    const gallery = new URLSearchParams(query);
    gallery.delete('pageSize'); gallery.delete('page');
    const editLink = (id: number) => {
        const edit = new URLSearchParams(query);
        edit.set('image', String(id));
        return `/studio?${edit}`;
    };
    return <div className="ws-split">
        <aside>
            <Target size={size} apply={apply} />
            <section className="ws-panel">
                <h2>Find a match</h2>
                <label>Maximum crop
                    <select value={loss} onChange={e => change({ maxCrop: e.target.value })}>
                        {[...new Set(['0', '10', '20', '35', '50', '75', '100', loss])].map(v => <option key={v} value={v}>{v === '0' ? 'Exact ratio' : v === '100' ? 'Any crop' : `Up to ${v}%`}</option>)}
                    </select>
                </label>
                <small>Keep at least {100 - Number(loss)}% of the original area. No upscaling.</small>
                <label>Sort by<select value={order} onChange={e => change({ orderBy: e.target.value })}>
                    {Object.entries(orders).map(([key, name]) => <option key={key} value={key}>{name}</option>)}
                </select></label>
                <div className="ws-row"><strong>Color · {color?.name ?? 'Any'}</strong>{color && <button className="ws-link" onClick={() => change({ color: null })}>Clear</button>}</div>
                <div className="ws-colors">{COLOR_SWATCHES.map(s => <button key={s.hex} title={s.name} aria-label={s.name} aria-pressed={s === color}
                    style={{ backgroundColor: `#${s.hex}` }} onClick={() => change({ color: color === s ? null : s.hex })} />)}</div>
            </section>
            <div className="ws-row">
                <Link className="ws-link" to={`/gallery?${gallery}`}><Images /> Gallery</Link>
                {currentDesign() !== 'classic' && <Link className="ws-link" to={`/playground?${query}`}><Code2 /> Playground</Link>}
                <button className="ws-link" onClick={async () => setNotice(await copyText(apiUrl('/images', query)) ? 'API URL copied' : 'Clipboard unavailable')}><Copy /> API URL</button>
            </div>
            {notice && <small role="status">{notice}</small>}
        </aside>
        <section className="ws-results">
            <div className="ws-row"><h2>{result.data ? `${result.data.totalCount.toLocaleString()} matches` : 'Wallpapers'}</h2>
                <button disabled={result.isFetching} onClick={() => order === 'Random' ? void result.refetch() : change({ orderBy: 'Random' })}><Shuffle /> Shuffle</button>
            </div>
            {result.isLoading ? <p role="status">Finding images that fit…</p> : result.isError ? <div className="ws-panel" role="alert">Could not load matches.<button onClick={() => void result.refetch()}>Retry</button></div> : items.length === 0 ?
                <div className="ws-panel"><h2>No matches here</h2><p>Try a smaller screen, clear the color or allow a wider crop.</p>
                    <button onClick={() => change({ color: null, maxCrop: '100', screen: '720x1280' })}>Try HD phone · any crop</button></div> :
                <div className={`ws-grid ${size.width > size.height ? 'ws-wide' : ''}`}>
                    {items.map(item => <Link key={item.id} to={editLink(item.id)} className="ws-tile" aria-label={`Edit image ${item.id}`}>
                        <img src={imgCard(item.url)} loading="lazy" alt="" style={{ aspectRatio: `${size.width}/${size.height}` }} />
                        <span>{item.width} × {item.height}<b>{Math.round(frame(item, size).kept * 100)}% kept</b></span>
                    </Link>)}
                </div>}
            {order !== 'Random' && (page > 1 || result.data?.hasNextPage) && <div className="ws-row">
                <button disabled={page <= 1} onClick={() => change({ page: String(page - 1) })}><ArrowLeft /> Previous</button>
                <span>Page {page}</span>
                <button disabled={!result.data?.hasNextPage} onClick={() => change({ page: String(page + 1) })}>Next <ArrowRight /></button>
            </div>}
        </section>
    </div>;
}

export default function WallpaperStudio() {
    const [params, setParams] = useSearchParams();
    const requested = parseScreen(params.get('screen'));
    const size = requested && canRender(requested) ? requested : presets[0];
    const id = params.get('image') ?? undefined;
    const change: Update = patch => {
        const next = new URLSearchParams(params);
        next.delete('page');
        for (const [k, v] of Object.entries(patch)) { if (v === null) next.delete(k); else next.set(k, v); }
        setParams(next, { replace: true });
    };
    const apply = (target: Size) => change({ screen: sizeKey(target) });
    const back = new URLSearchParams(params);
    for (const key of ['image', 'x', 'y', 'zoom', 'dim']) back.delete(key);
    const page = params.get('page');
    useEffect(() => { window.scrollTo(0, 0); }, [id, page]);
    return <div className="ws">
        <MetaTags title="Wallpaper Studio" description="Find a wallpaper for your screen and crop it right in your browser." />
        <header><div className="ws-stamp"><Wallpaper /></div><div><h1>Wallpaper Studio</h1><p>Made for your screen · {size.width} × {size.height} px</p></div></header>
        {params.has('screen') && (!requested || !canRender(requested)) && <p role="alert">Unsupported screen. Showing the phone preset instead.</p>}
        {isId(id) ? <OpenImage key={id} id={id} size={size} params={params} apply={apply} back={`/studio?${back}`} /> :
            <Discover params={params} size={size} change={change} apply={apply} />}
    </div>;
}
