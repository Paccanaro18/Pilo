package ai.opspilot;

import jakarta.persistence.*;
import java.util.UUID;
import org.springframework.data.jpa.repository.JpaRepository;

@Entity
@Table(name = "accounts")
class Account {

  @Id
  UUID id;

  String email, name, password, preferences, mfa;
  boolean verified;
}

interface Accounts extends JpaRepository<Account, UUID> {
  Account findByEmail(String email);
}
