import { useEffect, useState, type FormEvent } from "react";
import { FormField, inputClassName } from "../../components/FormField";
import { CURRENCIES, formatCurrency, type Currency } from "../../lib/currency";
import {
  addClient,
  deleteClient,
  getClientQuoteStats,
  listClients,
  updateClient,
  type Client,
  type ClientQuoteStats,
  type ClientRate,
} from "./db";
import { ensureClientQuoteDirectory } from "./quoteDirectory";

/** Texto vacío = sin tarifa propia; si no, debe ser un número > 0. */
function parseRate(text: string, currency: Currency): ClientRate | null {
  if (!text.trim()) return { hourlyRate: null, hourlyRateCurrency: null };
  const value = Number(text);
  return Number.isFinite(value) && value > 0
    ? { hourlyRate: value, hourlyRateCurrency: currency }
    : null;
}
const RATE_ERROR = "La tarifa por hora debe ser un número mayor que 0 (o déjala vacía).";

function RateInputs({ idPrefix, rate, currency, onRate, onCurrency }: {
  idPrefix: string;
  rate: string;
  currency: Currency;
  onRate: (v: string) => void;
  onCurrency: (v: Currency) => void;
}) {
  return (
    <div className="flex gap-2">
      <input
        id={`${idPrefix}Rate`}
        aria-label="Tarifa por hora"
        type="number"
        step="0.01"
        min="0"
        placeholder="Tarifa por hora (opcional)"
        className={inputClassName}
        value={rate}
        onChange={(event) => onRate(event.target.value)}
      />
      <select
        aria-label="Moneda de la tarifa"
        className={`${inputClassName} w-24`}
        value={currency}
        onChange={(event) => onCurrency(event.target.value as Currency)}
      >
        {CURRENCIES.map((c) => <option key={c} value={c}>{c}</option>)}
      </select>
    </div>
  );
}

type LoadState =
  | { kind: "loading" }
  | { kind: "ready" }
  | { kind: "error"; message: string };

/**
 * Clientes guardados: nombre + contacto, reutilizables al armar una nueva
 * cotización sin volver a escribirlos. También se guardan/actualizan solos
 * cada vez que se genera un PDF (ver `clients/db.ts`); esta pantalla es
 * para verlos, agregar uno a mano, o borrar alguno.
 */
