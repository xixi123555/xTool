import { formatCurrency } from '../../../shared/lib/format';
import type { BookkeepingTotals } from '../lib/bookkeeping';

interface FilterSummaryProps {
  count: number;
  totals: BookkeepingTotals;
}

/**
 * 当前筛选条件下的合计。
 *
 * 顶部汇总卡只按时间范围统计；这里跟随类型、用途与搜索词筛选，
 * 这样选中某个用途后能直接看到该用途的支出总额。
 */
export function FilterSummary({ count, totals }: FilterSummaryProps) {
  return (
    <div className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-1 border-t border-line pt-3 text-xs">
      <span className="font-medium text-fg">筛选结果</span>
      <span className="text-subtle">{count} 笔</span>
      <span className="ml-auto text-subtle">
        支出{' '}
        <span className="font-semibold tabular-nums text-danger">
          ¥{formatCurrency(totals.expense)}
        </span>
      </span>
      <span className="text-subtle">
        收入{' '}
        <span className="font-semibold tabular-nums text-success">
          ¥{formatCurrency(totals.income)}
        </span>
      </span>
    </div>
  );
}
