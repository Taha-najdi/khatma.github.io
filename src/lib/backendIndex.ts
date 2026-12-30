import type { Backend } from './backend';
import { createLocalBackend } from './localBackend';
import { createSupabaseBackend } from './supabaseBackend';

const supabaseUrl = (import.meta.env.VITE_SUPABASE_URL as string | undefined)?.trim();
const supabaseAnonKey = (import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined)?.trim();

/** Supabase mode is enabled when the public project URL and anon key are configured. */
export const isSupabaseConfigured = Boolean(supabaseUrl && supabaseAnonKey);

export const backend: Backend = isSupabaseConfigured
  ? createSupabaseBackend(supabaseUrl as string, supabaseAnonKey as string)
  : createLocalBackend();

export const backendMode: 'local' | 'supabase' = backend.mode;
