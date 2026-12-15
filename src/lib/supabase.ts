import { createClient, type SupabaseClient } from '@supabase/supabase-js';

const rawUrl = (import.meta.env.VITE_SUPABASE_URL ?? '').trim();
const rawAnonKey = (import.meta.env.VITE_SUPABASE_ANON_KEY ?? '').trim();

const isPlaceholder = (value: string): boolean =>
  value.length === 0 || value.toUpperCase().startsWith('DUMMY_');

export const isSupabaseConfigured: boolean =
  rawUrl.startsWith('https://') && !isPlaceholder(rawAnonKey);

if (isSupabaseConfigured && typeof document !== 'undefined') {
  try {
    const origin = new URL(rawUrl).origin;
    if (!document.querySelector(`link[rel="preconnect"][href="${origin}"]`)) {
      const link = document.createElement('link');
      link.rel = 'preconnect';
      link.href = origin;
      link.crossOrigin = '';
      document.head.appendChild(link);
    }
  } catch {
    // Ignore malformed URL
  }
}

export const supabase: SupabaseClient | null = isSupabaseConfigured
  ? createClient(rawUrl, rawAnonKey, {
      auth: {
        persistSession: true,
        autoRefreshToken: true,
        detectSessionInUrl: false,
      },
    })
  : null;
