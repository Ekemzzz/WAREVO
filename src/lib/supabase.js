import { createClient } from '@supabase/supabase-js'

const supabaseUrl = import.meta.env.VITE_SUPABASE_URL
const supabaseAnonKey = import.meta.env.VITE_SUPABASE_ANON_KEY

// True when both Supabase env vars are present. 
export const isSupabaseConfigured = Boolean(supabaseUrl && supabaseAnonKey)


//  Shared Supabase client (browser-safe anon key, session persistence on).

//  `null` until .env is configured — this keeps the scaffold runnable before
//  the Supabase project exists. Data services should check
//  `isSupabaseConfigured` before querying and degrade gracefully.
 
export const supabase = isSupabaseConfigured
  ? createClient(supabaseUrl, supabaseAnonKey, {
      auth: {
        persistSession: true,
        autoRefreshToken: true,
      },
    })
  : null

if (!isSupabaseConfigured && import.meta.env.DEV) {
  console.warn(
    '[WAREVO] Supabase not configured, running in demo mode. ' +
      'Copy .env.example to .env and set VITE_SUPABASE_URL + VITE_SUPABASE_ANON_KEY.',
  )
}
