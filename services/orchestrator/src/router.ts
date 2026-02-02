/**
 * @artemis/orchestrator - Message Router
 *
 * Routes messages between channels and the agent.
 * Handles message queuing, prioritization, and delivery.
 */

import { randomUUID } from "node:crypto";
import type { NormalizedMessage } from "@artemis/core";
import type {
  OrchestratorEvent,
  OrchestratorEventHandler,
  ProcessingResult,
  QueuedMessage,
} from "./types.js";

export interface MessageRouter {
  /**
   * Enqueue a message for processing
   */
  enqueue(sessionId: string, message: NormalizedMessage, priority?: number): QueuedMessage;

  /**
   * Get next message to process
   */
  dequeue(): QueuedMessage | undefined;

  /**
   * Mark message as completed
   */
  complete(messageId: string, result: ProcessingResult): void;

  /**
   * Mark message as failed (will retry if attempts remain)
   */
  fail(messageId: string, error: string): boolean;

  /**
   * Get queue length
   */
  getQueueLength(): number;

  /**
   * Get messages for a session
   */
  getSessionMessages(sessionId: string): QueuedMessage[];

  /**
   * Clear session messages
   */
  clearSessionMessages(sessionId: string): number;

  /**
   * Subscribe to router events
   */
  onEvent(handler: OrchestratorEventHandler): () => void;

  /**
   * Set message handler
   */
  setHandler(handler: MessageHandler): void;

  /**
   * Start processing messages
   */
  start(): void;

  /**
   * Stop processing messages
   */
  stop(): void;

  /**
   * Get router statistics
   */
  getStats(): RouterStats;
}

export type MessageHandler = (
  message: NormalizedMessage,
  sessionId: string
) => Promise<ProcessingResult>;

export interface RouterStats {
  queued: number;
  processing: number;
  completed: number;
  failed: number;
  averageWaitTimeMs: number;
  averageProcessingTimeMs: number;
}

export interface RouterConfig {
  maxQueueSize: number;
  maxRetries: number;
  processingConcurrency: number;
  retryDelayMs: number;
}

const DEFAULT_ROUTER_CONFIG: RouterConfig = {
  maxQueueSize: 1000,
  maxRetries: 3,
  processingConcurrency: 5,
  retryDelayMs: 1000,
};

/**
 * Create a message router instance
 */
