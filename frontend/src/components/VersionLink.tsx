import { getEnv } from '../utils/env';
import { safeExternalUrl } from '../utils/safeUrl';

const version = getEnv('VITE_APP_VERSION') || APP_VERSION;

const VersionLink = ({ label = `Version ${version}` }: { label?: string }) => {
    const docsUrl = safeExternalUrl(getEnv('VITE_DOCS_URL'));
    if (!docsUrl) return label;
    return (
        <a href={`${docsUrl.replace(/\/+$/, '')}/docs/changelog`} target="_blank" rel="noopener noreferrer" title="What is new" className="underline-offset-2 transition-colors hover:text-foreground hover:underline">
            {label}
        </a>
    );
};

export default VersionLink;
