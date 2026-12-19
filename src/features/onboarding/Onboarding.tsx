import { useCallback, useEffect, useRef, useState } from "react";
import { completeOnboarding } from "../settings/db";
import { SettingsPage } from "../settings/SettingsPage";
import { SurchargesEditor } from "../surcharges/SurchargesEditor";
import { TemplateStep } from "./TemplateStep";

const SURCHARGES_STEP = 4;
const TEMPLATE_STEP = 5;
const SETTINGS_FORM_ID = "onboarding-settings";

const steps = [
  { label: "Bienvenida", title: "Bienvenido a Cotizo", lead: "Cotizo arma tus cotizaciones en PDF y calcula horas, cargos y totales por ti. Déjalo listo en unos 3 minutos." },
  { label: "Tarifa y moneda", title: "¿Cuánto cobras por hora?", lead: "Es el punto de partida de cada cotización nueva. Podrás ajustarla en cada proyecto." },
  { label: "Tus datos", title: "Así te verá tu cliente", lead: "Tu nombre y tus datos de contacto encabezan la hoja de cotización que recibe tu cliente." },
  { label: "Pagos", title: "Cómo te pagan", lead: "Los métodos de pago y tus cuentas para transferencias se copian en cada cotización. Puedes dejarlos en blanco y completarlos después." },
  { label: "Recargos", title: "Cobra extra por lo especial", lead: "Un recargo es un porcentaje que se suma a tus horas cuando el trabajo lo pide: una entrega urgente, trabajar en fin de semana, revisiones de más. Créalos una vez y márcalos en cada cotización. Si no los necesitas, continúa sin crear ninguno." },
  { label: "Plantillas", title: "Crea tu primera plantilla", lead: "Una plantilla es un punto de partida reutilizable: un tipo de proyecto con su trabajo típico, las horas de cada parte y tus cargos fijos. Al cotizar la cargas y ajustas solo lo que cambie." },
  { label: "Listo", title: "Todo listo para cotizar", lead: "Puedes cambiar cualquiera de estos datos cuando quieras desde Configuración." },
] as const;

const SETTINGS_SECTION: Partial<Record<number, number>> = { 1: 0, 2: 1, 3: 2 };

