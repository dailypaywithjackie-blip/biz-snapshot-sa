import { useEffect, useState } from "react";
import { Link, useNavigate } from "@tanstack/react-router";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useAuth } from "@/lib/AuthContext";
import { useBusinesses } from "@/lib/BusinessContext";
import { base44 } from "@/api/base44Client";
import { useLanguage } from "@/lib/LanguageContext";
import { YearBar, YearProvider } from "@/lib/YearContext";
import { UpdateNotice } from "@/components/UpdateNotice";
import { TaxReminder } from "@/components/TaxReminder";
import { LayoutDashboard, ArrowLeftRight, Landmark, Users, Truck, Tags, FileUp, ChartNoAxesCombined, Calculator, HandHeart, CircleHelp, PiggyBank, Settings, LogOut, Languages, Menu, X } from "lucide-react";
import "@/styles/feature-additions.css";

const navigation = [
  ["/", "nav.dashboard", LayoutDashboard],
  ["/transaksies", "nav.transactions", ArrowLeftRight],
  ["/rekeninge", "nav.accounts", Landmark],
  ["/klante", "nav.customers", Users],
  ["/verskaffers", "nav.suppliers", Truck],
  ["/pryse", "nav.pricing", Tags],
  ["/bankstaat", "nav.bankImport", FileUp],
  ["/verslae", "nav.reports", ChartNoAxesCombined],
  ["/begroting", "nav.budget", PiggyBank],
  ["/sars", "nav.sars", Calculator],
  ["/tiende", "nav.giving", HandHeart],
  ["/instellings", "nav.settings", Settings],
  ["/hoe-werk-dit", "nav.guide", CircleHelp],
];

const mobilePrimary = new Set(["/", "/transaksies", "/rekeninge", "/klante", "/verslae"]);

export function AppShell(props) {
  return <YearProvider><AppShellContent {...props} /></YearProvider>;
}

