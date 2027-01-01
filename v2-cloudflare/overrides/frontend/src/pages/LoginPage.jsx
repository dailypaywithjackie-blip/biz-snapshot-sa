import { useEffect, useState } from "react";
import { useNavigate } from "@tanstack/react-router";
import { useAuth } from "@/lib/AuthContext";
import { useLanguage } from "@/lib/LanguageContext";

export function LoginPage() {
  const { requestLoginCode, verifyLoginCode, isAuthenticated } = useAuth();
  const { language, setLanguage } = useLanguage();
  const navigate = useNavigate();
  const [email,setEmail]=useState("");
  const [code,setCode]=useState("");
  const [sent,setSent]=useState(false);
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState("");
  useEffect(()=>{if(isAuthenticated) navigate({to:"/",replace:true});},[isAuthenticated,navigate]);
  if(isAuthenticated)return null;
  const af=language==="af";
  async function sendCode(e){e.preventDefault();setBusy(true);setError("");try{await requestLoginCode(email);setSent(true);}catch(err){setError(err.message);}finally{setBusy(false);}}
  async function signIn(e){e.preventDefault();setBusy(true);setError("");try{await verifyLoginCode(email,code.trim());navigate({to:"/",replace:true});}catch(err){setError(err.message);}finally{setBusy(false);}}
  return <main className="login-screen"><section className="login-card">
    <img className="brand-logo-large" src="/biz-snapshot-sa-v2-logo.webp" alt="Biz Snapshot SA 2.0 logo" /><p className="eyebrow">BIZ SNAPSHOT SA · V2</p>
    <p className="login-language"><button type="button" aria-pressed={af} onClick={()=>{setError("");setLanguage("af");}}>Afrikaans</button><button type="button" aria-pressed={!af} onClick={()=>{setError("");setLanguage("en");}}>English</button></p>
    <h1>{af?"Welkom terug":"Welcome back"}</h1>
    <p className="muted">{af?"Teken veilig in met 'n eenmalige ses-syfer kode wat ons per e-pos stuur.":"Sign in securely with a one-time six-digit code sent to your email."}</p>
    {!sent?<form onSubmit={sendCode} className="stack-form"><label>{af?"E-posadres":"Email address"}<input type="email" autoComplete="email" required value={email} onChange={e=>setEmail(e.target.value)} placeholder={af?"naam@voorbeeld.co.za":"name@example.co.za"}/></label><button className="primary-button" disabled={busy}>{busy?(af?"Stuur…":"Sending…"):(af?"Stuur my login-kode":"Send my login code")}</button></form>:<form onSubmit={signIn} className="stack-form"><label>{af?"Ses-syfer login-kode":"Six-digit login code"}<input inputMode="numeric" autoComplete="one-time-code" maxLength={6} minLength={6} required value={code} onChange={e=>setCode(e.target.value.replace(/\D/g,"").slice(0,6))} placeholder="123456"/></label><button className="primary-button" disabled={busy||code.length!==6}>{busy?(af?"Verifieer…":"Verifying…"):(af?"Verifieer en gaan voort":"Verify and continue")}</button><button type="button" className="text-button" onClick={()=>{setSent(false);setCode("");setError("");}}>{af?"Gebruik 'n ander e-posadres":"Use another email address"}</button></form>}
    {error&&<div className="error-note">{error}</div>}
    <p className="micro-note">{af?"Eenmalige aankoop. Geen maandelikse Biz Snapshot-intekening nie. Toegang word slegs gegee aan e-posadresse met 'n bevestigde V2-aankoop.":"One-time purchase. No monthly Biz Snapshot subscription. Access is available only to email addresses with a confirmed V2 purchase."}</p>
  </section></main>;
}
