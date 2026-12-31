package ai.opspilot;

import ai.opspilot.ReaderClient.Kind;
import ai.opspilot.Workspace.Scope;
import com.fasterxml.jackson.databind.ObjectMapper;
import jakarta.validation.Valid;
import jakarta.validation.constraints.*;
import java.net.URI;
import java.time.*;
import java.util.*;
import java.util.concurrent.*;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.transaction.support.TransactionTemplate;
import org.springframework.web.bind.annotation.*;

@Component
class Telemetry {

  record Source(UUID org, UUID env, String service, Kind kind, String origin) {}

  record Link(UUID id, UUID env, String service, Kind kind, String origin, String secret, UUID actor) {}

  record Probe(UUID id, UUID org) {}

  record Target(String service, Kind kind, boolean lab, String permission) {}

  final JdbcTemplate db;
  final TransactionTemplate tx;
  final ObjectMapper json;
  final ReaderClient client;
  final Factor vault;
  final List<Source> catalog;
  final boolean lab;
  final Semaphore slots = new Semaphore(8);

  Telemetry(
    JdbcTemplate db,
    TransactionTemplate tx,
    ObjectMapper json,
    ReaderClient client,
    @Value("${PILO_LAB:false}") boolean lab,
    @Value("${PILO_SOURCES:[]}") String sources,
    @Value("${CONNECTOR_KEY:}") String key
  ) throws Exception {
    this.db = db;
    this.tx = tx;
    this.json = json;
    this.client = client;
    this.lab = lab;
    vault = key.matches("[0-9a-fA-F]{64}") ? new Factor(key) : null;
    catalog = List.of(json.readValue(sources, Source[].class));
    for (var s : catalog) {
      if (
        s.org == null ||
        s.env == null ||
        s.kind == null ||
        !s.service.matches("[a-z][a-z0-9_-]{0,62}") ||
        !s.origin.matches("https://[a-zA-Z0-9.-]+(:[0-9]{1,5})?") ||
        URI.create(s.origin).getHost() == null
      ) throw new IllegalArgumentException("Origem de telemetria inválida");
    }
  }

  List<Source> sources(UUID org, UUID env) {
    List<Source> result = new ArrayList<>();
    for (var s : catalog) if (s.org.equals(org) && s.env.equals(env)) result.add(s);
    if (lab) for (var name : List.of("checkout", "catalog"))
      for (var kind : Kind.values()) {
        String host = switch (kind) {
          case GRAFANA -> "grafana:3000";
          case LOKI -> "loki:3100";
          case JAEGER -> "jaeger:16686";
          default -> "prometheus:9090";
        };
        result.add(new Source(org, env, name, kind, "http://" + host));
      }
    return result;
  }

  List<Link> links(UUID env) {
    return db.query(
      "select * from connections where env=? order by service,kind",
      (r, n) ->
        new Link(
          r.getObject("id", UUID.class),
          env,
          r.getString("service"),
          Kind.valueOf(r.getString("kind")),
          r.getString("origin"),
          r.getString("secret"),
          r.getObject("enabled_by", UUID.class)
        ),
      env
    );
  }

  boolean permitted(UUID org, Link l) {
    return (
      sources(org, l.env).contains(new Source(org, l.env, l.service, l.kind, l.origin)) &&
      Boolean.TRUE.equals(
        db.queryForObject(
          """
          select exists(select 1 from environments e join organizations o on o.id=e.org
          join members m on m.org=e.org where e.id=? and not o.suspended and ?=any(e.permissions)
          and m.account=? and m.role='OWNER' and (m.scope is null or m.scope=e.id))
          """,
          Boolean.class,
          l.env,
          l.kind.permission,
          l.actor
        )
      )
    );
  }

  void context(UUID org) {
    db.execute("set local role pilo_scoped");
    db.queryForObject("select set_config('pilo.org',?,true)", String.class, org.toString());
    db.queryForList("select id from organizations for update");
  }

  Link resolve(Probe p) {
    context(p.org);
    var envs = db.queryForList("select env from connections where id=?", UUID.class, p.id);
    if (envs.isEmpty()) return null;
    return links(envs.getFirst())
      .stream()
      .filter(l -> l.id.equals(p.id) && permitted(p.org, l))
      .findFirst()
      .orElse(null);
  }

  @Scheduled(fixedDelay = 2000)
  public void schedule() {
    int limit = slots.availablePermits();
    if (limit == 0) return;
    var probes = db.query(
      """
      update sampling set due=now()+interval '15 seconds' where source in
      (select source from sampling where due<=now() order by due limit ? for update skip locked)
      returning source,org
      """,
      (r, n) -> new Probe(r.getObject(1, UUID.class), r.getObject(2, UUID.class)),
      limit
    );
    for (var p : probes) {
      slots.acquireUninterruptibly();
      Thread.startVirtualThread(() -> {
        try {
          sample(p);
        } finally {
          slots.release();
        }
      });
    }
  }

