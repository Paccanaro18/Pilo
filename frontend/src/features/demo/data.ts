import { z } from "zod";
export const services = [
  "api-gateway",
  "postgresql",
  "redis",
  "worker-service",
  "rabbitmq",
  "auth-service",
  "nginx",
  "config-service",
  "notification-service",
  "scheduler-service",
  "prometheus",
  "grafana",
  "loki",
  "tempo",
];
export const metrics = [
  "Latência P95",
  "Erros",
  "CPU",
  "Memória",
  "Latência P50",
  "Latência P99",
  "Disponibilidade",
  "Requisições/s",
  "Disco",
];
export const units = ["ms", "%", "%", "MiB", "ms", "ms", "%", "req/s", "%"];
export const cases = [
  {
    title: "Deploy defeituoso",
    service: 0,
    metric: 1,
    normal: 0.2,
    peak: 18.7,
    log: "HTTP 500 · pool exhausted",
    cause: "O limite de conexões caiu de 80 para 12 na versão 2.4.1.",
    alternative: "Pico de tráfego",
    action: "Rollback de 2.4.1 para 2.4.0",
    risk: "Substituição gradual de 6 pods",
    prevent: "Validar o pool de conexões antes de cada deploy.",
  },
  {
    title: "Vazamento de memória",
    service: 0,
    metric: 3,
    normal: 500,
    peak: 976,
    log: "Heap limit · retained objects",
    cause: "O cache cresceu sem liberar objetos após o deploy.",
    alternative: "Carga de dados temporária",
    action: "Rollback de 2.4.1 para 2.4.0",
    risk: "Perda do cache em memória",
    prevent: "Testar retenção de objetos sob carga.",
  },
  {
    title: "Sobrecarga de CPU",
    service: 3,
    metric: 2,
    normal: 32,
    peak: 96,
    log: "CPU throttling · backlog=820",
    cause: "A fila cresceu mais rápido que o processamento.",
    alternative: "Limite de CPU insuficiente",
    action: "Aumentar de 3 para 6 réplicas",
    risk: "Maior custo computacional",
    prevent: "Monitorar o tamanho da fila e ajustar o escalonamento.",
  },
  {
    title: "Latência no PostgreSQL",
    service: 1,
    metric: 0,
    normal: 12,
    peak: 840,
    log: "Connection timeout · pool=40/40",
    cause: "Todas as conexões disponíveis estão ocupadas.",
    alternative: "Consultas bloqueadas",
    action: "Ampliar o pool de 40 para 60 conexões",
    risk: "Aumento da carga no banco",
    prevent: "Monitorar tempo de espera por conexão.",
  },
  {
    title: "Redis indisponível",
    service: 2,
    metric: 6,
    normal: 100,
    peak: 0,
    log: "Connection refused · port=6379",
    cause: "O processo de cache parou de responder.",
    alternative: "Falha de rede",
    action: "Recriar a réplica de cache",
    risk: "Cache frio durante a retomada",
    prevent: "Verificar as sondas de disponibilidade.",
  },
  {
    title: "Falha em cascata",
    service: 4,
    metric: 1,
    normal: 0.1,
    peak: 42,
    log: "Queue unavailable · consumer stalled",
    cause: "A interrupção da fila bloqueou o worker e a API.",
    alternative: "Timeout no consumidor",
    action: "Recuperar RabbitMQ, worker e API nessa ordem",
    risk: "Reprocessamento de mensagens",
    prevent: "Testar retentativas e idempotência.",
  },
];
export const modes = ["metrics", "logs", "services", "deploy", "run"] as const;
const stamp = z.number().int().positive();
const schema = z
  .object({
    kind: z.enum(modes),
    id: z.string().uuid(),
    started: stamp,
    scenario: z
      .number()
      .int()
      .min(-1)
      .max(cases.length - 1),
    metric: z
      .number()
      .int()
      .min(0)
      .max(metrics.length - 1),
    service: z
      .number()
      .int()
      .min(0)
      .max(services.length - 1),
    phase: z.enum([
      "waiting",
      "alert",
      "scan",
      "review",
      "approve",
      "denied",
      "recover",
      "done",
      "closed",
    ]),
    step: z.number().int().min(0).max(5),
    updated: stamp,
    detected: stamp.optional(),
    scanAt: stamp.optional(),
    decision: stamp.optional(),
    completed: stamp.optional(),
    delay: z.number().int().min(0).max(60000),
    audit: z.array(z.string()),
  })
  .strict()
  .refine(
    (c) =>
      c.kind !== "run" ||
      (c.scenario >= 0 &&
        cases[c.scenario].service === c.service &&
        cases[c.scenario].metric === c.metric &&
        (c.phase !== "done" || !!(c.completed && c.detected && c.decision))),
  );
