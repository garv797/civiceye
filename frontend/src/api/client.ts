import type {
  AnalyticsOverview,
  AnalyzeResponse,
  Complaint,
  ComplaintCategory,
  ComplaintSeverity,
  ComplaintStatus,
  Department,
  HealthStatus,
  NotificationItem,
  User,
} from '../types';

const TOKEN_KEY = 'civiceye_token';

export function getAuthToken(): string | null {
  return localStorage.getItem(TOKEN_KEY);
}

export function setAuthToken(token: string | null): void {
  if (token) {
    localStorage.setItem(TOKEN_KEY, token);
  } else {
    localStorage.removeItem(TOKEN_KEY);
  }
}

export class ApiError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.status = status;
    this.name = 'ApiError';
  }
}

async function request<T>(
  path: string,
  options: RequestInit = {}
): Promise<T> {
  const token = getAuthToken();
  const headers = new Headers(options.headers);

  if (token && !headers.has('Authorization')) {
    headers.set('Authorization', `Bearer ${token}`);
  }

  if (
    options.body &&
    !(options.body instanceof FormData) &&
    !headers.has('Content-Type')
  ) {
    headers.set('Content-Type', 'application/json');
  }

  const response = await fetch(path, {
    ...options,
    headers,
  });

  if (!response.ok) {
    let errorMessage = `Request failed (${response.status})`;
    try {
      const data = await response.json();
      if (typeof data?.detail === 'string') {
        errorMessage = data.detail;
      } else if (Array.isArray(data?.detail)) {
        errorMessage = data.detail
          .map((d: { msg?: string }) => d.msg || JSON.stringify(d))
          .join(', ');
      } else if (data?.message) {
        errorMessage = data.message;
      }
    } catch {
      // Fallback to status text if body is not JSON
      errorMessage = response.statusText || errorMessage;
    }
    throw new ApiError(errorMessage, response.status);
  }

  if (response.status === 204) {
    return undefined as T;
  }

  return response.json() as Promise<T>;
}

export interface AuthResponse {
  access_token: string;
  token_type: string;
  user: User;
}

export interface ComplaintFilters {
  category?: ComplaintCategory | '';
  severity?: ComplaintSeverity | '';
  status?: ComplaintStatus | '';
  search?: string;
  demo_only?: boolean;
  exclude_demo?: boolean;
  sort_by?: 'priority' | 'recent' | 'upvotes';
}

export interface CreateComplaintPayload {
  title: string;
  description: string;
  category: ComplaintCategory;
  severity?: ComplaintSeverity;
  latitude: number;
  longitude: number;
  address?: string;
  media_url?: string;
  media_type?: 'image' | 'video';
  ai_detections?: unknown;
  ai_confidence?: number | null;
  image_phash?: string;
  duplicate_of_id?: string | number | null;
  file?: File | null;
}

