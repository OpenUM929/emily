"use client";

import { useState, useTransition } from "react";
import { BedDouble, RotateCcw } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { restEmily, resetGame, type ActionResponse } from "@/app/actions";

export function notifyResult(result: ActionResponse) {
  if (result.ok) {
    toast.success(result.message);
    result.newBadges?.forEach((name) => toast.info(`🏆 배지 획득: ${name}`));
  } else {
    toast.error(result.message);
  }
}

export function DashboardActions() {
  const [pending, startTransition] = useTransition();
  const [resetOpen, setResetOpen] = useState(false);

  return (
    <div className="flex gap-2 pt-1">
      <Button
        disabled={pending}
        onClick={() => startTransition(async () => notifyResult(await restEmily()))}
      >
        <BedDouble /> 휴식하기 (+25)
      </Button>

      <Dialog open={resetOpen} onOpenChange={setResetOpen}>
        <DialogTrigger asChild>
          <Button variant="outline" disabled={pending}>
            <RotateCcw /> 게임 초기화
          </Button>
        </DialogTrigger>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>게임을 초기화할까요?</DialogTitle>
            <DialogDescription>
              인벤토리, 배치, 배지, 활동 기록이 모두 삭제되고 초기 상태로 되돌아갑니다.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" onClick={() => setResetOpen(false)}>
              취소
            </Button>
            <Button
              variant="destructive"
              disabled={pending}
              onClick={() =>
                startTransition(async () => {
                  notifyResult(await resetGame());
                  setResetOpen(false);
                })
              }
            >
              초기화
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
