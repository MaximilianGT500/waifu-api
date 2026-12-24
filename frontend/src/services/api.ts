import { authExpiredBus, globalErrorBus } from './eventBus';
import { getEnv } from '../utils/env';
import { ProblemDetails } from '../types';
import { getStoredToken } from './tokenStorage';
import { ApiError, ApiResponse, isAbort, isApiError, RequestConfig, send, serializeParams } from './http';

const BASE_URL = (getEnv('VITE_API_URL') || '/api').replace(/\/+$/, '');
const TIMEOUTS = { timeout: 30_000, uploadTimeout: 10 * 60_000 };
const UNSAFE_PATH = /[?#\\]|(?:^|\/)(?:\.|%2e){1,2}(?:\/|$)/i;

export function formatApiError(error: ApiError<ProblemDetails>): { message: string; type: 'error' | 'warning' } {
    let message = 'An unexpected error occurred';
    let type: 'error' | 'warning' = 'error';

    if (error.response) {
        const { data, status } = error.response;

        if (data?.errors) {
            const validationErrors = Object.values(data.errors).flat();
            if (validationErrors.length > 0) {
                message = String(validationErrors[0]);
                type = 'warning';
            }
        } else if (data?.detail) {
            message = data.detail;
        } else if (data?.title) {
            message = data.title;
        } else if (data?.message) {
            message = data.message;
        } else if (status === 429) {
            message = 'You are sending requests too quickly. Please wait a moment and try again.';
            type = 'warning';
        } else if (status === 403) {
            message = 'You do not have permission to perform this action.';
        } else if (error.response.statusText) {
            message = `${status}: ${error.response.statusText}`;
        }
    } else if (error.code === 'timeout') {
        message = 'The request timed out. Please try again.';
    } else if (error.code === 'network') {
        message = 'Server unreachable. Please check your internet connection.';
    }

    if (message.length > 300) message = message.slice(0, 300) + '…';
    return { message, type };
}

export function httpStatus(error: unknown): number | undefined {
    return isApiError(error) ? error.response?.status : undefined;
}

export function showApiError(error: unknown) {
    const { message, type } = isApiError<ProblemDetails>(error)
        ? formatApiError(error)
        : { message: 'An unexpected error occurred', type: 'error' as const };
    globalErrorBus.emit({ message, type });
}

const report = (error: unknown, config: RequestConfig, token: string | null) => {
    if (isAbort(error) || !isApiError<ProblemDetails>(error)) return;
    if (error.response?.status === 401) {
        if (token && token === getStoredToken()) authExpiredBus.emit();
        error.message = 'Your session has expired. Please log in again.';
        return;
    }
    error.message = formatApiError(error).message;
    if (!config.skipGlobalErrorHandler) showApiError(error);
};

const request = async <T>(method: string, path: string, config: RequestConfig = {}): Promise<ApiResponse<T>> => {
    const token = config.skipAuth ? null : getStoredToken();
    try {
        if (UNSAFE_PATH.test(path)) throw new ApiError('Refused to call an unexpected API path', 'request');
        const query = serializeParams(config.params);
        const headers = token ? { ...config.headers, Authorization: `Bearer ${token}` } : config.headers;
        return await send<T>(`${BASE_URL}${path}${query ? `?${query}` : ''}`, method, { ...config, headers }, TIMEOUTS);
    } catch (error) {
        report(error, config, token);
        throw error;
    }
};

const api = {
    get: <T = unknown>(path: string, config?: RequestConfig) => request<T>('GET', path, config),
    delete: <T = unknown>(path: string, config?: RequestConfig) => request<T>('DELETE', path, config),
    post: <T = unknown>(path: string, data?: unknown, config?: RequestConfig) => request<T>('POST', path, { ...config, data }),
    put: <T = unknown>(path: string, data?: unknown, config?: RequestConfig) => request<T>('PUT', path, { ...config, data }),
    patch: <T = unknown>(path: string, data?: unknown, config?: RequestConfig) => request<T>('PATCH', path, { ...config, data }),
};

export default api;
