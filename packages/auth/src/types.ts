/**
 * Auth types and schemas
 */

import { z } from "zod";

export const LLMProviderSchema = z.enum(["openai", "anthropic", "google", "antigravity"]);
export type LLMProvider = z.infer<typeof LLMProviderSchema>;

export const AuthMethodSchema = z.enum(["api-key", "oauth"]);
export type AuthMethod = z.infer<typeof AuthMethodSchema>;

export const BaseAuthProfileSchema = z.object({
  id: z.string().min(1),
  provider: LLMProviderSchema,
  method: AuthMethodSchema,
  createdAt: z.number().int().positive(),
  expiresAt: z.number().int().positive().optional(),
  isDefault: z.boolean().default(false),
});

export const ApiKeyProfileSchema = BaseAuthProfileSchema.extend({
  method: z.literal("api-key"),
});

export const OAuthProfileSchema = BaseAuthProfileSchema.extend({
  method: z.literal("oauth"),
  email: z.string().email().optional(),
  projectId: z.string().optional(),
  accessTokenExpiresAt: z.number().int().positive().optional(),
});

export const AuthProfileSchema = z.discriminatedUnion("method", [
  ApiKeyProfileSchema,
  OAuthProfileSchema,
]);

export type AuthProfile = z.infer<typeof AuthProfileSchema>;
export type ApiKeyProfile = z.infer<typeof ApiKeyProfileSchema>;
export type OAuthProfile = z.infer<typeof OAuthProfileSchema>;

// Vault key patterns
export const VAULT_KEYS = {
  apiKey: (profileId: string) => `auth:${profileId}:api-key`,
  accessToken: (profileId: string) => `auth:${profileId}:access-token`,
  refreshToken: (profileId: string) => `auth:${profileId}:refresh-token`,
  profiles: () => "auth:profiles",
} as const;
