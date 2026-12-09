import type { ComplexityLevel, ProjectType } from "./schema";

export interface ArchetypeItem {
  name: string;
  complexity: ComplexityLevel;
  hours: number;
}

export interface ProjectArchetype {
  id: string;
  label: string;
  /** Al aplicar la plantilla, también fija "Tipo de proyecto" a este valor. */
  projectType: ProjectType;
  items: ArchetypeItem[];
}

/**
 * Plantillas de arranque rápido: al elegir una, reemplaza la lista de
 * funcionalidades con ítems y horas típicas para ese tipo de proyecto
 * (editables después) y fija "Tipo de proyecto" al valor correspondiente.
 * Puramente una ayuda de UI — no se guarda en la cotización ni en el
 * historial. Una por cada `PROJECT_TYPES` (menos "Otro", que no tiene un
 * patrón típico).
 */
export const PROJECT_ARCHETYPES: ProjectArchetype[] = [
  {
    id: "web",
    label: "Web (sitio informativo / landing)",
    projectType: "Web",
    items: [
      { name: "Diseño y maquetación de páginas principales", complexity: "Media", hours: 12 },
      { name: "Adaptación responsive (móvil/tablet)", complexity: "Baja", hours: 8 },
      { name: "Formulario de contacto y validaciones", complexity: "Baja", hours: 4 },
      { name: "SEO básico y optimización de rendimiento", complexity: "Baja", hours: 6 },
      { name: "Despliegue y configuración de dominio", complexity: "Baja", hours: 3 },
    ],
  },
  {
    id: "web_app",
    label: "Web App (Next.js / Node / Postgres)",
    projectType: "Web App",
    items: [
      { name: "Autenticación y gestión de usuarios", complexity: "Media", hours: 16 },
      { name: "API backend (Node + Postgres)", complexity: "Alta", hours: 40 },
      { name: "Interfaz de usuario (Next.js)", complexity: "Media", hours: 32 },
      { name: "Despliegue y configuración inicial", complexity: "Baja", hours: 8 },
    ],
  },
  {
    id: "mobile",
    label: "App Móvil (React Native)",
    projectType: "App Móvil",
    items: [
      { name: "Pantallas principales y navegación", complexity: "Media", hours: 32 },
      { name: "Integración con backend/API", complexity: "Media", hours: 20 },
      { name: "Notificaciones push", complexity: "Baja", hours: 8 },
      { name: "Publicación en tiendas (App Store / Play Store)", complexity: "Baja", hours: 8 },
    ],
  },
  {
    id: "desktop",
    label: "Escritorio (Tauri / Electron)",
    projectType: "Escritorio",
    items: [
      { name: "Interfaz de usuario principal", complexity: "Media", hours: 24 },
      { name: "Persistencia local (SQLite / archivos)", complexity: "Media", hours: 16 },
      { name: "Empaquetado e instaladores (Win/Mac/Linux)", complexity: "Media", hours: 10 },
      { name: "Actualizaciones automáticas", complexity: "Baja", hours: 8 },
    ],
  },
  {
    id: "web_desktop",
    label: "Web + Escritorio",
    projectType: "Web + Escritorio",
    items: [
      { name: "Núcleo compartido (lógica de negocio)", complexity: "Alta", hours: 24 },
      { name: "Interfaz web", complexity: "Media", hours: 24 },
      { name: "Interfaz de escritorio", complexity: "Media", hours: 24 },
      { name: "Sincronización de datos entre plataformas", complexity: "Alta", hours: 16 },
    ],
  },
  {
    id: "saas",
    label: "SaaS",
    projectType: "SaaS",
    items: [
      { name: "Autenticación multi-usuario y organizaciones", complexity: "Alta", hours: 24 },
      { name: "Suscripciones y facturación (Stripe)", complexity: "Alta", hours: 24 },
      { name: "Panel de administración", complexity: "Media", hours: 20 },
      { name: "Onboarding y planes de uso", complexity: "Media", hours: 12 },
    ],
  },
  {
    id: "ecommerce",
    label: "E-commerce",
    projectType: "E-commerce",
    items: [
      { name: "Catálogo de productos y carrito", complexity: "Media", hours: 24 },
      { name: "Pasarela de pagos", complexity: "Alta", hours: 16 },
      { name: "Gestión de pedidos e inventario", complexity: "Media", hours: 20 },
      { name: "Panel de administración", complexity: "Media", hours: 16 },
    ],
  },
  {
    id: "crm",
    label: "CRM",
    projectType: "CRM",
    items: [
      { name: "Gestión de contactos y clientes", complexity: "Media", hours: 20 },
      { name: "Pipeline de ventas / oportunidades", complexity: "Alta", hours: 24 },
      { name: "Reportes y dashboards", complexity: "Media", hours: 16 },
      { name: "Roles y permisos de usuario", complexity: "Media", hours: 12 },
    ],
  },
  {
    id: "api_integration",
    label: "API / Integración",
    projectType: "API / Integración",
    items: [
      { name: "Diseño de endpoints y documentación (OpenAPI)", complexity: "Media", hours: 12 },
      { name: "Implementación de la API", complexity: "Alta", hours: 32 },
      { name: "Integración con servicio(s) externo(s)", complexity: "Media", hours: 16 },
      { name: "Pruebas y manejo de errores", complexity: "Media", hours: 10 },
    ],
  },
  {
    id: "automation",
    label: "Automatización",
    projectType: "Automatización",
    items: [
      { name: "Análisis del proceso a automatizar", complexity: "Baja", hours: 6 },
      { name: "Desarrollo del script / bot", complexity: "Media", hours: 20 },
      { name: "Programación de tareas (cron / triggers)", complexity: "Baja", hours: 6 },
      { name: "Monitoreo y manejo de errores", complexity: "Media", hours: 8 },
    ],
  },
  {
    id: "ai",
    label: "IA",
    projectType: "IA",
    items: [
      { name: "Preparación e ingesta de datos", complexity: "Media", hours: 16 },
      { name: "Integración de modelo/LLM (API o embeddings)", complexity: "Alta", hours: 24 },
      { name: "Interfaz para interactuar con el modelo", complexity: "Media", hours: 16 },
      { name: "Pruebas y ajuste de prompts/resultados", complexity: "Media", hours: 12 },
    ],
  },
];

