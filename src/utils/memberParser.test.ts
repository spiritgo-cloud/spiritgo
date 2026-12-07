import * as XLSX from 'xlsx';
import { describe, expect, it } from 'vitest';
import {
  buildMemberPreviewRows,
  createMemberTemplateBytes,
  extractCreatableMembers,
  parseMemberSpreadsheetFile,
} from './memberParser';
import { AppUser } from '../types/spiritgo';

describe('memberParser', () => {
  const existingUsers: AppUser[] = [
    {
      id: 'user-budi',
      nik: '10293',
      nama_lengkap: 'Budi Santoso',
      no_wa: '6281298765432',
      role: 'anggota',
      is_active: true,
      created_at: '2026-11-28T00:00:00Z',
    },
    {
      id: 'user-kasir',
      nik: 'ADMIN01',
      nama_lengkap: 'Siti Rahma',
      no_wa: '6287771998277',
      role: 'admin',
      is_active: true,
      created_at: '2026-11-28T00:00:00Z',
    },
  ];

  it('classifies create, skip (existing NIK), and invalid rows with normalization and defaults', () => {
    const preview = buildMemberPreviewRows(
      [
        {
          NIK: 10295,
          'Nama Lengkap': 'Dewi Lestari',
          'No WA': '0812-3456-7890',
          Role: '',
          Password: '',
        },
        {
          nik: '10296',
          nama_lengkap: 'Andi Kasir',
          no_wa: 81398765432,
          role: 'KASIR',
          password: '  Rahasia@12  ',
        },
        {
          nik: 'admin01',
          nama_lengkap: 'Siti Duplikat Sistem',
          no_wa: '08111111111',
          role: 'anggota',
          password: '123456',
        },
        {
          nik: '10295',
          nama_lengkap: 'Dewi Duplikat File',
          no_wa: '081200001111',
          role: 'anggota',
          password: '123456',
        },
        {
          nik: '',
          nama_lengkap: 'Tanpa NIK',
          no_wa: '081200002222',
        },
        {
          nik: '10297',
          nama_lengkap: '',
        },
        {
          nik: '10298',
          nama_lengkap: 'Role Salah',
          role: 'supervisor',
          password: '123456',
        },
        {
          nik: '10299',
          nama_lengkap: 'PIN Pendek',
          role: 'anggota',
          password: '123',
        },
      ],
      existingUsers,
    );

    expect(preview).toHaveLength(8);

    expect(preview[0]).toMatchObject({
      rowIndex: 1,
      nik: '10295',
      nama_lengkap: 'Dewi Lestari',
      no_wa: '6281234567890',
      role: 'anggota',
      password: 'Spirit@123',
      action: 'create',
    });

    expect(preview[1]).toMatchObject({
      rowIndex: 2,
      nik: '10296',
      nama_lengkap: 'Andi Kasir',
      no_wa: '6281398765432',
      role: 'kasir',
      password: 'Rahasia@12',
      action: 'create',
    });

    expect(preview[2]).toMatchObject({
      rowIndex: 3,
      nik: 'admin01',
      action: 'skip',
    });

    expect(preview[3].action).toBe('invalid');
    expect(preview[3].error).toMatch(/duplikat/i);

    expect(preview[4].action).toBe('invalid');
    expect(preview[4].error).toMatch(/Nomor Anggota/i);

    expect(preview[5].action).toBe('invalid');
    expect(preview[5].error).toMatch(/Nama/i);

    expect(preview[6].action).toBe('invalid');
    expect(preview[6].error).toMatch(/role|peran/i);

    expect(preview[7].action).toBe('invalid');
    expect(preview[7].error).toMatch(/minimal 8 karakter/i);

    const creatable = extractCreatableMembers(preview);
    expect(creatable).toEqual([
      {
        nik: '10295',
        nama_lengkap: 'Dewi Lestari',
        no_wa: '6281234567890',
        role: 'anggota',
        password: 'Spirit@123',
      },
      {
        nik: '10296',
        nama_lengkap: 'Andi Kasir',
        no_wa: '6281398765432',
        role: 'kasir',
        password: 'Rahasia@12',
      },
    ]);
  });

  it('parses real .xlsx and .csv member spreadsheets end-to-end and rejects empty files', async () => {
    const ws = XLSX.utils.json_to_sheet([
      {
        nik: 10301,
        nama_lengkap: 'Sari Wulandari',
        no_wa: 81211223344,
        role: '',
        password: '',
      },
      {
        nik: '00456',
        nama_lengkap: 'Agus Leading Zero',
        no_wa: '081355667788',
        role: 'admin',
        password: 'Password@99',
      },
      {
        nik: '10293',
        nama_lengkap: 'Budi Terdaftar',
        no_wa: '6281298765432',
        role: 'anggota',
        password: 'Spirit@123',
      },
      {
        nik: '',
        nama_lengkap: '',
        no_wa: '',
        role: '',
        password: '',
      },
    ]);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Anggota');
    const xlsxBytes = XLSX.write(wb, { type: 'array', bookType: 'xlsx' }) as ArrayBuffer;
    const xlsxFile = new File([xlsxBytes], 'anggota_baru.xlsx', {
      type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    });

    const parsedXlsx = await parseMemberSpreadsheetFile(xlsxFile, existingUsers);
    expect(parsedXlsx).toHaveLength(3);
    expect(parsedXlsx[0]).toMatchObject({
      nik: '10301',
      nama_lengkap: 'Sari Wulandari',
      no_wa: '6281211223344',
      role: 'anggota',
      password: 'Spirit@123',
      action: 'create',
    });
    expect(parsedXlsx[1]).toMatchObject({
      nik: '00456',
      nama_lengkap: 'Agus Leading Zero',
      no_wa: '6281355667788',
      role: 'admin',
      password: 'Password@99',
      action: 'create',
    });
    expect(parsedXlsx[2]).toMatchObject({
      nik: '10293',
      action: 'skip',
    });

    const csvFile = new File(
      ['NIK,Nama Lengkap,No WA,Role,Password\n10302,Rudi Hartono,085611122233,,\n'],
      'anggota.csv',
      { type: 'text/csv' },
    );
    const parsedCsv = await parseMemberSpreadsheetFile(csvFile, existingUsers);
    expect(parsedCsv).toHaveLength(1);
    expect(parsedCsv[0]).toMatchObject({
      nik: '10302',
      nama_lengkap: 'Rudi Hartono',
      no_wa: '6285611122233',
      role: 'anggota',
      password: 'Spirit@123',
      action: 'create',
    });

    const weakPassCsv = new File(
      [
        'NIK,Nama Lengkap,No WA,Role,Password\n10303,Siti Lemah,085611122244,,123456\n10304,Budi Spasi,085611122255,,Abc 1234!\n',
      ],
      'lemah.csv',
      { type: 'text/csv' },
    );
    const parsedWeak = await parseMemberSpreadsheetFile(weakPassCsv, existingUsers);
    expect(parsedWeak[0]).toMatchObject({ nik: '10303', action: 'invalid' });
    expect(parsedWeak[1]).toMatchObject({ nik: '10304', action: 'invalid' });

    const emptyCsv = new File(['nik,nama_lengkap,no_wa,role,password\n'], 'kosong.csv', {
      type: 'text/csv',
    });
    await expect(parseMemberSpreadsheetFile(emptyCsv, existingUsers)).rejects.toThrow(/kosong/i);
  });

  it('builds a valid .xlsx member template with standard headers and parseable sample rows', async () => {
    const bytes = await createMemberTemplateBytes();
    const wb = XLSX.read(bytes, { type: 'array' });
    expect(wb.SheetNames.length).toBeGreaterThan(0);

    const firstSheet = wb.Sheets[wb.SheetNames[0]];
    const rows = XLSX.utils.sheet_to_json<Record<string, unknown>>(firstSheet, { defval: '' });
    expect(rows.length).toBeGreaterThanOrEqual(2);
    expect(Object.keys(rows[0])).toEqual([
      'nomor_anggota',
      'nama_lengkap',
      'no_wa',
      'role',
      'password',
    ]);

    const file = new File([bytes], 'template_anggota_spiritgo.xlsx', {
      type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    });
    const preview = await parseMemberSpreadsheetFile(file, existingUsers);
    expect(preview.length).toBeGreaterThanOrEqual(2);
    expect(preview.every((r) => r.action === 'create')).toBe(true);
  });

  it('rejects invalid extensions, empty files, and oversized member spreadsheets above 5 MB', async () => {
    const badExt = new File(['nik,nama\n101,Ali'], 'anggota.txt', { type: 'text/plain' });
    await expect(parseMemberSpreadsheetFile(badExt, existingUsers)).rejects.toThrow(
      /xlsx|xls|csv/i,
    );

    const emptyFile = new File([], 'anggota.csv', { type: 'text/csv' });
    await expect(parseMemberSpreadsheetFile(emptyFile, existingUsers)).rejects.toThrow(/kosong/i);

    const oversized = new File([new Uint8Array(5 * 1024 * 1024 + 1)], 'anggota_besar.xlsx', {
      type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    });
    await expect(parseMemberSpreadsheetFile(oversized, existingUsers)).rejects.toThrow(/5 MB/i);
  });
});
