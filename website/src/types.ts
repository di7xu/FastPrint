export type ReleaseChannel = 'stable' | 'beta';

export interface AppRelease {
  version: string;
  title: string;
  channel: ReleaseChannel;
  summary: string;
  highlights: string[];
  installerFilename: string;
  downloadUrl: string;
  fileSizeBytes: number;
  sha256: string;
  exeInstallerFilename?: string;
  exeDownloadUrl?: string;
  exeFileSizeBytes?: number;
  mandatory: boolean;
  isPublished: boolean;
  publishedAt: string;
}

export interface SiteAnnouncement {
  enabled: boolean;
  badge: string;
  text: string;
}

export interface ReleaseManifest {
  latestVersion: string;
  channel: ReleaseChannel;
  generatedAt: string;
  announcement: SiteAnnouncement;
  releases: AppRelease[];
}

export type FeatureCategory = 'desktop' | 'mobile-qr' | 'security' | 'printing' | 'updates';
export type FeatureStatus = 'live' | 'beta' | 'planned';

export interface ProductFeature {
  id: string;
  title: string;
  category: FeatureCategory;
  status: FeatureStatus;
  summary: string;
  specs: string[];
  sortOrder: number;
}

export interface LocalMsiInfo {
  available: boolean;
  fileName: string | null;
  sizeBytes: number;
  sha256: string | null;
  mtimeIso: string | null;
  downloadPath: string | null;
}

export interface ArchitectureLayer {
  id: string;
  order: number;
  title: string;
  subtitle: string;
  highlightTag: string;
  summary: string;
  capabilities: string[];
  guarantees: string[];
  accentHex: string;
}
