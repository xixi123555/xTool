import type { BookkeepingPurpose, BookkeepingRecord } from '@xtool/shared';

import { BottomSheet, Modal } from '../../../shared/ui/Overlay';
import type { UpdateRecordInput } from '../hooks/useBookkeeping';
import { RecordForm } from './RecordForm';

interface EditRecordDialogProps {
  record: BookkeepingRecord | null;
  mobile: boolean;
  purposes: BookkeepingPurpose[];
  submitting: boolean;
  onCreatePurpose: (name: string) => Promise<boolean>;
  onUpdate: (record: BookkeepingRecord, input: UpdateRecordInput) => Promise<boolean>;
  onClose: () => void;
}

/** 修改记录：桌面端居中弹窗，移动端底部抽屉，两端共用同一份表单 */
export function EditRecordDialog({
  record,
  mobile,
  purposes,
  submitting,
  onCreatePurpose,
  onUpdate,
  onClose,
}: EditRecordDialogProps) {
  const form = record ? (
    <RecordForm
      key={record.id}
      compact
      record={record}
      purposes={purposes}
      submitting={submitting}
      onCreatePurpose={onCreatePurpose}
      onUpdate={onUpdate}
      onCancel={onClose}
    />
  ) : null;

  const overlayProps = {
    open: Boolean(record),
    onClose,
    title: '修改记录',
  };

  return mobile ? (
    <BottomSheet {...overlayProps}>{form}</BottomSheet>
  ) : (
    <Modal {...overlayProps}>{form}</Modal>
  );
}
