create table accounts (
 id uuid primary key default gen_random_uuid(), email text not null unique,
 name text not null, password text not null, verified boolean not null default false,
 mfa text, preferences text not null default '{}', created timestamptz default now()
);
create table challenges (
 token text primary key, email text not null, purpose text not null,
 org uuid, role text, scope uuid, expires timestamptz not null
);
create table organizations (
 id uuid primary key default gen_random_uuid(), name text not null,
 suspended boolean not null default true
);
create table environments (
 id uuid primary key default gen_random_uuid(), org uuid not null references organizations on delete cascade,
 name text not null, unique(org,name), unique(org,id),
 permissions text[] not null default '{}', dual boolean not null default true
);
create table members (
 org uuid references organizations on delete cascade, account uuid references accounts, role text not null
 check(role in ('OWNER','ADMIN','SRE','DEVELOPER','VIEWER')), scope uuid,
 primary key(org,account),foreign key(org,scope) references environments(org,id)
);
create table conversations (
 id uuid primary key default gen_random_uuid(), org uuid not null, env uuid not null,
 author uuid not null references accounts, title text not null, favorite boolean default false,
 archived boolean default false, updated timestamptz default now(),
 foreign key(org,env) references environments(org,id),unique(org,id)
);
create table messages (
 id uuid primary key default gen_random_uuid(), org uuid not null, conversation uuid not null,
 author uuid not null, body text not null, created timestamptz default clock_timestamp(),
 foreign key(org,conversation) references conversations(org,id) on delete cascade
);
create table incidents (
 id uuid primary key default gen_random_uuid(), org uuid not null, env uuid not null,
 title text not null, evidence text not null, status text default 'OPEN', created timestamptz default now(),
 foreign key(org,env) references environments(org,id),unique(org,id)
);
create table events (
 id bigint generated always as identity primary key, org uuid not null, env uuid,
 actor uuid not null, operation text not null, target text not null, result text not null,
 trace text not null, created timestamptz default clock_timestamp()
);
create table proposals (
 id uuid primary key default gen_random_uuid(), org uuid not null, env uuid not null,
 author uuid not null, action text not null, resource text not null, parameters text not null,
 status text default 'PENDING', expires timestamptz default now()+interval '15 minutes',
 foreign key(org,env) references environments(org,id),unique(org,id)
);
create table decisions (
 org uuid not null, proposal uuid not null, actor uuid not null, accepted boolean not null,
 primary key(proposal,actor),foreign key(org,proposal) references proposals(org,id)
);
create table outbox (
 id uuid primary key default gen_random_uuid(), org uuid not null, created timestamptz default now()
);
create index on events(org,created desc);
create index on messages(conversation,created);
create index on members(account);
create role pilo_scoped nologin;
grant usage on schema public to pilo_scoped;
grant select,insert,update,delete on conversations,messages,incidents,proposals,decisions,environments,members to pilo_scoped;
grant select,insert on events to pilo_scoped;
grant insert on outbox to pilo_scoped;
grant select,update on organizations to pilo_scoped;
grant usage on all sequences in schema public to pilo_scoped;
do $$
declare item text;
begin
 foreach item in array array['conversations','messages','incidents','events','proposals','decisions','environments','members','organizations']
 loop
 execute format('alter table %I enable row level security',item);
 execute format('create policy isolate on %I using (%I = nullif(current_setting(''pilo.org'',true),'''')::uuid)',item,case when item='organizations' then 'id' else 'org' end);
 end loop;
end $$;
create role pilo_runtime noinherit nologin;
grant pilo_scoped to pilo_runtime;
grant select,insert,update on accounts to pilo_runtime;
grant select,insert,delete on challenges,outbox to pilo_runtime;
grant select,insert on members,organizations,events to pilo_runtime;
grant usage on all sequences in schema public to pilo_runtime;
create policy bootstrap_org on organizations to pilo_runtime using(true);
create policy bootstrap_member on members to pilo_runtime using(true);
create policy record_denial on events for insert to pilo_runtime with check(true);
grant select(email,id) on accounts to pilo_scoped;
grant select,insert,delete on challenges to pilo_scoped;
alter table challenges enable row level security;
create policy auth_challenges on challenges to pilo_runtime using(true);
create policy own_invites on challenges to pilo_scoped using (purpose='invite' and org=nullif(current_setting('pilo.org',true),'')::uuid);
