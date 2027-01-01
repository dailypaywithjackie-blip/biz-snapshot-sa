import { useMemo, useState, useEffect } from "react";
import { taxYearRange, todayIso } from "@/lib/tax";
import { useYear } from "@/lib/YearContext";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { base44 } from "@/api/base44Client";
import { useBusinesses } from "@/lib/BusinessContext";
import { useLanguage } from "@/lib/LanguageContext";
import { formatCurrency } from "@/lib/format";
import { businessIncomeAndFees, classifiedAmount, expenseTotals, transactionParts } from "@/lib/splitTransactions";
import { listReceipts, downloadReceipt, getReceiptDetails } from "@/lib/api";

function csvText(rows){return "\uFEFF"+rows.map(row=>row.map(v=>'"'+String(v??"").replace(/"/g,'""')+'"').join(",")).join("\r\n");}
function crc32(bytes){let crc=-1;for(const b of bytes){crc^=b;for(let k=0;k<8;k++)crc=(crc>>>1)^((crc&1)?0xEDB88320:0);}return (crc^-1)>>>0;}
function zipStore(files){
 const enc=new TextEncoder();const chunks=[];const central=[];let offset=0;
 const u16=n=>[n&255,(n>>>8)&255];const u32=n=>[n&255,(n>>>8)&255,(n>>>16)&255,(n>>>24)&255];
 for(const file of files){const name=enc.encode(file.name);const data=typeof file.data==="string"?enc.encode(file.data):file.data;const crc=crc32(data);
  const local=new Uint8Array([...u32(0x04034b50),...u16(20),...u16(0x0800),...u16(0),...u16(0),...u16(0),...u32(crc),...u32(data.length),...u32(data.length),...u16(name.length),...u16(0),...name]);
  chunks.push(local,data);
  
    
   const dir=new Uint8Array([...u32(0x02014b50),...u16(20),...u16(20),...u16(0x0800),...u16(0),...u16(0),...u16(0),...u32(crc),...u32(data.length),...u32(data.length),...u16(name.length),...u16(0),...u16(0),...u16(0),...u16(0),...u32(0),...u32(offset),...name]);


  central.push(dir);offset+=local.length+data.length;
 }
 const centralSize=central.reduce((n,x)=>n+x.length,0);const end=new Uint8Array([...u32(0x06054b50),...u16(0),...u16(0),...u16(files.length),...u16(files.length),...u32(centralSize),...u32(offset),...u16(0)]);
 return new Blob([...chunks,...central,end],{type:"application/zip"});
}
function outstanding(invoice){return Math.max(0,Number(invoice.total||0)-Number(invoice.amount_paid||0));}
function overdue(date){return Boolean(date)&&date<new Date().toISOString().slice(0,10);}
export function ReportsPage(){
 const {activeBusiness}=useBusinesses();const {language,t}=useLanguage();const id=activeBusiness?.id;const qc=useQueryClient();
 const now=new Date();const startYear=now.getMonth()+1>=3?now.getFullYear():now.getFullYear()-1;
 const [from,setFrom]=useState(startYear+"-03-01");const [to,setTo]=useState(todayIso());
 const [bill,setBill]=useState({supplier_id:"",bill_number:"",issue_date:now.toISOString().slice(0,10),due_date:"",description:"",total:""});
 const [paying,setPaying]=useState("");const [payment,setPayment]=useState({amount:"",date:now.toISOString().slice(0,10),account_id:"",reference:""});
 const {year,current}=useYear();const fyStart=year-1;const {from:fyFrom,to:fyTo}=taxYearRange(year);
 useEffect(()=>{setFrom(fyFrom);setTo(year===current?todayIso():fyTo);},[year,current,fyFrom,fyTo]);
 const yearTxQ=useQuery({queryKey:["report-financial-year",id,fyFrom,fyTo],enabled:Boolean(id),queryFn:()=>base44.entities.Transaction.filterAll({business_id:id,date:{$gte:fyFrom,$lte:fyTo}},"date")});
 const txQ=useQuery({queryKey:["report-transactions",id,from,to],enabled:Boolean(id),queryFn:()=>base44.entities.Transaction.filterAll({business_id:id,date:{$gte:from,$lte:to}},"date")});
 const invoicesQ=useQuery({queryKey:["report-invoices",id],enabled:Boolean(id),queryFn:()=>base44.entities.Invoice.filter({business_id:id},"-issue_date")});
 const customerPaymentsQ=useQuery({queryKey:["report-customer-payments",id],enabled:Boolean(id),queryFn:()=>base44.entities.Payment.filter({business_id:id})});
 const suppliersQ=useQuery({queryKey:["report-suppliers",id],enabled:Boolean(id),queryFn:()=>base44.entities.Supplier.filter({business_id:id},"name")});
 const billsQ=useQuery({queryKey:["report-supplier-bills",id],enabled:Boolean(id),queryFn:()=>base44.entities.SupplierBill.filter({business_id:id},"-issue_date")});
 const paymentsQ=useQuery({queryKey:["report-supplier-payments",id],enabled:Boolean(id),queryFn:()=>base44.entities.SupplierBillPayment.filter({business_id:id})});
 const accountsQ=useQuery({queryKey:["report-accounts",id],enabled:Boolean(id),queryFn:()=>base44.entities.Account.filter({business_id:id},"name")});
 const transactions=txQ.data||[];const suppliers=suppliersQ.data||[];const supplierNames=useMemo(()=>new Map(suppliers.map(x=>[x.id,x.name])),[suppliers]);
 const customerPayments=customerPaymentsQ.data||[];
 const customerPaidByInvoice=new Map();for(const payment of customerPayments){customerPaidByInvoice.set(payment.invoice_id,(customerPaidByInvoice.get(payment.invoice_id)||0)+Number(payment.amount||0));}
 const customersOutstanding=(invoicesQ.data||[]).map(invoice=>{const paid=Math.max(Number(invoice.amount_paid||0),customerPaidByInvoice.get(invoice.id)||0);return {...invoice,paid,remaining:Math.max(0,Number(invoice.total||0)-paid)};}).filter(x=>!["paid","draft","cancelled"].includes(x.status)&&x.remaining>0);
 const payments=paymentsQ.data||[];
 const supplierBills=(billsQ.data||[]).map(x=>{const paid=payments.filter(p=>p.bill_id===x.id).reduce((s,p)=>s+Number(p.amount||0),0);return {...x,paid,remaining:Math.max(0,Number(x.total||0)-paid)};}).filter(x=>!["paid","cancelled"].includes(x.status)&&x.remaining>0);
 const yearTransactions=yearTxQ.data||[];
 const monthlyRows=useMemo(()=>{
  const rows=Array.from({length:12},(_,i)=>({month:new Date(fyStart,2+i,1).toLocaleDateString(language==="en"?"en-ZA":"af-ZA",{month:"long"}),income:0,expenses:0,fees:0}));
  for(const tx of yearTransactions){
   const d=new Date(String(tx.date||"")+"T12:00:00");const index=(d.getFullYear()-fyStart)*12+d.getMonth()-2;
   if(index<0||index>11)continue;
   for(const part of transactionParts(tx)){
    if(part.classification!=="business")continue;
    if(tx.direction==="in")rows[index].income+=Number(part.amount||0);
    if(tx.direction==="out")rows[index].expenses+=Number(part.amount||0);
   }
   if(tx.direction==="in"&&Number(tx.amount)>0)rows[index].fees+=Number(tx.fees||0)*(classifiedAmount(tx,"business")/Number(tx.amount));
  }
  return rows.map(row=>({...row,profit:row.income-row.expenses-row.fees}));
 },[yearTransactions,fyStart,language]);
 const yearTotals=useMemo(()=>monthlyRows.reduce((a,r)=>({income:a.income+r.income,expenses:a.expenses+r.expenses,fees:a.fees+r.fees,profit:a.profit+r.profit}),{income:0,expenses:0,fees:0,profit:0}),[monthlyRows]);
 const annualCategoryRows=useMemo(()=>{const m=new Map();for(const tx of yearTransactions)for(const part of transactionParts(tx)){if(part.classification!=="business")continue;const key=(tx.direction||"")+"|"+(part.category||"Ongekategoriseer");m.set(key,(m.get(key)||0)+Number(part.amount||0));}return [...m].map(([key,amount])=>{const i=key.indexOf("|");return {direction:key.slice(0,i),category:key.slice(i+1),amount};}).sort((a,b)=>b.amount-a.amount);},[yearTransactions]);
 const monthlyCategoryRows=useMemo(()=>{const rows=[];for(let i=0;i<12;i++){const monthDate=new Date(fyStart,2+i,1);const monthKey=monthDate.getFullYear()+"-"+String(monthDate.getMonth()+1).padStart(2,"0");const totals=new Map();for(const tx of yearTransactions){if(String(tx.date||"").slice(0,7)!==monthKey)continue;for(const part of transactionParts(tx)){if(part.classification!=="business")continue;const key=(tx.direction||"")+"|"+(part.category||"Ongekategoriseer");totals.set(key,(totals.get(key)||0)+Number(part.amount||0));}}for(const [key,amount] of totals){const split=key.indexOf("|");rows.push({month:monthDate.toLocaleDateString(language==="en"?"en-ZA":"af-ZA",{month:"long"}),direction:key.slice(0,split),category:key.slice(split+1),amount});}}return rows;},[yearTransactions,fyStart,language]);
 const [zipping,setZipping]=useState(false);
 async function downloadBookkeeperZip(){
  setZipping(true);
  try{
   const accounts=new Map((accountsQ.data||[]).map(a=>[a.id,a.name]));
   const headers=["Datum","Beskrywing","Kategorie","Klassifikasie","Geld in/uit","Bedrag","Rekening"];
   const rows=yearTransactions.flatMap(tx=>transactionParts(tx).map(part=>[tx.date,tx.description||tx.party,part.category,part.classification,tx.direction==="in"?"Geld In":tx.direction==="out"?"Geld Uit":tx.direction,Number(part.amount||0).toFixed(2),accounts.get(tx.account_id)||""]));
   const monthly=[["Maand","Inkomste","Uitgawes","Fooie","Netto wins"],...monthlyRows.map(r=>[r.month,r.income.toFixed(2),r.expenses.toFixed(2),r.fees.toFixed(2),r.profit.toFixed(2)])];
   const categories=[["Rigting","Kategorie","Bedrag"],...annualCategoryRows.map(r=>[r.direction==="in"?"Geld In":"Geld Uit",r.category,r.amount.toFixed(2)])];
   const monthlyCategories=[["Maand","Rigting","Kategorie","Bedrag"],...monthlyCategoryRows.map(r=>[r.month,r.direction==="in"?"Geld In":"Geld Uit",r.category,r.amount.toFixed(2)])];
   const summary=["Biz Snapshot SA – Boekhouer-pakket",`Besigheid: ${activeBusiness?.name||""}`,`Finansiële jaar: ${fyFrom} tot ${fyTo}`,"",`Besigheidsinkomste: ${yearTotals.income.toFixed(2)}`,`Besigheidsuitgawes: ${yearTotals.expenses.toFixed(2)}`,`Fooie: ${yearTotals.fees.toFixed(2)}`,`Netto wins: ${yearTotals.profit.toFixed(2)}`].join("\r\n");
   const receiptResult=await listReceipts({businessId:id,from:fyFrom,to:fyTo});
   const receiptFiles=receiptResult.data||[];const missing=[];let receiptFilesIncluded=0;
   const files=[{name:"00-opsomming.txt",data:summary},{name:"01-transaksies.csv",data:csvText([headers,...rows])},{name:"02-maandelikse-verslag.csv",data:csvText(monthly)},{name:"03-kategorie-opsomming.csv",data:csvText(categories)},
    {name:"04-maandelikse-kategoriee.csv",data:csvText(monthlyCategories)}];
   const receiptDetailsRows=[["Strokie","Transaksie","Verskaffer","Datum","Subtotaal","BTW","Totaal","Kategorie","Toegeken"]];
   for(const receipt of receiptFiles){
    try{const blob=await downloadReceipt(receipt.id);const bytes=new Uint8Array(await blob.arrayBuffer());const safe=String(receipt.file_name||"strokie").replace(/[^a-zA-Z0-9._-]+/g,"-");files.push({name:`strokies/${receipt.date||"datum"}-${String(receipt.transaction_id||"").slice(-6)}-${safe}`,data:bytes});receiptFilesIncluded++;}
    catch(error){missing.push(`${receipt.file_name} (transaksie ${receipt.transaction_id}): ${error.message}`);}
    try{const detail=await getReceiptDetails(receipt.id);if(detail){for(const allocation of (detail.allocations||[])){receiptDetailsRows.push([receipt.file_name,receipt.transaction_id,detail.supplier,detail.receipt_date,(Number(detail.subtotal_cents||0)/100).toFixed(2),(Number(detail.vat_cents||0)/100).toFixed(2),(Number(detail.total_cents||0)/100).toFixed(2),allocation.category,(Number(allocation.amount_cents||0)/100).toFixed(2)]);}}}
    catch(error){missing.push(`Besonderhede vir ${receipt.file_name}: ${error.message}`);}
   }
   if(receiptDetailsRows.length>1)files.push({name:"05-strokie-besonderhede-en-verdelings.csv",data:csvText(receiptDetailsRows)});
   const manifest=["BIZ SNAPSHOT SA – ZIP MANIFEST",`Besigheid: ${activeBusiness?.name||""}`,`Finansiële jaar: ${fyFrom} tot ${fyTo}`,`Transaksies uitgevoer: ${yearTransactions.length}`,`Strokies gevind: ${receiptFiles.length}`,`Strokies suksesvol ingesluit: ${receiptFilesIncluded}`,`Strokies ontbreek: ${missing.length}`,...(missing.length?["","STROKIES WAT NIE INGESLUIT KON WORD NIE:",...missing]:[]),...(receiptFiles.length?[]:["Geen opgelaaide strokies vir hierdie finansiële jaar gevind nie."])].join("\r\n");
   files.push({name:"MANIFEST-LEES-EERS.txt",data:manifest});
   const blob=zipStore(files);const url=URL.createObjectURL(blob);const a=document.createElement("a");a.href=url;a.download=`biz-snapshot-boekhouer-${fyStart}-${fyStart+1}.zip`;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
  }finally{setZipping(false);}
 }

 const {income,fees}=businessIncomeAndFees(transactions);const costs=expenseTotals(transactions).business;
 const categoryRows=useMemo(()=>{const m=new Map();for(const tx of transactions)for(const part of transactionParts(tx)){if(part.classification!=="business")continue;const k=tx.direction+"|"+part.category;m.set(k,(m.get(k)||0)+Number(part.amount||0));}return [...m].map(([k,amount])=>{const i=k.indexOf("|");return {direction:k.slice(0,i),category:k.slice(i+1),amount};}).sort((a,b)=>b.amount-a.amount);},[transactions]);
 const saveBill=useMutation({mutationFn:()=>{
  if(!bill.supplier_id)throw new Error("Kies eers 'n verskaffer.");if(!bill.bill_number.trim())throw new Error("Voer die faktuurnommer in.");if(!(Number(bill.total)>0))throw new Error("Voer 'n geldige faktuurbedrag in.");
  return base44.entities.SupplierBill.create({business_id:id,supplier_id:bill.supplier_id,bill_number:bill.bill_number.trim(),issue_date:bill.issue_date,due_date:bill.due_date||null,description:bill.description.trim(),subtotal:Number(bill.total),tax_amount:0,total:Number(bill.total),status:"unpaid",currency:activeBusiness?.currency||"ZAR"});
 },onSuccess:async()=>{await qc.invalidateQueries();setBill({supplier_id:"",bill_number:"",issue_date:new Date().toISOString().slice(0,10),due_date:"",description:"",total:""});}});
 const payBill=useMutation({mutationFn:async()=>{
  const row=supplierBills.find(x=>x.id===paying);if(!row)throw new Error("Kies 'n geldige verskafferfaktuur.");
  const amount=Math.round(Number(payment.amount)*100)/100;if(!(amount>0)||amount>row.remaining+0.001)throw new Error("Die betaling moet groter as nul wees en mag nie die uitstaande bedrag oorskry nie.");
  if(!payment.account_id)throw new Error("Kies die rekening waaruit jy betaal het.");
  const tx=await base44.entities.Transaction.create({business_id:id,account_id:payment.account_id,direction:"out",date:payment.date,description:"Betaling van verskafferfaktuur "+row.bill_number,party:supplierNames.get(row.supplier_id)||"Verskaffer",category:"Supplier payment",expense_type:"business",amount,fees:0,currency:activeBusiness?.currency||"ZAR"});
  let paymentRow;
  try{
   paymentRow=await base44.entities.SupplierBillPayment.create({business_id:id,bill_id:row.id,supplier_id:row.supplier_id,transaction_id:tx.id,date:payment.date,amount,method:"EFT",account_id:payment.account_id,reference:payment.reference.trim()});
   const nextPaid=row.paid+amount;const nextStatus=nextPaid+0.005>=Number(row.total||0)?"paid":"part_paid";
   await base44.entities.SupplierBill.update(row.id,{status:nextStatus});
  }catch(error){
   if(paymentRow?.id){try{await base44.entities.SupplierBillPayment.delete(paymentRow.id);}catch{}}
   try{await base44.entities.Transaction.delete(tx.id);}catch{}
   throw error;
  }
 },onSuccess:async()=>{await qc.invalidateQueries();setPaying("");setPayment({amount:"",date:new Date().toISOString().slice(0,10),account_id:"",reference:""});}});
 function download(){
  const accounts=new Map((accountsQ.data||[]).map(a=>[a.id,a.name]));const header=["Date","Description","Category","Classification","Direction","Amount","Account"];
  const lines=transactions.flatMap(tx=>transactionParts(tx).map(part=>[tx.date,tx.description||tx.party,part.category,part.classification,tx.direction,Number(part.amount||0).toFixed(2),accounts.get(tx.account_id)||""]));
  const csv=[header,...lines].map(row=>row.map(v=>'"'+String(v??"").replace(/"/g,'""')+'"').join(",")).join("\r\n");
  const url=URL.createObjectURL(new Blob(["\uFEFF",csv],{type:"text/csv;charset=utf-8"}));const a=document.createElement("a");a.href=url;a.download="biz-snapshot-"+from+"-to-"+to+".csv";a.click();URL.revokeObjectURL(url);
 }
 if(!activeBusiness)return <main className="page-wrap"><h1>{t("reports.title")}</h1><p>Skep eers 'n besigheid.</p></main>;
 const loading=txQ.isLoading||invoicesQ.isLoading||customerPaymentsQ.isLoading||suppliersQ.isLoading||billsQ.isLoading||paymentsQ.isLoading||accountsQ.isLoading;
 const error=[txQ.error,invoicesQ.error,customerPaymentsQ.error,suppliersQ.error,billsQ.error,paymentsQ.error,accountsQ.error].find(Boolean);
 return <main className="page-wrap"><style>{`@media print{@page{size:auto;margin:12mm}body *{visibility:hidden!important}.report-year-panel,.report-year-panel *{visibility:visible!important}.report-year-panel{position:absolute!important;left:0!important;top:0!important;width:100%!important;box-shadow:none!important;border:0!important}.report-year-panel button,.report-year-panel .form-actions,.report-year-panel .micro-note{display:none!important}.report-year-panel .table-wrap{overflow:visible!important}.report-year-panel table{width:100%!important;font-size:9pt!important}body{background:#fff!important}}`}</style>
  <header className="page-heading"><div><p className="eyebrow">{language === "en" ? "REPORTS" : "VERSLAE"}</p><h1>{t("reports.title")}</h1><p className="muted">{t("reports.subtitle")}</p></div></header>
  <section className="panel"><div className="panel-heading"><h2>{t("reports.financial")}</h2><button className="primary-button" type="button" onClick={download} disabled={!transactions.length}>Laai CSV af</button></div>
   <div className="form-grid"><label>Van<input type="date" value={from} onChange={e=>setFrom(e.target.value)}/></label><label>Tot<input type="date" value={to} onChange={e=>setTo(e.target.value)}/></label></div>
   {loading?<p className="loading-card">{t("reports.loading")}</p>:<><div className="stats-grid compact-stats"><Stat label="Besigheidsinkomste" value={income}/><Stat label="Fooie" value={fees}/><Stat label="Besigheidsuitgawes" value={costs}/><Stat label="Netto" value={income-fees-costs} highlight/></div>
    <div className="record-list">{categoryRows.slice(0,12).map(x=><div className="record-row" key={x.direction+"-"+x.category}><div><strong>{x.category}</strong><small>{x.direction==="in"?"Geld In":"Geld Uit"}</small></div><b>{x.direction==="in"?"+":"−"}{formatCurrency(x.amount)}</b></div>)}</div></>}
   {error&&<p className="error-note">Verslagdata kon nie volledig laai nie: {error.message}</p>}
  </section>
  <section className="panel report-year-panel">
   <div className="panel-heading"><div><h2>{language==="en"?"Financial year summary":"Finansiële jaaropsomming"}</h2><p className="muted">{fyFrom} – {fyTo} · {language==="en"?"March to February":"Maart tot Februarie"}</p></div><button className="primary-button" type="button" onClick={()=>window.print()}>{language==="en"?"Print / Save PDF":"Druk / Stoor as PDF"}</button></div>
   {yearTxQ.isLoading?<p className="loading-card">{t("reports.loading")}</p>:yearTxQ.error?<p className="error-note">{yearTxQ.error.message}</p>:<>
    <div className="stats-grid compact-stats"><Stat label={language==="en"?"Business income":"Besigheidsinkomste"} value={yearTotals.income}/><Stat label={language==="en"?"Business expenses":"Besigheidsuitgawes"} value={yearTotals.expenses}/><Stat label={language==="en"?"Fees":"Fooie"} value={yearTotals.fees}/><Stat label={language==="en"?"Net profit":"Netto wins"} value={yearTotals.profit} highlight/></div>
    <h3>{language==="en"?"Annual category breakdown":"Jaarlikse kategorie-opsomming"}</h3>
    <h3>{language==="en"?"Monthly category breakdown":"Maandelikse kategorie-opsomming"}</h3>
    <div className="table-wrap"><table className="monthly-financial-table"><thead><tr><th>{language==="en"?"Month":"Maand"}</th><th>{language==="en"?"Direction":"Rigting"}</th><th>{language==="en"?"Category":"Kategorie"}</th><th>{language==="en"?"Amount":"Bedrag"}</th></tr></thead><tbody>{monthlyCategoryRows.map((r,i)=><tr key={r.month+"-"+r.direction+"-"+r.category+"-"+i}><td>{r.month}</td><td>{r.direction==="in"?(language==="en"?"Income":"Geld In"):(language==="en"?"Expense":"Geld Uit")}</td><td>{r.category}</td><td className="money">{formatCurrency(r.amount)}</td></tr>)}</tbody></table></div>
    <div className="record-list">{annualCategoryRows.map((r,i)=><div className="record-row" key={r.direction+"-"+r.category}><div><strong>{r.category}</strong><small>{r.direction==="in"?"Geld In":"Geld Uit"}</small></div><b>{formatCurrency(r.amount)}</b></div>)}</div>
    <div className="form-actions"><button className="primary-button" type="button" onClick={downloadBookkeeperZip} disabled={yearTxQ.isLoading||zipping||!yearTransactions.length}>{zipping?(language==="en"?"Preparing ZIP…":"Berei ZIP voor…"):(language==="en"?"Download bookkeeper ZIP":"Laai boekhouer-ZIP af")}</button></div>
    <p className="micro-note">{language==="en"?"Important: transaction and report files are included. Receipts attached to transactions and successfully uploaded to secure V2 storage are included; any missing receipt files are listed in the ZIP manifest.":"Belangrik: transaksies en verslaglêers is ingesluit. Strokies wat aan transaksies geheg en suksesvol na veilige V2-berging opgelaai is, word ingesluit; enige ontbrekende strokies word in die ZIP-manifes aangedui."}</p>
    <div className="table-wrap"><table className="monthly-financial-table"><thead><tr><th>{language==="en"?"Month":"Maand"}</th><th>{language==="en"?"Income":"Inkomste"}</th><th>{language==="en"?"Expenses":"Uitgawes"}</th><th>{language==="en"?"Fees":"Fooie"}</th><th>{language==="en"?"Profit":"Wins"}</th></tr></thead><tbody>
     {monthlyRows.map((r,i)=><tr key={i}><td>{r.month}</td><td>{formatCurrency(r.income)}</td><td>{formatCurrency(r.expenses)}</td><td>{formatCurrency(r.fees)}</td><td className="money">{formatCurrency(r.profit)}</td></tr>)}
     <tr className="report-total-row"><th>{language==="en"?"Financial year total":"Finansiële jaartotaal"}</th><th>{formatCurrency(yearTotals.income)}</th><th>{formatCurrency(yearTotals.expenses)}</th><th>{formatCurrency(yearTotals.fees)}</th><th>{formatCurrency(yearTotals.profit)}</th></tr>
    </tbody></table></div>
   </>}
  </section>
  <section className="panel"><div className="panel-heading"><div><h2>{t("reports.customerOutstanding")}</h2><p className="muted">{t("reports.customerNote")}</p></div><span className="count-pill">{customersOutstanding.length} fakture</span></div>
   {invoicesQ.isLoading?<p>{language === "en" ? "Loading outstanding customer invoices…" : "Laai kliënte se uitstaande fakture…"}</p>:invoicesQ.error?<p className="error-note">{invoicesQ.error.message}</p>:!customersOutstanding.length?<p className="empty-state">Geen kliëntefakture is tans uitstaande nie.</p>:
    <div className="table-wrap"><table><thead><tr><th>Kliënt</th><th>Faktuur</th><th>Vervaldatum</th><th>Status</th><th>Faktuurbedrag</th><th>Betaal</th><th>Uitstaande</th></tr></thead><tbody>
     {customersOutstanding.map(x=><tr key={x.id}><td>{x.customer_name||x.customer_id||"Kliënt"}</td><td>{x.number||x.invoice_number}</td><td>{x.due_date||"—"}</td><td>{overdue(x.due_date)?"Agterstallig":x.paid>0?"Gedeeltelik betaal":"Onbetaal"}</td><td>{formatCurrency(x.total)}</td><td>{formatCurrency(x.paid)}</td><td className="money">{formatCurrency(x.remaining)}</td></tr>)}
    </tbody></table></div>}
   {!!customersOutstanding.length&&<p className="micro-note">Totale uitstaande kliëntebedrag: <strong>{formatCurrency(customersOutstanding.reduce((s,x)=>s+x.remaining,0))}</strong>. Betalings verminder die faktuurbalans.</p>}
  </section>
  <section className="panel"><div className="panel-heading"><div><h2>{t("reports.supplierOutstanding")}</h2><p className="muted">{t("reports.supplierNote")}</p></div><span className="count-pill">{supplierBills.length} fakture</span></div>
   {billsQ.isLoading||paymentsQ.isLoading?<p>{language === "en" ? "Loading supplier bills…" : "Laai verskafferfakture…"}</p>:billsQ.error||paymentsQ.error?<p className="error-note">{(billsQ.error||paymentsQ.error).message}</p>:!supplierBills.length?<p className="empty-state">Geen uitstaande verskafferfakture nie. Jy kan hulle hieronder vaslê.</p>:
    <div className="table-wrap"><table><thead><tr><th>{t("reports.supplier")}</th><th>{t("reports.invoice")}</th><th>{t("reports.due")}</th><th>{t("reports.status")}</th><th>{t("reports.amount")}</th><th>{t("reports.paid")}</th><th>{t("reports.remaining")}</th><th></th></tr></thead><tbody>
     {supplierBills.map(x=><tr key={x.id}><td>{supplierNames.get(x.supplier_id)||"Verskaffer"}</td><td>{x.bill_number}</td><td>{x.due_date||"—"}</td><td>{overdue(x.due_date)?"Agterstallig":x.paid>0?"Gedeeltelik betaal":"Onbetaal"}</td><td>{formatCurrency(x.total)}</td><td>{formatCurrency(x.paid)}</td><td className="money">{formatCurrency(x.remaining)}</td><td><button className="secondary-button compact" type="button" onClick={()=>{setPaying(x.id);setPayment(p=>({...p,amount:x.remaining.toFixed(2)}));}}>{t("reports.recordPayment")}</button></td></tr>)}
    </tbody></table></div>}
   {paying&&<div className="panel-sub"><h3>{t("reports.recordPayment")}</h3><form className="form-grid" onSubmit={e=>{e.preventDefault();payBill.mutate();}}>
    <label>Bedrag (R)<input required type="number" min="0.01" step="0.01" value={payment.amount} onChange={e=>setPayment(p=>({...p,amount:e.target.value}))}/></label>
    <label>Datum<input required type="date" value={payment.date} onChange={e=>setPayment(p=>({...p,date:e.target.value}))}/></label>
    <label>Betaal uit rekening<select required value={payment.account_id} onChange={e=>setPayment(p=>({...p,account_id:e.target.value}))}><option value="">Kies rekening</option>{(accountsQ.data||[]).map(a=><option key={a.id} value={a.id}>{a.name}</option>)}</select></label>
    <label>Verwysing<input value={payment.reference} onChange={e=>setPayment(p=>({...p,reference:e.target.value}))}/></label>
    <div className="form-actions"><button className="primary-button" disabled={payBill.isPending}>{payBill.isPending?"Stoor…":"Stoor betaling"}</button><button type="button" className="secondary-button" onClick={()=>setPaying("")}>Kanselleer</button></div>
   </form>{payBill.error&&<p className="error-note">{payBill.error.message}</p>}</div>}
  </section>
  <section className="panel"><h2>{t("reports.addBill")}</h2><p className="muted">{t("reports.addBillNote")}</p>
   {suppliers.length===0?<p className="notice">{t("reports.addSupplierFirst")}</p>:<form className="form-grid" onSubmit={e=>{e.preventDefault();saveBill.mutate();}}>
    <label>{t("reports.supplier")}<select required value={bill.supplier_id} onChange={e=>setBill(x=>({...x,supplier_id:e.target.value}))}><option value="">{language === "en" ? "Choose supplier" : "Kies verskaffer"}</option>{suppliers.map(x=><option key={x.id} value={x.id}>{x.name}</option>)}</select></label>
    <label>{language === "en" ? "Invoice number" : "Faktuurnommer"}<input required value={bill.bill_number} onChange={e=>setBill(x=>({...x,bill_number:e.target.value}))}/></label>
    <label>{language === "en" ? "Invoice date" : "Faktuurdatum"}<input required type="date" value={bill.issue_date} onChange={e=>setBill(x=>({...x,issue_date:e.target.value}))}/></label>
    <label>{t("reports.due")}<input type="date" value={bill.due_date} onChange={e=>setBill(x=>({...x,due_date:e.target.value}))}/></label>
    <label className="form-field-wide">{t("transactions.description")}<input value={bill.description} onChange={e=>setBill(x=>({...x,description:e.target.value}))}/></label>
    <label>{language === "en" ? "Total amount (R)" : "Totale bedrag (R)"}<input required type="number" min="0.01" step="0.01" value={bill.total} onChange={e=>setBill(x=>({...x,total:e.target.value}))}/></label>
    <div className="form-actions"><button className="primary-button" disabled={saveBill.isPending}>{saveBill.isPending ? (language === "en" ? "Saving…" : "Stoor…") : t("reports.saveBill")}</button></div>
   </form>}
   {saveBill.error&&<p className="error-note">{saveBill.error.message}</p>}
  </section>
 </main>;
}
function Stat({label,value,highlight}){return <article className={highlight?"stat-card highlight":"stat-card"}><small>{label}</small><strong>{formatCurrency(value)}</strong></article>}
