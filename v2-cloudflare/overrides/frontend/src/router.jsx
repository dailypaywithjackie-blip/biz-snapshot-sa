import { createRootRoute, createRoute, createRouter, Outlet, Link, useNavigate } from "@tanstack/react-router";
import { useEffect } from "react";
import { useAuth } from "@/lib/AuthContext";
import { useLanguage } from "@/lib/LanguageContext";
import { AppShell } from "@/components/AppShell";
import { LoginPage } from "@/pages/LoginPage";
import { DashboardPage } from "@/pages/DashboardPage";
import { TransactionsPage } from "@/pages/TransactionsPage";
import { AccountsPage } from "@/pages/AccountsPage";
import { CustomersPage } from "@/pages/CustomersPage";
import { SuppliersPage } from "@/pages/SuppliersPage";
import { InvoicesPage } from "@/pages/InvoicesPage";
import { BankImportPage } from "@/pages/BankImportPage";
import { ReportsPage } from "@/pages/ReportsPage";
import { SarsPage } from "@/pages/SarsPage";
import { TithePage } from "@/pages/TithePage";
import { PricingPage } from "@/pages/PricingPage";
import { BudgetPage } from "@/pages/BudgetPage";
import { GuidePage } from "@/pages/GuidePage";
import { SettingsPage } from "@/pages/SettingsPage";

function RootLayout() { return <Outlet />; }
function ProtectedLayout() {
  const { isAuthenticated, isLoadingAuth } = useAuth();
  const navigate = useNavigate();
  const { language } = useLanguage();
  useEffect(() => {
    if (!isLoadingAuth && !isAuthenticated) navigate({ to: "/login", replace: true });
  }, [isLoadingAuth, isAuthenticated, navigate]);
  if (isLoadingAuth || !isAuthenticated) return <div className="screen-loader">{language === "en" ? "Opening Biz Snapshot…" : "Biz Snapshot word oopgemaak…"}</div>;
  return <AppShell><Outlet /></AppShell>;
}
function NotFound() {
  const en = useLanguage().language === "en";
  return <main className="page-wrap"><h1>{en ? "Page not found" : "Bladsy nie gevind nie"}</h1><p>{en ? "This link does not exist in Biz Snapshot." : "Die skakel bestaan nie in Biz Snapshot nie."}</p><Link to="/">{en ? "Back to the overview" : "Terug na die oorsig"}</Link></main>;
}
const rootRoute = createRootRoute({ component: RootLayout, notFoundComponent: NotFound });
const loginRoute = createRoute({ getParentRoute: () => rootRoute, path: "/login", component: LoginPage });
const protectedRoute = createRoute({ getParentRoute: () => rootRoute, id: "_authed", component: ProtectedLayout });
const children = [
  createRoute({ getParentRoute: () => protectedRoute, path: "/", component: DashboardPage }),
  createRoute({ getParentRoute: () => protectedRoute, path: "transaksies", component: TransactionsPage }),
  createRoute({ getParentRoute: () => protectedRoute, path: "rekeninge", component: AccountsPage }),
  createRoute({ getParentRoute: () => protectedRoute, path: "klante", component: CustomersPage }),
  createRoute({ getParentRoute: () => protectedRoute, path: "verskaffers", component: SuppliersPage }),
  createRoute({ getParentRoute: () => protectedRoute, path: "fakture", component: InvoicesPage }),
  createRoute({ getParentRoute: () => protectedRoute, path: "pryse", component: PricingPage }),
  createRoute({ getParentRoute: () => protectedRoute, path: "bankstaat", component: BankImportPage }),
  createRoute({ getParentRoute: () => protectedRoute, path: "verslae", component: ReportsPage }),
  createRoute({ getParentRoute: () => protectedRoute, path: "sars", component: SarsPage }),
  createRoute({ getParentRoute: () => protectedRoute, path: "tiende", component: TithePage }),
  createRoute({ getParentRoute: () => protectedRoute, path: "begroting", component: BudgetPage }),
  createRoute({ getParentRoute: () => protectedRoute, path: "hoe-werk-dit", component: GuidePage }),
  createRoute({ getParentRoute: () => protectedRoute, path: "instellings", component: SettingsPage }),
];
const routeTree = rootRoute.addChildren([loginRoute, protectedRoute.addChildren(children)]);
export const router = createRouter({ routeTree, defaultPreload: "intent" });
