import { useEffect, useState, useRef } from "react";
import dynamic from "next/dynamic";

import {
  Activity,
  ArrowUpRight,
  Check,
  ChevronRight,
  Download,
  Maximize2,
  ShieldCheck,
  TriangleAlert,
  X,
} from "lucide-react";
import {
  cases,
  clock,
  createCard,
  evidence,
  live,
  metrics,
  number,
  parse,
  reading,
  recovery,
  report,
  services,
  steps,
  units,
  type Card,
} from "./data";
import { environments, scenarios, useChat, type Thread } from "../chat/demo";
import "./demo.css";
const Chart = dynamic(() => import("./chart"), {
  ssr: false,
  loading: () => <p>Carregando gráfico…</p>,
});
const titles = {
  metrics: "Métricas",
  services: "Infraestrutura",
  logs: "Logs",
  deploy: "Comparação de versões",
  run: "Incidente",
};
export function latest(thread: Thread) {
  return thread.messages
    .map((m) => parse(m.card))
    .findLast((c) => c?.kind === "run");
}
function update(id: string, card: Card, next: Partial<Card>, note?: string) {
  const { threads, save } = useChat.getState();
  const current = threads[0];
  if (!current) return;
  const active = latest(current);
  if (
    current.id !== id ||
    !active ||
    active.id !== card.id ||
    active.scenario !== card.scenario ||
    active.service !== card.service
  )
    return;
  const now = Date.now();
  save([
    {
      ...current,
      messages: current.messages.map((m) => {
        const old = parse(m.card);
        if (
          !old ||
          old.id !== card.id ||
          old.phase !== card.phase ||
          old.updated !== card.updated
        )
          return m;
        const result = parse({
          ...old,
          ...next,
          updated: now,
          audit: note ? [...old.audit, clock(now) + " · " + note] : old.audit,
        });
        return result ? { ...m, card: result } : m;
      }),
    },
    ...threads.slice(1),
  ]);
}
export function start(index: number, delay: number) {
  const { threads, save } = useChat.getState(),
    [t, ...rest] = threads;
  const card = createCard("run", index, delay);
  const old = latest(t);
  if (old && live(old))
    update(t.id, old, { phase: "closed" }, "Simulação substituída");
  const current = useChat.getState().threads[0];
  card.audit = [clock(card.started) + " · Cenário iniciado"];
  save([
    {
      ...current,
      messages: [
        ...current.messages,
        { user: false, text: "Simulação · " + cases[index].title, card },
      ],
    },
    ...rest,
  ]);
}
export function useProgress(thread?: Thread) {
  const run = thread && latest(thread);
  const id = thread?.id,
    phase = run?.phase,
    updated = run?.updated;
  useEffect(() => {
    if (!id) return;
    const c = latest(useChat.getState().threads[0]);
    if (
      !c ||
      (c.phase === "waiting" && !c.delay) ||
      !["waiting", "scan", "recover"].includes(c.phase)
    )
      return;
    const wait = c.phase === "waiting" ? c.delay : 950;
    const timer = setTimeout(
      () => {
        if (c.phase === "waiting") {
          update(
            id,
            c,
            { phase: "alert", detected: Date.now() },
            "Anomalia detectada",
          );
          return;
        }
        const done = c.step === 4,
          scan = c.phase === "scan";
        update(
          id,
          c,
          {
            step: c.step + 1,
            phase: done ? (scan ? "review" : "done") : c.phase,
            ...(done && !scan ? { completed: Date.now() } : {}),
          },
          (scan ? steps : recovery)[c.step],
        );
      },
      Math.max(0, wait - (Date.now() - c.updated)),
    );
    return () => clearTimeout(timer);
  }, [id, phase, updated, run?.id]);
  return run;
}
export function Launcher({
  launch,
}: {
  launch: (i: number, d: number) => void;
}) {
  const [delay, set] = useState(1000);
  return (
    <div className="launch">
      <p>
        Escolha um incidente isolado. Uma nova simulação encerra a anterior
        nesta conversa.
      </p>
      <label>
        Alerta proativo
        <select value={delay} onChange={(e) => set(+e.target.value)}>
          {[
            [1000, "Após 1 segundo"],
            [15000, "Após 15 segundos"],
            [60000, "Após 1 minuto"],
            [0, "Só ao consultar"],
          ].map(([v, l]) => (
            <option value={v} key={v}>
              {l}
            </option>
          ))}
        </select>
      </label>
      {cases.map((c, i) => (
        <button key={i} onClick={() => launch(i, delay)}>
          {c.title}
          <ChevronRight />
        </button>
      ))}
    </div>
  );
}
function Logs({
  c,
  service,
  action,
}: {
  c: Card;
  service: number;
  action: (i: number) => void;
}) {
  const [q, search] = useState(""),
    [level, set] = useState("Todos"),
    [minutes, period] = useState(30),
    [copied, copy] = useState(false);
  const issue = cases[c.scenario];
  const rows = Array.from({ length: 120 }, (_, i) => {
    const error = issue && service === issue.service && i < 6 && i % 3 !== 2;
    const severity = error ? "ERROR" : i % 6 === 2 ? "WARN" : "INFO";
    const msg = error
      ? issue.log
      : severity === "WARN"
        ? "Retry scheduled"
        : "Health check completed";
    return {
      severity,
      i,
      line: clock(c.started - i * 60000) + "  " + severity + "  " + msg,
    };
  }).filter(
    (r) =>
      r.i < minutes &&
      (level === "Todos" || level === r.severity) &&
      r.line.toLowerCase().includes(q.toLowerCase()),
  );
  return (
    <>
      <div className="strip">
        <input
          aria-label="Buscar logs"
          placeholder="Buscar logs…"
          value={q}
          onChange={(e) => search(e.target.value)}
        />
        <select
          aria-label="Severidade"
          value={level}
          onChange={(e) => set(e.target.value)}
        >
          {["Todos", "ERROR", "WARN", "INFO"].map((x) => (
            <option key={x}>{x}</option>
          ))}
        </select>
        <select
          aria-label="Janela"
          value={minutes}
          onChange={(e) => period(+e.target.value)}
        >
          {[15, 30, 60, 120].map((x) => (
            <option key={x} value={x}>
              {x} min
            </option>
          ))}
        </select>
      </div>
      <div className="lines">
        {rows.map((r) => (
          <details key={r.i}>
            <summary>{r.line}</summary>Serviço {services[service]} · Pod{" "}
            {services[service]}-{(r.i % 3) + 1} · Evento{" "}
            {c.started - r.i * 60000}
          </details>
        ))}
      </div>
      <div className="strip">
        {rows.length} registros
        <button
          onClick={async () => {
            await navigator.clipboard.writeText(
              rows.map((x) => x.line).join("\n"),
            );
            copy(true);
            setTimeout(() => copy(false), 1500);
          }}
        >
          {copied ? "Copiado" : "Copiar logs"}
        </button>
        <button onClick={() => action(service)}>Investigar serviço</button>
      </div>
    </>
  );
}
function Explorer({ c, env }: { c: Card; env: number }) {
  const [view, choose] = useState(c.kind),
    [metric, set] = useState(c.metric),
    [service, pick] = useState(c.service),
    [sort, order] = useState(3);
  const list = services.slice(0, +scenarios[env][0]);
  const read = (i: number, m: number) => reading(c, env, i, m);
  const affected = cases[c.scenario];
  const version = c.scenario < 0 && env === 1 ? "2.5.0" : "2.4.1";
  const [focus, change] = useState(false);
  return (
    <>
      <div className="strip tabs">
        {(["services", "metrics", "logs", "deploy"] as const).map((x) => (
          <button key={x} onClick={() => choose(x)} aria-pressed={view === x}>
            {titles[x]}
          </button>
        ))}
      </div>
      {view === "services" ? (
        <>
          <div className="strip">
            <strong>{list.length} serviços</strong> {[3, 2, 1][env]} nós ·{" "}
            {list.length * 3} pods{" "}
            <select
              aria-label="Ordenar por"
              value={sort}
              onChange={(e) => order(+e.target.value)}
            >
              {[3, 2, 0].map((i) => (
                <option key={i} value={i}>
                  {metrics[i]}
                </option>
              ))}
            </select>
          </div>
          <div className="lines">
            <table>
              <thead>
                <tr>
                  <th>Serviço</th>
                  <th>CPU</th>
                  <th>Memória</th>
                  <th>P95</th>
                </tr>
              </thead>
              <tbody>
                {list
                  .map((_, i) => i)
                  .sort((a, b) => read(b, sort) - read(a, sort))
                  .map((i) => (
                    <tr key={i}>
                      <td>
                        <button
                          onClick={() => {
                            pick(i);
                            set(sort);
                            choose("metrics");
                          }}
                        >
                          {affected?.service === i && <TriangleAlert />}
                          {services[i]}
                          <ArrowUpRight />
                        </button>
                      </td>
                      <td>{read(i, 2)}%</td>
                      <td>{read(i, 3)} MiB</td>
                      <td>{read(i, 0)} ms</td>
                    </tr>
                  ))}
              </tbody>
            </table>
          </div>
        </>
      ) : view === "deploy" ? (
        <>
          <p>
            api-gateway ·{" "}
            {affected && c.scenario >= 2
              ? "Sem mudança de versão"
              : "2.4.0 → " + version}
          </p>
          <Compare c={c} env={env} service={0} />
        </>
      ) : (
        <>
          <div className="strip">
            <select
              aria-label="Serviço"
              value={service}
              onChange={(e) => pick(+e.target.value)}
            >
              {list.map((x, i) => (
                <option key={x} value={i}>
                  {x}
                </option>
              ))}
            </select>
            {view === "metrics" && (
              <select
                aria-label="Métrica"
                value={metric}
                onChange={(e) => set(+e.target.value)}
              >
                {metrics.map((x, i) => (
                  <option key={x} value={i}>
                    {x}
                  </option>
                ))}
              </select>
            )}
          </div>
          {view === "logs" ? (
            <Logs
              service={service}
              c={c}
              action={(i) => {
                set(affected?.service === i ? affected.metric : 0);
                change(true);
                choose("metrics");
              }}
            />
          ) : (
            <>
              <Chart card={c} env={env} service={service} metric={metric} />
              {focus && (
                <p>
                  {affected?.service === service
                    ? affected.cause
                    : "Sem falha correlacionada nos dados disponíveis."}
                </p>
              )}
            </>
          )}
        </>
      )}
    </>
  );
}
function Compare({
  c,
  env,
  service,
}: {
  c: Card;
  env: number;
  service: number;
}) {
  return (
    <table>
      <thead>
        <tr>
          <th>Métrica</th>
          <th>Antes</th>
          <th>Depois</th>
        </tr>
      </thead>
      <tbody>
        {[...new Set([c.metric, 0, 1, 3])].map((i) => (
          <tr key={i}>
            <td>{metrics[i]}</td>
            {[false, true].map((v) => (
              <td key={+v}>
                {number(reading(c, env, service, i, v))} {units[i]}
              </td>
            ))}
          </tr>
        ))}
      </tbody>
    </table>
  );
}

