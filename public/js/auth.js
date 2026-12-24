// Login wajib (Supabase Auth: email & password), profil pengguna, dan peran admin.
import { SUPABASE_URL, SUPABASE_ANON_KEY } from './config.js';

export const cloudReady = () => !!(SUPABASE_URL && SUPABASE_ANON_KEY && window.supabase);
let sb = null;
export function client() {
  if (!sb && cloudReady()) sb = window.supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY, { auth: { persistSession: true, autoRefreshToken: true, storageKey: 'ac:auth' } });
  return sb;
}

export const auth = { user: null, profile: null };
export const isAdmin = () => auth.profile?.role === 'admin' && auth.profile?.active;

const PROF_KEY = 'ac:profile';
const loadCachedProfile = uid => {
  try {
    const p = JSON.parse(localStorage.getItem(PROF_KEY) || 'null');
    return p && p.id === uid ? p : null;
  } catch { return null; }
};
const saveCachedProfile = p => {
  try { if (p) localStorage.setItem(PROF_KEY, JSON.stringify(p)); else localStorage.removeItem(PROF_KEY); } catch { /* */ }
};

async function loadProfile() {
  const { data, error } = await client().from('profiles').select('id,email,role,active,created_at').eq('id', auth.user.id).maybeSingle();
  if (error) throw error;
  auth.profile = data;
  saveCachedProfile(data);
  client().rpc('touch_last_seen').then(() => {}, () => {});
}

const $ = s => document.querySelector(s);
const MSG = {
  'Invalid login credentials': 'Email atau password salah',
  'Email not confirmed': 'Email belum dikonfirmasi — buka tautan di email pendaftaran Anda',
  'User already registered': 'Email ini sudah terdaftar — silakan masuk',
};
const tr = e => MSG[e?.message] || e?.message || String(e);

