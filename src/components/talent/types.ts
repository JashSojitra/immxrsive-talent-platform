export interface FilterOption {
  value: string;
  label: string;
}

export interface FilterMetadata {
  availabilityState?: FilterOption[];
  skills: FilterOption[];
  availability: FilterOption[];
  status: FilterOption[];
}

export interface TalentDirectoryItem {
  avatarMediaId?: string | null;
  id: string;
  name: string;
  headline: string;
  status: "current" | "alumni";
  availabilityState?: import("@/profile/availability").PublicAvailabilityState;
  skills: string[];
  availability?: Array<"internship" | "full-time" | "contract">;
  projectEvidenceCount: number;
}

export interface TalentDirectoryResponse {
  items: TalentDirectoryItem[];
  count: number;
  page?: number;
}

export interface TalentFilters {
  page?: number;
  q: string;
  skill: string[];
  availabilityState?: string[];
  availability: string[];
  status: string[];
}
