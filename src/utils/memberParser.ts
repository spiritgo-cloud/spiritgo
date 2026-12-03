import { AppUser, MemberBulkRow, MemberImportPreviewRow, UserRole } from '../types/spiritgo';
import { normalizeIndoPhone } from './formatters';

const NIK_KEYS = ['nik', 'no_anggota', 'nomor_anggota', 'id_anggota', 'employee_id'];
const NAME_KEYS = ['nama_lengkap', 'nama', 'nama_anggota', 'nama_karyawan', 'full_name', 'name'];
const WA_KEYS = ['no_wa', 'no_whatsapp', 'whatsapp', 'wa', 'no_hp', 'hp', 'telepon', 'no_telepon', 'phone'];
const ROLE_KEYS = ['role', 'peran', 'jabatan', 'hak_akses'];
const PASSWORD_KEYS = ['password', 'pin', 'kata_sandi', 'sandi'];

function normalizeHeaderKey(key: string): string {
  return key.trim().toLowerCase().replace(/[\s-]+/g, '_');
}

function pickField(row: Record<string, unknown>, candidates: string[]): unknown {
  for (const [rawKey, val] of Object.entries(row)) {
    if (candidates.includes(normalizeHeaderKey(rawKey))) {
      return val;
    }
  }
  return undefined;
}

function cellToString(raw: unknown): string {
  if (typeof raw === 'number') {
    return Number.isFinite(raw) ? String(raw).trim() : '';
  }
  return String(raw ?? '').trim();
}

function isBlankRow(fields: string[]): boolean {
  return fields.every((value) => value === '');
}

/**
 * Parses raw spreadsheet row objects into validated member import preview rows
 * against the active user list, normalizing WhatsApp numbers and defaults.
 */
export function buildMemberPreviewRows(
  rawObjects: Array<Record<string, unknown>>,
  existingUsers: AppUser[],
): MemberImportPreviewRow[] {
  const existingNikSet = new Set(existingUsers.map((u) => u.nik.trim().toLowerCase()));
  const seenNiksInFile = new Set<string>();
  const result: MemberImportPreviewRow[] = [];

  rawObjects.forEach((obj, idx) => {
    const nik = cellToString(pickField(obj, NIK_KEYS));
    const nama_lengkap = cellToString(pickField(obj, NAME_KEYS));
    const rawWa = cellToString(pickField(obj, WA_KEYS));
    const rawRole = cellToString(pickField(obj, ROLE_KEYS));
    const rawPassword = cellToString(pickField(obj, PASSWORD_KEYS));

    if (isBlankRow([nik, nama_lengkap, rawWa, rawRole, rawPassword])) {
      return;
    }

    const rowIndex = idx + 1;
    const no_wa = rawWa === '-' ? '' : normalizeIndoPhone(rawWa);
    const roleLower = rawRole.toLowerCase();
    const role: UserRole = roleLower === 'admin' ? 'admin' : 'anggota';
    const password = rawPassword || '123456';

    if (!nik) {
      result.push({
        rowIndex,
        nik: `(Baris ${rowIndex})`,
        nama_lengkap: nama_lengkap || '-',
        no_wa,
        role,
        rawRole,
        password,
        action: 'invalid',
        error: 'Kolom NIK wajib diisi.',
      });
      return;
    }

    if (!nama_lengkap) {
      result.push({
        rowIndex,
        nik,
        nama_lengkap: '-',
        no_wa,
        role,
        rawRole,
        password,
        action: 'invalid',
        error: 'Kolom Nama Lengkap wajib diisi.',
      });
      return;
    }

    const nikLower = nik.toLowerCase();
    if (seenNiksInFile.has(nikLower)) {
      result.push({
        rowIndex,
        nik,
        nama_lengkap,
        no_wa,
        role,
        rawRole,
        password,
        action: 'invalid',
        error: `NIK ${nik} duplikat di dalam file.`,
      });
      return;
    }
    seenNiksInFile.add(nikLower);

    if (existingNikSet.has(nikLower)) {
      result.push({
        rowIndex,
        nik,
        nama_lengkap,
        no_wa,
        role,
        rawRole,
        password,
        action: 'skip',
      });
      return;
    }

    if (rawRole !== '' && roleLower !== 'anggota' && roleLower !== 'admin') {
      result.push({
        rowIndex,
        nik,
        nama_lengkap,
        no_wa,
        role: 'anggota',
        rawRole,
        password,
        action: 'invalid',
        error: `Role "${rawRole}" tidak valid (isi anggota atau admin).`,
      });
      return;
    }

    if (rawPassword !== '' && rawPassword.length < 6) {
      result.push({
        rowIndex,
        nik,
        nama_lengkap,
        no_wa,
        role,
        rawRole,
        password,
        action: 'invalid',
        error: 'Password / PIN minimal 6 karakter.',
      });
      return;
    }

    result.push({
      rowIndex,
      nik,
      nama_lengkap,
      no_wa,
      role,
      rawRole,
      password,
      action: 'create',
    });
  });

  return result;
}

