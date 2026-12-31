// Cầu nối IPC: window.cefQuery({ request, onSuccess, onFailure }).
// Mọi lệnh đều đi qua đây (kể cả ở chế độ mock: mock.ts cài một cefQuery giả lập).
import type { CefQueryRequest, VirexWindow } from './types';
import { t } from './i18n';

const win = window as VirexWindow;

export interface ApiError extends Error {
  code?: number;
}

function makeError(message: string, code?: number): ApiError {
  const e = new Error(message) as ApiError;
  if (code !== undefined) e.code = code;
  return e;
}

export const api = {
  /** Gọi lệnh IPC; trả về `data` khi ok:true, reject Error(error) khi ok:false. */
  call<T>(cmd: string, args: Record<string, unknown> = {}): Promise<T> {
    return new Promise<T>((resolve, reject) => {
      const cef = win.cefQuery;
      if (typeof cef !== 'function') {
        reject(makeError(t('err.noBridge')));
        return;
      }
      let settled = false;
      const req: CefQueryRequest = {
        request: JSON.stringify({ cmd, args: args ?? {} }),
        onSuccess: (response: string) => {
          if (settled) return;
          settled = true;
          try {
            const parsed = JSON.parse(response) as { ok?: boolean; data?: unknown; error?: string };
            if (parsed && parsed.ok === true) resolve(parsed.data as T);
            else reject(makeError(typeof parsed?.error === 'string' && parsed.error ? parsed.error : t('toast.error')));
          } catch {
            reject(makeError(t('err.badResponse')));
          }
        },
        onFailure: (code: number, message: string) => {
          if (settled) return;
          settled = true;
          reject(makeError(message || `IPC ${code}`, code));
        },
      };
      try {
        cef(req);
      } catch (e) {
        if (settled) return;
        settled = true;
        reject(e instanceof Error ? e : makeError(String(e)));
      }
    });
  },
};

export function hasRealBridge(): boolean {
  return typeof win.cefQuery === 'function' && win.__virexMock !== true;
}

export function errorMessage(e: unknown): string {
  if (e instanceof Error && e.message) return e.message;
  if (typeof e === 'string' && e) return e;
  return t('toast.error');
}
