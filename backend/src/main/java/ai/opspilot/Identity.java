package ai.opspilot;

import jakarta.servlet.http.*;
import jakarta.validation.Valid;
import jakarta.validation.constraints.*;
import java.time.Duration;
import java.util.*;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.data.redis.core.StringRedisTemplate;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.mail.*;
import org.springframework.mail.javamail.JavaMailSender;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.security.crypto.argon2.Argon2PasswordEncoder;
import org.springframework.security.web.context.HttpSessionSecurityContextRepository;
import org.springframework.security.web.csrf.CsrfToken;
import org.springframework.session.*;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping("/api")
class Identity {

  final Accounts users;
  final JdbcTemplate db;
  final StringRedisTemplate cache;
  final FindByIndexNameSessionRepository<? extends Session> sessions;
  final JavaMailSender mail;
  final Factor factor;
  final Argon2PasswordEncoder encoder = Argon2PasswordEncoder.defaultsForSpringSecurity_v5_8();
  private final String dummy = encoder.encode(UUID.randomUUID().toString());

  @Value("${app.origin}")
  String origin;

  Identity(
    Accounts users,
    JdbcTemplate db,
    StringRedisTemplate cache,
    FindByIndexNameSessionRepository<? extends Session> sessions,
    JavaMailSender mail,
    Factor factor
  ) {
    this.users = users;
    this.db = db;
    this.cache = cache;
    this.sessions = sessions;
    this.mail = mail;
    this.factor = factor;
  }

  void event(UUID account, String operation, String result) {
    db.update(
      "insert into account_events(account,operation,result,trace) values(?,?,?,?)",
      account,
      operation,
      result,
      org.slf4j.MDC.get("trace")
    );
  }

  @GetMapping("/account-events")
  Object history() {
    return db.queryForList(
      "select created,operation,result from account_events where account=? order by created desc limit 20",
      actor()
    );
  }

  UUID actor() {
    return UUID.fromString(SecurityContextHolder.getContext().getAuthentication().getName());
  }

  Account me() {
    return users.findById(actor()).orElseThrow();
  }

  void limit(String key) {
    String name = "rate:" + key;
    long count = cache.opsForValue().increment(name);
    if (count == 1) cache.expire(name, Duration.ofMinutes(5));
    if (count > 12) throw new Problem(429, "Tente novamente em alguns minutos.");
  }

  void issue(String email, String purpose, UUID org, String role, UUID scope) {
    var token = UUID.randomUUID().toString();
    db.update(
      "delete from challenges where email=? and purpose=? and org is not distinct from ? or expires<now()",
      email,
      purpose,
      org
    );
    db.update(
      "insert into challenges values(encode(sha256(?::bytea),'hex'),?,?,?,?,?,now()+interval '30 minutes')",
      token,
      email,
      purpose,
      org,
      role,
      scope
    );
    var msg = new SimpleMailMessage();
    msg.setFrom("pilo@opspilot.local");
    msg.setTo(email);
    msg.setSubject(
      "OpsPilot · " +
        switch (purpose) {
          case "reset" -> "Redefinir senha";
          case "invite" -> "Convite para organização";
          default -> "Confirmar e-mail";
        }
    );
    msg.setText(
      "Abra o link em até 30 minutos. Se não reconhece este pedido, ignore a mensagem.\n" +
        origin +
        "/conta#" +
        purpose +
        "=" +
        token
    );
    mail.send(msg);
  }

  Map<String, Object> consume(String token, String purpose) {
    return db.queryForMap(
      "delete from challenges where token=encode(sha256(?::bytea),'hex') and purpose=? and expires>now() returning *",
      token,
      purpose
    );
  }

  record Signup(
    @NotBlank @Size(max = 70) String name,
    @NotBlank @Email @Size(max = 200) String email,
    @NotNull @Size(min = 12, max = 128) String password
  ) {}

  record Login(
    @NotBlank @Email @Size(max = 200) String email,
    @NotBlank @Size(max = 128) String password,
    String code
  ) {}

  record Reset(@NotBlank String token, @NotNull @Size(min = 12, max = 128) String password) {}

  record Address(@Email @NotBlank @Size(max = 200) String email) {}

  record Token(@NotBlank String token) {}

  @PostMapping("/auth/signup")
  @Transactional
  void signup(@Valid @RequestBody Signup x) {
    var email = x.email.toLowerCase(Locale.ROOT);
    limit("signup:" + email);
    int n = db.update(
      "insert into accounts(email,name,password) values(?,?,?) on conflict do nothing",
      email,
      x.name.strip(),
      encoder.encode(x.password)
    );
    if (n == 1 || !users.findByEmail(email).verified) issue(email, "verify", null, null, null);
  }

  @PostMapping("/auth/verify")
  @Transactional
  void verify(@Valid @RequestBody Token x) {
    db.update("update accounts set verified=true where email=?", consume(x.token, "verify").get("email"));
  }

  @PostMapping("/auth/forgot")
  @Transactional
  void forgot(@Valid @RequestBody Address x) {
    String email = x.email.toLowerCase(Locale.ROOT);
    limit("forgot:" + email);
    if (users.findByEmail(email) != null) issue(email, "reset", null, null, null);
  }

  void revoke(UUID id, String keep) {
    sessions
      .findByPrincipalName(id.toString())
      .keySet()
      .stream()
      .filter(s -> !s.equals(keep))
      .forEach(sessions::deleteById);
  }

