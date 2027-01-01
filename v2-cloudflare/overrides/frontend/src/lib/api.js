import { serverText } from "@/lib/serverText";
export const AUTH_API_BASE = "https://biz-snapshot-v2-auth.dailypaywithjackie.workers.dev";
export const DATA_API_BASE = "https://biz-snapshot-v2-api.dailypaywithjackie.workers.dev";

const TOKEN_KEY = "bizSnapshotV2.sessionToken";
const DEVICE_KEY = "bizSnapshotV2.deviceId";

export function getSessionToken() {
  return localStorage.getItem(TOKEN_KEY) || "";
}

export function setSessionToken(token) {
  if (token) localStorage.setItem(TOKEN_KEY, token);
  else localStorage.removeItem(TOKEN_KEY);
}

export function getDeviceId() {
  let value = localStorage.getItem(DEVICE_KEY);
  if (!value) {
    value = crypto.randomUUID ? crypto.randomUUID() : `device-${Date.now()}-${Math.random().toString(36).slice(2)}`;
    localStorage.setItem(DEVICE_KEY, value);
  }
  return value;
}

async function request(base, path, { method = "GET", body, token = "", headers = {} } = {}) {
  const requestHeaders = { ...headers };
  if (body !== undefined) requestHeaders["Content-Type"] = "application/json";
  if (token) requestHeaders.Authorization = `Bearer ${token}`;

  let response;
  try {
    response = await fetch(`${base}${path}`, {
      method,
      mode: "cors",
      credentials: "omit",
      headers: requestHeaders,
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  } catch {
    throw new Error(serverText("Could not connect to Biz Snapshot. Check your internet connection and try again."));
  }

  let payload;
  try {
    payload = await response.json();
  } catch {
    throw new Error(serverText(`The server returned an invalid response (${response.status}).`));
  }

  if (!response.ok || payload?.ok === false) {
    const error = new Error(serverText(payload?.error || `Request failed (${response.status}).`));
    error.status = response.status;
    throw error;
  }
  return payload;
}

export function authRequest(path, options = {}) {
  return request(AUTH_API_BASE, path, options);
}

export async function dataRequest(path, options = {}) {
  try {
    return await request(DATA_API_BASE, path, { ...options, token: options.token ?? getSessionToken() });
  } catch (error) {
    if (error?.status === 401) {
      setSessionToken("");
      if (typeof window !== "undefined") {
        window.dispatchEvent(new Event("biz-snapshot:session-expired"));
      }
    }
    throw error;
  }
}

export async function uploadReceipt({businessId,transactionId,file}){
 const form=new FormData();form.append("business_id",businessId);form.append("transaction_id",transactionId);form.append("file",file);
 const response=await fetch(`${DATA_API_BASE}/api/receipts`,{method:"POST",headers:{Authorization:`Bearer ${getSessionToken()}`},body:form,credentials:"omit"});
 const payload=await response.json().catch(()=>({}));
 if(!response.ok||payload?.ok===false) throw new Error(serverText(payload?.error||`Receipt upload failed (${response.status}).`));
 return payload.data;
}
export async function listReceipts({businessId,from,to}){
 const params=new URLSearchParams({business_id:businessId});if(from)params.set("from",from);if(to)params.set("to",to);
 return dataRequest(`/api/receipts?${params.toString()}`);
}
export async function downloadReceipt(receiptId){
 const response=await fetch(`${DATA_API_BASE}/api/receipts/${encodeURIComponent(receiptId)}/download`,{headers:{Authorization:`Bearer ${getSessionToken()}`},credentials:"omit"});
 if(!response.ok) throw new Error(serverText("Receipt download failed."));
 return response.blob();
}

export async function getReceiptDetails(receiptId){
 const result=await dataRequest(`/api/receipts/${encodeURIComponent(receiptId)}/details`);
 return result.data;
}
export async function saveReceiptDetails(receiptId,details){
 const result=await dataRequest(`/api/receipts/${encodeURIComponent(receiptId)}/details`,{method:"PUT",body:details});
 return result.data;
}
