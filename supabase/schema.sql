-- 情侣课表 Supabase 数据库初始化
-- 用法：Supabase 控制台 → SQL Editor → 粘贴全部 → Run（可重复执行）

create extension if not exists pgcrypto;

-- ========== 表 ==========
create table if not exists public.couples (
  id uuid primary key default gen_random_uuid(),
  code text unique not null,
  anniversary date,
  milestones jsonb,
  created_by uuid references auth.users on delete set null,
  created_at timestamptz not null default now()
);
alter table public.couples add column if not exists milestones jsonb;

create table if not exists public.profiles (
  id uuid primary key references auth.users on delete cascade,
  nickname text not null default '',
  avatar text not null default '',
  theme text not null default 'pink',
  couple_id uuid references public.couples on delete set null,
  term_start date,
  periods jsonb,
  updated_at timestamptz not null default now()
);

create table if not exists public.courses (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users on delete cascade default auth.uid(),
  name text not null,
  teacher text not null default '',
  room text not null default '',
  weekday smallint not null check (weekday between 1 and 7),
  start_section smallint not null,
  end_section smallint not null,
  weeks smallint[] not null default '{}',
  color text,
  created_at timestamptz not null default now()
);
create index if not exists courses_owner_idx on public.courses(owner_id);

-- ========== 辅助函数 ==========
create or replace function public.my_couple() returns uuid
language sql stable security definer set search_path = public as $$
  select couple_id from profiles where id = auth.uid()
$$;

-- 创建配对（返回 6 位配对码）
create or replace function public.create_couple() returns text
language plpgsql security definer set search_path = public as $$
declare c_id uuid; c_code text;
begin
  if auth.uid() is null then raise exception '未登录'; end if;
  select couple_id into c_id from profiles where id = auth.uid();
  if c_id is not null then
    select code into c_code from couples where id = c_id;
    return c_code;
  end if;
  loop
    c_code := lpad((floor(random() * 1000000))::int::text, 6, '0');
    exit when not exists (select 1 from couples where code = c_code);
  end loop;
  insert into couples(code, created_by) values (c_code, auth.uid()) returning id into c_id;
  insert into profiles(id, couple_id) values (auth.uid(), c_id)
    on conflict (id) do update set couple_id = excluded.couple_id;
  return c_code;
end $$;

-- 输入配对码加入
create or replace function public.join_couple(p_code text) returns uuid
language plpgsql security definer set search_path = public as $$
declare c_id uuid; n int;
begin
  if auth.uid() is null then raise exception '未登录'; end if;
  select id into c_id from couples where code = trim(p_code);
  if c_id is null then raise exception '配对码不存在'; end if;
  if c_id = (select couple_id from profiles where id = auth.uid()) then return c_id; end if;
  select count(*) into n from profiles where couple_id = c_id and id <> auth.uid();
  if n >= 2 then raise exception '这个配对码已经满员啦'; end if;
  -- 离开旧的配对
  perform public.leave_couple();
  insert into profiles(id, couple_id) values (auth.uid(), c_id)
    on conflict (id) do update set couple_id = excluded.couple_id;
  return c_id;
end $$;

-- 解除配对
create or replace function public.leave_couple() returns void
language plpgsql security definer set search_path = public as $$
declare c_id uuid;
begin
  select couple_id into c_id from profiles where id = auth.uid();
  if c_id is null then return; end if;
  update profiles set couple_id = null where id = auth.uid();
  delete from couples where id = c_id and not exists (select 1 from profiles where couple_id = c_id);
end $$;

grant execute on function public.my_couple, public.create_couple, public.join_couple(text), public.leave_couple to authenticated;

-- ========== 行级权限 ==========
alter table public.couples enable row level security;
alter table public.profiles enable row level security;
alter table public.courses enable row level security;

drop policy if exists "couple read" on public.couples;
create policy "couple read" on public.couples for select to authenticated using (id = public.my_couple());
drop policy if exists "couple update" on public.couples;
create policy "couple update" on public.couples for update to authenticated using (id = public.my_couple());

drop policy if exists "profile read" on public.profiles;
create policy "profile read" on public.profiles for select to authenticated
  using (id = auth.uid() or (couple_id is not null and couple_id = public.my_couple()));
drop policy if exists "profile insert" on public.profiles;
create policy "profile insert" on public.profiles for insert to authenticated with check (id = auth.uid());
drop policy if exists "profile update" on public.profiles;
create policy "profile update" on public.profiles for update to authenticated using (id = auth.uid());

