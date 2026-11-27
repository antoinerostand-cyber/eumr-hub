-- 001 Foundation: identity, record envelope, permissions, vocabularies, import staging, audit.
-- Placeholders :app_role and :public_role are substituted by scripts/migrate.ts.

create schema app;
create schema pub;
revoke all on schema app from public;
revoke all on schema pub from public;
grant usage on schema app to :app_role;
grant usage on schema pub to :public_role;

-- ---------------------------------------------------------------- session context
create function app.current_user_id() returns uuid
language sql stable as $$
  select nullif(current_setting('app.user_id', true), '')::uuid
$$;

-- true when the session runs as the schema owner (migrations, importer, maintenance)
create function app.is_owner_session() returns boolean
language sql stable as $$
  select current_user = (select r.rolname from pg_namespace n join pg_roles r on r.oid = n.nspowner where n.nspname = 'app')
$$;

-- ---------------------------------------------------------------- identity
create table app.users (
  id uuid primary key default gen_random_uuid(),
  email text not null,
  display_name text not null,
  affiliation text,                      -- free text; affiliation never grants access
  status text not null default 'invited' check (status in ('invited','active','disabled','system')),
  mfa_enabled boolean not null default false,
  created_at timestamptz not null default now()
);
create unique index users_email_uq on app.users (lower(email));

-- credentials and sessions are never readable by the application role directly
create table app.user_credentials (
  user_id uuid primary key references app.users(id) on delete cascade,
  password_hash text not null,
  updated_at timestamptz not null default now()
);

create table app.sessions (
  token_hash text primary key,
  user_id uuid not null references app.users(id) on delete cascade,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null,
  last_seen_at timestamptz not null default now()
);
create index sessions_user_idx on app.sessions(user_id);

create table app.invitations (
  id uuid primary key default gen_random_uuid(),
  token_hash text not null unique,
  user_id uuid not null references app.users(id) on delete cascade,
  created_by uuid references app.users(id),
  created_at timestamptz not null default now(),
  expires_at timestamptz not null,
  accepted_at timestamptz
);

create table app.role_grants (
  user_id uuid not null references app.users(id) on delete cascade,
  role text not null check (role in ('admin','coordinator','researcher','reviewer','publisher','contributor','importer')),
  granted_by uuid references app.users(id),
  granted_at timestamptz not null default now(),
  primary key (user_id, role)
);

create table app.groups (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique,
  name text not null,
  kind text not null default 'team' check (kind in ('team','community','organisation','restricted')),
  description text,
  created_at timestamptz not null default now()
);

create table app.group_members (
  group_id uuid not null references app.groups(id) on delete cascade,
  user_id uuid not null references app.users(id) on delete cascade,
  added_by uuid references app.users(id),
  added_at timestamptz not null default now(),
  primary key (group_id, user_id)
);
create index group_members_user_idx on app.group_members(user_id);

-- System principal used for imported records. Cannot log in (no credentials, status=system).
insert into app.users(id, email, display_name, status)
values ('00000000-0000-0000-0000-000000000001', 'import@system.local', 'Workbook import (system)', 'system');

create function app.has_role(p_role text) returns boolean
language sql stable security definer set search_path = app, pg_temp as $$
  select exists (
    select 1 from app.role_grants g join app.users u on u.id = g.user_id
    where g.user_id = app.current_user_id() and g.role = p_role and u.status = 'active')
$$;

create function app.is_active_user() returns boolean
language sql stable security definer set search_path = app, pg_temp as $$
  select exists (select 1 from app.users where id = app.current_user_id() and status = 'active')
$$;

