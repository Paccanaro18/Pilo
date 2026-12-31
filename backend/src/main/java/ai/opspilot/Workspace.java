package ai.opspilot;

import static ai.opspilot.Problem.require;

import jakarta.validation.Valid;
import jakarta.validation.constraints.*;
import java.util.*;
import org.slf4j.MDC;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping("/api/org")
@Transactional(noRollbackFor = AccessDenied.class)
class Workspace {

  final Identity auth;
  final JdbcTemplate db;

  Workspace(Identity auth, JdbcTemplate db) {
    this.auth = auth;
    this.db = db;
  }

  record Name(@NotBlank @Size(max = 100) String name) {}

  record Scope(UUID org, UUID env, UUID user, String role, UUID restriction) {
    boolean owner() {
      return role.equals("OWNER");
    }

    boolean admin() {
      return owner() || role.equals("ADMIN");
    }

    boolean operator() {
      return admin() || role.equals("SRE");
    }
  }

  @PostMapping
  UUID create(@Valid @RequestBody Name input) {
    UUID id = db.queryForObject(
      "insert into organizations(name) values(?) returning id",
      UUID.class,
      input.name.strip()
    );
    db.update("insert into members values(?,?,'OWNER',null)", id, auth.actor());
    audit(open(id, null), "Criar organização", id, "OK");
    return id;
  }

  Scope open(UUID org, UUID env) {
    UUID user = auth.actor();
    var member = db.queryForList("select role,scope from members where org=? and account=?", org, user);
    var s = new Scope(
      org,
      env,
      user,
      member.isEmpty() ? "" : (String) member.getFirst().get("role"),
      member.isEmpty() ? null : (UUID) member.getFirst().get("scope")
    );
    check(
      s,
      !member.isEmpty() && (env == null || s.restriction == null || env.equals(s.restriction)),
      "Acessar ambiente"
    );
    db.execute("set local role pilo_scoped");
    db.queryForObject("select set_config('pilo.org',?,true)", String.class, org.toString());
    db.queryForObject("select id from organizations where id=? for update", UUID.class, org);
    check(
      s,
      count(
        "select count(*) from members where account=? and role=? and scope is not distinct from ?",
        user,
        s.role,
        s.restriction
      ) == 1,
      "Validar membro"
    );
    if (env != null) check(
      s,
      count("select count(*) from environments where id=?", env) == 1,
      "Consultar ambiente"
    );
    return s;
  }

  int count(String sql, Object... args) {
    return db.queryForObject(sql, Integer.class, args);
  }

  void check(Scope s, boolean condition, String operation) {
    if (!condition) {
      audit(s, operation, "-", "Negado");
      throw new AccessDenied();
    }
  }

  void audit(Scope s, String op, Object target, String result) {
    db.update(
      "insert into events(org,env,actor,operation,target,result,trace) values(?,?,?,?,?,?,?)",
      s.org,
      s.env,
      s.user,
      op,
      target.toString(),
      result,
      MDC.get("trace")
    );
    if (result.equals("OK")) db.update("insert into outbox(org) values(?)", s.org);
  }

  @GetMapping("/{org}")
  Object view(@PathVariable UUID org, @RequestParam(required = false) UUID env) {
    var s = open(org, env);
    Map<String, Object> m = new HashMap<>();
    m.put("provider", provider);
    m.put("suspended", db.queryForObject("select suspended from organizations", Boolean.class));
    m.put(
      "environments",
      db.queryForList(
        "select id,name,array_to_string(case when ai_provider=? then permissions else array_remove(permissions,'AI_CHAT') end,',') permissions,dual from environments where ?::uuid is null or id=? order by name",
        provider,
        s.restriction,
        s.restriction
      )
    );
    if (s.admin()) {
      m.put(
        "members",
        db.queryForList(
          "select m.account,a.email,m.role,m.scope from members m join accounts a on m.account=a.id order by a.email"
        )
      );
      m.put(
        "events",
        db.queryForList(
          "select actor,env,operation,target,result,trace,created from events order by id desc limit 100"
        )
      );
    }
    if (env != null) {
      m.put(
        "chats",
        db.queryForList(
          "select id,title,favorite,archived,updated from conversations where env=? and author=? order by favorite desc,updated desc",
          env,
          s.user
        )
      );
      m.put(
        "incidents",
        db.queryForList("select * from incidents where env=? order by created desc", env)
      );
      m.put(
        "proposals",
        db.queryForList(
          "select p.*,expires<=now() expired,(select count(*) from decisions d where d.proposal=p.id) votes from proposals p where env=? order by expires desc",
          env
        )
      );
    }
    return m;
  }

