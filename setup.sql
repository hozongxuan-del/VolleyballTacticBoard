-- 在 Supabase 的 SQL Editor 整段执行一次
create table if not exists public.boards (
  id text primary key,
  data jsonb not null default '{}'::jsonb,
  version bigint not null default 0
);
create table if not exists public.editors (
  user_id uuid primary key references auth.users(id) on delete cascade
);
insert into public.boards (id) values ('main') on conflict do nothing;

alter table public.boards enable row level security;
alter table public.editors enable row level security;

grant select on public.boards to anon, authenticated;
grant update on public.boards to authenticated;
grant select on public.editors to authenticated;

-- 任何有网址的人都能看（球员不用登录）
create policy "read board" on public.boards for select using (true);
-- 只有 editors 名单里的账号能改
create policy "editors update board" on public.boards for update to authenticated
  using (exists (select 1 from public.editors e where e.user_id = auth.uid()))
  with check (exists (select 1 from public.editors e where e.user_id = auth.uid()));
create policy "see own editor row" on public.editors for select to authenticated
  using (user_id = auth.uid());

-- 然后：Authentication > Users > Add user 建教练账号，再执行下面这句（换成该 email）
-- insert into public.editors (user_id) select id from auth.users where email = 'coach@example.com';
