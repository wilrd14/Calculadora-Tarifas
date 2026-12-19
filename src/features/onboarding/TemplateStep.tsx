import { useEffect, useId, useRef, useState } from "react";
import { FormProvider, useFieldArray, useForm } from "react-hook-form";
import { AdditionalChargesField } from "../../components/AdditionalChargesField";
import { FormField, inputClassName } from "../../components/FormField";
import { ProjectTypeField } from "../../components/ProjectTypeField";
import { QuoteItemsField } from "../../components/QuoteItemsField";
import { CURRENCIES } from "../../lib/currency";
import { defaultQuoteFormValues, type QuoteFormInput } from "../quote/schema";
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
      <ol className="ob-blocks">
        <li className="ob-block">
          <h2 className="ob-block-title">¿Qué tipo de trabajo haces?</h2>
          <p className="ob-block-hint">Elige una de las ideas o escribe el tipo de trabajo que haces (por ejemplo, "Diseño de logo" o "Sesión de fotos"), y la moneda en la que normalmente cobras.</p>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <FormField label="Tipo de proyecto" htmlFor={`${id}-type`}>
              <ProjectTypeField id={`${id}-type`} registration={register("projectType")} />
            </FormField>
            <FormField label="Moneda" htmlFor={`${id}-currency`}>
              <select id={`${id}-currency`} className={inputClassName} {...register("currency")}>
                {CURRENCIES.map((c) => <option key={c} value={c}>{c}</option>)}
              </select>
            </FormField>
          </div>
        </li>

        <li className="ob-block">
          <h2 className="ob-block-title">Lo que sueles incluir y cuánto te toma</h2>
          <p className="ob-block-hint">
            Agrega cada parte del trabajo (por ejemplo, «Diseño de la portada») con las horas que te toma. Si cobras algo
            fijo, como materiales, hosting o traslados, agrégalo como cargo adicional.
          </p>
          <QuoteItemsField fields={items.fields} append={items.append} remove={items.remove} />
          <AdditionalChargesField fields={charges.fields} append={charges.append} remove={charges.remove} />
        </li>

        <li className="ob-block">
          <h2 className="ob-block-title">Ponle nombre y guárdala</h2>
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
        </li>
      </ol>
    </FormProvider>
  );
}
