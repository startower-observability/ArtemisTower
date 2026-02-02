/**
 * Gateway Secret Redaction Tests
 *
 * Tests for secret redaction integration in the gateway pipeline.
 */

import { describe, expect, it } from "bun:test";
import { randomUUID } from "node:crypto";
import { createGateway } from "../gateway.js";

describe("Gateway Secret Redaction", () => {
  const createMockRequest = (content: string) => ({
    id: randomUUID(),
    timestamp: Date.now(),
    channel: "web" as const,
    userId: "test-user",
    sessionId: randomUUID(),
    content,
  });

  describe("redactSecrets integration", () => {
    it("should redact API keys (sk-*, ghp_*)", async () => {
      const gateway = createGateway({
        enableSecretRedaction: true,
        enableContentScan: false, // Disable to avoid blocking
        enablePIIStrip: false,
      });

      const content =
        "My OpenAI key is sk-abcdefghijklmnopqrstuvwxyz0123456789 and my GitHub key is ghp_abcdefghijklmnopqrstuvwxyz0123456789";
      const result = await gateway.process(createMockRequest(content));

      expect(result.status).toBe("allowed");
      expect(result.secretsRedacted).toBe(true);
      expect(result.sanitizedContent).not.toContain("sk-abcdefgh");
      expect(result.sanitizedContent).not.toContain("ghp_abcdefgh");
      expect(result.sanitizedContent).toContain("[REDACTED]");
    });

    it("should redact generic key=value secrets", async () => {
      const gateway = createGateway({
        enableSecretRedaction: true,
        enableContentScan: false,
        enablePIIStrip: false,
      });

      const content = "api_key=supersecret12345";
      const result = await gateway.process(createMockRequest(content));

      expect(result.secretsRedacted).toBe(true);
      expect(result.sanitizedContent).toContain("[REDACTED]");
    });

    it("should preserve {{vault:...}} tokens", async () => {
      const gateway = createGateway({
        enableSecretRedaction: true,
        enableContentScan: false,
        enablePIIStrip: false,
      });

      const content = "Use token {{vault:api-key}} for authentication";
      const result = await gateway.process(createMockRequest(content));

      expect(result.status).toBe("allowed");
      // vault tokens should NOT trigger secretsRedacted because they are preserved
      // unless there are OTHER secrets in the same content
      expect(result.secretsRedacted).toBe(false);
      expect(result.sanitizedContent).toBeUndefined(); // No change, so no sanitizedContent
    });

    it("should preserve {{vault:namespace/key}} tokens", async () => {
      const gateway = createGateway({
        enableSecretRedaction: true,
        enableContentScan: false,
        enablePIIStrip: false,
      });

      const content = "Use token {{vault:prod/db_password}} for authentication";
      const result = await gateway.process(createMockRequest(content));

      expect(result.status).toBe("allowed");
      expect(result.secretsRedacted).toBe(false);
    });

    it("should redact secrets while preserving vault tokens in the same content", async () => {
      const gateway = createGateway({
        enableSecretRedaction: true,
        enableContentScan: false,
        enablePIIStrip: false,
      });

      const content =
        "My key is sk-abcdefghijklmnopqrstuvwxyz and I use {{vault:backup-key}} as fallback";
      const result = await gateway.process(createMockRequest(content));

      expect(result.status).toBe("allowed");
      expect(result.secretsRedacted).toBe(true);
      expect(result.sanitizedContent).toContain("[REDACTED]");
      expect(result.sanitizedContent).toContain("{{vault:backup-key}}");
    });

    it("should skip redaction when disabled", async () => {
      const gateway = createGateway({
        enableSecretRedaction: false,
        enableContentScan: false,
        enablePIIStrip: false,
      });

      const content = "My API key is sk-abcdefghijklmnopqrstuvwxyz";
      const result = await gateway.process(createMockRequest(content));

      expect(result.status).toBe("allowed");
      expect(result.secretsRedacted).toBe(false);
      expect(result.sanitizedContent).toBeUndefined();
    });

    it("should set secretsRedacted flag in response", async () => {
      const gateway = createGateway({
        enableSecretRedaction: true,
        enableContentScan: false,
        enablePIIStrip: false,
      });

      const content = "password=supersecret12345";
      const result = await gateway.process(createMockRequest(content));

      expect(result.secretsRedacted).toBe(true);
    });

    it("should integrate with PII stripping (PII stripped first)", async () => {
      const gateway = createGateway({
        enableSecretRedaction: true,
        enablePIIStrip: true,
        enableContentScan: false,
        piiConfig: {
          replacementFormat: "redacted",
          types: ["email"], // Only detect email as PII, leaving sk- for secret redaction
        },
      });

      // email is PII, sk- is secret
      const content = "Contact john@example.com with key sk-abcdefghijklmnopqrstuvwxyz";
      const result = await gateway.process(createMockRequest(content));

      expect(result.status).toBe("allowed");
      expect(result.sanitizedContent).toContain("[REDACTED]"); // From PII strip or Secret redaction
      expect(result.secretsRedacted).toBe(true);
      expect(result.piiSummary).toBeDefined();
      expect(result.piiSummary?.email).toBe(1);
    });
  });
});
