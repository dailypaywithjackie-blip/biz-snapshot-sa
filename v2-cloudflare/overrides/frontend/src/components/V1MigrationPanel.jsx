import { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { base44 } from "@/api/base44Client";
import { buildV2MigrationPlan, validateV1Backup } from "../../../migration-poc/v1ToV2Converter.mjs";
import { importV1PlanToV2 } from "../../../migration-poc/v1ToV2Importer.mjs";
import { uploadReceiptFile } from "@/lib/api";

function dataUrlToBlob(value, fallbackType) {
  const match = /^data:([^;,]+)?;base64,([\s\S]*)$/.exec(String(value || ""));
  if (!match) throw new Error("The receipt backup data is not a valid base64 data URL.");
  const binary = atob(match[2]);
  const bytes = new Uint8Array(binary.length);
  for (let index = 0; index < binary.length; index += 1) bytes[index] = binary.charCodeAt(index);
  return new Blob([bytes], { type: match[1] || fallbackType || "application/octet-stream" });
}

function money(value, language) {
  return new Intl.NumberFormat(language === "en" ? "en-ZA" : "af-ZA", {
    style: "currency",
    currency: "ZAR",
    minimumFractionDigits: 2,
  }).format(Number(value || 0));
}

export function V1MigrationPanel({ language = "af" }) {
  const en = language === "en";
  const queryClient = useQueryClient();
  const [plan, setPlan] = useState(null);
  const [fileName, setFileName] = useState("");
  const [error, setError] = useState("");
  const [validationWarnings, setValidationWarnings] = useState([]);
  const [confirmed, setConfirmed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState(null);
  const [result, setResult] = useState(null);
  const [receiptBusy, setReceiptBusy] = useState(false);
  const [receiptUploadResults, setReceiptUploadResults] = useState([]);

  async function chooseBackup(event) {
    const file = event.target.files?.[0];
    setPlan(null);
    setResult(null);
    setReceiptUploadResults([]);
    setError("");
    setProgress(null);
    setConfirmed(false);
    setFileName(file?.name || "");
    if (!file) return;

    try {
      const data = JSON.parse(await file.text());
      const validation = validateV1Backup(data);
      setValidationWarnings(validation.warnings || []);
      if (!validation.valid) {
        setError(validation.errors.join(" "));
        return;
      }
      // The owner namespace comes only from the active V2 session, never from the uploaded JSON.
      const currentUser = await base44.auth.me();
      if (!currentUser?.id) throw new Error(en ? "Sign in to your V2 account before importing." : "Meld aan by jou V2-rekening voordat jy invoer.");
      const nextPlan = buildV2MigrationPlan(data, { ownerId: currentUser.id });
      setPlan(nextPlan);
    } catch (cause) {
      setError(cause?.validation?.errors?.join(" ") || cause?.message || (en ? "The backup could not be read." : "Die rugsteun kon nie gelees word nie."));
    }
  }

  async function runImport() {
    if (!plan || !confirmed || busy) return;
    setBusy(true);
    setError("");
    setResult(null);
    setReceiptUploadResults([]);
    try {
      const imported = await importV1PlanToV2(plan, base44.entities, {
        onProgress: value => setProgress(value),
      });
      setResult(imported);
    } catch (cause) {
      setError(cause?.message || (en ? "The test migration failed." : "Die toetsmigrasie het misluk."));
    } finally {
      setBusy(false);
    }
  }

  async function uploadV1Receipts() {
    if (!plan || !result?.completed || receiptBusy) return;
    const files = (plan.receiptUploads || []).filter(item => item.hasFileData && item.blobData);
    if (!files.length) {
      setError(en ? "No receipt file data was found in this backup." : "Geen kwitansielêerdata is in hierdie rugsteun gevind nie.");
      return;
    }

    setReceiptBusy(true);
    setReceiptUploadResults([]);
    const uploaded = [];
    for (let index = 0; index < files.length; index += 1) {
      const receipt = files[index];
      try {
        const blob = dataUrlToBlob(receipt.blobData, receipt.type);
        const saved = await uploadReceiptFile({
          businessId: plan.business.id,
          transactionId: receipt.transaction_id,
          receiptId: receipt.id,
          file: blob,
          filename: receipt.name,
        });
        uploaded.push({
          id: receipt.id,
          name: receipt.name,
          ok: true,
          alreadyUploaded: Boolean(saved.alreadyUploaded),
          transactionId: saved.transaction_id || null,
        });
      } catch (cause) {
        uploaded.push({
          id: receipt.id,
          name: receipt.name,
          ok: false,
          reason: cause?.message || (en ? "Upload failed." : "Oplaai het misluk."),
        });
      }
      setReceiptUploadResults([...uploaded]);
    }
    setReceiptBusy(false);
    await queryClient.invalidateQueries({ queryKey: ["v1-imported-receipts", plan.business.id] });
  }

  const successfulReceiptIds = new Set(receiptUploadResults.filter(item => item.ok).map(item => item.id));
  const pendingReceiptCount = plan?.receiptsPending
    ? plan.receiptsPending.filter(item => !successfulReceiptIds.has(item.id)).length
    : (result?.receiptsPending?.length || 0);

  return (
    <section className="panel">
      <div className="panel-heading">
        <div>
          <p className="eyebrow">{en ? "TEST ENVIRONMENT ONLY" : "SLEGS TOETSGEWING"}</p>
          <h2>{en ? "Import your V1 backup into your V2 account" : "Voer jou V1-rugsteun in jou V2-rekening in"}</h2>
          <p className="muted">{en ? "First preview the file. Nothing is sent to V2 until you confirm the test import." : "Kyk eers na die voorskou. Niks word na V2 gestuur voordat jy die toetsinvoer bevestig nie."}</p>
        </div>
      </div>

      <div className="form-grid">
        <label className="form-field-wide">
          {en ? "Choose your V1 JSON backup" : "Kies jou V1 JSON-rugsteun"}
          <input type="file" accept=".json,application/json" onChange={chooseBackup} disabled={busy || receiptBusy} />
        </label>
      </div>
      {fileName && <p className="micro-note">{en ? "Selected file:" : "Gekose lêer:"} {fileName}</p>}
      {error && <p className="error-note" role="alert">{error}</p>}

      {plan && (
        <>
          <div className="notice">
            <strong>{en ? "Preview ready — no V2 data has been changed yet." : "Voorskou gereed — geen V2-data is nog verander nie."}</strong>
          </div>
          <div className="record-list">
            <div className="record-row"><span>{en ? "Business" : "Besigheid"}</span><strong>{plan.business.name}</strong></div>
            <div className="record-row"><span>{en ? "Transactions" : "Transaksies"}</span><strong>{plan.summary.transactionCount}</strong></div>
            <div className="record-row"><span>{en ? "Month checks" : "Maandkontroles"}</span><strong>{plan.summary.monthCheckCount}</strong></div>
            <div className="record-row"><span>{en ? "Receipt files (not uploaded yet)" : "Strokies (nog nie opgelaai nie)"}</span><strong>{plan.summary.receiptCount}</strong></div>
          </div>
          <div className="record-list">
            <div className="record-row"><span>{en ? "Income received after fees" : "Inkomste ontvang ná fooie"}</span><strong>{money(plan.summary.incomeReceived, language)}</strong></div>
            <div className="record-row"><span>{en ? "Outstanding income" : "Uitstaande inkomste"}</span><strong>{money(plan.summary.outstandingIncome, language)}</strong></div>
            <div className="record-row"><span>{en ? "Business expenses" : "Besigheidsuitgawes"}</span><strong>{money(plan.summary.businessExpenses, language)}</strong></div>
            <div className="record-row"><span>{en ? "Personal expenses" : "Persoonlike uitgawes"}</span><strong>{money(plan.summary.personalExpenses, language)}</strong></div>
            <div className="record-row"><span>{en ? "Profit" : "Wins"}</span><strong>{money(plan.summary.profit, language)}</strong></div>
          </div>
          {validationWarnings.length > 0 && (
            <div className="notice warn">
              <strong>{en ? "Important before testing" : "Belangrik voor die toets"}</strong>
              <ul>{validationWarnings.map((warning, index) => <li key={index}>{warning}</li>)}</ul>
            </div>
          )}
          <label className="checkbox-row">
            <input type="checkbox" checked={confirmed} onChange={event => setConfirmed(event.target.checked)} disabled={busy || receiptBusy || Boolean(result?.completed)} />
            <span>{en
              ? "I understand this creates a separate business in my V2 account. It will not replace my existing business or change V1."
              : "Ek verstaan dit skep ’n aparte besigheid in my V2-rekening. Dit vervang nie my bestaande besigheid of verander V1 nie."}</span>
          </label>
          <div className="form-actions">
            <button className="primary-button" type="button" onClick={runImport} disabled={!confirmed || busy || receiptBusy || Boolean(result?.completed)}>
              {busy ? (en ? "Importing and checking…" : "Voer in en kontroleer…") : result && !result.completed ? (en ? "Retry unfinished records" : "Hervat onvoltooide rekords") : (en ? "Run V2 test import" : "Begin V2-toetsinvoer")}
            </button>
          </div>
        </>
      )}

      {busy && progress && (
        <div className="notice">
          <strong>{progress.message}</strong>
          {progress.phase === "transactions" && <p>{progress.done} / {progress.total}</p>}
        </div>
      )}
      {result && (
        <div className={result.completed ? "notice" : "notice warn"}>
          <strong>{result.completed
            ? (en ? "V2 test import verified. Zero-value rows were not imported." : "V2-toetsinvoer is geverifieer. R0,00-rye is nie ingevoer nie.")
            : (en ? "The import is partially complete. Existing records are safe; retry will skip them." : "Die invoer is gedeeltelik voltooi. Bestaande rekords is veilig; ’n herhaling sal hulle oorslaan.")}</strong>
          <p>{en ? "Imported business:" : "Ingevoerde besigheid:"} <strong>{result.business?.name || "V1-import"}</strong></p>
          <p>{en ? "Transactions imported into V2:" : "Transaksies na V2 ingevoer:"} {result.verification.transactionCount} / {result.sourceTransactionCount}</p>
          <p>{en ? "Added this attempt:" : "Hierdie poging bygevoeg:"} {result.transactionCreated}</p>
          <p>{en ? "Already present and skipped:" : "Reeds teenwoordig en oorgeslaan:"} {result.transactionSkipped}</p>
          <p>{en ? "Income received:" : "Inkomste ontvang:"} {money(result.totals.incomeReceived, language)}</p>
          <p>{en ? "Business expenses:" : "Besigheidsuitgawes:"} {money(result.totals.businessExpenses, language)}</p>
          <p>{en ? "Personal expenses:" : "Persoonlike uitgawes:"} {money(result.totals.personalExpenses, language)}</p>
          <p>{en ? "Settings saved:" : "Instellings gestoor:"} {result.verification.settingsCount} / {result.verification.expectedSettings}</p>
          <p>{en ? "Receipt files still pending R2 upload:" : "Strokies wat nog vir R2-oplaai wag:"} {pendingReceiptCount}</p>
          {result.completed && (plan.receiptUploads || []).length > 0 && (
            <div className="notice">
              <strong>{en ? "Receipt files are ready for the separate test storage." : "Die kwitansies is gereed vir die aparte toetsberging."}</strong>
              <p>{en
                ? (plan.receiptUploads.filter(item => item.hasFileData).length + " file(s) in the backup contain receipt data.")
                : (plan.receiptUploads.filter(item => item.hasFileData).length + " lêer(s) in die rugsteun bevat kwitansiedata.")}</p>
              <button className="primary-button" type="button" onClick={uploadV1Receipts} disabled={receiptBusy || !plan.receiptUploads.some(item => item.hasFileData)}>
                {receiptBusy
                  ? (en ? "Uploading receipts…" : "Laai kwitansies op…")
                  : (en ? "Upload V1 receipts to test storage" : "Laai V1-kwitansies na toetsberging op")}
              </button>
              {receiptUploadResults.length > 0 && (
                <ul>
                  {receiptUploadResults.map(item => (
                    <li key={item.id}>
                      {item.ok
                        ? (en ? "Uploaded: " : "Opgelaai: ") + item.name + (item.alreadyUploaded ? (en ? " (already present)" : " (reeds daar)") : "")
                        : (en ? "Not uploaded: " : "Nie opgelaai nie: ") + item.name + " — " + item.reason}
                    </li>
                  ))}
                </ul>
              )}
            </div>
          )}
          {result.excludedZeroAmountTransactions?.length > 0 && (
            <div className="notice warn">
              <strong>{en ? "Zero-value V1 rows were kept out of the V2 ledger." : "V1-rye met R0,00 is nie na die V2-grootboek gestuur nie."}</strong>
              <p>{en
                ? "The live V2 database requires a transaction amount greater than R0.00. These source rows remain in your original V1 backup and were not changed to an invented amount."
                : "Die V2-databasis vereis 'n transaksiebedrag groter as R0,00. Hierdie bronrye bly in jou oorspronklike V1-rugsteun en is nie na 'n opgemaakte bedrag verander nie."}</p>
              <ul>
                {result.excludedZeroAmountTransactions.map(item => (
                  <li key={item.id || item.rowNumber}>
                    {en ? "V1 row" : "V1-ry"} {item.rowNumber}: {item.date || "—"} · {item.description} · {money(item.amount, language)}
                  </li>
                ))}
              </ul>
            </div>
          )}
          {result.failedTransactions?.length > 0 && (
            <div>
              <strong>{en ? "Transactions needing attention:" : "Transaksies wat aandag nodig het:"}</strong>
              <ul>
                {result.failedTransactions.slice(0, 10).map((item) => (
                  <li key={item.id || item.rowNumber}>
                    {en ? "V1 row" : "V1-ry"} {item.rowNumber}: {item.date || "—"} · {item.description} · {money(item.amount, language)}
                    <br />{en ? "Type / class / status:" : "Tipe / klas / status:"} {item.direction} / {item.classification} / {item.status}
                    <br />{en ? "API response:" : "API-antwoord:"} {item.reason}
                  </li>
                ))}
              </ul>
              {result.failedTransactions.length > 10 && <p>{en ? "More failed rows are available after retry." : "Nog foutiewe rekords kan ná hervatting gewys word."}</p>}
            </div>
          )}
          {result.failedSettings?.length > 0 && (
            <div>
              <strong>{en ? "Settings needing attention:" : "Instellings wat aandag nodig het:"}</strong>
              <ul>{result.failedSettings.map(item => <li key={item.settingKey}>{item.settingKey}: {item.reason}</li>)}</ul>
            </div>
          )}
          {result.verificationErrors?.length > 0 && (
            <ul>{result.verificationErrors.map((item, index) => <li key={index}>{item}</li>)}</ul>
          )}
        </div>
      )}
      <p className="micro-note">
        {en
          ? "This tool sends only the business, account, transaction and settings data to V2 after your confirmation. Receipt files are uploaded only after you click the separate test-storage button. Keep the original V1 backup and do not delete V1 data."
          : "Hierdie hulpmiddel stuur slegs die besigheid-, rekening-, transaksie- en instellingsdata na V2 nadat jy bevestig het. Die strokie-lêers word eers opgelaai wanneer jy die aparte toetsbergingsknoppie druk. Hou die oorspronklike V1-rugsteun en moenie V1-data uitvee nie."}
      </p>
    </section>
  );
}
