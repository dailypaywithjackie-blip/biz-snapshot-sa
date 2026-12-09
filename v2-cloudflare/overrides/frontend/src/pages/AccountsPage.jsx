import { useState } from "react";
import { useQuery,useMutation,useQueryClient } from "@tanstack/react-query";
import { base44 } from "@/api/base44Client";
import { useBusinesses } from "@/lib/BusinessContext";
import { formatCurrency } from "@/lib/format";
const TYPES=[["bank","Bankrekening"],["cash","Kontant"],["savings","Spaarrekening"],["investment","Beleggingsrekening"],["paypal","PayPal"],["credit","Kredietrekening"],["other","Ander"]];
export function AccountsPage(){
 const {activeBusiness}=useBusinesses();const id=activeBusiness?.id;const qc=useQueryClient();const [form,setForm]=useState({name:"",bank_name:"",account_nickname:"",type:"bank",opening_balance:"0"});
 const q=useQuery({queryKey:["accounts",id],enabled:Boolean(id),queryFn:()=>base44.entities.Account.filter({business_id:id},"name")});
 const tx=useQuery({queryKey:["account-transactions",id],enabled:Boolean(id),queryFn:()=>base44.entities.Transaction.filter({business_id:id})});
 const balanceFor=a=>Number(a.opening_balance||0)+(tx.data||[]).filter(t=>t.account_id===a.id).reduce((s,t)=>s+(t.direction==="in"?Number(t.amount||0)-Number(t.fees||0):t.direction==="out"?-Number(t.amount||0):0),0);
 const save=useMutation({mutationFn:()=>base44.entities.Account.create({...form,business_id:id,opening_balance:Number(form.opening_balance||0)}),onSuccess:()=>{qc.invalidateQueries();setForm({name:"",bank_name:"",account_nickname:"",type:"bank",opening_balance:"0"});}});
 const update=(k,v)=>setForm(x=>({...x,[k]:v}));
 if(!activeBusiness)return <main className="page-wrap"><h1>Rekeninge</h1><p>Skep eers 'n besigheid.</p></main>;
 return <main className="page-wrap"><header className="page-heading"><div><p className="eyebrow">BESIGHEID</p><h1>Rekeninge</h1><p className="muted">Hou bank-, kontant-, beleggings- en PayPal-rekeninge apart.</p></div></header>
 <section className="panel"><h2>Voeg rekening by</h2><form className="form-grid" onSubmit={e=>{e.preventDefault();save.mutate();}}>
 <label>Rekeningnaam<input required value={form.name} onChange={e=>update("name",e.target.value)}/></label><label>Bank / platform<input value={form.bank_name} onChange={e=>update("bank_name",e.target.value)}/></label>
 <label>Rekeningtipe<select value={form.type} onChange={e=>update("type",e.target.value)}>{TYPES.map(([v,l])=><option key={v} value={v}>{l}</option>)}</select></label>
 <label>Openingsaldo (R)<input type="number" step="0.01" value={form.opening_balance} onChange={e=>update("opening_balance",e.target.value)}/></label>
 <div className="form-actions"><button className="primary-button" disabled={save.isPending}>{save.isPending?"Stoor…":"Stoor rekening"}</button></div></form>{save.error&&<p className="error-note">{save.error.message}</p>}</section>
 <section className="panel"><h2>Rekeninge</h2>{q.isLoading||tx.isLoading?<p>Laai…</p>:q.error||tx.error?<p className="error-note">{(q.error||tx.error).message}</p>:!q.data?.length?<p className="empty-state">Nog geen rekeninge nie.</p>:<div className="record-list">{q.data.map(a=><div className="record-row" key={a.id}><div><strong>{a.name}</strong><small>{a.bank_name||a.type} · {TYPES.find(x=>x[0]===a.type)?.[1]||a.type} · Openingsaldo {formatCurrency(a.opening_balance)}</small></div><b>{formatCurrency(balanceFor(a))}</b></div>)}</div>}</section></main>;
}
