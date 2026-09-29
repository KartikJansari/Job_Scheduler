import { Request, Response } from 'express';
import fs from 'fs';
import path from 'path';
import { z } from 'zod';
import { prisma } from '../utils/db.js';
import { googleOAuthService } from '../integrations/google/google.service.js';
import { hashPassword, comparePassword, signToken } from '../utils/crypto.js';
import { config } from '../config/index.js';
import { logger } from '../utils/logger.js';

const loginSchema = z.object({
  email: z.string().email(),
  password: z.string().min(6),
});

const registerSchema = z.object({
  email: z.string().email(),
  password: z.string().min(6),
  name: z.string().min(2),
});

function setAuthCookie(res: Response, token: string) {
  res.cookie('reachinbox_token', token, {
    httpOnly: true,
    secure: config.NODE_ENV === 'production',
    sameSite: config.NODE_ENV === 'production' ? 'none' : 'lax',
    maxAge: 7 * 24 * 60 * 60 * 1000, // 7 days
    path: '/',
  });
}

export class AuthController {
  public async getMe(req: Request, res: Response): Promise<void> {
    if (!req.user) {
      res.status(401).json({ success: false, error: 'Unauthorized' });
      return;
    }

    res.json({
      success: true,
      data: {
        user: req.user,
      },
    });
  }

  public async initiateGoogleAuth(req: Request, res: Response): Promise<void> {
    try {
      if (!googleOAuthService.isConfigured()) {
        logger.warn('Google OAuth requested but GOOGLE_CLIENT_ID / GOOGLE_CLIENT_SECRET are not configured');
        res.redirect(`${config.FRONTEND_URL}/login?error=google_credentials_missing`);
        return;
      }

      const state = Math.random().toString(36).substring(2);
      const url = googleOAuthService.getAuthorizationUrl(state);
      res.redirect(url);
    } catch (error: any) {
      logger.error('Google OAuth initiation failed', { error: error.message });
      res.redirect(`${config.FRONTEND_URL}/login?error=google_auth_failed`);
    }
  }

  public async getGoogleStatus(req: Request, res: Response): Promise<void> {
    res.json({
      success: true,
      data: {
        configured: googleOAuthService.isConfigured(),
        callbackUrl: config.GOOGLE_CALLBACK_URL || 'http://localhost:5000/api/auth/google/callback',
      },
    });
  }

  public async saveGoogleConfig(req: Request, res: Response): Promise<void> {
    const { clientId, clientSecret } = req.body;
    if (!clientId || !clientSecret) {
      res.status(400).json({ success: false, error: 'Both clientId and clientSecret are required.' });
      return;
    }

    try {
      const cleanClientId = clientId.trim();
      const cleanClientSecret = clientSecret.trim();

      process.env.GOOGLE_CLIENT_ID = cleanClientId;
      process.env.GOOGLE_CLIENT_SECRET = cleanClientSecret;
      (config as any).GOOGLE_CLIENT_ID = cleanClientId;
      (config as any).GOOGLE_CLIENT_SECRET = cleanClientSecret;

      // Update in apps/api/.env
      const envPath = path.resolve(process.cwd(), 'apps/api/.env');
      if (fs.existsSync(envPath)) {
        let envContent = fs.readFileSync(envPath, 'utf8');
        envContent = envContent.replace(/GOOGLE_CLIENT_ID=.*/g, `GOOGLE_CLIENT_ID=${cleanClientId}`);
        envContent = envContent.replace(/GOOGLE_CLIENT_SECRET=.*/g, `GOOGLE_CLIENT_SECRET=${cleanClientSecret}`);
        fs.writeFileSync(envPath, envContent, 'utf8');
      }

      googleOAuthService.reconfigure(cleanClientId, cleanClientSecret);

      res.json({
        success: true,
        message: 'Google OAuth configured successfully',
        data: {
          configured: true,
          authUrl: `${config.API_URL}/api/auth/google`,
        },
      });
    } catch (err: any) {
      res.status(500).json({ success: false, error: 'Failed to save Google credentials: ' + err.message });
    }
  }

  public async handleGoogleCallback(req: Request, res: Response): Promise<void> {
    const code = req.query.code as string;
    const errorParam = req.query.error as string;

    if (errorParam) {
      logger.warn('Google OAuth callback returned error param', { error: errorParam });
      res.redirect(`${config.FRONTEND_URL}/login?error=${encodeURIComponent(errorParam)}`);
      return;
    }

    if (!code) {
      res.redirect(`${config.FRONTEND_URL}/login?error=missing_code`);
      return;
    }

    try {
      const profile = await googleOAuthService.getProfileFromCode(code);

      let user = await prisma.user.findFirst({
        where: {
          OR: [{ googleId: profile.googleId }, { email: profile.email }],
        },
      });

      if (!user) {
        user = await prisma.user.create({
          data: {
            googleId: profile.googleId,
            email: profile.email,
            name: profile.name,
            avatarUrl: profile.avatarUrl,
          },
        });
      } else {
        user = await prisma.user.update({
          where: { id: user.id },
          data: {
            googleId: profile.googleId || user.googleId,
            name: user.name || profile.name,
            avatarUrl: profile.avatarUrl || user.avatarUrl,
          },
        });
      }

      // Ensure at least one default sender exists for this user
      const senderCount = await prisma.sender.count({
        where: { userId: user.id },
      });

      if (senderCount === 0) {
        await prisma.sender.create({
          data: {
            userId: user.id,
            email: user.email,
            displayName: user.name,
            hourlyLimit: 200,
            enabled: true,
          },
        });
      }

      const token = signToken({
        userId: user.id,
        email: user.email,
        name: user.name,
        avatarUrl: user.avatarUrl,
      });
      setAuthCookie(res, token);

      res.redirect(`${config.FRONTEND_URL}/dashboard/scheduled?token=${token}&google=1`);
    } catch (error: any) {
      logger.error('Google callback error', { error: error.message });
      res.redirect(`${config.FRONTEND_URL}/login?error=google_auth_failed`);
    }
  }

