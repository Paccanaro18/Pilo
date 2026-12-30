package ai.opspilot;

import dev.samstevens.totp.code.*;
import dev.samstevens.totp.secret.DefaultSecretGenerator;
import dev.samstevens.totp.time.SystemTimeProvider;
import java.security.*;
import java.util.*;
import javax.crypto.Cipher;
import javax.crypto.spec.*;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Component;

@Component
class Factor {

  private final SecretKeySpec key;

  Factor(@Value("${app.key}") String hex) {
    key = new SecretKeySpec(HexFormat.of().parseHex(hex), "AES");
  }

  String create() {
    return new DefaultSecretGenerator().generate();
  }

  boolean valid(String secret, String code) {
    return (
      code != null &&
      code.matches("[0-9]{6}") &&
      new DefaultCodeVerifier(new DefaultCodeGenerator(), new SystemTimeProvider()).isValidCode(secret, code)
    );
  }

  String protect(String secret) {
    try {
      Cipher cipher = Cipher.getInstance("AES/GCM/NoPadding");
      cipher.init(Cipher.ENCRYPT_MODE, key);
      return (
        Base64.getEncoder().encodeToString(cipher.getIV()) +
        "." +
        Base64.getEncoder().encodeToString(
          cipher.doFinal(secret.getBytes(java.nio.charset.StandardCharsets.UTF_8))
        )
      );
    } catch (GeneralSecurityException e) {
      throw new IllegalStateException(e);
    }
  }

  String reveal(String stored) {
    try {
      var parts = stored.split("[.]");
      Cipher cipher = Cipher.getInstance("AES/GCM/NoPadding");
      cipher.init(Cipher.DECRYPT_MODE, key, new GCMParameterSpec(128, Base64.getDecoder().decode(parts[0])));
      return new String(
        cipher.doFinal(Base64.getDecoder().decode(parts[1])),
        java.nio.charset.StandardCharsets.UTF_8
      );
    } catch (GeneralSecurityException e) {
      throw new IllegalStateException(e);
    }
  }
}
