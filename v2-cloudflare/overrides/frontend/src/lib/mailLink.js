// Opens the chosen web mailbox (e.g. her side-hustle Gmail) instead of whatever mail program the computer uses.
export const MAILBOXES = [["gmail", "Gmail"], ["outlook", "Outlook.com / Hotmail"], ["yahoo", "Yahoo"], ["office", "GoDaddy: Outlook / Microsoft 365"], ["godaddy", "GoDaddy: Webmail / Professional Email"], ["device", ""]];
export const guessMailbox = (address) => { const domain = String(address).toLowerCase().split("@")[1] || ""; return /^(gmail|googlemail)\./.test(domain) ? "gmail" : /^(outlook|hotmail|live|msn)\./.test(domain) ? "outlook" : /^(yahoo|ymail)\./.test(domain) ? "yahoo" : ""; };
// Also true when a phone browser is set to "Desktop site", which hides that it is a phone.
export const onPhone = () => /Android|iPhone|iPad|iPod/i.test(navigator.userAgent) || (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1) || (navigator.maxTouchPoints > 0 && Math.min(window.screen.width, window.screen.height) <= 500);
// Browsers inside other apps, and a few others, cannot hand a file to WhatsApp.
export const insideApp = () => /FBAN|FBAV|Instagram|WhatsApp|Line\/|; wv\)|GSA\//i.test(navigator.userAgent);

export function mailLink({ from, mailbox, to, subject, body, phone = onPhone() }) {
  const e = encodeURIComponent;
  // A phone has its own mail app, where the From address is chosen; web mailboxes do not write well there.
  if (!phone && from) {
    if (mailbox === "gmail") return `https://mail.google.com/mail/?authuser=${e(from)}&view=cm&fs=1&to=${e(to)}&su=${e(subject)}&body=${e(body)}`;
    if (mailbox === "outlook") return `https://outlook.live.com/mail/0/deeplink/compose?to=${e(to)}&subject=${e(subject)}&body=${e(body)}`;
    if (mailbox === "office") return `https://outlook.office.com/mail/deeplink/compose?to=${e(to)}&subject=${e(subject)}&body=${e(body)}`;
    // GoDaddy webmail has no link that fills in an email, so the page copies the message and opens the mailbox.
    if (mailbox === "godaddy") return "https://email.godaddy.com/";
    if (mailbox === "yahoo") return `https://compose.mail.yahoo.com/?to=${e(to)}&subject=${e(subject)}&body=${e(body)}`;
  }
  return `mailto:${e(to)}?subject=${e(subject)}&body=${e(body)}`;
}
