/* 로컬 DB를 초기 시드 상태로 되돌립니다 */
import { resetGame } from "@/app/actions";

resetGame()
  .then((r) => {
    console.log(r.message);
    process.exit(0);
  })
  .catch((e) => {
    console.error("FAIL:", e);
    process.exit(1);
  });
