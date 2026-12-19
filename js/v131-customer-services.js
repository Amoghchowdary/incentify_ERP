/* INCENTIFY V13.1 — customer service catalogue selections and recurring billing schedule.
 * Customer records are persisted through the authenticated Google Sheets save path in erp.html.
 * Scheduling is not automatic invoice issuance, payment capture or email delivery.
 */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api.core;
  if (root && root.document) root.v131CustomerServices = api.ui(root);
})(typeof window !== 'undefined' ? window : null, function () {
  'use strict';
  const allowedCycle = new Set(['once', 'monthly', 'quarterly', 'yearly']);
  const esc = x => String(x == null ? '' : x).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  function nextDate(date, cycle) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(String(date || '')) || cycle === 'once') return '';
    const [y, m, d] = date.split('-').map(Number);
    if (m < 1 || m > 12 || d < 1 || d > new Date(Date.UTC(y, m, 0)).getUTCDate()) return '';
    const increment = cycle === 'monthly' ? 1 : cycle === 'quarterly' ? 3 : cycle === 'yearly' ? 12 : 0;
    const month = m - 1 + increment;
    const targetYear = y + Math.floor(month / 12), targetMonth = month % 12;
    const day = Math.min(d, new Date(Date.UTC(targetYear, targetMonth + 1, 0)).getUTCDate());
    return [String(targetYear).padStart(4, '0'), String(targetMonth + 1).padStart(2, '0'), String(day).padStart(2, '0')].join('-');
  }
  function validate(s, seen) {
    if (!s || !s.catalogItemId || !s.name) throw Error('Choose a saved service for each row.');
    if (!allowedCycle.has(s.billingCycle)) throw Error('Choose a valid billing cycle.');
    if (!(Number(s.qty) > 0) || !(Number(s.rate) >= 0) || !Number.isFinite(Number(s.qty) * Number(s.rate))) throw Error('Enter valid quantity and rate.');
    if (!['active', 'paused'].includes(s.status)) throw Error('Choose an active or paused status.');
    if(s.status==='active'&&s.billingCycle!=='once'&&!s.nextBillDate)throw Error('Enter the next billing date for each recurring service.');
    for (const d of [s.startDate, s.nextBillDate]) if (d && !/^\d{4}-\d{2}-\d{2}$/.test(d)) throw Error('Use valid YYYY-MM-DD dates.');
    if (seen && seen.has(s.id)) throw Error('Duplicate customer service entry.');
    if (seen) seen.add(s.id);
    return true;
  }
  function summary(customer, today) {
    const services = Array.isArray(customer?.services) ? customer.services : [];
    if (!services.length) return '';
    const now = today || new Date().toISOString().slice(0, 10);
    return '<div class="v131-customer-summary"><strong>Services taken:</strong> ' + services.map(s => {
      const due = s.status === 'active' && s.nextBillDate && s.nextBillDate <= now;
      return '<div>' + esc(s.name) + ' · ' + esc(s.billingCycle || 'once') + ' · ' + esc(s.status || 'active') +
        (s.nextBillDate ? ' · Next: ' + esc(s.nextBillDate) + (due ? ' (due)' : '') : '') + '</div>';
    }).join('') + '</div>';
  }
  function ui(w) {
    const $ = id => w.document.getElementById(id);
    const catalogue = () => typeof w.v79ReadItems === 'function' ? w.v79ReadItems().filter(x => x.type === 'services') : [];
    let selections = [];
    function draw() {
      const target = $('v131-service-rows'); if (!target) return;
      const items = catalogue();
      target.innerHTML = selections.map((s, index) => {
        const options = items.slice();
        if (s.catalogItemId && !options.some(i => i.id === s.catalogItemId)) options.push({ id: s.catalogItemId, name: s.name || 'Archived service', rate: s.rate, hsn: s.hsn });
        const opts = options.map(it => '<option value="' + esc(it.id) + '" ' + (it.id === s.catalogItemId ? 'selected' : '') + '>' + esc(it.name) + '</option>').join('');
        return '<div class="v131-service-row" data-v131-service-row="' + index + '">' +
          '<label>Service from Items <select data-field="catalogItemId" onchange="v131CustomerServices.select(' + index + ',this.value)"><option value="">Select saved service</option>' + opts + '</select></label>' +
          '<label>Billing cycle <select data-field="billingCycle">' + ['once', 'monthly', 'quarterly', 'yearly'].map(x => '<option value="' + x + '" ' + (s.billingCycle === x ? 'selected' : '') + '>' + ({ once: 'One-time', monthly: 'Monthly', quarterly: 'Quarterly', yearly: 'Yearly' }[x]) + '</option>').join('') + '</select></label>' +
          '<label>Quantity <input data-field="qty" type="number" min="0.001" step="0.001" value="' + esc(s.qty || 1) + '"></label>' +
          '<label>Agreed rate (₹) <input data-field="rate" type="number" min="0" step="0.01" value="' + esc(s.rate ?? 0) + '"></label>' +
          '<label>Start date <input data-field="startDate" type="date" value="' + esc(s.startDate || '') + '"></label>' +
          '<label>Next billing date <input data-field="nextBillDate" type="date" value="' + esc(s.nextBillDate || '') + '"></label>' +
          '<label>Status <select data-field="status"><option value="active" ' + (s.status !== 'paused' ? 'selected' : '') + '>Active</option><option value="paused" ' + (s.status === 'paused' ? 'selected' : '') + '>Paused</option></select></label>' +
          '<div class="v131-row-actions"><button type="button" onclick="v131CustomerServices.remove(' + index + ')">Remove service</button><small class="v131-service-note">Billing is scheduled; invoices remain subject to review.</small></div></div>';
      }).join('');
      if (!items.length && !selections.length) target.innerHTML = '<p class="v131-service-note">Create a service in Sales → Items / Inventory first.</p>';
    }
    function syncEditor() {
      w.document.querySelectorAll('[data-v131-service-row]').forEach(row => {
        const i = Number(row.dataset.v131ServiceRow), s = selections[i]; if (!s) return;
        row.querySelectorAll('[data-field]').forEach(el => { s[el.dataset.field] = el.value; });
      });
    }
    function show(saved) {
      selections = (Array.isArray(saved) ? saved : []).map(s => ({ ...s }));
      draw();
    }
    function add() {
      syncEditor();
      if (selections.length >= 20) { w.alert('Maximum 20 services per customer.'); return; }
      if (!catalogue().length) { w.alert('First create a service in Sales → Items / Inventory.'); return; }
      selections.push({ id: 'svc-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 9), catalogItemId: '', name: '', billingCycle: 'monthly', qty: 1, rate: 0, startDate: '', nextBillDate: '', status: 'active' });
      draw();
    }
    function remove(index) { syncEditor(); selections.splice(index, 1); draw(); }
    function select(index, itemId) {
      syncEditor();
      const item = catalogue().find(it => it.id === itemId), s = selections[index]; if (!s) return;
      s.catalogItemId = item?.id || '';
      if (item) { s.name = item.name; s.hsn = item.hsn || ''; s.gstRate = item.gstRate == null ? 'default' : item.gstRate; s.cessMode = item.cessMode || 'none'; s.cessPercent = item.cessPercent || 0; s.cessPerUnit = item.cessPerUnit || 0; s.rate = Number(item.rate || 0); }
      draw();
    }
    function read() {
      syncEditor(); const seen = new Set();
      if (selections.length > 20) throw Error('Maximum 20 services per customer.');
      return selections.map(s => {
        const item = catalogue().find(x => x.id === s.catalogItemId);
        const x = { ...s, name: item?.name || s.name || '', qty: Number(s.qty), rate: Number(s.rate),
          billingCycle: s.billingCycle || 'once', status: s.status || 'active', startDate: s.startDate || '', nextBillDate: s.nextBillDate || '' };
        if (x.status==='active'&&x.billingCycle!=='once'&&!x.nextBillDate&&x.startDate)x.nextBillDate=x.startDate;
        validate(x, seen); return x;
      });
    }
    function prepareInvoice(customerId) {
      const customer = (typeof w.v131ListCustomers === 'function' ? w.v131ListCustomers() : []).find(c => c.id === customerId); if (!customer) return;
      const today=new Date().toISOString().slice(0,10);
      const services = (customer.services || []).filter(s => s.status === 'active' && (!s.nextBillDate || s.nextBillDate <= today));
      if (!services.length) { w.alert('No active services are due. For advance billing, use a regular invoice.'); return; }
      // This prepares a reviewed DRAFT only; it does not issue a document or update billing schedules.
      if (typeof w.resetInvoiceForm === 'function') w.resetInvoiceForm();
      if (typeof w.fillCustomer === 'function') w.fillCustomer(customerId);
      if (typeof w.showPage === 'function') w.showPage('invoice');
      const draftLines = services.map(s => ({ id: 'service-' + Math.random().toString(36).slice(2), desc: s.name, type: 'services', hsn: s.hsn || '',
        qty: Number(s.qty || 1), rate: Number(s.rate || 0), gstRate: s.gstRate == null ? 'default' : s.gstRate, cessMode: s.cessMode || 'none', cessPercent: Number(s.cessPercent || 0), cessPerUnit: Number(s.cessPerUnit || 0), catalogItemId: s.catalogItemId }));
      // top-level let lineItems is a lexical binding rather than window.lineItems in this ERP.
      // Use a dedicated editor setter instead, if present.
      if (typeof w.v131ApplyServiceLines === 'function') w.v131ApplyServiceLines(draftLines);
      else { w.alert('Invoice editor unavailable; no invoice was issued.'); return; }
      if (typeof w.toast === 'function') w.toast('Recurring service draft prepared. Review tax and due date before saving.');
    }
    return { show, add, remove, select, read, summary, prepareInvoice };
  }
  return { core: { nextDate, validate, summary }, ui };
});