-- ---------------------------------------------------------------- record envelope
-- Every content-bearing row (including link rows) has exactly one envelope row.
create table app.records (
  id uuid primary key default gen_random_uuid(),
  record_type text not null,
  owner_user_id uuid not null references app.users(id),
  access_level text not null default 'internal' check (access_level in ('internal','community','restricted')),
  review_status text not null default 'draft',
  publication_state text not null default 'not_proposed',
  attribution_permission text not null default 'not_granted' check (attribution_permission in ('not_granted','granted','not_applicable')),
  derived_publication_permission text not null default 'not_granted' check (derived_publication_permission in ('not_granted','granted','not_applicable')),
  contains_personal_data boolean not null default false,
  archived boolean not null default false,
  -- provenance
  import_key text,
  import_batch_id uuid,
  source_sheet text,
  source_row integer,
  source_values jsonb,
  import_hash text,
  locally_modified boolean not null default false,
  created_at timestamptz not null default now(),
  created_by uuid references app.users(id),
  updated_at timestamptz not null default now(),
  updated_by uuid references app.users(id),
  unique (record_type, import_key)
);
create index records_owner_idx on app.records(owner_user_id);

create table app.record_permissions (
  id uuid primary key default gen_random_uuid(),
  record_id uuid not null references app.records(id) on delete cascade,
  user_id uuid references app.users(id) on delete cascade,
  group_id uuid references app.groups(id) on delete cascade,
  level smallint not null check (level between 1 and 3), -- 1 read, 2 edit, 3 manage
  granted_by uuid references app.users(id),
  granted_at timestamptz not null default now(),
  expires_at timestamptz,
  check ((user_id is null) <> (group_id is null))
);
create unique index record_permissions_user_uq on app.record_permissions(record_id, user_id) where user_id is not null;
create unique index record_permissions_group_uq on app.record_permissions(record_id, group_id) where group_id is not null;
create index record_permissions_record_idx on app.record_permissions(record_id);

-- Effective level of the current user on a record: 0 none, 1 read, 2 edit, 3 manage.
-- Deny by default. Roles (admin, coordinator...) never confer content access.
create function app.access_level(rid uuid) returns integer
language sql stable security definer set search_path = app, pg_temp as $$
  select case
    when rid is null or app.current_user_id() is null or not app.is_active_user() then 0
    else coalesce((
      select max(l) from (
        select 3 as l from app.records r
          where r.id = rid and r.owner_user_id = app.current_user_id()
        union all
        select p.level from app.record_permissions p
          where p.record_id = rid and p.user_id = app.current_user_id()
            and (p.expires_at is null or p.expires_at > now())
        union all
        select p.level from app.record_permissions p
          join app.group_members m on m.group_id = p.group_id
          where p.record_id = rid and m.user_id = app.current_user_id()
            and (p.expires_at is null or p.expires_at > now())
      ) s), 0)
  end
$$;

create function app.can_read(rid uuid) returns boolean language sql stable as $$ select app.access_level(rid) >= 1 $$;
create function app.can_edit(rid uuid) returns boolean language sql stable as $$ select app.access_level(rid) >= 2 $$;
create function app.can_manage(rid uuid) returns boolean language sql stable as $$ select app.access_level(rid) >= 3 $$;
-- for optional foreign keys: null endpoint does not block
create function app.can_read_opt(rid uuid) returns boolean language sql stable as $$ select rid is null or app.access_level(rid) >= 1 $$;

create function app.is_group_member(p_group uuid) returns boolean
language sql stable security definer set search_path = app, pg_temp as $$
  select exists (select 1 from app.group_members where group_id = p_group and user_id = app.current_user_id())
$$;

create function app.users_guard() returns trigger language plpgsql as $$
begin
  if not app.is_owner_session() and not app.has_role('admin') then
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
create trigger users_bu before update on app.users for each row execute function app.users_guard();

create function app.can_create() returns boolean
language sql stable as $$
  select app.has_role('researcher') or app.has_role('coordinator') or app.has_role('reviewer')
      or app.has_role('publisher') or app.has_role('contributor')
$$;

-- ---------------------------------------------------------------- controlled vocabularies
create table app.vocab_terms (
  vocab text not null,
  code text not null,
  label text not null,
  definition text,
  sort_order integer not null default 0,
  active boolean not null default true,
  primary key (vocab, code)
);