drop policy if exists "course read" on public.courses;
create policy "course read" on public.courses for select to authenticated using (
  owner_id = auth.uid() or exists (
    select 1 from public.profiles p where p.id = courses.owner_id and p.couple_id is not null and p.couple_id = public.my_couple()
  )
);
drop policy if exists "course write" on public.courses;
create policy "course write" on public.courses for all to authenticated
  using (owner_id = auth.uid()) with check (owner_id = auth.uid());

-- couple_id 只能通过上面的函数修改，code 不允许改
revoke insert, update on public.profiles from authenticated, anon;
grant insert (id, nickname, avatar, theme, term_start, periods, updated_at) on public.profiles to authenticated;
grant update (nickname, avatar, theme, term_start, periods, updated_at) on public.profiles to authenticated;
revoke insert, update, delete on public.couples from authenticated, anon;
grant update (anniversary, milestones) on public.couples to authenticated;

-- ========== 实时同步 ==========
do $$
begin
  begin alter publication supabase_realtime add table public.courses; exception when duplicate_object then null; end;
  begin alter publication supabase_realtime add table public.profiles; exception when duplicate_object then null; end;
  begin alter publication supabase_realtime add table public.couples; exception when duplicate_object then null; end;
end $$;
alter table public.courses replica identity full;

-- ========== 云端高校适配规则表（可选，支持免发版新增/更新学校） ==========
create table if not exists public.schools (
  id text primary key,
  name text not null,
  short_name text,
  province text,
  adapter text not null default 'generic' check (adapter in ('emap', 'zf', 'qz', 'generic')),
  url text not null,
  host text,
  periods jsonb,
  custom_script text,
  hint text,
  enabled boolean not null default true,
  updated_at timestamptz not null default now()
);

alter table public.schools enable row level security;
drop policy if exists "schools public read" on public.schools;
create policy "schools public read" on public.schools for select to authenticated, anon using (enabled = true);

-- ========== 账号注销函数（清空当前用户课表、解除配对并删除档案） ==========
create or replace function public.delete_my_account() returns void
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then raise exception '未登录'; end if;
  perform public.leave_couple();
  delete from public.courses where owner_id = auth.uid();
  delete from public.profiles where id = auth.uid();
end $$;
grant execute on function public.delete_my_account to authenticated;

-- ========== 应用内版本更新检查表（草稿需人工确认改为 published 后全员可见） ==========
create table if not exists public.app_releases (
  version_code int primary key,
  version text not null,
  download_url text not null default '',
  notes text not null default '',
  status text not null default 'draft' check (status in ('draft', 'published')),
  force_update boolean not null default false,
  created_at timestamptz not null default now(),
  published_at timestamptz
);
alter table public.app_releases add column if not exists status text not null default 'draft';
alter table public.app_releases add column if not exists force_update boolean not null default false;
alter table public.app_releases add column if not exists published_at timestamptz;

alter table public.app_releases enable row level security;
drop policy if exists "releases public read" on public.app_releases;
create policy "releases public read" on public.app_releases
  for select to authenticated, anon
  using (status = 'published');

-- ========== APK 分发存储桶（公开读，仅后台/管理员上传） ==========
insert into storage.buckets (id, name, public)
values ('releases', 'releases', true)
on conflict (id) do update set public = true;

drop policy if exists "releases bucket public read" on storage.objects;
create policy "releases bucket public read" on storage.objects
  for select to authenticated, anon
  using (bucket_id = 'releases');

-- ========== 用户问题反馈表（直达 2675150339@qq.com） ==========
create table if not exists public.feedbacks (
  id uuid primary key default gen_random_uuid(),
  user_id uuid default auth.uid(),
  category text not null default 'bug',
  content text not null check (char_length(trim(content)) between 2 and 2000),
  contact text not null default '',
  nickname text not null default '',
  account text not null default '',
  app_version text not null default '',
  platform text not null default '',
  target_email text not null default '2675150339@qq.com',
  created_at timestamptz not null default now()
);

alter table public.feedbacks enable row level security;
drop policy if exists "feedbacks public insert" on public.feedbacks;
create policy "feedbacks public insert" on public.feedbacks
  for insert to authenticated, anon
  with check (char_length(trim(content)) between 2 and 2000);
grant insert on public.feedbacks to authenticated, anon;