  @PostMapping("/{org}/env")
  UUID environment(@PathVariable UUID org, @Valid @RequestBody Name input) {
    var s = open(org, null);
    check(s, s.admin(), "Criar ambiente");
    var id = db.queryForObject(
      "insert into environments(org,name) values(?,?) returning id",
      UUID.class,
      org,
      input.name.strip()
    );
    audit(s, "Criar ambiente", id, "OK");
    return id;
  }

  record Invitation(
    @NotBlank @Email @Size(max = 200) String email,
    @NotNull @Pattern(regexp = "ADMIN|SRE|DEVELOPER|VIEWER") String role,
    UUID scope
  ) {}

  @PostMapping("/{org}/invite")
  void invite(@PathVariable UUID org, @RequestBody @Valid Invitation x) {
    var s = open(org, x.scope);
    check(
      s,
      s.admin() && (!x.role.equals("ADMIN") || (s.owner() && x.scope == null)),
      "Convidar membro"
    );
    String email = x.email.toLowerCase(Locale.ROOT);
    require(
      count("select count(*) from members m join accounts a on m.account=a.id where email=?", email) == 0
    );
    auth.limit("invite:" + s.user);
    auth.issue(email, "invite", org, x.role, x.scope);
    audit(s, "Convidar " + x.role, "-", "OK");
  }

  @DeleteMapping("/{org}/members/{id}")
  void remove(@PathVariable UUID org, @PathVariable UUID id) {
    var s = open(org, null);
    check(
      s,
      s.admin() &&
        count(
          "select count(*) from members where account=? and role<>'OWNER' and (role<>'ADMIN' or ?)",
          id,
          s.owner()
        ) == 1,
      "Remover membro"
    );
    db.update("update inference_jobs set expires=now() where account=?", id);
    db.update("delete from members where account=?", id);
    db.update("update proposals set status='CANCELLED' where status in ('PENDING','APPROVED')");
    audit(s, "Remover membro", id, "OK");
  }

  record Switch(boolean suspended) {}

  @PostMapping("/{org}/suspend")
  void suspend(@PathVariable UUID org, @RequestBody Switch x) {
    var s = open(org, null);
    check(s, s.owner(), "Suspender Pilo");
    if (x.suspended) db.update("update inference_jobs set expires=now()");
    db.update("update organizations set suspended=?", x.suspended);
    db.update("update proposals set status='CANCELLED' where status in ('PENDING','APPROVED')");
    audit(s, x.suspended ? "Suspender Pilo" : "Habilitar Pilo", org, "OK");
  }

  enum Permission {
    METRICS,
    DASHBOARDS,
    OTEL,
    CONTAINERS,
    LOGS,
    TRACES,
    KUBERNETES,
    DETECT,
    INVESTIGATE,
    SUGGEST,
    AI_CHAT,
    RESTART,
    ROLLBACK,
    SCALE,
    CONFIG,
    APPROVE_SRE,
  }

  record Policy(@NotNull Set<@NotNull Permission> permissions, boolean dual) {}

  @PostMapping("/{org}/{env}/policy")
  void policy(@PathVariable UUID org, @PathVariable UUID env, @RequestBody @Valid Policy x) {
    var s = open(org, env);
    check(s, s.owner(), "Alterar política");
    db.update("update inference_jobs set expires=now() where env=? and monitored is not null", env);
    if (!x.permissions.contains(Permission.AI_CHAT)) {
      db.update("update inference_jobs set expires=now() where env=?", env);
    }
    db.update(
      "update environments set permissions=?::text[],dual=?,ai_provider=? where id=?",
      x.permissions.stream().map(Enum::name).toArray(String[]::new),
      x.dual,
      x.permissions.contains(Permission.AI_CHAT) ? provider : null,
      env
    );
    db.update(
      "update proposals set status='CANCELLED' where env=? and status in ('PENDING','APPROVED')",
      env
    );
    audit(s, "Alterar política", env, "OK");
  }

