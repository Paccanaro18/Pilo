package ai.opspilot;

import com.fasterxml.jackson.databind.*;
import java.net.*;
import java.net.http.*;
import java.nio.charset.StandardCharsets;
import java.time.*;
import java.util.*;
import java.util.concurrent.*;
import org.springframework.stereotype.Component;

@Component
class ReaderClient {

  enum Kind {
    PROMETHEUS("METRICS"),
    LOKI("LOGS"),
    JAEGER("TRACES"),
    GRAFANA("DASHBOARDS"),
    OTEL("OTEL"),
    DOCKER("CONTAINERS");

    final String permission;

    Kind(String permission) {
      this.permission = permission;
    }

    String path(String service) {
      String metrics = switch (this) {
        case DOCKER -> "cpu|memory";
        case OTEL -> "span_ms";
        default -> "cpu|memory|latency|errors";
      };
      return switch (this) {
        case GRAFANA -> "/api/search?type=dash-db&limit=50&tag=" + service;
        case JAEGER -> "/api/traces?service=" + service + "&limit=20&lookback=30m";
        case LOKI -> "/loki/api/v1/query_range?since=30m&limit=500&query=" +
          encode("{service=\"" + service + "\"}");
        default -> "/api/v1/query?query=" +
          encode("{__name__=~\"pilo_(" + metrics + ")\",service=\"" + service + "\"}");
      };
    }

    static String encode(String input) {
      return URLEncoder.encode(input, StandardCharsets.UTF_8);
    }
  }

  final ObjectMapper mapper;
  final HttpClient client = HttpClient.newBuilder()
    .followRedirects(HttpClient.Redirect.NEVER)
    .connectTimeout(Duration.ofSeconds(2))
    .build();

  ReaderClient(ObjectMapper mapper) {
    this.mapper = mapper;
  }

  record Sample(String state, Map<String, Double> values) {}

  Sample read(String origin, String token, Kind kind, String service) {
    try {
      var request = HttpRequest.newBuilder(URI.create(origin + kind.path(service)))
        .timeout(Duration.ofSeconds(4))
        .GET();
      if (token != null) request.header("Authorization", "Bearer " + token);
      var response = client.send(request.build(), HttpResponse.BodyHandlers.ofInputStream());
      try (var body = response.body()) {
        if (response.statusCode() != 200) return new Sample("offline", Map.of());
        var read = CompletableFuture.supplyAsync(() -> {
          try {
            return body.readNBytes(1048577);
          } catch (java.io.IOException failure) {
            throw new CompletionException(failure);
          }
        }, Thread::startVirtualThread);
        var bytes = read.get(4, TimeUnit.SECONDS);
        if (bytes.length > 1048576) return new Sample("offline", Map.of());
        return parse(kind, service, mapper.readTree(bytes));
      }
    } catch (InterruptedException e) {
      Thread.currentThread().interrupt();
    } catch (Exception ignored) {
      /* Nunca registrar corpo, cabeçalhos ou URI do provedor. */
    }
    return new Sample("offline", Map.of());
  }

  Sample parse(Kind kind, String service, JsonNode root) {
    Map<String, Double> out = new TreeMap<>();
    switch (kind) {
      case GRAFANA -> {
        if (!root.isArray()) throw new IllegalArgumentException();
        out.put("dashboards", (double) root.size());
      }
      case LOKI -> {
        if (!root.at("/data/result").isArray()) throw new IllegalArgumentException();
        int count = 0,
          errors = 0;
        for (var stream : root.at("/data/result")) {
          if (!service.equals(stream.at("/stream/service").asText())) continue;
          for (var entry : stream.path("values")) {
            count++;
            if (
              entry
                .path(1)
                .asText()
                .toUpperCase(Locale.ROOT)
                .matches("(?s).*\\b(ERROR|FATAL|PANIC)\\b.*")
            ) errors++;
          }
        }
        out.put("logs", (double) count);
        out.put("logErrors", (double) errors);
      }
      case JAEGER -> {
        if (!root.path("data").isArray()) throw new IllegalArgumentException();
        double max = 0;
        int count = 0;
        for (var trace : root.path("data")) {
          for (var span : trace.path("spans")) {
            var process = trace.path("processes").path(span.path("processID").asText());
            if (!service.equals(process.path("serviceName").asText())) continue;
            max = Math.max(max, span.path("duration").asLong() / 1000d);
            count++;
          }
        }
        out.put("spans", (double) count);
        if (count > 0) out.put("maxMs", max);
      }
      default -> {
        if (!root.at("/data/result").isArray()) throw new IllegalArgumentException();
        for (var row : root.at("/data/result")) {
          if (!service.equals(row.at("/metric/service").asText())) continue;
          String metric = row.at("/metric/__name__").asText();
          if (!metric.startsWith("pilo_")) continue;
          String key = metric.substring(5);
          boolean valid = switch (kind) {
            case OTEL -> key.equals("span_ms");
            case DOCKER -> Set.of("cpu", "memory").contains(key);
            default -> Set.of("cpu", "memory", "errors", "latency").contains(key);
          };
          if (!valid) continue;
          double value = Double.parseDouble(row.at("/value/1").asText());
          if (Double.isFinite(value) && value >= 0 && value < 1e12) out.merge(key, value, Math::max);
        }
      }
    }
    boolean alert =
      out.getOrDefault("cpu", 0d) >= 85 ||
      out.getOrDefault("errors", 0d) >= 5 ||
      out.getOrDefault("latency", 0d) >= 500 ||
      out.getOrDefault("logErrors", 0d) > 0;
    return new Sample(out.isEmpty() ? "empty" : alert ? "alert" : "ok", out);
  }
}
