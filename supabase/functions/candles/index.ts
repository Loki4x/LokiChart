// Fungsi server LokiChart: mengambil candle broker memakai API key yang disimpan admin.
// API key tidak pernah dikirim ke aplikasi pengguna. Modul data (public/js/data) disalin ke ./_shared/data saat deploy.
import { createClient } from 'npm:@supabase/supabase-js@2';
// @ts-ignore modul JS bersama
import { getCandles, brokerStatus, mtAccounts, metaapiAccounts } from './_shared/data/index.js';

const URL_ = Deno.env.get('SUPABASE_URL')!;
const SERVICE = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
const admin = createClient(URL_, SERVICE, { auth: { persistSession: false } });

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { ...CORS, 'Content-Type': 'application/json' } });

// cache singkat (per instance) agar polling banyak pengguna tidak membebani broker
let cfgCache: { at: number; cfg: any } | null = null;
async function brokerCfg() {
  if (cfgCache && Date.now() - cfgCache.at < 30000) return cfgCache.cfg;
  const { data } = await admin.from('broker_settings').select('value').eq('key', 'brokers').maybeSingle();
  const cfg = data?.value || {};
  // cTrader: token yang diperbarui otomatis disimpan kembali agar tetap berlaku setelah fungsi dimulai ulang
  if (cfg.ctrader) cfg.ctrader._saveTokens = async (t: { accessToken: string; refreshToken: string }) => {
    const { data: cur } = await admin.from('broker_settings').select('value').eq('key', 'brokers').maybeSingle();
    const v = cur?.value || {};
    if (!v.ctrader) return;
    v.ctrader = { ...v.ctrader, accessToken: t.accessToken, refreshToken: t.refreshToken };
    await admin.from('broker_settings').update({ value: v, updated_at: new Date().toISOString() }).eq('key', 'brokers');
    cfgCache = null;
  };
  cfgCache = { at: Date.now(), cfg };
  return cfgCache.cfg;
}
const candleCache = new Map<string, { at: number; data: unknown }>();

Deno.serve(async req => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS });
  try {
    // verifikasi token login pengguna di sini (kompatibel dengan API key & JWT signing key baru Supabase)
    const token = (req.headers.get('Authorization') || '').replace(/^Bearer\s+/i, '');
    const { data: { user } } = token ? await admin.auth.getUser(token) : { data: { user: null } };
    if (!user) return json({ error: 'Silakan login' }, 401);
    const { data: prof } = await admin.from('profiles').select('active, role').eq('id', user.id).maybeSingle();
    if (!prof?.active) return json({ error: 'Akun Anda dinonaktifkan' }, 403);

    const body = await req.json().catch(() => ({}));
    const cfg = await brokerCfg();

    if (body.action === 'status') {
      return json({
        brokers: brokerStatus(cfg),
        mt: mtAccounts(cfg).map((a: any) => ({ id: a.id, name: a.label || a.name, platform: a.platform })),
      });
    }
    if (body.action === 'mt-accounts') { // khusus admin: muat daftar akun dari token MetaApi
      if (prof.role !== 'admin') return json({ error: 'Khusus admin' }, 403);
      return json({ accounts: await metaapiAccounts(String(body.token || '')) });
    }
    // candles: satu permintaan atau beberapa sekaligus (body.batch)
    const one = async (r: any) => {
      const key = `${r.broker}|${r.symbol}|${r.tf}|${r.count}|${r.to || ''}`;
      const hit = candleCache.get(key);
      if (hit && Date.now() - hit.at < 1500) return hit.data;
      const data = await getCandles(cfg, r.broker, r.symbol, r.tf, Math.min(+r.count || 300, 5000), r.to ? +r.to : undefined);
      candleCache.set(key, { at: Date.now(), data });
      if (candleCache.size > 500) candleCache.delete(candleCache.keys().next().value!);
      return data;
    };
    if (Array.isArray(body.batch)) {
      const results = await Promise.all(body.batch.slice(0, 40).map((r: any) => one(r).then(d => ({ ok: d }), e => ({ error: String(e?.message || e) }))));
      return json({ results });
    }
    return json(await one(body));
  } catch (e) {
    return json({ error: String((e as Error)?.message || e) }, 500);
  }
});
