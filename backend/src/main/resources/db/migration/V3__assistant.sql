create extension if not exists vector;
alter table messages add column kind text not null default 'note',
 add column embedding vector(256);
create unique index one_active_reply on messages(conversation) where kind in ('queued','running');

-- A fila só contém identificadores. O conteúdo continua protegido pelas políticas de messages.
create table inference_jobs (
 id uuid primary key references messages on delete cascade,
 org uuid not null, env uuid not null, account uuid not null,
 provider text not null, started boolean not null default false,
 expires timestamptz not null default now()+interval '2 minutes',
 next_send timestamptz not null default now()
);
grant select,update,delete on inference_jobs to pilo_runtime;
grant select,insert,delete,update on inference_jobs to pilo_scoped;
alter table inference_jobs enable row level security;
create policy job_scope on inference_jobs to pilo_scoped using (org=current_setting('pilo.org',true)::uuid);
create policy dispatch on inference_jobs to pilo_runtime using(true);
