"use client";
import { useEffect, useState, type ReactNode } from "react";
import { Plus, Star, Archive, Trash2, Pencil } from "lucide-react";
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
  const [orgId, selectOrg] = useState(""),
    [envId, selectEnv] = useState(""),
    [tab, navigate] = useState("Pilo"),
    [version, bump] = useState(0),
    [space, setSpace] = useState<Space>(),
    [chat, selectChat] = useState(""),
    [messages, show] = useState<
      { id: string; body: string; created: string }[]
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
  const selected = space?.chats?.find((c) => c.id === chat);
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
      <aside>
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
        {[
          "Pilo",
          "Conversas",
          "Incidentes",
          "Permissões",
          "Aprovações",
          "Organização",
          ...(admin ? ["Auditoria"] : []),
          "Perfil e segurança",
        ].map((x) => (
          <button key={x} aria-current={tab === x} onClick={() => navigate(x)}>
            {x}
          </button>
        ))}
      </aside>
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
            <Pilo activity="idle" reduced={false} typing={false} />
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
            {tab === "Pilo" && (
              <>
                <Pilo activity="idle" reduced={false} typing={false} />
                <h1>{selected?.title ?? "Olá, " + user.name + "."}</h1>
                <p>
                  Nenhuma infraestrutura conectada. Neste ambiente você pode
                  registrar observações. A IA e a execução de comandos estão
                  desativadas.
                </p>
                {selected && (
                  <>
                    <input
                      aria-label="Pesquisar mensagens"
                      placeholder="Pesquisar mensagens…"
                      value={filter}
                      onChange={(e) => search(e.target.value)}
                    />
                    {messages.map((m) => (
                      <article key={m.id}>
                        {m.body}
                        <small>{time(m.created)}</small>
                      </article>
                    ))}
                  </>
                )}
                <Form
                  label="Salvar mensagem"
                  submit={async (x) => {
                    const id =
                      selected?.id ??
                      (await api<string>(path + "/chats", {
                        name: x.body.trim().slice(0, 70),
                      }));
                    await api(path + "/chats/" + id, x);
                    go(id);
                    refresh();
                  }}
                >
                  <textarea
                    required
                    name="body"
                    placeholder="Registrar uma observação…"
                    maxLength={8000}
                  />
                </Form>
                <button onClick={() => go("")}>
                  <Plus />
                  Nova conversa
                </button>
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
