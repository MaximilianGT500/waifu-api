import { BookOpen, GalleryVerticalEnd, Grid3x3, Grid2x2, Square, BookmarkCheck, LayoutGrid } from 'lucide-react';
import { Dropdown, DropdownItem, DropdownLabel, DropdownSeparator, DropdownTrigger } from './Dropdown';
import { CardSize, GalleryLayoutMode, clearGalleryFilters, useGalleryView } from '../utils/galleryView';

const LAYOUTS: { id: GalleryLayoutMode; label: string; icon: typeof BookOpen }[] = [
    { id: 'pages', label: 'Album pages', icon: BookOpen },
    { id: 'endless', label: 'Endless grid', icon: GalleryVerticalEnd },
];

const SIZES: { id: CardSize; label: string; icon: typeof BookOpen }[] = [
    { id: 'small', label: 'Small cards', icon: Grid3x3 },
    { id: 'medium', label: 'Medium cards', icon: Grid2x2 },
    { id: 'large', label: 'Large cards', icon: Square },
];

const GalleryViewMenu = ({ allowRemember = true }: { allowRemember?: boolean }) => {
    const [view, update] = useGalleryView();

    return (
        <Dropdown
            width="w-60"
            label="Gallery view: layout, card size and saved filters"
            trigger={
                <DropdownTrigger className="btn btn-secondary">
                    <LayoutGrid size={16} aria-hidden="true" />
                    <span className="hidden lg:inline">View</span>
                </DropdownTrigger>
            }
        >
            <div role="group" aria-label="Layout">
                <DropdownLabel>Layout</DropdownLabel>
                {LAYOUTS.map(({ id, label, icon: Icon }) => (
                    <DropdownItem key={id} onClick={() => update({ layout: id })} active={view.layout === id} icon={<Icon size={16} />}>{label}</DropdownItem>
                ))}
            </div>
            <DropdownSeparator />
            <div role="group" aria-label="Card size">
                <DropdownLabel>Card size</DropdownLabel>
                {SIZES.map(({ id, label, icon: Icon }) => (
                    <DropdownItem key={id} onClick={() => update({ size: id })} active={view.size === id} icon={<Icon size={16} />}>{label}</DropdownItem>
                ))}
            </div>
            {allowRemember && (
                <>
                    <DropdownSeparator />
                    <div role="group" aria-label="Filters">
                        <DropdownLabel>Filters</DropdownLabel>
                        <DropdownItem
                            checkbox
                            active={view.rememberFilters}
                            onClick={() => {
                                if (view.rememberFilters) clearGalleryFilters();
                                update({ rememberFilters: !view.rememberFilters });
                            }}
                            icon={<BookmarkCheck size={16} />}
                        >
                            Remember my filters
                        </DropdownItem>
                    </div>
                </>
            )}
        </Dropdown>
    );
};

export default GalleryViewMenu;
