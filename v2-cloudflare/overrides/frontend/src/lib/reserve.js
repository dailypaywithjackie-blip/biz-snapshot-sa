// Savings-pot maths shared by the SARS reserve and Tithe / Giving.
// "transfer"   = money moved from the business into the savings account (pot goes up)
// "payment"    = paid to SARS / given (comes out of the pot first; any extra came straight from the business)
// "withdrawal" = taken out of the pot for something else (still has to be put back)
// The database only knows transfer and payment, so a withdrawal is a payment with a marked note.
const WITHDRAWAL = "BIZSNAP_WITHDRAWAL_V1:";
const cents = (value) => Math.round((Number(value) || 0) * 100);

export function readEntry(row) {
  const note = String(row.note || "");
  if (note.startsWith(WITHDRAWAL)) return { ...row, kind: "withdrawal", note: note.slice(WITHDRAWAL.length) };
  return { ...row, kind: row.entry_type === "transfer" ? "transfer" : "payment", note };
}
export function writeEntry({ kind, note }) {
  const clean = String(note || "").trim();
  return kind === "withdrawal" ? { entry_type: "payment", note: WITHDRAWAL + clean } : { entry_type: kind, note: clean };
}

const ORDER = { transfer: 0, payment: 1, withdrawal: 2 };
// counts(date) says whether an entry belongs to the period shown. The pot balance always covers all time.
export function potTotals(rows, target, counts = () => true) {
  let balance = 0, covered = 0, moved = 0, paid = 0, withdrawn = 0;
  const sorted = rows.map(readEntry).sort((a, b) => String(a.date).localeCompare(String(b.date)) || ORDER[a.kind] - ORDER[b.kind]);
  const entries = sorted.map((item) => {
    const value = cents(item.amount);
    const now = counts(item.date);
    if (item.kind === "transfer") { balance += value; if (now) { covered += value; moved += value; } }
    else if (item.kind === "payment") {
      const fromPot = Math.min(balance, value);
      balance -= fromPot;
      if (now) { covered += value - fromPot; paid += value; }
    } else { const out = Math.min(balance, value); balance -= out; if (now) { covered -= out; withdrawn += out; } }
    return { ...item, balanceAfter: balance / 100 };
  });
  const gap = cents(target) - covered;
  return { entries: entries.reverse(), balance: balance / 100, moved: moved / 100, paid: paid / 100, withdrawn: withdrawn / 100, stillToMove: Math.max(0, gap) / 100, ahead: Math.max(0, -gap) / 100 };
}
