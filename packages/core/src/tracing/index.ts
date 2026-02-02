/**
 * @artemis/core - OpenTelemetry Tracing
 *
 * Provides standardized distributed tracing for all ArtemisTower services.
 * Includes correlation ID generation and propagation helpers.
 */

import { randomUUID } from "node:crypto";
import {
  type Context,
  type Span,
  type SpanAttributes,
  SpanStatusCode,
  type TextMapGetter,
  type TextMapSetter,
  type Tracer,
  context,
  propagation,
  trace,
} from "@opentelemetry/api";
import { OTLPTraceExporter } from "@opentelemetry/exporter-trace-otlp-http";
import { Resource } from "@opentelemetry/resources";
import { NodeSDK } from "@opentelemetry/sdk-node";
import {
  BatchSpanProcessor,
  type Sampler,
  type SpanProcessor,
} from "@opentelemetry/sdk-trace-base";
import {
  SEMRESATTRS_DEPLOYMENT_ENVIRONMENT,
  SEMRESATTRS_SERVICE_NAME,
  SEMRESATTRS_SERVICE_VERSION,
} from "@opentelemetry/semantic-conventions";

const DEFAULT_OTLP_ENDPOINT = "http://localhost:4318/v1/traces";
const DEFAULT_TRACER_NAME = "@artemis/core";

type HeaderCarrier = Record<string, string | string[] | undefined> | Headers;

/**
 * Header used for correlation ID propagation.
 */
export const CORRELATION_ID_HEADER = "x-correlation-id";

/**
 * Configuration options for tracing initialization.
 */
export interface TracingConfig {
  otlpEndpoint?: string;
  serviceVersion?: string;
  environment?: string;
  resourceAttributes?: Record<string, string>;
  sampler?: Sampler;
  spanProcessor?: SpanProcessor;
}

/**
 * Initialize an OpenTelemetry tracer for a service.
 */
export function createTracer(serviceName: string, config: TracingConfig = {}): Tracer {
  const exporter = new OTLPTraceExporter({
    url: config.otlpEndpoint ?? DEFAULT_OTLP_ENDPOINT,
  });

  const resource = Resource.default().merge(
    new Resource({
      [SEMRESATTRS_SERVICE_NAME]: serviceName,
      [SEMRESATTRS_SERVICE_VERSION]: config.serviceVersion,
      [SEMRESATTRS_DEPLOYMENT_ENVIRONMENT]: config.environment,
      ...config.resourceAttributes,
    })
  );

  const spanProcessor = config.spanProcessor ?? new BatchSpanProcessor(exporter);

  const sdk = new NodeSDK({
    resource,
    sampler: config.sampler,
    spanProcessor,
  });

  void sdk.start();

  return trace.getTracer(serviceName);
}

/**
 * Create a span around an operation using the default tracer.
 */
export async function createSpan<T>(
  name: string,
  fn: (span: Span) => T | Promise<T>,
  attributes: SpanAttributes = {}
): Promise<T> {
  const tracer = trace.getTracer(DEFAULT_TRACER_NAME);
  return withSpan(tracer, name, attributes, fn);
}

/**
 * Wrap an async operation in a span using a provided tracer.
 */
export async function withSpan<T>(
  tracer: Tracer,
  name: string,
  attributes: SpanAttributes | undefined,
  fn: (span: Span) => T | Promise<T>
): Promise<T> {
  const spanAttributes = attributes ?? {};

  return tracer.startActiveSpan(name, { attributes: spanAttributes }, async (span: Span) => {
    try {
      const result = await fn(span);
      span.setStatus({ code: SpanStatusCode.OK });
      return result;
    } catch (error) {
      span.recordException(error as Error);
      span.setStatus({
        code: SpanStatusCode.ERROR,
        message: error instanceof Error ? error.message : "Unknown error",
      });
      throw error;
    } finally {
      span.end();
    }
  });
}

/**
 * Generate a new correlation ID.
 */
export function generateCorrelationId(): string {
  return randomUUID();
}

/**
 * Extract a correlation ID from HTTP headers.
 */
export function extractCorrelationId(headers: HeaderCarrier): string | undefined {
  return getHeaderValue(headers, CORRELATION_ID_HEADER);
}

/**
 * Inject a correlation ID into HTTP headers.
 */
export function injectCorrelationId(headers: HeaderCarrier, id: string): void {
  setHeaderValue(headers, CORRELATION_ID_HEADER, id);
}

/**
 * Inject the active context into a carrier.
 */
export function injectContext(carrier: HeaderCarrier, ctx: Context = context.active()): void {
  propagation.inject(ctx, carrier, headerSetter);
}

/**
 * Extract a context from a carrier.
 */
export function extractContext(carrier: HeaderCarrier, ctx: Context = context.active()): Context {
  return propagation.extract(ctx, carrier, headerGetter);
}

const headerSetter: TextMapSetter<HeaderCarrier> = {
  set(carrier: HeaderCarrier, key: string, value: string) {
    setHeaderValue(carrier, key, value);
  },
};

const headerGetter: TextMapGetter<HeaderCarrier> = {
  get(carrier: HeaderCarrier, key: string) {
    return getHeaderValue(carrier, key);
  },
  keys(carrier: HeaderCarrier) {
    if (carrier instanceof Headers) {
      return Array.from(carrier.keys());
    }
    return Object.keys(carrier);
  },
};

function getHeaderValue(carrier: HeaderCarrier, key: string): string | undefined {
  if (carrier instanceof Headers) {
    return carrier.get(key) ?? undefined;
  }

  const direct = carrier[key];
  if (typeof direct === "string") {
    return direct;
  }
  if (Array.isArray(direct)) {
    return direct[0];
  }

  const normalizedKey = key.toLowerCase();
  for (const [headerKey, value] of Object.entries(carrier)) {
    if (headerKey.toLowerCase() === normalizedKey) {
      if (typeof value === "string") {
        return value;
      }
      if (Array.isArray(value)) {
        return value[0];
      }
      return undefined;
    }
  }

  return undefined;
}

function setHeaderValue(carrier: HeaderCarrier, key: string, value: string): void {
  if (carrier instanceof Headers) {
    carrier.set(key, value);
    return;
  }

  carrier[key] = value;
}
