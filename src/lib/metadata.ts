import fs from "fs";
import path from "path";
import type {
  BackgroundDef,
  BgCategory,
  BgMetadataFile,
  EventDef,
  EventsMetadataFile,
  NpcCategory,
  NpcDef,
  NpcMetadataFile,
} from "@/lib/game/event-defs";
import type {
  AdventureMapDef,
  AdventureMetadataFile,
  LocationDef,
  MonsterAttributeDef,
  MonsterDef,
  MonsterMetadataFile,
  SkillDef,
  SkillMetadataFile,
} from "@/lib/game/adventure-defs";
import { MONSTER_ATTRIBUTES } from "@/lib/game/adventure-defs";
import { NPC_GRADES } from "@/lib/game/event-defs";

// 테스트 격리: E2E는 실제 메타데이터 대신 복사본(EMILY_METADATA_DIR)을 사용한다.
const METADATA_DIR =
  process.env.EMILY_METADATA_DIR ?? path.join(process.cwd(), "data", "metadata");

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
  "npc",
  "bg",
  "events",
  "adventure",
  "monster",
  "skill",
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
    /** 아이템 레벨 (Lv) — 상점 필터용, 기본 1 */
    level?: number;
    /** 아이템 지역 태그 — 해당 지역에서만 판매되는 전용템 구분, 예: village, forest */
    region?: string;
    /** 장비 슬롯 — category가 equipment일 때만 사용 ("weapon" | "armor") */
    slot?: "weapon" | "armor";
    /** 장비 보너스 (attack/defense/speed/ether_sensitivity/mp) — 장착 시 전투에 반영 */
    bonus?: Record<string, number>;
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
let cacheMtime: Partial<Record<MetadataCategory, number>> = {};

function cached<T>(category: MetadataCategory): T {
  // 파일이 디스크에서 직접 수정된 경우(편집기 저장 외 테스트/스크립트 등)도 반영되도록
  // mtime으로 캐시를 자동 무효화한다.
  const stat = fs.statSync(fileFor(category));
  if (cacheMtime[category] !== stat.mtimeMs || !(category in cache)) {
    cache[category] = readMetadata(category);
    cacheMtime[category] = stat.mtimeMs;
  }
  return cache[category] as T;
}

