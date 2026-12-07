import React, { useEffect, useMemo, useState } from 'react';
import {
  Download,
  Edit3,
  KeyRound,
  MoreVertical,
  Search,
  Upload,
  UserCheck,
  UserPlus,
  UserX,
  X,
} from 'lucide-react';
import { useSpiritGo } from '../../context/SpiritGoContext';
import { AppUser, UserRole } from '../../types/spiritgo';
import {
  ALLOWED_PASSWORD_SYMBOLS_LABEL,
  DEFAULT_INITIAL_PASSWORD,
  formatAuto62PhoneInput,
} from '../../utils/formatters';
import {
  canActorManageTargetUser,
  canActorViewUser,
  getRoleLabel,
  isAdminOnlyRole,
} from '../../utils/permissions';
import { downloadMemberTemplate } from '../../utils/memberParser';
import { TwoToneHeading } from '../common/BrandMark';
import { WaPhoneInput } from '../common/WaPhoneInput';
import { MemberBulkUploadModal } from './MemberBulkUploadModal';

export function MembersView() {
  const {
    users,
    user: currentUser,
    addMember,
    bulkImportMembers,
    editMember,
    resetPassword,
    setMemberActive,
    notify,
  } = useSpiritGo();
  const [search, setSearch] = useState('');
  const [openMenuId, setOpenMenuId] = useState<string | null>(null);
  const [bulkModalOpen, setBulkModalOpen] = useState(false);
  const [formMode, setFormMode] = useState<'closed' | 'create' | 'edit'>('closed');
  const [editingUserId, setEditingUserId] = useState<string | null>(null);
  const [nik, setNik] = useState('');
  const [nama, setNama] = useState('');
  const [noWa, setNoWa] = useState('');
  const [role, setRole] = useState<UserRole>('anggota');
  const [password, setPassword] = useState(DEFAULT_INITIAL_PASSWORD);
  const [saving, setSaving] = useState(false);

  const [resetTarget, setResetTarget] = useState<AppUser | null>(null);
  const [resetPin, setResetPin] = useState(DEFAULT_INITIAL_PASSWORD);
  const [resetting, setResetting] = useState(false);
  const [togglingId, setTogglingId] = useState<string | null>(null);

  useEffect(() => {
    if (!openMenuId) return;
    function onPointerDown(e: PointerEvent) {
      const target = e.target as HTMLElement | null;
      if (!target?.closest('[data-member-menu]')) {
        setOpenMenuId(null);
      }
    }
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === 'Escape') setOpenMenuId(null);
    }
    document.addEventListener('pointerdown', onPointerDown);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [openMenuId]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return users.filter((u) => {
      if (currentUser && !canActorViewUser(currentUser, u)) return false;
      if (!q) return true;
      return (
        u.nama_lengkap.toLowerCase().includes(q) ||
        u.nik.toLowerCase().includes(q) ||
        u.no_wa.includes(q)
      );
    });
  }, [currentUser, search, users]);

  function openCreateModal() {
    setEditingUserId(null);
    setNik('');
    setNama('');
    setNoWa('');
    setRole('anggota');
    setPassword(DEFAULT_INITIAL_PASSWORD);
    setFormMode('create');
  }

  function openEditModal(member: AppUser) {
    setEditingUserId(member.id);
    setNik(member.nik);
    setNama(member.nama_lengkap);
    setNoWa(member.no_wa.trim() ? formatAuto62PhoneInput(member.no_wa) : '');
    setRole(member.role);
    setPassword(DEFAULT_INITIAL_PASSWORD);
    setFormMode('edit');
  }

  function openResetModal(member: AppUser) {
    setResetPin(DEFAULT_INITIAL_PASSWORD);
    setResetTarget(member);
  }

  async function handleFormSubmit(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    try {
      if (formMode === 'edit' && editingUserId) {
        await editMember({ userId: editingUserId, nik, nama_lengkap: nama, no_wa: noWa, role });
      } else {
        await addMember({ nik, nama_lengkap: nama, no_wa: noWa, role, password });
      }
      setFormMode('closed');
      setEditingUserId(null);
    } catch (err) {
      notify('error', (err as Error).message);
    } finally {
      setSaving(false);
    }
  }

  async function handleReset(e: React.FormEvent) {
    e.preventDefault();
    if (!resetTarget) return;
    setResetting(true);
    try {
      await resetPassword(resetTarget.id, resetPin);
      setResetTarget(null);
      setResetPin(DEFAULT_INITIAL_PASSWORD);
    } catch (err) {
      notify('error', (err as Error).message);
    } finally {
      setResetting(false);
    }
  }

  async function handleToggleActive(member: AppUser) {
    setTogglingId(member.id);
    try {
      await setMemberActive(member.id, !member.is_active);
    } catch (err) {
      notify('error', (err as Error).message);
    } finally {
      setTogglingId(null);
    }
  }

  const editingSelf = formMode === 'edit' && editingUserId === currentUser?.id;

  return (
    <div className="space-y-6">
      <div className="flex flex-col justify-between gap-4 lg:flex-row lg:items-center">
        <div className="max-w-xl">
          <TwoToneHeading
            accent="Data"
            rest="Anggota Koperasi"
            accentTone="orange"
            as="h1"
            className="text-[28px]"
          />
          <p className="mt-1 text-sm text-[#595959]">
            Kelola data anggota koperasi, edit profil/peran, reset PIN/password, atau
            aktif/nonaktifkan akun tanpa menghapus riwayat transaksi.
          </p>
        </div>

        <div className="flex shrink-0 flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => {
              void downloadMemberTemplate().catch((err: Error) =>
                notify('error', err.message || 'Gagal mengunduh template Excel.'),
              );
            }}
            className="inline-flex min-h-[40px] items-center gap-2 whitespace-nowrap rounded-lg border border-hairline bg-paper-white px-3.5 py-2 text-xs font-semibold text-graphite transition-colors hover:bg-fog"
          >
            <Download className="h-4 w-4 text-[#595959]" />
            <span>Unduh Template (.xlsx)</span>
          </button>

          <button
            type="button"
            onClick={() => setBulkModalOpen(true)}
            className="inline-flex min-h-[40px] items-center gap-2 whitespace-nowrap rounded-lg border border-hairline bg-paper-white px-3.5 py-2 text-xs font-semibold text-graphite transition-colors hover:bg-fog"
          >
            <Upload className="h-4 w-4 text-[#595959]" />
            <span>Upload Massal</span>
          </button>

          <button
            type="button"
            onClick={openCreateModal}
            className="inline-flex min-h-[40px] items-center gap-2 whitespace-nowrap rounded-lg bg-ember-orange px-4 py-2 text-xs font-semibold text-paper-white transition-colors hover:bg-signal-red-orange"
          >
            <UserPlus className="h-4 w-4" />
            <span>Tambah Anggota</span>
          </button>
        </div>
      </div>

      <div className="relative max-w-md">
        <Search className="pointer-events-none absolute left-4 top-1/2 h-4 w-4 -translate-y-1/2 text-[#737373]" />
        <input
          type="search"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Cari nama, no. anggota, atau no. WA"
          className="min-h-[40px] w-full rounded-lg bg-fog pl-10 pr-4 text-sm text-graphite"
        />
      </div>

      <div className="overflow-x-auto rounded-xl border border-hairline bg-paper-white p-4 pb-24 sm:overflow-visible sm:pb-4">
        <table className="w-full min-w-[680px] text-left text-sm">
          <thead>
            <tr className="border-b border-hairline text-xs font-semibold text-[#737373]">
              <th className="py-3 pr-3">No. Anggota</th>
              <th className="py-3 pr-3">Nama Lengkap</th>
              <th className="py-3 pr-3">No. WhatsApp</th>
              <th className="py-3 pr-3">Peran</th>
              <th className="py-3 pr-3">Status</th>
              <th className="py-3 text-right">Aksi</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-hairline">
            {filtered.map((m, rowIdx) => {
              const menuOpen = openMenuId === m.id;
              const openUpward = rowIdx >= filtered.length - 1 && filtered.length > 1;
              return (
                <tr key={m.id} className="hover:bg-fog/50">
                  <td className="py-3 pr-3 font-mono text-xs font-semibold text-graphite tabular-nums">
                    {m.nik}
                  </td>
                  <td className="py-3 pr-3 font-semibold text-graphite">{m.nama_lengkap}</td>
                  <td className="py-3 pr-3 text-xs font-semibold text-[#595959] tabular-nums">
                    {m.no_wa || '-'}
                  </td>
                  <td className="py-3 pr-3">
                    <span
                      className={`rounded-lg px-2.5 py-1 text-xs font-semibold ${
                        m.role === 'admin'
                          ? 'bg-[#fff1eb] text-ember-orange'
                          : m.role === 'kasir'
                            ? 'bg-[#eaf9ef] text-verdant-green'
                            : 'bg-fog text-graphite'
                      }`}
                    >
                      {getRoleLabel(m.role)}
                    </span>
                  </td>
                  <td className="py-3 pr-3">
                    <span
                      className={`rounded-lg px-2.5 py-1 text-xs font-semibold ${
                        m.is_active
                          ? 'bg-[#eaf9ef] text-verdant-green'
                          : 'bg-[#ffecef] text-alert-red'
                      }`}
                    >
                      {m.is_active ? 'Aktif' : 'Nonaktif'}
                    </span>
                  </td>
                  <td className="py-3 text-right">
                    {!canActorManageTargetUser(currentUser?.role ?? 'anggota', m.role, m.role, {
                      actorId: currentUser?.id,
                      targetId: m.id,
                    }) ? (
                      <span className="text-xs font-medium text-[#737373]">Hanya Admin</span>
                    ) : (
                      <div className="relative inline-block text-left" data-member-menu>
                        <button
                          type="button"
                          aria-label={`Aksi untuk ${m.nama_lengkap}`}
                          aria-haspopup="menu"
                          aria-expanded={menuOpen}
                          onClick={() => setOpenMenuId((cur) => (cur === m.id ? null : m.id))}
                          className={`inline-flex h-10 w-10 items-center justify-center rounded-full transition-colors ${
                            menuOpen
                              ? 'bg-graphite text-paper-white'
                              : 'bg-fog text-graphite hover:bg-[#ececec]'
                          }`}
                        >
                          <MoreVertical className="h-4 w-4" />
                        </button>

                        {menuOpen && (
                          <div
                            role="menu"
                            aria-label={`Menu aksi ${m.nama_lengkap}`}
                            className={`absolute right-0 z-30 w-48 space-y-1 rounded-xl border border-hairline bg-paper-white p-1.5 text-left ${
                              openUpward ? 'bottom-full mb-1.5' : 'top-full mt-1.5'
                            }`}
                          >
                            <button
                              type="button"
                              role="menuitem"
                              onClick={() => {
                                setOpenMenuId(null);
                                openEditModal(m);
                              }}
                              className="flex min-h-[40px] w-full items-center gap-2.5 rounded-lg px-3 py-2 text-xs font-semibold text-graphite transition-colors hover:bg-fog"
                            >
                              <Edit3 className="h-3.5 w-3.5 text-ember-orange" />
                              <span>Edit Data</span>
                            </button>

                            <button
                              type="button"
                              role="menuitem"
                              onClick={() => {
                                setOpenMenuId(null);
                                openResetModal(m);
                              }}
                              className="flex min-h-[40px] w-full items-center gap-2.5 rounded-lg px-3 py-2 text-xs font-semibold text-graphite transition-colors hover:bg-fog"
                            >
                              <KeyRound className="h-3.5 w-3.5 text-graphite" />
                              <span>Reset PIN</span>
                            </button>

                            {m.id === currentUser?.id ? (
                              <button
                                type="button"
                                role="menuitem"
                                disabled
                                className="flex min-h-[40px] w-full items-center gap-2.5 rounded-lg px-3 py-2 text-xs font-semibold text-[#737373] opacity-70"
                              >
                                <UserCheck className="h-3.5 w-3.5" />
                                <span>Akun Anda (Aktif)</span>
                              </button>
                            ) : (
                              <button
                                type="button"
                                role="menuitem"
                                disabled={togglingId === m.id}
                                onClick={() => {
                                  setOpenMenuId(null);
                                  void handleToggleActive(m);
                                }}
                                className={`flex min-h-[40px] w-full items-center gap-2.5 rounded-lg px-3 py-2 text-xs font-semibold transition-colors disabled:opacity-50 ${
                                  m.is_active
                                    ? 'text-alert-red hover:bg-[#ffecef]'
                                    : 'text-verdant-green hover:bg-[#eaf9ef]'
                                }`}
                              >
                                {m.is_active ? (
                                  <>
                                    <UserX className="h-3.5 w-3.5" />
                                    <span>Nonaktifkan</span>
                                  </>
                                ) : (
                                  <>
                                    <UserCheck className="h-3.5 w-3.5" />
                                    <span>Aktifkan</span>
                                  </>
                                )}
                              </button>
                            )}
                          </div>
                        )}
                      </div>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {/* Modal Tambah / Edit Anggota */}
      {formMode !== 'closed' && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-charcoal/40 p-4 spirit-fade-in"
          role="dialog"
          aria-modal="true"
          aria-labelledby="member-form-title"
        >
          <div className="w-full max-w-md rounded-2xl border border-hairline bg-paper-white p-6 spirit-modal-in">
            <div className="mb-4 flex items-center justify-between">
              <h2 id="member-form-title" className="text-lg font-semibold text-graphite">
                {formMode === 'edit' ? 'Edit Data Anggota' : 'Tambah Anggota Baru'}
              </h2>
              <button
                type="button"
                aria-label="Tutup form anggota"
                onClick={() => setFormMode('closed')}
                className="flex h-10 w-10 items-center justify-center rounded-full bg-fog"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <form onSubmit={handleFormSubmit} className="space-y-4">
              <div>
                <label
                  htmlFor="member-nik"
                  className="mb-1 block text-xs font-semibold text-graphite"
                >
                  Nomor Anggota Koperasi
                </label>
                <input
                  id="member-nik"
                  type="text"
                  required
                  value={nik}
                  onChange={(e) => setNik(e.target.value)}
                  placeholder="Contoh: 10295"
                  className="min-h-[40px] w-full rounded-lg bg-fog px-4 text-sm text-graphite"
                />
              </div>
              <div>
                <label
                  htmlFor="member-name"
                  className="mb-1 block text-xs font-semibold text-graphite"
                >
                  Nama Lengkap
                </label>
                <input
                  id="member-name"
                  type="text"
                  required
                  value={nama}
                  onChange={(e) => setNama(e.target.value)}
                  placeholder="Nama karyawan"
                  className="min-h-[40px] w-full rounded-lg bg-fog px-4 text-sm text-graphite"
                />
              </div>
              <div>
                <label
                  htmlFor="member-wa"
                  className="mb-1 block text-xs font-semibold text-graphite"
                >
                  Nomor WhatsApp
                </label>
                <WaPhoneInput
                  id="member-wa"
                  value={noWa}
                  onChange={setNoWa}
                  placeholder="62812... (opsional)"
                  className="min-h-[40px] w-full rounded-lg bg-fog px-4 pr-20 text-sm text-graphite tabular-nums"
                />
                <p className="mt-1 text-xs text-[#595959]">
                  Ketik 08... atau tempel +628... untuk normalisasi 62 otomatis. Boleh kosong agar
                  anggota mengisi saat login awal.
                </p>
              </div>
              <div className={formMode === 'create' ? 'grid grid-cols-2 gap-3' : ''}>
                <div>
                  <label
                    htmlFor="member-role"
                    className="mb-1 block text-xs font-semibold text-graphite"
                  >
                    Peran
                  </label>
                  <select
                    id="member-role"
                    value={role}
                    disabled={editingSelf}
                    onChange={(e) => setRole(e.target.value as UserRole)}
                    className="min-h-[40px] w-full rounded-lg bg-fog px-4 text-sm text-graphite disabled:opacity-60"
                  >
                    <option value="anggota">Anggota</option>
                    {(isAdminOnlyRole(currentUser?.role) || (editingSelf && role === 'kasir')) && (
                      <option value="kasir">Kasir</option>
                    )}
                    {(isAdminOnlyRole(currentUser?.role) || role === 'admin') && (
                      <option value="admin">Admin</option>
                    )}
                  </select>
                  {editingSelf && (
                    <p className="mt-1 text-xs font-medium text-[#737373]">
                      Peran akun yang sedang login tidak dapat diturunkan sendiri.
                    </p>
                  )}
                </div>
                {formMode === 'create' && (
                  <div>
                    <label
                      htmlFor="member-pin-init"
                      className="mb-1 block text-xs font-semibold text-graphite"
                    >
                      PIN / Password Awal
                    </label>
                    <input
                      id="member-pin-init"
                      type="text"
                      required
                      minLength={8}
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      className="min-h-[40px] w-full rounded-lg bg-fog px-4 text-sm text-graphite"
                    />
                    <p className="mt-1 text-xs text-[#595959]">
                      Min. 8 karakter: huruf, angka, simbol ({ALLOWED_PASSWORD_SYMBOLS_LABEL}).
                    </p>
                  </div>
                )}
              </div>
              <button
                type="submit"
                disabled={saving}
                className="min-h-[44px] w-full rounded-lg bg-graphite px-5 py-2.5 text-sm font-semibold text-paper-white transition-colors hover:bg-charcoal disabled:opacity-50"
              >
                {saving
                  ? 'Menyimpan...'
                  : formMode === 'edit'
                    ? 'Simpan Perubahan'
                    : 'Simpan Anggota'}
              </button>
            </form>
          </div>
        </div>
      )}

      {/* Modal Reset PIN */}
      {resetTarget && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-charcoal/40 p-4 spirit-fade-in"
          role="dialog"
          aria-modal="true"
          aria-labelledby="reset-pin-title"
        >
          <div className="w-full max-w-sm rounded-2xl border border-hairline bg-paper-white p-6 spirit-modal-in">
            <div className="mb-4 flex items-center justify-between">
              <div>
                <h2 id="reset-pin-title" className="text-lg font-semibold text-graphite">
                  Reset Password / PIN
                </h2>
                <p className="text-xs font-medium text-[#595959]">
                  {resetTarget.nama_lengkap} · No. Anggota {resetTarget.nik}
                </p>
              </div>
              <button
                type="button"
                aria-label="Tutup reset PIN"
                onClick={() => setResetTarget(null)}
                className="flex h-10 w-10 items-center justify-center rounded-full bg-fog"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <form onSubmit={handleReset} className="space-y-4">
              <div>
                <label
                  htmlFor="reset-pin-input"
                  className="mb-1 block text-xs font-semibold text-graphite"
                >
                  PIN / Password Baru
                </label>
                <input
                  id="reset-pin-input"
                  type="text"
                  required
                  minLength={8}
                  value={resetPin}
                  onChange={(e) => setResetPin(e.target.value)}
                  className="min-h-[40px] w-full rounded-lg bg-fog px-4 text-sm text-graphite"
                />
                <p className="mt-1 text-xs text-[#595959]">
                  Min. 8 karakter: huruf, angka, simbol ({ALLOWED_PASSWORD_SYMBOLS_LABEL}).
                </p>
              </div>
              <button
                type="submit"
                disabled={resetting}
                className="min-h-[44px] w-full rounded-lg bg-ember-orange px-5 py-2.5 text-sm font-semibold text-paper-white transition-colors hover:bg-signal-red-orange disabled:opacity-50"
              >
                {resetting ? 'Memperbarui...' : 'Perbarui PIN'}
              </button>
            </form>
          </div>
        </div>
      )}
      <MemberBulkUploadModal
        open={bulkModalOpen}
        actorRole={currentUser?.role}
        existingUsers={users}
        onClose={() => setBulkModalOpen(false)}
        onImport={bulkImportMembers}
        onNotifyError={(message) => notify('error', message)}
      />
    </div>
  );
}
