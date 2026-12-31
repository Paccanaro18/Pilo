"use client";
import { useRef, useEffect, useState, type ReactNode } from "react";
import {
  ChartNoAxesCombined,
  ArrowUpRight,
  Clock3,
  Layers,
  FileText,
  ListChecks,
  GitBranch,
  Cloud,
  MessagesSquare,
  Activity,
  ShieldCheck,
  ClipboardCheck,
  Settings2,
  Search,
  ArrowUp,
  NotebookPen,
  ChevronDown,
  Building2,
  UserRound,
  ScrollText,
  Plus,
  Star,
  Archive,
  Trash2,
  Pencil,
} from "lucide-react";
import Monitor, { useTelemetry } from "./monitor";
import { Pilo } from "@/features/chat/pilo";
import { usePreferences } from "@/features/pilo/preferences";
import {
  api,
  Form,
  field,
  time,
  roles,
  ops,
  rights,
  type Org,
  type Space,
  type Chat,
  type User,
} from "./client";

export default function Workspace({
  user,
  orgs,
  reload,
  notify,
  security,
}: {
  user: User;
  orgs: Org[];
  reload: () => Promise<void>;
  notify: (s: string) => void;
  security: ReactNode;
}) {
  const [expanded, expand] = useState(false);
  const editor = useRef<HTMLTextAreaElement>(null);
  const [finding, setFinding] = useState(false);
  const [note, setNote] = useState(false);
  const [typing, setTyping] = useState(false);
  const [orgId, selectOrg] = useState(""),
    [envId, selectEnv] = useState(""),
    [tab, navigate] = useState("Pilo"),
    [version, bump] = useState(0),
    [space, setSpace] = useState<Space>(),
    [chat, selectChat] = useState(""),
    [messages, show] = useState<
      { id: string; body: string; kind: string; created: string }[]
    >([]),
    [archived, toggle] = useState(false),
    [filter, search] = useState(""),
    [connected, connect] = useState(false);
  const org = orgs.find((o) => o.id === orgId) ?? orgs[0],
    owner = org?.role === "OWNER",
    admin = owner || org?.role === "ADMIN",
    operator = admin || org?.role === "SRE";
  const base = "org/" + org?.id;
  const env =
    space?.environments.find((e) => e.id === envId) ?? space?.environments[0];
  const path = base + "/" + env?.id;
  const [context, attach] = useState<{ path: string; service: string }>();
  const feed = useTelemetry(
    path,
    Boolean(operator && env && ["Pilo", "Monitor"].includes(tab)),
  );
  const monitored = context?.path === path ? context.service : undefined;
  const selected = space?.chats?.find((c) => c.id === chat);
  const enabled =
    !space?.suspended && env?.permissions.split(",").includes("AI_CHAT");
  const thinking = messages.some((m) => ["queued", "running"].includes(m.kind));
  useEffect(() => {
    if (!thinking) return;
    const timer = window.setInterval(() => bump((v) => v + 1), 3500);
    return () => window.clearInterval(timer);
  }, [thinking]);
  const refresh = () => bump((v) => v + 1);
  useEffect(() => {
    try {
      const p = JSON.parse(user.preferences);
      if (typeof p.three === "boolean") usePreferences.setState(p);
    } catch {}
  }, [user.preferences]);
  useEffect(() => {
    let active = true;
    let ws: WebSocket, timer: number;
    function listen() {
      ws = new WebSocket(
        (location.protocol === "https:" ? "wss://" : "ws://") +
          location.host +
          "/api/live",
      );
      ws.onopen = () => connect(true);
      ws.onmessage = refresh;
      ws.onclose = () => {
        if (active) {
          connect(false);
          timer = window.setTimeout(listen, 5000);
        }
      };
    }
    listen();
    return () => {
      active = false;
      clearTimeout(timer);
      ws.close();
    };
  }, []);
  const current = org?.id;
  useEffect(() => {
    if (!current) return;
    let active = true;
    async function sync() {
      const data = await api<Space>(base + (envId ? "?env=" + envId : ""));
      if (!active) return;
      setSpace(data);
      if (!envId && data.environments.length)
        selectEnv(data.environments[0].id);
      if (chat && data.chats?.some((c) => c.id === chat)) {
        const rows = await api<typeof messages>(
          path + "/chats/" + chat + "?q=" + encodeURIComponent(filter),
        );
        if (active) show(rows);
      }
    }
    void sync().catch((e) => {
      if (active) {
        setSpace(undefined);
        notify(e.message);
      }
    });
    return () => {
      active = false;
    };
  }, [current, base, envId, path, version, chat, filter, notify]);
  function go(id: string) {
    attach(undefined);
    expand(false);
    if (editor.current) editor.current.value = "";
    setFinding(false);
    setTyping(false);
    selectChat(id);
    show([]);
    search("");
    navigate("Pilo");
  }
  async function mutate(url: string, body: unknown, method = "POST") {
    try {
      await api(url, body, method);
      refresh();
      notify("Alteração salva.");
    } catch (e) {
      notify((e as Error).message);
    }
  }
  const actions = [
    { label: "Pilo", icon: Cloud },
    ...(operator ? [{ label: "Monitor", icon: ChartNoAxesCombined }] : []),
    { label: "Conversas", icon: MessagesSquare },
    { label: "Incidentes", icon: Activity },
    { label: "Aprovações", icon: ClipboardCheck },
    { label: "Permissões", icon: ShieldCheck },
  ];

  const writingNote = !enabled || note;
  const recent = (space?.chats ?? [])
    .filter((c) => !c.archived && c.id !== chat)
    .sort((a, b) => Date.parse(b.updated) - Date.parse(a.updated))
    .slice(0, 3);
  const incidents = (space?.incidents ?? []).filter((i) => i.status === "OPEN");
  const pending = (space?.proposals ?? []).filter(
    (p) => !p.expired && p.status === "PENDING",
  );
  const templates = writingNote
    ? [
        {
          label: "Incidente",
          icon: Activity,
          text: "Incidente: \nImpacto: \nEvidências: \nPróximo passo: ",
        },
        {
          label: "Deploy",
          icon: GitBranch,
          text: "Deploy: \nVersão: \nMudanças: \nComo validar: ",
        },
        {
          label: "Checklist",
          icon: ListChecks,
          text: "Checklist de manutenção\n☐ Verificar dependências\n☐ Revisar plano de reversão\n☐ Validar o serviço",
        },
      ]
    : [
        {
          label: "Analisar erro",
          icon: Activity,
          text: "Ajude a identificar possíveis causas deste erro e quais evidências faltam: ",
        },
        {
          label: "Revisar deploy",
          icon: GitBranch,
          text: "Revise os riscos deste plano de deploy e sugira como validá-lo: ",
        },
        {
          label: "Criar checklist",
          icon: ListChecks,
          text: "Crie um checklist de manutenção para o seguinte serviço: ",
        },
      ];
  const newOrg = (
    <Form
      label="Criar organização"
      submit={async (x) => {
        const id = await api<string>("org", x);
        await reload();
        selectOrg(id);
        selectEnv("");
        setSpace(undefined);
        go("");
      }}
    >
      {field("name", "Nome da organização")}
    </Form>
  );
  const newEnv = (
    <Form
      label="Criar ambiente"
      submit={async (x) => {
        selectEnv(await api<string>(base + "/env", x));
        go("");
        refresh();
      }}
    >
      {field("name", "Nome do ambiente")}
    </Form>
  );
  return (
    <div className="workspace">
      <div className="dock" role="navigation" aria-label="Navegação principal">
        {actions.map(({ label, icon: Icon }) => (
          <button
            key={label}
            aria-label={label}
            title={label}
            aria-current={tab === label ? "page" : undefined}
            onClick={() => {
              if (tab !== label) setTyping(false);
              navigate(label);
            }}
          >
            <Icon />
            <span>{label}</span>
          </button>
        ))}
        <details
          className="options"
          onBlur={(e) => {
            if (!e.currentTarget.contains(e.relatedTarget))
              e.currentTarget.open = false;
          }}
        >
          <summary aria-label="Configurações" title="Configurações">
            <Settings2 />
          </summary>
          <div className="sheet">
            {[
              { label: "Organização", icon: Building2 },
              ...(admin ? [{ label: "Auditoria", icon: ScrollText }] : []),
              { label: "Perfil e segurança", icon: UserRound },
            ].map(({ label, icon: Icon }) => (
              <button
                key={label}
                onClick={(e) => {
                  e.currentTarget.closest("details")!.open = false;
                  navigate(label);
                }}
              >
                <Icon />
                {label}
              </button>
            ))}
          </div>
        </details>
      </div>
      <div className="scopeBar">
        <details
          onBlur={(e) => {
            if (e.relatedTarget && !e.currentTarget.contains(e.relatedTarget))
              e.currentTarget.open = false;
          }}
        >
          <summary>
            <Building2 />
            <span>{org?.name ?? "Conta pessoal"}</span>
            {env && (
              <>
                {" "}
                / <span>{env.name}</span>
              </>
            )}
            <ChevronDown />
          </summary>
          <div className="sheet">
            {org && (
              <select
                aria-label="Organização"
                value={current}
                onChange={(e) => {
                  setSpace(undefined);
                  selectOrg(e.target.value);
                  selectEnv("");
                  go("");
                }}
              >
                {orgs.map((o) => (
                  <option key={o.id} value={o.id}>
                    {o.name}
                  </option>
                ))}
              </select>
            )}
            {env && (
              <select
                aria-label="Ambiente"
                value={env.id}
                onChange={(e) => {
                  selectEnv(e.target.value);
                  setSpace(undefined);
                  go("");
                }}
              >
                {space?.environments.map((o) => (
                  <option key={o.id} value={o.id}>
                    {o.name}
                  </option>
                ))}
              </select>
            )}
            <small>
              {org ? roles[org.role] : "Conta pessoal"} ·{" "}
              {connected ? "Conectado" : "Reconectando"}
            </small>
            <button
              onClick={(e) => {
                e.currentTarget.closest("details")!.open = false;
                navigate("Organização");
              }}
            >
              Gerenciar organização
            </button>
          </div>
        </details>
        {tab === "Pilo" && env && (
          <div>
            {selected && (
              <button
                aria-label="Pesquisar mensagens"
                title="Pesquisar mensagens"
                onClick={() => {
                  setFinding(!finding);
                  search("");
                }}
              >
                <Search />
              </button>
            )}
            <button onClick={() => go("")}>
              <Plus />
              Nova conversa
            </button>
          </div>
        )}
      </div>
      <section className="desk" key={current + ":" + envId + tab}>
        {tab === "Perfil e segurança" ? (
          security
        ) : tab === "Organização" ? (
          <>
            <h1>Organização</h1>
            {newOrg}
            {admin && space && (
              <>
                {newEnv}
                <Form
                  label="Enviar convite"
                  submit={async (x) => {
                    await api(base + "/invite", {
                      ...x,
                      scope: x.scope || null,
                    });
                    notify("Convite enviado.");
                  }}
                >
                  {field("email", "E-mail", "email")}
                  <label>
                    Perfil
                    <select name="role" defaultValue="VIEWER">
                      {Object.keys(roles)
                        .filter(
                          (k) => k !== "OWNER" && (owner || k !== "ADMIN"),
                        )
                        .map((k) => (
                          <option key={k} value={k}>
                            {roles[k]}
                          </option>
                        ))}
                    </select>
                  </label>
                  <label>
                    Acesso
                    <select name="scope">
                      <option value="">Todos os ambientes</option>
                      {space.environments.map((e) => (
                        <option key={e.id} value={e.id}>
                          {e.name}
                        </option>
                      ))}
                    </select>
                  </label>
                </Form>
                {space.members?.map((m) => (
                  <article key={m.account}>
                    {m.email} · {roles[m.role]} ·{" "}
                    {space.environments.find((e) => e.id === m.scope)?.name ??
                      "Todos"}{" "}
                    {m.role !== "OWNER" && (owner || m.role !== "ADMIN") && (
                      <button
                        onClick={() => {
                          if (
                            confirm(
                              "Remover acesso e cancelar propostas em aberto?",
                            )
                          )
                            void mutate(
                              base + "/members/" + m.account,
                              null,
                              "DELETE",
                            );
                        }}
                      >
                        Remover
                      </button>
                    )}
                  </article>
                ))}
              </>
            )}
          </>
        ) : !org ? (
          <>
            <Pilo
              activity={
                thinking ? "thinking" : feed.warning ? "warning" : "idle"
              }
              reduced={false}
              typing={false}
            />
            <h1>Olá, {user.name}.</h1>
            <p>Crie sua primeira organização ou aceite um convite.</p>
            {newOrg}
          </>
        ) : !space ? (
          <p>Consultando organização…</p>
        ) : !env ? (
          <>
            <h1>Seu primeiro ambiente</h1>
            {admin ? newEnv : <p>Solicite acesso ao administrador.</p>}
          </>
        ) : (
          <>
            {tab === "Monitor" && operator && (
              <Monitor
                feed={feed}
                path={path}
                owner={owner}
                permissions={env.permissions.split(",")}
                suspended={space.suspended}
                configure={() => navigate("Permissões")}
                ai={
                  !!enabled &&
                  env.permissions.split(",").includes("INVESTIGATE")
                }
                ask={(service) => {
                  go("");
                  setNote(false);
                  attach({ path, service });
                }}
              />
            )}
            {tab === "Pilo" && (
              <>
                <div className="studio">
                  <div className="brief">
                    <button
                      className="briefToggle"
                      aria-expanded={expanded}
                      onClick={() => expand(!expanded)}
                    >
                      <Layers />
                      Resumo do ambiente
                      <ChevronDown />
                    </button>
                    <div className="briefBody">
                      <section>
                        <div className="briefTitle">
                          <Layers />
                          Ambiente{" "}
                          <span>
                            {connected ? "Chat conectado" : "Reconectando"}
                          </span>
                        </div>
                        <h2>{env.name}</h2>
                        <p>
                          {org.name} · {roles[org.role]}
                        </p>
                        <button onClick={() => navigate("Incidentes")}>
                          <Activity />
                          Incidentes abertos<strong>{incidents.length}</strong>
                        </button>
                        <button onClick={() => navigate("Aprovações")}>
                          <ClipboardCheck />
                          Aprovações pendentes<strong>{pending.length}</strong>
                        </button>
                        {operator && (
                          <button onClick={() => navigate("Monitor")}>
                            <ChartNoAxesCombined />
                            Observabilidade
                            <strong>
                              {feed.warning
                                ? "Atenção"
                                : feed.snapshot?.streams.length || "Configurar"}
                            </strong>
                          </button>
                        )}
                        <button onClick={() => navigate("Permissões")}>
                          <ShieldCheck />
                          IA do ambiente
                          <strong>
                            {enabled ? space.provider : "Desativada"}
                          </strong>
                        </button>
                      </section>
                      <section>
                        <div className="briefTitle">
                          <Clock3 />
                          Conversas recentes
                        </div>
                        {recent.map((c) => (
                          <button key={c.id} onClick={() => go(c.id)}>
                            <MessagesSquare />
                            <span>{c.title}</span>
                            <ArrowUpRight />
                          </button>
                        ))}
                        {!recent.length && (
                          <p>
                            Outras conversas deste ambiente aparecerão aqui.
                          </p>
                        )}
                        <button
                          className="allChats"
                          onClick={() => navigate("Conversas")}
                        >
                          Ver todas <ArrowUpRight />
                        </button>
                      </section>
                      <section className="guide">
                        <div className="briefTitle">
                          <FileText />
                          {incidents.length
                            ? "Último incidente aberto"
                            : "Guia rápido"}
                        </div>
                        <p>
                          {incidents[0]?.title ??
                            (enabled
                              ? "Use um modelo para iniciar a conversa. Revise os dados antes de enviar ao Pilo."
                              : "Explore uma falha simulada e acompanhe a investigação do Pilo, da detecção à recuperação.")}
                        </p>
                        {incidents.length ? (
                          <button onClick={() => navigate("Incidentes")}>
                            Ver incidentes <ArrowUpRight />
                          </button>
                        ) : (
                          <a href="/demo" target="_blank" rel="noreferrer">
                            Explorar demonstração <ArrowUpRight />
                          </a>
                        )}
                      </section>
                    </div>
                  </div>
                  <div className={"dialogue" + (selected ? " active" : "")}>
                    <div className="welcome">
                      <Pilo
                        activity={
                          thinking
                            ? "thinking"
                            : feed.warning
                              ? "warning"
                              : "idle"
                        }
                        reduced={false}
                        typing={typing}
                      />
                      <h1>
                        {selected?.title ??
                          "Olá, " + user.name.split(" ")[0] + "."}
                      </h1>
                      {!selected && (
                        <p>
                          {enabled
                            ? "O que vamos investigar hoje?"
                            : "Comece com uma anotação ou configure a IA."}
                        </p>
                      )}
                    </div>
                    {selected && (
                      <div className="transcript" aria-label="Mensagens">
                        {finding && (
                          <input
                            autoFocus
                            aria-label="Pesquisar mensagens"
                            placeholder="Pesquisar mensagens…"
                            value={filter}
                            onChange={(e) => search(e.target.value)}
                          />
                        )}
                        {filter && !messages.length && (
                          <p>Nenhuma mensagem encontrada.</p>
                        )}
                        {messages.map((m) => (
                          <article className={"turn " + m.kind} key={m.id}>
                            <small>
                              {m.kind === "note" ? (
                                <>
                                  <NotebookPen />
                                  Anotação
                                </>
                              ) : m.kind === "question" ? (
                                "Você"
                              ) : (
                                "Pilo"
                              )}{" "}
                              · {time(m.created)}
                            </small>
                            <div
                              role={m.kind === "error" ? "alert" : undefined}
                            >
                              {m.body}
                            </div>
                          </article>
                        ))}
                      </div>
                    )}
                    <div className="compose">
                      {!typing && !thinking && (
                        <div className="suggestions">
                          <span>{writingNote ? "Modelos" : "Sugestões"}</span>
                          {templates.map(({ label, icon: Icon, text }) => (
                            <button
                              key={label}
                              onClick={() => {
                                const input = editor.current;
                                if (!input || input.value) return;
                                input.value = text;
                                input.focus();
                                const end =
                                  text.indexOf("\n") < 0
                                    ? text.length
                                    : text.indexOf("\n");
                                input.setSelectionRange(end, end);
                                setTyping(true);
                              }}
                            >
                              <Icon />
                              {label}
                            </button>
                          ))}
                        </div>
                      )}
                      {!enabled && (
                        <div className="enable">
                          <span>IA desativada</span>
                          {owner ? (
                            <button onClick={() => navigate("Permissões")}>
                              Configurar IA <ArrowUp />
                            </button>
                          ) : (
                            <span>Solicite acesso ao proprietário.</span>
                          )}
                        </div>
                      )}
                      <Form
                        disabled={thinking && !writingNote}
                        key={path + chat}
                        label={
                          thinking && !writingNote
                            ? "Respondendo…"
                            : writingNote
                              ? "Salvar anotação"
                              : "Perguntar ao Pilo"
                        }
                        submit={async (x) => {
                          const id =
                            selected?.id ??
                            (await api<string>(path + "/chats", {
                              name: x.body.trim().slice(0, 70),
                            }));
                          await api(
                            path + "/chats/" + id,
                            writingNote
                              ? x
                              : {
                                  ...x,
                                  provider: space.provider,
                                  service: monitored,
                                },
                          );
                          go(id);
                          refresh();
                        }}
                      >
                        {monitored && !writingNote && (
                          <button
                            className="evidenceTag"
                            type="button"
                            onClick={() => attach(undefined)}
                          >
                            <ChartNoAxesCombined />
                            Enviar medições de {monitored} à IA · Remover ×
                          </button>
                        )}
                        <textarea
                          ref={editor}
                          required
                          name="body"
                          aria-label="Mensagem"
                          placeholder={
                            writingNote
                              ? "Escreva uma anotação privada…"
                              : monitored
                                ? "O que deseja investigar em " +
                                  monitored +
                                  "?"
                                : "Pergunte ao Pilo…"
                          }
                          maxLength={8000}
                          onChange={(e) => setTyping(Boolean(e.target.value))}
                        />
                        <div className="modes">
                          {enabled && (
                            <button
                              type="button"
                              aria-pressed={!note}
                              onClick={() => setNote(false)}
                            >
                              <Cloud />
                              Pilo
                            </button>
                          )}
                          <button
                            type="button"
                            disabled={!enabled}
                            aria-pressed={writingNote}
                            onClick={() => setNote(true)}
                          >
                            <NotebookPen />
                            Anotação
                          </button>
                        </div>
                      </Form>
                      <small>
                        {writingNote
                          ? "Anotações não são enviadas à IA."
                          : space.provider +
                            (monitored
                              ? " · Apenas a pergunta e as medições autorizadas de " +
                                monitored +
                                "."
                              : " · Usa o histórico da conversa, sem consultar a infraestrutura.") +
                            " Não envie segredos."}
                      </small>
                    </div>
                  </div>
                </div>
              </>
            )}
            {tab === "Conversas" && (
              <>
                <h1>Conversas</h1>
                <button onClick={() => toggle(!archived)}>
                  <Archive />
                  {archived ? "Ativas" : "Arquivadas"}
                </button>
                {space.chats
                  ?.filter((c) => c.archived === archived)
                  .map((c) => {
                    const url = path + "/chats/" + c.id;
                    const edit = (patch: Partial<Chat>) =>
                      mutate(
                        url,
                        {
                          title: c.title,
                          favorite: c.favorite,
                          archived: c.archived,
                          ...patch,
                        },
                        "PUT",
                      );
                    return (
                      <article key={c.id}>
                        <button onClick={() => go(c.id)}>{c.title}</button>
                        <button
                          aria-label="Favoritar"
                          aria-pressed={c.favorite}
                          onClick={() => edit({ favorite: !c.favorite })}
                        >
                          <Star fill={c.favorite ? "white" : "none"} />
                        </button>
                        <button
                          aria-label="Renomear"
                          onClick={() => {
                            const title = prompt("Novo título", c.title);
                            if (title) void edit({ title });
                          }}
                        >
                          <Pencil />
                        </button>
                        <button
                          aria-label="Arquivar"
                          onClick={() => edit({ archived: !c.archived })}
                        >
                          <Archive />
                        </button>
                        <button
                          aria-label="Excluir"
                          onClick={() => {
                            if (confirm("Excluir esta conversa?"))
                              void mutate(url, null, "DELETE");
                          }}
                        >
                          <Trash2 />
                        </button>
                      </article>
                    );
                  })}
                <button onClick={() => go("")}>
                  <Plus />
                  Nova conversa
                </button>
              </>
            )}
            {tab === "Incidentes" && (
              <>
                <h1>Incidentes</h1>
                {org.role !== "VIEWER" && (
                  <Form
                    label="Registrar incidente"
                    submit={async (x) => {
                      await api(path + "/incidents", x);
                      refresh();
                    }}
                  >
                    {field("title", "Título")}
                    <label>
                      Evidências
                      <textarea name="evidence" required maxLength={4000} />
                    </label>
                  </Form>
                )}
                {space.incidents?.map((i) => (
                  <article key={i.id}>
                    <strong>{i.title}</strong>
                    <p>{i.evidence}</p>
                    <small>
                      {time(i.created)} ·{" "}
                      {i.status === "OPEN" ? "Aberto" : "Resolvido"}
                    </small>
                    {operator && i.status === "OPEN" && (
                      <button
                        onClick={() => mutate(path + "/incidents/" + i.id, {})}
                      >
                        Marcar como resolvido
                      </button>
                    )}
                  </article>
                ))}
              </>
            )}
            {tab === "Permissões" && (
              <>
                <h1>Permissões do Pilo</h1>
                <p>
                  {space.suspended
                    ? "Pilo suspenso em toda a organização."
                    : "Políticas ativas. Nenhum executor conectado."}
                </p>
                {owner && (
                  <button
                    onClick={() =>
                      mutate(base + "/suspend", { suspended: !space.suspended })
                    }
                  >
                    {space.suspended ? "Habilitar políticas" : "Suspender Pilo"}
                  </button>
                )}
                <p>
                  Alterações cancelam propostas vigentes. A aprovação humana é
                  obrigatória.
                </p>
                <Form
                  key={env.permissions + env.dual}
                  label="Salvar política"
                  submit={async (_, form) => {
                    if (!owner) return;
                    await api(path + "/policy", {
                      permissions: form.getAll("right"),
                      dual: form.has("dual"),
                    });
                    refresh();
                    notify("Política salva.");
                  }}
                >
                  <fieldset disabled={!owner}>
                    <legend>Permissões de {env.name}</legend>
                    <p>
                      O Monitor fica disponível para proprietários,
                      administradores e SREs. Escolha as fontes de cada serviço
                      na aba Monitor.
                    </p>
                    <button
                      type="button"
                      className="selectReads"
                      onClick={(e) => {
                        const group = e.currentTarget.closest("fieldset");
                        group
                          ?.querySelectorAll<HTMLInputElement>(
                            'input[name="right"]',
                          )
                          .forEach((input) => {
                            if (
                              [
                                "METRICS",
                                "LOGS",
                                "TRACES",
                                "DASHBOARDS",
                                "OTEL",
                                "CONTAINERS",
                              ].includes(input.value)
                            )
                              input.checked = true;
                          });
                      }}
                    >
                      <ChartNoAxesCombined />
                      Selecionar 6 leituras do Monitor
                    </button>
                    {Object.entries(rights).map(([k, v]) => (
                      <label key={k}>
                        <input
                          type="checkbox"
                          value={k}
                          name="right"
                          defaultChecked={env.permissions
                            .split(",")
                            .includes(k)}
                        />
                        {v}
                        {k === "AI_CHAT" ? " (" + space.provider + ")" : ""}
                      </label>
                    ))}
                    <label>
                      <input
                        type="checkbox"
                        name="dual"
                        defaultChecked={env.dual}
                      />
                      Exigir dois aprovadores distintos
                    </label>
                  </fieldset>
                </Form>
                {operator && (
                  <button onClick={() => navigate("Monitor")}>
                    <ChartNoAxesCombined />
                    Abrir Monitor
                  </button>
                )}
              </>
            )}
            {tab === "Aprovações" && (
              <>
                <h1>Aprovações</h1>
                <p>
                  Somente registro de decisões. A aprovação expira em 15 minutos
                  e não executa comandos.
                </p>
                {operator &&
                  !space.suspended &&
                  env.permissions.split(",").some((k) => ops[k]) && (
                    <Form
                      label="Solicitar aprovação"
                      submit={async (x) => {
                        await api(path + "/proposals", x);
                        refresh();
                      }}
                    >
                      <label>
                        Operação
                        <select name="action">
                          {env.permissions
                            .split(",")
                            .filter((k) => ops[k])
                            .map((k) => (
                              <option key={k} value={k}>
                                {ops[k]}
                              </option>
                            ))}
                        </select>
                      </label>
                      {field("resource", "Recurso")}
                      {field("parameters", "Parâmetros, sem credenciais")}
                    </Form>
                  )}
                {space.proposals?.map((p) => (
                  <article key={p.id}>
                    {ops[p.action]} · {p.resource}
                    <p>{p.parameters}</p>
                    <small>
                      {p.expired
                        ? "Expirada"
                        : (
                            {
                              PENDING: "Pendente",
                              APPROVED: "Aprovada",
                              DENIED: "Recusada",
                              CANCELLED: "Cancelada",
                            } as Record<string, string>
                          )[p.status]}{" "}
                      · {p.votes} decisões
                    </small>
                    {(admin ||
                      (operator && env.permissions.includes("APPROVE_SRE"))) &&
                      p.author !== user.id &&
                      !p.expired &&
                      p.status === "PENDING" &&
                      [true, false].map((accepted) => (
                        <button
                          key={+accepted}
                          onClick={() =>
                            mutate(path + "/proposals/" + p.id, { accepted })
                          }
                        >
                          {accepted ? "Aprovar" : "Recusar"}
                        </button>
                      ))}
                  </article>
                ))}
              </>
            )}
            {tab === "Auditoria" && admin && (
              <>
                <h1>Auditoria</h1>
                {space.events?.map((e, i) => (
                  <article key={i}>
                    {e.operation} · {e.result}
                    <small>
                      {time(e.created)} ·{" "}
                      {space.members?.find((m) => m.account === e.actor)
                        ?.email ?? e.actor}
                    </small>
                    <details>
                      <summary>Detalhes</summary>Ambiente {e.env ?? "geral"} ·
                      Alvo {e.target} · ID {e.trace}
                    </details>
                  </article>
                ))}
              </>
            )}
          </>
        )}
      </section>
    </div>
  );
}
