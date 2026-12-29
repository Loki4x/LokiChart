// Logo simbol bergaya TradingView (SVG murni & 100% offline — cepat di web & Android APK).
// Mendukung bendera ganda tumpang-tindih untuk pair forex, ikon logam/komoditas, indeks, dan kripto.

const svg = (body, vb = '0 0 24 24') => `<svg viewBox="${vb}" width="100%" height="100%" aria-hidden="true">${body}</svg>`;

// Bendera bundar (diklip via CSS border-radius: 50%; overflow: hidden agar tidak ada bentrok clipPath id).
const FLAGS = {
  EUR: () => svg(
    '<rect width="24" height="24" fill="#003399"/>' +
    Array.from({ length: 12 }, (_, i) => {
      const a = (i * Math.PI) / 6 - Math.PI / 2;
      const x = (12 + Math.cos(a) * 6.8).toFixed(2), y = (12 + Math.sin(a) * 6.8).toFixed(2);
      return `<circle cx="${x}" cy="${y}" r="1.05" fill="#FFCC00"/>`;
    }).join('')
  ),
  USD: () => svg(
    '<rect width="24" height="24" fill="#FFFFFF"/>' +
    [0, 3.69, 7.38, 11.07, 14.76, 18.45, 22.14].map(y => `<rect y="${y}" width="24" height="1.85" fill="#B22234"/>`).join('') +
    '<rect width="12.5" height="12.9" fill="#3C3B6E"/>' +
    [2.3, 6.2, 10.1].map(x => [2.6, 6.4, 10.2].map(y => `<circle cx="${x}" cy="${y}" r="0.85" fill="#fff"/>`).join('')).join('') +
    [4.25, 8.15].map(x => [4.5, 8.3].map(y => `<circle cx="${x}" cy="${y}" r="0.85" fill="#fff"/>`).join('')).join('')
  ),
  GBP: () => svg(
    '<rect width="24" height="24" fill="#012169"/>' +
    '<path d="M0 0L24 24M24 0L0 24" stroke="#FFFFFF" stroke-width="5.2"/>' +
    '<path d="M0 0L24 24M24 0L0 24" stroke="#C8102E" stroke-width="2.4"/>' +
    '<path d="M12 0V24M0 12H24" stroke="#FFFFFF" stroke-width="6.8"/>' +
    '<path d="M12 0V24M0 12H24" stroke="#C8102E" stroke-width="3.8"/>'
  ),
  JPY: () => svg('<rect width="24" height="24" fill="#FFFFFF"/><circle cx="12" cy="12" r="6.2" fill="#BC002D"/>'),
  CHF: () => svg('<rect width="24" height="24" fill="#D52B1E"/><path d="M10 5H14V10H19V14H14V19H10V14H5V10H10Z" fill="#FFFFFF"/>'),
  CAD: () => svg(
    '<rect width="24" height="24" fill="#FFFFFF"/>' +
    '<rect width="6.2" height="24" fill="#D80621"/><rect x="17.8" width="6.2" height="24" fill="#D80621"/>' +
    '<path d="M12 5.4l1.1 3.1 2.2-.9-.9 2.3 2.5.4-1.5 2 .7 1.3-3.5.1.2 2.9h-1.6l.2-2.9-3.5-.1.7-1.3-1.5-2 2.5-.4-.9-2.3 2.2.9z" fill="#D80621"/>'
  ),
  AUD: () => svg(
    '<rect width="24" height="24" fill="#00008B"/>' +
    '<path d="M0 0L12.5 12.5M12.5 0L0 12.5" stroke="#fff" stroke-width="2.8"/>' +
    '<path d="M0 0L12.5 12.5M12.5 0L0 12.5" stroke="#C8102E" stroke-width="1.3"/>' +
    '<path d="M6.2 0V12.5M0 6.2H12.5" stroke="#fff" stroke-width="3.6"/>' +
    '<path d="M6.2 0V12.5M0 6.2H12.5" stroke="#C8102E" stroke-width="2"/>' +
    '<circle cx="6.2" cy="17.8" r="2.1" fill="#fff"/>' +
    '<circle cx="17.8" cy="6.2" r="1.2" fill="#fff"/><circle cx="20.4" cy="11.2" r="1.1" fill="#fff"/>' +
    '<circle cx="15.4" cy="12" r="1.1" fill="#fff"/><circle cx="17.8" cy="18" r="1.3" fill="#fff"/><circle cx="19.6" cy="14.5" r=".7" fill="#fff"/>'
  ),
  NZD: () => svg(
    '<rect width="24" height="24" fill="#00247D"/>' +
    '<path d="M0 0L12.5 12.5M12.5 0L0 12.5" stroke="#fff" stroke-width="2.8"/>' +
    '<path d="M0 0L12.5 12.5M12.5 0L0 12.5" stroke="#C8102E" stroke-width="1.3"/>' +
    '<path d="M6.2 0V12.5M0 6.2H12.5" stroke="#fff" stroke-width="3.6"/>' +
    '<path d="M6.2 0V12.5M0 6.2H12.5" stroke="#C8102E" stroke-width="2"/>' +
    '<circle cx="17.8" cy="6.2" r="1.6" fill="#fff"/><circle cx="17.8" cy="6.2" r="1" fill="#CC142B"/>' +
    '<circle cx="20.5" cy="11.2" r="1.5" fill="#fff"/><circle cx="20.5" cy="11.2" r=".95" fill="#CC142B"/>' +
    '<circle cx="15.2" cy="11.8" r="1.5" fill="#fff"/><circle cx="15.2" cy="11.8" r=".95" fill="#CC142B"/>' +
    '<circle cx="17.8" cy="18" r="1.7" fill="#fff"/><circle cx="17.8" cy="18" r="1.1" fill="#CC142B"/>'
  ),
  SGD: () => svg(
    '<rect width="24" height="12" fill="#EF3340"/><rect y="12" width="24" height="12" fill="#FFFFFF"/>' +
    '<circle cx="7.4" cy="6.4" r="3.8" fill="#FFFFFF"/><circle cx="8.9" cy="6.4" r="3.2" fill="#EF3340"/>' +
    '<circle cx="9.2" cy="4.4" r=".7" fill="#fff"/><circle cx="11.1" cy="5.8" r=".7" fill="#fff"/>' +
    '<circle cx="10.4" cy="8.1" r=".7" fill="#fff"/><circle cx="8" cy="8.1" r=".7" fill="#fff"/><circle cx="7.4" cy="5.8" r=".7" fill="#fff"/>'
  ),
  HKD: () => svg(
    '<rect width="24" height="24" fill="#DE2910"/>' +
    Array.from({ length: 5 }, (_, i) => {
      const a = i * 72;
      return `<ellipse cx="12" cy="7.6" rx="2.3" ry="4" fill="#FFFFFF" transform="rotate(${a} 12 12)"/>`;
    }).join('') +
    '<circle cx="12" cy="12" r="1.8" fill="#DE2910"/>'
  ),
  MXN: () => svg(
    '<rect width="8" height="24" fill="#006847"/><rect x="8" width="8" height="24" fill="#FFFFFF"/><rect x="16" width="8" height="24" fill="#CE1126"/>' +
    '<circle cx="12" cy="12" r="2.6" fill="#8C5A2B"/><circle cx="12" cy="12.5" r="1.6" fill="#C9A227"/>'
  ),
  ZAR: () => svg(
    '<rect width="24" height="12" fill="#E03C31"/><rect y="12" width="24" height="12" fill="#001489"/>' +
    '<path d="M0 0L12.5 12L0 24Z" fill="#FFFFFF"/><path d="M0 10H24V14H0Z" fill="#FFFFFF"/>' +
    '<path d="M0 2L10 12L0 22Z" fill="#007749"/><path d="M0 9.6H24V14.4H0Z" fill="#007749"/>' +
    '<path d="M0 4.5L7.5 12L0 19.5Z" fill="#FFB81C"/><path d="M0 6.5L5.5 12L0 17.5Z" fill="#000000"/>'
  ),
  TRY: () => svg(
    '<rect width="24" height="24" fill="#E30A17"/>' +
    '<circle cx="10.2" cy="12" r="5.6" fill="#FFFFFF"/><circle cx="11.8" cy="12" r="4.5" fill="#E30A17"/>' +
    '<polygon points="16.2,9.5 16.9,11.3 18.8,11.3 17.3,12.4 17.8,14.2 16.2,13.1 14.6,14.2 15.1,12.4 13.6,11.3 15.5,11.3" fill="#FFFFFF"/>'
  ),
  SEK: () => svg('<rect width="24" height="24" fill="#006AA7"/><rect x="7" width="4.4" height="24" fill="#FECC00"/><rect y="9.8" width="24" height="4.4" fill="#FECC00"/>'),
  NOK: () => svg(
    '<rect width="24" height="24" fill="#BA0C2F"/>' +
    '<rect x="6.6" width="5.8" height="24" fill="#FFFFFF"/><rect y="9.1" width="24" height="5.8" fill="#FFFFFF"/>' +
    '<rect x="8" width="3" height="24" fill="#00205B"/><rect y="10.5" width="24" height="3" fill="#00205B"/>'
  ),
  CNH: () => svg(
    '<rect width="24" height="24" fill="#DE2910"/>' +
    '<polygon points="7,4.8 7.9,7.4 10.6,7.4 8.4,9 9.2,11.5 7,9.9 4.8,11.5 5.6,9 3.4,7.4 6.1,7.4" fill="#FFDE00"/>' +
    '<circle cx="12.8" cy="4.8" r="1" fill="#FFDE00"/><circle cx="14.9" cy="7.2" r="1" fill="#FFDE00"/>' +
    '<circle cx="14.6" cy="10.4" r="1" fill="#FFDE00"/><circle cx="12.5" cy="12.6" r="1" fill="#FFDE00"/>'
  ),
  THB: () => svg(
    '<rect width="24" height="24" fill="#A51931"/>' +
    '<rect y="4" width="24" height="16" fill="#F4F5F8"/><rect y="8" width="24" height="8" fill="#2D2A4A"/>'
  ),
  IDR: () => svg('<rect width="24" height="12" fill="#CE1126"/><rect y="12" width="24" height="12" fill="#FFFFFF"/>'),
  KRW: () => svg(
    '<rect width="24" height="24" fill="#FFFFFF"/>' +
    '<circle cx="12" cy="12" r="5.5" fill="#CD2E3A"/>' +
    '<path d="M6.5 12A5.5 5.5 0 0 0 17.5 12A2.75 2.75 0 0 0 12 12A2.75 2.75 0 0 1 6.5 12Z" fill="#0047A0"/>'
  ),
  INR: () => svg(
    '<rect width="24" height="8" fill="#FF9933"/><rect y="8" width="24" height="8" fill="#FFFFFF"/><rect y="16" width="24" height="8" fill="#138808"/>' +
    '<circle cx="12" cy="12" r="2.8" fill="none" stroke="#000080" stroke-width="1"/><circle cx="12" cy="12" r=".9" fill="#000080"/>'
  ),
  BRL: () => svg(
    '<rect width="24" height="24" fill="#009739"/>' +
    '<polygon points="12,4 21,12 12,20 3,12" fill="#FEDD00"/>' +
    '<circle cx="12" cy="12" r="4.2" fill="#012169"/>'
  ),
  PLN: () => svg('<rect width="24" height="12" fill="#FFFFFF"/><rect y="12" width="24" height="12" fill="#DC143C"/>'),
};
FLAGS.CNY = FLAGS.CNH;

