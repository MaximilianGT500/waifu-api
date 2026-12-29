import { User } from 'lucide-react';

const Avatar = ({ url, className = 'size-9' }: { url?: string | null; className?: string }) => url
    ? <img src={url} alt="" referrerPolicy="no-referrer" loading="lazy" className={`${className} shrink-0 rounded-full object-cover`} />
    : <span className={`${className} grid shrink-0 place-items-center rounded-full bg-brand-soft text-brand-ink`} aria-hidden="true"><User size={18} /></span>;

export default Avatar;