export function ClientsPage() {
  const [clients, setClients] = useState<Client[]>([]);
  const [state, setState] = useState<LoadState>({ kind: "loading" });
  const [name, setName] = useState("");
  const [contact, setContact] = useState("");
  const [saving, setSaving] = useState(false);
  const [deleting, setDeleting] = useState<string | null>(null);
  const [formError, setFormError] = useState("");
  const [deleteError, setDeleteError] = useState("");
  const [notice, setNotice] = useState("");
  const [pendingFolder, setPendingFolder] = useState("");
  const [query, setQuery] = useState("");
  const [stats, setStats] = useState<Map<string, ClientQuoteStats>>(new Map());
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editName, setEditName] = useState("");
  const [editContact, setEditContact] = useState("");
  const [editError, setEditError] = useState("");
  const [newRate, setNewRate] = useState("");
  const [newRateCurrency, setNewRateCurrency] = useState<Currency>("DOP");
  const [editRate, setEditRate] = useState("");
  const [editRateCurrency, setEditRateCurrency] = useState<Currency>("DOP");

  function startEdit(client: Client) {
    setEditingId(client.id);
    setEditName(client.name);
    setEditContact(client.contact);
    setEditRate(client.hourlyRate === null ? "" : String(client.hourlyRate));
    setEditRateCurrency(client.hourlyRateCurrency ?? "DOP");
    setEditError("");
  }

  async function handleSaveEdit(event: FormEvent) {
    event.preventDefault();
    if (!editingId) return;
    setEditError("");
    const rate = parseRate(editRate, editRateCurrency);
    if (!rate) {
      setEditError(RATE_ERROR);
      return;
    }
    try {
      await updateClient(editingId, editName, editContact, rate);
      setEditingId(null);
      await refresh();
      setNotice("Cliente actualizado.");
    } catch (error) {
      console.error("Error actualizando el cliente:", error);
      setEditError(
        error instanceof Error && /existe|vacío/.test(error.message)
          ? error.message
          : "No se pudo actualizar el cliente. Intenta de nuevo.",
      );
    }
  }

  async function refresh() {
    try {
      const rows = await listClients();
      setClients(rows);
      // Las estadísticas son secundarias: si el historial falla, la lista sigue funcionando.
      getClientQuoteStats().then(setStats).catch((e) =>
        console.error("Error cargando estadísticas de clientes:", e),
      );
      setState({ kind: "ready" });
    } catch (error) {
      console.error("Error cargando clientes:", error);
      setState({
        kind: "error",
        message: "No se pudo cargar la lista de clientes.",
      });
    }
  }

  useEffect(() => {
    refresh();
  }, []);

  async function createQuoteFolder(clientName: string) {
    try {
      await ensureClientQuoteDirectory(clientName);
      setPendingFolder("");
      setNotice("Cliente guardado. Carpeta de cotizaciones disponible.");
    } catch (error) {
      console.error("Error creando la carpeta de cotizaciones:", error);
      setPendingFolder(clientName);
    }
  }

  async function retryFolder() {
    setSaving(true);
    try {
      await createQuoteFolder(pendingFolder);
    } finally {
      setSaving(false);
    }
  }

  async function handleAdd(event: FormEvent) {
    event.preventDefault();
    if (!name.trim()) return;
    const rate = parseRate(newRate, newRateCurrency);
    if (!rate) {
      setFormError(RATE_ERROR);
      return;
    }
    setSaving(true);
    setFormError("");
    setNotice("");
    try {
      await addClient(name, contact, rate);
      setName("");
      setContact("");
      setNewRate("");
      await createQuoteFolder(name.trim());
      await refresh();
    } catch (error) {
      console.error("Error guardando el cliente:", error);
      setFormError("No se pudo guardar el cliente. Intenta de nuevo.");
    } finally {
      setSaving(false);
    }
  }

  async function handleDelete(id: string) {
    setDeleting(id);
    setDeleteError("");
    setNotice("");
    try {
      await deleteClient(id);
      await refresh();
      setNotice("Cliente eliminado.");
    } catch (error) {
      console.error("Error eliminando el cliente:", error);
      setDeleteError("No se pudo eliminar el cliente. Intenta de nuevo.");
    } finally {
      setDeleting(null);
    }
  }

  if (state.kind === "loading") {
    return <p role="status" className="text-sm text-text-soft">Cargando clientes…</p>;
  }

  if (state.kind === "error") {
    return (
      <div className="space-y-3 rounded-lg border border-border p-4">
        <p role="alert" className="text-sm text-danger">{state.message}</p>
        <button
          type="button"
          className="rounded-md border border-border px-3 py-2 text-sm font-medium hover:bg-surface-raised"
          onClick={() => { setState({ kind: "loading" }); void refresh(); }}
        >
          Reintentar
        </button>
      </div>
    );
  }

  const q = query.trim().toLowerCase();
  const visible = q
    ? clients.filter((c) => `${c.name} ${c.contact}`.toLowerCase().includes(q))
    : clients;

  return (
    <div className="space-y-7">
      <form
        onSubmit={handleAdd}
        className="settings-card"
      >
        <h2 className="text-lg font-bold">Agregar cliente</h2>
        <div className="grid gap-3 sm:grid-cols-2">
          <FormField label="Nombre o empresa" htmlFor="newClientName">
            <input
              id="newClientName"
              className={inputClassName}
              required
              value={name}
              onChange={(event) => setName(event.target.value)}
            />
          </FormField>

          <FormField label="Contacto" htmlFor="newClientContact">
            <input
              id="newClientContact"
              className={inputClassName}
              placeholder="Email o teléfono"
              value={contact}
              onChange={(event) => setContact(event.target.value)}
            />
          </FormField>

          <FormField label="Tarifa por hora" htmlFor="newClientRate">
            <RateInputs
              idPrefix="newClient"
              rate={newRate}
              currency={newRateCurrency}
              onRate={setNewRate}
              onCurrency={setNewRateCurrency}
            />
          </FormField>

          <button
            type="submit"
            disabled={saving || deleting !== null || !name.trim()}
            className="primary-action justify-self-start sm:col-span-2"
          >
            {saving ? "Guardando…" : "Guardar cliente"}
          </button>
        </div>
        {formError && <p role="alert" className="text-sm text-danger">{formError}</p>}
        {pendingFolder && (
          <div className="flex flex-wrap items-center gap-2">
            <p role="alert" className="text-sm text-danger wrap-anywhere">
              Se guardó el contacto de {pendingFolder}. No se pudo crear su carpeta de cotizaciones.
            </p>
            <button type="button" className="secondary-action" disabled={saving || deleting !== null} onClick={() => void retryFolder()}>
              Reintentar carpeta
            </button>
          </div>
        )}
      </form>

      <section aria-labelledby="saved-clients-heading" className="space-y-3">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2 id="saved-clients-heading" className="font-semibold">Clientes guardados</h2>
          <p className="text-sm text-text-soft">
            {clients.length === 1 ? "1 cliente" : `${clients.length} clientes`}
          </p>
        </div>
        <input
          type="search"
          aria-label="Buscar clientes"
          placeholder="Buscar por nombre o contacto"
          className={inputClassName}
          value={query}
          onChange={(event) => setQuery(event.target.value)}
        />
        {notice && <p role="status" className="text-sm text-success">{notice}</p>}
        {deleteError && <p role="alert" className="text-sm text-danger">{deleteError}</p>}
        {clients.length === 0 ? (
          <p className="rounded-lg border border-border p-4 text-sm text-text-soft">
            Los clientes que cotices aparecerán aquí. También puedes agregar uno ahora.
          </p>
        ) : visible.length === 0 ? (
          <p className="rounded-lg border border-border p-4 text-sm text-text-soft">
            Ningún cliente coincide con la búsqueda.
          </p>
        ) : (
          <ul className="surface-list">
            {visible.map((client) => {
              if (editingId === client.id) {
                return (
                  <li key={client.id} className="px-4 py-3">
                    <form onSubmit={handleSaveEdit} className="space-y-2">
                      <div className="grid gap-3 sm:grid-cols-3">
                        <input
                          aria-label="Nombre o empresa"
                          className={inputClassName}
                          required
                          value={editName}
                          onChange={(event) => setEditName(event.target.value)}
                        />
                        <input
                          aria-label="Contacto"
                          className={inputClassName}
                          placeholder="Email o teléfono"
                          value={editContact}
                          onChange={(event) => setEditContact(event.target.value)}
                        />
                        <RateInputs
                          idPrefix="editClient"
                          rate={editRate}
                          currency={editRateCurrency}
                          onRate={setEditRate}
                          onCurrency={setEditRateCurrency}
                        />
                      </div>
                      {editError && <p role="alert" className="text-sm text-danger">{editError}</p>}
                      <div className="flex gap-2">
                        <button
                          type="submit"
                          disabled={!editName.trim()}
                          className="primary-action"
                        >
                          Guardar
                        </button>
                        <button
                          type="button"
                          onClick={() => setEditingId(null)}
                          className="secondary-action"
                        >
                          Cancelar
                        </button>
                      </div>
                    </form>
                  </li>
                );
              }
              const s = stats.get(client.name.trim().toLowerCase());
              return (
              <li
                key={client.id}
                className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 px-4 py-3"
              >
                <div className="min-w-0 flex-[1_1_10rem]">
                  <p className="break-words text-sm font-semibold">{client.name}</p>
                  <p className="mt-1 break-words text-sm text-text-soft">
                    {client.contact || "Sin contacto"}
                  </p>
                  {client.hourlyRate !== null && client.hourlyRateCurrency && (
                    <p className="mt-1 break-words text-sm text-text-soft">
                      Tarifa: {formatCurrency(client.hourlyRate, client.hourlyRateCurrency)}/h
                    </p>
                  )}
                  <p className="mt-1 break-words text-sm text-text-faint">
                    {s
                      ? `${s.count === 1 ? "1 cotización" : `${s.count} cotizaciones`} · ${Object.entries(
                          s.totals,
                        )
                          .map(([cur, total]) => formatCurrency(total, cur as Currency))
                          .join(" + ")}`
                      : "0 cotizaciones"}
                  </p>
                </div>
                <button
                  type="button"
                  aria-label={`Editar a ${client.name}`}
                  disabled={saving || deleting !== null}
                  onClick={() => startEdit(client)}
                  className="secondary-action"
                >
                  Editar
                </button>
                <button
                  type="button"
                  aria-label={`Eliminar a ${client.name}`}
                  disabled={saving || deleting !== null}
                  onClick={() => handleDelete(client.id)}
                  className="secondary-action text-danger"
                >
                  {deleting === client.id ? "Eliminando…" : "Eliminar"}
                </button>
              </li>
              );
            })}
          </ul>
        )}
      </section>
    </div>
  );
}