export type Card = z.infer<typeof schema>;
export function parse(value: unknown) {
  return schema.safeParse(value).data;
}
export function live(c?: Card) {
  return c && c.scenario >= 0 && !["done", "closed"].includes(c.phase);
}
export function createCard(kind: Card["kind"], index = -1, delay = 0): Card {
  const now = Date.now(),
    incident = cases[index];
  return schema.parse({
    kind,
    id: crypto.randomUUID(),
    started: now,
    updated: now,
    scenario: index,
    metric: incident?.metric ?? 0,
    service: incident?.service ?? 0,
    phase: "waiting",
    delay,
    step: 0,
    audit: [],
  });
}
export function queryCard(text: string, active?: Card) {
  const q = text
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "");
  const index = active && live(active) ? active.scenario : -1;
  const kind = /log|registro/.test(q)
    ? "logs"
    : /deploy|versao/.test(q)
      ? "deploy"
      : /infra|servico|cluster|pods|resumo|subutiliz/.test(q) &&
          !/memoria|cpu/.test(q)
        ? "services"
        : /metric|observab|lent|latencia|postgres|cpu|memoria|erro|disco|disponib|requis|api|p95|p50|p99|desempenho/.test(
              q,
            )
          ? "metrics"
          : null;
  if (!kind) return;
  const card = createCard(kind, index);
  const metric = [
    /p95|^(?!.*p(?:50|99)).*(?:latencia|lent)/,
    /erro/,
    /cpu/,
    /memoria/,
    /p50/,
    /p99/,
    /disponib/,
    /requis/,
    /disco/,
  ].findIndex((x) => x.test(q));
  const service = services.findIndex((s) => q.includes(s));
  if (service >= 0) card.service = service;
  else if (q.includes("postgres")) card.service = 1;
  if (metric >= 0) card.metric = metric;
  else if (index < 0 && card.service === 0) card.metric = 3;
  if (active && index >= 0) card.started = active.started;
  return card;
}
export const clock = (t: number) => new Date(t).toLocaleTimeString("pt-BR");
export const number = (v: number) =>
  v.toLocaleString("pt-BR", { maximumFractionDigits: 2 });
export function reading(
  c: Card,
  env: number,
  service: number,
  m: number,
  after = true,
) {
  const incident = cases[c.scenario];
  const base = [
    service === 1 ? 12 : [86, 118, 68][env],
    0.2,
    21 + service * 3,
    service ? 190 + service * 37 : [620, 480, 410][env],
    service === 1 ? 7 : 43,
    service === 1 ? 28 : 165,
    100,
    1120 - service * 70,
    36 + service,
  ][m];
  if (incident && service === incident.service) {
    if (incident.metric === m) return after ? incident.peak : incident.normal;
    if (c.scenario === 0 && after)
      return [840, 18.7, 81, 790, 480, 1340, 81.3, 1120, 36][m];
    if (c.scenario === 3 && after) return m === 4 ? 450 : m === 5 ? 1190 : base;
  }
  if (c.scenario === 5 && after && [0, 3].includes(service) && m === 1)
    return 21;
  if (!incident && !service && !after && env === 0 && m === 3) return 500;
  if (!incident && !service && !after && env === 1 && m === 0) return 100;
  return base;
}
export const steps = [
  "Consultando métricas",
  "Inspecionando logs",
  "Verificando pods",
  "Comparando versões",
  "Correlacionando evidências",
];
export const recovery = [
  "Registrando a decisão",
  "Aplicando a correção simulada",
  "Verificando serviços",
  "Validando métricas",
  "Confirmando estabilidade",
];
export function evidence(c: Card) {
  const a = cases[c.scenario];
  return [
    metrics[c.metric] +
      " · " +
      number(a.normal) +
      " → " +
      number(a.peak) +
      " " +
      units[c.metric],
    a.log,
    "Kubernetes · " + services[a.service] + " com sinal de degradação",
    c.scenario < 2
      ? "2.4.0 → 2.4.1 antes do alerta"
      : "Versão inalterada na janela do incidente",
    a.cause,
  ];
}
export function report(c: Card, env: string) {
  const a = cases[c.scenario];
  return [
    "# " + a.title + " · Simulação",
    env +
      " · " +
      services[a.service] +
      " · " +
      (c.scenario === 1 || c.scenario === 2 ? "Atenção" : "Crítico"),
    "Detecção em " +
      number(((c.detected ?? c.started) - c.started) / 1000) +
      " s · Recuperação em " +
      number(((c.completed ?? c.updated) - (c.detected ?? c.started)) / 1000) +
      " s após detecção",
    "## Evidências",
    ...evidence(c),
    "Hipótese alternativa · " + a.alternative,
    "Limitação · Dados sintéticos, sem validação em produção.",
    "## Correção simulada",
    a.action,
    a.risk,
    "Valor final · " + number(a.normal) + " " + units[a.metric],
    "## Histórico",
    ...c.audit,
    "## Prevenção",
    a.prevent,
  ].join("\n\n");
}
