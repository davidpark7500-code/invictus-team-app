// Supabase Edge Function: keep this app's Leaderboard in step with Pulse Leaderboard
// (the old Pulse Board project) while the team switches over.
//
// Runs every 5 minutes from pg_cron (migration 0016) and does what
// scripts/copy-pulse-data.mjs --apply does, one way, old -> new:
// - new Pulse people become accounts here (with their photo and name);
// - Pulse logins carry over for accounts that haven't signed in to this app yet
//   (import_login_hash only touches those), so a changed password follows;
// - new Pulse sales are copied (legacy_id = the old sale's id, so nothing is copied twice);
// - a Pulse sale that was undone within the last 2 days is removed here too.
// Profiles that already exist here are never overwritten: people edit them in this app now.
//
// The old project is only READ. Its service-role key is the OLD_SERVICE_ROLE_KEY secret,
// which the owner pastes into the dashboard (Edge Functions > Secrets); until then the
// function does nothing. The caller proves itself with the shared secret in
// "x-notify-secret" (private.call_function sends it). POST {"dry": true} reports counts only.
import { createClient, type SupabaseClient } from 'npm:@supabase/supabase-js@2';

const OLD_URL = 'https://popwjvdtkznhaudsogso.supabase.co';
const UNDO_WINDOW_MS = 2 * 24 * 60 * 60 * 1000;
const MAX_REMOVALS_PER_RUN = 20; // a bad read of the old project must never empty the board

const opts = { auth: { persistSession: false, autoRefreshToken: false } };

async function allUsers(db: SupabaseClient) {
  const out: { id: string; email?: string }[] = [];
  for (let page = 1; ; page++) {
    const { data, error } = await db.auth.admin.listUsers({ page, perPage: 1000 });
    if (error) throw new Error(`list users: ${error.message}`);
    out.push(...data.users);
    if (data.users.length < 1000) return out;
  }
}

async function allRows<T>(db: SupabaseClient, table: string, columns: string): Promise<T[]> {
  const out: T[] = [];
  for (let from = 0; ; from += 1000) {
    const { data, error } = await db.from(table).select(columns).order('id').range(from, from + 999);
    if (error) throw new Error(`read ${table}: ${error.message}`);
    out.push(...(data as T[]));
    if (data.length < 1000) return out;
  }
}

type OldProfile = {
  id: string;
  full_name: string | null;
  role: string | null;
  notify_membership: boolean | null;
  notify_order: boolean | null;
  welcomed_at: string | null;
  photo_url: string | null;
};
type OldSale = { id: string; user_id: string; kind: string; sale_date: string; created_at: string; notified_at: string | null };

