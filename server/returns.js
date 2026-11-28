/**
 * موبايلي - Mobily — المرتجعات وخصم النقاط (Returns & Points Adjustment)
 *   fn 'returnsAdmin' → الإدارة (صلاحية «إلغاء فاتورة» void):
 *     find     : البحث عن الفاتورة الأصلية برقمها (فاتورة فرع أو طلب أونلاين ONL-…)
 *     list     : آخر المرتجعات
 *     save     : تسجيل مرتجع كمسودة (مفيش خصم نقاط)
 *     approve  : اعتماد المرتجع ← خصم نقاط المنتجات المرتجعة بس، مرة واحدة
 *     cancel   : إلغاء مسودة
 * النقاط بتتحسب من نقاط الفاتورة الأصلية بنسبة قيمة المنتج المرتجع للقيمة اللي اتحسبت عليها النقاط.
 * المنتج المستثنى من النقاط قيمته في الحساب صفر، فمفيش خصم عنه.
 * المرتجع الكلي (لما كل الفاتورة ترجع) بيلغي كل نقاط الفاتورة بالظبط.
 * الخصم نفسه بيتسجل في سجل النقاط (mc_pointsledger) عن طريق النظام الأساسي (adminApi returnPoints)،
 * حركة لكل منتج، والنوع RETURN، ومفيش حركة قديمة بتتمسح.
 */

const T = (s) => String(s === undefined || s === null ? '' : s).trim();
const ok = (data) => ({ result: { ok: true, data } });
const bad = (error) => ({ result: { ok: false, error } });
const money2 = (n) => Math.round((Number(n) || 0) * 100) / 100;
const J = (v, d) => { if (v === null || v === undefined) return d; if (typeof v === 'string') { try { return JSON.parse(v); } catch (e) { return d; } } return v; };
const rid = () => 'RT-' + crypto.randomUUID().replace(/-/g, '').slice(0, 12).toUpperCase();

/** بيانات الفاتورة الأصلية + المنتجات اللي ممكن ترجع + اللي رجع قبل كده */
async function invoiceView(sql, txnId) {
  const [t] = await sql.unsafe(`select t.txn_id, t.invoice_no, t.customer_id, t.member_no, t.amount, t.net_amount, t.eligible_amount, t.points_earned, t.category,
      t.status, t.created_at, t.details, t.shop_order_id::text as shop_order_id, c.name as customer_name, c.points_balance
    from mobily.mc_transactions t left join mobily.mc_customers c on c.customer_id = t.customer_id where t.txn_id = $1`, [txnId]);
  if (!t) return null;
  const P = Math.round(Number(t.points_earned) || 0);
  let items = null, pointsNull = false;
  if (t.shop_order_id) {
    const [o] = await sql.unsafe('select items, points_amount from mobily.mc_shop_orders where id = $1', [t.shop_order_id]);
    if (o) { items = J(o.items, []); pointsNull = o.points_amount === null || o.points_amount === undefined; }
  }
  if (!items && t.details) { const d = J(t.details, {}); if (Array.isArray(d.items)) { items = d.items; pointsNull = d.points_amount === null || d.points_amount === undefined; } }
  const done = await sql.unsafe(`select return_id, return_no, status, lines, points_total from mobily.mc_returns where txn_id = $1 and status in ('approved','approving') order by created_at`, [txnId]);
  const retQty = {}; let retValue = 0, retPoints = 0;
  done.forEach((r) => {
    retPoints += Number(r.points_total) || 0;
    J(r.lines, []).forEach((l) => { if (l.key && l.key[0] === 'i') retQty[l.key] = (retQty[l.key] || 0) + Number(l.qty || 0); retValue = money2(retValue + Number(l.value || 0)); });
  });
  const out = {
    txn_id: t.txn_id, invoice_no: t.invoice_no, customer_id: t.customer_id, customer_name: t.customer_name || '', member_no: t.member_no,
    points_balance: Number(t.points_balance || 0), amount: Number(t.amount), net_amount: Number(t.net_amount), points_earned: P,
    status: t.status, created_at: t.created_at, source: items ? 'online' : 'branch', category: t.category || '',
    returned_points: retPoints, returned_value: retValue, remaining_points: Math.max(0, P - retPoints),
  };
  if (items) {
    // القيمة اللي اتحسبت عليها النقاط لكل منتج (بعد خصم العروض). طلب قديم من غير points_amount = النقاط على المبلغ كله
    const elig = items.map((i) => pointsNull ? Number(i.line_total || 0) : (i.earn_points === false ? 0 : Math.max(0, Number(i.line_total || 0) - Number(i.offer_discount || 0))));
    const base = elig.reduce((a, b) => a + b, 0);
    out.items = items.map((i, n) => {
      const qty = Number(i.qty) || 0, key = 'i' + n;
      return { key, name: T(i.name) + (i.color ? ' - ' + i.color : '') + (i.variant ? ' - ' + i.variant : ''), code: i.code || '', qty, unit_value: qty ? money2(Number(i.line_total || 0) / qty) : 0,
        returned_qty: retQty[key] || 0, remaining_qty: Math.max(0, qty - (retQty[key] || 0)), earn_points: elig[n] > 0,
        unit_points: base > 0 && qty ? P * elig[n] / base / qty : 0 };
    });
  }
  return out;
}

