import { useEffect, useId, useRef, useState } from "react";
import { FormProvider, useFieldArray, useForm } from "react-hook-form";
import { AdditionalChargesField } from "../../components/AdditionalChargesField";
import { FormField, inputClassName, SectionHeading } from "../../components/FormField";
import { QuoteItemsField } from "../../components/QuoteItemsField";
import { CURRENCIES } from "../../lib/currency";
import { defaultQuoteFormValues, PROJECT_TYPES, type QuoteFormInput } from "../quote/schema";
import { getSettings } from "../settings/db";
import { saveTemplate, templateNameSchema, templateSchema } from "../templates/db";

export function TemplateStep({ onSaved, onDirtyChange }: { onSaved: (name: string) => void; onDirtyChange: (dirty: boolean) => void }) {
  const id = useId();
  const form = useForm<QuoteFormInput>({ defaultValues: defaultQuoteFormValues, shouldFocusError: false });
  const { register, getValues, reset } = form;
  const items = useFieldArray({ control: form.control, name: "items" });
  const charges = useFieldArray({ control: form.control, name: "additionalCharges" });
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const defaults = useRef(defaultQuoteFormValues);
  const { isDirty } = form.formState;
  const dirty = isDirty || name.trim() !== "";

  useEffect(() => onDirtyChange(dirty), [dirty, onDirtyChange]);
  useEffect(() => () => onDirtyChange(false), [onDirtyChange]);

  // Moneda inicial = la guardada en el paso 1; si falla, se queda la predeterminada.
  useEffect(() => {
    let alive = true;
    getSettings()
      .then((settings) => {
        if (!alive) return;
        defaults.current = { ...defaultQuoteFormValues, currency: settings.currency as typeof defaultQuoteFormValues.currency };
        reset(defaults.current);
      })
      .catch(() => {});
    return () => { alive = false; };
  }, [reset]);

  async function save() {
    setError("");
    const parsedName = templateNameSchema.safeParse(name);
    if (!parsedName.success) {
      setError("Escribe un nombre para la plantilla (hasta 80 caracteres).");
      return;
    }
    const values = templateSchema.safeParse(getValues());
    if (!values.success) {
      setError("Selecciona el tipo de proyecto y completa las funcionalidades y los cargos antes de guardar la plantilla.");
      return;
    }
    setBusy(true);
    try {
      await saveTemplate(parsedName.data, values.data);
      reset(defaults.current);
      setName("");
      onSaved(parsedName.data);
    } catch (e) {
      setError(String(e).includes("UNIQUE constraint failed")
        ? "Ya existe una plantilla con ese nombre."
        : "No se pudo guardar la plantilla. Intenta de nuevo.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <FormProvider {...form}>
      <div className="space-y-6">
        <section className="space-y-3">
          <SectionHeading>1. ¿Qué tipo de proyecto haces?</SectionHeading>
          <p className="text-sm text-text-soft">Elige el tipo de proyecto y la moneda en la que normalmente cobras.</p>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <FormField label="Tipo de proyecto" htmlFor={`${id}-type`}>
              <select id={`${id}-type`} className={inputClassName} {...register("projectType")}>
                <option value="" disabled>Selecciona un tipo</option>
                {PROJECT_TYPES.map((type) => <option key={type} value={type}>{type}</option>)}
              </select>
            </FormField>
            <FormField label="Moneda" htmlFor={`${id}-currency`}>
              <select id={`${id}-currency`} className={inputClassName} {...register("currency")}>
                {CURRENCIES.map((c) => <option key={c} value={c}>{c}</option>)}
              </select>
            </FormField>
          </div>
        </section>

        <section className="space-y-3">
          <SectionHeading>2. Funcionalidades típicas y sus horas</SectionHeading>
          <p className="text-sm text-text-soft">
            Agrega lo que normalmente incluyes en este tipo de proyecto (por ejemplo, «Login de usuarios») con las horas
            que te toma. Si cobras algo fijo, como hosting o dominio, agrégalo como cargo adicional.
          </p>
          <QuoteItemsField fields={items.fields} append={items.append} remove={items.remove} />
          <AdditionalChargesField fields={charges.fields} append={charges.append} remove={charges.remove} />
        </section>

        <section className="space-y-3">
          <SectionHeading>3. Ponle nombre y guárdala</SectionHeading>
          <div className="flex flex-wrap items-end gap-2">
            <FormField label="Nombre de la plantilla" htmlFor={`${id}-name`} className="min-w-0 grow">
              <input id={`${id}-name`} className={inputClassName} value={name} maxLength={80}
                placeholder="Ej. Página web básica" onChange={(event) => setName(event.target.value)} />
            </FormField>
            <button type="button" className="primary-action" disabled={busy} onClick={() => void save()}>
              {busy ? "Guardando…" : "Guardar plantilla"}
            </button>
          </div>
          {error && <p role="alert" className="text-sm text-danger">{error}</p>}
        </section>
      </div>
    </FormProvider>
  );
}
