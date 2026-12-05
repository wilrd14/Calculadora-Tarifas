import { useEffect, useRef, useState } from "react";
import { getVersion } from "@tauri-apps/api/app";
import { isTauri } from "@tauri-apps/api/core";
import { check, type Update } from "@tauri-apps/plugin-updater";
import { SectionHeading } from "../../components/FormField";

interface UpdateSectionProps {
  flushDrafts: () => Promise<boolean>;
  onBusy: (busy: boolean) => void;
}

export function UpdateSection({ flushDrafts, onBusy }: UpdateSectionProps) {
  const [version, setVersion] = useState("");
  const [update, setUpdate] = useState<Update | null>(null);
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState("");
  const [error, setError] = useState("");
  const running = useRef(false);
  const native = isTauri();

  useEffect(() => {
    if (native) void getVersion().then(setVersion).catch(console.error);
  }, [native]);

  useEffect(() => () => {
    if (update) void update.close().catch(console.error);
  }, [update]);

  async function checkForUpdates() {
    if (running.current) return;
    running.current = true;
    setBusy(true);
    setUpdate(null);
    setError("");
    setStatus("Buscando actualizaciones…");
    try {
      const available = await check({ timeout: 15_000 });
      setUpdate(available);
      setStatus(available ? `Versión ${available.version} disponible.` : "Estás al día.");
    } catch (cause) {
      console.error("Error buscando actualizaciones:", cause);
      setStatus("");
      setError("No se pudo consultar el canal de actualizaciones. Comprueba tu conexión e intenta de nuevo.");
    } finally {
      running.current = false;
      setBusy(false);
    }
  }

  async function installUpdate() {
    if (!update || running.current) return;
    running.current = true;
    setBusy(true);
    onBusy(true);
    setError("");
    setStatus("Guardando borradores…");
    try {
      if (!await flushDrafts()) {
        setStatus("");
        setError("Hay borradores sin guardar. Resuelve el problema de guardado y vuelve a intentar la actualización.");
        return;
      }

      let downloaded = 0;
      let length: number | undefined;
      setStatus("Descargando actualización…");
      await update.downloadAndInstall((event) => {
        if (event.event === "Started") length = event.data.contentLength;
        if (event.event === "Progress") {
          downloaded += event.data.chunkLength;
          if (length) setStatus(`Descargando actualización… ${Math.min(100, Math.floor(downloaded * 100 / length))}%`);
        }
        if (event.event === "Finished") setStatus("Preparando la instalación…");
      });
      setUpdate(null);
      setStatus("Instalador iniciado. Vuelve a abrir la aplicación cuando termine.");
    } catch (cause) {
      console.error("Error instalando la actualización:", cause);
      setStatus("");
      setError("No se pudo completar la actualización. Puedes volver a intentarlo.");
    } finally {
      running.current = false;
      setBusy(false);
      onBusy(false);
    }
  }

  return (
    <section className="settings-card max-w-5xl">
      <SectionHeading>Actualizaciones</SectionHeading>
      {version && <p className="text-text-soft">Versión instalada {version}</p>}
      {!native && <p className="text-text-soft">Las actualizaciones están disponibles en la aplicación de escritorio.</p>}
      {update && <p>Versión disponible <strong>{update.version}</strong>. Guarda tu trabajo antes de actualizar. La aplicación se cerrará durante la instalación.</p>}
      <div className="flex flex-wrap gap-2">
        <button type="button" className={update ? "secondary-action" : "primary-action"} disabled={!native || busy} onClick={() => void checkForUpdates()}>
          Buscar actualizaciones
        </button>
        {update && (
          <button type="button" className="primary-action" disabled={busy} onClick={() => void installUpdate()}>
            Actualizar
          </button>
        )}
      </div>
      <p role="status" className={status ? "text-sm text-text-soft" : "sr-only"}>{status}</p>
      {error && <p role="alert" className="text-sm text-danger">{error}</p>}
    </section>
  );
}
