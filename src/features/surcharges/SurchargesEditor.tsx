import { useEffect, useId, useState, type FormEvent } from "react";
import { FormField, inputClassName } from "../../components/FormField";
import { SURCHARGE_IDEAS, type ComplexityMultiplier } from "../quote/complexityMultipliers";
import { addSurcharge, deleteSurcharge, listSurcharges, updateSurcharge } from "./db";

/** Devuelve el error a mostrar, o "" si el recargo es válido. */
function validate(label: string, percent: string): string {
  if (!label.trim()) return "Escribe un nombre.";
  if (label.trim().length > 60) return "Máximo 60 caracteres.";
  const value = Number(percent);
  if (percent.trim() === "" || !Number.isFinite(value) || value < 0 || value > 100) {
    return "El porcentaje debe estar entre 0 y 100.";
  }
  return "";
}

type Row = ComplexityMultiplier & { draftLabel: string; draftPercent: string; error: string };

const toRow = (s: ComplexityMultiplier): Row => ({ ...s, draftLabel: s.label, draftPercent: String(s.percent), error: "" });

/**
 * Lista editable de recargos propios. Cada cambio se guarda al momento:
 * al salir del campo editado, al agregar o al quitar.
 */
export function SurchargesEditor({ showIdeas = false, onStateChange }: {
  showIdeas?: boolean;
  /** dirty: hay algo escrito sin guardar; count: recargos guardados. */
  onStateChange?: (state: { dirty: boolean; count: number }) => void;
}) {
  const id = useId();
  const [rows, setRows] = useState<Row[] | null>(null);
  const [loadError, setLoadError] = useState("");
  const [label, setLabel] = useState("");
  const [percent, setPercent] = useState("");
  const [addError, setAddError] = useState("");
  const [busy, setBusy] = useState(false);

  const dirty = label.trim() !== "" || percent.trim() !== ""
    || (rows ?? []).some((row) => row.draftLabel !== row.label || row.draftPercent !== String(row.percent));
  const count = rows?.length ?? 0;
  useEffect(() => onStateChange?.({ dirty, count }), [dirty, count, onStateChange]);

  useEffect(() => {
    listSurcharges()
      .then((list) => setRows(list.map(toRow)))
      .catch(() => setLoadError("No se pudieron cargar los recargos."));
  }, []);

  const patch = (rowId: string, changes: Partial<Row>) =>
    setRows((list) => list?.map((row) => (row.id === rowId ? { ...row, ...changes } : row)) ?? list);

  async function commit(row: Row) {
    if (row.draftLabel === row.label && row.draftPercent.trim() !== "" && Number(row.draftPercent) === row.percent) return;
    const error = validate(row.draftLabel, row.draftPercent);
    if (error) return patch(row.id, { error });
    const saved = { id: row.id, label: row.draftLabel.trim(), percent: Number(row.draftPercent) };
    try {
      await updateSurcharge(saved);
      // Solo lo guardado: si ya escribe en el otro campo, no se le pisa.
      setRows((list) => list?.map((r) => r.id !== row.id ? r : {
        ...r, label: saved.label, percent: saved.percent, error: "",
        draftLabel: r.draftLabel.trim() === saved.label ? saved.label : r.draftLabel,
      }) ?? list);
    } catch {
      patch(row.id, { error: "No se pudo guardar el cambio." });
    }
  }

  async function remove(row: Row) {
    try {
      await deleteSurcharge(row.id);
      setRows((list) => list?.filter(({ id: rowId }) => rowId !== row.id) ?? list);
    } catch {
      patch(row.id, { error: "No se pudo quitar el recargo." });
    }
  }

  async function add(newLabel: string, newPercent: string) {
    const error = validate(newLabel, newPercent);
    if (error) return setAddError(error);
    setBusy(true);
    setAddError("");
    try {
      const saved = await addSurcharge(newLabel.trim(), Number(newPercent));
      setRows((list) => [...(list ?? []), toRow(saved)]);
      setLabel("");
      setPercent("");
    } catch {
      setAddError("No se pudo agregar el recargo.");
    } finally {
      setBusy(false);
    }
  }

  function onSubmit(event: FormEvent) {
    event.preventDefault();
    void add(label, percent);
  }

  if (loadError) return <p role="alert" className="text-sm text-danger">{loadError}</p>;
  if (!rows) return <p role="status" className="text-sm text-text-soft">Cargando recargos…</p>;

  const taken = new Set(rows.map((row) => row.label.toLocaleLowerCase("es")));
  const ideas = SURCHARGE_IDEAS.filter((idea) => !taken.has(idea.label.toLocaleLowerCase("es")));

  return (
    <div className="space-y-5">
      {showIdeas && ideas.length > 0 && (
        <div className="space-y-2">
          <p className="text-[13px] font-bold">Ideas para empezar</p>
          <div className="flex flex-wrap gap-2">
            {ideas.map((idea) => (
              <button key={idea.label} type="button" className="secondary-action" disabled={busy}
                onClick={() => void add(idea.label, String(idea.percent))}>
                + {idea.label} <span className="amount ml-1.5">+{idea.percent}%</span>
              </button>
            ))}
          </div>
        </div>
      )}

      {rows.length === 0 ? (
        <p className="text-sm text-text-soft">Todavía no tienes recargos.</p>
      ) : (
        <ul className="space-y-2" aria-label="Tus recargos">
          {rows.map((row, index) => (
            <li key={row.id} className="grid grid-cols-[minmax(0,1fr)_96px_auto] items-start gap-2">
              <input aria-label={`Nombre del recargo ${index + 1}`} className={inputClassName} value={row.draftLabel} maxLength={60}
                aria-invalid={row.error ? true : undefined}
                onChange={(event) => patch(row.id, { draftLabel: event.target.value, error: "" })}
                onBlur={() => void commit(row)} />
              <input aria-label={`Porcentaje de ${row.label}`} className={`${inputClassName} amount`} type="number"
                min={0} max={100} step="any" value={row.draftPercent}
                aria-invalid={row.error ? true : undefined}
                onChange={(event) => patch(row.id, { draftPercent: event.target.value, error: "" })}
                onBlur={() => void commit(row)} />
              <button type="button" className="secondary-action text-danger" onClick={() => void remove(row)}
                aria-label={`Quitar ${row.label}`}>
                Quitar
              </button>
              {row.error && <p role="alert" className="col-span-3 text-sm text-danger">{row.error}</p>}
            </li>
          ))}
        </ul>
      )}

      <form onSubmit={onSubmit} className="flex flex-wrap items-end gap-2" noValidate>
        <FormField label="Nuevo recargo" htmlFor={`${id}-label`} className="min-w-0 grow">
          <input id={`${id}-label`} className={inputClassName} value={label} maxLength={60}
            placeholder="Ej. Entrega en 24 horas" onChange={(event) => { setLabel(event.target.value); setAddError(""); }} />
        </FormField>
        <FormField label="% extra" htmlFor={`${id}-percent`} className="w-24">
          <input id={`${id}-percent`} className={`${inputClassName} amount`} type="number" min={0} max={100} step="any"
            value={percent} placeholder="20" onChange={(event) => { setPercent(event.target.value); setAddError(""); }} />
        </FormField>
        <button type="submit" className="primary-action" disabled={busy}>{busy ? "Agregando…" : "Agregar"}</button>
      </form>
      {addError && <p role="alert" className="text-sm text-danger">{addError}</p>}
    </div>
  );
}