create table app.vocab_mappings (
  vocab text not null,
  raw_value text not null,
  code text not null,
  note text,
  primary key (vocab, raw_value),
  foreign key (vocab, code) references app.vocab_terms(vocab, code)
);

create function app.vocab_ok(p_vocab text, p_code text) returns boolean
language sql stable as $$
  select p_code is null or exists (select 1 from app.vocab_terms where vocab = p_vocab and code = p_code)
$$;
create function app.vocab_all_ok(p_vocab text, p_codes text[]) returns boolean
language sql stable as $$
  select p_codes is null or not exists (
    select 1 from unnest(p_codes) c where not exists (select 1 from app.vocab_terms t where t.vocab = p_vocab and t.code = c))
$$;

alter table app.records add constraint records_review_status_vocab check (app.vocab_ok('review_status', review_status));
alter table app.records add constraint records_publication_state_vocab check (app.vocab_ok('publication_state', publication_state));

-- ---------------------------------------------------------------- human-facing codes (never recycled)
create table app.code_counters (prefix text primary key, next_value integer not null);

create function app.next_code(p_prefix text, p_width integer, p_sep text default '-') returns text
language plpgsql security definer set search_path = app, pg_temp as $$
declare v integer;
begin
  insert into app.code_counters(prefix, next_value) values (p_prefix, 1)
    on conflict (prefix) do nothing;
  update app.code_counters set next_value = next_value + 1 where prefix = p_prefix returning next_value - 1 into v;
  return p_prefix || p_sep || lpad(v::text, p_width, '0');
end $$;

-- ---------------------------------------------------------------- import staging (importing team only)
create table app.import_batches (
  id uuid primary key default gen_random_uuid(),
  file_name text not null,
  checksum text not null,
  mode text not null check (mode in ('dry_run','commit')),
  status text not null default 'running' check (status in ('running','completed','failed')),
  started_at timestamptz not null default now(),
  finished_at timestamptz,
  operator text,
  summary jsonb
);

create table app.import_rows (
  batch_id uuid not null references app.import_batches(id) on delete cascade,
  sheet text not null,
  row_number integer not null,
  raw jsonb not null,
  outcome text not null,
  primary key (batch_id, sheet, row_number)
);

create table app.import_log (
  id bigserial primary key,
  batch_id uuid not null references app.import_batches(id) on delete cascade,
  severity text not null check (severity in ('info','warning','error')),
  sheet text,
  row_number integer,
  record_key text,
  code text not null,
  message text not null
);

-- ---------------------------------------------------------------- audit and revisions (append-only)
create table app.audit_events (
  id bigserial primary key,
  at timestamptz not null default now(),
  actor_id uuid,
  action text not null,
  record_type text,
  record_id uuid,
  details jsonb       -- metadata only; never record bodies or secrets
);
create index audit_record_idx on app.audit_events(record_id);

create table app.revisions (
  id bigserial primary key,
  record_id uuid not null references app.records(id),
  table_name text not null,
  at timestamptz not null default now(),
  actor_id uuid,
  old_row jsonb,
  new_row jsonb
);
create index revisions_record_idx on app.revisions(record_id);

create function app.forbid_mutation() returns trigger language plpgsql as $$
begin raise exception '% is append-only', tg_table_name; end $$;
create trigger audit_append_only before update or delete on app.audit_events for each row execute function app.forbid_mutation();
create trigger revisions_append_only before update or delete on app.revisions for each row execute function app.forbid_mutation();

create function app.log_event(p_action text, p_record_type text default null, p_record_id uuid default null, p_details jsonb default null)
returns void language sql security definer set search_path = app, pg_temp as $$
  insert into app.audit_events(actor_id, action, record_type, record_id, details)
  values (app.current_user_id(), p_action, p_record_type, p_record_id, p_details)
$$;

-- envelope triggers
create function app.records_before_insert() returns trigger language plpgsql as $$
begin
  if not app.is_owner_session() then
    new.created_by := app.current_user_id();
    new.updated_by := app.current_user_id();
    new.owner_user_id := app.current_user_id();
    new.import_key := null; new.import_batch_id := null; new.import_hash := null;
    new.source_sheet := null; new.source_row := null; new.source_values := null;
  end if;
  return new;
