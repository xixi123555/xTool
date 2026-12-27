import { Plus, Settings2 } from 'lucide-react';
import { useState } from 'react';

import { Page } from '../../../shared/ui/Page';
import { SearchInput, SegmentedControl } from '../../../shared/ui/Controls';
import { BottomSheet } from '../../../shared/ui/Overlay';
import { RecordList } from '../components/RecordList';
import { SummaryCards } from '../components/SummaryCards';
import { RecordForm } from '../components/RecordForm';
import { FilterSummary } from '../components/FilterSummary';
import { monthFilterOptions } from '../lib/bookkeeping';
import type { BookkeepingViewProps } from '../viewTypes';

export function BookkeepingMobile(props: BookkeepingViewProps) {
  const [addOpen, setAddOpen] = useState(false);
  const monthOptions = monthFilterOptions(12);
  if (props.month && !monthOptions.some((option) => option.value === props.month)) {
    monthOptions.splice(1, 0, { value: props.month, label: props.monthLabel });
  }
  const hasFilter =
    Boolean(props.keyword.trim()) || props.filterType !== 'all' || props.purposeFilter !== '全部';
  const emptyTitle = hasFilter ? '没有匹配的记录' : props.month ? '这个月还没有记录' : '还没有记录';
  const emptyDescription = hasFilter ? '换一个筛选条件试试。' : '点右下角的 + 记下第一笔。';

  return (
    <Page className="pb-32 pt-4">
      <header className="mb-4 flex items-center justify-between">
        <div>
          <h1 className="text-xl font-semibold tracking-tight text-fg">记账</h1>
          <p className="mt-0.5 text-xs text-subtle">{props.monthLabel} · 支持多人共同维护</p>
        </div>
        <button
          type="button"
          className="btn-ghost h-9 w-9 p-0"
          onClick={props.onOpenPurposeManager}
          aria-label="管理用途"
        >
          <Settings2 className="h-4.5 w-4.5" />
        </button>
      </header>

      <SummaryCards totals={props.totals} monthLabel={props.monthLabel} compact />

      <div className="card mt-3 space-y-3 p-3">
        <div className="flex items-center justify-between gap-2">
          <SegmentedControl
            size="sm"
            value={props.filterType}
            onChange={props.onFilterTypeChange}
            options={[
              { value: 'all', label: '全部' },
              { value: 'expense', label: '支出' },
              { value: 'income', label: '收入' },
            ]}
          />
          <select
            className="field w-auto py-1.5 text-xs"
            value={props.month}
            onChange={(event) => props.onMonthChange(event.target.value)}
            aria-label="选择时间"
          >
            {monthOptions.map((option) => (
              <option key={option.value} value={option.value}>
                {option.label}
              </option>
            ))}
          </select>
        </div>
        <SearchInput
          value={props.keyword}
          onChange={props.onKeywordChange}
          placeholder="搜索用途、备注、金额"
        />
        {/* 用途多的时候换行铺开，别用横向滚动：手机上滚动条看不见，容易以为后面的用途没了 */}
        <div className="flex flex-wrap gap-1.5">
          <button
            type="button"
            className={`chip flex-shrink-0 ${props.purposeFilter === '全部' ? 'chip-active' : ''}`}
            onClick={() => props.onPurposeFilterChange('全部')}
          >
            全部用途
          </button>
          {props.purposes.map((purpose) => (
            <button
              key={purpose.id}
              type="button"
              className={`chip flex-shrink-0 ${props.purposeFilter === purpose.name ? 'chip-active' : ''}`}
              onClick={() => props.onPurposeFilterChange(purpose.name)}
            >
              {purpose.name}
            </button>
          ))}
        </div>

        {hasFilter && <FilterSummary count={props.records.length} totals={props.filteredTotals} />}
      </div>

      <div className="mt-4">
        <RecordList
          compact
          records={props.records}
          currentUserId={props.currentUserId}
          onEdit={props.onEdit}
          onDelete={props.onDelete}
          onViewAttachments={props.onViewAttachments}
          emptyTitle={emptyTitle}
          emptyDescription={emptyDescription}
        />
      </div>

      <button
        type="button"
        onClick={() => setAddOpen(true)}
        className="fixed bottom-20 right-4 z-30 flex h-14 w-14 items-center justify-center rounded-full bg-accent text-accent-fg shadow-pop transition active:scale-95"
        aria-label="记一笔"
      >
        <Plus className="h-6 w-6" />
      </button>

      <BottomSheet
        open={addOpen}
        onClose={() => setAddOpen(false)}
        title="记一笔"
        description="金额、用途必填，备注与附件可选"
      >
        <RecordForm
          compact
          purposes={props.purposes}
          defaultPurpose={props.defaultPurpose}
          submitting={props.submitting}
          onCreatePurpose={props.onCreatePurpose}
          onAdd={async (input) => {
            const created = await props.onAdd(input);
            if (created) setAddOpen(false);
            return created;
          }}
        />
      </BottomSheet>
    </Page>
  );
}
