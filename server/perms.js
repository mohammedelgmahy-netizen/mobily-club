// MOBILY CLUB — صلاحيات الموظفين التفصيلية (Permissions Management)
// الطبقة دي بتشتغل في السيرفر قبل أي عملية إدارة: كل (fn, action) لازم يكون له صلاحية هنا، وأي عملية مش متسجلة = للمالك بس.
// الصلاحيات القديمة (dashboard, sales, ...) فاضلة زي ما هي جوه كود النظام، وبتتحسب أوتوماتيك من الصلاحيات التفصيلية.
const ok = (data) => ({ result: { ok: true, data } });
const bad = (error) => ({ result: { ok: false, error } });
const T = (v) => (v === null || v === undefined ? '' : String(v)).trim();

// الصلاحيات للحاجات الموجودة فعلاً في السيستم بس (محمد اختار كده 2026-12-03)
export const GROUPS = [
  { id: 'products', t: 'المنتجات', items: [
    ['products_view', 'عرض المنتجات'], ['products_add', 'إضافة منتج جديد'], ['products_edit', 'تعديل المنتجات'], ['products_delete', 'حذف المنتجات'],
    ['products_code_new', 'تكويد منتجات جديدة'], ['products_code_edit', 'تعديل أكواد المنتجات'], ['products_price', 'تحديد الأسعار'],
    ['products_stock', 'تعديل المخزون'], ['products_categories', 'إدارة التصنيفات والأقسام'],
  ] },
  { id: 'orders', t: 'الطلبات والمبيعات', items: [
    ['orders_view', 'عرض الطلبات'], ['orders_edit', 'تعديل الطلبات (ملاحظات الطلب)'], ['orders_cancel', 'إلغاء ورفض الطلبات'], ['orders_status', 'تغيير حالة الطلب'],
    ['invoices_view', 'عرض الفواتير'], ['invoices_create', 'إصدار الفواتير (تسجيل بيع / استبدال)'], ['invoices_void', 'إلغاء الفواتير والمرتجعات'],
  ] },
  { id: 'customers', t: 'العملاء', items: [
    ['customers_view', 'عرض العملاء'], ['customers_add', 'إضافة عميل جديد'], ['customers_edit', 'تعديل بيانات العملاء وإيقافهم'],
    ['customers_card', 'إصدار كارت عميل'], ['points_add', 'إضافة نقاط يدويًا'], ['points_deduct', 'خصم نقاط يدويًا وتسليم المكافآت'],
    ['customers_notify', 'إرسال رسائل للعملاء (واتساب وأعياد الميلاد)'],
  ] },
  { id: 'offers', t: 'العروض والخصومات', items: [
    ['offers_view', 'عرض العروض'], ['offers_add', 'إنشاء عرض جديد'], ['offers_edit', 'تعديل العروض'],
    ['offers_toggle', 'تفعيل أو إيقاف العروض'], ['offers_discount', 'التحكم في نسب الخصم'],
  ] },
  { id: 'reports', t: 'التقارير', items: [
    ['dashboard', 'لوحة المؤشرات'], ['reports_sales', 'عرض تقارير المبيعات'], ['reports_products', 'عرض تقارير المنتجات (المبيعات بالأصناف)'],
    ['reports_customers', 'عرض تقارير العملاء'], ['reports_employees', 'عرض تقارير الموظفين'], ['reports_export', 'تصدير التقارير (Excel)'],
  ] },
  { id: 'settings', t: 'إعدادات النظام', items: [
    ['settings_view', 'الوصول إلى الإعدادات'], ['settings_edit', 'تعديل إعدادات النظام'], ['users_manage', 'إدارة الموظفين'],
    ['perms_manage', 'إدارة الصلاحيات'], ['audit', 'عرض سجل العمليات'], ['backup', 'النسخ الاحتياطي والاسترجاع'],
    ['data_export', 'تصدير بيانات النظام'], ['data_wipe', 'حذف البيانات التشغيلية'],
  ] },
];
export const ALL = GROUPS.reduce((a, g) => a.concat(g.items.map((i) => i[0])), []);
export const LABEL = GROUPS.reduce((a, g) => { g.items.forEach((i) => { a[i[0]] = i[1]; }); return a; }, {});

