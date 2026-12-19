import { useCallback, useEffect, useRef, useState } from "react";
import { completeOnboarding } from "../settings/db";
import { SettingsPage } from "../settings/SettingsPage";
import { TemplateStep } from "./TemplateStep";

const TOTAL = 6;
const TEMPLATE_STEP = 4;
const titles = [
  "Bienvenido a Cotizo",
  "Tu tarifa y moneda",
  "Tus datos para el PDF",
  "Cómo te pagan",
  "Crea tus plantillas",
  "Todo listo",
];

export function Onboarding({ onDone }: { onDone: () => void }) {
  const [step, setStep] = useState(0);
  const [templates, setTemplates] = useState<string[]>([]);
  const [invalid, setInvalid] = useState(false);
  const [finishing, setFinishing] = useState(false);
  const [finishError, setFinishError] = useState("");

  const [templateDirty, setTemplateDirty] = useState(false);
  const onDirtyChange = useCallback((dirty: boolean) => setTemplateDirty(dirty), []);
  const heading = useRef<HTMLHeadingElement>(null);
  const mounted = useRef(false);

  useEffect(() => {
    if (mounted.current) heading.current?.focus();
    mounted.current = true;
  }, [step]);

  const leaveOk = () =>
    step !== TEMPLATE_STEP || !templateDirty || window.confirm("Tienes una plantilla sin guardar. ¿Salir sin guardarla?");
  const next = () => { if (!leaveOk()) return; setInvalid(false); setStep((s) => Math.min(s + 1, TOTAL - 1)); };
  const back = () => { if (!leaveOk()) return; setInvalid(false); setStep((s) => Math.max(s - 1, 0)); };

  async function finish() {
    setFinishing(true);
    setFinishError("");
    try {
      await completeOnboarding();
      onDone();
    } catch {
      setFinishError("No se pudo terminar la configuración inicial. Intenta de nuevo.");
      setFinishing(false);
    }
  }

  return (
    <main className="mx-auto flex min-h-screen max-w-3xl flex-col gap-6 px-6 py-10">
      <header className="space-y-1">
        <p className="text-sm text-text-soft">Paso {step + 1} de {TOTAL}</p>
        <h1 ref={heading} tabIndex={-1} className="page-title">{titles[step]}</h1>
      </header>

      {step === 0 && (
        <div className="space-y-3">
          <p>Cotizo te ayuda a crear cotizaciones en PDF para tus clientes, calculando horas, cargos y totales por ti.</p>
          <p className="text-text-soft">Vamos a dejarlo listo para ti en unos 3 minutos: tu tarifa, tus datos, cómo te pagan y tus propias plantillas de proyecto.</p>
        </div>
      )}

      {step === 1 && (
        <div className="space-y-3">
          <p className="text-text-soft">Define cuánto cobras por hora y en qué moneda. Podrás cambiarlo cuando quieras en Configuración.</p>
          <SettingsPage section={0} submitLabel="Guardar y continuar" onSaved={next} onInvalid={() => setInvalid(true)} />
        </div>
      )}

      {step === 2 && (
        <div className="space-y-3">
          <p className="text-text-soft">Esto aparece en la hoja de cotización que recibe tu cliente.</p>
          <SettingsPage section={1} submitLabel="Guardar y continuar" onSaved={next} onInvalid={() => setInvalid(true)} />
        </div>
      )}

      {step === 3 && (
        <div className="space-y-3">
          <p className="text-text-soft">Los métodos de pago y tus cuentas para transferencias se copian en cada cotización nueva. Puedes dejarlos en blanco y completarlos después.</p>
          <SettingsPage section={2} submitLabel="Guardar y continuar" onSaved={next} onInvalid={() => setInvalid(true)} />
        </div>
      )}

      {step === TEMPLATE_STEP && (
        <div className="space-y-5">
          <p>
            Una plantilla es un punto de partida reutilizable: un tipo de proyecto con sus funcionalidades típicas (y las horas
            de cada una) y tus cargos fijos. Al crear una cotización la cargas y solo ajustas lo que cambie. Puedes crear
            varias, una por cada tipo de proyecto que haces.
          </p>
          <TemplateStep onDirtyChange={onDirtyChange} onSaved={(name) => setTemplates((list) => [...list, name])} />
          {templates.length > 0 && (
            <div className="space-y-1">
              <p role="status" className="text-sm text-success">Plantillas guardadas:</p>
              <ul className="list-disc pl-5 text-sm">
                {templates.map((t, i) => <li key={`${t}-${i}`}>{t}</li>)}
              </ul>
              <p className="text-sm text-text-soft">Puedes crear otra o continuar.</p>
            </div>
          )}
        </div>
      )}

      {step === 5 && (
        <div className="space-y-3">
          <p>Ya está todo configurado. Tienes {templates.length === 0 ? "ninguna plantilla guardada por ahora" : `${templates.length} plantilla${templates.length === 1 ? "" : "s"} guardada${templates.length === 1 ? "" : "s"}`}.</p>
          <p className="text-text-soft">Puedes cambiar tu tarifa, tus datos, tus pagos y tus plantillas cuando quieras desde la app.</p>
          {finishError && <p role="alert" className="text-sm text-danger">{finishError}</p>}
        </div>
      )}

      {invalid && <p role="alert" className="text-sm text-danger">Revisa los campos marcados antes de continuar.</p>}

      <footer className="flex items-center justify-between gap-3 border-t border-border pt-5">
        <button type="button" className="secondary-action" disabled={step === 0 || finishing} onClick={back}>Atrás</button>
        {step === 0 && <button type="button" className="primary-action" onClick={next}>Continuar</button>}
        {step === TEMPLATE_STEP && (
          <button type="button" className="primary-action" onClick={next}>
            {templates.length === 0 ? "Lo haré después" : "Continuar"}
          </button>
        )}
        {step === 5 && (
          <button type="button" className="primary-action" disabled={finishing} onClick={() => void finish()}>
            {finishing ? "Guardando…" : "Empezar a cotizar"}
          </button>
        )}
      </footer>
    </main>
  );
}
