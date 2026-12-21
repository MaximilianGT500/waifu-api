export interface Size { width: number; height: number }
export interface Framing { x: number; y: number; zoom: number; dim: number }
export const center: Framing = { x: 50, y: 50, zoom: 100, dim: 0 };
export const presets = [
    { name: 'Phone', width: 1080, height: 1920 },
    { name: 'Tall phone', width: 1080, height: 2400 },
    { name: 'HD phone', width: 720, height: 1280 },
    { name: 'Tablet', width: 1536, height: 2048 },
    { name: 'Square', width: 1080, height: 1080 },
    { name: 'Laptop', width: 1366, height: 768 },
    { name: 'Desktop', width: 1920, height: 1080 },
    { name: 'QHD', width: 2560, height: 1440 },
    { name: 'Wide', width: 3440, height: 1440 },
    { name: '4K', width: 3840, height: 2160 },
];
export const sizeKey = ({ width, height }: Size) => `${width}x${height}`;
export const parseScreen = (value?: string | null): Size | null => {
    const match = /^([1-9]\d{0,4})[xX]([1-9]\d{0,4})$/.exec(value?.trim() ?? '');
    if (!match) return null;
    const width = Number(match[1]), height = Number(match[2]);
    return width <= 16384 && height <= 16384 ? { width, height } : null;
};
export const validCrop = (value: string) => /^\d{1,3}$/.test(value) && Number(value) <= 100;
export const clamp = (value: number, low = 0, high = 100) => Math.max(low, Math.min(high, value));
export const canRender = (s: Size) => Number.isInteger(s.width) && Number.isInteger(s.height) &&
    Math.min(s.width, s.height) >= 64 && Math.max(s.width, s.height) <= 4096 && s.width * s.height <= 12_000_000 &&
    Math.max(s.width, s.height) <= 4 * Math.min(s.width, s.height);
export const fits = (source: Size, target: Size) => source.width >= target.width && source.height >= target.height;
export const limitZoom = (source: Size, target: Size) => clamp(Math.floor(Math.min(source.width * 100 / target.width, source.height * 100 / target.height)), 100, 300);

// x and y are percentages of the available travel, not of the whole source.
// Both the CSS preview and canvas export use this exact source rectangle.
export function frame(source: Size, target: Size, settings: Framing = center) {
    const zoom = clamp(settings.zoom, 100, limitZoom(source, target));
    // Start with the dimension that fits exactly to avoid fractional drift at the edges.
    const width = Math.min(source.width, source.height * target.width / target.height) * 100 / zoom;
    const height = Math.min(source.height, source.width * target.height / target.width) * 100 / zoom;
    const left = (source.width - width) * clamp(settings.x) / 100;
    const top = (source.height - height) * clamp(settings.y) / 100;
    const kept = width * height / (source.width * source.height);
    return { width, height, left, top, zoom, kept };
}

export function readFraming(params: URLSearchParams): Framing {
    const read = (k: keyof Framing, min: number, max: number) => {
        const raw = params.get(k) ?? '';
        return /^\d{1,3}$/.test(raw) ? clamp(Number(raw), min, max) : center[k];
    };
    return { x: read('x', 0, 100), y: read('y', 0, 100), zoom: read('zoom', 100, 300), dim: read('dim', 0, 70) };
}

export function suggestedScreen(source: Size): Size {
    const common = presets.filter(p => fits(source, p)).toSorted((a, b) =>
        frame(source, b).kept - frame(source, a).kept || b.width * b.height - a.width * a.height);
    if (common.length) return common[0];
    // Smaller originals can still be exported without enlarging the image.
    const side = Math.min(source.width, source.height);
    return canRender(source) ? source : { width: side, height: side };
}

export function packSizes(source: Size, target: Size) {
    return [target, ...presets.filter(p => sizeKey(p) !== sizeKey(target))].filter(p => fits(source, p) && canRender(p));
}
