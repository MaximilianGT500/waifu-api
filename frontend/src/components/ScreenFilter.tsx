import { presets, sizeKey } from '../utils/screen';

interface Props {
    params: URLSearchParams;
    update: (fn: (prev: URLSearchParams) => URLSearchParams) => void;
}

export default function ScreenFilter({ params, update }: Props) {
    const current = params.get('screen') || '';
    const loss = params.get('maxCrop') || '35';
    const change = (field: string, value: string) => update(prev => {
        const next = new URLSearchParams(prev);
        if (value) next.set(field, value);
        else { next.delete('screen'); next.delete('maxCrop'); }
        next.set('page', '1');
        return next;
    });
    const values = [...new Set(['0', '10', '20', '35', '50', '75', '100', loss])];
    return <fieldset className="space-y-2">
        <legend className="field-label">Screen fit</legend>
        <select className="input" aria-label="Target screen" value={current} onChange={e => change('screen', e.target.value)}>
            <option value="">Any screen</option>
            {current && !presets.some(p => sizeKey(p) === current) && <option value={current}>{current}</option>}
            {presets.map(p => <option key={p.name} value={sizeKey(p)}>{p.name} · {p.width} × {p.height}</option>)}
        </select>
        {current && <select className="input" aria-label="Maximum crop" value={loss} onChange={e => change('maxCrop', e.target.value)}>
            {values.map(v => <option key={v} value={v}>{v === '0' ? 'Exact ratio' : v === '100' ? 'Any crop' : `Up to ${v}% crop`}</option>)}
        </select>}
    </fieldset>;
}
