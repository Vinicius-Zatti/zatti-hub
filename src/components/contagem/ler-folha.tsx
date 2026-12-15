"use client";

import { useRef, useState } from "react";
import { createPortal } from "react-dom";
import { lerFolhaContagemAction } from "@/app/(app)/estoque/contagem/folha-actions";
import { IconeNavegacao } from "@/components/icones-navegacao";
import { ModalFlutuante } from "@/components/modal-flutuante";
import {
  LADO_MAXIMO_FOTO_FOLHA,
  MAXIMO_FOTOS_POR_VEZ,
  type ItemDuvidoso,
  type ItemLido,
  type ItemNumerado,
} from "@/lib/contagem/leitura-folha";
import { mensagemFalhaChamada } from "@/lib/erro-chamada";
import { dimensoesReduzidas } from "@/lib/foto-ficha";

/** Reduz no aparelho: a letra continua legível e a foto cabe no envio. */
async function prepararFoto(arquivo: File): Promise<Blob> {
  const url = URL.createObjectURL(arquivo);
  try {
    const imagem = new Image();
    imagem.src = url;
    await imagem.decode();
    const { largura, altura } = dimensoesReduzidas(imagem.naturalWidth, imagem.naturalHeight, LADO_MAXIMO_FOTO_FOLHA);
    const canvas = document.createElement("canvas");
    canvas.width = largura;
    canvas.height = altura;
    const contexto = canvas.getContext("2d");
    if (!contexto) throw new Error("sem canvas");
    contexto.fillStyle = "#ffffff";
    contexto.fillRect(0, 0, largura, altura);
    contexto.drawImage(imagem, 0, 0, largura, altura);
    const blob = await new Promise<Blob | null>((ok) => canvas.toBlob(ok, "image/jpeg", 0.85));
    if (!blob) throw new Error("sem imagem");
    return blob;
  } finally {
    URL.revokeObjectURL(url);
  }
}

type ValorDiferente = { nome: string; naTela: string; lido: string };
type Resultado = {
  preenchidos: number;
  duvidosos: ItemDuvidoso[];
  diferentes: ValorDiferente[];
  falhas: string[];
  outraData: string | null;
};

/** "Ler folha": fotos da folha preenchida à mão viram quantidades nos campos. Uma
 * foto por página, lidas em sequência; a que falhar não derruba as outras. */
