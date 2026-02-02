/**
 * @artemis/orchestrator - Orchestrator Service
 *
 * Central coordination service for ArtemisTower.
 * Manages sessions, routes messages, integrates gateway and agent.
 */

import { randomUUID } from "node:crypto";
import { type Agent, type AgentOptions, createAgent } from "@artemis/agent";
import { type BusClient, createClient } from "@artemis/bus";
import {
  type CircuitState,
  type NormalizedMessage,
  type ProcessState,
  createCircuitBreakerGroup,
  redactSecrets,
} from "@artemis/core";
import { type Gateway, createGateway } from "@artemis/gateway";
import { type MemoryService, createMemoryService } from "@artemis/memory";
import pino from "pino";
import { type MessageRouter, createMessageRouter } from "./router.js";
import { type SessionManager, createSessionManager } from "./session.js";
import type {
  ComponentHealth,
  DegradationConfig,
  OperationMode,
  OrchestratorConfig,
  OrchestratorEvent,
  OrchestratorEventHandler,
  OrchestratorStats,
  ProcessingResult,
  Session,
  SystemHealth,
} from "./types.js";
import { DEFAULT_ORCHESTRATOR_CONFIG } from "./types.js";

export interface Orchestrator {
  /**
   * Start the orchestrator
   */
  start(): Promise<void>;

  /**
   * Stop the orchestrator
   */
  stop(): Promise<void>;

  /**
   * Process an incoming message
   */
  processMessage(message: NormalizedMessage): Promise<ProcessingResult>;

  /**
   * Get session for a message
   */
  getSessionForMessage(message: NormalizedMessage): Session;

  /**
   * Send a response to a channel
   */
  sendResponse(sessionId: string, response: NormalizedMessage): Promise<void>;

  /**
   * Get session manager
   */
  getSessionManager(): SessionManager;

  /**
   * Get message router
   */
  getMessageRouter(): MessageRouter;

  /**
   * Get gateway
   */
  getGateway(): Gateway | null;

  /**
   * Subscribe to events
   */
  onEvent(handler: OrchestratorEventHandler): () => void;

  /**
   * Get orchestrator statistics
   */
  getStats(): OrchestratorStats;

  /**
   * Get system health status
   */
  getSystemHealth(): SystemHealth;

  /**
   * Report component health updates
   */
  reportComponentHealth(component: ComponentHealth): void;

  /**
   * Update supervisor states for components
   */
  setSupervisorStates(states: Map<string, ProcessState> | Record<string, ProcessState>): void;
}

/**
 * Create an orchestrator instance
 */
