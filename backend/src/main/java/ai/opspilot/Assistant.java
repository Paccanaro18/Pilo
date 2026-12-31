package ai.opspilot;

import com.fasterxml.jackson.databind.ObjectMapper;
import java.io.*;
import java.net.*;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.util.*;
import org.springframework.amqp.core.Queue;
import org.springframework.amqp.rabbit.annotation.RabbitListener;
import org.springframework.amqp.rabbit.core.RabbitTemplate;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.context.annotation.Bean;
import org.springframework.data.redis.core.StringRedisTemplate;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;
import org.springframework.transaction.support.TransactionTemplate;

@Component
class Assistant {

  @Value("${AI_PROVIDER:ollama}")
  String provider;

  final JdbcTemplate db;
  final TransactionTemplate tx;
  final Workspace workspace;
  final RabbitTemplate rabbit;
  final StringRedisTemplate cache;
  final ObjectMapper json;

  Assistant(
    JdbcTemplate db,
    TransactionTemplate tx,
    Workspace workspace,
    RabbitTemplate rabbit,
    StringRedisTemplate cache,
    ObjectMapper json
  ) {
    this.db = db;
    this.tx = tx;
    this.workspace = workspace;
    this.rabbit = rabbit;
    this.cache = cache;
    this.json = json;
  }

  // Frequências por termo com dimensão fixa. Nenhuma chamada externa para indexar o histórico.
  static String vector(String text) {
    int[] values = new int[256];
    for (String word : text.toLowerCase(Locale.ROOT).split("[^\\p{L}\\p{N}]+")) {
      if (word.length() > 2) values[Math.floorMod(word.hashCode(), values.length)]++;
    }
    return Arrays.toString(values);
  }

  @Bean
  Queue inquiries() {
    return new Queue("pilo.inquiries");
  }

  @Scheduled(fixedDelay = 700)
  public void dispatch() {
    for (var id : db.queryForList(
      "select id from inference_jobs where expires<=now() limit 20",
      UUID.class
    )) {
      save(id, "A consulta expirou. Tente novamente.", "error");
    }
    for (var id : db.queryForList(
      """
      update inference_jobs set next_send=now()+interval '10 seconds'
      where id in (select id from inference_jobs where not started and next_send<=now()
      order by next_send limit 20) returning id
      """,
      UUID.class
    )) {
      rabbit.convertAndSend("pilo.inquiries", id.toString());
    }
  }

  record Job(UUID org, UUID env, UUID user, String provider) {}

  record Payload(String provider, String question, List<Map<String, Object>> history) {}

  Job scope(UUID id) {
    var rows = db.query(
      "select * from inference_jobs where id=?",
      (r, i) ->
        new Job(
          r.getObject("org", UUID.class),
          r.getObject("env", UUID.class),
          r.getObject("account", UUID.class),
          r.getString("provider")
        ),
      id
    );
    if (rows.isEmpty()) return null;
    var job = rows.getFirst();
    db.execute("set local role pilo_scoped");
    db.queryForObject("select set_config('pilo.org',?,true)", String.class, job.org.toString());
    db.queryForList("select id from organizations for update");
    return db.queryForList("select id from inference_jobs where id=? for update", id).isEmpty()
      ? null
      : job;
  }

  boolean authorized(UUID id, Job j) {
    return (
      j.provider.equals(provider) &&
      workspace.allowed(j.env, "AI_CHAT") &&
      workspace.count(
        """
        select count(*) from messages m join conversations c on m.conversation=c.id
        join members u on u.org=c.org and u.account=c.author
        join inference_jobs i on i.id=m.id
        where m.id=? and c.env=? and c.author=? and m.author=c.author
        and (u.scope is null or u.scope=c.env) and i.expires>now()
        """,
        id,
        j.env,
        j.user
      ) == 1
    );
  }

  void log(UUID id, Job j, String result) {
    db.update(
      """
      insert into events(org,env,actor,operation,target,result,trace)
      values(?,?,?,?,?,?,?)
      """,
      j.org,
      j.env,
      j.user,
      "Consultar IA · " + j.provider,
      id.toString(),
      result,
      id.toString()
    );
  }

