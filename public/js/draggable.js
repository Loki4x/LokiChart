// Semua popup bisa dipindah-pindah: seret bagian judul (panel-head) seperti di TradingView.
// Posisi disimpan selama sesi; dibatasi agar tetap terlihat di layar.
const HEAD = '.panel-head, .modal-search';
const BOX = '.modal-box, .panel';

function clampBox(box) {
  if (!box.dataset.moved) return;
  const r = box.getBoundingClientRect(), W = innerWidth, H = innerHeight, keep = 80;
  const fixed = box.style.position === 'fixed';
  const parent = fixed ? { left: 0, top: 0 } : box.offsetParent?.getBoundingClientRect() || { left: 0, top: 0 };
  const x = Math.min(Math.max(r.left, keep - r.width), W - keep), y = Math.min(Math.max(r.top, 0), H - 48);
  box.style.left = x - parent.left + 'px'; box.style.top = y - parent.top + 'px';
}

export function initDraggable() {
  let drag = null;
  document.addEventListener('pointerdown', e => {
    const head = e.target.closest(HEAD);
    if (!head || e.button > 0 || e.target.closest('button, input, select, textarea, a, label')) return;
    const box = head.closest(BOX); if (!box) return;
    const r = box.getBoundingClientRect();
    drag = { box, id: e.pointerId, sx: e.clientX, sy: e.clientY, dx: e.clientX - r.left, dy: e.clientY - r.top, w: r.width, h: r.height, on: false };
  }, true);
  document.addEventListener('pointermove', e => {
    if (!drag || e.pointerId !== drag.id) return;
    if (!drag.on) {
      if (Math.hypot(e.clientX - drag.sx, e.clientY - drag.sy) < 5) return;
      drag.on = true;
      const b = drag.box, isPanel = b.classList.contains('panel');
      // panel (absolute di area chart) tetap absolute; kotak modal jadi fixed agar bebas dari grid tengah
      if (!isPanel) { b.style.position = 'fixed'; b.style.margin = '0'; }
      b.style.right = 'auto'; b.style.bottom = 'auto'; b.style.width = drag.w + 'px';
      if (isPanel) b.style.height = drag.h + 'px';
      b.dataset.moved = '1'; b.classList.add('dragging');
    }
    e.preventDefault();
    const b = drag.box, fixed = b.style.position === 'fixed';
    const parent = fixed ? { left: 0, top: 0 } : b.offsetParent?.getBoundingClientRect() || { left: 0, top: 0 };
    const keep = 80;
    const x = Math.min(Math.max(e.clientX - drag.dx, keep - drag.w), innerWidth - keep);
    const y = Math.min(Math.max(e.clientY - drag.dy, 0), innerHeight - 48);
    b.style.left = x - parent.left + 'px'; b.style.top = y - parent.top + 'px';
  }, { passive: false });
  const end = e => {
    if (!drag || e.pointerId !== drag.id) return;
    if (drag.on) {
      drag.box.classList.remove('dragging');
      // jangan biarkan klik setelah menggeser menutup dialog (klik di latar)
      const stop = ev => { ev.stopPropagation(); ev.preventDefault(); };
      document.addEventListener('click', stop, { capture: true, once: true });
      setTimeout(() => document.removeEventListener('click', stop, true), 300);
    }
    drag = null;
  };
  document.addEventListener('pointerup', end, true);
  document.addEventListener('pointercancel', end, true);
  addEventListener('resize', () => document.querySelectorAll('[data-moved]').forEach(clampBox));
  // klik pada area judul yang baru saja digeser jangan dianggap klik
}
