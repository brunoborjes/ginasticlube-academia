import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

const SUPABASE_URL = 'https://kwoyixclphfbdzciwhyh.supabase.co';
const SUPABASE_ANON_KEY = 'sb_publishable_cJAUFluQqusUO7bhyqXxCw_y04z2ROO';

export const supabase = createClient(SUPABASE_URL, SUPABASE_ANON_KEY);


