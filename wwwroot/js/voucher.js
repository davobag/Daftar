/* Voucher page (سند حسابداری): one debit row and one credit row, each an account (کل/معین) plus an optional floating detail (تفصیلی), one amount. */
(function () {
  "use strict";
  var $ = D.$, toFa = D.toFa, esc = D.esc;
  var entries = [], editing = null; // editing = the entry being changed
  var listDay = null, highlight = null, pendingDelete = null, inlineEdit = false; // vouchers list under the form
  var touch = window.matchMedia && matchMedia("(pointer: coarse)").matches;

  function accPicker(prefix, next) {
    return D.makePicker({
      input: prefix, list: prefix + "List", hint: prefix + "Hint", noNew: true,
      missingHint: "این حساب تعریف نشده؛ از «کدینگ حساب‌ها» بسازید.",
      pool: function () { return D.treeOrder().map(function (x) { return x.a; }); },
      label: function (a) { return D.pathOf(a); },
      onChange: updateHint, next: next
    });
  }
  function detPicker(prefix, next) {
    return D.makePicker({
      input: prefix, list: prefix + "List", hint: prefix + "Hint", noNew: true,
      missingHint: "این تفصیلی تعریف نشده؛ از «کدینگ حساب‌ها» بسازید.",
      pool: function () { return D.details; },
      label: function (d) { return d.name; },
      next: next
    });
  }
  var drAcc = accPicker("vDrAcc", function () { $("vDrDet").focus(); });
  var drDet = detPicker("vDrDet", function () { $("vCrAcc").focus(); });
  var crAcc = accPicker("vCrAcc", function () { $("vCrDet").focus(); });
  var crDet = detPicker("vCrDet", function () { $("vAmount").focus(); });
  var pickers = [drAcc, drDet, crAcc, crDet];

  function updateHint() {
    var v = D.parseAmount($("vAmount").value), other = D.cfg.inputCurrency === "Toman" ? "Rial" : "Toman";
    $("vAmountHint").innerHTML = v > 0 ? "<b>" + (other === "Toman" ? v * D.inFactor() / 10 : v * D.inFactor()).toLocaleString("fa-IR") + "</b> " + D.unitName[other] : "";
  }
  $("vAmount").addEventListener("input", updateHint);

  // transfer fee: a separate voucher, debit = fee account from settings, credit = the bank on this voucher's credit row
  function updateFeeHint() {
    var f = D.parseAmount($("vFee").value), hint = $("vFeeHint"), feeAcc = D.accById(D.cfg.transferFeeAccountId);
    if (!(f > 0)) { hint.textContent = feeAcc ? "اگر خالی یا صفر باشد سند کارمزد ثبت نمی‌شود." : ""; return; }
    if (!feeAcc) { hint.innerHTML = 'حساب کارمزد در <a href="/settings">تنظیمات</a> انتخاب نشده.'; return; }
    var bank = crAcc.selected;
    hint.innerHTML = "سند جدا: <b>" + esc(feeAcc.name) + "</b> بدهکار، " + (bank ? "<b>" + esc(bank.name) + "</b> بستانکار" : "ردیف بستانکار (بانک) را پر کنید") + ".";
  }
  $("vFee").addEventListener("input", updateFeeHint);
  $("vCrAcc").addEventListener("input", updateFeeHint);

  // Enter moves forward: date → debit account; the last field (amount) submits
  $("vDate").addEventListener("keydown", function (ev) { if (ev.key === "Enter") { ev.preventDefault(); $("vDesc").focus(); } });
  $("vDesc").addEventListener("keydown", function (ev) { if (ev.key === "Enter") { ev.preventDefault(); $("vDrAcc").focus(); } });

  function resetForm(keep) {
    editing = null; inlineEdit = false;
    var keepDate = keep && $("vDate").value, keepMethod = keep && $("vMethod").value;
    $("voucherForm").reset();
    $("vDate").value = keepDate || toFa(D.todayJ());
    if (keepMethod) $("vMethod").value = keepMethod;
    pickers.forEach(function (p) { p.set(null, true); p.close(); });
    $("vErr").textContent = ""; $("editNote").hidden = true; $("vBack").hidden = true; $("vReset").hidden = false;
    $("vTitle").textContent = "صدور سند حسابداری"; $("vSave").textContent = "ثبت سند"; $("vSave").disabled = false;
    $("vFeeWrap").hidden = false;
    updateHint(); updateFeeHint();
  }
  $("vReset").addEventListener("click", function () { resetForm(false); $("vDrAcc").focus(); });

  function startEdit(id, inline) {
    var e = entries.find(function (x) { return String(x.id) === String(id); });
    if (!e) { $("vErr").textContent = "سند شماره " + toFa(id) + " پیدا نشد."; return; }
    resetForm(false);
    editing = e; inlineEdit = !!inline;
    var v = D.asVoucher(e);
    $("vTitle").textContent = "اصلاح سند شماره " + toFa(e.id);
    $("vSave").textContent = "ذخیره‌ی اصلاحات";
    $("vReset").hidden = true; $("vBack").hidden = false;
    $("vBack").textContent = inline ? "انصراف از اصلاح" : "انصراف";
    $("vFeeWrap").hidden = true; // the fee is its own voucher; edit it there
    listDay = e.date; highlight = e.id; renderList();
    $("vDate").value = toFa(e.date); $("vMethod").value = e.method; $("vDesc").value = e.desc || "";
    $("editNote").hidden = false;
    if (v.both) {
      $("editNote").textContent = "این سند قدیمی هم بدهکار (" + D.fmtOut(e.debit) + ") و هم بستانکار (" + D.fmtOut(e.credit) + ") دارد و در این فرم جا نمی‌شود. آن را از «دفاتر و تراز» حذف و دوباره ثبت کنید.";
      $("vSave").disabled = true;
      return;
    }
    $("editNote").textContent = "در حال اصلاح سند. ثبت‌شده در " + toFa(new Date(e.createdAt).toLocaleDateString("fa-IR")) + ".";
    if (v.dr) { drAcc.set(D.accById(v.dr.acc), true); drDet.set(D.detById(v.dr.det), true); }
    if (v.cr) { crAcc.set(D.accById(v.cr.acc), true); crDet.set(D.detById(v.cr.det), true); }
    $("vAmount").value = toFa(v.amount / D.inFactor());
    updateHint();
    if (!touch) $("vAmount").focus();
  }

  $("voucherForm").addEventListener("submit", function (ev) {
    ev.preventDefault();
    var err = $("vErr");
    function fail(m) { err.textContent = m; return; }
    var date = D.normDate($("vDate").value), amount = D.parseAmount($("vAmount").value);
    if (!date) return fail("تاریخ سند را به شکل ۱۴۰۵/۰۹/۰۳ وارد کنید.");
    var rows = [["بدهکار", "vDrAcc", drAcc, "vDrDet", drDet], ["بستانکار", "vCrAcc", crAcc, "vCrDet", crDet]];
    for (var i = 0; i < rows.length; i++) {
      var r = rows[i];
      if (D.normName($(r[1]).value) && !r[2].selected) return fail("حساب ردیف " + r[0] + " را از فهرست انتخاب کنید.");
      if (D.normName($(r[3]).value) && !r[4].selected) return fail("تفصیلی ردیف " + r[0] + " را از فهرست انتخاب کنید.");
      if (r[4].selected && !r[2].selected) return fail("برای تفصیلی ردیف " + r[0] + " حساب کل/معین هم لازم است.");
    }
    var dr = drAcc.selected ? { acc: drAcc.selected.id, det: drDet.selected ? drDet.selected.id : null } : null;
    var cr = crAcc.selected ? { acc: crAcc.selected.id, det: crDet.selected ? crDet.selected.id : null } : null;
    if (!dr && !cr) return fail("دست کم یکی از ردیف‌های بدهکار یا بستانکار را پر کنید.");
    if (dr && cr && dr.acc === cr.acc) return fail("حساب بدهکار و بستانکار نمی‌تواند یکی باشد.");
    if (isNaN(amount) || amount <= 0) return fail("مبلغ را به " + D.unitName[D.cfg.inputCurrency] + " و بدون اعشار وارد کنید.");
    var fee = editing ? 0 : D.parseAmount($("vFee").value);
    if (isNaN(fee) || fee < 0) return fail("کارمزد را به " + D.unitName[D.cfg.inputCurrency] + " و بدون اعشار وارد کنید، یا خالی بگذارید.");
    if (fee > 0 && !D.accById(D.cfg.transferFeeAccountId)) return fail("حساب کارمزد انتقال را اول در تنظیمات انتخاب کنید.");
    if (fee > 0 && !cr) return fail("برای کارمزد، ردیف بستانکار (بانکی که پول از آن برداشته می‌شود) را پر کنید.");
    if (fee > 0 && cr.acc === D.cfg.transferFeeAccountId) return fail("حساب کارمزد با حساب بستانکار یکی است.");
    err.textContent = "";

    // keep the original orientation when editing, so an entry booked on its credit side stays there
    var primary = editing ? D.asVoucher(editing).primary : (dr ? "dr" : "cr");
    if (primary === "dr" && !dr) primary = "cr";
    if (primary === "cr" && !cr) primary = "dr";
    var main = primary === "dr" ? dr : cr, other = primary === "dr" ? cr : dr, rial = amount * D.inFactor();
    var payload = {
      date: date, accountId: main.acc, detailId: main.det,
      debit: primary === "dr" ? rial : 0, credit: primary === "cr" ? rial : 0,
      counterAccountId: other ? other.acc : null, counterDetailId: other ? other.det : null,
      paymentMethod: $("vMethod").value, description: $("vDesc").value.trim(),
      transferFee: fee > 0 ? fee * D.inFactor() : 0
    };
    var wasEdit = editing, btn = $("vSave"); btn.disabled = true;
    D.api(wasEdit ? "PUT" : "POST", wasEdit ? "/api/entries/" + wasEdit.id : "/api/entries", payload).then(function (saved) {
      var e = D.fromServer(saved);
      if (wasEdit) {
        entries = entries.map(function (x) { return x.id === e.id ? e : x; });
        D.setStatus("سند شماره " + toFa(e.id) + " اصلاح شد.");
        if (!inlineEdit) { setTimeout(goBack, 400); return; }
        resetForm(true); btn.disabled = false;
        listDay = e.date; highlight = e.id; renderList();
        return;
      }
      entries.push(e);
      resetForm(true);
      listDay = e.date; highlight = e.id; renderList();
      if (fee > 0) D.api("GET", "/api/entries").then(function (all) { entries = (all || []).map(D.fromServer); renderList(); });
      D.setStatus("سند شماره " + toFa(e.id) + " ثبت شد." + (fee > 0 ? " سند کارمزد انتقال هم ثبت شد." : ""));
      if (!touch) $("vDrAcc").focus(); else window.scrollTo({ top: 0, behavior: "smooth" });
    }).catch(function (e) {
      err.textContent = "ثبت نشد: " + ((e && e.message) || "اتصال به سرور برقرار نیست.");
    }).then(function () { if (!wasEdit) btn.disabled = false; });
  });
  // amount is the last field: Enter there submits (the browser does that for a form with a submit button)

  function backUrl() {
    try { var r = new URL(document.referrer); if (r.origin === location.origin && r.pathname !== "/voucher") return r.pathname + r.search; } catch (e) { /* no referrer */ }
    return "/";
  }
  function goBack() { location.href = backUrl(); }
  $("vBack").addEventListener("click", function (ev) {
    ev.preventDefault();
    if (inlineEdit) { resetForm(true); renderList(); } else goBack();
  });

  // ---------- vouchers of one day, under the form ----------
  function timeOf(ms) { var d = new Date(ms); return toFa(D.pad(d.getHours()) + ":" + D.pad(d.getMinutes())); }
  function side(s) { return s ? D.sideLabel(s.acc, s.det) : '<span class="counter missing">؟</span>'; }
  function dayList() {
    var counts = {};
    entries.forEach(function (e) { counts[e.date] = (counts[e.date] || 0) + 1; });
    if (listDay && !counts[listDay]) counts[listDay] = 0;
    return { counts: counts, dates: Object.keys(counts).sort() };
  }
  function renderList() {
    var dl = dayList(), dates = dl.dates;
    if (!listDay) listDay = dates.length ? dates[dates.length - 1] : D.todayJ();
    if (!dl.counts.hasOwnProperty(listDay)) { dl.counts[listDay] = 0; dates.push(listDay); dates.sort(); }
    var di = dates.indexOf(listDay);
    $("lDay").innerHTML = dates.slice().reverse().map(function (d) {
      return '<option value="' + d + '">' + toFa(d) + " (" + D.fmt(dl.counts[d]) + " سند)</option>";
    }).join("");
    $("lDay").value = listDay;
    $("lPrev").disabled = $("lFirst").disabled = di <= 0;
    $("lNext").disabled = $("lLast").disabled = di >= dates.length - 1;
    var list = entries.filter(function (e) { return e.date === listDay; })
      .sort(function (a, b) { return (a.createdAt - b.createdAt) || (a.id - b.id); });
    $("vListNote").textContent = "(" + toFa(listDay) + "، " + D.fmt(list.length) + " سند)";
    $("vListBody").innerHTML = list.map(function (e) {
      var v = D.asVoucher(e), cls = [];
      if (String(e.id) === String(highlight)) cls.push("just-saved");
      if (editing && editing.id === e.id) cls.push("selected");
      var actions = String(pendingDelete) === String(e.id)
        ? '<span class="confirm">حذف شود؟ <button type="button" class="small danger" data-del-yes="' + e.id + '">بله</button><button type="button" class="small" data-del-no="1">نه</button></span>'
        : '<button type="button" class="small" data-edit="' + e.id + '">اصلاح</button> <button type="button" class="small" data-del="' + e.id + '">حذف</button>';
      return "<tr" + (cls.length ? ' class="' + cls.join(" ") + '"' : "") + '><td class="acts-col">' + actions + '</td><td class="amt">' + toFa(e.id) + '</td><td class="time">' + timeOf(e.createdAt) + "</td>" +
        "<td>" + side(v.dr) + "</td><td>" + side(v.cr) + "</td>" +
        '<td class="amt">' + (v.both ? D.fmtOut(e.debit) + " / " + D.fmtOut(e.credit) : D.fmtOut(v.amount)) + "</td>" +
        "<td>" + esc(e.method) + '</td><td class="desc">' + esc(e.desc) + "</td></tr>";
    }).join("");
    $("vListBody").closest(".table-scroll").hidden = !list.length;
    $("vListEmpty").hidden = !!list.length;
  }
  function stepDay(to) {
    var dates = dayList().dates, i = dates.indexOf(listDay);
    if (to === "first") listDay = dates[0]; else if (to === "last") listDay = dates[dates.length - 1];
    else if (dates[i + to]) listDay = dates[i + to];
    highlight = null; pendingDelete = null; renderList();
  }
  $("lPrev").addEventListener("click", function () { stepDay(-1); });
  $("lNext").addEventListener("click", function () { stepDay(1); });
  $("lFirst").addEventListener("click", function () { stepDay("first"); });
  $("lLast").addEventListener("click", function () { stepDay("last"); });
  $("lToday").addEventListener("click", function () { listDay = D.todayJ(); highlight = null; renderList(); });
  $("lDay").addEventListener("change", function () { listDay = $("lDay").value; highlight = null; renderList(); });
  // the list follows the date typed in the form
  $("vDate").addEventListener("input", function () { var d = D.normDate($("vDate").value); if (d && d !== listDay) { listDay = d; highlight = null; renderList(); } });
  $("vListBody").addEventListener("click", function (ev) {
    var t = ev.target.closest("button"); if (!t) return;
    if (t.dataset.edit) { pendingDelete = null; startEdit(t.dataset.edit, true); window.scrollTo({ top: 0, behavior: "smooth" }); }
    else if (t.dataset.del) { pendingDelete = t.dataset.del; renderList(); }
    else if (t.dataset.delNo) { pendingDelete = null; renderList(); }
    else if (t.dataset.delYes) {
      var id = t.dataset.delYes; pendingDelete = null;
      D.api("DELETE", "/api/entries/" + id).then(function () {
        entries = entries.filter(function (e) { return String(e.id) !== String(id); });
        if (editing && String(editing.id) === String(id)) resetForm(true);
        renderList(); D.setStatus("سند شماره " + toFa(id) + " حذف شد.");
      }).catch(function (e) { D.setStatus("حذف نشد: " + e.message, true); renderList(); });
    }
  });

  D.start(function (first) {
    Promise.all([D.loadAccounts(), D.loadDetails(), D.api("GET", "/api/entries")]).then(function (r) {
      entries = (r[2] || []).map(D.fromServer);
      if (!first) return;
      resetForm(false);
      listDay = D.todayJ(); renderList();
      var m = location.search.match(/[?&]edit=(\d+)/);
      // no autofocus on touch screens: it would pop up the keyboard and the account list over the form
      var qa = location.search.match(/[?&]amount=(\d+)/), qd = location.search.match(/[?&]desc=([^&]*)/);
      if (!m && qa) { $("vAmount").value = toFa(+qa[1] / D.inFactor()); updateHint(); }
      if (!m && qd) $("vDesc").value = decodeURIComponent(qd[1].replace(/\+/g, " "));
      if (m) startEdit(m[1]); else if (!touch) $("vDrAcc").focus();
    }).catch(function (e) { D.setStatus("بارگذاری نشد: " + e.message, true); });
  });
})();
