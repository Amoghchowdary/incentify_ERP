/* INCENTIFY ERP V13 — server-confirmed invoice lifecycle, cloud quotations, finance ledger. */
(function(){'use strict';
const $=id=>document.getElementById(id);
const api=()=>window.incentifyApi;
const token=()=>window.IncentifyAuth?.token?.()||'';
const money=n=>'₹'+(Number(n)||0).toLocaleString('en-IN',{minimumFractionDigits:2,maximumFractionDigits:2});
const escapeText=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const fail=e=>{console.error('INCENTIFY V13',e);if(typeof toast==='function')toast('❌ '+(e?.message||String(e)),true)};
const role=()=>String(window.INCENTIFY_WEB?.getUser?.()?.role||'').toUpperCase();
const canQuote=()=>['ADMIN','DIRECTOR','ACCOUNTS','SALES'].includes(role());
const canFinance=()=>['ADMIN','DIRECTOR','ACCOUNTS'].includes(role());
async function syncCloud(){if(typeof window.electronAPI?.cloudSyncNow==='function')await window.electronAPI.cloudSyncNow();}
let quotes=[],quotesLoaded=false,loadingQuotes=false,editingId=null,lines=[],savingQuote=false;
const text=id=>String($(id)?.value||'').trim();
const num=id=>Number($(id)?.value||0);
const date=()=>new Date().toISOString().slice(0,10);

// The cloud is authoritative; do not display a success result for failed commits.
window.v13ConfirmInvoiceCommit=async function(before){
  if(!window.electronAPI?.saveData){DB=before;fail(new Error('Cloud connection is required to save invoices.'));return false;}
  try{
    const response=await window.electronAPI.saveData(DB);
    if(!response?.success)throw new Error(response?.message||'Google Sheets did not confirm the save');
    return true;
  }catch(e){DB=before;
    try{renderInvList();renderDashboard();}catch(_){}
    fail(new Error('Invoice was NOT saved: '+e.message));return false;
  }
};
// Direct server transaction prevents local deletion being reported as successful.
const originalDelete=window.deleteInvoiceCascade;
window.deleteInvoiceCascade=async function(id){
  if(!canFinance()){fail(new Error('Sales cannot delete invoices.'));return false;}
  const invoice=(DB.invoices||[]).find(i=>i.id===id);if(!invoice)return false;
  if(Number(invoice.amountPaid||0)>0||['paid','partial'].includes(String(invoice.status||'').toLowerCase())){fail(new Error('Paid invoices require a reviewed reversal/credit note, not deletion.'));return false;}
  try{
    const answer=await api().call('v13InvoiceDelete',{token:token(),id},60000);
    if(!answer?.success)throw new Error(answer?.message||'Delete not confirmed');
    // Refresh from server instead of retaining the stale frontend revision.
    window.location.reload();return true;
  }catch(e){fail(e);return false;}
};
// Do not post an invoice to finance if its quotation link fails silently.
window.linkSavedInvoiceToQuotation=async function(invoice){
  if(!pendingQuotationId||!invoice)return;
  const id=pendingQuotationId;
  try{
    const r=await api().call('v13QuoteLink',{token:token(),id,invoiceId:invoice.id},45000);
    if(!r?.success)throw new Error(r?.message||'Quotation link failed');
    pendingQuotationId=null;quotesLoaded=false;await syncCloud();loadQuotes(true);
  }catch(e){pendingQuotationId=null;fail(new Error('Invoice saved, but quotation link needs reconciliation: '+e.message));}
};
function quoteWithLegacySnapshot(q){
  const values={'cust-name':q.customer,'cust-contact':q.email||'', 'cust-gst':q.gstin||'', 'inv-issued':q.issued||date(), 'inv-due':q.validUntil||'', 'inv-tax-mode':'auto'};
  return {...q,snapshot:{values,items:(q.items||[]).map(i=>({...i,id:crypto.randomUUID?.()||String(Math.random())})),grand:q.grand}};
}
async function loadQuotes(force=false){
  if(loadingQuotes||quotesLoaded&&!force)return;loadingQuotes=true;
  try{
    const response=await api().call('v13QuoteList',{token:token()},45000);
    if(!response?.success)throw new Error(response?.message||'Quotation list unavailable');
    quotes=(response.quotes||[]).map(quoteWithLegacySnapshot);
    quotesLoaded=true;drawQuotes();
  }catch(e){fail(e);const target=$('q-list');if(target)target.innerHTML='<tr><td colspan="7">Cannot load quotations. No local draft will replace the cloud register.</td></tr>';}
  finally{loadingQuotes=false;}
}
window.readQuotations=()=>quotes.map(q=>({...q}));
window.renderQuotations=()=>{drawQuotes();loadQuotes(false);};
function drawQuotes(){const out=$('q-list');if(!out)return;
  out.innerHTML=quotes.length?quotes.slice().sort((a,b)=>String(b.updatedAt).localeCompare(String(a.updatedAt))).map(q=>{
    const locked=!!q.invoiceId;
    return `<tr><td><strong>${escapeText(q.number)}</strong><div class="v13-muted">v${Number(q.version||1)}</div></td>
    <td>${escapeText(q.customer)}<div class="v13-muted">${escapeText(q.email||'')}</div></td>
    <td>${escapeText(q.validUntil||'—')}</td><td>${money(q.grand)}</td>
    <td><span class="q-pill ${escapeText(q.status)}">${escapeText(q.status)}</span></td>
    <td>${escapeText(q.invoiceNumber||'—')}</td>
    <td><div class="q-actions">
    <button type="button" ${locked?'disabled':''} onclick="v13Quote.edit('${escapeText(q.id)}')">Edit</button>
    <button type="button" ${locked?'disabled':''} onclick="v13Quote.status('${escapeText(q.id)}','accepted')">Accept</button>
    <button type="button" ${locked?'disabled':''} onclick="v13Quote.status('${escapeText(q.id)}','rejected')">Reject</button>
    <button type="button" ${locked||q.status!=='accepted'?'disabled':''} onclick="v13Quote.convert('${escapeText(q.id)}')">Create invoice</button>
    <button type="button" ${locked||q.status==='accepted'?'disabled':''} onclick="v13Quote.remove('${escapeText(q.id)}')">Delete</button>
    </div></td></tr>`;
  }).join(''):'<tr><td colspan="7" class="v13-muted">No cloud quotations yet. Create a quotation above.</td></tr>';
}
function lineTemplate(item={},i){const n=Number.isFinite(Number(item.qty))?Number(item.qty):1;
  return `<tr data-v13-line="${i}"><td><input data-field="desc" value="${escapeText(item.desc||'')}" placeholder="Product or service" maxlength="240"></td>
  <td><input data-field="hsn" value="${escapeText(item.hsn||'')}" placeholder="HSN/SAC"></td>
  <td><input data-field="qty" type="number" value="${n}" min="0.001" step="0.001"></td>
  <td><input data-field="rate" type="number" value="${Number(item.rate||0)}" min="0" step="0.01"></td>
  <td><input data-field="gstRate" type="number" value="${Number(item.gstRate||0)}" min="0" max="100" step="0.01"></td>
  <td data-v13-sum="${i}">${money(n*Number(item.rate||0))}</td>
  <td><button type="button" onclick="v13Quote.removeLine(${i})">×</button></td></tr>`;
}
function readLines(){return [...document.querySelectorAll('#v13-q-items tr')].map(tr=>{
  const v=k=>tr.querySelector('[data-field="'+k+'"]')?.value||'';
  return {desc:v('desc').trim(),hsn:v('hsn').trim(),qty:Number(v('qty')),rate:Number(v('rate')),gstRate:Number(v('gstRate'))};
});}
function redrawLines(){const body=$('v13-q-items');if(body)body.innerHTML=lines.map(lineTemplate).join('');recalc();}
function recalc(){lines=readLines();let base=0,tax=0;for(const item of lines){base+=item.qty*item.rate;tax+=item.qty*item.rate*item.gstRate/100;}
  const el=$('v13-q-totals');if(el)el.textContent='Taxable: '+money(base)+' · Indicative GST: '+money(tax)+' · Total: '+money(base+tax);
  for(const [i,x]of lines.entries()){const cell=document.querySelector('[data-v13-sum="'+i+'"]');if(cell)cell.textContent=money(x.qty*x.rate);}
}
function edit(q){editingId=q?.id||null;const form=$('q-editor');if(!form)return;
  $('q-number').value=q?.number||'Assigned when saved';$('q-valid').value=q?.validUntil||'';$('q-status').value=q?.status||'draft';$('q-notes').value=q?.notes||'';
  $('v13-q-customer').value=q?.customer||'';$('v13-q-email').value=q?.email||'';$('v13-q-gstin').value=q?.gstin||'';$('v13-q-issued').value=q?.issued||date();
  lines=q?.items?.length?q.items.map(x=>({...x})):[{desc:'',hsn:'',qty:1,rate:0,gstRate:0}];form.hidden=false;redrawLines();
  form.scrollIntoView({behavior:'smooth',block:'start'});
}
window.startQuotation=()=>{if(!canQuote())return fail(new Error('Quotation edit permission required.'));edit(null);};
window.editQuotation=id=>{const q=quotes.find(x=>x.id===id);if(!q)return fail(new Error('Quotation not loaded'));edit(q);};

// The invoice-page shortcut must never create a browser-only quotation.
window.addCurrentFormToQuotations=function(){
  if(!canQuote())return fail(new Error('Quotations permission required.'));
  edit(null);
  const c=$('v13-q-customer'),e=$('v13-q-email'),g=$('v13-q-gstin');
  if(c)c.value=$('cust-name')?.value||'';
  if(e)e.value=$('cust-contact')?.value?.match(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/i)?.[0]||'';
  if(g)g.value=$('cust-gst')?.value||'';
  const current=Array.isArray(window.lineItems)?window.lineItems:(typeof lineItems!=='undefined'?lineItems:[]);
  lines=(current||[]).filter(x=>String(x.desc||'').trim()).map(x=>({desc:x.desc,hsn:x.hsn||'',qty:x.qty||1,rate:x.rate||0,gstRate:Number(x.gstRate||0)}));
  if(!lines.length)lines=[{desc:'',hsn:'',qty:1,rate:0,gstRate:0}];
  redrawLines();window.showPage('quotation');$('q-editor')?.scrollIntoView({behavior:'smooth',block:'start'});
};

window.closeQuotationEditor=()=>{editingId=null;$('q-editor').hidden=true;};
window.saveQuotation=async()=>{
  if(!canQuote()||savingQuote)return;recalc();
  const previous=quotes.find(q=>q.id===editingId);
  const payload={id:editingId||undefined,version:previous?.version||undefined,
    customer:text('v13-q-customer'),email:text('v13-q-email'),gstin:text('v13-q-gstin'),issued:text('v13-q-issued'),
    validUntil:text('q-valid'),status:text('q-status'),notes:text('q-notes'),items:lines};
  if(!payload.customer||!payload.items.length||payload.items.some(x=>!x.desc||!Number.isFinite(x.qty)||x.qty<=0))return fail(new Error('Enter a customer and valid line items.'));
  savingQuote=true;const feedback=$('v13-q-feedback');if(feedback)feedback.textContent='Saving quotation to INCENTIFY Google Sheets…';
  try{const r=await api().call('v13QuoteSave',{token:token(),quote:payload},60000);if(!r?.success)throw new Error(r?.message||'Save was not confirmed');
    editingId=null;$('q-editor').hidden=true;await syncCloud();await loadQuotes(true);if(feedback)feedback.textContent='Quotation saved in Google Sheets';toast('✅ Quotation '+r.quote.number+' saved to cloud');
  }catch(e){if(feedback)feedback.textContent='Not saved: '+e.message;fail(e);}finally{savingQuote=false;}
};
async function updateStatus(id,status){const old=quotes.find(x=>x.id===id);if(!old)return;
  try{const response=await api().call('v13QuoteSave',{token:token(),quote:{...old,status}},60000);if(!response?.success)throw new Error(response?.message||'Status update failed');await syncCloud();await loadQuotes(true)}catch(e){fail(e)}
}
async function removeQuote(id){const old=quotes.find(x=>x.id===id);if(!old)return;
  if(!window.confirm('Delete the unconverted quotation '+old.number+'?'))return;
  try{const r=await api().call('v13QuoteDelete',{token:token(),id,version:old.version},60000);if(!r?.success)throw new Error(r?.message||'Deletion not confirmed');await syncCloud();await loadQuotes(true);toast('Quotation deleted.')}catch(e){fail(e)}
}
function convertQuote(id){const q=quotes.find(x=>x.id===id);if(!q)return;
  if(q.status!=='accepted'||q.invoiceId)return fail(new Error('Accept an unconverted quotation first'));
  // The existing invoice editor remains dedicated to invoice issuance only.
  convertQuotation(id);
}
window.v13Quote={
  edit: id=>window.editQuotation(id),
  addLine:()=>{recalc();lines.push({desc:'',hsn:'',qty:1,rate:0,gstRate:0});redrawLines();},
  removeLine:i=>{recalc();lines.splice(i,1);if(!lines.length)lines=[{desc:'',hsn:'',qty:1,rate:0,gstRate:0}];redrawLines();},
  recalc,status:updateStatus,remove:removeQuote,convert:convertQuote,refresh:()=>loadQuotes(true)
};

// Business settings: scoped, administrator-approved BRANCH selection only.
// Legal company identity and GSTIN always come from protected global settings.
function branches(){const s=typeof getBusinessSettings==='function'?getBusinessSettings():{};return Array.isArray(s.approvedBranches)?s.approvedBranches:[];}
function branchSelect(){return $('v13-invoice-profile');}
function currentBranchId(){return branchSelect()?.value||'default';}
function currentBranch(){return branches().find(x=>String(x.id)===currentBranchId())||null;}
function refreshBranches(){const select=branchSelect();if(!select)return;
 const old=select.value||'default';select.innerHTML='<option value="default">Registered office / default business</option>'+branches().map(x=>'<option value="'+escapeText(x.id)+'">'+escapeText(x.name)+'</option>').join('');
 select.value=branches().some(x=>x.id===old)?old:'default';renderBranchAdmin();
}
function branchPreview(){
 const branch=currentBranch();const s=typeof getBusinessSettings==='function'?getBusinessSettings():{};
 if(branch){
  if($('prev-division'))$('prev-division').textContent=branch.name;
  if($('prev-address'))$('prev-address').textContent=branch.address||s.address||'';
  if($('prev-business-contact')&&branch.phone)$('prev-business-contact').textContent='Phone: '+branch.phone;
 }
}
function renderBranchAdmin(){const box=$('v13-branch-admin');if(!box)return;
 box.hidden=!['ADMIN','DIRECTOR'].includes(role());const out=$('v13-branch-list');if(!out)return;
 out.innerHTML=branches().map(b=>'<div class="v13-branch-row"><span>'+escapeText(b.name)+' · '+escapeText(b.address||'')+'</span><button type="button" onclick="v13Branch.remove(\''+escapeText(b.id)+'\')">Remove branch</button></div>').join('')||'No additional approved branches. The registered office remains available.';
}
async function changeBranches(next){const before=JSON.parse(JSON.stringify(DB));DB.settings=DB.settings||{};DB.settings.approvedBranches=next;
 try{const r=await window.electronAPI.saveData(DB);if(!r?.success)throw new Error(r?.message||'Cloud did not confirm');
  refreshBranches();toast('Approved branch settings saved to cloud');
 }catch(e){DB=before;fail(new Error('Branch settings were not saved: '+e.message));}
}
async function addBranch(){if(!['ADMIN','DIRECTOR'].includes(role()))return fail(new Error('Administrator access required'));
 const name=text('v13-branch-name'),address=text('v13-branch-address'),phone=text('v13-branch-phone');
 if(name.length<3||address.length<4)return fail(new Error('Enter a branch name and address.'));
 const existing=branches();if(existing.length>=20)return fail(new Error('Maximum 20 approved branches.'));
 if(existing.some(x=>x.name.toLowerCase()===name.toLowerCase()))return fail(new Error('Branch name already exists.'));
 await changeBranches([...existing,{id:'BR-'+crypto.randomUUID(),name,address,phone}]);
}
async function removeBranch(id){if(!['ADMIN','DIRECTOR'].includes(role()))return fail(new Error('Administrator access required'));
 if(!window.confirm('Remove this branch from future invoice selection? Historical invoice snapshots are preserved.'))return;
 await changeBranches(branches().filter(x=>x.id!==id));
}
function chooseBranch(id){refreshBranches();const select=branchSelect();if(select)select.value=branches().some(x=>x.id===id)?id:'default';branchPreview();}
window.v13Branch={refresh:refreshBranches,selectedId:currentBranchId,selected:currentBranch,select:chooseBranch,preview:()=>{if(typeof window.generateInvoice==='function')window.generateInvoice();else branchPreview()},add:addBranch,remove:removeBranch};
const priorGenerate=window.generateInvoice;
window.generateInvoice=function(...args){const result=priorGenerate?.(...args);branchPreview();return result;};
const priorPage=window.showPage;
window.showPage=function(id){const result=priorPage?.(id);if(id==='invoice'||id==='settings')refreshBranches();return result;};

// Finance: one ledger with source records and posted journal entries kept distinct.
function ledgerData(){const C=window.IncentifyFinance91;
  return C?C.ledgerRows(DB):[];
}
function periodBounds(mode,d){
  const y=Number(d.slice(0,4)),m=Number(d.slice(5,7));
  if(mode==='day')return {start:d,end:d};
  if(mode==='month')return {start:d.slice(0,7)+'-01',end:d.slice(0,7)+'-31'};
  const fy=m>=4?y:y-1;
  if(mode==='year')return {start:fy+'-04-01',end:(fy+1)+'-03-31'};
  const offset=(m+8)%12,quarter=Math.floor(offset/3);
  const startMonth=4+quarter*3,yy=startMonth>12?fy+1:fy,mm=startMonth>12?startMonth-12:startMonth;
  const endMonth=mm+2,ey=endMonth>12?yy+1:yy,em=endMonth>12?endMonth-12:endMonth;
  return {start:yy+'-'+String(mm).padStart(2,'0')+'-01',end:ey+'-'+String(em).padStart(2,'0')+'-31'};
}
function periodRows(){const mode=text('v13-ledger-period')||'month',d=text('v13-ledger-date')||date(),m=d.slice(0,7),y=d.slice(0,4);
  const {start,end}=periodBounds(mode,d);
  return {start,end,rows:ledgerData().filter(x=>x.date>=start&&x.date<=end)};
}
function ledgerGroup(row){
  const source=String(row.source||'').toLowerCase(),account=String(row.account||'').toLowerCase();
  if(source==='bank statement')return 'BANK MEMO';
  if(source==='balance snapshot')return 'BALANCE';
  if(account.includes('fixed asset')||account.includes('equipment')||account.includes('property'))return 'CAPEX';
  if(account.includes('operating')||account.includes('salary')||account.includes('marketing')||source==='expense')return 'OPEX';
  if(account.includes('capital')||account.includes('loan')||account.includes('borrowing')||account.includes('equity')||account.includes('bank'))return 'FUNDS';
  return source==='journal'?'JOURNAL':'SOURCE';
}
function renderLedger(){const root=$('v13-finance-ledger');if(!root||!canFinance())return;
  const {rows,start,end}=periodRows();const posted=rows.filter(x=>x.source==='Journal'&&x.status==='Posted manual journal');
  const sum=k=>posted.filter(x=>ledgerGroup(x)===k).reduce((n,x)=>n+Math.abs(Number(x.debit||0)),0);
  const latest=window.IncentifyFinance91?.metrics(DB)||{};
  $('v13-ledger-metrics').innerHTML=`<div><small>CAPEX journal debits</small><strong>${money(sum('CAPEX'))}</strong></div><div><small>OPEX journal debits</small><strong>${money(sum('OPEX'))}</strong></div><div><small>Funds journal debits</small><strong>${money(sum('FUNDS'))}</strong></div><div><small>Working capital (current)</small><strong>${money(latest.workingCapital)}</strong></div>`;
  $('v13-ledger-range').textContent=start+' to '+end+' · '+rows.length+' source and journal rows';
  const tbody=$('v13-ledger-rows');tbody.innerHTML=rows.slice(0,500).map(x=>`<tr><td>${escapeText(x.date)}</td><td>${escapeText(x.ref)}</td><td>${escapeText(x.source)}</td><td>${escapeText(x.account)}</td><td>${escapeText(ledgerGroup(x))}</td><td>${money(x.debit)}</td><td>${money(x.credit)}</td><td>${escapeText(x.status)}</td></tr>`).join('')||'<tr><td colspan="8">No records for this period.</td></tr>';
  $('v13-ledger-note').textContent='Source memos and balance snapshots are not posted twice. Period totals are management indicators and must be reconciled before statutory reporting.';
}
function journalOptions(){const accounts=window.IncentifyFinance91?.ACCOUNTS||{};return Object.entries(accounts).map(([k,v])=>'<option value="'+escapeText(k)+'">'+escapeText(v.label)+'</option>').join('')}
async function addJournal(){if(!canFinance())return fail(new Error('Finance role required'));
  const journal={id:'JRN-V13-'+crypto.randomUUID(),date:text('v13-j-date'),debit:text('v13-j-debit'),credit:text('v13-j-credit'),amount:num('v13-j-amount'),description:text('v13-j-description'),ref:text('v13-j-ref'),category:text('v13-j-category'),createdAt:new Date().toISOString()};
  const message=window.IncentifyFinance91?.validateJournal(journal);if(message)return fail(new Error(message));
  if(journal.category==='CAPEX'&&!['fixed_asset','inventory','other_asset'].includes(journal.debit))return fail(new Error('CAPEX journal must debit a recognized asset account.'));
  if(journal.category==='OPEX'&&!['operations','salary','marketing','other_expense'].includes(journal.debit))return fail(new Error('OPEX journal must debit a recognized expense account.'));
  if(journal.category==='FUND'&&!['bank','capital','loan','reserves'].includes(journal.debit)&&!['bank','capital','loan','reserves'].includes(journal.credit))return fail(new Error('Fund journal must reference bank, capital, borrowing or reserves.'));
  if(!window.confirm('Post this balanced ledger entry to the company books?'))return;
  const previous=JSON.parse(JSON.stringify(DB));DB.financeJournal=DB.financeJournal||[];DB.financeJournal.push(journal);
  if(await window.v13ConfirmInvoiceCommit(previous)){
    ['v13-j-amount','v13-j-description','v13-j-ref'].forEach(id=>{if($(id))$(id).value=''});
    window.v91Finance?.update?.();renderLedger();toast('✅ Balanced finance entry saved to Google Sheets');
  }
}
function init(){
  const q=$('v13-q-items');if(q)q.addEventListener('input',()=>recalc());
  const jdate=$('v13-j-date');if(jdate)jdate.value=date();
  if($('v13-ledger-date'))$('v13-ledger-date').value=date();
  if($('v13-j-debit'))$('v13-j-debit').innerHTML=journalOptions();
  if($('v13-j-credit'))$('v13-j-credit').innerHTML=journalOptions();
  ['v13-ledger-period','v13-ledger-date'].forEach(id=>$(id)?.addEventListener('change',renderLedger));
  refreshBranches();
}
window.v13Finance={render:renderLedger,post:addJournal};
const prevSelector=window.v91SelectFinance;
window.v91SelectFinance=function(section){if(section==='company-ledger'){
  document.querySelectorAll('#page-finance .hist-section').forEach(x=>x.classList.remove('active'));
  document.querySelectorAll('#page-finance .v91-finance-link').forEach(x=>{x.classList.toggle('active',x.dataset.finance===section);x.setAttribute('aria-current',x.dataset.finance===section?'page':'false')});
  $('fin-company-ledger')?.classList.add('active');renderLedger();return;
}return prevSelector(section);};
if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',init);else init();
})();
