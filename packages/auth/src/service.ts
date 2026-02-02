/**
 * Auth service - manages authentication profiles
 */

import type { VaultService } from "@artemis/vault";
import {
  type AntigravityAuthOptions,
  createAntigravityAuth,
  refreshAntigravityToken,
} from "./antigravity.js";
import {
  type ApiKeyProfile,
  type AuthProfile,
  AuthProfileSchema,
  type LLMProvider,
  type OAuthProfile,
  VAULT_KEYS,
} from "./types.js";

export interface AuthServiceOptions {
  vault: VaultService;
}

export interface AuthService {
  /** Login with API key */
  loginWithApiKey(provider: LLMProvider, apiKey: string): Promise<ApiKeyProfile>;
  /** Login with Antigravity OAuth */
  loginWithAntigravity(options: AntigravityAuthOptions): Promise<OAuthProfile>;
  /** Logout (remove profile) */
  logout(profileId: string): Promise<void>;
  /** Get a profile by ID */
  getProfile(profileId: string): Promise<AuthProfile | null>;
  /** List all profiles */
  listProfiles(): Promise<AuthProfile[]>;
  /** Get profiles for a specific provider */
  getProfilesByProvider(provider: LLMProvider): Promise<AuthProfile[]>;
  /** Get the default profile for a provider */
  getDefaultProfile(provider: LLMProvider): Promise<AuthProfile | null>;
  /** Set a profile as default for its provider */
  setDefaultProfile(profileId: string): Promise<void>;
  /** Get access token for a profile (refreshes if needed for OAuth) */
  getAccessToken(profileId: string): Promise<string | null>;
  /** Check if a profile's token is expired */
  isTokenExpired(profileId: string): Promise<boolean>;
}