  public async login(req: Request, res: Response): Promise<void> {
    const { email, password } = loginSchema.parse(req.body);

    let user;
    try {
      user = await prisma.user.findUnique({
        where: { email },
      });
    } catch (dbErr: any) {
      logger.warn('Database offline, using standalone session for login', { error: dbErr?.message });
      const userId = 'usr_' + Buffer.from(email).toString('hex').substring(0, 16);
      const token = signToken({
        userId,
        email,
        name: email.split('@')[0],
      });
      setAuthCookie(res, token);
      res.json({
        success: true,
        data: {
          token,
          user: {
            id: userId,
            name: email.split('@')[0],
            email,
            avatarUrl: null,
          },
        },
      });
      return;
    }

    if (!user || !user.passwordHash) {
      res.status(401).json({
        success: false,
        error: 'Invalid email or password.',
      });
      return;
    }

    const matches = await comparePassword(password, user.passwordHash);
    if (!matches) {
      res.status(401).json({
        success: false,
        error: 'Invalid email or password.',
      });
      return;
    }

    const token = signToken({
      userId: user.id,
      email: user.email,
      name: user.name,
      avatarUrl: user.avatarUrl,
    });
    setAuthCookie(res, token);

    res.json({
      success: true,
      data: {
        token,
        user: {
          id: user.id,
          name: user.name,
          email: user.email,
          avatarUrl: user.avatarUrl,
        },
      },
    });
  }

  public async register(req: Request, res: Response): Promise<void> {
    const { email, password, name } = registerSchema.parse(req.body);

    try {
      const existing = await prisma.user.findUnique({ where: { email } });
      if (existing) {
        res.status(400).json({
          success: false,
          error: 'An account with this email already exists.',
        });
        return;
      }

      const passwordHash = await hashPassword(password);
      const user = await prisma.user.create({
        data: {
          email,
          name,
          passwordHash,
        },
      });

      // Create default sender
      await prisma.sender.create({
        data: {
          userId: user.id,
          email: user.email,
          displayName: user.name,
          hourlyLimit: 200,
          enabled: true,
        },
      });

      const token = signToken({
        userId: user.id,
        email: user.email,
        name: user.name,
        avatarUrl: user.avatarUrl,
      });
      setAuthCookie(res, token);

      res.status(201).json({
        success: true,
        data: {
          token,
          user: {
            id: user.id,
            name: user.name,
            email: user.email,
            avatarUrl: user.avatarUrl,
          },
        },
      });
    } catch (dbErr: any) {
      logger.warn('Database offline, using standalone session for register', { error: dbErr?.message });
      const userId = 'usr_' + Buffer.from(email).toString('hex').substring(0, 16);
      const token = signToken({
        userId,
        email,
        name,
      });
      setAuthCookie(res, token);
      res.status(201).json({
        success: true,
        data: {
          token,
          user: {
            id: userId,
            name,
            email,
            avatarUrl: null,
          },
        },
      });
    }
  }

  public async quickLogin(req: Request, res: Response): Promise<void> {
    const { email, name } = z.object({
      email: z.string().email('Please enter a valid email address'),
      name: z.string().optional(),
    }).parse(req.body);

    const cleanEmail = email.trim().toLowerCase();
    const displayName = name?.trim() || cleanEmail.split('@')[0];

    let user;
    try {
      user = await prisma.user.findFirst({
        where: { email: cleanEmail },
      });

      if (!user) {
        user = await prisma.user.create({
          data: {
            email: cleanEmail,
            name: displayName,
          },
        });
      }

      // Ensure default sender exists for this user
      const senderCount = await prisma.sender.count({
        where: { userId: user.id },
      });

      if (senderCount === 0) {
        await prisma.sender.create({
          data: {
            userId: user.id,
            email: cleanEmail,
            displayName,
            hourlyLimit: 200,
            enabled: true,
          },
        });
      }
    } catch (dbErr: any) {
      logger.warn('Database error during quickLogin, using fallback', { error: dbErr?.message });
      const userId = 'usr_' + Buffer.from(cleanEmail).toString('hex').substring(0, 16);
      user = {
        id: userId,
        email: cleanEmail,
        name: displayName,
        avatarUrl: null,
      } as any;
    }

    const token = signToken({
      userId: user.id,
      email: user.email,
      name: user.name,
      avatarUrl: user.avatarUrl,
    });
    setAuthCookie(res, token);

    res.json({
      success: true,
      data: {
        token,
        user: {
          id: user.id,
          name: user.name,
          email: user.email,
          avatarUrl: user.avatarUrl,
        },
      },
    });
  }

  public async logout(req: Request, res: Response): Promise<void> {
    res.clearCookie('reachinbox_token', { path: '/' });
    res.json({
      success: true,
      message: 'Logged out successfully.',
    });
  }
}

export const authController = new AuthController();
