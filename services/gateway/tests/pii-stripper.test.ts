/**
 * PII Stripper Tests
 *
 * Tests for PII detection and redaction.
 */

import { beforeEach, describe, expect, test } from "bun:test";
import { type PIIStripper, containsPII, createPIIStripper, stripPII } from "../src/pii-stripper.js";

describe("PIIStripper", () => {
  let stripper: PIIStripper;

  beforeEach(() => {
    stripper = createPIIStripper();
  });

  describe("email detection", () => {
    test("detects simple email", () => {
      const result = stripper.strip("Contact me at john@example.com");
      expect(result.hasPII).toBe(true);
      expect(result.summary["email"]).toBe(1);
      expect(result.sanitized).toBe("Contact me at [EMAIL]");
    });

    test("detects multiple emails", () => {
      const result = stripper.strip("Email john@test.com or jane@test.org");
      expect(result.summary["email"]).toBe(2);
    });

    test("handles complex email formats", () => {
      const result = stripper.strip("user.name+tag@sub.domain.co.uk");
      expect(result.hasPII).toBe(true);
    });
  });

  describe("phone detection", () => {
    test("detects US phone numbers", () => {
      const result = stripper.strip("Call me at (555) 123-4567");
      expect(result.hasPII).toBe(true);
      expect(result.summary["phone"]).toBe(1);
      expect(result.sanitized).toContain("[PHONE]");
    });

    test("detects phone with country code", () => {
      const result = stripper.strip("My number is +1-555-123-4567");
      expect(result.hasPII).toBe(true);
    });
  });

  describe("SSN detection", () => {
    test("detects SSN with dashes", () => {
      const result = stripper.strip("SSN: 123-45-6789");
      expect(result.hasPII).toBe(true);
      expect(result.summary["ssn"]).toBe(1);
      expect(result.sanitized).toContain("[SSN]");
    });

    test("detects SSN with spaces", () => {
      const result = stripper.strip("SSN: 123 45 6789");
      expect(result.hasPII).toBe(true);
    });
  });

  describe("credit card detection", () => {
    test("detects Visa cards", () => {
      const result = stripper.strip("Card: 4111-1111-1111-1111");
      expect(result.hasPII).toBe(true);
      expect(result.summary["credit_card"]).toBe(1);
      expect(result.sanitized).toContain("[CREDIT_CARD]");
    });

    test("detects MasterCard", () => {
      const result = stripper.strip("Card: 5500 0000 0000 0004");
      expect(result.hasPII).toBe(true);
    });

    test("detects American Express", () => {
      const result = stripper.strip("Card: 3400 000000 00009");
      expect(result.hasPII).toBe(true);
    });
  });

  describe("IP address detection", () => {
    test("detects IPv4 addresses", () => {
      const result = stripper.strip("Server IP: 192.168.1.100");
      expect(result.hasPII).toBe(true);
      expect(result.summary["ip_address"]).toBe(1);
      expect(result.sanitized).toContain("[IP_ADDRESS]");
    });

    test("handles edge case IPs", () => {
      const result = stripper.strip("IP: 255.255.255.255");
      expect(result.hasPII).toBe(true);
    });

    test("does not match invalid IPs", () => {
      const result = stripper.strip("Not an IP: 999.999.999.999");
      expect(result.summary["ip_address"]).toBeUndefined();
    });
  });

  describe("API key detection", () => {
    test("detects OpenAI API keys", () => {
      const result = stripper.strip("Key: sk-1234567890abcdefghijkl");
      expect(result.hasPII).toBe(true);
      expect(result.summary["api_key"]).toBe(1);
      expect(result.sanitized).toContain("[API_KEY]");
    });

    test("detects Anthropic API keys", () => {
      const result = stripper.strip("Key: sk-ant-abcdefghijklmnopqrstuvwx");
      expect(result.hasPII).toBe(true);
    });

    test("detects Bearer tokens", () => {
      const result = stripper.strip("Authorization: Bearer eyJhbGc.eyJzdWI.signature");
      expect(result.hasPII).toBe(true);
    });

    test("detects generic API key patterns", () => {
      const result = stripper.strip('api_key="super_secret_key_12345678"');
      expect(result.hasPII).toBe(true);
    });
  });

  describe("password detection", () => {
    test("detects password in common formats", () => {
      const result = stripper.strip('password="MySecretPass123"');
      expect(result.hasPII).toBe(true);
      expect(result.summary["password"]).toBe(1);
      expect(result.sanitized).toContain("[PASSWORD]");
    });

    test("detects pwd format", () => {
      const result = stripper.strip("pwd=secret123");
      expect(result.hasPII).toBe(true);
    });
  });

  describe("address detection", () => {
    test("detects US street addresses", () => {
      const result = stripper.strip("I live at 123 Main Street");
      expect(result.hasPII).toBe(true);
      expect(result.summary["address"]).toBe(1);
      expect(result.sanitized).toContain("[ADDRESS]");
    });

    test("detects addresses with apartment", () => {
      const result = stripper.strip("Address: 456 Oak Avenue Apt 7");
      expect(result.hasPII).toBe(true);
    });
  });

  describe("replacement formats", () => {
    test("uses type format by default", () => {
      const result = createPIIStripper().strip("email: test@example.com");
      expect(result.sanitized).toContain("[EMAIL]");
    });

    test("uses asterisk format", () => {
      const s = createPIIStripper({ replacementFormat: "asterisk" });
      const result = s.strip("email: test@example.com");
      expect(result.sanitized).toContain("****");
    });

    test("uses hash format", () => {
      const s = createPIIStripper({ replacementFormat: "hash" });
      const result = s.strip("email: test@example.com");
      expect(result.sanitized).toContain("####");
    });

    test("uses redacted format", () => {
      const s = createPIIStripper({ replacementFormat: "redacted" });
      const result = s.strip("email: test@example.com");
      expect(result.sanitized).toContain("[REDACTED]");
    });
  });

  describe("type filtering", () => {
    test("only detects specified types", () => {
      const s = createPIIStripper({ types: ["email"] });
      const result = s.strip("Email: test@example.com, Phone: 555-123-4567");
      expect(result.summary["email"]).toBe(1);
      expect(result.summary["phone"]).toBeUndefined();
    });

    test("ignores unspecified types", () => {
      const s = createPIIStripper({ types: ["phone"] });
      const result = s.strip("Email: test@example.com");
      expect(result.hasPII).toBe(false);
    });
  });

  describe("confidence filtering", () => {
    test("respects minConfidence setting", () => {
      const s = createPIIStripper({ minConfidence: 0.9 });
      const result = s.strip("test@example.com"); // email has 0.95 confidence
      expect(result.hasPII).toBe(true);
    });
  });

  describe("custom patterns", () => {
    test("adds custom patterns", () => {
      stripper.addPattern("custom_id", /\bCUST-\d{6}\b/g, "custom", 0.9);
      const result = stripper.strip("Customer ID: CUST-123456");
      expect(result.hasPII).toBe(true);
      expect(result.summary["custom"]).toBe(1);
    });

    test("removes patterns", () => {
      const removed = stripper.removePattern("email");
      expect(removed).toBe(true);

      const result = stripper.strip("test@example.com");
      expect(result.summary["email"]).toBeUndefined();
    });

    test("lists all patterns", () => {
      const patterns = stripper.getPatterns();
      expect(patterns.length).toBeGreaterThan(10);
      expect(patterns.some((p) => p.name === "email")).toBe(true);
    });
  });

  describe("detect method", () => {
    test("returns matches without modifying content", () => {
      const matches = stripper.detect("Email: test@example.com, Phone: 555-123-4567");
      expect(matches.length).toBeGreaterThanOrEqual(2);
      expect(matches.some((m) => m.type === "email")).toBe(true);
    });

    test("includes match positions", () => {
      const matches = stripper.detect("Email: test@example.com");
      const emailMatch = matches.find((m) => m.type === "email");
      expect(emailMatch).toBeDefined();
      expect(emailMatch?.start).toBeGreaterThan(0);
      expect(emailMatch?.end).toBeGreaterThan(emailMatch?.start ?? 0);
    });
  });

  describe("match metadata", () => {
    test("includes confidence scores", () => {
      const result = stripper.strip("Email: test@example.com");
      const emailMatch = result.matches.find((m) => m.type === "email");
      expect(emailMatch?.confidence).toBeGreaterThan(0.9);
    });

    test("includes original value in match", () => {
      const result = stripper.strip("Email: test@example.com");
      const emailMatch = result.matches.find((m) => m.type === "email");
      expect(emailMatch?.original).toBe("test@example.com");
    });
  });
});

describe("stripPII utility", () => {
  test("strips PII with default options", () => {
    const result = stripPII("Contact: test@example.com");
    expect(result).toBe("Contact: [EMAIL]");
  });

  test("accepts custom options", () => {
    const result = stripPII("Contact: test@example.com", {
      replacementFormat: "redacted",
    });
    expect(result).toBe("Contact: [REDACTED]");
  });
});

describe("containsPII utility", () => {
  test("returns true when PII present", () => {
    expect(containsPII("test@example.com")).toBe(true);
  });

  test("returns false when no PII", () => {
    expect(containsPII("Hello world")).toBe(false);
  });

  test("respects type filtering", () => {
    expect(containsPII("test@example.com", { types: ["phone"] })).toBe(false);
  });
});
