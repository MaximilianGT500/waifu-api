import { Link } from 'react-router';
import { ArrowUpRight, Share2 } from 'lucide-react';
import { useCardOfTheDay, dayOfYear } from '../hooks/useCardOfTheDay';
import { useHolo } from '../hooks/useHolo';
import { imgCard, imgCardSrcSet } from '../utils/cfImage';
import { safeColor } from '../utils/color';
import { imageAltText } from '../utils/share';
import { DropdownTrigger } from './Dropdown';
import ShareMenu from './ShareMenu';
import TagChip from './TagChip';
import Skeleton from './Skeleton';

const formatDay = (day: string) => {
    try {
        return new Intl.DateTimeFormat(undefined, { weekday: 'long', month: 'long', day: 'numeric', timeZone: 'UTC' }).format(new Date(`${day}T00:00:00Z`));
    } catch {
        return day;
    }
};

const CardOfTheDay = () => {
    const { data: image, isPending, isError, day } = useCardOfTheDay();
    const holo = useHolo<HTMLDivElement>(10);

    if (isError || (!isPending && !image)) return null;

    const number = dayOfYear(day);
    const artists = image ? (image.artists ?? []).map((a) => a.name).join(', ') : '';
    const color = image ? safeColor(image.dominantColor) : null;

    return (
        <section aria-labelledby="daily-title" className="mt-14 grid items-center gap-x-12 gap-y-9 sm:grid-cols-[auto_minmax(0,1fr)]">
            <div className="relative mx-auto w-[min(62vw,14.5rem)] sm:mx-0 sm:ml-4">
                {isPending || !image ? (
                    <div className="rounded-[1.4rem] bg-card p-2 shadow-card" aria-hidden="true">
                        <Skeleton className="aspect-[5/7] rounded-[1rem]" />
                        <Skeleton className="mx-1.5 mb-1 mt-3 h-4 w-1/3" />
                    </div>
                ) : (
                    <div
                        onPointerMove={holo.onPointerMove}
                        onPointerLeave={holo.onPointerLeave}
                        className="holo-card relative rotate-2 rounded-[1.4rem] bg-card p-2 shadow-lift dark:ring-1 dark:ring-white/8"
                    >
                        <Link
                            to={`/images/${image.id}`}
                            aria-label={`Open the card of the day, image #${image.id}`}
                            className="relative block aspect-[5/7] overflow-hidden rounded-[1rem] outline-offset-4"
                            style={{ backgroundColor: color ?? undefined }}
                        >
                            <img
                                src={imgCard(image.url)}
                                srcSet={imgCardSrcSet(image.url, image.width)}
                                sizes="15rem"
                                alt={imageAltText(image)}
                                width={image.width}
                                height={image.height}
                                loading="lazy"
                                decoding="async"
                                className="size-full object-cover object-[50%_28%]"
                            />
                            <span className="holo-foil" data-always="soft" aria-hidden="true" />
                        </Link>
                        <div className="flex items-baseline gap-3 px-1.5 pb-0.5 pt-2.5">
                            <span className="text-lg font-black tabular">#{image.id}</span>
                            <span className="ml-auto truncate text-[0.8125rem] font-bold text-muted-foreground">{artists || 'Unknown artist'}</span>
                        </div>
                    </div>
                )}
                <span
                    className="absolute -left-5 -top-5 grid size-[4.25rem] -rotate-12 place-content-center rounded-full bg-vivid text-center text-vivid-foreground shadow-card ring-4 ring-background"
                    aria-hidden="true"
                >
                    <span className="text-[0.625rem] font-bold leading-none">No.</span>
                    <span className="mt-0.5 text-xl font-black leading-none tabular">{number}</span>
                </span>
            </div>

            <div className="max-w-xl">
                <h2 id="daily-title" className="section-title text-3xl font-black tracking-[-0.01em]">Card of the day</h2>
                <p className="mt-2 text-muted-foreground">
                    {formatDay(day)}. Everyone draws the same card today, and a new one is dealt at midnight UTC.
                </p>
                {image && (image.tags ?? []).length > 0 && (
                    <div className="mt-5 flex flex-wrap gap-2">
                        {image.tags.slice(0, 6).map((tag) => (
                            <TagChip key={tag.id} label={tag.name} href={`/gallery?includedTags=${encodeURIComponent(tag.slug)}`} />
                        ))}
                    </div>
                )}
                {image && (
                    <div className="mt-7 flex flex-wrap gap-2">
                        <Link to={`/images/${image.id}`} className="btn btn-primary">
                            <ArrowUpRight size={16} aria-hidden="true" /> Open card
                        </Link>
                        <ShareMenu
                            image={image}
                            trigger={
                                <DropdownTrigger className="btn btn-secondary">
                                    <Share2 size={16} aria-hidden="true" /> Share
                                </DropdownTrigger>
                            }
                        />
                    </div>
                )}
            </div>
        </section>
    );
};

export default CardOfTheDay;
