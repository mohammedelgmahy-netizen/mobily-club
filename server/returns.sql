-- المرتجعات وخصم النقاط (إضافة بس: جدول جديد + index + إعداد). مفيش أي حركة نقاط قديمة بتتمسح أو بتتعدل.
create sequence if not exists mobily.mc_returns_no start 1;
create table if not exists mobily.mc_returns (
  return_id text primary key,
  return_no bigint not null default nextval('mobily.mc_returns_no'),
  txn_id text not null,
  invoice_no text not null default '',
  customer_id text not null default '',
  source text not null default 'branch' check (source in ('branch','online')),
  kind text not null default 'partial' check (kind in ('partial','full')),
  status text not null default 'draft' check (status in ('draft','approving','approved','cancelled')),
  lines jsonb not null default '[]',
  points_total integer not null default 0,
  balance_after double precision,
  note text not null default '',
  error text not null default '',
  created_by text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  approved_by text not null default '',
  approved_at timestamptz,
  claim_at timestamptz,
  cancelled_by text not null default '',
  cancelled_at timestamptz
);
alter table mobily.mc_returns enable row level security;
create index if not exists mc_returns_txn_idx on mobily.mc_returns (txn_id);
create index if not exists mc_returns_created_idx on mobily.mc_returns (created_at desc);
-- نفس المنتج في نفس المرتجع مينفعش يتخصم مرتين (حماية من قاعدة البيانات نفسها)
create unique index if not exists mc_pointsledger_return_uq on mobily.mc_pointsledger (ref_id) where (ref_type = 'return');
insert into mobily.mc_settings (key, value, type, "group", label, description, updated_at, updated_by)
values ('returns_balance_mode', 'negative', 'choice', 'program', 'رصيد العميل بعد المرتجع',
  'لو العميل استخدم نقاط الفاتورة قبل ما يرجّعها: يا إما الرصيد يبقى بالسالب، يا إما يقف عند صفر والباقي يتخصم من النقاط اللي هياخدها بعد كده', now(), 'system')
on conflict (key) do nothing;
