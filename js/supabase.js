import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

const SUPABASE_URL = 'COLE_SUA_PROJECT_URL_AQUI';
const SUPABASE_ANON_KEY = 'COLE_SUA_ANON_PUBLIC_KEY_AQUI';

export const supabase = createClient(SUPABASE_URL, SUPABASE_ANON_KEY);