/** Nombre de ítem (es) -> su traducción al inglés, para cotizaciones con idioma "en". */
const ITEM_NAMES_EN: Record<string, string> = {
  "Diseño y maquetación de páginas principales": "Design and layout of main pages",
  "Adaptación responsive (móvil/tablet)": "Responsive adaptation (mobile/tablet)",
  "Formulario de contacto y validaciones": "Contact form and validations",
  "SEO básico y optimización de rendimiento": "Basic SEO and performance optimization",
  "Despliegue y configuración de dominio": "Deployment and domain setup",
  "Autenticación y gestión de usuarios": "Authentication and user management",
  "API backend (Node + Postgres)": "Backend API (Node + Postgres)",
  "Interfaz de usuario (Next.js)": "User interface (Next.js)",
  "Despliegue y configuración inicial": "Deployment and initial setup",
  "Pantallas principales y navegación": "Main screens and navigation",
  "Integración con backend/API": "Backend/API integration",
  "Notificaciones push": "Push notifications",
  "Publicación en tiendas (App Store / Play Store)": "Store publishing (App Store / Play Store)",
  "Interfaz de usuario principal": "Main user interface",
  "Persistencia local (SQLite / archivos)": "Local persistence (SQLite / files)",
  "Empaquetado e instaladores (Win/Mac/Linux)": "Packaging and installers (Win/Mac/Linux)",
  "Actualizaciones automáticas": "Automatic updates",
  "Núcleo compartido (lógica de negocio)": "Shared core (business logic)",
  "Interfaz web": "Web interface",
  "Interfaz de escritorio": "Desktop interface",
  "Sincronización de datos entre plataformas": "Cross-platform data sync",
  "Autenticación multi-usuario y organizaciones": "Multi-user authentication and organizations",
  "Suscripciones y facturación (Stripe)": "Subscriptions and billing (Stripe)",
  "Panel de administración": "Admin panel",
  "Onboarding y planes de uso": "Onboarding and usage plans",
  "Catálogo de productos y carrito": "Product catalog and cart",
  "Pasarela de pagos": "Payment gateway",
  "Gestión de pedidos e inventario": "Order and inventory management",
  "Gestión de contactos y clientes": "Contact and client management",
  "Pipeline de ventas / oportunidades": "Sales pipeline / opportunities",
  "Reportes y dashboards": "Reports and dashboards",
  "Roles y permisos de usuario": "User roles and permissions",
  "Diseño de endpoints y documentación (OpenAPI)": "Endpoint design and documentation (OpenAPI)",
  "Implementación de la API": "API implementation",
  "Integración con servicio(s) externo(s)": "Integration with external service(s)",
  "Pruebas y manejo de errores": "Testing and error handling",
  "Análisis del proceso a automatizar": "Analysis of the process to automate",
  "Desarrollo del script / bot": "Script / bot development",
  "Programación de tareas (cron / triggers)": "Task scheduling (cron / triggers)",
  "Monitoreo y manejo de errores": "Monitoring and error handling",
  "Preparación e ingesta de datos": "Data preparation and ingestion",
  "Integración de modelo/LLM (API o embeddings)": "Model/LLM integration (API or embeddings)",
  "Interfaz para interactuar con el modelo": "Interface to interact with the model",
  "Pruebas y ajuste de prompts/resultados": "Prompt/result testing and tuning",
};

const ITEM_NAMES_ES = Object.fromEntries(Object.entries(ITEM_NAMES_EN).map(([es, en]) => [en, es]));

/** Nombre de un ítem de arquetipo en el idioma pedido; un nombre que no es de arquetipo se devuelve igual. */
export function translateArchetypeItemName(name: string, to: "es" | "en"): string {
  return (to === "en" ? ITEM_NAMES_EN[name] : ITEM_NAMES_ES[name]) ?? name;
}

export function archetypeItemsFor(archetype: ProjectArchetype, lang: "es" | "en"): ArchetypeItem[] {
  return archetype.items.map((item) => ({ ...item, name: translateArchetypeItemName(item.name, lang) }));
}
