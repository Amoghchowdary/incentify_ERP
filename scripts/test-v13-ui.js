/* Static/functional source contract for V13 UI. Cloud and browser tests remain separate. */
const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm'),path=require('node:path');
const root=path.join(__dirname,'..'),html=fs.readFileSync(path.join(root,'erp.html'),'utf8'),js=fs.readFileSync(path.join(root,'js/v13-workflows.js'),'utf8'),adapter=fs.readFileSync(path.join(root,'js/web-adapter.js'),'utf8');
new vm.Script(js);
const required=['id="v13-q-customer"','id="v13-q-items"','id="v13-q-totals"','id="fin-company-ledger"','id="v13-ledger-rows"','id="v13-j-debit"','id="v13-j-credit"','id="v13-invoice-profile"','js/v13-workflows.js'];
for(const name of required)assert.ok(html.includes(name),'Missing V13 UI '+name);
assert.ok(html.includes("'quotation'")&&adapter.includes("'quotation'"),'Sales quotation tab must remain visible');
for(const action of ['v13QuoteList','v13QuoteSave','v13QuoteDelete','v13QuoteLink','v13InvoiceDelete'])assert.ok(js.includes(action),'Missing backend action '+action);
assert.ok(js.includes('await window.electronAPI.saveData(DB)'),'Invoice saves must await cloud confirmation');
assert.ok(html.includes('await v13ConfirmInvoiceCommit(v13BeforeDB)'),'Invoice create/delete must await server');
assert.ok(js.includes('window.location.reload()'),'Invoice delete reloads authoritative state');
assert.ok(html.includes('taxBreakdown:{taxable:totals.taxableValue,cgst:totals.cgst') && html.includes('taxComputationVersion:\'GST-V3\''),'Invoice save supplies authoritative GST-V3 breakdown for backend validation');
assert.ok(js.includes('window.addCurrentFormToQuotations=function()'),'Invoice-to-quotation shortcut cannot create browser-only drafts');
assert.ok(html.includes('CAPEX')&&html.includes('OPEX')&&html.includes('Quarter'),'Ledger classification and period required');
assert.ok(!html.includes('Edit Items in Invoice Editor'),'Quote must no longer require invoice editor');
const inline=[...html.matchAll(/<script\b[^>]*>([\s\S]*?)<\/script>/gi)];
for(const [i,m] of inline.entries())new vm.Script(m[1],{filename:'erp-inline-'+i});
console.log('PASS V13 UI: separate quotation CRUD, Sales access, cloud invoice persistence, finance ledger and '+inline.length+' inline scripts.');
