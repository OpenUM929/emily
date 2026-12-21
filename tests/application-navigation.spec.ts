import { expect, test, type Page } from "@playwright/test";
import { setActiveSlot, setEmilyLevel } from "./helpers/db-state";
import { resetTurnState } from "./helpers/turn-reset";

const GAME_MENU = [
  { label: "대시보드", path: "/dashboard" },
  { label: "모험", path: "/adventure" },
  { label: "하우징", path: "/housing" },
  { label: "상점", path: "/shop/furniture" },
  { label: "인벤토리", path: "/inventory" },
  { label: "스케줄", path: "/schedule" },
  { label: "배지", path: "/badges" },
  { label: "설정", path: "/settings" },
] as const;

const ADMIN_MENU = [
  { label: "이벤트 제작", path: "/admin/events" },
  { label: "캐릭터 설정", path: "/admin/characters" },
  { label: "메타데이터", path: "/admin/metadata" },
  { label: "지도", path: "/admin/adventure" },
  { label: "몬스터", path: "/admin/monsters" },
  { label: "스킬", path: "/admin/skills" },
  { label: "아이템", path: "/admin/items" },
  { label: "퀘스트", path: "/admin/quests" },
  { label: "상점", path: "/admin/shops" },
] as const;

async function expectHealthyPage(page: Page) {
  await expect(page.locator("main")).toBeVisible();
  await expect(page.locator("body")).not.toContainText("Application error");
  await expect(page.locator("body")).not.toContainText("Internal Server Error");
}

test.describe("전체 화면 진입 시나리오", () => {
  test.beforeEach(async () => {
    // 이전 파일이 남긴 대기 이벤트가 (game) 게이트를 발동해 /events로 납치하는 것을 방지
    await setActiveSlot(1);
    await resetTurnState();
    await setEmilyLevel(1);
  });
  test("게임 사이드바로 모든 플레이어 화면을 순차적으로 연다", async ({ page }) => {
    const pageErrors: Error[] = [];
    page.on("pageerror", (error) => pageErrors.push(error));

    await page.goto("/dashboard");
    for (const item of GAME_MENU) {
      await expect(page.getByRole("link", { name: item.label, exact: true })).toHaveAttribute(
        "href",
        item.path === "/shop/furniture" ? "/shop" : item.path,
      );
      await page.goto(item.path);
      await expect(page).toHaveURL(new RegExp(`${item.path.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}$`));
      await expectHealthyPage(page);
    }

    expect(pageErrors).toEqual([]);
  });

  test("관리자 탭으로 모든 운영 화면을 순차적으로 연다", async ({ page }) => {
    const pageErrors: Error[] = [];
    page.on("pageerror", (error) => pageErrors.push(error));

    await page.goto("/admin");
    await expectHealthyPage(page);
    for (const item of ADMIN_MENU) {
      await expect(page.getByRole("link", { name: item.label, exact: true })).toHaveAttribute("href", item.path);
      await page.goto(item.path);
      await expect(page).toHaveURL(new RegExp(`${item.path.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}$`));
      await expectHealthyPage(page);
    }

    expect(pageErrors).toEqual([]);
  });
});
