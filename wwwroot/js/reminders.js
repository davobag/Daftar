/* Financial reminders (یادآور مالی): payables (بدهکار) and receivables (بستانکار) with due date, amount, description;
   "پرداخت کردم" / "دریافت کردم" takes one off the list. */
(function () {
  "use strict";
  var $ = D.$, toFa = D.toFa, esc = D.esc;
  var list = [], editingId = null, pendingDelete = null;

  function dayNumber(j) { // Jalali "1405/09/20" -> days since epoch (local)
    var p = j.split("/").map(Number), g = D.j2g(p[0], p[1], p[2]);
    return Math.round(Date.UTC(g[0], g[1] - 1, g[2]) / 86400000);
  }
  function todayNumber() { var d = new Date(); return Math.round(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / 86400000); }
  function statusOf(r) {
    if (r.paidAt) return '<span class="tag ok">' + (r.kind === "receive" ? "دریافت شد " : "پرداخت شد ") + toFa(new Date(r.paidAt).toLocaleDateString("fa-IR")) + "</span>";
    var diff = dayNumber(r.date) - todayNumber();
    if (diff < 0) return '<span class="tag late">' + D.fmt(-diff) + " روز گذشته</span>";
    if (diff === 0) return '<span class="tag today">امروز</span>';
    return '<span class="tag soon">' + D.fmt(diff) + " روز مانده</span>";
  }

  function load() {
    return D.api("GET", "/api/reminders").then(function (r) { list = r || []; render(); })
      .catch(function (e) { D.setStatus("بارگذاری نشد: " + e.message, true); });
  }

  function render() {
    var showPaid = $("rmShowPaid").checked, today = todayNumber();
    var rows = list.filter(function (r) { return showPaid || !r.paidAt; })
      .sort(function (a, b) { return (!!a.paidAt - !!b.paidAt) || (a.date < b.date ? -1 : a.date > b.date ? 1 : a.id - b.id); });
    var unpaid = list.filter(function (r) { return !r.paidAt; });
    var sumPay = 0, sumRec = 0;
    unpaid.forEach(function (r) { if (r.kind === "receive") sumRec += r.amount; else sumPay += r.amount; });
    $("remNote").textContent = unpaid.length ? "(" + D.fmt(unpaid.length) + " مورد؛ پرداختنی " + D.fmtOut(sumPay) + "، دریافتنی " + D.fmtOut(sumRec) + ")" : "";
    $("remBody").innerHTML = rows.map(function (r) {
      var cls = r.paidAt ? "paid" : dayNumber(r.date) < today ? "late" : dayNumber(r.date) === today ? "today" : "";
      var actions;
      if (String(pendingDelete) === String(r.id))
        actions = '<span class="confirm">حذف شود؟ <button type="button" class="small danger" data-del-yes="' + r.id + '">بله</button><button type="button" class="small" data-del-no="1">نه</button></span>';
      else if (r.paidAt)
        actions = '<button type="button" class="small" data-unpay="' + r.id + '">برگرداندن به لیست</button> <button type="button" class="small" data-del="' + r.id + '">حذف</button>';
      else
        actions = '<button type="button" class="small primary" data-pay="' + r.id + '">' + (r.kind === "receive" ? "دریافت کردم" : "پرداخت کردم") + "</button>" + ' <button type="button" class="small" data-edit="' + r.id + '">اصلاح</button> <button type="button" class="small" data-del="' + r.id + '">حذف</button>';
      return '<tr' + (cls ? ' class="rem-' + cls + '"' : "") + '><td class="acts-col">' + actions + '</td><td class="amt">' + toFa(r.date) + "</td><td>" + statusOf(r) + "</td>" +
        '<td class="amt dr">' + (r.kind === "receive" ? "" : D.fmtOut(r.amount)) + '</td><td class="amt cr">' + (r.kind === "receive" ? D.fmtOut(r.amount) : "") + '</td><td class="desc">' + esc(r.description) + "</td></tr>";
    }).join("");
    $("remBody").closest(".table-scroll").hidden = !rows.length;
    $("remEmpty").hidden = !!rows.length;
    D.setReminderBadge(unpaid.length);
  }

  function updateHint() {
    var v = D.parseAmount($("rmAmount").value), other = D.cfg.inputCurrency === "Toman" ? "Rial" : "Toman";
    $("rmAmountHint").innerHTML = v > 0 ? "<b>" + (other === "Toman" ? v * D.inFactor() / 10 : v * D.inFactor()).toLocaleString("fa-IR") + "</b> " + D.unitName[other] : "";
  }
  $("rmAmount").addEventListener("input", updateHint);

  function resetForm() {
    var kind = $("rmKind").value;
    editingId = null; $("remForm").reset(); $("rmErr").textContent = "";
    if (kind) $("rmKind").value = kind; // keep the last chosen type for the next one
    $("remFormTitle").textContent = "یادآور جدید"; $("rmSave").textContent = "افزودن یادآور"; $("rmCancel").hidden = true;
    updateHint();
  }
  $("rmCancel").addEventListener("click", resetForm);

  $("remForm").addEventListener("submit", function (ev) {
    ev.preventDefault();
    var err = $("rmErr"), date = D.normDate($("rmDate").value), amount = D.parseAmount($("rmAmount").value), desc = D.normName($("rmDesc").value);
    if (!date) { err.textContent = "تاریخ سررسید را به شکل ۱۴۰۵/۰۹/۲۰ وارد کنید."; return; }
    if (isNaN(amount) || amount <= 0) { err.textContent = "مبلغ را به " + D.unitName[D.cfg.inputCurrency] + " وارد کنید."; return; }
    if (!desc) { err.textContent = "شرح را بنویسید."; return; }
    var id = editingId;
    $("rmSave").disabled = true;
    D.api(id ? "PUT" : "POST", id ? "/api/reminders/" + id : "/api/reminders", { date: date, amount: amount * D.inFactor(), description: desc, kind: $("rmKind").value }).then(function () {
      resetForm();
      return load().then(function () { D.setStatus(id ? "یادآور اصلاح شد." : "یادآور اضافه شد."); $("rmDate").focus(); });
    }).catch(function (e) { err.textContent = e.message; }).then(function () { $("rmSave").disabled = false; });
  });

  $("rmShowPaid").addEventListener("change", render);
  $("remBody").addEventListener("click", function (ev) {
    var t = ev.target.closest("button"); if (!t) return;
    var r;
    if (t.dataset.pay) {
      r = list.find(function (x) { return String(x.id) === t.dataset.pay; });
      D.api("POST", "/api/reminders/" + t.dataset.pay + "/paid").then(function () {
        return load().then(function () {
          var q = "?amount=" + r.amount + "&desc=" + encodeURIComponent(r.description);
          D.setStatusHtml("«" + esc(r.description) + "» از لیست خارج شد. <a href=\"/voucher" + q + "\">ثبت سند این " + (r.kind === "receive" ? "دریافت" : "پرداخت") + " ←</a>");
        });
      }).catch(function (e) { D.setStatus("انجام نشد: " + e.message, true); });
    } else if (t.dataset.unpay) {
      D.api("POST", "/api/reminders/" + t.dataset.unpay + "/paid?undo=true").then(load).catch(function (e) { D.setStatus(e.message, true); });
    } else if (t.dataset.edit) {
      r = list.find(function (x) { return String(x.id) === t.dataset.edit; }); if (!r) return;
      editingId = r.id; $("rmKind").value = r.kind || "pay"; $("rmDate").value = toFa(r.date); $("rmAmount").value = toFa(r.amount / D.inFactor()); $("rmDesc").value = r.description;
      $("remFormTitle").textContent = "اصلاح یادآور"; $("rmSave").textContent = "ذخیره"; $("rmCancel").hidden = false; $("rmErr").textContent = "";
      updateHint(); window.scrollTo({ top: 0, behavior: "smooth" }); $("rmAmount").focus();
    } else if (t.dataset.del) { pendingDelete = t.dataset.del; render(); }
    else if (t.dataset.delNo) { pendingDelete = null; render(); }
    else if (t.dataset.delYes) {
      var id = t.dataset.delYes; pendingDelete = null;
      D.api("DELETE", "/api/reminders/" + id).then(function () { if (String(editingId) === id) resetForm(); return load(); })
        .then(function () { D.setStatus("یادآور حذف شد."); }).catch(function (e) { D.setStatus(e.message, true); });
    }
  });

  D.start(function (first) { if (first) resetForm(); load(); });
})();
