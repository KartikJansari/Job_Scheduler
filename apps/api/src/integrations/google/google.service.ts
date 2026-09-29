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

  private getClient(): OAuth2Client | null {
    const clientId = config.GOOGLE_CLIENT_ID || process.env.GOOGLE_CLIENT_ID || '';
    const clientSecret = config.GOOGLE_CLIENT_SECRET || process.env.GOOGLE_CLIENT_SECRET || '';
    const redirectUri = config.GOOGLE_CALLBACK_URL || process.env.GOOGLE_CALLBACK_URL || 'http://localhost:5000/api/auth/google/callback';

    if (!clientId || !clientSecret || clientId.includes('your-google-client-id') || clientSecret.includes('your-google-client-secret')) {
      return null;
    }

    if (!this.client) {
      this.client = new OAuth2Client({
        clientId,
        clientSecret,
        redirectUri,
      });
    }

    return this.client;
  }

  public isConfigured(): boolean {
    return this.getClient() !== null;
  }

  public reconfigure(clientId: string, clientSecret: string): void {
    const redirectUri = config.GOOGLE_CALLBACK_URL || process.env.GOOGLE_CALLBACK_URL || 'http://localhost:5000/api/auth/google/callback';
    this.client = new OAuth2Client({
      clientId,
      clientSecret,
      redirectUri,
    });
  }

  public getAuthorizationUrl(state?: string): string {
    const client = this.getClient();
    if (!client) {
      throw new Error(
        'Google OAuth is not configured. Please supply GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET in .env'
      );
    }

    return client.generateAuthUrl({
      access_type: 'offline',
      scope: ['openid', 'email', 'profile'],
      prompt: 'consent',
      state,
    });
  }

  public async getProfileFromCode(code: string): Promise<GoogleUserProfile> {
    const client = this.getClient();
    if (!client) {
      throw new Error('Google OAuth client not configured');
    }

    try {
      const { tokens } = await client.getToken(code);
      client.setCredentials(tokens);

      if (!tokens.id_token) {
        throw new Error('Missing ID token from Google OAuth response');
      }

      const ticket = await client.verifyIdToken({
        idToken: tokens.id_token,
        audience: config.GOOGLE_CLIENT_ID || process.env.GOOGLE_CLIENT_ID,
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
