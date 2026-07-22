import fs from "fs";
import path from "path";

const METADATA_DIR = path.join(process.cwd(), "data", "metadata");

/** 메타데이터 편집기에서 접근 가능한 파일 화이트리스트 */
export const METADATA_CATEGORIES = [
  "emily",
  "housing",
  "object",
  "warehouse",
  "schedule",
  "effect",
  "user",
  "user_actions",
  "user_badges",
  "economy",
  "animation",
  "quest",
  "system",
  "memory_logs",
] as const;

export type MetadataCategory = (typeof METADATA_CATEGORIES)[number];

function fileFor(category: MetadataCategory): string {
  const name =
    category === "user_actions" || category === "user_badges" || category === "memory_logs"
      ? `${category}.json`
      : `${category}_metadata.json`;
  return path.join(METADATA_DIR, name);
}

export function readMetadata(category: MetadataCategory): unknown {
  return JSON.parse(fs.readFileSync(fileFor(category), "utf-8"));
}

export function writeMetadata(category: MetadataCategory, data: unknown): void {
  const file = fileFor(category);
  const tmp = `${file}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(data, null, 2), "utf-8");
  fs.renameSync(tmp, file);
}

// ---------- 정적 게임 설정 타입 ----------

export interface HousingSpace {
  space_id: string;
  name: string;
  capacity: {
    total_slots: number;
    max_tier_limits: Record<string, number | "unlimited">;
  };
  economics: {
    purchase_price: { gold: number; ether?: number };
    maintenance_cost: { gold: number };
  };
  visual_info?: { grid_size: { x: number; y: number }; default_ambiance?: string };
}

export interface CatalogObject {
  object_id: string;
  name: string;
  tier: string;
  metadata: {
    spatial_volume: number;
    price: { gold: number; ether?: number };
    description?: string;
    category: string;
  };
}

export interface Activity {
  id: string;
  name: string;
  time_period: string[];
  energy_cost: { user: number; emily: number };
  effects: Record<string, { value: number; metadata_ref: string }>;
  requirements?: { user_energy_min?: number; emily_energy_min?: number };
  description?: string;
  persona_refusal_dialogue?: string;
}

export interface EffectDef {
  korean_name: string;
  type: string;
  max_value: number | null;
  applies_to: string;
  stat_mapping: string | null;
}

export interface BadgeDef {
  badge_id: string;
  name: string;
  description: string;
  icon: string;
  color: string;
  criteria: Record<string, unknown>;
}

interface HousingMetadataFile {
  housing_spaces: HousingSpace[];
}

interface ObjectMetadataFile {
  categories: Record<string, { objects: CatalogObject[] }>;
}

interface ScheduleMetadataFile {
  schedule_system: {
    time_periods: Record<string, { id: string; name: string }>;
    activities: Activity[];
  };
}

let cache: Partial<Record<MetadataCategory, unknown>> = {};

function cached<T>(category: MetadataCategory): T {
  if (!(category in cache)) cache[category] = readMetadata(category);
  return cache[category] as T;
}

/** 편집기 저장 후 캐시 무효화 */
export function invalidateMetadataCache(): void {
  cache = {};
}

export function getHousingSpaces(): HousingSpace[] {
  return cached<HousingMetadataFile>("housing").housing_spaces;
}

export function getSpace(spaceId: string): HousingSpace | undefined {
  return getHousingSpaces().find((s) => s.space_id === spaceId);
}

export function getCatalogCategories(): string[] {
  return Object.keys(cached<ObjectMetadataFile>("object").categories);
}

export function getCatalog(category: string): CatalogObject[] {
  return cached<ObjectMetadataFile>("object").categories[category]?.objects ?? [];
}

export function findCatalogObject(objectId: string): CatalogObject | undefined {
  const cats = cached<ObjectMetadataFile>("object").categories;
  for (const cat of Object.values(cats)) {
    const found = cat.objects.find((o) => o.object_id === objectId);
    if (found) return found;
  }
  return undefined;
}

export function getActivities(): Activity[] {
  return cached<ScheduleMetadataFile>("schedule").schedule_system.activities;
}

export function getTimePeriods(): Record<string, { id: string; name: string }> {
  return cached<ScheduleMetadataFile>("schedule").schedule_system.time_periods;
}

export function getEffectDefs(): Record<string, EffectDef> {
  return (cached<{ effects: Record<string, EffectDef> }>("effect")).effects;
}

export function getBadgeDefs(): BadgeDef[] {
  return (
    cached<{ user_badges: { badge_definitions: BadgeDef[] } }>("user_badges")
      .user_badges.badge_definitions
  );
}

export interface EmilySeed {
  profile: { name: string; job?: string; mbti_dimensions: Record<string, number> };
  stats: Record<string, { current: number; max: number }>;
}

export function getEmilySeed(): EmilySeed {
  return cached<EmilySeed>("emily");
}

export interface UserSeed {
  user_metadata: {
    user: {
      user_id: string;
      name: string;
      level: number;
      experience: number;
      energy: { current: number; max: number };
      resources: { gold: number; ether: number; crystal: number };
      housing: { current_space: string; owned_spaces: string[] };
    };
  };
}

export function getUserSeed(): UserSeed["user_metadata"]["user"] {
  return cached<UserSeed>("user").user_metadata.user;
}

/** MBTI 4글자 도출 (mbti_dimensions 부호 기반) */
export function deriveMbti(dim: Record<string, number>): string {
  const ie = (dim.introversion_extroversion ?? 0) >= 0 ? "E" : "I";
  const ns = (dim.intuition_sensing ?? 0) >= 0 ? "N" : "S";
  const tf = (dim.thinking_feeling ?? 0) >= 0 ? "T" : "F";
  const jp = (dim.judging_perceiving ?? 0) >= 0 ? "J" : "P";
  return ie + ns + tf + jp;
}