  boolean allowed(UUID env, String op) {
    return (
      count(
        "select count(*) from environments e join organizations o on o.id=e.org where e.id=? and not o.suspended and ?=any(e.permissions) and (?<>'AI_CHAT' or e.ai_provider=?)",
        env,
        op,
        op,
        provider
      ) == 1
    );
  }

  record Proposal(
    @NotNull @Pattern(regexp = "RESTART|ROLLBACK|SCALE|CONFIG") String action,
    @NotBlank @Size(max = 120) String resource,
    @NotBlank @Size(max = 300) String parameters
  ) {}

  @PostMapping("/{org}/{env}/proposals")
  void propose(@PathVariable UUID org, @PathVariable UUID env, @Valid @RequestBody Proposal x) {
    var s = open(org, env);
    check(s, s.operator() && allowed(env, x.action), "Solicitar " + x.action);
    var id = db.queryForObject(
      "insert into proposals(org,env,author,action,resource,parameters) values(?,?,?,?,?,?) returning id",
      UUID.class,
      org,
      env,
      s.user,
      x.action,
      x.resource,
      x.parameters
    );
    audit(s, "Solicitar " + x.action, id, "OK");
  }

  record Decision(@NotNull Boolean accepted) {}

  @PostMapping("/{org}/{env}/proposals/{id}")
  void decide(
    @PathVariable UUID org,
    @PathVariable UUID env,
    @PathVariable UUID id,
    @Valid @RequestBody Decision x
  ) {
    var s = open(org, env);
    var actions = db.queryForList(
      "select action from proposals where id=? and env=? and author<>? and status='PENDING' and expires>now() for update",
      String.class,
      id,
      env,
      s.user
    );
    check(
      s,
      !actions.isEmpty() &&
        allowed(env, actions.getFirst()) &&
        (s.admin() || (s.operator() && allowed(env, "APPROVE_SRE"))) &&
        count("select count(*) from decisions where proposal=? and actor=?", id, s.user) == 0,
      "Decidir proposta"
    );
    db.update("insert into decisions values(?,?,?,?)", org, id, s.user, x.accepted);
    int required = db.queryForObject(
      "select case when dual then 2 else 1 end from environments where id=?",
      Integer.class,
      env
    );
    if (
      !x.accepted || count("select count(*) from decisions where proposal=?", id) >= required
    ) db.update("update proposals set status=? where id=?", x.accepted ? "APPROVED" : "DENIED", id);
    audit(s, x.accepted ? "Aprovar" : "Recusar", id, "OK");
  }

  @org.springframework.beans.factory.annotation.Value("${AI_PROVIDER:ollama}")
  String provider;

  record Note(
    @NotBlank @Size(max = 8000) String body,
    String provider,
    @Pattern(regexp = "[a-z][a-z0-9_-]{0,62}") String service
  ) {}

  record Edit(@NotBlank @Size(max = 100) String title, boolean favorite, boolean archived) {}

  @PostMapping("/{org}/{env}/chats")
  UUID chat(@PathVariable UUID org, @PathVariable UUID env, @Valid @RequestBody Name input) {
    var s = open(org, env);
    var id = db.queryForObject(
      "insert into conversations(org,env,author,title) values(?,?,?,?) returning id",
      UUID.class,
      org,
      env,
      s.user,
      input.name
    );
    audit(s, "Criar conversa", id, "OK");
    return id;
  }

  Scope own(UUID org, UUID env, UUID id) {
    var s = open(org, env);
    check(
      s,
      count("select count(*) from conversations where id=? and env=? and author=?", id, env, s.user) ==
        1,
      "Acessar conversa"
    );
    return s;
  }

  @GetMapping("/{org}/{env}/chats/{id}")
  Object messages(
    @PathVariable UUID org,
    @PathVariable UUID env,
    @PathVariable UUID id,
    @RequestParam(defaultValue = "") String q
  ) {
    own(org, env, id);
    return db.queryForList(
      "select id,body,created,kind from messages where conversation=? and position(lower(?) in lower(body))>0 order by created",
      id,
      q
    );
  }