export async function createOrchestrator(
  config: Partial<OrchestratorConfig> = {}
): Promise<Orchestrator> {
  const fullConfig: OrchestratorConfig = {
    ...DEFAULT_ORCHESTRATOR_CONFIG,
    ...config,
    degradationConfig: {
      ...DEFAULT_ORCHESTRATOR_CONFIG.degradationConfig,
      ...config.degradationConfig,
    },
  };

  // Setup logger
  const logger = pino({ level: fullConfig.logLevel });

  // Create components
  const sessionManager = createSessionManager(fullConfig.session);
  const messageRouter = createMessageRouter();
  const eventHandlers = new Set<OrchestratorEventHandler>();

  // Optional gateway
  let gateway: Gateway | null = null;
  if (fullConfig.enableGateway) {
    gateway = createGateway({
      defaultRateLimit: {
        windowMs: 60_000,
        maxRequests: fullConfig.gatewayConfig?.rateLimitPerMinute ?? 30,
      },
      contentScanThreshold: fullConfig.gatewayConfig?.contentScanThreshold ?? 0.8,
    });
  }

  // Optional memory service
  let memoryService: MemoryService | null = null;
  let memoryHealthy = true;
  if (fullConfig.enableMemory && fullConfig.memoryDbPath) {
    // Extract directory from memoryDbPath (handles both Unix and Windows paths)
    const dataDir = fullConfig.memoryDbPath.replace(/[\\/][^\\/]+\.db$/, "");
    try {
      memoryService = createMemoryService({
        dataDir,
      });
      memoryHealthy = true;
    } catch (error) {
      logger.warn({ error }, "Failed to create memory service, running without memory");
      memoryHealthy = false;
    }
  }

  // Bus client for sending responses to bridges
  let busClient: BusClient | null = null;
  if (fullConfig.busSocketPath) {
    busClient = createClient({
      socketPath: fullConfig.busSocketPath,
      clientId: "orchestrator",
      reconnect: true,
      reconnectDelayMs: 1000,
    });
  }

  // Agent pool (one per session for now)
  const agents = new Map<string, Agent>();

  // Statistics
  const startTime = Date.now();
  let totalMessages = 0;

  const degradationConfig: DegradationConfig = {
    ...fullConfig.degradationConfig,
  };

  const modePolicy = {
    allowGateway: fullConfig.enableGateway,
    allowMemory: fullConfig.enableMemory,
    allowProcessing: true,
  };

  const health: SystemHealth = {
    mode: "full",
    components: [],
    lastTransition: Date.now(),
  };

  const manualComponents = new Map<string, ComponentHealth>();
  const supervisorStates = new Map<string, ProcessState>();

  const llmCircuitBreakers = createCircuitBreakerGroup({
    requestTimeoutMs: fullConfig.session.processingTimeoutMs,
    resetTimeoutMs: 30_000,
  });
  const llmBreaker = llmCircuitBreakers.get(fullConfig.session.agentProvider);

  function sanitizeHealthError(error?: string): string | undefined {
    if (!error) return undefined;
    const sanitized = redactSecrets(error);
    return sanitized.length > 200 ? `${sanitized.slice(0, 200)}...` : sanitized;
  }

  function mapProcessStateToStatus(state: ProcessState): ComponentHealth["status"] {
    switch (state) {
      case "running":
        return "healthy";
      case "starting":
      case "stopping":
        return "degraded";
      case "stopped":
      case "crashed":
      case "down":
        return "down";
      default:
        return "degraded";
    }
  }

  function mapCircuitStateToStatus(state: CircuitState): ComponentHealth["status"] {
    switch (state) {
      case "closed":
        return "healthy";
      case "half_open":
        return "degraded";
      case "open":
        return "down";
      default:
        return "degraded";
    }
  }

  function makeComponent(
    name: string,
    status: ComponentHealth["status"],
    error?: string
  ): ComponentHealth {
    const component: ComponentHealth = {
      name,
      status,
      lastCheck: Date.now(),
    };
    const sanitized = sanitizeHealthError(error);
    if (sanitized) {
      component.error = sanitized;
    }
    return component;
  }

  function resolveComponentHealth(component: ComponentHealth): ComponentHealth {
    const manual = manualComponents.get(component.name);
    return manual ?? component;
  }

  function buildSupervisorComponents(): ComponentHealth[] {
    if (supervisorStates.size === 0) {
      return [
        resolveComponentHealth(makeComponent("bridges", "degraded", "supervisor data unavailable")),
      ];
    }

    return Array.from(supervisorStates.entries()).map(([name, state]) =>
      resolveComponentHealth(makeComponent(name, mapProcessStateToStatus(state)))
    );
  }

  function getModeRank(mode: OperationMode): number {
    switch (mode) {
      case "full":
        return 0;
      case "degraded":
        return 1;
      case "minimal":
        return 2;
      case "emergency":
        return 3;
      default:
        return 0;
    }
  }

  function applyModePolicy(mode: OperationMode): void {
    switch (mode) {
      case "full":
        modePolicy.allowGateway = fullConfig.enableGateway;
        modePolicy.allowMemory = fullConfig.enableMemory;
        modePolicy.allowProcessing = true;
        break;
      case "degraded":
        modePolicy.allowGateway = fullConfig.enableGateway;
        modePolicy.allowMemory = fullConfig.enableMemory;
        modePolicy.allowProcessing = true;
        break;
      case "minimal":
        modePolicy.allowGateway = false;
        modePolicy.allowMemory = false;
        modePolicy.allowProcessing = true;
        break;
      case "emergency":
        modePolicy.allowGateway = false;
        modePolicy.allowMemory = false;
        modePolicy.allowProcessing = false;
        break;
    }
  }

  function transitionMode(newMode: OperationMode, reason: string): void {
    const oldMode = health.mode;
    if (oldMode === newMode) return;
    health.mode = newMode;
    health.lastTransition = Date.now();
    health.reason = reason;
    applyModePolicy(newMode);
    void emitEvent({
      type: "mode_changed",
      timestamp: health.lastTransition,
      data: { from: oldMode, to: newMode, reason },
    });
  }

  function aggregateHealth(): void {
    const components: ComponentHealth[] = [];
    const now = Date.now();

    if (gateway) {
      components.push(resolveComponentHealth(makeComponent("gateway", "healthy")));
    } else if (fullConfig.enableGateway) {
      components.push(
        resolveComponentHealth(makeComponent("gateway", "down", "gateway unavailable"))
      );
    } else {
      components.push(
        resolveComponentHealth(makeComponent("gateway", "degraded", "gateway disabled"))
      );
    }

    if (memoryService && memoryHealthy) {
      components.push(resolveComponentHealth(makeComponent("memory", "healthy")));
    } else if (memoryService && !memoryHealthy) {
      components.push(
        resolveComponentHealth(makeComponent("memory", "degraded", "memory experiencing issues"))
      );
    } else if (fullConfig.enableMemory) {
      components.push(
        resolveComponentHealth(makeComponent("memory", "down", "memory unavailable"))
      );
    } else {
      components.push(
        resolveComponentHealth(makeComponent("memory", "degraded", "memory disabled"))
      );
    }

    if (busClient) {
      const busStatus = busClient.isConnected() ? "healthy" : "down";
      components.push(
        resolveComponentHealth(
          makeComponent("bus", busStatus, busStatus === "down" ? "bus disconnected" : undefined)
        )
      );
    } else {
      components.push(resolveComponentHealth(makeComponent("bus", "degraded", "bus disabled")));
    }

    const llmState = llmBreaker.getState();
    components.push(
      resolveComponentHealth(makeComponent("llm", mapCircuitStateToStatus(llmState)))
    );

    components.push(...buildSupervisorComponents());

    if (!components.find((component) => component.name === "sandbox")) {
      components.push(
        resolveComponentHealth(makeComponent("sandbox", "degraded", "sandbox unreported"))
      );
    }

    for (const [name, component] of manualComponents.entries()) {
      if (!components.find((item) => item.name === name)) {
        components.push({ ...component, lastCheck: now });
      }
    }

    health.components = components;

    const downCount = components.filter((c) => c.status === "down").length;
    const ratio = components.length === 0 ? 0 : downCount / components.length;

    let newMode: OperationMode = "full";
    if (ratio >= degradationConfig.emergencyThreshold) newMode = "emergency";
    else if (ratio >= degradationConfig.minimalThreshold) newMode = "minimal";
    else if (ratio >= degradationConfig.degradedThreshold) newMode = "degraded";

    if (newMode !== health.mode) {
      const isUpgrade = getModeRank(newMode) < getModeRank(health.mode);
      const upgradeAllowed = now - health.lastTransition >= degradationConfig.recoveryDelayMs;
      if (!isUpgrade || upgradeAllowed) {
        transitionMode(newMode, `${downCount} components down`);
      }
    }
  }

  async function emitEvent(event: OrchestratorEvent): Promise<void> {
    for (const handler of eventHandlers) {
      try {
        await handler(event);
      } catch {
        // Ignore handler errors
      }
    }
  }

  function getOrCreateAgent(session: Session): Agent {
    let agent = agents.get(session.id);
    if (agent) return agent;

    // Get API key from environment
    const apiKeyEnv: Record<string, string> = {
      openai: "OPENAI_API_KEY",
      anthropic: "ANTHROPIC_API_KEY",
      google: "GOOGLE_API_KEY",
      antigravity: "ANTIGRAVITY_API_KEY",
    };

    const envKey = apiKeyEnv[fullConfig.session.agentProvider];
    const apiKey = envKey ? process.env[envKey] : undefined;

    const agentOptions: AgentOptions = {
      config: {
        id: fullConfig.session.agentId,
        name: "Artemis",
        sessionId: session.id,
        llm: {
          provider: fullConfig.session.agentProvider,
          model: fullConfig.session.agentModel,
          apiKey,
          maxTokens: 4096,
          temperature: 0.7,
        },
      },
      // Only include memory if available (exactOptionalPropertyTypes)
      ...(memoryService && modePolicy.allowMemory ? { memory: memoryService } : {}),
    };

    agent = createAgent(agentOptions);
    agents.set(session.id, agent);

    return agent;
  }

  async function handleMessage(
    message: NormalizedMessage,
    sessionId: string
  ): Promise<ProcessingResult> {
    const startTime = Date.now();

    try {
      // Get session
      const session = sessionManager.getSession(sessionId);
      if (!session) {
        return {
          success: false,
          sessionId,
          messageId: message.id,
          error: "Session not found",
          durationMs: Date.now() - startTime,
        };
      }

      // Update session state
      sessionManager.updateState(sessionId, "processing");

      // Get or create agent
      const agent = getOrCreateAgent(session);

      // Extract text content
      const textContent = message.content.text ?? "";

      // Run agent
      const agentResult = await llmBreaker.execute(() =>
        agent.run({
          message: textContent,
        })
      );

      // Update session
      sessionManager.incrementMessageCount(sessionId);
      sessionManager.updateState(sessionId, "active");

      // Build response message
      const responseMessage: NormalizedMessage = {
        id: randomUUID(),
        timestamp: Date.now(),
        channel: message.channel,
        direction: "outbound",
        session: message.session,
        content: {
          type: "text",
          text: agentResult.response,
        },
        metadata: {
          inReplyTo: message.id,
          tokenUsage: agentResult.tokenUsage,
        },
      };

      const durationMs = Date.now() - startTime;

      return {
        success: true,
        sessionId,
        messageId: message.id,
        response: responseMessage,
        durationMs,
        tokenUsage: {
          prompt: agentResult.tokenUsage.promptTokens,
          completion: agentResult.tokenUsage.completionTokens,
          total: agentResult.tokenUsage.totalTokens,
        },
      };
    } catch (error) {
      sessionManager.updateState(sessionId, "error");

      return {
        success: false,
        sessionId,
        messageId: message.id,
        error: error instanceof Error ? error.message : "Unknown error",
        durationMs: Date.now() - startTime,
      };
    }
  }

  // Set up message handler
  messageRouter.setHandler(handleMessage);

  // Forward events
  sessionManager.onEvent((event) => emitEvent(event));
  messageRouter.onEvent((event) => emitEvent(event));

  // Periodic cleanup
  let cleanupInterval: ReturnType<typeof setInterval> | null = null;
  let healthInterval: ReturnType<typeof setInterval> | null = null;

  const orchestrator: Orchestrator = {
    async start(): Promise<void> {
      logger.info("Starting Orchestrator...");

      // Start message router
      messageRouter.start();

      aggregateHealth();
      healthInterval = setInterval(() => {
        aggregateHealth();
      }, degradationConfig.healthCheckIntervalMs);

      // Start cleanup interval
      cleanupInterval = setInterval(() => {
        const closed = sessionManager.cleanupIdleSessions();
        if (closed > 0) {
          logger.info({ closed }, "Cleaned up idle sessions");
        }
      }, 60_000); // Every minute

      logger.info("Orchestrator started");
    },

    async stop(): Promise<void> {
      logger.info("Stopping Orchestrator...");

      // Stop cleanup interval
      if (cleanupInterval) {
        clearInterval(cleanupInterval);
        cleanupInterval = null;
      }

      if (healthInterval) {
        clearInterval(healthInterval);
        healthInterval = null;
      }

      // Stop message router
      messageRouter.stop();

      // Close all sessions
      for (const session of sessionManager.getActiveSessions()) {
        sessionManager.closeSession(session.id);
      }

      // Clear agents
      agents.clear();

      // Disconnect bus client
      if (busClient) {
        await busClient.disconnect();
      }

      // Shutdown gateway
      if (gateway) {
        await gateway.shutdown();
      }

      logger.info("Orchestrator stopped");
    },

    async processMessage(message: NormalizedMessage): Promise<ProcessingResult> {
      totalMessages++;

      if (!modePolicy.allowProcessing) {
        return {
          success: false,
          sessionId: "",
          messageId: message.id,
          error: "System in emergency mode - please try again later",
          allowed: false,
          blocked: true,
          reason: "System in emergency mode",
          durationMs: 0,
        };
      }

      await emitEvent({
        type: "message_received",
        timestamp: Date.now(),
        messageId: message.id,
        data: { channel: message.channel, userId: message.session.channelUserId },
      });

      // Check gateway if enabled
      if (gateway && modePolicy.allowGateway) {
        const gatewayRequest = {
          id: message.id,
          timestamp: message.timestamp,
          channel: message.channel,
          userId: message.session.channelUserId,
          content: message.content.text ?? "",
          metadata: message.metadata,
        };

        const gatewayResult = await gateway.process(gatewayRequest);

        if (gatewayResult.status === "blocked") {
          await emitEvent({
            type: "gateway_blocked",
            timestamp: Date.now(),
            messageId: message.id,
            data: { violations: gatewayResult.violations },
          });

          return {
            success: false,
            sessionId: "",
            messageId: message.id,
            error: "Message blocked by security gateway",
            durationMs: 0,
          };
        }

        if (gatewayResult.status === "rate_limited") {
          await emitEvent({
            type: "rate_limited",
            timestamp: Date.now(),
            messageId: message.id,
            data: { message: gatewayResult.message },
          });

          return {
            success: false,
            sessionId: "",
            messageId: message.id,
            error: gatewayResult.message ?? "Rate limited",
            durationMs: 0,
          };
        }
      }

      // Get or create session
      const session = this.getSessionForMessage(message);

      // Enqueue message for processing
      messageRouter.enqueue(session.id, message);

      // Wait for completion (simplified - in production would use event-based approach)
      return new Promise((resolve) => {
        const checkInterval = setInterval(() => {
          // This is a simplified approach - in production, use proper event handling
          const stats = messageRouter.getStats();
          if (stats.processing === 0 && stats.queued === 0) {
            clearInterval(checkInterval);
            resolve({
              success: true,
              sessionId: session.id,
              messageId: message.id,
              durationMs: Date.now() - message.timestamp,
            });
          }
        }, 100);

        // Timeout after processing timeout
        setTimeout(() => {
          clearInterval(checkInterval);
          resolve({
            success: false,
            sessionId: session.id,
            messageId: message.id,
            error: "Processing timeout",
            durationMs: fullConfig.session.processingTimeoutMs,
          });
        }, fullConfig.session.processingTimeoutMs);
      });
    },

    getSessionForMessage(message: NormalizedMessage): Session {
      return sessionManager.getOrCreateSession(message.session.channelUserId, message.channel, {
        channelAccountId: message.session.channelAccountId,
      });
    },

    async sendResponse(sessionId: string, response: NormalizedMessage): Promise<void> {
      const session = sessionManager.getSession(sessionId);
      if (!session) {
        throw new Error("Session not found");
      }

      logger.info(
        { sessionId, channel: session.channel, messageId: response.id },
        "Sending response"
      );

      // Send via bus to channel bridge
      if (busClient) {
        try {
          // Ensure bus is connected
          if (!busClient.isConnected()) {
            await busClient.connect();
          }

          // Target the appropriate bridge based on channel
          // Bridge names: "bridge:whatsapp", "bridge:discord", "bridge:telegram", etc.
          const bridgeTarget = `bridge:${session.channel}`;

          await busClient.send(
            "message",
            {
              type: "outbound",
              sessionId,
              channel: session.channel,
              message: response,
            },
            bridgeTarget
          );

          logger.debug({ bridgeTarget, messageId: response.id }, "Response sent via bus");
        } catch (error) {
          logger.error(
            { error, sessionId, channel: session.channel },
            "Failed to send response via bus"
          );
          throw error;
        }
      } else {
        // No bus configured - log warning
        logger.warn(
          { sessionId, channel: session.channel },
          "Bus not configured, response not delivered to bridge"
        );
      }
    },

    getSessionManager(): SessionManager {
      return sessionManager;
    },

    getMessageRouter(): MessageRouter {
      return messageRouter;
    },

    getGateway(): Gateway | null {
      return gateway;
    },

    onEvent(handler: OrchestratorEventHandler): () => void {
      eventHandlers.add(handler);
      return () => eventHandlers.delete(handler);
    },

    getStats(): OrchestratorStats {
      const sessionStats = sessionManager.getStats();
      const routerStats = messageRouter.getStats();

      return {
        uptime: Date.now() - startTime,
        activeSessions: sessionStats.activeSessions,
        totalSessions: sessionStats.totalCreated,
        totalMessages,
        messagesProcessed: routerStats.completed,
        messagesFailed: routerStats.failed,
        averageProcessingTimeMs: routerStats.averageProcessingTimeMs,
        queueLength: routerStats.queued,
        memoryUsage: {
          heapUsed: process.memoryUsage().heapUsed,
          heapTotal: process.memoryUsage().heapTotal,
          rss: process.memoryUsage().rss,
        },
      };
    },

    getSystemHealth(): SystemHealth {
      const response: SystemHealth = {
        mode: health.mode,
        components: health.components.map((component) => ({ ...component })),
        lastTransition: health.lastTransition,
      };
      if (health.reason) {
        response.reason = health.reason;
      }
      return response;
    },

    reportComponentHealth(component: ComponentHealth): void {
      const stored: ComponentHealth = {
        name: component.name,
        status: component.status,
        lastCheck: component.lastCheck ?? Date.now(),
      };
      const sanitized = sanitizeHealthError(component.error);
      if (sanitized) {
        stored.error = sanitized;
      }
      manualComponents.set(component.name, stored);
      aggregateHealth();
    },

    setSupervisorStates(states: Map<string, ProcessState> | Record<string, ProcessState>): void {
      supervisorStates.clear();
      if (states instanceof Map) {
        for (const [name, state] of states.entries()) {
          supervisorStates.set(name, state);
        }
      } else {
        for (const [name, state] of Object.entries(states)) {
          supervisorStates.set(name, state);
        }
      }
      aggregateHealth();
    },
  };

  return orchestrator;
}
