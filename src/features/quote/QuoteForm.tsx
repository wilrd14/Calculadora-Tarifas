import { useEffect, useId, useRef, useState, type ChangeEvent } from "react";
import { FormProvider, get, useFieldArray, useForm, useWatch, type FieldErrors } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import {
  defaultQuoteFormValues,
  quoteFormSchema,
  type QuoteFormInput,
  type QuoteFormValues,
} from "./schema";
import { normalizeMultipliers, type ComplexityMultiplier } from "./complexityMultipliers";
import { PROJECT_ARCHETYPES, archetypeItemsFor, translateArchetypeItemName } from "./archetypes";
import {
  DEFAULT_ESTIMATED_DELIVERY,
  DEFAULT_ESTIMATED_DELIVERY_EN,
  DEFAULT_PAYMENT_TERMS,
  DEFAULT_PAYMENT_TERMS_EN,
} from "../pdf/quoteConditions";
import {
  FormField,
  SectionHeading,
  inputClassName,
} from "../../components/FormField";
import { CURRENCIES, type Currency } from "../../lib/currency";
import { LANGUAGES, LANGUAGE_LABELS } from "../pdf/i18n";
import { ProjectTypeField } from "../../components/ProjectTypeField";
import { QuoteItemsField } from "../../components/QuoteItemsField";
import { QuoteTemplates } from "../templates/QuoteTemplates";
import type { QuoteTemplate } from "../templates/db";
import { AdditionalChargesField } from "../../components/AdditionalChargesField";
import { QuotePaymentSchedule, QuotePreview, QuoteScopeReference } from "../../components/QuotePreview";
import type { PreparedQuotePdf } from "../pdf/generateQuotePdf";
import { QuotePdfDialog } from "./QuotePdfDialog";
import type { Client } from "../clients/db";
import { exchangeRateFormat, type ExchangeRateSnapshot } from "../../lib/exchangeRate";

const quoteStages = ["Proyecto", "Alcance", "Precio", "Condiciones"] as const;

const rateRefreshIntervalMs = 15 * 60 * 1000;
let lastAutomaticRefresh = 0;

type PdfStatus =
  | { kind: "idle" }
  | { kind: "preparing" }
  | { kind: "success"; path: string }
  | { kind: "error"; message: string };

interface QuoteFormProps {
  /** Valores iniciales al duplicar una cotización del historial. */
  initialValues?: QuoteFormInput;
  active: boolean;
  onDraftChange?: (values: QuoteFormInput) => void;
}

/**
 * Formulario de cotización: cliente/proyecto, ítems, tarifa, cargos
 * adicionales, descuento y condiciones, con vista previa del total en
 * tiempo real. Al enviarlo, genera el PDF, lo guarda en
 * `Documentos/Cotizaciones` y registra la cotización en el historial.
 */
