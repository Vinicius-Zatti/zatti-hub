import { Perfis } from "@/components/social/perfis";
import { Aviso } from "@/components/social/ui";
import { requireEscritorio } from "@/lib/acesso";
import { configSocial } from "@/lib/social/leitura";

export default async function PerfisSocial() {
  await requireEscritorio();
  const config = await configSocial();
  return config.ok ? <Perfis config={config.config} /> : <Aviso tom="erro">{config.mensagem}</Aviso>;
}