const badge = (bg, inner) => `<span class="sym-icon" style="background:${bg}">${inner}</span>`;
const txtBadge = (bg, text, size = 10, color = '#FFFFFF') =>
  badge(bg, `<span style="color:${color};font-size:${size}px;font-weight:800;letter-spacing:-.04em;line-height:1">${text}</span>`);

// Ikon logam & komoditas
const GOLD_BAR = svg('<path d="M7 15.2l1.6-4.2h6.8l1.6 4.2z" fill="#fff"/><path d="M9.4 9.7l1.1-2.8h3l1.1 2.8z" fill="#fff" opacity=".92"/><rect x="6" y="16" width="12" height="1.6" rx=".8" fill="#fff" opacity=".7"/>');
const SILVER_BAR = GOLD_BAR;
const OIL_DROP = svg('<path d="M12 4.5C12 4.5 6.8 10.6 6.8 14.3a5.2 5.2 0 0 0 10.4 0C17.2 10.6 12 4.5 12 4.5z" fill="#fff"/><path d="M9.5 14.3a2.6 2.6 0 0 0 2.5 2.5" fill="none" stroke="#263238" stroke-width="1.3" stroke-linecap="round" opacity=".5"/>');
const GAS_FLAME = svg('<path d="M12.6 4.2c.4 3-2.6 4.4-2.6 7.4a3 3 0 0 0 4.6 2.5c.8 1.9-.3 5.2-2.9 5.2-3 0-5.1-2.2-5.1-5.1 0-3.7 3.7-5.8 6-10z" fill="#fff"/>');
const WHEAT = svg('<path d="M12 19V7M12 16l-3-2.4M12 16l3-2.4M12 12.6l-3-2.4M12 12.6l3-2.4M12 9.2l-2.3-2M12 9.2l2.3-2" fill="none" stroke="#fff" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/>');