  Payload claim(UUID id) {
    var j = scope(id);
    if (
      j == null ||
      db.update("update inference_jobs set started=true where id=? and not started", id) == 0
    ) return null;
    if (!authorized(id, j)) {
      write(id, j, "Consulta cancelada por alteração de acesso ou expiração.", "error");
      return null;
    }
    var limit =
      "inference:" + j.org + ":" + j.env + ":" + j.user + ":" + System.currentTimeMillis() / 60000;
    var total = cache.opsForValue().increment(limit);
    cache.expire(limit, Duration.ofMinutes(2));
    if (total == null || total > 10) {
      write(id, j, "Limite de consultas atingido. Aguarde um minuto.", "error");
      return null;
    }
    var rows = db.queryForList(
      """
      with context as (
        select m.*,row_number() over(order by m.created desc) as n
        from messages m join messages reply on reply.conversation=m.conversation
        where reply.id=? and m.author=? and m.provider=reply.provider and m.created<reply.created and m.kind in ('question','answer')
      ), ranked as (
        select *,embedding <=> (select embedding from context where n=1) as distance from context
      )
      select case when kind='question' then 'user' else 'assistant' end as role,
        case when n=1 then body else left(body,1200) end as content from ranked
      where n<=9 or n in (select n from ranked where n>9 and distance<0.85 order by distance limit 2)
      order by n desc
      """,
      id,
      j.user
    );
    log(id, j, "Iniciada");
    write(id, j, "Pensando…", "running");
    return new Payload(j.provider, (String) rows.removeLast().get("content"), rows);
  }

  void write(UUID id, Job j, String text, String kind) {
    db.update("update messages set body=?,kind=? where id=?", text, kind, id);
    if (!kind.equals("running")) {
      db.update("delete from inference_jobs where id=?", id);
      log(id, j, kind.equals("answer") ? "OK" : text);
    }
    db.update("insert into outbox(org) values(?)", j.org);
  }

  boolean save(UUID id, String text, String kind) {
    return Boolean.TRUE.equals(
      tx.execute(status -> {
        var j = scope(id);
        if (j == null) return false;
        if (!kind.equals("error") && !authorized(id, j)) {
          write(id, j, "Consulta cancelada por alteração de acesso ou expiração.", "error");
          return false;
        }
        write(id, j, text, kind);
        return true;
      })
    );
  }

  @RabbitListener(queues = "pilo.inquiries")
  public void respond(String key) {
    UUID id = UUID.fromString(key);
    var payload = tx.execute(status -> claim(id));
    if (payload == null) return;
    try {
      stream(id, payload);
    } catch (IOException | RuntimeException failure) {
      save(id, "IA indisponível. Verifique a configuração do provedor e tente novamente.", "error");
    }
  }

  void stream(UUID id, Payload payload) throws IOException {
    var connection = (HttpURLConnection) URI.create("http://agent:8000/chat").toURL().openConnection();
    connection.setInstanceFollowRedirects(false);
    connection.setConnectTimeout(4000);
    connection.setReadTimeout(95000);
    connection.setDoOutput(true);
    connection.setRequestProperty("Content-Type", "application/json");
    try {
      try (var output = connection.getOutputStream()) {
        json.writeValue(output, payload);
      }
      try (
        var reader = new BufferedReader(
          new InputStreamReader(connection.getInputStream(), StandardCharsets.UTF_8)
        )
      ) {
        String answer = "";
        long next = 0;
        for (String line; (line = reader.readLine()) != null; ) {
          var event = json.readTree(line);
          if (event.path("done").asBoolean() && !answer.isBlank()) {
            save(id, answer, "answer");
            return;
          }
          answer = event.path("text").asText("");
          if (answer.isEmpty() || answer.length() > 8000) throw new IOException();
          if (System.currentTimeMillis() >= next) {
            if (!save(id, answer, "running")) return;
            next = System.currentTimeMillis() + 900;
          }
        }
        throw new EOFException();
      }
    } finally {
      connection.disconnect();
    }
  }
}
