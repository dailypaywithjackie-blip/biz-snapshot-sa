import { authRequest, dataRequest, getDeviceId, getSessionToken, setSessionToken } from "@/lib/api";

function createEntityFacade(entityName) {
  const path = `/api/${encodeURIComponent(entityName)}`;
  return {
    async list(sort) {
      const suffix = sort ? `?sort=${encodeURIComponent(sort)}` : "";
      const result = await dataRequest(`${path}${suffix}`);
      return result.data || [];
    },
    async filter(filters = {}, sort) {
      const params = new URLSearchParams({ filter: JSON.stringify(filters) });
      if (sort) params.set("sort", sort);
      const result = await dataRequest(path + "?" + params.toString());
      return result.data || [];
    },
    async filterAll(filters = {}, sort, pageSize = 1000) {
      const allRows = [];
      let offset = 0;
      while (true) {
        const params = new URLSearchParams({ filter: JSON.stringify(filters), limit: String(pageSize), offset: String(offset) });
        if (sort) params.set("sort", sort);
        const result = await dataRequest(path + "?" + params.toString());
        const rows = result.data || [];
        allRows.push(...rows);
        if (rows.length < pageSize) return allRows;
        offset += rows.length;
      }
    },
    async get(id) {
      const rows = await this.filter({ id });
      return rows[0] || null;
    },
    async create(values) {
      const result = await dataRequest(path, { method: "POST", body: values });
      return result.data;
    },
    async update(id, values) {
      const result = await dataRequest(`${path}/${encodeURIComponent(id)}`, { method: "PATCH", body: values });
      return result.data;
    },
    async delete(id) {
      const result = await dataRequest(`${path}/${encodeURIComponent(id)}`, { method: "DELETE" });
      return result.data;
    },
  };
}

const entityNames = ["Business","Account","Transaction","Customer","Invoice","Payment","Supplier","SupplierBill","SupplierBillPayment","ReservePayment","AppSetting","TaxYear","TaxBracket"];
const entities = Object.fromEntries(entityNames.map((name) => [name, createEntityFacade(name)]));

export const base44 = {
  entities,
  auth: {
    hasToken: () => Boolean(getSessionToken()),
    me: async () => {
      const result = await authRequest("/auth/me", { method: "POST", token: getSessionToken(), body: {} });
      return result.user;
    },
    // Clear this browser immediately. Server-side revocation is best-effort so a slow
    // or expired server session cannot leave the user appearing signed in.
    logout: async () => {
      const token = getSessionToken();
      setSessionToken("");
      if (token) {
        void authRequest("/auth/logout", { method: "POST", token, body: {} }).catch(() => {});
      }
      return { ok: true };
    },
    requestLoginCode: async email => authRequest("/auth/request-otp", { method: "POST", body: { email } }),
    verifyLoginCode: async (email, code) => {
      const result = await authRequest("/auth/verify-otp", {
        method: "POST",
        body: { email, code, deviceId: getDeviceId(), deviceLabel: navigator.userAgent.slice(0, 100) || "Browser" },
      });
      setSessionToken(result.token);
      return result;
    },
    listDevices: async () => authRequest("/auth/devices/list", { method: "POST", token: getSessionToken(), body: { deviceId: getDeviceId() } }),
    revokeDevice: async deviceRecordId => {
      const result = await authRequest("/auth/devices/revoke", {
        method: "POST",
        token: getSessionToken(),
        body: { deviceRecordId, deviceId: getDeviceId() },
      });
      setSessionToken("");
      return result;
    },
  },
  integrations: {
    Core: {
      async CreateFileSignedUrl() {
        throw new Error("Receipt file downloads are being moved to secure Cloudflare R2 storage.");
      },
    },
  },
};
