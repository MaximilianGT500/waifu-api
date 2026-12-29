const Meter = ({ value, max, label }: { value: number; max: number; label: string }) => {
    const share = max > 0 ? Math.min(value / max, 1) : 0;
    return (
        <span
            role="meter"
            aria-valuemin={0}
            aria-valuemax={max}
            aria-valuenow={Math.min(value, max)}
            aria-label={label}
            className="meter block"
            data-done={share >= 1 ? '' : undefined}
        >
            <span style={{ width: `${share === 0 ? 0 : Math.max(share * 100, 2)}%` }} />
        </span>
    );
};

export default Meter;
