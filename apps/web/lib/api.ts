import axios from 'axios';

const API_BASE_URL = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:5000';

export const apiClient = axios.create({
  baseURL: `${API_BASE_URL}/api`,
  withCredentials: true,
  headers: {
    'Content-Type': 'application/json',
  },
});

apiClient.interceptors.request.use((reqConfig) => {
  if (typeof window !== 'undefined') {
    let token = localStorage.getItem('reachinbox_token');
    if (!token) {
      try {
        const params = new URLSearchParams(window.location.search);
        const urlToken = params.get('token');
        if (urlToken) {
          token = urlToken;
          localStorage.setItem('reachinbox_token', urlToken);
        }
      } catch {}
    }
    if (token && reqConfig.headers) {
      reqConfig.headers.Authorization = `Bearer ${token}`;
    }
  }
  return reqConfig;
});

export interface User {
  id: string;
  email: string;
  name: string;
  avatarUrl?: string | null;
}

export interface Sender {
  id: string;
  userId: string;
  email: string;
  displayName: string;
  hourlyLimit: number;
  enabled: boolean;
}

export interface ScheduledEmail {
  id: string;
  campaignId: string;
  userId: string;
  senderId: string;
  recipient: string;
  subject: string;
  body: string;
  scheduledAt: string;
  status: 'SCHEDULED' | 'PROCESSING' | 'SENT' | 'FAILED' | 'RESCHEDULED';
  sentAt?: string | null;
  failedAt?: string | null;
  failureReason?: string | null;
  previewUrl?: string | null;
  bullJobId?: string | null;
  idempotencyKey: string;
  attemptCount: number;
  createdAt: string;
  sender?: Sender;
}

export interface EmailCounts {
  scheduled: number;
  sent: number;
}

export interface CampaignPayload {
  senderId: string;
  subject: string;
  body: string;
  recipients: string[];
  startTime?: string | null;
  delayBetweenEmails?: number;
  hourlyLimit?: number;
}

export const api = {
  auth: {
    getMe: async () => {
      const res = await apiClient.get<{ success: boolean; data: { user: User } }>('/auth/me');
      return res.data.data.user;
    },
    login: async (email: string, password: string) => {
      const res = await apiClient.post<{ success: boolean; data: { user: User; token: string } }>('/auth/login', {
        email,
        password,
      });
      if (typeof window !== 'undefined' && res.data.data?.token) {
        localStorage.setItem('reachinbox_token', res.data.data.token);
      }
      return res.data.data;
    },
    register: async (email: string, password: string, name: string) => {
      const res = await apiClient.post<{ success: boolean; data: { user: User; token: string } }>('/auth/register', {
        email,
        password,
        name,
      });
      if (typeof window !== 'undefined' && res.data.data?.token) {
        localStorage.setItem('reachinbox_token', res.data.data.token);
      }
      return res.data.data;
    },
    quickLogin: async (email: string, name?: string) => {
      const res = await apiClient.post<{ success: boolean; data: { user: User; token: string } }>('/auth/quick-login', {
        email,
        name,
      });
      if (typeof window !== 'undefined' && res.data.data?.token) {
        localStorage.setItem('reachinbox_token', res.data.data.token);
      }
      return res.data.data;
    },
    logout: async () => {
      if (typeof window !== 'undefined') {
        localStorage.removeItem('reachinbox_token');
      }
      try {
        await apiClient.post('/auth/logout');
      } catch {}
    },
    getGoogleAuthUrl: () => `${API_BASE_URL}/api/auth/google`,
    getGoogleStatus: async () => {
      const res = await apiClient.get<{ success: boolean; data: { configured: boolean; callbackUrl: string } }>(
        '/auth/google/status'
      );
      return res.data.data;
    },
    saveGoogleConfig: async (clientId: string, clientSecret: string) => {
      const res = await apiClient.post<{ success: boolean; message: string; data: any }>('/auth/google/config', {
        clientId,
        clientSecret,
      });
      return res.data;
    },
  },

  emails: {
    getScheduled: async (page = 1, limit = 50) => {
      const res = await apiClient.get<{ success: boolean; data: ScheduledEmail[]; meta: any }>(
        `/emails/scheduled?page=${page}&limit=${limit}`
      );
      return res.data;
    },
    getSent: async (page = 1, limit = 50) => {
      const res = await apiClient.get<{ success: boolean; data: ScheduledEmail[]; meta: any }>(
        `/emails/sent?page=${page}&limit=${limit}`
      );
      return res.data;
    },
    getCounts: async () => {
      const res = await apiClient.get<{ success: boolean; data: EmailCounts }>('/emails/counts');
      return res.data.data;
    },
    getById: async (id: string) => {
      const res = await apiClient.get<{ success: boolean; data: ScheduledEmail }>(`/emails/${id}`);
      return res.data.data;
    },
    search: async (query: string) => {
      const res = await apiClient.get<{ success: boolean; data: any[] }>(
        `/emails/search?q=${encodeURIComponent(query)}`
      );
      return res.data.data;
    },
  },

  campaigns: {
    create: async (payload: CampaignPayload) => {
      const res = await apiClient.post<{ success: boolean; data: any }>('/campaigns', payload);
      return res.data.data;
    },
    getAll: async () => {
      const res = await apiClient.get<{ success: boolean; data: any[] }>('/campaigns');
      return res.data.data;
    },
  },

  senders: {
    getAll: async () => {
      const res = await apiClient.get<{ success: boolean; data: Sender[] }>('/senders');
      return res.data.data;
    },
    create: async (data: { email: string; displayName: string; hourlyLimit?: number }) => {
      const res = await apiClient.post<{ success: boolean; data: Sender }>('/senders', data);
      return res.data.data;
    },
  },

  upload: {
    parseLeads: async (file: File) => {
      const formData = new FormData();
      formData.append('file', file);
      const res = await apiClient.post<{ success: boolean; data: { count: number; emails: string[]; filename: string } }>(
        '/upload/leads',
        formData,
        {
          headers: { 'Content-Type': 'multipart/form-data' },
        }
      );
      return res.data.data;
    },
  },

  slack: {
    getStatus: async () => {
      const res = await apiClient.get<{ success: boolean; data: { connected: boolean; teamName?: string; channelName?: string } }>(
        '/slack/status'
      );
      return res.data.data;
    },
    disconnect: async () => {
      const res = await apiClient.post('/slack/disconnect');
      return res.data;
    },
    getConnectUrl: () => `${API_BASE_URL}/api/slack/connect`,
  },
};
