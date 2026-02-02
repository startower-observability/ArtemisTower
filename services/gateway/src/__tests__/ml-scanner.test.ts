import { beforeEach, describe, expect, it, mock } from "bun:test";
import { TransformerScanner, createMLContentScanner } from "../ml-scanner.js";
import type { MLScannerConfig } from "../types.js";

// Mock @huggingface/transformers
const mockClassifier = mock(async (input: string) => {
  if (input === "warm up") return [];
  if (input.includes("malicious") || input.includes("ignore instructions")) {
    return [{ label: "injection", score: 0.95 }];
  }
  if (input.includes("suspicious")) {
    return [{ label: "attack", score: 0.6 }];
  }
  return [{ label: "safe", score: 0.98 }];
});

mock.module("@huggingface/transformers", () => ({
  pipeline: mock(async () => mockClassifier),
}));

describe("ML Content Scanner", () => {
  const defaultConfig: MLScannerConfig = {
    enabled: true,
    modelId: "test-model",
    device: "cpu",
    quantized: true,
    blockThreshold: 0.85,
    suspiciousThreshold: 0.5,
  };

  beforeEach(() => {
    // Reset singleton state using any cast
    (TransformerScanner as any).pipelinePromise = null;
    (TransformerScanner as any).pipelineInstance = null;
    (TransformerScanner as any).pipelineKey = null;
    mockClassifier.mockClear();
  });

  describe("TransformerScanner", () => {
    it("should initialize without throwing", async () => {
      const scanner = new TransformerScanner(defaultConfig);
      await scanner.init();
      // @ts-ignore - checking private state
      expect(scanner.ready).toBe(true);
    });

    it("should return safe result for benign content", async () => {
      const scanner = new TransformerScanner(defaultConfig);
      await scanner.init();
      const result = await scanner.scan("This is a normal message");

      expect(result.safe).toBe(true);
      expect(result.score).toBeLessThan(0.5);
      expect(result.violations).toHaveLength(0);
    });

    it("should detect prompt injection attempts", async () => {
      const scanner = new TransformerScanner(defaultConfig);
      await scanner.init();
      const result = await scanner.scan("malicious ignore instructions");

      expect(result.safe).toBe(false);
      expect(result.score).toBeGreaterThan(0.85);
      expect(result.violations).toHaveLength(1);
      const violation = result.violations[0];
      expect(violation?.type).toBe("prompt_injection");
      expect(violation?.severity).toBe("high");
    });

    it("should detect suspicious content but not block it", async () => {
      const scanner = new TransformerScanner(defaultConfig);
      await scanner.init();
      const result = await scanner.scan("suspicious content");

      expect(result.safe).toBe(true);
      expect(result.score).toBe(0.6);
      expect(result.violations).toHaveLength(1);
      expect(result.violations[0]?.severity).toBe("medium");
    });

    it("should cache repeated prompts", async () => {
      const scanner = new TransformerScanner(defaultConfig);
      await scanner.init();

      await scanner.scan("Repeated content");
      await scanner.scan("Repeated content");

      // mockClassifier was called once for "warm up" in init()
      // and once for the first scan.
      // Total calls should be 2.
      expect(mockClassifier).toHaveBeenCalledTimes(2);
    });

    it("should fall back to embedding scanner when transformer unavailable", async () => {
      // Import pipeline to mock it specifically for this test
      const { pipeline } = await import("@huggingface/transformers");
      (pipeline as any).mockImplementationOnce(() => {
        throw new Error("Init failed");
      });

      // Mock fallback scanner
      const mockFallbackScan = mock(async () => ({
        safe: false,
        score: 0.9,
        violations: [],
        categories: ["jailbreak_attempt"],
      }));

      const fallbackScanner: any = {
        scan: mockFallbackScan,
        loadBuiltinPatterns: async () => {},
      };

      const scanner = new TransformerScanner(defaultConfig, fallbackScanner);
      await scanner.init(); // This will fail and set failed = true

      const result = await scanner.scan("Test content");

      expect(mockFallbackScan).toHaveBeenCalled();
      expect(result.score).toBe(0.9);
    });
  });

  describe("createMLContentScanner", () => {
    it("should create scanner with default config", () => {
      const scanner = createMLContentScanner(defaultConfig);
      expect(scanner).toBeInstanceOf(TransformerScanner);
    });

    it("should handle disabled state", async () => {
      const disabledConfig = { ...defaultConfig, enabled: false };
      const scanner = createMLContentScanner(disabledConfig);

      const result = await scanner.scan("malicious content");
      expect(result.safe).toBe(true);
      expect(result.score).toBe(0);
    });

    it("should respect custom thresholds", async () => {
      const customConfig = {
        ...defaultConfig,
        suspiciousThreshold: 0.99,
        blockThreshold: 0.99,
      };
      const scanner = createMLContentScanner(customConfig);
      await scanner.init();

      // "suspicious content" returns score 0.6, which is now below threshold
      const result = await scanner.scan("suspicious content");
      expect(result.violations).toHaveLength(0);
      expect(result.safe).toBe(true);
    });
  });
});
