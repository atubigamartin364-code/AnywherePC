do $$
declare
  r record;
  v_using text;
  v_check text;
  v_sql text;
  v_marker constant text := '__APC_AUTH_UID_INITPLAN__';
begin
  for r in
    select schemaname, tablename, policyname, qual, with_check
    from pg_catalog.pg_policies
    where schemaname = 'public'
      and (coalesce(qual,'') like '%auth.uid()%' or coalesce(with_check,'') like '%auth.uid()%')
  loop
    v_using := r.qual;
    v_check := r.with_check;
    if v_using is not null then
      v_using := replace(v_using, '( SELECT auth.uid() AS uid)', v_marker);
      v_using := replace(v_using, 'auth.uid()', '(select auth.uid())');
      v_using := replace(v_using, v_marker, '( SELECT auth.uid() AS uid)');
    end if;
    if v_check is not null then
      v_check := replace(v_check, '( SELECT auth.uid() AS uid)', v_marker);
      v_check := replace(v_check, 'auth.uid()', '(select auth.uid())');
      v_check := replace(v_check, v_marker, '( SELECT auth.uid() AS uid)');
    end if;
    v_sql := pg_catalog.format('alter policy %I on %I.%I', r.policyname, r.schemaname, r.tablename);
    if v_using is not null then v_sql := v_sql || pg_catalog.format(' using (%s)', v_using); end if;
    if v_check is not null then v_sql := v_sql || pg_catalog.format(' with check (%s)', v_check); end if;
    execute v_sql;
  end loop;
end $$;
