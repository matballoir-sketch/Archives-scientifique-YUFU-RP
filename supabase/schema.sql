-- Brigade Scientifique — schéma Supabase
-- Exécuter dans SQL Editor une seule fois.

create extension if not exists pgcrypto;

create table if not exists public.scientific_archives (
  id uuid primary key default gen_random_uuid(),
  code text not null unique,
  title text not null,
  author_name text not null,
  category text not null,
  priority text not null default 'Normale',
  confidentiality text not null default 'Interne',
  status text not null default 'En attente',
  subject text not null,
  location text not null default '',
  sections jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.scientific_archive_reviews (
  id uuid primary key default gen_random_uuid(),
  archive_id uuid not null references public.scientific_archives(id) on delete cascade,
  responsible_name text not null,
  score numeric(3,1) not null check (score >= 0 and score <= 10),
  verdict text not null,
  comment text not null,
  created_at timestamptz not null default now()
);

create index if not exists idx_scientific_archives_created_at on public.scientific_archives(created_at desc);
create index if not exists idx_scientific_reviews_archive_id on public.scientific_archive_reviews(archive_id);

-- Important : les visiteurs du site ne doivent PAS parler directement aux tables.
alter table public.scientific_archives enable row level security;
alter table public.scientific_archive_reviews enable row level security;

-- Aucune policy publique volontairement : seule l'Edge Function utilisant la service role accède aux données.


-- V1.1 — catégories autorisées + migration du statut initial
alter table public.scientific_archives alter column status set default 'En attente';

update public.scientific_archives
set status = 'En attente'
where status = 'Soumis';

update public.scientific_archives
set category = 'laboratoire-principal'
where category not in (
  'laboratoire-principal',
  'développement-de-toxines',
  'analyses',
  'études-des-démons',
  'dossier-de-mission',
  'recherche-sur-les-lames',
  'équipements'
);

-- V1.2 — auteur + rôle visible sur chaque archive
alter table public.scientific_archives
  add column if not exists author_role text not null default 'member';

-- Les nouvelles archives enregistrent le rôle réellement utilisé lors de la création.
-- Toutes les archives restent communes : aucune restriction par auteur n'est appliquée à l'action "list".


-- V1.3 — protections complémentaires
-- Le statut initial reste imposé à « En attente » par l'API à chaque création.
-- La lecture « list » ne filtre jamais par auteur : toutes les archives sont communes au registre.

do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'scientific_archives_author_role_check') then
    alter table public.scientific_archives
      add constraint scientific_archives_author_role_check check (author_role in ('member','responsable'));
  end if;
end $$;
