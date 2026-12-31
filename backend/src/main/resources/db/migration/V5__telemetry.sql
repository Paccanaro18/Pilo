create table connections (
 id uuid primary key default gen_random_uuid(),
 org uuid not null, env uuid not null, service text not null, kind text not null,
 origin text not null, secret text, enabled_by uuid not null,
 unique(org,env,service,kind),
 foreign key(org,env) references environments(org,id) on delete cascade
);
alter table connections enable row level security;
create policy scoped on connections to pilo_scoped using (org=nullif(current_setting('pilo.org',true),'')::uuid);
grant select,insert,delete on connections to pilo_scoped;
create table observations (
 id bigint generated always as identity primary key,
 org uuid not null, source uuid not null references connections on delete cascade,
 created timestamptz not null default clock_timestamp(), state text not null, readings jsonb not null
);
alter table observations enable row level security;
create policy scoped on observations to pilo_scoped using (org=nullif(current_setting('pilo.org',true),'')::uuid);
grant select,insert,delete on observations to pilo_scoped;
grant usage on sequence observations_id_seq to pilo_scoped;
create index on observations(source,created desc);
-- A fila interna não contém tokens nem amostras.
create table sampling (
 source uuid primary key references connections on delete cascade, org uuid not null,
 due timestamptz not null default now()
);
grant insert on sampling to pilo_scoped;
grant select,update on sampling to pilo_runtime;
alter table messages add column monitored text;
alter table inference_jobs add column monitored text, add column sources uuid[];
