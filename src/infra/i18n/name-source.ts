// Supabase address and public key used by the browser to load database translations.
export const SB_URL: string | undefined = process.env.NEXT_PUBLIC_SUPABASE_URL
export const SB_KEY: string | undefined =
  process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY || process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY
