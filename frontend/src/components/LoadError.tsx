import { RefreshCw } from 'lucide-react';

const LoadError = ({ what, onRetry }: { what: string; onRetry: () => void }) => (
    <div className="sleeve flex flex-col items-center px-5 py-12 text-center" role="alert">
        <p className="font-bold">{what} could not be loaded</p>
        <p className="mt-1 text-sm text-muted-foreground">The server did not respond. Try again in a moment.</p>
        <button type="button" onClick={onRetry} className="btn btn-secondary mt-5">
            <RefreshCw size={16} aria-hidden="true" /> Retry
        </button>
    </div>
);

export default LoadError;
