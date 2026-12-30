package ai.opspilot;

import jakarta.servlet.*;
import jakarta.servlet.http.*;
import java.io.IOException;
import java.util.*;
import org.slf4j.*;
import org.springframework.boot.*;
import org.springframework.boot.autoconfigure.SpringBootApplication;
import org.springframework.boot.autoconfigure.security.servlet.UserDetailsServiceAutoConfiguration;
import org.springframework.context.annotation.Bean;
import org.springframework.http.*;
import org.springframework.scheduling.annotation.EnableScheduling;
import org.springframework.security.config.annotation.web.builders.HttpSecurity;
import org.springframework.security.web.SecurityFilterChain;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.filter.OncePerRequestFilter;

@SpringBootApplication(exclude = UserDetailsServiceAutoConfiguration.class)
@EnableScheduling
public class Application {

  public static void main(String[] args) {
    SpringApplication.run(Application.class, args);
  }

  @Bean
  SecurityFilterChain security(HttpSecurity http) throws Exception {
    return http
      .authorizeHttpRequests(a ->
        a
          .requestMatchers("/api/session", "/api/auth/**", "/actuator/health", "/error")
          .permitAll()
          .anyRequest()
          .authenticated()
      )
      .requestCache(c -> c.disable())
      .exceptionHandling(c -> c.authenticationEntryPoint((r, s, e) -> s.sendError(401)))
      .build();
  }

  @Bean
  OncePerRequestFilter trace() {
    return new OncePerRequestFilter() {
      protected void doFilterInternal(HttpServletRequest req, HttpServletResponse res, FilterChain chain)
        throws IOException, ServletException
      {
        String id = UUID.randomUUID().toString();
        res.setHeader("X-Request-Id", id);
        try (var ignored = MDC.putCloseable("trace", id)) {
          try {
            chain.doFilter(req, res);
          } finally {
            LoggerFactory.getLogger(Application.class).info(
              "{} {} {}",
              req.getMethod(),
              req.getRequestURI(),
              res.getStatus()
            );
          }
        }
      }
    };
  }
}

class Problem extends RuntimeException {

  final int status;

  Problem(int status, String text) {
    super(text);
    this.status = status;
  }

  static void require(boolean ok) {
    if (!ok) throw new Problem(403, "Acesso negado para esta operação.");
  }
}

@RestControllerAdvice
class Errors {

  @ExceptionHandler(Problem.class)
  ResponseEntity<?> problem(Problem e) {
    return ResponseEntity.status(e.status).body(Map.of("message", e.getMessage()));
  }

  @ExceptionHandler({
    org.springframework.web.bind.MethodArgumentNotValidException.class,
    org.springframework.http.converter.HttpMessageNotReadableException.class,
    IllegalArgumentException.class,
    org.springframework.dao.DataIntegrityViolationException.class,
    org.springframework.dao.EmptyResultDataAccessException.class,
  })
  ResponseEntity<?> invalid() {
    return ResponseEntity.badRequest().body(Map.of("message", "Confira os dados e o recurso selecionado."));
  }
}
