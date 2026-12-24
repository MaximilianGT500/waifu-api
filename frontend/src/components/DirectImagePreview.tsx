import { useState } from 'react';
import { Loader2, Shuffle } from 'lucide-react';

const withDraw = (url: string, draw: number) => `${url}${url.includes('?') ? '&' : '?'}draw=${draw}`;

const DirectImagePreview = ({ url }: { url: string }) => {
    const [draw, setDraw] = useState(1);
    const [settled, setSettled] = useState<{ src: string; ok: boolean } | null>(null);
    const src = withDraw(url, draw);
    const loading = settled?.src !== src;
    const failed = !loading && !settled.ok;

    return (
        <section aria-labelledby="pg-image" aria-busy={loading} className="panel overflow-hidden">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-dashed border-border px-4 py-3 sm:px-5">
                <h2 id="pg-image" className="font-black">Preview</h2>
                <button type="button" onClick={() => setDraw(draw + 1)} disabled={loading} className="btn btn-secondary btn-sm">
                    <Shuffle size={14} aria-hidden="true" /> Draw another
                </button>
            </div>
            <div className="grid h-[min(60dvh,32rem)] place-items-center bg-sleeve p-4 sm:p-5">
                {failed ? (
                    <p className="max-w-sm text-center text-sm font-bold text-destructive" role="alert">
                        No image could be loaded. Either nothing matches these filters or the API is not reachable.
                    </p>
                ) : (
                    <img
                        key={src}
                        src={src}
                        alt="Random result for these filters"
                        onLoad={() => setSettled({ src, ok: true })}
                        onError={() => setSettled({ src, ok: false })}
                        className={`col-start-1 row-start-1 max-h-[calc(min(60dvh,32rem)-2.5rem)] max-w-full rounded-[var(--radius-control)] object-contain ${loading ? 'opacity-0' : ''}`}
                    />
                )}
                {loading && <Loader2 size={20} className="col-start-1 row-start-1 animate-spin text-muted-foreground" aria-hidden="true" />}
            </div>
            <p className="border-t border-dashed border-border px-4 py-3 text-xs text-muted-foreground sm:px-5">
                The address answers with a redirect to a new image each time. Sites that keep a copy, such as GitHub and Discord, show the first one; add an unused parameter such as <code className="font-mono text-foreground">v=2</code> to get another.
            </p>
        </section>
    );
};

export default DirectImagePreview;
