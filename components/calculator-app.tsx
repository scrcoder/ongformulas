"use client";

import { useCallback, useEffect, useMemo, useState, type FormEvent } from "react";
import {
  ArrowDownToLine,
  ArrowRight,
  Check,
  ChevronDown,
  CircleHelp,
  Clock3,
  Droplets,
  FileText,
  Gauge,
  LockKeyhole,
  LogIn,
  Menu,
  Moon,
  Ruler,
  ShieldCheck,
  Sparkles,
  Sun,
  X,
  Zap,
} from "lucide-react";
import { jsPDF } from "jspdf";
import {
  calculators,
  formatOutput,
  getInitialInputs,
  validateCalculatorInputs,
  type CalculatorDefinition,
  type CalculatorId,
  type CalculatorInputs,
  type CalculatorResult,
} from "@/lib/calculators";
import { product, type BillingPlan } from "@/lib/product";
import {
  fromDisplayValue,
  getUnitLabel,
  toDisplayDelta,
  toDisplayValue,
  type UnitSystem,
} from "@/lib/units";
import { createSupabaseBrowserClient, hasSupabasePublicConfig } from "@/lib/supabase/browser";

type AuthMode = "sign-in" | "sign-up";
type UserInfo = { email?: string } | null;
type SupabaseBrowserClient = NonNullable<ReturnType<typeof createSupabaseBrowserClient>>;
type BillingFunctionName = "create-checkout" | "billing-portal";
type BillingFunctionResponse = { url?: string; error?: string };

const icons = [Ruler, Droplets, Gauge, Zap, Clock3, Gauge, CircleHelp];

function isResponse(value: unknown): value is Response {
  return typeof Response !== "undefined" && value instanceof Response;
}

async function getBillingUrl(
  supabase: SupabaseBrowserClient,
  functionName: BillingFunctionName,
  plan: BillingPlan = "monthly",
): Promise<string> {
  const { data, error } = await supabase.functions.invoke<BillingFunctionResponse>(functionName, {
    body: functionName === "create-checkout" ? { plan } : {},
  });
  if (error) {
    const context = "context" in error ? error.context : null;
    if (isResponse(context)) {
      const payload = (await context.json().catch(() => null)) as BillingFunctionResponse | null;
      throw new Error(payload?.error || error.message);
    }
    throw error;
  }
  if (!data?.url) throw new Error(data?.error || "The billing service did not return a URL.");
  return data.url;
}

function CalculatorIcon({ index, size = 17 }: { index: number; size?: number }) {
  const Icon = icons[index % icons.length];
  return <Icon size={size} strokeWidth={1.8} aria-hidden="true" />;
}

function formatInput(value: number, decimals = 3) {
  return Number(value.toFixed(decimals)).toLocaleString("en-US", {
    maximumFractionDigits: decimals,
  });
}

