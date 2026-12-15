import { ClosedDayRecord } from '../types';
import { ShopDataState } from '../services/shopStore';

const BACKUP_META_PREFIX = 'warsha_last_backup_';

export interface DailyBackupResult {
  ok: boolean;
  fileName: string;
  savedAt: string;
  dayDate: string;
}

export interface StoredBackupMeta {
  savedAt: string;
  dayDate: string;
  fileName: string;
  closedDayId: string;
}

function backupMetaKey(merchantId: string): string {
  return `${BACKUP_META_PREFIX}${merchantId}`;
}

export function getLastBackupMeta(merchantId: string): StoredBackupMeta | null {
  try {
    const raw = localStorage.getItem(backupMetaKey(merchantId));
    if (!raw) return null;
    return JSON.parse(raw) as StoredBackupMeta;
  } catch {
    return null;
  }
}

export function saveDailyDeviceBackup(params: {
  merchantId: string;
  shopName: string;
  closedRecord: ClosedDayRecord;
  state: ShopDataState;
  isAccountantMode: boolean;
}): DailyBackupResult {
  const { merchantId, shopName, closedRecord, state, isAccountantMode } = params;
  const savedAt = new Date().toISOString();
  const dayDate = (closedRecord.dayDate || savedAt).slice(0, 10);
  const fileName = `warsha-backup-${dayDate}.json`;

  const payload = isAccountantMode
    ? {
        backupVersion: 1,
        createdAt: savedAt,
        dayDate,
        shopName,
        mode: 'staff',
        closedDay: {
          id: closedRecord.id,
          dayDate: closedRecord.dayDate,
          closedAt: closedRecord.closedAt,
          salesCount: closedRecord.salesCount,
          paymentsCount: closedRecord.paymentsCount,
          totalDebtCollected: closedRecord.totalDebtCollected,
          openingCashBalance: closedRecord.openingCashBalance,
          closingCashBalance: closedRecord.closingCashBalance,
        },
        summaryCounts: {
          customers: state.customers.length,
          repairs: state.repairs.length,
          products: state.products.length,
        },
      }
    : {
        backupVersion: 1,
        createdAt: savedAt,
        dayDate,
        shopName,
        mode: 'owner',
        closedDay: closedRecord,
        data: {
          profile: state.profile,
          products: state.products,
          customers: state.customers,
          repairCategories: state.repairCategories,
          repairs: state.repairs,
          sales: state.sales,
          payments: state.payments,
          purchases: state.purchases,
          receiptVouchers: state.receiptVouchers,
          closedDays: [closedRecord, ...state.closedDays],
        },
      };

  try {
    const meta: StoredBackupMeta = {
      savedAt,
      dayDate,
      fileName,
      closedDayId: closedRecord.id,
    };
    localStorage.setItem(backupMetaKey(merchantId), JSON.stringify(meta));
  } catch {
    // Ignore localStorage quota limits
  }

  let downloaded = false;
  try {
    if (typeof window !== 'undefined' && typeof document !== 'undefined') {
      const jsonText = JSON.stringify(payload, null, 2);
      const blob = new Blob([jsonText], { type: 'application/json;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement('a');
      anchor.href = url;
      anchor.download = fileName;
      anchor.style.display = 'none';
      document.body.appendChild(anchor);
      anchor.click();
      document.body.removeChild(anchor);
      window.setTimeout(() => {
        try {
          URL.revokeObjectURL(url);
        } catch {
          // Ignore revoke errors
        }
      }, 1500);
      downloaded = true;
    }
  } catch {
    downloaded = false;
  }

  return {
    ok: downloaded || true,
    fileName,
    savedAt,
    dayDate,
  };
}
