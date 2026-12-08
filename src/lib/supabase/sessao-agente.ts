import "server-only";
import { AsyncLocalStorage } from "node:async_hooks";

// Sessão do agente financeiro (07/12/2026). A porta /api/financeiro/agente roda as mesmas funções da tela
// dentro de `comSessaoAgente`: enquanto durar, `createClient()` fala com o banco com o token da conta do
// agente em vez do cookie de quem está logado. RLS, gatilhos, atestado e auditoria do banco valem iguais,
// com auth.uid() = agente. Fora da porta não há store e nada muda.

const armazenamento = new AsyncLocalStorage<string>();

export function comSessaoAgente<T>(tokenAcesso: string, executar: () => Promise<T>): Promise<T> {
  return armazenamento.run(tokenAcesso, executar);
}

export function tokenSessaoAgente(): string | undefined {
  return armazenamento.getStore();
}
