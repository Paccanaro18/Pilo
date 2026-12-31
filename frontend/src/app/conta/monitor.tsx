"use client";
import { useEffect, useState } from "react";
import {
  Activity,
  ArrowUpRight,
  Box,
  ChartNoAxesCombined,
  Check,
  CircleAlert,
  Clock3,
  Cpu,
  Database,
  Gauge,
  GitFork,
  Layers,
  LockKeyhole,
  Network,
  Plus,
  RefreshCw,
  ScrollText,
  ShieldCheck,
  Unplug,
  X,
} from "lucide-react";
import { api, rights } from "./client";
import { Pilo } from "@/features/chat/pilo";
import "./monitor.css";

const kinds = {
  PROMETHEUS: ["Prometheus", "Métricas do serviço", Activity],
  DOCKER: ["Docker", "CPU e memória via Prometheus", Box],
  LOKI: ["Loki", "Volume e erros em logs", ScrollText],
  OTEL: ["OpenTelemetry", "Latência via coletor", Network],
  JAEGER: ["Jaeger", "Duração de spans", GitFork],
  GRAFANA: ["Grafana", "Painéis por serviço", Layers],
} as const;
type Kind = keyof typeof kinds;
type Target = { kind: Kind; permission: string; lab: boolean; service: string };
type Point = { created: string; state: string; readings: string };
type Stream = {
  kind: Kind;
  service: string;
  active: boolean;
  id: string;
  samples: Point[];
  dashboard?: string;
};
type Snapshot = {
  targets: Target[];
  streams: Stream[];
  time: string;
  env: string;
};
const names: Record<string, string> = {
  ok: "Normal",
  alert: "Alerta",
  offline: "Indisponível",
  empty: "Sem dados",
  waiting: "Aguardando",
  paused: "Pausado",
  late: "Sem atualização",
};
const labels: Record<string, [string, string]> = {
  cpu: ["CPU", "%"],
  memory: ["Memória", "MiB"],
  latency: ["Latência", "ms"],
  errors: ["Erros", "%"],
  logs: ["Linhas", ""],
  logErrors: ["Logs de erro", ""],
  spans: ["Spans", ""],
  maxMs: ["Maior duração", "ms"],
  dashboards: ["Painéis", ""],
  span_ms: ["Duração", "ms"],
};
const fmt = (n: number) =>
  n.toLocaleString("pt-BR", { maximumFractionDigits: 2 });
const clock = (s: string) => new Date(s).toLocaleTimeString("pt-BR");
function readings(p?: Point): Record<string, number> {
  return p ? JSON.parse(p.readings) : {};
}
function state(s: Stream, t: string) {
  const p = s.samples[0];
  return !s.active
    ? "paused"
    : !p
      ? "waiting"
      : Date.parse(t) - Date.parse(p.created) > 60000
        ? "late"
        : p.state;
}
export function useTelemetry(path: string, active: boolean) {
  const [data, set] = useState<Snapshot>(),
    [error, fail] = useState(""),
    [version, reload] = useState(0);
  useEffect(() => {
    if (!active) return;
    let live = true,
      timer: number;
    async function sync() {
      try {
        const result = await api<Snapshot>(path + "/telemetry");
        if (live) {
          set(result);
          fail("");
        }
      } catch (e) {
        if (live) {
          set(undefined);
          fail((e as Error).message);
        }
      } finally {
        if (live) timer = window.setTimeout(sync, 15000);
      }
    }
    void sync();
    return () => {
      live = false;
      clearTimeout(timer);
    };
  }, [path, active, version]);
  const snapshot =
    active && data?.env === path.split("/").at(-1) ? data : undefined;
  return {
    snapshot,
    error,
    refresh: () => reload((x) => x + 1),
    warning: snapshot?.streams.some((s) =>
      ["alert", "offline", "late"].includes(state(s, snapshot.time)),
    ),
  };
}

