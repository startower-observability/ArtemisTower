import { describe, expect, it } from "bun:test";
import {
  createTokenStore,
  detokenize,
  extractTokens,
  parseToken,
  tokenizeSecrets,
} from "../tokenize";

describe("Token Reference System", () => {
  describe("parseToken", () => {
    it("should parse simple token", () => {
      const result = parseToken("{{vault:api-key}}");
      expect(result).toEqual({
        raw: "{{vault:api-key}}",
        key: "api-key",
        isValid: true,
      });
    });

    it("should parse namespaced token", () => {
      const result = parseToken("{{vault:namespace/key}}");
      expect(result).toEqual({
        raw: "{{vault:namespace/key}}",
        key: "namespace/key",
        namespace: "namespace",
        isValid: true,
      });
    });

    it("should return null for invalid token", () => {
      expect(parseToken("not-a-token")).toBeNull();
      expect(parseToken("{{invalid}}")).toBeNull();
    });
  });

  describe("extractTokens", () => {
    it("should extract multiple tokens from text", () => {
      const text = "Use {{vault:key1}} and {{vault:key2}}";
      const tokens = extractTokens(text);
      expect(tokens).toHaveLength(2);
      expect(tokens[0]?.key).toBe("key1");
      expect(tokens[1]?.key).toBe("key2");
    });
  });

  describe("TokenStore", () => {
    it("should store and retrieve values", () => {
      const store = createTokenStore();
      const token = store.set("my-key", "secret-value");
      expect(token).toBe("{{vault:my-key}}");
      expect(store.get(token)).toBe("secret-value");
    });

    it("should generate deterministic tokens for same value", () => {
      const store = createTokenStore();
      const token1 = store.set("key1", "same-secret");
      const token2 = store.set("key2", "same-secret");
      expect(token1).toBe(token2);
    });

    it("should track existing tokens", () => {
      const store = createTokenStore();
      const token = store.set("key", "value");
      expect(store.has(token)).toBe(true);
      expect(store.has("{{vault:other}}")).toBe(false);
    });

    it("should delete tokens", () => {
      const store = createTokenStore();
      const token = store.set("key", "value");
      expect(store.delete(token)).toBe(true);
      expect(store.has(token)).toBe(false);
      expect(store.get(token)).toBeUndefined();
    });
  });

  describe("tokenizeSecrets", () => {
    it("should replace API keys with tokens", () => {
      const store = createTokenStore();
      const { output, tokensCreated } = tokenizeSecrets("Key is sk-12345678901234567890", {
        store,
      });
      expect(output).not.toContain("sk-12345678901234567890");
      expect(output).toMatch(/\{\{vault:__token\/[a-f0-9]{64}\}\}/);
      expect(tokensCreated.length).toBeGreaterThan(0);
    });

    it("should handle nested objects", () => {
      const store = createTokenStore();
      const { output } = tokenizeSecrets(
        { config: { apiKey: "sk-secret12345678901234567890" } },
        { store }
      );
      expect((output as any).config.apiKey).not.toContain("sk-secret");
      expect((output as any).config.apiKey).toMatch(/\{\{vault:__token\/[a-f0-9]{64}\}\}/);
    });
  });

  describe("detokenize", () => {
    it("should restore tokens to original values", () => {
      const store = createTokenStore();
      const token = store.set("test-key", "original-value");
      const result = detokenize(`Token: ${token}`, store);
      expect(result).toContain("original-value");
    });

    it("should handle objects during detokenization", () => {
      const store = createTokenStore();
      const token = store.set("key", "secret");
      const result = detokenize({ data: `use ${token}` }, store);
      expect((result as any).data).toBe("use secret");
    });
  });
});
