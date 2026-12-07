import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Download,
  FileSpreadsheet,
  SkipForward,
  Upload,
  X,
} from 'lucide-react';
import {
  AppUser,
  MemberBulkImportResult,
  MemberImportPreviewRow,
  UserRole,
} from '../../types/spiritgo';
import { downloadMemberTemplate, parseMemberSpreadsheetFile } from '../../utils/memberParser';
import { canActorCreateRole, getRoleLabel } from '../../utils/permissions';

interface MemberBulkUploadModalProps {
  open: boolean;
  actorRole?: UserRole;
  existingUsers: AppUser[];
  onClose: () => void;
  onImport: (
    rows: MemberImportPreviewRow[],
    options?: {
      onProgress?: (progress: { processed: number; total: number }) => void;
    },
  ) => Promise<MemberBulkImportResult>;
  onNotifyError: (message: string) => void;
}

export function MemberBulkUploadModal({
  open,
  actorRole = 'admin',
  existingUsers,
  onClose,
  onImport,
  onNotifyError,
}: MemberBulkUploadModalProps) {
  const [fileName, setFileName] = useState('');
  const [previewRows, setPreviewRows] = useState<MemberImportPreviewRow[]>([]);
  const [parsing, setParsing] = useState(false);
  const [importing, setImporting] = useState(false);
  const [progress, setProgress] = useState({ processed: 0, total: 0 });
  const [importResult, setImportResult] = useState<MemberBulkImportResult | null>(null);

  const summary = useMemo(() => {
    let createCount = 0;
    let skipCount = 0;
    let invalidCount = 0;
    for (const row of previewRows) {
      if (row.action === 'create') createCount += 1;
      else if (row.action === 'skip') skipCount += 1;
      else invalidCount += 1;
    }
    return { createCount, skipCount, invalidCount };
  }, [previewRows]);

  if (!open) return null;

  function resetAndClose() {
    if (importing) return;
    setFileName('');
    setPreviewRows([]);
    setParsing(false);
    setProgress({ processed: 0, total: 0 });
    setImportResult(null);
    onClose();
  }

  async function handleFileSelect(file: File) {
    setParsing(true);
    setImportResult(null);
    try {
      const parsed = await parseMemberSpreadsheetFile(file, existingUsers);
      const guarded = parsed.map((row) => {
        if (row.action === 'create' && !canActorCreateRole(actorRole, row.role)) {
          return {
            ...row,
            action: 'invalid' as const,
            error: 'Kasir hanya dapat menambahkan akun dengan peran Anggota.',
          };
        }
        return row;
      });
      setFileName(file.name);
      setPreviewRows(guarded);
    } catch (err) {
      onNotifyError((err as Error).message || 'Gagal membaca file spreadsheet anggota.');
    } finally {
      setParsing(false);
    }
  }

  async function handleTemplateDownload() {
    try {
      await downloadMemberTemplate();
    } catch (err) {
      onNotifyError((err as Error).message || 'Gagal mengunduh template Excel.');
    }
  }

  async function handleCommit() {
    if (summary.createCount === 0 || importing) return;
    setImporting(true);
    setProgress({ processed: 0, total: summary.createCount });
    try {
      const result = await onImport(previewRows, {
        onProgress: (next) => setProgress(next),
      });
      setImportResult(result);
    } catch (err) {
      onNotifyError((err as Error).message || 'Gagal memproses upload massal anggota.');
    } finally {
      setImporting(false);
    }
  }

  const progressPct =
    progress.total > 0 ? Math.min(100, Math.round((progress.processed / progress.total) * 100)) : 0;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-charcoal/40 p-4 spirit-fade-in"
      role="dialog"
      aria-modal="true"
      aria-labelledby="bulk-member-title"
    >
      <div className="flex max-h-[90vh] w-full max-w-4xl flex-col rounded-2xl border border-hairline bg-paper-white p-6 spirit-modal-in">
        <div className="flex items-start justify-between gap-4">
          <div>
            <h2 id="bulk-member-title" className="text-lg font-semibold text-graphite">
              Upload Massal Data Anggota
            </h2>
            <p className="mt-1 text-xs font-medium text-[#595959]">
              Unggah file <code className="font-mono">.xlsx</code>,{' '}
              <code className="font-mono">.xls</code>, atau <code className="font-mono">.csv</code>{' '}
              dengan kolom <code className="font-mono">nomor_anggota</code>,{' '}
              <code className="font-mono">nama_lengkap</code>,{' '}
              <code className="font-mono">no_wa</code>, <code className="font-mono">role</code>, dan{' '}
              <code className="font-mono">password</code>. No. Anggota yang sudah terdaftar otomatis
              dilewati.
            </p>
          </div>
          <button
            type="button"
            disabled={importing}
            aria-label="Tutup upload massal anggota"
            onClick={resetAndClose}
            className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-fog text-graphite hover:bg-[#ececec] disabled:opacity-40"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="mt-4 flex-1 space-y-4 overflow-y-auto pr-1">
          {!importResult && (
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <label
                htmlFor="member-bulk-file"
                className={`flex flex-1 cursor-pointer items-center gap-3 rounded-2xl border-2 border-dashed border-border-strong bg-fog px-5 py-4 transition-colors hover:border-ember-orange ${
                  importing ? 'pointer-events-none opacity-60' : ''
                }`}
              >
                <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-paper-white text-ember-orange">
                  <Upload className="h-5 w-5" />
                </div>
                <div className="min-w-0">
                  <p className="truncate text-sm font-semibold text-graphite">
                    {parsing
                      ? 'Membaca file anggota...'
                      : fileName || 'Pilih file spreadsheet anggota (.xlsx, .xls, .csv)'}
                  </p>
                  <p className="text-xs text-[#595959]">
                    Role kosong menjadi <code className="font-mono">anggota</code> · Password kosong
                    menjadi <code className="font-mono">Spirit@123</code> (min. 8 karakter: huruf,
                    angka, simbol)
                  </p>
                </div>
                <input
                  id="member-bulk-file"
                  aria-label="Pilih file spreadsheet anggota"
                  type="file"
                  accept=".xlsx,.xls,.csv"
                  disabled={importing || parsing}
                  className="hidden"
                  onChange={(e) => {
                    const selected = e.target.files?.[0];
                    if (selected) void handleFileSelect(selected);
                    e.target.value = '';
                  }}
                />
              </label>

              <button
                type="button"
                disabled={importing}
                onClick={() => void handleTemplateDownload()}
                className="inline-flex min-h-[40px] shrink-0 items-center justify-center gap-2 rounded-lg bg-fog px-4 py-2 text-xs font-semibold text-graphite transition-colors hover:bg-[#ececec] disabled:opacity-50"
              >
                <Download className="h-4 w-4 text-ember-orange" />
                <span>Template (.xlsx)</span>
              </button>
            </div>
          )}

          {importing && (
            <div className="space-y-2 rounded-xl border border-hairline bg-fog p-4">
              <div className="flex items-center justify-between text-xs font-semibold text-graphite">
                <span>Menambahkan akun anggota baru secara bertahap...</span>
                <span className="tabular-nums">
                  {progress.processed} / {progress.total} diproses
                </span>
              </div>
              <div className="h-2.5 w-full overflow-hidden rounded-full bg-paper-white">
                <div
                  className="h-full rounded-full bg-ember-orange transition-[width]"
                  style={{ width: `${progressPct}%` }}
                />
              </div>
            </div>
          )}

          {importResult && (
            <div className="space-y-3 rounded-xl border border-hairline bg-fog p-4">
              <div className="flex items-center gap-2 text-sm font-semibold text-graphite">
                <CheckCircle2 className="h-5 w-5 text-verdant-green" />
                <span>Ringkasan Upload Massal Anggota</span>
              </div>
              <div className="flex flex-wrap gap-2 text-xs font-semibold">
                <span className="rounded-lg bg-[#eaf9ef] px-3 py-1.5 text-verdant-green tabular-nums">
                  {importResult.created} Berhasil Ditambahkan
                </span>
                <span className="rounded-lg bg-[#fff6e5] px-3 py-1.5 text-amber tabular-nums">
                  {importResult.skipped} Dilewati (No. Anggota Terdaftar)
                </span>
                {importResult.failed.length > 0 && (
                  <span className="rounded-lg bg-[#ffecef] px-3 py-1.5 text-alert-red tabular-nums">
                    {importResult.failed.length} Gagal Diproses
                  </span>
                )}
              </div>
              {importResult.failed.length > 0 && (
                <div className="space-y-2 rounded-xl border border-[#f5c2c7] bg-paper-white p-4 text-xs text-graphite">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="inline-flex items-center gap-1 rounded-lg border border-[#f5c2c7] bg-[#ffecef] px-2.5 py-0.5 text-xs font-semibold text-alert-red">
                      <AlertTriangle className="h-3 w-3" />
                      Gagal Simpan
                    </span>
                    <p className="font-semibold text-graphite">
                      Detail baris gagal saat penyimpanan:
                    </p>
                  </div>
                  <ul className="list-disc space-y-1 pl-4 text-[#595959]">
                    {importResult.failed.map((item) => (
                      <li key={`${item.rowIndex}-${item.nik}`} className="tabular-nums">
                        Baris {item.rowIndex} · No. Anggota {item.nik} ({item.nama_lengkap}):{' '}
                        {item.error}
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </div>
          )}

          {previewRows.length > 0 && !importResult && (
            <div className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-xs font-semibold text-graphite">
                  <FileSpreadsheet className="h-4 w-4 text-ember-orange" />
                  <span>Pratinjau Data ({previewRows.length} baris terbaca)</span>
                </div>
                <div className="flex flex-wrap gap-2 text-xs font-semibold">
                  <span className="rounded-lg bg-[#eaf9ef] px-3 py-1 text-verdant-green tabular-nums">
                    {summary.createCount} Baru
                  </span>
                  <span className="rounded-lg bg-[#fff6e5] px-3 py-1 text-amber tabular-nums">
                    {summary.skipCount} Dilewati (No. Anggota Terdaftar)
                  </span>
                  <span className="rounded-lg bg-[#ffecef] px-3 py-1 text-alert-red tabular-nums">
                    {summary.invalidCount} Error
                  </span>
                </div>
              </div>

              <div className="max-h-[300px] overflow-auto rounded-xl border border-hairline">
                <table className="w-full min-w-[680px] text-left text-xs">
                  <thead className="sticky top-0 bg-fog text-[#737373]">
                    <tr className="border-b border-hairline font-semibold">
                      <th className="px-3 py-2.5">Baris</th>
                      <th className="px-3 py-2.5">Status</th>
                      <th className="px-3 py-2.5">No. Anggota</th>
                      <th className="px-3 py-2.5">Nama Lengkap</th>
                      <th className="px-3 py-2.5">No. WhatsApp</th>
                      <th className="px-3 py-2.5">Peran</th>
                      <th className="px-3 py-2.5">Keterangan</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-hairline bg-paper-white">
                    {previewRows.map((row) => (
                      <tr key={`${row.rowIndex}-${row.nik}`} className="hover:bg-fog/50">
                        <td className="px-3 py-2.5 font-mono text-[#737373] tabular-nums">
                          #{row.rowIndex}
                        </td>
                        <td className="px-3 py-2.5">
                          {row.action === 'create' && (
                            <span className="inline-flex items-center gap-1 rounded-lg bg-[#eaf9ef] px-2.5 py-1 text-xs font-semibold text-verdant-green">
                              <CheckCircle2 className="h-3 w-3" /> Baru
                            </span>
                          )}
                          {row.action === 'skip' && (
                            <span className="inline-flex items-center gap-1 rounded-lg bg-[#fff6e5] px-2.5 py-1 text-xs font-semibold text-amber">
                              <SkipForward className="h-3 w-3" /> Dilewati
                            </span>
                          )}
                          {row.action === 'invalid' && (
                            <span className="inline-flex items-center gap-1 rounded-lg bg-[#ffecef] px-2.5 py-1 text-xs font-semibold text-alert-red">
                              <AlertTriangle className="h-3 w-3" /> Error
                            </span>
                          )}
                        </td>
                        <td className="px-3 py-2.5 font-mono font-semibold text-graphite tabular-nums">
                          {row.nik}
                        </td>
                        <td className="px-3 py-2.5 font-semibold text-graphite">
                          {row.nama_lengkap}
                        </td>
                        <td className="px-3 py-2.5 text-[#595959] tabular-nums">
                          {row.no_wa || '-'}
                        </td>
                        <td className="px-3 py-2.5">
                          <span className="rounded-lg bg-fog px-2.5 py-0.5 text-xs font-semibold text-graphite">
                            {getRoleLabel(row.role)}
                          </span>
                        </td>
                        <td className="px-3 py-2.5">
                          {row.action === 'create' && (
                            <span className="text-[#595959]">Siap ditambahkan</span>
                          )}
                          {row.action === 'skip' && (
                            <span className="font-medium text-amber">
                              No. Anggota sudah terdaftar
                            </span>
                          )}
                          {row.action === 'invalid' && (
                            <span className="font-medium text-alert-red">{row.error}</span>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>

        <div className="mt-5 flex flex-wrap items-center justify-end gap-2 border-t border-hairline pt-4">
          {importResult ? (
            <button
              type="button"
              onClick={resetAndClose}
              className="min-h-[40px] rounded-lg bg-graphite px-5 py-2 text-xs font-semibold text-paper-white transition-colors hover:bg-charcoal"
            >
              Selesai &amp; Tutup
            </button>
          ) : (
            <>
              <button
                type="button"
                disabled={importing}
                onClick={resetAndClose}
                className="min-h-[40px] rounded-lg bg-fog px-5 py-2 text-xs font-semibold text-graphite transition-colors hover:bg-[#ececec] disabled:opacity-50"
              >
                Batal
              </button>
              <button
                type="button"
                disabled={importing || summary.createCount === 0}
                onClick={() => void handleCommit()}
                className="inline-flex min-h-[40px] items-center gap-2 rounded-lg bg-ember-orange px-5 py-2 text-xs font-semibold text-paper-white transition-colors hover:bg-signal-red-orange disabled:opacity-50"
              >
                <CheckCircle2 className="h-4 w-4" />
                <span className="tabular-nums">
                  {importing
                    ? `Menyimpan (${progress.processed}/${progress.total})...`
                    : `Simpan ${summary.createCount} Anggota Baru`}
                </span>
              </button>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