function exportCalculationPdf(
  calculator: CalculatorDefinition,
  inputs: CalculatorInputs,
  result: CalculatorResult,
  unitSystem: UnitSystem,
  includeFreeWatermark: boolean,
) {
  const pdf = new jsPDF({ unit: "mm", format: "a4" });
  const pageWidth = pdf.internal.pageSize.getWidth();
  const margin = 18;
  let y = 22;

  const addText = (text: string, size: number, color: [number, number, number], bold = false) => {
    pdf.setFont("helvetica", bold ? "bold" : "normal");
    pdf.setFontSize(size);
    pdf.setTextColor(...color);
    const lines = pdf.splitTextToSize(text, pageWidth - margin * 2);
    const height = lines.length * (size * 0.42) + 2;
    if (y + height > 275) {
      pdf.addPage();
      y = 22;
    }
    pdf.text(lines, margin, y);
    y += height;
  };

  pdf.setFillColor(16, 32, 38);
  pdf.rect(0, 0, pageWidth, 47, "F");
  pdf.setFont("helvetica", "bold");
  pdf.setFontSize(11);
  pdf.setTextColor(170, 237, 114);
  pdf.text("ONG FORMULAS  /  FIELD CALCULATION", margin, 17);
  pdf.setFontSize(22);
  pdf.setTextColor(255, 255, 255);
  pdf.text(calculator.title, margin, 33);
  y = 59;

  addText(`Generated ${new Date().toLocaleString()}`, 9, [105, 121, 127]);
  if (unitSystem === "metric") {
    addText("Inputs and results are in metric units. Formula and worked steps use US customary base values.", 8, [105, 121, 127]);
  }
  addText("INPUTS", 10, [16, 32, 38], true);
  calculator.fields.forEach((field) => {
    addText(
      `${field.label}: ${formatInput(toDisplayValue(inputs[field.id], field.unit, unitSystem))} ${getUnitLabel(field.unit, unitSystem)}`,
      10,
      [48, 62, 67],
    );
  });
  y += 3;
  addText("FORMULA", 10, [16, 32, 38], true);
  addText(result.equation, 11, [44, 75, 58], true);
  y += 2;
  addText("WORKED CALCULATION", 10, [16, 32, 38], true);
  result.steps.forEach((step, index) => addText(`${index + 1}. ${step}`, 10, [48, 62, 67]));
  y += 2;
  addText("RESULTS", 10, [16, 32, 38], true);
  result.outputs.forEach((output) => {
    addText(
      `${output.label}: ${formatOutput(toDisplayValue(output.value, output.unit, unitSystem))} ${getUnitLabel(output.unit, unitSystem)}`,
      11,
      [16, 32, 38],
      true,
    );
  });
  if (result.note) {
    y += 3;
    addText("NOTES", 10, [16, 32, 38], true);
    addText(result.note, 9, [105, 121, 127]);
  }
  y += 4;
  if (includeFreeWatermark) {
    addText("Generated with ONG Formulas Free - Upgrade for unbranded reports.", 8, [105, 121, 127], true);
    y += 2;
  }
  addText(
    "For planning and reference only. Confirm assumptions, units, and operating conditions independently. This report is not an engineering design or a substitute for applicable codes and qualified review.",
    8,
    [105, 121, 127],
  );
  pdf.save(`${calculator.id}-calculation.pdf`);
}