function Chart({ points, metric }: { points: Point[]; metric: string }) {
  const [hover, select] = useState<number>();
  const series = points
    .slice()
    .reverse()
    .map((p) => ({ time: clock(p.created), value: readings(p)[metric] }));
  const nums = series.map((d) => d.value).filter(Number.isFinite);
  const high = Math.max(...nums, 0.01),
    low = Math.min(...nums, 0);
  const x = (i: number) =>
    series.length === 1 ? 100 : (i * 300) / (series.length - 1);
  const y = (n: number) => 86 - (76 * (n - low)) / (high - low);
  const selected = series[hover ?? series.length - 1] ?? series.at(-1);
  const [title, unit] = labels[metric];
  const Icon =
    (
      {
        cpu: Cpu,
        memory: Database,
        latency: Gauge,
        errors: CircleAlert,
      } as const
    )[metric as "cpu"] ?? Activity;
  return (
    <section className="measure">
      <div>
        <Icon />
        {title}
      </div>
      <strong>
        {selected?.value === undefined ? "—" : fmt(selected.value)}{" "}
        <small>{unit}</small>
      </strong>
      <svg
        viewBox="0 0 300 94"
        preserveAspectRatio="none"
        role="img"
        aria-label={title + " · " + nums.length + " medições"}
        onPointerLeave={() => select(undefined)}
        onPointerMove={(e) => {
          const r = e.currentTarget.getBoundingClientRect();
          select(
            Math.round(((e.clientX - r.left) / r.width) * (series.length - 1)),
          );
        }}
      >
        {[10, 48, 86].map((i) => (
          <path
            key={i}
            stroke="#ffffff1c"
            strokeDasharray="3 5"
            d={"M0 " + i + "H300"}
          />
        ))}
        <path
          d={series
            .map((p, i) =>
              Number.isFinite(p.value)
                ? (i && Number.isFinite(series[i - 1].value) ? "L" : "M") +
                  x(i) +
                  " " +
                  y(p.value)
                : "",
            )
            .join(" ")}
          fill="none"
          stroke="white"
          strokeWidth="2"
          vectorEffect="non-scaling-stroke"
        />
        {series.map(
          (d, i) =>
            Number.isFinite(d.value) &&
            (i === (hover ?? series.length - 1) || series.length < 6) && (
              <circle key={i} cx={x(i)} cy={y(d.value)} r="3" fill="white" />
            ),
        )}
      </svg>
      <footer>
        <span>{series[0]?.time ?? "Sem amostras"}</span>
        <span>{selected?.time}</span>
      </footer>
    </section>
  );
}