// الموظفين اللي لسه ما اتحفظلهمش صلاحيات تفصيلية: بياخدوا بالظبط اللي كانوا بيقدروا يعملوه قبل كده
const FROM_OLD = {
  dashboard: ['dashboard', 'reports_sales', 'reports_products', 'reports_employees'],
  sales: ['invoices_create', 'invoices_view'],
  customers_view: ['customers_view', 'reports_customers'],
  customers_manage: ['customers_add', 'customers_edit', 'customers_card'],
  points_adjust: ['points_add', 'points_deduct'],
  void: ['invoices_void'],
  offers_manage: ['offers_view', 'offers_add', 'offers_edit', 'offers_toggle', 'offers_discount'],
  whatsapp: ['customers_notify'],
  settings: ['settings_view', 'settings_edit', 'products_view', 'products_add', 'products_edit', 'products_delete', 'products_code_new', 'products_code_edit',
    'products_price', 'products_stock', 'products_categories', 'orders_view', 'orders_edit', 'orders_cancel', 'orders_status',
    'offers_view', 'offers_add', 'offers_edit', 'offers_toggle', 'offers_discount'],
  users_manage: ['users_manage', 'perms_manage'],
  audit: ['audit'],
};
// الصلاحية التفصيلية محتاجة أنهي صلاحية قديمة علشان كود النظام نفسه يسمح بالعملية (السيرفر هنا هو اللي بيمنع فعلاً)
const TO_OLD = {
  dashboard: ['dashboard'], reports_sales: ['dashboard'], reports_products: ['dashboard'], reports_employees: ['dashboard'], reports_export: [],
  reports_customers: ['customers_view'],
  invoices_create: ['sales'], invoices_view: ['sales'], invoices_void: ['void'],
  customers_view: ['customers_view'], customers_add: ['customers_manage'], customers_edit: ['customers_manage'], customers_card: ['customers_manage', 'customers_view'],
  points_add: ['points_adjust'], points_deduct: ['points_adjust'], customers_notify: ['whatsapp'],
  offers_view: ['offers_manage', 'settings'], offers_add: ['offers_manage', 'settings'], offers_edit: ['offers_manage', 'settings'],
  offers_toggle: ['offers_manage', 'settings'], offers_discount: ['offers_manage', 'settings'],
  settings_view: ['settings'], settings_edit: ['settings'], users_manage: ['users_manage'], perms_manage: ['users_manage'], audit: ['audit'],
  backup: [], data_export: [], data_wipe: [],
};
GROUPS.forEach((g) => g.items.forEach((i) => { if (i[0].indexOf('products_') === 0 || i[0].indexOf('orders_') === 0) TO_OLD[i[0]] = ['settings']; }));

export const clean = (list) => (Array.isArray(list) ? list : String(list || '').split(',')).map(T).filter((k, i, a) => LABEL[k] && a.indexOf(k) === i);
export const fromOld = (old) => clean((old || []).reduce((a, k) => a.concat(FROM_OLD[k] || []), []));
export const toOld = (fine) => (fine || []).reduce((a, k) => { (TO_OLD[k] || []).forEach((o) => { if (a.indexOf(o) < 0) a.push(o); }); return a; }, []);

// قوالب جاهزة (المالك يقدر يعدلها أو يمسحها أو يضيف غيرها)
export const DEFAULT_TEMPLATES = [
  ['tpl_sales', 'موظف مبيعات (Sales Employee)', ['customers_view', 'customers_add', 'customers_card', 'invoices_create', 'invoices_view', 'products_view', 'orders_view', 'offers_view']],
  ['tpl_cashier', 'كاشير (Cashier)', ['customers_view', 'invoices_create', 'invoices_view', 'products_view']],
  ['tpl_manager', 'مدير المحل (Store Manager)', ALL.filter((k) => ['perms_manage', 'backup', 'data_export', 'data_wipe'].indexOf(k) < 0)],
  ['tpl_inventory', 'موظف مخزن (Inventory Employee)', ['products_view', 'products_add', 'products_edit', 'products_code_new', 'products_stock', 'products_categories', 'orders_view', 'reports_products']],
  ['tpl_cs', 'خدمة العملاء (Customer Service)', ['customers_view', 'customers_edit', 'customers_card', 'customers_notify', 'orders_view', 'orders_status', 'invoices_view', 'offers_view']],
];

