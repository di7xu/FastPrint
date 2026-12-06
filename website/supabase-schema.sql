-- Optional Supabase Schema for Print & Pickup Website + Air/OTA Update Feed
-- Run in Supabase SQL Editor when moving from local mode to cloud hosting.

create table if not exists public.app_releases (
  id uuid primary key default gen_random_uuid(),
  version text not null unique,
  title text not null,
  channel text not null default 'stable' check (channel in ('stable', 'beta')),
  summary text not null,
  highlights jsonb not null default '[]'::jsonb,
  installer_filename text not null,
  download_url text not null,
  file_size_bytes bigint not null default 0,
  sha256 text not null default '',
  mandatory boolean not null default false,
  is_published boolean not null default true,
  published_at timestamptz not null default now(),
  created_at timestamptz not null default now()
);

create table if not exists public.product_features (
  id text primary key,
  title text not null,
  category text not null check (category in ('desktop', 'mobile-qr', 'security', 'printing', 'updates')),
  status text not null default 'live' check (status in ('live', 'beta', 'planned')),
  summary text not null,
  specs jsonb not null default '[]'::jsonb,
  sort_order integer not null default 0,
  updated_at timestamptz not null default now()
);

alter table public.app_releases enable row level security;
alter table public.product_features enable row level security;

grant usage on schema public to anon, authenticated;
grant select on public.app_releases to anon, authenticated;
grant select on public.product_features to anon, authenticated;

create policy "Public read published releases"
  on public.app_releases for select
  using (is_published = true);

create policy "Public read features"
  on public.product_features for select
  using (true);

-- Note: Create a public Storage bucket named "installers" in Supabase Dashboard
-- to upload .msi installers directly from the website /manage console.
