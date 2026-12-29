export const splitDuration = (ms: number) => {
    const seconds = Math.max(0, Math.ceil(ms / 1000));
    return { hours: Math.floor(seconds / 3600), minutes: Math.floor((seconds % 3600) / 60), seconds: seconds % 60 };
};

const two = (n: number) => String(n).padStart(2, '0');

export const formatCountdown = (ms: number) => {
    const { hours, minutes, seconds } = splitDuration(ms);
    return `${hours}:${two(minutes)}:${two(seconds)}`;
};

export const formatInterval = (seconds: number) => {
    const minutes = Math.round(seconds / 60);
    if (minutes % 60 === 0) return minutes === 60 ? 'hour' : `${minutes / 60} hours`;
    return minutes === 1 ? 'minute' : `${minutes} minutes`;
};

export const formatChance = (chance: number) => {
    const percent = chance * 100;
    if (percent === 0) return '–';
    return `${percent >= 10 ? percent.toFixed(0) : percent.toFixed(1)}%`;
};

export const count = (n: number, one: string, many: string) => `${n.toLocaleString()} ${n === 1 ? one : many}`;