export function LerFolha({
  itens,
  dataBr,
  aplicar,
  className,
}: {
  itens: ItemNumerado[];
  dataBr: string;
  /** Preenche os campos vazios e devolve quantos entraram e o que ficou diferente. */
  aplicar: (lidos: ItemLido[]) => { preenchidos: number; diferentes: ValorDiferente[] };
  className: string;
}) {
  const campoRef = useRef<HTMLInputElement>(null);
  const [aberto, setAberto] = useState(false);
  const [andamento, setAndamento] = useState<string | null>(null);
  const [resultado, setResultado] = useState<Resultado | null>(null);

  async function lerFotos(arquivos: File[]) {
    const fotos = arquivos.slice(0, MAXIMO_FOTOS_POR_VEZ);
    const lidos: ItemLido[] = [];
    const duvidosos: ItemDuvidoso[] = [];
    const falhas: string[] = [];
    let outraData: string | null = null;
    if (arquivos.length > fotos.length) falhas.push(`Só as ${MAXIMO_FOTOS_POR_VEZ} primeiras fotos foram lidas.`);
    setResultado(null);
    for (const [i, arquivo] of fotos.entries()) {
      setAndamento(fotos.length === 1 ? "Lendo a folha..." : `Lendo a foto ${i + 1} de ${fotos.length}...`);
      let foto: Blob;
      try {
        foto = await prepararFoto(arquivo);
      } catch {
        falhas.push(`Foto ${i + 1}: Não consegui abrir. Use JPG, PNG ou WebP.`);
        continue;
      }
      try {
        const envio = new FormData();
        envio.set("foto", foto);
        envio.set("itens", JSON.stringify(itens));
        const r = await lerFolhaContagemAction(envio);
        if ("erro" in r) {
          falhas.push(`Foto ${i + 1}: ${r.erro}`);
          continue;
        }
        lidos.push(...r.leitura.lidos);
        duvidosos.push(...r.leitura.duvidosos);
        if (r.leitura.data && r.leitura.data !== dataBr) outraData = r.leitura.data;
      } catch (falha) {
        falhas.push(`Foto ${i + 1}: ${mensagemFalhaChamada(falha, "Não deu para ler agora. Tente de novo.")}`);
      }
    }
    setAndamento(null);
    setResultado({ ...aplicar(lidos), duvidosos, falhas, outraData });
  }

  const janela = (
    // Lendo, a janela não fecha: os campos atrás dela não podem mudar no meio.
    <ModalFlutuante aberto onFechar={() => setAberto(false)} semBotaoFechar={andamento !== null}>
      <div className="flex flex-col gap-3 text-sm text-cinza" data-ler-folha>
        <h2 className="font-display text-xl font-bold text-azul-noite">Ler folha preenchida</h2>
        <input
          ref={campoRef}
          type="file"
          accept="image/jpeg,image/png,image/webp"
          multiple
          aria-label="Fotos da folha preenchida"
          className="hidden"
          onChange={(e) => {
            const arquivos = Array.from(e.target.files ?? []);
            e.target.value = "";
            if (arquivos.length > 0) void lerFotos(arquivos);
          }}
        />
        {andamento ? (
          <p role="status" className="py-6 text-center font-semibold text-azul-noite">
            {andamento}
            <span className="mt-1 block text-xs font-normal text-cinza-medio">Deixe esta tela aberta até terminar.</span>
          </p>
        ) : (
          <>
            {!resultado && (
              <p>
                Tire uma foto de cada página da lista impressa, de cima, com a folha inteira e boa luz. A IA lê as
                quantidades e preenche os campos vazios. Depois você confere e confirma.
              </p>
            )}
            {resultado && (
              <div role="status" className="flex flex-col gap-3">
                <p className="font-semibold text-azul-noite">
                  {resultado.preenchidos === 0
                    ? "Nenhum campo novo foi preenchido."
                    : `${resultado.preenchidos} ${resultado.preenchidos === 1 ? "item preenchido" : "itens preenchidos"}. Confira com a folha antes de confirmar.`}
                </p>
                {resultado.outraData && (
                  <p className="rounded-lg border border-ambar/60 bg-ambar/10 px-3 py-2">
                    A folha é de {resultado.outraData} e a contagem aberta é de {dataBr}. Confira se é a folha certa.
                  </p>
                )}
                {resultado.falhas.length > 0 && (
                  <ul className="flex flex-col gap-1 text-vermelho">
                    {resultado.falhas.map((f) => (
                      <li key={f}>{f}</li>
                    ))}
                  </ul>
                )}
                {resultado.duvidosos.length > 0 && (
                  <div>
                    <p className="font-semibold text-azul-noite">Estes ficaram para você decidir e digitar na contagem:</p>
                    <ul className="mt-1 divide-y divide-cinza-claro">
                      {resultado.duvidosos.map((d, i) => (
                        <li key={i} className="py-1.5">
                          {d.nome}: {d.lido ? <>li &quot;{d.lido}&quot;</> : "sem quantidade"}
                          {d.observacao && <>, observação &quot;{d.observacao}&quot;</>}
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
                {resultado.diferentes.length > 0 && (
                  <div>
                    <p className="font-semibold text-azul-noite">Já tinham outro número na tela, que foi mantido:</p>
                    <ul className="mt-1 divide-y divide-cinza-claro">
                      {resultado.diferentes.map((d, i) => (
                        <li key={i} className="py-1.5">
                          {d.nome}: na tela {d.naTela}, na folha {d.lido}
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
              </div>
            )}
            <button
              type="button"
              onClick={() => campoRef.current?.click()}
              className={`min-h-11 rounded-lg px-4 text-sm font-bold ${
                resultado ? "border border-cinza-claro text-azul-noite hover:bg-branco" : "bg-ambar text-azul-noite"
              }`}
            >
              {resultado ? "Ler mais fotos" : "Tirar ou escolher fotos"}
            </button>
            {resultado && (
              <button
                type="button"
                onClick={() => setAberto(false)}
                className="min-h-11 rounded-lg bg-ambar px-4 text-sm font-bold text-azul-noite"
              >
                Conferir na contagem
              </button>
            )}
          </>
        )}
      </div>
    </ModalFlutuante>
  );

  return (
    <>
      <button
        type="button"
        onClick={() => {
          setResultado(null);
          setAberto(true);
        }}
        title="Preencher a contagem com a foto da folha escrita à mão"
        className={`flex items-center justify-center gap-1.5 ${className}`}
      >
        <IconeNavegacao nome="camera" className="h-4 w-4 shrink-0" />
        Ler folha preenchida (foto)
      </button>
      {/* No body: dentro do cabeçalho fixo, o rodapé da contagem cobriria a janela. */}
      {aberto && createPortal(janela, document.body)}
    </>
  );
}
