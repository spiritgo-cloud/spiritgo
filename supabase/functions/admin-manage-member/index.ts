// Supabase Edge Function: admin-manage-member
// Menangani pembuatan anggota baru, reset password/PIN, dan update status oleh Admin
// menggunakan SUPABASE_SERVICE_ROLE_KEY hanya di server side (tidak pernah masuk browser).

import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
  'Access-Control-Allow-Headers':
    'authorization, x-client-info, apikey, content-type, x-supabase-api-version',
};

function nikToInternalEmail(nik: string): string {
  const clean = nik
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9._-]/g, '');
  return `${clean}@spiritgo.internal`;
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders });
  }

  try {
    const supabaseUrl = Deno.env.get('SUPABASE_URL')!;
    const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;

    const authHeader = req.headers.get('Authorization');
    if (!authHeader) {
      return new Response(JSON.stringify({ error: 'Unauthorized' }), {
        status: 401,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    // Verifikasi token caller langsung via adminClient agar kompatibel di semua versi API key
    const token = authHeader.replace(/^Bearer\s+/i, '').trim();
    const adminClient = createClient(supabaseUrl, serviceKey);
    const { data: callerAuth, error: callerErr } = await adminClient.auth.getUser(token);
    if (callerErr || !callerAuth.user) {
      return new Response(JSON.stringify({ error: callerErr?.message || 'Invalid user token' }), {
        status: 401,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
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
      return new Response(JSON.stringify({ error: 'Forbidden: hanya Admin atau Kasir aktif.' }), {
        status: 403,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    const allowedRoles = new Set(['anggota', 'kasir', 'admin']);
    const callerIsAdmin = callerProfile.role === 'admin';
    const body = await req.json();
    const { action } = body;

    if (action === 'create_member') {
      const { nik, nama_lengkap, no_wa, role = 'anggota', password } = body;
      if (!allowedRoles.has(String(role))) {
        return new Response(JSON.stringify({ error: 'Peran tidak valid.' }), {
          status: 400,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        });
      }
      if (!callerIsAdmin && role !== 'anggota') {
        return new Response(
          JSON.stringify({ error: 'Kasir hanya dapat membuat akun dengan peran Anggota.' }),
          { status: 403, headers: { ...corsHeaders, 'Content-Type': 'application/json' } },
        );
      }
      if (!nik || !nama_lengkap || !password) {
        return new Response(
          JSON.stringify({ error: 'NIK, nama_lengkap, dan password wajib diisi.' }),
          {
            status: 400,
            headers: { ...corsHeaders, 'Content-Type': 'application/json' },
          },
        );
      }

      const email = nikToInternalEmail(nik);
      const { data: authUser, error: createErr } = await adminClient.auth.admin.createUser({
        email,
        password,
        email_confirm: true,
        user_metadata: { nik: String(nik).trim(), nama_lengkap },
      });

      if (createErr || !authUser.user) {
        return new Response(
          JSON.stringify({ error: createErr?.message || 'Gagal membuat akun auth.' }),
          {
            status: 400,
            headers: { ...corsHeaders, 'Content-Type': 'application/json' },
          },
        );
      }

      const { data: profile, error: profErr } = await adminClient
        .from('users')
        .insert({
          id: authUser.user.id,
          nik: String(nik).trim(),
          nama_lengkap: String(nama_lengkap).trim(),
          no_wa: String(no_wa || '').trim(),
          role,
          is_active: true,
        })
        .select()
        .single();

      if (profErr) {
        await adminClient.auth.admin.deleteUser(authUser.user.id);
        return new Response(JSON.stringify({ error: profErr.message }), {
          status: 400,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        });
      }

      return new Response(JSON.stringify({ user: profile }), {
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    if (action === 'update_member') {
      const { user_id, nik, nama_lengkap, no_wa = '', role = 'anggota' } = body;
      const cleanNik = String(nik || '').trim();
      const cleanName = String(nama_lengkap || '').trim();
      const cleanWa = String(no_wa || '').trim();

      if (!user_id || !cleanNik || !cleanName || !allowedRoles.has(String(role))) {
        return new Response(
          JSON.stringify({ error: 'user_id, NIK, nama_lengkap, dan peran wajib valid.' }),
          {
            status: 400,
            headers: { ...corsHeaders, 'Content-Type': 'application/json' },
          },
        );
      }
      if (user_id === callerAuth.user.id && role !== callerProfile.role) {
        return new Response(JSON.stringify({ error: 'Tidak dapat mengubah peran akun sendiri.' }), {
          status: 400,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        });
      }
      const { data: existingTarget } = await adminClient
        .from('users')
        .select('role, no_wa')
        .eq('id', user_id)
        .maybeSingle();

      if (!callerIsAdmin && user_id !== callerAuth.user.id) {
        if (existingTarget?.role !== 'anggota' || role !== 'anggota') {
          return new Response(
            JSON.stringify({
              error: 'Kasir hanya dapat mengedit data Anggota (bukan Admin atau Kasir lain).',
            }),
            { status: 403, headers: { ...corsHeaders, 'Content-Type': 'application/json' } },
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
        return new Response(
          JSON.stringify({ error: `NIK ${cleanNik} sudah dipakai anggota lain.` }),
          {
            status: 400,
            headers: { ...corsHeaders, 'Content-Type': 'application/json' },
          },
        );
      }

      const { error: authUpErr } = await adminClient.auth.admin.updateUserById(user_id, {
        email: nikToInternalEmail(cleanNik),
        user_metadata: { nik: cleanNik, nama_lengkap: cleanName },
      });
      if (authUpErr) {
        return new Response(JSON.stringify({ error: authUpErr.message }), {
          status: 400,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        });
      }

      const phoneChanged = (existingTarget?.no_wa ?? '').trim() !== cleanWa;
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
        return new Response(JSON.stringify({ error: error.message }), {
          status: 400,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        });
      }

      return new Response(JSON.stringify({ user: data }), {
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    if (action === 'reset_password') {
      const { user_id, new_password } = body;
      if (!user_id || !new_password) {
        return new Response(JSON.stringify({ error: 'user_id dan new_password wajib diisi.' }), {
          status: 400,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        });
      }
      if (!callerIsAdmin && user_id !== callerAuth.user.id) {
        const { data: targetProfile } = await adminClient
          .from('users')
          .select('role')
          .eq('id', user_id)
          .maybeSingle();
        if (targetProfile?.role !== 'anggota') {
          return new Response(
            JSON.stringify({
              error: 'Kasir hanya dapat mereset PIN akun Anggota atau akun miliknya sendiri.',
            }),
            { status: 403, headers: { ...corsHeaders, 'Content-Type': 'application/json' } },
          );
        }
      }

      const { error } = await adminClient.auth.admin.updateUserById(user_id, {
        password: new_password,
      });

      if (error) {
        return new Response(JSON.stringify({ error: error.message }), {
          status: 400,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        });
      }

      return new Response(JSON.stringify({ ok: true }), {
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    if (action === 'toggle_active') {
      const { user_id, is_active } = body;
      if (user_id === callerAuth.user.id && !is_active) {
        return new Response(
          JSON.stringify({ error: 'Tidak dapat menonaktifkan akun sendiri yang sedang login.' }),
          { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } },
        );
      }
      if (!callerIsAdmin) {
        const { data: targetProfile } = await adminClient
          .from('users')
          .select('role')
          .eq('id', user_id)
          .maybeSingle();
        if (targetProfile?.role !== 'anggota') {
          return new Response(
            JSON.stringify({
              error: 'Kasir hanya dapat mengubah status aktif akun Anggota.',
            }),
            { status: 403, headers: { ...corsHeaders, 'Content-Type': 'application/json' } },
          );
        }
      }
      const { data, error } = await adminClient
        .from('users')
        .update({ is_active: Boolean(is_active) })
        .eq('id', user_id)
        .select()
        .single();

      if (error) {
        return new Response(JSON.stringify({ error: error.message }), {
          status: 400,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        });
      }

      return new Response(JSON.stringify({ user: data }), {
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    return new Response(JSON.stringify({ error: 'Unknown action' }), {
      status: 400,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });
  } catch (err) {
    return new Response(JSON.stringify({ error: (err as Error).message }), {
      status: 500,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });
  }
});
