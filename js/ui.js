// 画面づくりの共通の道具
import * as C from './content.js';

export const $main = document.getElementById('main');
export const $title = document.getElementById('title');
export const $sync = document.getElementById('sync');

// ---------- 小さな道具 ----------
export const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
export const bold = s => s.replace(/\*\*(.+?)\*\*/g, '<b>$1</b>');

export function md(text) {
  return String(text || '').split(/\n\s*\n/).map(block => {
    const lines = block.split('\n');
    return lines.map(l => {
      if (l.startsWith('> ')) return `<div class="ex">${bold(esc(l.slice(2)))}</div>`;
      return l.trim() ? `<p>${bold(esc(l))}</p>` : '';
    }).join('');
  }).join('');
}

export function toast(msg) {
  const t = document.createElement('div');
  t.className = 'toast';
  t.textContent = msg;
  document.body.appendChild(t);
  setTimeout(() => t.remove(), 2200);
}

// 下から出てくるパネル（閉じると消える）
export function sheet(title, html) {
  document.querySelector('.sheet-bg')?.remove();
  const bg = document.createElement('div');
  bg.className = 'sheet-bg';
  bg.innerHTML = `<div class="sheet" role="dialog" aria-label="${esc(title)}">
    <div class="sheet-head"><b>${esc(title)}</b><button class="ghost" data-close aria-label="閉じる">✕</button></div>
    <div class="sheet-body">${html}</div></div>`;
  const close = () => { bg.remove(); window.removeEventListener('hashchange', close); };
  bg.addEventListener('click', e => { if (e.target === bg || e.target.closest('[data-close]')) close(); });
  window.addEventListener('hashchange', close);
  document.body.appendChild(bg);
  return bg;
}

export function speak(text) {
  if (!('speechSynthesis' in window)) return;
  speechSynthesis.cancel();
  const u = new SpeechSynthesisUtterance(text);
  u.lang = 'en-US';
  u.rate = 0.9;
  speechSynthesis.speak(u);
}
window.__speak = speak;

export function lvbar(n) {
  return `<span class="lvbar">${[1, 2, 3, 4, 5].map(i => `<i class="${i <= n ? 'on' : ''}"></i>`).join('')}</span>`;
}
export const markTag = m => `<span class="mark ${m || 'null'}">${C.MARK[m || null]}</span>`;

export function render(title, html, nav) {
  $title.textContent = title;
  $main.innerHTML = html;
  window.scrollTo(0, 0);
  document.querySelectorAll('nav.bottom a').forEach(a => a.classList.toggle('active', a.dataset.nav === nav));
}

export function go(hash) { location.hash = hash; }

// クリップボードにコピー（だめなら隠したテキスト欄を使う）
export async function copyText(text) {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.style.position = 'fixed'; ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.select();
    const ok = document.execCommand('copy');
    ta.remove();
    return ok;
  }
}

