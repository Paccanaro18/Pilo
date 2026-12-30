"use client";
import { useState, useEffect, useRef, type ReactNode } from "react";
import { Dialog, DropdownMenu as Menu, Tooltip } from "radix-ui";
import { motion, MotionConfig } from "motion/react";
import Markdown from "react-markdown";
import {
  Activity,
  Plus,
  History,
  SquarePen,
  Settings2,
  Mic,
  ArrowUp,
  ChevronDown,
  Database,
  Layers,
  TriangleAlert,
  Rocket,
  Workflow,
  FlaskConical,
  FileText,
  Plug,
  X,
  Search,
  Trash2,
  Copy,
  Check,
  Square,
  ChartNoAxesCombined,
  MemoryStick,
  Command,
  House,
  Ellipsis,
  SlidersHorizontal,
  ShieldCheck,
  Clock3,
  AudioLines,
  type LucideIcon,
} from "lucide-react";
import {
  useChat,
  scenarios,
  environments,
  fresh,
  answer,
  type Thread,
} from "@/features/chat/demo";
import { Preferences } from "@/features/pilo/preferences";
import type { Mood } from "@/features/pilo/states";
import { Launcher, Panel, start, useProgress } from "@/features/demo/panel";
import {
  live,
  queryCard,
  type Card,
  cases,
  parse,
  clock,
  report,
} from "@/features/demo/data";
import { Pilo } from "@/features/chat/pilo";

const sections: [string, LucideIcon, string][] = [
  ["Pilo", House, ""],
  ["Conversas", History, ""],
  ["Infraestrutura", Layers, "Consulte os serviços do ambiente."],
  ["Incidentes", TriangleAlert, "Acompanhe alertas e investigações."],
  ["Observabilidade", Activity, "Compare métricas, logs e traces."],
  ["Deployments", Rocket, "Compare versões e desempenho."],
  ["Automações", Workflow, "Configure rotinas com aprovação."],
  ["Chaos Lab", FlaskConical, "Simule falhas em um ambiente isolado."],
  ["Relatórios", FileText, "Consulte os relatórios de incidentes."],
  ["Integrações", Plug, "Gerencie as conexões com seus serviços."],
  ["Configurações", Settings2, ""],
];
function Tip({ label, children }: { label: string; children: ReactNode }) {
  return (
    <Tooltip.Root>
      <Tooltip.Trigger asChild>{children}</Tooltip.Trigger>
      <Tooltip.Portal>
        <Tooltip.Content sideOffset={7} className="tip">
          {label}
        </Tooltip.Content>
      </Tooltip.Portal>
    </Tooltip.Root>
  );
}
function CopyButton({ value }: { value: string }) {
  const [status, set] = useState("");
  return (
    <button
      aria-label="Copiar"
      className="copy"
      onClick={async () => {
        try {
          await navigator.clipboard.writeText(value);
          set("Copiado");
        } catch {
          set("Selecione o texto para copiar");
        }
        setTimeout(() => set(""), 1800);
      }}
    >
      {status || <Copy />}
    </button>
  );
}
function Overview({
  thread,
  ask,
}: {
  thread: Thread;
  ask: (q: string) => void;
}) {
  const hour = new Date().getHours();
  const [count, uptime, gateway, db] = scenarios[thread.env];
  const first = [
    "Investigar memória",
    "Analisar latência",
    "Consultar memória",
  ][thread.env];
  const actions: [string, LucideIcon][] = [
    [first, MemoryStick],
    ["Analisar PostgreSQL", Database],
    ["Ver infraestrutura", Layers],
    ["Resumo completo", ChartNoAxesCombined],
  ];
  return (
    <section className="overview">
      <h1>
        {hour < 12 ? "Bom dia" : hour < 18 ? "Boa tarde" : "Boa noite"}, Artur
        <span>!</span>
      </h1>
      <div className="summary">
        <p>
          Seus <strong>{count} serviços</strong> estão operacionais, com{" "}
          <strong>{uptime} de disponibilidade</strong> nas últimas 24 horas.
        </p>
        <div className="event">
          <MemoryStick className={thread.env === 2 ? "stable" : "elevated"} />
          <span>{gateway}</span>
          <Trend warn={thread.env !== 2} />
        </div>
        <div className="event">
          <Database className="stable" />
          <span>{db}</span>
          <Trend />
        </div>
      </div>
      <div className="actions">
        {actions.map(([label, Icon]) => (
          <button key={label} onClick={() => ask(label)}>
            <Icon />
            {label}
          </button>
        ))}
      </div>
      {thread.last && (
        <small>
          <Clock3 />
          Último acesso em{" "}
          {new Date(thread.last).toLocaleString("pt-BR", {
            dateStyle: "short",
            timeStyle: "short",
          })}
        </small>
      )}
    </section>
  );
}
function Trend({ warn }: { warn?: boolean }) {
  return (
    <svg
      aria-hidden
      className={warn ? "elevated" : "stable"}
      viewBox="0 0 92 24"
    >
      <path
        fill="none"
        stroke="currentColor"
        strokeWidth="1.6"
        strokeLinejoin="round"
        d={
          warn
            ? "M0 20L7 18 13 20 18 16 23 18 29 13 36 17 43 14 47 15 52 9 58 12 63 8 69 10 74 4 81 7 86 3 92 4"
            : "M0 16L6 15 12 17 18 14 24 16 29 13 34 16 39 4 43 18 49 15 55 17 62 14 68 16 74 15 79 16 86 14 92 15"
        }
      />
    </svg>
  );
}
function Popup({
  label,
  children,
  items,
}: {
  label: string;
  children: ReactNode;
  items: [string, () => void][];
}) {
  return (
    <Menu.Root>
      <Menu.Trigger aria-label={label}>{children}</Menu.Trigger>
      <Menu.Portal>
        <Menu.Content className="popup" collisionPadding={12} sideOffset={9}>
          {items.map(([text, fn]) => (
            <Menu.Item key={text} onSelect={fn}>
              {text}
            </Menu.Item>
          ))}
        </Menu.Content>
      </Menu.Portal>
    </Menu.Root>
  );
}

