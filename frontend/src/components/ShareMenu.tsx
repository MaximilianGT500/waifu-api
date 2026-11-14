import { ReactNode } from 'react';
import { Code2, Copy, FileCode, Image, Link2, MessageSquareCode, Send } from 'lucide-react';
import { Dropdown, DropdownItem, DropdownSeparator } from './Dropdown';
import { ImageDto } from '../types';
import { useNotification } from '../context/NotificationContext';
import { copyText } from '../utils/clipboard';
import { safeExternalUrl } from '../utils/safeUrl';
import { embedCode, imagePageUrl } from '../utils/share';

interface ShareMenuProps {
    image: ImageDto;
    trigger: ReactNode;
    onCopied?: (key: string) => void;
}

const toPng = async (url: string) => {
    const res = await fetch(url, { mode: 'cors', credentials: 'omit' });
    if (!res.ok) throw new Error('fetch failed');
    const blob = await res.blob();
    if (blob.type === 'image/png') return blob;
    const bitmap = await createImageBitmap(blob);
    const canvas = document.createElement('canvas');
    canvas.width = bitmap.width;
    canvas.height = bitmap.height;
    canvas.getContext('2d')?.drawImage(bitmap, 0, 0);
    bitmap.close();
    return new Promise<Blob>((resolve, reject) => canvas.toBlob((out) => (out ? resolve(out) : reject(new Error('encode failed'))), 'image/png'));
};

const ShareMenu = ({ image, trigger, onCopied }: ShareMenuProps) => {
    const { showNotification } = useNotification();
    const pageUrl = imagePageUrl(image.id);
    const canShare = typeof navigator.share === 'function';
    const canCopyImage = typeof ClipboardItem !== 'undefined' && typeof navigator.clipboard?.write === 'function' && !image.isAnimated;

    const copy = async (key: string, text: string, message: string) => {
        if (await copyText(text)) {
            onCopied?.(key);
            showNotification('success', message);
        } else {
            showNotification('error', 'Could not copy to the clipboard');
        }
    };

    const copyImage = async () => {
        const url = safeExternalUrl(image.url);
        if (!url) return;
        try {
            await navigator.clipboard.write([new ClipboardItem({ 'image/png': toPng(url) })]);
            onCopied?.('image');
            showNotification('success', 'Image copied to clipboard');
        } catch {
            showNotification('error', 'Could not copy the image');
        }
    };

    const nativeShare = async () => {
        try {
            await navigator.share({ title: `Image #${image.id}`, url: pageUrl });
        } catch {
        }
    };

    return (
        <Dropdown width="w-60" label="Share this image" trigger={trigger}>
            <DropdownItem onClick={() => copy('link', pageUrl, 'Link copied to clipboard')} icon={<Link2 size={16} />}>Copy page link</DropdownItem>
            <DropdownItem onClick={() => copy('url', image.url, 'Image URL copied to clipboard')} icon={<Image size={16} />}>Copy image URL</DropdownItem>
            {canCopyImage && (
                <DropdownItem onClick={copyImage} icon={<Copy size={16} />}>Copy image</DropdownItem>
            )}
            <DropdownSeparator />
            <DropdownItem onClick={() => copy('md', embedCode('markdown', image), 'Markdown copied to clipboard')} icon={<Code2 size={16} />}>Copy as Markdown</DropdownItem>
            <DropdownItem onClick={() => copy('bb', embedCode('bbcode', image), 'BBCode copied to clipboard')} icon={<MessageSquareCode size={16} />}>Copy as BBCode</DropdownItem>
            <DropdownItem onClick={() => copy('html', embedCode('html', image), 'HTML copied to clipboard')} icon={<FileCode size={16} />}>Copy as HTML</DropdownItem>
            {canShare && (
                <>
                    <DropdownSeparator />
                    <DropdownItem onClick={nativeShare} icon={<Send size={16} />}>Share…</DropdownItem>
                </>
            )}
        </Dropdown>
    );
};

export default ShareMenu;