/** حساب سطور المرتجع ونقاطها من اختيار الموظف */
function buildLines(inv, input) {
  const lines = [];
  const P = inv.points_earned;
  if (inv.source === 'online') {
    const want = {};
    (Array.isArray(input) ? input : []).forEach((x) => { want[T(x.key)] = Math.floor(Number(x.qty) || 0); });
    inv.items.forEach((it) => {
      const q = want[it.key] || 0;
      if (q <= 0) return;
      if (q > it.remaining_qty) throw new Error('«' + it.name + '»: المتاح للإرجاع ' + it.remaining_qty + ' بس');
      lines.push({ key: it.key, name: it.name, qty: q, value: money2(it.unit_value * q), raw: it.unit_points * q, earn_points: it.earn_points });
    });
  } else {
    let left = money2(inv.amount - inv.returned_value);
    (Array.isArray(input) ? input : []).forEach((x, n) => {
      const name = T(x.name).slice(0, 120), value = money2(x.value);
      if (!name && !(value > 0)) return;
      if (!name) throw new Error('اكتب اسم المنتج المرتجع');
      if (!(value > 0)) throw new Error('اكتب قيمة «' + name + '»');
      if (value > left + 0.001) throw new Error('قيمة المرتجع أكبر من الباقي في الفاتورة (' + left + ' ج)');
      left = money2(left - value);
      lines.push({ key: 'm' + (n + 1), name, qty: Math.max(1, Math.floor(Number(x.qty) || 1)), value, raw: inv.amount > 0 ? P * value / inv.amount : 0, earn_points: P > 0 });
    });
  }
  if (!lines.length) throw new Error('اختار المنتجات المرتجعة');
  // نقاط كل منتج، وفي المرتجع الكلي الباقي كله بالظبط
  const room = Math.max(0, P - inv.returned_points);
  lines.forEach((l) => { l.points = Math.round(l.raw); delete l.raw; });
  let full;
  if (inv.source === 'online') {
    const after = {}; lines.forEach((l) => { after[l.key] = l.qty; });
    full = inv.items.every((it) => it.remaining_qty - (after[it.key] || 0) <= 0);
  } else {
    full = money2(inv.amount - inv.returned_value - lines.reduce((a, l) => a + l.value, 0)) <= 0.001;
  }
  let sum = lines.reduce((a, l) => a + l.points, 0);
  if (full && sum !== room) {
    const target = lines.filter((l) => l.earn_points).pop() || lines[lines.length - 1];
    target.points = Math.max(0, target.points + room - sum);
    sum = lines.reduce((a, l) => a + l.points, 0);
  }
  for (let i = lines.length - 1; i >= 0 && sum > room; i--) { const cut = Math.min(lines[i].points, sum - room); lines[i].points -= cut; sum -= cut; }
  return { lines, kind: full ? 'full' : 'partial', points_total: sum };
}

function publicReturn(r) {
  return { return_id: r.return_id, return_no: Number(r.return_no), txn_id: r.txn_id, invoice_no: r.invoice_no, customer_id: r.customer_id, customer_name: r.customer_name || '',
    member_no: r.member_no || '', source: r.source, kind: r.kind, status: r.status, lines: J(r.lines, []), points_total: Number(r.points_total || 0),
    balance_after: r.balance_after === null || r.balance_after === undefined ? null : Number(r.balance_after), note: r.note || '', error: r.error || '',
    created_by: r.created_by, created_at: r.created_at, approved_by: r.approved_by, approved_at: r.approved_at, cancelled_by: r.cancelled_by, cancelled_at: r.cancelled_at };
}
const RET_COLS = `r.*, c.name as customer_name, c.member_no`;

