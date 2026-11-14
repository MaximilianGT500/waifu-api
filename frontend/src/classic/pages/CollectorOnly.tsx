import { Link } from 'react-router';
import { FlaskConical, Sparkles } from 'lucide-react';
import { switchDesign } from '../../utils/design';

const CollectorOnly = () => (
    <div className="flex min-h-[75vh] flex-col items-start justify-center px-6 py-16 sm:items-center sm:text-center">
        <span className="grid size-14 place-items-center rounded-2xl bg-brand-soft text-brand-ink" aria-hidden="true">
            <FlaskConical size={26} />
        </span>
        <h1 className="mt-6 text-3xl font-extrabold tracking-[-0.02em]">The API playground lives in the Collector design</h1>
        <p className="mt-3 max-w-md text-muted-foreground">
            Switch to the Collector design to build requests, copy them as code and try them right away. You can switch back at any time from the theme menu.
        </p>
        <div className="mt-8 flex flex-wrap gap-3">
            <button type="button" onClick={() => switchDesign('collector')} className="btn btn-primary">
                <Sparkles size={16} aria-hidden="true" /> Open in the Collector design
            </button>
            <Link to="/" className="btn btn-secondary">Back to Home</Link>
        </div>
    </div>
);

export default CollectorOnly;
