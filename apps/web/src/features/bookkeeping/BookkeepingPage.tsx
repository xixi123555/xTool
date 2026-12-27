import type { BookkeepingRecord } from '@xtool/shared';
import { useEffect, useMemo, useState } from 'react';

import { useIsMobile } from '../../shared/hooks/useMediaQuery';
import { useAuthStore } from '../../shared/store/auth';
import { Page, Spinner } from '../../shared/ui/Page';
import { AttachmentViewer } from './components/AttachmentViewer';
import { EditRecordDialog } from './components/EditRecordDialog';
import { PurposeManager } from './components/PurposeManager';
import { BookkeepingDesktop } from './desktop/BookkeepingDesktop';
import { useBookkeeping } from './hooks/useBookkeeping';
import { BookkeepingMobile } from './mobile/BookkeepingMobile';
import {
  ALL_TIME_VALUE,
  computeTotals,
  currentMonthKey,
  filterByMonth,
  filterByPurpose,
  filterByType,
  formatMonthLabel,
  searchRecords,
} from './lib/bookkeeping';
import type { RecordFilterType } from './viewTypes';

export function BookkeepingPage() {
  const isMobile = useIsMobile();
  const userId = useAuthStore((state) => state.user?.id);
  const bookkeeping = useBookkeeping();

  const [month, setMonth] = useState(ALL_TIME_VALUE);
  const [filterType, setFilterType] = useState<RecordFilterType>('all');
  const [purposeFilter, setPurposeFilter] = useState('全部');
  const [keyword, setKeyword] = useState('');
  const [purposeManagerOpen, setPurposeManagerOpen] = useState(false);
  const [attachmentRecord, setAttachmentRecord] = useState<BookkeepingRecord | null>(null);
  const [editingRecord, setEditingRecord] = useState<BookkeepingRecord | null>(null);

  useEffect(() => {
    if (
      purposeFilter !== '全部' &&
      !bookkeeping.purposes.some((item) => item.name === purposeFilter)
    ) {
      setPurposeFilter('全部');
    }
  }, [bookkeeping.purposes, purposeFilter]);

  const monthRecords = useMemo(
    () => filterByMonth(bookkeeping.records, month),
    [bookkeeping.records, month],
  );

  const records = useMemo(() => {
    const byType = filterByType(monthRecords, filterType);
    const byPurpose = filterByPurpose(byType, purposeFilter);
    return searchRecords(byPurpose, keyword);
  }, [monthRecords, filterType, purposeFilter, keyword]);

  const totals = useMemo(() => computeTotals(monthRecords), [monthRecords]);
  const filteredTotals = useMemo(() => computeTotals(records), [records]);

  if (bookkeeping.loading) {
    return (
      <Page>
        <Spinner />
      </Page>
    );
  }

  const viewProps = {
    records,
    totals,
    filteredTotals,
    purposes: bookkeeping.purposes,
    defaultPurpose: bookkeeping.defaultPurpose,
    month,
    monthLabel: formatMonthLabel(month),
    filterType,
    purposeFilter,
    keyword,
    currentUserId: userId,
    submitting: bookkeeping.submitting,
    onFilterTypeChange: setFilterType,
    onPurposeFilterChange: setPurposeFilter,
    onMonthChange: setMonth,
    onKeywordChange: setKeyword,
    onCreatePurpose: bookkeeping.addPurpose,
    onOpenPurposeManager: () => setPurposeManagerOpen(true),
    onEdit: (record: BookkeepingRecord) => setEditingRecord(record),
    onDelete: (record: BookkeepingRecord) => void bookkeeping.removeRecord(record),
    onViewAttachments: (record: BookkeepingRecord) => setAttachmentRecord(record),
    onAdd: async (input: Parameters<typeof bookkeeping.addRecord>[0]) => {
      const created = await bookkeeping.addRecord(input);
      // 不限时间时新记录已经在列表里；按月查看时跳回本月，保证刚记的一笔可见
      if (created && month) setMonth(currentMonthKey());
      return created;
    },
  };

  return (
    <>
      {isMobile ? <BookkeepingMobile {...viewProps} /> : <BookkeepingDesktop {...viewProps} />}

      <PurposeManager
        open={purposeManagerOpen}
        mobile={isMobile}
        purposes={bookkeeping.purposes}
        onClose={() => setPurposeManagerOpen(false)}
        onAdd={bookkeeping.addPurpose}
        onRename={bookkeeping.renamePurpose}
        onRemove={bookkeeping.removePurpose}
        onSetDefault={bookkeeping.makePurposeDefault}
      />

      <AttachmentViewer
        open={Boolean(attachmentRecord)}
        mobile={isMobile}
        record={attachmentRecord}
        currentUserId={userId}
        onClose={() => setAttachmentRecord(null)}
        onChanged={() => void bookkeeping.refreshRecords()}
      />

      <EditRecordDialog
        record={editingRecord}
        mobile={isMobile}
        purposes={bookkeeping.purposes}
        submitting={bookkeeping.submitting}
        onCreatePurpose={bookkeeping.addPurpose}
        onClose={() => setEditingRecord(null)}
        onUpdate={async (record, input) => {
          const updated = await bookkeeping.updateRecord(record, input);
          if (updated) setEditingRecord(null);
          return updated;
        }}
      />
    </>
  );
}