export const apiClient = {
  getHealth(): Promise<HealthStatus> {
    return request<HealthStatus>('/api/health');
  },

  login(email: string, password: string): Promise<AuthResponse> {
    return request<AuthResponse>('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({ email, password }),
    });
  },

  register(
    email: string,
    full_name: string,
    password: string
  ): Promise<AuthResponse> {
    return request<AuthResponse>('/api/auth/register', {
      method: 'POST',
      body: JSON.stringify({ email, full_name, password, role: 'citizen' }),
    });
  },

  getMe(): Promise<User> {
    return request<User>('/api/auth/me');
  },

  analyzeMedia(
    file: File,
    latitude?: number,
    longitude?: number
  ): Promise<AnalyzeResponse> {
    const formData = new FormData();
    formData.append('file', file);
    if (latitude !== undefined) formData.append('latitude', String(latitude));
    if (longitude !== undefined) formData.append('longitude', String(longitude));
    return request<AnalyzeResponse>('/api/complaints/analyze', {
      method: 'POST',
      body: formData,
    });
  },

  createComplaint(payload: CreateComplaintPayload): Promise<Complaint> {
    if (payload.file) {
      const formData = new FormData();
      formData.append('file', payload.file);
      formData.append('title', payload.title);
      formData.append('description', payload.description);
      formData.append('category', payload.category);
      if (payload.severity) formData.append('severity', payload.severity);
      formData.append('latitude', String(payload.latitude));
      formData.append('longitude', String(payload.longitude));
      if (payload.address) formData.append('address', payload.address);
      if (payload.media_type) formData.append('media_type', payload.media_type);
      if (payload.ai_detections) {
        formData.append('ai_detections', JSON.stringify(payload.ai_detections));
      }
      if (
        payload.ai_confidence !== undefined &&
        payload.ai_confidence !== null
      ) {
        formData.append('ai_confidence', String(payload.ai_confidence));
      }
      if (payload.image_phash) {
        formData.append('image_phash', payload.image_phash);
      }
      if (
        payload.duplicate_of_id !== undefined &&
        payload.duplicate_of_id !== null
      ) {
        formData.append('duplicate_of_id', String(payload.duplicate_of_id));
      }
      return request<Complaint>('/api/complaints', {
        method: 'POST',
        body: formData,
      });
    }

    const { file: _ignored, ...jsonPayload } = payload;
    return request<Complaint>('/api/complaints', {
      method: 'POST',
      body: JSON.stringify(jsonPayload),
    });
  },

  getComplaints(filters: ComplaintFilters = {}): Promise<Complaint[]> {
    const params = new URLSearchParams();
    if (filters.category) params.set('category', filters.category);
    if (filters.severity) params.set('severity', filters.severity);
    if (filters.status) params.set('status', filters.status);
    if (filters.search) params.set('search', filters.search);
    if (filters.demo_only !== undefined) {
      params.set('demo_only', String(filters.demo_only));
    }
    if (filters.exclude_demo !== undefined) {
      params.set('exclude_demo', String(filters.exclude_demo));
    }
    if (filters.sort_by) params.set('sort_by', filters.sort_by);

    const qs = params.toString();
    return request<Complaint[]>(`/api/complaints${qs ? `?${qs}` : ''}`);
  },

  getComplaintById(id: string | number): Promise<Complaint> {
    return request<Complaint>(`/api/complaints/${id}`);
  },

  toggleUpvote(
    id: string | number
  ): Promise<{ upvote_count: number; upvoted: boolean }> {
    return request<{ upvote_count: number; upvoted: boolean }>(
      `/api/complaints/${id}/upvote`,
      { method: 'POST' }
    );
  },

  assignComplaint(
    id: string | number,
    department_id: string | number,
    assigned_to_id?: string | number | null
  ): Promise<Complaint> {
    return request<Complaint>(`/api/complaints/${id}/assign`, {
      method: 'PATCH',
      body: JSON.stringify({
        department_id,
        assigned_to_id: assigned_to_id || null,
      }),
    });
  },

  updateComplaintStatus(
    id: string | number,
    status: ComplaintStatus,
    note?: string,
    resolutionPhoto?: File | null
  ): Promise<Complaint> {
    const formData = new FormData();
    formData.append('status', status);
    if (note) formData.append('note', note);
    if (resolutionPhoto) formData.append('resolution_photo', resolutionPhoto);

    return request<Complaint>(`/api/complaints/${id}/status`, {
      method: 'PATCH',
      body: formData,
    });
  },

  getAnalyticsOverview(): Promise<AnalyticsOverview> {
    return request<AnalyticsOverview>('/api/analytics/overview');
  },

  getDepartments(): Promise<Department[]> {
    return request<Department[]>('/api/departments');
  },

  getNotifications(): Promise<NotificationItem[]> {
    return request<NotificationItem[]>('/api/notifications');
  },

  markNotificationRead(id: string | number): Promise<NotificationItem> {
    return request<NotificationItem>(`/api/notifications/${id}/read`, {
      method: 'POST',
    });
  },

  seedDemoData(): Promise<{ message: string; seeded?: number }> {
    return request<{ message: string; seeded?: number }>('/api/demo/seed', {
      method: 'POST',
    });
  },
};
