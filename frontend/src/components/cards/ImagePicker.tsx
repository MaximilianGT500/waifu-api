import { FormEvent, useId, useState } from 'react';
import { Check, Loader2, X } from 'lucide-react';
import api, { httpStatus } from '../../services/api';
import { ImageDto } from '../../types';
import { imgCard } from '../../utils/cfImage';

const IMAGE_ID = /^\s*#?\s*([1-9]\d{0,17})\s*$/;

const ImagePicker = ({ value, onChange }: { value: ImageDto | null; onChange: (image: ImageDto | null) => void }) => {
    const id = useId();
    const [text, setText] = useState('');
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState('');

    const find = async (event: FormEvent) => {
        event.preventDefault();
        const match = IMAGE_ID.exec(text);
        if (!match) {
            setError('Enter the number of an image, for example 1234.');
            return;
        }
        setBusy(true);
        setError('');
        try {
            const { data } = await api.get<ImageDto>(`/images/${match[1]}`, { skipGlobalErrorHandler: true });
            if (data.isNsfw) setError('NSFW images do not exist as cards.');
            else onChange(data);
        } catch (e) {
            setError(httpStatus(e) === 404 ? `There is no image #${match[1]}.` : 'The image could not be loaded.');
        } finally {
            setBusy(false);
        }
    };

    if (value) {
        return (
            <div className="flex items-center gap-3 rounded-2xl bg-sleeve p-2 pr-3">
                <img src={imgCard(value.url)} alt="" className="h-16 w-12 rounded-lg object-cover object-[50%_28%]" />
                <span className="min-w-0 flex-1 font-black tabular">#{value.id}</span>
                <button type="button" onClick={() => { onChange(null); setText(''); }} className="btn btn-ghost btn-sm" aria-label="Remove the wanted image"><X size={15} aria-hidden="true" /> Remove</button>
            </div>
        );
    }
    return (
        <form onSubmit={find}>
            <label htmlFor={id} className="field-label">A certain image (optional)</label>
            <div className="flex gap-2">
                <input id={id} value={text} onChange={(e) => setText(e.target.value)} inputMode="numeric" placeholder="Image number" className="input" aria-invalid={error ? true : undefined} aria-describedby={error ? `${id}-error` : undefined} />
                <button type="submit" disabled={busy || !text.trim()} className="btn btn-secondary shrink-0">
                    {busy ? <Loader2 size={16} className="animate-spin" aria-hidden="true" /> : <Check size={16} aria-hidden="true" />} Use
                </button>
            </div>
            {error && <p id={`${id}-error`} className="field-error">{error}</p>}
        </form>
    );
};

export default ImagePicker;
