// SARS tables and income-tax planning maths for individuals / sole proprietors.
// YEARLY UPDATE: after the Budget, add the new tax year to TAX_TABLES and the new
// filing-season date to ITR12_DEADLINES. Never change an older year's figures.
// Tax year N runs from 1 March N-1 to the last day of February N.
// Last checked against sars.gov.za on 1 January 2027: brackets, rebates, thresholds, medical credits, retirement cap, dates.
// Sources: sars.gov.za (rates of tax for individuals; tax season) and the Budget 2026 tax guide.

export const TAX_TABLES = {
  2026: {
    brackets: [[0, 0, 0.18], [237100, 42678, 0.26], [370500, 77362, 0.31], [512800, 121475, 0.36], [673000, 179147, 0.39], [857900, 251258, 0.41], [1817000, 644489, 0.45]],
    rebates: { primary: 17235, secondary: 9444, tertiary: 3145 },
    thresholds: { under65: 95750, age65: 148217, age75: 165689 },
    medical: { firstTwo: 364, additional: 246 },
    retirement: { rate: 0.275, cap: 350000 },
    penaltyLine: 1000000,
  },
  2027: {
    brackets: [[0, 0, 0.18], [245100, 44118, 0.26], [383100, 79998, 0.31], [530200, 125599, 0.36], [695800, 185215, 0.39], [887000, 259783, 0.41], [1878600, 666339, 0.45]],
    rebates: { primary: 17820, secondary: 9765, tertiary: 3249 },
    thresholds: { under65: 99000, age65: 153250, age75: 171300 },
    medical: { firstTwo: 376, additional: 254 },
    retirement: { rate: 0.275, cap: 430000 },
    penaltyLine: 1800000, // Budget 2026 raises R1m to R1.8m. Until it is law, the stricter 90% is shown in between.
  },
};

// Annual return (ITR12) closing date for provisional taxpayers, by tax year. Published by SARS each year.
export const ITR12_DEADLINES = { 2026: "2027-01-22" };

const DAY = 86400000;
const pad = (value) => String(value).padStart(2, "0");
const iso = (date) => `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
const utc = (value) => { const [y, m, d] = value.split("-").map(Number); return Date.UTC(y, m - 1, d); };
const amount = (value) => Math.max(0, Number(value) || 0);

export const todayIso = () => iso(new Date());
export const daysBetween = (from, to) => Math.round((utc(to) - utc(from)) / DAY);

export function taxYearOf(dateIso) {
  const [year, month] = dateIso.split("-").map(Number);
  return month >= 3 ? year + 1 : year;
}
export function taxYearRange(year) {
  return { from: `${year - 1}-03-01`, to: iso(new Date(year, 2, 0)) };
}
export function inTaxYear(dateIso, year) {
  const { from, to } = taxYearRange(year);
  const day = String(dateIso || "").slice(0, 10);
  return day >= from && day <= to;
}
export function selectableTaxYears(today) {
  const years = new Set(Object.keys(TAX_TABLES).map(Number));
  years.add(taxYearOf(today));
  return [...years].filter((year) => year <= taxYearOf(today)).sort((a, b) => b - a);
}

// No public holiday falls on these month-ends, so moving back past a weekend is enough.
function weekdayOnOrBefore(date) {
  while (date.getDay() === 0 || date.getDay() === 6) date.setDate(date.getDate() - 1);
  return iso(date);
}
export function provisionalDates(year) {
  return {
    first: weekdayOnOrBefore(new Date(year - 1, 7, 31)),
    second: weekdayOnOrBefore(new Date(year, 2, 0)),
    third: weekdayOnOrBefore(new Date(year, 8, 30)),
  };
}

export function deadlines(today) {
  const current = taxYearOf(today);
  const list = [];
  for (const year of [current - 1, current, current + 1]) {
    const dates = provisionalDates(year);
    if (ITR12_DEADLINES[year]) list.push({ id: `itr12-${year}`, type: "itr12", year, date: ITR12_DEADLINES[year], lead: 45, grace: 14 });
    list.push({ id: `irp6-1-${year}`, type: "first", year, date: dates.first, lead: 30, grace: 14 });
    list.push({ id: `irp6-2-${year}`, type: "second", year, date: dates.second, lead: 30, grace: 14 });
    list.push({ id: `irp6-3-${year}`, type: "third", year, date: dates.third, lead: 21, grace: 0 });
  }
  return list.map((item) => ({ ...item, daysLeft: daysBetween(today, item.date) })).sort((a, b) => a.date.localeCompare(b.date));
}

export function grossTax(income, table) {
  const value = amount(income);
  const [from, base, rate] = [...table.brackets].reverse().find(([start]) => value > start) || table.brackets[0];
  return base + (value - from) * rate;
}

export function projectProfit({ profit, firstDate, today, year }) {
  const { from, to } = taxYearRange(year);
  if (today > to || !firstDate) return { value: profit, projected: false };
  const start = firstDate > from ? firstDate : from;
  const active = daysBetween(start, today) + 1;
  const left = daysBetween(today, to);
  if (active < 30 || left <= 0 || profit <= 0) return { value: profit, projected: false };
  return { value: profit + (profit / active) * left, projected: true };
}

export function calculateTax({ year, age, salary, other, paye, retirement, medicalPeople, medicalMonths, firstPaid, secondPaid, profit }) {
  const table = TAX_TABLES[year];
  if (!table) return null;
  const incomeBefore = amount(salary) + amount(profit) + amount(other);
  const retirementDeduction = Math.min(amount(retirement), incomeBefore * table.retirement.rate, table.retirement.cap);
  const taxableIncome = incomeBefore - retirementDeduction;
  const taxBefore = grossTax(taxableIncome, table);
  const rebate = table.rebates.primary + (age !== "under65" ? table.rebates.secondary : 0) + (age === "age75" ? table.rebates.tertiary : 0);
  const people = Math.floor(amount(medicalPeople));
  const months = Math.min(12, Math.floor(amount(medicalMonths)));
  const medicalCredit = (Math.min(people, 2) * table.medical.firstTwo + Math.max(0, people - 2) * table.medical.additional) * months;
  const tax = Math.max(0, taxBefore - rebate - medicalCredit);
  const payePaid = amount(paye);
  const first = Math.max(0, (tax - payePaid) / 2);
  const second = Math.max(0, tax - payePaid - amount(firstPaid));
  return {
    incomeBefore, retirementDeduction, taxableIncome, taxBefore, rebate, medicalCredit, tax, payePaid, first, second,
    balance: tax - payePaid - amount(firstPaid) - amount(secondPaid),
    safeShare: taxableIncome > table.penaltyLine ? 0.8 : 0.9,
  };
}
