export type PackState = 'sealed' | 'shaking' | 'tearing';

const Pack = ({ state = 'sealed', empty = false, label }: { state?: PackState; empty?: boolean; label: string }) => (
    <span className="pack block" data-state={state} data-empty={empty ? '' : undefined} aria-hidden="true">
        <span className="pack-body">
            <span className="flex w-full flex-col items-center gap-3">
                <img src="/logo-144.png?v=20261024-logo-v2" alt="" width={84} height={84} className="w-[34%] -rotate-6 rounded-[24%] bg-zinc-50 object-cover p-1 shadow-lg" />
                <span className="rounded-full bg-zinc-950/75 px-3 py-1 text-xs font-black text-white">{label}</span>
            </span>
        </span>
        <span className="pack-strip" />
    </span>
);

export default Pack;
