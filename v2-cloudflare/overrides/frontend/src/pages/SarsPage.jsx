import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { base44 } from "@/api/base44Client";
import { useBusinesses } from "@/lib/BusinessContext";
import { formatCurrency } from "@/lib/format";
import { businessIncomeAndFees, expenseTotals } from "@/lib/splitTransactions";

const YEAR="2027";
const BRACKETS=[
 {from:0,to:245100,base:0,rate:.18,label:"R0 – R245 100"},
 {from:245100,to:383100,base:44118,rate:.26,label:"R245 101 – R383 100"},
 {from:383100,to:530200,base:79998,rate:.31,label:"R383 101 – R530 200"},
 {from:530200,to:695800,base:125599,rate:.36,label:"R530 201 – R695 800"},
 {from:695800,to:887000,base:185215,rate:.39,label:"R695 801 – R887 000"},
 {from:887000,to:1878600,base:259783,rate:.41,label:"R887 001 – R1 878 600"},
 {from:1878600,to:Infinity,base:666339,rate:.45,label:"R1 878 601 en hoër"},
];
const REBATES={under65:17820,age65:27585,age75:30834};
const THRESHOLDS={under65:99000,age65:153250,age75:171300};
function grossTax(value){const income=Math.max(0,Number(value)||0);const bracket=BRACKETS.find(x=>income<=x.to)||BRACKETS[BRACKETS.length-1];return bracket.base+Math.max(0,income-bracket.from)*bracket.rate;}
function n(value){return Math.max(0,Number(value)||0);}
function companyTax(profit,type){const p=n(profit);if(type==="sbc"){if(p<=99000)return 0;if(p<=365000)return (p-99000)*.07;if(p<=550000)return 18620+(p-365000)*.21;return 57470+(p-550000)*.27;}return p*.27;}
export function SarsPage(){
 const {activeBusiness}=useBusinesses();const id=activeBusiness?.id;
 const query=useQuery({queryKey:["sars-transactions",id],enabled:Boolean(id),queryFn:()=>base44.entities.Transaction.filter({business_id:id})});
 const [mode,setMode]=useState("individual");const [age,setAge]=useState("under65");const [salary,setSalary]=useState("");const [other,setOther]=useState("");const [paye,setPaye]=useState("");
 const [companyType,setCompanyType]=useState("standard");const [companyProfit,setCompanyProfit]=useState("");
 const transactions=query.data||[];const {income,fees}=businessIncomeAndFees(transactions);const expenses=expenseTotals(transactions).business;const profit=income-fees-expenses;
 const totalIncome=n(salary)+Math.max(0,profit)+n(other);const beforeRebate=grossTax(totalIncome);const afterRebate=Math.max(0,beforeRebate-REBATES[age]);const payePaid=n(paye);const balance=afterRebate-payePaid;
 const companyBase=companyProfit.trim()===""?Math.max(0,profit):n(companyProfit);const companyAmount=companyTax(companyBase,companyType);
 const now=new Date();const prior=new Date(now);prior.setMonth(prior.getMonth()-12);const since=prior.toISOString().slice(0,10);const today=now.toISOString().slice(0,10);
 const rolling=transactions.filter(x=>x.direction==="in"&&x.date>=since&&x.date<=today).reduce((s,x)=>s+n(x.amount),0);
 if(!activeBusiness)return <main className="page-wrap"><h1>SARS-beplanning</h1><p>Skep eers 'n besigheid.</p></main>;
 return <main className="page-wrap">
  <header className="page-heading"><div><p className="eyebrow">SARS · BELASTINGJAAR {YEAR}</p><h1>SARS-beplanning</h1><p className="muted">Afsonderlike skattings vir individue, maatskappye en BTW.</p></div><span className="status-pill">2027-tabel</span></header>
  {query.isLoading?<p className="loading-card">Laai transaksies…</p>:query.error?<p className="error-note">{query.error.message}</p>:<>
   <div className="notice"><strong>Belastingjaar 2027:</strong> 1 Maart 2026 tot 28 Februarie 2027. Hierdie is 'n beplanningsberaming, nie 'n SARS-assessering of belastingadvies nie. Kontroleer aftrekkings, kapitaalwins, mediese krediete en ander persoonlike besonderhede voordat jy 'n opgawe indien.</div>
   <section className="panel"><h2>Kies jou belastingtipe</h2><div className="money-direction-grid tax-type-grid">
    <button type="button" className={mode==="individual"?"money-direction-button active income":"money-direction-button"} onClick={()=>setMode("individual")}><strong>INDIVIDU / EENMANSAAK</strong><small>Besigheidswins plus salaris en ander persoonlike inkomste.</small></button>
    <button type="button" className={mode==="company"?"money-direction-button active expense":"money-direction-button"} onClick={()=>setMode("company")}><strong>MAATSKAPPY (PTY) LTD</strong><small>Die maatskappy se belasbare wins word apart bereken.</small></button>
   </div></section>
   {mode==="individual"?<>
    <section className="stats-grid"><Stat label="Besigheidsinkomste" value={income}/><Stat label="Besigheidsuitgawes en fooie" value={expenses+fees}/><Stat label="Besigheidswins (raming)" value={profit} highlight/></section>
    <section className="panel"><h2>Jou persoonlike inkomstebelasting</h2><p className="muted">Voeg jou bruto jaarlikse salaris en ander belasbare inkomste by. Jou eenmansaak-wins word bygetel vir die gesamentlike raming.</p>
     <div className="form-grid">
      <label>Ouderdomsgroep<select value={age} onChange={e=>setAge(e.target.value)}><option value="under65">Jonger as 65</option><option value="age65">65 tot 74</option><option value="age75">75 en ouer</option></select></label>
      <label>Bruto jaarlikse salaris (R)<input type="number" min="0" step="0.01" value={salary} onChange={e=>setSalary(e.target.value)} placeholder="bv. 360000"/></label>
      <label>Ander belasbare inkomste (R)<input type="number" min="0" step="0.01" value={other} onChange={e=>setOther(e.target.value)} placeholder="bv. rente of huurwins"/></label>
      <label>PAYE reeds betaal / afgetrek (R)<input type="number" min="0" step="0.01" value={paye} onChange={e=>setPaye(e.target.value)} placeholder="Jaarlikse totaal"/></label>
     </div>
     <div className="stats-grid compact-stats"><Stat label="Gesamentlike belasbare inkomste" value={totalIncome}/><Stat label="Belasting ná ouderdomskorting" value={afterRebate}/><Stat label="PAYE reeds betaal" value={payePaid}/><Stat label={balance>=0?"Geskatte saldo om te betaal":"Moontlike krediet / oorbetaling"} value={Math.abs(balance)} highlight/></div>
     <p className="notice"><strong>PAYE-waarskuwing:</strong> Indien jy reeds 'n salaris verdien en PAYE betaal, word bykomende belasbare eenmansaak-wins gewoonlik by jou ander belasbare inkomste gevoeg. Dit kan die marginale belastingkoers op die boonste gedeelte van jou inkomste verhoog. PAYE is belasting wat reeds betaal is en word van die finale geraamde belasting afgetrek; dit verminder nie jou belasbare inkomste nie.</p>
     <p className="micro-note">Hierdie vereenvoudigde skatting neem nie aftreefondsbydraes, mediese belastingkrediete, voorlopige betalings of ander individuele aanpassings in ag nie. Die PAYE-veld moet die totaal wees wat vir dieselfde jaar betaal is.</p>
    </section>
   </>:<section className="panel"><h2>Maatskappybelasting</h2><p className="muted">Kies die toepaslike maatskappytipe. Die algemene koers is 27%; 'n kwalifiserende Small Business Corporation (SBC) gebruik 'n afsonderlike glyskaal.</p>
    <label>Belastingtipe<select value={companyType} onChange={e=>setCompanyType(e.target.value)}><option value="standard">Algemene maatskappy (27%)</option><option value="sbc">Kwalifiserende Small Business Corporation (SBC)</option></select></label>
    <label>Belasbare maatskappywins (R)<input type="number" min="0" step="0.01" value={companyProfit} placeholder={String(Math.max(0,profit).toFixed(2))} onChange={e=>setCompanyProfit(e.target.value)}/></label>
    <div className="stats-grid compact-stats"><Stat label="Belasbare maatskappywins" value={companyBase}/><Stat label="Geraamde maatskappybelasting" value={companyAmount} highlight/></div>
    {companyType==="sbc"?<><div className="table-wrap"><table><thead><tr><th>SBC belasbare inkomste</th><th>Belastingformule</th></tr></thead><tbody><tr><td>R0 – R99 000</td><td>0%</td></tr><tr><td>R99 001 – R365 000</td><td>7% bo R99 000</td></tr><tr><td>R365 001 – R550 000</td><td>R18 620 + 21% bo R365 000</td></tr><tr><td>R550 001 en hoër</td><td>R57 470 + 27% bo R550 000</td></tr></tbody></table></div><p className="notice">SBC-koerse geld net as die maatskappy aan SARS se kwalifikasievereistes voldoen, insluitend aandeelhouers-, bruto-inkomste- en aktiwiteitsvereistes. Moenie die SBC-opsie kies sonder om kwalifikasie te bevestig nie.</p></>:<p className="notice">Hierdie algemene koers is vir maatskappye. Dit is nie die persoonlike belasting van 'n direkteur of aandeelhouer nie. Sekere entiteite, insluitend kwalifiserende SBC's, kan verskillende koerse hê.</p>}
   </section>}
   <section className="panel"><h2>Individuele inkomstebelastingtabel – 2027</h2><p className="muted">Belasting op belasbare inkomste vóór die toepaslike korting.</p>
    <div className="table-wrap"><table><thead><tr><th>Belasbare inkomste</th><th>Berekening</th><th>Marginale koers</th></tr></thead><tbody>
     {BRACKETS.map(x=><tr key={x.from}><td>{x.label}</td><td>{formatCurrency(x.base)} + {Math.round(x.rate*100)}% bo {formatCurrency(x.from)}</td><td>{Math.round(x.rate*100)}%</td></tr>)}
    </tbody></table></div>
    <div className="record-list">
     <div className="record-row"><div><strong>Primêre korting</strong><small>Alle individue</small></div><b>{formatCurrency(17820)}</b></div>
     <div className="record-row"><div><strong>Sekondêre korting</strong><small>65 jaar en ouer</small></div><b>{formatCurrency(9765)}</b></div>
     <div className="record-row"><div><strong>Tersiêre korting</strong><small>75 jaar en ouer</small></div><b>{formatCurrency(3249)}</b></div>
     <div className="record-row"><div><strong>Belastingdrempel: onder 65</strong></div><b>{formatCurrency(THRESHOLDS.under65)}</b></div>
     <div className="record-row"><div><strong>Belastingdrempel: 65–74</strong></div><b>{formatCurrency(THRESHOLDS.age65)}</b></div>
     <div className="record-row"><div><strong>Belastingdrempel: 75+</strong></div><b>{formatCurrency(THRESHOLDS.age75)}</b></div>
    </div>
    <p className="micro-note">SARS 2027-individuele belastingtabel. Hierdie tabel is tans ingebou as 'n vaste weergawe; dit word nie outomaties met SARS gesinkroniseer nie. Dit moet jaarliks hersien en getoets word wanneer SARS die volgende tabel publiseer.</p>
    <p><a className="text-button" href="https://www.sars.gov.za/tax-rates/income-tax/rates-of-tax-for-individuals/" target="_blank" rel="noreferrer">SARS: individuele belastingkoerse ↗</a></p>
   </section>
   <section className="panel"><h2>BTW (VAT) – apart van inkomstebelasting</h2><p className="muted">BTW is 'n aparte belastingstelsel. Die standaardkoers is 15% op toepaslike belasbare lewerings deur geregistreerde verkopers.</p>
    <div className="stats-grid compact-stats"><Stat label="Geraamde geld-in laaste 12 maande" value={rolling}/><Stat label="Verpligte BTW-registrasiedrempel" value={2300000}/><Stat label="Vrywillige BTW-registrasiedrempel" value={120000}/></div>
    <p className="notice">Die R2,3 miljoen verpligte en R120 000 vrywillige drempels geld vir belasbare lewerings oor 'n aaneenlopende 12-maande tydperk vanaf 1 April 2026. Jou transaksiesom hierbo is slegs 'n waarskuwingsaanwyser: BTW-vrygestelde, nulkoers- en nie-belasbare bedrae moet korrek geklassifiseer word voordat jy 'n registrasiebesluit neem.</p>
    <p className="micro-note">Hierdie is nie 'n BTW-opgawe of inset-/uitset-BTW-rekonsiliasie nie. Kry toepaslikheid bevestig by SARS.</p>
    <p><a className="text-button" href="https://www.sars.gov.za/faq/what-is-vat-and-who-needs-to-register/" target="_blank" rel="noreferrer">SARS: BTW-koers en registrasie ↗</a></p>
   </section>
   <section className="panel"><h2>Voorlopige belasting</h2><p className="muted">Besigheidsinkomste wat nie deur PAYE gedek word nie, kan voorlopige belastingverpligtinge skep. Die finale voorlopige belasting hang van die belastingpligtige se totale geraamde belasbare inkomste en toepaslike uitsonderings af.</p><p><a className="text-button" href="https://www.sars.gov.za/types-of-tax/provisional-tax/" target="_blank" rel="noreferrer">SARS: voorlopige belasting ↗</a></p></section>
  </>}
 </main>;
}
function Stat({label,value,highlight}){return <article className={highlight?"stat-card highlight":"stat-card"}><small>{label}</small><strong>{formatCurrency(value)}</strong></article>}
