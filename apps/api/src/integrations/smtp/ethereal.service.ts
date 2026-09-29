import nodemailer, { Transporter } from 'nodemailer';
import { config } from '../../config/index.js';
import { logger } from '../../utils/logger.js';

export interface SendMailOptions {
  from: string;
  to: string;
  subject: string;
  body: string;
  displayName?: string;
}

export interface SendMailResult {
  success: boolean;
  messageId: string;
  previewUrl: string | null;
}

export class EtherealService {
  private transporter: Transporter | null = null;
  private initializingPromise: Promise<Transporter> | null = null;

  public async getTransporter(): Promise<Transporter> {
    if (this.transporter) {
      return this.transporter;
    }

    if (this.initializingPromise) {
      return this.initializingPromise;
    }

    this.initializingPromise = (async () => {
      try {
        if (config.ETHEREAL_USER && config.ETHEREAL_PASS) {
          this.transporter = nodemailer.createTransport({
            host: 'smtp.ethereal.email',
            port: 587,
            secure: false,
            auth: {
              user: config.ETHEREAL_USER,
              pass: config.ETHEREAL_PASS,
            },
          });
          logger.info('Using configured Ethereal SMTP credentials');
        } else {
          logger.info('Generating new Ethereal test account...');
          const testAccount = await nodemailer.createTestAccount();
          this.transporter = nodemailer.createTransport({
            host: 'smtp.ethereal.email',
            port: 587,
            secure: false,
            auth: {
              user: testAccount.user,
              pass: testAccount.pass,
            },
          });
          logger.info('Ethereal test account generated', { user: testAccount.user });
        }

        return this.transporter;
      } catch (error) {
        logger.error('Failed to initialize Ethereal transporter', { error: String(error) });
        this.initializingPromise = null;
        throw error;
      }
    })();

    return this.initializingPromise;
  }

  public async sendEmail(options: SendMailOptions): Promise<SendMailResult> {
    const transporter = await this.getTransporter();

    const formattedFrom = options.displayName
      ? `"${options.displayName}" <${options.from}>`
      : options.from;

    const info = await transporter.sendMail({
      from: formattedFrom,
      to: options.to,
      subject: options.subject,
      text: options.body.replace(/<[^>]*>?/gm, ''), // plain text fallback
      html: options.body,
    });

    const previewUrl = nodemailer.getTestMessageUrl(info) || null;

    logger.info('Email sent successfully via Ethereal', {
      messageId: info.messageId,
      previewUrl,
      to: options.to,
    });

    return {
      success: true,
      messageId: info.messageId,
      previewUrl,
    };
  }
}

export const etherealService = new EtherealService();
