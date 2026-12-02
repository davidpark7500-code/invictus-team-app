-- 0025: tell the admins when someone sends feedback (notify-content handles { table: 'feedback' }).
create or replace function private.on_feedback() returns trigger
  language plpgsql security definer set search_path = '' as $$
begin
  perform private.call_function('notify-content', jsonb_build_object('table', 'feedback', 'id', new.id));
  return new;
end;
$$;
drop trigger if exists on_feedback on public.feedback;
create trigger on_feedback after insert on public.feedback
  for each row execute function private.on_feedback();
