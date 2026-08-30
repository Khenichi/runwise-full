-- RunWise Supabase schema
-- Run this once in Supabase SQL Editor if the project schema is not already present.

create extension if not exists pgcrypto;

create table if not exists public.users (
  user_id uuid primary key references auth.users(id) on delete cascade,
  name varchar(100) not null,
  birth_date date not null,
  gender varchar(25) not null,
  height_cm numeric(5,2) not null,
  weight_kg numeric(5,2) not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.running_activity (
  activity_id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.users(user_id) on delete cascade,
  start_time timestamptz not null,
  duration_min integer not null check (duration_min > 0),
  distance_km numeric(7,2) not null check (distance_km > 0),
  pace_min_per_km numeric(7,3) not null check (pace_min_per_km > 0),
  average_hr numeric(5,2) not null check (average_hr > 0 and average_hr <= 250),
  peak_hr numeric(5,2) not null check (peak_hr > 0 and peak_hr <= 250),
  rpe smallint not null check (rpe between 1 and 10),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.recommendation (
  recommendation_id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.users(user_id) on delete cascade,
  cluster_label integer not null,
  selected_intensity varchar(20) not null check (selected_intensity in ('rendah','sedang','tinggi')),
  recommended_frequency_per_week smallint not null check (recommended_frequency_per_week between 1 and 7),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.recommendation_activity (
  recommendation_id uuid not null references public.recommendation(recommendation_id) on delete cascade,
  activity_id uuid not null references public.running_activity(activity_id) on delete cascade,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (recommendation_id, activity_id)
);

-- Auto-create public profile after auth signup. Register page writes the values
-- into raw_user_meta_data, so this also works when email confirmation is enabled.
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer set search_path = public
as $$
begin
  insert into public.users (user_id, name, birth_date, gender, height_cm, weight_kg)
  values (
    new.id,
    coalesce(new.raw_user_meta_data->>'name', 'RunWise User'),
    coalesce((new.raw_user_meta_data->>'birth_date')::date, date '2000-01-01'),
    coalesce(new.raw_user_meta_data->>'gender', 'Unknown'),
    coalesce((new.raw_user_meta_data->>'height_cm')::numeric, 170),
    coalesce((new.raw_user_meta_data->>'weight_kg')::numeric, 60)
  )
  on conflict (user_id) do update set
    name = excluded.name,
    birth_date = excluded.birth_date,
    gender = excluded.gender,
    height_cm = excluded.height_cm,
    weight_kg = excluded.weight_kg,
    updated_at = now();
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
after insert on auth.users
for each row execute procedure public.handle_new_user();

alter table public.users enable row level security;
alter table public.running_activity enable row level security;
alter table public.recommendation enable row level security;
alter table public.recommendation_activity enable row level security;

drop policy if exists "own profile select" on public.users;
create policy "own profile select" on public.users for select using (auth.uid() = user_id);
drop policy if exists "own profile update" on public.users;
create policy "own profile update" on public.users for update using (auth.uid() = user_id) with check (auth.uid() = user_id);

drop policy if exists "own activity select" on public.running_activity;
create policy "own activity select" on public.running_activity for select using (auth.uid() = user_id);
drop policy if exists "own activity insert" on public.running_activity;
create policy "own activity insert" on public.running_activity for insert with check (auth.uid() = user_id);
drop policy if exists "own activity update" on public.running_activity;
create policy "own activity update" on public.running_activity for update using (auth.uid() = user_id) with check (auth.uid() = user_id);
drop policy if exists "own activity delete" on public.running_activity;
create policy "own activity delete" on public.running_activity for delete using (auth.uid() = user_id);

drop policy if exists "own recommendation select" on public.recommendation;
create policy "own recommendation select" on public.recommendation for select using (auth.uid() = user_id);
drop policy if exists "own recommendation insert" on public.recommendation;
create policy "own recommendation insert" on public.recommendation for insert with check (auth.uid() = user_id);
drop policy if exists "own recommendation update" on public.recommendation;
create policy "own recommendation update" on public.recommendation for update using (auth.uid() = user_id) with check (auth.uid() = user_id);
drop policy if exists "own recommendation delete" on public.recommendation;
create policy "own recommendation delete" on public.recommendation for delete using (auth.uid() = user_id);

drop policy if exists "own recommendation activity select" on public.recommendation_activity;
create policy "own recommendation activity select" on public.recommendation_activity for select using (
  exists (select 1 from public.recommendation r where r.recommendation_id = recommendation_activity.recommendation_id and r.user_id = auth.uid())
);
drop policy if exists "own recommendation activity insert" on public.recommendation_activity;
create policy "own recommendation activity insert" on public.recommendation_activity for insert with check (
  exists (select 1 from public.recommendation r where r.recommendation_id = recommendation_activity.recommendation_id and r.user_id = auth.uid())
  and exists (select 1 from public.running_activity a where a.activity_id = recommendation_activity.activity_id and a.user_id = auth.uid())
);
drop policy if exists "own recommendation activity delete" on public.recommendation_activity;
create policy "own recommendation activity delete" on public.recommendation_activity for delete using (
  exists (select 1 from public.recommendation r where r.recommendation_id = recommendation_activity.recommendation_id and r.user_id = auth.uid())
);

create index if not exists idx_running_activity_user_time on public.running_activity(user_id, start_time desc);
create index if not exists idx_recommendation_user_created on public.recommendation(user_id, created_at desc);
