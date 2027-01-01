import { useMemo,useState } from "react";
import { useMutation,useQuery,useQueryClient } from "@tanstack/react-query";
import { base44 } from "@/api/base44Client";
import { useBusinesses } from "@/lib/BusinessContext";
import { useLanguage } from "@/lib/LanguageContext";
import { formatCurrency } from "@/lib/format";
import { inTaxYear } from "@/lib/tax";
import { accountType, appText, categoryName } from "@/lib/words";
import { useYear } from "@/lib/YearContext";
import { businessIncomeAndFees,classifiedAmount,expenseTotals } from "@/lib/splitTransactions";
export function DashboardPage(){
 const {year}=useYear();
 const {activeBusiness,refresh}=useBusinesses();const {language,t}=useLanguage();const qc=useQueryClient();const [businessName,setBusinessName]=useState("");
 const create=useMutation({mutationFn:async()=>{const b=await base44.entities.Business.create({name:businessName.trim(),currency:"ZAR",language,sars_reserve_rate:0.25,giving_rate:0.1,giving_basis:"profit",financial_year_start_month:3});await base44.entities.Account.create({business_id:b.id,name:language==="en"?"Main account":"Hoofrekening",type:"bank",opening_balance:0});await refresh();return b;},onSuccess:()=>{qc.invalidateQueries();setBusinessName("");}});
 const id=activeBusiness?.id;const q=useQuery({queryKey:["dashboard",id],enabled:Boolean(id),queryFn:async()=>{const [accounts,transactions,invoices]=await Promise.all([base44.entities.Account.filter({business_id:id}),base44.entities.Transaction.filterAll({business_id:id}),base44.entities.Invoice.filter({business_id:id})]);return {accounts,transactions,invoices};}});
 const data=q.data||{accounts:[],transactions:[],invoices:[]};
 const balances=data.accounts.map(a=>({...a,balance:Number(a.opening_balance||0)+data.transactions.filter(t=>t.account_id===a.id).reduce((s,t)=>s+(t.direction==="in"?Number(t.amount||0)-Number(t.fees||0):t.direction==="out"?-Number(t.amount||0):0),0)}));
 const yearTx=data.transactions.filter(x=>inTaxYear(x.date,year));
 // Personal money moved through the business accounts. It changes the balance, never the profit.
 const own=yearTx.filter(x=>x.account_id).reduce((sum,x)=>{const value=classifiedAmount(x,"personal");if(x.direction==="in")sum.in+=value;else if(x.direction==="out")sum.out+=value;return sum;},{in:0,out:0});
 const totals=useMemo(()=>{const {income,fees}=businessIncomeAndFees(yearTx);const {business,personal}=expenseTotals(yearTx);const outstanding=data.invoices.filter(i=>!["paid","draft","cancelled"].includes(i.status)).reduce((s,i)=>s+Math.max(0,Number(i.total||0)-Number(i.amount_paid||0)),0);return {income,fees,expenses:business,personal,profit:income-fees-business,outstanding};},[data,year]);
 if(!activeBusiness)return <div className="page-wrap"><section className="panel"><h1>{t("home.start.title")}</h1><form className="stack-form" onSubmit={e=>{e.preventDefault();create.mutate();}}><label>{t("shell.businessName")}<input required value={businessName} onChange={e=>setBusinessName(e.target.value)}/></label><button className="primary-button" disabled={create.isPending}>{t("dashboard.create")}</button></form>{create.error&&<p className="error-note">{create.error.message}</p>}</section></div>;
 return <div className="page-wrap"><div className="page-heading"><div><p className="eyebrow">{t("dashboard.eyebrow")}</p><h1>{activeBusiness.name}</h1><p className="muted">{language==="en"?`Your business money for the ${year} year.`:`Jou besigheid se geld vir die jaar ${year}.`}</p></div><span className="status-pill">{language==="en"?"Year":"Jaar"} {year}</span></div>
 {q.isLoading?<div className="loading-card">{t("dashboard.loading")}</div>:q.error?<div className="error-note">{q.error.message}</div>:<>
 <section className="stats-grid"><Stat label={t("dashboard.income")} value={totals.income}/><Stat label={t("dashboard.fees")} value={totals.fees}/><Stat label={t("dashboard.expenses")} value={totals.expenses}/><Stat label={t("dashboard.profit")} value={totals.profit} highlight/><Stat label={t("dashboard.personal")} value={totals.personal}/><Stat label={t("dashboard.outstanding")} value={totals.outstanding}/></section>
 <section className="panel"><div className="panel-heading"><div><h2>{t("dashboard.accounts")}</h2><p className="muted">{language==="en"?"Your balance up to now, all years together.":"Jou balans tot nou toe, alle jare saam."}</p></div><span className="count-pill">{data.accounts.length}</span></div>{balances.length===0?<p className="empty-state">{t("dashboard.noAccounts")}</p>:<div className="record-list">{balances.map(a=><div className="record-row" key={a.id}><div><strong>{appText(a.name,language==="en")}</strong><small>{a.bank_name||accountType(a.type,language==="en")}</small></div><b>{formatCurrency(a.balance)}</b></div>)}</div>}</section>
 <section className="panel"><div className="panel-heading"><h2>{t("dashboard.recent")}</h2><span className="count-pill">{yearTx.length}</span></div>{yearTx.length===0?<p className="empty-state">{t("dashboard.noTransactions")}</p>:<div className="record-list">{[...yearTx].sort((a,b)=>String(b.date||"").localeCompare(String(a.date||""))).slice(0,6).map(x=><div className="record-row" key={x.id}><div><strong>{appText(x.description||x.party,language==="en")||categoryName(x.category,language==="en")}</strong><small>{x.date} · {categoryName(x.category,language==="en")}</small></div><b className={x.direction==="in"?"positive":""}>{x.direction==="in"?"+":"−"}{formatCurrency(x.amount)}</b></div>)}</div>}</section>
  {own.in+own.out>0&&<p className="own-money">{own.in>0&&<span>{language==="en"?"Own money put in":"Eie geld ingesit"}: <strong>{formatCurrency(own.in)}</strong></span>}{own.out>0&&<span>{language==="en"?"Taken out for yourself":"Vir jouself uitgehaal"}: <strong>{formatCurrency(own.out)}</strong></span>}</p>}
</>}</div>;
}
function Stat({label,value,highlight}){return <article className={highlight?"stat-card highlight":"stat-card"}><small>{label}</small><strong>{formatCurrency(value)}</strong></article>}