export function createAuthService(options: AuthServiceOptions): AuthService {
  const { vault } = options;

  async function loadProfiles(): Promise<AuthProfile[]> {
    const json = await vault.get(VAULT_KEYS.profiles());
    if (!json) return [];

    try {
      const parsed = JSON.parse(json);
      if (!Array.isArray(parsed)) return [];
      return parsed
        .map((p: unknown) => {
          const result = AuthProfileSchema.safeParse(p);
          return result.success ? result.data : null;
        })
        .filter((p): p is AuthProfile => p !== null);
    } catch {
      return [];
    }
  }

  async function saveProfiles(profiles: AuthProfile[]): Promise<void> {
    await vault.set(VAULT_KEYS.profiles(), JSON.stringify(profiles));
  }

  return {
    async loginWithApiKey(provider: LLMProvider, apiKey: string): Promise<ApiKeyProfile> {
      const profileId = `${provider}:api-key:${Date.now()}`;

      const profile: ApiKeyProfile = {
        id: profileId,
        provider,
        method: "api-key",
        createdAt: Date.now(),
        isDefault: false,
      };

      // Store API key in vault
      await vault.set(VAULT_KEYS.apiKey(profileId), apiKey);

      // Add to profiles
      const profiles = await loadProfiles();

      // Set as default if first profile for this provider
      const existingForProvider = profiles.filter((p) => p.provider === provider);
      if (existingForProvider.length === 0) {
        profile.isDefault = true;
      }

      profiles.push(profile);
      await saveProfiles(profiles);

      return profile;
    },

    async loginWithAntigravity(authOptions: AntigravityAuthOptions): Promise<OAuthProfile> {
      const tokens = await createAntigravityAuth(authOptions);

      const profileId = `antigravity:oauth:${tokens.email ?? Date.now()}`;

      const profile: OAuthProfile = {
        id: profileId,
        provider: "antigravity",
        method: "oauth",
        createdAt: Date.now(),
        email: tokens.email,
        projectId: tokens.projectId,
        accessTokenExpiresAt: tokens.expiresAt,
        isDefault: false,
      };

      // Store tokens in vault
      await vault.set(VAULT_KEYS.accessToken(profileId), tokens.accessToken);
      await vault.set(VAULT_KEYS.refreshToken(profileId), tokens.refreshToken);

      // Add to profiles
      const profiles = await loadProfiles();

      // Set as default if first Antigravity profile
      const existingAntigravity = profiles.filter((p) => p.provider === "antigravity");
      if (existingAntigravity.length === 0) {
        profile.isDefault = true;
      }

      profiles.push(profile);
      await saveProfiles(profiles);

      return profile;
    },

    async logout(profileId: string): Promise<void> {
      const profiles = await loadProfiles();
      const profile = profiles.find((p) => p.id === profileId);

      if (!profile) return;

      // Remove credentials from vault
      if (profile.method === "api-key") {
        await vault.delete(VAULT_KEYS.apiKey(profileId));
      } else {
        await vault.delete(VAULT_KEYS.accessToken(profileId));
        await vault.delete(VAULT_KEYS.refreshToken(profileId));
      }

      // Remove from profiles
      const newProfiles = profiles.filter((p) => p.id !== profileId);

      // If this was the default, set another as default
      if (profile.isDefault) {
        const sameProvider = newProfiles.filter((p) => p.provider === profile.provider);
        if (sameProvider[0]) {
          sameProvider[0].isDefault = true;
        }
      }

      await saveProfiles(newProfiles);
    },

    async getProfile(profileId: string): Promise<AuthProfile | null> {
      const profiles = await loadProfiles();
      return profiles.find((p) => p.id === profileId) ?? null;
    },

    async listProfiles(): Promise<AuthProfile[]> {
      return loadProfiles();
    },

    async getProfilesByProvider(provider: LLMProvider): Promise<AuthProfile[]> {
      const profiles = await loadProfiles();
      return profiles.filter((p) => p.provider === provider);
    },

    async getDefaultProfile(provider: LLMProvider): Promise<AuthProfile | null> {
      const profiles = await loadProfiles();
      return profiles.find((p) => p.provider === provider && p.isDefault) ?? null;
    },

    async setDefaultProfile(profileId: string): Promise<void> {
      const profiles = await loadProfiles();
      const profile = profiles.find((p) => p.id === profileId);

      if (!profile) {
        throw new Error(`Profile not found: ${profileId}`);
      }

      // Unset current default for this provider
      for (const p of profiles) {
        if (p.provider === profile.provider) {
          p.isDefault = p.id === profileId;
        }
      }

      await saveProfiles(profiles);
    },

    async getAccessToken(profileId: string): Promise<string | null> {
      const profiles = await loadProfiles();
      const profile = profiles.find((p) => p.id === profileId);

      if (!profile) return null;

      if (profile.method === "api-key") {
        return vault.get(VAULT_KEYS.apiKey(profileId));
      }

      // OAuth - check if token needs refresh
      const oauthProfile = profile as OAuthProfile;
      const expiresAt = oauthProfile.accessTokenExpiresAt ?? 0;

      if (Date.now() > expiresAt) {
        // Token expired, try to refresh
        const refreshToken = await vault.get(VAULT_KEYS.refreshToken(profileId));
        if (!refreshToken) return null;

        try {
          const newTokens = await refreshAntigravityToken(refreshToken);

          // Update profile with new expiry
          oauthProfile.accessTokenExpiresAt = newTokens.expiresAt;
          await saveProfiles(profiles);

          // Store new access token
          await vault.set(VAULT_KEYS.accessToken(profileId), newTokens.accessToken);

          return newTokens.accessToken;
        } catch {
          return null;
        }
      }

      return vault.get(VAULT_KEYS.accessToken(profileId));
    },

    async isTokenExpired(profileId: string): Promise<boolean> {
      const profiles = await loadProfiles();
      const profile = profiles.find((p) => p.id === profileId);

      if (!profile) return true;

      if (profile.method === "api-key") {
        // API keys don't expire
        return false;
      }

      const oauthProfile = profile as OAuthProfile;
      const expiresAt = oauthProfile.accessTokenExpiresAt ?? 0;
      return Date.now() > expiresAt;
    },
  };
}
