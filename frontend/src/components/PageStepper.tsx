import { ChevronLeft, ChevronRight } from 'lucide-react';

const PageStepper = ({ page, totalPages, onChange }: { page: number; totalPages: number; onChange: (page: number) => void }) => {
    if (totalPages <= 1) return null;
    return (
        <nav aria-label="Pages" className="mt-7 flex items-center justify-center gap-3">
            <button type="button" onClick={() => onChange(page - 1)} disabled={page <= 1} className="btn btn-secondary btn-sm">
                <ChevronLeft size={15} aria-hidden="true" /> Previous
            </button>
            <span className="text-sm font-bold text-muted-foreground tabular">{page.toLocaleString()} / {totalPages.toLocaleString()}</span>
            <button type="button" onClick={() => onChange(page + 1)} disabled={page >= totalPages} className="btn btn-secondary btn-sm">
                Next <ChevronRight size={15} aria-hidden="true" />
            </button>
        </nav>
    );
};

export default PageStepper;
