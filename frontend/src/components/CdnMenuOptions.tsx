import { Globe2 } from 'lucide-react';
import { DropdownItem, DropdownLabel, DropdownSeparator } from './Dropdown';
import { CDN_OPTIONS, setSelectedCdn, useSelectedCdn } from '../utils/cdn';

const CdnMenuOptions = () => {
    const selectedCdn = useSelectedCdn();
    if (CDN_OPTIONS.length < 2) return null;

    return (
        <>
            <DropdownSeparator />
            <div role="group" aria-label="Image CDN">
                <DropdownLabel>Image CDN</DropdownLabel>
                {CDN_OPTIONS.map((option) => (
                    <DropdownItem
                        key={option.url}
                        onClick={() => setSelectedCdn(option.url)}
                        active={selectedCdn === option.url}
                        icon={<Globe2 size={16} />}
                    >
                        <span className="min-w-0">
                            <span className="block truncate">{option.label}</span>
                            <span title={option.url} className="block truncate text-xs font-normal text-muted-foreground">{option.url}</span>
                        </span>
                    </DropdownItem>
                ))}
            </div>
        </>
    );
};

export default CdnMenuOptions;
