"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { registrarDiretoAction, resolverDobroAction } from "@/app/(app)/freelancers/actions";
import { formatarDataBr } from "@/lib/financeiro-gerencial/datas";
import { repartirDireto } from "@/lib/freelancers/grupo";
import { formatarReais } from "@/lib/freelancers/regras";
import { interpretarNumeroDigitado } from "@/lib/numero-campo";

// Só a Zatti vê estes dois blocos (Nara, 01/01/2027).

export function DobrosEmAberto({ dobros }: { dobros: { id: string; nome: string; valor: number; datas: string[] }[] }) {
  const router = useRouter();
  const [ocupado, startTransition] = useTransition();
  const [erro, setErro] = useState("");
  if (dobros.length === 0) return null;
  return (
    <div className="flex flex-col gap-2 rounded-lg border border-ambar/40 bg-ambar/10 p-3 text-sm text-azul-noite">
      <p className="font-semibold">Pode ter pagamento em dobro. O que ainda não foi conferido espera você resolver e não vira pergunta no grupo. Se a despesa já foi lançada, desfaça no dia do pagamento.</p>
      {dobros.map((d) => (
        <div key={d.id} className="flex flex-wrap items-center justify-between gap-2">
          <span>
            {d.nome}: {formatarReais(d.valor)} em {d.datas.map(formatarDataBr).join(" e de novo em ")}
          </span>
          <button
            type="button"
            disabled={ocupado}
            onClick={() =>
              startTransition(async () => {
                const r = await resolverDobroAction(d.id);
                setErro("erro" in r ? r.erro : "");
                router.refresh();
              })
            }
            className="rounded-md border border-cinza-claro bg-branco px-3 py-1.5 text-xs font-semibold disabled:opacity-60"
          >
            Conferi: não é pagamento em dobro
          </button>
        </div>
      ))}
      {erro && <p className="text-vermelho">{erro}</p>}
    </div>
  );
}

export function NaoPagos({ lista }: { lista: { nome: string; dia: string; valor: number }[] }) {
  if (lista.length === 0) return null;
  return (
    <div className="flex flex-col gap-1 rounded-lg border border-ambar/40 bg-ambar/10 p-3 text-sm text-azul-noite">
      <p className="font-semibold">Estava como PG de vários dias e o grupo disse que não foi pago. Confira se os outros dias estão nas listas. O aviso sai quando o total for pago.</p>
      {lista.map((x) => (
        <p key={`${x.nome}-${x.dia}`}>
          {x.nome}: {formatarReais(x.valor)} no total, na lista de {formatarDataBr(x.dia)}
        </p>
      ))}
    </div>
  );
}

export function RegistrarDireto({ abertas, desde, hoje }: { abertas: { freelancerId: string; nome: string; dia: string; falta: number; semDias: number }[]; desde: string; hoje: string }) {
  const router = useRouter();
  const [ocupado, startTransition] = useTransition();
  const [pessoa, setPessoa] = useState("");
  const [pagador, setPagador] = useState("forcepay");
  const [data, setData] = useState("");
  const [valor, setValor] = useState("");
  const [dias, setDias] = useState<string[]>([]);
  const [mensagem, setMensagem] = useState<{ erro: boolean; texto: string } | null>(null);
  const pessoas = [...new Map(abertas.map((a) => [a.freelancerId, a.nome])).entries()].sort((a, b) => a[1].localeCompare(b[1], "pt-BR"));
  const daPessoa = abertas.filter((a) => a.freelancerId === pessoa).sort((a, b) => a.dia.localeCompare(b.dia));
  const numero = interpretarNumeroDigitado(valor) ?? 0;
  const partes = repartirDireto(numero, daPessoa.filter((a) => dias.includes(a.dia)));
  const campo = "rounded-md border border-cinza-claro bg-branco px-3 py-2 text-base sm:text-sm";
  const rotulo = "flex flex-col gap-1 text-sm font-semibold text-azul-noite";

  return (
    <section className="flex flex-col gap-3 rounded-lg border border-cinza-claro bg-branco p-4">
      <div>
        <h2 className="font-display text-lg font-bold text-azul-noite">Registrar pagamento direto</h2>
        <p className="text-sm text-cinza-medio">Para o que só aparece no extrato, como a ForcePay. Fecha as diárias sem lançar despesa, porque ela já entra pelo extrato.</p>
      </div>
      <div className="flex flex-wrap items-end gap-3">
        <label className={rotulo}>
          Freelancer com diária em aberto
          <select value={pessoa} onChange={(e) => { setPessoa(e.target.value); setDias([]); }} className={campo}>
            <option value="">Escolha</option>
            {pessoas.map(([id, nome]) => (
              <option key={id} value={id}>{nome}</option>
            ))}
          </select>
        </label>
        <label className={rotulo}>
          Quem pagou
          <select value={pagador} onChange={(e) => setPagador(e.target.value)} className={campo}>
            <option value="forcepay">ForcePay</option>
            <option value="scheila">Scheila</option>
            <option value="sergio">Sérgio</option>
          </select>
        </label>
        <label className={rotulo}>
          Data do pagamento
          <input type="date" value={data} min={desde} max={hoje} onChange={(e) => setData(e.target.value)} className={campo} />
        </label>
        <label className={rotulo}>
          Valor pago
          <input type="text" inputMode="decimal" value={valor} placeholder="450,00" onChange={(e) => setValor(e.target.value)} className={campo} />
        </label>
      </div>
      {daPessoa[0]?.semDias > 0 && (
        <p className="text-sm font-semibold text-ambar">Esta pessoa já recebeu {formatarReais(daPessoa[0].semDias)} sem dizer de quais dias. Confira antes de registrar outro pagamento.</p>
      )}
      {daPessoa.length > 0 && (
        <fieldset className="flex flex-wrap gap-3 text-sm text-azul-noite">
          <legend className="mb-1 font-semibold">Dias que este pagamento quita (sem saber, deixe sem marcar)</legend>
          {daPessoa.map((a) => (
            <label key={a.dia} className="flex items-center gap-2">
              <input type="checkbox" checked={dias.includes(a.dia)} onChange={(e) => setDias(e.target.checked ? [...dias, a.dia] : dias.filter((d) => d !== a.dia))} />
              {formatarDataBr(a.dia)}: falta {formatarReais(a.falta)}
            </label>
          ))}
        </fieldset>
      )}
      {partes.length > 0 && <p className="text-sm text-cinza-medio">Vai quitar {partes.map((p) => `${formatarReais(p.valor)} de ${formatarDataBr(p.dia)}`).join(", ")}.</p>}
      <button
        type="button"
        disabled={ocupado || !pessoa || !data || !(numero > 0)}
        onClick={() =>
          startTransition(async () => {
            const r = await registrarDiretoAction({ freelancerId: pessoa, data, valor: numero, pagador, diarias: partes });
            setMensagem("erro" in r ? { erro: true, texto: r.erro } : { erro: false, texto: "Registrado. As diárias marcadas foram fechadas." });
            if (!("erro" in r)) { setPessoa(""); setDias([]); setValor(""); }
            router.refresh();
          })
        }
        className="self-start rounded-md bg-azul-noite px-4 py-2.5 text-sm font-semibold text-branco disabled:opacity-60"
      >
        {ocupado ? "Registrando..." : "Registrar pagamento sem lançar despesa"}
      </button>
      {mensagem && <p className={`text-sm ${mensagem.erro ? "text-vermelho" : "text-verde"}`}>{mensagem.texto}</p>}
    </section>
  );
}
