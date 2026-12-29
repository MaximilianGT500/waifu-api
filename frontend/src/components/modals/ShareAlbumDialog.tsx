import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Copy, ExternalLink, Link2, Link2Off } from 'lucide-react';
import api from '../../services/api';
import { useNotification } from '../../context/NotificationContext';
import { AlbumShare } from '../../types/cards';
import { copyText } from '../../utils/clipboard';
import Modal from '../Modal';
import Skeleton from '../Skeleton';

interface ShareAlbumDialogProps {
    albumPath: string;
    albumName: string;
    onClose: () => void;
}

const ShareAlbumDialog = ({ albumPath, albumName, onClose }: ShareAlbumDialogProps) => {
    const queryClient = useQueryClient();
    const { showNotification } = useNotification();
    const [busy, setBusy] = useState(false);
    const key = ['album-share', albumPath];
    const share = useQuery({
        queryKey: key,
        queryFn: async ({ signal }) => (await api.get<AlbumShare>(`${albumPath}/share`, { signal })).data,
    });
    const link = share.data?.token ? `${window.location.origin}/shared/${share.data.token}` : null;

    const copy = async (url: string) => {
        if (await copyText(url)) showNotification('success', 'Link copied');
        else showNotification('error', 'Could not copy to the clipboard');
    };

    const create = async () => {
        setBusy(true);
        try {
            const { data } = await api.put<AlbumShare>(`${albumPath}/share`);
            queryClient.setQueryData(key, data);
            if (data.token) await copy(`${window.location.origin}/shared/${data.token}`);
        } catch {
            return;
        } finally {
            setBusy(false);
        }
    };

    const stop = async () => {
        setBusy(true);
        try {
            await api.delete(`${albumPath}/share`);
            queryClient.setQueryData<AlbumShare>(key, { isShared: false, token: null, url: null, createdAt: null });
            showNotification('success', 'The link no longer works');
        } catch {
            return;
        } finally {
            setBusy(false);
        }
    };

    return (
        <Modal isOpen onClose={onClose} title={`Share “${albumName}”`} maxWidth="max-w-lg">
            {share.isPending ? <Skeleton className="h-24 w-full" /> : link ? (
                <div className="space-y-5">
                    <div>
                        <label htmlFor="share-link" className="field-label">Link to this album</label>
                        <div className="flex gap-2">
                            <input id="share-link" readOnly value={link} onFocus={(e) => e.currentTarget.select()} className="input font-mono" />
                            <button type="button" onClick={() => void copy(link)} className="btn btn-primary shrink-0"><Copy size={16} aria-hidden="true" /> Copy</button>
                        </div>
                        <p className="field-hint">Anyone with the link sees the album as it is at that moment, without your name. No account is needed.</p>
                    </div>
                    <div className="flex flex-wrap gap-2">
                        <a href={link} target="_blank" rel="noreferrer" className="btn btn-secondary btn-sm"><ExternalLink size={15} aria-hidden="true" /> Open the shared page</a>
                        <button type="button" onClick={stop} disabled={busy} className="btn btn-danger-soft btn-sm"><Link2Off size={15} aria-hidden="true" /> Stop sharing</button>
                    </div>
                </div>
            ) : (
                <div>
                    <p className="text-sm text-muted-foreground">Only you can see this album right now. A link lets others look at it without an account. Images you add later show up there too, and you can turn the link off at any time.</p>
                    <button type="button" onClick={create} disabled={busy || share.isError} className="btn btn-primary mt-5"><Link2 size={16} aria-hidden="true" /> Create and copy a link</button>
                </div>
            )}
        </Modal>
    );
};

export default ShareAlbumDialog;
