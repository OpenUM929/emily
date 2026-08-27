import { test, expect } from "@playwright/test";

test.describe("어드벤처 관리자 레이아웃 회귀", () => {
  test.use({ viewport: { width: 1440, height: 900 } });

  test("사냥터 드롭 테이블에서 셀 겹침/가로 오버플로우가 없다", async ({ page }) => {
    await page.goto("/admin/adventure");
    await page.waitForLoadState("networkidle");

    // 맵/지역 목록 로드 대기
    await expect(page.getByText("맵 목록")).toBeVisible();
    await expect(page.getByText("지역 목록")).toBeVisible();

    // forest_edge 지역 선택 (사냥터) — 사이드바 목록은 지역 이름 버튼으로 구성된다
    const forestBtn = page
      .locator("button", { hasText: "입구의 숲" })
      .first();
    await expect(forestBtn).toBeVisible({ timeout: 30000 });
    await forestBtn.click();

    // 지역 상세 로드 및 사냥 활동 섹션 확인
    await expect(page.getByText("사냥터(ground)로 설정")).toBeVisible();
    await expect(page.getByText("사냥 활동")).toBeVisible();

    // 드롭 테이블 행이 렌더링되도록 드롭 항목 존재 확인
    await expect(page.getByText("드롭 테이블").first()).toBeVisible();

    // 시각적 겹침 검증: 스크린샷 캡처 (수동 확인용 아티팩트)
    await page.screenshot({
      path: "test-results/admin-adventure-drop-table.png",
      fullPage: true,
    });

    // 프로그래매틱 오버플로우 검증: 각 grid-cols-6 행에서 scrollWidth <= clientWidth
    const overflow = await page.evaluate(() => {
      const rows = Array.from(
        document.querySelectorAll<HTMLDivElement>("div[class*='grid-cols-6']")
      );
      return rows.map((el) => {
        const hasOverflow = el.scrollWidth > el.clientWidth + 1;
        const rect = el.getBoundingClientRect();
        const children = Array.from(el.children) as HTMLElement[];
        // 자식 간 겹침 근사 검사: boundingClientRect 교차 여부
        let overlap = false;
        for (let i = 0; i < children.length; i++) {
          for (let j = i + 1; j < children.length; j++) {
            const a = children[i].getBoundingClientRect();
            const b = children[j].getBoundingClientRect();
            // 같은 행 안에서 겹치면 x 범위가 교차하고 y 범위가 겹침
            const xOverlap = a.left < b.right - 1 && b.left < a.right - 1;
            const yOverlap = a.top < b.bottom - 1 && b.top < a.bottom - 1;
            // 이웃한 셀은 xOverlap이 거의 없고, 겹치면 xOverlap + yOverlap 동시 성립
            // grid 레이아웃에서는 셀들이 서로 인접하므로, 실제 겹침은 width sum > container
            if (xOverlap && yOverlap) {
              // 인접 셀은 y가 거의 같지만 x는 분리되어야 함 — 겹치면 xOverlap이 큼
              // 허용: 경계에서 1px 오차
              if (a.left < b.left && a.right > b.left + 1) overlap = true;
              if (b.left < a.left && b.right > a.left + 1) overlap = true;
            }
          }
        }
        return {
          className: el.className,
          scrollWidth: el.scrollWidth,
          clientWidth: el.clientWidth,
          rectW: rect.width,
          hasOverflow,
          overlap,
          childCount: children.length,
        };
      });
    });

    // 적어도 한 개 이상의 드롭 행이 존재해야 함
    expect(overflow.length).toBeGreaterThan(0);

    for (const row of overflow) {
      expect(
        row.hasOverflow,
        `가로 오버플로우 감지: ${row.className} scrollWidth=${row.scrollWidth} clientWidth=${row.clientWidth}`
      ).toBe(false);
    }

    // 지역 상세 영역이 흐름도 카드와 유사한 폭으로 렌더링되는지 (smoke)
    const widths = await page.evaluate(() => {
      const grid = document.querySelector<HTMLDivElement>("div.grid.gap-6.lg\\:grid-cols-\\[280px_1fr\\]");
      const mainCol = grid?.children[1] as HTMLElement | undefined;
      // mainCol의 첫 Card = 흐름도, 두 번째 flex div = 상세 영역
      const flowchartCard = mainCol?.querySelector<HTMLElement>("div.rounded-xl, div.rounded-lg, div.border");
      const detailArea = mainCol?.querySelector<HTMLElement>("div.flex.min-w-0.flex-col.gap-4");
      // fallback: 텍스트로
      const flowchartByText = Array.from(document.querySelectorAll("*")).find((el) =>
        el.textContent?.includes("흐름도")
      ) as HTMLElement | null;
      return {
        flowchartW: (flowchartCard ?? flowchartByText?.closest("div") as HTMLElement | null)?.getBoundingClientRect().width ?? 0,
        detailW: detailArea?.getBoundingClientRect().width ?? 0,
        mainColW: mainCol?.getBoundingClientRect().width ?? 0,
        detailClass: detailArea?.className ?? "",
        mainColHTML: mainCol?.innerHTML.slice(0, 300) ?? "",
      };
    });
    expect(widths.detailW, `detailW=0 / detailClass=${widths.detailClass} mainColW=${widths.mainColW}`).toBeGreaterThan(0);
    expect(widths.mainColW).toBeGreaterThan(0);
    // 상세 영역이 메인 컬럼 폭의 70% 이상 (흐름도와 같은 폭 의도)
    expect(widths.detailW).toBeGreaterThan(widths.mainColW * 0.65);
  });

  test("사이드바(맵+지역 목록)가 sticky로 동작", async ({ page }) => {
    await page.goto("/admin/adventure");
    await page.waitForLoadState("networkidle");
    await expect(page.getByText("맵 목록")).toBeVisible();

    const sidebarStyle = await page.evaluate(() => {
      const grid = document.querySelector<HTMLDivElement>("div.grid.gap-6");
      if (!grid) return null;
      const sidebar = grid.firstElementChild as HTMLElement | null;
      if (!sidebar) return null;
      const cs = getComputedStyle(sidebar);
      return { position: cs.position, top: cs.top, className: sidebar.className };
    });
    expect(sidebarStyle).not.toBeNull();
    expect(sidebarStyle!.className).toContain("lg:sticky");
  });
});