function Incident({ c, t }: { c: Card; t: Thread }) {
  const a = cases[c.scenario],
    p = c.phase;
  const [inspect, view] = useState(false),
    [full, expand] = useState(false);
  const advance = (phase: Card["phase"], note: string) =>
    update(
      t.id,
      c,
      {
        phase,
        step: 0,
        ...(phase === "scan" ? { scanAt: Date.now() } : {}),
        ...(["denied", "recover"].includes(phase)
          ? { decision: Date.now() }
          : {}),
      },
      note,
    );
  const value = (v: number) => number(v) + " " + units[a.metric];
  const recovering = p === "recover",
    timeline = recovering ? recovery : steps;
  const info = evidence(c);
  const doc = report(c, environments[t.env]);
  function download() {
    const url = URL.createObjectURL(
      new Blob([doc], { type: "text/markdown;charset=utf-8" }),
    );
    const link = document.createElement("a");
    link.href = url;
    link.download = "Pilo-" + c.id + ".md";
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
  return (
    <>
      <h3>
        {p === "done"
          ? "Serviço recuperado"
          : p === "recover"
            ? "Validando a recuperação"
            : p === "scan"
              ? "Investigando " + services[c.service]
              : a.title}
      </h3>
      {p === "waiting" ? (
        <p>
          Monitoramento iniciado.{" "}
          {c.delay
            ? "Vou avisar quando detectar uma anomalia."
            : "Consulte o cenário para verificar o estado."}
        </p>
      ) : p === "closed" ? (
        <p>Simulação encerrada.</p>
      ) : (
        <>
          <p>
            {services[c.service]} · {metrics[c.metric]} · {value(a.normal)} →{" "}
            {value(a.peak)} {p === "done" && "→ " + value(a.normal)}
          </p>
          {p === "alert" && (
            <>
              <p>
                <TriangleAlert />{" "}
                {c.scenario === 1 || c.scenario === 2 ? "Atenção" : "Crítico"} ·
                Detectei uma anomalia às {clock(c.detected!)}. Posso verificar
                métricas, logs e versões.
              </p>
              <button
                className="primary"
                onClick={() => advance("scan", "Investigação iniciada")}
              >
                Investigar agora <ArrowUpRight />
              </button>
            </>
          )}
          {(p === "scan" || recovering) && (
            <>
              <progress value={c.step} max={5} />
              {timeline.map((text, i) => (
                <details key={text}>
                  <summary>
                    {c.step > i ? (
                      <Check />
                    ) : i === c.step ? (
                      <Activity />
                    ) : (
                      <ChevronRight />
                    )}
                    {text}
                  </summary>
                  {c.step > i
                    ? c.audit.slice(-c.step)[i] +
                      " · " +
                      (recovering ? a.action : info[i])
                    : "Aguardando resultado"}
                </details>
              ))}
            </>
          )}
          {(p === "review" || p === "approve") && (
            <>
              <p>
                <strong>Hipótese principal</strong> · {a.cause} Alternativa a
                verificar · {a.alternative.toLowerCase()}. A amostra simulada
                não confirma causalidade.
              </p>
              <details>
                <summary>5 evidências · {clock(c.scanAt!)}</summary>
                {info.map((x, i) => (
                  <p key={i}>
                    {c.audit[i + 3]} ·{" "}
                    {
                      [
                        "Prometheus",
                        "Loki",
                        "Kubernetes",
                        "Deployments",
                        "Pilo",
                      ][i]
                    }{" "}
                    · {x}
                  </p>
                ))}
              </details>
              <div className="proposal">
                <strong>
                  <ShieldCheck />{" "}
                  {p === "approve"
                    ? "Aguardando aprovação"
                    : "Correção sugerida"}
                </strong>
                <p>
                  {a.action} · {services[a.service]} · {environments[t.env]}
                </p>
                <p>
                  Risco {c.scenario === 5 ? "alto" : "moderado"} · {a.risk}.
                  Somente nesta simulação.
                </p>
                {p === "review" ? (
                  <button
                    className="primary"
                    onClick={() => advance("approve", "Proposta revisada")}
                  >
                    Revisar operação
                  </button>
                ) : (
                  <button
                    className="primary"
                    onClick={() => advance("recover", "Aprovado · " + a.action)}
                  >
                    Aprovar simulação
                  </button>
                )}
                <button onClick={() => advance("denied", "Proposta recusada")}>
                  Recusar
                </button>
              </div>
            </>
          )}
          {p === "denied" && (
            <p>Correção recusada. Nenhuma alteração aplicada.</p>
          )}
          {p === "done" && (
            <>
              <p>
                <Check /> {a.action} · Verificações concluídas. Recuperação em{" "}
                {number((c.completed! - c.detected!) / 1000)} s.
              </p>
              <button
                className="primary"
                aria-expanded={full}
                onClick={() => expand(!full)}
              >
                Relatório final
              </button>
              <button onClick={download}>
                <Download />
                Exportar Markdown
              </button>
              {full && (
                <div className="report">
                  {doc
                    .split("\n\n")
                    .map((l, i) =>
                      l.startsWith("#") ? (
                        <h3 key={i}>{l.replace(/^#+ /, "")}</h3>
                      ) : (
                        <p key={i}>{l}</p>
                      ),
                    )}
                </div>
              )}
            </>
          )}
          <button onClick={() => view(!inspect)}>
            {inspect ? "Ocultar evidências" : "Ver evidências"}
          </button>
          {inspect && <Explorer c={{ ...c, kind: "metrics" }} env={t.env} />}
        </>
      )}
      <div className="strip foot">
        {p === "waiting" && !c.delay && (
          <button
            onClick={() =>
              update(
                t.id,
                c,
                { phase: "alert", detected: Date.now() },
                "Anomalia detectada",
              )
            }
          >
            Consultar agora
          </button>
        )}
        {live(c) && (
          <button onClick={() => advance("closed", "Simulação encerrada")}>
            Encerrar
          </button>
        )}
        {latest(t)?.id === c.id && (
          <button onClick={() => start(c.scenario, c.delay)}>
            Reiniciar cenário
          </button>
        )}
      </div>
    </>
  );
}
export function Panel({ data, thread }: { data: unknown; thread: Thread }) {
  const c = parse(data);
  const ref = useRef<HTMLDialogElement>(null);
  const [expanded, setExpanded] = useState(false);
  function resize() {
    const el = ref.current!;
    if (el.matches(":modal")) {
      el.close();
      el.open = true;
      setExpanded(false);
    } else {
      el.open = false;
      el.showModal();
      setExpanded(true);
    }
  }
  useEffect(() => {
    if (
      c?.kind === "run" &&
      c.phase !== "closed" &&
      thread.messages.at(-1)?.card === data
    )
      ref.current?.scrollIntoView({ block: "nearest" });
  }, [c?.phase, c?.kind, thread, data]);
  if (!c) return <p>Não foi possível validar este componente.</p>;
  const body =
    c.kind === "run" ? (
      <Incident c={c} t={thread} />
    ) : (
      <Explorer c={c} env={thread.env} />
    );
  const title =
    titles[c.kind] + " · " + environments[thread.env] + " · Simulação";
  return (
    <dialog
      ref={ref}
      id={"card-" + c.id}
      open
      aria-label={title}
      className={"demo-panel" + (expanded ? " wide" : "")}
      onCancel={(e) => {
        e.preventDefault();
        resize();
      }}
    >
      <div className="strip panel-title">
        <Activity />
        {title}
        <button
          onClick={resize}
          aria-label={expanded ? "Fechar" : "Expandir visualização"}
        >
          {expanded ? <X /> : <Maximize2 />}
        </button>
      </div>
      {body}
    </dialog>
  );
}
