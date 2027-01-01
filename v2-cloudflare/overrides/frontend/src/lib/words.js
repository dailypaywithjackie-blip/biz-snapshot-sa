// Words the app itself saves with a record (categories, descriptions, first account name).
// Records may have been saved in either language, so they are translated when shown. What a person typed stays as typed.
const CATEGORIES = {
  Sales: ["Verkope", "Verkoop", "Faktuur-betaling"], Services: ["Dienste", "Diens"], "Digital Products": ["Digitale produkte"], Other: ["Ander"],
  "Stock & Materials": ["Voorraad en materiaal"], Rent: ["Huur"], "Electricity & Water": ["Krag en water"], "Phone & Internet": ["Foon en internet"],
  Marketing: ["Bemarking"], "Bank Fees": ["Bankfooie"], Transport: ["Vervoer"], Equipment: ["Toerusting"], Subscriptions: ["Intekeninge"],
  "Supplier payment": ["Verskafferfakture", "Supplier invoices"], "Split transaction": ["Verdeelde transaksie"], Salary: ["Salaris"],
  "Personal / transfer": ["Persoonlik of oorplasing", "Personal or transfer"],
};
const EN_SHOWN = { "Supplier payment": "Supplier invoices", "Personal / transfer": "Personal or transfer" };
const key = (value) => String(value ?? "").trim().toLowerCase();
const CANON = new Map(Object.entries(CATEGORIES).flatMap(([name, others]) => [name, ...others].map((word) => [key(word), name])));

// One name per category inside the app, so "Dienste" and "Services" are added together.
export const canonicalCategory = (value) => CANON.get(key(value)) || value;
export function categoryName(value, en) {
  const name = canonicalCategory(value);
  return !CATEGORIES[name] ? value : en ? EN_SHOWN[name] || name : CATEGORIES[name][0];
}

const PAIRS = [
  ["Hoofrekening", "Main account"], ["Strokie-uitgawe", "Receipt expense"], ["Verskaffer", "Supplier"],
  // Price calculator examples
  ["Huur of stoel-huur", "Rent or chair rental"], ["Krag en water", "Electricity and water"], ["Foon en data", "Phone and data"], ["Versekering", "Insurance"], ["Bemarking", "Marketing"], ["Gereedskap vervang", "Replacing tools"],
  ["Huur", "Rent"], ["Krag en water", "Electricity & Water"], ["Foon en internet", "Phone & Internet"], ["Bankfooie", "Bank Fees"], ["Intekeninge", "Subscriptions"],
  ["Gel-stel", "Gel set"], ["Primer en top coat", "Primer and top coat"], ["Tips of vorms", "Tips or forms"], ["Vyle en handskoene", "Files and gloves"],
  ["Klassieke stel", "Classic set"], ["Wimpers", "Lashes"], ["Lash-lym", "Lash glue"], ["Eye pads en tape", "Eye pads and tape"], ["Borseltjies", "Brushes"],
  ["Geborduurde hemp", "Embroidered shirt"], ["Materiaal of kledingstuk", "Fabric or garment"], ["Garing", "Thread"], ["Borduur-rugsteun", "Embroidery backing"], ["Ritse en knope", "Zips and buttons"], ["Ontwerp van die patroon", "Design of the pattern"],
  ["Kleur en sny", "Colour and cut"], ["Kleur", "Colour"], ["Sjampoe en behandeling", "Shampoo and treatment"], ["Diens", "Service"], ["Olie", "Oil"], ["Onderdele", "Parts"], ["Skoonmaakmiddels", "Cleaning products"],
  ["Kragprop insit", "Install a plug point"], ["Kabel", "Cable"], ["Prop of skakelaar", "Plug or switch"], ["Klein onderdele", "Small parts"],
];
const STARTS = [
  ["Betaling van verskafferfaktuur ", "Payment of supplier invoice "], ["Betaling vir faktuur ", "Payment for invoice "], ["Faktuur-betaling ", "Invoice payment "],
  ["Aankoop by ", "Purchase from "], ["Bankstaat invoer · ", "Bank statement import · "],
];
const words = (en) => { const map = new Map(); for (const pair of PAIRS) { const from = key(pair[en ? 0 : 1]); if (!map.has(from)) map.set(from, pair[en ? 1 : 0]); } return map; };
const TO_EN = words(true), TO_AF = words(false);

// Text the app wrote itself, shown in the chosen language. Anything else is returned untouched.
export function appText(value, en) {
  const text = String(value ?? "");
  const whole = (en ? TO_EN : TO_AF).get(key(text));
  if (whole) return whole;
  for (const [af, english] of STARTS) { const from = en ? af : english; if (text.startsWith(from)) return (en ? english : af) + text.slice(from.length); }
  return value;
}

const TYPES = { bank: ["Bankrekening", "Bank account"], savings: ["Spaarrekening", "Savings account"], cash: ["Kontant", "Cash"], investment: ["Beleggingsrekening", "Investment account"], paypal: ["PayPal", "PayPal"], credit: ["Kredietrekening", "Credit account"], other: ["Ander", "Other"] };
export const accountType = (type, en) => (TYPES[type] || [type || "Rekening", type || "Account"])[en ? 1 : 0];

// SARS lets an item under R7 000 be deducted in full; dearer equipment is normally spread over several years (Interpretation Note 47).
export const BIG_ITEM = 7000;

// The standard choices, in the name the app stores.
export const INCOME = ["Sales", "Services", "Digital Products", "Other"];
export const EXPENSE = ["Stock & Materials", "Rent", "Electricity & Water", "Phone & Internet", "Marketing", "Bank Fees", "Transport", "Equipment", "Subscriptions", "Other"];
