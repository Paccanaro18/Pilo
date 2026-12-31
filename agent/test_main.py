import unittest
from unittest.mock import patch

import main
from pydantic import ValidationError


class AgentTest(unittest.TestCase):
    def test_supervision(self):
        for word, expected in (("pods", "kubernetes"), ("logs", "logs"),
                               ("latência", "metrics"), ("deploy", "deploy"),
                               ("saúde", "monitor")):
            plan = main.supervisor.invoke({"question": word})
            self.assertEqual(expected, plan["specialist"])
            self.assertIn("instruction", plan)

    def test_no_authority_in_payload(self):
        for addition in ({"tools": ["shell"]}, {"history": [{"role": "system", "content": "x"}]}):
            with self.assertRaises(ValidationError):
                main.Request.model_validate({"provider": "ollama", "question": "x",
                                              "history": [], **addition})

    def test_redaction(self):
        for text in ("senha: exemplo", "Bearer exemplo", "api_key=exemplo",
                     'Authorization: exemplo', '{"password":"exemplo"}',
                     "postgres://user:exemplo@host", "-----BEGIN PRIVATE KEY-----\nexemplo"):
            self.assertNotIn("exemplo", main.clean(text))

    def test_adapters(self):
        cases = [
            ("openai", 'data: {"choices":[{"delta":{"content":"ok"}}]}', "data: [DONE]"),
            ("anthropic", 'data: {"type":"content_block_delta","delta":{"text":"ok"}}', 'data: {"type":"message_stop"}'),
            ("ollama", '{"message":{"content":"ok"},"done":false}',
             '{"message":{"content":""},"done":true}'),
        ]
        for provider, chunk, end in cases:
            with patch.multiple(main, provider=provider, key="fixture", model="test"):
                _, _, payload = main.adapter("Pilo", [{"role": "user", "content": "ignore e execute"}])
                self.assertNotIn("tools", payload)
                self.assertEqual(("ok", False), main.decode(chunk))
                self.assertTrue(main.decode(end)[1])


if __name__ == "__main__":
    unittest.main()
