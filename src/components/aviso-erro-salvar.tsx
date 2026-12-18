"use client";

/** Erro de gravação visível acima da grade (18/12/2026, Cadastros > Editar produtos da The House).
 * O status por linha fica na última coluna de uma tabela larga que rola para o lado: a mensagem
 * existia, mas ficava fora da tela e quem salvou achou que tinha gravado. Este aviso repete cada
 * erro junto do botão "Salvar todos", com o item, e some quando a linha volta a salvar. */
export type StatusComErro = { tipo: string; msg?: string } | undefined;

export function errosDeSalvar(
  status: Record<string, StatusComErro>,
  rotulo: (chave: string) => string = (c) => c,
): { chave: string; item: string; msg: string }[] {
  return Object.entries(status)
    .filter(([, s]) => s?.tipo === "erro")
    .map(([chave, s]) => ({ chave, item: rotulo(chave), msg: s?.msg || "Não foi possível salvar." }));
}

export function AvisoErroSalvar({
  status,
  rotulo,
}: {
  status: Record<string, StatusComErro>;
  rotulo?: (chave: string) => string;
}) {
  const erros = errosDeSalvar(status, rotulo);
  if (erros.length === 0) return null;
  const grupos = new Map<string, string[]>();
  for (const e of erros) grupos.set(e.msg, [...(grupos.get(e.msg) ?? []), e.item]);
  return (
    <div role="alert" className="rounded-lg border border-vermelho bg-vermelho/10 px-3 py-2 text-sm text-vermelho">
      <p className="font-bold">
        {erros.length === 1 ? "1 item não foi salvo" : `${erros.length} itens não foram salvos`}. Nada dele mudou no
        cadastro.
      </p>
      {[...grupos.entries()].map(([msg, itens]) => (
        <p key={msg}>
          {msg} <span className="font-semibold">({itens.join(", ")})</span>
        </p>
      ))}
    </div>
  );
}
