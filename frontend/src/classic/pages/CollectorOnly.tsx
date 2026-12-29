import { Link } from 'react-router';
import { Compass, FlaskConical, ImageUp, LucideIcon, Sparkles, WalletCards } from 'lucide-react';
import { switchDesign } from '../../utils/design';

type Feature = 'playground' | 'cards' | 'for-you' | 'image-search';

const FEATURES: Record<Feature, { icon: LucideIcon; title: string; text: string }> = {
    playground: {
        icon: FlaskConical,
        title: 'The API playground lives in the Collector design',
        text: 'Switch to the Collector design to build requests, copy them as code and try them right away.',
    },
    cards: {
        icon: WalletCards,
        title: 'Trading cards live in the Collector design',
        text: 'Switch to the Collector design to open packs, fill sets, trade cards and vote in the arena.',
    },
    'for-you': {
        icon: Compass,
        title: 'Recommendations live in the Collector design',
        text: 'Switch to the Collector design to see images that match your taste and to follow tags and artists.',
    },
    'image-search': {
        icon: ImageUp,
        title: 'Search by image lives in the Collector design',
        text: 'Switch to the Collector design to find an image in the gallery with a picture of it.',
    },
};

const CollectorOnly = ({ feature = 'playground' }: { feature?: Feature }) => {
    const { icon: Icon, title, text } = FEATURES[feature];
    return (
        <div className="flex min-h-[75vh] flex-col items-start justify-center px-6 py-16 sm:items-center sm:text-center">
            <span className="grid size-14 place-items-center rounded-2xl bg-brand-soft text-brand-ink" aria-hidden="true">
                <Icon size={26} />
            </span>
            <h1 className="mt-6 text-3xl font-extrabold tracking-[-0.02em]">{title}</h1>
            <p className="mt-3 max-w-md text-muted-foreground">{text} You can switch back at any time from the theme menu.</p>
            <div className="mt-8 flex flex-wrap gap-3">
                <button type="button" onClick={() => switchDesign('collector')} className="btn btn-primary">
                    <Sparkles size={16} aria-hidden="true" /> Open in the Collector design
                </button>
                <Link to="/" className="btn btn-secondary">Back to Home</Link>
            </div>
        </div>
    );
};

export default CollectorOnly;
