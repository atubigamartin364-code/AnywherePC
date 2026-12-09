create or replace function public.examguard_normalize_roster_identity()
returns trigger language plpgsql set search_path=public
as $roster_normalize$
begin
  new.matrix_number:=upper(trim(new.matrix_number));
  new.full_name:=trim(new.full_name);
  return new;
end;
$roster_normalize$;
drop trigger if exists examguard_normalize_roster_identity on public.examguard_roster;
create trigger examguard_normalize_roster_identity before insert or update on public.examguard_roster
for each row execute function public.examguard_normalize_roster_identity();
