export interface RequestConfig {
    params?: URLSearchParams | object;
    data?: unknown;
    headers?: Record<string, string>;
    signal?: AbortSignal;
    timeout?: number;
    responseType?: 'json' | 'blob';
    onUploadProgress?: (event: { loaded: number; total?: number }) => void;
    skipGlobalErrorHandler?: boolean;
    skipAuth?: boolean;
}

export interface ApiResponse<T = unknown> {
    data: T;
    status: number;
    statusText: string;
}

export type ApiErrorCode = 'response' | 'timeout' | 'network' | 'request';

export class ApiError<T = unknown> extends Error {
    readonly code: ApiErrorCode;
    readonly response?: ApiResponse<T>;

    constructor(message: string, code: ApiErrorCode, response?: ApiResponse<T>) {
        super(message);
        this.name = 'ApiError';
        this.code = code;
        this.response = response;
    }
}

export const isApiError = <T = unknown>(error: unknown): error is ApiError<T> => error instanceof ApiError;

export const isAbort = (error: unknown): boolean => error instanceof DOMException && error.name === 'AbortError';

export const serializeParams = (params?: RequestConfig['params']): string => {
    if (!params) return '';
    if (params instanceof URLSearchParams) return params.toString();
    const out = new URLSearchParams();
    for (const [key, value] of Object.entries(params)) {
        for (const item of Array.isArray(value) ? value : [value]) {
            if (item === undefined || item === null) continue;
            out.append(key, item instanceof Date ? item.toISOString() : String(item));
        }
    }
    return out.toString();
};

export const parseBody = (text: string): unknown => {
    if (!text) return '';
    try {
        return JSON.parse(text);
    } catch {
        return text;
    }
};

const settle = <T>(response: ApiResponse<unknown>): ApiResponse<T> => {
    if (response.status < 200 || response.status >= 300) {
        throw new ApiError(`Request failed with status ${response.status}`, 'response', response);
    }
    return response as ApiResponse<T>;
};

const aborted = () => new DOMException('The request was cancelled', 'AbortError');

const viaFetch = async (url: string, method: string, headers: Headers, body: string | undefined, config: RequestConfig, timeout: number) => {
    const deadline = AbortSignal.timeout(timeout);
    const signal = config.signal ? AbortSignal.any([config.signal, deadline]) : deadline;
    try {
        const res = await fetch(url, { method, headers, body, signal });
        const data = config.responseType === 'blob' && res.ok ? await res.blob() : parseBody(await res.text());
        return { data, status: res.status, statusText: res.statusText };
    } catch (error) {
        if (config.signal?.aborted) throw aborted();
        if (deadline.aborted) throw new ApiError('The request timed out', 'timeout');
        throw new ApiError(error instanceof Error ? error.message : 'Network error', 'network');
    }
};

const viaUpload = (url: string, method: string, headers: Headers, body: FormData, config: RequestConfig, timeout: number) =>
    new Promise<ApiResponse<unknown>>((resolve, reject) => {
        if (config.signal?.aborted) return reject(aborted());
        const xhr = new XMLHttpRequest();
        const cancel = () => xhr.abort();
        const finish = (settleWith: () => void) => () => {
            config.signal?.removeEventListener('abort', cancel);
            settleWith();
        };
        xhr.open(method, url);
        xhr.timeout = timeout;
        headers.forEach((value, name) => xhr.setRequestHeader(name, value));
        const { onUploadProgress } = config;
        if (onUploadProgress) {
            xhr.upload.addEventListener('progress', (event) =>
                onUploadProgress({ loaded: event.loaded, total: event.lengthComputable ? event.total : undefined }));
        }
        xhr.addEventListener('load', finish(() => resolve({ data: parseBody(xhr.responseText), status: xhr.status, statusText: xhr.statusText })));
        xhr.addEventListener('error', finish(() => reject(new ApiError('Network error', 'network'))));
        xhr.addEventListener('timeout', finish(() => reject(new ApiError('The request timed out', 'timeout'))));
        xhr.addEventListener('abort', finish(() => reject(aborted())));
        config.signal?.addEventListener('abort', cancel, { once: true });
        xhr.send(body);
    });

export const send = async <T>(url: string, method: string, config: RequestConfig, defaults: { timeout: number; uploadTimeout: number }): Promise<ApiResponse<T>> => {
    const headers = new Headers({ Accept: 'application/json', ...config.headers });
    if (config.data instanceof FormData) {
        return settle<T>(await viaUpload(url, method, headers, config.data, config, config.timeout ?? defaults.uploadTimeout));
    }
    let body: string | undefined;
    if (config.data !== undefined && config.data !== null) {
        headers.set('Content-Type', 'application/json');
        body = JSON.stringify(config.data);
    }
    return settle<T>(await viaFetch(url, method, headers, body, config, config.timeout ?? defaults.timeout));
};