export default function Home() {
  const { threads, save, remember, reduced } = useChat();
  const [ready, setReady] = useState(false);
  const [panel, show] = useState("");
  const [selectedReport, readReport] = useState("");
  const [filter, search] = useState("");
  const [draft, write] = useState("");
  const [context, attach] = useState("");
  const [stream, setStream] = useState<string | null>(null);
  const [collapsed, collapse] = useState(false);
  const input = useRef<HTMLTextAreaElement>(null);
  const scroll = useRef<HTMLDivElement>(null);
  const follow = useRef(true);
  const timer = useRef<number | undefined>(undefined);
  const thread = threads[0];
  const run = useProgress(thread);
  const busy = stream !== null;
  const prevPhase = useRef(run?.phase);
  const [activity, signal] = useState<Mood>("idle");
  useEffect(() => {
    if (!busy && activity !== "idle") {
      const timeout = setTimeout(() => signal("idle"), 2200);
      return () => clearTimeout(timeout);
    }
  }, [busy, activity]);
  useEffect(() => {
    async function init() {
      await useChat.persist.rehydrate();
      const old = useChat.getState().threads;
      if (!old.length) save([fresh()]);
      else
        save(
          old.map((t, i) =>
            i
              ? t
              : {
                  ...t,
                  last: Number(localStorage.getItem("pilo-visit")) || undefined,
                },
          ),
        );
      localStorage.setItem("pilo-visit", String(Date.now()));
      setReady(true);
    }
    void init();
    function keys(e: KeyboardEvent) {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        search("");
        show((p) => (p === "Comandos" ? "" : "Comandos"));
      }
    }
    window.addEventListener("keydown", keys);
    return () => {
      window.removeEventListener("keydown", keys);
      clearInterval(timer.current);
    };
  }, [save]);
  useEffect(() => {
    if (scroll.current && follow.current)
      scroll.current.scrollTop = scroll.current.scrollHeight;
  }, [threads, stream]);
  useEffect(() => {
    const el = input.current;
    if (el) {
      el.style.height = "auto";
      el.style.height = el.scrollHeight + "px";
    }
  }, [draft]);
  useEffect(() => {
    const previous = prevPhase.current;
    prevPhase.current = run?.phase;
    if (previous === "recover" && run?.phase === "done")
      queueMicrotask(() => signal("success"));
  }, [run?.phase]);
  if (!ready || !thread) return null;
  function open(label: string) {
    readReport("");
    search("");
    const direct: Record<string, string> = {
      Infraestrutura: "Ver infraestrutura",
      Observabilidade: "Métricas de latência",
      Deployments: "Último deploy",
    };
    if (direct[label]) {
      show("");
      ask(direct[label]);
      return;
    }
    if (label === "Chaos Lab" || label === "Incidentes") label = "Simulador";
    show(label === "Pilo" ? "" : label);
  }
  function select(t: Thread) {
    clearInterval(timer.current);
    setStream(null);
    signal("idle");
    follow.current = true;
    save([t, ...threads.filter((x) => x.id !== t.id && x.messages.length)]);
    write("");
    attach("");
    open("");
    collapse(false);
  }
  function finish(text: string, result: Mood = "idle", card?: Card) {
    clearInterval(timer.current);
    setStream(null);
    signal(result);
    const [current, ...rest] = useChat.getState().threads;
    save([
      {
        ...current,
        messages: [...current.messages, { user: false, text, card }],
      },
      ...rest,
    ]);
  }
  function ask(q: string) {
    if (busy || !q.trim()) return;
    const text = context ? context + " · " + q.trim() : q.trim();
    if (/^(simular|iniciar simulação|simulador)/i.test(text)) {
      open("Simulador");
      return;
    }
    const base =
      run?.phase === "approve" &&
      /aprovar|confirmar|recusar|autorizo/i.test(text)
        ? "Use os botões da proposta para confirmar ou recusar esta simulação. Nenhuma alteração foi aplicada."
        : answer(text, thread.env);
    const card =
      base.startsWith("Use os botões") || base.includes("somente consultas")
        ? undefined
        : queryCard(text, run);
    const response = card
      ? {
          metrics: "Métricas simuladas",
          services: "Serviços do cluster",
          deploy: "Comparação do último deploy",
          logs: "Registros do ambiente",
          run: "Incidente",
        }[card.kind]
      : base;
    follow.current = true;
    write("");
    attach("");
    setStream("");
    signal(
      /investig|analis|logs|cluster|infra/i.test(text)
        ? "investigating"
        : "thinking",
    );
    save([
      { ...thread, messages: [...thread.messages, { user: true, text }] },
      ...threads.slice(1),
    ]);
    let n = 0;
    timer.current = window.setInterval(() => {
      n += 4;
      if (n >= response.length)
        finish(
          response,
          response.includes("somente consultas") ||
            response.startsWith("Posso consultar")
            ? "idle"
            : /aprovação/i.test(text)
              ? "approval"
              : /crítico/i.test(text)
                ? "critical"
                : /subiu/.test(response)
                  ? "warning"
                  : "success",
          card,
        );
      else setStream(response.slice(0, n));
    }, 38);
  }
  const create = () => select(fresh(thread.env));
  const change = (env: number) => {
    select(threads.find((t) => t.env === env) ?? fresh(env));
    signal("listening");
  };
  const toggle = () => useChat.setState({ reduced: !reduced });
  const commands: [string, () => void][] = [
    ["Nova conversa", create],
    ["Buscar conversas", () => open("Conversas")],
    [
      "Consultar infraestrutura",
      () => {
        open("");
        ask("Ver infraestrutura");
      },
    ],
    [
      "Alternar redução de movimento",
      () => {
        toggle();
        open("");
      },
    ],
    ...environments.map((e, i): [string, () => void] => [
      "Ambiente · " + e,
      () => change(i),
    ]),
    ...sections.map(([label]): [string, () => void] => [
      label,
      () => open(label),
    ]),
  ];
  const matches = (s: string) => s.toLowerCase().includes(filter.toLowerCase());
  const preview = sections.find(([label]) => label === panel)?.[2];
  return (
    <MotionConfig reducedMotion={reduced ? "always" : "user"}>
      <Tooltip.Provider delayDuration={250}>
        <main className={reduced ? "reduced" : ""}>
          <header>
            <div className="brand">
              <AudioLines />
              OpsPilot AI
            </div>
            <button className="demo" onClick={() => open("Simulador")}>
              <FlaskConical />
              Demonstração
            </button>
            <div className="controls">
              <a href="/conta" className="signin">
                Entrar
              </a>
              {(
                [
                  ["Conversas", History],
                  ["Nova conversa", SquarePen],
                  ["Configurações", Settings2],
                ] as const
              ).map(([label, Icon]) => (
                <Tip key={label} label={label}>
                  <button
                    aria-label={label}
                    onClick={() =>
                      label === "Nova conversa" ? create() : open(label)
                    }
                  >
                    <Icon />
                  </button>
                </Tip>
              ))}
              <button
                className="avatar"
                aria-label="Preferências de Artur"
                onClick={() => open("Configurações")}
              >
                A
              </button>
            </div>
          </header>
          <Pilo
            activity={
              run?.phase === "scan" || run?.phase === "recover"
                ? "investigating"
                : run?.phase === "alert"
                  ? "critical"
                  : run?.phase === "approve"
                    ? "approval"
                    : run?.phase === "review"
                      ? "warning"
                      : activity
            }
            typing={!!draft.trim()}
            reduced={reduced}
          />
          <div
            className="scroll"
            ref={scroll}
            onScroll={(e) => {
              const el = e.currentTarget;
              follow.current =
                el.scrollHeight - el.scrollTop - el.clientHeight < 60;
            }}
          >
            <div className="content">
              {run && live(run) ? (
                <p className="tag">
                  {cases[run.scenario].title} · Simulação em andamento
                </p>
              ) : (
                <Overview thread={thread} ask={ask} />
              )}
              {thread.messages.map(({ user, text, card }, i) => (
                <motion.article
                  key={thread.id + i}
                  initial={{ opacity: 0, y: 5 }}
                  animate={{ opacity: 1, y: 0 }}
                  className={user ? "user" : "agent"}
                >
                  {card ? (
                    <Panel data={card} thread={thread} />
                  ) : user ? (
                    text
                  ) : (
                    <>
                      <Markdown
                        components={{
                          pre: ({ children }) => (
                            <div className="code">
                              <pre>{children}</pre>
                              <CopyButton
                                value={
                                  text.split("~~~")[1]?.replace(/^\w+\n/, "") ??
                                  text
                                }
                              />
                            </div>
                          ),
                        }}
                      >
                        {text}
                      </Markdown>
                      <CopyButton value={text} />
                    </>
                  )}
                </motion.article>
              ))}
              {busy && (
                <article className="agent">{stream || "Investigando…"}</article>
              )}
            </div>
          </div>

          <footer>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                ask(draft);
              }}
              onFocus={() => collapse(true)}
              onBlur={() => collapse(false)}
            >
              {context && (
                <button
                  type="button"
                  className="tag"
                  onClick={() => attach("")}
                >
                  {context}
                  <X />
                </button>
              )}
              <textarea
                ref={input}
                rows={1}
                maxLength={4000}
                aria-label="Mensagem"
                placeholder="Pergunte ao Pilo sobre sua infraestrutura..."
                value={draft}
                onChange={(e) => write(e.target.value)}
                onKeyDown={(e) => {
                  if (
                    e.key === "Enter" &&
                    !e.shiftKey &&
                    !e.nativeEvent.isComposing
                  ) {
                    e.preventDefault();
                    ask(draft);
                  }
                }}
              />
              <div className="tools">
                <Popup
                  label="Adicionar contexto"
                  items={[
                    "api-gateway",
                    "PostgreSQL",
                    "Cluster Kubernetes",
                  ].map((x) => [x, () => attach(x)])}
                >
                  <Plus />
                </Popup>
                <Popup
                  label="Alterar ambiente"
                  items={environments.map((x, i) => [x, () => change(i)])}
                >
                  <b />
                  {environments[thread.env]}
                  <ChevronDown />
                </Popup>
                <Popup
                  label="Ferramentas"
                  items={[
                    "Consultar logs",
                    "Último deploy",
                    "Status do cluster",
                  ].map((x) => [x, () => write(x)])}
                >
                  <SlidersHorizontal />
                  <span>Ferramentas</span>
                </Popup>
                <div className="spacer" />
                <Tip label="Voz indisponível nesta demonstração">
                  <button
                    type="button"
                    aria-disabled="true"
                    aria-label="Microfone indisponível"
                  >
                    <Mic />
                  </button>
                </Tip>
                {busy ? (
                  <button
                    type="button"
                    className="send"
                    aria-label="Parar resposta"
                    onClick={() =>
                      finish((stream || "") + "\n\n*Resposta interrompida.*")
                    }
                  >
                    <Square />
                  </button>
                ) : (
                  <button
                    className="send"
                    aria-label="Enviar"
                    disabled={!draft.trim()}
                  >
                    <ArrowUp />
                  </button>
                )}
              </div>
            </form>
            <div className="rail">
              <nav
                className={collapsed ? "compact" : ""}
                aria-label="Navegação"
              >
                {sections.slice(0, 6).map(([label, Icon]) => (
                  <Tip key={label} label={label}>
                    <button
                      aria-label={label}
                      aria-current={
                        (panel || "Pilo") === label ? "page" : undefined
                      }
                      onClick={() => {
                        open(label);
                        if (label === "Pilo") scroll.current?.scrollTo(0, 0);
                      }}
                    >
                      <Icon />
                    </button>
                  </Tip>
                ))}
                <Popup
                  label="Mais seções"
                  items={sections.slice(6).map(([x]) => [x, () => open(x)])}
                >
                  <Ellipsis />
                </Popup>
                <Tip label="Comandos · Ctrl + K">
                  <button
                    aria-label="Comandos"
                    onClick={() => open("Comandos")}
                  >
                    <Command />
                  </button>
                </Tip>
              </nav>
            </div>
          </footer>
        </main>
        <Dialog.Root
          open={!!panel}
          onOpenChange={(v) => {
            if (!v) open("");
          }}
        >
          <Dialog.Portal>
            <Dialog.Overlay className="overlay" />
            <Dialog.Content className="modal" aria-describedby={undefined}>
              <Dialog.Title>{panel}</Dialog.Title>
              <Dialog.Close aria-label="Fechar">
                <X />
              </Dialog.Close>
              {panel === "Simulador" && (
                <Launcher
                  launch={(i, d) => {
                    clearInterval(timer.current);
                    setStream(null);
                    follow.current = true;
                    start(i, d);
                    show("");
                  }}
                />
              )}
              {panel === "Relatórios" &&
                (selectedReport ? (
                  <>
                    <button onClick={() => readReport("")}>
                      Voltar à lista
                    </button>
                    <Markdown>{selectedReport}</Markdown>
                  </>
                ) : (
                  <>
                    {threads.flatMap((t) =>
                      t.messages.map((m) => {
                        const item = parse(m.card);
                        if (
                          !item ||
                          item.kind !== "run" ||
                          item.phase !== "done"
                        )
                          return null;
                        return (
                          <button
                            key={item.id}
                            onClick={() =>
                              readReport(report(item, environments[t.env]))
                            }
                          >
                            {cases[item.scenario].title} · {environments[t.env]}{" "}
                            · {clock(item.completed!)}
                          </button>
                        );
                      }),
                    )}
                    <p>
                      Os relatórios também ficam nas conversas com simulações
                      concluídas.
                    </p>
                  </>
                ))}
              {preview && panel !== "Relatórios" && (
                <>
                  <p>{preview}</p>
                  <small>Em desenvolvimento</small>
                </>
              )}
              {(panel === "Conversas" || panel === "Comandos") && (
                <label>
                  <Search />
                  <input
                    value={filter}
                    onChange={(e) => search(e.target.value)}
                    placeholder="Buscar..."
                    aria-label="Buscar"
                  />
                </label>
              )}
              {panel === "Comandos" && (
                <CommandList commands={commands} matches={matches} />
              )}
              {panel === "Conversas" && (
                <>
                  <button onClick={create}>
                    <Plus />
                    Nova conversa
                  </button>
                  {threads
                    .filter(
                      (t) => t.messages.length && matches(t.messages[0].text),
                    )
                    .map((t) => (
                      <div className="row" key={t.id}>
                        <button onClick={() => select(t)}>
                          {environments[t.env]} ·{" "}
                          {t.messages[0].text.slice(0, 50)}
                        </button>
                        <button
                          aria-label="Excluir conversa"
                          onClick={() => {
                            if (!confirm("Excluir esta conversa?")) return;
                            const remaining = threads.filter(
                              (x) => x.id !== t.id,
                            );
                            if (t === thread) {
                              clearInterval(timer.current);
                              setStream(null);
                              signal("idle");
                              write("");
                              attach("");
                            }
                            save(remaining.length ? remaining : [fresh(t.env)]);
                          }}
                        >
                          <Trash2 />
                        </button>
                      </div>
                    ))}
                  {!threads.some(
                    (t) => t.messages.length && matches(t.messages[0].text),
                  ) && <p>Nenhuma conversa encontrada.</p>}
                </>
              )}
              {panel === "Configurações" && (
                <>
                  <a href="/conta">Acessar minha conta</a>
                  <Preferences />
                  <button role="switch" aria-checked={reduced} onClick={toggle}>
                    Reduzir movimento {reduced && <Check />}
                  </button>
                  <button
                    role="switch"
                    aria-checked={remember}
                    onClick={() => useChat.setState({ remember: !remember })}
                  >
                    Salvar conversas neste navegador {remember && <Check />}
                  </button>
                  <p>
                    <ShieldCheck /> Somente leitura · Dados simulados
                  </p>
                  <p>
                    O histórico fica neste navegador. Desativar o salvamento
                    remove a cópia persistente. Não inclua senhas ou chaves.
                  </p>
                </>
              )}
            </Dialog.Content>
          </Dialog.Portal>
        </Dialog.Root>
      </Tooltip.Provider>
    </MotionConfig>
  );
}

function CommandList({
  commands,
  matches,
}: {
  commands: [string, () => void][];
  matches: (text: string) => boolean;
}) {
  const visible = commands.filter(([name]) => matches(name));
  return visible.length ? (
    visible.map(([name, run]) => (
      <button key={name} onClick={run}>
        {name}
      </button>
    ))
  ) : (
    <p>Nenhum comando encontrado.</p>
  );
}