export default function Monitor({
  feed,
  path,
  owner,
  permissions,
  suspended,
  configure,
  ask,
  ai,
}: {
  feed: ReturnType<typeof useTelemetry>;
  path: string;
  owner: boolean;
  permissions: string[];
  suspended: boolean;
  configure: () => void;
  ask: (service: string) => void;
  ai: boolean;
}) {
  const { snapshot: data, error, refresh } = feed;
  const [picked, pick] = useState(""),
    [manage, show] = useState(false),
    [busy, lock] = useState(false),
    [issue, warn] = useState(""),
    [range, zoom] = useState(30);
  if (!data)
    return (
      <div className="monitor">
        <p role="status">{error || "Consultando fontes autorizadas…"}</p>
        {error && <button onClick={refresh}>Tentar novamente</button>}
      </div>
    );
  const services = [
    ...new Set([...data.streams, ...data.targets].map((t) => t.service)),
  ];
  const service = services.includes(picked) ? picked : services[0];
  const sources = data.streams.filter((s) => s.service === service);
  const targets = data.targets.filter((t) => t.service === service);
  const setup = manage || !sources.length;
  const lab = targets.some((t) => t.lab);
  const permitted = (t: Target) =>
    !suspended && permissions.includes(t.permission);
  const available = targets.filter(
    (t) => !sources.some((s) => s.kind === t.kind),
  );
  const ready = available.filter((t) => t.lab && permitted(t));
  const fresh = sources.filter((s) =>
    ["ok", "alert"].includes(state(s, data.time)),
  );
  const alerts = sources.filter((s) =>
    ["alert", "late", "offline"].includes(state(s, data.time)),
  );
  const history = sources
    .flatMap((s) =>
      s.samples
        .filter((p, i, all) => p.state !== all[i + 1]?.state)
        .map((p) => ({ ...p, kind: s.kind })),
    )
    .sort((a, b) => Date.parse(b.created) - Date.parse(a.created))
    .slice(0, 8);
  const comparison = services
    .flatMap((name) => {
      const source = data.streams.find(
        (s) =>
          s.service === name &&
          s.kind === "PROMETHEUS" &&
          ["alert", "ok"].includes(state(s, data.time)),
      );
      const memory = readings(source?.samples[0]).memory;
      return Number.isFinite(memory) ? [{ name, memory }] : [];
    })
    .sort((a, b) => b.memory - a.memory);
  const metricSource =
    fresh.find((s) => s.kind === "PROMETHEUS") ??
    fresh.find((s) => s.kind === "DOCKER");
  const points =
    metricSource?.samples.filter(
      (p) => Date.parse(data.time) - Date.parse(p.created) <= range * 60000,
    ) ?? [];
  async function change(add: Kind[], token = "", id = "") {
    if (busy) return;
    lock(true);
    warn("");
    try {
      await api(
        path + "/telemetry" + (id ? "/" + id : ""),
        id ? undefined : { service, kinds: add, token },
        id ? "DELETE" : "POST",
      );
      refresh();
      if (!id) show(false);
    } catch (e) {
      warn((e as Error).message);
    } finally {
      lock(false);
    }
  }
  return (
    <div className="monitor">
      <div className="monHead">
        <div>
          <div className="kicker">
            <span className="beacon" /> SOMENTE LEITURA
          </div>
          <h1>Observabilidade</h1>
        </div>
        <div className="monTools">
          {services.length > 0 && (
            <select
              aria-label="Serviço monitorado"
              value={service}
              onChange={(e) => {
                pick(e.target.value);
                warn("");
                show(false);
              }}
            >
              {services.map((s) => (
                <option key={s}>{s}</option>
              ))}
            </select>
          )}
          <button
            onClick={refresh}
            title="Atualizar leituras"
            aria-label="Atualizar leituras"
          >
            <RefreshCw />
          </button>
          {sources.length > 0 && (
            <button className="glassAction" onClick={() => show(!manage)}>
              {manage ? (
                <>
                  <X />
                  Voltar ao painel
                </>
              ) : (
                <>
                  <Plus />
                  Integrações
                </>
              )}
            </button>
          )}
        </div>
      </div>
      {issue && <p role="alert">{issue}</p>}
      <div className="overviewBand">
        <Pilo
          activity={
            alerts.length ? "warning" : fresh.length ? "success" : "idle"
          }
          typing={false}
          reduced={false}
        />
        <div>
          <span className="kicker">
            {lab ? "LABORATÓRIO ISOLADO" : "AMBIENTE"} ·{" "}
            {service ?? "SEM SERVIÇOS"}
          </span>
          <h2>
            {setup
              ? "Conecte suas fontes"
              : alerts.length
                ? alerts.length +
                  " " +
                  (alerts.length === 1 ? "fonte em alerta" : "fontes em alerta")
                : fresh.length === sources.length
                  ? "Fontes disponíveis"
                  : "Cobertura parcial"}
          </h2>
          <p>
            {setup
              ? "Cada conexão vale apenas para o serviço selecionado."
              : fresh.length +
                " de " +
                sources.length +
                " fontes com dados recentes · Atualização a cada 15 s"}
          </p>
        </div>
        {!setup && (
          <button
            className="solid"
            disabled={!ai || !fresh.length}
            onClick={() => ask(service)}
          >
            Analisar com Pilo <ArrowUpRight />
          </button>
        )}
      </div>
      {setup ? (
        <div key={service}>
          <div className="monRow">
            <h2>Integrações</h2>
            <button onClick={configure}>
              <ShieldCheck />
              Permissões
            </button>
          </div>
          {!owner && (
            <p>Somente o proprietário pode conectar ou revogar fontes.</p>
          )}
          {suspended && (
            <p>
              Coleta suspensa. Revise as permissões e habilite as políticas da
              organização.
            </p>
          )}
          {!targets.length && (
            <p>
              Nenhuma origem cadastrada. Solicite ao operador um destino
              autorizado para este ambiente.
            </p>
          )}
          {owner && ready.length > 1 && (
            <button
              className="solid"
              disabled={busy}
              onClick={() => change(ready.map((t) => t.kind))}
            >
              Conectar {ready.length} fontes do laboratório
            </button>
          )}
          <div className="sourceGrid">
            {[
              ...targets,
              ...sources
                .filter((s) => !targets.some((t) => t.kind === s.kind))
                .map((s) => ({ ...s, lab: false, permission: "" })),
            ].map((t) => {
              const [title, desc, Icon] = kinds[t.kind];
              const link = sources.find((s) => s.kind === t.kind);
              return (
                <section key={t.kind}>
                  <Icon />
                  <h3>{title}</h3>
                  <p>{desc}</p>
                  {link ? (
                    <>
                      <small>{names[state(link, data.time)]}</small>
                      {owner && (
                        <button
                          disabled={busy}
                          onClick={() => {
                            if (
                              confirm(
                                "Revogar " +
                                  title +
                                  " e apagar as amostras deste serviço?",
                              )
                            )
                              void change([], "", link.id);
                          }}
                        >
                          <Unplug />
                          Revogar
                        </button>
                      )}
                    </>
                  ) : !permitted(t) ? (
                    <button onClick={configure}>
                      <LockKeyhole />
                      {rights[t.permission]}
                    </button>
                  ) : (
                    owner && (
                      <form
                        onSubmit={(e) => {
                          e.preventDefault();
                          void change(
                            [t.kind],
                            String(
                              new FormData(e.currentTarget).get("token") ?? "",
                            ),
                          );
                          e.currentTarget.reset();
                        }}
                      >
                        {!t.lab && (
                          <input
                            required
                            type="password"
                            name="token"
                            placeholder="Token de leitura"
                            aria-label={"Token " + title}
                            autoComplete="off"
                            maxLength={2048}
                          />
                        )}
                        <button disabled={busy}>
                          <Plus />
                          Conectar {title}
                        </button>
                      </form>
                    )
                  )}
                </section>
              );
            })}
          </div>
        </div>
      ) : (
        <>
          {!ai && (
            <p>
              Para analisar as medições, autorize a IA e a investigação em{" "}
              <button onClick={configure}>
                Permissões <ArrowUpRight />
              </button>
            </p>
          )}
          <div className="monRow">
            <h2>Desempenho</h2>
            <div>
              {[5, 15, 30].map((n) => (
                <button
                  key={n}
                  aria-pressed={range === n}
                  onClick={() => zoom(n)}
                >
                  {n} min
                </button>
              ))}
            </div>
          </div>
          {metricSource ? (
            <>
              <div className="measureGrid">
                {(metricSource.kind === "DOCKER"
                  ? ["cpu", "memory"]
                  : ["cpu", "memory", "latency", "errors"]
                ).map((k) => (
                  <Chart key={k} metric={k} points={points} />
                ))}
              </div>
              <p className="caption">
                {kinds[metricSource.kind][0]} · Alerta a partir de 85% de CPU,
                500 ms de latência ou 5% de erros.
              </p>
            </>
          ) : (
            <p>
              Sem série de desempenho recente. Verifique Prometheus ou Docker em
              Integrações.
            </p>
          )}
          {comparison.length > 1 && (
            <section className="comparison">
              <h2>Memória por serviço</h2>
              {comparison.map((row) => (
                <button key={row.name} onClick={() => pick(row.name)}>
                  <span>{row.name}</span>
                  <i
                    style={{
                      width:
                        (100 * row.memory) /
                          Math.max(comparison[0].memory, 0.01) +
                        "%",
                    }}
                  />
                  <strong>{fmt(row.memory)} MiB</strong>
                </button>
              ))}
            </section>
          )}
          <div className="monSplit">
            <section>
              <h2>
                <ChartNoAxesCombined />
                Fontes e evidências
              </h2>
              {sources.map((s) => {
                const p = s.samples[0],
                  status = state(s, data.time);
                return (
                  <div className="sourceLine" key={s.id}>
                    <div>
                      <strong>{kinds[s.kind][0]}</strong>
                      {s.dashboard?.startsWith("https://") && (
                        <a href={s.dashboard} target="_blank" rel="noreferrer">
                          {" "}
                          Abrir painéis ↗
                        </a>
                      )}{" "}
                      <small>{p ? clock(p.created) : "—"}</small>
                      <p>
                        {["alert", "ok"].includes(status) &&
                          Object.entries(readings(p))
                            .map(
                              ([k, n]) =>
                                (labels[k]?.[0] ?? k) +
                                " " +
                                fmt(n) +
                                " " +
                                (labels[k]?.[1] ?? ""),
                            )
                            .join(" · ")}
                      </p>
                    </div>
                    <span>
                      {status === "ok" ? <Check /> : <CircleAlert />}
                      {names[status]}
                    </span>
                  </div>
                );
              })}
              <small>
                Loki · até 500 linhas em 30 min. Um registro de erro gera
                alerta. Jaeger · até 20 traces em 30 min.
              </small>
            </section>
            <section>
              <h2>
                <Clock3 />
                Histórico · 30 min
              </h2>
              {history.length === 0 && <p>Aguardando a primeira leitura.</p>}
              {history.map((p) => (
                <div className="timelineRow" key={p.kind + p.created}>
                  <time>{clock(p.created)}</time>
                  <span>
                    {kinds[p.kind][0]} · {names[p.state]}
                  </span>
                </div>
              ))}
            </section>
          </div>
        </>
      )}
    </div>
  );
}