/** 편집기 저장 후 캐시 무효화 */
export function invalidateMetadataCache(): void {
  cache = {};
  cacheMtime = {};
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

// ---------- 이벤트 씬 시스템 (NPC / 배경 / 이벤트) ----------

export const NPC_GRADES_LIST = NPC_GRADES;

export function getNpcCategories(): Record<string, NpcCategory> {
  return cached<NpcMetadataFile>("npc").categories;
}

/** 전체 NPC를 카테고리 순서대로 평탄화 (@ 자동완성용) */
export function getNpcs(): NpcDef[] {
  return Object.values(getNpcCategories()).flatMap((cat) => cat.npcs);
}

/** name 또는 id로 NPC 해석 */
export function findNpc(ref: string): NpcDef | undefined {
  const npc = getNpcs().find((n) => n.name === ref || n.id === ref);
  return npc;
}

export function getBgCategories(): Record<string, BgCategory> {
  return cached<BgMetadataFile>("bg").categories;
}

/** 전체 배경을 카테고리 순서대로 평탄화 (@ 자동완성용) */
export function getBackgrounds(): BackgroundDef[] {
  return Object.values(getBgCategories()).flatMap((cat) => cat.backgrounds);
}

/** 배경 id로 해석. 없으면 undefined */
export function findBackground(ref: string): BackgroundDef | undefined {
  return getBackgrounds().find((b) => b.id === ref);
}

export function getEvents(): EventDef[] {
  return cached<EventsMetadataFile>("events").events;
}

// ---------- 모험/사냥터 시스템 ----------

/** adventure 메타데이터 정규화: maps 배열 형식이 아니면(구형 단일 맵) id='main' 맵으로 감싼다. */
function normalizeAdventureFile(data: unknown): AdventureMetadataFile {
  const file = data as Partial<AdventureMetadataFile> & {
    ground_settings?: AdventureMetadataFile["maps"][number]["ground_settings"];
    locations?: LocationDef[];
  };
  if (Array.isArray(file.maps) && file.maps.length > 0) {
    return { maps: file.maps };
  }
  const base: AdventureMapDef["ground_settings"] = {
    fatigue_max: 100,
    fatigue_regen_per_minute: 1,
    understanding_max: 100,
    max_turns: 50,
  };
  return {
    maps: [
      {
        id: "main",
        name: "메인 월드",
        ground_settings: file.ground_settings ?? base,
        locations: file.locations ?? [],
      },
    ],
  };
}

export function getAdventureMaps(): AdventureMapDef[] {
  return normalizeAdventureFile(cached<unknown>("adventure")).maps;
}

export function getMap(mapId: string): AdventureMapDef | undefined {
  return getAdventureMaps().find((m) => m.id === mapId);
}

export function getMapLocations(mapId: string): LocationDef[] {
  return getMap(mapId)?.locations ?? [];
}

export function getMapLocation(mapId: string, locationId: string): LocationDef | undefined {
  return getMapLocations(mapId).find((l) => l.id === locationId);
}

export function getMapGroundSettings(
  mapId: string
): AdventureMapDef["ground_settings"] | undefined {
  return getMap(mapId)?.ground_settings;
}

export function getGroundSettings(): AdventureMapDef["ground_settings"] {
  return getMapGroundSettings("main") ?? {
    fatigue_max: 100,
    fatigue_regen_per_minute: 1,
    understanding_max: 100,
    max_turns: 50,
  };
}

export function getLocations(): LocationDef[] {
  return getMapLocations("main");
}

export function getLocation(locationId: string): LocationDef | undefined {
  return getLocations().find((l) => l.id === locationId);
}

export function getAllCatalogObjects(): CatalogObject[] {
  const cats = cached<ObjectMetadataFile>("object").categories;
  return Object.values(cats).flatMap((c) => c.objects);
}

export function getShopInventory(
  shop: NonNullable<LocationDef["shop"]> | undefined,
  allObjects?: CatalogObject[]
): CatalogObject[] {
  const all = allObjects ?? getAllCatalogObjects();
  if (!shop?.enabled) return [];
  let result = all;
  if (shop.allowedCategories && shop.allowedCategories.length > 0) {
    const set = new Set(shop.allowedCategories);
    result = result.filter((o) => set.has(o.metadata.category));
  }
  if (shop.allowedTiers && shop.allowedTiers.length > 0) {
    const set = new Set(shop.allowedTiers);
    result = result.filter((o) => set.has(o.tier));
  }
  if (shop.levelRange && (shop.levelRange.min !== undefined || shop.levelRange.max !== undefined)) {
    const min = shop.levelRange.min ?? -Infinity;
    const max = shop.levelRange.max ?? Infinity;
    result = result.filter((o) => {
      const lv = o.metadata.level ?? 1;
      return lv >= min && lv <= max;
    });
  }
  if (shop.allowedRegions && shop.allowedRegions.length > 0) {
    const set = new Set(shop.allowedRegions);
    result = result.filter((o) => {
      const reg = o.metadata.region;
      if (!reg) return false;
      return set.has(reg);
    });
  }
  if (shop.itemIds && shop.itemIds.length > 0) {
    const set = new Set(shop.itemIds);
    result = result.filter((o) => set.has(o.object_id));
  }
  return result;
}

export function getShopsFromMaps(): { mapId: string; mapName: string; location: LocationDef }[] {
  return getAdventureMaps().flatMap((m) =>
    m.locations.filter((l) => l.shop?.enabled).map((l) => ({ mapId: m.id, mapName: m.name, location: l }))
  );
}

export function getMonsters(): MonsterDef[] {
  return cached<MonsterMetadataFile>("monster").monsters;
}

export function getMonster(monsterId: string): MonsterDef | undefined {
  return getMonsters().find((m) => m.id === monsterId);
}

export function getSkills(): SkillDef[] {
  return cached<SkillMetadataFile>("skill").skills;
}

export function getSkill(skillId: string): SkillDef | undefined {
  return getSkills().find((s) => s.skill_id === skillId);
}

/** 몬스터 속성 정의부 — attribute_defs 데이터 주도 관리. 미정의면 MONSTER_ATTRIBUTES 폴백. */
export function getMonsterAttributeDefs(): MonsterAttributeDef[] {
  const file = cached<MonsterMetadataFile>("monster");
  if (file.attribute_defs && file.attribute_defs.length > 0) return file.attribute_defs;
  return MONSTER_ATTRIBUTES.map((id) => ({ id, name: id }));
}

/** 퀘스트 메타데이터 전체 조회 (quest_metadata.json의 quests 맵) */
export interface QuestStepDef {
  step_id: string;
  description: string;
  type: string;
  target_object: string | null;
  completion_criteria: string;
}

export interface QuestRewards {
  gold?: number;
  ether?: number;
  exp?: number;
  items?: string[];
  unlock_features?: string[];
  unlock_locations?: string[];
  affection_gain?: number;
  stat_bonus?: Record<string, number>;
}

export interface QuestDef {
  quest_id: string;
  name: string;
  description: string;
  type: string;
  difficulty: string;
  requirements: { level: number; affection_min: number };
  rewards: QuestRewards;
  steps: QuestStepDef[];
}

export interface QuestMetadataFile {
  quests: Record<string, QuestDef>;
  quest_system?: Record<string, unknown>;
}

export function getQuests(): QuestDef[] {
  const file = cached<QuestMetadataFile>("quest");
  return Object.values(file.quests ?? {});
}

export function getQuestDef(questId: string): QuestDef | undefined {
  const file = cached<QuestMetadataFile>("quest");
  return file.quests?.[questId];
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
