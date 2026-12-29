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
const esc = s => String(s || '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const MSG = {
  'Invalid login credentials': 'Email atau password salah',
  'Email not confirmed': 'Email belum dikonfirmasi — masukkan kode OTP dari email Anda',
  'User already registered': 'Email ini sudah terdaftar — silakan masuk',
  'Token has expired or is invalid': 'Kode OTP salah atau sudah kedaluwarsa',
};
const tr = e => {
  const m = e?.message || String(e);
  if (MSG[m]) return MSG[m];
  if (/token.*(expired|invalid)|otp.*(expired|invalid)/i.test(m)) return 'Kode OTP salah atau sudah kedaluwarsa';
  if (/rate limit|for security purposes.*(\d+)\s*seconds/i.test(m)) {
    const s = m.match(/(\d+)\s*seconds/i)?.[1];
    return s ? `Terlalu cepat — tunggu ${s} detik sebelum kirim ulang kode` : 'Terlalu banyak permintaan — coba lagi sebentar';
  }
  return m;
};

// Tampilkan layar login sampai pengguna masuk & akunnya aktif. Mengembalikan profil.
export function requireLogin() {
  return new Promise(resolve => {
    const box = $('#authScreen');
    // belum dikonfigurasi (masa persiapan): aplikasi berjalan tanpa login seperti sebelumnya
    if (!cloudReady()) { console.warn('LokiChart: Supabase belum dikonfigurasi — login dilewati'); return resolve(null); }
    let mode = 'login', pendingEmail = '', resendLeft = 0, resendTimer = null;
    const stopResend = () => { if (resendTimer) { clearInterval(resendTimer); resendTimer = null; } };
    const startResend = (sec = 60) => {
      stopResend();
      resendLeft = sec;
      if (resendLeft <= 0) return;
      resendTimer = setInterval(() => {
        resendLeft = Math.max(0, resendLeft - 1);
        const btn = $('#auResend');
        if (btn) {
          btn.disabled = resendLeft > 0;
          btn.textContent = resendLeft > 0 ? `Kirim ulang kode (${resendLeft}d)` : 'Kirim ulang kode';
        }
        if (resendLeft === 0) stopResend();
      }, 1000);
    };
    const renderChecking = () => {
      box.querySelector('.auth-card').innerHTML = `
        <div class="auth-checking">
          <div class="auth-logo">LokiChart</div>
          <div class="auth-spin" aria-hidden="true"></div>
          <p class="auth-msg ok" role="status">Memeriksa sesi…</p>
        </div>`;
    };
    const render = (msg = '', ok = false) => {
      if (mode === 'otp') {
        box.querySelector('.auth-card').innerHTML = `
          <div class="auth-logo">LokiChart</div>
          <h1>Verifikasi email</h1>
          <p class="auth-sub">Masukkan kode OTP yang dikirim ke <b>${esc(pendingEmail)}</b></p>
          <form id="authForm" novalidate>
            <label>Kode OTP<input id="auOtp" class="auth-otp" type="text" inputmode="numeric" autocomplete="one-time-code" maxlength="8" placeholder="••••••" required></label>
            <p class="auth-msg ${ok ? 'ok' : 'auth-err'}" role="status">${esc(msg)}</p>
            <button class="primary" type="submit">Verifikasi &amp; masuk</button>
          </form>
          <div class="auth-links">
            <button type="button" id="auResend" data-resend="1" ${resendLeft > 0 ? 'disabled' : ''}>${resendLeft > 0 ? `Kirim ulang kode (${resendLeft}d)` : 'Kirim ulang kode'}</button>
            <button type="button" data-m="signup">Ganti email</button>
            <button type="button" data-m="login">Kembali ke <b>Masuk</b></button>
          </div>`;
        setTimeout(() => $('#auOtp')?.focus(), 50);
        return;
      }
      box.querySelector('.auth-card').innerHTML = `
        <div class="auth-logo">LokiChart</div>
        <h1>${mode === 'login' ? 'Masuk' : mode === 'signup' ? 'Daftar akun' : 'Lupa password'}</h1>
        <form id="authForm" novalidate>
          <label>Email<input id="auEmail" type="email" autocomplete="email" inputmode="email" value="${esc(pendingEmail)}" required></label>
          ${mode !== 'forgot' ? `<label>Password<input id="auPass" type="password" autocomplete="${mode === 'login' ? 'current-password' : 'new-password'}" minlength="6" required></label>` : ''}
          ${mode === 'signup' ? `<label>Ulangi password<input id="auPass2" type="password" autocomplete="new-password" minlength="6" required></label>` : ''}
          <p class="auth-msg ${ok ? 'ok' : 'auth-err'}" role="status">${esc(msg)}</p>
          <button class="primary" type="submit">${mode === 'login' ? 'Masuk' : mode === 'signup' ? 'Daftar' : 'Kirim tautan reset'}</button>
        </form>
        <div class="auth-links">
          ${mode === 'login' ? `<button data-m="signup">Belum punya akun? <b>Daftar</b></button><button data-m="forgot">Lupa password?</button>` : `<button data-m="login">Sudah punya akun? <b>Masuk</b></button>`}
        </div>`;
      setTimeout(() => $('#auEmail')?.focus(), 50);
    };
    box.onclick = async e => {
      if (e.target.closest('[data-resend]')) {
        if (resendLeft > 0 || !pendingEmail) return;
        const btn = $('#auResend');
        if (btn) { btn.disabled = true; btn.textContent = 'Mengirim…'; }
        try {
          const { error } = await client().auth.resend({ type: 'signup', email: pendingEmail });
          if (error) throw error;
          startResend(60);
          render('Kode OTP baru sudah dikirim ke email Anda.', true);
        } catch (err) {
          render(tr(err));
        }
        return;
      }
      const m = e.target.closest('[data-m]')?.dataset.m;
      if (m) {
        if (mode !== 'otp') pendingEmail = $('#auEmail')?.value.trim() || pendingEmail;
        stopResend(); resendLeft = 0; mode = m; render();
      }
    };
    box.onsubmit = async e => {
      e.preventDefault();
      const btn = box.querySelector('button[type=submit]');
      if (mode === 'otp') {
        const token = ($('#auOtp')?.value || '').replace(/\D/g, '');
        if (token.length < 6 || token.length > 8) return render('Masukkan 6–8 digit kode OTP dari email Anda');
        btn.disabled = true; btn.textContent = 'Memverifikasi…';
        try {
          const { error } = await client().auth.verifyOtp({ email: pendingEmail, token, type: 'signup' });
          if (error) throw error;
          stopResend();
          await finish();
        } catch (err) { render(tr(err)); }
        return;
      }
      const email = $('#auEmail').value.trim(), pass = $('#auPass')?.value || '';
      if (!/^\S+@\S+\.\S+$/.test(email)) return render('Masukkan email yang valid');
      if (mode !== 'forgot' && pass.length < 6) return render('Password minimal 6 karakter');
      if (mode === 'signup' && pass !== $('#auPass2').value) return render('Password tidak sama');
      btn.disabled = true; btn.textContent = 'Memproses…';
      try {
        if (mode === 'forgot') {
          const { error } = await client().auth.resetPasswordForEmail(email);
          if (error) throw error;
          pendingEmail = ''; mode = 'login'; return render('Jika email terdaftar, tautan reset password sudah dikirim.', true);
        }
        if (mode === 'signup') {
          const { data, error } = await client().auth.signUp({ email, password: pass });
          if (error) throw error;
          if (!data.session) {
            pendingEmail = email; mode = 'otp'; startResend(60);
            return render('Kode OTP sudah dikirim. Cek kotak masuk atau folder spam.', true);
          }
        } else {
          const { error } = await client().auth.signInWithPassword({ email, password: pass });
          if (error) {
            if (error.message === 'Email not confirmed') {
              pendingEmail = email; mode = 'otp'; startResend(0);
              return render(MSG['Email not confirmed'], false);
            }
            throw error;
          }
        }
        stopResend();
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
      stopResend();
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
