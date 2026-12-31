package ai.opspilot;

import static org.junit.jupiter.api.Assertions.*;

import java.sql.DriverManager;
import org.flywaydb.core.Flyway;
import org.junit.jupiter.api.Test;
import org.testcontainers.containers.PostgreSQLContainer;
import org.testcontainers.junit.jupiter.Container;
import org.testcontainers.junit.jupiter.Testcontainers;

@Testcontainers
class IsolationTest {

  @Container
  static final PostgreSQLContainer<?> postgres = new PostgreSQLContainer<>(
    org.testcontainers.utility.DockerImageName.parse("pgvector/pgvector:pg17").asCompatibleSubstituteFor(
      "postgres"
    )
  );

  @Test
  void tenantScopeExpiresAtEndOfTransaction() throws Exception {
    Flyway.configure()
      .dataSource(postgres.getJdbcUrl(), postgres.getUsername(), postgres.getPassword())
      .load()
      .migrate();
    try (
      var connection = DriverManager.getConnection(
        postgres.getJdbcUrl(),
        postgres.getUsername(),
        postgres.getPassword()
      );
      var sql = connection.createStatement()
    ) {
      sql.execute("insert into organizations(name) values ('A'),('B')");
      try (
        var ranked = connection.prepareStatement(
          "select (?::vector <=> ?::vector) < (?::vector <=> ?::vector)"
        )
      ) {
        ranked.setString(1, Assistant.vector("latência"));
        ranked.setString(2, Assistant.vector("Latência na API"));
        ranked.setString(3, Assistant.vector("latência"));
        ranked.setString(4, Assistant.vector("deploy"));
        try (var rows = ranked.executeQuery()) {
          assertTrue(rows.next() && rows.getBoolean(1));
        }
      }
      connection.setAutoCommit(false);
      sql.execute("select set_config('pilo.org',id::text,true) from organizations where name='A'");
      sql.execute("set local role pilo_scoped");
      try (var rows = sql.executeQuery("select name from organizations")) {
        assertTrue(rows.next());
        assertEquals("A", rows.getString(1));
        assertFalse(rows.next());
      }
      connection.commit();
      sql.execute("set local role pilo_scoped");
      try (var rows = sql.executeQuery("select name from organizations")) {
        assertFalse(rows.next());
      }
    }
  }

  @Test
  void mfaEncryptionRoundTrip() {
    Factor factor = new Factor("00".repeat(32));
    String secret = factor.create();
    String stored = factor.protect(secret);
    assertNotEquals(secret, stored);
    assertEquals(secret, factor.reveal(stored));
    assertFalse(factor.valid(secret, "invalido"));
  }
}
