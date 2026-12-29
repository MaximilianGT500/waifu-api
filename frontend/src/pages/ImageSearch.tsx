import { ChangeEvent, DragEvent, useEffect, useEffectEvent, useRef, useState } from 'react';
import { Link } from 'react-router';
import { ImageUp, Loader2, Upload as UploadIcon } from 'lucide-react';
import api from '../services/api';
import { ImageSearchResult } from '../types/cards';
import { NsfwMode } from '../types';
import { count } from '../utils/cardFormat';
import { imgCard, imgCardSrcSet } from '../utils/cfImage';
import { firstImageFile } from '../utils/imageFile';
import { imageAltText } from '../utils/share';
import { shrinkForSearch } from '../utils/shrinkImage';
import { safeColor } from '../utils/color';
import { useNsfwConsent } from '../hooks/useNsfwConsent';
import { MetaTags } from '../hooks/useMetaTags';

const LABELS: Record<ImageSearchResult['items'][number]['match'], string> = { Same: 'Same image', Close: 'Very close', Similar: 'Similar' };

const ImageSearch = () => {
    const { hasConsent } = useNsfwConsent(false);
    const inputRef = useRef<HTMLInputElement>(null);
    const request = useRef<AbortController | null>(null);
    const [preview, setPreview] = useState<string | null>(null);
    const [busy, setBusy] = useState(false);
    const [dragging, setDragging] = useState(false);
    const [result, setResult] = useState<ImageSearchResult | null>(null);
    const [error, setError] = useState('');

    useEffect(() => () => { if (preview) URL.revokeObjectURL(preview); }, [preview]);
    useEffect(() => () => request.current?.abort(), []);

    const search = async (file: File | null) => {
        if (!file) return;
        if (!file.type.startsWith('image/')) {
            setError('Please choose an image file.');
            return;
        }
        request.current?.abort();
        const controller = new AbortController();
        request.current = controller;
        setPreview(URL.createObjectURL(file));
        setResult(null);
        setError('');
        setBusy(true);
        try {
            const form = new FormData();
            form.append('file', await shrinkForSearch(file), 'search');
            const { data } = await api.post<ImageSearchResult>('/images/search', form, {
                params: { limit: 24, isNsfw: hasConsent() ? NsfwMode.All : NsfwMode.False },
                signal: controller.signal,
                skipGlobalErrorHandler: true,
            });
            setResult(data);
        } catch (e) {
            if (!controller.signal.aborted) setError(e instanceof Error ? e.message : 'The search did not work.');
        } finally {
            if (request.current === controller) setBusy(false);
        }
    };

    const onPaste = useEffectEvent((event: ClipboardEvent) => {
        const file = firstImageFile(event.clipboardData?.files);
        if (!file) return;
        event.preventDefault();
        void search(file);
    });
    useEffect(() => {
        const listener = (event: ClipboardEvent) => onPaste(event);
        window.addEventListener('paste', listener);
        return () => window.removeEventListener('paste', listener);
    }, []);

    const onDrop = (event: DragEvent) => {
        event.preventDefault();
        setDragging(false);
        void search(firstImageFile(event.dataTransfer.files));
    };

    const same = result?.items.some((item) => item.match === 'Same');

    return (
        <div className="page">
            <MetaTags title="Search by image" description="Find an image in the gallery with a picture of it." />
            <div className="page-header">
                <div>
                    <h1 className="page-title">Search by image</h1>
                    <p className="page-lede">Have a picture but not its source? See whether it is in the gallery, also when yours is smaller, recompressed or in another format.</p>
                </div>
            </div>

            <div className="grid items-start gap-8 lg:grid-cols-[20rem_minmax(0,1fr)] lg:gap-12">
                <div
                    onDragOver={(e) => { e.preventDefault(); setDragging(true); }}
                    onDragLeave={() => setDragging(false)}
                    onDrop={onDrop}
                    className={`rounded-[1.25rem] border-2 border-dashed p-5 text-center transition-colors ${dragging ? 'border-brand bg-brand-soft' : 'border-input/40 bg-sleeve'}`}
                >
                    {preview
                        ? <img src={preview} alt="What you are searching for" className="mx-auto max-h-72 rounded-xl object-contain shadow-card" />
                        : <span className="mx-auto grid size-14 place-items-center rounded-full bg-card text-muted-foreground shadow-card" aria-hidden="true"><ImageUp size={24} /></span>}
                    <button type="button" onClick={() => inputRef.current?.click()} disabled={busy} className="btn btn-primary mt-5">
                        {busy ? <Loader2 size={16} className="animate-spin" aria-hidden="true" /> : <ImageUp size={16} aria-hidden="true" />} {busy ? 'Searching…' : preview ? 'Choose another picture' : 'Choose a picture'}
                    </button>
                    <input ref={inputRef} type="file" accept="image/jpeg,image/png,image/gif,image/webp" className="sr-only" tabIndex={-1} aria-label="Picture to search for" onChange={(e: ChangeEvent<HTMLInputElement>) => { void search(firstImageFile(e.target.files)); e.target.value = ''; }} />
                    <p className="mt-3 text-sm text-muted-foreground">You can also drop it here or paste it. The picture is only compared, never stored.</p>
                </div>

                <section aria-label="Results" aria-live="polite" aria-busy={busy}>
                    {error && <p className="field-error" role="alert">{error}</p>}
                    {result && (
                        <>
                            <h2 className="text-xl font-black">
                                {same ? 'Found it' : result.items.length > 0 ? 'Not the same, but close' : 'Not in the gallery'}
                            </h2>
                            <p className="mt-1 text-sm text-muted-foreground">
                                {result.items.length > 0 ? `${count(result.items.length, 'match', 'matches')}, best first.` : 'No image looks like yours.'}
                                {result.hiddenNsfwMatches > 0 && ` ${count(result.hiddenNsfwMatches, 'NSFW match is', 'NSFW matches are')} hidden.`}
                            </p>
                            {result.items.length === 0 && <Link to="/upload" className="btn btn-secondary mt-5"><UploadIcon size={16} aria-hidden="true" /> Upload it</Link>}
                            <ul className="mt-5 grid grid-cols-2 gap-4 sm:grid-cols-3 xl:grid-cols-5">
                                {result.items.map((item) => (
                                    <li key={item.image.id}>
                                        <Link to={`/images/${item.image.id}`} data-nsfw={item.image.isNsfw ? '' : undefined} className="block rounded-[1rem] bg-card p-1 shadow-card transition-shadow hover:shadow-lift dark:ring-1 dark:ring-white/6">
                                            <span className="block aspect-[5/7] overflow-hidden rounded-[0.75rem]" style={{ backgroundColor: safeColor(item.image.dominantColor) ?? undefined }}>
                                                <img src={imgCard(item.image.url)} srcSet={imgCardSrcSet(item.image.url, item.image.width)} sizes="(min-width: 1280px) 12rem, 45vw" alt={imageAltText(item.image)} width={item.image.width} height={item.image.height} loading="lazy" decoding="async" className="size-full object-cover object-[50%_28%]" />
                                            </span>
                                            <span className="block px-1.5 pb-1 pt-1.5 text-xs">
                                                <span className={`block font-black ${item.match === 'Same' ? 'text-success' : ''}`}>{LABELS[item.match]}</span>
                                                <span className="flex justify-between text-muted-foreground tabular"><span>#{item.image.id}</span><span>{Math.round(item.similarity * 100)}%</span></span>
                                            </span>
                                        </Link>
                                    </li>
                                ))}
                            </ul>
                        </>
                    )}
                </section>
            </div>
        </div>
    );
};

export default ImageSearch;
