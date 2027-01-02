-- PITECH-AI Supabase schema
-- Run once in Supabase SQL Editor or with the Supabase CLI.
create extension if not exists pgcrypto;

create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  email text not null default '',
  display_name text not null default 'User',
  photo_url text,
  role text not null default 'user' check (role in ('user', 'admin', 'super_admin')),
  job_title text,
  organization text,
  settings jsonb not null default '{
    "theme": "light",
    "notificationsEnabled": true,
    "sendWithEnter": true,
    "autoTitleConversations": true,
    "preferredModel": "groq",
    "systemPrompt": "",
    "voiceAutoSpeak": false,
    "voiceURI": "",
    "speechRate": 1.0
  }'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.conversations (
  id text primary key,
  uid uuid not null references auth.users(id) on delete cascade,
  title text not null default 'New conversation' check (char_length(title) between 1 and 160),
  model text not null default 'groq' check (char_length(model) between 1 and 64),
  message_count integer not null default 0 check (message_count between 0 and 10000),
  last_message_preview text not null default '' check (char_length(last_message_preview) <= 240),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint conversations_uid_id_unique unique (uid, id)
);

create index if not exists conversations_uid_updated_at_idx
  on public.conversations (uid, updated_at desc);

create table if not exists public.messages (
  id text primary key,
  uid uuid not null references auth.users(id) on delete cascade,
  conversation_id text not null,
  role text not null check (role in ('user', 'assistant')),
  content text not null check (char_length(content) between 1 and 100000),
  model text,
  attachments jsonb not null default '[]'::jsonb,
  created_at timestamptz not null default now(),
  constraint messages_uid_conversation_fk
    foreign key (uid, conversation_id)
    references public.conversations(uid, id)
    on delete cascade
);

create index if not exists messages_conversation_created_at_idx
  on public.messages (conversation_id, created_at asc);

create index if not exists messages_uid_conversation_idx
  on public.messages (uid, conversation_id);

create table if not exists public.files (
  id text primary key,
  uid uuid not null references auth.users(id) on delete cascade,
  conversation_id text references public.conversations(id) on delete set null,
  file_name text not null check (char_length(file_name) between 1 and 255),
  file_type text not null check (file_type in ('pdf', 'txt', 'docx')),
  mime_type text not null check (char_length(mime_type) between 1 and 120),
  size_bytes bigint not null check (size_bytes between 1 and 10485760),
  storage_path text not null check (char_length(storage_path) between 1 and 512),
  extracted_text text not null default '' check (char_length(extracted_text) <= 55000),
  uploaded_at timestamptz not null default now()
);

create index if not exists files_uid_uploaded_at_idx
  on public.files (uid, uploaded_at desc);

create table if not exists public.usage_logs (
  id uuid primary key default gen_random_uuid(),
  uid uuid not null references auth.users(id) on delete cascade,
  provider text not null default 'groq',
  model text not null,
  prompt_tokens integer not null default 0 check (prompt_tokens >= 0),
  completion_tokens integer not null default 0 check (completion_tokens >= 0),
  token_count integer not null default 0 check (token_count >= 0),
  latency_ms integer not null default 0 check (latency_ms >= 0),
  status text not null check (status in ('success', 'error', 'cancelled')),
  usage_source text not null default 'estimated' check (usage_source in ('provider', 'estimated')),
  error_code text,
  timestamp timestamptz not null default now()
);

create index if not exists usage_logs_timestamp_idx
  on public.usage_logs (timestamp desc);
create index if not exists usage_logs_uid_timestamp_idx
  on public.usage_logs (uid, timestamp desc);

-- Create a profile whenever Supabase Auth creates a user.
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.profiles (id, email, display_name, photo_url)
  values (
    new.id,
    coalesce(new.email, ''),
    left(coalesce(new.raw_user_meta_data ->> 'display_name',
                  new.raw_user_meta_data ->> 'full_name',
                  split_part(coalesce(new.email, 'user'), '@', 1),
                  'User'), 120),
    nullif(new.raw_user_meta_data ->> 'avatar_url', '')
  )
  on conflict (id) do update
    set email = excluded.email,
        display_name = case
          when public.profiles.display_name = 'User' then excluded.display_name
          else public.profiles.display_name
        end;
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute procedure public.handle_new_user();

-- SECURITY DEFINER functions read the trusted profiles table without exposing
-- administrator records or allowing users to elevate their own roles.
create or replace function public.current_profile_role()
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(
    (select p.role from public.profiles p where p.id = (select auth.uid())),
    'user'
  );
$$;

create or replace function public.is_admin()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select public.current_profile_role() in ('admin', 'super_admin');
$$;

create or replace function public.set_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

drop trigger if exists profiles_set_updated_at on public.profiles;
create trigger profiles_set_updated_at
  before update on public.profiles
  for each row execute procedure public.set_updated_at();

drop trigger if exists conversations_set_updated_at on public.conversations;
create trigger conversations_set_updated_at
  before update on public.conversations
  for each row execute procedure public.set_updated_at();

-- Enable Row Level Security on every application table.
alter table public.profiles enable row level security;
alter table public.conversations enable row level security;
alter table public.messages enable row level security;
alter table public.files enable row level security;
alter table public.usage_logs enable row level security;