Deno.serve(async (req) => {
  const newDb = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, opts);
  const { data: ok } = await newDb.rpc('notify_secret_ok', { secret: req.headers.get('x-notify-secret') ?? '' });
  if (ok !== true) return new Response('forbidden', { status: 403 });

  const oldKey = Deno.env.get('OLD_SERVICE_ROLE_KEY');
  if (!oldKey) return Response.json({ skipped: 'OLD_SERVICE_ROLE_KEY is not set' });
  const oldDb = createClient(OLD_URL, oldKey, opts); // READ ONLY: never insert/update/delete/upload here

  const body = await req.json().catch(() => ({}));
  const dry = body?.dry === true;
  const report: Record<string, unknown> = { dry };

  try {
    // 1. People
    const [oldUsers, newUsers, oldProfiles] = await Promise.all([
      allUsers(oldDb),
      allUsers(newDb),
      allRows<OldProfile>(oldDb, 'profiles', 'id, full_name, role, notify_membership, notify_order, welcomed_at, photo_url'),
    ]);
    const profileOf = new Map(oldProfiles.map((p) => [p.id, p]));
    const newByEmail = new Map(newUsers.filter((u) => u.email).map((u) => [u.email!.toLowerCase(), u.id]));
    const idMap = new Map<string, string>(); // old user id -> new user id
    const created: string[] = [];

    for (const u of oldUsers) {
      if (!u.email) continue;
      const email = u.email.toLowerCase();
      const existing = newByEmail.get(email);
      if (existing) {
        idMap.set(u.id, existing);
        continue;
      }
      const p = profileOf.get(u.id);
      created.push(p?.full_name ?? email.split('@')[0]);
      if (dry) continue;

      const invite = await newDb.rpc('invite_email', { p_email: email });
      if (invite.error) throw new Error(`invite: ${invite.error.message}`);
      const { data, error } = await newDb.auth.admin.createUser({
        email,
        email_confirm: true,
        app_metadata: { invited: true },
        user_metadata: { full_name: p?.full_name ?? email.split('@')[0] },
      });
      if (error) throw new Error(`create account: ${error.message}`);
      const newId = data.user.id;
      idMap.set(u.id, newId);

      // Profile details and photo, for new accounts only.
      if (p) {
        let photoUrl: string | null = null;
        const path = decodeURIComponent(p.photo_url?.split('/object/public/avatars/')[1]?.split('?')[0] ?? '');
        if (path) {
          const { data: blob } = await oldDb.storage.from('avatars').download(path);
          if (blob) {
            const dest = `${newId}/${path.split('/').pop()}`;
            const up = await newDb.storage.from('avatars').upload(dest, blob, { upsert: true, contentType: blob.type || 'image/jpeg' });
            if (!up.error) photoUrl = newDb.storage.from('avatars').getPublicUrl(dest).data.publicUrl;
          }
        }
        await newDb
          .from('profiles')
          .update({
            full_name: p.full_name,
            notify_membership: p.notify_membership,
            notify_order: p.notify_order,
            welcomed_at: p.welcomed_at,
            role: p.role === 'admin' ? 'admin' : 'member',
            ...(photoUrl ? { photo_url: photoUrl } : {}),
          })
          .eq('id', newId);
      }
    }
    report.newPeople = created;

    // 2. Logins. Hashes go database to database and are never logged or returned.
    const { data: logins, error: loginError } = await oldDb.rpc('export_login_hashes');
    if (loginError) throw new Error(`read logins: ${loginError.message}`);
    let loginsUpdated = 0;
    if (!dry) {
      for (const l of logins as { email: string; password_hash: string }[]) {
        const { data: changed, error } = await newDb.rpc('import_login_hash', { p_email: l.email, p_hash: l.password_hash });
        if (error) throw new Error(`carry login: ${error.message}`);
        if (changed) loginsUpdated++;
      }
    }
    report.loginsChecked = (logins as unknown[]).length;
    report.loginsUpdated = dry ? 'n/a (dry run)' : loginsUpdated;

    // 3. Sales
    const [oldSales, copied] = await Promise.all([
      allRows<OldSale>(oldDb, 'sales', 'id, user_id, kind, sale_date, created_at, notified_at'),
      allRows<{ id: string; legacy_id: string | null; created_at: string }>(newDb, 'sales', 'id, legacy_id, created_at'),
    ]);
    const oldIds = new Set(oldSales.map((s) => s.id));
    const done = new Set(copied.map((s) => s.legacy_id).filter(Boolean));
    const todo = oldSales.filter((s) => !done.has(s.id) && idMap.has(s.user_id));
    const rows = todo.map((s) => ({
      legacy_id: s.id,
      user_id: idMap.get(s.user_id)!,
      kind: s.kind,
      sale_date: s.sale_date,
      created_at: s.created_at,
      notified_at: s.notified_at ?? s.created_at, // Pulse already sent its own alert
    }));
    if (!dry && rows.length) {
      const { error } = await newDb.from('sales').upsert(rows, { onConflict: 'legacy_id', ignoreDuplicates: true });
      if (error) throw new Error(`copy sales: ${error.message}`);
    }
    report.salesCopied = rows.length;

    // Undone on Pulse: only recent copies, and only a few per run.
    const cutoff = Date.now() - UNDO_WINDOW_MS;
    const gone = oldSales.length
      ? copied.filter((s) => s.legacy_id && !oldIds.has(s.legacy_id) && new Date(s.created_at).getTime() > cutoff)
      : [];
    if (gone.length > MAX_REMOVALS_PER_RUN) throw new Error(`${gone.length} recent sales missing on Pulse; not removing any`);
    if (!dry && gone.length) {
      const { error } = await newDb.from('sales').delete().in('id', gone.map((s) => s.id));
      if (error) throw new Error(`remove undone sales: ${error.message}`);
    }
    report.salesRemoved = gone.length;

    console.log('sync-pulse', JSON.stringify(report));
    return Response.json(report);
  } catch (e) {
    const message = e instanceof Error ? e.message : String(e);
    console.error('sync-pulse failed:', message);
    return Response.json({ ...report, error: message }, { status: 500 });
  }
});
