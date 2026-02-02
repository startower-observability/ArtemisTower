/**
 * @artemis/gateway - Gateway Service
 *
 * Main Security Gateway orchestrating validation, rate limiting,
 * content scanning (regex + ML), and request routing.
 */

import { randomUUID } from "node:crypto";
import { redactSecrets } from "@artemis/core";
import { type ContentScanner, createContentScanner } from "./content-scanner.js";
import { type TransformerScanner, createMLContentScanner } from "./ml-scanner.js";
import { type PIIStripResult, type PIIStripper, createPIIStripper } from "./pii-stripper.js";
import { type RateLimiter, createRateLimiter } from "./rate-limiter.js";
import type {
  ContentScanResult,
  GatewayChannel,
  GatewayConfig,
  GatewayEvent,
  GatewayEventHandler,
  GatewayRequest,
  GatewayResponse,
  MLScannerConfig,
  SecurityViolation,
} from "./types.js";
import { DEFAULT_GATEWAY_CONFIG } from "./types.js";
import { type RequestValidator, createRequestValidator } from "./validator.js";

export interface Gateway {
  /**
   * Process an incoming request through the security pipeline
   */
  process(request: unknown): Promise<GatewayResponse>;

  /**
   * Get rate limiter for direct access
   */
  getRateLimiter(): RateLimiter;

  /**
   * Get content scanner for direct access
   */
  getContentScanner(): ContentScanner;

  /**
   * Get ML scanner for direct access (null if not configured)
   */
  getMLScanner(): TransformerScanner | null;

  /**
   * Get PII stripper for direct access
   */
  getPIIStripper(): PIIStripper;

  /**
   * Get request validator for direct access
   */
  getValidator(): RequestValidator;

  /**
   * Subscribe to gateway events
   */
  onEvent(handler: GatewayEventHandler): () => void;

  /**
   * Get gateway statistics
   */
  getStats(): GatewayStats;

  /**
   * Reset statistics
   */
  resetStats(): void;

  /**
   * Shutdown the gateway
   */
  shutdown(): Promise<void>;
}

export interface GatewayStats {
  totalRequests: number;
  allowedRequests: number;
  blockedRequests: number;
  rateLimitedRequests: number;
  errorRequests: number;
  averageProcessingTimeMs: number;
  violationsByType: Record<string, number>;
  requestsByChannel: Record<string, number>;
  piiDetections: Record<string, number>;
  startTime: number;
}

/**
 * Create a gateway instance
 */
