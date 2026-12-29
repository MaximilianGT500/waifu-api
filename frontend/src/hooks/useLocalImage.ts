import { useEffect, useRef } from 'react';

const canPreview = (file: File) => file.type.startsWith('image/') && file.type !== 'image/svg+xml';

export const useLocalImage = (file: File | null) => {
    const ref = useRef<HTMLImageElement>(null);

    useEffect(() => {
        const image = ref.current;
        if (!image || !file || !canPreview(file)) return;
        const url = URL.createObjectURL(file);
        image.src = url;
        return () => {
            image.removeAttribute('src');
            URL.revokeObjectURL(url);
        };
    }, [file]);

    return ref;
};
