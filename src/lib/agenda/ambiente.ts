import { detectarPlataforma } from "@/lib/instalar-app/regras";
import type { AmbienteDitado } from "./ditado";

/** Aparelho e modo em que o Hub está aberto. Só no navegador. */
export function ambienteDoNavegador(): AmbienteDitado {
  const nav = navigator as Navigator & { standalone?: boolean };
  return {
    plataforma: detectarPlataforma(nav.userAgent, nav.maxTouchPoints ?? 0),
    instalado: window.matchMedia("(display-mode: standalone)").matches || nav.standalone === true,
  };
}
