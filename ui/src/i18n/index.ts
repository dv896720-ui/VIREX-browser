// Bộ từ điển tập trung. Mọi chuỗi giao diện đi qua t(key). `vi` mặc định, `en` đầy đủ; `ja`/`zh` chỉ cần khai báo.
import type { Language } from '../types';
import { viCore } from './vi_core';
import { viPages } from './vi_pages';
import { enCore } from './en_core';
import { enPages } from './en_pages';

export type I18nKey = keyof typeof viCore | keyof typeof viPages;
export type Dict = Record<I18nKey, string>;

const vi: Dict = { ...viCore, ...viPages };
const en: Dict = { ...enCore, ...enPages };

// ja/zh: cấu trúc sẵn sàng; chưa có bản dịch thì fallback sang tiếng Anh rồi tiếng Việt.
const ja: Partial<Dict> = {};
const zh: Partial<Dict> = {};

const DICTS: Record<Language, Partial<Dict>> = { vi, en, ja, zh };
const FALLBACK: Record<Language, Language[]> = {
  vi: ['vi'],
  en: ['en', 'vi'],
  ja: ['ja', 'en', 'vi'],
  zh: ['zh', 'en', 'vi'],
};

let current: Language = 'vi';

export function setLang(lang: Language): void {
  current = lang in DICTS ? lang : 'vi';
  if (typeof document !== 'undefined') document.documentElement.lang = current === 'en' ? 'en' : 'vi';
}

export function getLang(): Language {
  return current;
}

export function langTag(lang: Language = current): string {
  return lang === 'en' ? 'en-US' : 'vi-VN';
}

/** Dịch khoá `key`; thay tham số dạng {ten}. */
export function t(key: I18nKey | (string & {}), params?: Record<string, string | number>): string {
  let s: string | undefined;
  for (const l of FALLBACK[current] ?? ['vi']) {
    const d = DICTS[l];
    if (d && typeof d[key as I18nKey] === 'string') {
      s = d[key as I18nKey];
      break;
    }
  }
  if (s === undefined) s = key;
  if (params) {
    for (const [k, v] of Object.entries(params)) s = s.split('{' + k + '}').join(String(v));
  }
  return s;
}

export function hasKey(key: string): boolean {
  return typeof (vi as Record<string, string>)[key] === 'string';
}
