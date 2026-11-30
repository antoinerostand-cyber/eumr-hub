-- 011 Distinguish the two owner contexts:
--   app.is_owner_session()   – the LOGIN role is the owner (migrations, importer, maintenance)
--   app.in_trusted_function() – code is running inside an owner-defined SECURITY DEFINER function
-- The user-row guard must allow trusted functions (e.g. accept_invitation activates an invited user).
create function app.in_trusted_function() returns boolean language sql stable as $$
  select current_user = (select r.rolname from pg_namespace n join pg_roles r on r.oid = n.nspowner where n.nspname = 'app')
$$;

create or replace function app.users_guard() returns trigger language plpgsql as $$
begin
  if not app.is_owner_session() and not app.in_trusted_function() and not app.has_role('admin') then
    if new.email is distinct from old.email or new.status is distinct from old.status
       or new.affiliation is distinct from old.affiliation or new.mfa_enabled is distinct from old.mfa_enabled then
      raise exception 'only administrators can change account status, e-mail or affiliation';
    end if;
  end if;
  if new.id = '00000000-0000-0000-0000-000000000001'::uuid and new.status <> 'system' then
    raise exception 'system principal cannot be activated';
  end if;
  return new;
end $$;
