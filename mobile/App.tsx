import { useCallback, useEffect, useMemo, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  KeyboardAvoidingView,
  Linking,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { StatusBar } from "expo-status-bar";
import * as Print from "expo-print";
import * as Sharing from "expo-sharing";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import {
  calculators,
  formatOutput,
  getInitialInputs,
  validateCalculatorInputs,
  type CalculatorDefinition,
  type CalculatorId,
  type CalculatorInputs,
} from "../lib/calculators";
import { product } from "../lib/product";
import {
  fromDisplayValue,
  getUnitLabel,
  toDisplayValue,
  type UnitSystem,
} from "../lib/units";

type Account = { id: string; email: string | null };
type AuthMode = "sign-in" | "sign-up";

const colors = {
  ink: "#122126",
  dark: "#102026",
  muted: "#81908A",
  line: "#E5EBE5",
  paper: "#F6F8F3",
  white: "#FFFFFF",
  lime: "#B6ED72",
  green: "#4F7944",
};

const symbols = ["◉", "◌", "▦", "↗", "◷", "◎", "▱"];

function htmlEscape(value: string) {
  return value.replace(/[&<>"']/g, (character) => {
    const entities: Record<string, string> = {
      "&": "&amp;",
      "<": "&lt;",
      ">": "&gt;",
      '"': "&quot;",
      "'": "&#39;",
    };
    return entities[character];
  });
}

export default function App() {
  const supabase = useMemo<SupabaseClient | null>(() => {
    const url = process.env.EXPO_PUBLIC_SUPABASE_URL;
    const anonKey = process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY;
    if (!url || !anonKey) return null;
    return createClient(url, anonKey, {
      auth: {
        storage: AsyncStorage,
        autoRefreshToken: true,
        persistSession: true,
        detectSessionInUrl: false,
      },
    });
  }, []);
  const hasSupabaseConfig = Boolean(
    process.env.EXPO_PUBLIC_SUPABASE_URL && process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY,
  );

  const [selectedId, setSelectedId] = useState<CalculatorId>("pipe-capacity");
  const [inputs, setInputs] = useState<CalculatorInputs>(() => getInitialInputs(calculators[0]));
  const [unitSystem, setUnitSystem] = useState<UnitSystem>("us");
  const [account, setAccount] = useState<Account | null>(null);
  const [isPro, setIsPro] = useState(false);
  const [subscriptionStatus, setSubscriptionStatus] = useState("free");
  const [subscriptionPlan, setSubscriptionPlan] = useState<"monthly" | "lifetime" | null>(null);
  const [authVisible, setAuthVisible] = useState(false);
  const [authMode, setAuthMode] = useState<AuthMode>("sign-in");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [authMessage, setAuthMessage] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);

  const calculator =
    calculators.find((item) => item.id === selectedId) ?? calculators[0];
  const inputError = validateCalculatorInputs(calculator, inputs);
  const result = calculator.calculate(inputError ? getInitialInputs(calculator) : inputs);
  const isLocked = calculator.access === "pro" && !isPro;
  const hasBillingRecord = !["free", "signed_out", "not_configured"].includes(subscriptionStatus);

  const refreshAccess = useCallback(
    async (userId: string) => {
      if (!supabase) return;
      const { data, error } = await supabase
        .from("subscriptions")
        .select("status,plan_type")
        .eq("user_id", userId)
        .maybeSingle();
      if (error) {
        setNotice("Could not check Pro access. Your free tools are still available.");
        setIsPro(false);
        return;
      }
      const status = data?.status || "free";
      setSubscriptionStatus(status);
      setIsPro(status === "active" || status === "trialing");
      setSubscriptionPlan(data?.plan_type === "lifetime" ? "lifetime" : data ? "monthly" : null);
    },
    [supabase],
  );

  useEffect(() => {
    if (!supabase) return;
    let active = true;
    void supabase.auth.getUser().then(({ data, error }) => {
      if (!active) return;
      if (error) {
        setNotice("Could not verify the current account.");
        return;
      }
      const user = data.user ? { id: data.user.id, email: data.user.email || null } : null;
      setAccount(user);
      if (user) void refreshAccess(user.id);
    });
    const { data } = supabase.auth.onAuthStateChange((_event, session) => {
      const user = session?.user
        ? { id: session.user.id, email: session.user.email || null }
        : null;
      setAccount(user);
      if (user) {
        void refreshAccess(user.id);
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
  }, [refreshAccess, supabase]);

  const selectCalculator = (item: CalculatorDefinition) => {
    setSelectedId(item.id);
    setInputs(getInitialInputs(item));
  };

  const submitAuth = async () => {
    if (!supabase) {
      setAuthMessage("Add the Expo Supabase URL and anon key to enable accounts.");
      return;
    }
    setBusy(true);
    setAuthMessage("");
    try {
      const response =
        authMode === "sign-up"
          ? await supabase.auth.signUp({ email: email.trim(), password })
          : await supabase.auth.signInWithPassword({ email: email.trim(), password });
      if (response.error) throw response.error;
      if (authMode === "sign-up" && !response.data.session) {
        setAuthMessage("Check your inbox to confirm your email, then sign in here.");
      } else {
        setAuthVisible(false);
        setPassword("");
      }
    } catch (error) {
      setAuthMessage(error instanceof Error ? error.message : "Account request failed.");
    } finally {
      setBusy(false);
    }
  };

  const signOut = async () => {
    if (!supabase) return;
    const { error } = await supabase.auth.signOut();
    if (error) setNotice("Could not sign out. Please try again.");
  };

  const openWebsiteBilling = async () => {
    try {
      await Linking.openURL("https://ongformulas.com/#pricing");
    } catch {
      setNotice("Could not open ongformulas.com. Visit the website to manage Pro.");
    }
  };

  const exportPdf = async () => {
    const inputsHtml = calculator.fields
      .map(
        (item) =>
          `<tr><td>${htmlEscape(item.label)}</td><td>${toDisplayValue(inputs[item.id], item.unit, unitSystem).toLocaleString("en-US")} ${htmlEscape(getUnitLabel(item.unit, unitSystem))}</td></tr>`,
      )
      .join("");
    const stepsHtml = result.steps.map((step) => `<li>${htmlEscape(step)}</li>`).join("");
    const outputsHtml = result.outputs
      .map(
        (output) =>
          `<tr><td>${htmlEscape(output.label)}</td><td><strong>${htmlEscape(formatOutput(toDisplayValue(output.value, output.unit, unitSystem)))} ${htmlEscape(getUnitLabel(output.unit, unitSystem))}</strong></td></tr>`,
      )
      .join("");
    const html = `
      <!DOCTYPE html><html><head><meta name="viewport" content="width=device-width, initial-scale=1" />
      <style>
        body{font-family:Arial,sans-serif;color:#14262b;padding:28px;line-height:1.55}
        header{background:#102026;color:white;padding:22px;border-radius:8px;margin-bottom:24px}
        header small{color:#b6ed72;font-size:10px;letter-spacing:1px}
        h1{font-size:23px;margin:6px 0 0}
        h2{font-size:12px;letter-spacing:.8px;margin:24px 0 8px;color:#52675a}
        table{width:100%;border-collapse:collapse;font-size:12px}
        td{padding:9px 5px;border-bottom:1px solid #e6ebe7}
        td:last-child{text-align:right;font-family:monospace}
        .equation{box-sizing:border-box;max-width:100%;background:#f4f7ef;border-left:3px solid #91bd66;padding:13px;font-family:monospace;white-space:normal;overflow-wrap:anywhere;word-break:break-word}
        li{padding:5px 0;font-family:monospace;font-size:11px}
        .free-watermark{margin-top:24px;color:#7e8d83;font-size:9px;font-weight:600}
        footer{margin-top:30px;color:#7e8d83;font-size:9px}
      </style></head><body>
        <header><small>ONG FORMULAS / FIELD CALCULATION</small><h1>${htmlEscape(calculator.title)}</h1></header>
        <p>Generated ${htmlEscape(new Date().toLocaleString())}${unitSystem === "metric" ? " · Inputs/results in metric; formula and worked steps use US customary base values." : ""}</p>
        <h2>INPUTS</h2><table>${inputsHtml}</table>
        <h2>FORMULA</h2><div class="equation">${htmlEscape(result.equation)}</div>
        <h2>WORKED CALCULATION</h2><ol>${stepsHtml}</ol>
        <h2>RESULTS</h2><table>${outputsHtml}</table>
        ${result.note ? `<h2>NOTES</h2><p>${htmlEscape(result.note)}</p>` : ""}
        ${!isPro && calculator.access === "free" ? `<p class="free-watermark">Generated with ONG Formulas Free - Upgrade for unbranded reports.</p>` : ""}
        <footer>For planning and reference only. Confirm assumptions, units, and operating conditions independently. This report is not an engineering design or a substitute for applicable codes and qualified review.</footer>
      </body></html>`;

    setBusy(true);
    try {
      const { uri } = await Print.printToFileAsync({ html });
      if (await Sharing.isAvailableAsync()) {
        await Sharing.shareAsync(uri, { mimeType: "application/pdf", UTI: ".pdf" });
      } else {
        Alert.alert("PDF ready", `The calculation PDF was saved to ${uri}`);
      }
    } catch {
      setNotice("Could not create or share the PDF. Please try again.");
    } finally {
      setBusy(false);
    }
  };

  const setFieldValue = (id: string, unit: string, value: string) => {
    const parsed = fromDisplayValue(Number(value), unit, unitSystem);
    setInputs((previous) => ({ ...previous, [id]: Number.isFinite(parsed) ? parsed : 0 }));
  };

  return (
    <View style={styles.app}>
      <StatusBar style="light" />
      <ScrollView
        contentContainerStyle={styles.scrollContent}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
      >
        <View style={styles.header}>
          <View style={styles.brandRow}>
            <View style={styles.brandMark}><View style={styles.brandCore} /></View>
            <Text style={styles.brandText}>ONG<Text style={styles.brandLight}>FORMULAS</Text></Text>
          </View>
          {account ? (
            <Pressable style={styles.accountButton} onPress={() => void signOut()}>
              <Text style={styles.accountInitial}>{(account.email || "U").slice(0, 1).toUpperCase()}</Text>
            </Pressable>
          ) : (
            <Pressable style={styles.headerSignIn} onPress={() => { setAuthMode("sign-in"); setAuthMessage(""); setAuthVisible(true); }}>
              <Text style={styles.headerSignInText}>Sign in</Text>
            </Pressable>
          )}
        </View>

        <View style={styles.hero}>
          <View style={styles.heroEyebrow}><View style={styles.liveDot} /><Text style={styles.eyebrowText}>THE FIELD ENGINEER&apos;S TOOLKIT</Text></View>
          <Text style={styles.heroTitle}>Good calculations.{"\n"}<Text style={styles.heroHighlight}>Clear decisions.</Text></Text>
          <Text style={styles.heroDescription}>Pipeline formulas built for the work in front of you. Fast answers, visible math, ready for the field.</Text>
          <View style={styles.heroTagRow}>
            <Text style={styles.heroTag}>FORMULAS SHOWN</Text>
            <Text style={styles.heroTagDot}>·</Text>
            <Text style={styles.heroTag}>PDF REPORTS</Text>
            <Text style={styles.heroTagDot}>·</Text>
            <Text style={styles.heroTag}>FIELD READY</Text>
          </View>
        </View>

        {!hasSupabaseConfig && (
          <View style={styles.previewNotice}><Text style={styles.previewNoticeText}>Preview mode · Free tools and PDF exports work now. Add Supabase settings for sign-in and Pro access.</Text></View>
        )}
        {notice ? (
          <Pressable style={styles.noticeCard} onPress={() => setNotice("")}><Text style={styles.noticeText}>{notice}</Text><Text style={styles.dismiss}>×</Text></Pressable>
        ) : null}

        <View style={styles.sectionHeader}>
          <View><Text style={styles.sectionEyebrow}>TOOLBOX</Text><Text style={styles.sectionTitle}>Calculators</Text></View>
          <Text style={styles.calculatorCount}>{String(calculators.length).padStart(2, "0")} TOOLS</Text>
        </View>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.toolRail}>
          {calculators.map((item, index) => {
            const active = selectedId === item.id;
            const locked = item.access === "pro" && !isPro;
            return (
              <Pressable key={item.id} onPress={() => selectCalculator(item)} style={[styles.toolChip, active && styles.toolChipActive]}>
                <Text style={[styles.toolSymbol, active && styles.toolSymbolActive]}>{symbols[index % symbols.length]}</Text>
                <Text style={[styles.toolChipLabel, active && styles.toolChipLabelActive]} numberOfLines={1}>{item.title}</Text>
                {locked && <Text style={styles.toolLock}>PRO</Text>}
              </Pressable>
            );
          })}
        </ScrollView>

        <View style={styles.calcHeader}>
          <View style={styles.calcHeaderIcon}><Text style={styles.calcHeaderSymbol}>{symbols[calculators.indexOf(calculator) % symbols.length]}</Text></View>
          <View style={styles.calcHeaderText}>
            <Text style={styles.calcCategory}>{calculator.category.toUpperCase()} · {calculator.access.toUpperCase()}</Text>
            <Text style={styles.calcTitle}>{calculator.title}</Text>
            <Text style={styles.calcDescription}>{calculator.description}</Text>
          </View>
        </View>

        <View style={styles.unitToggle}>
          <Text style={styles.unitToggleLabel}>DISPLAY UNITS</Text>
          <View style={styles.unitToggleButtons}>
            <Pressable
              accessibilityRole="button"
              accessibilityState={{ selected: unitSystem === "us" }}
              style={[styles.unitToggleButton, unitSystem === "us" && styles.unitToggleButtonActive]}
              onPress={() => setUnitSystem("us")}
            >
              <Text style={[styles.unitToggleButtonText, unitSystem === "us" && styles.unitToggleButtonTextActive]}>US</Text>
            </Pressable>
            <Pressable
              accessibilityRole="button"
              accessibilityState={{ selected: unitSystem === "metric" }}
              style={[styles.unitToggleButton, unitSystem === "metric" && styles.unitToggleButtonActive]}
              onPress={() => setUnitSystem("metric")}
            >
              <Text style={[styles.unitToggleButtonText, unitSystem === "metric" && styles.unitToggleButtonTextActive]}>Metric/SI</Text>
            </Pressable>
          </View>
        </View>

        <View style={styles.panel}>
          <View style={styles.panelHeading}>
            <View><Text style={styles.panelEyebrow}>YOUR INPUTS</Text><Text style={styles.panelTitle}>{isLocked ? "Pro tool" : "Enter your values"}</Text></View>
            {!isLocked && <Text style={styles.fieldCount}>{calculator.fields.length} FIELDS</Text>}
          </View>
          {isLocked ? (
            <View style={styles.lockedBox}>
              <View style={styles.lockBadge}><Text style={styles.lockGlyph}>✦</Text></View>
              <Text style={styles.lockedTitle}>Built for the next step.</Text>
              <Text style={styles.lockedCopy}>This advanced calculator is part of Pro. Sign in with your website account to check access.</Text>
              {account ? (
                <Pressable style={styles.primaryButton} onPress={() => void openWebsiteBilling()}>
                  <Text style={styles.primaryButtonText}>Get Pro on ongformulas.com  ↗</Text>
                </Pressable>
              ) : (
                <Pressable style={styles.primaryButton} onPress={() => { setAuthMode("sign-in"); setAuthMessage(""); setAuthVisible(true); }}>
                  <Text style={styles.primaryButtonText}>Sign in to your account  →</Text>
                </Pressable>
              )}
              <Text style={styles.billingNote}>Subscriptions are managed securely on the website.</Text>
            </View>
          ) : (
            <>
              {calculator.fields.map((item) => (
                <View key={item.id} style={styles.inputField}>
                  <Text style={styles.inputLabel}>{item.label}</Text>
                  <View style={styles.inputShell}>
                    <TextInput
                      accessibilityLabel={`${item.label}, ${getUnitLabel(item.unit, unitSystem)}`}
                      keyboardType="decimal-pad"
                      value={String(toDisplayValue(inputs[item.id] ?? item.defaultValue, item.unit, unitSystem))}
                      onChangeText={(text) => setFieldValue(item.id, item.unit, text)}
                      style={styles.numberInput}
                    />
                    <Text style={styles.inputUnit}>{getUnitLabel(item.unit, unitSystem)}</Text>
                  </View>
                </View>
              ))}
              <Text style={styles.unitsHint}>{unitSystem === "metric" ? "Values display in metric units; calculations retain US customary base units." : "All values use US customary units unless labeled otherwise."}</Text>
            </>
          )}
        </View>

        <View style={styles.panel}>
          <View style={styles.panelHeading}>
            <View><Text style={styles.panelEyebrow}>CALCULATION OUTPUT</Text><Text style={styles.panelTitle}>Your result</Text></View>
            {!isLocked && <View style={styles.livePill}><View style={styles.liveDotSmall} /><Text style={styles.liveText}>LIVE</Text></View>}
          </View>
          {isLocked ? (
            <View style={styles.resultLocked}><Text style={styles.resultLockedIcon}>▧</Text><Text style={styles.resultLockedText}>Unlock this tool to enter values and calculate results.</Text></View>
          ) : inputError ? (
            <Text style={styles.inputError}>{inputError}</Text>
          ) : (
            <>
              {result.outputs.map((output, index) => (
                <View key={`${output.label}-${index}`} style={styles.resultRow}>
                  <Text style={styles.resultLabel}>{output.label}</Text>
                  <Text style={[styles.resultValue, index === 0 && styles.resultValuePrimary]}>{formatOutput(toDisplayValue(output.value, output.unit, unitSystem))} <Text style={styles.resultUnit}>{getUnitLabel(output.unit, unitSystem)}</Text></Text>
                </View>
              ))}
              <Pressable style={[styles.exportButton, busy && styles.buttonDisabled]} disabled={busy || Boolean(inputError)} onPress={() => void exportPdf()}>
                {busy ? <ActivityIndicator color={colors.white} /> : <Text style={styles.exportButtonText}>↓   Export calculation PDF</Text>}
              </Pressable>
              <Text style={styles.pdfHint}>{!isPro && calculator.access === "free" ? "Free report includes an ONG Formulas watermark; Pro exports are unbranded." : "Includes inputs, formulas, worked steps &amp; results"}</Text>
            </>
          )}
        </View>

        <View style={styles.panel}>
          <View style={styles.panelHeading}>
            <View><Text style={styles.panelEyebrow}>SHOW YOUR WORK</Text><Text style={styles.panelTitle}>How it&apos;s calculated</Text></View>
            <Text style={styles.formulaSpark}>✳</Text>
          </View>
          <View style={styles.equationBox}>
            <Text style={styles.equationLabel}>EQUATION</Text>
            <Text style={styles.equationText}>{result.equation}</Text>
          </View>
          {isLocked ? (
            <Text style={styles.lockedFormulaNote}>Unlock this calculator to see its worked calculation and results.</Text>
          ) : inputError ? (
            <Text style={styles.inputError}>{inputError}</Text>
          ) : (
            result.steps.map((step, index) => (
              <View key={step} style={styles.stepRow}>
                <Text style={styles.stepNumber}>{String(index + 1).padStart(2, "0")}</Text>
                <Text style={styles.stepText}>{step}</Text>
              </View>
            ))
          )}
          {result.note && <Text style={styles.formulaNote}>{result.note}</Text>}
          {unitSystem === "metric" && <Text style={styles.unitsHint}>Equation and worked steps use US customary base units.</Text>}
        </View>

        {account && !isPro && subscriptionStatus !== "free" ? (
          <View style={styles.subscriptionNotice}><Text style={styles.subscriptionNoticeText}>Subscription status: {subscriptionStatus}</Text></View>
        ) : null}

        <View style={styles.proCard}>
          <Text style={styles.proEyebrow}>ONG FORMULAS PRO</Text>
          <Text style={styles.proTitle}>More power in your pocket.</Text>
          <Text style={styles.proDescription}>Hydraulics, pig tracking, and pipeline engineering estimates—wherever the line takes you.</Text>
          <View style={styles.proFeatures}>
            <Text style={styles.proFeature}>✓  Gas, liquid flow &amp; pressure loss</Text>
            <Text style={styles.proFeature}>✓  Pipe material and coating estimates</Text>
            <Text style={styles.proFeature}>✓  Pig tracking, trap sizing &amp; PDF reports</Text>
          </View>
          {isPro && subscriptionPlan === "lifetime" ? (
            <Text style={styles.billingNote}>Lifetime Pro access is active.</Text>
          ) : (
            <>
              <Pressable style={styles.proButton} onPress={() => void openWebsiteBilling()}>
                <Text style={styles.proButtonText}>{hasBillingRecord && subscriptionPlan !== "lifetime" ? "Manage monthly plan on the website" : `View ${product.monthlyDisplayPrice}/month or ${product.lifetimeDisplayPrice} lifetime on the website  ↗`}</Text>
              </Pressable>
              <Text style={styles.billingNote}>Website payments are processed securely by Stripe.</Text>
            </>
          )}
        </View>

        <View style={styles.disclaimer}>
          <Text style={styles.disclaimerMark}>ⓘ</Text>
          <Text style={styles.disclaimerText}>For planning and reference only. Verify results against project specifications, operating conditions, applicable codes, and qualified engineering review.</Text>
        </View>
        <Text style={styles.footer}>ONG FORMULAS  ·  PIPELINE FORMULAS, MADE USEFUL</Text>
      </ScrollView>

      <Modal visible={authVisible} animationType="slide" transparent onRequestClose={() => setAuthVisible(false)}>
        <KeyboardAvoidingView style={styles.modalBackdrop} behavior={Platform.OS === "ios" ? "padding" : undefined}>
          <View style={styles.authSheet}>
            <View style={styles.modalHandle} />
            <Pressable style={styles.modalClose} onPress={() => setAuthVisible(false)}><Text style={styles.modalCloseText}>×</Text></Pressable>
            <Text style={styles.panelEyebrow}>YOUR FIELD TOOLBOX</Text>
            <Text style={styles.authTitle}>{authMode === "sign-in" ? "Welcome back." : "Create your account."}</Text>
            <Text style={styles.authCopy}>{authMode === "sign-in" ? "Sign in to sync your Pro access." : "Create an account to unlock and manage Pro."}</Text>
            <Text style={styles.inputLabel}>Email address</Text>
            <TextInput
              autoCapitalize="none"
              autoComplete="email"
              keyboardType="email-address"
              value={email}
              onChangeText={setEmail}
              placeholder="you@company.com"
              placeholderTextColor="#A0AAA4"
              style={styles.authInput}
            />
            <Text style={styles.inputLabel}>Password</Text>
            <TextInput
              autoCapitalize="none"
              autoComplete={authMode === "sign-in" ? "current-password" : "new-password"}
              secureTextEntry
              value={password}
              onChangeText={setPassword}
              placeholder="At least 8 characters"
              placeholderTextColor="#A0AAA4"
              style={styles.authInput}
            />
            {authMessage ? <Text style={styles.authMessage}>{authMessage}</Text> : null}
            <Pressable style={[styles.primaryButton, busy && styles.buttonDisabled]} onPress={() => void submitAuth()} disabled={busy}>
              {busy ? <ActivityIndicator color={colors.ink} /> : <Text style={styles.primaryButtonText}>{authMode === "sign-in" ? "Sign in" : "Create account"}  →</Text>}
            </Pressable>
            <Pressable onPress={() => { setAuthMode(authMode === "sign-in" ? "sign-up" : "sign-in"); setAuthMessage(""); }}>
              <Text style={styles.authSwitch}>{authMode === "sign-in" ? "New here? Create an account" : "Already have an account? Sign in"}</Text>
            </Pressable>
            <Text style={styles.authSecurity}>Account security by Supabase</Text>
          </View>
        </KeyboardAvoidingView>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  app: { flex: 1, backgroundColor: colors.paper },
  scrollContent: { paddingBottom: 34 },
  header: { paddingTop: Platform.OS === "android" ? 37 : 57, paddingBottom: 15, paddingHorizontal: 20, backgroundColor: colors.dark, flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  brandRow: { flexDirection: "row", alignItems: "center", gap: 9 },
  brandMark: { width: 25, height: 25, borderWidth: 2, borderColor: "#B6C7BB", borderRadius: 14, alignItems: "center", justifyContent: "center" },
  brandCore: { width: 8, height: 8, borderRadius: 5, backgroundColor: colors.lime },
  brandText: { color: colors.white, fontSize: 13, fontWeight: "800", letterSpacing: -0.5 },
  brandLight: { color: "#AEBDB7", fontWeight: "500" },
  accountButton: { width: 34, height: 34, borderRadius: 17, backgroundColor: "#33494A", alignItems: "center", justifyContent: "center" },
  accountInitial: { color: colors.lime, fontWeight: "700" },
  headerSignIn: { borderWidth: 1, borderColor: "#50635D", paddingVertical: 8, paddingHorizontal: 12, borderRadius: 6 },
  headerSignInText: { color: colors.white, fontSize: 11, fontWeight: "600" },
  hero: { padding: 22, paddingTop: 16, backgroundColor: colors.dark },
  heroEyebrow: { flexDirection: "row", alignItems: "center", gap: 8, marginBottom: 14 },
  liveDot: { height: 7, width: 7, borderRadius: 4, backgroundColor: colors.lime },
  eyebrowText: { fontSize: 8, color: "#A9BBB1", letterSpacing: 1.1 },
  heroTitle: { fontSize: 34, lineHeight: 39, letterSpacing: -1.6, fontWeight: "700", color: "#F6F8F4" },
  heroHighlight: { color: colors.lime },
  heroDescription: { color: "#AAB9B4", fontSize: 12, lineHeight: 19, marginTop: 10, maxWidth: 360 },
  heroTagRow: { flexDirection: "row", gap: 7, alignItems: "center", marginTop: 17 },
  heroTag: { color: "#AFC0B7", fontSize: 7, letterSpacing: 0.6 },
  heroTagDot: { color: colors.lime, fontSize: 14 },
  previewNotice: { backgroundColor: "#F0F5E8", borderColor: "#DEE9D1", borderWidth: 1, marginHorizontal: 16, marginTop: 14, padding: 10, borderRadius: 6 },
  previewNoticeText: { color: "#647550", fontSize: 10, lineHeight: 15 },
  noticeCard: { marginHorizontal: 16, marginTop: 12, borderRadius: 6, backgroundColor: "#FFF7E4", borderColor: "#F0E2BE", borderWidth: 1, padding: 10, flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
  noticeText: { color: "#715D32", fontSize: 10, flex: 1, paddingRight: 8 },
  dismiss: { color: "#715D32", fontSize: 20 },
  sectionHeader: { paddingHorizontal: 20, paddingTop: 24, paddingBottom: 12, flexDirection: "row", alignItems: "flex-end", justifyContent: "space-between" },
  sectionEyebrow: { color: "#92A098", fontSize: 8, letterSpacing: 1 },
  sectionTitle: { color: colors.ink, fontSize: 19, fontWeight: "700", letterSpacing: -0.6, marginTop: 3 },
  calculatorCount: { color: "#89968F", backgroundColor: "#EDF1E9", paddingHorizontal: 7, paddingVertical: 5, borderRadius: 4, fontSize: 8, letterSpacing: 0.5 },
  toolRail: { paddingHorizontal: 16, gap: 8, paddingBottom: 4 },
  toolChip: { maxWidth: 158, height: 38, flexDirection: "row", alignItems: "center", gap: 7, paddingHorizontal: 10, borderRadius: 6, borderWidth: 1, borderColor: colors.line, backgroundColor: colors.white },
  toolChipActive: { backgroundColor: "#EDF4E8", borderColor: "#DBE9D1" },
  toolSymbol: { color: "#79917E", fontSize: 14, fontWeight: "700" },
  toolSymbolActive: { color: "#4F7944" },
  toolChipLabel: { color: "#60706A", fontSize: 9, fontWeight: "600", flexShrink: 1 },
  toolChipLabelActive: { color: "#345B3A" },
  toolLock: { color: "#A28C54", fontSize: 7, fontWeight: "700" },
  calcHeader: { paddingHorizontal: 20, paddingTop: 22, paddingBottom: 13, flexDirection: "row", alignItems: "center", gap: 11 },
  calcHeaderIcon: { height: 42, width: 42, borderRadius: 8, backgroundColor: "#E8F1E1", alignItems: "center", justifyContent: "center" },
  calcHeaderSymbol: { fontSize: 20, color: "#52764A" },
  calcHeaderText: { flex: 1 },
  calcCategory: { color: "#8C9A91", fontSize: 8, letterSpacing: 0.7 },
  calcTitle: { color: colors.ink, fontSize: 17, fontWeight: "700", letterSpacing: -0.4, marginTop: 3 },
  calcDescription: { color: "#87938D", fontSize: 9, lineHeight: 14, marginTop: 3 },
  unitToggle: { marginHorizontal: 16, marginTop: 4, padding: 11, borderWidth: 1, borderColor: colors.line, borderRadius: 6, backgroundColor: colors.white, flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  unitToggleLabel: { color: "#829087", fontSize: 8, letterSpacing: 0.8, fontWeight: "700" },
  unitToggleButtons: { flexDirection: "row", gap: 5 },
  unitToggleButton: { minHeight: 32, paddingHorizontal: 11, borderWidth: 1, borderColor: colors.line, borderRadius: 5, justifyContent: "center" },
  unitToggleButtonActive: { backgroundColor: colors.dark, borderColor: colors.dark },
  unitToggleButtonText: { color: colors.ink, fontSize: 10, fontWeight: "600" },
  unitToggleButtonTextActive: { color: colors.white },
  panel: { backgroundColor: colors.white, borderWidth: 1, borderColor: colors.line, borderRadius: 8, marginHorizontal: 16, marginTop: 10, padding: 16 },
  panelHeading: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginBottom: 13 },
  panelEyebrow: { color: "#96A29B", fontSize: 8, letterSpacing: 1 },
  panelTitle: { color: colors.ink, fontSize: 14, fontWeight: "700", marginTop: 3 },
  fieldCount: { color: "#96A29B", fontSize: 8, letterSpacing: 0.4 },
  inputField: { marginTop: 9 },
  inputLabel: { color: "#687770", fontSize: 9, marginBottom: 5 },
  inputShell: { height: 40, borderWidth: 1, borderColor: "#E2E9E3", backgroundColor: "#FCFDFB", borderRadius: 5, flexDirection: "row", alignItems: "center" },
  numberInput: { flex: 1, color: "#24383A", fontSize: 12, paddingHorizontal: 10, paddingVertical: 0 },
  inputUnit: { color: "#88968E", fontSize: 9, paddingHorizontal: 10, borderLeftWidth: 1, borderLeftColor: "#E5EBE5" },
  unitsHint: { color: "#9AA59E", fontSize: 8, marginTop: 13, lineHeight: 13 },
  livePill: { backgroundColor: "#F1F7E9", paddingHorizontal: 7, paddingVertical: 5, borderRadius: 12, flexDirection: "row", alignItems: "center", gap: 5 },
  liveDotSmall: { width: 5, height: 5, borderRadius: 3, backgroundColor: "#8CBD5C" },
  liveText: { color: "#759258", fontSize: 8, letterSpacing: 0.4 },
  resultRow: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", minHeight: 38, borderTopWidth: 1, borderTopColor: "#EDF1EC", gap: 10 },
  resultLabel: { color: "#74817A", fontSize: 10, flex: 1 },
  resultValue: { color: "#3D5148", fontSize: 11, textAlign: "right", fontWeight: "600" },
  resultValuePrimary: { color: "#2F6848", fontSize: 14 },
  resultUnit: { color: "#89968F", fontSize: 9, fontWeight: "400" },
  exportButton: { marginTop: 13, backgroundColor: colors.dark, height: 41, alignItems: "center", justifyContent: "center", borderRadius: 6 },
  exportButtonText: { color: colors.white, fontSize: 10, fontWeight: "700" },
  pdfHint: { textAlign: "center", color: "#99A49D", fontSize: 8, marginTop: 9 },
  buttonDisabled: { opacity: 0.6 },
  lockedBox: { alignItems: "center", paddingVertical: 11 },
  lockBadge: { height: 42, width: 42, borderRadius: 22, backgroundColor: "#F5F1E2", alignItems: "center", justifyContent: "center" },
  lockGlyph: { color: "#A68D47", fontSize: 22 },
  lockedTitle: { color: colors.ink, fontSize: 16, fontWeight: "700", marginTop: 10 },
  lockedCopy: { textAlign: "center", color: "#87938D", fontSize: 10, lineHeight: 16, marginTop: 6, marginBottom: 12, maxWidth: 300 },
  primaryButton: { width: "100%", height: 42, backgroundColor: colors.lime, alignItems: "center", justifyContent: "center", borderRadius: 6 },
  primaryButtonText: { color: "#233425", fontWeight: "700", fontSize: 10 },
  billingNote: { color: "#9AA59E", fontSize: 8, marginTop: 9, textAlign: "center" },
  resultLocked: { minHeight: 124, alignItems: "center", justifyContent: "center" },
  resultLockedIcon: { color: "#A2ACA5", fontSize: 25 },
  resultLockedText: { color: "#98A39D", fontSize: 9, textAlign: "center", lineHeight: 14, maxWidth: 220, marginTop: 7 },
  inputError: { color: "#A74343", backgroundColor: "#FFF2F0", borderRadius: 5, padding: 10, fontSize: 10, lineHeight: 15 },
  formulaSpark: { color: "#7A9C5C", fontSize: 18 },
  equationBox: { backgroundColor: "#F6F8F3", borderLeftWidth: 2, borderLeftColor: "#91BD66", borderTopRightRadius: 4, borderBottomRightRadius: 4, padding: 11, marginBottom: 8 },
  equationLabel: { color: "#85928A", fontSize: 8, letterSpacing: 0.7 },
  equationText: { color: "#3F5E49", fontSize: 10, lineHeight: 16, marginTop: 5, fontFamily: Platform.OS === "ios" ? "Menlo" : "monospace" },
  stepRow: { flexDirection: "row", gap: 10, paddingVertical: 9, borderBottomWidth: 1, borderBottomColor: "#F0F2EF" },
  stepNumber: { color: "#A2ADA5", fontSize: 9, paddingTop: 1, fontFamily: Platform.OS === "ios" ? "Menlo" : "monospace" },
  stepText: { flex: 1, color: "#596A61", fontSize: 9, lineHeight: 15, fontFamily: Platform.OS === "ios" ? "Menlo" : "monospace" },
  lockedFormulaNote: { color: "#8C9891", fontSize: 9, lineHeight: 15, paddingVertical: 10 },
  formulaNote: { color: "#7D897F", fontSize: 9, lineHeight: 14, backgroundColor: "#F8FAF5", padding: 9, borderRadius: 4, marginTop: 9 },
  subscriptionNotice: { marginHorizontal: 16, marginTop: 10, padding: 10, backgroundColor: "#FFF6E1", borderRadius: 5 },
  subscriptionNoticeText: { color: "#785F2C", fontSize: 9 },
  proCard: { marginHorizontal: 16, marginTop: 18, backgroundColor: colors.dark, padding: 18, borderRadius: 8 },
  proEyebrow: { color: colors.lime, fontSize: 8, letterSpacing: 1.1 },
  proTitle: { color: colors.white, fontSize: 19, lineHeight: 25, fontWeight: "700", letterSpacing: -0.5, marginTop: 8 },
  proDescription: { color: "#A9B8B2", fontSize: 10, lineHeight: 16, marginTop: 5 },
  proFeatures: { marginTop: 14, gap: 9 },
  proFeature: { color: "#D2DED5", fontSize: 9 },
  proButton: { backgroundColor: colors.lime, height: 42, justifyContent: "center", alignItems: "center", borderRadius: 6, marginTop: 17 },
  proButtonText: { color: "#253626", fontSize: 10, fontWeight: "700" },
  disclaimer: { flexDirection: "row", gap: 8, marginHorizontal: 20, marginTop: 16 },
  disclaimerMark: { color: "#88A17B", fontSize: 13 },
  disclaimerText: { color: "#939F98", fontSize: 8, lineHeight: 13, flex: 1 },
  footer: { color: "#9AA69F", fontSize: 8, letterSpacing: 0.7, textAlign: "center", marginTop: 22 },
  modalBackdrop: { flex: 1, justifyContent: "flex-end", backgroundColor: "#07131799" },
  authSheet: { backgroundColor: colors.white, borderTopLeftRadius: 16, borderTopRightRadius: 16, paddingHorizontal: 22, paddingTop: 12, paddingBottom: Platform.OS === "ios" ? 36 : 24 },
  modalHandle: { width: 39, height: 4, borderRadius: 2, backgroundColor: "#D8E0D9", alignSelf: "center", marginBottom: 18 },
  modalClose: { position: "absolute", top: 10, right: 19, zIndex: 2, padding: 4 },
  modalCloseText: { color: "#829089", fontSize: 25 },
  authTitle: { color: colors.ink, fontSize: 23, fontWeight: "700", marginTop: 6 },
  authCopy: { color: "#87938D", fontSize: 10, lineHeight: 16, marginTop: 4, marginBottom: 17 },
  authInput: { height: 42, borderWidth: 1, borderColor: "#E1E8E2", borderRadius: 5, paddingHorizontal: 10, fontSize: 11, color: colors.ink, marginBottom: 13 },
  authMessage: { color: "#A74343", fontSize: 9, lineHeight: 14, marginBottom: 10 },
  authSwitch: { textAlign: "center", color: "#5F8249", fontSize: 9, fontWeight: "700", paddingVertical: 15 },
  authSecurity: { color: "#9BA69F", fontSize: 8, textAlign: "center" },
});
