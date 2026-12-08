import { Contas } from "@/components/social/contas";
import { Aviso } from "@/components/social/ui";
import { requireEscritorio } from "@/lib/acesso";
import { configSocial } from "@/lib/social/leitura";

export default async function ContasSocial() {
  await requireEscritorio();
  const config = await configSocial();
  return config.ok ? <Contas config={config.config} /> : <Aviso tom="erro">{config.mensagem}</Aviso>;
}
