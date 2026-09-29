import { OAuth2Client } from 'google-auth-library';
import { config } from '../../config/index.js';
import { logger } from '../../utils/logger.js';

export interface GoogleUserProfile {
  googleId: string;
  email: string;
  name: string;
  avatarUrl?: string;
}

export class GoogleOAuthService {
  private client: OAuth2Client | null = null;

  constructor() {
    if (config.GOOGLE_CLIENT_ID && config.GOOGLE_CLIENT_SECRET) {
      this.client = new OAuth2Client({
        clientId: config.GOOGLE_CLIENT_ID,
        clientSecret: config.GOOGLE_CLIENT_SECRET,
        redirectUri: config.GOOGLE_CALLBACK_URL,
      });
    }
  }

  public isConfigured(): boolean {
    return Boolean(
      config.GOOGLE_CLIENT_ID &&
      config.GOOGLE_CLIENT_SECRET &&
      !config.GOOGLE_CLIENT_ID.includes('your-google-client-id') &&
      !config.GOOGLE_CLIENT_SECRET.includes('your-google-client-secret')
    );
  }

  public getAuthorizationUrl(state?: string): string {
    if (!this.client) {
      throw new Error(
        'Google OAuth is not configured. Please supply GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET in .env'
      );
    }

    return this.client.generateAuthUrl({
      access_type: 'offline',
      scope: ['openid', 'email', 'profile'],
      prompt: 'consent',
      state,
    });
  }

  public async getProfileFromCode(code: string): Promise<GoogleUserProfile> {
    if (!this.client) {
      throw new Error('Google OAuth client not configured');
    }

    try {
      const { tokens } = await this.client.getToken(code);
      this.client.setCredentials(tokens);

      if (!tokens.id_token) {
        throw new Error('Missing ID token from Google OAuth response');
      }

      const ticket = await this.client.verifyIdToken({
        idToken: tokens.id_token,
        audience: config.GOOGLE_CLIENT_ID,
      });

      const payload = ticket.getPayload();
      if (!payload || !payload.email || !payload.sub) {
        throw new Error('Invalid ID token payload from Google');
      }

      return {
        googleId: payload.sub,
        email: payload.email,
        name: payload.name || payload.email.split('@')[0],
        avatarUrl: payload.picture,
      };
    } catch (error) {
      logger.error('Failed to authenticate with Google code', { error: String(error) });
      throw error;
    }
  }
}

export const googleOAuthService = new GoogleOAuthService();