export function QuoteForm({ initialValues, active, onDraftChange }: QuoteFormProps) {
  const id = useId();
  const [stage, setStage] = useState(0);
  const editor = useRef<HTMLDivElement>(null);
  const stageFocus = useRef<FieldErrors<QuoteFormInput> | "panel" | null>(null);
  const [invalidAttempt, setInvalidAttempt] = useState(0);
  const defaultsLoaded = useRef(Boolean(initialValues));
  // Último texto puesto automáticamente desde Configuración en cada campo, para distinguirlo de una edición manual.
  const autoFilled = useRef({ paymentMethods: "", transferDetails: "" });
  const draftDirty = useRef(false);
  const draftHasEdits = useRef(false);
  const conversionBase = useRef<{ amount: number; currency: Currency } | null>(null);
  // Cuentas de transferencia guardadas en Configuración, para cambiar la de la cotización al cambiar de moneda.
  const savedAccounts = useRef<Record<Currency, string>>({ DOP: "", USD: "" });
  const [pendingTemplate, setPendingTemplate] = useState<(typeof PROJECT_ARCHETYPES)[number] | null>(null);
  // Arquetipos integrados solo para instalaciones existentes; instalaciones nuevas arrancan sin ellos.
  const builtinArchetypes = useRef(false);
  const form = useForm<QuoteFormInput, unknown, QuoteFormValues>({
    resolver: zodResolver(quoteFormSchema),
    defaultValues: initialValues ?? defaultQuoteFormValues,
    mode: "onBlur",
    shouldFocusError: false,
  });

  const {
    register,
    handleSubmit,
    setValue,
    subscribe,
    getValues,
    getFieldState,
    formState: { errors },
  } = form;

  // Única instancia de useFieldArray para "items" — se pasa a
  // QuoteItemsField por props para que "Tipo de proyecto" pueda
  // reemplazarlos (dos useFieldArray separados para el mismo campo no se
  // mantenían en sincronía de forma confiable).
  const {
    fields: itemFields,
    append: appendItem,
    remove: removeItem,
    replace: replaceItems,
  } = useFieldArray({ control: form.control, name: "items" });

  const charges = useFieldArray({ control: form.control, name: "additionalCharges" });

  const [surcharges, setSurcharges] = useState<ComplexityMultiplier[]>([]);
  const selectedSurcharges = normalizeMultipliers(useWatch({ control: form.control, name: "complexityMultiplierIds" }));
  // Los recargos del usuario, más los que esta cotización ya trae y él borró o cambió después.
  const surchargeOptions = [
    ...surcharges.map((s) => selectedSurcharges.find(({ id: selected }) => selected === s.id) ?? s),
    ...selectedSurcharges.filter((selected) => !surcharges.some(({ id: s }) => s === selected.id)),
  ];
  function toggleSurcharge(multiplier: ComplexityMultiplier, checked: boolean) {
    const rest = selectedSurcharges.filter(({ id: selected }) => selected !== multiplier.id);
    setValue("complexityMultiplierIds", checked ? [...rest, multiplier] : rest, { shouldDirty: true });
  }

  function applySavedTemplate(values: QuoteTemplate["values"]) {
    setPendingTemplate(null);
    setValue("projectType", values.projectType, { shouldDirty: true, shouldValidate: true });
    replaceItems(values.items);
    charges.replace(values.additionalCharges);
    setValue("complexityMultiplierIds", values.complexityMultiplierIds, { shouldDirty: true });
    setValue("discountPercent", values.discountPercent, { shouldDirty: true, shouldValidate: true });
    setValue("paymentTerms", values.paymentTerms, { shouldDirty: true });
    setValue("estimatedDelivery", values.estimatedDelivery, { shouldDirty: true });
  }

  const [pdfStatus, setPdfStatus] = useState<PdfStatus>({ kind: "idle" });
  const previewBusy = useRef(false);
  const [preview, setPreview] = useState<{ document: PreparedQuotePdf; values: QuoteFormValues; url: string; fileSaved?: boolean } | null>(null);
  const [exporting, setExporting] = useState(false);
  const [exportError, setExportError] = useState<string>();
  const [clients, setClients] = useState<Client[]>([]);
  const [exchangeRate, setExchangeRate] = useState<ExchangeRateSnapshot | null>(initialValues?.exchangeRate ?? null);
  const [rateOffer, setRateOffer] = useState<ExchangeRateSnapshot | null>(null);
  const [rateNotice, setRateNotice] = useState("");

  const draftCallback = useRef(onDraftChange);
  const draftRate = useRef(exchangeRate);

  useEffect(() => { draftCallback.current = onDraftChange; }, [onDraftChange]);
  useEffect(() => {
    draftRate.current = exchangeRate;
    if (draftHasEdits.current) {
      draftCallback.current?.({ ...getValues(), exchangeRate: exchangeRate ?? undefined });
    }
  }, [exchangeRate, getValues]);

  useEffect(() => {
    let subscribed = true;
    let scheduled = false;
    const unsubscribe = subscribe({
      formState: { isDirty: true, values: true },
      callback: ({ isDirty }) => {
        draftDirty.current = Boolean(isDirty);
        draftHasEdits.current ||= Boolean(isDirty);
        if (!draftHasEdits.current || scheduled) return;
        scheduled = true;
        queueMicrotask(() => {
          scheduled = false;
          if (subscribed) {
            draftCallback.current?.({ ...getValues(), exchangeRate: draftRate.current ?? undefined });
          }
        });
      },
    });
    return () => {
      subscribed = false;
      unsubscribe();
    };
  }, [getValues, subscribe]);

  const previewUrl = preview?.url;
  useEffect(() => {
    if (!previewUrl) return;
    return () => URL.revokeObjectURL(previewUrl);
  }, [previewUrl]);

  // Clientes guardados, para el selector "Cliente guardado" de abajo.
  useEffect(() => {
    if (!active) return;
    let cancelled = false;
    import("../clients/db")
      .then(({ listClients }) => listClients())
      .then((rows) => {
        if (!cancelled) setClients(rows);
      })
      .catch((error: unknown) => {
        console.error("Error cargando clientes:", error);
      });
    return () => {
      cancelled = true;
    };
  }, [active, pdfStatus.kind]);

  function handleSelectClient(event: ChangeEvent<HTMLSelectElement>) {
    const client = clients.find((c) => c.id === event.target.value);
    if (client) {
      setValue("clientName", client.name, { shouldDirty: true });
      setValue("clientContact", client.contact, { shouldDirty: true });
      if (client.hourlyRate !== null && client.hourlyRateCurrency) {
        // Tarifa propia en su moneda tal cual: sin conversión, y se descarta la base de conversión previa.
        conversionBase.current = null;
        setValue("hourlyRate", client.hourlyRate, { shouldDirty: true, shouldValidate: true });
        setValue("currency", client.hourlyRateCurrency, { shouldDirty: true });
        // setValue no dispara onChange del select: aplica aparte el cambio de cuenta de transferencia.
        switchTransferAccount(client.hourlyRateCurrency);
      }
    }
  }

  useEffect(() => {
    if (!active) return;
    let cancelled = false;

    function offerRate(rate: ExchangeRateSnapshot) {
      if (!cancelled) setRateOffer(rate);
    }

    async function loadSettings() {
      const { getSettings, getEffectiveExchangeRate, refreshExchangeRate } = await import("../settings/db");
      const settings = await getSettings();
      if (cancelled) return;
      savedAccounts.current = { DOP: settings.transferAccountDop, USD: settings.transferAccountUsd };
      builtinArchetypes.current = settings.builtinArchetypes;
      // shortcut: si fallan, solo se ven los recargos ya marcados; la cotización sigue funcionando.
      import("../surcharges/db")
        .then(({ listSurcharges }) => listSurcharges())
        .then((list) => { if (!cancelled) setSurcharges(list); })
        .catch(() => {});
      const newDraft = !defaultsLoaded.current;
      if (newDraft) {
        defaultsLoaded.current = true;
        if (!getFieldState("hourlyRate").isDirty && !getFieldState("currency").isDirty) {
          setValue("hourlyRate", settings.hourlyRate);
          setValue("currency", settings.currency);
        }
      }
      // Se reaplica cada vez que se vuelve a esta pestaña (el formulario sigue montado y Configuración pudo cambiar).
      // Solo pisa un campo vacío o con lo último que se puso automáticamente; un texto escrito a mano
      // (o guardado en un borrador/cotización duplicada) se respeta.
      fillFromSettings("paymentMethods", settings.paymentMethods);
      fillFromSettings("transferDetails", savedAccounts.current[getValues("currency")]);

      const effectiveRate = getEffectiveExchangeRate(settings);
      setExchangeRate((current) => current ?? effectiveRate);
      offerRate(effectiveRate);
      setRateNotice("");
      if (settings.exchangeRateMode === "automatic" && Date.now() - lastAutomaticRefresh >= rateRefreshIntervalMs) {
        lastAutomaticRefresh = Date.now();
        try {
          const latest = await refreshExchangeRate(settings);
          if (cancelled) return;
          if (newDraft && !draftDirty.current) setExchangeRate(latest);
          offerRate(latest);
        } catch {
          if (!cancelled) setRateNotice("No se pudo actualizar la tasa. Puedes reintentar en Configuración.");
        }
      }
    }

    void loadSettings().catch((error: unknown) => {
      console.error("Error cargando configuración:", error);
      if (!cancelled) setRateNotice("No se pudo cargar la tasa configurada.");
    });
    return () => { cancelled = true; };
  }, [active, getFieldState, setValue]);

  function convertHourlyRate(currency: Currency, rate: number) {
    const base = conversionBase.current;
    if (!base) return;
    const converted = currency === base.currency
      ? base.amount
      : currency === "USD" ? base.amount / rate : base.amount * rate;
    setValue("hourlyRate", Math.round(converted * 100) / 100, { shouldDirty: true, shouldValidate: true });
  }

  function fillFromSettings(name: "paymentMethods" | "transferDetails", next: string) {
    const current = getValues(name) ?? "";
    if (!current.trim() || current === autoFilled.current[name]) {
      // Sin shouldDirty: es un relleno automático, no una edición del usuario.
      setValue(name, next);
      autoFilled.current[name] = next;
    }
  }

  // Cambia a la cuenta de la nueva moneda si el texto está vacío, es el autorrelleno o es la cuenta
  // guardada de la otra moneda; si el usuario lo editó a mano, se respeta.
  function switchTransferAccount(currency: Currency) {
    const other = currency === "USD" ? "DOP" : "USD";
    if ((getValues("transferDetails") ?? "") === savedAccounts.current[other]) {
      autoFilled.current.transferDetails = savedAccounts.current[other];
    }
    fillFromSettings("transferDetails", savedAccounts.current[currency]);
  }

  function handleCurrencyChange(event: ChangeEvent<HTMLSelectElement>) {
    const currency = event.target.value as Currency;
    switchTransferAccount(currency);
    if (!exchangeRate) return;
    const amount = Number(getValues("hourlyRate"));
    if (!Number.isFinite(amount)) return;
    conversionBase.current ??= { amount, currency: currency === "USD" ? "DOP" : "USD" };
    convertHourlyRate(currency, exchangeRate.rate);
  }

  function applyRate(rate: ExchangeRateSnapshot) {
    setExchangeRate(rate);
    convertHourlyRate(getValues("currency"), rate.rate);
  }

  function handleProjectTypeChange(event: ChangeEvent<HTMLInputElement>) {
    if (!builtinArchetypes.current) {
      setPendingTemplate(null);
      return;
    }
    // Al teclear ("Web" camino a "Web App") no se aplica nada; solo al elegir una sugerencia de la lista.
    const typing = /^(insertText|delete)/.test((event.nativeEvent as InputEvent).inputType ?? "");
    const archetype = PROJECT_ARCHETYPES.find((entry) => entry.projectType === event.target.value);
    if (typing || !archetype) {
      setPendingTemplate(null);
      return;
    }

    const items = getValues("items");
    const hasExistingScope = items.length !== 1 || items.some((item) =>
      item.name.trim() || item.complexity !== "Personalizado" || Number(item.hours) !== 1
    );
    if (hasExistingScope) {
      setPendingTemplate(archetype);
    } else {
      replaceItems(archetypeItemsFor(archetype, getValues("language") ?? "es"));
      setPendingTemplate(null);
    }
  }

  // Solo reacciona al cambio manual del select: traduce los textos prellenados (defaults y nombres de
  // arquetipo) que siguen idénticos al original; lo que el usuario editó no se toca.
  function handleLanguageChange(event: ChangeEvent<HTMLSelectElement>) {
    const to = event.target.value === "en" ? "en" : "es";
    const defaults = {
      es: { paymentTerms: DEFAULT_PAYMENT_TERMS, estimatedDelivery: DEFAULT_ESTIMATED_DELIVERY },
      en: { paymentTerms: DEFAULT_PAYMENT_TERMS_EN, estimatedDelivery: DEFAULT_ESTIMATED_DELIVERY_EN },
    };
    const from = to === "en" ? "es" : "en";
    for (const field of ["paymentTerms", "estimatedDelivery"] as const) {
      if (getValues(field) === defaults[from][field]) setValue(field, defaults[to][field], { shouldDirty: true });
    }
    getValues("items").forEach((item, index) => {
      const name = translateArchetypeItemName(item.name, to);
      if (name !== item.name) setValue(`items.${index}.name`, name, { shouldDirty: true });
    });
  }

  const newRate = rateOffer && (
    rateOffer.rate !== exchangeRate?.rate ||
    rateOffer.source !== exchangeRate?.source ||
    rateOffer.side !== exchangeRate?.side ||
    rateOffer.effectiveDate !== exchangeRate?.effectiveDate
  ) ? rateOffer : null;

  async function preparePreview(values: QuoteFormValues) {
    if (previewBusy.current) return;
    previewBusy.current = true;
    setPdfStatus({ kind: "preparing" });
    try {
      const { prepareQuotePdf } = await import("../pdf/generateQuotePdf");
      const quote = { ...values, exchangeRate: exchangeRate ?? undefined };
      const document = await prepareQuotePdf(quote);
      setPreview({ document, values: quote, url: URL.createObjectURL(document.blob) });
      setExportError(undefined);
      setPdfStatus({ kind: "idle" });
    } catch (error) {
      console.error("Error preparando el PDF:", error);
      setPdfStatus({ kind: "error", message: "No se pudo preparar la vista previa. Intenta de nuevo." });
    } finally {
      previewBusy.current = false;
    }
  }

  async function exportPreview() {
    if (!preview || previewBusy.current) return;
    previewBusy.current = true;
    setExporting(true);
    setExportError(undefined);
    try {
      const [{ generateAndSaveQuotePdf }, { saveQuoteToHistory }] = await Promise.all([
        import("../pdf/generateQuotePdf"),
        import("../history/db"),
      ]);
      const { path, quoteNumber, total } = preview.fileSaved
        ? preview.document
        : await generateAndSaveQuotePdf(preview.values, preview.document);
      try {
        await saveQuoteToHistory({
          id: quoteNumber,
          quote: preview.values,
          total,
          pdfPath: path,
          createdAt: preview.document.date,
        });
      } catch (error) {
        console.error("Error guardando la cotización en el historial:", error);
        setPreview({ ...preview, fileSaved: true });
        setExportError("El PDF se guardó en Documentos/Cotizaciones. Vuelve a intentar para registrarlo en el historial.");
        return;
      }

      try {
        const { upsertClientByName } = await import("../clients/db");
        await upsertClientByName(preview.values.clientName, preview.values.clientContact);
      } catch (error) {
        console.error("Error guardando cliente:", error);
      }
      setPreview(null);
      setPdfStatus({ kind: "success", path });
    } catch (error) {
      console.error("Error guardando el PDF:", error);
      setExportError("No se pudo guardar el PDF en Documentos/Cotizaciones. Intenta de nuevo.");
    } finally {
      previewBusy.current = false;
      setExporting(false);
    }
  }

  useEffect(() => {
    if (!stageFocus.current) return;
    const focus = stageFocus.current;
    stageFocus.current = null;
    const panel = editor.current?.querySelector<HTMLElement>(`[data-stage="${stage}"]`);
    const fields = panel?.querySelectorAll<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>(
      "input[name], select[name], textarea[name]",
    );
    const invalidField = focus !== "panel" && fields
      ? Array.from(fields).find((field) => get(focus, field.name))
      : undefined;
    const target = invalidField ?? panel;
    target?.focus();
  }, [stage, invalidAttempt]);

  function moveStage(nextStage: number) {
    stageFocus.current = "panel";
    setStage(nextStage);
  }

  return (
    <FormProvider {...form}>
      <form
        noValidate
        onSubmit={handleSubmit(preparePreview, (invalid) => {
          const invalidStage = [
            invalid.clientName || invalid.clientContact || invalid.projectName || invalid.projectType || invalid.description,
            invalid.items,
            invalid.hourlyRate || invalid.currency || invalid.discountPercent || invalid.additionalCharges || invalid.complexityMultiplierIds,
            invalid.paymentTerms || invalid.paymentMethods || invalid.transferDetails || invalid.estimatedDelivery ||
              invalid.downPaymentPercent || invalid.installments,
          ].findIndex(Boolean);
          stageFocus.current = invalid;
          setStage(Math.max(0, invalidStage));
          setInvalidAttempt((attempt) => attempt + 1);
          setPdfStatus({ kind: "error", message: "Revisa los campos marcados para preparar el PDF." });
        })}
        className="quote-layout"
      >
        <nav className="quote-stages" aria-label="Etapas de la cotización">
          {quoteStages.map((label, index) => (
            <button key={label} type="button" aria-current={stage === index ? "step" : undefined}
              aria-controls={id + "-stage-" + index} onClick={() => setStage(index)}>
              <span className="amount" aria-hidden="true">{String(index + 1).padStart(2, "0")}</span>
              {label}
            </button>
          ))}
        </nav>
        <div className="quote-editor" ref={editor}>
          <section className="quote-group" id={id + "-stage-0"} data-stage={0} hidden={stage !== 0} tabIndex={-1}>
            <SectionHeading>Cliente y proyecto</SectionHeading>
            {initialValues?.revisionOf && (
              <p className="text-sm text-text-soft wrap-anywhere">Revisión de {initialValues.revisionOf}</p>
            )}
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              {clients.length > 0 && (
                <FormField
                  label="Cliente guardado"
                  htmlFor={`${id}-savedClient`}
                  className="sm:col-span-2"
                >
                  <select
                    id={`${id}-savedClient`}
                    className={inputClassName}
                    defaultValue=""
                    onChange={handleSelectClient}
                  >
                    <option value="">
                      Selecciona un cliente
                    </option>
                    {clients.map((client) => (
                      <option key={client.id} value={client.id}>
                        {client.name}
                      </option>
                    ))}
                  </select>
                </FormField>
              )}

              <FormField
                label="Cliente / Empresa"
                htmlFor={`${id}-clientName`}
                error={errors.clientName?.message}
              >
                <input
                  id={`${id}-clientName`}
                  className={inputClassName}
                  placeholder="Nombre del cliente o empresa"
                  {...register("clientName")}
                />
              </FormField>

              <FormField label="Contacto del cliente" htmlFor={`${id}-clientContact`}>
                <input
                  id={`${id}-clientContact`}
                  className={inputClassName}
                  placeholder="Email o teléfono (opcional)"
                  {...register("clientContact")}
                />
              </FormField>

              <FormField
                label="Nombre del proyecto"
                htmlFor={`${id}-projectName`}
                error={errors.projectName?.message}
              >
                <input
                  id={`${id}-projectName`}
                  className={inputClassName}
                  placeholder="Ej. App de inventario"
                  {...register("projectName")}
                />
              </FormField>

              <FormField
                label="Tipo de proyecto"
                htmlFor={`${id}-projectType`}
                error={errors.projectType?.message}
              >
                <ProjectTypeField
                  id={`${id}-projectType`}
                  registration={register("projectType", { onChange: handleProjectTypeChange })}
                />
              </FormField>
              {pendingTemplate && (
                <div className="rounded-lg bg-warm p-3 text-warn sm:col-span-2">
                  <p className="mb-2">La plantilla de {pendingTemplate.projectType} reemplazará las funcionalidades actuales.</p>
                  <div className="flex flex-wrap gap-2">
                    <button type="button" className="secondary-action" onClick={() => {
                      replaceItems(archetypeItemsFor(pendingTemplate, getValues("language") ?? "es"));
                      setPendingTemplate(null);
                    }}>Aplicar plantilla</button>
                    <button type="button" className="secondary-action" onClick={() => setPendingTemplate(null)}>
                      Conservar funcionalidades
                    </button>
                  </div>
                </div>
              )}

              <FormField
                label="Descripción del alcance"
                htmlFor={`${id}-description`}
                className="sm:col-span-2"
              >
                <textarea
                  id={`${id}-description`}
                  rows={3}
                  className={inputClassName}
                  placeholder="Breve resumen del alcance del proyecto"
                  {...register("description")}
                />
              </FormField>
            </div>
          </section>

          <div className="quote-group" id={id + "-stage-1"} data-stage={1} hidden={stage !== 1} tabIndex={-1}>
            {active && <QuoteTemplates readQuote={getValues} applyTemplate={applySavedTemplate} />}
            <QuoteItemsField fields={itemFields} append={appendItem} remove={removeItem} />
            {stage === 1 && <QuoteScopeReference />}
          </div>

          <section className="quote-group" id={id + "-stage-2"} data-stage={2} hidden={stage !== 2} tabIndex={-1}>
            <SectionHeading>Precio y ajustes</SectionHeading>
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
              <FormField
                label="Tarifa por hora"
                htmlFor={`${id}-hourlyRate`}
                error={errors.hourlyRate?.message}
              >
                <input
                  id={`${id}-hourlyRate`}
                  type="number"
                  step="0.01"
                  min="0"
                  className={inputClassName}
                  {...register("hourlyRate", { onChange: () => { conversionBase.current = null; } })}
                />
              </FormField>

              <FormField label="Moneda" htmlFor={`${id}-currency`}>
                <select
                  id={`${id}-currency`}
                  className={inputClassName}
                  aria-describedby={`${id}-rate`}
                  {...register("currency", { onChange: handleCurrencyChange })}
                >
                  {CURRENCIES.map((currency) => (
                    <option key={currency} value={currency}>
                      {currency}
                    </option>
                  ))}
                </select>
              </FormField>

              <FormField label="Idioma del PDF" htmlFor={`${id}-language`}>
                <select id={`${id}-language`} className={inputClassName} {...register("language", { onChange: handleLanguageChange })}>
                  {LANGUAGES.map((lang) => (
                    <option key={lang} value={lang}>
                      {LANGUAGE_LABELS[lang]}
                    </option>
                  ))}
                </select>
              </FormField>

              <FormField
                label="Descuento (%)"
                htmlFor={`${id}-discountPercent`}
                error={errors.discountPercent?.message}
              >
                <input
                  id={`${id}-discountPercent`}
                  type="number"
                  step="1"
                  min="0"
                  max="100"
                  className={inputClassName}
                  {...register("discountPercent")}
                />
              </FormField>
            </div>
            <div id={`${id}-rate`} className={`rounded-lg p-3 text-sm ${rateNotice ? "bg-warm text-warn" : "bg-well text-text-soft"}`}>
              {exchangeRate && (
                <p className="amount">
                  <strong className="font-medium text-text">1 USD = {exchangeRateFormat.format(exchangeRate.rate)} DOP</strong>
                  {" · "}{exchangeRate.source}
                  {exchangeRate.side && (exchangeRate.side === "buy" ? " · Compra" : " · Venta")}
                  {exchangeRate.effectiveDate && ` · ${exchangeRate.effectiveDate}`}
                </p>
              )}
              {exchangeRate?.variationPercent != null && (
                <p className="amount">
                  {new Intl.NumberFormat("es-DO", { signDisplay: "exceptZero", maximumFractionDigits: 2 }).format(exchangeRate.variationPercent)}% respecto a la publicación anterior
                </p>
              )}
              {!exchangeRate && !rateNotice && <p role="status">Cargando tasa configurada…</p>}
              {rateNotice && <p role="status">{rateNotice}</p>}
              {newRate && (
                <div className="mt-2 flex flex-wrap items-center gap-2">
                  <span>Tasa disponible: {exchangeRateFormat.format(newRate.rate)} DOP por USD.</span>
                  <button type="button" className="secondary-action" onClick={() => applyRate(newRate)}>Aplicar tasa</button>
                </div>
              )}
            </div>
            <h3 className="font-semibold">Recargos de complejidad</h3>
            {surchargeOptions.length === 0 && (
              <p className="text-sm text-text-soft">No tienes recargos. Créalos en Configuración → Recargos.</p>
            )}
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              {surchargeOptions.map((multiplier) => (
                <label
                  key={multiplier.id}
                  className="flex items-center gap-2 rounded border border-border bg-well px-3 py-2 text-sm text-text-soft has-[:checked]:border-accent has-[:checked]:text-text"
                >
                  <input
                    type="checkbox"
                    className="accent-accent"
                    checked={selectedSurcharges.some(({ id: selected }) => selected === multiplier.id)}
                    onChange={(event) => toggleSurcharge(multiplier, event.target.checked)}
                  />
                  {multiplier.label}
                  <span className="ml-auto amount text-sm font-medium">
                    +{multiplier.percent}%
                  </span>
                </label>
              ))}
            </div>
            <AdditionalChargesField fields={charges.fields} append={charges.append} remove={charges.remove} />
          </section>

          <section className="quote-group" id={id + "-stage-3"} data-stage={3} hidden={stage !== 3} tabIndex={-1}>
            <SectionHeading>Condiciones</SectionHeading>
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <FormField label="Forma de pago" htmlFor={`${id}-paymentTerms`}>
                <input
                  id={`${id}-paymentTerms`}
                  className={inputClassName}
                  placeholder="Ej. 50% al iniciar, 50% contra entrega"
                  {...register("paymentTerms")}
                />
              </FormField>

              <FormField label="Métodos de pago" htmlFor={`${id}-paymentMethods`} className="sm:col-span-2">
                <textarea
                  id={`${id}-paymentMethods`}
                  rows={2}
                  className={inputClassName}
                  placeholder="Ej. Transferencia bancaria, PayPal, efectivo"
                  {...register("paymentMethods")}
                />
              </FormField>

              <FormField label="Datos para transferencia" htmlFor={`${id}-transferDetails`} className="sm:col-span-2">
                <textarea
                  id={`${id}-transferDetails`}
                  rows={3}
                  className={inputClassName}
                  placeholder="Banco, tipo de cuenta, número y titular (cambia según la moneda)"
                  {...register("transferDetails")}
                />
              </FormField>

              <FormField label="Tiempo estimado de entrega" htmlFor={`${id}-estimatedDelivery`}>
                <input
                  id={`${id}-estimatedDelivery`}
                  className={inputClassName}
                  placeholder="Ej. 3–4 semanas desde el inicio"
                  {...register("estimatedDelivery")}
                />
              </FormField>

              <FormField
                label="Anticipo (%)"
                htmlFor={`${id}-downPaymentPercent`}
                error={errors.downPaymentPercent?.message}
              >
                <input
                  id={`${id}-downPaymentPercent`}
                  type="number"
                  step="1"
                  min="0"
                  max="100"
                  className={inputClassName}
                  {...register("downPaymentPercent")}
                />
              </FormField>

              <FormField
                label="Cuotas mensuales (el resto)"
                htmlFor={`${id}-installments`}
                error={errors.installments?.message}
              >
                <input
                  id={`${id}-installments`}
                  type="number"
                  step="1"
                  min="1"
                  max="12"
                  className={inputClassName}
                  {...register("installments")}
                />
              </FormField>
            </div>
            {stage === 3 && <QuotePaymentSchedule />}
          </section>

          <div className="flex flex-wrap items-center justify-between gap-2">
            {stage > 0 && <button type="button" className="secondary-action" onClick={() => moveStage(stage - 1)}>Anterior</button>}
            {stage < quoteStages.length - 1 && (
              <button type="button" className="primary-action ml-auto" onClick={() => moveStage(stage + 1)}>Continuar</button>
            )}
            <a className="summary-link text-sm font-bold text-accent underline" href={"#" + id + "-summary"} onClick={(event) => {
              event.preventDefault();
              document.getElementById(id + "-summary")?.focus();
            }}>Ir al resumen</a>
          </div>
        </div>
        <QuotePreview
          id={id + "-summary"}
          preparing={pdfStatus.kind === "preparing"}
          message={pdfStatus.kind === "error"
            ? { text: pdfStatus.message, error: true }
            : pdfStatus.kind === "success"
              ? { text: `PDF guardado: ${pdfStatus.path}`, error: false }
              : undefined}
        />
      </form>
      {active && preview && (
        <QuotePdfDialog
          url={preview.url}
          path={preview.document.path}
          fileSaved={preview.fileSaved}
          exporting={exporting}
          error={exportError}
          onClose={() => setPreview(null)}
          onExport={() => void exportPreview()}
        />
      )}
    </FormProvider>
  );
}
