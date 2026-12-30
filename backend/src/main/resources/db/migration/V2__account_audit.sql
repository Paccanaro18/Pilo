create table account_events (
    id bigint generated always as identity primary key,
    account uuid references accounts,
    operation text not null,
    result text not null,
    trace text not null,
    created timestamptz not null default clock_timestamp()
);
create index on account_events(account, created desc);
grant select, insert on account_events to pilo_runtime;
grant usage on sequence account_events_id_seq to pilo_runtime;

create table services (
    id uuid primary key default gen_random_uuid(),
    org uuid not null, env uuid not null, name text not null,
    unique(env,name), foreign key(org,env) references environments(org,id)
);
create table investigations (
    id uuid primary key default gen_random_uuid(), org uuid not null,
    incident uuid not null, report text, created timestamptz not null default now(),
    unique(org,id), foreign key(org,incident) references incidents(org,id)
);
create table investigation_steps (
    id bigint generated always as identity primary key,
    org uuid not null, investigation uuid not null, evidence text not null,
    created timestamptz not null default now(),
    foreign key(org,investigation) references investigations(org,id)
);
do $$
declare item text;
begin
 foreach item in array array['services','investigations','investigation_steps']
 loop
 execute format('alter table %I enable row level security',item);
 execute format('create policy isolate on %I using (org = nullif(current_setting(''pilo.org'',true),'''')::uuid)',item);
 execute format('grant select,insert,update on %I to pilo_scoped',item);
 end loop;
end $$;
grant usage on sequence investigation_steps_id_seq to pilo_scoped;
