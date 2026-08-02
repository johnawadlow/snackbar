create table notes (
  id uuid primary key default gen_random_uuid(),
  content text not null,
  category text,
  type text not null check (type in ('idea', 'memory', 'todo')),
  author text not null,
  created_at timestamptz not null default now(),
  reviewed_at timestamptz
);

create index notes_created_at_idx on notes (created_at desc);
create index notes_unreviewed_idx on notes (created_at desc) where reviewed_at is null;

-- No policies are defined, so the anon key can read nothing. The server holds
-- the service role key and authorizes on its own bearer tokens instead.
alter table notes enable row level security;