function AppShellContent({ children }) {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const { businesses, activeBusiness, selectBusiness, refresh } = useBusinesses();
  const { language, setLanguage, t } = useLanguage();
  const queryClient = useQueryClient();
  const [showNewBusiness, setShowNewBusiness] = useState(false);
  const [newBusinessName, setNewBusinessName] = useState("");
  const [showMobileMenu, setShowMobileMenu] = useState(false);

  useEffect(() => {
    if (activeBusiness?.language === "en" || activeBusiness?.language === "af") setLanguage(activeBusiness.language);
  }, [activeBusiness?.id, activeBusiness?.language, setLanguage]);

  const createBusiness = useMutation({
    mutationFn: async () => {
      const business = await base44.entities.Business.create({
        name: newBusinessName.trim(), currency: "ZAR", language,
        sars_reserve_rate: 0.25, giving_rate: 0.10, giving_basis: "profit",
      });
      await base44.entities.Account.create({
        business_id: business.id, name: language === "en" ? "Main account" : "Hoofrekening",
        type: "bank", opening_balance: 0,
      });
      return business;
    },
    onSuccess: async business => {
      await refresh();
      selectBusiness(business.id);
      await queryClient.invalidateQueries();
      setNewBusinessName("");
      setShowNewBusiness(false);
      setShowMobileMenu(false);
    },
  });

  const handleLogout = async () => {
    try {
      await logout();
    } finally {
      navigate({ to: "/login", replace: true });
    }
  };

  const switchLanguage = async () => {
    const next = language === "af" ? "en" : "af";
    setLanguage(next);
    if (activeBusiness?.id) {
      try {
        await base44.entities.Business.update(activeBusiness.id, { language: next });
        await refresh();
      } catch (error) {
        console.error("Could not save language preference", error);
      }
    }
  };

  const businessPicker = (
    <div className="business-chip">
      <span>{t("shell.activeBusiness")}</span>
      {businesses.length > 1
        ? <select aria-label={t("shell.activeBusiness")} value={activeBusiness?.id || ""} onChange={e => selectBusiness(e.target.value)}>{businesses.map(b => <option key={b.id} value={b.id}>{b.name}</option>)}</select>
        : <strong>{activeBusiness?.name || t("shell.noBusiness")}</strong>}
      <button className="small-action" type="button" onClick={() => setShowNewBusiness(v => !v)}>{t("shell.addBusiness")}</button>
      {showNewBusiness && <form className="business-add-form" onSubmit={e => { e.preventDefault(); createBusiness.mutate(); }}>
        <input required value={newBusinessName} onChange={e => setNewBusinessName(e.target.value)} placeholder={t("shell.businessName")} />
        <button className="primary-button" disabled={createBusiness.isPending}>{createBusiness.isPending ? t("shell.creating") : t("shell.create")}</button>
        {createBusiness.error && <small className="error-note">{createBusiness.error.message}</small>}
      </form>}
    </div>
  );

  const footerActions = (
    <div className="footer-actions">
      <button className="small-action" type="button" onClick={switchLanguage}><Languages size={15} />{language === "af" ? "English" : "Afrikaans"}</button>
      <button className="small-action" type="button" onClick={handleLogout}><LogOut size={15} />{t("shell.logout")}</button>
    </div>
  );

  return (
    <div className="app-layout">
      <aside className="sidebar">
        <div className="brand-row">
          <img className="brand-logo" src="/biz-snapshot-sa-v2-logo.webp" alt="Biz Snapshot SA 2.0 logo" />
          <div><strong>Biz Snapshot SA</strong><small>V2 · Cloudflare</small></div>
        </div>
        {businessPicker}
        <nav className="main-nav">{navigation.map(([to, key, Icon]) => <Link key={to} to={to} activeOptions={{ exact: to === "/" }} activeProps={{ className: "nav-item active" }} className="nav-item"><Icon size={17} /><span>{t(key)}</span></Link>)}</nav>
        <div className="sidebar-footer">
          <div className="user-email">{user?.email || ""}</div>
          {footerActions}
        </div>
      </aside>
      <main className="main-area">
        <header className="mobile-header">
          <div className="mobile-brand"><img className="brand-logo" src="/biz-snapshot-sa-v2-logo.webp" alt="Biz Snapshot SA 2.0 logo" /><div><strong>Biz Snapshot SA</strong><small>{activeBusiness?.name || t("shell.noBusiness")}</small></div></div>
          <button className="mobile-menu-toggle" type="button" aria-label={language === "en" ? (showMobileMenu ? "Close menu" : "Open menu") : (showMobileMenu ? "Maak kieslys toe" : "Maak kieslys oop")} aria-expanded={showMobileMenu} onClick={() => setShowMobileMenu(v => !v)}>{showMobileMenu ? <X size={22} /> : <Menu size={22} />}</button>
        </header>
        {showMobileMenu && <div className="mobile-menu-panel">
          {businessPicker}
          <nav className="mobile-menu-links">{navigation.map(([to, key, Icon]) => <Link key={to} to={to} onClick={() => setShowMobileMenu(false)} activeOptions={{ exact: to === "/" }} activeProps={{ className: "mobile-menu-link active" }} className="mobile-menu-link"><Icon size={18} /><span>{t(key)}</span></Link>)}</nav>
          <div className="mobile-menu-footer"><span>{user?.email || ""}</span>{footerActions}</div>
        </div>}
        <div className="mobile-page-content"><YearBar />{children}</div>
      </main>
      <TaxReminder />
      <UpdateNotice />
      <nav className="mobile-bottom-nav" aria-label={language === "en" ? "Main menu" : "Hoofkieslys"}>
        {navigation.filter(([to]) => mobilePrimary.has(to)).map(([to, key, Icon]) => <Link key={to} to={to} onClick={() => setShowMobileMenu(false)} activeOptions={{ exact: to === "/" }} activeProps={{ className: "mobile-bottom-item active" }} className="mobile-bottom-item"><Icon size={20} /><span>{key === "nav.customers" ? t("nav.customersShort") : t(key)}</span></Link>)}
      </nav>
    </div>
  );
}
