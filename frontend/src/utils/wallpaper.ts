import type { ImageDto } from '../types';
import { cdnUrl } from './cdn';
import { canRender, fits, frame, packSizes, sizeKey, type Framing, type Size } from './screen';
import { createZip, saveBlob, type ZipEntry } from './zip';

export type Output = 'jpg' | 'png' | 'zip';

async function render(original: HTMLImageElement, target: Size, settings: Framing, format: 'jpg' | 'png') {
    const source = { width: original.naturalWidth, height: original.naturalHeight };
    if (!canRender(target) || !fits(source, target)) throw new Error('This size would require upscaling. Choose a smaller screen.');
    const crop = frame(source, target, settings);
    const canvas = document.createElement('canvas');
    canvas.width = target.width;
    canvas.height = target.height;
    try {
        const ctx = canvas.getContext('2d', { alpha: false });
        if (!ctx) throw new Error('Canvas unavailable. Try a smaller resolution.');
        ctx.imageSmoothingQuality = 'high';
        ctx.fillStyle = '#11131b';
        ctx.fillRect(0, 0, target.width, target.height);
        ctx.drawImage(original, crop.left, crop.top, crop.width, crop.height, 0, 0, target.width, target.height);
        ctx.fillStyle = `rgba(0,0,0,${settings.dim / 100})`;
        ctx.fillRect(0, 0, target.width, target.height);
        const mime = format === 'jpg' ? 'image/jpeg' : 'image/png';
        const blob = await new Promise<Blob | null>(resolve => canvas.toBlob(resolve, mime, 0.94));
        if (!blob || blob.type !== mime) throw new Error('Could not encode the image. Try another size or format.');
        return blob;
    } finally {
        canvas.width = canvas.height = 0;
    }
}

export async function saveWallpaper(image: ImageDto, target: Size, settings: Framing, output: Output, status: (text: string) => void, signal: AbortSignal) {
    const original = new Image();
    original.crossOrigin = 'anonymous';
    original.referrerPolicy = 'no-referrer';
    original.src = cdnUrl(image.url);
    const cancel = () => original.removeAttribute('src');
    signal.addEventListener('abort', cancel, { once: true });
    try {
        status('Loading original…');
        try { await original.decode(); } catch {
            throw new Error('Could not read the original. Check the CDN’s CORS settings or try another CDN.');
        }
        signal.throwIfAborted();
        if (original.naturalWidth !== image.width || original.naturalHeight !== image.height) {
            throw new Error('The original has changed or was resized by the CDN. Reload before exporting.');
        }
        const prefix = `wallpaper-${image.id}`;
        if (output !== 'zip') {
            status('Rendering…');
            const file = await render(original, target, settings, output);
            signal.throwIfAborted();
            saveBlob(file, `${prefix}-${sizeKey(target)}.${output}`);
            return;
        }
        // One canvas at a time. Only compressed JPEGs stay in memory between iterations.
        const sizes = packSizes(image, target);
        const entries: ZipEntry[] = [];
        for (const [index, size] of sizes.entries()) {
            signal.throwIfAborted();
            status(`Rendering ${index + 1} / ${sizes.length}…`);
            const file = await render(original, size, settings, 'jpg');
            entries.push({ name: `${prefix}-${sizeKey(size)}.jpg`, data: new Uint8Array(await file.arrayBuffer()) });
        }
        const credits = {
            page: new URL(`/images/${image.id}`, location.origin).href,
            artists: image.artists.map(artist => artist.name), source: image.source ?? null,
            settings, screens: sizes.map(size => ({ screen: sizeKey(size), crop: frame(image, size, settings) })),
        };
        entries.push({ name: 'credits.json', data: new TextEncoder().encode(JSON.stringify(credits, null, 2)) });
        signal.throwIfAborted();
        saveBlob(createZip(entries), `${prefix}-pack.zip`);
    } finally {
        signal.removeEventListener('abort', cancel);
        cancel();
    }
}