/* ---------------- مين محتاج إيه ---------------- */
// كل عنصر في القائمة لازم يتحقق؛ العنصر لو Array يبقى «أي واحدة منهم»
const ANY = (...k) => k;
const ADMIN_API = {
  dashboard: ['dashboard'], links: [],
  searchCustomers: [ANY('customers_view', 'reports_customers', 'invoices_create', 'points_deduct')], getCustomer: ['customers_view'],
  ledger: [ANY('customers_view', 'reports_customers')],
  lookup: ['invoices_create'], quote: ['invoices_create'], checkout: ['invoices_create'], recentSales: ['invoices_view'],
  voidTransaction: ['invoices_void'], returnPoints: ['invoices_void'],
  createCustomer: ['customers_add'], updateCustomer: ['customers_edit'], setCustomerStatus: ['customers_edit'], setConsent: ['customers_edit'],
  commJoined: ['customers_edit'], setCustomerPin: ['customers_edit'], regenerateToken: ['customers_card'], waCardSent: ['customers_card'],
  listOffers: ['offers_view'], uploadImage: [ANY('offers_add', 'offers_edit')],
  bdayList: ['customers_notify'], bdayMark: ['customers_notify'], waOffers: ['customers_notify'], waPrepare: ['customers_notify'],
  waCommunity: ['customers_notify'], waMark: ['customers_notify'], waLog: [ANY('customers_notify', 'reports_customers')],
  getSettings: ['settings_view'], saveSettings: ['settings_edit'], saveTiers: ['settings_edit'], saveBranch: ['settings_edit'], recalc: ['settings_edit'],
  listUsers: [ANY('users_manage', 'perms_manage')], saveUser: ['users_manage'], resetPassword: ['users_manage'], activity: ['audit'],
};
const SHOP_ADMIN = {
  list: [ANY('products_view', 'offers_view')], stockMoves: ['products_view'], stockMove: ['products_stock'],
  setProduct: ['products_edit'], deleteProduct: ['products_delete'], upload: [ANY('products_add', 'products_edit')],
  saveCategory: ['products_categories'], orderCategories: ['products_categories'], deleteCategory: ['products_categories'],
  orders: ['orders_view'], orderSummary: ['orders_view'], poll: ['orders_view'], notifications: ['orders_view'], readNotifications: ['orders_view'],
  saveOrderNotes: ['orders_edit'], retryInvoice: ['orders_status'], shopSettings: ['orders_view'], saveShopSettings: ['settings_edit'],
  promos: ['offers_view'], setPromo: ['offers_toggle'], rewardsLog: ['offers_view'],
  birthdayOffer: [ANY('offers_view', 'customers_notify')], setBirthdayOffer: ['offers_toggle'], saveBirthdayOffer: ['offers_edit', 'offers_discount'],
  salesItems: ['reports_products'], dashShop: ['dashboard'],
  exportData: ['data_export'], backupInfo: ['backup'], backupCreate: ['backup'], backupRestore: ['backup'], wipeData: ['data_wipe'],
};
const OTHER = {
  rewardsAdmin: { list: ['offers_view'], remove: ['offers_toggle'], claim: ['points_deduct'], claims: [ANY('offers_view', 'points_deduct')] },
  returnsAdmin: { find: ['invoices_void'], invoice: ['invoices_void'], list: ['invoices_void'], save: ['invoices_void'], cancel: ['invoices_void'], approve: ['invoices_void'] },
  geoAdmin: { load: ['settings_view'], save: ['settings_edit'] },
  requests: { list: ['settings_view'], add: ['settings_edit'] },
  permsAdmin: { info: [ANY('users_manage', 'perms_manage')], saveUser: ['perms_manage'], saveTemplate: ['perms_manage'], removeTemplate: ['perms_manage'] },
};

const differs = (a, b) => String(a === null || a === undefined ? '' : a) !== String(b === null || b === undefined ? '' : b);
const numDiff = (a, b) => Number(a || 0) !== Number(b || 0);

