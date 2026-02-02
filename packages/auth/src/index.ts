/**
 * @artemis/auth
 *
 * Authentication providers for LLM APIs.
 * Supports API keys and OAuth (Antigravity).
 */

export { createAuthService, type AuthService, type AuthServiceOptions } from "./service.js";
export {
  type AuthProfile,
  type ApiKeyProfile,
  type OAuthProfile,
  type LLMProvider,
  AuthProfileSchema,
} from "./types.js";
export { createAntigravityAuth, type AntigravityAuthOptions } from "./antigravity.js";
