// Supabase Edge Function: the public key browsers need to turn on notifications (Web Push).
// Signed-in people only (verify_jwt). Makes the app's VAPID key pair the first time it's asked
// for and keeps it in the database (../_shared/push.ts); only the public half ever leaves.
import { createClient } from 'npm:@supabase/supabase-js@2';

import { vapidKeys } from '../_shared/push.ts';

const CORS = {
  'access-control-allow-origin': '*',
  'access-control-allow-headers': 'authorization, x-client-info, apikey, content-type',
};

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS });
  const db = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, {
    auth: { persistSession: false },
  });
  try {
    const { public_key } = await vapidKeys(db);
    return Response.json({ publicKey: public_key }, { headers: CORS });
  } catch (e) {
    return Response.json({ error: String(e) }, { status: 500, headers: CORS });
  }
});