// Ikon kripto autentik
const CRYPTO = {
  BTC: () => badge('#F7931A', svg('<g transform="rotate(14 12 12)"><path d="M9.4 6.5h4.3c1.8 0 2.9.9 2.9 2.4 0 1-.5 1.8-1.4 2.1 1.2.3 1.9 1.2 1.9 2.5 0 1.8-1.4 3-3.5 3H9.4V6.5zm2 3.8h2c.8 0 1.2-.4 1.2-1s-.4-1-1.2-1h-2v2zm0 4.3h2.3c.9 0 1.4-.4 1.4-1.2s-.5-1.2-1.4-1.2h-2.3v2.4zM10.7 4.5h1.5v2h-1.5zm2.4 0h1.5v2h-1.5zm-2.4 12h1.5v2h-1.5zm2.4 0h1.5v2h-1.5z" fill="#fff"/></g>')),
  ETH: () => badge('#454A75', svg('<polygon points="12,4 7.2,12.1 12,14.9 16.8,12.1" fill="#fff" opacity=".95"/><polygon points="12,16 7.2,13.1 12,20 16.8,13.1" fill="#fff" opacity=".82"/>')),
  BNB: () => badge('#F0B90B', svg('<path d="M12 5.4l3 3-1.4 1.4-1.6-1.6-1.6 1.6L9 8.4l3-3zm4.8 4.8L18.6 12l-1.8 1.8L15 12l1.8-1.8zM7.2 10.2L9 12l-1.8 1.8L5.4 12l1.8-1.8zM12 13.8l1.6-1.6 1.4 1.4-3 3-3-3 1.4-1.4 1.6 1.6zm0-3.2l1.4 1.4-1.4 1.4-1.4-1.4 1.4-1.4z" fill="#fff"/>')),
  SOL: () => badge('#12161C', svg('<path d="M6.4 8.2l1.8-1.8h9.4l-1.8 1.8H6.4zm0 4.6l1.8-1.8h9.4l-1.8 1.8H6.4zm9.4 2.8l1.8 1.8H8.2l-1.8-1.8h9.4z" fill="#14F195"/><path d="M6.4 8.2l1.8-1.8h4.7L11.1 8.2H6.4zm0 9.2h4.7l1.8-1.8H8.2l-1.8 1.8z" fill="#9945FF" opacity=".75"/>')),
  XRP: () => badge('#23292F', svg('<path d="M6.6 7h2l3.4 3.4L15.4 7h2l-4.4 4.4a1.4 1.4 0 0 1-2 0L6.6 7zm10.8 10h-2L12 13.6 8.6 17h-2l4.4-4.4a1.4 1.4 0 0 1 2 0L17.4 17z" fill="#fff"/>')),
  DOGE: () => txtBadge('#C2A633', 'Ð', 14),
  ADA: () => badge('#0033AD', svg('<circle cx="12" cy="12" r="1.8" fill="#fff"/>' + Array.from({ length: 6 }, (_, i) => {
    const a = (i * Math.PI) / 3;
    return `<circle cx="${(12 + Math.cos(a) * 4.4).toFixed(1)}" cy="${(12 + Math.sin(a) * 4.4).toFixed(1)}" r="1" fill="#fff"/><circle cx="${(12 + Math.cos(a + Math.PI / 6) * 7.1).toFixed(1)}" cy="${(12 + Math.sin(a + Math.PI / 6) * 7.1).toFixed(1)}" r=".7" fill="#fff"/>`;
  }).join(''))),
  TRX: () => badge('#EF0027', svg('<path d="M5.6 6.8l12.2 2.2-5.4 9.5L5.6 6.8zm2.3 2l4.4 7.3 3.7-6-8.1-1.3z" fill="#fff" stroke="#fff" stroke-width=".5" stroke-linejoin="round"/>')),
  AVAX: () => badge('#E84142', svg('<path d="M12.2 6l4.6 8.2c.6 1 .1 2.2-1 2.2h-2.1l-1.5-2.6-2.4 2.6H7.2c-1 0-1.6-1.1-1-2.1L10.6 6c.4-.8 1.2-.8 1.6 0z" fill="#fff"/>')),
  LINK: () => badge('#2A5ADA', svg('<polygon points="12,5.2 17.8,8.6 17.8,15.4 12,18.8 6.2,15.4 6.2,8.6" fill="none" stroke="#fff" stroke-width="2.4" stroke-linejoin="round"/>')),
  DOT: () => badge('#E6007A', svg(Array.from({ length: 6 }, (_, i) => {
    const a = (i * Math.PI) / 3;
    return `<ellipse cx="${(12 + Math.cos(a) * 5.2).toFixed(1)}" cy="${(12 + Math.sin(a) * 5.2).toFixed(1)}" rx="2.1" ry="1.5" fill="#fff" transform="rotate(${(i * 60 + 90)} ${(12 + Math.cos(a) * 5.2).toFixed(1)} ${(12 + Math.sin(a) * 5.2).toFixed(1)})"/>`;
  }).join(''))),
  TON: () => badge('#0098EA', svg('<path d="M7.2 7.5h9.6c1 0 1.6 1 1.1 1.9L12.9 18a1 1 0 0 1-1.8 0L6.1 9.4c-.5-.9.1-1.9 1.1-1.9zm1.2 1.6l3 5.2V9.1H8.4zm4.2 0v5.2l3-5.2h-3z" fill="#fff"/>')),
  LTC: () => txtBadge('#345D9D', 'Ł', 14),
  BCH: () => badge('#0AC18E', svg('<g transform="rotate(-14 12 12)"><path d="M9.4 6.5h4.3c1.8 0 2.9.9 2.9 2.4 0 1-.5 1.8-1.4 2.1 1.2.3 1.9 1.2 1.9 2.5 0 1.8-1.4 3-3.5 3H9.4V6.5zm2 3.8h2c.8 0 1.2-.4 1.2-1s-.4-1-1.2-1h-2v2zm0 4.3h2.3c.9 0 1.4-.4 1.4-1.2s-.5-1.2-1.4-1.2h-2.3v2.4z" fill="#fff"/></g>')),
  SUI: () => badge('#4DA2FF', svg('<path d="M12 5c2.2 2.9 4.5 5.6 4.5 8.5a4.5 4.5 0 0 1-9 0C7.5 10.6 9.8 7.9 12 5zm-.4 4.7c-.8 1.2-1.8 2.4-1.8 3.8 0 1.2.9 2.1 2.2 2.1s2.1-.8 2.1-1.9c0-1.1-.8-2-2.5-4z" fill="#fff"/>')),
  UNI: () => txtBadge('#FF007A', 'U', 13),
  SHIB: () => txtBadge('#FFA409', 'SH', 10),
  PEPE: () => txtBadge('#409134', 'PE', 10),
  NEAR: () => txtBadge('#111827', 'N', 13),
  APT: () => txtBadge('#12161C', 'AP', 10),
  ARB: () => txtBadge('#28A0F0', 'AR', 10),
  OP: () => txtBadge('#FF0420', 'OP', 10),
  POL: () => txtBadge('#8247E5', 'PO', 10),
  ATOM: () => badge('#2E3148', svg('<circle cx="12" cy="12" r="2" fill="#fff"/><ellipse cx="12" cy="12" rx="6.5" ry="2.6" fill="none" stroke="#fff" stroke-width="1.2"/><ellipse cx="12" cy="12" rx="6.5" ry="2.6" fill="none" stroke="#fff" stroke-width="1.2" transform="rotate(60 12 12)"/><ellipse cx="12" cy="12" rx="6.5" ry="2.6" fill="none" stroke="#fff" stroke-width="1.2" transform="rotate(-60 12 12)"/>')),
  ETC: () => badge('#328332', svg('<polygon points="12,4.5 7.5,11.8 12,10.2 16.5,11.8" fill="#fff"/><polygon points="12,19.5 7.5,12.8 12,14.4 16.5,12.8" fill="#fff" opacity=".88"/>')),
  FIL: () => txtBadge('#0090FF', '⨎', 13),
};