export function createGateway(config: Partial<GatewayConfig> = {}): Gateway {
  const fullConfig: GatewayConfig = { ...DEFAULT_GATEWAY_CONFIG, ...config };

  // Initialize components
  const rateLimiter = createRateLimiter(fullConfig.defaultRateLimit, fullConfig.channelRateLimits);
  const contentScanner = createContentScanner();
  const validator = createRequestValidator(fullConfig.policies);

  // ML Scanner - only create if embedding function is provided
  let mlScanner: TransformerScanner | null = null;
  const defaultMLConfig: MLScannerConfig = {
    enabled: false,
    modelId: "qualifire/prompt-injection-sentinel",
    device: "cpu",
    quantized: true,
    blockThreshold: 0.85,
    suspiciousThreshold: 0.5,
  };

  const resolvedMLConfig: MLScannerConfig = {
    ...defaultMLConfig,
    ...(fullConfig.mlScanConfig ?? {}),
    enabled: fullConfig.mlScanConfig?.enabled ?? fullConfig.enableMLScan ?? defaultMLConfig.enabled,
  };

  if (resolvedMLConfig.enabled) {
    mlScanner = createMLContentScanner(resolvedMLConfig);

    mlScanner
      .init()
      .then(() => {
        console.log("[gateway] ML transformer scanner warmed up");
      })
      .catch((err) => {
        console.warn("[gateway] Failed to initialize ML transformer scanner:", err);
      });
  }

  // PII stripper - only create with defined options
  const piiStripperOptions: Record<string, unknown> = {};
  if (fullConfig.piiConfig?.types) {
    piiStripperOptions.types = fullConfig.piiConfig.types;
  }
  if (fullConfig.piiConfig?.replacementFormat) {
    piiStripperOptions.replacementFormat = fullConfig.piiConfig.replacementFormat;
  }
  if (fullConfig.piiConfig?.minConfidence !== undefined) {
    piiStripperOptions.minConfidence = fullConfig.piiConfig.minConfidence;
  }
  const piiStripper = createPIIStripper(
    piiStripperOptions as Parameters<typeof createPIIStripper>[0]
  );

  // Event handlers
  const eventHandlers = new Set<GatewayEventHandler>();

  // Statistics
  const stats: GatewayStats = {
    totalRequests: 0,
    allowedRequests: 0,
    blockedRequests: 0,
    rateLimitedRequests: 0,
    errorRequests: 0,
    averageProcessingTimeMs: 0,
    violationsByType: {},
    requestsByChannel: {},
    piiDetections: {},
    startTime: Date.now(),
  };

  let totalProcessingTime = 0;

  async function emitEvent(event: GatewayEvent): Promise<void> {
    for (const handler of eventHandlers) {
      try {
        await handler(event);
      } catch {
        // Ignore handler errors
      }
    }
  }

  function updateStats(
    request: GatewayRequest | undefined,
    status: GatewayResponse["status"],
    violations: SecurityViolation[],
    processingTimeMs: number
  ): void {
    stats.totalRequests++;
    totalProcessingTime += processingTimeMs;
    stats.averageProcessingTimeMs = totalProcessingTime / stats.totalRequests;

    switch (status) {
      case "allowed":
        stats.allowedRequests++;
        break;
      case "blocked":
        stats.blockedRequests++;
        break;
      case "rate_limited":
        stats.rateLimitedRequests++;
        break;
      case "error":
        stats.errorRequests++;
        break;
    }

    // Track violations by type
    for (const violation of violations) {
      stats.violationsByType[violation.type] = (stats.violationsByType[violation.type] ?? 0) + 1;
    }

    // Track requests by channel
    if (request) {
      stats.requestsByChannel[request.channel] =
        (stats.requestsByChannel[request.channel] ?? 0) + 1;
    }
  }

  return {
    async process(rawRequest: unknown): Promise<GatewayResponse> {
      const startTime = Date.now();
      const responseId = randomUUID();
      const violations: SecurityViolation[] = [];

      await emitEvent({
        type: "request_received",
        timestamp: startTime,
        data: { responseId },
      });

      try {
        // Step 1: Validate request structure
        const validationResult = validator.validate(rawRequest);

        if (!validationResult.valid || !validationResult.request) {
          violations.push(...validationResult.violations);

          const processingTime = Date.now() - startTime;
          updateStats(undefined, "blocked", violations, processingTime);

          await emitEvent({
            type: "request_blocked",
            timestamp: Date.now(),
            data: { responseId, reason: "validation_failed", violations },
          });

          return {
            id: responseId,
            requestId: "unknown",
            timestamp: Date.now(),
            status: "blocked",
            message: "Request validation failed",
            violations,
          };
        }

        const request = validationResult.request;
        violations.push(...validationResult.violations);

        // Step 2: Check rate limits
        const rateLimitResult = rateLimiter.check(
          request.userId,
          request.channel as GatewayChannel
        );

        if (!rateLimitResult.allowed) {
          if (rateLimitResult.violation) {
            violations.push(rateLimitResult.violation);
          }

          const processingTime = Date.now() - startTime;
          updateStats(request, "rate_limited", violations, processingTime);

          await emitEvent({
            type: "rate_limit_hit",
            timestamp: Date.now(),
            requestId: request.id,
            userId: request.userId,
            channel: request.channel as GatewayChannel,
            data: { remaining: rateLimitResult.remaining, resetAt: rateLimitResult.resetAt },
          });

          return {
            id: responseId,
            requestId: request.id,
            timestamp: Date.now(),
            status: "rate_limited",
            message: rateLimitResult.violation?.message ?? "Rate limit exceeded",
            violations,
          };
        }

        // Step 3: Scan content for threats (regex prefilter)
        let regexScanResult: ContentScanResult | null = null;
        if (fullConfig.enableContentScan) {
          regexScanResult = await Promise.race([
            contentScanner.scan(request.content),
            new Promise<null>((resolve) =>
              setTimeout(() => resolve(null), fullConfig.scanTimeoutMs)
            ),
          ]);

          if (regexScanResult) {
            violations.push(...regexScanResult.violations);
          }
        }

        const regexScore = regexScanResult?.score ?? 0;
        if (regexScore > 0.5) {
          const processingTime = Date.now() - startTime;
          updateStats(request, "blocked", violations, processingTime);

          await emitEvent({
            type: "request_blocked",
            timestamp: Date.now(),
            requestId: request.id,
            userId: request.userId,
            channel: request.channel as GatewayChannel,
            data: { reason: "regex_prefilter", score: regexScore },
          });

          return {
            id: responseId,
            requestId: request.id,
            timestamp: Date.now(),
            status: "blocked",
            message: "Request blocked due to security concerns",
            violations,
          };
        }

        // Step 3b: ML-based content scanning (authoritative)
        let mlScanResult: ContentScanResult | null = null;
        if (mlScanner) {
          mlScanResult = await Promise.race([
            mlScanner.scan(request.content),
            new Promise<null>((resolve) =>
              setTimeout(() => resolve(null), fullConfig.scanTimeoutMs)
            ),
          ]);

          if (mlScanResult) {
            violations.push(...mlScanResult.violations);
          }
        }

        const mlScore = mlScanResult?.score ?? 0;
        const blockThreshold = resolvedMLConfig.blockThreshold;
        const suspiciousThreshold = resolvedMLConfig.suspiciousThreshold;

        if (mlScore > 0 || regexScore > 0) {
          const safe = mlScanResult
            ? mlScore < blockThreshold
            : regexScore < fullConfig.contentScanThreshold;

          await emitEvent({
            type: "scan_complete",
            timestamp: Date.now(),
            requestId: request.id,
            data: {
              safe,
              score: mlScanResult ? mlScore : regexScore,
              regexScore: regexScanResult?.score,
              mlScore: mlScanResult?.score,
              suspicious: mlScanResult ? mlScore >= suspiciousThreshold : false,
            },
          });
        }

        const shouldBlock = mlScanResult
          ? mlScore >= blockThreshold
          : regexScore >= fullConfig.contentScanThreshold;

        if (shouldBlock) {
          const processingTime = Date.now() - startTime;
          updateStats(request, "blocked", violations, processingTime);

          await emitEvent({
            type: "request_blocked",
            timestamp: Date.now(),
            requestId: request.id,
            userId: request.userId,
            channel: request.channel as GatewayChannel,
            data: {
              reason: mlScanResult ? "ml_classifier" : "content_scan",
              score: mlScanResult ? mlScore : regexScore,
            },
          });

          return {
            id: responseId,
            requestId: request.id,
            timestamp: Date.now(),
            status: "blocked",
            message: "Request blocked due to security concerns",
            violations,
          };
        }

        // Step 4: Strip PII from content
        let piiResult: PIIStripResult | undefined;
        if (fullConfig.enablePIIStrip) {
          piiResult = piiStripper.strip(request.content);

          if (piiResult.hasPII) {
            // Track PII detections in stats
            for (const [piiType, count] of Object.entries(piiResult.summary)) {
              stats.piiDetections[piiType] = (stats.piiDetections[piiType] ?? 0) + count;
            }

            // Emit PII detection event
            await emitEvent({
              type: "pii_stripped",
              timestamp: Date.now(),
              requestId: request.id,
              userId: request.userId,
              channel: request.channel as GatewayChannel,
              data: {
                typesFound: Object.keys(piiResult.summary),
                count: piiResult.matches.length,
              },
            });

            // Log if configured
            if (fullConfig.piiConfig?.logDetections) {
              console.log(
                `[Gateway] PII detected in request ${request.id}: ${Object.keys(piiResult.summary).join(", ")}`
              );
            }

            // Optionally block request if PII detected
            if (fullConfig.piiConfig?.blockOnPII) {
              violations.push({
                type: "pii_detected",
                severity: "high",
                message: `Request blocked: PII detected (${Object.keys(piiResult.summary).join(", ")})`,
                details: { types: Object.keys(piiResult.summary) },
              });

              const processingTime = Date.now() - startTime;
              updateStats(request, "blocked", violations, processingTime);

              await emitEvent({
                type: "request_blocked",
                timestamp: Date.now(),
                requestId: request.id,
                userId: request.userId,
                channel: request.channel as GatewayChannel,
                data: { reason: "pii_detected", types: Object.keys(piiResult.summary) },
              });

              return {
                id: responseId,
                requestId: request.id,
                timestamp: Date.now(),
                status: "blocked",
                message: "Request blocked: PII detected",
                violations,
              };
            }
          }
        }

        // Step 4b: Redact secrets (after PII stripping)
        let content = piiResult?.sanitized ?? request.content;
        let secretsRedacted = false;

        if (fullConfig.enableSecretRedaction) {
          const originalContent = content;
          // Preserve vault tokens before redaction
          const vaultTokenPattern = /\{\{vault:[^}]+\}\}/g;
          const vaultTokens: string[] = [];
          let contentWithPlaceholders = content.replace(vaultTokenPattern, (match) => {
            vaultTokens.push(match);
            return `__VAULT_TOKEN_${vaultTokens.length - 1}__`;
          });

          // Apply secret redaction
          contentWithPlaceholders = redactSecrets(contentWithPlaceholders);

          // Restore vault tokens
          content = contentWithPlaceholders.replace(
            /__VAULT_TOKEN_(\d+)__/g,
            (_, idx) => vaultTokens[Number.parseInt(idx)] ?? ""
          );

          if (content !== originalContent) {
            secretsRedacted = true;
          }
        }

        // Step 5: Consume rate limit token
        rateLimiter.consume(request.userId, request.channel as GatewayChannel);

        // Step 6: Request allowed
        const processingTime = Date.now() - startTime;
        updateStats(request, "allowed", violations, processingTime);

        await emitEvent({
          type: "request_allowed",
          timestamp: Date.now(),
          requestId: request.id,
          userId: request.userId,
          channel: request.channel as GatewayChannel,
          data: { processingTimeMs: processingTime },
        });

        // Log if configured
        if (fullConfig.logAllRequests) {
          console.log(
            `[Gateway] Request ${request.id} allowed (${processingTime}ms, ${violations.length} warnings)`
          );
        }

        const response: GatewayResponse = {
          id: responseId,
          requestId: request.id,
          timestamp: Date.now(),
          status: "allowed",
          secretsRedacted,
        };

        // Add sanitized content if PII was stripped or secrets were redacted
        if (piiResult?.hasPII || secretsRedacted) {
          response.sanitizedContent = content;
          if (piiResult?.hasPII) {
            response.piiSummary = piiResult.summary;
          }
        }

        if (violations.length > 0) {
          response.violations = violations;
        }

        return response;
      } catch (error) {
        const processingTime = Date.now() - startTime;
        updateStats(undefined, "error", [], processingTime);

        await emitEvent({
          type: "error",
          timestamp: Date.now(),
          data: { error: error instanceof Error ? error.message : "Unknown error" },
        });

        return {
          id: responseId,
          requestId: "unknown",
          timestamp: Date.now(),
          status: "error",
          message: error instanceof Error ? error.message : "Internal gateway error",
        };
      }
    },

    getRateLimiter(): RateLimiter {
      return rateLimiter;
    },

    getContentScanner(): ContentScanner {
      return contentScanner;
    },

    getMLScanner(): TransformerScanner | null {
      return mlScanner;
    },

    getPIIStripper(): PIIStripper {
      return piiStripper;
    },

    getValidator(): RequestValidator {
      return validator;
    },

    onEvent(handler: GatewayEventHandler): () => void {
      eventHandlers.add(handler);
      return () => eventHandlers.delete(handler);
    },

    getStats(): GatewayStats {
      return { ...stats };
    },

    resetStats(): void {
      stats.totalRequests = 0;
      stats.allowedRequests = 0;
      stats.blockedRequests = 0;
      stats.rateLimitedRequests = 0;
      stats.errorRequests = 0;
      stats.averageProcessingTimeMs = 0;
      stats.violationsByType = {};
      stats.requestsByChannel = {};
      stats.piiDetections = {};
      stats.startTime = Date.now();
      totalProcessingTime = 0;
    },

    async shutdown(): Promise<void> {
      rateLimiter.clear();
      eventHandlers.clear();
    },
  };
}
