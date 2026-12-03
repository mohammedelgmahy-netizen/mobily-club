-- صلاحيات الموظفين التفصيلية (إضافة بس: جدولين جداد في كل محل + القالب). صلاحيات الموظفين الحالية مش بتتغير:
-- الموظف اللي مالوش صف في mc_user_perms بياخد بالظبط اللي كان بيقدر يعمله قبل كده (perms.js: fromOld).
do $$
declare s text;
begin
  for s in select 'mobily_tpl' union select schema_name from mobily_saas.tenants loop
    execute format('create table if not exists %I.mc_user_perms (user_id text primary key, perms text not null default %L, updated_at timestamptz not null default now(), updated_by text not null default %L)', s, '', '');
    execute format('alter table %I.mc_user_perms enable row level security', s);
    execute format('create table if not exists %I.mc_perm_templates (id text primary key, name text not null, perms text not null default %L, sort integer not null default 0, created_at timestamptz not null default now(), updated_at timestamptz not null default now())', s, '');
    execute format('alter table %I.mc_perm_templates enable row level security', s);
  end loop;
end $$;
