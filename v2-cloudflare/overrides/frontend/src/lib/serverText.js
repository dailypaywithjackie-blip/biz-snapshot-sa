// The server answers in English. These are the same messages in Afrikaans.
const AF = {
  "All device slots are in use, or this purchase is inactive. Contact Biz Snapshot support.": "Al jou toestelplekke is in gebruik, of hierdie aankoop is nie aktief nie. Kontak Biz Snapshot vir hulp.",
  "All device slots are in use. Remove an old device before signing in here.": "Al jou toestelplekke is in gebruik. Verwyder eers 'n ou toestel voordat jy hier aanmeld.",
  "An unexpected server error occurred.": "Iets het aan ons kant verkeerd geloop. Probeer asseblief weer.",
  "Unexpected data service error": "Iets het aan ons kant verkeerd geloop. Probeer asseblief weer.",
  "Choose a device to remove.": "Kies 'n toestel om te verwyder.",
  "Device management is not configured yet.": "Toestelbestuur is nog nie opgestel nie.",
  "Enter a valid email address.": "Tik 'n geldige e-posadres in.",
  "Enter your email, six-digit code and valid device information.": "Tik jou e-posadres en die ses-syfer kode in.",
  "Invalid request": "Die versoek is ongeldig.", "Invalid request.": "Die versoek is ongeldig.", "Invalid request body": "Die versoek is ongeldig.",
  "Login service is not configured yet.": "Die aanmelddiens is nog nie opgestel nie.",
  "Method not allowed": "Hierdie aksie word nie toegelaat nie.", "Not found": "Nie gevind nie.",
  "No active Biz Snapshot V2 purchase was found for this email.": "Geen aktiewe Biz Snapshot V2-aankoop is vir hierdie e-posadres gevind nie.",
  "No active Biz Snapshot V2 purchase was found.": "Geen aktiewe Biz Snapshot V2-aankoop is gevind nie.",
  "Session expired. Please sign in again.": "Jou sessie het verval. Meld asseblief weer aan.",
  "That code has already been used. Request a new code.": "Daardie kode is reeds gebruik. Vra 'n nuwe kode aan.",
  "That code has expired or was already used. Request a new code.": "Daardie kode het verval of is reeds gebruik. Vra 'n nuwe kode aan.",
  "That device is no longer active. Refresh the list.": "Daardie toestel is nie meer aktief nie. Herlaai die lys.",
  "The code is incorrect. Please try again.": "Die kode is verkeerd. Probeer asseblief weer.",
  "This account is inactive. Please contact Biz Snapshot support.": "Hierdie rekening is nie aktief nie. Kontak Biz Snapshot vir hulp.",
  "Too many codes requested. Please try again in 15 minutes.": "Jy het te veel kodes aangevra. Probeer oor 15 minute weer.",
  "Too many incorrect attempts. Request a new code.": "Te veel verkeerde pogings. Vra 'n nuwe kode aan.",
  "We could not register this device. Please try again.": "Ons kon nie hierdie toestel registreer nie. Probeer asseblief weer.",
  "We could not send the email. Please try again later.": "Ons kon nie die e-pos stuur nie. Probeer asseblief later weer.",
  "You cannot remove the device you are currently using. Sign in on another device to remove this one.": "Jy kan nie die toestel verwyder wat jy nou gebruik nie. Meld op 'n ander toestel aan om hierdie een te verwyder.",
  "Business not found.": "Besigheid nie gevind nie.", "Business not found": "Besigheid nie gevind nie.", "Record not found": "Hierdie rekord is nie gevind nie.", "Related record not found": "'n Rekord wat hierby hoort, is nie gevind nie.",
  "Choose a receipt file.": "Kies 'n strokie.", "Only JPG, PNG, WEBP or PDF receipts are allowed.": "Net JPG-, PNG-, WEBP- of PDF-strokies word aanvaar.",
  "Receipt allocations must add up exactly to the receipt total.": "Die verdeelde bedrae moet presies gelyk wees aan die strokietotaal.",
  "Receipt file is missing from storage.": "Die strokie se lêer is weg uit die stoorplek.", "Receipt must be 10 MB or smaller.": "Die strokie mag nie groter as 10 MB wees nie.",
  "Receipt not found.": "Strokie nie gevind nie.", "Receipt total must be greater than zero.": "Die strokietotaal moet groter as nul wees.",
  "Secure receipt storage is not configured yet.": "Die stoorplek vir strokies is nog nie opgestel nie.", "Transaction not found.": "Transaksie nie gevind nie.",
  "Could not connect to Biz Snapshot. Check your internet connection and try again.": "Kon nie aan Biz Snapshot koppel nie. Kyk of jou internet werk en probeer weer.",
  "Receipt download failed.": "Kon nie die strokie aflaai nie.",
};
export const chosenLanguage = () => { try { return localStorage.getItem("bizSnapshotV2.language") === "en" ? "en" : "af"; } catch { return "af"; } };
export function serverText(message) {
  if (chosenLanguage() === "en") return message;
  const code = String(message).match(/^(?:The server returned an invalid response|Request failed|Receipt upload failed) \((\d+)\)\.$/);
  return AF[message] || (code ? `Dit het nie gewerk nie (fout ${code[1]}). Probeer asseblief weer.` : message);
}
