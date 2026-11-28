/* موبايلي - Mobily — لوحة الإدارة: «المرتجعات» (خصم نقاط المنتجات المرتجعة بعد اعتماد المرتجع)
 * بيستخدم أدوات لوحة الإدارة الموجودة: api, SESSION, esc, $, $all, toast, d, money, fmtNum, badge, busy, loading */
(function () {
  'use strict';
  function rt(action, payload) { return api('returnsAdmin', SESSION, action, payload || {}); }
  var ST = { draft: ['مسودة', 'gold'], approving: ['جاري الاعتماد', 'gold'], approved: ['معتمد', 'green'], cancelled: ['ملغي', 'gray'] };
  var FILTER = '';

  function linesTxt(lines) {
    return (lines || []).map(function (l) { return esc(l.name) + (l.qty > 1 ? ' × ' + l.qty : '') + ' <span class="muted">(' + money(l.value) + ' · ' + l.points + ' نقطة)</span>'; }).join('<br>');
  }

  function retCard(r) {
    var st = ST[r.status] || [r.status, ''];
    return '<div class="recip" style="display:block;margin-bottom:8px" data-ret="' + esc(r.return_id) + '">' +
      '<div class="row" style="justify-content:space-between;align-items:center;gap:6px;flex-wrap:wrap">' +
      '<b>مرتجع #' + r.return_no + ' · فاتورة ' + esc(r.invoice_no) + '</b> ' + badge(st[0], st[1]) + ' ' + badge(r.kind === 'full' ? 'مرتجع كلي' : 'مرتجع جزئي', '') + '</div>' +
      '<div class="small" style="margin-top:4px">' + esc(r.customer_name) + ' <span class="muted">' + esc(r.member_no) + '</span></div>' +
      '<div class="small" style="margin-top:4px">' + linesTxt(r.lines) + '</div>' +
      '<div class="small" style="margin-top:4px">النقاط المخصومة: <b class="neg">' + (r.points_total > 0 ? '-' : '') + r.points_total + '</b>' +
      (r.status === 'approved' && r.balance_after !== null ? ' · رصيد العميل بعدها: <b>' + fmtNum(r.balance_after) + '</b>' : '') + '</div>' +
      (r.note ? '<div class="small muted">ملاحظة: ' + esc(r.note) + '</div>' : '') +
      (r.error ? '<div class="err small" style="margin-top:4px">' + esc(r.error) + '</div>' : '') +
      '<div class="small muted" style="margin-top:4px">اتسجل ' + d(r.created_at, 1) + ' بواسطة ' + esc(r.created_by) +
      (r.approved_at ? ' · اتعتمد ' + d(r.approved_at, 1) + ' بواسطة ' + esc(r.approved_by) : '') +
      (r.cancelled_at ? ' · اتلغى ' + d(r.cancelled_at, 1) + ' بواسطة ' + esc(r.cancelled_by) : '') + '</div>' +
      (r.status === 'draft' ? '<div class="toolbar" style="margin-top:8px"><button class="btn sm" type="button" data-approve="' + esc(r.return_id) + '">✅ اعتماد المرتجع وخصم النقاط</button>' +
        '<button class="btn ghost sm" type="button" data-cancel="' + esc(r.return_id) + '">إلغاء المسودة</button></div>' : '') +
      '</div>';
  }

  function bindActions(root, after) {
    $all('[data-approve]', root).forEach(function (b) {
      b.onclick = function () {
        busy(b, true);
        rt('approve', { return_id: b.getAttribute('data-approve') })
          .then(function (r) { toast('تم اعتماد المرتجع وخصم ' + r.points_total + ' نقطة ✓'); after(); })
          .catch(function (e) { toast(e.message, true); busy(b, false); after(); });
      };
    });
    $all('[data-cancel]', root).forEach(function (b) {
      b.onclick = function () {
        busy(b, true);
        rt('cancel', { return_id: b.getAttribute('data-cancel') })
          .then(function () { toast('تم إلغاء المسودة'); after(); })
          .catch(function (e) { toast(e.message, true); busy(b, false); });
      };
    });
  }

  window.viewReturns = function (v) {
    v.innerHTML = '<div class="card"><h2 style="margin-top:0">↩️ مرتجع جديد</h2>' +
      '<p class="small muted">اكتب رقم الفاتورة الأصلية (فاتورة المحل أو رقم الطلب الأونلاين). المرتجع بيتسجل مسودة الأول، والنقاط مش بتتخصم غير لما تدوس «اعتماد».</p>' +
      '<div class="row"><input id="rtQ" placeholder="رقم الفاتورة" style="direction:ltr"><button class="btn ghost sm" type="button" id="rtFind">بحث</button></div>' +
      '<div id="rtInv" style="margin-top:10px"></div></div>' +
      '<div class="card" style="margin-top:12px"><h2 style="margin-top:0">المرتجعات</h2>' +
      '<div class="toolbar" id="rtTabs">' + [['', 'الكل'], ['draft', 'مسودات'], ['approved', 'معتمدة'], ['cancelled', 'ملغية']].map(function (t) {
        return '<button class="btn ' + (FILTER === t[0] ? '' : 'ghost ') + 'sm" type="button" data-f="' + t[0] + '">' + t[1] + '</button>';
      }).join('') + '</div><div id="rtList" style="margin-top:10px"></div></div>';

    function loadList() {
      loading($('#rtList'));
      rt('list', { status: FILTER }).then(function (x) {
        var el = $('#rtList'); if (!el) return;
        el.innerHTML = x.returns.length ? x.returns.map(retCard).join('') : '<div class="empty">مفيش مرتجعات</div>';
        bindActions(el, function () { loadList(); var t = $('#rtInv [data-txn]'); if (t) openInvoice(t.getAttribute('data-txn')); });
      }).catch(function (e) { $('#rtList').innerHTML = '<div class="err">' + esc(e.message) + '</div>'; });
    }
    $all('#rtTabs [data-f]').forEach(function (b) { b.onclick = function () { FILTER = b.getAttribute('data-f'); window.viewReturns(v); }; });

    function invHead(inv) {
      return '<div class="small"><b>فاتورة ' + esc(inv.invoice_no) + '</b> · ' + d(inv.created_at, 1) + ' · ' + (inv.source === 'online' ? 'طلب أونلاين' : 'فاتورة المحل') + '<br>' +
        'العميل: <b>' + esc(inv.customer_name) + '</b> <span class="muted">' + esc(inv.member_no) + '</span> · رصيده الحالي ' + fmtNum(inv.points_balance) + ' نقطة<br>' +
        'قيمة الفاتورة ' + money(inv.amount) + ' · نقاط الفاتورة <b>' + inv.points_earned + '</b>' +
        (inv.returned_points ? ' · اتخصم منها قبل كده ' + inv.returned_points : '') + ' · الباقي ' + inv.remaining_points + '</div>';
    }

    function openInvoice(txn) {
      var box = $('#rtInv'); loading(box);
      rt('invoice', { txn_id: txn }).then(function (x) {
        var inv = x.invoice, h = '<div data-txn="' + esc(inv.txn_id) + '">' + invHead(inv);
        if (inv.status === 'void') {
          h += '<div class="err" style="margin-top:8px">الفاتورة دي ملغاة، مينفعش يتعمل عليها مرتجع</div>';
        } else if (inv.source === 'online') {
          h += '<div class="tblwrap" style="margin-top:8px"><table class="tbl"><tr><th>المنتج</th><th>الكمية</th><th>رجع قبل كده</th><th>هيرجع</th><th>نقاط للقطعة</th></tr>' +
            inv.items.map(function (it) {
              return '<tr><td>' + esc(it.name) + (it.earn_points ? '' : ' <span class="small muted">(مستثنى من النقاط)</span>') + '</td><td>' + it.qty + '</td><td>' + it.returned_qty + '</td>' +
                '<td><input type="number" min="0" max="' + it.remaining_qty + '" value="0" data-key="' + esc(it.key) + '" style="width:70px;direction:ltr"' + (it.remaining_qty ? '' : ' disabled') + '></td>' +
                '<td>' + (Math.round(it.unit_points * 100) / 100) + '</td></tr>';
            }).join('') + '</table></div>' +
            '<div class="toolbar" style="margin-top:6px"><button class="btn ghost sm" type="button" id="rtAll">المرتجع كلي (كل الباقي)</button></div>';
        } else {
          var left = Math.round((inv.amount - inv.returned_value) * 100) / 100;
          h += '<p class="small muted" style="margin:8px 0 4px">فاتورة المحل مفيهاش منتجات متسجلة، اكتب اسم المنتج المرتجع وقيمته. الباقي في الفاتورة: ' + money(left) + '</p>' +
            '<div id="rtRows"></div><div class="toolbar" style="margin-top:6px"><button class="btn ghost sm" type="button" id="rtAdd">+ منتج تاني</button>' +
            '<button class="btn ghost sm" type="button" id="rtAll">المرتجع كلي (كل الباقي)</button></div>';
        }
        if (inv.status !== 'void') {
          h += '<input id="rtNote" placeholder="ملاحظة (اختياري)" style="margin-top:8px">' +
            '<div class="toolbar" style="margin-top:8px"><button class="btn sm" type="button" id="rtSave">حفظ المرتجع كمسودة</button></div>';
        }
        if (x.returns.length) h += '<h3 style="margin:14px 0 6px">مرتجعات الفاتورة دي</h3>' + x.returns.map(retCard).join('');
        box.innerHTML = h + '</div>';
        bindActions(box, function () { openInvoice(inv.txn_id); loadList(); });
        if (inv.status === 'void') return;

        function addRow(name, value) {
          var r = document.createElement('div'); r.className = 'row'; r.style.marginBottom = '6px';
          r.innerHTML = '<input data-n placeholder="اسم المنتج المرتجع" value="' + esc(name || '') + '"><input data-v type="number" min="0" step="0.01" placeholder="القيمة" style="width:110px;direction:ltr" value="' + (value || '') + '">';
          $('#rtRows').appendChild(r);
        }
        if (inv.source !== 'online') { addRow(); $('#rtAdd').onclick = function () { addRow(); }; }
        $('#rtAll').onclick = function () {
          if (inv.source === 'online') $all('[data-key]', box).forEach(function (i) { i.value = i.max; });
          else { $('#rtRows').innerHTML = ''; addRow('', left); }
        };
        $('#rtSave').onclick = function () {
          var b = this, lines;
          if (inv.source === 'online') lines = $all('[data-key]', box).map(function (i) { return { key: i.getAttribute('data-key'), qty: Number(i.value) || 0 }; }).filter(function (l) { return l.qty > 0; });
          else lines = $all('#rtRows .row').map(function (r) { return { name: $('[data-n]', r).value, value: $('[data-v]', r).value }; });
          busy(b, true);
          rt('save', { txn_id: inv.txn_id, lines: lines, note: $('#rtNote').value })
            .then(function (r) { toast('اتسجل مسودة: هيتخصم ' + r.points_total + ' نقطة بعد الاعتماد'); openInvoice(inv.txn_id); loadList(); })
            .catch(function (e) { toast(e.message, true); busy(b, false); });
        };
      }).catch(function (e) { box.innerHTML = '<div class="err">' + esc(e.message) + '</div>'; });
    }

    function find() {
      var q = $('#rtQ').value.trim(); if (!q) return;
      var box = $('#rtInv'); loading(box);
      rt('find', { invoice_no: q }).then(function (x) {
        if (x.invoices.length === 1) return openInvoice(x.invoices[0].txn_id);
        box.innerHTML = '<p class="small muted">في أكتر من فاتورة بالرقم ده، اختار:</p>' + x.invoices.map(function (inv) {
          return '<div class="recip" style="display:block;margin-bottom:6px">' + invHead(inv) + '<button class="btn ghost sm" type="button" data-pick="' + esc(inv.txn_id) + '" style="margin-top:6px">اختار</button></div>';
        }).join('');
        $all('[data-pick]', box).forEach(function (b) { b.onclick = function () { openInvoice(b.getAttribute('data-pick')); }; });
      }).catch(function (e) { box.innerHTML = '<div class="err">' + esc(e.message) + '</div>'; });
    }
    $('#rtFind').onclick = find;
    $('#rtQ').addEventListener('keydown', function (e) { if (e.key === 'Enter') find(); });
    loadList();
  };
})();
