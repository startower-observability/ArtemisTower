/**
 * @artemis/bus
 *
 * IPC message bus for cross-process communication.
 * Uses Unix Sockets on Linux/macOS and Named Pipes on Windows.
 */

export { createMessageBus, type MessageBus, type MessageBusOptions } from "./bus.js";
export {
  type BusMessage,
  type BusMessageType,
  type MessageHandler,
  BusMessageSchema,
} from "./types.js";
export { createClient, type BusClient } from "./client.js";
export { createServer, type BusServer } from "./server.js";
