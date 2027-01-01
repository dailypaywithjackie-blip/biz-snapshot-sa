import { useMemo, useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { ArrowDownLeft, ArrowUpRight, Camera, List, Plus, Trash2, Split, Pencil } from "lucide-react";
import { CategoryInput } from "@/components/CategoryInput";
import { appText, BIG_ITEM, canonicalCategory, categoryName, EXPENSE, INCOME } from "@/lib/words";
import { base44 } from "@/api/base44Client";
import { useBusinesses } from "@/lib/BusinessContext";
import { useLanguage } from "@/lib/LanguageContext";
import { formatCurrency, formatDate } from "@/lib/format";
import { encodeSplitNote, decodeSplitNote } from "@/lib/splitTransactions";
import { uploadReceipt, saveReceiptDetails, listReceipts, getReceiptDetails } from "@/lib/api";
import { readReceipt } from "@/lib/receiptOcr";
import { smallerPhoto } from "@/lib/receiptImage";
import { inTaxYear, taxYearOf } from "@/lib/tax";
import { useYear } from "@/lib/YearContext";
import { applyKind, incomeKinds, kindOf, SALARY } from "@/lib/incomeKind";
import "@/styles/feature-additions.css";

const blank = () => ({ direction: "in", date: new Date().toISOString().slice(0, 10), description: "", party: "", category: "Services", amount: "", fees: "0", expense_type: "business", status: "paid", account_id: "", note: "" });

// A business expense paid from her own (salary) account: counts as an expense, touches no business account balance.
const OWN_ACCOUNT = "__own__";

export function TransactionsPage() {
  const { activeBusiness } = useBusinesses();
  const { language, t } = useLanguage();
  const id = activeBusiness?.id;
  const qc = useQueryClient();
  const [form, setForm] = useState(blank);
  const [splitOn, setSplitOn] = useState(false);
  const [splits, setSplits] = useState([]);
  const [receiptFile,setReceiptFile]=useState(null);
  const [receiptOcrText,setReceiptOcrText]=useState("");
  const [receiptFields,setReceiptFields]=useState({supplier:"",date:"",subtotal:"",vat:"",total:"",items:[]});
  const [receiptAllocations,setReceiptAllocations]=useState([{category:"Other",amount:""}]);
  const [ocrProgress,setOcrProgress]=useState(null);
  const [ocrError,setOcrError]=useState("");
  const [receiptSure,setReceiptSure]=useState(false);
  const [amountChoices,setAmountChoices]=useState([]);
  const [editingTransaction,setEditingTransaction]=useState(null);
  const [editingReceipt,setEditingReceipt]=useState(null);
  const [receiptSaveBusy,setReceiptSaveBusy]=useState(false);
  const [receiptListError,setReceiptListError]=useState("");
  const [view,setView]=useState(() => new URLSearchParams(window.location.search).get("view") === "all" ? "all" : "in"); // in | out | scan | all
  const [savedNote,setSavedNote]=useState("");
  const receiptListQ=useQuery({queryKey:["transaction-receipts",id],enabled:Boolean(id),queryFn:()=>listReceipts({businessId:id})});
  const vatSettingQ=useQuery({queryKey:["business-vat-setting",id],enabled:Boolean(id),queryFn:async()=>{const rows=await base44.entities.AppSetting.filter({business_id:id,setting_key:"vat_registered"});return rows[0]?.setting_value==="true";}});
  const vatRegistered=vatSettingQ.data===true;
  const classes = [
    ["business", t("transactions.business")], ["personal", t("transactions.personal")],
    ["sars", t("transactions.sars")], ["giving", t("transactions.giving")], ["uncertain", t("transactions.uncertain")],
  ];
  const accounts = useQuery({ queryKey: ["accounts", id], enabled: Boolean(id), queryFn: () => base44.entities.Account.filter({ business_id: id }, "name") });
  const accountId = form.account_id || accounts.data?.[0]?.id || "";
  const query = useQuery({ queryKey: ["transactions", id], enabled: Boolean(id), queryFn: () => base44.entities.Transaction.filterAll({ business_id: id }, "-date") });
  const { year, setYear } = useYear();
  const shown = (query.data || []).filter((item) => inTaxYear(item.date, year));
  const splitTotal = useMemo(() => splits.reduce((sum, item) => sum + (Number(item.amount) || 0), 0), [splits]);
  const balanced = Math.round(splitTotal * 100) === Math.round((Number(form.amount) || 0) * 100) && splits.length >= 2 && splits.every((item) => item.category.trim() && Number(item.amount) > 0);

  const save = useMutation({
    mutationFn: () => {
      if (!accountId) throw new Error(t("transactions.firstAccount"));
      if (!(Number(form.amount) > 0)) throw new Error(language === "en" ? "Enter an amount greater than zero." : "Voer 'n bedrag groter as nul in.");
      if (splitOn && !balanced) throw new Error(language === "en" ? "The split amounts must equal the original transaction total." : "Die verdeelde bedrae moet presies gelyk wees aan die oorspronklike bedrag.");
      if (receiptFile && Number(receiptFields.total) > 0) {
        const allocatedCents = receiptAllocations.reduce((sum, item) => sum + Math.round((Number(item.amount) || 0) * 100), 0);
        if (allocatedCents !== Math.round(Number(receiptFields.total) * 100) || receiptAllocations.some(item => !item.category.trim() || !(Number(item.amount) > 0))) {
          throw new Error(language === "en" ? "Receipt allocations must equal the receipt total exactly." : "Die strokie-verdelings moet presies gelyk wees aan die strokietotaal.");
        }
      }
      const payload = {
        ...form, business_id: id, account_id: accountId === OWN_ACCOUNT ? null : accountId, currency: activeBusiness?.currency || "ZAR",
        amount: Number(form.amount), fees: form.direction === "in" ? Number(form.fees || 0) : 0,
        category: splitOn ? (language === "en" ? "Split transaction" : "Verdeelde transaksie") : form.category,
        expense_type: splitOn ? "business" : form.expense_type,
        note: splitOn ? encodeSplitNote(form.note, splits) : form.note.trim(),
      };
      return editingTransaction
        ? base44.entities.Transaction.update(editingTransaction.id, payload)
        : base44.entities.Transaction.create(payload);
    },
    onSuccess: async (transaction) => {
      if(receiptFile){
        try{
          const uploaded=await uploadReceipt({businessId:id,transactionId:transaction.id,file:await smallerPhoto(receiptFile)});
          if(Number(receiptFields.total)>0){
            const allocations=receiptAllocations.map(x=>({category:x.category,amount_cents:Math.round(Number(x.amount)*100)}));
            await saveReceiptDetails(uploaded.id,{supplier:receiptFields.supplier,receipt_date:receiptFields.date,items:receiptFields.items,subtotal_cents:Math.round(Number(receiptFields.subtotal||0)*100),vat_cents:vatRegistered?Math.round(Number(receiptFields.vat||0)*100):0,total_cents:Math.round(Number(receiptFields.total)*100),allocations,ocr_text:receiptOcrText});
          }
        }catch(error){window.alert((language==="en"?"Transaction saved, but receipt upload/review save failed: ":"Transaksie gestoor, maar strokie/opgespoorde besonderhede kon nie stoor nie: ")+error.message);}
      }
      const savedYear = taxYearOf(String(form.date)); if (savedYear !== year) setYear(savedYear);
      setSavedNote(`${language === "en" ? "Saved" : "Gestoor"}: ${form.description} · ${formatCurrency(Number(form.amount))}`);
      const way = form.direction;
      await qc.invalidateQueries(); setForm({ ...blank(), direction: way, category: way === "in" ? "Services" : "Other", account_id: form.account_id === OWN_ACCOUNT ? "" : form.account_id }); setSplitOn(false); setSplits([]); setReceiptFile(null); setReceiptOcrText(""); setReceiptFields({supplier:"",date:"",subtotal:"",vat:"",total:"",items:[]}); setReceiptAllocations([{category:"Other",amount:""}]); setOcrProgress(null); setOcrError(""); setEditingTransaction(null);
    },
  });

  const update = (key, value) => {
    setSavedNote("");
    setForm((current) => ({ ...current, [key]: value }));
    // While a receipt is attached, its saved details follow what she corrects in the form.
    const field = { amount: "total", date: "date", party: "supplier" }[key];
    if (receiptFile && !editingReceipt && receiptAllocations.length === 1 && Number(receiptFields.total) > 0) {
      if (field) setReceiptFields((current) => ({ ...current, [field]: value }));
      if (key === "amount") setReceiptAllocations((items) => [{ ...items[0], amount: value }]);
      if (key === "category") setReceiptAllocations((items) => [{ ...items[0], category: value }]);
    }
  };
  const clearReceipt = () => { setAmountChoices([]); setReceiptFile(null); setReceiptOcrText(""); setReceiptFields({supplier:"",date:"",subtotal:"",vat:"",total:"",items:[]}); setReceiptAllocations([{category:"Other",amount:""}]); setOcrProgress(null); setOcrError(""); setEditingReceipt(null); };
  const runOcr = async (file) => {
    try{setOcrError("");setOcrProgress(0);const found=await readReceipt(file,setOcrProgress);setReceiptOcrText(found.text);setReceiptSure(found.sure);setAmountChoices(found.choices||[]);setReceiptFields({supplier:found.supplier,date:found.date,subtotal:String(found.subtotal||""),vat:vatRegistered?String(found.vat||""):"",total:String(found.total||""),items:found.items||[]});const detectedTotal=Number(found.total)||0;const detectedDate=found.date||blank().date;const detectedSupplier=found.supplier||"";const detectedCategory=EXPENSE.includes(form.category)?form.category:"Other";setReceiptAllocations([{category:detectedCategory,amount:String(detectedTotal||"")}]);/* Fill in whatever was read, even if the total is missing. */if(detectedTotal>0||found.date||detectedSupplier){setForm(current=>({...current,direction:"out",date:detectedDate,description:detectedSupplier?(language==="en"?("Purchase from "+detectedSupplier):("Aankoop by "+detectedSupplier)):(language==="en"?"Receipt expense":"Strokie-uitgawe"),party:detectedSupplier,category:detectedCategory,amount:detectedTotal>0?String(detectedTotal):"",fees:"0",expense_type:"business"}));setSplitOn(false);setSplits([]);}setOcrProgress(null);}catch(error){setOcrProgress(null);setOcrError(error.message);}
  };
  const pickReceipt = (file) => {
    if (!file) return;
    clearReceipt(); setSavedNote(""); setReceiptFile(file);
    if (file.type !== "application/pdf") runOcr(file);
  };
  const openView = (next) => {
    setSavedNote(""); setView(next); save.reset(); remove.reset(); setEditingTransaction(null); clearReceipt(); setSplitOn(false); setSplits([]);
    const way = next === "in" ? "in" : "out";
    setForm((current) => ({ ...blank(), account_id: current.account_id === OWN_ACCOUNT ? "" : current.account_id, direction: way, category: way === "in" ? "Services" : "Other" }));
  };
  const openReceiptForEdit = async (receipt) => {
    try {
      setReceiptListError("");
      const detail = await getReceiptDetails(receipt.id);
      if (!detail) throw new Error(language === "en" ? "No reviewed details were saved for this receipt." : "Geen nagegane besonderhede is vir hierdie strokie gestoor nie.");
      setView("scan"); setReceiptFile(null); setEditingReceipt(receipt);
      setReceiptOcrText(detail.ocr_text || "");
      setReceiptFields({supplier:detail.supplier||"",date:detail.receipt_date||"",subtotal:String((Number(detail.subtotal_cents||0)/100)||""),vat:String((Number(detail.vat_cents||0)/100)||""),total:String((Number(detail.total_cents||0)/100)||""),items:Array.isArray(detail.items)?detail.items:[]});
      setReceiptAllocations((detail.allocations||[]).map(x=>({category:x.category||"",amount:(Number(x.amount_cents||0)/100).toFixed(2)})));
      document.getElementById("receipt-review-panel")?.scrollIntoView({behavior:"smooth",block:"center"});
    } catch(error) { setReceiptListError(error.message); }
  };
  const saveExistingReceiptDetails = async () => {
    if (!editingReceipt) return;
    const totalCents=Math.round(Number(receiptFields.total||0)*100);
    const allocations=receiptAllocations.map(x=>({category:x.category.trim(),amount_cents:Math.round(Number(x.amount||0)*100)}));
    if (!(totalCents>0) || allocations.some(x=>!x.category||x.amount_cents<=0) || allocations.reduce((s,x)=>s+x.amount_cents,0)!==totalCents) {
      setReceiptListError(language==="en"?"Enter a receipt total and make sure allocations equal it exactly.":"Voer die strokietotaal in en maak seker die verdelings is presies gelyk daaraan."); return;
    }
    setReceiptSaveBusy(true);setReceiptListError("");
    try {
      await saveReceiptDetails(editingReceipt.id,{supplier:receiptFields.supplier,receipt_date:receiptFields.date,items:receiptFields.items,subtotal_cents:Math.round(Number(receiptFields.subtotal||0)*100),vat_cents:vatRegistered?Math.round(Number(receiptFields.vat||0)*100):0,total_cents:totalCents,allocations,ocr_text:receiptOcrText});
      await qc.invalidateQueries({queryKey:["transaction-receipts",id]});setEditingReceipt(null);setReceiptFields({supplier:"",date:"",subtotal:"",vat:"",total:"",items:[]});setReceiptAllocations([{category:"Other",amount:""}]);setReceiptOcrText("");
    } catch(error) { setReceiptListError(error.message); } finally { setReceiptSaveBusy(false); }
  };
  const remove = useMutation({
    mutationFn: async (item) => {
      const [paid, bills] = await Promise.all([
        base44.entities.Payment.filterAll({ business_id: id }),
        base44.entities.SupplierBillPayment.filterAll({ business_id: id }),
      ]);
      if ([...paid, ...bills].some((row) => row.transaction_id === item.id)) throw new Error(language === "en" ? "This transaction belongs to an invoice payment, so you cannot delete it here. Go to the invoice (Clients and invoices, or Suppliers), choose Edit and remove the payment there." : "Hierdie transaksie hoort by 'n faktuurbetaling, so jy kan dit nie hier uitvee nie. Gaan na die faktuur (Klante en fakture, of Verskaffers), kies Wysig en haal die betaling daar weg.");
      return base44.entities.Transaction.delete(item.id);
    },
    onSuccess: async () => { cancelEdit(); await qc.invalidateQueries(); },
  });
  const askRemove = (item) => {
    const what = `${appText(item.description || item.party, language === "en")} · ${formatCurrency(item.amount)}`;
    if (window.confirm(language === "en" ? `Delete this transaction?\n\n${what}\n\nThis cannot be undone. A receipt attached to it will no longer be linked.` : `Vee hierdie transaksie uit?\n\n${what}\n\nDit kan nie teruggebring word nie. 'n Strokie wat daaraan geheg is, sal nie meer gekoppel wees nie.`)) remove.mutate(item);
  };
  const startEdit = (item) => {
    remove.reset();
    const decoded = decodeSplitNote(item.note || "");
    const hasSplits = Boolean(decoded.splits?.length);
    setEditingTransaction(item);
    setForm({ direction: item.direction || "out", date: item.date || "", description: appText(item.description || "", language === "en"), party: item.party || "", category: canonicalCategory(item.category) || (item.direction === "in" ? "Services" : "Stock & Materials"), amount: String(item.amount ?? ""), fees: String(item.fees ?? 0), expense_type: item.expense_type || "business", status: item.status || "paid", account_id: item.account_id || (item.direction === "out" ? OWN_ACCOUNT : ""), note: appText(hasSplits ? decoded.note || "" : item.note || "", language === "en") });
    setSplitOn(hasSplits);
    setSplits(hasSplits ? decoded.splits : []);
    clearReceipt(); setSavedNote("");
    setView(item.direction === "in" ? "in" : "out");
    window.scrollTo({ top: 0, behavior: "smooth" });
  };
  const cancelEdit = () => { setEditingTransaction(null); setForm((current) => ({ ...blank(), direction: current.direction, category: current.direction === "in" ? "Services" : "Other" })); setSplitOn(false); setSplits([]); setReceiptFile(null); setReceiptOcrText(""); setReceiptFields({supplier:"",date:"",subtotal:"",vat:"",total:"",items:[]}); setReceiptAllocations([{category:"Other",amount:""}]); setOcrProgress(null); setOcrError(""); };
  const toggleSplit = () => { if (!splitOn) setSplits([{ category: form.category, classification: form.expense_type, amount: form.amount }, { category: "", classification: "business", amount: "" }]); else setSplits([]); setSplitOn((value) => !value); };
  const updatePart = (index, key, value) => setSplits((items) => items.map((item, i) => i === index ? { ...item, [key]: value } : item));

  if (!activeBusiness) return <PageTitle title={t("transactions.title")} note={t("accounts.first")} />;

  const en = language === "en";
  const tabs = [["in", en ? "Money in" : "Geld in", <ArrowDownLeft size={20} />], ["out", en ? "Money out" : "Geld uit", <ArrowUpRight size={20} />], ["scan", en ? "Scan receipt" : "Skandeer strokie", <Camera size={20} />], ["all", en ? "All" : "Alles", <List size={20} />]];
  const listed = view === "in" || view === "out" ? shown.filter((item) => item.direction === view) : shown;
  const listTitle = view === "in" ? (en ? "Money in" : "Geld in") : view === "out" ? (en ? "Money out" : "Geld uit") : (en ? "All transactions" : "Alle transaksies");
  const scanning = view === "scan", showForm = !editingReceipt && (view === "in" || view === "out" || (scanning && receiptFile && ocrProgress === null));
  const formTitle = editingTransaction ? (en ? "Edit transaction" : "Wysig transaksie") : scanning ? (en ? "Check and save" : "Kyk of dit reg is en stoor") : view === "in" ? (en ? "Who paid you?" : "Geld wat jy ontvang het") : (en ? "What did you pay for?" : "Geld wat jy betaal het");

  return (
    <div className="page-wrap transactions">
      <PageTitle title={t("transactions.title")} note={en ? "Choose what you want to record." : "Kies wat jy wil aanteken."} />
      <div className="money-tabs" role="tablist">{tabs.map(([key, text, icon]) => <button key={key} type="button" role="tab" aria-selected={view === key} className={`${key}${view === key ? " active" : ""}`} onClick={() => openView(key)}>{icon}<span>{text}</span></button>)}</div>
      {savedNote && <p className="notice saved-note" role="status">{savedNote}</p>}

      {scanning && !editingReceipt && <section className="panel scan-panel"><h2>{en ? "Scan a receipt" : "Skandeer 'n strokie"}</h2>
        <p className="muted">{en ? "The app reads the shop, date and total. You only check it." : "Die app lees die winkel, datum en totaal. Jy kyk net of dit reg is."}</p>
        <div className="scan-buttons"><label className="primary-button"><Camera size={18} />{en ? "Take a photo" : "Neem 'n foto"}<input type="file" accept="image/*" capture="environment" onChange={(event) => { pickReceipt(event.target.files?.[0]); event.target.value = ""; }} /></label>
          <label className="secondary-button">{en ? "Choose a photo or PDF" : "Kies 'n foto of PDF"}<input type="file" accept="image/jpeg,image/png,image/webp,application/pdf" onChange={(event) => { pickReceipt(event.target.files?.[0]); event.target.value = ""; }} /></label></div>
        {receiptFile && <p className="micro-note">{receiptFile.name}</p>}
        {ocrProgress !== null && <div className="scan-progress" role="status"><span>{en ? "Reading your receipt…" : "Lees jou strokie…"} {ocrProgress}%</span><progress max="100" value={ocrProgress} /></div>}
        {ocrError && <p className="error-note" title={ocrError}>{en ? "The app could not read this receipt. Fill it in yourself below; the photo is still kept." : "Die app kon nie hierdie strokie lees nie. Vul dit self hieronder in; die foto word steeds gebêre."} <small>({ocrError})</small></p>}
        {receiptFile && ocrProgress === null && !ocrError && (Number(receiptFields.total) > 0 ? <p className="notice">{en ? "Found a total of" : "Totaal gevind:"} <strong>{formatCurrency(Number(receiptFields.total))}</strong>. {receiptSure ? (en ? "Compare it with the receipt before you save." : "Vergelyk dit met die strokie voordat jy stoor.") : (en ? "The app is not sure about this amount. Check it carefully." : "Die app is nie seker van hierdie bedrag nie. Kyk mooi of dit reg is.")}</p> : <p className="notice">{en ? "No total was read. Fill in the amount yourself below, or take the photo again: slip flat, good light, no shadow, and close enough to fill the screen." : "Geen totaal is gelees nie. Vul self die bedrag hieronder in, of neem die foto weer: strokie plat, goeie lig, geen skadu, en naby genoeg dat dit die skerm vol maak."}</p>)}
        {receiptFile && ocrProgress === null && !ocrError && amountChoices.length > (Number(receiptFields.total) > 0 ? 1 : 0) && <div className="amount-choices" role="group" aria-label={en ? "Choose the total" : "Kies die totaal"}><strong>{Number(receiptFields.total) > 0 ? (en ? "Is the amount wrong? Press the right one:" : "Is die bedrag verkeerd? Druk die regte een:") : (en ? "Which one is the total?" : "Watter een is die totaal?")}</strong><div>{amountChoices.map((value) => <button key={value} type="button" aria-pressed={Number(form.amount) === value} onClick={() => { update("amount", value.toFixed(2)); setReceiptFields((old) => ({ ...old, total: value.toFixed(2) })); setReceiptAllocations((old) => old.length === 1 ? [{ ...old[0], amount: value.toFixed(2) }] : old); setReceiptSure(true); }}>{formatCurrency(value)}</button>)}</div><small>{en ? "Is it not here? Enter it yourself below." : "Is dit nie hier nie? Tik dit self hieronder in."}</small></div>}
        {receiptFile && receiptFile.type !== "application/pdf" && ocrProgress === null && !ocrError && !receiptFields.date && <p className="notice">{en ? "The date was not read. Today's date is filled in; change it if the slip is older." : "Die datum is nie gelees nie. Vandag se datum is ingevul; verander dit as die strokie ouer is."}</p>}
        <p className="micro-note">{en ? "For the best result: lay the slip flat, in good light without a shadow, and go close enough to fill the screen. The reading happens on your own device." : "Vir die beste resultaat: lê die strokie plat, in goeie lig sonder 'n skadu, en gaan naby genoeg dat dit die skerm vol maak. Die lees gebeur op jou eie toestel."}</p>
      </section>}

      {editingReceipt && <section className="panel">
          <div id="receipt-review-panel" className="receipt-review">
            <strong>{editingReceipt ? (language==="en"?"Edit saved receipt details":"Wysig gestoorde strokiebesonderhede") : (language==="en"?"Receipt review":"Strokie-nagaan")}</strong>
            <p className="micro-note">{language==="en"?"OCR runs in this browser. The image is not sent to an OCR service. First use downloads the free OCR engine and language data.":"OCR loop in hierdie blaaier. Die strokiebeeld word nie na 'n OCR-diens gestuur nie. Die gratis OCR-program en taaldata word die eerste keer afgelaai."}</p>
            {!editingReceipt && <button type="button" className="secondary-button" disabled={ocrProgress!==null} onClick={()=>runOcr(receiptFile)}>{ocrProgress!==null?(language==="en"?"Reading "+ocrProgress+"%":"Lees "+ocrProgress+"%"):(language==="en"?"Read receipt with OCR":"Lees strokie met OCR")}</button>}
            {ocrError && <p className="error-note">{ocrError}</p>}
            {receiptOcrText && !receiptFields.date && <p className="micro-note">{language==="en"?"No reliable date was detected. Please enter the receipt date manually. Reference numbers will not be used as dates.":"Geen betroubare datum is opgespoor nie. Vul asseblief die strokiedatum self in. Verwysingsnommers sal nie as datums gebruik word nie."}</p>}
            <div className="form-grid">
              <label>{language==="en"?"Supplier":"Verskaffer"}<input value={receiptFields.supplier} onChange={e=>setReceiptFields(x=>({...x,supplier:e.target.value}))}/></label>
              <label>{language==="en"?"Receipt date":"Strokiedatum"}<input type="date" value={receiptFields.date} onChange={e=>setReceiptFields(x=>({...x,date:e.target.value}))}/></label>
              <label>{language==="en"?"Subtotal (R)":"Subtotaal (R)"}<input type="number" min="0" step="0.01" value={receiptFields.subtotal} onChange={e=>setReceiptFields(x=>({...x,subtotal:e.target.value}))}/></label>
              {vatRegistered?<label>{language==="en"?"VAT (R)":"BTW (R)"}<input type="number" min="0" step="0.01" value={receiptFields.vat} onChange={e=>setReceiptFields(x=>({...x,vat:e.target.value}))}/></label>:<p className="micro-note form-field-wide">{language==="en"?"This business is not VAT-registered. VAT cannot be claimed.":"Hierdie besigheid is nie BTW-geregistreer nie. BTW kan nie geëis word nie."}</p>}
              <label>{language==="en"?"Receipt total (R)":"Strokietotaal (R)"}<input type="number" min="0.01" step="0.01" value={receiptFields.total} onChange={e=>{const value=e.target.value;setReceiptFields(x=>({...x,total:value}));if(receiptAllocations.length===1)setReceiptAllocations([{...receiptAllocations[0],amount:value}]);}}/></label>
            </div>
            <strong>{language==="en"?"Allocate receipt total":"Verdeel strokietotaal"}</strong>
            {receiptAllocations.map((allocation,index)=><div className="split-line" key={index}>
              <label>{language==="en"?"Expense category":"Uitgawe-kategorie"}<CategoryInput value={allocation.category} options={EXPENSE} en={language==="en"} onChange={value=>setReceiptAllocations(xs=>xs.map((x,i)=>i===index?{...x,category:value}:x))}/></label>
              <label>{language==="en"?"Amount (R)":"Bedrag (R)"}<input type="number" min="0.01" step="0.01" value={allocation.amount} onChange={e=>setReceiptAllocations(xs=>xs.map((x,i)=>i===index?{...x,amount:e.target.value}:x))}/></label>
              {receiptAllocations.length>1&&<button type="button" className="icon-button" onClick={()=>setReceiptAllocations(xs=>xs.filter((_,i)=>i!==index))}><Trash2 size={15}/></button>}
            </div>)}
            <button type="button" className="secondary-button compact" onClick={()=>setReceiptAllocations(xs=>[...xs,{category:"",amount:""}])}><Plus size={14}/> {language==="en"?"Add category":"Voeg kategorie by"}</button>
            <p className={Math.round(receiptAllocations.reduce((s,x)=>s+(Number(x.amount)||0),0)*100)===Math.round((Number(receiptFields.total)||0)*100)?"positive":"negative"}>{language==="en"?"Allocated":"Verdeel"}: {formatCurrency(receiptAllocations.reduce((s,x)=>s+(Number(x.amount)||0),0))} / {formatCurrency(Number(receiptFields.total)||0)}</p>
            {editingReceipt && <div className="form-actions"><button type="button" className="primary-button" disabled={receiptSaveBusy} onClick={saveExistingReceiptDetails}>{receiptSaveBusy?(language==="en"?"Saving…":"Stoor…"):(language==="en"?"Save receipt details":"Stoor strokiebesonderhede")}</button><button type="button" className="secondary-button" onClick={()=>{setEditingReceipt(null);setReceiptFields({supplier:"",date:"",subtotal:"",vat:"",total:"",items:[]});setReceiptAllocations([{category:"Other",amount:""}]);setReceiptOcrText("");}}>{language==="en"?"Cancel":"Kanselleer"}</button></div>}
            {receiptOcrText && <details><summary>{language==="en"?"Show OCR text for checking":"Wys OCR-teks om na te gaan"}</summary><pre style={{whiteSpace:"pre-wrap"}}>{receiptOcrText}</pre></details>}
          </div>
      </section>}

      {showForm && <section className={`panel money-form ${form.direction}`}>
        <h2>{formTitle}</h2>
        <form className="form-grid tax-form" onSubmit={(event) => { event.preventDefault(); save.mutate(); }}>
          <label className="big-amount">{language === "en" ? "Amount (R)" : "Bedrag (R)"}<input type="number" inputMode="decimal" min="0.01" step="0.01" required value={form.amount} onChange={(event) => update("amount", event.target.value)} /></label>
          <label>{t("transactions.date")}<input type="date" required value={form.date} onChange={(event) => update("date", event.target.value)} /></label>
          {form.date && !inTaxYear(form.date, year) && <p className="form-field-wide micro-note own-hint">{language === "en" ? `This date falls in ${taxYearOf(form.date)}. After saving, the app shows that year.` : `Hierdie datum val in ${taxYearOf(form.date)}. Nadat jy stoor, wys die app daardie jaar.`}</p>}
          <label>{t("transactions.description")}<input required value={form.description} onChange={(event) => update("description", event.target.value)} /></label>
          <label>{form.direction === "in" ? t("transactions.customer") : t("transactions.supplier")}<input value={form.party} onChange={(event) => update("party", event.target.value)} /></label>
          {form.direction === "in" && !splitOn && <label className="form-field-wide">{language === "en" ? "What kind of money is this?" : "Watter soort geld is dit?"}<select value={kindOf(form)} onChange={(event) => setForm((current) => ({ ...current, ...applyKind(event.target.value, current.category) }))}>{incomeKinds(language === "en").map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></label>}
          {form.direction === "in" && !splitOn && form.category === SALARY && <p className="salary-note form-field-wide">{language === "en" ? <><strong>Your salary does not count as business income.</strong> Enter your gross salary and PAYE once under SARS planning › My tax. Do not add it anywhere else.</> : <><strong>Jou salaris tel nie as besigheidsinkomste nie.</strong> Vul jou bruto salaris en PAYE een keer in by SARS-beplanning › My belasting. Moet dit nêrens anders bysit nie.</>}</p>}
          {!splitOn && !(form.direction === "in" && form.expense_type === "personal") && <label>{t("transactions.category")}<select value={form.category} onChange={(event) => update("category", event.target.value)}>{[...new Set([...(form.direction === "in" ? INCOME : EXPENSE), form.category])].map((category) => <option key={category} value={category}>{categoryName(category, language === "en")}</option>)}</select></label>}
          {form.direction === "out" && !splitOn && form.category === "Equipment" && Number(form.amount) >= BIG_ITEM && <p className="form-field-wide micro-note own-hint">{en ? "Equipment of R7,000 or more is usually deducted over a few years for tax, not all at once. Record the full amount here and keep the receipt." : "Toerusting van R7 000 of meer word vir belasting gewoonlik oor 'n paar jaar afgetrek, nie alles op een slag nie. Teken die volle bedrag hier aan en hou die strokie."}</p>}
          {form.direction === "out" && !splitOn && <label>{t("transactions.expenseFor")}<select value={form.expense_type} onChange={(event) => update("expense_type", event.target.value)}>{classes.map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></label>}
          <label>{t("transactions.account")}<select required value={accountId} onChange={(event) => update("account_id", event.target.value)}>{(accounts.data || []).map((account) => <option key={account.id} value={account.id}>{appText(account.name, language === "en")}</option>)}{form.direction === "out" && <option value={OWN_ACCOUNT}>{language === "en" ? "My own account (e.g. salary account)" : "My eie rekening (bv. salarisrekening)"}</option>}</select></label>
          {form.direction === "out" && <p className={accountId === OWN_ACCOUNT ? "salary-note form-field-wide" : "form-field-wide micro-note own-hint"}>{accountId === OWN_ACCOUNT
            ? (language === "en" ? "Good. This counts as a business expense, but your business account balance does not change. Record only what you paid for the business." : "Reg so. Dit tel as besigheidsuitgawe, maar jou besigheidsrekening se balans verander nie. Teken net aan wat jy vir die besigheid betaal het.")
            : (language === "en" ? "Did you pay for something for the business from your salary account? Choose \u201cMy own account\u201d." : "Het jy iets vir die besigheid uit jou salarisrekening betaal? Kies \u201cMy eie rekening\u201d.")}</p>}

          <details className="form-field-wide more-options" key={`${view}-${editingTransaction?.id || ""}`} open={splitOn || Boolean(form.note) || Number(form.fees) > 0 || undefined}><summary>{form.direction === "in" ? (en ? "More options (fees, note, receipt, split)" : "Meer opsies (fooie, nota, strokie, verdeel)") : (en ? "More options (note, receipt, split)" : "Meer opsies (nota, strokie, verdeel)")}</summary><div className="form-grid">
          {form.direction === "in" && <label>{t("transactions.fees")}<input type="number" min="0" step="0.01" value={form.fees} onChange={(event) => update("fees", event.target.value)} /></label>}
          <label className="form-field-wide">{t("transactions.note")}<input value={form.note} onChange={(event) => update("note", event.target.value)} /></label>
          {!scanning && <label className="form-field-wide">{language==="en"?"Attach receipt (JPG, PNG, WEBP or PDF; max 10 MB)":"Heg strokie aan (JPG, PNG, WEBP of PDF; maks. 10 MB)"}<input type="file" accept="image/jpeg,image/png,image/webp,application/pdf" onChange={event=>{const file=event.target.files?.[0]||null;setReceiptFile(file);setReceiptOcrText("");setReceiptFields({supplier:"",date:"",subtotal:"",vat:"",total:"",items:[]});setReceiptAllocations([{category:form.category||"Other",amount:""}]);setOcrError("");}} /></label>}
          {receiptFile && <div className="form-field-wide">
          <div id="receipt-review-panel" className="receipt-review">
            <strong>{editingReceipt ? (language==="en"?"Edit saved receipt details":"Wysig gestoorde strokiebesonderhede") : (language==="en"?"Receipt review":"Strokie-nagaan")}</strong>
            <p className="micro-note">{language==="en"?"OCR runs in this browser. The image is not sent to an OCR service. First use downloads the free OCR engine and language data.":"OCR loop in hierdie blaaier. Die strokiebeeld word nie na 'n OCR-diens gestuur nie. Die gratis OCR-program en taaldata word die eerste keer afgelaai."}</p>
            {!editingReceipt && <button type="button" className="secondary-button" disabled={ocrProgress!==null} onClick={()=>runOcr(receiptFile)}>{ocrProgress!==null?(language==="en"?"Reading "+ocrProgress+"%":"Lees "+ocrProgress+"%"):(language==="en"?"Read receipt with OCR":"Lees strokie met OCR")}</button>}
            {ocrError && <p className="error-note">{ocrError}</p>}
            {receiptOcrText && !receiptFields.date && <p className="micro-note">{language==="en"?"No reliable date was detected. Please enter the receipt date manually. Reference numbers will not be used as dates.":"Geen betroubare datum is opgespoor nie. Vul asseblief die strokiedatum self in. Verwysingsnommers sal nie as datums gebruik word nie."}</p>}
            <div className="form-grid">
              <label>{language==="en"?"Supplier":"Verskaffer"}<input value={receiptFields.supplier} onChange={e=>setReceiptFields(x=>({...x,supplier:e.target.value}))}/></label>
              <label>{language==="en"?"Receipt date":"Strokiedatum"}<input type="date" value={receiptFields.date} onChange={e=>setReceiptFields(x=>({...x,date:e.target.value}))}/></label>
              <label>{language==="en"?"Subtotal (R)":"Subtotaal (R)"}<input type="number" min="0" step="0.01" value={receiptFields.subtotal} onChange={e=>setReceiptFields(x=>({...x,subtotal:e.target.value}))}/></label>
              {vatRegistered?<label>{language==="en"?"VAT (R)":"BTW (R)"}<input type="number" min="0" step="0.01" value={receiptFields.vat} onChange={e=>setReceiptFields(x=>({...x,vat:e.target.value}))}/></label>:<p className="micro-note form-field-wide">{language==="en"?"This business is not VAT-registered. VAT cannot be claimed.":"Hierdie besigheid is nie BTW-geregistreer nie. BTW kan nie geëis word nie."}</p>}
              <label>{language==="en"?"Receipt total (R)":"Strokietotaal (R)"}<input type="number" min="0.01" step="0.01" value={receiptFields.total} onChange={e=>{const value=e.target.value;setReceiptFields(x=>({...x,total:value}));if(receiptAllocations.length===1)setReceiptAllocations([{...receiptAllocations[0],amount:value}]);}}/></label>
            </div>
            <strong>{language==="en"?"Allocate receipt total":"Verdeel strokietotaal"}</strong>
            {receiptAllocations.map((allocation,index)=><div className="split-line" key={index}>
              <label>{language==="en"?"Expense category":"Uitgawe-kategorie"}<CategoryInput value={allocation.category} options={EXPENSE} en={language==="en"} onChange={value=>setReceiptAllocations(xs=>xs.map((x,i)=>i===index?{...x,category:value}:x))}/></label>
              <label>{language==="en"?"Amount (R)":"Bedrag (R)"}<input type="number" min="0.01" step="0.01" value={allocation.amount} onChange={e=>setReceiptAllocations(xs=>xs.map((x,i)=>i===index?{...x,amount:e.target.value}:x))}/></label>
              {receiptAllocations.length>1&&<button type="button" className="icon-button" onClick={()=>setReceiptAllocations(xs=>xs.filter((_,i)=>i!==index))}><Trash2 size={15}/></button>}
            </div>)}
            <button type="button" className="secondary-button compact" onClick={()=>setReceiptAllocations(xs=>[...xs,{category:"",amount:""}])}><Plus size={14}/> {language==="en"?"Add category":"Voeg kategorie by"}</button>
            <p className={Math.round(receiptAllocations.reduce((s,x)=>s+(Number(x.amount)||0),0)*100)===Math.round((Number(receiptFields.total)||0)*100)?"positive":"negative"}>{language==="en"?"Allocated":"Verdeel"}: {formatCurrency(receiptAllocations.reduce((s,x)=>s+(Number(x.amount)||0),0))} / {formatCurrency(Number(receiptFields.total)||0)}</p>
            {editingReceipt && <div className="form-actions"><button type="button" className="primary-button" disabled={receiptSaveBusy} onClick={saveExistingReceiptDetails}>{receiptSaveBusy?(language==="en"?"Saving…":"Stoor…"):(language==="en"?"Save receipt details":"Stoor strokiebesonderhede")}</button><button type="button" className="secondary-button" onClick={()=>{setEditingReceipt(null);setReceiptFields({supplier:"",date:"",subtotal:"",vat:"",total:"",items:[]});setReceiptAllocations([{category:"Other",amount:""}]);setReceiptOcrText("");}}>{language==="en"?"Cancel":"Kanselleer"}</button></div>}
            {receiptOcrText && <details><summary>{language==="en"?"Show OCR text for checking":"Wys OCR-teks om na te gaan"}</summary><pre style={{whiteSpace:"pre-wrap"}}>{receiptOcrText}</pre></details>}
          </div></div>}
          <div className="form-field-wide split-toggle-row">
            <div><strong>{t("transactions.splitPrompt")}</strong><small>{t("transactions.splitHint")}</small></div>
            <button type="button" className={splitOn ? "secondary-button split-toggle on" : "secondary-button split-toggle"} onClick={toggleSplit}><Split size={16} />{splitOn ? t("transactions.splitOn") : t("transactions.splitOff")}</button>
          </div>
          {splitOn && <div className="form-field-wide split-editor">
            <div className="split-editor-heading"><div><strong>{t("transactions.splitTitle")}</strong><small>{t("transactions.splitBank")}</small></div>
              <button type="button" className="secondary-button compact" onClick={() => setSplits((items) => [...items, { category: "", classification: "business", amount: "" }])}><Plus size={14} /> {t("transactions.addPart")}</button>
            </div>
            {splits.map((part, index) => <div className="split-line" key={index}>
              <label>{t("transactions.category")}<CategoryInput value={part.category} options={form.direction === "in" ? INCOME : EXPENSE} en={language === "en"} onChange={(value) => updatePart(index, "category", value)} /></label>
              <label>{t("transactions.assign")}<select value={part.classification} onChange={(event) => updatePart(index, "classification", event.target.value)}>{classes.map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></label>
              <label>{t("transactions.amount")}<input type="number" min="0.01" step="0.01" value={part.amount} onChange={(event) => updatePart(index, "amount", event.target.value)} /></label>
              <button type="button" className="icon-button split-remove" disabled={splits.length <= 2} onClick={() => setSplits((items) => items.filter((_, i) => i !== index))} aria-label={t("transactions.removePart")}><Trash2 size={15} /></button>
            </div>)}
            <div className="split-total-row"><span>{language === "en" ? "Allocated" : "Verdeel"}: {formatCurrency(splitTotal)}</span><strong className={balanced ? "positive" : "negative"}>{balanced ? t("transactions.balanced") : t("transactions.needsAllocate", { amount: formatCurrency(Number(form.amount || 0) - splitTotal) })}</strong></div>
            <p className="micro-note">{t("transactions.notDuplicated")}</p>
          </div>}
          </div></details>
          <div className="form-actions"><button className="primary-button" disabled={save.isPending || !accountId || (splitOn && !balanced)}>{save.isPending ? t("transactions.saving") : editingTransaction ? (language === "en" ? "Update transaction" : "Werk transaksie by") : t("transactions.save")}</button>{editingTransaction && <button type="button" className="icon-button" disabled={remove.isPending} onClick={() => askRemove(editingTransaction)}>{remove.isPending ? (language === "en" ? "Deleting…" : "Vee uit…") : (language === "en" ? "Delete transaction" : "Vee transaksie uit")}</button>}{editingTransaction && <button type="button" className="secondary-button" onClick={cancelEdit}>{language === "en" ? "Cancel" : "Kanselleer"}</button>}</div>
        </form>
        {remove.error && <p className="error-note">{remove.error.message}</p>}
        {!accounts.isLoading && !accounts.data?.length && <p className="error-note">{t("transactions.firstAccount")}</p>}
        {save.error && <p className="error-note">{save.error.message}</p>}
      </section>}

      {scanning && <section className="panel">
        <div className="panel-heading"><h2>{language==="en"?"Uploaded receipts":"Opgelaaide strokies"}</h2><span className="count-pill">{receiptListQ.data?.data?.length||0}</span></div>
        {receiptListError && <p className="error-note">{receiptListError}</p>}
        {receiptListQ.isLoading ? <p>{language==="en"?"Loading…":"Laai…"}</p> : !(receiptListQ.data?.data||[]).length ? <p className="empty-state">{language==="en"?"No receipts uploaded yet.":"Nog geen strokies opgelaai nie."}</p> : <div className="table-wrap"><table><thead><tr><th>{language==="en"?"File":"Lêer"}</th><th>{language==="en"?"Date":"Datum"}</th><th>{language==="en"?"Action":"Aksie"}</th></tr></thead><tbody>{receiptListQ.data.data.map(receipt=><tr key={receipt.id}><td>{receipt.file_name||(language==="en"?"Receipt":"Strokie")}</td><td>{receipt.date||"—"}</td><td><button type="button" className="secondary-button compact" onClick={()=>openReceiptForEdit(receipt)}><Pencil size={14}/> {language==="en"?"Edit details":"Wysig besonderhede"}</button></td></tr>)}</tbody></table></div>}
      </section>}

      {!scanning && <section className="panel">
        <div className="panel-heading"><h2>{listTitle} · {year}</h2><span className="count-pill">{listed.length}</span></div>
        {query.isLoading ? <p>{en ? "Loading…" : "Laai…"}</p> : query.error ? <p className="error-note">{query.error.message}</p> : !listed.length ? <p className="empty-state">{shown.length ? (en ? "Nothing recorded here yet." : "Nog niks hier aangeteken nie.") : query.data?.length ? (en ? `No transactions for ${year}. Choose another year at the top.` : `Geen transaksies vir ${year} nie. Kies 'n ander jaar bo-aan.`) : t("transactions.empty")}</p> : <ul className="tx-list">{listed.map((item) => {
          const decoded = decodeSplitNote(item.note || "");
          const split = Boolean(decoded.splits?.length);
          const summary = split ? decoded.splits.map((part) => `${categoryName(part.category, en)}: ${formatCurrency(part.amount)}`).join(" · ") : categoryName(item.category, en);
          const business = split || (item.direction === "in" ? kindOf(item) === "business" : (item.expense_type || "business") === "business");
          const kind = business ? "" : item.direction === "in" ? incomeKinds(en).find(([value]) => value === kindOf(item))[1] : classes.find(([value]) => value === item.expense_type)?.[1];
          return <li key={item.id} className="tx-row"><div><strong>{appText(item.description || item.party, en)}</strong><small>{formatDate(item.date)}{kind ? "" : ` · ${summary}`}{item.party && item.party !== item.description ? ` · ${item.party}` : ""}</small>{kind && <em>{kind}</em>}</div><b className={item.direction === "in" ? "jar-in" : "jar-out"}>{item.direction === "in" ? "+" : "−"} {formatCurrency(item.amount)}</b><button type="button" className="secondary-button compact" onClick={() => startEdit(item)} aria-label={`${en ? "Edit" : "Wysig"} ${appText(item.description || "", en)}`}><Pencil size={14} /> {en ? "Edit" : "Wysig"}</button></li>;
        })}</ul>}
      </section>}
    </div>
  );
}
function PageTitle({ title, note }) { return <header className="page-heading"><div><p className="eyebrow">BIZ SNAPSHOT SA V2</p><h1>{title}</h1><p className="muted">{note}</p></div></header>; }