-- Profiles: users can read their own profile; admins may read the directory.
drop policy if exists "profiles_select_own_or_admin" on public.profiles;
create policy "profiles_select_own_or_admin"
  on public.profiles for select to authenticated
  using (id = (select auth.uid()) or (select public.is_admin()));

-- Users cannot insert arbitrary profile rows or change their own role.
-- New rows are created only by the trusted auth.users trigger.
drop policy if exists "profiles_update_own_without_role_change" on public.profiles;
create policy "profiles_update_own_without_role_change"
  on public.profiles for update to authenticated
  using (id = (select auth.uid()))
  with check (
    id = (select auth.uid())
    and role = (select public.current_profile_role())
  );

-- Conversations: only the owner can read or change their conversations.
drop policy if exists "conversations_select_own" on public.conversations;
create policy "conversations_select_own"
  on public.conversations for select to authenticated
  using (uid = (select auth.uid()));

drop policy if exists "conversations_insert_own" on public.conversations;
create policy "conversations_insert_own"
  on public.conversations for insert to authenticated
  with check (uid = (select auth.uid()));

drop policy if exists "conversations_update_own" on public.conversations;
create policy "conversations_update_own"
  on public.conversations for update to authenticated
  using (uid = (select auth.uid()))
  with check (uid = (select auth.uid()));

drop policy if exists "conversations_delete_own" on public.conversations;
create policy "conversations_delete_own"
  on public.conversations for delete to authenticated
  using (uid = (select auth.uid()));

-- Messages require ownership of both the message UID and parent conversation.
drop policy if exists "messages_select_own" on public.messages;
create policy "messages_select_own"
  on public.messages for select to authenticated
  using (
    uid = (select auth.uid())
    and exists (
      select 1 from public.conversations c
      where c.id = messages.conversation_id and c.uid = (select auth.uid())
    )
  );

drop policy if exists "messages_insert_own" on public.messages;
create policy "messages_insert_own"
  on public.messages for insert to authenticated
  with check (
    uid = (select auth.uid())
    and exists (
      select 1 from public.conversations c
      where c.id = messages.conversation_id and c.uid = (select auth.uid())
    )
  );

drop policy if exists "messages_update_own" on public.messages;
create policy "messages_update_own"
  on public.messages for update to authenticated
  using (
    uid = (select auth.uid())
    and exists (
      select 1 from public.conversations c
      where c.id = messages.conversation_id and c.uid = (select auth.uid())
    )
  )
  with check (
    uid = (select auth.uid())
    and exists (
      select 1 from public.conversations c
      where c.id = messages.conversation_id and c.uid = (select auth.uid())
    )
  );

drop policy if exists "messages_delete_own" on public.messages;
create policy "messages_delete_own"
  on public.messages for delete to authenticated
  using (
    uid = (select auth.uid())
    and exists (
      select 1 from public.conversations c
      where c.id = messages.conversation_id and c.uid = (select auth.uid())
    )
  );

-- File metadata and extracted document text are private to each user.
drop policy if exists "files_select_own" on public.files;
create policy "files_select_own"
  on public.files for select to authenticated
  using (uid = (select auth.uid()));

drop policy if exists "files_insert_own" on public.files;
create policy "files_insert_own"
  on public.files for insert to authenticated
  with check (
    uid = (select auth.uid())
    and (
      conversation_id is null
      or exists (
        select 1 from public.conversations c
        where c.id = files.conversation_id and c.uid = (select auth.uid())
      )
    )
  );

drop policy if exists "files_update_own" on public.files;
create policy "files_update_own"
  on public.files for update to authenticated
  using (uid = (select auth.uid()))
  with check (
    uid = (select auth.uid())
    and (
      conversation_id is null
      or exists (
        select 1 from public.conversations c
        where c.id = files.conversation_id and c.uid = (select auth.uid())
      )
    )
  );

drop policy if exists "files_delete_own" on public.files;
create policy "files_delete_own"
  on public.files for delete to authenticated
  using (uid = (select auth.uid()));

-- Usage rows are visible to their owner; administrators use the protected API.
drop policy if exists "usage_logs_select_own_or_admin" on public.usage_logs;
create policy "usage_logs_select_own_or_admin"
  on public.usage_logs for select to authenticated
  using (uid = (select auth.uid()) or (select public.is_admin()));

-- Browser role is deliberately not granted insert/update/delete on usage_logs.
grant select, update on public.profiles to authenticated;
grant select, insert, update, delete on public.conversations to authenticated;
grant select, insert, update, delete on public.messages to authenticated;
grant select, insert, update, delete on public.files to authenticated;
grant select on public.usage_logs to authenticated;

-- Realtime is used by the conversation hook. Add tables only when the
-- Supabase Realtime publication exists and the tables are not already members.
do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    if not exists (
      select 1 from pg_publication_tables
      where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'conversations'
    ) then
      execute 'alter publication supabase_realtime add table public.conversations';
    end if;

    if not exists (
      select 1 from pg_publication_tables
      where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'messages'
    ) then
      execute 'alter publication supabase_realtime add table public.messages';
    end if;
  end if;
end;
$$;
