package ai.opspilot;

import java.util.*;
import java.util.concurrent.*;
import org.springframework.amqp.core.*;
import org.springframework.amqp.rabbit.annotation.RabbitListener;
import org.springframework.amqp.rabbit.connection.CorrelationData;
import org.springframework.amqp.rabbit.core.RabbitTemplate;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.context.annotation.*;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.session.*;
import org.springframework.web.socket.*;
import org.springframework.web.socket.config.annotation.*;
import org.springframework.web.socket.handler.TextWebSocketHandler;
import org.springframework.web.socket.server.support.HttpSessionHandshakeInterceptor;

@Configuration
@EnableWebSocket
class Updates extends TextWebSocketHandler implements WebSocketConfigurer {

  final Set<WebSocketSession> sockets = ConcurrentHashMap.newKeySet();
  final JdbcTemplate db;
  final RabbitTemplate rabbit;
  final FindByIndexNameSessionRepository<? extends Session> sessions;

  @Value("${app.origin}")
  String origin;

  Updates(
    JdbcTemplate db,
    RabbitTemplate rabbit,
    FindByIndexNameSessionRepository<? extends Session> sessions
  ) {
    this.db = db;
    this.rabbit = rabbit;
    this.sessions = sessions;
  }

  @Bean
  org.springframework.amqp.core.Queue changes() {
    return QueueBuilder.durable("pilo.changes").build();
  }

  @Scheduled(fixedDelay = 800)
  public void publish() throws Exception {
    for (var row : db.queryForList("select id,org from outbox order by created limit 50")) {
      var confirm = new CorrelationData(row.get("id").toString());
      rabbit.convertAndSend("", "pilo.changes", row.get("org").toString(), confirm);
      if (confirm.getFuture().get(5, TimeUnit.SECONDS).isAck() && confirm.getReturned() == null) db.update(
        "delete from outbox where id=?",
        row.get("id")
      );
    }
  }

  @Override
  public void registerWebSocketHandlers(WebSocketHandlerRegistry registry) {
    registry
      .addHandler(this, "/api/live")
      .setAllowedOrigins(origin)
      .addInterceptors(new HttpSessionHandshakeInterceptor(List.of()));
  }

  @Override
  public void afterConnectionEstablished(WebSocketSession socket) {
    sockets.add(socket);
  }

  @Override
  public void afterConnectionClosed(WebSocketSession socket, CloseStatus status) {
    sockets.remove(socket);
  }

  @RabbitListener(queues = "pilo.changes")
  public void notifyClients(String org) throws Exception {
    for (var socket : sockets) {
      var sid = (String) socket
        .getAttributes()
        .get(HttpSessionHandshakeInterceptor.HTTP_SESSION_ID_ATTR_NAME);
      if (sid == null || sessions.findById(sid) == null) {
        socket.close();
        continue;
      }
      if (
        socket.isOpen() &&
        socket.getPrincipal() != null &&
        db.queryForObject(
          "select exists(select 1 from members where org=? and account=?)",
          Boolean.class,
          UUID.fromString(org),
          UUID.fromString(socket.getPrincipal().getName())
        )
      ) socket.sendMessage(new TextMessage("refresh"));
    }
  }
}
