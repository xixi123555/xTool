import type { BookkeepingPurpose, BookkeepingRecord } from '@xtool/shared';

import type { AddRecordInput } from './hooks/useBookkeeping';
import type { BookkeepingTotals } from './lib/bookkeeping';

export type RecordFilterType = 'all' | 'expense' | 'income';

export interface BookkeepingViewProps {
  records: BookkeepingRecord[];
  totals: BookkeepingTotals;
  /** 当前筛选条件（类型、用途、搜索词）下匹配记录的合计 */
  filteredTotals: BookkeepingTotals;
  purposes: BookkeepingPurpose[];
  defaultPurpose?: BookkeepingPurpose;
  month: string;
  monthLabel: string;
  filterType: RecordFilterType;
  purposeFilter: string;
  keyword: string;
  currentUserId?: string;
  submitting: boolean;
  onFilterTypeChange: (value: RecordFilterType) => void;
  onPurposeFilterChange: (value: string) => void;
  onMonthChange: (value: string) => void;
  onKeywordChange: (value: string) => void;
  onAdd: (input: AddRecordInput) => Promise<boolean>;
  onCreatePurpose: (name: string) => Promise<boolean>;
  onOpenPurposeManager: () => void;
  onEdit: (record: BookkeepingRecord) => void;
  onDelete: (record: BookkeepingRecord) => void;
  onViewAttachments: (record: BookkeepingRecord) => void;
}