  @PostMapping("/auth/reset")
  @Transactional
  void reset(@Valid @RequestBody Reset x, HttpServletRequest request) {
    var email = (String) consume(x.token, "reset").get("email");
    db.update("update accounts set password=? where email=?", encoder.encode(x.password), email);
    var id = users.findByEmail(email).id;
    revoke(id, null);
    event(id, "Redefinir senha", "OK");
    if (request.getSession(false) != null) request.getSession().invalidate();
  }

  @GetMapping("/session")
  Map<String, Object> session(CsrfToken token, HttpServletRequest req) {
    Map<String, Object> data = new HashMap<>();
    data.put("csrf", token.getToken());
    if (req.getUserPrincipal() != null) {
      var a = me();
      data.put(
        "user",
        Map.of(
          "id",
          a.id,
          "name",
          a.name,
          "email",
          a.email,
          "mfa",
          a.mfa != null,
          "preferences",
          a.preferences
        )
      );
      data.put(
        "organizations",
        db.queryForList(
          "select o.id,o.name,m.role,m.scope from organizations o join members m on m.org=o.id where m.account=? order by o.name",
          a.id
        )
      );
    }
    return data;
  }

  @PostMapping("/auth/login")
  void login(@Valid @RequestBody Login x, HttpServletRequest req, HttpServletResponse res) {
    String email = x.email.toLowerCase(Locale.ROOT);
    limit("access:" + email);
    var a = users.findByEmail(email);
    if (!encoder.matches(x.password, a == null ? dummy : a.password) || a == null || !a.verified) {
      event(a == null ? null : a.id, "Login", "Negado");
      throw new Problem(401, "Confira o e-mail, a senha e a confirmação de cadastro.");
    }
    if (a.mfa != null) checkCode(a, x.code);
    if (req.getSession(false) != null) req.getSession().invalidate();
    var ctx = SecurityContextHolder.createEmptyContext();
    ctx.setAuthentication(
      UsernamePasswordAuthenticationToken.authenticated(a.id.toString(), null, List.of())
    );
    SecurityContextHolder.setContext(ctx);
    new HttpSessionSecurityContextRepository().saveContext(ctx, req, res);
    req
      .getSession()
      .setAttribute(FindByIndexNameSessionRepository.PRINCIPAL_NAME_INDEX_NAME, a.id.toString());
    cache.delete("rate:access:" + email);
    event(a.id, "Login", "OK");
  }

  void checkCode(Account a, String code) {
    if (
      !factor.valid(factor.reveal(a.mfa), code) ||
      !Boolean.TRUE.equals(
        cache.opsForValue().setIfAbsent("totp:" + a.id + ":" + code, "used", Duration.ofSeconds(100))
      )
    ) {
      event(a.id, "Código MFA", "Negado");
      throw new Problem(401, "Informe um novo código válido do autenticador.");
    }
  }

  @PostMapping("/logout")
  void logout(HttpSession s) {
    event(actor(), "Sair", "OK");
    s.invalidate();
    SecurityContextHolder.clearContext();
  }

  @GetMapping("/sessions")
  Object sessions(HttpSession current) {
    return sessions
      .findByPrincipalName(actor().toString())
      .values()
      .stream()
      .map(s ->
        Map.of("current", s.getId().equals(current.getId()), "time", s.getLastAccessedTime().toString())
      )
      .toList();
  }

  @PostMapping("/revoke")
  void others(HttpSession current) {
    revoke(actor(), current.getId());
    event(actor(), "Revogar outras sessões", "OK");
  }

  record Profile(@NotBlank @Size(max = 70) String name, @NotNull @Size(max = 512) String preferences) {}

  @PostMapping("/profile")
  void profile(@Valid @RequestBody Profile p) {
    db.update("update accounts set name=?,preferences=? where id=?", p.name.strip(), p.preferences, actor());
  }

  @PostMapping("/mfa/setup")
  Map<String, String> setup(HttpSession s) {
    Problem.require(me().mfa == null);
    String secret = factor.create();
    cache.opsForValue().set("setup:" + s.getId(), factor.protect(secret), Duration.ofMinutes(5));
    return Map.of("secret", secret);
  }

  record SecurityChange(@NotBlank @Size(max = 128) String password, String code) {}

  @PostMapping("/mfa")
  void change(@Valid @RequestBody SecurityChange x, HttpSession s) {
    var a = me();
    limit("security:" + a.id);
    Problem.require(encoder.matches(x.password, a.password));
    String value = null;
    if (a.mfa != null) checkCode(a, x.code);
    else {
      value = cache.opsForValue().get("setup:" + s.getId());
      Problem.require(value != null && factor.valid(factor.reveal(value), x.code));
    }
    db.update("update accounts set mfa=? where id=?", value, a.id);
    cache.delete("setup:" + s.getId());
    event(a.id, value == null ? "Desativar MFA" : "Ativar MFA", "OK");
    others(s);
  }

  @PostMapping("/accept")
  @Transactional
  void accept(@Valid @RequestBody Token x) {
    var m = consume(x.token, "invite");
    Problem.require(me().email.equals(m.get("email")));
    db.update(
      "insert into members(org,account,role,scope) values(?,?,?,?)",
      m.get("org"),
      actor(),
      m.get("role"),
      m.get("scope")
    );
    event(actor(), "Aceitar convite", "OK");
  }
}
