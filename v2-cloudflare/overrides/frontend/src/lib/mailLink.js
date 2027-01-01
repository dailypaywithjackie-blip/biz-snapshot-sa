// Opens the chosen web mailbox (e.g. her side-hustle Gmail) instead of whatever mail program the computer uses.
export const MAILBOXES = [["gmail", "Gmail"], ["outlook", "Outlook.com / Hotmail"], ["yahoo", "Yahoo"], ["device", ""]];
export const guessMailbox = (address) => { const domain = String(address).toLowerCase().split("@")[1] || ""; return /^(gmail|googlemail)\./.test(domain) ? "gmail" : /^(outlook|hotmail|live|msn)\./.test(domain) ? "outlook" : /^(yahoo|ymail)\./.test(domain) ? "yahoo" : ""; };
export const onPhone = () => /Android|iPhone|iPad|iPod/i.test(navigator.userAgent) || (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1);

export function mailLink({ from, mailbox, to, subject, body, phone = onPhone() }) {
  const e = encodeURIComponent;
  // A phone has its own mail app, where the From address is chosen; web mailboxes do not write well there.
  if (!phone && from) {
    if (mailbox === "gmail") return `https://mail.google.com/mail/?authuser=${e(from)}&view=cm&fs=1&to=${e(to)}&su=${e(subject)}&body=${e(body)}`;
    if (mailbox === "outlook") return `https://outlook.live.com/mail/0/deeplink/compose?to=${e(to)}&subject=${e(subject)}&body=${e(body)}`;
    if (mailbox === "yahoo") return `https://compose.mail.yahoo.com/?to=${e(to)}&subject=${e(subject)}&body=${e(body)}`;
  }
  return `mailto:${e(to)}?subject=${e(subject)}&body=${e(body)}`;
}