async function getReturn(sql, id) {
  const [r] = await sql.unsafe(`select ${RET_COLS} from mobily.mc_returns r left join mobily.mc_customers c on c.customer_id = r.customer_id where r.return_id = $1`, [T(id)]);
  return r || null;
}

export async function handleReturns(body, ctx) {
  const args = Array.isArray(body && body.args) ? body.args : [];
  const { sql } = ctx;
  try {
    const [token, action] = [args[0], args[1]];
    const p = args[2] && typeof args[2] === 'object' ? args[2] : {};
    const user = await ctx.verifyAdmin(token);
    if (!user.ok) return { result: user.res };
    if ((user.permissions || []).indexOf('void') < 0) return bad('ليس لديك صلاحية: المرتجعات');
    const who = T(user.name);

    if (action === 'find') {
      const q = T(p.invoice_no).replace(/^#/, '');
      if (!q) return bad('اكتب رقم الفاتورة');
      // رقم طلب أونلاين لوحده (مثلاً 1005) = فاتورته ONL-1005
      const rows = await sql.unsafe(`select txn_id from mobily.mc_transactions where upper(invoice_no) = upper($1) or upper(invoice_no) = upper('ONL-' || $1)
        order by created_at desc limit 10`, [q]);
      if (!rows.length) return bad('مفيش فاتورة بالرقم ده');
      const list = [];
      for (const r of rows) list.push(await invoiceView(sql, r.txn_id));
      return ok({ invoices: list });
    }

    if (action === 'invoice') {
      const inv = await invoiceView(sql, T(p.txn_id));
      if (!inv) return bad('الفاتورة غير موجودة');
      const rets = await sql.unsafe(`select ${RET_COLS} from mobily.mc_returns r left join mobily.mc_customers c on c.customer_id = r.customer_id where r.txn_id = $1 order by r.created_at desc`, [inv.txn_id]);
      return ok({ invoice: inv, returns: rets.map(publicReturn) });
    }

    if (action === 'list') {
      const st = ['draft', 'approved', 'cancelled'].indexOf(T(p.status)) >= 0 ? T(p.status) : '';
      const rows = await sql.unsafe(`select ${RET_COLS} from mobily.mc_returns r left join mobily.mc_customers c on c.customer_id = r.customer_id
        ${st ? 'where r.status = $1' : ''} order by r.created_at desc limit 200`, st ? [st] : []);
      return ok({ returns: rows.map(publicReturn) });
    }

    if (action === 'save') {
      const inv = await invoiceView(sql, T(p.txn_id));
      if (!inv) return bad('الفاتورة غير موجودة');
      if (inv.status === 'void') return bad('الفاتورة دي ملغاة، مينفعش يتعمل عليها مرتجع');
      const b = buildLines(inv, p.lines);
      const note = T(p.note).slice(0, 300);
      if (T(p.return_id)) {
        const [r] = await sql.unsafe(`update mobily.mc_returns set lines = $2::text::jsonb, kind = $3, points_total = $4, note = $5, error = '', updated_at = now()
          where return_id = $1 and txn_id = $6 and status = 'draft' returning return_id`, [T(p.return_id), JSON.stringify(b.lines), b.kind, b.points_total, note, inv.txn_id]);
        if (!r) return bad('المرتجع ده مش مسودة، مينفعش يتعدل');
        return ok(publicReturn(await getReturn(sql, r.return_id)));
      }
      const id = rid();
      await sql.unsafe(`insert into mobily.mc_returns (return_id, txn_id, invoice_no, customer_id, source, kind, status, lines, points_total, note, created_by)
        values ($1, $2, $3, $4, $5, $6, 'draft', $7::text::jsonb, $8, $9, $10)`, [id, inv.txn_id, inv.invoice_no, inv.customer_id, inv.source, b.kind, JSON.stringify(b.lines), b.points_total, note, who]);
      return ok(publicReturn(await getReturn(sql, id)));
    }

    if (action === 'cancel') {
      const [r] = await sql.unsafe(`update mobily.mc_returns set status = 'cancelled', cancelled_by = $2, cancelled_at = now(), updated_at = now()
        where return_id = $1 and status = 'draft' returning return_id`, [T(p.return_id), who]);
      if (!r) return bad('المسودة دي مش موجودة أو اتعتمدت');
      return ok(publicReturn(await getReturn(sql, r.return_id)));
    }

    if (action === 'approve') {
      const id = T(p.return_id);
      // 1) حجز المرتجع + إعادة الحساب على آخر حالة للفاتورة (مرتجع واحد بس للفاتورة في نفس اللحظة)
      const claim = await sql.begin(async (tx) => {
        const [r0] = await tx.unsafe('select txn_id from mobily.mc_returns where return_id = $1', [id]);
        if (!r0) throw new Error('المرتجع غير موجود');
        await tx.unsafe('select pg_advisory_xact_lock(7781002, hashtext($1))', [r0.txn_id]);
        const [r] = await tx.unsafe(`select * from mobily.mc_returns where return_id = $1 for update`, [id]);
        if (r.status === 'approved') return { already: true };
        if (r.status === 'cancelled') throw new Error('المرتجع ده ملغي');
        if (r.status === 'approving' && !(r.claim_at && Date.now() - new Date(r.claim_at).getTime() > 120000)) throw new Error('المرتجع بيتعتمد دلوقتي، استنى ثواني');
        let lines = J(r.lines, []), total = Number(r.points_total) || 0, kind = r.kind;
        if (r.status === 'draft') {
          const inv = await invoiceView(tx, r.txn_id);
          if (!inv) throw new Error('الفاتورة غير موجودة');
          if (inv.status === 'void') throw new Error('الفاتورة دي ملغاة، مينفعش يتعمل عليها مرتجع');
          const input = inv.source === 'online' ? lines.map((l) => ({ key: l.key, qty: l.qty })) : lines.map((l) => ({ name: l.name, value: l.value, qty: l.qty }));
          const b = buildLines(inv, input);
          lines = b.lines; total = b.points_total; kind = b.kind;
        }
        await tx.unsafe(`update mobily.mc_returns set status = 'approving', claim_at = now(), lines = $2::text::jsonb, points_total = $3, kind = $4, error = '', updated_at = now() where return_id = $1`,
          [id, JSON.stringify(lines), total, kind]);
        return { r, lines, total };
      });
      if (claim.already) return ok(publicReturn(await getReturn(sql, id)));
      const r = claim.r;
      // 2) خصم النقاط — ref_id بيبدأ برقم الفاتورة الأصلية عشان تتربط بيها (النظام الأساسي بيرفض أي حركة اتسجلت قبل كده لنفس المنتج في نفس المرتجع)
      const entries = claim.lines.filter((l) => l.points > 0).map((l) => ({
        ref_id: r.txn_id + ':' + id + ':' + l.key, points: l.points, product: l.name, qty: l.qty, value: l.value,
        reason: 'Return – مرتجع: ' + l.name + (l.qty > 1 ? ' × ' + l.qty : '') + ' – فاتورة ' + r.invoice_no,
      }));
      let balance = null;
      if (entries.length) {
        const out = await ctx.core({ fn: 'adminApi', args: [token, 'returnPoints', { return_id: id, txn_id: r.txn_id, customer_id: r.customer_id, entries }, ''] });
        const res = out && out.result;
        if (!res || !res.ok) {
          const msg = (res && res.error) || 'تعذر خصم النقاط';
          await sql.unsafe(`update mobily.mc_returns set status = 'draft', claim_at = null, error = $2, updated_at = now() where return_id = $1 and status = 'approving'`, [id, msg.slice(0, 300)]);
          return bad(msg);
        }
        balance = Number(res.data.balance);
      } else {
        const [c] = await sql.unsafe('select points_balance from mobily.mc_customers where customer_id = $1', [r.customer_id]);
        balance = c ? Number(c.points_balance) : null;
      }
      // 3) المرتجع اتعتمد
      await sql.unsafe(`update mobily.mc_returns set status = 'approved', approved_by = $2, approved_at = now(), balance_after = $3, error = '', updated_at = now()
        where return_id = $1 and status = 'approving'`, [id, who, balance]);
      return ok(publicReturn(await getReturn(sql, id)));
    }

    return bad('طلب غير معروف');
  } catch (e) {
    if (e && e.message && !/^(syntax|relation|column)/.test(e.message)) return bad(e.message);
    console.error(e);
    return bad('حدث خطأ في الخادم، حاول مرة أخرى');
  }
}
