import { useMemo, useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { ArrowDownLeft, ArrowUpRight, Plus, Trash2, Split } from "lucide-react";
import { base44 } from "@/api/base44Client";
import { useBusinesses } from "@/lib/BusinessContext";
import { formatCurrency, formatDate } from "@/lib/format";
import { encodeSplitNote, decodeSplitNote } from "@/lib/splitTransactions";
import "@/styles/feature-additions.css";
const INCOME = ["Sales", "Services", "Digital Products", "Other"];
const EXPENSE = ["Stock & Materials", "Rent", "Electricity & Water", "Phone & Internet", "Marketing", "Bank Fees", "Transport", "Equipment", "Subscriptions", "Other"];
const CLASSES = [["business","Besigheid"],["personal","Persoonlik"],["sars","SARS-reserwe"],["giving","Tiende / Gee"],["uncertain","Onseker"]];
const blank = () => ({direction:"in",date:new Date().toISOString().slice(0,10),description:"",party:"",category:"Services",amount:"",fees:"0",expense_type:"business",status:"paid",account_id:"",note:""});
export function TransactionsPage() {
 const {activeBusiness}=useBusinesses();const id=activeBusiness?.id;const qc=useQueryClient();
 const [form,setForm]=useState(blank);const [splitOn,setSplitOn]=useState(false);const [splits,setSplits]=useState([]);
 const accounts=useQuery({queryKey:["accounts",id],enabled:Boolean(id),queryFn:()=>base44.entities.Account.filter({business_id:id},"name")});
 const accountId=form.account_id||accounts.data?.[0]?.id||"";
 const query=useQuery({queryKey:["transactions",id],enabled:Boolean(id),queryFn:()=>base44.entities.Transaction.filter({business_id:id},"-date")});
 const splitTotal=useMemo(()=>splits.reduce((s,x)=>s+(Number(x.amount)||0),0),[splits]);
 const balanced=Math.round(splitTotal*100)===Math.round((Number(form.amount)||0)*100)&&splits.length>=2&&splits.every(x=>x.category.trim()&&Number(x.amount)>0);
 const save=useMutation({mutationFn:()=>{
  if(!accountId)throw new Error("Voeg eers 'n rekening by.");
  if(!(Number(form.amount)>0))throw new Error("Voer 'n bedrag groter as nul in.");
  if(splitOn&&!balanced)throw new Error("Die verdeelde bedrae moet presies gelyk wees aan die oorspronklike bedrag.");
  return base44.entities.Transaction.create({...form,business_id:id,account_id:accountId,currency:activeBusiness?.currency||"ZAR",amount:Number(form.amount),fees:form.direction==="in"?Number(form.fees||0):0,category:splitOn?"Verdeelde transaksie":form.category,expense_type:splitOn?"business":form.expense_type,note:splitOn?encodeSplitNote(form.note,splits):form.note.trim()});
 },onSuccess:async()=>{await qc.invalidateQueries();setForm(blank());setSplitOn(false);setSplits([]);}});
 const update=(k,v)=>setForm(x=>({...x,[k]:v}));
 const direction=(v)=>{setForm(x=>({...x,direction:v,category:v==="in"?"Services":"Stock & Materials",expense_type:"business",fees:v==="in"?x.fees:"0"}));setSplitOn(false);setSplits([]);};
 const toggleSplit=()=>{if(!splitOn)setSplits([{category:form.category,classification:form.expense_type,amount:form.amount},{category:"",classification:"business",amount:""}]);else setSplits([]);setSplitOn(x=>!x);};
 const updatePart=(i,k,v)=>setSplits(xs=>xs.map((x,j)=>i===j?{...x,[k]:v}:x));
 if(!activeBusiness)return <PageTitle title="Transaksies" note="Skep eers 'n besigheid."/>;
 return <div className="page-wrap"><PageTitle title="Transaksies" note="Teken geld in of geld uit. Een transaksie bly een bankbeweging, selfs wanneer jy dit verdeel."/>
 <section className="panel"><h2>Voeg transaksie by</h2><form className="form-grid" onSubmit={e=>{e.preventDefault();save.mutate();}}>
  <div className="form-field-wide"><span className="field-label">Kies die transaksietipe</span><div className="money-direction-grid" role="group" aria-label="Transaksietipe">
   <button type="button" aria-pressed={form.direction==="in"} className={form.direction==="in"?"money-direction-button active income":"money-direction-button"} onClick={()=>direction("in")}><ArrowDownLeft size={23}/><span><strong>GELD IN</strong><small>Inkomste ontvang</small></span></button>
   <button type="button" aria-pressed={form.direction==="out"} className={form.direction==="out"?"money-direction-button active expense":"money-direction-button"} onClick={()=>direction("out")}><ArrowUpRight size={23}/><span><strong>GELD UIT</strong><small>Uitgawes betaal</small></span></button>
  </div></div>
  <label>Rekening<select required value={accountId} onChange={e=>update("account_id",e.target.value)}>{(accounts.data||[]).map(a=><option key={a.id} value={a.id}>{a.name}</option>)}</select></label>
  <label>Datum<input type="date" required value={form.date} onChange={e=>update("date",e.target.value)}/></label>
  <label>Beskrywing<input required value={form.description} onChange={e=>update("description",e.target.value)}/></label>
  <label>{form.direction==="in"?"Kliënt / bron":"Verskaffer / betaal aan"}<input value={form.party} onChange={e=>update("party",e.target.value)}/></label>
  {!splitOn&&<label>Kategorie<select value={form.category} onChange={e=>update("category",e.target.value)}>{(form.direction==="in"?INCOME:EXPENSE).map(c=><option key={c}>{c}</option>)}</select></label>}
  <label>Totale bedrag (R)<input type="number" min="0.01" step="0.01" required value={form.amount} onChange={e=>update("amount",e.target.value)}/></label>
  {form.direction==="in"?<label>Transaksiefooie (R)<input type="number" min="0" step="0.01" value={form.fees} onChange={e=>update("fees",e.target.value)}/></label>:!splitOn?<label>Uitgawe is vir<select value={form.expense_type} onChange={e=>update("expense_type",e.target.value)}>{CLASSES.map(([v,l])=><option key={v} value={v}>{l}</option>)}</select></label>:null}
  <label className="form-field-wide">Nota (opsioneel)<input value={form.note} onChange={e=>update("note",e.target.value)}/></label>
  <div className="form-field-wide split-toggle-row"><div><strong>Verdeel hierdie transaksie?</strong><small>Verdeel een bankbedrag tussen verskillende kategorieë of persoonlik/besigheid.</small></div><button type="button" className={splitOn?"secondary-button split-toggle on":"secondary-button split-toggle"} onClick={toggleSplit}><Split size={16}/>{splitOn?"Split aan":"Split transaction"}</button></div>
  {splitOn&&<div className="form-field-wide split-editor"><div className="split-editor-heading"><div><strong>Verdeel die oorspronklike bedrag</strong><small>Die bankrekening wys steeds net die oorspronklike totaal.</small></div><button type="button" className="secondary-button compact" onClick={()=>setSplits(x=>[...x,{category:"",classification:"business",amount:""}])}><Plus size={14}/> Voeg deel by</button></div>
   {splits.map((part,i)=><div className="split-line" key={i}><label>Kategorie<input value={part.category} onChange={e=>updatePart(i,"category",e.target.value)}/></label><label>Toewys aan<select value={part.classification} onChange={e=>updatePart(i,"classification",e.target.value)}>{CLASSES.map(([v,l])=><option key={v} value={v}>{l}</option>)}</select></label><label>Bedrag (R)<input type="number" min="0.01" step="0.01" value={part.amount} onChange={e=>updatePart(i,"amount",e.target.value)}/></label><button type="button" className="icon-button split-remove" disabled={splits.length<=2} onClick={()=>setSplits(x=>x.filter((_,j)=>j!==i))} aria-label="Verwyder deel"><Trash2 size={15}/></button></div>)}
   <div className="split-total-row"><span>Verdeel: {formatCurrency(splitTotal)}</span><strong className={balanced?"positive":"negative"}>{balanced?"Bedrag balanseer":"Nog "+formatCurrency((Number(form.amount||0)-splitTotal))+" om toe te wys"}</strong></div><p className="micro-note">Die oorspronklike transaksie word nie gedupliseer nie.</p>
  </div>}
  <div className="form-actions"><button className="primary-button" disabled={save.isPending||!accountId||(splitOn&&!balanced)}>{save.isPending?"Stoor…":"Stoor transaksie"}</button></div>
 </form>{!accounts.isLoading&&!accounts.data?.length&&<p className="error-note">Voeg eers 'n rekening by.</p>}{save.error&&<p className="error-note">{save.error.message}</p>}</section>
 <section className="panel"><div className="panel-heading"><h2>Jou transaksies</h2><span className="count-pill">{query.data?.length||0}</span></div>{query.isLoading?<p>Laai…</p>:query.error?<p className="error-note">{query.error.message}</p>:!query.data?.length?<p className="empty-state">Nog geen transaksies nie.</p>:
 <div className="table-wrap"><table><thead><tr><th>Datum</th><th>Beskrywing</th><th>Kategorie / verdeling</th><th>Tipe</th><th>Bedrag</th></tr></thead><tbody>{query.data.map(item=>{const decoded=decodeSplitNote(item.note||"");const split=Boolean(decoded.splits?.length);const summary=split?decoded.splits.map(x=>x.category+": "+formatCurrency(x.amount)).join(" · "):item.category;return <tr key={item.id}><td>{formatDate(item.date)}</td><td>{item.description||item.party}</td><td>{summary}{split&&<small>Een banktransaksie · {decoded.splits.length} dele</small>}</td><td>{item.direction==="in"?"Geld In":item.expense_type==="personal"?"Persoonlik":"Geld Uit"}</td><td className="money">{item.direction==="in"?"+":"−"}{formatCurrency(item.amount)}</td></tr>;})}</tbody></table></div>}</section>
 </div>;
}
function PageTitle({title,note}){return <header className="page-heading"><div><p className="eyebrow">BIZ SNAPSHOT SA V2</p><h1>{title}</h1><p className="muted">{note}</p></div></header>}
