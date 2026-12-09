import { Document, Page, StyleSheet, Text, View } from "@react-pdf/renderer";
import { formatCurrency, type Currency } from "../../lib/currency";
import type { FreelancerProfile } from "../settings/db";
import { formatPdfDate, pdfText, type PdfLanguage } from "./i18n";
import { FONT_DISPLAY, FONT_MONO, FONT_SANS, registerPdfFonts } from "./fonts";

registerPdfFonts();

const color = { white: "#ffffff", ink: "#172528", soft: "#465b60", accent: "#16596a", accentLight: "#e9f3f4", line: "#d6e1e3" };

const styles = StyleSheet.create({
  page: { padding: 44, backgroundColor: color.white, color: color.ink, fontFamily: FONT_SANS, fontSize: 10 },
  header: { flexDirection: "row", gap: 17 },
  titleBlock: { flex: 1, gap: 5 },
  title: { fontFamily: FONT_DISPLAY, fontSize: 28, fontWeight: 700 },
  subtitle: { fontSize: 11, color: color.soft },
  metadata: { width: 162, borderLeftWidth: 1, borderLeftColor: color.line, paddingLeft: 13, gap: 4 },
  metadataLabel: { color: color.accent, fontWeight: 600 },
  metadataText: { fontSize: 9, color: color.soft },
  mono: { fontFamily: FONT_MONO, fontSize: 8 },
  identity: { marginTop: 20, flexDirection: "row", gap: 20 },
  column: { flex: 1, gap: 2 },
  label: { color: color.soft, fontSize: 9, fontWeight: 600 },
  strong: { fontWeight: 600, fontSize: 11 },
  detail: { color: color.soft, fontSize: 9.5 },
  amountBox: { marginTop: 22, padding: 12, backgroundColor: color.accentLight, gap: 3 },
  amountValue: { fontFamily: FONT_DISPLAY, color: color.accent, fontSize: 24, fontWeight: 700 },
  rows: { marginTop: 18, gap: 6 },
  row: { flexDirection: "row", justifyContent: "space-between", gap: 12, borderBottomWidth: 0.6, borderBottomColor: color.line, paddingBottom: 6 },
  rowLabel: { flex: 1, color: color.soft },
  rowValue: { fontFamily: FONT_MONO, fontSize: 9, textAlign: "right" },
});

export interface ReceiptDocumentProps {
  receiptNumber: string;
  quoteNumber: string;
  freelancer: FreelancerProfile;
  clientName: string;
  projectName: string;
  currency: Currency;
  total: number;
  amountReceived: number;
  /** Suma de pagos anteriores de esta cotización (0 si es el primero). */
  previouslyPaid?: number;
  paymentDate: Date;
  paymentMethod: string;
  language?: PdfLanguage;
}

export function ReceiptDocument(p: ReceiptDocumentProps) {
  const money = (amount: number) => formatCurrency(amount, p.currency);
  const lang = p.language ?? "es";
  const t = pdfText(lang);
  const fmtDate = (d: Date) => formatPdfDate(d, lang);
  // Centavos enteros para no arrastrar error de coma flotante.
  const pending = Math.max(0, Math.round(p.total * 100) - Math.round((p.previouslyPaid ?? 0) * 100) - Math.round(p.amountReceived * 100)) / 100;
  const f = p.freelancer;
  const details = [f.tagline, f.email, f.phone, f.portfolio].map((v) => v.trim()).filter(Boolean);
  const method = p.paymentMethod.trim();

  return (
    <Document title={`${t.receipt} ${p.receiptNumber}`} author={f.name.trim() || undefined} language={t.docLang} creationDate={p.paymentDate}>
      <Page size="LETTER" style={styles.page}>
        <View style={styles.header}>
          <View style={styles.titleBlock}>
            <Text style={styles.title}>{t.receiptTitle}</Text>
            <Text style={styles.subtitle}>{t.receivedFrom} {p.clientName}</Text>
          </View>
          <View style={styles.metadata}>
            <Text style={styles.metadataLabel}>{t.receipt}</Text>
            <Text style={styles.mono}>{p.receiptNumber}</Text>
            <Text style={styles.metadataText}>{t.paymentDate}: {fmtDate(p.paymentDate)}</Text>
            <Text style={styles.metadataText}>{t.quote} {p.quoteNumber}</Text>
          </View>
        </View>

        <View style={styles.identity}>
          <View style={styles.column}>
            <Text style={styles.label}>{t.issuedByReceipt}</Text>
            {f.name.trim() && <Text style={styles.strong}>{f.name.trim()}</Text>}
            {details.map((d) => <Text key={d} style={styles.detail}>{d}</Text>)}
          </View>
          <View style={styles.column}>
            <Text style={styles.label}>{t.client}</Text>
            <Text style={styles.strong}>{p.clientName}</Text>
          </View>
        </View>

        <View style={styles.amountBox}>
          <Text style={styles.label}>{t.amountReceived} · {p.currency}</Text>
          <Text style={styles.amountValue}>{money(p.amountReceived)}</Text>
        </View>

        <View style={styles.rows}>
          <Row label={t.concept} value={p.projectName} />
          <Row label={t.quoteTotal} value={money(p.total)} />
          {!!p.previouslyPaid && <Row label={t.previousPayments} value={money(p.previouslyPaid)} />}
          <Row label={t.amountReceived} value={money(p.amountReceived)} />
          <Row label={t.pendingBalance} value={money(pending)} />
          {method && <Row label={t.paymentMethod} value={method} />}
          <Row label={t.paymentDate} value={fmtDate(p.paymentDate)} />
        </View>
      </Page>
    </Document>
  );
}

function Row({ label, value }: { label: string; value: string }) {
  return (
    <View style={styles.row}>
      <Text style={styles.rowLabel}>{label}</Text>
      <Text style={styles.rowValue}>{value}</Text>
    </View>
  );
}
