-- sale_kudos.user_id -> profiles made a second path between sales and profiles (through
-- sale_kudos), so the API could no longer tell which one `sales?select=profiles(...)` meant,
-- and Pulse's Live activity failed to load. Point the giver at auth.users instead: same people,
-- one path. Applied live Dec 1 2026 right after 0019.
alter table public.sale_kudos drop constraint if exists sale_kudos_user_id_fkey;
alter table public.sale_kudos add constraint sale_kudos_user_id_fkey foreign key (user_id) references auth.users (id) on delete cascade;
alter table public.culture_reactions drop constraint if exists culture_reactions_user_id_fkey;
alter table public.culture_reactions add constraint culture_reactions_user_id_fkey foreign key (user_id) references auth.users (id) on delete cascade;
notify pgrst, 'reload schema';