end $$;
create trigger records_bi before insert on app.records for each row execute function app.records_before_insert();

create function app.records_before_update() returns trigger language plpgsql as $$
begin
  if not app.is_owner_session() then
    if new.owner_user_id is distinct from old.owner_user_id
       or new.access_level is distinct from old.access_level
       or new.attribution_permission is distinct from old.attribution_permission
       or new.derived_publication_permission is distinct from old.derived_publication_permission then
      if not app.can_manage(old.id) then
        raise exception 'manage permission required to change ownership or disclosure settings';
      end if;
    end if;
    if new.import_key is distinct from old.import_key or new.import_hash is distinct from old.import_hash
       or new.source_values is distinct from old.source_values or new.record_type is distinct from old.record_type then
      raise exception 'provenance fields are immutable';
    end if;
    if new.publication_state is distinct from old.publication_state then
      raise exception 'publication state changes only through the publication workflow';
    end if;
  end if;
  new.updated_at := now();
  return new;
end $$;
create trigger records_bu before update on app.records for each row execute function app.records_before_update();

create function app.records_after_insert() returns trigger language plpgsql security definer set search_path = app, pg_temp as $$
begin
  insert into app.audit_events(actor_id, action, record_type, record_id)
  values (app.current_user_id(), 'record.create', new.record_type, new.id);
  return new;
end $$;
create trigger records_ai after insert on app.records for each row execute function app.records_after_insert();

-- revision tracking for content tables (attached per table in 002)
create function app.track_revision() returns trigger language plpgsql security definer set search_path = app, pg_temp as $$
declare actor uuid := app.current_user_id();
begin
  if to_jsonb(old) = to_jsonb(new) then return new; end if;
  insert into app.revisions(record_id, table_name, actor_id, old_row, new_row)
  values (new.id, tg_table_name, actor, to_jsonb(old), to_jsonb(new));
  update app.records set updated_at = now(), updated_by = actor,
    locally_modified = locally_modified or (actor is distinct from '00000000-0000-0000-0000-000000000001'::uuid)
  where id = new.id;
  insert into app.audit_events(actor_id, action, record_type, record_id, details)
  values (actor, 'record.update', tg_table_name, new.id,
          jsonb_build_object('changed_fields', (
            select coalesce(jsonb_agg(k), '[]'::jsonb) from jsonb_object_keys(to_jsonb(new)) k
            where to_jsonb(new)->k is distinct from to_jsonb(old)->k and k <> 'fts')));
  return new;
end $$;

create function app.permission_audit() returns trigger language plpgsql security definer set search_path = app, pg_temp as $$
begin
  if tg_op = 'INSERT' then
    insert into app.audit_events(actor_id, action, record_id, details)
    values (app.current_user_id(), 'permission.grant', new.record_id,
            jsonb_build_object('user_id', new.user_id, 'group_id', new.group_id, 'level', new.level));
    return new;
  elsif tg_op = 'UPDATE' then
    insert into app.audit_events(actor_id, action, record_id, details)
    values (app.current_user_id(), 'permission.change', new.record_id,
            jsonb_build_object('user_id', new.user_id, 'group_id', new.group_id, 'from', old.level, 'to', new.level));
    return new;
  else
    insert into app.audit_events(actor_id, action, record_id, details)
    values (app.current_user_id(), 'permission.revoke', old.record_id,
            jsonb_build_object('user_id', old.user_id, 'group_id', old.group_id, 'level', old.level));
    return old;
  end if;
end $$;
create trigger record_permissions_audit after insert or update or delete on app.record_permissions
  for each row execute function app.permission_audit();

create function app.membership_audit() returns trigger language plpgsql security definer set search_path = app, pg_temp as $$
begin
  insert into app.audit_events(actor_id, action, details)
  values (app.current_user_id(), case when tg_op = 'INSERT' then 'group.member_add' else 'group.member_remove' end,
          jsonb_build_object('group_id', coalesce(new.group_id, old.group_id), 'user_id', coalesce(new.user_id, old.user_id)));
  return coalesce(new, old);