// بيرجع قائمة المطلوب (كل عنصر لازم يتحقق) أو null لو العملية مش متسجلة (= للمالك بس)
export async function required(fn, action, p, sql) {
  p = p || {};
  if (fn === 'adminApi') {
    if (action === 'reports') return [p.kind === 'sales' || p.kind === 'redemptions' ? 'reports_sales' : ANY('reports_sales', 'reports_employees')];
    if (action === 'adjustPoints') return p.mode === 'add' ? ['points_add'] : p.mode === 'sub' ? ['points_deduct'] : ['points_add', 'points_deduct'];
    if (action === 'saveOffer') {
      const need = [p.offer_id ? 'offers_edit' : 'offers_add'];
      if (p.offer_id) {
        const [o] = await sql.unsafe('select active from mobily.mc_offers where offer_id = $1', [T(p.offer_id)]);
        const act = p.active !== false && p.active !== 'false';
        if (o && !!o.active !== act) need.push('offers_toggle');
      } else if (p.active === false || p.active === 'false') need.push('offers_toggle');
      return need;
    }
    if (action === 'saveSettings') {
      const v = p.values || {};
      return ['discount_percent', 'max_discount_amount'].some((k) => Object.prototype.hasOwnProperty.call(v, k)) ? await discountSettings(v, sql) : ['settings_edit'];
    }
    return ADMIN_API[action] || null;
  }
  if (fn === 'shopAdmin') {
    if (action === 'saveProduct') return productNeeds(p, sql);
    if (action === 'setOrderStatus') return [T(p.status) === 'cancelled' || T(p.status) === 'rejected' ? 'orders_cancel' : 'orders_status'];
    if (action === 'correctOrderStatus') return null; // للمالك بس زي ما هي
    if (action === 'savePromo') return promoNeeds(p, sql);
    return SHOP_ADMIN[action] || null;
  }
  if (fn === 'rewardsAdmin' && action === 'save') {
    const need = [T(p.reward_id) ? 'offers_edit' : 'offers_add'];
    if (T(p.reward_id)) {
      const [r] = await sql.unsafe('select active from mobily.mc_rewards where reward_id::text = $1', [T(p.reward_id)]);
      if (r && !!r.active !== (p.active !== false)) need.push('offers_toggle');
    }
    return need;
  }
  return (OTHER[fn] && OTHER[fn][action]) || null;
}

async function discountSettings(v, sql) {
  const rows = await sql.unsafe(`select key, value from mobily.mc_settings where key in ('discount_percent', 'max_discount_amount')`);
  const cur = {}; rows.forEach((r) => { cur[r.key] = r.value; });
  const ch = ['discount_percent', 'max_discount_amount'].some((k) => Object.prototype.hasOwnProperty.call(v, k) && numDiff(v[k], cur[k]));
  return ch ? ['settings_edit', 'offers_discount'] : ['settings_edit'];
}

async function productNeeds(p, sql) {
  const code = T(p.code);
  if (!T(p.id)) {
    const need = ['products_add'];
    if (code) need.push('products_code_new');
    if (Number(p.price || 0) || Number(p.old_price || 0)) need.push('products_price');
    return need;
  }
  const need = ['products_edit'];
  const [cur] = await sql.unsafe('select code, price, old_price, price_display from mobily.mc_shop_products where id::text = $1', [T(p.id)]);
  if (!cur) return need;
  if (differs(cur.code, code)) need.push(T(cur.code) ? 'products_code_edit' : ANY('products_code_new', 'products_code_edit'));
  if (numDiff(cur.price, p.price) || numDiff(cur.old_price, p.old_price) ||
    (Object.prototype.hasOwnProperty.call(p, 'price_display') && differs(cur.price_display || 'show', p.price_display || 'show'))) need.push('products_price');
  return need;
}

async function promoNeeds(p, sql) {
  if (!T(p.id)) {
    const need = ['offers_add', 'offers_discount'];
    if (p.active === false || p.active === 'false') need.push('offers_toggle');
    return need;
  }
  const need = ['offers_edit'];
  const [cur] = await sql.unsafe('select kind, value, max_discount, active from mobily.mc_shop_promos where id::text = $1', [T(p.id)]);
  if (!cur) return need;
  if (differs(cur.kind, p.kind) || numDiff(cur.value, p.value) || numDiff(cur.max_discount, p.max_discount)) need.push('offers_discount');
  if (!!cur.active !== !!(p.active === true || p.active === 'true' || p.active === 1)) need.push('offers_toggle');
  return need;
}

