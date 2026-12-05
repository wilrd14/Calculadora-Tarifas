import assert from "node:assert/strict";
import { win32 } from "node:path";
import { test } from "node:test";
import {
  clientQuoteDirectory,
  clientQuoteFolderName,
  ensureClientQuoteDirectory,
} from "../src/features/clients/quoteDirectory.ts";

test("la carpeta es estable para el nombre tal como se guarda en SQLite", async () => {
  const name = await clientQuoteFolderName("Estudio Norte");
  assert.equal(await clientQuoteFolderName("  Estudio Norte  "), name);
  assert.match(name, /^Estudio Norte - [a-f0-9]{24}$/);
});

test("nombres que Windows o el saneamiento podrían igualar usan carpetas distintas", async () => {
  const names = ["Acme", "ACME", "Acme.", "A/B", "A:B", "A-B"];
  const folders = await Promise.all(names.map(clientQuoteFolderName));
  assert.equal(new Set(folders.map((folder) => folder.toLowerCase())).size, names.length);
});

test("nombres de dispositivos, rutas relativas y nombres largos quedan convertidos en segmentos válidos", async () => {
  const names = ["CON.txt", "LPT¹", "CONOUT$.pdf", "../..", "a".repeat(47) + "😀"];
  const folders = await Promise.all(names.map(clientQuoteFolderName));
  assert.match(folders[0], /^_CON\.txt - /);
  assert.match(folders[1], /^_LPT¹ - /);
  assert.match(folders[2], /^_CONOUT\$\.pdf - /);
  for (const folder of folders) {
    assert.doesNotMatch(folder, /[\\/:*?"<>|\uD800-\uDFFF]/u);
    assert.equal(win32.basename(folder), folder);
    assert.ok(folder.length <= 76);
  }
});

test("resolver la ruta para la vista previa no escribe y el alta crea la misma carpeta", async () => {
  const root = "C:\\Users\\Test\\Documents";
  const created = [];
  globalThis.window = {
    __TAURI_INTERNALS__: {
      invoke(command, args) {
        if (command === "plugin:path|resolve_directory") return Promise.resolve(root);
        if (command === "plugin:path|join") return Promise.resolve(win32.join(...args.paths));
        if (command === "plugin:fs|mkdir") {
          created.push(args);
          return Promise.resolve();
        }
        throw new Error(`Comando inesperado: ${command}`);
      },
    },
  };

  try {
    const path = await clientQuoteDirectory("Acme");
    assert.equal(path, win32.join(root, "Cotizaciones", await clientQuoteFolderName("Acme")));
    assert.deepEqual(created, []);
    await ensureClientQuoteDirectory("Acme");
    assert.equal(created.length, 1);
    assert.equal(created[0].path, path);
    assert.equal(created[0].options.recursive, true);
  } finally {
    delete globalThis.window;
  }
});