export default function CalculatorApp() {
  const supabase = useMemo(() => createSupabaseBrowserClient(), []);
  const [selectedId, setSelectedId] = useState<CalculatorId>("pipe-capacity");
  const [inputs, setInputs] = useState<CalculatorInputs>(() => getInitialInputs(calculators[0]));
  const [user, setUser] = useState<UserInfo>(null);
  const [isPro, setIsPro] = useState(false);
  const [subscriptionStatus, setSubscriptionStatus] = useState("free");
  const [subscriptionPlan, setSubscriptionPlan] = useState<BillingPlan | null>(null);
  const [authOpen, setAuthOpen] = useState(false);
  const [authMode, setAuthMode] = useState<AuthMode>("sign-in");
  const [authError, setAuthError] = useState("");
  const [authNotice, setAuthNotice] = useState("");
  const [billingMessage, setBillingMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [search, setSearch] = useState("");
  const [unitSystem, setUnitSystem] = useState<UnitSystem>("us");
  const [freeOnly, setFreeOnly] = useState(false);

  const toggleTheme = () => {
    const nextTheme = document.documentElement.dataset.theme === "dark" ? "light" : "dark";
    document.documentElement.dataset.theme = nextTheme;
    window.localStorage.setItem("ongformulas-theme", nextTheme);
  };

  const calculator = calculators.find((item) => item.id === selectedId) ?? calculators[0];
  const inputError = validateCalculatorInputs(calculator, inputs);
  const result = calculator.calculate(inputError ? getInitialInputs(calculator) : inputs);
  const isLocked = calculator.access === "pro" && !isPro;
  const hasBillingRecord = !["free", "signed_out", "not_configured"].includes(subscriptionStatus);
  const canChoosePlan = !hasBillingRecord ||
    ["canceled", "incomplete_expired", "refunded"].includes(subscriptionStatus);
  const filteredCalculators = calculators.filter((item) =>
    (!freeOnly || item.access === "free") &&
    `${item.title} ${item.category}`.toLowerCase().includes(search.toLowerCase()),
  );
  const freeCalculatorCount = calculators.filter((item) => item.access === "free").length;

  const refreshSubscription = useCallback(async (userId: string) => {
    if (!supabase) return;
    const { data, error } = await supabase
      .from("subscriptions")
      .select("status,plan_type")
      .eq("user_id", userId)
      .maybeSingle();
    if (error) throw new Error("Subscription status could not be refreshed.");
    const status = data?.status || "free";
    setIsPro(status === "active" || status === "trialing");
    setSubscriptionStatus(status);
    setSubscriptionPlan(data?.plan_type === "lifetime" ? "lifetime" : data ? "monthly" : null);
  }, [supabase]);

  useEffect(() => {
    if (!supabase) return;
    let active = true;
    void supabase.auth.getUser().then(({ data, error }) => {
      if (!active) return;
      if (error) {
        setAuthError("Could not verify the current account.");
        return;
      }
      setUser(data.user ? { email: data.user.email } : null);
      if (data.user) {
        void refreshSubscription(data.user.id).catch(() => {
          if (active) setBillingMessage("Subscription status could not be refreshed.");
        });
      }
    });
    const { data } = supabase.auth.onAuthStateChange((_event, session) => {
      setUser(session?.user ? { email: session.user.email } : null);
      if (session?.user) {
        const userId = session.user.id;
        window.setTimeout(() => {
          if (!active) return;
          void refreshSubscription(userId).catch(() => {
            if (active) setBillingMessage("Subscription status could not be refreshed.");
          });
        }, 0);
      } else {
        setIsPro(false);
        setSubscriptionStatus("free");
        setSubscriptionPlan(null);
      }
    });
    return () => {
      active = false;
      data.subscription.unsubscribe();
    };
  }, [refreshSubscription, supabase]);

  const selectCalculator = (item: CalculatorDefinition) => {
    setSelectedId(item.id);
    setInputs(getInitialInputs(item));
    setMobileMenuOpen(false);
  };

  const showPricing = () => {
    document.getElementById("pricing")?.scrollIntoView({ behavior: "smooth" });
  };

  const updateInput = (id: string, unit: string, value: string) => {
    const parsed = Number(value);
    const baseValue = fromDisplayValue(parsed, unit, unitSystem);
    setInputs((previous) => ({ ...previous, [id]: Number.isFinite(baseValue) ? baseValue : 0 }));
  };

  const openAuth = (mode: AuthMode = "sign-in") => {
    setAuthMode(mode);
    setAuthError("");
    setAuthNotice("");
    setAuthOpen(true);
  };

  const handleAuth = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!supabase) {
      setAuthError("Supabase is not configured yet. Add the public project URL and anon key to enable accounts.");
      return;
    }
    const formData = new FormData(event.currentTarget);
    const email = String(formData.get("email") || "").trim();
    const password = String(formData.get("password") || "");
    setBusy(true);
    setAuthError("");
    setAuthNotice("");
    try {
      const response =
        authMode === "sign-up"
          ? await supabase.auth.signUp({
              email,
              password,
              options: { emailRedirectTo: window.location.origin },
            })
          : await supabase.auth.signInWithPassword({ email, password });
      if (response.error) throw response.error;
      if (authMode === "sign-up" && !response.data.session) {
        setAuthNotice("Check your inbox to confirm your email, then sign in.");
      } else {
        setAuthOpen(false);
      }
    } catch (error) {
      setAuthError(error instanceof Error ? error.message : "Account request failed.");
    } finally {
      setBusy(false);
    }
  };

  const handleCheckout = async (plan: BillingPlan) => {
    setBillingMessage("");
    if (!user) {
      openAuth("sign-in");
      return;
    }
    if (!supabase) {
      setBillingMessage("Supabase account services are not configured yet.");
      return;
    }
    setBusy(true);
    try {
      window.location.assign(await getBillingUrl(supabase, "create-checkout", plan));
    } catch (error) {
      setBillingMessage(error instanceof Error ? error.message : "Could not start checkout.");
    } finally {
      setBusy(false);
    }
  };

  const handleBillingPortal = async () => {
    setBillingMessage("");
    setBusy(true);
    try {
      if (!supabase) throw new Error("Supabase account services are not configured yet.");
      window.location.assign(await getBillingUrl(supabase, "billing-portal"));
    } catch (error) {
      setBillingMessage(error instanceof Error ? error.message : "Could not open billing management.");
    } finally {
      setBusy(false);
    }
  };

  const handleSignOut = async () => {
    if (!supabase) return;
    const { error } = await supabase.auth.signOut();
    if (error) setBillingMessage("Could not sign out. Please try again.");
  };

  return (
    <main className={`app-shell ${isPro ? "pro-workspace" : ""}`}>
      <header className="topbar">
        <a className="brand" href="#" aria-label="ONG Formulas home">
          <span className="brand-mark"><span /></span>
          <span>ONG<span className="brand-light">FORMULAS</span></span>
        </a>
        {!isPro && (
          <nav className={`topnav ${mobileMenuOpen ? "topnav-open" : ""}`}>
            <a href="#calculators" onClick={() => setMobileMenuOpen(false)}>Calculators</a>
            <a href="#how-it-works" onClick={() => setMobileMenuOpen(false)}>How it works</a>
            <a href="#pricing" onClick={() => setMobileMenuOpen(false)}>Pricing</a>
          </nav>
        )}
        <div className="topbar-actions">
          <button className="theme-toggle" onClick={toggleTheme} aria-label="Toggle color theme" title="Toggle color theme">
            <Moon className="theme-icon-moon" size={15} aria-hidden="true" />
            <Sun className="theme-icon-sun" size={15} aria-hidden="true" />
            <span className="theme-label-dark">Dark mode</span>
            <span className="theme-label-light">Light mode</span>
          </button>
          {user ? (
            <div className="account-menu">
              <span className="account-email">{user.email}</span>
              {!isPro && subscriptionStatus !== "free" && subscriptionStatus !== "signed_out" && (
                <span className="subscription-attention">Pro: {subscriptionStatus}</span>
              )}
              <button className="button button-outline button-small" onClick={handleSignOut}>Sign out</button>
            </div>
          ) : (
            <button className="button button-outline button-small" onClick={() => openAuth("sign-in")}>
              <LogIn size={15} /> Sign in
            </button>
          )}
          {!isPro && hasBillingRecord && subscriptionPlan !== "lifetime" ? (
            <button className="button button-outline button-small" onClick={() => void handleBillingPortal()} disabled={busy}>Manage billing</button>
          ) : !isPro ? (
            <button className="button button-lime button-small" onClick={showPricing}>
              Go Pro <ArrowRight size={15} />
            </button>
          ) : null}
        </div>
        <button
          className="mobile-menu"
          aria-label={mobileMenuOpen ? "Close calculator list" : "Open calculator list"}
          aria-controls="calculator-sidebar"
          aria-expanded={mobileMenuOpen}
          onClick={() => setMobileMenuOpen(!mobileMenuOpen)}
        >
          {mobileMenuOpen ? <X size={18} /> : <Menu size={18} />}
          <span>{mobileMenuOpen ? "Close" : "Calculators"}</span>
        </button>
      </header>

      {!isPro && <section className="hero">
        <div className="hero-copy">
          <div className="eyebrow"><span className="live-dot" /> THE FIELD ENGINEER&apos;S TOOLKIT</div>
          <h1>Good calculations.<br /><span>Clear decisions.</span></h1>
          <p>Pipeline formulas built for the work in front of you. Fast answers, visible math, and a report you can take to the field.</p>
          <div className="hero-actions">
            <a className="button button-lime" href="#calculators">Explore calculators <ArrowRight size={16} /></a>
            <a className="text-link" href="#how-it-works">See how it works <span>↓</span></a>
          </div>
          <div className="hero-trust">
            <span><Check size={14} /> Formulas shown</span>
            <span><FileText size={14} /> PDF reports</span>
            <span><ShieldCheck size={14} /> Private by design</span>
          </div>
        </div>
        <div className="hero-visual" aria-label="Illustration of a pipeline calculation report">
          <div className="hero-grid" />
          <div className="pipeline-line"><span /><i /><span /></div>
          <div className="hero-card">
            <div className="hero-card-top"><span className="hero-card-icon"><Gauge size={17} /></span><span className="hero-card-status">LIVE CALCULATION</span><span className="three-dots">•••</span></div>
            <div className="hero-card-title">Pipeline capacity</div>
            <div className="hero-card-equation">ID = OD − 2 × WT</div>
            <div className="hero-card-result"><strong>2.60</strong><span>gal / ft</span><span className="result-check"><Check size={14} /></span></div>
            <div className="hero-card-footer"><span>8.625 in OD</span><span>0.322 in WT</span><span>1 mi</span></div>
          </div>
          <div className="float-note"><span className="float-note-mark"><FileText size={16} /></span><span><b>Ready to share</b><small>PDF calculation report</small></span><ArrowDownToLine size={16} /></div>
          <div className="visual-caption">BUILT FOR THE LINE. READY FOR THE FIELD.</div>
        </div>
      </section>}

      <section className="workspace" id="calculators">
        <aside id="calculator-sidebar" className={`sidebar ${mobileMenuOpen ? "sidebar-open" : ""}`}>
          <div className="sidebar-heading">
            <div><div className="section-kicker">TOOLBOX</div><h2>Calculators</h2></div>
            <span className="tool-count">{calculators.length.toString().padStart(2, "0")}</span>
          </div>
          <label className="search-box">
            <span className="search-icon">⌕</span>
            <input placeholder="Find a calculator..." value={search} onChange={(event) => setSearch(event.target.value)} />
            <span className="search-shortcut">/</span>
          </label>
          <button
            type="button"
            className={`free-only-toggle ${freeOnly ? "free-only-active" : ""}`}
            aria-pressed={freeOnly}
            onClick={() => setFreeOnly((current) => !current)}
          >
            <Check size={13} aria-hidden="true" />
            <span>Free tools only</span>
            <small>{freeCalculatorCount}</small>
          </button>
          <div className="calc-list">
            {filteredCalculators.map((item) => {
              const originalIndex = calculators.indexOf(item);
              const locked = item.access === "pro" && !isPro;
              return (
                <button key={item.id} className={`calc-nav-item ${selectedId === item.id ? "calc-nav-active" : ""}`} onClick={() => selectCalculator(item)}>
                  <span className={`calc-nav-icon ${item.access === "pro" ? "calc-nav-icon-pro" : ""}`}><CalculatorIcon index={originalIndex} /></span>
                  <span className="calc-nav-text"><strong>{item.title}</strong><small>{item.category}</small></span>
                  {locked && <LockKeyhole className="lock-icon" size={14} />}
                  {selectedId === item.id && <span className="active-marker" />}
                </button>
              );
            })}
            {filteredCalculators.length === 0 && <p className="no-results">No {freeOnly ? "free " : ""}calculators match that search.</p>}
          </div>
          {!isPro && (
            <>
              <div className="sidebar-divider" />
              <div className="sidebar-pro-card">
                <div className="sidebar-pro-icon"><Sparkles size={16} /></div>
                <div className="sidebar-pro-title">Go further with Pro</div>
                <p>Unlock hydraulics, pigging, and field-ready engineering tools.</p>
                <button onClick={showPricing} className="sidebar-pro-link">Explore Pro <ArrowRight size={14} /></button>
              </div>
            </>
          )}
          <div className="sidebar-foot">ONG FORMULAS <span>v1.0</span></div>
        </aside>

        <section className="calculator-main">
          <label className="mobile-calculator-picker">
            <span>Choose calculator</span>
            <select
              aria-label="Choose calculator"
              value={selectedId}
              onChange={(event) => {
                const item = calculators.find((calculatorOption) => calculatorOption.id === event.target.value);
                if (item) selectCalculator(item);
              }}
            >
              {calculators.map((item) => (
                <option key={item.id} value={item.id}>
                  {item.title}{item.access === "pro" ? " (Pro)" : " (Free)"}
                </option>
              ))}
            </select>
          </label>
          <div className="workspace-topline">
            <div className="breadcrumbs"><span>TOOLBOX</span><span className="crumb-slash">/</span><span>{calculator.category.toUpperCase()}</span></div>
            <div className="workspace-badges">
              <div className="unit-system-toggle" role="group" aria-label="Measurement units">
                <button type="button" aria-pressed={unitSystem === "us"} onClick={() => setUnitSystem("us")}>US</button>
                <button type="button" aria-pressed={unitSystem === "metric"} onClick={() => setUnitSystem("metric")}>Metric/SI</button>
              </div>
              <span className={`access-badge ${calculator.access === "pro" ? "access-pro" : ""}`}>{calculator.access === "pro" ? <><Sparkles size={12} /> PRO TOOL</> : <><Check size={12} /> FREE TOOL</>}</span>
            </div>
          </div>
          <div className="calculator-heading">
            <div className="calculator-heading-icon"><CalculatorIcon index={calculators.indexOf(calculator)} size={20} /></div>
            <div><h2>{calculator.title}</h2><p>{calculator.description}</p></div>
          </div>
          {billingMessage && <div className="notice-banner" role="status">{billingMessage}<button aria-label="Dismiss message" onClick={() => setBillingMessage("")}><X size={15} /></button></div>}
          {!hasSupabasePublicConfig() && (
            <div className="preview-banner"><CircleHelp size={15} /> Preview mode: free tools work now. Add Supabase and Stripe settings to enable accounts and Pro checkout.</div>
          )}
          <div className="calculator-layout">
            <div className="input-card">
              <div className="card-title-row"><div><div className="section-kicker">YOUR INPUTS</div><h3>Enter your values</h3></div><span className="input-count">{calculator.fields.length} FIELDS</span></div>
              {isLocked ? (
                <div className="locked-panel">
                  <div className="locked-symbol"><LockKeyhole size={21} /></div>
                  <span className="locked-kicker">ONG FORMULAS PRO</span>
                  <h3>Built for the next step.</h3>
                  <p>This advanced calculator is part of Pro. See the method below, then unlock the full tool when you&apos;re ready.</p>
                  <button className="button button-lime button-full" onClick={showPricing}>
                    View Pro plans <ArrowRight size={16} />
                  </button>
                  {!user && <button className="locked-signin" onClick={() => openAuth("sign-in")}>Already subscribed? Sign in</button>}
                </div>
              ) : (
                <>
                  <div className="fields-grid">
                    {calculator.fields.map((item) => (
                      <label key={item.id} className="field-control">
                        <span className="field-label">{item.label}</span>
                        <span className="field-input-wrap">
                          <input
                            type="number"
                            inputMode="decimal"
                            min={toDisplayValue(item.min, item.unit, unitSystem)}
                            step={toDisplayDelta(item.step, item.unit, unitSystem)}
                            value={toDisplayValue(inputs[item.id] ?? item.defaultValue, item.unit, unitSystem)}
                            onChange={(event) => updateInput(item.id, item.unit, event.target.value)}
                          />
                          <span className="field-unit">{getUnitLabel(item.unit, unitSystem)}</span>
                        </span>
                      </label>
                    ))}
                  </div>
                  <div className="input-footnote"><span className="info-small">i</span> {unitSystem === "metric" ? "Values display in metric units; calculations retain US customary base units." : "All values use US customary units unless labeled otherwise."}</div>
                </>
              )}
            </div>

            <div className="result-card">
              <div className="result-card-top">
                <div><div className="section-kicker">CALCULATION OUTPUT</div><h3>Your result</h3></div>
                {!isLocked && <span className="result-live"><span /> LIVE</span>}
              </div>
              {isLocked ? (
                <div className="result-locked">
                  <div className="result-lock-illustration"><LockKeyhole size={20} /></div>
                  <p>Unlock this tool to enter values and calculate results.</p>
                </div>
              ) : (
                <>
                  {inputError ? (
                    <p className="input-error" role="alert">{inputError}</p>
                  ) : (
                    <div className="result-list">
                      {result.outputs.map((item, index) => (
                        <div className={`result-row ${index === 0 ? "result-row-primary" : ""}`} key={`${item.label}-${index}`}>
                          <span>{item.label}</span>
                          <strong>{formatOutput(toDisplayValue(item.value, item.unit, unitSystem))} <small>{getUnitLabel(item.unit, unitSystem)}</small></strong>
                        </div>
                      ))}
                    </div>
                  )}
                  <button className="button button-dark pdf-button" disabled={Boolean(inputError)} onClick={() => exportCalculationPdf(calculator, inputs, result, unitSystem, !isPro && calculator.access === "free")}>
                    <ArrowDownToLine size={16} /> Export calculation PDF
                  </button>
                  <p className="pdf-footnote"><FileText size={13} /> {!isPro && calculator.access === "free" ? "Free report includes an ONG Formulas watermark; Pro exports are unbranded." : "Includes inputs, formulas, worked steps &amp; results"}</p>
                </>
              )}
            </div>
          </div>

          <section className="formula-card" id="how-it-works">
            <div className="formula-head">
              <div className="formula-title"><span className="formula-icon"><Zap size={16} /></span><div><div className="section-kicker">SHOW YOUR WORK</div><h3>How it&apos;s calculated</h3></div></div>
              <ChevronDown size={17} className="formula-chevron" />
            </div>
            <div className="equation-block"><span className="equation-label">EQUATION</span><p>{result.equation}</p></div>
            {isLocked ? (
              <p className="locked-formula-note">Unlock this tool to see the worked calculation and results.</p>
            ) : inputError ? (
              <p className="input-error">{inputError}</p>
            ) : (
              <div className="worked-steps">
                {result.steps.map((step, index) => (
                  <div className="worked-step" key={step}><span>{String(index + 1).padStart(2, "0")}</span><p>{step}</p></div>
                ))}
              </div>
            )}
            {result.note && <div className="formula-note"><CircleHelp size={15} /><p>{result.note}</p></div>}
            {unitSystem === "metric" && <div className="unit-system-note">Equation and worked steps use US customary base units.</div>}
          </section>

          <div className="disclaimer"><ShieldCheck size={15} /><span>For planning and reference only. Verify results against project specifications, operating conditions, applicable codes, and qualified engineering review.</span></div>
        </section>
      </section>

      {!isPro && <section className="pricing-section" id="pricing">
        <div className="pricing-copy"><div className="section-kicker">THE WHOLE TOOLBOX</div><h2>Get the work done.<br /><span>Then get back out there.</span></h2><p>Start with practical field tools. Upgrade for advanced pipeline, hydraulic, and engineering estimates.</p></div>
        <div className="pricing-card">
          <div className="pricing-card-top"><span className="pricing-plan">ONG FORMULAS <b>PRO</b></span><span className="pricing-spark"><Sparkles size={15} /></span></div>
          <p>Choose the Pro access that works for you.</p>
          <div className="pricing-rule" />
          <div className="pricing-features">
            <span><Check size={15} /> Compression, gas processing &amp; flow-assurance tools</span>
            <span><Check size={15} /> Pig tracking, run-time &amp; trap sizing</span>
            <span><Check size={15} /> Pipeline integrity, construction &amp; design screens</span>
            <span><Check size={15} /> Formula breakdowns &amp; PDF exports</span>
          </div>
          {isPro && subscriptionPlan === "lifetime" ? (
            <div className="lifetime-access"><Check size={15} /> Lifetime Pro access is active.</div>
          ) : isPro || (hasBillingRecord && !canChoosePlan) ? (
            <button className="button button-outline button-full" onClick={() => void handleBillingPortal()} disabled={busy}>
              Manage monthly subscription <ArrowRight size={16} />
            </button>
          ) : (
            <>
              {hasBillingRecord && subscriptionPlan !== "lifetime" && (
                <button className="pricing-manage-link" onClick={() => void handleBillingPortal()} disabled={busy}>
                  Manage previous subscription
                </button>
              )}
              <div className="pricing-options">
                <div className="pricing-option">
                  <div className="pricing-price">{product.monthlyDisplayPrice}<span> / {product.monthlyBillingPeriod}</span></div>
                  <p>Recurring subscription. Cancel anytime.</p>
                  <button className="button button-lime" onClick={() => void handleCheckout("monthly")} disabled={busy}>
                    Choose monthly
                  </button>
                </div>
                <div className="pricing-option pricing-option-lifetime">
                  <div className="pricing-price">{product.lifetimeDisplayPrice}<span> {product.lifetimeBillingPeriod}</span></div>
                  <p>One payment for lifetime Pro access.</p>
                  <button className="button button-dark" onClick={() => void handleCheckout("lifetime")} disabled={busy}>
                    Choose lifetime
                  </button>
                </div>
              </div>
            </>
          )}
          <div className="pricing-secure"><ShieldCheck size={13} /> Secure checkout by Stripe</div>
        </div>
      </section>}

      {!isPro && <footer className="footer">
        <a className="brand brand-footer" href="#"><span className="brand-mark"><span /></span><span>ONG<span className="brand-light">FORMULAS</span></span></a>
        <span>Pipeline formulas. Made useful.</span>
        <span>© {new Date().getFullYear()} ONG Formulas</span>
      </footer>}

      {authOpen && (
        <div className="modal-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) setAuthOpen(false); }}>
          <section className="auth-modal" role="dialog" aria-modal="true" aria-labelledby="auth-title">
            <button className="modal-close" aria-label="Close dialog" onClick={() => setAuthOpen(false)}><X size={18} /></button>
            <span className="auth-icon"><LogIn size={19} /></span>
            <div className="section-kicker">YOUR FIELD TOOLBOX</div>
            <h2 id="auth-title">{authMode === "sign-in" ? "Welcome back." : "Create your account."}</h2>
            <p>{authMode === "sign-in" ? "Sign in to access your Pro calculators." : "Create an account to unlock and manage Pro."}</p>
            <form className="auth-form" onSubmit={(event) => void handleAuth(event)}>
              <label>Email address<input name="email" type="email" autoComplete="email" required placeholder="you@company.com" /></label>
              <label>Password<input name="password" type="password" autoComplete={authMode === "sign-in" ? "current-password" : "new-password"} required minLength={8} placeholder="At least 8 characters" /></label>
              {authError && <p className="auth-error" role="alert">{authError}</p>}
              {authNotice && <p className="auth-notice" role="status">{authNotice}</p>}
              <button className="button button-lime button-full" disabled={busy}>{busy ? "Please wait…" : authMode === "sign-in" ? "Sign in" : "Create account"} <ArrowRight size={16} /></button>
            </form>
            <div className="auth-switch">{authMode === "sign-in" ? "New to ONG Formulas?" : "Already have an account?"} <button onClick={() => { setAuthMode(authMode === "sign-in" ? "sign-up" : "sign-in"); setAuthError(""); setAuthNotice(""); }}>{authMode === "sign-in" ? "Create an account" : "Sign in"}</button></div>
            <div className="auth-security"><ShieldCheck size={14} /> Account security by Supabase</div>
          </section>
        </div>
      )}
    </main>
  );
}