export function missing(need, fine) {
  for (const n of need || []) {
    if (Array.isArray(n)) { if (!n.some((k) => fine.indexOf(k) >= 0)) return n.map((k) => LABEL[k] || k).join(' أو '); }
    else if (fine.indexOf(n) < 0) return LABEL[n] || n;
  }
  return '';
}

/* ---------------- الصلاحيات المحفوظة ---------------- */
export async function finePerms(sql, user) {
  if (user.role === 'owner') return ALL.slice();
  const rows = await sql.unsafe('select perms from mobily.mc_user_perms where user_id = $1', [user.user_id || '']);
  return rows.length ? clean(rows[0].perms) : fromOld(user.permissions || []);
}

// العمليات الحساسة اللي بتتسجل في سجل العمليات (الكود الأساسي بيسجل عملياته لوحده)
const LOGGED = {
  shopAdmin: ['saveProduct', 'setProduct', 'deleteProduct', 'stockMove', 'saveCategory', 'orderCategories', 'deleteCategory', 'setOrderStatus', 'correctOrderStatus',
    'saveOrderNotes', 'retryInvoice', 'savePromo', 'setPromo', 'saveShopSettings', 'setBirthdayOffer', 'saveBirthdayOffer', 'exportData', 'backupCreate', 'backupRestore', 'wipeData'],
  rewardsAdmin: ['save', 'remove', 'claim'], returnsAdmin: ['save', 'approve', 'cancel'], geoAdmin: ['save'], requests: ['add'],
  permsAdmin: ['saveUser', 'saveTemplate', 'removeTemplate'],
};
export const shouldLog = (fn, action) => !!(LOGGED[fn] && LOGGED[fn].indexOf(action) >= 0);

function pick(p) {
  const o = {};
  ['id', 'name', 'code', 'price', 'status', 'reason', 'user_id', 'reward_id', 'return_id', 'txn_id', 'invoice_no', 'title', 'value', 'kind', 'active', 'field', 'sets', 'color', 'qty', 'type']
    .forEach((k) => { if (p && p[k] !== undefined && p[k] !== '' && typeof p[k] !== 'object') o[k] = p[k]; else if (p && Array.isArray(p[k]) && k === 'sets') o[k] = p[k]; });
  return o;
}
export async function audit(sql, user, action, entity, entityId, details) {
  try {
    await sql.unsafe(`insert into mobily.mc_activitylogs (log_id, created_at, user_id, username, action, entity, entity_id, details) values ($1, now(), $2, $3, $4, $5, $6, $7::text::jsonb)`,
      ['L-' + Math.random().toString(16).slice(2, 14).toUpperCase(), user.user_id || '', user.username || user.name || '', action, entity || '', T(entityId), JSON.stringify(details || {})]);
  } catch (e) { console.error('audit', e); }
}
export const auditOp = (sql, user, fn, action, p, extra) =>
  audit(sql, user, fn + '.' + action, fn, T((p && (p.id || p.user_id || p.reward_id || p.return_id || p.txn_id)) || ''), Object.assign({ name: user.name || '' }, pick(p), extra || {}));

/* ---------------- شاشة إدارة الصلاحيات ---------------- */
async function templates(sql) {
  let rows = await sql.unsafe('select id, name, perms from mobily.mc_perm_templates order by sort, created_at');
  if (!rows.length) {
    let i = 0;
    for (const t of DEFAULT_TEMPLATES) {
      await sql.unsafe('insert into mobily.mc_perm_templates (id, name, perms, sort) values ($1, $2, $3, $4) on conflict (id) do nothing', [t[0], t[1], t[2].join(','), i++]);
    }
    await sql.unsafe(`insert into mobily.mc_props (key, value) values ('PERM_TEMPLATES_SEEDED', '1') on conflict (key) do nothing`);
    rows = await sql.unsafe('select id, name, perms from mobily.mc_perm_templates order by sort, created_at');
  }
  return rows.map((r) => ({ id: r.id, name: r.name, perms: clean(r.perms) }));
}

