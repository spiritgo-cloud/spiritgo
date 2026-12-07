// Supabase Edge Function: admin-manage-member
// Menangani pembuatan anggota baru, reset password/PIN, dan update status oleh Admin/Kasir
// menggunakan SUPABASE_SERVICE_ROLE_KEY hanya di server side (tidak pernah masuk browser).

import { createClient, SupabaseClient } from 'https://esm.sh/@supabase/supabase-js@2';

const BASE_ALLOWED_ORIGINS = [
  'https://spiritgo.my.id',
  'https://www.spiritgo.my.id',
  'http://localhost:3000',
  'http://127.0.0.1:3000',
  'http://localhost:5173',
  'http://127.0.0.1:5173',
];

const BASE_CORS_HEADERS = {
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
  'Access-Control-Allow-Headers':
    'authorization, x-client-info, apikey, content-type, x-supabase-api-version',
  Vary: 'Origin',
};

function normalizeOrigin(raw: string | null | undefined): string | null {
  if (!raw) return null;
  try {
    const parsed = new URL(raw.trim());
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return null;
    return parsed.origin.toLowerCase();
  } catch {
    return null;
  }
}

async function resolveAllowedOrigin(
  reqOriginRaw: string | null,
  adminClient: SupabaseClient | null,
): Promise<{ allowOrigin: string; rejected: boolean }> {
  const allowed = new Set<string>(BASE_ALLOWED_ORIGINS);
  const envOrigins = Deno.env.get('ALLOWED_ORIGINS') ?? '';
  for (const part of envOrigins.split(',')) {
    const norm = normalizeOrigin(part);
    if (norm) allowed.add(norm);
  }

  const reqOrigin = normalizeOrigin(reqOriginRaw);
  if (!reqOriginRaw) {
    return { allowOrigin: 'https://spiritgo.my.id', rejected: false };
  }
  if (reqOrigin && allowed.has(reqOrigin)) {
    return { allowOrigin: reqOrigin, rejected: false };
  }

  if (reqOrigin && adminClient) {
    const { data } = await adminClient
      .from('store_settings')
      .select('webapp_origin_url')
      .eq('id', 1)
      .maybeSingle();
    const dbOrigin = normalizeOrigin(data?.webapp_origin_url);
    if (dbOrigin) allowed.add(dbOrigin);
    if (allowed.has(reqOrigin)) {
      return { allowOrigin: reqOrigin, rejected: false };
    }
  }

  return { allowOrigin: 'https://spiritgo.my.id', rejected: true };
}

function buildCorsHeaders(allowOrigin: string): Record<string, string> {
  return {
    ...BASE_CORS_HEADERS,
    'Access-Control-Allow-Origin': allowOrigin,
  };
}

function jsonResponse(
  body: Record<string, unknown>,
  status: number,
  corsHeaders: Record<string, string>,
): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, 'Content-Type': 'application/json' },
  });
}

function nikToInternalEmail(nik: string): string {
  const clean = nik
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9._-]/g, '');
  return `${clean}@spiritgo.internal`;
}

function normalizeIndoPhone(phone: string): string {
  const digits = phone.replace(/\D/g, '');
  if (!digits) return '';
  if (digits.startsWith('0')) return `62${digits.slice(1)}`;
  if (digits.startsWith('8')) return `62${digits}`;
  return digits;
}

function validateAndNormalizeOptionalWa(rawWa: unknown): { noWa: string; error: string | null } {
  const trimmed = String(rawWa ?? '').trim();
  if (!trimmed || trimmed === '62') return { noWa: '', error: null };
  const normalized = normalizeIndoPhone(trimmed);
  if (!/^628\d{7,13}$/.test(normalized)) {
    return {
      noWa: '',
      error:
        'Nomor WhatsApp harus berupa nomor seluler Indonesia yang valid (contoh: 62812... atau 0812..., 10–15 digit).',
    };
  }
  return { noWa: normalized, error: null };
}

async function findActiveDuplicateWaUser(
  adminClient: SupabaseClient,
  normalizedWa: string,
  excludeUserId?: string,
): Promise<boolean> {
  if (!normalizedWa) return false;
  let query = adminClient.from('users').select('id, no_wa').eq('is_active', true);
  if (excludeUserId) {
    query = query.neq('id', excludeUserId);
  }
  const { data } = await query;
  return (data ?? []).some((u) => normalizeIndoPhone(String(u.no_wa ?? '')) === normalizedWa);
}