export function createMessageRouter(config: Partial<RouterConfig> = {}): MessageRouter {
  const fullConfig: RouterConfig = { ...DEFAULT_ROUTER_CONFIG, ...config };

  // Queue storage (priority queue)
  const queue: QueuedMessage[] = [];
  const processing = new Map<string, QueuedMessage>();
  const completed = new Map<string, ProcessingResult>();

  // Event handlers
  const eventHandlers = new Set<OrchestratorEventHandler>();

  // Message handler
  let messageHandler: MessageHandler | null = null;

  // Processing state
  let isRunning = false;
  let processingCount = 0;

  // Statistics
  const stats = {
    totalQueued: 0,
    totalCompleted: 0,
    totalFailed: 0,
    totalWaitTime: 0,
    totalProcessingTime: 0,
  };

  async function emitEvent(event: OrchestratorEvent): Promise<void> {
    for (const handler of eventHandlers) {
      try {
        await handler(event);
      } catch {
        // Ignore handler errors
      }
    }
  }

  function sortQueue(): void {
    // Sort by priority (higher first) then by queued time (older first)
    queue.sort((a, b) => {
      if (a.priority !== b.priority) {
        return b.priority - a.priority;
      }
      return a.queuedAt - b.queuedAt;
    });
  }

  async function processNext(): Promise<void> {
    if (!isRunning || !messageHandler) return;
    if (processingCount >= fullConfig.processingConcurrency) return;
    if (queue.length === 0) return;

    const queued = queue.shift();
    if (!queued) return;

    processingCount++;
    processing.set(queued.id, queued);

    const waitTime = Date.now() - queued.queuedAt;
    stats.totalWaitTime += waitTime;

    await emitEvent({
      type: "message_processing",
      timestamp: Date.now(),
      sessionId: queued.sessionId,
      messageId: queued.id,
      data: { waitTimeMs: waitTime },
    });

    try {
      const startTime = Date.now();
      const result = await messageHandler(queued.message, queued.sessionId);
      const processingTime = Date.now() - startTime;

      stats.totalProcessingTime += processingTime;

      if (result.success) {
        router.complete(queued.id, result);
      } else {
        router.fail(queued.id, result.error ?? "Unknown error");
      }
    } catch (error) {
      router.fail(queued.id, error instanceof Error ? error.message : "Processing error");
    } finally {
      processingCount--;
      processing.delete(queued.id);

      // Process next message
      if (isRunning) {
        setImmediate(() => processNext());
      }
    }
  }

  const router: MessageRouter = {
    enqueue(sessionId: string, message: NormalizedMessage, priority = 0): QueuedMessage {
      if (queue.length >= fullConfig.maxQueueSize) {
        throw new Error("Message queue is full");
      }

      const queued: QueuedMessage = {
        id: randomUUID(),
        sessionId,
        message,
        priority,
        queuedAt: Date.now(),
        attempts: 0,
        maxAttempts: fullConfig.maxRetries,
      };

      queue.push(queued);
      sortQueue();
      stats.totalQueued++;

      emitEvent({
        type: "message_queued",
        timestamp: Date.now(),
        sessionId,
        messageId: queued.id,
        data: { priority, queueLength: queue.length },
      });

      // Trigger processing
      if (isRunning) {
        setImmediate(() => processNext());
      }

      return queued;
    },

    dequeue(): QueuedMessage | undefined {
      return queue.shift();
    },

    complete(messageId: string, result: ProcessingResult): void {
      const queued = processing.get(messageId);
      processing.delete(messageId);
      completed.set(messageId, result);
      stats.totalCompleted++;

      emitEvent({
        type: "message_completed",
        timestamp: Date.now(),
        sessionId: queued?.sessionId ?? "",
        messageId,
        data: { durationMs: result.durationMs },
      });
    },

    fail(messageId: string, error: string): boolean {
      const queued = processing.get(messageId);
      if (!queued) return false;

      processing.delete(messageId);
      queued.attempts++;

      // Check if should retry
      if (queued.attempts < queued.maxAttempts) {
        // Re-queue with delay
        setTimeout(() => {
          queue.push(queued);
          sortQueue();

          if (isRunning) {
            setImmediate(() => processNext());
          }
        }, fullConfig.retryDelayMs * queued.attempts);

        return true;
      }

      // Max retries reached
      stats.totalFailed++;

      emitEvent({
        type: "message_failed",
        timestamp: Date.now(),
        sessionId: queued.sessionId,
        messageId,
        data: { error, attempts: queued.attempts },
      });

      return false;
    },

    getQueueLength(): number {
      return queue.length;
    },

    getSessionMessages(sessionId: string): QueuedMessage[] {
      return queue.filter((q) => q.sessionId === sessionId);
    },

    clearSessionMessages(sessionId: string): number {
      const before = queue.length;
      const remaining = queue.filter((q) => q.sessionId !== sessionId);
      queue.length = 0;
      queue.push(...remaining);
      return before - remaining.length;
    },

    onEvent(handler: OrchestratorEventHandler): () => void {
      eventHandlers.add(handler);
      return () => eventHandlers.delete(handler);
    },

    setHandler(handler: MessageHandler): void {
      messageHandler = handler;
    },

    start(): void {
      isRunning = true;
      // Start processing any queued messages
      for (let i = 0; i < fullConfig.processingConcurrency; i++) {
        setImmediate(() => processNext());
      }
    },

    stop(): void {
      isRunning = false;
    },

    getStats(): RouterStats {
      const totalProcessed = stats.totalCompleted + stats.totalFailed;
      return {
        queued: queue.length,
        processing: processing.size,
        completed: stats.totalCompleted,
        failed: stats.totalFailed,
        averageWaitTimeMs: totalProcessed > 0 ? stats.totalWaitTime / totalProcessed : 0,
        averageProcessingTimeMs:
          totalProcessed > 0 ? stats.totalProcessingTime / totalProcessed : 0,
      };
    },
  };

  return router;
}
