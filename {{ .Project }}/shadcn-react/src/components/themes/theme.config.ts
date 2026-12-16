/**
 * Default theme that loads when no user preference is set
 * Change this value to set a different default theme
 */
export const DEFAULT_THEME = 'vercel';

export interface ThemeOption {
  name: string;
  zh: string;
  value: string;
  swatch: string;
}

export const THEMES: ThemeOption[] = [
  {
    name: 'Vercel',
    zh: '极简黑',
    value: 'vercel',
    swatch: '#18181b'
  },
  {
    name: 'Discord',
    zh: '靛蓝紫',
    value: 'discord',
    swatch: '#5865f2'
  },
  {
    name: 'Claude',
    zh: '陶土暖',
    value: 'claude',
    swatch: '#c96442'
  },
  {
    name: 'Astro Vista',
    zh: '活力橙',
    value: 'astro-vista',
    swatch: '#ea580c'
  },
  {
    name: 'Supabase',
    zh: '薄荷绿',
    value: 'supabase',
    swatch: '#3ecf8e'
  },
  {
    name: 'WhatsApp',
    zh: '青碧色',
    value: 'whatsapp',
    swatch: '#128c7e'
  },
  {
    name: 'Light Green',
    zh: '翠绿色',
    value: 'light-green',
    swatch: '#22a047'
  },
  {
    name: 'Mono',
    zh: '极简灰',
    value: 'mono',
    swatch: '#71717a'
  },
  {
    name: 'Notebook',
    zh: '手账纸',
    value: 'notebook',
    swatch: '#6b7280'
  },
  {
    name: 'Zen',
    zh: '禅意石',
    value: 'zen',
    swatch: '#57534e'
  }
];

export const QUICK_THEMES: ThemeOption[] = THEMES.slice(0, 7);