  void audit(Link l, UUID org, String state) {
    db.update(
      """
      insert into events(org,env,actor,operation,target,result,trace) values(?,?,?,?,?,?,?)
      """,
      org,
      l.env,
      l.actor,
      "Coleta automática · " + l.kind,
      l.service,
      state,
      l.id.toString()
    );
  }

  void sample(Probe p) {
    var l = tx.execute(status -> {
      var link = resolve(p);
      db.update("delete from observations where source=? and created<now()-interval '24 hours'", p.id);
      if (link != null) audit(link, p.org, "Iniciada");
      return link;
    });
    if (l == null) return;
    ReaderClient.Sample sample;
    try {
      String token = l.secret == null ? null : vault.reveal(l.secret);
      sample = client.read(l.origin, token, l.kind, l.service);
    } catch (RuntimeException badKey) {
      sample = new ReaderClient.Sample("offline", Map.of());
    }
    var result = sample;
    tx.executeWithoutResult(status -> {
      if (!l.equals(resolve(p))) {
        audit(l, p.org, "Resultado descartado após revogação");
        return;
      }
      db.update(
        "insert into observations(org,source,state,readings) values(?,?,?,?::jsonb)",
        p.org,
        l.id,
        result.state(),
        json.valueToTree(result.values()).toString()
      );

      audit(
        l,
        p.org,
        switch (result.state()) {
          case "ok" -> "OK";
          case "alert" -> "Alerta";
          case "empty" -> "Sem dados";
          default -> "Indisponível";
        }
      );
    });
  }

  Map<String, Object> dashboard(Scope scope) {
    var options = sources(scope.org(), scope.env())
      .stream()
      .map(s -> new Target(s.service, s.kind, s.origin.startsWith("http:"), s.kind.permission))
      .toList();
    List<Object> streams = new ArrayList<>();
    for (var l : links(scope.env())) {
      boolean active = permitted(scope.org(), l);
      var rows = active
        ? db.queryForList(
            """
            select created,state,readings::text as readings from observations
            where source=? and created>=now()-interval '30 minutes' order by created desc limit 121
            """,
            l.id
          )
        : List.of();
      streams.add(
        Map.of(
          "id",
          l.id,
          "service",
          l.service,
          "kind",
          l.kind,
          "active",
          active,
          "samples",
          rows,
          "dashboard",
          active && l.kind == Kind.GRAFANA && l.origin.startsWith("https://")
            ? l.origin + "/dashboards?tag=" + l.service
            : ""
        )
      );
    }
    return Map.of("targets", options, "streams", streams, "time", Instant.now(), "env", scope.env());
  }

  static String display(String readings, ObjectMapper mapper) {
    Map<String, String> labels = Map.ofEntries(
      Map.entry("cpu", "CPU"),
      Map.entry("memory", "Memória"),
      Map.entry("latency", "Latência"),
      Map.entry("errors", "Erros"),
      Map.entry("logErrors", "Logs de erro"),
      Map.entry("logs", "Linhas"),
      Map.entry("maxMs", "Maior duração"),
      Map.entry("span_ms", "Duração"),
      Map.entry("spans", "Spans"),
      Map.entry("dashboards", "Painéis")
    );
    var formatted = new StringJoiner(" · ");
    try {
      mapper
        .readTree(readings)
        .fields()
        .forEachRemaining(entry -> {
          String key = entry.getKey();
          if (!labels.containsKey(key) || !entry.getValue().isNumber()) return;
          String unit = switch (key) {
            case "cpu", "errors" -> "%";
            case "memory" -> " MiB";
            case "latency", "span_ms", "maxMs" -> " ms";
            default -> "";
          };
          var n = entry
            .getValue()
            .decimalValue()
            .setScale(2, java.math.RoundingMode.HALF_UP)
            .stripTrailingZeros();
          formatted.add(labels.get(key) + ": " + n.toPlainString().replace('.', ',') + unit);
        });
    } catch (java.io.IOException e) {
      throw new IllegalStateException("Medição inválida");
    }
    return formatted.toString();
  }

