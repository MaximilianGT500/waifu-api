import { ImageDto } from '../types';

export type EmbedFormat = 'markdown' | 'bbcode' | 'html';

type ShareableImage = Pick<ImageDto, 'id' | 'url' | 'width' | 'height' | 'artists'>;

const HTML_ESCAPES: Record<string, string> = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };

const escapeHtml = (value: string) => value.replace(/[&<>"']/g, (c) => HTML_ESCAPES[c]);
const escapeMarkdown = (value: string) => value.replace(/[\\[\]]/g, '\\$&');
const encodeBrackets = (url: string) => url.replace(/[()[\] ]/g, (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`);

const EMBED_WIDTH = 600;

export const imagePageUrl = (id: number) => `${window.location.origin}/images/${id}`;

export const imageAltText = (image: Pick<ImageDto, 'id' | 'artists'>) => {
    const names = (image.artists ?? []).map((a) => a.name).join(', ');
    return names ? `Image #${image.id} by ${names}` : `Image #${image.id}`;
};

export const embedCode = (format: EmbedFormat, image: ShareableImage) => {
    const page = imagePageUrl(image.id);
    const alt = imageAltText(image);
    if (format === 'markdown') return `[![${escapeMarkdown(alt)}](${encodeBrackets(image.url)})](${encodeBrackets(page)})`;
    if (format === 'bbcode') return `[url=${encodeBrackets(page)}][img]${encodeBrackets(image.url)}[/img][/url]`;
    const width = Math.max(1, Math.min(EMBED_WIDTH, image.width || EMBED_WIDTH));
    const height = image.width > 0 && image.height > 0 ? Math.max(1, Math.round((width * image.height) / image.width)) : undefined;
    const size = height ? ` width="${width}" height="${height}"` : '';
    return `<a href="${escapeHtml(page)}"><img src="${escapeHtml(image.url)}" alt="${escapeHtml(alt)}"${size} loading="lazy"></a>`;
};