end $$;
create trigger group_members_audit after insert or delete on app.group_members for each row execute function app.membership_audit();

create function app.role_audit() returns trigger language plpgsql security definer set search_path = app, pg_temp as $$
begin
  insert into app.audit_events(actor_id, action, details)
  values (app.current_user_id(), case when tg_op = 'INSERT' then 'role.grant' else 'role.revoke' end,
          jsonb_build_object('user_id', coalesce(new.user_id, old.user_id), 'role', coalesce(new.role, old.role)));
  return coalesce(new, old);
end $$;
create trigger role_grants_audit after insert or delete on app.role_grants for each row execute function app.role_audit();

-- ---------------------------------------------------------------- authentication helpers
create function app.auth_lookup(p_email text) returns table(user_id uuid, password_hash text, status text)
language sql stable security definer set search_path = app, pg_temp as $$
  select u.id, c.password_hash, u.status from app.users u
  left join app.user_credentials c on c.user_id = u.id
  where lower(u.email) = lower(p_email)
$$;

create function app.create_session(p_user uuid, p_token_hash text, p_ttl_hours integer) returns void
language plpgsql security definer set search_path = app, pg_temp as $$
begin
  if not exists (select 1 from app.users where id = p_user and status = 'active') then
    raise exception 'inactive user';
  end if;
  delete from app.sessions where expires_at < now();
  insert into app.sessions(token_hash, user_id, expires_at) values (p_token_hash, p_user, now() + make_interval(hours => p_ttl_hours));
  insert into app.audit_events(actor_id, action) values (p_user, 'auth.login');
end $$;

create function app.session_user_id(p_token_hash text) returns uuid
language plpgsql security definer set search_path = app, pg_temp as $$
declare uid uuid;
begin
  select s.user_id into uid from app.sessions s join app.users u on u.id = s.user_id
   where s.token_hash = p_token_hash and s.expires_at > now() and u.status = 'active';
  if uid is not null then
    update app.sessions set last_seen_at = now() where token_hash = p_token_hash and last_seen_at < now() - interval '1 minute';
  end if;
  return uid;
end $$;

create function app.end_session(p_token_hash text) returns void
language sql security definer set search_path = app, pg_temp as $$
  delete from app.sessions where token_hash = p_token_hash
$$;

create function app.create_invitation(p_user uuid, p_token_hash text, p_ttl_hours integer) returns void
language plpgsql security definer set search_path = app, pg_temp as $$
begin
  if not app.has_role('admin') then raise exception 'admin role required'; end if;
  insert into app.invitations(token_hash, user_id, created_by, expires_at)
  values (p_token_hash, p_user, app.current_user_id(), now() + make_interval(hours => p_ttl_hours));
  insert into app.audit_events(actor_id, action, details) values (app.current_user_id(), 'user.invite', jsonb_build_object('user_id', p_user));
end $$;

create function app.invitation_user(p_token_hash text) returns table(user_id uuid, email text, display_name text)
language sql stable security definer set search_path = app, pg_temp as $$
  select u.id, u.email, u.display_name from app.invitations i join app.users u on u.id = i.user_id
  where i.token_hash = p_token_hash and i.accepted_at is null and i.expires_at > now() and u.status in ('invited','active')
$$;

create function app.accept_invitation(p_token_hash text, p_password_hash text) returns uuid
language plpgsql security definer set search_path = app, pg_temp as $$
declare uid uuid;
begin
  select i.user_id into uid from app.invitations i
   where i.token_hash = p_token_hash and i.accepted_at is null and i.expires_at > now() for update;
  if uid is null then raise exception 'invalid or expired invitation'; end if;
  insert into app.user_credentials(user_id, password_hash) values (uid, p_password_hash)
    on conflict (user_id) do update set password_hash = excluded.password_hash, updated_at = now();
  update app.users set status = 'active' where id = uid and status = 'invited';
  update app.invitations set accepted_at = now() where token_hash = p_token_hash;
  delete from app.sessions where user_id = uid;
  insert into app.audit_events(actor_id, action) values (uid, 'user.invitation_accepted');
  return uid;
