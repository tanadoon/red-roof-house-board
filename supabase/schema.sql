-- Run this script in the Supabase SQL Editor to set up your Red Roof House Board tables

create table if not exists public.tasks (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  customer_name text not null default '',
  customer_phone text not null default '',
  customer_email text not null default '',
  order_channel text not null default 'Line',
  shipping_address text not null default '',
  description text default '',
  status text not null check (status in ('todo', 'draft', 'waiting_draft', 'revise_draft', 'cutting', 'framing', 'backdrop', 'ready_to_ship', 'delivered')) default 'todo',
  work_size text not null default 'A4', -- Enum: 'A2', 'A3', 'A4', 'A5', '10x15 cm', '20x25 cm', '25x25 cm', '35x35 cm'
  framing_steps jsonb not null default '{"attach_frame":false,"make_flowers":false,"make_backdrop":false}'::jsonb,
  agreed_price numeric(12, 2) not null default 0,
  payment_status text not null check (payment_status in ('unpaid_deposit', 'deposit_paid', 'fully_paid')) default 'unpaid_deposit',
  deposit_amount numeric(12, 2) not null default 0,
  month text not null,
  original_month text not null default '',
  due_date date,
  delivery_date date,
  position integer default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.size_quotas (
  work_size text primary key,
  max_quota integer not null default 10,
  updated_at timestamptz not null default now()
);

insert into public.size_quotas (work_size, max_quota)
values
  ('A2', 10),
  ('A3', 10),
  ('A4', 10),
  ('A5', 10),
  ('10x15 cm', 10),
  ('20x25 cm', 10),
  ('25x25 cm', 10),
  ('35x35 cm', 10),
  ('อื่นๆ', 10)
on conflict (work_size) do nothing;

create table if not exists public.shipping_hops (
  id uuid primary key default gen_random_uuid(),
  task_id uuid not null references public.tasks(id) on delete cascade,
  hop_order integer not null default 1,
  carrier text not null default 'Flash',
  shipping_type text not null check (shipping_type in ('normal', 'special')) default 'normal',
  route_note text not null default '',
  tracking_no text not null default '',
  shop_cost numeric(12, 2) not null default 0,
  customer_cost numeric(12, 2) not null default 0,
  shipped_at date not null default current_date,
  created_at timestamptz not null default now()
);

create index if not exists idx_shipping_hops_task_id on public.shipping_hops (task_id);
create index if not exists idx_shipping_hops_shipped_at on public.shipping_hops (shipped_at);

-- Employee role support and narrowly scoped SECURITY DEFINER RPCs
alter table if exists public.user_roles
  drop constraint if exists user_roles_role_check;

alter table if exists public.user_roles
  add constraint user_roles_role_check check (role in ('owner', 'employee', 'viewer'));

create or replace function public.employee_move_task_status(
  p_task_id uuid,
  p_new_status text
)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_role text;
  v_current_status text;
begin
  select role into v_role
  from public.user_roles
  where user_id = auth.uid();

  if v_role is null or v_role not in ('owner', 'employee') then
    raise exception 'forbidden: only owner or employee can move tasks';
  end if;

  if p_new_status is null or p_new_status not in ('cutting', 'framing', 'backdrop', 'ready_to_ship') then
    raise exception 'invalid_status: employee can only move within production lanes';
  end if;

  select status into v_current_status
  from public.tasks
  where id = p_task_id;

  if not found then
    raise exception 'task_not_found';
  end if;

  if v_current_status not in ('cutting', 'framing', 'backdrop', 'ready_to_ship') then
    raise exception 'forbidden_lane: task is outside production lanes';
  end if;

  if v_current_status = p_new_status then
    return;
  end if;

  update public.tasks
  set status = p_new_status,
      updated_at = now()
  where id = p_task_id;

  update public.task_status_history
  set exited_at = now()
  where task_id = p_task_id
    and exited_at is null;

  insert into public.task_status_history (task_id, status, entered_at, exited_at)
  values (p_task_id, p_new_status, now(), null);
end;
$$;

create or replace function public.employee_update_framing_steps(
  p_task_id uuid,
  p_framing_steps jsonb
)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_role text;
  v_current_status text;
  v_clean jsonb;
begin
  select role into v_role
  from public.user_roles
  where user_id = auth.uid();

  if v_role is null or v_role not in ('owner', 'employee') then
    raise exception 'forbidden: only owner or employee can update framing steps';
  end if;

  select status into v_current_status
  from public.tasks
  where id = p_task_id;

  if not found then
    raise exception 'task_not_found';
  end if;

  if v_current_status <> 'framing' then
    raise exception 'forbidden_lane: framing steps can only be updated while in framing lane';
  end if;

  v_clean := jsonb_build_object(
    'attach_frame', coalesce((p_framing_steps->>'attach_frame')::boolean, false),
    'make_flowers', coalesce((p_framing_steps->>'make_flowers')::boolean, false),
    'make_backdrop', coalesce((p_framing_steps->>'make_backdrop')::boolean, false)
  );

  update public.tasks
  set framing_steps = v_clean,
      updated_at = now()
  where id = p_task_id;
end;
$$;

revoke all on function public.employee_move_task_status(uuid, text) from public, anon;
grant execute on function public.employee_move_task_status(uuid, text) to authenticated;

revoke all on function public.employee_update_framing_steps(uuid, jsonb) from public, anon;
grant execute on function public.employee_update_framing_steps(uuid, jsonb) to authenticated;

-- Owner-only role management RPCs (viewer <-> employee)
create or replace function public.owner_list_managed_users()
returns table(
  user_id uuid,
  email text,
  role text,
  created_at timestamptz
)
language plpgsql
security definer
set search_path = public
as $$
declare
  v_caller_role text;
begin
  select ur.role into v_caller_role
  from public.user_roles ur
  where ur.user_id = auth.uid();

  if v_caller_role is distinct from 'owner' then
    raise exception 'forbidden: only owner can list users';
  end if;

  return query
  select
    u.id as user_id,
    coalesce(nullif(ur.email, ''), u.email::text, '') as email,
    coalesce(ur.role, 'viewer')::text as role,
    coalesce(ur.created_at, u.created_at) as created_at
  from auth.users u
  left join public.user_roles ur on ur.user_id = u.id
  where coalesce(ur.role, 'viewer') in ('viewer', 'employee')
  order by
    case when coalesce(ur.role, 'viewer') = 'employee' then 0 else 1 end,
    coalesce(nullif(ur.email, ''), u.email::text, '') asc;
end;
$$;

create or replace function public.owner_set_user_role(
  p_target_user_id uuid,
  p_new_role text
)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_caller_role text;
  v_existing_role text;
  v_email text;
begin
  select ur.role into v_caller_role
  from public.user_roles ur
  where ur.user_id = auth.uid();

  if v_caller_role is distinct from 'owner' then
    raise exception 'forbidden: only owner can manage roles';
  end if;

  if p_new_role is null or p_new_role not in ('employee', 'viewer') then
    raise exception 'invalid_role: allowed roles are employee or viewer';
  end if;

  select ur.role into v_existing_role
  from public.user_roles ur
  where ur.user_id = p_target_user_id;

  if v_existing_role = 'owner' then
    raise exception 'forbidden: cannot change owner role';
  end if;

  select u.email::text into v_email
  from auth.users u
  where u.id = p_target_user_id;

  if not found then
    raise exception 'user_not_found';
  end if;

  insert into public.user_roles (user_id, email, role)
  values (p_target_user_id, coalesce(v_email, ''), p_new_role)
  on conflict (user_id) do update
  set role = excluded.role,
      email = coalesce(nullif(excluded.email, ''), public.user_roles.email);
end;
$$;

revoke all on function public.owner_list_managed_users() from public, anon;
grant execute on function public.owner_list_managed_users() to authenticated;

revoke all on function public.owner_set_user_role(uuid, text) from public, anon;
grant execute on function public.owner_set_user_role(uuid, text) to authenticated;