// Indeks populer (mencakup alias broker: USTEC, DJ30, GER40, US500, NI225, HK50, dsb.)
const INDICES = [
  [/^(US30|DJ30|WS30|DOW|WALLSTREET)/, () => txtBadge('#1EA1E1', '30', 11.5)],
  [/^(NAS100|USTEC|NDX|NQ100|US100)/, () => txtBadge('#1EA1E1', '100', 10)],
  [/^(SPX500|US500|SP500|SPX)/, () => txtBadge('#F23645', '500', 9.5)],
  [/^(US2000|RUSSELL|RTY)/, () => txtBadge('#2962FF', '2K', 10.5)],
  [/^(DE40|GER40|DE30|GER30|DAX)/, () => badge('#1A1D24', '<span style="display:flex;flex-direction:column;align-items:center;line-height:1"><span style="font-size:10px;font-weight:800;color:#fff">40</span><span style="display:flex;width:16px;height:2.5px;margin-top:1.5px;border-radius:1px;overflow:hidden"><i style="flex:1;background:#000"></i><i style="flex:1;background:#DD0000"></i><i style="flex:1;background:#FFCE00"></i></span></span>')],
  [/^(UK100|FTSE)/, () => badge('#012169', '<span style="display:flex;flex-direction:column;align-items:center;line-height:1"><span style="font-size:9.5px;font-weight:800;color:#fff">100</span><span style="width:14px;height:2px;background:#C8102E;margin-top:1.5px;border-radius:1px"></span></span>')],
  [/^(JP225|NI225|NIKKEI|JPN225)/, () => badge('#FFFFFF', '<span style="width:100%;height:100%;border-radius:50%;display:grid;place-items:center;box-shadow:inset 0 0 0 2px #BC002D;font-size:9.5px;font-weight:800;color:#BC002D">225</span>')],
  [/^(HK33|HK50|HSI)/, (_, base) => txtBadge('#DE2910', base.includes('50') ? '50' : '33', 11)],
  [/^(AU200|AUS200|ASX200)/, () => txtBadge('#00008B', '200', 9.5)],
  [/^(FR40|FRA40|CAC40)/, () => badge('#002654', '<span style="display:flex;flex-direction:column;align-items:center;line-height:1"><span style="font-size:10px;font-weight:800;color:#fff">40</span><span style="display:flex;width:15px;height:2px;margin-top:1.5px"><i style="flex:1;background:#0055A4"></i><i style="flex:1;background:#fff"></i><i style="flex:1;background:#EF4135"></i></span></span>')],
  [/^(EU50|STOXX50|EUSTX50)/, () => badge('#003399', '<span style="display:flex;flex-direction:column;align-items:center;line-height:1"><span style="font-size:10px;font-weight:800;color:#fff">50</span><span style="width:12px;height:2px;background:#FFCC00;margin-top:1.5px;border-radius:1px"></span></span>')],
];

