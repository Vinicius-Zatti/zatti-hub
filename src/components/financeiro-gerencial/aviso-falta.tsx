/** Fica logo acima do botão travado e diz o que falta para liberar. Sem pendência, não aparece. */
export function AvisoFalta({ itens, acao = "salvar" }: { itens: (string | false | null | undefined)[]; acao?: string }) {
  const faltas = itens.filter((x): x is string => Boolean(x));
  if (faltas.length === 0) return null;
  return (
    <div role="status" className="rounded-lg border border-ambar bg-ambar/10 p-3 text-sm text-cinza">
      <p className="font-semibold text-azul-noite">Para {acao}, falta:</p>
      <ul className="mt-1 list-disc pl-5">
        {faltas.map((f) => (
          <li key={f} className="break-words">
            {f}
          </li>
        ))}
      </ul>
    </div>
  );
}