function Check() {
  return (
    <svg viewBox="0 0 16 16" width="12" height="12" aria-hidden="true">
      <path d="M3.5 8.5 6.5 11.5 12.5 4.5" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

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

  const [surcharges, setSurcharges] = useState({ dirty: false, count: 0 });
  const onSurchargesChange = useCallback((state: { dirty: boolean; count: number }) => setSurcharges(state), []);

  const leaveOk = () =>
    (step !== TEMPLATE_STEP || !templateDirty || window.confirm("Tienes una plantilla sin guardar. ¿Salir sin guardarla?"))
    && (step !== SURCHARGES_STEP || !surcharges.dirty || window.confirm("Tienes un recargo sin guardar. ¿Salir sin guardarlo?"));
  const next = () => { if (!leaveOk()) return; setInvalid(false); setStep((s) => Math.min(s + 1, steps.length - 1)); };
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

  const current = steps[step];
  const settingsSection = SETTINGS_SECTION[step];
  const lastStep = step === steps.length - 1;

  return (
    <div className="ob-shell">
      <aside className="ob-rail">
        <div className="app-brand">
          <span className="app-mark amount" aria-hidden="true">ct /</span>
          <span>Cotizo</span>
        </div>
        <ol className="ob-steps" aria-label="Pasos de la configuración inicial">
          {steps.map(({ label }, index) => (
            <li key={label} data-state={index < step ? "done" : index === step ? "current" : "todo"}
              aria-current={index === step ? "step" : undefined}>
              <span className="ob-marker" aria-hidden="true">
                {index < step ? <Check /> : <span className="amount">{index + 1}</span>}
              </span>
              <span>{label}</span>
            </li>
          ))}
        </ol>
        <p className="ob-rail-note">Todo se puede cambiar después en Configuración.</p>
        <div className="ob-progress" aria-hidden="true">
          <span style={{ width: `${((step + 1) / steps.length) * 100}%` }} />
        </div>
      </aside>

      <main className="ob-sheet">
        <div key={step} className="ob-page">
          <header className="ob-header">
            <p className="ob-count">Paso {step + 1} de {steps.length} · {current.label}</p>
            <h1 ref={heading} tabIndex={-1} className="page-title">{current.title}</h1>
            <p className="ob-lead">{current.lead}</p>
          </header>

          {step === 0 && (
            <div className="ob-welcome">
              <figure className="ob-sample" aria-label="Ejemplo de cotización">
                <div className="ob-sample-sheet">
                  <p className="ob-sample-title">Identidad de marca</p>
                  <ul>
                    <li><span>Investigación y bocetos</span><span className="amount">6 h</span></li>
                    <li><span>Diseño del logo</span><span className="amount">10 h</span></li>
                    <li><span>Manual de marca</span><span className="amount">8 h</span></li>
                  </ul>
                </div>
                <div className="ob-sample-total">
                  <span>Total</span>
                  <strong className="amount">US$ 600.00</strong>
                </div>
              </figure>
              <div className="ob-plan">
                <p className="ob-plan-title">Vas a configurar</p>
                <ul>
                  <li><Check />Tu tarifa por hora y tu moneda</li>
                  <li><Check />Tus datos para la hoja de cotización</li>
                  <li><Check />Cómo te pagan tus clientes</li>
                  <li><Check />Tus recargos por trabajos especiales</li>
                  <li><Check />Tus propias plantillas de proyecto</li>
                </ul>
              </div>
            </div>
          )}

          {settingsSection !== undefined && (
            <SettingsPage section={settingsSection} formId={SETTINGS_FORM_ID} onSaved={next} onInvalid={() => setInvalid(true)} />
          )}

          {step === SURCHARGES_STEP && (
            <div className="ob-block-plain">
              <SurchargesEditor showIdeas onStateChange={onSurchargesChange} />
            </div>
          )}

          {step === TEMPLATE_STEP && (
            <div className="space-y-5">
              <TemplateStep onDirtyChange={onDirtyChange} onSaved={(name) => setTemplates((list) => [...list, name])} />
              {templates.length > 0 && (
                <div className="ob-saved" role="status">
                  <p className="font-bold">Plantillas guardadas</p>
                  <ul>
                    {templates.map((t, i) => <li key={`${t}-${i}`}><Check />{t}</li>)}
                  </ul>
                  <p className="text-sm text-text-soft">Puedes crear otra o continuar.</p>
                </div>
              )}
            </div>
          )}

          {lastStep && (
            <div className="ob-summary">
              <ul>
                <li><Check />Tarifa y moneda guardadas</li>
                <li><Check />Tus datos listos para el PDF</li>
                <li><Check />Tus datos de pago guardados</li>
                <li><Check />
                  {surcharges.count === 0
                    ? "Sin recargos por ahora: puedes crearlos en Configuración"
                    : `${surcharges.count} recargo${surcharges.count === 1 ? "" : "s"} listo${surcharges.count === 1 ? "" : "s"} para marcar al cotizar`}
                </li>
                <li><Check />
                  {templates.length === 0
                    ? "Sin plantillas por ahora: puedes crearlas al cotizar"
                    : `${templates.length} plantilla${templates.length === 1 ? "" : "s"} guardada${templates.length === 1 ? "" : "s"}`}
                </li>
              </ul>
              {finishError && <p role="alert" className="text-sm">{finishError}</p>}
            </div>
          )}

          {invalid && <p role="alert" className="text-sm text-danger">Revisa los campos marcados antes de continuar.</p>}
        </div>

        <footer className="ob-footer">
          <button type="button" className="secondary-action" disabled={step === 0 || finishing} onClick={back}>Atrás</button>
          {step === 0 && <button type="button" className="primary-action" onClick={next}>Empezar</button>}
          {settingsSection !== undefined && (
            <button type="submit" form={SETTINGS_FORM_ID} className="primary-action">Guardar y continuar</button>
          )}
          {step === SURCHARGES_STEP && <button type="button" className="primary-action" onClick={next}>Continuar</button>}
          {step === TEMPLATE_STEP && (
            <button type="button" className={templates.length === 0 ? "secondary-action" : "primary-action"} onClick={next}>
              {templates.length === 0 ? "Lo haré después" : "Continuar"}
            </button>
          )}
          {lastStep && (
            <button type="button" className="primary-action" disabled={finishing} onClick={() => void finish()}>
              {finishing ? "Guardando…" : "Empezar a cotizar"}
            </button>
          )}
        </footer>
      </main>
    </div>
  );
}
