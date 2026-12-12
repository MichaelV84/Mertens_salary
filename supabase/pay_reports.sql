-- Adds the pay_reports table only. Safe to run on the live database:
-- it does not change or delete anything in the existing tables.
create table if not exists public.pay_reports (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.users(id) on delete cascade,
  month date not null,
  source text not null check (source in ('office', 'mertens')),
  data jsonb not null,
  updated_at timestamptz not null default now(),
  unique (user_id, month, source)
);

alter table public.pay_reports enable row level security;

drop policy if exists "pay_reports all self" on public.pay_reports;
create policy "pay_reports all self" on public.pay_reports
-- public.is_active() is defined in schema.sql.
for all using (auth.uid() = user_id and public.is_active())
with check (auth.uid() = user_id and public.is_active());
