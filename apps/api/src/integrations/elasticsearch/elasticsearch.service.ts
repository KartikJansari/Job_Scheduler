import { Client } from '@elastic/elasticsearch';
import { config } from '../../config/index.js';
import { logger } from '../../utils/logger.js';
import { prisma } from '../../utils/db.js';

export interface EmailDocument {
  id: string;
  recipient: string;
  sender: string;
  subject: string;
  body: string;
  status: string;
  scheduledAt: string;
  sentAt?: string | null;
  campaignId: string;
  userId: string;
  previewUrl?: string | null;
}

export class ElasticsearchService {
  private client: Client | null = null;
  private isAvailable: boolean = false;
  private readonly indexName: string = config.ELASTICSEARCH_INDEX;

  constructor() {
    this.initClient();
  }

  private initClient(): void {
    try {
      this.client = new Client({
        node: config.ELASTICSEARCH_URL,
        maxRetries: 3,
        requestTimeout: 5000,
      });
    } catch (error) {
      logger.error('Failed to instantiate Elasticsearch client', { error: String(error) });
      this.client = null;
    }
  }

  public async initializeIndex(): Promise<void> {
    if (!this.client) return;

    try {
      const exists = await this.client.indices.exists({ index: this.indexName });
      if (!exists) {
        await this.client.indices.create({
          index: this.indexName,
          mappings: {
            properties: {
              id: { type: 'keyword' },
              recipient: { type: 'text', fields: { keyword: { type: 'keyword' } } },
              sender: { type: 'text', fields: { keyword: { type: 'keyword' } } },
              subject: { type: 'text' },
              body: { type: 'text' },
              status: { type: 'keyword' },
              scheduledAt: { type: 'date' },
              sentAt: { type: 'date' },
              campaignId: { type: 'keyword' },
              userId: { type: 'keyword' },
              previewUrl: { type: 'keyword' },
            },
          },
        });
        logger.info(`Elasticsearch index created: ${this.indexName}`);
      }
      this.isAvailable = true;
    } catch (error) {
      this.isAvailable = false;
      logger.warn('Elasticsearch is not reachable, using fallback mode', { error: String(error) });
    }
  }

  public async indexEmail(doc: EmailDocument): Promise<void> {
    if (!this.client) return;

    try {
      await this.client.index({
        index: this.indexName,
        id: doc.id,
        document: doc,
        refresh: 'wait_for',
      });
      logger.debug('Indexed email into Elasticsearch', { id: doc.id });
    } catch (error) {
      logger.error('Failed to index email into Elasticsearch', { id: doc.id, error: String(error) });
    }
  }

  public async updateEmailStatus(id: string, status: string, sentAt?: Date | null, previewUrl?: string | null): Promise<void> {
    if (!this.client) return;

    try {
      await this.client.update({
        index: this.indexName,
        id,
        doc: {
          status,
          ...(sentAt ? { sentAt: sentAt.toISOString() } : {}),
          ...(previewUrl ? { previewUrl } : {}),
        },
        refresh: 'wait_for',
      });
      logger.debug('Updated email status in Elasticsearch', { id, status });
    } catch (error) {
      logger.error('Failed to update email status in Elasticsearch', { id, error: String(error) });
    }
  }

  public async searchEmails(
    userId: string,
    query: string,
    limit = 50
  ): Promise<EmailDocument[]> {
    if (!this.client) {
      return this.fallbackSearch(userId, query, limit);
    }

    try {
      const response = await this.client.search<EmailDocument>({
        index: this.indexName,
        size: limit,
        query: {
          bool: {
            filter: [{ term: { userId } }],
            must: [
              {
                multi_match: {
                  query,
                  fields: ['recipient^3', 'sender^2', 'subject^2', 'body', 'status'],
                  fuzziness: 'AUTO',
                },
              },
            ],
          },
        },
      });

      return response.hits.hits
        .map((hit: any) => hit._source)
        .filter((doc): doc is EmailDocument => Boolean(doc));
    } catch (error) {
      logger.warn('Elasticsearch search error, falling back to database', { error: String(error) });
      return this.fallbackSearch(userId, query, limit);
    }
  }

  private async fallbackSearch(userId: string, query: string, limit = 50): Promise<EmailDocument[]> {
    const emails = await prisma.scheduledEmail.findMany({
      where: {
        userId,
        OR: [
          { recipient: { contains: query, mode: 'insensitive' } },
          { subject: { contains: query, mode: 'insensitive' } },
          { body: { contains: query, mode: 'insensitive' } },
          { sender: { email: { contains: query, mode: 'insensitive' } } },
          { sender: { displayName: { contains: query, mode: 'insensitive' } } },
        ],
      },
      include: { sender: true },
      take: limit,
      orderBy: { createdAt: 'desc' },
    });

    return emails.map((e: any) => ({
      id: e.id,
      recipient: e.recipient,
      sender: e.sender?.email || '',
      subject: e.subject,
      body: e.body,
      status: e.status,
      scheduledAt: e.scheduledAt instanceof Date ? e.scheduledAt.toISOString() : String(e.scheduledAt),
      sentAt: e.sentAt ? (e.sentAt instanceof Date ? e.sentAt.toISOString() : String(e.sentAt)) : null,
      campaignId: e.campaignId,
      userId: e.userId,
      previewUrl: e.previewUrl,
    }));
  }

  public async checkHealth(): Promise<boolean> {
    if (!this.client) return false;
    try {
      const health = await this.client.cluster.health();
      return health.status === 'green' || health.status === 'yellow';
    } catch {
      return false;
    }
  }
}

export const elasticsearchService = new ElasticsearchService();
