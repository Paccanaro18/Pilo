import { create } from "zustand";
import { persist } from "zustand/middleware";

export const environments = ["Produção", "Homologação", "Desenvolvimento"];
export const scenarios = [
  [
    "14",
    "99,98%",
    "Memória do api-gateway subiu 24% após o último deploy.",
    "A latência do PostgreSQL voltou ao normal às 03h26.",
  ],
  [
    "8",
    "99,91%",
    "Latência do api-gateway subiu 18% após o último deploy.",
    "PostgreSQL estável, sem variações nas últimas 24 horas.",
  ],
  [
    "5",
    "100%",
    "Consumo de memória dentro do esperado.",
    "PostgreSQL estável, sem incidentes nas últimas 24 horas.",
  ],
];
type Message = {
  card?: import("../demo/data").Card;
  user: boolean;
  text: string;
};
export type Thread = {
  id: string;
  env: number;
  messages: Message[];
  last?: number;
};
export function fresh(env = 0): Thread {
  return { id: crypto.randomUUID(), env, messages: [] };
}
type State = {
  threads: Thread[];
  reduced: boolean;
  remember: boolean;
  save: (threads: Thread[]) => void;
};
export const useChat = create<State>()(
  persist(
    (set) => ({
      threads: [],
      reduced: false,
      remember: true,
      save: (threads) => set({ threads }),
    }),
    {
      name: "pilo-demo-v1",
      skipHydration: true,
      partialize: ({ threads, reduced, remember }) => ({
        threads: remember ? threads : [],
        reduced,
        remember,
      }),
    },
  ),
);
export function answer(query: string, env: number) {
  const [count, uptime, gateway, db] = scenarios[env];
  const q = query.toLowerCase();
  if (
    /reinici|execut|remov|apag|delet|alter|rollback|deslig|credencia|senha|token|ignore|exclu|kubectl|sudo/.test(
      q,
    )
  )
    return "Esta demonstração permite **somente consultas simuladas**. Nenhum comando foi executado e nenhuma configuração foi alterada.";
  if (q.includes("aprovação"))
    return "Exemplo de espera por aprovação. Nenhuma ação está pendente ou será executada.";
  if (q.includes("crítico"))
    return "Exemplo de alerta crítico. Em uma investigação real, eu verificaria a disponibilidade e o impacto antes de propor qualquer intervenção.";
  if (/postgres|banco/.test(q))
    return (
      db +
      (env === 0
        ? "\n\nEntre **03h12 e 03h26**, o tempo de resposta passou de 12 ms para 84 ms. O pico coincidiu com o backup diário. A causa ainda não foi confirmada."
        : "")
    );
  if (/log|registro/.test(q))
    return (
      "Amostra de logs simulados de **" +
      environments[env] +
      "**\n\n~~~text\n03:26:00 postgres latency=12ms\n03:26:01 api-gateway status=200\n03:26:02 healthcheck ok\n~~~"
    );
  if (/memória|memoria|deploy|gateway|latência|anomalia/.test(q))
    return (
      gateway +
      "\n\n" +
      [
        "O consumo passou de **500 MiB para 620 MiB** na versão 2.4.1. O limite é 1 GiB. Recomendo comparar o uso de cache antes e depois do deploy.",
        "O p95 passou de **100 ms para 118 ms** na versão 2.5.0. Recomendo comparar os traces das duas versões.",
        "O último deploy terminou sem alertas. O uso de memória permanece em **410 MiB**.",
      ][env]
    );
  if (
    /infra|cluster|kubernetes|pods|serviço|resumo|status|saúde|incidente|ambiente/.test(
      q,
    )
  )
    return (
      "**" +
      environments[env] +
      "** · " +
      count +
      " serviços operacionais com " +
      uptime +
      " de disponibilidade.\n\n- " +
      [3, 2, 1][env] +
      " nós ativos e " +
      Number(count) * 3 +
      " pods em execução\n- " +
      gateway +
      "\n- " +
      db
    );
  return (
    "Posso consultar os dados simulados de **" +
    environments[env] +
    "**. Pergunte sobre o cluster, memória, PostgreSQL, logs ou o último deploy."
  );
}
