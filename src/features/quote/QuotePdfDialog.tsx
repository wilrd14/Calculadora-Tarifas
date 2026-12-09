import { useEffect, useId, useRef } from "react";

interface QuotePdfDialogProps {
  url: string;
  path: string;
  fileSaved?: boolean;
  exporting: boolean;
  error?: string;
  onClose: () => void;
  onExport: () => void;
}

export function QuotePdfDialog({ url, path, fileSaved, exporting, error, onClose, onExport }: QuotePdfDialogProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const titleId = useId();

  useEffect(() => {
    const dialog = dialogRef.current;
    dialog?.showModal();
    return () => dialog?.close();
  }, []);

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby={titleId}
      aria-busy={exporting}
      className="pdf-dialog"
      onCancel={(event) => {
        event.preventDefault();
        if (!exporting) onClose();
      }}
    >
      <header className="flex flex-wrap items-center justify-between gap-3 border-b border-border p-4">
        <h2 id={titleId} className="text-base font-semibold">Vista previa de la cotización</h2>
        <div className="flex flex-wrap gap-2">
          <button type="button" className="secondary-action" disabled={exporting} onClick={onClose}>
            Volver a editar
          </button>

        </div>
      </header>
      <div className="pdf-dialog-body">
        <iframe className="pdf-dialog-document" title="Documento PDF de la cotización" src={url} />
        <aside className="pdf-export">
          <h3 className="font-bold">Destino de guardado</h3>
          <p className="mt-2 text-text-soft wrap-anywhere">{path}</p>
          <button type="button" className="primary-action mt-4 w-full" disabled={exporting} onClick={onExport}>
            {exporting ? "Guardando…" : fileSaved ? "Reintentar registro" : "Exportar PDF"}
          </button>
          {error && <p className="mt-3 text-danger" role="alert">{error}</p>}
        </aside>
      </div>
    </dialog>
  );
}