end $$;

-- ---------------------------------------------------------------- RLS for foundation tables
alter table app.users enable row level security;
alter table app.records enable row level security;
alter table app.record_permissions enable row level security;
alter table app.role_grants enable row level security;
alter table app.groups enable row level security;
alter table app.group_members enable row level security;
alter table app.vocab_terms enable row level security;
alter table app.vocab_mappings enable row level security;
alter table app.import_batches enable row level security;
alter table app.import_rows enable row level security;
alter table app.import_log enable row level security;
alter table app.audit_events enable row level security;
alter table app.revisions enable row level security;
alter table app.code_counters enable row level security;

create policy users_select on app.users for select using (app.is_active_user() and status <> 'system');
create policy users_insert on app.users for insert with check (app.has_role('admin'));
create policy users_update on app.users for update using (app.has_role('admin') or id = app.current_user_id());

create policy records_select on app.records for select using (app.can_read(id));
create policy records_insert on app.records for insert with check (app.can_create() and owner_user_id = app.current_user_id());
create policy records_update on app.records for update using (app.can_edit(id));

create policy rp_select on app.record_permissions for select using (app.can_manage(record_id) or user_id = app.current_user_id());
create policy rp_insert on app.record_permissions for insert with check (app.can_manage(record_id));
create policy rp_update on app.record_permissions for update using (app.can_manage(record_id));
create policy rp_delete on app.record_permissions for delete using (app.can_manage(record_id));

create policy roles_select on app.role_grants for select using (user_id = app.current_user_id() or app.has_role('admin'));
create policy roles_write on app.role_grants for all using (app.has_role('admin')) with check (app.has_role('admin'));

create policy groups_select on app.groups for select using (app.is_active_user());
create policy groups_write on app.groups for all using (app.has_role('admin')) with check (app.has_role('admin'));

-- membership is visible to members of that group, coordinators and admins
create policy gm_select on app.group_members for select using (
  user_id = app.current_user_id() or app.has_role('admin') or app.has_role('coordinator')
  or app.is_group_member(group_id));
create policy gm_write on app.group_members for all
  using (app.has_role('admin') or app.has_role('coordinator'))
  with check (app.has_role('admin') or app.has_role('coordinator'));

create policy vocab_select on app.vocab_terms for select using (app.is_active_user());
create policy vocab_write on app.vocab_terms for all using (app.has_role('coordinator')) with check (app.has_role('coordinator'));
create policy vmap_select on app.vocab_mappings for select using (app.is_active_user());

create policy ib_select on app.import_batches for select using (app.has_role('importer'));
create policy ir_select on app.import_rows for select using (app.has_role('importer'));
create policy il_select on app.import_log for select using (app.has_role('importer'));

create policy audit_select on app.audit_events for select using (
  (record_id is null and app.has_role('admin')) or (record_id is not null and app.can_read(record_id)));
create policy revisions_select on app.revisions for select using (app.can_read(record_id));

-- ---------------------------------------------------------------- grants for the application role
grant select, insert, update on app.users to :app_role;
grant select, insert, update on app.records to :app_role;
grant select, insert, update, delete on app.record_permissions to :app_role;
grant select, insert, delete on app.role_grants to :app_role;
grant select, insert, update, delete on app.groups to :app_role;
grant select, insert, delete on app.group_members to :app_role;
grant select, insert, update on app.vocab_terms to :app_role;
grant select on app.vocab_mappings to :app_role;
grant select on app.import_batches, app.import_rows, app.import_log to :app_role;
grant select on app.audit_events, app.revisions to :app_role;
-- deliberately NOT granted: user_credentials, sessions, invitations, code_counters (functions only)
revoke all on app.user_credentials, app.sessions, app.invitations, app.code_counters from :app_role;
grant execute on all functions in schema app to :app_role;