function validateMemberProfileInputs(
  cleanNik: string,
  cleanName: string,
  cleanWa: string,
): string | null {
  if (cleanNik.length < 2 || cleanNik.length > 50) {
    return 'Nomor Anggota harus terdiri dari 2–50 karakter.';
  }
  const emailLocal = cleanNik.toLowerCase().replace(/[^a-z0-9._-]/g, '');
  if (emailLocal.length < 2) {
    return 'Nomor Anggota harus mengandung minimal 2 huruf atau angka valid.';
  }
  if (cleanName.length < 2 || cleanName.length > 120) {
    return 'Nama lengkap harus terdiri dari 2–120 karakter.';
  }
  if (cleanWa.length > 32) {
    return 'Nomor WhatsApp maksimal 32 karakter.';
  }
  return null;
}

const ALLOWED_PASSWORD_SYMBOLS_LABEL = '! @ # $ % ^ & * ( ) _ + - = . , : ?';
const ALLOWED_PASSWORD_CHARS_RE = /^[A-Za-z0-9!@#$%^&*()_+\-=.,:?]+$/;
const PASSWORD_SYMBOL_RE = /[!@#$%^&*()_+\-=.,:?]/;

function validatePasswordInput(raw: unknown): { password: string; error: string | null } {
  const password = String(raw ?? '').trim();
  if (password.length < 8) {
    return { password: '', error: 'Password minimal 8 karakter.' };
  }
  if (password.length > 128) {
    return { password: '', error: 'Password maksimal 128 karakter.' };
  }
  if (/\s/.test(password)) {
    return {
      password: '',
      error: 'Password mengandung karakter terlarang (spasi tidak diizinkan).',
    };
  }
  if (!ALLOWED_PASSWORD_CHARS_RE.test(password)) {
    return {
      password: '',
      error: `Password mengandung karakter atau simbol terlarang. Simbol yang diizinkan: ${ALLOWED_PASSWORD_SYMBOLS_LABEL}`,
    };
  }
  if (!/[A-Za-z]/.test(password)) {
    return { password: '', error: 'Password wajib mengandung minimal 1 huruf (A-Z / a-z).' };
  }
  if (!/[0-9]/.test(password)) {
    return { password: '', error: 'Password wajib mengandung minimal 1 angka (0-9).' };
  }
  if (!PASSWORD_SYMBOL_RE.test(password)) {
    return {
      password: '',
      error: `Password wajib mengandung minimal 1 simbol (${ALLOWED_PASSWORD_SYMBOLS_LABEL}).`,
    };
  }
  return { password, error: null };
}

Deno.serve(async (req) => {
  const supabaseUrl = Deno.env.get('SUPABASE_URL') ?? '';
  const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '';
  const adminClient = supabaseUrl && serviceKey ? createClient(supabaseUrl, serviceKey) : null;

  const { allowOrigin, rejected: originRejected } = await resolveAllowedOrigin(
    req.headers.get('Origin'),
    adminClient,
  );
  const corsHeaders = buildCorsHeaders(allowOrigin);

  if (req.method === 'OPTIONS') {
    return new Response(originRejected ? 'forbidden-origin' : 'ok', {
      status: originRejected ? 403 : 200,
      headers: corsHeaders,
    });
  }

  if (originRejected) {
    return jsonResponse({ error: 'Origin tidak diizinkan.' }, 403, corsHeaders);
  }

  if (!adminClient) {
    return jsonResponse({ error: 'Konfigurasi server Supabase belum lengkap.' }, 500, corsHeaders);
  }

  try {
    const authHeader = req.headers.get('Authorization');
    if (!authHeader) {
      return jsonResponse({ error: 'Unauthorized' }, 401, corsHeaders);
    }

    // Verifikasi token caller langsung via adminClient agar kompatibel di semua versi API key
    const token = authHeader.replace(/^Bearer\s+/i, '').trim();
    const { data: callerAuth, error: callerErr } = await adminClient.auth.getUser(token);
    if (callerErr || !callerAuth.user) {
      return jsonResponse({ error: callerErr?.message || 'Invalid user token' }, 401, corsHeaders);
    }

    const { data: callerProfile } = await adminClient
      .from('users')
      .select('role, is_active')
      .eq('id', callerAuth.user.id)
      .single();

    if (
      !callerProfile ||
      !['admin', 'kasir'].includes(callerProfile.role) ||
      !callerProfile.is_active
    ) {
      return jsonResponse({ error: 'Forbidden: hanya Admin atau Kasir aktif.' }, 403, corsHeaders);
    }

    const allowedRoles = new Set(['anggota', 'kasir', 'admin']);
    const callerIsAdmin = callerProfile.role === 'admin';
    const body = await req.json();
    const { action } = body;

    if (action === 'create_member') {
      const { nik, nama_lengkap, no_wa = '', role = 'anggota', password } = body;
      const cleanNik = String(nik ?? '').trim();
      const cleanName = String(nama_lengkap ?? '').trim();
      const waCheck = validateAndNormalizeOptionalWa(no_wa);

      if (!allowedRoles.has(String(role))) {
        return jsonResponse({ error: 'Peran tidak valid.' }, 400, corsHeaders);
      }
      if (!callerIsAdmin && role !== 'anggota') {
        return jsonResponse(
          { error: 'Kasir hanya dapat membuat akun dengan peran Anggota.' },
          403,
          corsHeaders,
        );
      }
      if (waCheck.error) {
        return jsonResponse({ error: waCheck.error }, 400, corsHeaders);
      }
      const cleanWa = waCheck.noWa;

      const profileErr = validateMemberProfileInputs(cleanNik, cleanName, cleanWa);
      if (profileErr) {
        return jsonResponse({ error: profileErr }, 400, corsHeaders);
      }
      const { password: cleanPassword, error: pwErr } = validatePasswordInput(password);
      if (pwErr) {
        return jsonResponse({ error: pwErr }, 400, corsHeaders);
      }

      if (cleanWa && (await findActiveDuplicateWaUser(adminClient, cleanWa))) {
        return jsonResponse(
          { error: `Nomor WhatsApp ${cleanWa} sudah digunakan oleh akun anggota aktif lain.` },
          400,
          corsHeaders,
        );
      }

      const email = nikToInternalEmail(cleanNik);
      const { data: authUser, error: createErr } = await adminClient.auth.admin.createUser({
        email,
        password: cleanPassword,
        email_confirm: true,
        user_metadata: { nik: cleanNik, nama_lengkap: cleanName },
      });

      if (createErr || !authUser.user) {
        return jsonResponse(
          { error: createErr?.message || 'Gagal membuat akun auth.' },
          400,
          corsHeaders,
        );
      }

      const { data: profile, error: profErr } = await adminClient
        .from('users')
        .insert({
          id: authUser.user.id,
          nik: cleanNik,
          nama_lengkap: cleanName,
          no_wa: cleanWa,
          role,
          is_active: true,
        })
        .select()
        .single();

      if (profErr) {
        await adminClient.auth.admin.deleteUser(authUser.user.id);
        return jsonResponse({ error: profErr.message }, 400, corsHeaders);
      }

      return jsonResponse({ user: profile }, 200, corsHeaders);
    }

    if (action === 'update_member') {
      const { user_id, nik, nama_lengkap, no_wa = '', role = 'anggota' } = body;
      const cleanNik = String(nik ?? '').trim();
      const cleanName = String(nama_lengkap ?? '').trim();
      const waCheck = validateAndNormalizeOptionalWa(no_wa);

      if (!user_id || !allowedRoles.has(String(role))) {
        return jsonResponse({ error: 'user_id dan peran wajib valid.' }, 400, corsHeaders);
      }
      if (waCheck.error) {
        return jsonResponse({ error: waCheck.error }, 400, corsHeaders);
      }
      const cleanWa = waCheck.noWa;
      const profileErr = validateMemberProfileInputs(cleanNik, cleanName, cleanWa);
      if (profileErr) {
        return jsonResponse({ error: profileErr }, 400, corsHeaders);
      }
      if (user_id === callerAuth.user.id && role !== callerProfile.role) {
        return jsonResponse(
          { error: 'Tidak dapat mengubah peran akun sendiri.' },
          400,
          corsHeaders,
        );
      }

      const { data: existingTarget } = await adminClient
        .from('users')
        .select('id, role, no_wa')
        .eq('id', user_id)
        .maybeSingle();

      if (!existingTarget) {
        return jsonResponse({ error: 'Akun target tidak ditemukan.' }, 404, corsHeaders);
      }

      if (!callerIsAdmin && user_id !== callerAuth.user.id) {
        if (existingTarget.role !== 'anggota' || role !== 'anggota') {
          return jsonResponse(
            {
              error: 'Kasir hanya dapat mengedit data Anggota (bukan Admin atau Kasir lain).',
            },
            403,
            corsHeaders,
          );
        }
      }

      const { data: dupNik } = await adminClient
        .from('users')
        .select('id')
        .ilike('nik', cleanNik)
        .neq('id', user_id)
        .maybeSingle();
      if (dupNik) {
        return jsonResponse(
          { error: `Nomor Anggota ${cleanNik} sudah dipakai anggota lain.` },
          400,
          corsHeaders,
        );
      }

      if (cleanWa && (await findActiveDuplicateWaUser(adminClient, cleanWa, user_id))) {
        return jsonResponse(
          { error: `Nomor WhatsApp ${cleanWa} sudah digunakan oleh akun anggota aktif lain.` },
          400,
          corsHeaders,
        );
      }

      const { error: authUpErr } = await adminClient.auth.admin.updateUserById(user_id, {
        email: nikToInternalEmail(cleanNik),
        user_metadata: { nik: cleanNik, nama_lengkap: cleanName },
      });
      if (authUpErr) {
        return jsonResponse({ error: authUpErr.message }, 400, corsHeaders);
      }

      const phoneChanged = (existingTarget.no_wa ?? '').trim() !== cleanWa;
      const { data, error } = await adminClient
        .from('users')
        .update({
          nik: cleanNik,
          nama_lengkap: cleanName,
          no_wa: cleanWa,
          role,
          ...(phoneChanged ? { wa_jid: null } : {}),
        })
        .eq('id', user_id)
        .select()
        .single();
      if (error) {
        return jsonResponse({ error: error.message }, 400, corsHeaders);
      }

      return jsonResponse({ user: data }, 200, corsHeaders);
    }

    if (action === 'reset_password') {
      const { user_id, new_password } = body;
      if (!user_id) {
        return jsonResponse({ error: 'user_id wajib diisi.' }, 400, corsHeaders);
      }
      const { password: cleanPassword, error: pwErr } = validatePasswordInput(new_password);
      if (pwErr) {
        return jsonResponse({ error: pwErr }, 400, corsHeaders);
      }

      const { data: targetProfile } = await adminClient
        .from('users')
        .select('id, role')
        .eq('id', user_id)
        .maybeSingle();

      if (!targetProfile) {
        return jsonResponse({ error: 'Akun target tidak ditemukan.' }, 404, corsHeaders);
      }

      if (!callerIsAdmin && user_id !== callerAuth.user.id && targetProfile.role !== 'anggota') {
        return jsonResponse(
          {
            error: 'Kasir hanya dapat mereset PIN akun Anggota atau akun miliknya sendiri.',
          },
          403,
          corsHeaders,
        );
      }

      const { error } = await adminClient.auth.admin.updateUserById(user_id, {
        password: cleanPassword,
      });

      if (error) {
        return jsonResponse({ error: error.message }, 400, corsHeaders);
      }

      return jsonResponse({ ok: true }, 200, corsHeaders);
    }

    if (action === 'toggle_active') {
      const { user_id, is_active } = body;
      if (!user_id) {
        return jsonResponse({ error: 'user_id wajib diisi.' }, 400, corsHeaders);
      }
      if (user_id === callerAuth.user.id && !is_active) {
        return jsonResponse(
          { error: 'Tidak dapat menonaktifkan akun sendiri yang sedang login.' },
          400,
          corsHeaders,
        );
      }

      const { data: targetProfile } = await adminClient
        .from('users')
        .select('id, role')
        .eq('id', user_id)
        .maybeSingle();

      if (!targetProfile) {
        return jsonResponse({ error: 'Akun target tidak ditemukan.' }, 404, corsHeaders);
      }

      if (!callerIsAdmin && targetProfile.role !== 'anggota') {
        return jsonResponse(
          { error: 'Kasir hanya dapat mengubah status aktif akun Anggota.' },
          403,
          corsHeaders,
        );
      }

      const nextActive = Boolean(is_active);
      const { error: authBanErr } = await adminClient.auth.admin.updateUserById(user_id, {
        ban_duration: nextActive ? 'none' : '876000h',
      });
      if (authBanErr) {
        return jsonResponse({ error: authBanErr.message }, 400, corsHeaders);
      }

      const { data, error } = await adminClient
        .from('users')
        .update({ is_active: nextActive })
        .eq('id', user_id)
        .select()
        .single();

      if (error) {
        return jsonResponse({ error: error.message }, 400, corsHeaders);
      }

      return jsonResponse({ user: data }, 200, corsHeaders);
    }

    return jsonResponse({ error: 'Unknown action' }, 400, corsHeaders);
  } catch (err) {
    return jsonResponse({ error: (err as Error).message }, 500, corsHeaders);
  }
});
