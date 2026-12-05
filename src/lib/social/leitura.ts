import "server-only";
import { cache } from "react";
import { lerAnalytics, lerFila } from "@/lib/publicacoes/vini";
import { lerConfig } from "@/lib/social/vini";

/** Uma leitura por pedido de página, dividida entre o layout e a tela (React cache). */
export const configSocial = cache(lerConfig);
export const filaSocial = cache(lerFila);
export const analyticsSocial = cache(lerAnalytics);