export function extractCreatableMembers(previewRows: MemberImportPreviewRow[]): MemberBulkRow[] {
  return previewRows
    .filter((r) => r.action === 'create')
    .map(({ nik, nama_lengkap, no_wa, role, password }) => ({
      nik,
      nama_lengkap,
      no_wa,
      role,
      password,
    }));
}

async function readFileBuffer(file: File): Promise<ArrayBuffer> {
  if (typeof file.arrayBuffer === 'function') {
    return file.arrayBuffer();
  }
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result as ArrayBuffer);
    reader.onerror = () => reject(new Error('Gagal membaca file spreadsheet.'));
    reader.readAsArrayBuffer(file);
  });
}

/**
 * Reads an uploaded .xlsx, .xls, or .csv member file and classifies rows against existing users.
 */
export async function parseMemberSpreadsheetFile(
  file: File,
  existingUsers: AppUser[],
): Promise<MemberImportPreviewRow[]> {
  const XLSX = await import('xlsx');
  const buffer = await readFileBuffer(file);
  const workbook = XLSX.read(buffer, { type: 'array' });
  const firstSheetName = workbook.SheetNames[0];
  if (!firstSheetName) {
    throw new Error('File tidak memiliki sheet data.');
  }

  const sheet = workbook.Sheets[firstSheetName];
  const rawRows = XLSX.utils.sheet_to_json<Record<string, unknown>>(sheet, { defval: '' });
  if (rawRows.length === 0) {
    throw new Error('File kosong atau header kolom tidak terbaca.');
  }

  const preview = buildMemberPreviewRows(rawRows, existingUsers);
  if (preview.length === 0) {
    throw new Error('File kosong atau tidak berisi baris data anggota.');
  }
  return preview;
}

function buildMemberTemplateWorkbook(XLSX: typeof import('xlsx')) {
  const sampleRows = [
    {
      nik: '10295',
      nama_lengkap: 'Dewi Lestari',
      no_wa: '081234567890',
      role: 'anggota',
      password: '123456',
    },
    {
      nik: '90002',
      nama_lengkap: 'Andi Kasir',
      no_wa: '6281398765432',
      role: 'admin',
      password: '',
    },
  ];

  const ws = XLSX.utils.json_to_sheet(sampleRows, {
    header: ['nik', 'nama_lengkap', 'no_wa', 'role', 'password'],
  });
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'Anggota');
  return wb;
}

export async function createMemberTemplateBytes(): Promise<ArrayBuffer> {
  const XLSX = await import('xlsx');
  const wb = buildMemberTemplateWorkbook(XLSX);
  return XLSX.write(wb, { type: 'array', bookType: 'xlsx' }) as ArrayBuffer;
}

export async function downloadMemberTemplate(): Promise<void> {
  const XLSX = await import('xlsx');
  const wb = buildMemberTemplateWorkbook(XLSX);
  XLSX.writeFile(wb, 'template_anggota_spiritgo.xlsx');
}
