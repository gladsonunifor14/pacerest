/// <reference types="vite/client" />
interface ImportMetaEnv {
  readonly VITE_SUPABASE_URL?: string;
  readonly VITE_SUPABASE_ANON_KEY?: string;
  readonly VITE_ENABLE_WHATSAPP_OTP?: string;
  readonly VITE_ENABLE_GARMIN_API?: string;
}