// Tampilkan layar login sampai pengguna masuk & akunnya aktif. Mengembalikan profil.
export function requireLogin() {
  return new Promise(resolve => {
    const box = $('#authScreen');
    // belum dikonfigurasi (masa persiapan): aplikasi berjalan tanpa login seperti sebelumnya
    if (!cloudReady()) { console.warn('LokiChart: Supabase belum dikonfigurasi — login dilewati'); return resolve(null); }
    let mode = 'login';
    const renderChecking = () => {
      box.querySelector('.auth-card').innerHTML = `
        <div class="auth-checking">
          <div class="auth-logo">LokiChart</div>
          <div class="auth-spin" aria-hidden="true"></div>
          <p class="auth-msg ok" role="status">Memeriksa sesi…</p>
        </div>`;
    };
    const render = (msg = '', ok = false) => {
      box.querySelector('.auth-card').innerHTML = `
        <div class="auth-logo">LokiChart</div>
        <h1>${mode === 'login' ? 'Masuk' : mode === 'signup' ? 'Daftar akun' : 'Lupa password'}</h1>
        <form id="authForm" novalidate>
          <label>Email<input id="auEmail" type="email" autocomplete="email" inputmode="email" required></label>
          ${mode !== 'forgot' ? `<label>Password<input id="auPass" type="password" autocomplete="${mode === 'login' ? 'current-password' : 'new-password'}" minlength="6" required></label>` : ''}
          ${mode === 'signup' ? `<label>Ulangi password<input id="auPass2" type="password" autocomplete="new-password" minlength="6" required></label>` : ''}
          <p class="auth-msg ${ok ? 'ok' : 'auth-err'}" role="status">${msg}</p>
          <button class="primary" type="submit">${mode === 'login' ? 'Masuk' : mode === 'signup' ? 'Daftar' : 'Kirim tautan reset'}</button>
        </form>
        <div class="auth-links">
          ${mode === 'login' ? `<button data-m="signup">Belum punya akun? <b>Daftar</b></button><button data-m="forgot">Lupa password?</button>` : `<button data-m="login">Sudah punya akun? <b>Masuk</b></button>`}
        </div>`;
      setTimeout(() => $('#auEmail')?.focus(), 50);
    };
    box.onclick = e => { const m = e.target.closest('[data-m]')?.dataset.m; if (m) { mode = m; render(); } };
    box.onsubmit = async e => {
      e.preventDefault();
      const email = $('#auEmail').value.trim(), pass = $('#auPass')?.value || '', btn = box.querySelector('button[type=submit]');
      if (!/^\S+@\S+\.\S+$/.test(email)) return render('Masukkan email yang valid');
      if (mode !== 'forgot' && pass.length < 6) return render('Password minimal 6 karakter');
      if (mode === 'signup' && pass !== $('#auPass2').value) return render('Password tidak sama');
      btn.disabled = true; btn.textContent = 'Memproses…';
      try {
        if (mode === 'forgot') {
          const { error } = await client().auth.resetPasswordForEmail(email);
          if (error) throw error;
          mode = 'login'; return render('Jika email terdaftar, tautan reset password sudah dikirim.', true);
        }
        if (mode === 'signup') {
          const { data, error } = await client().auth.signUp({ email, password: pass });
          if (error) throw error;
          if (!data.session) { mode = 'login'; return render('Pendaftaran berhasil. Cek email Anda dan buka tautan konfirmasi, lalu masuk.', true); }
        } else {
          const { error } = await client().auth.signInWithPassword({ email, password: pass });
          if (error) throw error;
        }
        await finish();
      } catch (err) { render(tr(err)); }
    };
    async function finish() {
      const { data, error } = await client().auth.getUser();
      if (error || !data.user) { saveCachedProfile(null); box.classList.remove('hidden'); return render(); }
      auth.user = data.user;
      try { await loadProfile(); } catch (err) { box.classList.remove('hidden'); return render('Gagal memuat profil: ' + tr(err)); }
      if (!auth.profile) { saveCachedProfile(null); box.classList.remove('hidden'); return render('Profil belum dibuat — jalankan migrasi database (README).'); }
      if (!auth.profile.active) { saveCachedProfile(null); await client().auth.signOut(); box.classList.remove('hidden'); return render('Akun Anda dinonaktifkan oleh admin.'); }
      box.classList.add('hidden');
      resolve(auth.profile);
    }
    async function verifyBg() {
      try {
        const { data, error } = await client().auth.getUser();
        if (error) {
          // Hanya paksa logout bila server benar-benar menolak sesi (bukan gangguan jaringan sementara)
          if (error.status === 401 || error.status === 403 || /invalid|expired|not found|jwt/i.test(error.message || '')) {
            saveCachedProfile(null);
            await client().auth.signOut().catch(() => {});
            location.reload();
          }
          return;
        }
        if (!data.user) { saveCachedProfile(null); location.reload(); return; }
        auth.user = data.user;
        await loadProfile();
        if (!auth.profile?.active) {
          saveCachedProfile(null);
          await client().auth.signOut().catch(() => {});
          alert('Akun Anda dinonaktifkan oleh admin.');
          location.reload();
        }
      } catch { /* abaikan gangguan jaringan sementara — tetap pakai sesi tersimpan */ }
    }
    client().auth.getSession().then(({ data }) => {
      const user = data?.session?.user;
      if (!user) { saveCachedProfile(null); box.classList.remove('hidden'); return render(); }
      const cached = loadCachedProfile(user.id);
      if (cached?.active) {
        auth.user = user;
        auth.profile = cached;
        box.classList.add('hidden');
        resolve(auth.profile);
        verifyBg();
        return;
      }
      box.classList.remove('hidden');
      renderChecking();
      finish();
    }).catch(() => {
      box.classList.remove('hidden');
      render();
    });
  });
}

export async function logout() {
  saveCachedProfile(null);
  try { await client()?.auth.signOut(); } catch { /* */ }
  location.reload();
}

// panggil fungsi server "candles"
export async function callFn(body) {
  const { data, error } = await client().functions.invoke('candles', { body });
  if (error) {
    let msg = error.message;
    try { const j = await error.context?.json?.(); if (j?.error) msg = j.error; } catch { /* */ }
    if (/dinonaktifkan/.test(msg)) { alert(msg); logout(); }
    throw new Error(msg);
  }
  return data;
}