// Bersihkan akhiran broker seperti .P, .pro, m, c, Cash, dll.
const cleanSym = s => String(s || '').toUpperCase().replace(/\.P$/, '').replace(/[._#-].*$/, '').replace(/CASH$/, '');

export function symIconHtml(symbol, info) {
  const raw = String(symbol || '').toUpperCase();
  const base = cleanSym(raw);

  // 1) Logam & komoditas
  if (/^(XAU|GOLD|PAXG)/.test(base) || info?.icon === 'gold') return badge('linear-gradient(135deg,#F8C527,#D98E04)', GOLD_BAR);
  if (/^(XAG|SILVER)/.test(base) || info?.icon === 'silver' && !/^X(PT|PD)/.test(base)) return badge('linear-gradient(135deg,#C4CCD6,#7C8694)', SILVER_BAR);
  if (/^XPT/.test(base)) return txtBadge('linear-gradient(135deg,#94A3B8,#475569)', 'Pt', 11);
  if (/^XPD/.test(base)) return txtBadge('linear-gradient(135deg,#9CA3AF,#52525B)', 'Pd', 11);
  if (/^(XCU|COPPER)/.test(base)) return txtBadge('linear-gradient(135deg,#E07B42,#A94E1E)', 'Cu', 11);
  if (/^(WTI|USOIL|UKOIL|BRENT|BCO|XTI|XBR)/.test(base)) return badge('#263238', OIL_DROP);
  if (/^(NATGAS|XNG|NGAS)/.test(base)) return badge('#0284C7', GAS_FLAME);
  if (/^(CORN|WHEAT|SOYBN)/.test(base)) return badge('#D97706', WHEAT);
  if (/^SUGAR/.test(base)) return txtBadge('#0EA5A4', 'SG', 10);

  // 2) Indeks (termasuk alias MT5/cTrader/Exness)
  for (const [re, fn] of INDICES) if (re.test(base)) return fn(re, base);

  // 3) Kripto (spot, perpetual .P, atau pair *USD / *USDT / *BTC)
  const coin = base.replace(/(USDT|USDC|BUSD|FDUSD|USD|EUR|BTC)$/, '');
  if (coin && CRYPTO[coin] && base !== coin && !FLAGS[coin]) return CRYPTO[coin]();
  if (CRYPTO[base]) return CRYPTO[base]();

  // 4) Pair Forex — 2 bendera bundar tumpang-tindih seperti TradingView (base di depan kiri-bawah, quote di belakang kanan-atas)
  if (base.length >= 6) {
    const c1 = base.slice(0, 3), c2 = base.slice(3, 6);
    if (FLAGS[c1] && FLAGS[c2]) {
      return `<span class="sym-pair"><span class="sp-b">${FLAGS[c2]()}</span><span class="sp-f">${FLAGS[c1]()}</span></span>`;
    }
  }
  if (FLAGS[base.slice(0, 3)] && (info?.type === 'forex' || info?.icon === 'fx')) {
    return `<span class="sym-icon sym-flag">${FLAGS[base.slice(0, 3)]()}</span>`;
  }

  // 5) Fallback elegan untuk simbol kustom lainnya
  if (info?.icon === 'index') return txtBadge('#2962ff', base.replace(/\D/g, '').slice(0, 3) || 'IN', 10);
  if (info?.icon === 'oil') return badge('#37474f', OIL_DROP);
  if (info?.icon === 'crypto') return txtBadge('#475569', (coin || base).slice(0, 2), 10);
  const symMap = { EUR: '€', GBP: '£', USD: '$', AUD: 'A$', NZD: 'N$', JPY: '¥', CAD: 'C$', CHF: '₣' };
  return txtBadge('#3f51b5', symMap[base.slice(0, 3)] || base.slice(0, 2), 11);
}
