export type UserRole = 'citizen' | 'official' | 'admin';

export type ComplaintCategory =
  | 'pothole'
  | 'garbage'
  | 'water_leakage'
  | 'damaged_road'
  | 'broken_streetlight'
  | 'other';

export type ComplaintStatus =
  | 'Reported'
  | 'Verified'
  | 'Assigned'
  | 'In Progress'
  | 'Resolved';

export type ComplaintSeverity = 'Low' | 'Medium' | 'High' | 'Critical';

export type AppView = 'overview' | 'citizen' | 'admin' | 'analytics';

export interface User {
  id: string | number;
  email: string;
  full_name: string;
  role: UserRole;
  department_id?: string | number | null;
  created_at?: string;
}

export interface Department {
  id: string | number;
  name: string;
  code: string;
  description?: string;
  staff?: User[];
}

export interface DetectionBox {
  label: string;
  confidence: number;
  bbox: [number, number, number, number]; // [x1, y1, x2, y2] in pixels or normalized 0..1
  normalized?: boolean;
  category?: string;
}

export interface AIDetectionsData {
  detections: DetectionBox[];
  predicted_category?: ComplaintCategory;
  confidence?: number | null;
  severity?: ComplaintSeverity;
  image_phash?: string;
  model_info?: string | {
    yolo_model?: string;
    yolo_active?: boolean;
    opencv_active?: boolean;
    inference_ms?: number;
  };
  analysis_note?: string;
  image_width?: number;
  image_height?: number;
  visual_metrics?: Record<string, number | string>;
}

export interface DuplicateCandidate {
  complaint_id: number;
  complaint_code: string;
  title: string;
  category: ComplaintCategory;
  distance_meters: number;
  hash_distance: number;
  similarity_score: number;
}

export interface AnalyzeResponse {
  analysis: AIDetectionsData & {
    predicted_category: ComplaintCategory;
    confidence: number | null;
    severity: ComplaintSeverity;
    image_phash: string;
  };
  potential_duplicates: DuplicateCandidate[];
}

export interface ComplaintHistoryItem {
  id: string | number;
  complaint_id: string | number;
  changed_by_id?: string | number | null;
  changed_by_name?: string | null;
  old_status: string | null;
  new_status: string;
  note?: string | null;
  created_at: string;
}

export interface Complaint {
  id: string | number;
  complaint_code: string;
  title: string;
  description: string;
  category: ComplaintCategory;
  status: ComplaintStatus;
  severity: ComplaintSeverity;
  priority_score: number;
  latitude: number;
  longitude: number;
  address?: string | null;
  media_url?: string | null;
  media_type?: 'image' | 'video' | null;
  resolution_media_url?: string | null;
  ai_detections?: AIDetectionsData | null;
  ai_confidence?: number | null;
  image_phash?: string | null;
  duplicate_of_id?: string | number | null;
  duplicate_count: number;
  upvote_count: number;
  user_has_upvoted?: boolean;
  reporter_id?: string | number | null;
  department_id?: string | number | null;
  assigned_to_id?: string | number | null;
  department_name?: string | null;
  assigned_to_name?: string | null;
  reporter_name?: string | null;
  is_demo: boolean;
  created_at: string;
  updated_at?: string;
  resolved_at?: string | null;
  history?: ComplaintHistoryItem[];
}

export interface NotificationItem {
  id: string | number;
  user_id: string | number;
  complaint_id?: string | number | null;
  message: string;
  is_read: boolean;
  created_at: string;
}

export interface CategoryDistributionItem {
  category: string;
  count: number;
}

export interface MonthlyTrendItem {
  month: string;
  total: number;
  resolved: number;
}

export interface DepartmentPerformanceItem {
  department_id: number;
  department_name: string;
  department_code: string;
  total: number;
  resolved: number;
  pending: number;
  avg_resolution_hours: number | null;
}

export interface HeatmapPoint {
  latitude: number;
  longitude: number;
  weight: number;
  category?: string;
  severity?: ComplaintSeverity;
  complaint_code?: string;
}

export interface AnalyticsOverview {
  total: number;
  resolved: number;
  pending: number;
  avg_resolution_hours: number;
  by_category: Record<string, number>;
  by_severity: Record<string, number>;
  by_status: Record<string, number>;
  monthly_trends: MonthlyTrendItem[];
  department_performance: DepartmentPerformanceItem[];
  heatmap_points: HeatmapPoint[];
}

export interface HealthStatus {
  status: string;
  app?: string;
  version?: string;
  database_dialect?: string;
  ai_engine?: {
    yolo_available: boolean;
    yolo_model: string;
    cv_engine: string;
    fallback_reason: string | null;
  };
}
