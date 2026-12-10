import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { downloadReceiptFile, listReceiptFiles } from "@/lib/api";

function fileSize(bytes, language) {
  const value = Number(bytes || 0);
  if (value >= 1024 * 1024) {
    return (value / (1024 * 1024)).toFixed(2) + " MB";
  }
  return (value / 1024).toFixed(2) + " KB";
}

export function V1ImportedReceiptsPanel({ businessId, businessName, language = "af" }) {
  const en = language === "en";
  const isMigrationTest = String(businessName || "").startsWith("[MIGRASIE-TOETS]");
  const [downloadingId, setDownloadingId] = useState("");
  const [downloadError, setDownloadError] = useState("");

  const query = useQuery({
    queryKey: ["v1-imported-receipts", businessId],
    enabled: Boolean(isMigrationTest && businessId),
    queryFn: () => listReceiptFiles({ businessId }),
    retry: false,
    staleTime: 0,
  });

  if (!isMigrationTest) return null;

  const receipts = query.data || [];
  const linked = receipts.filter(receipt => Boolean(receipt.transaction_id));
  const unlinked = receipts.filter(receipt => !receipt.transaction_id);

  async function download(receipt) {
    if (downloadingId) return;
    setDownloadingId(receipt.id);
    setDownloadError("");
    try {
      const blob = await downloadReceiptFile(receipt.id);
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement("a");
      anchor.href = url;
      anchor.download = receipt.file_name || "V1-receipt";
      anchor.style.display = "none";
      document.body.appendChild(anchor);
      anchor.click();
      window.setTimeout(() => {
        anchor.remove();
        URL.revokeObjectURL(url);
      }, 5000);
    } catch (error) {
      setDownloadError(error?.message || (en ? "The receipt could not be downloaded." : "Die kwitansie kon nie afgelaai word nie."));
    } finally {
      setDownloadingId("");
    }
  }

  function receiptRow(receipt, isLinked) {
    return (
      <div className="record-row" key={receipt.id}>
        <div>
          <strong>{receipt.file_name || (en ? "V1 receipt" : "V1-kwitansie")}</strong>
          <small>{receipt.mime_type || "application/octet-stream"} · {fileSize(receipt.size_bytes, language)}</small>
          {isLinked ? (
            <small>
              {receipt.transaction_date || "—"} · {receipt.transaction_description || (en ? "Linked expense" : "Gekoppelde uitgawe")}
              {receipt.transaction_amount != null
                ? " · " + new Intl.NumberFormat(en ? "en-ZA" : "af-ZA", { style: "currency", currency: "ZAR" }).format(Number(receipt.transaction_amount))
                : ""}
            </small>
          ) : (
            <small>{en ? "No V2 expense link — retained separately for review." : "Geen V2-uitgaweskakel nie — apart behou vir hersiening."}</small>
          )}
        </div>
        <div className="row-actions">
          <span className="count-pill">
            {isLinked
              ? (en ? "Linked" : "Gekoppel")
              : (en ? "Unlinked" : "Ongekoppel")}
          </span>
          <button
            type="button"
            className="secondary-button compact"
            disabled={Boolean(downloadingId)}
            onClick={() => download(receipt)}
          >
            {downloadingId === receipt.id
              ? (en ? "Downloading…" : "Laai af…")
              : (en ? "Download" : "Laai af")}
          </button>
        </div>
      </div>
    );
  }

  return (
    <section className="panel">
      <div className="panel-heading">
        <div>
          <p className="eyebrow">{en ? "TEST ENVIRONMENT ONLY · READ ONLY" : "SLEGS TOETSGEWING · LEESALLEEN"}</p>
          <h2>{en ? "Imported V1 receipt files" : "Ingevoerde V1-kwitansies"}</h2>
          <p className="muted">
            {en
              ? "These files are stored privately in the migration test bucket. They are shown separately from transactions; no transaction is created or changed here."
              : "Hierdie lêers word privaat in die migrasie-toetsbucket gestoor. Hulle verskyn apart van transaksies; geen transaksie word hier geskep of verander nie."}
          </p>
        </div>
      </div>

      {query.isLoading ? (
        <p className="loading-card">{en ? "Loading imported receipts…" : "Laai ingevoerde kwitansies…"}</p>
      ) : query.error ? (
        <p className="error-note">
          {en ? "The imported receipt list could not be loaded:" : "Die ingevoerde kwitansielys kon nie gelaai word nie:"} {query.error.message}
        </p>
      ) : (
        <>
          <div className="record-list">
            <div className="record-row">
              <span>{en ? "Files in test storage" : "Lêers in toetsberging"}</span>
              <strong>{receipts.length}</strong>
            </div>
            <div className="record-row">
              <span>{en ? "Linked to V2 expenses" : "Gekoppel aan V2-uitgawes"}</span>
              <strong>{linked.length}</strong>
            </div>
            <div className="record-row">
              <span>{en ? "Unlinked — separate review" : "Ongekoppel — aparte hersiening"}</span>
              <strong>{unlinked.length}</strong>
            </div>
          </div>

          {linked.length > 0 && (
            <>
              <h3>{en ? "Linked receipts" : "Gekoppelde kwitansies"}</h3>
              <div className="record-list">{linked.map(receipt => receiptRow(receipt, true))}</div>
            </>
          )}

          {unlinked.length > 0 && (
            <>
              <h3>{en ? "Unlinked receipts" : "Ongekoppelde kwitansies"}</h3>
              <div className="notice warn">
                <p>{en
                  ? "These files remain safely stored but are not attached to a V2 expense. Review them before any manual linking."
                  : "Hierdie lêers bly veilig gestoor, maar is nie aan ’n V2-uitgawe geheg nie. Hersien hulle voordat enige handmatige koppeling gedoen word."}</p>
                <div className="record-list">{unlinked.map(receipt => receiptRow(receipt, false))}</div>
              </div>
            </>
          )}

          {receipts.length === 0 && (
            <p className="empty-state">{en ? "No receipt files have been imported to this test business yet." : "Geen kwitansies is nog na hierdie toetsbesigheid ingevoer nie."}</p>
          )}
        </>
      )}
      {downloadError && <p className="error-note">{downloadError}</p>}
      <p className="micro-note">
        {en
          ? "The list is read-only. Receipt contents are downloaded through the authenticated private test Worker."
          : "Die lys is leesalleen. Kwitansielêers word via die geverifieerde private toets-Worker afgelaai."}
      </p>
    </section>
  );
}
