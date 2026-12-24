import { KeyboardEvent, useId } from 'react';

interface CodeTabsProps<T extends string> {
    label: string;
    panelId: string;
    value: T;
    options: { id: T; label: string }[];
    onChange: (value: T) => void;
    className?: string;
}

const CodeTabs = <T extends string>({ label, panelId, value, options, onChange, className = 'bg-secondary' }: CodeTabsProps<T>) => {
    const tabsId = useId();

    const onKeyDown = (e: KeyboardEvent<HTMLButtonElement>) => {
        if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return;
        e.preventDefault();
        const index = options.findIndex((option) => option.id === value);
        const next = options[(index + (e.key === 'ArrowRight' ? 1 : options.length - 1)) % options.length];
        onChange(next.id);
        document.getElementById(`${tabsId}-${next.id}`)?.focus();
    };

    return (
        <div role="tablist" aria-label={label} className={`inline-flex flex-wrap gap-0.5 rounded-full p-1 ${className}`}>
            {options.map((option) => (
                <button
                    key={option.id}
                    id={`${tabsId}-${option.id}`}
                    type="button"
                    role="tab"
                    aria-selected={value === option.id}
                    aria-controls={panelId}
                    tabIndex={value === option.id ? 0 : -1}
                    onClick={() => onChange(option.id)}
                    onKeyDown={onKeyDown}
                    className={`rounded-full px-3 py-1 text-[0.8125rem] font-bold transition-colors ${value === option.id ? 'bg-card text-foreground shadow-card' : 'text-muted-foreground hover:text-foreground'}`}
                >
                    {option.label}
                </button>
            ))}
        </div>
    );
};

export default CodeTabs;
