-- Safe institution staff invitation acceptance. The invite is bound to the invited email.
create or replace function public.accept_organization_invitation(p_invite_token uuid)
returns uuid
language plpgsql
security definer
set search_path=public,auth
as $$
declare
  v_invitation public.organization_invitations%rowtype;
  v_email text;
begin
  if auth.uid() is null then raise exception 'Authentication required'; end if;
  select email into v_email from auth.users where id=auth.uid();
  if v_email is null then raise exception 'Signed-in account email is unavailable'; end if;

  select * into v_invitation
  from public.organization_invitations
  where invite_token=p_invite_token
    and accepted_at is null
    and expires_at>now()
  for update;

  if not found then raise exception 'Invitation is invalid, expired or already used'; end if;
  if lower(trim(v_invitation.email))<>lower(trim(v_email)) then
    raise exception 'Sign in using the email address that received this invitation';
  end if;

  insert into public.organization_members(organization_id,user_id,role)
  values(v_invitation.organization_id,auth.uid(),v_invitation.role)
  on conflict(organization_id,user_id) do nothing;

  update public.organization_invitations set accepted_at=now() where id=v_invitation.id;
  return v_invitation.organization_id;
end;
$$;
revoke all on function public.accept_organization_invitation(uuid) from public,anon;
grant execute on function public.accept_organization_invitation(uuid) to authenticated;
