import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Link } from 'react-router';
import { Archive, Clock, Copy, Download, Grid3X3, Move, RotateCcw, SlidersHorizontal } from 'lucide-react';
import type { ImageDto } from '../types';
import { imgPreview } from '../utils/cfImage';
import { copyText } from '../utils/clipboard';
import { center, clamp, fits, frame, limitZoom, packSizes, presets, sizeKey, type Framing, type Size } from '../utils/screen';
import { saveWallpaper, type Output } from '../utils/wallpaper';

interface Props {
    image: ImageDto;
    target: Size;
    initial: Framing;
    apply: (target: Size) => void;
    targetPanel: ReactNode;
}

function LockClock() {
    const [now, setNow] = useState(() => new Date());
    useEffect(() => {
        const timer = window.setInterval(() => setNow(new Date()), 10000);
        return () => window.clearInterval(timer);
    }, []);
    return <div className="ws-clock" aria-hidden="true">
        <span>{now.toLocaleDateString(undefined, { weekday: 'long', month: 'short', day: 'numeric' })}</span>
        {now.toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit', hour12: false })}
    </div>;
}

function Slider({ label, value, onChange, min = 0, max = 100, disabled }: {
    label: string; value: number; onChange: (number: number) => void; min?: number; max?: number; disabled?: boolean;
}) {
    return <label className="ws-slider"><span>{label}<b>{value}%</b></span>
        <input aria-label={label} type="range" min={min} max={max} disabled={disabled || min === max} value={value} onChange={e => onChange(e.target.valueAsNumber)} />
    </label>;
}

export default function WallpaperEditor({ image, target, initial, apply, targetPanel }: Props) {
    const [settings, set] = useState(initial);
    const [grid, setGrid] = useState(false);
    const [clock, setClock] = useState(false);
    const [error, setError] = useState('');
    const [notice, setNotice] = useState('');
    const [failed, setFailed] = useState(false);
    const [progress, setProgress] = useState('');
    const job = useRef<AbortController | null>(null);
    useEffect(() => () => job.current?.abort(), []);
    const start = useRef<{ id: number; left: number; top: number; x: number; y: number } | null>(null);
    const crop = frame(image, target, settings);
    const supported = fits(image, target);
    const sizes = packSizes(image, target);
    const ratio = target.width / target.height;
    const alternative = presets.filter(p => fits(image, p)).toSorted((a, b) => frame(image, b).kept - frame(image, a).kept)[0];
    const adjust = (patch: Partial<Framing>) => set(prev => ({ ...prev, ...patch }));
    const share = async () => {
        const url = new URL('/studio', location.origin);
        url.searchParams.set('image', String(image.id));
        url.searchParams.set('screen', sizeKey(target));
        for (const [k, v] of Object.entries({ ...settings, zoom: crop.zoom })) url.searchParams.set(k, String(v));
        setNotice(await copyText(url.href) ? 'Link copied with your crop and dim level.' : 'Clipboard unavailable.');
    };
    const download = async (output: Output) => {
        if (job.current || !supported) return;
        const controller = new AbortController();
        job.current = controller;
        setError(''); setNotice('');
        try {
            await saveWallpaper(image, target, { ...settings, zoom: crop.zoom }, output, setProgress, controller.signal);
            setNotice('Download started.');
        } catch (e) {
            if (!controller.signal.aborted) setError(e instanceof Error ? e.message : 'Export failed.');
        } finally {
            job.current = null; setProgress('');
        }
    };
    return <div className="ws-split ws-edit">
        <div className="ws-preview">
            <div className="ws-stage">
                <div className="ws-frame" style={{ aspectRatio: String(ratio), width: `min(100%, ${ratio * 56}svh)` }}
                    onPointerDown={e => {
                        if (!e.isPrimary || e.button !== 0) return;
                        e.currentTarget.setPointerCapture(e.pointerId);
                        start.current = { id: e.pointerId, left: e.clientX, top: e.clientY, x: settings.x, y: settings.y };
                    }}
                    onLostPointerCapture={() => { start.current = null; }}
                    onPointerMove={e => {
                        const s = start.current;
                        if (!s || s.id !== e.pointerId) return;
                        const box = e.currentTarget.getBoundingClientRect();
                        const moveX = (image.width / crop.width - 1) * box.width;
                        const moveY = (image.height / crop.height - 1) * box.height;
                        adjust({ x: moveX > 0.01 ? Math.round(clamp(s.x - 100 * (e.clientX - s.left) / moveX)) : s.x,
                            y: moveY > 0.01 ? Math.round(clamp(s.y - 100 * (e.clientY - s.top) / moveY)) : s.y });
                    }}>
                    <img src={imgPreview(image.url)} draggable={false} alt={`Wallpaper preview #${image.id}`} onError={() => setFailed(true)} onLoad={() => setFailed(false)}
                        style={{ width: `${image.width / crop.width * 100}%`, height: `${image.height / crop.height * 100}%`, left: `${-crop.left / crop.width * 100}%`, top: `${-crop.top / crop.height * 100}%` }} />
                    <div className="ws-shade" style={{ opacity: settings.dim / 100 }} />
                    {clock && <LockClock />}
                    {grid && <div className="ws-thirds" />}
                </div>
            </div>
            {failed && <p role="alert">The preview could not be loaded. Check the selected CDN.</p>}
            <div className="ws-row"><small><Move /> Drag the image · {Math.round(crop.kept * 100)}% kept</small>
                <div className="ws-tools">
                    <button aria-pressed={clock} onClick={() => setClock(!clock)}><Clock /> Clock</button>
                    <button aria-pressed={grid} onClick={() => setGrid(!grid)}><Grid3X3 /> Grid</button>
                </div>
            </div>
            <small>Clock and grid are previews only. Neither appears in your download.</small>
            <Link className="ws-link" to={`/images/${image.id}`}>Original #{image.id} · {image.width} × {image.height}{image.artists.length ? ` · ${image.artists.map(a => a.name).join(', ')}` : ''}</Link>
        </div>
        <aside>
            {targetPanel}
            <section className="ws-panel">
                <div className="ws-row"><h2><SlidersHorizontal /> Framing</h2><button className="ws-link" onClick={() => set(center)}><RotateCcw /> Reset</button></div>
                <Slider label="Horizontal" value={settings.x} disabled={image.width - crop.width < 0.001} onChange={x => adjust({ x })} />
                <Slider label="Vertical" value={settings.y} disabled={image.height - crop.height < 0.001} onChange={y => adjust({ y })} />
                <Slider label="Zoom" min={100} max={limitZoom(image, target)} value={crop.zoom} onChange={zoom => adjust({ zoom })} />
                <Slider label="Dim" max={70} value={settings.dim} onChange={dim => adjust({ dim })} />
            </section>
            <section className="ws-panel">
                <div className="ws-row"><h2><Download /> Export</h2><button className="ws-link" onClick={share}><Copy /> Copy edit link</button></div>
                {!supported ? <><p role="alert">Original too small. Choose a smaller screen to avoid upscaling.</p>
                    {alternative && <button onClick={() => apply(alternative)}>Try {alternative.name} · {sizeKey(alternative)}</button>}</> :
                    <>
                        <div className="ws-tools"><button className="ws-primary" disabled={!!progress} onClick={() => download('jpg')}>Save JPEG</button>
                            <button disabled={!!progress} onClick={() => download('png')}>Save PNG</button></div>
                        <button disabled={!!progress} onClick={() => download('zip')}><Archive /> Wallpaper pack · {sizes.length} JPEG{sizes.length === 1 ? '' : 's'}</button>
                        <details><summary>What’s in the ZIP?</summary><small>All fitting presets and the current size, plus credits.json. Position and dim are shared; zoom is capped for each resolution. Other shapes show different crops.</small>
                            <div className="ws-pack">{sizes.map(size => <button key={sizeKey(size)} onClick={() => apply(size)}>{sizeKey(size)}</button>)}</div>
                        </details>
                    </>}
                {progress && <button onClick={() => job.current?.abort()}>Cancel</button>}
                <small role="status">{progress || notice || 'Rendered on this device. No uploads.'}</small>
                {error && <p role="alert">{error}</p>}
            </section>
        </aside>
    </div>;
}