/** ctx: { sql, user (المتحقق منه + fine) } */
export async function handlePerms(body, ctx) {
  const args = Array.isArray(body && body.args) ? body.args : [];
  const action = args[1];
  const p = args[2] && typeof args[2] === 'object' ? args[2] : {};
  const { sql, user } = ctx;
  try {
    if (action === 'info') {
      const seeded = await sql.unsafe(`select 1 from mobily.mc_props where key = 'PERM_TEMPLATES_SEEDED'`);
      const tpl = seeded.length ? (await sql.unsafe('select id, name, perms from mobily.mc_perm_templates order by sort, created_at')).map((r) => ({ id: r.id, name: r.name, perms: clean(r.perms) })) : await templates(sql);
      const users = await sql.unsafe(`select u.user_id, u.role, u.permissions, p.perms from mobily.mc_adminusers u left join mobily.mc_user_perms p on p.user_id = u.user_id`);
      return ok({
        groups: GROUPS, templates: tpl,
        users: users.map((u) => ({ user_id: u.user_id, role: u.role, perms: u.role === 'owner' ? ALL.slice() : u.perms !== null && u.perms !== undefined ? clean(u.perms) : fromOld(String(u.permissions || '').split(',')) })),
      });
    }
    if (action === 'saveUser') {
      const uid = T(p.user_id);
      if (uid === user.user_id) return bad('مينفعش تعدّل صلاحياتك بنفسك');
      const [t] = await sql.unsafe(`select u.user_id, u.role, u.permissions, p.perms from mobily.mc_adminusers u left join mobily.mc_user_perms p on p.user_id = u.user_id where u.user_id = $1`, [uid]);
      if (!t) return bad('الموظف غير موجود');
      if (t.role === 'owner') return bad('صاحب المحل معاه كل الصلاحيات دايماً');
      let next = clean(p.perms);
      if (user.role !== 'owner') {
        // الموظف اللي بيدير الصلاحيات مايقدرش يدي (أو يشيل) صلاحية مش معاه هو
        const cur = t.perms !== null && t.perms !== undefined ? clean(t.perms) : fromOld(String(t.permissions || '').split(','));
        next = clean(ALL.filter((k) => (user.fine.indexOf(k) >= 0 ? next.indexOf(k) >= 0 : cur.indexOf(k) >= 0)));
      }
      const old = toOld(next).filter((k) => k !== 'users_manage' || next.indexOf('users_manage') >= 0 || next.indexOf('perms_manage') >= 0);
      await sql.begin(async (tx) => {
        await tx.unsafe(`insert into mobily.mc_user_perms (user_id, perms, updated_at, updated_by) values ($1, $2, now(), $3)
          on conflict (user_id) do update set perms = excluded.perms, updated_at = now(), updated_by = excluded.updated_by`, [uid, next.join(','), user.name || user.username || '']);
        await tx.unsafe('update mobily.mc_adminusers set permissions = $1, updated_at = now() where user_id = $2', [old.join(','), uid]);
      });
      return ok({ user_id: uid, perms: next });
    }
    if (action === 'saveTemplate') {
      const name = T(p.name).slice(0, 80);
      if (!name) return bad('اكتب اسم الوظيفة');
      const perms = clean(p.perms).join(',');
      await templates(sql);
      if (T(p.id)) {
        const r = await sql.unsafe('update mobily.mc_perm_templates set name = $1, perms = $2, updated_at = now() where id = $3 returning id', [name, perms, T(p.id)]);
        if (!r.length) return bad('القالب غير موجود');
        return ok({ id: r[0].id });
      }
      const id = 'tpl_' + Math.random().toString(16).slice(2, 10);
      await sql.unsafe('insert into mobily.mc_perm_templates (id, name, perms, sort) values ($1, $2, $3, (select coalesce(max(sort), 0) + 1 from mobily.mc_perm_templates))', [id, name, perms]);
      return ok({ id });
    }
    if (action === 'removeTemplate') {
      await templates(sql);
      await sql.unsafe('delete from mobily.mc_perm_templates where id = $1', [T(p.id)]);
      return ok({ done: true });
    }
    return bad('طلب غير معروف');
  } catch (e) {
    console.error(e);
    return bad('حدث خطأ في الخادم، حاول مرة أخرى');
  }
}