  @PostMapping("/{org}/{env}/chats/{id}")
  void message(
    @PathVariable UUID org,
    @PathVariable UUID env,
    @PathVariable UUID id,
    @Valid @RequestBody Note x
  ) {
    var s = own(org, env, id);
    if (x.provider == null) {
      db.update(
        "insert into messages(org,author,conversation,body) values(?,?,?,?)",
        org,
        s.user,
        id,
        x.body
      );
    } else {
      check(s, provider.equals(x.provider) && allowed(env, "AI_CHAT"), "Consultar IA");
      check(
        s,
        count(
          "select count(*) from messages where conversation=? and kind in ('queued','running')",
          id
        ) == 0,
        "Aguardar resposta"
      );
      if (x.service != null) check(
        s,
        s.operator() &&
          allowed(env, "INVESTIGATE") &&
          count("select count(*) from connections where env=? and service=?", env, x.service) > 0,
        "Analisar serviço"
      );
      db.update(
        "insert into messages(org,author,conversation,body,kind,embedding,provider) values(?,?,?,?,'question',?::vector,?)",
        org,
        s.user,
        id,
        x.body,
        Assistant.vector(x.body),
        provider
      );
      var reply = db.queryForObject(
        "insert into messages(org,author,conversation,body,kind,provider) values(?,?,?,'Na fila…','queued',?) returning id",
        UUID.class,
        org,
        s.user,
        id,
        provider
      );
      db.update(
        "insert into inference_jobs(id,org,env,account,provider) values(?,?,?,?,?)",
        reply,
        org,
        env,
        s.user,
        provider
      );
      if (x.service != null) {
        db.update("update inference_jobs set monitored=? where id=?", x.service, reply);
        db.update("update messages set monitored=? where id=?", x.service, reply);
        audit(s, "Analisar serviço", x.service, "OK");
      }
      audit(s, "Solicitar IA · " + provider, reply, "OK");
    }
    db.update("update conversations set updated=now() where id=?", id);
    audit(s, "Registrar mensagem", id, "OK");
  }

  @PutMapping("/{org}/{env}/chats/{id}")
  void edit(
    @PathVariable UUID org,
    @PathVariable UUID env,
    @PathVariable UUID id,
    @Valid @RequestBody Edit x
  ) {
    var s = own(org, env, id);
    db.update(
      "update conversations set title=?,favorite=?,archived=? where id=?",
      x.title,
      x.favorite,
      x.archived,
      id
    );
    audit(s, "Editar conversa", id, "OK");
  }

  @DeleteMapping("/{org}/{env}/chats/{id}")
  void delete(@PathVariable UUID org, @PathVariable UUID env, @PathVariable UUID id) {
    var s = own(org, env, id);
    db.update("delete from conversations where id=?", id);
    audit(s, "Excluir conversa", id, "OK");
  }

  record Incident(
    @NotBlank @Size(max = 120) String title,
    @NotBlank @Size(max = 4000) String evidence
  ) {}

  @PostMapping("/{org}/{env}/incidents")
  void incident(@PathVariable UUID org, @PathVariable UUID env, @Valid @RequestBody Incident x) {
    var s = open(org, env);
    check(s, !s.role.equals("VIEWER"), "Registrar incidente");
    var id = db.queryForObject(
      "insert into incidents(org,env,title,evidence) values(?,?,?,?) returning id",
      UUID.class,
      org,
      env,
      x.title,
      x.evidence
    );
    audit(s, "Registrar incidente", id, "OK");
  }

  @PostMapping("/{org}/{env}/incidents/{id}")
  void close(@PathVariable UUID org, @PathVariable UUID env, @PathVariable UUID id) {
    var s = open(org, env);
    check(s, s.operator(), "Resolver incidente");
    require(
      db.update(
        "update incidents set status='CLOSED' where id=? and env=? and status='OPEN'",
        id,
        env
      ) == 1
    );
    audit(s, "Resolver incidente", id, "OK");
  }
}

class AccessDenied extends Problem {

  AccessDenied() {
    super(403, "Sem autorização para esta operação.");
  }
}
