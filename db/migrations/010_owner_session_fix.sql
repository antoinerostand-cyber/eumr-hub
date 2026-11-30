-- 010 Security fix: inside SECURITY DEFINER functions current_user is the owner, so the owner-session
-- check must use the LOGIN role (session_user). Otherwise the closed-month guard was bypassed.
create or replace function app.is_owner_session() returns boolean
language sql stable as $$
  select session_user = (select r.rolname from pg_namespace n join pg_roles r on r.oid = n.nspowner where n.nspname = 'app')
$$;