  // Somente agregados numéricos. Nunca enviar texto de logs ou atributos remotos.
  String evidence(UUID org, UUID env, String service, UUID job, boolean bind) {
    var ids = new ArrayList<UUID>();
    StringJoiner lines = new StringJoiner("\n");
    for (var l : links(env)) {
      if (!l.service.equals(service) || !permitted(org, l)) continue;
      ids.add(l.id);
      if (!bind) continue;
      var latest = db.queryForList(
        """
        select created,state,readings::text as readings from observations where source=?
        and created>now()-interval '60 seconds' order by created desc limit 1
        """,
        l.id
      );
      if (
        latest.isEmpty() || Set.of("offline", "empty").contains(latest.getFirst().get("state"))
      ) continue;
      var row = latest.getFirst();
      lines.add(
        l.kind +
          " · " +
          ((java.sql.Timestamp) row.get("created"))
            .toInstant()
            .truncatedTo(java.time.temporal.ChronoUnit.SECONDS) +
          " · " +
          display(row.get("readings").toString(), json)
      );
    }
    if (ids.isEmpty()) return null;
    if (bind) {
      if (lines.length() == 0) return null;
      db.update("update inference_jobs set sources=?::uuid[] where id=?", ids.toArray(UUID[]::new), job);
      return service + "\n" + lines;
    }
    return Boolean.TRUE.equals(
      db.queryForObject(
        "select sources=?::uuid[] from inference_jobs where id=?",
        Boolean.class,
        ids.toArray(UUID[]::new),
        job
      )
    )
      ? "ok"
      : null;
  }
}

@RestController
@RequestMapping("/api/org/{org}/{env}/telemetry")
@Transactional(noRollbackFor = AccessDenied.class)
class TelemetryApi {

  private final Workspace workspace;
  private final Telemetry telemetry;

  TelemetryApi(Workspace workspace, Telemetry telemetry) {
    this.workspace = workspace;
    this.telemetry = telemetry;
  }

  record Setup(
    @NotBlank @Pattern(regexp = "[a-z][a-z0-9_-]{0,62}") String service,
    @NotEmpty @Size(max = 6) Set<@NotNull Kind> kinds,
    @Size(max = 2048) @Pattern(regexp = "[!-~]*") String token
  ) {}

  @GetMapping
  Object read(@PathVariable UUID org, @PathVariable UUID env) {
    var s = workspace.open(org, env);
    workspace.check(s, s.operator(), "Ler observabilidade");
    var result = telemetry.dashboard(s);
    telemetry.db.update(
      "insert into events(org,env,actor,operation,target,result,trace) values(?,?,?,?,?,?,?)",
      org,
      env,
      s.user(),
      "Ler observabilidade",
      env.toString(),
      "OK",
      UUID.randomUUID().toString()
    );
    return result;
  }

  @PostMapping
  void connect(@PathVariable UUID org, @PathVariable UUID env, @Valid @RequestBody Setup input) {
    var s = workspace.open(org, env);
    workspace.check(s, s.owner(), "Conectar serviço");
    var approved = new ArrayList<Telemetry.Source>();
    boolean secret = input.token != null && !input.token.isBlank();
    for (var kind : input.kinds) {
      var matches = telemetry
        .sources(org, env)
        .stream()
        .filter(t -> t.service().equals(input.service) && t.kind() == kind)
        .toList();
      workspace.check(
        s,
        matches.size() == 1 && workspace.allowed(env, kind.permission),
        "Autorizar leitura · " + kind
      );
      var target = matches.getFirst();
      boolean local = target.origin().startsWith("http:");
      workspace.check(
        s,
        local ? !secret : secret && telemetry.vault != null && input.kinds.size() == 1,
        "Validar credencial"
      );
      approved.add(target);
    }
    for (var target : approved) {
      var id = telemetry.db.queryForObject(
        """
        insert into connections(org,env,service,kind,origin,secret,enabled_by) values(?,?,?,?,?,?,?) returning id
        """,
        UUID.class,
        org,
        env,
        input.service,
        target.kind().name(),
        target.origin(),
        secret ? telemetry.vault.protect(input.token) : null,
        s.user()
      );
      telemetry.db.update("insert into sampling(source,org) values(?,?)", id, org);
      workspace.audit(s, "Conectar " + target.kind(), input.service, "OK");
    }
  }

  @DeleteMapping("/{id}")
  void disconnect(@PathVariable UUID org, @PathVariable UUID env, @PathVariable UUID id) {
    var s = workspace.open(org, env);
    workspace.check(s, s.owner(), "Revogar conexão");
    var links = telemetry
      .links(env)
      .stream()
      .filter(l -> l.id().equals(id))
      .toList();
    workspace.check(s, !links.isEmpty(), "Validar conexão");
    var link = links.getFirst();
    telemetry.db.update("delete from connections where id=?", id);
    telemetry.db.update(
      "update inference_jobs set expires=now() where env=? and monitored=?",
      env,
      link.service()
    );
    workspace.audit(s, "Revogar " + link.kind(), link.service(), "OK");
  }
}
