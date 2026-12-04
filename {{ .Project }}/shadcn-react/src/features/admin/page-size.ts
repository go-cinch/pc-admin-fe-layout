'use client';
import { usePreferences } from '@/features/preferences/context';

export function useDefaultPageSize() {
  const { settings } = usePreferences();
  const size = settings.custom?.default_table_size;
  return typeof size === 'number' ? size : 20;
}
