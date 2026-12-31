// 화면. 판정은 pipeline.js(LKPipeline)가 하고, 여기서는 페이지를 그립니다.
// #/ 파이프라인 · #/b/<id> 바이어 상세 · #/followup 팔로우업 · #/export[/quote|/customs|/cargo[/calc]] 수출 업무 · #/check[/log|/report] 점검·보고
(() => {
  'use strict';
  const P = window.LKPipeline;
  const CFG = window.LK_CONFIG || {};
  const $ = (s, el) => (el || document).querySelector(s);
  const $$ = (s, el) => [...(el || document).querySelectorAll(s)];
  const esc = (v) => String(v == null ? '' : v).replace(/[&<>"']/g, (ch) => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'}[ch]));
  const fmt = (n) => Number(n || 0).toLocaleString('ko-KR');
  // 긴 목록 페이지 나누기: 한 페이지 개수(20·40)는 브라우저에 기억, 쪽 번호는 목록마다 따로
  const PER_OPTS = [20, 40];
  const perNow = () => { const n = Number(store.get('lkp-per')); return PER_OPTS.includes(n) ? n : 20; };
  function pageOf(key, list, ref) {
    const pg = S.pg || (S.pg = {});
    const st = pg[key] && (ref === undefined || pg[key].ref === ref) ? pg[key] : (pg[key] = {p: 0, ref});
    const per = perNow(), pages = Math.max(1, Math.ceil(list.length / per));
    st.p = Math.min(Math.max(0, st.p), pages - 1);
    const from = st.p * per;
    return {key, p: st.p, per, pages, from, total: list.length, items: list.slice(from, from + per)};
  }
  function pagerHtml(g, unit, bottom) {
    if (g.total <= PER_OPTS[0]) return '';
    const to = Math.min(g.total, g.from + g.per), nums = [];
    for (let i = 0; i < g.pages; i++) if (i === 0 || i === g.pages - 1 || Math.abs(i - g.p) <= (g.p < 2 || g.p > g.pages - 3 ? 2 : 1)) nums.push(i);
    let prev = -1;
    const btn = (i, l, lab, dis) => `<button type="button" class="pg-b${i === g.p && !lab ? ' on' : ''}" data-act="pg" data-k="${g.key}" data-p="${i}"${lab ? ` aria-label="${lab}"` : ''}${i === g.p && !lab ? ' aria-current="page"' : ''}${dis ? ' disabled' : ''}>${l}</button>`;
    const nav = g.pages > 1 ? `<span class="pg-n">${btn(g.p - 1, '‹', '이전 페이지', g.p === 0)}${nums.map((i) => { const gap = i - prev > 1 ? '<span class="pg-gap">…</span>' : ''; prev = i; return gap + btn(i, i + 1); }).join('')}${btn(g.p + 1, '›', '다음 페이지', g.p >= g.pages - 1)}</span>` : '';
    const sel = `<label class="pg-per">한 페이지에 <select data-pg-per aria-label="한 페이지에 보일 개수">${PER_OPTS.map((n) => `<option value="${n}"${n === g.per ? ' selected' : ''}>${n}${unit}</option>`).join('')}</select></label>`;
    return `<div class="pager${bottom ? ' pg-bot' : ''}" data-pg="${g.key}"><span class="sub">${fmt(g.from + 1)}–${fmt(to)} / ${fmt(g.total)}${unit}</span>${nav}${bottom ? '' : sel}</div>`;
  }
  const pct = (a, b) => (b ? Math.round((100 * a) / b) : 0);
  const store = {
    get(k) { try { return localStorage.getItem(k) || ''; } catch (e) { return ''; } },
    set(k, v) { try { if (v) localStorage.setItem(k, v); else localStorage.removeItem(k); } catch (e) { /* 저장 불가 */ } }
  };

  // 다시 그린 뒤에도 초점을 같은 자리에. 그 요소가 없어졌으면 fallback 으로 옮깁니다
  function focusSel(el) {
    if (el.id) return '#' + CSS.escape(el.id);
    const box = el.parentElement && el.parentElement.closest('[id]'), pre = box ? '#' + CSS.escape(box.id) + ' ' : '';
    const at = ['data-act', 'data-k', 'data-id', 'data-cm', 'value', 'href'].filter((k) => el.hasAttribute(k));
    return at.length ? pre + el.tagName.toLowerCase() + at.map((k) => `[${k}="${CSS.escape(el.getAttribute(k))}"]`).join('') : '';
  }
  function focusTo(el) {
    if (!el) return;
    if (el.tabIndex < 0) el.setAttribute('tabindex', '-1');
    el.focus({preventScroll: true});
  }
  function keepFocus(root, draw, fallback) {
    const was = document.activeElement, had = was && was !== document.body && root.contains(was), sel = had ? focusSel(was) : '';
    const at = had && /^(INPUT|TEXTAREA)$/.test(was.tagName) && was.type !== 'checkbox' ? [was.selectionStart, was.selectionEnd] : null;
    draw();
    if (!had || (document.activeElement !== document.body && root.contains(document.activeElement))) return;
    const el = sel && document.querySelector(sel);
    if (el && !el.disabled) { focusTo(el); if (at && at[0] != null && el.setSelectionRange) el.setSelectionRange(at[0], at[1]); }
    else if (fallback) focusTo(root.querySelector(fallback));
  }
  // 화면에는 없고 스크린 리더만 읽는 짧은 알림
  const say = (t) => { const el = $('#live'); if (el) el.textContent = t; };

  const CIRC = ['①', '②', '③', '④', '⑤', '⑥', '⑦', '⑧'];
  const circ = (i) => `<span aria-hidden="true">${CIRC[i]}</span><span class="sr">${i + 1}단계 </span>`;
  const STATE = {
    done: {ko: '완료', g: '✓', tone: 'ok'}, now: {ko: '지금 할 일', g: '', tone: 'new'}, wait: {ko: '대기', g: '', tone: 'warn'},
    alt: {ko: 'LinkedIn으로 진행', g: '↷', tone: 'warn'}, fail: {ko: '중단', g: '✕', tone: 'bad'}, skip: {ko: '해당 없음', g: '–', tone: ''}, todo: {ko: '아직', g: '', tone: ''}
  };
  const HOME_LIMIT = 5; // 첫 화면은 순위마다 5명만, 나머지는 순위별 목록 화면(#/list/<순위>)에서
  const EMPTY_F = {q: '', view: '', prio: '', country: '', mail: '', product: '', stage: '', sheet: '', act: '', can: ''};
  const S = {data: null, creds: null, loadedAt: 0, loading: false, page: '', f: Object.assign({}, EMPTY_F), more: {}, memoOpen: {}, back: null, plist: '', lastIds: [], cm: null, cmKept: {}, cmFail: {}, raw: null, sentN: 0, dup: new Set(), ys: {}, fs: {}, trav: false, toList: false, loadErr: null, pick: new Set()};

  // 같은 우선순위 안에서는 급한 일(회신 → 팔로우업 → 발송 승인 → 열람 …) → 김치전믹스 추천 → 점수 순
  const AI = Object.fromEntries(P.ACTIONS.map((a, i) => [a.k, i]));
  const rank = (a, b) => AI[a.c.action] - AI[b.c.action] || (b.prod.includes('kimchi') - a.prod.includes('kimchi')) ||
    ((b.score == null ? -1 : b.score) - (a.score == null ? -1 : a.score)) || a.company.localeCompare(b.company) || a.name.localeCompare(b.name);

  // 보낼 사람 명단은 순위(1·2순위, 그다음 확인 안 된 이메일)부터
  const byPrio = (a, b) => P.PRIORITY_BY[a.prio].n - P.PRIORITY_BY[b.prio].n || rank(a, b);

  /* ---------- 작은 조각 ---------- */
  const gradeBadge = (g) => `<span class="grade grade-${g || 'none'}" title="${g ? g + '등급' : '미평가'}">${g || '–'}</span>`;
  const tierChip = (k) => `<span class="tier t-${k}">${esc(P.PRIORITY_BY[k].ko)}</span>`;
  const prodTags = (r) => (r.prod.length ? r.prod.slice().sort((a, b) => (b === 'kimchi') - (a === 'kimchi')).map((p) => (p === 'hold' ? '<span class="reqc">제품 보류</span>' : `<span class="tagc${p === 'kimchi' ? ' k' : ''}">${esc(P.PRODUCT_BY[p].ko)}</span>`)).join('') : '<span class="reqc">품목 미지정</span>');
  /* K-SURE 배지: 바이어 나라의 국별신용등급과 위험지수. 화면을 먼저 그리고 자료가 오면 빈 칸(.krs)만 채웁니다.
     자료가 없거나 받지 못하면 빈 칸이라 아무것도 보이지 않습니다 */
  const KR_REF = '무역보험을 이용한 거래만으로 계산한 참고용 값입니다';
  const krSlot = (r, big) => (S.data.api && S.data.api.ksRisk && /^[A-Z]{2}$/.test(isoOf(r)) ? `<span class="krs" data-kr="${isoOf(r)}"${big ? ' data-big' : ''}>${krHtml(isoOf(r), big)}</span>` : '');
  function krOf(c) {
    const k = S.kr;
    if (!k || !k.by) return null;
    if (!(c in k.by)) { const a = ksRowOf(k.risk, c) || {}, b = ksRowOf(k.grade, c) || {}; k.by[c] = {w: a.w, f: a.f, g: b.g, d: b.d}; }
    return k.by[c];
  }
  function krHtml(c, big) {
    const o = krOf(c); if (!o) return '';
    const v = o.w || o.f, ko = koCountry(c), kind = o.w ? '도매업' : '식료품 제조업', pill = (hot, tip, t) => `<span class="krb${hot ? ' hot' : ''}"${big ? '' : ` data-tip="${esc(tip)}"`}>${t}</span>`;
    if (!big) return (o.g >= 6 ? pill(true, `${ko} 국별신용등급 ${o.g}등급 (K-SURE, 1등급이 가장 좋고 7등급이 가장 나쁨)`, `국가신용 ${o.g}/7`) : '') + (v >= 4 ? pill(true, `${ko} ${kind} 위험지수 RI${v} (K-SURE, RI5가 가장 위험). ${KR_REF}`, `업종 위험 ${v}/5`) : '');
    const ri = (n, x) => (x ? pill(x >= 4, '', `5단계 중 ${x} <small>${n}</small>`) : '');
    return (o.g ? `<span class="krl"><b>국별신용등급</b>${pill(o.g >= 6, '', `7등급 중 ${o.g}등급`)}<small>1등급이 가장 좋고 7등급이 가장 나쁨${o.d ? ` · ${esc(o.d)} 평가` : ''}</small></span>` : '')
      + (v ? `<span class="krl"><b>위험지수</b>${ri('도매업', o.w)}${ri('식료품 제조업', o.f)}<small>1이 가장 안전하고 5가 가장 위험 · ${KR_REF}</small></span>` : '');
  }
  const krBox = (r) => { const s = krSlot(r, true); return s && `<div class="kr-box"><h3>K-SURE 국가 위험 <span class="sub">${esc(coKo(isoOf(r)))}</span></h3>${s}</div>`; };
  function krFill() {
    document.querySelectorAll('.krs').forEach((el) => { el.innerHTML = krHtml(el.dataset.kr, 'big' in el.dataset); });
  }
  // 하루 한 번. 받지 못했으면 30분 뒤 새로 불러올 때 다시 묻습니다
  async function krLoad() {
    const k = S.kr, today = P.todayKST();
    if (!(S.data.api && S.data.api.ksRisk) || (k && (k.loading || (k.day === today && !k.miss) || Date.now() - k.at < 18e5))) return;
    const me = S.kr = Object.assign({}, k, {loading: true});
    let v = null;
    try { v = await apiGet({action: 'ksRisk'}); } catch (e) { /* 배지만 숨깁니다 */ }
    if (S.kr !== me) return;
    const list = (x) => (Array.isArray(x) ? x : []);
    S.kr = {day: today, at: Date.now(), miss: !v || list(v.miss).length > 0, risk: list(v && v.risk), grade: list(v && v.grade), by: {}};
    krFill();
  }
  const buyerHref = (id) => '#/b/' + encodeURIComponent(id);
  // 나라는 어디서나 한국어로. 시트에 주·도시가 괄호로 있으면 함께
  const ctKo = (r) => { const x = String(r.countryRaw || '').match(/\((.+)\)/), c = coKo(isoOf(r)) || r.country || ''; return c + (c && x ? ` (${x[1]})` : ''); };
  const nameLink = (r) => `<a class="link" href="${buyerHref(r.id)}" data-act="go">${esc(r.name || r.company + ' (담당자 찾기 전)')}</a>`;
  const rowLink = (r) => (S.data.spreadsheet.url && r.gid != null ? `${S.data.spreadsheet.url}#gid=${r.gid}&range=A${r.row}` : '');
  const liLink = (r, label) => (r.liKey ? `<a class="btn btn-sm" href="${esc(r.linkedin)}" target="_blank" rel="noopener noreferrer">${label || 'LinkedIn'} ↗</a>` : '');
  const copyline = (v) => `<span class="copyline"><span class="val">${esc(v)}</span><button class="copy" data-act="copy" data-text="${esc(v)}" aria-label="${esc(v)} 복사">복사</button></span>`;
  const glyph = (s, i) => STATE[s.state].g || String(i + 1);
  // 시트 지침 번호(지침 8-2 등)는 팀 내부 참조라 화면 문구에서는 뺍니다
  const noRef = (t) => String(t || '').replace(/\s*[(（]?(?:시트 |메시지 )?지침\s*\d+(?:[-–.]\d+)*[)）]?/g, '');
  // 단계 글에 섞인 시트의 영문 상태를 화면에서만 우리말로 (시트 값·판정은 그대로)
  const koState = (t) => noRef(t).replace(/Pending\s*[(（]추가\s*확인[)）]/g, '추가 확인 필요').replace(/\bPending\b/g, '확인 전').replace(/\bUnverified 주소/g, '확인 안 된 이메일').replace(/C\/L 초안/g, '소개 메일 초안').replace('Apollo 열람 승인 대기 (1크레딧)', '이메일 주소 열기 전 (유료 1회)').replace(/\b(Mismatch|Left Company)\s*—\s*/g, '').replace('템플릿 확인 → 발송 승인', '메일 내용 확인하고 보내기').replace('메모에 소개 메일 초안 기록 → 발송 승인', '메모에 초안 기록 있음 · 확인하고 보내기').replace('임시보관함 초안 있음(아직 안 보냄) → 발송', '써 둔 초안 있음 · 확인하고 보내기');
  // 상세에서는 시트의 영어 상태값도 모두 우리말로. 원문은 ‘시트 원본 값’에 그대로 있습니다
  const koVal = (t) => koState(String(t || '').replace('Verified — Apollo·LinkedIn 일치', '재직이 확인된 사람으로 기록됨').replace('Verified인데', '‘확인됨’인데').replace('Apollo 이메일 Verified', '이메일 주소 확인')).replace(/\bUnverified\b/g, '확인 안 됨').replace(/\bVerified\b/g, '확인됨').replace(/\bMismatch\b/g, '업무 불일치').replace(/\bLeft Company\b/g, '퇴사').replace(/\bNo email\b/gi, '주소 없음').replace(/\s*—\s*Do Not Contact|Do Not Contact로 관리/g, (x) => (/관리/.test(x) ? '연락 금지로 관리' : ' · 연락 금지'));
  // 멈춘 사람의 뒤 단계는 ‘지금 할 일’로 보이지 않게, 반송된 주소는 확인된 것으로 보이지 않게 (판정은 그대로, 보이는 것만)
  // 시트에 이미 ‘확인됨’이면 다시 확인해도 시트와 메모에는 남는 것이 없어, 이 브라우저에 확인한 날을 적어 둡니다 {id: [날, 이름·주소]}
  const pmMine = () => { try { return JSON.parse(store.get('lkp-pmok') || '{}'); } catch (e) { return {}; } };
  const pmMineSet = (id, ok) => { const m = pmMine(); if (ok) m[id] = [S.data.today, cmSig(id)]; else delete m[id]; store.set('lkp-pmok', Object.keys(m).length ? JSON.stringify(m) : ''); };
  // 반송된 뒤에 재직을 확인했는지
  const bncChecked = (r) => { const b = r.gm && r.gm.bounce && r.gm.bounce.at ? r.gm.bounce.at.slice(0, 10) : r.c.sent ? r.c.sent.date : '', m = pmMine()[r.id], day = [pmDay(r), m && m[1] === cmSig(r.id) ? m[0] : ''].sort().pop(); return r.c.pk === 'verified' && !!day && day >= b; };
  // 이 사이트에서 재직을 직접 확인해 기록한 날(메모 시트에 남는 기록에서)
  const pmDay = (r) => { const e = r.name && S.data.memo.entries.slice().reverse().find((x) => /대시보드 재직 확인 기록/.test(x.text) && x.text.includes(`${r.name}(${r.company}) Verified`)); return e ? e.date : ''; };
  function vStages(r) {
    const stop = ['hold', 'replace', 'bounce'].includes(r.c.action), f = r.stages.findIndex((s) => s.state === 'fail');
    return r.stages.map((s, i) => (r.c.sales === 'bounced' && s.k === 'email' && s.state === 'done' ? Object.assign({}, s, {state: 'fail', ko: '다시 확인', text: `반송된 주소 · ${r.email}`})
      : isUnvMail(r) && s.k === 'email' && s.state === 'done' ? Object.assign({}, s, {state: 'wait', ko: '주소 확인 안 됨', text: `${r.email} · 반송될 수 있음`})
      : s.k === 'verify' && s.state === 'done' && pmDay(r) ? Object.assign({}, s, {text: `직접 확인해 기록함 · ${md(pmDay(r))}`})
      : stop && f >= 0 && i > f && ['now', 'wait', 'todo', 'alt'].includes(s.state) ? Object.assign({}, s, {state: 'skip', text: '앞 단계에서 멈춰 진행하지 않습니다', cut: true})
      : i > r.cur && s.k === 'grade' && s.state === 'now' ? Object.assign({}, s, {state: 'todo', text: P.fitWhyNot(r) ? '' : '재직을 확인하기 전에도 평가할 수 있습니다'})
      : i > r.cur && s.state === 'now' ? Object.assign({}, s, {state: 'todo', text: ''}) : s));
  }
  const stTxt = (r, s) => (s.k === 'followup' && r.c.action === 'followup' && fuHeld(r) ? `${fuHeld(r)} · 확인 후 ${r.c.fu.step}차 팔로우업` : koVal(s.text));
  const stageTip = (s, i) => `${i + 1}. ${P.STAGES[i].ko} — ${s.ko || STATE[s.state].ko}${s.text ? ': ' + koVal(s.text) : ''}`;
  const curStage = (r) => r.stages[r.cur];
  // 재직 확인(v32): LinkedIn에서 현재 회사·직책을 본 사람이 결과만 시트 '담당자 상태'에 적습니다. 1촌 수락은 기다리지 않습니다
  const canPm = () => !!(S.data && S.data.api && S.data.api.personMark);
  // 지금 단계가 ② 재직 검증(할 일)이고 담당자 이름이 있는 사람. 등급 매기기 전(새로 넣은 사람)도 포함
  const needVf = (r) => canPm() && !!String(r.name || '').trim() && P.STAGES[r.cur].k === 'verify' && r.stages[r.cur].state === 'now';
  const PM_KO = {verified: '재직 확인', left: '퇴사', mismatch: '업무 불일치'};
  const liPeople = (r) => 'https://www.linkedin.com/search/results/people/?keywords=' + encodeURIComponent((adPlain(r.name) + ' ' + coName(r.company)).trim());
  const isUnvMail = (r) => r.c.mk === 'unverified' && r.emailOk;
  const FREE_TIP = '개인 메일 주소입니다. 보낼 수 있지만, 명함·상담에서 직접 받은 주소인지 확인하세요.';
  const FREE_T = `<b class="unv-t free-t" title="${esc(FREE_TIP)}">개인 메일</b>`;
  const UNV_TIP = 'Apollo가 받는 주소를 확인하지 못한 이메일입니다. 반송될 수 있습니다.';

  function track(r, big) {
    const items = vStages(r).map((s, i) => `<li class="s-${s.state}${i === r.cur ? ' cur' : ''}"${big && i === r.cur ? ' aria-current="step"' : ''} data-tip="${esc(stageTip(s, i))}"><i class="nd" aria-hidden="true">${big ? glyph(s, i) : ''}</i>${big ? `<span>${esc(P.STAGES[i].ko)}</span><span class="st">${esc(s.ko || STATE[s.state].ko)}</span>` : ''}</li>`).join('');
    return big ? `<ol class="trk big" aria-label="발굴 사이클 진행">${items}</ol><p class="trk-now" aria-hidden="true">8단계 중 <b>${r.cur + 1} ${esc(P.STAGES[r.cur].ko)}</b> · ${esc(vStages(r)[r.cur].ko || STATE[vStages(r)[r.cur].state].ko)}</p>` : `<ol class="trk" aria-hidden="true">${items}</ol>`;
  }
  const curText = (r) => { const s = curStage(r), h = r.c.action === 'followup' ? fuHeld(r) : '', t = h ? `${h} · 확인 후 ${r.c.fu.step}차` : koState(s.text) || STATE[s.state].ko; return `<span class="prog-t s-${s.state}"><b><span class="sr">${r.cur + 1}단계 </span>${esc(P.STAGES[r.cur].ko)}</b><span>${esc(t)}</span></span>`; };
  const dueBadge = (fu) => {
    if (!fu || !fu.win) return '<span class="due">2차 이후</span>';
    const w = P.md2(fu.win.from) + '~' + P.md2(fu.win.to);
    if (fu.state === 'overdue') return `<span class="due due-bad">기간 지남 · ${w}</span>`;
    if (fu.state === 'open') return `<span class="due due-now">지금 · ${w}</span>`;
    return `<span class="due">${fuIn(fu)} · ${w}</span>`;
  };
  const LG = [['done', '끝남'], ['now', '지금 할 일'], ['wait', '회신·수락을 기다림'], ['alt', '다른 방법으로 진행(이메일이 없으면 LinkedIn)'], ['fail', '중단'], ['todo', '아직'], ['skip', '이 사람은 건너뛰는 단계']];
  const legendHtml = () => `<div class="lg" aria-label="단계 표시">${LG.map(([k, t]) => `<span><i class="nd s-${k}" aria-hidden="true"></i>${t}</span>`).join('')}<span class="lg-k"><i aria-hidden="true"></i>지금 소개 메일에 넣는 제품</span>${S.data.api && S.data.api.ksRisk ? '<span>국가신용 6/7·7/7, 업종 위험 4/5·5/5: 조심할 나라에만 표시</span>' : ''}</div>`;

  /* ---------- 페이지 전환 ---------- */
  function renderAll() {
    const d = S.data, btn = $('#open-sheet');
    btn.hidden = !d.spreadsheet.url;
    if (d.spreadsheet.url) { btn.href = d.spreadsheet.url; store.set('lkp-sheet', d.spreadsheet.url); } // 자료를 못 읽는 날에도 시트는 열 수 있게
    drawBanner();
    $('#reload-btn').title = `시트와 Gmail을 새로 불러옵니다 (R) · 마지막 ${d.fetchedAt || '—'} (10분마다 자동)`;
    route(); krLoad();
  }
  // 파이프라인 필터를 주소에: #/?stage=mail&prio=p1&q=… (새로고침·공유해도 같은 목록)
  const SORTS = [['', '추천순'], ['no', '번호순'], ['got', '최근 확보 순'], ['score', '점수 높은 순'], ['sent', '최근 발송 순'], ['country', '나라순']];
  function fFromQs(qs) {
    const u = new URLSearchParams(qs), f = Object.assign({}, EMPTY_F);
    Object.keys(EMPTY_F).forEach((k) => { if (u.get(k)) f[k] = u.get(k); });
    const ok = {prio: P.PRIORITY_BY[f.prio], stage: P.STAGES.some((x) => x.k === f.stage), act: P.ACTION_BY[f.act] || ACT_X[f.act], view: VIEW_BY[f.view], can: CY_CAN[f.can]}; // 모르는 값은 버립니다
    Object.keys(ok).forEach((k) => { if (!ok[k]) f[k] = ''; });
    S.sort = SORTS.some(([k]) => k === u.get('sort')) ? u.get('sort') : '';
    return f;
  }
  // 지금 거른 조건·정렬을 주소 뒤에 붙일 글로. over 로 일부만 바꿀 수 있음
  function filterQs(over) {
    const u = new URLSearchParams(), f = Object.assign({}, S.f, over);
    Object.keys(EMPTY_F).forEach((k) => { if (f[k]) u.set(k, f[k]); });
    if (S.sort) u.set('sort', S.sort);
    return u.toString() ? '?' + u.toString() : '';
  }
  const listUrl = (k) => `#/list/${k}${filterQs({prio: ''})}`;
  function syncUrl() {
    if (S.page !== 'home' && S.page !== 'plist') return;
    const to = S.page === 'plist' ? listUrl(S.plist) : '#/' + filterQs();
    // 칸·빠른 보기·표·조건 지우기는 방문 기록에 남겨 뒤로 가기로 앞 목록에 돌아옵니다. 검색 글자와 선택 칸은 덮어씁니다
    if (location.hash !== to) { if (S.push) { S.ys[curHash()] = window.scrollY; history.pushState({lk: 1}, '', to); } else history.replaceState({lk: 1}, '', to); }
    S.push = false;
  }
  function route() {
    if (!S.data) return;
    const raw = location.hash.replace(/^#\/?/, ''), qi = raw.indexOf('?');
    const parts = (qi < 0 ? raw : raw.slice(0, qi)).split('/');
    const page = parts[0], arg = parts.slice(1).join('/');
    if (S.page === 'today') S.fromHome = true; else if (location.hash === '#/' || (page === 'a' && S.page === 'home')) S.fromHome = false;
    if (!page && qi >= 0) { S.f = fFromQs(raw.slice(qi + 1)); if (S.page === 'today' && !S.trav) S.toList = true; } // 홈에서 연 목록은 초점도 목록 제목으로
    else if (page === 'list') S.f = fFromQs(qi < 0 ? '' : raw.slice(qi + 1));
    else if (!page && location.hash === '#/') { S.f = Object.assign({}, EMPTY_F); S.sort = ''; }
    $('#tip').hidden = true;
    if (page === 'b' && arg) return renderBuyer(decodeURIComponent(arg));
    if (page === 'team' && arg) return renderTeam(decodeURIComponent(arg));
    if (page === 'home' || !location.hash || location.hash === '#') return renderToday();
    if (page === 'report') return renderReport();
    if (page === 's' && arg) return renderStage(decodeURIComponent(arg));
    if (page === 'a' && arg) return renderAct(decodeURIComponent(arg));
    if (page === 'followup') return renderFollowup();
    if (page === 'discover') return renderDiscover(arg === 'new' ? 'saved' : arg || 'company');
    if (page === 'export') return renderExport(arg);
    if (page === 'sial') return renderSial();
    if (page === 'list' && arg) return renderPrioList(arg);
    if (page === 'check') return renderCheck(arg || 'audit');
    return renderHome();
  }
  function setPage(p) {
    const prev = S.page;
    S.page = p;
    const d = S.data, k = d.summary.kpi, issues = d.audit.reduce((s, a) => s + a.items.length, 0);
    const nav = [['today', '#/home', '홈', ''], ['report', '#/report', '<span><span class="long">주간 </span>리포트</span>', ''], ['home', '#/', '파이프라인', ''],
      ['followup', '#/followup', '팔로우업', k.fuDue ? `<span class="count bad">${fmt(k.fuDue)}<span class="sr">명 팔로우업 할 일</span></span>` : k.fuWait ? `<span class="count">${fmt(k.fuWait)}<span class="sr">명 회신 대기</span></span>` : ''],
      ['discover', '#/discover', '바이어 발굴', (() => { const n = discoveredRows().length + (d.candidates || []).filter((c) => !/옮김|이미/.test(c.status)).length; return n ? `<span class="count">${fmt(n)}</span>` : ''; })()],
      ['export', '#/export', '수출 업무', ''],
      ['sial', '#/sial', 'SIAL 2026', ''],
      ['check', '#/check', '데이터 점검', issues ? `<span class="count warn">${fmt(issues)}<span class="sr">건 확인 필요</span></span>` : '']];
    const KEYS = {today: 'h', report: 'r', home: 'p', followup: 'f', discover: 'd', export: 'e', sial: 's', check: 'c'};
    const navA = ([key, href, label, badge], i) => `<a href="${href}"${i >= 4 ? ' class="pn-x"' : ''}${KEYS[key] ? ` title="단축키 G 다음 ${KEYS[key].toUpperCase()}"` : ''}${p === key || ((p === 'buyer' || p === 'plist') && key === 'home') ? ' aria-current="page"' : ''}>${label}${badge}</a>`;
    // 앞 4개 + 더보기(나머지 4개, 데이터 점검 건수 표시). 순서와 이름은 그대로이고, 보이는 개수는 index.html 의 .pn-x · .pn-more 가 정합니다
    const rest = nav.slice(4), restOn = rest.some(([key]) => key === p), here = restOn ? rest.find(([key]) => key === p)[2] : '';
    $('#pnav').innerHTML = nav.map(navA).join('') + `<details class="pn-more"><summary${restOn ? ' class="on"' : ''}>더보기${here ? `<span class="pn-h"> · ${here}</span>` : ''}${issues ? `<span class="count warn">${here && p !== 'check' ? '<span class="pn-c" aria-hidden="true">점검&nbsp;</span>' : ''}${fmt(issues)}</span><span class="sr">, 데이터 점검 ${fmt(issues)}건 확인 필요</span>` : ''}${restOn ? '<span class="sr">, 현재 페이지</span>' : ''}</summary><div class="pn-pop">${rest.map((x, i) => navA(x, 0).replace('<a ', '<a data-i="' + i + '" ')).join('')}</div></details>`;
    renderFoot();
    const TITLES = {today: '홈', report: '주간 리포트', home: '파이프라인', plist: '바이어 목록', buyer: '바이어', followup: '팔로우업', discover: '바이어 발굴', export: '수출 업무', sial: 'SIAL 2026', check: '데이터 점검'};
    document.title = (TITLES[p] ? TITLES[p] + ' · ' : '') + '락토코리아 바이어 파이프라인';
    const pn = $('#pnav'), cur = pn.querySelector('[aria-current]');
    if (cur && pn.scrollWidth > pn.clientWidth) pn.scrollLeft = cur.offsetLeft - (pn.clientWidth - cur.offsetWidth) / 2;
    return prev;
  }

  /* ---------- 파이프라인 (첫 화면) ---------- */
  function renderHome() {
    const from = setPage('home');
    const d = S.data, s = d.summary, k = s.kpi;
    const hm = (t) => String(t || '').split(' ')[1] || '—';
    const ready = d.rows.filter((r) => r.canSend), dr = ready.filter((r) => r.draft).length, q = d.gmailOk && d.gmail ? d.gmail.quota : null;
    const meta = [`시트 ${esc(hm(d.fetchedAt))} 기준`, d.gmailOk ? `Gmail ${esc(hm(d.gmail.checkedAt))} 대조` : 'Gmail 미연동', q != null ? `남은 발송 한도 ${fmt(q)}명(참조 포함)` : ''].filter(Boolean).join(' · ');
    const note = [dr ? `<a class="link" href="#/a/draft">안 보낸 초안 ${fmt(dr)}건</a>` : '', k.sheetOnly ? `<a class="link" href="#/a/record">발송 기록 확인 ${fmt(k.sheetOnly)}명</a>` : ''].filter(Boolean).join('');
    $('#main').innerHTML = `<header class="ph" aria-labelledby="ph-h"><div><h1 id="ph-h">파이프라인</h1><p class="ph-meta">${meta}</p>${note ? `<p class="ph-note">${note}</p>` : ''}<div id="ph-fail"></div></div>
        <div class="ph-act"><button class="btn btn-primary" id="ph-job" type="button" data-act="bk" hidden></button><button class="btn" id="ph-ge" type="button" data-act="ge" data-m="all">${icon('star')}적합성 평가<span class="bn"></span></button>${d.gmailOk ? `<button class="btn btn-primary" id="ph-send" data-n="${ready.length}" data-act="compose-bulk"${ready.length ? '' : ' disabled title="지금 보낼 바이어가 없습니다"'}>${icon('send')}콜드메일 보내기<span class="bn">${fmt(ready.length)}</span></button>` : ''}</div></header>
      <section class="blk" aria-labelledby="h-cyc"${d.rows.length ? '' : ' hidden'}><h2 id="h-cyc"><span class="sr">발굴 사이클 · </span>지금 할 수 있는 사람 <span class="sub">칸을 누르면 그 사람들만 나옵니다</span></h2><div id="cyc"></div></section>
      <section class="blk${d.rows.length ? '' : ' no-rows'}" id="list-blk" aria-labelledby="h-list"><div class="blk-h"><h2 id="h-list">바이어별 진행</h2><a class="btn btn-sm" id="l-home" href="#/home" hidden>← 홈</a></div><p class="sub" id="l-hint" hidden></p>
        ${toolbarHtml()}<div class="resbar"><div class="chips" id="fchips" aria-live="polite"></div><div class="rb-r"><span id="bk-slot" class="bk-slot"></span><details class="lgd-d"><summary>${icon('chev')}표시 설명</summary>${legendHtml()}</details><button class="btn btn-sm" data-act="csv">CSV 내보내기</button></div></div><div id="plist"></div><div id="pk-slot"></div></section>`;
    bindToolbar();
    refreshHome();
    const back = (from === 'buyer' && S.back && S.back.hash === curHash()) || (S.trav && S.ys[curHash()] != null);
    restoreY(from, 'home');
    if (!back && ['q', 'view', 'country', 'mail'].some((k) => S.f[k])) { const b = $('#list-blk'); requestAnimationFrame(() => b.scrollIntoView({block: 'start'})); }
  }
  /* ---------- 홈 (#/home) · 발굴 리포트 (#/report) ---------- */
  const ACT_IC = {reply: 'chat', followup: 'repeat', bounce: 'alert', send: 'send', reveal: 'key', linkedin: 'linkedin', record: 'file', recheck: 'mail', verify: 'check', evaluate: 'star', replace: 'users', wait: 'clock', hold: 'pause'};
  // 할 일을 누르면 갈 곳: 팔로우업 화면, 또는 파이프라인 목록을 그 단계로 거른 주소(#/s/<단계>)
  const ACT_STAGE = {send: 'mail', reveal: 'email', record: 'mail', recheck: 'email', linkedin: 'linkedin', verify: 'verify', replace: 'verify', evaluate: 'grade'};
  const ACT_GROUP = [['bad', '바로 처리'], ['warn', '확인 후 진행'], ['new', '여유 있을 때']];
  const DOW = ['일', '월', '화', '수', '목', '금', '토'];
  const actHref = (k) => `#/a/${k}`;
  const md = (key) => { const [, mo, da] = String(key).split('-').map(Number); return mo ? `${mo}월 ${da}일` : ''; };
  // 할 일 줄의 짧은 설명: 규칙 문장 대신 그 일에 필요한 숫자·조건만 (전체 지침은 마우스를 올리면)
  // 회신이 온 때. 시트에만 적힌 회신은 받은 날을 몰라 보낸 날로 셉니다
  const repKey = (r) => (r.gm && r.gm.reply && r.gm.reply.at) || sentKey(r);
  function actMeta(a, m) {
    const fu = m.d.rows.filter((r) => r.c.action === 'followup'), st = (n) => fu.filter((r) => r.canFollow && r.fuStep === n).length, held = {};
    fu.filter((r) => !r.canFollow).forEach((r) => { const w = fuHeld(r) || '확인 필요'; held[w] = (held[w] || 0) + 1; });
    switch (a.k) {
      case 'reply': { // 아래 표와 같은 순서로, 가장 오래 기다린 사람 이름부터
        const l = m.d.rows.filter((r) => r.c.action === 'reply').sort((x, y) => (repKey(x) < repKey(y) ? -1 : 1));
        return l.length ? `${l[0].name}${l.length > 1 ? ` 외 ${fmt(l.length - 1)}명` : ''} · 받은 회신에 답장` : ''; }
      case 'followup': return [1, 2].filter((n) => st(n)).map((n) => `${n}차 ${fmt(st(n))}`).concat(Object.entries(held).map(([w, n]) => `${w} ${fmt(n)}`)).join(' · ');
      case 'bounce': return '메일이 되돌아옴 · 주소 다시 확인';
      case 'send': { const l = m.d.rows.filter((r) => r.c.action === 'send').sort(byPrio), u = l.filter((r) => r.unv).length; return (l.length ? `${l[0].name}${l.length > 1 ? ` 외 ${fmt(l.length - 1)}명` : ''} · ` : '') + (u ? `이메일 확인됨 ${fmt(a.n - u)} · 확인 안 됨 ${fmt(u)}` : '재직·이메일 확인 완료'); }
      case 'reveal': { const n = m.d.rows.filter(BK_OF.rv).length; return `여기서 바로 ${fmt(n)}명(유료)${a.n > n ? ` · Apollo에서 직접 ${fmt(a.n - n)}명` : ''}`; }
      case 'linkedin': return '쓸 수 있는 이메일 없음 · 직접 신청';
      case 'record': return '시트에는 보냄, Gmail에는 없음';
      case 'recheck': return '시트에 보낼 주소가 없음';
      case 'verify': return '지금도 그 회사에 다니는지';
      case 'evaluate': { const n = m.d.rows.filter((r) => r.c.action === 'evaluate' && P.needFit(r)).length; return n === a.n ? '우리 제품과 맞는지 등급 매기기' : `지금 평가할 수 있음 ${fmt(n)} · 담당자부터 찾기 ${fmt(a.n - n)}`; }
      case 'replace': return '같은 회사 새 담당자';
      default: return '';
    }
  }
  // 팔로우업 차례인데 보낼 수 없는 까닭. 홈의 할 일 줄·일정과 상세가 같은 말을 씁니다
  const fuHeld = (r) => (r.c.sales !== 'followup' || r.canFollow || !S.data.gmailOk ? '' : r.dup ? '이미 보냄' : r.sentSrc !== 'gmail' ? 'Gmail 기록 없음' : r.addrDiff ? '주소 다름' : '');
  const hintOf = (a) => noRef(a.hint);
  // 홈·리포트가 같이 쓰는 재료 (숫자는 모두 S.data 에서 — 새로 불러오는 것 없음)
  function homeModel() {
    const d = S.data, s = d.summary, k = s.kpi;
    const [y, mo, da] = String(d.today || '').split('-').map(Number);
    const dow = y ? DOW[new Date(y, mo - 1, da).getDay()] : '';
    const acts = s.actions.filter((a) => a.n && ['bad', 'warn', 'new'].includes(a.tone));
    const n = (t) => acts.filter((a) => a.tone === t).reduce((x, a) => x + a.n, 0);
    const time = String(d.fetchedAt || '').split(' ')[1] || '';
    const dateLine = `${y ? `${mo}월 ${da}일 ${dow}요일` : '오늘'}${time ? ` · 시트${d.gmailOk ? '와 Gmail' : ''} ${esc(time)} 기준` : ''}`;
    // 퍼널: 앞 단계 대비 비율. 병목 = 마지막(회신) 단계를 뺀 곳 중 가장 낮은 전환, 70% 미만일 때만
    // 단계는 발굴 사이클과 같은 순서·번호 (①②③④⑥⑧). 앞 단계의 부분집합으로 세어 단조 감소
    const ab = (r) => r.grade === 'A' || r.grade === 'B';
    const v = d.rows.filter((r) => r.c.pk === 'verified'), g = v.filter(ab), e = g.filter((r) => r.valid), sn = e.filter((r) => r.c.sent);
    const steps = [[0, d.rows.length], [1, v.length], [2, g.length], [3, e.length], [5, sn.length], [7, sn.filter((r) => P.REPLY_SALES.includes(r.c.sales)).length]];
    const fn = steps.map(([si, value], i, arr) => ({si, label: `${CIRC[si]} ${P.STAGES[si].ko}`, value, cv: i && arr[i - 1][1] ? pct(value, arr[i - 1][1]) : null}));
    let neck = -1; fn.forEach((f, i) => { if (f.cv != null && i < fn.length - 1 && (neck < 0 || f.cv < fn[neck].cv)) neck = i; });
    if (neck > 0 && fn[neck].cv >= 70) neck = -1;
    const sendN = (s.actions.find((a) => a.k === 'send') || {n: 0}).n;
    const rest = s.actions.filter((a) => a.n && !a.tone && !['wait', 'hold'].includes(a.k));
    return {d, s, k, acts, rest, todo: n('bad') + n('warn') + n('new'), nBad: n('bad'), nWarn: n('warn'), dateLine, fn, neck, sendN};
  }
  const sendWhy = (m) => (!m.d.gmailOk ? 'Gmail 연결 후 보낼 수 있습니다' : !m.k.canSend ? '지금 보낼 바이어가 없습니다' : '');
  const sendBtn = (m, sub) => `<button class="btn${sub ? '' : ' btn-primary'}" data-act="compose-bulk"${sendWhy(m) ? ' disabled' : ' aria-keyshortcuts="m" title="콜드메일 보내기 (M)"'}>${icon('send')}콜드메일 보내기<span class="bn">${fmt(m.k.canSend)}</span></button>`;
  // 회신이 와 있으면 답장이 먼저: 강조 단추는 회신, 콜드메일은 그 옆의 보통 단추
  const homeBtns = (m) => { const a = m.acts.find((x) => x.k === 'reply'); return a ? `<a class="btn btn-primary" href="${actHref('reply')}">${icon('chat')}회신 ${fmt(a.n)}명 답장하기</a>${sendBtn(m, true)}` : sendBtn(m); };
  // 오늘 메일을 보낸 사람 수(콜드메일과 팔로우업)
  function sentLine(m) {
    const n = m.d.rows.filter((r) => P.sentDates(r).some((x) => x.date === m.d.today)).length;
    return n ? `<p class="ph-sent">${icon('tick')}<b>오늘 ${fmt(n)}명에게 보냄</b><a class="link" href="#/a/sent">보낸 사람 보기</a></p>` : '';
  }
  function queueHtml(m) {
    // 콜드메일 줄은 위쪽 버튼과 이름·숫자가 같으니 같은 메일 창을 엽니다. 보낼 수 없는 사람이 섞여 있으면 명단으로
    const mail = (a) => a.k === 'send' && !sendWhy(m) && a.n === m.k.canSend;
    const row = (a) => `<${mail(a) ? 'button type="button" class="qr" data-act="compose-bulk"' : `a class="qr" href="${actHref(a.k)}"`} data-tip="${esc(hintOf(a))}">${icon(ACT_IC[a.k] || 'clock')}
        <span class="qr-t"><b>${esc(a.ko)}</b><span>${esc(actMeta(a, m))}</span></span>
        <span class="qr-n">${fmt(a.n)}<small>명</small></span>${mail(a) ? '<span class="qr-o">메일 쓰기</span>' : icon('chev')}</${mail(a) ? 'button' : 'a'}>`;
    // 팔로우업은 줄 옆에서 바로 메일 창으로. 보내지 못한 사람은 해결될 때까지 콜드메일 줄 아래에
    const fuN = (n) => m.d.rows.filter((r) => r.canFollow && r.fuStep === n).length;
    const more = (a) => { if (a.k !== 'followup') return ''; const b = [1, 2].filter(fuN).map((n) => `<button class="btn btn-sm" type="button" data-act="fu-bulk" data-step="${n}">${n}차 ${fmt(fuN(n))}명 쓰기</button>`).join(''); return b && `<span class="qr-b">${b}</span>`; };
    const line = (a) => { const b = more(a), f = a.k === 'send' ? failHtml('cold') : a.k === 'followup' ? failHtml('fu') : ''; return `<div class="qr-w">${row(a)}${b}${f}</div>`; };
    const g = ACT_GROUP.map(([tone, title]) => {
      const items = m.acts.filter((a) => a.tone === tone);
      if (!items.length) return '';
      return `<div class="qg t-${tone}"><h3 class="qg-h"><span class="dot" aria-hidden="true"></span>${esc(title)}<span class="cnt">${fmt(items.reduce((x, a) => x + a.n, 0))}</span></h3>
        ${items.map(line).join('')}</div>`;
    }).join('');
    const restN = m.rest.reduce((x, a) => x + a.n, 0);
    const rest = m.rest.length ? `<details class="qg qg-rest"${store.get('lkp-rest') ? ' open' : ''}><summary class="qg-h"><span class="mxd-ic">${icon('chev')}</span>보낼 사람 늘리기 · 재직 확인과 평가<span class="cnt">${fmt(restN)}</span></summary>${m.rest.map(line).join('')}</details>` : '';
    return (g || '<p class="nil">오늘 처리할 일이 없습니다. <a class="link" href="#/discover">바이어 발굴하기</a></p>') + rest;
  }
  // 홈 팔로우업 목록: 상태는 팔로우업 화면과 같은 기준(기간 지남 · 지금 · 예정)
  const FU_ORD = {overdue: 0, open: 1, upcoming: 2, done: 3};
  // 날짜 수는 주말까지 센 날수입니다(P.followup 의 dleft)
  const fuIn = (fu) => (fu.dleft === 1 ? '내일' : `${fmt(fu.dleft)}일 뒤`) + ` ${fu.step}차`;
  // 며칠 지났는지는 지금 차례를 세기 시작한 메일부터: 1차는 콜드메일, 2차는 1차 팔로우업
  const fuSince = (r) => { const fu = r.c.fu; return fu.step === 2 && fu.f1 ? `1차 보낸 뒤 ${fmt(P.bizDays(fu.f1, S.data.today))}영업일` : `발송 후 ${fmt(fu.bizSince)}영업일`; };
  function fuBadge(r, held) { // held: 막힌 까닭을 따로 적지 않는 곳에서는 배지에
    const fu = r.c.fu;
    if (!fu || !fu.win) return '<span class="bdg">2차 후 보류</span>';
    if (held && fuHeld(r)) return `<span class="bdg b-due">${fuHeld(r)} · 확인 후 ${fu.step}차</span>`;
    if (fu.state === 'overdue') return `<span class="bdg b-due">${fu.step}차 · 기간 지남</span>`;
    if (fu.state === 'open') return `<span class="bdg b-now">${fu.step}차 차례</span>`;
    return `<span class="bdg b-wait">회신 대기 · ${fuIn(fu)}</span>`;
  }
  function fuListHtml(m, max) {
    const fus = m.s.followups.slice().sort((a, b) => FU_ORD[a.c.fu.state] - FU_ORD[b.c.fu.state] || (a.c.fu.win.from < b.c.fu.win.from ? -1 : 1)).slice(0, max);
    return fus.length ? fus.map((r) => `<a class="fr" href="${buyerHref(r.id)}" data-act="go">
        <span class="fr-t"><span class="fr-n"><b translate="no">${esc(r.name)}</b>${fuHeld(r) ? `<span class="fr-w" title="${r.addrDiff ? '시트에 적힌 주소와 실제로 보낸 주소가 다릅니다. 상세에서 어느 쪽이 맞는지 확인하세요' : 'Gmail 보낸편지함에서 보낸 기록을 찾지 못했습니다'}">${fuHeld(r)}</span>` : ''}</span><span class="fr-m"><span class="fr-e">${fuSince(r)}</span><span class="fr-c" translate="no">${esc(r.company)}</span></span></span>
        ${fuBadge(r)}</a>`).join('') : '<p class="nil">콜드메일을 보내면 팔로우업 일정이 여기에 나옵니다.</p>';
  }
  function logsHtml(m, max) {
    const logs = m.d.memo.entries.filter((e) => e.date).slice(-max).reverse();
    return logs.length ? `<ol class="lg2">${logs.map((e) => `<li><time datetime="${esc(e.date)}">${esc(md(e.date).replace('월 ', '/').replace('일', ''))}</time>
        <p>${esc(((e.title ? e.title + ' — ' : '') + e.body).replace(/^\d{4}-\d{2}-\d{2}( \d{2}:\d{2})?( \(KST\))?( KST)?\s*/, '').replace(/\s*[(（]?(?:시트 )?지침\s*\d+(?:[-–.]\d+)*[)）]?/g, ''))}</p></li>`).join('')}</ol>` : '<p class="nil">작업 로그가 없습니다.</p>';
  }
  // 지표 줄 (홈·리포트 공용). href 가 있으면 그 목록으로 가는 링크
  function msHtml(cls, label, cells) {
    return `<div class="ms ${cls}" role="list" aria-label="${label}">${cells.map((x) => {
      const tag = x.href ? 'a' : 'div';
      return `<${tag} role="listitem" class="${x.t ? 't-' + x.t : ''}"${x.href ? ` href="${x.href}"` : ''}><span class="ms-l"><span>${esc(x.l)}${x.tag ? `<span class="dt-t">${x.tag}</span>` : ''}</span>${x.href ? icon('chev') : ''}</span>
        <span class="ms-v">${x.v}${x.small ? `<small>${x.small}</small>` : ''}</span>${x.sub ? `<span class="ms-s">${x.sub}</span>` : ''}</${tag}>`;
    }).join('')}</div>`;
  }
  const TIPS = {prio: '1순위는 A등급, 2순위는 B등급입니다. 둘 다 재직과 이메일을 확인한 사람이고, 3순위는 이메일을 아직 확인하지 못한 사람입니다.', valid: '재직과 이메일을 모두 확인한 사람입니다. 개인 메일도 포함합니다.', quota: 'Gmail에서 오늘 더 보낼 수 있는 사람 수입니다. 참조(CC)로 들어가는 주소도 셉니다.'};
  const hq = (k, label) => `<button class="hq" type="button" data-act="tip" data-tip="${TIPS[k]}" aria-label="${label} 뜻">?</button>`;
  const HELPQ = '<button class="hq" type="button" data-act="help" data-k="funnel" aria-label="퍼널 계산 방법" title="계산 방법">?</button>';
  // 제목 옆에 그 칸만 설명하는 도움말 단추를 붙인 머리 (HELP_T 의 key)
  const secT = (id, title, key, right) => `<div class="sh"><div class="sh-q"><h2 id="${id}">${title}</h2><button class="hqt" type="button" data-act="help" data-k="${key}" aria-haspopup="dialog"><i aria-hidden="true">?</i>도움말<span class="sr"> · ${title}</span></button></div>${right || ''}</div>`;
  const secH = (id, title, right) => `<div class="sh"><h2 id="${id}">${title}</h2>${right || ''}</div>`;
  const moreLink = (href, label) => `<a class="lk" href="${href}">${label}${icon('chev')}</a>`;

  /* 홈 지표 카드: 값 + 직전 기간 대비 + 한 줄 근거 */
  // 증감 표시는 앱 어디서나 이 배지 하나로: 늘면 파랑, 줄면 빨강, 그대로면 회색 (색 이름은 index.html 의 --up · --down · --flat)
  const trendTb = (d, txt, title, sr) => { const k = d > 0 ? 'up' : d < 0 ? 'down' : 'flat'; return `<span class="tb ${k}"${title ? ` title="${title}"` : ''}>${icon(k)}${txt}<span class="sr"> ${sr}</span></span>`; };
  function weekTrend(m) {
    const days = sendDays(m, 14), wk = days.slice(7).reduce((a, x) => a + x.n, 0), pw = days.slice(0, 7).reduce((a, x) => a + x.n, 0), diff = wk - pw;
    const badge = trendTb(diff, `${fmt(Math.abs(diff))}건`, '직전 7일 대비', diff ? `직전 7일보다 ${diff > 0 ? '많음' : '적음'}` : '직전 7일과 같음');
    const mx = Math.max(1, wk, pw), bar = (l, v) => `<span><span>${l}</span><i><b style="width:${(100 * v) / mx}%"></b></i></span>`;
    return {wk, pw, badge, today: days[13].c, fu: wk - days.slice(7).reduce((a, x) => a + x.c, 0), viz: `<span class="wk2" aria-hidden="true">${bar('최근 7일', wk)}${bar('직전 7일', pw)}</span>`};
  }
  function scHtml(label, cards) {
    return `<ul class="scs" role="list" aria-label="${label}">${cards.map((x) => `<li class="sc">
        <span class="sc-h"><span>${x.ic ? icon(x.ic) : ''}${x.l}</span>${x.badge || ''}</span>
        <span class="sc-v">${x.v}${x.small ? `<small>${x.small}</small>` : ''}</span>
        ${x.mtr != null ? `<span class="mtr" aria-hidden="true"><i style="width:${Math.min(100, x.mtr)}%"></i></span>` : ''}${x.viz || ''}<span class="sc-f"><span>${String(x.f).split(' · ').map((t) => `<span class="seg">${t}</span>`).join('')}</span>${x.href ? `<a class="sc-a" href="${x.href}">${x.go}${icon('chev')}</a>` : ''}</span></li>`).join('')}</ul>`;
  }
  // 받는 사람 1명을 보낼 때 줄어드는 한도(본인 + 참조). 메일 창에서 템플릿을 한 번 읽으면 알게 됩니다
  const perMail = () => Number(store.get('lkp-per-mail')) || 0;
  // 방금 보낸 메일은 답할 시간이 없었는데도 회신율을 낮추니, 섞여 있으면 적어 둡니다
  const sentToday = (t) => (t.today ? ` · 오늘 보낸 ${fmt(t.today)}건 포함` : '');
  function statCards(m) {
    const k = m.k, q = m.d.gmail && m.d.gmail.quota, t = weekTrend(m), per = perMail();
    return scHtml('핵심 지표', [
      {ic: 'send', l: '최근 7일 발송', v: fmt(t.wk), small: '건', badge: t.badge, f: `콜드메일 ${fmt(t.wk - t.fu)} · 팔로우업 ${fmt(t.fu)}`, href: '#/report', go: '주간 리포트'},
      {ic: 'chat', l: '회신율', v: pct(k.replied, k.sent), small: '%', mtr: pct(k.replied, k.sent), f: `콜드메일 ${fmt(k.sent)}건 중 회신 ${fmt(k.replied)}건${sentToday(t)}`},
      {ic: 'users', l: '유효 바이어', badge: hq('valid', '유효 바이어'), v: fmt(k.valid), small: `/ ${fmt(k.people)}명`, mtr: pct(k.valid, k.people), f: `재직·이메일 확인됨 · 등록의 ${pct(k.valid, k.people)}%`},
      {ic: 'mail', badge: hq('quota', '남은 발송 한도'), l: '남은 발송 한도', v: q != null ? fmt(q) : '—', small: q != null ? '명' : '', f: q == null ? 'Gmail 연결 후 표시' : per ? `참조까지 세면 바이어 ${fmt(Math.floor(q / per))}명` : '참조(CC)도 1명으로 셉니다'}
    ]);
  }
  /* 발송 추이: 일별 막대 + 눈금. 기간은 14·30일 */
  function trendHtml(m, n, split) {
    const days = sendDays(m, n), mx = Math.max(2, ...days.map((x) => x.n)), top = Math.ceil(mx / 2) * 2;
    const total = days.reduce((a, x) => a + x.n, 0), best = days.reduce((a, x) => (x.n > a.n ? x : a), days[0]), bestN = days.filter((x) => x.n === best.n).length;
    const step = n <= 14 ? 3 : 7, lab = (x, i) => ((days.length - 1 - i) % step === 0 ? `${Number(x.key.slice(5, 7))}/${x.d}` : '');
    const w2 = days.slice(-7).reduce((a, x) => a + x.n, 0);
    const sum = split ? `<div class="tc-sum"><span><i class="k-cur" aria-hidden="true"></i>최근 7일 <b>${fmt(w2)}</b>건</span><span><i class="k-prev" aria-hidden="true"></i>직전 7일 <b>${fmt(total - w2)}</b>건</span></div>`
      : `<div class="tc-sum"><span><b>${fmt(total)}</b>건 발송</span><span>하루 최대 <b>${fmt(best.n)}</b>건${best.n && bestN === 1 ? ` · ${md(best.key)}` : ''}</span></div>`;
    return `${sum}
      <div class="sr"><table><caption>최근 ${n}일 일별 발송 수 (합계 ${total}건)</caption><thead><tr><th scope="col">날짜</th><th scope="col">발송</th></tr></thead><tbody>${days.map((x) => `<tr><th scope="row">${md(x.key)}</th><td>${x.n}건</td></tr>`).join('')}</tbody></table></div>
      <div class="tc" style="--n:${days.length}">
        <span class="tc-y" aria-hidden="true"><span>${top}</span><span>${top / 2}</span><span>0</span></span>
        <ol class="tc-b${split ? ' split' : ''}" aria-hidden="true">${days.map((x, i) => `<li class="${x.dow === 0 || x.dow === 6 ? 'we' : ''}${i === days.length - 1 ? ' today' : ''}${split && i < days.length - 7 ? ' prev' : ''}" title="${md(x.key)} · ${x.n}건"><i style="--h:${(100 * x.n) / top}%">${x.n ? `<b>${x.n}</b>` : ''}</i><span>${lab(x, i)}</span></li>`).join('')}</ol>
      </div>`;
  }
  /* 바이어 표 (shadcn data table 형식): 탭으로 거르고, 등급·발송일로 정렬 */
  const TODO_L = '급한 일, 오래 기다린 순';
  // 할 일에서 연 목록과 홈 표가 같이 쓰는 순서
  const fuLate = (r) => (r.c.action === 'followup' && r.c.fu && r.c.fu.state === 'overdue' ? 1 : 0);
  const byTodo = (a, b) => AI[a.c.action] - AI[b.c.action] || fuLate(b) - fuLate(a) || (repKey(a) < repKey(b) ? -1 : repKey(a) > repKey(b) ? 1 : 0) || rank(a, b);
  const byReply = (a, b) => (repKey(a) < repKey(b) ? 1 : repKey(a) > repKey(b) ? -1 : rank(a, b));
  const isTodo = (r) => { const a = P.ACTION_BY[r.c.action]; return !!(a && a.tone); };
  // [열쇠, 이름, 거르기, 모두 보기 주소, 처음 순서]. 보낼 사람은 바로 위 할 일에 있으니, 처음에는 거기 없는 보낸 사람부터 보여 줍니다
  const HT_TABS = [
    ['sent', '발송 완료', (m) => m.d.rows.filter((r) => r.c.sent), '#/a/sent', '최근 발송순'],
    ['reply', '회신', (m) => m.d.rows.filter((r) => P.REPLY_SALES.includes(r.c.sales)), '#/?view=reply', '최근 회신순'],
    ['send', '발송 대기', (m) => m.d.rows.filter((r) => r.c.action === 'send'), '#/a/send', '순위·점수 순'],
    ['todo', '할 일 전체', (m) => m.d.rows.filter(isTodo), '#/a/todo', TODO_L]
  ];
  function htRows(m) {
    const st = S.ht, tab = HT_TABS.find((t) => t[0] === st.tab) || HT_TABS[0];
    const list = tab[2](m), dir = st.dir === 'asc' ? 1 : -1;
    const by = {
      score: (a, b) => dir * ((a.score == null ? -1 : a.score) - (b.score == null ? -1 : b.score)),
      sent: (a, b) => dir * (sentKey(a) < sentKey(b) ? -1 : sentKey(a) > sentKey(b) ? 1 : 0),
      auto: {send: byPrio, reply: byReply, todo: byTodo, sent: SORT_FN.sent}[st.tab]
    };
    return list.sort((a, b) => by[st.sort](a, b) || rank(a, b));
  }
  function htHtml(m) {
    if (!S.ht) S.ht = {tab: m.k.sent ? 'sent' : m.sendN ? 'send' : 'todo', sort: 'auto', dir: 'desc'};
    const st = S.ht, tab = HT_TABS.find((t) => t[0] === st.tab), counts = HT_TABS.map((t) => t[2](m).length);
    const rows = htRows(m), shown = rows.slice(0, homeNarrow.matches ? 5 : 8), up = st.dir === 'asc';
    st.ids = rows.map((r) => r.id);
    const ord = st.sort === 'score' ? `점수 ${up ? '낮은' : '높은'} 순` : st.sort === 'sent' ? (up ? '오래전 발송순' : '최근 발송순') : tab[4];
    const th = (key, label, cls) => {
      const on = st.sort === key, aria = on ? (st.dir === 'asc' ? 'ascending' : 'descending') : 'none';
      return `<th scope="col" class="${cls || ''}" aria-sort="${aria}"><button type="button" class="th-s${on ? ' on' : ''}" data-ht-sort="${key}">${label}${icon(!on ? 'sort' : st.dir === 'asc' ? 'up' : 'down')}</button></th>`;
    };
    // 빨강은 반송·기간 지난 팔로우업만. 회신·팔로우업 차례는 강조색, 승인 대기는 노랑
    const nxTone = (r, a) => (a.k === 'bounce' || (a.k === 'followup' && r.c.fu && r.c.fu.state === 'overdue') ? 'bad' : a.tone === 'bad' ? 'new' : a.tone === 'warn' ? 'warn' : 'none');
    // 눌러지는 단추로 보이지 않게 점과 글자로. 팔로우업은 위 ‘팔로우업 일정’과 같은 말
    const next = (r) => { const a = P.ACTION_BY[r.c.action], fu = r.c.fu && r.c.fu.win ? r.c.fu : null, t = a && a.k === 'followup' && fu ? (fuHeld(r) ? `${fuHeld(r)} · 확인 후 ${fu.step}차` : fu.state === 'overdue' ? `${fu.step}차 · 기간 지남` : `${fu.step}차 차례`) : a && a.k === 'wait' && fu && fu.dleft != null ? `회신 대기 · ${fuIn(fu)}` : a ? a.ko : '—'; return `<span class="nx t-${a ? nxTone(r, a) : 'none'}"><i aria-hidden="true"></i>${esc(t)}</span>`; };
    const got = (r) => { const x = r.gm && r.gm.reply && r.gm.reply.at; return x ? `<time datetime="${esc(x.slice(0, 10))}">${esc(md(x.slice(0, 10)))}</time>` : '<span class="muted">날짜 모름(시트 기록)</span>'; };
    const mailSt = (r) => (r.unv ? '<span class="nx t-bad"><i aria-hidden="true"></i>확인 안 됨</span>' : `<span class="nx t-ok"><i aria-hidden="true"></i>확인됨</span>${r.gotAt ? `<small>${esc(md(r.gotAt))} 확보</small>` : ''}`);
    // [머리 칸, 내용]. 앞의 네 칸(바이어·나라·등급·품목)은 모든 탭이 같습니다
    const plain = (cls, l) => `<th scope="col" class="${cls}">${l}</th>`;
    const COLS = {
      send: [[plain('c-se', `순위${hq('prio', '순위')}`), (r) => `<td class="c-se">${tierChip(r.prio)}</td>`], [plain('c-nx', '이메일'), (r) => `<td class="c-nx">${mailSt(r)}</td>`]],
      todo: [[th('sent', '마지막 발송', 'c-se'), (r) => `<td class="c-se">${sent(r)}</td>`], [plain('c-nx', '할 일'), (r) => `<td class="c-nx">${next(r)}</td>`]],
      reply: [[plain('c-se', '현재 상태'), (r) => `<td class="c-se">${esc(P.SALES_BY[r.c.sales] ? P.SALES_BY[r.c.sales].ko || P.SALES_BY[r.c.sales].en : '')}</td>`], [plain('c-nx', '회신 받은 날'), (r) => `<td class="c-nx">${got(r)}</td>`]],
      sent: [[th('sent', '마지막 발송', 'c-se'), (r) => `<td class="c-se">${sent(r)}</td>`], [plain('c-nx', '다음 할 일'), (r) => `<td class="c-nx">${next(r)}</td>`]]
    }[st.tab];
    const sent = (r) => (r.c.sent ? `<time datetime="${esc(r.c.sent.date)}">${esc(md(r.c.sent.date))}</time>${r.c.sent.date === m.d.today ? '<small>오늘 보냄</small>' : r.c.fu ? `<small>발송 후 ${fmt(r.c.fu.bizSince)}영업일</small>` : ''}` : '<span class="muted">—</span>');
    // 좁은 화면에서는 가운데 열이 숨으니, 줄 순서의 근거를 이름 아래에
    const small = (r) => { const t = st.tab === 'send' ? P.PRIORITY_BY[r.prio].ko : r.c.sent && st.tab !== 'reply' ? `${md(r.c.sent.date)} 보냄` : ''; return t && `<span class="c-m">${esc(t)}</span>`; };
    const body = shown.length ? shown.map((r) => `<tr data-href="${buyerHref(r.id)}">
        <th scope="row" class="c-who"><a href="${buyerHref(r.id)}" data-act="go"><b translate="no">${esc(r.name || '담당자 찾기 전')}</b><span translate="no">${esc(r.company)}</span>${small(r)}</a></th>
        <td class="c-ct">${esc(coKo(isoOf(r)) || r.country || '—')}</td>
        <td class="c-gr">${gradeBadge(r.grade)}<span class="mono">${r.score != null ? r.score + '점' : ''}</span></td>
        <td class="c-pr"><span class="tagrow">${prodTags(r)}</span></td>
        ${COLS.map((c) => c[1](r)).join('')}</tr>`).join('')
      : `<tr><td colspan="6" class="ht-nil">${{todo: '오늘 처리할 바이어가 없습니다.', send: '지금 콜드메일을 보낼 바이어가 없습니다.', reply: '아직 회신한 바이어가 없습니다.', sent: '아직 보낸 콜드메일이 없습니다.'}[st.tab]}</td></tr>`;
    const more = $('#ht-more');
    if (more) { more.hidden = !rows.length; more.href = tab[3]; more.firstChild.textContent = `${fmt(rows.length)}명 모두 보기`; }
    return `<div class="ht-bar"><div class="tabs" role="tablist" aria-label="바이어 표 보기">${HT_TABS.map((t, i) => `<button type="button" role="tab" id="ht-t-${t[0]}" aria-selected="${st.tab === t[0]}" aria-controls="ht-p" tabindex="${st.tab === t[0] ? 0 : -1}" data-ht-tab="${t[0]}">${t[1]}<span class="tn">${fmt(counts[i])}</span></button>`).join('')}</div>${rows.length ? `<span class="ht-o">${ord}</span>` : ''}</div>
      <div class="ht-w" id="ht-p" role="tabpanel" aria-labelledby="ht-t-${st.tab}"><table class="ht"><caption class="sr">${tab[1]} ${fmt(rows.length)}명 중 ${fmt(shown.length)}명, ${ord}</caption><thead><tr><th scope="col" class="c-who">바이어</th><th scope="col" class="c-ct">나라</th>${th('score', '등급', 'c-gr')}<th scope="col" class="c-pr">추천 품목</th>${COLS.map((c) => c[0]).join('')}</tr></thead>
        <tbody>${body}</tbody></table></div>
      ${rows.length > shown.length ? `<p class="ht-f">${fmt(rows.length)}명 중 ${fmt(shown.length)}명</p>` : ''}`;
  }
  function bindHome(m) {
    const root = $('#ht'), tc = $('#tc');
    const redraw = () => { root.style.minHeight = root.offsetHeight + 'px'; root.innerHTML = htHtml(m); }; // 줄이 적은 탭으로 바꿔도 누른 자리가 움직이지 않게
    root.addEventListener('click', (e) => {
      const tb = e.target.closest('[data-ht-tab]'), sb = e.target.closest('[data-ht-sort]');
      if (tb) { S.ht = {tab: tb.dataset.htTab, sort: 'auto', dir: 'desc'}; redraw(); $(`#ht-t-${S.ht.tab}`).focus(); return; }
      if (sb) { const k = sb.dataset.htSort, on = S.ht.sort === k; if (on && S.ht.dir === 'asc') Object.assign(S.ht, {sort: 'auto', dir: 'desc'}); else Object.assign(S.ht, {sort: k, dir: on ? 'asc' : 'desc'}); redraw(); // 세 번째에는 처음 순서로
        $(`[data-ht-sort="${k}"]`).focus(); return; }
      const tr = e.target.closest('tr[data-href]');
      if (tr && !e.target.closest('a')) { goFrom(tr); location.hash = tr.dataset.href; }
    });
    root.addEventListener('keydown', (e) => {
      const tb = e.target.closest('[data-ht-tab]');
      if (!tb || !['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(e.key)) return;
      const ids = HT_TABS.map((t) => t[0]), i = ids.indexOf(tb.dataset.htTab);
      const j = e.key === 'Home' ? 0 : e.key === 'End' ? ids.length - 1 : (i + (e.key === 'ArrowRight' ? 1 : -1) + ids.length) % ids.length;
      e.preventDefault(); S.ht = {tab: ids[j], sort: 'auto', dir: 'desc'}; redraw(); $(`#ht-t-${ids[j]}`).focus();
    });
    $$('[data-tc]').forEach((b) => b.addEventListener('click', () => {
      store.set('lkp-tc', b.dataset.tc);
      $$('[data-tc]').forEach((x) => x.setAttribute('aria-pressed', x === b));
      tc.innerHTML = trendHtml(m, Number(b.dataset.tc));
    }));
  }

  // 휴대폰에서는 바이어 표를 추이·지표보다 먼저. 보이는 순서와 초점 순서가 같도록 그리는 순서를 바꿉니다
  const homeNarrow = matchMedia('(max-width:640px)');
  homeNarrow.addEventListener('change', () => { if (S.page === 'today' && S.data && S.data.rows.length) keepFocus($('#main'), renderToday, 'h1'); });
  function homeA(m) {
    const tcN = store.get('lkp-tc') === '30' ? 30 : 14, why = sendWhy(m), nar = homeNarrow.matches;
    const chart = `<section aria-labelledby="h-t">${secH('h-t', '발송 추이', `<div class="seg2" role="group" aria-label="기간">${[14, 30].map((n) => `<button type="button" data-tc="${n}" aria-pressed="${tcN === n}">${n}일</button>`).join('')}</div>`)}<div class="pnl pad" id="tc">${trendHtml(m, tcN)}</div></section>`;
    const table = `<section aria-labelledby="h-ht">${secH('h-ht', '바이어', `<a class="lk" id="ht-more" href="#/">모두 보기${icon('chev')}</a>`)}<div class="pnl" id="ht"></div></section>`;
    return `<header class="ph" aria-labelledby="ph-h">
        <div><h1 id="ph-h">오늘 할 일 <span class="ph-n">${fmt(m.nBad || m.todo)}<small>명</small></span></h1><p class="ph-meta">${m.nBad ? `바로 처리할 사람 · 전체 할 일 ${fmt(m.todo)}명 · ` : ''}${m.dateLine}</p>${sentLine(m)}</div>
        <div class="ph-act">${why ? `<span class="ph-why">${why}</span>` : ''}${homeBtns(m)}</div>
      </header>
      <div class="hg">
        <section aria-labelledby="h-q">${secH('h-q', '유형별 할 일', '<p class="kh" aria-hidden="true"><span><kbd>J</kbd><kbd>K</kbd>줄 이동</span><span><kbd>M</kbd>콜드메일</span><span><kbd>?</kbd>도움말</span></p>')}<div class="pnl">${queueHtml(m)}</div></section>
        <div class="hg-side">
          <section aria-labelledby="h-f">${secH('h-f', `팔로우업 일정 <span class="sub">지금 ${fmt(m.k.fuDue)} · 예정 ${fmt(m.s.followups.length - m.k.fuDue)}</span>`, moreLink('#/followup', `${fmt(m.s.followups.length)}명 모두 보기`))}<div class="pnl">${fuListHtml(m, 4)}</div></section>
          ${nar ? '' : chart}
        </div>
      </div>
      ${nar ? table + chart + statCards(m) : statCards(m) + table}
      ${why ? '' : `<div class="mcta">${homeBtns(m)}</div>`}`;
  }
  // 바이어가 한 명도 없을 때: 0으로 채운 카드 대신 첫 순서
  function startHtml(m) {
    return `<header class="ph" aria-labelledby="ph-h"><div><h1 id="ph-h">오늘 할 일 <span class="ph-n">0<small>명</small></span></h1><p class="ph-meta">${m.dateLine}</p></div></header>
      <section class="pnl st0" aria-labelledby="h-st"><h2 id="h-st">바이어를 저장하면 할 일이 여기에 나옵니다</h2>
        <ol><li><b>바이어 발굴</b><span>나라와 업종으로 해외 회사를 찾아 저장합니다${m.d.api && m.d.api.hunterKey ? '' : '. 회사를 찾아 주는 서비스(Hunter)에 처음 한 번 무료 가입이 필요합니다(약 2분)'}</span></li><li><b>재직 확인</b><span>담당자가 지금 그 회사에 다니는지 LinkedIn에서 봅니다</span></li><li><b>적합성 평가와 이메일 주소 확보</b><span>A·B등급이고 이메일이 있는 사람에게만 보낼 수 있습니다</span></li><li><b>콜드메일 보내기</b><span>확인된 바이어에게 소개 메일을 보냅니다</span></li></ol>
        <a class="btn btn-primary" href="#/discover">바이어 발굴 시작${icon('chev')}</a></section>`;
  }

  // 최근 14일 발송 수 (시트·Gmail 발송일 기준, 팔로우업 포함). c 는 그중 콜드메일
  function sendDays(m, days) {
    const t = new Date(m.d.today + 'T00:00:00'), cnt = {};
    const cold = {};
    m.d.rows.forEach((r) => P.sentDates(r).forEach((x) => { cnt[x.date] = (cnt[x.date] || 0) + 1; if (!x.step) cold[x.date] = (cold[x.date] || 0) + 1; }));
    const out = [];
    for (let i = days - 1; i >= 0; i--) {
      const dt = new Date(t); dt.setDate(t.getDate() - i);
      const key = `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}-${String(dt.getDate()).padStart(2, '0')}`;
      out.push({key, n: cnt[key] || 0, c: cold[key] || 0, d: dt.getDate(), dow: dt.getDay()});
    }
    return out;
  }
  function funnelHtml(m) {
    const top = Math.max(1, m.fn[0] ? m.fn[0].value : 1), st = m.s.stages;
    const QUAL = {2: ['A·B', `평가 ${fmt(st[2].done)}명 중 A·B 등급만 셉니다`], 3: ['유효', 'A·B 중 유효 이메일을 확보한 바이어']};
    if (st[5] && m.fn[4] && st[5].done !== m.fn[4].value) QUAL[5] = m.k.bounced ? ['반송 포함', `반송 ${fmt(m.k.bounced)}건을 포함한 발송 수`] : ['기록 기준', '시트·Gmail 발송 기록 기준'];
    const rows = m.fn.map((f, i) => `<tr class="${i === m.neck ? 'neck' : ''}"><th scope="row"${QUAL[f.si] ? ` title="${esc(QUAL[f.si][1])}"` : ''}>${esc(P.STAGES[f.si].ko)}${QUAL[f.si] ? `<small>${QUAL[f.si][0]}<span class="sr"> — ${esc(QUAL[f.si][1])}</span></small>` : ''}</th>
        <td class="bar-c"><span class="fn-bar" aria-hidden="true"><i style="width:${Math.max(1, (100 * f.value) / top)}%"></i></span></td>
        <td class="num"><b>${fmt(f.value)}</b></td><td class="num fn-cv">${f.cv != null ? `${f.cv}%` : '—'}</td></tr>`).join('');
    const nk = m.fn[m.neck];
    const NEXT = {1: 'verify', 2: 'evaluate', 3: 'reveal', 5: 'send', 7: 'followup'};
    const nx = nk && m.s.actions.find((a) => a.k === NEXT[nk.si] && a.n);
    const note = nk ? `<p class="fh-note"><span><b>병목</b> ${esc(P.STAGES[m.fn[m.neck - 1].si].ko)} → ${esc(P.STAGES[nk.si].ko)} · 전환 ${nk.cv}%</span>${nx ? `<a class="link" href="${actHref(nx.k)}">${esc(nx.ko)} ${fmt(nx.n)}명${icon('chev')}</a>` : ''}</p>` : '';
    return `<table class="dtb"><caption class="sr">발굴 퍼널 — 단계별 바이어 수와 앞 단계 대비 전환율</caption><thead><tr><th scope="col">단계</th><th scope="col" class="bar-c"><span class="sr">비율</span></th><th scope="col" class="num">바이어</th><th scope="col" class="num">전환</th></tr></thead><tbody>${rows}</tbody></table>${note}`;
  }
  function marketsHtml(m, max) {
    const cs = m.s.countries.slice(0, max), cmax = Math.max(1, ...cs.map((c) => c.n));
    if (!cs.length) return '<p class="nil">나라 정보가 있는 바이어가 없습니다.</p>';
    return `<table class="dtb"><caption class="sr">시장별 바이어 — 나라별 전체, A·B 등급, 발송 수</caption><thead><tr><th scope="col">나라</th><th scope="col" class="bar-c"><span class="sr">비율</span></th><th scope="col" class="num">전체</th><th scope="col" class="num">A·B</th><th scope="col" class="num">발송</th></tr></thead><tbody>${cs.map((c) => `<tr><th scope="row" title="${esc(c.country)}">${esc(c.country)}</th>
        <td class="bar-c"><span class="mk-bar" aria-hidden="true"><i class="b-n" style="width:${(100 * c.n) / cmax}%"></i><i class="b-ab" style="width:${(100 * c.ab) / cmax}%"></i><i class="b-s" style="width:${(100 * c.sent) / cmax}%"></i></span></td>
        <td class="num"><b>${fmt(c.n)}</b></td><td class="num">${fmt(c.ab)}</td><td class="num">${fmt(c.sent)}</td></tr>`).join('')}</tbody></table>`;
  }
  function productsHtml(m) {
    if (!m.s.products.length) return '<p class="nil">추천 품목이 없습니다.</p>';
    return `<table class="pt"><thead><tr><th scope="col">품목</th><th scope="col">추천</th><th scope="col">A·B</th><th scope="col">발송</th><th scope="col">발송률</th></tr></thead><tbody>
      ${m.s.products.map((p) => `<tr><td><span class="pt-n"><b>${esc(p.ko)}</b>${p.k === 'kimchi' ? '<span class="tag" title="현재 C/L 제품"><span class="long">현재 </span>C/L</span>' : ''}</span><small translate="no" title="${esc(p.en || '')}">${esc(p.en || '')}</small></td>
        <td>${fmt(p.n)}</td><td>${fmt(p.ab)}</td><td>${fmt(p.sent)}</td>
        <td><span class="rate"><span class="rate-bar" aria-hidden="true"><i style="width:${pct(p.sent, p.n)}%"></i></span>${pct(p.sent, p.n)}%</span></td></tr>`).join('')}</tbody></table>`;
  }

  // 발굴 리포트: 회의·보고용 한 장 (최근 7일 vs 직전 7일)
  function discReportHtml(m) {
    const k = m.k, days = sendDays(m, 14), dmax = Math.max(1, ...days.map((x) => x.n));
    const wk = days.slice(7).reduce((a, x) => a + x.n, 0), pw = days.slice(0, 7).reduce((a, x) => a + x.n, 0), diff = wk - pw;
    const range = `${md(days[7].key)} – ${md(days[13].key)}`;
    const delta = diff ? `<span class="dl ${diff > 0 ? 'up' : 'down'}">${diff > 0 ? '+' : '−'}${fmt(Math.abs(diff))}<span class="sr"> 직전 7일보다 ${diff > 0 ? '증가' : '감소'}</span></span>` : '<span class="dl">±0</span>';
    return `<header class="ph" aria-labelledby="ph-h">
        <div><h1 id="ph-h">주간 리포트</h1><p class="ph-meta">${range} · 시트 ${esc(String(m.d.fetchedAt || '').split(' ')[1] || '—')} 기준</p>
          <p class="ph-sum">최근 7일 ${fmt(wk)}건 발송(팔로우업 ${fmt(weekTrend(m).fu)}건 포함, 직전 7일 ${fmt(pw)}건) · 회신 ${fmt(k.replied)}/${fmt(k.sent)}${m.fn[m.neck] ? ` · 병목 ${esc(m.fn[m.neck - 1].label.slice(2))} → ${esc(m.fn[m.neck].label.slice(2))}` : ''}</p></div>
        <div class="ph-act"><button class="btn" type="button" data-act="print">${icon('printer')}인쇄·PDF</button></div>
      </header>
      ${scHtml('주간 지표', [
        {ic: 'send', l: '최근 7일 발송', v: fmt(wk), small: '건', badge: weekTrend(m).badge, viz: weekTrend(m).viz, f: `직전 7일 ${fmt(pw)}건`},
        {ic: 'chat', l: '회신율', v: pct(k.replied, k.sent), small: '%', mtr: pct(k.replied, k.sent), f: `콜드메일 ${fmt(k.sent)}건 중 ${fmt(k.replied)}건${sentToday(weekTrend(m))}`, href: k.replied ? '#/?view=reply' : '', go: `회신 ${fmt(k.replied)}명`},
        {ic: 'users', l: '유효 바이어', v: fmt(k.valid), small: `/ ${fmt(k.people)}명`, mtr: pct(k.valid, k.people), f: `등록 바이어의 ${pct(k.valid, k.people)}%`},
        {ic: 'clock', l: '콜드메일 보낼 사람', v: fmt(m.sendN), small: '명', f: '승인 후 발송', href: m.sendN ? '#/a/send' : '', go: '목록'}])}
      <div class="rg">
        <section class="pnl pad" aria-labelledby="r-d">${secH('r-d', '일별 발송')}${trendHtml(m, 14, true)}</section>
        <section class="pnl pad" aria-labelledby="r-f">${secH('r-f', `발굴 퍼널<span class="dt-t">누적</span>${HELPQ}`)}${funnelHtml(m)}</section>
        <section class="pnl pad" aria-labelledby="r-m">${secH('r-m', '시장별 바이어<span class="dt-t">누적</span>', '<p class="lgd" aria-hidden="true"><span><i class="b-n"></i>전체</span><span><i class="b-ab"></i>A·B</span><span><i class="b-s"></i>발송</span></p>')}${marketsHtml(m, 7)}</section>
        <section class="pnl pad" aria-labelledby="r-p">${secH('r-p', '품목별 추천<span class="dt-t">누적</span>')}${productsHtml(m)}</section>
        <section class="pnl full" aria-labelledby="r-l"><div class="pad-h">${secH('r-l', '최근 작업')}</div>${logsHtml(m, 5)}</section>
      </div>`;
  }

  function renderToday() {
    const from = setPage('today');
    const m = homeModel();
    if (!m.d.rows.length) { $('#main').innerHTML = startHtml(m); restoreY(from, 'today'); return; }
    $('#main').innerHTML = homeA(m);
    $('#ht').innerHTML = htHtml(m);
    bindHome(m);
    const qd = $('.qg-rest');
    if (qd) qd.addEventListener('toggle', () => store.set('lkp-rest', qd.open ? '1' : ''));
    restoreY(from, 'today');
  }
  function renderReport() {
    const from = setPage('report');
    $('#main').innerHTML = discReportHtml(homeModel());
    restoreY(from, 'report');
  }
  // #/s/<단계>: 파이프라인 목록을 그 단계로 거른 채 목록 위치로 (새 탭·새로고침·뒤로 가기에도 유지)
  function renderStage(stage) {
    S.f = Object.assign({}, EMPTY_F, {stage});
    openList();
  }
  // 여러 할 일을 묶은 이름: 홈 표의 ‘모두 보기’가 표와 같은 사람만 보여 주게
  const ACT_X = {todo: ['오늘 할 일', isTodo], sent: ['콜드메일 보낸 사람', (r) => !!r.c.sent], draft: ['써 둔 초안이 있는 사람', (r) => r.canSend && !!r.draft]};
  // #/a/<할 일>: 홈 할 일 줄과 같은 사람들만 (할 일 숫자 = 목록 숫자)
  function renderAct(k) {
    if (!P.ACTION_BY[k] && !ACT_X[k]) { location.hash = '#/'; return; }
    S.f = Object.assign({}, EMPTY_F, {act: k});
    openList();
  }
  const listTop = () => (S.page === 'home' && (S.f.can || S.f.act || S.f.stage) ? {el: $('.ph'), block: 'nearest'} : {el: $('#list-blk'), block: 'start'}); // 할 일로 거르면 시작 단추가 있는 머리까지 보이게
  function openList() {
    S.toList = true;
    renderHome();
    const t = listTop();
    if (t.el) requestAnimationFrame(() => t.el.scrollIntoView({block: t.block}));
  }
  // 바이어 상세나 다른 화면에서 뒤로 돌아오면 보던 자리로, 새로 들어온 화면은 맨 위로
  const curHash = () => (location.hash && location.hash !== '#' ? location.hash : '#/home'); // 주소에 # 이 없으면 홈
  function restoreY(from, page) {
    const y = from === 'buyer' && S.back && S.back.hash === curHash() ? S.back.y : S.trav ? S.ys[curHash()] : null;
    if (y != null) requestAnimationFrame(() => window.scrollTo(0, y));
    else if (from !== page) window.scrollTo(0, 0);
  }
  // 바이어 상세로 갈 때: 돌아올 자리와, 이전·다음이 따라갈 목록 순서를 남깁니다
  function goFrom(el) {
    if (S.page === 'buyer') return;
    S.back = {hash: curHash(), y: window.scrollY};
    if (S.page === 'home' || S.page === 'plist') return;
    if (S.page !== 'today') { S.lastIds = [...new Set($$('#main a[data-act="go"][href^="#/b/"]').map((x) => decodeURIComponent(x.getAttribute('href').slice(4))))]; return; }
    S.lastIds = el.closest('#ht') ? S.ht.ids.slice() : $$('.fr').map((x) => decodeURIComponent(x.getAttribute('href').slice(4)));
  }

  /* ---------- 순위별 바이어 목록 (#/list/<순위>) ---------- */
  function renderPrioList(k) {
    const p = P.PRIORITY_BY[k];
    if (!p) { location.hash = '#/'; return; }
    const prevList = S.plist;
    S.plist = k;
    const from = setPage('plist'), n = {};
    S.data.rows.forEach((r) => { n[r.prio] = (n[r.prio] || 0) + 1; });
    const tabs = P.PRIORITY.filter((x) => n[x.k]).map((x) => `<a href="#/list/${x.k}" data-p="${x.k}"${x.k === k ? ' aria-current="page"' : ''}>${esc(x.ko)} <span class="count">${fmt(n[x.k])}</span></a>`).join('');
    $('#main').innerHTML = `<nav class="crumb" aria-label="이동"><a class="btn btn-sm" id="pl-back" href="#/">← 파이프라인</a><span class="spacer"></span><div class="segsm" role="group" aria-label="순위">${tabs}</div></nav>
      <section class="page-head"><div><h1 class="ph-tier">${tierChip(k)}${esc(p.title)}</h1><p class="lede">${esc(p.desc)}</p></div>${S.data.gmailOk ? '<div class="ph-act"><button class="btn btn-primary" id="ph-send" type="button" data-n="0"></button></div>' : ''}</section>
      <section class="blk" id="list-blk" aria-labelledby="h-list"><div class="blk-h"><h2 id="h-list">${hIcon('list')}바이어 목록</h2><p>행을 누르면 바이어 상세 페이지로 갑니다</p></div>
        ${toolbarHtml()}<div class="resbar"><div class="chips" id="fchips" aria-live="polite"></div><div class="rb-r"><span id="bk-slot" class="bk-slot"></span><details class="lgd-d"><summary>${icon('chev')}표시 설명</summary>${legendHtml()}</details><button class="btn btn-sm" data-act="csv">CSV 내보내기</button></div></div><div id="plist"></div><div id="pk-slot"></div></section>`;
    bindToolbar();
    syncToolbar();
    renderList();
    if (from === 'plist' && prevList !== k) window.scrollTo(0, 0); else restoreY(from, 'plist');
  }
  // 첫 화면 핵심 지표 타일 (아이콘은 선 굵기 1.75 의 24px 격자)
  const ICON = {
    users: '<path d="M16 19v-1a4 4 0 0 0-4-4H7a4 4 0 0 0-4 4v1"/><circle cx="9.5" cy="7.5" r="3.5"/><path d="M21 19v-1a4 4 0 0 0-3-3.87M15.5 4.13a3.5 3.5 0 0 1 0 6.74"/>',
    check: '<path d="M12 3 5 6v5c0 4.4 3 8.3 7 9.5 4-1.2 7-5.1 7-9.5V6l-7-3Z"/><path d="m9 12 2 2 4-4"/>',
    send: '<path d="M21 3 10 14"/><path d="m21 3-7 18-4-7-7-4 18-7Z"/>',
    reply: '<path d="M9 14 4 9l5-5"/><path d="M4 9h10.5A5.5 5.5 0 0 1 20 14.5v0A5.5 5.5 0 0 1 14.5 20H11"/>',
    clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
    building: '<path d="M4 21V5a2 2 0 0 1 2-2h8a2 2 0 0 1 2 2v16"/><path d="M16 9h2a2 2 0 0 1 2 2v10"/><path d="M3 21h18"/><path d="M8 7h4M8 11h4M8 15h4"/>',
    arrow: '<path d="M12 19V5"/><path d="m5 12 7-7 7 7"/>',
    search: '<circle cx="11" cy="11" r="6.5"/><path d="m20 20-4.2-4.2"/>',
    cycle: '<path d="M20 12a8 8 0 0 1-13.7 5.6L4 15.3"/><path d="M4 20v-4.7h4.7"/><path d="M4 12a8 8 0 0 1 13.7-5.6L20 8.7"/><path d="M20 4v4.7h-4.7"/>',
    grid: '<rect x="4" y="4" width="16" height="16" rx="2"/><path d="M4 10h16M10 4v16"/>',
    list: '<path d="M9 6h11M9 12h11M9 18h11"/><circle cx="4.5" cy="6" r=".75"/><circle cx="4.5" cy="12" r=".75"/><circle cx="4.5" cy="18" r=".75"/>',
    userPlus: '<path d="M15 19v-1a4 4 0 0 0-4-4H7a4 4 0 0 0-4 4v1"/><circle cx="9" cy="7.5" r="3.5"/><path d="M19 8v6M16 11h6"/>',
    star: '<path d="m12 3.5 2.6 5.3 5.9.9-4.25 4.1 1 5.8L12 16.9l-5.25 2.7 1-5.8L3.5 9.7l5.9-.9L12 3.5Z"/>',
    mail: '<rect x="3" y="5" width="18" height="14" rx="2"/><path d="m3.5 6.5 8.5 6 8.5-6"/>',
    link: '<path d="M10 14a4.5 4.5 0 0 0 6.4 0l3-3a4.5 4.5 0 0 0-6.4-6.4l-1 1"/><path d="M14 10a4.5 4.5 0 0 0-6.4 0l-3 3a4.5 4.5 0 0 0 6.4 6.4l1-1"/>',
    repeat: '<path d="m17 3 3 3-3 3"/><path d="M4 11V10a4 4 0 0 1 4-4h12"/><path d="m7 21-3-3 3-3"/><path d="M20 13v1a4 4 0 0 1-4 4H4"/>',
    chat: '<path d="M20 15a2 2 0 0 1-2 2H8l-4 4V6a2 2 0 0 1 2-2h12a2 2 0 0 1 2 2v9Z"/><path d="M8 9h8M8 13h5"/>',
    pause: '<circle cx="12" cy="12" r="9"/><path d="M10 9v6M14 9v6"/>',
    chev: '<path d="m9 6 6 6-6 6"/>',
    up: '<path d="m6 15 6-6 6 6"/>',
    down: '<path d="m6 9 6 6 6-6"/>',
    flat: '<path d="M6 12h12"/>',
    sort: '<path d="m8 9.500 4-4 4 4M8 14.500l4 4 4-4"/>',
    chart: '<path d="M4 20V10M10 20V4M16 20v-7M22 20H2"/>',
    printer: '<path d="M7 9V3.5h10V9"/><rect x="3" y="9" width="18" height="8" rx="2"/><path d="M7 14h10v6.5H7z"/>',
    globe: '<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3c2.6 2.6 3.9 5.6 3.9 9s-1.3 6.4-3.9 9c-2.6-2.6-3.9-5.6-3.9-9S9.4 5.6 12 3Z"/>',
    stamp: '<path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8l-5-5Z"/><path d="M14 3v5h5"/><path d="m9 14.5 2 2 4-4"/>',
    ship: '<path d="M4.5 16.5 3 11.5h18l-1.5 5"/><path d="M6 11.5v-4h12v4M10 7.5V4h4v3.5"/><path d="M3 20c1.5 0 1.5-1 3-1s1.5 1 3 1 1.5-1 3-1 1.5 1 3 1 1.5-1 3-1 1.5 1 3 1"/>',
    box: '<path d="m12 3 8 4.5v9L12 21l-8-4.5v-9L12 3Z"/><path d="m4 7.5 8 4.5 8-4.5M12 12v9"/>',
    truck: '<path d="M5 17.5H3V6h11v11.500H9M14 9.500h4l3 3.500v4.500h-2M14 17.500h1"/><circle cx="7" cy="17.5" r="2"/><circle cx="17" cy="17.5" r="2"/>',
    coins: '<circle cx="12" cy="12" r="9"/><path d="M15 9.200c-.5-1-1.600-1.500-3-1.500-1.700 0-3 .8-3 2.100 0 3.100 6.200 1.300 6.200 4.400 0 1.300-1.400 2.100-3.200 2.100-1.500 0-2.700-.6-3.200-1.700M12 6v1.700M12 16.300V18"/>',
    scale: '<path d="M12 4v16M8 20h8M5 7h14"/><path d="m5 7-2.500 6.500a2.700 2.700 0 0 0 5 0L5 7ZM19 7l-2.500 6.500a2.700 2.700 0 0 0 5 0L19 7Z"/>',
    tag: '<path d="M4 4h8l8.5 8.5-8 8L4 12V4Z"/><circle cx="8.5" cy="8.5" r="1.2"/>',
    download: '<path d="M12 4v11M7.5 10.500 12 15l4.500-4.500M4 20h16"/>',
    copy: '<rect x="9" y="9" width="11" height="11" rx="2"/><path d="M15 9V6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v7a2 2 0 0 0 2 2h3"/>',
    key: '<circle cx="8" cy="15.5" r="4"/><path d="m11 12.5 8.500-8.500M16 7.500l3 3M13.500 10l2 2"/>',
    alert: '<path d="M12 4 2.8 19.500h18.400L12 4Z"/><path d="M12 10v4.500M12 17v.01"/>',
    tick: '<path d="m5 12.5 4.500 4.500L19 7.500"/>',
    ucheck: '<circle cx="9.500" cy="8" r="3.500"/><path d="M3 20c.6-3.500 3.200-5.500 6.500-5.500 1.300 0 2.500.3 3.500.9"/><path d="m14.500 17.500 2.200 2.200 4.300-4.700"/>',
    ux: '<circle cx="9.500" cy="8" r="3.500"/><path d="M3 20c.6-3.500 3.200-5.500 6.500-5.500 1.300 0 2.500.3 3.500.9"/><path d="m15.500 15 5 5M20.500 15l-5 5"/>',
    trash: '<path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13M10 11v5M14 11v5"/>',
    plus: '<path d="M12 5v14M5 12h14"/>',
    factory: '<path d="M3 20V10.500l5.500 3.500v-3.500L14 14V5h4.500L20.500 20H3Z"/><path d="M7.500 17h.01M11.500 17h.01M15.500 17h.01"/>',
    cal: '<rect x="4" y="5" width="16" height="15.500" rx="2"/><path d="M4 10h16M8.500 3v4M15.500 3v4"/>',
    file: '<path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8l-5-5Z"/><path d="M14 3v5h5M9 13h6M9 17h4"/>',
    cont: '<rect x="2.500" y="7" width="19" height="10.500" rx="1.500"/><path d="M7 10v4.500M12 10v4.500M17 10v4.500"/>',
    hash: '<path d="M5 9.500h14M5 15h14M10 4.500l-1.500 15M15.500 4.500l-1.500 15"/>',
    pen: '<path d="M4 20h4L19.500 8.500l-4-4L4 16v4Z"/><path d="m13 7 4 4"/>',
    anchor: '<circle cx="12" cy="5.500" r="2.200"/><path d="M12 7.700V20M8.500 11h7M4.500 13.500A7.500 7.500 0 0 0 12 20a7.500 7.500 0 0 0 7.500-6.500"/>',
    x: '<path d="m6 6 12 12M18 6 6 18"/>',
    ff: '<path d="m5 6 6 6-6 6"/><path d="m13 6 6 6-6 6"/>',
    linkedin: '<rect x="3" y="3" width="18" height="18" rx="3.5"/><path d="M8 10.5V17M8 7.25v.01M12 17v-6.5M12 13.5a2.75 2.75 0 0 1 5.5 0V17"/>'
  };
  // 발굴 사이클 8단계 순서대로의 아이콘
  const STAGE_IC = ['userPlus', 'check', 'star', 'mail', 'link', 'send', 'repeat', 'chat'];
  const icon = (k) => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICON[k]}</svg>`;
  const hIcon = (k) => `<span class="h-ic">${icon(k)}</span>`;
  const initials = (r) => {
    if (!String(r.name || '').trim()) return '';
    const w = String(r.name).replace(/\(.*?\)/g, ' ').split(/[\s.]+/).filter((x) => /^[A-Za-z가-힣]/.test(x));
    return ((w[0] || '')[0] || '').toUpperCase() + ((w.length > 1 ? w[w.length - 1][0] : '') || '').toUpperCase();
  };

  function refreshHome() {
    if (S.page === 'plist') { keepFocus(document.body, () => { syncToolbar(); renderList(); }, '#h-list'); return; }
    if (S.page !== 'home') return;
    keepFocus(document.body, () => { // 누른 칸이나 조건을 다시 그려도 초점은 그 자리(없어졌으면 목록 제목)에
      { const o = $('.cyc'), x = o ? o.scrollLeft : null; $('#cyc').innerHTML = cycleHtml(); const c = $('.cyc'), m = $('.cy.on') || $('.cy[data-k="mail"]'); if (c.scrollWidth > c.clientWidth + 4) c.scrollLeft = x != null ? x : m ? m.offsetLeft - 76 : 0; const sl = () => c.classList.toggle('sl', c.scrollLeft > 8); sl(); c.addEventListener('scroll', sl, {passive: true}); } // 휴대폰에서는 콜드메일 칸이 처음부터 보이게
      $('#mx').innerHTML = matrixHtml();
      { const n = S.data.rows.filter((r) => r.canSend).length, b = $('#ph-send'); if (b) b.dataset.n = n; $('#ph-fail').innerHTML = failHtml('cold') + failHtml('fu'); }
      syncToolbar();
      renderList();
    }, isCut() ? '#h-list' : '#pk-all');
  }

  // 단계마다 지금 바로 할 수 있는 사람. 칸의 숫자, 누르면 나오는 목록, 일괄 처리가 모두 이 기준을 씁니다
  const CY_ACT = ['verify', 'evaluate', 'reveal', 'linkedin', 'send', 'followup', 'reply']; // 위 칸에서 고르는 일. 필터에는 나머지만 둡니다
  const NEXT_L = {verify: '재직 확인이 다음 차례인 사람', evaluate: '적합성 평가가 다음 차례인 사람', reveal: '이메일 주소 확보가 다음 차례인 사람'}; // 칸은 ‘할 수 있는 사람’이라 수가 다릅니다
  const CY_CAN = {verify: ['재직을 확인할 사람', (r) => BK_OF.vf(r)], grade: ['적합성을 평가할 사람', (r) => BK_OF.ge(r)], email: ['이메일 주소를 바로 열 사람', (r) => BK_OF.rv(r)], linkedin: ['1촌 신청할 사람', (r) => BK_OF.li(r)], mail: ['지금 콜드메일을 보낼 수 있는 사람', (r) => r.canSend],
    followup: ['지금 팔로우업할 사람', (r) => r.canFollow], reply: ['답장할 사람', (r) => r.c.action === 'reply']};
  // 할 일을 고르는 조건은 하나만: 칸·빠른 보기·할 일·단계는 서로 바꿔 끼우고, 나라·품목 같은 조건은 그대로 둡니다
  const NO_JOB = {can: '', stage: '', view: '', act: ''};
  // 지금 조건에서 일부만 바꿨을 때 나올 사람들 (숫자와 누른 결과가 같게)
  function rowsIf(over) { const was = S.f, h = S.hit; S.f = Object.assign({}, was, over); const l = filtered(); S.f = was; S.hit = h; return l; }
  function cycleHtml() {
    const s = S.data.summary, f = S.f, base = rowsIf(Object.assign({prio: f.prio === 'hold' ? '' : f.prio}, NO_JOB));
    const cells = s.stages.map((st, i) => {
      if (i === 0) return `<button class="cy cy-all" data-act="all" data-tip="조건을 모두 지우고 전체를 봅니다"><span class="cy-l"><i>1</i>${esc(st.ko)}</span><span class="cy-v">${fmt(S.data.rows.length)}<small>명 전체</small></span></button>`;
      const n = base.filter(CY_CAN[st.k][1]).length, at = base.filter((r) => P.STAGES[r.cur].k === st.k && r.prio !== 'hold').length, on = f.can === st.k || f.stage === st.k;
      const tip = `${CY_CAN[st.k][0]} ${n}명 · 이 단계에 있는 사람 ${at}명. ${noRef(st.desc)}`;
      return `<button class="cy${on ? ' on' : ''}${n || at ? '' : ' cy-0'}" data-act="can" data-k="${st.k}" aria-pressed="${on}" data-tip="${esc(tip)}"><span class="cy-l"><i>${i + 1}</i>${esc(st.ko)}</span>
        <span class="cy-v${n ? '' : ' z'}">${fmt(n)}<small>명${!n && at ? ` · 대기 ${fmt(at)}` : ''}</small></span></button>`;
    }).join('');
    const on = f.prio === 'hold', hn = rowsIf(Object.assign({prio: 'hold', product: ''}, NO_JOB)).length;
    const hold = `<button class="cy cy-hold${on ? ' on' : ''}" data-act="prio" data-k="hold" aria-pressed="${on}" data-tip="${esc(P.PRIORITY_BY.hold.desc)}"><span class="cy-l"><i aria-hidden="true">${icon('pause')}</i>보류·중단</span>
      <span class="cy-v${hn ? '' : ' z'}">${fmt(hn)}<small>명</small></span></button>`;
    return `<div class="cyc">${cells}${hold}</div>`;
  }

  function matrixHtml() {
    const s = S.data.summary, f = S.f, cols = s.pcols, rows = rowsIf({prio: '', product: ''}); // 다른 조건은 그대로 두고 셉니다
    const inC = (r, c) => (c === 'none' ? !r.prod.some((x) => x !== 'hold') : r.prod.includes(c));
    const mx = P.PRIORITY.map((p) => { const l = rows.filter((r) => r.prio === p.k); return Object.assign({}, p, {n: l.length, cells: Object.fromEntries(cols.map((c) => [c, l.filter((r) => inC(r, c)).length]))}); });
    const lab = (c) => (c === 'none' ? '미지정' : P.PRODUCT_BY[c].ko);
    const max = Math.max(1, ...mx.flatMap((p) => cols.map((c) => p.cells[c])));
    const head = `<tr><th scope="col">우선순위</th>${cols.map((c) => `<th scope="col">${esc(lab(c))}${c === 'kimchi' ? '<small>지금 소개하는 제품</small>' : ''}</th>`).join('')}<th scope="col">합계</th></tr>`;
    const body = mx.map((p) => {
      const cells = cols.map((c) => {
        const n = p.cells[c];
        if (!n) return '<td><span class="zero">–</span></td>';
        const on = f.prio === p.k && f.product === c;
        return `<td><button class="mxc${p.k === 'hold' ? ' hold' : ''}${on ? ' on' : ''}" style="--a:${Math.round(8 + (40 * n) / max)}%" data-act="mx" data-p="${p.k}" data-c="${c}" aria-pressed="${on}" aria-label="${esc(`${p.ko} ${lab(c)} ${n}명`)}">${fmt(n)}</button></td>`;
      }).join('');
      return `<tr class="${f.prio === p.k && !f.product ? 'on' : ''}"><th scope="row"><button class="tier-btn" data-act="prio" data-k="${p.k}" aria-pressed="${f.prio === p.k && !f.product}" data-tip="${esc(p.desc)}">${tierChip(p.k)}<span><b>${esc(p.title)}</b></span></button></th>${cells}<td class="tot">${fmt(p.n)}</td></tr>`;
    }).join('');
    return `<div class="mxw"><table class="mx"><thead>${head}</thead><tbody>${body}</tbody></table></div>
      <p class="mx-foot">유효 = 재직과 이메일을 모두 확인함 · 합계는 사람 수, 추천 품목이 여러 개면 칸마다 셉니다<span class="mx-swipe"> · 표를 옆으로 밀면 품목이 더 있습니다</span></p>`;
  }

  /* 빠른 보기: 자주 찾는 묶음. 메모 탭의 작업 기록에서 이메일을 확보한 날·넣은 날을 읽습니다 */
  const RECENT = 30; // 일
  const recent = (key) => !!key && P.dayDiff(key, S.data.today) <= RECENT;
  const VIEWS = [['got', 'mail', '새로 확보한 이메일', (r) => r.emailOk && recent(r.gotAt)], ['add', 'plus', '새로 넣은 회사', (r) => recent(r.addAt)], ['ready', 'send', '지금 보낼 수 있음', (r) => r.canSend],
    ['reply', 'reply', '회신 옴', (r) => P.REPLY_SALES.includes(r.c.sales)], ['nofit', 'star', '적합성 미평가', (r) => P.needFit(r)], ['noname', 'users', '담당자 찾기 전', (r) => !r.name]];
  const VIEW_BY = Object.fromEntries(VIEWS.map((v) => [v[0], v]));
  const VIEW_TIP = {got: `최근 ${RECENT}일 동안 담당자 이메일을 확보한 바이어`, add: `최근 ${RECENT}일 동안 시트에 넣은 회사`, ready: '재직과 등급을 확인했고 아직 보내지 않아, 지금 콜드메일을 보낼 수 있는 바이어', reply: '회신·관심·샘플·협의까지 간 바이어', nofit: '담당자는 있는데 등급이 빈 바이어. 재직 확인 전이라도 평가할 수 있습니다', noname: '회사만 있고 담당자가 없는 줄'};
  const MAILF = [['ok', '이메일 있음', (r) => r.emailOk], ['none', '이메일 없음', (r) => !r.emailOk]];
  const isoOf = (r) => P.ktCountry(r.country), coKo = (c) => (/^[A-Z]{2}$/.test(c) ? koCountry(c) : c);
  const viewsHtml = () => `<div class="qv" role="group" aria-label="빠른 보기">${VIEWS.filter(([k]) => !['reply', 'ready', 'nofit'].includes(k) || S.f.view === k).map(([k, ic, l, fn]) => [k, ic, l, S.data.rows.filter(fn).length]).filter(([, , , n]) => n).map(([k, ic, l, n]) => `<button type="button" class="qv-b" data-act="view" data-k="${k}" aria-pressed="${S.f.view === k}" title="${esc(VIEW_TIP[k])}">${icon(ic)}${l}<b>${fmt(n)}</b></button>`).join('')}</div>`;
  function toolbarHtml() {
    const d = S.data, f = S.f, home = S.page === 'home', vOut = d.rows.filter((r) => r.valid && r.prio !== 'p1' && r.prio !== 'p2').length;
    const opt = (v, label, cur) => `<option value="${esc(v)}"${v === cur ? ' selected' : ''}>${esc(label)}</option>`;
    const cn = {}; d.rows.forEach((r) => { const c = isoOf(r); if (c) cn[c] = (cn[c] || 0) + 1; });
    const ctry = Object.entries(cn).map(([c, n]) => [c, n, coKo(c)]).sort((a, b) => b[1] - a[1] || a[2].localeCompare(b[2], 'ko'));
    return `<div class="toolbar${S.ftOpen ? ' open' : ''}">
      <div class="search"><input type="search" id="f-q" placeholder="번호(234, 234~260), 이름, 회사, 이메일, 나라" value="${esc(f.q)}" aria-label="바이어 검색" autocomplete="off" spellcheck="false" enterkeyhint="search"></div>
      <button type="button" class="btn ft-tg" id="ft-tg" aria-expanded="${!!S.ftOpen}" aria-controls="ft-more">필터<span class="bn" id="ft-n" hidden></span></button>
      <select id="f-sort" aria-label="정렬">${SORTS.map(([v, l]) => opt(v, l, S.sort || '')).join('')}</select>
      ${viewsHtml()}
      <div class="ft-more" id="ft-more">
      <select id="f-country" aria-label="나라">${opt('', '모든 나라', f.country)}${ctry.map(([c, n, l]) => opt(c, `${l} (${n})`, f.country)).join('')}</select>
      <select id="f-mail" aria-label="이메일">${opt('', '이메일 전체', f.mail)}${MAILF.map(([k, l, fn]) => opt(k, `${l} (${d.rows.filter(fn).length})`, f.mail)).join('')}</select>
      <select id="f-prod" aria-label="추천 품목">${[['', '모든 품목']].concat(P.PRODUCTS.map((p) => [p.k, p.ko])).map(([v, l]) => opt(v, l, f.product)).join('')}</select>
      ${home ? '' : `<select id="f-stage" aria-label="현재 단계">${opt('', '모든 단계', f.stage)}${d.summary.stages.slice(1).map((st, i) => opt(st.k, `${CIRC[i + 1]} ${st.ko} (${st.at})`, f.stage)).join('')}</select>`}
      <select id="f-sheet" aria-label="시트">${opt('', '모든 시트', f.sheet)}${d.sheets.map((s) => opt(s.name, `${s.label} (${s.count})`, f.sheet)).join('')}</select>
      <select id="f-act" aria-label="${home ? '그 밖의 할 일' : '다음 할 일'}">${opt('', home ? '그 밖의 할 일' : '다음 할 일 전체', f.act)}${Object.entries(ACT_X).map(([k, [l, fn]]) => [k, l, d.rows.filter(fn).length]).filter((x) => x[2]).map(([k, l, n]) => opt(k, `${l} (${n})`, f.act)).join('')}${d.summary.actions.filter((a) => a.n && a.k !== 'hold' && (!home || !CY_ACT.includes(a.k) || a.k === f.act)).map((a) => opt(a.k, `${a.ko} (${a.n})`, f.act)).join('')}</select>
      ${home ? `<div class="ft-mx"><h3>우선순위 × 추천 품목 <span class="mxd-s">유효 바이어 ${fmt(d.summary.kpi.valid)}명${vOut ? `(보류 등 ${fmt(vOut)}명 포함)` : ''} · 숫자를 누르면 그 사람들만 봅니다</span></h3><div id="mx"></div></div>` : ''}</div></div>`;
  }
  const F_SEL = {country: 'f-country', mail: 'f-mail', product: 'f-prod', stage: 'f-stage', sheet: 'f-sheet', act: 'f-act'};
  // 시트에서 번호·회사·이메일 여러 칸을 복사해 붙이면 쉼표로 이어 한 번에 찾습니다
  function pasteMany(e) {
    const t = (e.clipboardData || window.clipboardData).getData('text'), el = e.target;
    if (!/[\r\n\t]/.test(t.trim())) return;
    e.preventDefault();
    const v = t.split(/[\r\n\t]+/).map((x) => x.trim()).filter(Boolean).slice(0, 200).join(', ');
    el.setRangeText(v, el.selectionStart, el.selectionEnd, 'end');
    el.dispatchEvent(new Event('input', {bubbles: true}));
  }
  function bindToolbar() {
    $('#f-q').addEventListener('input', (e) => { S.f.q = e.target.value.trim(); S.flatN = 0; renderList(); clearTimeout(S.qT); S.qT = setTimeout(() => { if (S.page === 'home') { $('#cyc').innerHTML = cycleHtml(); $('#mx').innerHTML = matrixHtml(); } }, 250); });
    $('#f-q').addEventListener('paste', pasteMany);
    $('#f-q').addEventListener('keydown', (e) => { if (e.key === 'ArrowDown' || (e.key === 'Enter' && !e.isComposing)) { const b = $('#plist .brow'); if (b) { e.preventDefault(); b.focus(); } } });
    Object.entries(F_SEL).filter(([, id]) => $('#' + id)).forEach(([k, id]) => $('#' + id).addEventListener('change', (e) => { S.f[k] = e.target.value; S.flatN = 0; refreshHome(); }));
    $('#f-sort').addEventListener('change', (e) => { S.sort = e.target.value; syncToolbar(); renderList(); });
    $('#ft-tg').addEventListener('click', (e) => { ftOpen(!S.ftOpen); });
  }
  function ftOpen(on) {
    S.ftOpen = on;
    const tb = $('.toolbar'), b = $('#ft-tg');
    if (tb) { tb.classList.toggle('open', on); b.setAttribute('aria-expanded', on); }
  }
  const sentKey = (r) => (r.c.sent ? r.c.sent.date + ' ' + (r.c.sent.time || '') : '');
  const SORT_FN = {
    score: (a, b) => (b.score == null ? -1 : b.score) - (a.score == null ? -1 : a.score) || rank(a, b),
    sent: (a, b) => (sentKey(a) < sentKey(b) ? 1 : sentKey(a) > sentKey(b) ? -1 : rank(a, b)),
    no: (a, b) => Number(a.no) - Number(b.no) || String(a.label).localeCompare(String(b.label)),
    got: (a, b) => (a.gotAt < b.gotAt ? 1 : a.gotAt > b.gotAt ? -1 : 0) || Number(b.emailOk) - Number(a.emailOk) || Number(a.no) - Number(b.no),
    add: (a, b) => (a.addAt < b.addAt ? 1 : a.addAt > b.addAt ? -1 : 0) || Number(a.no) - Number(b.no),
    reply: byReply,
    country: (a, b) => String(a.country).localeCompare(String(b.country)) || rank(a, b)
  };
  // 홈의 할 일에서 연 목록: 순위로 나누지 않고 홈과 같은 순서로
  const ACT_SORT = {reply: byTodo, followup: byTodo, bounce: byTodo, todo: byTodo, sent: SORT_FN.sent};
  function syncToolbar() {
    const f = S.f, fn = Object.entries(F_SEL).filter(([k, id]) => f[k] && $('#' + id)).length + (S.page === 'home' && f.prio && f.prio !== 'hold' ? 1 : 0), ftn = $('#ft-n');
    if (ftn) { ftn.hidden = !fn; ftn.textContent = fn; }
    Object.entries(F_SEL).forEach(([k, id]) => { const el = $('#' + id); if (!el) return; el.value = f[k]; el.classList.toggle('on', !!f[k]); });
    { const el = $('#f-sort'); el.value = S.sort || ''; el.classList.toggle('on', !!S.sort); }
    $$('.qv-b').forEach((b) => b.setAttribute('aria-pressed', b.dataset.k === f.view));
    if (document.activeElement !== $('#f-q')) $('#f-q').value = f.q;
  }

  // 검색은 순위와 상관없이 전체에서 하고, 순위별 화면에서는 그 순위만 보여 준 뒤 나머지 수를 알려 줍니다
  function filtered(all) {
    const f = S.f, solo = S.page === 'plist' && !all ? S.plist : '', v = VIEW_BY[f.view], ml = MAILF.find(([k]) => k === f.mail);
    const base = S.data.rows.filter((r) => (S.page === 'plist' || !f.prio || r.prio === f.prio) && (!f.sheet || r.sheet === f.sheet) && (!v || v[3](r)) && (!f.country || isoOf(r) === f.country) && (!ml || ml[2](r)) &&
      (!f.product || (f.product === 'none' ? !r.prod.some((p) => p !== 'hold') : r.prod.includes(f.product))) &&
      (!f.stage || (P.STAGES[r.cur].k === f.stage && (f.prio === 'hold' || r.prio !== 'hold'))) && (!f.can || !CY_CAN[f.can] || CY_CAN[f.can][1](r)) && (!f.act || (ACT_X[f.act] ? ACT_X[f.act][1](r) : r.c.action === f.act)));
    const hit = f.q ? P.search(base, f.q) : null;
    S.hit = hit ? {near: hit.near, numeric: hit.numeric, words: hit.words, why: new Map(hit.list.map((x) => [x.r.id, x.why]))} : null;
    let list = hit ? hit.list.map((x) => x.r) : base;
    S.prioN = {};
    list.forEach((r) => { S.prioN[r.prio] = (S.prioN[r.prio] || 0) + 1; });
    S.rest = solo ? list.filter((r) => r.prio !== solo).length : 0;
    if (solo) list = list.filter((r) => r.prio === solo);
    const by = SORT_FN[S.sort] || (hit ? null : SORT_FN[f.view] || ACT_SORT[f.act] || ({mail: byPrio, followup: byTodo, reply: byTodo}[f.can]) || (f.view === 'ready' ? byPrio : rank)); // 검색 중에는 잘 맞는 순서 그대로
    return by ? list.slice().sort(by) : list;
  }
  const FLABEL = {
    q: (v) => '“' + (v.length > 40 ? v.slice(0, 40) + '…' : v) + '”', view: (v) => (VIEW_BY[v] ? VIEW_BY[v][2] : v), country: coKo, mail: (v) => (MAILF.find(([k]) => k === v) || [0, v])[1], prio: (v) => P.PRIORITY_BY[v].ko + ' · ' + P.PRIORITY_BY[v].title,
    product: (v) => (v === 'none' ? '품목 미지정' : P.PRODUCT_BY[v].ko),
    stage: (v) => { const i = P.STAGES.findIndex((s) => s.k === v); return '현재 단계 ' + CIRC[i] + ' ' + P.STAGES[i].ko; },
    sheet: (v) => P.shortLabel(v), act: (v) => (ACT_X[v] ? ACT_X[v][0] : '다음 할 일 · ' + (P.ACTION_BY[v] ? P.ACTION_BY[v].ko : v)),
    can: (v) => (CY_CAN[v] ? CY_CAN[v][0] : v),
    sort: (v) => '정렬 · ' + (SORTS.find(([k]) => k === v) || [0, v])[1]
  };
  const chipHtml = (k) => { const t = FLABEL[k](k === 'sort' ? S.sort : S.f[k]); return `<button class="fchip" data-act="clear" data-k="${k}" aria-label="${k === 'sort' ? '정렬 되돌리기' : '필터 해제'}: ${esc(t)}">${esc(t)}<b aria-hidden="true">×</b></button>`; };
  // 빈 목록: 왜 비었는지와 다음에 누를 것
  function emptyHtml(cuts, solo) {
    if (!S.data.rows.length) return `<div class="empty"><b>아직 등록한 바이어가 없습니다</b><span>바이어 발굴에서 회사를 찾아 저장하면 여기에 나옵니다</span><a class="btn btn-primary" href="#/discover">바이어 발굴로 가기</a></div>`;
    if (!cuts.length) return `<div class="empty"><b>${solo ? '이 순위에 바이어가 없습니다' : '보여 줄 바이어가 없습니다'}</b><a class="btn btn-sm" href="#/">파이프라인 전체 보기</a></div>`;
    const q = S.f.q, tip = !q ? '조건을 하나씩 풀어 보세요' : cuts.length > 1 ? '다른 조건을 풀거나 검색어를 줄여 보세요' : '검색어를 줄이거나 영문 이름·회사명으로 찾아 보세요';
    return `<div class="empty"><b>${q ? `“${esc(q.length > 40 ? q.slice(0, 40) + '…' : q)}” 검색 결과가 없습니다` : '조건에 맞는 바이어가 없습니다'}</b><span>${tip}</span><button class="btn btn-sm" data-act="clear" data-k="*">${cuts.length > 1 ? '조건 모두 지우기' : q ? '검색어 지우기' : '조건 지우기'}</button></div>`;
  }
  // 빠른 보기의 숫자는 지금 건 조건 안에서 셉니다(누르면 나올 사람 수)
  function viewCounts() {
    const was = S.f;
    $$('.qv-b').forEach((b) => { S.f = Object.assign({}, was, NO_JOB, {view: b.dataset.k}); const n = filtered().length; b.querySelector('b').textContent = fmt(n); b.classList.toggle('z', !n); });
    S.f = was;
  }
  function renderList() {
    if (S.page !== 'home' && S.page !== 'plist') return;
    viewCounts();
    const solo = S.page === 'plist' ? S.plist : '';
    const f = S.f, list = filtered(), flat = !solo && !!(f.q || f.view || f.country || f.mail || f.can || ACT_SORT[f.act]), hit = S.hit;
    S.lastIds = list.map((r) => r.id);
    { const bs = $('#bk-slot'); if (bs) bs.innerHTML = bkBar(list); }
    if (!solo) $('#h-list').textContent = f.act ? `${ACT_X[f.act] ? ACT_X[f.act][0] : NEXT_L[f.act] || P.ACTION_BY[f.act].ko} ${fmt(list.length)}명` : f.view === 'reply' ? `회신한 바이어 ${fmt(list.length)}명` : f.view && VIEW_BY[f.view] ? `${VIEW_BY[f.view][2]} ${fmt(list.length)}명` : f.can && CY_CAN[f.can] ? `${CY_CAN[f.can][0]} ${fmt(list.length)}명` : f.stage ? `${P.STAGES.find((x) => x.k === f.stage).ko} 단계 ${fmt(list.length)}명${CY_CAN[f.stage] ? ` · 지금 할 수 있음 ${fmt(list.filter(CY_CAN[f.stage][1]).length)}명` : ''}` : isCut() ? `찾은 바이어 ${fmt(list.length)}명` : '바이어별 진행';
    if (!solo) { // 할 일 하나로 거른 목록(홈에서 온 것): 할 일 설명과 돌아가기만 보이고, 빠른 보기는 필터를 열 때만
      const one = !!(f.act || f.can || f.view === 'reply') && Object.keys(EMPTY_F).filter((k) => f[k]).length === 1, a = one && f.act && P.ACTION_BY[f.act], h = $('#l-hint');
      $('#list-blk').classList.toggle('one', one); $('.blk-h', $('#list-blk')).classList.toggle('sr', !isCut()); { const b = $('#l-home'); b.hidden = !one; b.href = S.fromHome ? '#/home' : '#/'; b.textContent = S.fromHome ? '← 홈' : '← 파이프라인 전체'; } h.hidden = !a; h.textContent = a ? hintOf(a) : '';
    }
    if (solo) { // 순위 탭의 숫자·주소와 돌아가기도 지금 조건 그대로
      $$('.crumb a[data-p]').forEach((a) => { a.setAttribute('href', listUrl(a.dataset.p)); a.querySelector('.count').textContent = fmt(S.prioN[a.dataset.p] || 0); });
      $('#pl-back').setAttribute('href', '#/' + filterQs({prio: ''}));
    }
    const cuts = Object.keys(EMPTY_F).filter((k) => f[k] && !(solo && k === 'prio')), active = cuts.concat(S.sort ? ['sort'] : []);
    $('#f-sort').options[0].text = f.q ? '잘 맞는 순' : f.view === 'got' || f.view === 'add' ? '최근 순' : f.view === 'reply' ? '최근 회신순' : f.act === 'sent' ? '최근 발송순' : ACT_SORT[f.act] ? TODO_L : '추천순';
    $('#fchips').innerHTML = (list.length ? `<label class="pk-all" data-tip="이 목록 ${fmt(list.length)}명 모두 고르기 · Shift+클릭으로 여러 줄"><input type="checkbox" id="pk-all" aria-label="이 목록 ${fmt(list.length)}명 모두 선택"></label>` : '') + `<b>${fmt(list.length)}명</b>` + (active.length
      ? active.map(chipHtml).join('') + (active.length > 1 ? '<button class="fchip" data-act="clear" data-k="*">모두 지우기<b aria-hidden="true">×</b></button>' : '')
      : '<span class="muted">필터 없음</span>');
    { const cb = $('.resbar [data-act="csv"]'); if (cb) { cb.disabled = !list.length; cb.title = list.length ? '' : '내보낼 바이어가 없습니다'; } }
    const note = (hit && hit.near ? `<p class="fnote">${icon('search')}<span>“${esc(f.q)}”와 똑같은 곳이 없어 <b>비슷한 이름</b>을 보여 줍니다</span></p>` : '') + (S.rest && (f.q || f.view || f.country || f.mail) ? `<p class="fnote">${icon('users')}<span>다른 순위에 <b>${fmt(S.rest)}명</b>이 더 있습니다</span><a class="lk" href="${esc(listHref())}">전체에서 보기${icon('chev')}</a></p>` : '');
    if (flat && list.length) {
      const n = Math.max(FLAT_N, S.flatN || 0), many = !!(hit && hit.numeric) && new Set(list.map((r) => r.sheet)).size > 1; // 번호로 찾을 때만 어느 시트의 번호인지 함께
      $('#plist').innerHTML = `${note}<div class="groups"><section class="grp grp-f">${list.slice(0, n).map((r) => rowHtml(r, {tier: true, sheet: many})).join('')}${list.length > n ? `<button type="button" class="more" data-act="flat-more">${fmt(Math.min(FLAT_N, list.length - n))}명 더 보기 <span class="muted">${fmt(n)} / ${fmt(list.length)}</span></button>` : ''}</section></div>`;
      syncPick(); syncUrl();
      return;
    }
    const groups = P.PRIORITY.filter((p) => !solo || p.k === solo).map((p) => {
      const rows = list.filter((r) => r.prio === p.k);
      if (!rows.length) return '';
      const shown = solo ? rows : rows.slice(0, HOME_LIMIT), sendable = rows.filter((r) => r.canSend).length;
      const head = `${tierChip(p.k)}<h3>${esc(p.title)}</h3>${sendable && !Object.keys(NO_JOB).some((x) => f[x]) && !solo ? `<a class="lk grp-s" href="#/${esc(filterQs(Object.assign({}, NO_JOB, {prio: p.k, can: 'mail'})))}">지금 보낼 수 있음 ${fmt(sendable)}명${icon('chev')}</a>` : ''}<span class="n">${fmt(rows.length)}<small>명</small></span>`;
      const body = shown.map((r) => rowHtml(r)).join('') + (!solo && rows.length > HOME_LIMIT ? `<a class="more" href="${esc(listUrl(p.k))}">${esc(p.ko)} ${fmt(rows.length)}명 모두 보기<span aria-hidden="true"> →</span></a>` : '');
      if (solo) return `<section class="grp t-${p.k}">${body}</section>`;
      if (p.k === 'hold' && f.prio !== 'hold') return `<details class="grp t-hold" data-grp="hold"${S.more.holdOpen || f.act || !list.some((r) => r.prio !== 'hold') ? ' open' : ''}><summary class="grp-h">${head}</summary>${body}</details>`;
      return `<section class="grp t-${p.k}"><header class="grp-h">${head}</header>${body}</section>`;
    }).join('');
    $('#plist').innerHTML = note + (groups ? `<div class="groups">${groups}</div>` : emptyHtml(cuts, solo));
    const hd = $('#plist details[data-grp="hold"]');
    if (hd) hd.addEventListener('toggle', () => { S.more.holdOpen = hd.open; });
    syncPick(); syncUrl();
  }
  const FLAT_N = 30;
  // 지금 조건 그대로 순위 구분 없는 전체 목록으로
  function listHref(over) { const u = new URLSearchParams(), f = Object.assign({}, S.f, {prio: ''}, over); Object.keys(EMPTY_F).forEach((k) => { if (f[k]) u.set(k, f[k]); }); if (S.sort) u.set('sort', S.sort); return '#/?' + u.toString(); }
  // 찾은 말 강조
  function hl(text, words) {
    const t = String(text == null ? '' : text), ws = (words || []).filter(Boolean).sort((a, b) => b.length - a.length);
    if (!ws.length) return esc(t);
    return t.split(new RegExp('(' + ws.map((w) => w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|') + ')', 'gi')).map((x, i) => (i % 2 ? `<mark>${esc(x)}</mark>` : esc(x))).join('');
  }
  // 눈에 안 보이는 칸에서 맞았으면 그 자리를 잘라 보여 줍니다
  const WHY = {intro: ['회사 소개', (r) => r.intro], handles: ['취급 품목', (r) => r.handles], history: ['발송 이력', (r) => r.history], site: ['누리집', (r) => discDomain(r)], linkedin: ['LinkedIn', (r) => r.liKey]};
  function whyHtml(r, why, words) {
    const k = (why || []).find((x) => WHY[x]);
    if (!k) return '';
    const t = WHY[k][1](r), low = t.toLowerCase(), at = Math.max(0, Math.min(...words.map((w) => low.indexOf(w.toLowerCase())).filter((i) => i >= 0).concat(t.length)) - 18), cutAt = at >= t.length ? 0 : at;
    return `<span class="who-y">${WHY[k][0]} · ${cutAt ? '…' : ''}${hl(t.slice(cutAt, cutAt + 70), words)}${t.length > cutAt + 70 ? '…' : ''}</span>`;
  }
  const mailNote = (r) => (r.c.mk === 'unopened' || r.masked ? '이메일 미열람' : '이메일 없음');
  // 다른 시트에 같은 번호가 있으면 시트 이름도 함께
  function dupNo(r) { if (S.noOf !== S.data) { S.noOf = S.data; S.noN = {}; S.data.rows.forEach((x) => { S.noN[x.no] = (S.noN[x.no] || 0) + 1; }); } return S.noN[r.no] > 1; }
  function rowHtml(r, o) {
    const w = S.hit ? S.hit.words : [], v = S.f.view, when = v === 'add' ? r.addAt && `${md(r.addAt)} 추가` : (v === 'got' || S.sort === 'got') && r.gotAt ? `${md(r.gotAt)} 확보` : '';
    const vf = needVf(r), unv = isUnvMail(r), ge = !vf && P.needFit(r) && P.STAGES[r.cur].k === 'grade';
    const wr = (act, t) => `<button class="vf-b" type="button" data-act="${act}" data-id="${esc(r.id)}" aria-label="${esc(adPlain(r.name))}에게 ${t}">${icon('send')}<span>${t}</span></button>`;
    const rep = r.c.action === 'reply' ? gmailOpen(r, 'vf-b', 'Gmail에서 답장') : r.canSend ? wr('compose-one', '메일 쓰기') : r.canFollow ? wr('fu-one', `${r.fuStep}차 쓰기`) : '';
    const fail = failOf('cold', r.id) || failOf('fu', r.id);
    const a = `<a class="brow${vf || ge || rep ? ' has-vf' : ''}" href="${buyerHref(r.id)}" data-act="go">
      <div class="who-w"><div class="who"><span class="who-n">${r.name ? `<strong>${hl(r.name, w)}</strong><span class="sub">${hl(r.title || '직책 미기재', w)}</span>` : '<strong class="muted">담당자 찾기 전</strong>'}</span><span class="co-l">${hl(r.company, w)} · ${esc(coKo(isoOf(r)) || r.country)}</span>
        <span class="who-m"><span class="bno">${(o && o.sheet) || dupNo(r) ? `<span class="bno-s">${esc(r.label)}</span>` : ''}No.${esc(r.no)}</span>${r.emailOk ? `<span class="who-e${unv ? ' is-unv' : ''}" translate="no"${unv ? ` data-tip="${esc(UNV_TIP)}"` : ''}>${icon(unv ? 'alert' : 'mail')}<span>${hl(r.email, w)}</span>${unv ? '<b class="unv-t">확인 안 됨</b>' : ''}${r.freeMail ? FREE_T : ''}</span>` : `<span class="muted">${mailNote(r)}</span>`}</span>${S.hit ? whyHtml(r, S.hit.why.get(r.id), w) : ''}</div></div>
      <div class="fit"><span class="fit-g">${o && o.tier ? tierChip(r.prio) : ''}${gradeBadge(r.grade)}${r.score != null ? `<span class="mono muted">${r.score}점</span>` : ''}${when ? `<span class="who-t"${v !== 'add' && r.gotBy ? ` title="${esc(r.gotBy)}에서 확보"` : ''}>${when}</span>` : ''}${fuLate(r) ? fuBadge(r, true) : ''}${fail ? `<span class="bdg b-due">${fail.unsure ? '보냈는지 확인 안 됨' : '보내지 못함'}</span>` : ''}${S.bkFail[r.id] && (S.bkFail[r.id] !== 'vf' || vf) ? `<span class="bdg b-due">${S.bkFail[r.id] === 'vf' ? '재직' : '1촌 신청'} 기록 실패</span>` : ''}</span><span class="tagrow">${prodTags(r)}${krSlot(r)}</span></div>
      <div class="prog">${track(r)}${curText(r)}</div><span class="chev">${icon('chev')}</span></a>`;
    // 줄 전체가 링크라 고르기 칸·버튼은 링크 밖(같은 자리 위)에 둡니다
    const on = S.pick.has(r.id), no = pickWhy(r);
    const ck = `<label class="pk-c"${no ? ` data-tip="지금은 콜드메일을 못 보냄 · ${esc(no)}"` : ''}><input type="checkbox" data-pk value="${esc(r.id)}"${on ? ' checked' : ''} aria-label="${esc(adPlain(r.name || r.company))} 선택"></label>`;
    return `<div class="brow-w pk${on ? ' on' : ''}">${ck}${a}${vf ? `<button class="vf-b" type="button" data-act="bk-one" data-id="${esc(r.id)}" aria-label="${esc(adPlain(r.name))} 재직 확인하기">${icon('ucheck')}<span>재직 확인하기</span></button>` : ge ? `<button class="vf-b" type="button" data-act="ge" data-m="pick" data-id="${esc(r.id)}" aria-label="${esc(adPlain(r.name))} 적합성 평가">${icon('star')}<span>적합성 평가</span></button>` : rep}</div>`;
  }

  /* ---------- 목록에서 고르기 → 콜드메일 일괄 발송 (v34) ----------
     바이어 줄 왼쪽 칸으로 고르면 아래 막대와 위 ‘콜드메일 보내기’ 버튼이 고른 사람 기준으로 바뀝니다.
     보내기 창은 고른 사람 중 지금 보낼 수 있는 사람만 담아 열립니다. ‘모두 선택’이면 초안·확인할 점이 있는 사람은 체크를 뺍니다(서버 발송 기준은 그대로). */
  function pickWhy(r) {
    if (r.canSend) return '';
    if (r.c.sent) return '이미 보냄';
    if (!r.emailOk) return '이메일 없음';
    if (!S.data.gmailOk) return 'Gmail 미연동';
    if (r.freeMail && !(S.data.api && S.data.api.freeMail)) return '개인 메일 · 서버 업데이트 필요';
    if (r.prio === 'hold') return '보류';
    if (r.c.pk !== 'verified') return '재직 확인 전';
    if (r.grade !== 'A' && r.grade !== 'B') return '등급 없음';
    if (r.c.mk !== 'verified' && r.c.mk !== 'unverified') return '이메일 확인 전';
    if (r.sheetOnly) return '시트 발송 기록 확인 필요';
    return '지금 단계에선 못 보냄';
  }
  const isCut = () => Object.keys(EMPTY_F).some((k) => S.f[k]);
  // 목록에서 메일 창을 열 때 미리 체크할 사람. 초안이 있거나 확인할 점이 있으면 명단에는 두고 체크만 뺍니다
  const safeSel = (ids) => ids.filter((id) => { const r = S.data.byId[id]; return r && !r.draft && !r.unv && !r.coSent && !failOf('cold', id); });
  const listSend = () => (S.lastIds || []).map((id) => S.data.byId[id]).filter((r) => r && r.canSend);
  function syncPick() {
    const d = S.data;
    if (!d) return;
    for (const id of [...S.pick]) if (!d.byId[id]) S.pick.delete(id);
    const sel = [...S.pick].map((id) => d.byId[id]), ok = sel.filter((r) => r.canSend);
    document.querySelectorAll('#plist input[data-pk]').forEach((el) => { const on = S.pick.has(el.value); el.checked = on; el.closest('.brow-w').classList.toggle('on', on); });
    const all = $('#pk-all');
    if (all) { const ids = S.lastIds || [], n = ids.filter((id) => S.pick.has(id)).length; all.checked = !!ids.length && n === ids.length; all.indeterminate = n > 0 && n < ids.length; }
    const b = $('#ph-send');
    if (b) {
      const cut = isCut() || S.page === 'plist', n = sel.length ? ok.length : cut ? listSend().length : Number(b.dataset.n) || 0; // 고르는 동안에는 이 단추를 숨기고 아래 막대만 씁니다
      b.dataset.act = sel.length || cut ? 'pk-send' : 'compose-bulk';
      b.innerHTML = `${icon('send')}${cut ? '이 목록에 콜드메일' : '콜드메일 보내기'}<span class="bn">${fmt(n)}</span>`;
      b.disabled = !n; b.hidden = cut && !n && !sel.length; // 거른 목록에 보낼 사람이 없으면 단추도 없습니다
      if (n) b.removeAttribute('title'); else b.title = sel.length ? '고른 바이어 중 지금 보낼 수 있는 사람이 없습니다' : cut ? '지금 목록에 보낼 수 있는 사람이 없습니다' : '지금 보낼 바이어가 없습니다';
    }
    const gb = $('#ph-ge');
    if (gb) {
      const n = sel.length ? sel.filter((r) => !P.fitWhyNot(r)).length : (S.lastIds || []).filter((id) => d.byId[id] && P.needFit(d.byId[id])).length;
      gb.dataset.m = sel.length ? 'pick' : 'all';
      const cut = isCut();
      gb.innerHTML = `${icon('star')}${cut ? '이 목록 적합성 평가' : '적합성 평가'}<span class="bn">${fmt(n)}</span>`;
      gb.disabled = !n; gb.hidden = cut && !n && !sel.length;
      if (n) gb.removeAttribute('title'); else gb.title = '지금 목록에 등급이 빈 바이어가 없습니다';
    }
    const jb = $('#ph-job'); // 칸으로 거른 목록에서는 그 칸의 일이 주 단추
    if (jb) {
      const g = S.f.can && !sel.length ? bkGroups((S.lastIds || []).map((id) => d.byId[id])).filter((x) => x.st === S.f.can) : [], one = g.length === 1 && !['send', 'ge'].includes(g[0].k) ? g[0] : null;
      jb.hidden = !one; if (one) { jb.dataset.k = one.k; jb.innerHTML = `${icon(one.ic)}${esc(one.ko)} ${fmt(one.n)}명 시작`; }
      if (gb) { gb.classList.toggle('btn-primary', S.f.can === 'grade'); if (S.f.can && S.f.can !== 'grade') gb.hidden = true; }
      if (b && S.f.can && S.f.can !== 'mail') b.hidden = !sel.length;
      const bs = $('#bk-slot'); if (bs) bs.hidden = !!one || S.f.can === 'grade';
    }
    { const h = $('.ph-act'); if (h) h.classList.toggle('picking', !!sel.length); } // 고르는 동안에는 아래 막대의 단추만
    const slot = $('#pk-slot');
    if (!slot) return;
    if (!sel.length) { slot.innerHTML = ''; return; }
    const why = {};
    sel.forEach((r) => { const w = pickWhy(r); if (w) why[w] = (why[w] || 0) + 1; });
    const inList = new Set(S.lastIds || []), off = sel.filter((r) => !inList.has(r.id)).length;
    const whyTxt = Object.entries(why).sort((x, y) => y[1] - x[1]).map(([w, n]) => `${esc(w)} ${fmt(n)}명`).join(', ');
    slot.innerHTML = `<div class="pk-bar" role="region" aria-label="고른 바이어"><span class="pk-n"><b>${fmt(sel.length)}명</b> 선택</span>
      <span class="sub">${ok.length === sel.length ? '모두 지금 보낼 수 있습니다' : `보낼 수 있음 <b>${fmt(ok.length)}명</b>${whyTxt ? ` · 못 보냄: ${whyTxt}` : ''}`}</span>${off ? `<span class="pk-off">${icon('alert')}지금 목록에 없는 ${fmt(off)}명 포함</span>` : ''}<span class="spacer"></span>
      <button class="btn btn-sm" type="button" data-act="pk-clear">선택 해제</button><button class="btn btn-sm" type="button" data-act="ge" data-m="pick">${icon('star')}적합성 평가</button><button class="btn btn-primary btn-sm" type="button" data-act="pk-send"${ok.length ? '' : ' disabled'}>${icon('send')}${ok.length ? `${fmt(ok.length)}명에게 콜드메일` : '보낼 수 있는 사람 없음'}</button></div>`;
  }
  S.pkAll = new Set(); // ‘모두 선택’으로 들어온 사람
  function pickSend() {
    const d = S.data, sel = [...S.pick].map((id) => d.byId[id]).filter(Boolean), ok = sel.filter((r) => r.canSend);
    if (!sel.length) { const ls = listSend().map((r) => r.id); return ls.length ? openCompose('bulk', null, 'cold', 0, ls, {sel: safeSel(ls)}) : toast('지금 목록에 보낼 수 있는 사람이 없습니다', true); }
    if (!ok.length) return toast('고른 바이어 중 지금 보낼 수 있는 사람이 없습니다', true);
    const ids = ok.map((r) => r.id), safe = new Set(safeSel(ids)); // ‘모두 선택’으로 들어온 사람은 초안·확인할 점이 있으면 체크를 뺍니다. 한 명씩 고른 사람은 그대로
    openCompose('bulk', null, null, null, ids, {picked: sel.length, sel: ids.filter((id) => safe.has(id) || !S.pkAll.has(id))});
  }
  // 줄 고르기: Shift+클릭이면 앞서 누른 줄부터 이 줄까지 (화면 순서)
  document.addEventListener('click', (e) => {
    const t = e.target;
    if (!t.matches || !t.matches('#plist input[data-pk]')) return;
    const all = [...document.querySelectorAll('#plist input[data-pk]')], i = all.indexOf(t);
    const set = (el) => { S.pkAll.delete(el.value); if (t.checked) S.pick.add(el.value); else S.pick.delete(el.value); };
    if (e.shiftKey && S.pkLast != null && all[S.pkLast] && S.pkLast !== i) all.slice(Math.min(i, S.pkLast), Math.max(i, S.pkLast) + 1).forEach(set);
    else set(t);
    S.pkLast = i;
    syncPick(); say(`${fmt(S.pick.size)}명 고름`);
  });
  document.addEventListener('change', (e) => {
    if (e.target.id !== 'pk-all') return;
    const on = e.target.checked;
    (S.lastIds || []).forEach((id) => { if (on) { if (!S.pick.has(id)) S.pkAll.add(id); S.pick.add(id); } else { S.pick.delete(id); S.pkAll.delete(id); } });
    S.pkLast = null;
    syncPick(); say(`${fmt(S.pick.size)}명 고름`);
  });

  /* ---------- 바이어 찾기 창 (Ctrl K · 어느 화면에서든) ---------- */
  const FD_N = 7;
  function openFind(q) {
    const dl = $('#find');
    if (!S.data || !dl || dl.open) return;
    dl.innerHTML = `<div class="fd"><div class="fd-h">${icon('search')}<input type="text" id="fd-q" role="combobox" aria-expanded="true" aria-controls="fd-l" aria-autocomplete="list" aria-label="바이어 찾기" placeholder="번호, 이름, 회사, 이메일, 나라" autocomplete="off" spellcheck="false" enterkeyhint="go"><button type="button" class="btn btn-sm" data-act="find-close">닫기</button></div><div id="fd-b"></div><p class="sr" id="fd-live" role="status"></p></div>`;
    S.fd = {i: 0}; dlgOpen(dl);
    const inp = $('#fd-q'); inp.value = q || '';
    inp.addEventListener('input', () => { S.fd.i = 0; findDraw(); });
    inp.addEventListener('paste', pasteMany);
    inp.addEventListener('keydown', (e) => {
      const it = $$('#fd-l [role="option"]');
      if (e.isComposing || !it.length) return;
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); S.fd.i = (S.fd.i + (e.key === 'ArrowDown' ? 1 : -1) + it.length) % it.length; findMark(it); }
      else if (e.key === 'Enter') { e.preventDefault(); it[S.fd.i].click(); }
    });
    findDraw();
  }
  // 찾던 말을 바이어 발굴로 가져갑니다. 무료인 Hunter에 넣어 두기만 하고, 찾기는 사용자가 누릅니다
  function findToDisc(q) {
    const a = adState();
    adMode('company'); if (a.eng !== 'hunter') adEng('hunter');
    a.q = q; a.prods = P.prodsIn(q, a.prods, (k) => adProdTerms(k, 'company')); S.dsub = 'company'; adKeepSoon();
    goHash('#/discover'); if (S.page === 'discover') renderDiscover('company');
    setTimeout(() => { const el = $('#ad-q'); if (el && S.page === 'discover') { el.focus(); el.setSelectionRange(el.value.length, el.value.length); } }, 80);
  }
  function findMark(it) {
    it.forEach((x, i) => { x.setAttribute('aria-selected', i === S.fd.i); if (i === S.fd.i) x.scrollIntoView({block: 'nearest'}); });
    $('#fd-q').setAttribute('aria-activedescendant', it[S.fd.i] ? it[S.fd.i].id : '');
  }
  function findRow(r, i, words) {
    return `<a class="fd-r" role="option" tabindex="-1" id="fd-o${i}" href="${buyerHref(r.id)}"><span class="fd-no">${esc(r.no)}</span><span class="fd-t"><b>${r.name ? hl(r.name, words) : '담당자 찾기 전'}</b><small>${hl(r.company, words)} · ${esc(coKo(isoOf(r)) || r.country)}</small></span><span class="fd-e">${r.emailOk ? `<span translate="no">${hl(r.email, words)}</span>` : `<span class="muted">${mailNote(r)}</span>`}<small>${esc(r.label)} · ${esc(P.STAGES[r.cur].ko)}</small></span></a>`;
  }
  function findDraw() {
    const q = $('#fd-q').value.trim(), box = $('#fd-b');
    if (!q) {
      const last = store.get('lkp-recent').split('|').map((id) => S.data.byId[id]).filter(Boolean).slice(0, 5);
      const vs = VIEWS.map(([k, ic, l, fn]) => [k, ic, l, S.data.rows.filter(fn).length]).filter((x) => x[3]), can = S.data.summary.kpi.canSend;
      if (!vs.length && !last.length) { $('#fd-q').setAttribute('aria-expanded', 'false'); box.innerHTML = '<div class="fd-0" id="fd-l"><b>저장한 바이어가 없습니다</b><span>바이어 발굴에서 회사를 저장하면 여기서 찾을 수 있습니다.</span></div>'; return; }
      box.innerHTML = `<div id="fd-l" role="listbox" aria-label="빠른 보기와 최근 본 바이어"><p class="fd-s" role="presentation">빠른 보기</p>${vs.map(([k, ic, l, n], i) => `<a class="fd-r fd-v" role="option" tabindex="-1" id="fd-o${i}" href="#/?view=${k}"><span class="fd-ic">${icon(ic)}</span><span class="fd-t"><b>${l}</b>${k === 'ready' && can !== n ? `<small>지금 보낼 수 있는 ${fmt(can)}명 포함</small>` : ''}</span><span class="fd-c">${fmt(n)}</span></a>`).join('')}${last.length ? `<p class="fd-s" role="presentation">최근 본 바이어</p>${last.map((r, i) => findRow(r, vs.length + i)).join('')}` : ''}</div>
        <p class="fd-f"><span><kbd>234</kbd>번호</span><span><kbd>234~260</kbd>범위</span><span><kbd>캐나다 김치전</kbd>둘 다</span><span><kbd>영국, 호주</kbd>하나라도</span></p>`;
    } else {
      const h = P.search(S.data.rows, q), n = h.list.length;
      box.innerHTML = n ? `${h.near ? '<p class="fd-s">똑같은 곳이 없어 비슷한 이름입니다</p>' : ''}<div id="fd-l" role="listbox" aria-label="찾은 바이어">${h.list.slice(0, FD_N).map((x, i) => findRow(x.r, i, h.words)).join('')}${n > FD_N ? `<a class="fd-r fd-all" role="option" tabindex="-1" id="fd-o${FD_N}" href="#/?q=${encodeURIComponent(q)}"><span class="fd-ic">${icon('list')}</span><span class="fd-t"><b>${fmt(n)}명 모두 목록에서 보기</b></span>${icon('chev')}</a>` : ''}</div>`
        : `<div class="fd-0" id="fd-l"><b>“${esc(q)}” 바이어가 없습니다</b><span>번호, 회사 이름 일부, 이메일 주소 뒤쪽으로도 찾을 수 있습니다.</span><span class="fd-0b"><button class="btn btn-sm" type="button" data-act="find-clear">검색어 지우기</button><button class="btn btn-sm" type="button" data-act="find-disc">바이어 발굴에서 찾기</button></span></div>`;
    }
    const optN = $$('#fd-l [role="option"]').length, live = $('#fd-live'), msg = !q ? '' : optN ? `${fmt(P.search(S.data.rows, q).list.length)}명 찾음` : '찾은 바이어 없음';
    $('#fd-q').setAttribute('aria-expanded', optN ? 'true' : 'false'); if (live.textContent !== msg) live.textContent = msg;
    S.fd.i = Math.min(S.fd.i, Math.max(0, optN - 1));
    findMark($$('#fd-l [role="option"]'));
  }
  // 최근 본 바이어: 이 브라우저에 줄 번호만 남깁니다(이름·이메일은 남기지 않음)
  const seen = (id) => store.set('lkp-recent', [id].concat(store.get('lkp-recent').split('|').filter((x) => x && x !== id)).slice(0, 8).join('|'));

  /* ---------- 바이어 상세 ---------- */
  // 돌아갈 곳의 이름. 온 화면 그대로
  const backKo = () => { const h = S.back ? S.back.hash : ''; return ([[/^#\/home/, '홈'], [/^#\/followup/, '팔로우업'], [/^#\/discover/, '바이어 발굴'], [/^#\/check/, '데이터 점검'], [/^#\/report/, '주간 리포트'], [/^#\/sial/, 'SIAL 2026'], [/^#\/export/, '수출 업무']].find(([x]) => x.test(h)) || [0, /^#\/list/.test(h) ? '바이어 목록' : '파이프라인'])[1]; };
  // 이 사람이 지금 이 순위인 까닭 하나
  function prioWhy(r) {
    const c = r.c;
    if (c.sales === 'bounced') return '보낸 메일이 반송됨';
    if (r.prio === 'hold') return koVal(c.note);
    if (r.prio === 'p4') return !String(r.name || '').trim() ? '담당자를 아직 못 찾음' : c.pk !== 'verified' ? `재직 확인 전${r.grade ? '' : ' · 적합성 평가 전'}` : '적합성 평가 전';
    if (r.prio === 'p3') return '재직은 확인됨 · ' + (r.unv ? '이메일 주소는 확인 안 됨' : noMail(r));
    return '재직과 이메일을 확인함';
  }
  // 이메일이 없는 까닭. 목록·연락처·담당자 줄이 같은 말을 씁니다
  const noMail = (r) => ({unopened: '이메일 주소를 아직 안 받음', none: r.masked ? '이메일 주소를 아직 안 받음' : '이메일 칸이 비어 있음', oldco: '이전 회사 이메일만 있음', notfound: 'Apollo에서 이메일을 못 찾음', verified: '이메일 칸이 비어 있음'}[r.c.mk] || '쓸 수 있는 이메일이 없음');
  // 시트의 발송 이력 글을 날짜와 사건으로. 원문은 ‘시트 원본 값’에 그대로 있습니다 → [{k, day, t}]
  function histOf(r) {
    return String(r.history || '').split(/\s+\/\s+/).map((x) => x.trim()).filter(Boolean).map((x) => {
      const d = x.match(/(\d{4}-\d{2}-\d{2})(?:\s+(\d{1,2}:\d{2}))?/) || [], day = d[1] || '', fu = x.match(/^([12])차\s*팔로우업\s*(발송|Sent|완료)?/i), par = (x.match(/\(([^)]*)\)/) || [])[1] || '';
      const rest = koVal(x.replace(d[0] || '', '').replace(/\bKST\b/g, '').replace(/\(대시보드[^)]*\)/g, '').replace(/\s+—\s+/g, ' · ').replace(/\s{2,}/g, ' ').trim());
      if (/^Email\s*Sent/i.test(x)) return {k: 'sent', day, t: '콜드메일을 보냄', at: d[2] || ''};
      if (fu) return fu[2] ? {k: 'fu', day, t: `${fu[1]}차 팔로우업을 보냄`, at: d[2] || ''} : null; // 날짜 범위만 적힌 예정은 ‘다음 할 일’에 있습니다
      if (/반송/.test(x)) return {k: 'bounce', day, t: '메일이 반송됨' + (par ? ` · ${koVal(par)}` : '')};
      if (/^없음/.test(x)) return par ? {k: 'etc', day, t: koVal(par.replace(d[0] || '', '').replace('대기중 표시', '대기').trim())} : null;
      return {k: /회신|샘플|관심|협의|거래/.test(x) ? 'reply' : 'etc', day, t: rest};
    }).filter((x) => x && x.t);
  }
  function renderBuyer(id) {
    const from = setPage('buyer'), same = from === 'buyer' && S.bid === id, y = window.scrollY;
    const d = S.data, r = d.byId[id];
    S.bid = id;
    if (!r) {
      $('#main').innerHTML = d.rows.length ? '<h1 class="sr">바이어 없음</h1><div class="empty"><b>바이어를 찾을 수 없습니다</b><span>시트에서 행이 옮겨졌거나 지워졌을 수 있습니다.</span><a class="btn btn-sm" href="#/">바이어 목록으로</a></div>'
        : '<h1 class="sr">바이어 없음</h1><div class="empty"><b>아직 등록한 바이어가 없습니다</b><span>바이어 발굴에서 회사를 찾아 저장하면 여기에 나옵니다</span><a class="btn btn-primary" href="#/discover">바이어 발굴로 가기</a></div>';
      return;
    }
    seen(id);
    const nm = adPlain(r.name) || r.company, bnc = r.c.sales === 'bounced', shut = r.prio === 'hold';
    document.title = nm + ' · ' + document.title;
    const open = same ? $$('#main details[open] > summary').map((x) => x.textContent) : []; // 새로 읽어도 펼친 칸과 보던 자리는 그대로
    // 이전·다음 순서는 이 화면에 들어올 때의 순서로 고정합니다. 메일을 보내 순위가 바뀌어도 보던 차례가 이어집니다
    if (!S.lastIds.includes(id)) S.lastIds = d.rows.slice().sort(rank).map((x) => x.id);
    const ids = S.lastIds.filter((x) => d.byId[x]), i = ids.indexOf(id), prev = ids[i - 1], next = ids[i + 1];
    const p = P.PRIORITY_BY[r.prio], link = rowLink(r);
    $('#main').innerHTML = `
      <nav class="crumb" aria-label="바이어 이동"><a class="btn btn-sm" href="${esc(S.back ? S.back.hash : '#/')}">← ${backKo()}</a><span class="spacer"></span>
        ${prev ? `<a class="btn btn-sm" id="b-prev" href="${buyerHref(prev)}" title="이전 바이어 (K)">‹ 이전<kbd class="kb" aria-hidden="true">K</kbd></a>` : ''}<span class="muted"><span class="b-ord">${backKo()} 순서 </span><span class="mono">${i + 1} / ${ids.length}</span></span>${next ? `<a class="btn btn-sm" id="b-next" href="${buyerHref(next)}" title="다음 바이어 (J)">다음 ›<kbd class="kb" aria-hidden="true">J</kbd></a>` : ''}</nav>
      <section class="hero" aria-labelledby="b-name">
        <div class="hero-top">${tierChip(r.prio)}<b>${esc(p.title)}</b><span class="sub">${esc(prioWhy(r))}</span></div>
        <h1 id="b-name">${esc(r.name || r.company)}</h1>
        <p class="hero-sub">${esc((r.name ? [r.title, r.company, ctKo(r)] : ['담당자 없음', ctKo(r)]).filter(Boolean).join(' · '))}</p>
        <div class="tagrow">${gradeBadge(r.grade)}<span class="mono" style="font-size:13px">${r.grade ? (r.score != null ? r.score + '점' : '<span class="sr">등급</span>') : '미평가'}</span>${prodTags(r)}<span class="reqc">${esc(r.label)} · No.${esc(r.no)}</span>${r.emailOk && r.gotAt && !bnc ? `<span class="reqc">${md(r.gotAt)} 이메일 확보${r.gotBy ? ' · ' + r.gotBy : ''}</span>` : r.addAt ? `<span class="reqc">${md(r.addAt)} 추가</span>` : ''}</div>
        ${link ? `<div class="hero-act"><a class="btn btn-sm" href="${esc(link)}" target="_blank" rel="noopener noreferrer">시트 행 열기 ↗</a></div>` : ''}
        <div class="hero-trk">${track(r, true)}</div>
      </section>
      <div class="bd"><aside class="bd-r stack" aria-label="할 일과 연락처">${nextHtml(r)}${sideHtml(r)}</aside>
        <div class="bd-l stack"><section class="card" aria-labelledby="h-tl"><h2 id="h-tl">발굴 사이클 진행</h2><ol class="tl">${tlHtml(r)}</ol></section>
        ${teamHtml(r)}</div>
      </div>${isUK(r.countryRaw) || isUK(r.country) ? `<details class="quiet" id="ch-d"><summary>영국 법인 등기 <span class="sub">Companies House · 회사 상태와 등기 임원</span></summary><div id="ch-card" data-id="${esc(r.id)}">${chCardInner(r)}</div></details>` : ''}${cusHtml(r)}${rawHtml(r)}`;
    if (open.length) $$('#main details > summary').forEach((x) => { if (open.includes(x.textContent)) x.parentNode.open = true; });
    fitTeam();
    if (same) window.scrollTo(0, y); else if (S.trav && S.ys[curHash()] != null) { const t = S.ys[curHash()]; requestAnimationFrame(() => window.scrollTo(0, t)); } else window.scrollTo(0, 0);
    if (cusOn(r) && /^[A-Z]{2}$/.test(isoOf(r))) cusLoad(isoOf(r));
    if (isUK(r.countryRaw) || isUK(r.country)) ukRegLoad(r.company, r.name.replace(/\(.*?\)/g, '').trim());
    const ta = $('#li-note');
    if (ta) {
      const upd = () => { const n = ta.value.length; $('#li-count').innerHTML = `<span class="${n > 300 ? 'due due-bad' : n > 200 ? 'due due-warn' : 'due'}">${n}/300자</span>${n > 200 ? ' 무료 계정은 200자로 제한될 수 있어요' : ''}`; };
      ta.addEventListener('input', () => { S.liNote[id] = ta.value; upd(); }); upd(); // 고친 메시지는 새로 읽거나 다른 바이어를 보고 와도 남습니다
    }
  }

  // 멈춘 사람의 남은 단계는 한 줄로 묶습니다(위 진행 표시에는 단계마다 나옵니다)
  function tlHtml(r) {
    const l = vStages(r), cut = l.map((s, i) => (s.cut ? i : -1)).filter((i) => i >= 0), tail = cut.length > 1 && cut[cut.length - 1] === l.length - 1 && cut.length === l.length - cut[0];
    return l.slice(0, tail ? cut[0] : l.length).map((s, i) => tlItem(r, s, i)).join('') + (tail ? `<li class="tl-s s-skip"><i class="nd" aria-hidden="true">–</i><div><div class="tl-h"><span class="tl-t1">${cut[0] + 1}~${l.length}단계는 진행하지 않습니다</span></div></div></li>` : '');
  }
  function tlItem(r, s, i) {
    const st = P.STAGES[i], cur = i === r.cur, sv = STATE[s.state], ev = s.state === 'todo' && !cur ? '' : evidence(r, st.k), tool = stageTool(r, st.k, s, cur), stop = ['hold', 'replace', 'bounce'].includes(r.c.action);
    const txt = stTxt(r, s) || (s.state === 'todo' ? '앞 단계가 끝나면 진행합니다' : s.state === 'skip' ? '지금 경로에서는 거치지 않는 단계입니다' : noRef(st.desc)), pill = `<span class="pill ${sv.tone}">${s.ko || sv.ko}</span>`;
    if (cur || s.state === 'fail') return `<li class="s-${s.state}${cur ? ' cur" aria-current="step' : ''}"><i class="nd" aria-hidden="true">${glyph(s, i)}</i><div>
      <div class="tl-h"><h3><span class="tl-no">${i + 1}</span>${esc(st.ko)}</h3>${pill}</div>
      ${s.state === 'fail' && st.k === 'verify' ? '' : `<p class="tl-t">${esc(txt)}</p>`}${ev ? `<div class="tl-ev">${ev}</div>` : ''}${tool}</div></li>`;
    const mute = ['todo', 'skip'].includes(s.state) && !(st.k === 'grade' && s.text) && !(st.k === 'linkedin' && r.c.li === 'pending'), more = stop && ['todo', 'skip'].includes(s.state) ? '' : tool.startsWith('<details') ? tool : ev || tool ? `<details class="more-d"><summary>${st.k === 'grade' && s.state === 'todo' ? '먼저 평가하기' : st.k === 'verify' ? '재직이 바뀌었나요?' : `${esc(st.ko)} 기록 보기`}</summary>${ev ? `<div class="tl-ev">${ev}</div>` : ''}${tool}</details>` : '';
    return `<li class="tl-s s-${s.state}"><i class="nd" aria-hidden="true">${glyph(s, i)}</i><div>
      <div class="tl-h"><h3><span class="tl-no">${i + 1}</span>${esc(st.ko)}</h3>${s.state === 'done' ? '<span class="sr">완료</span>' : pill}${mute ? '' : `<span class="tl-t1">${esc(txt)}</span>`}</div>${more}</div></li>`;
  }

  function evidence(r, k) {
    const v = (label, val) => `<b>${esc(label)}</b> ${esc(koVal(val) || '빈 칸')}`; // 바로 위 줄과 같은 말은 되풀이하지 않습니다
    switch (k) {
      case 'verify': return r.liKey ? '' : '<b>LinkedIn</b> 프로필 주소 없음';
      case 'grade': return [r.grade ? v('추천 제품', r.recommend) : ''].filter(Boolean).concat(r.fitLog ? [`<br><b>${esc(r.fitLog.date)} 평가</b> ${P.FIT.map((f, i) => `${f.s} ${r.fitLog.parts[i]}/${f.max}`).join(' · ')}<br>${esc(r.fitLog.why)}`] : []).join(' · ').replace(' · <br>', '<br>').replace(/^<br>/, '');
      case 'email': return r.emailOk ? '' : v('시트의 이메일 상태', r.mail);
      case 'linkedin': { const sh = S.data.sheets.find((x) => x.name === r.sheet); return sh && sh.idx.li != null ? v('시트의 1촌 기록', r.liCell || '없음') : ''; }
      case 'mail': {
        const h = histOf(r), g = !S.data.gmailOk ? 'Gmail과 연결되지 않아 대조하지 못했습니다' : r.gm && r.gm.sent ? '' : r.draft ? 'Gmail에 써 둔 초안이 있습니다(아직 안 보냄)' : r.sheetOnly ? 'Gmail 보낸편지함에는 기록이 없습니다' : '';
        return (h.length ? `<b>시트에 적힌 기록</b><ul class="tl-hs">${h.map((x) => `<li>${x.day ? `<span class="mono">${esc(md(x.day))}${x.at ? ' ' + esc(x.at) : ''}</span> ` : ''}${esc(x.t)}</li>`).join('')}</ul>` : '') + (g ? `<span>${g}</span>` : '');
      }
      default: return '';
    }
  }

  function stageTool(r, k, s, cur) {
    const box = (inner) => `<div class="tl-box">${inner}</div>`;
    const c = r.c;
    if (s.state === 'fail') return box(`<b>${esc(failGuide(r, k))}</b>`);
    switch (k) {
      case 'verify':
        if (cur && !String(r.name || '').trim()) {
          return box(`<b>담당자를 찾는 방법</b><ul><li>Apollo 바이어 발굴에서 이 회사 사람을 찾아 ‘담당자 저장’ (0크레딧, 성 일부 가림)</li><li>이메일이 필요하면 ‘정보 열기’ (1크레딧, 승인 후)</li><li>또는 LinkedIn 회사 페이지 ‘직원’ 탭에서 찾아 시트에 이름·직책·LinkedIn 기록</li></ul>`);
        }
        return cur ? box(`<b>LinkedIn에서 볼 것</b><ul><li>LinkedIn의 현재 회사와 직책이 시트와 같은지 봅니다</li>${canPm() ? '' : "<li>시트 '담당자 상태' 칸에 Verified(확인됨) · Mismatch(업무 불일치) · Left Company(퇴사) 중 하나를 적습니다</li>"}<li>프로필이 비공개라 볼 수 없으면 확인된 것으로 기록하지 않습니다</li></ul>
          <div class="hero-act">${liLink(r, 'LinkedIn 프로필 열기') || `<a class="btn btn-sm" href="${esc(liPeople(r))}" target="_blank" rel="noopener noreferrer">LinkedIn에서 찾기 ↗</a>`}</div>`)
          : canPm() && c.pk === 'verified' && (!c.sent || c.sales === 'bounced') && s.state === 'done' ? `<div class="hero-act vf-alt"><button class="btn btn-sm pm-b" type="button" data-act="bk-one" data-id="${esc(r.id)}">${icon('ucheck')}재직 다시 확인하기</button></div>` : '';
      case 'grade':
        if (P.fitWhyNot(r)) return '';
        if (r.grade) return `<div class="hero-act vf-alt"><button class="btn btn-sm pm-b" type="button" data-act="ge" data-m="pick" data-id="${esc(r.id)}">${icon('star')}${r.score == null ? '점수 매기기' : '다시 평가'}</button></div>`;
        return box(`<b>평가 기준 (100점)</b><ul><li>제품 적합성 30 · 수입·유통 25 · B2B 구매 20 · 담당자 15 · 정보 신뢰도 10</li><li>A 80~100 · B 60~79 · C 59 이하</li></ul>
          <dl class="kv"><dt>회사 소개</dt><dd>${esc(r.intro || '—')}</dd><dt>취급 품목</dt><dd>${esc(r.handles || '—')}</dd></dl><div class="hero-act"><button class="btn btn-sm pm-b${cur ? ' btn-primary' : ''}" type="button" data-act="ge" data-m="pick" data-id="${esc(r.id)}">${icon('star')}적합성 평가</button></div>`);
      case 'email': {
        if (!cur || s.state !== 'now') return '';
        const cr = S.data.memo.credit;
        return box(`<b>이메일 주소 여는 방법 (Apollo, 유료)</b><ul>${r.masked && r.apolloId ? '<li>‘다음 할 일’의 ‘정보 열기’를 누르면 한 번 확인한 뒤 열고 시트에 저장합니다</li><li>주소를 찾았을 때만 1크레딧이 듭니다</li>' : "<li>Apollo에서 이 사람을 찾아 이메일을 엽니다 (1크레딧)</li><li>주소와 상태를 시트의 이메일 칸에 적습니다</li><li>쓴 크레딧을 메모 시트에 적습니다</li>"}</ul>
          <p class="sub">메모 기준 잔여 ${cr ? `<b>${fmt(cr.left)}</b> (${esc(cr.date || '날짜 없음')})${cr.staleAfter ? ` — 그 뒤 열람 ${cr.staleAfter}회분이 기록되지 않아 실제 잔여는 더 적습니다` : ''}` : '기록 없음'}</p>`);
      }
      case 'linkedin': {
        if (!r.liKey || s.state === 'done') return '';
        if (r.c.li === 'pending') return cur ? '<p class="sub">상대가 수락하면 시트의 1촌 칸에 ‘연결’이라고 적으세요. 그러면 LinkedIn 메시지를 보낼 차례로 넘어갑니다.</p>' : '';
        if (cur) return box(`<b>신청할 때 보낼 메시지</b>${liNoteHtml(r)}`);
        if (s.state === 'skip' || s.state === 'todo') return `<details class="more-d"><summary>1촌 신청 메시지 보기</summary>${liNoteHtml(r)}</details>`;
        return '';
      }
      case 'mail': {
        if (s.state === 'done' || (s.state === 'fail' && c.sent)) return gmailMailHtml(r);
        if (s.state !== 'now') return '';
        const why = sendBlocked(r);
        const act = why ? `<p class="sub">${esc(why)}</p>` : '';
        return box(`<b>보내기 전에 확인</b>${checklistHtml(r)}${act}${S.data.gmailOk ? '' : `<details class="more-d"><summary>콜드메일 원문</summary>${coldMailHtml(r)}</details>`}`);
      }
      case 'followup': {
        // 회신이 없으면 기간·로드맵 없이 발송 사실과 팔로우업 버튼만, 회신이 오면 이 칸은 비우고 ⑧ 회신 대응에서 안내합니다
        const fu = c.fu;
        if (!fu || P.REPLY_SALES.includes(c.sales) || ['not_interested', 'dnc', 'bounced'].includes(c.sales)) return '';
        return box(`<dl class="kv"><dt>발송</dt><dd class="mono">${esc(c.sent.date)} ${esc(c.sent.time)} KST · 회신 없음</dd></dl>${cur ? fuActHtml(r) : ''}`);
      }
      case 'reply':
        return cur && s.state === 'now' ? box('<b>답장할 때</b><ul><li>회신 내용을 분석하고 후속 답변 초안 작성</li><li>가격·MOQ·독점·계약 조건은 회사 승인 없이 쓰지 않음</li><li>시트 발송 이력에 상태(관심 · 샘플 요청 · 조건 협의 등) 기록</li><li>샘플·견적 전에 그 나라 통관 기준 확인</li></ul>') : '';
      default: return '';
    }
  }
  function failGuide(r, k) {
    const c = r.c;
    if (k === 'verify') return c.pk === 'left' ? '퇴사·이직 확인 — 기존 이력은 두고 같은 회사의 후임 구매 담당자를 찾습니다.' : '현재 업무 불일치 — 같은 회사의 실제 구매 담당자를 다시 찾습니다.';
    if (k === 'grade') return 'C등급 — 보류합니다. 적합성이 높은 바이어에 먼저 집중합니다.';
    if (k === 'email') return '반송된 주소 — 이 주소로는 더 보내지 않습니다. 재직을 확인한 뒤 새 주소를 찾습니다.';
    if (k === 'mail') return '반송 — 추가 발송을 멈추고 담당자·이메일을 다시 검증합니다.';
    if (k === 'linkedin') return '1촌 신청 거절 — 같은 사람에게 반복 신청하지 않습니다.';
    if (c.sales === 'dnc') return '수신 거부 — 즉시 영업을 멈추고 다시 연락하지 않습니다.';
    if (c.sales === 'not_interested') return '거래 의사 없음 — 영업을 끝내고 이력만 남깁니다.';
    return '2차 팔로우업 뒤에도 회신이 없어 영업 보류 — 추후 재검토합니다.';
  }
  S.liNote = {}; // 고쳐 쓴 1촌 신청 메시지 {id: 글}
  const liNote = (r) => (S.liNote[r.id] != null ? S.liNote[r.id] : P.linkedinNote(r));
  function liNoteHtml(r) {
    return `<div class="msgbox"><textarea id="li-note" aria-label="1촌 신청 메시지">${esc(liNote(r))}</textarea>
      <div class="msgbar"><span class="spacer" id="li-count"></span>${liLink(r, '프로필')}<button class="btn btn-sm" data-act="copy-note" data-id="${esc(r.id)}">메시지 복사</button></div>
      <p class="sub">정해 둔 예시 문구에 이름·사업 분야만 넣었습니다. 신청 전에 기존 1촌·신청 대기·메시지 이력을 확인하고, 신청은 LinkedIn에서 직접 합니다. 만난 적 없는 바이어에게 전시회에서 만났다고 쓰지 않습니다.</p></div>`;
  }
  const LAW_WEB = [[/CASL/, 'https://ised-isde.canada.ca/site/canada-anti-spam-legislation/en', '캐나다 정부 안내(영문)'], [/EU GDPR/, 'https://commission.europa.eu/law/law-topic/data-protection_en', 'EU 개인정보 보호 안내(영문)']]; // 2026-12-26에 열어 확인한 공식 주소만
  function checklistHtml(r) {
    const ck = (v) => (v === true ? '<span class="ck y" aria-label="충족">✓</span>' : v === false ? '<span class="ck n" aria-label="미충족">✕</span>' : '<span class="ck q" aria-label="확인 필요">?</span>');
    const all = P.checklist(r), row = (x) => `<li>${ck(x.ok)}<span>${esc(koVal(x.label))}<span class="d">${esc(koVal(x.detail))}</span></span></li>`;
    const law = all.find((x) => /메일 규정/.test(x.label)), web = law && LAW_WEB.find(([re]) => re.test(law.detail)); // 늘 남는 ‘확인 필요’가 되지 않게 따로 적습니다
    const todo = all.filter((x) => x.ok !== true && x !== law), ok = all.filter((x) => x.ok === true), man = P.MANUAL_CHECKS.map((m) => noRef(m).replace('C/L 템플릿 적용, 제목·본문 원문 유지', '소개 메일 틀의 제목과 본문'));
    return `${todo.length ? '' : '<p class="sub"><b>따로 확인할 것이 없습니다</b></p>'}${todo.length ? `<p class="sub"><b>확인이 필요한 것 ${todo.length}가지</b></p><ul class="checks">${todo.map(row).join('')}</ul>` : ''}
      <details class="more-d"><summary>이미 맞는 것 ${ok.length}가지</summary><ul class="checks">${ok.map(row).join('')}</ul></details>
      <details class="more-d"><summary>${S.data.gmailOk ? '메일 창' : 'Gmail 초안'}에서 볼 것 ${man.length}가지</summary><ul class="checks">${man.map((m) => `<li><span class="ck m" aria-label="눈으로 확인">${icon('mail')}</span><span>${esc(m)}</span></li>`).join('')}</ul></details>
      ${law ? `<p class="sub">참고: 나라마다 광고 메일 규정이 다릅니다(${esc(law.detail.replace(/\s*확인$/, ''))}). 이 사이트에는 규정 내용이 없습니다.${web ? ` <a class="link" href="${web[1]}" target="_blank" rel="noopener noreferrer">${web[2]} ↗</a>` : ''}</p>` : ''}
      <p class="sub">이메일 주소가 확인됐다고 메일을 받겠다고 한 것은 아닙니다. 승인한 사람에게만 보냅니다.</p>`;
  }
  function coldMailHtml(r) {
    return `<div class="msgbar" style="margin-bottom:6px"><span class="spacer">제목·본문은 원문 그대로 씁니다</span><button class="btn btn-sm" data-act="copy" data-text="${esc(P.COLD_MAIL.subject)}">제목 복사</button><button class="btn btn-sm" data-act="copy" data-text="${esc(P.COLD_MAIL.body)}">본문 복사</button></div>
      <pre class="mail"><b>${esc(P.COLD_MAIL.subject)}</b>\n\n${esc(P.COLD_MAIL.body)}</pre>
      <p class="sub" style="margin-top:6px">받는 사람: ${r.emailOk ? esc(r.email) : '검증된 이메일'} · 참조: 정해 둔 주소 · 첨부: 제품설명서·회사소개서 PDF 2종 · 명함·배너 이미지.</p>`;
  }

  // 받은 회신은 Gmail에서 답장합니다. 원래 메일 묶음을 바로 엽니다(가상 데이터에서는 열 메일이 없어 알림만)
  // 보낸편지함에서 이 주소로 보낸 메일 찾기
  const ariaAt = (t) => (t ? ` aria-label="${esc(t)}"` : '');
  const gmailFind = (r, main, l = 'Gmail에서 이 주소 찾기', aria = '') => { const c = `class="btn btn-sm${main ? ' btn-primary' : ''}"${ariaAt(aria)}`; return S.data.demo ? `<button ${c} type="button" data-act="gm-demo">${l} ↗</button>` : `<a ${c} href="${esc('https://mail.google.com/mail/#search/' + encodeURIComponent('in:sent to:' + r.email))}" target="_blank" rel="noopener noreferrer">${l} ↗</a>`; };
  // 회신한 날과 시트에 적힌 요점
  function replyInfo(r) {
    const st = P.SALES_BY[r.c.sales], at = r.gm && r.gm.reply && r.gm.reply.at, memo = histOf(r).filter((x) => x.k === 'reply').pop(), what = memo ? memo.t.replace(/^회신\s*(수신|받음|옴|있음|도착)\s*(·\s*)?/, '') : '';
    return {st, day: at ? at.slice(0, 10) : (memo && memo.day) || '', what: what && what !== (st && st.ko) ? what : ''};
  }
  function gmailOpen(r, cls, label, aria) {
    const t = r.gm && ((r.gm.reply && r.gm.reply.thread) || (r.gm.sent && r.gm.sent[0] && r.gm.sent[0].thread));
    if (!t) return '';
    return S.data.demo ? `<button class="${cls}"${ariaAt(aria)} type="button" data-act="gm-demo">${label} ↗</button>` : `<a class="${cls}"${ariaAt(aria)} href="https://mail.google.com/mail/#all/${encodeURIComponent(t)}" target="_blank" rel="noopener noreferrer">${label} ↗</a>`;
  }
  // 다음 할 일: 제목·설명·단추가 지금 단계의 한 가지 일을 가리킵니다. 할 일이 있으면 누를 것이 반드시 하나는 있습니다
  function nextHtml(r) {
    const d = S.data, c = r.c, a = P.ACTION_BY[c.action], who = String(r.name || '').trim(), row = rowLink(r), hw = a.k === 'followup' ? fuHeld(r) : '', fu = c.fu;
    const btn = (act, ic, l, main) => `<button class="btn btn-sm${main ? ' btn-primary' : ''}" type="button" data-act="${act}" data-id="${esc(r.id)}">${icon(ic)}${l}</button>`;
    const out = (href, l, main) => `<a class="btn btn-sm${main ? ' btn-primary' : ''}" href="${esc(href)}" target="_blank" rel="noopener noreferrer">${l} ↗</a>`;
    const sheet = (main) => (row ? out(row, '시트 행 열기', main) : d.demo ? `<button class="btn btn-sm${main ? ' btn-primary' : ''}" type="button" data-act="sh-demo">시트 행 열기 ↗</button>` : '');
    const find = (main) => { const dom = [r].concat(r.mates.map((x) => d.byId[x]).filter(Boolean)).map(discDomain).find(Boolean) || ''; return `<button class="btn btn-sm${main ? ' btn-primary' : ''}" type="button" data-act="ad-for" data-co="${esc(r.company)}" data-dom="${esc(dom)}">Apollo에서 담당자 찾기</button>`; };
    const job = (l, main) => (canPm() ? btn('bk-one', 'ucheck', l, main) : out(r.liKey ? r.linkedin : liPeople(r), 'LinkedIn에서 확인', main) + sheet());
    const gFind = (main) => gmailFind(r, main);
    let t = a.ko, say1 = esc(koVal(c.note)), act = '', tone = a.k === 'bounce' || (fu && fu.state === 'overdue') ? 'bad' : a.tone === 'bad' ? 'new' : a.tone === 'new' ? 'none' : a.tone || 'none';
    if (a.k === 'reply') {
      const {st, day, what} = replyInfo(r);
      say1 = `${day ? `<b class="nb-day">${md(day)}</b>에 ` : ''}${c.sales === 'replied' || !st ? '' : `‘${esc(st.ko)}’ `}회신이 왔습니다.${what ? ` 시트 메모: ${esc(what)}.` : ''} 받은 메일을 읽고 답장하세요. 가격이나 계약 조건은 회사 승인을 받고 씁니다.`;
      act = (gmailOpen(r, 'btn btn-primary btn-sm', 'Gmail에서 답장하기') || (r.emailOk ? gFind(true) : sheet(true))) + (cusOn(r) ? '<button class="btn btn-sm" type="button" data-act="cus-go">' + (cusMeta('add') || cusMeta('res') ? '통관 기준 보기' : '통관 자료 보기') + '</button>' : ''); }
    else if (hw) {
      tone = 'warn'; t = r.addrDiff ? '주소 확인 필요' : '발송 기록 확인 필요';
      say1 = r.addrDiff ? `시트의 주소와 실제로 보낸 주소가 다릅니다. 맞는 주소를 시트의 이메일 칸에 적으면 ${fu.step}차 팔로우업을 보낼 수 있습니다.` : esc(fuBlocked(r));
      if (r.addrDiff) say1 += `</span><dl class="kv nb-k"><dt>시트</dt><dd class="mono">${esc(r.email)}</dd><dt>보낸 곳</dt><dd class="mono">${esc(r.addrDiff)}</dd></dl><span hidden>`;
      act = sheet(true) + gmailOpen(r, `btn btn-sm${row || d.demo ? '' : ' btn-primary'}`, '보낸 메일 보기');
    } else if (a.k === 'followup') {
      const w = fu && fu.win ? `${P.md2(fu.win.from)}~${P.md2(fu.win.to)}` : '';
      t = `${fu.step}차 팔로우업`; say1 = `콜드메일을 보냈지만 회신이 없습니다.${w ? ` ${fu.state === 'overdue' ? `<b class="nb-late">보낼 기간(${w})이 지났습니다.</b>${r.canFollow ? ' 늦었지만 지금도 보낼 수 있습니다.' : ''}` : `보낼 기간은 ${w}입니다.`}` : ''}`;
      act = r.canFollow ? btn('fu-one', 'send', `${r.fuStep}차 팔로우업 보내기`, true) : `<span>${esc(fuBlocked(r))}</span>`;
      const f = failOf('fu', r.id); if (f && f.unsure) { tone = 'bad'; t = '보냈는지 확인 필요'; say1 = `지난번에 보내다가 연결이 끊겨 ${r.fuStep}차 팔로우업이 나갔는지 확인되지 않았습니다. 또 보내기 전에 Gmail 보낸편지함에서 먼저 확인하세요.`; act = gmailFind(r, true, 'Gmail에서 확인') + btn('fu-one', 'send', `${r.fuStep}차 다시 보내기`); }
    } else if (a.k === 'bounce') {
      const gone = c.pk === 'left' || c.pk === 'mismatch', here = !gone && bncChecked(r);
      say1 = gone ? `이 주소로 보낸 메일이 돌아왔고, 담당자는 ${c.pk === 'left' ? '퇴사' : '업무 불일치'}로 기록돼 있습니다. 같은 회사의 다른 담당자를 찾으세요.` : '이 주소로 보낸 메일이 돌아왔습니다. 더 보내지 말고, 아직 그 회사에 다니는지부터 확인하세요.';
      if (here) { t = '새 이메일 주소 찾기'; say1 = '재직은 확인했으니 주소가 틀렸을 가능성이 큽니다. 새 주소를 찾아 시트의 이메일 칸을 바꾸고 발송 이력 칸을 비우면 다시 보낼 수 있습니다. 비우기 전에 그 글을 메모 시트에 옮겨 두세요.'; }
      act = here ? out('https://app.apollo.io/#/people?qKeywords=' + encodeURIComponent((adPlain(r.name) + ' ' + coName(r.company)).trim()), 'Apollo에서 이 사람 찾기', true) + sheet() + find() : (gone ? '' : job('재직 확인하기', true)) + find(gone) + gmailOpen(r, 'btn btn-sm', '보낸 메일 보기');
    } else if (a.k === 'record') {
      say1 = `시트에는 ${r.sheetOnly ? md(r.sheetOnly.date) + '에 ' : ''}보냈다고 적혀 있는데 Gmail 보낸편지함에는 없습니다.</span><ul class="nb-l"><li><b>보냈으면</b> 시트의 이메일 칸을 실제로 보낸 주소로 고칩니다</li><li><b>안 보냈으면</b> 시트의 발송 이력 칸에서 보냈다는 글을 지웁니다. 그러면 콜드메일을 보낼 수 있습니다</li></ul><span hidden>`;
      act = gFind(true) + sheet();
    } else if (a.k === 'send') {
      say1 = `${r.unv ? '재직은 확인했지만 이메일 주소는 확인되지 않아 반송될 수 있습니다.' : '재직과 이메일을 확인했습니다.'} ${r.draft ? 'Gmail에 써 둔 초안이 있습니다. 여기서 보내면 그 초안은 사라집니다.' : '내용을 보고 승인하면 나갑니다.'}`;
      const near = r.mates.map((x) => d.byId[x]).filter((m) => m && m.c.sent).map((m) => ({m, n: P.dayDiff(m.c.sent.date, d.today)})).sort((x, y) => x.n - y.n)[0], soon = near && near.n < 7;
      if (soon) say1 += ` <b class="nb-late">같은 회사 ${esc(adPlain(near.m.name))}에게 ${near.n <= 0 ? '오늘' : near.n === 1 ? '어제' : `${near.n}일 전에`} 보냈습니다.</b> 며칠 간격을 두고 보내는 편이 좋습니다.`;
      act = r.canSend ? btn('compose-one', 'send', '콜드메일 보내기', !soon) : `<span>${esc(koVal(sendBlocked(r)))}</span>${sheet()}`;
    } else if (a.k === 'verify' || (a.k === 'evaluate' && P.STAGES[r.cur].k === 'verify')) {
      if (who) { t = '재직 확인'; say1 = `${c.pk === 'pending_more' ? '정보가 서로 달라 한 번 더 확인해야 합니다. ' : ''}LinkedIn에서 지금도 ${esc(r.company)}에 다니는지 봅니다.${r.grade ? '' : ' 적합성 평가는 그다음입니다.'}`; act = job('재직 확인하기', true); }
      else { t = '담당자 찾기'; say1 = '회사만 등록돼 있습니다. 구매나 수입을 맡은 사람을 찾아 저장하세요.'; act = find(true) + out(liSearch(r.company), 'LinkedIn 회사 찾기'); }
    } else if (a.k === 'evaluate') {
      const no = P.fitWhyNot(r); say1 = no ? esc(koVal(no)) : '우리 제품과 맞는 회사인지 점수를 매깁니다. 제안된 점수를 보고 고칠 수 있습니다.';
      act = no ? sheet(true) : `<button class="btn btn-sm btn-primary" type="button" data-act="ge" data-m="pick" data-id="${esc(r.id)}">${icon('star')}적합성 평가하기</button>`;
    } else if (a.k === 'reveal') {
      const busy = adBusy('rv:' + r.id);
      if (r.masked && r.apolloId) { say1 = '재직은 확인했고 이메일 주소를 아직 안 열었습니다. 주소를 찾았을 때만 1크레딧이 들고, 누르면 한 번 더 묻습니다.'; act = `<button class="btn btn-sm btn-primary" type="button" data-act="pb-rv" data-id="${esc(r.id)}"${busy ? ' disabled' : ''}>${busy ? '<span class="spin"></span>여는 중' : '정보 열기 · 1크레딧'}</button>`; }
      else { say1 = '재직은 확인했고 이메일 주소를 아직 안 열었습니다. Apollo에서 이 사람을 찾아 이메일을 열고(1크레딧), 주소를 시트의 이메일 칸에 적으세요.'; act = out('https://app.apollo.io/#/people?qKeywords=' + encodeURIComponent((adPlain(r.name) + ' ' + coName(r.company)).trim()), 'Apollo에서 이 사람 찾기', true) + sheet(); }
    } else if (a.k === 'recheck') act = out('https://app.apollo.io/#/people?qKeywords=' + encodeURIComponent((adPlain(r.name) + ' ' + coName(r.company)).trim()), 'Apollo에서 주소 찾기', true) + sheet();
    else if (a.k === 'linkedin') {
      say1 = `쓸 수 있는 이메일이 없어 LinkedIn으로 연락합니다.${r.liKey ? ' 메시지를 복사해 드리고, 신청은 LinkedIn에서 직접 합니다.' : ' 프로필 주소를 찾아 시트에 적으면 신청할 수 있습니다.'}`;
      if (c.li === 'connected') { t = 'LinkedIn 메시지 보내기'; say1 = '1촌이 연결됐습니다. LinkedIn 메시지로 제품을 소개하세요.'; act = out(r.liKey ? r.linkedin : liPeople(r), 'LinkedIn 프로필 열기', true); }
      else if (r.liKey) act = `<button class="btn btn-sm btn-primary" type="button" data-act="bk-li" data-id="${esc(r.id)}">${icon('linkedin')}1촌 신청하기</button>`;
      else act = out(liPeople(r), 'LinkedIn에서 프로필 찾기', true) + sheet();
    } else if (a.k === 'replace') { t = '다른 담당자 찾기'; say1 = `이 담당자는 ${c.pk === 'left' ? '퇴사했습니다' : '지금 구매 업무를 맡고 있지 않습니다'}. 같은 회사에서 구매나 수입을 맡은 사람을 찾으세요.`; act = find(true) + out(liSearch(r.company), 'LinkedIn 회사 찾기'); }
    else if (a.k === 'wait') {
      if (c.sent) { t = '회신 대기'; say1 = fu && fu.win ? `${md(fu.win.from)}부터 ${fu.step}차 팔로우업을 보낼 수 있습니다. 그때까지는 할 일이 없습니다.` : '지금은 할 일이 없습니다.'; act = gmailOpen(r, 'btn btn-sm', '보낸 메일 보기'); }
      else { t = '1촌 수락 대기'; say1 = '1촌 신청을 보냈고 상대가 수락하기를 기다립니다.'; act = liLink(r, 'LinkedIn 프로필 열기'); }
    } else if (a.k === 'hold') { say1 += '. 지금은 할 일이 없습니다.'; act = r.grade === 'C' && !P.fitWhyNot(r) ? `<button class="btn btn-sm" type="button" data-act="ge" data-m="pick" data-id="${esc(r.id)}">${icon('star')}다시 평가</button>` : ''; }
    return `<section class="nextbox t-${tone}" aria-labelledby="h-next"><h2 class="sub" id="h-next">다음 할 일</h2><b class="nb-t">${esc(t)}</b><span>${say1}</span>${act ? `<div class="nb-a">${act}</div>` : ''}</section>`;
  }
  function sideHtml(r) {
    const d = S.data, bnc = r.c.sales === 'bounced', bAt = bnc && r.gm && r.gm.bounce && r.gm.bounce.at;
    const contact = `<section class="card"><h2>연락처</h2><dl class="kv">
      <dt>이메일</dt><dd>${r.emailOk ? copyline(r.email) + (bnc ? `<span class="pill bad">${icon('alert')}반송됨${bAt ? ' ' + md(bAt.slice(0, 10)) : ''}</span>` : '') + (isUnvMail(r) ? `<span class="pill warn unv-p" data-tip="${esc(UNV_TIP)}">${icon('alert')}확인 안 된 주소 · 반송될 수 있음</span>` : '') + (r.freeMail ? FREE_T : '') : `<span class="muted">${esc(noMail(r))}${r.c.li !== 'nourl' && ['noemail', 'oldco', 'notfound'].includes(r.c.mk) ? ' · LinkedIn으로 연락' : ''}</span>`}</dd>
      <dt>LinkedIn</dt><dd>${r.liKey ? `<span class="copyline"><a class="val" href="${esc(r.linkedin)}" target="_blank" rel="noopener noreferrer">${esc(r.liKey)}</a><button class="copy" data-act="copy" data-text="${esc(r.linkedin)}" aria-label="LinkedIn 주소 복사">복사</button></span>` : '<span class="muted">프로필 URL 없음</span>'}</dd>
      <dt>직책</dt><dd>${esc(r.title || '—')}</dd><dt>국가</dt><dd>${esc(ctKo(r) || '—')}</dd></dl></section>`;
    const company = `<section class="card"><h2>회사</h2><dl class="kv"><dt>회사</dt><dd>${esc(r.company)}</dd><dt>회사 소개</dt><dd>${esc(discIntro(r) || '—')}${discDate(r) ? `<div class="sub muted">${esc((DISC_SRC.find((x) => x[0] === discSrc(r)) || [0, '발굴'])[1])} · ${esc(discDate(r))} 저장</div>` : ''}</dd><dt>취급 품목</dt><dd>${esc(r.handles || '—')}</dd>
      <dt>추천 제품</dt><dd><span class="tagrow">${prodTags(r)}</span></dd></dl>${krBox(r)}</section>`;
    const memo = memoHits(r);
    const memoHtml = memo.length ? `<section class="card"><h2>메모 시트 기록 ${memo.length}건</h2><ul class="memo-l">${memo.slice(0, 6).map((e) => `<li><span><span class="due">${esc(e.date || '날짜 없음')}</span></span><span>${esc(e.text.length > 240 ? e.text.slice(0, 240) + '…' : e.text)}</span></li>`).join('')}</ul></section>` : '';
    return (String(r.name || '').trim() ? contact : '') + company + memoHtml;
  }
  // 맨 아래: 시트에 적힌 그대로
  const rawHtml = (r) => `<details class="quiet"><summary>시트 원본 값 (${esc(r.label)} · ${r.row}행)</summary><dl class="raw">${r.raw.map(([h, v]) => `<dt>${esc(h)}</dt><dd>${esc(v)}</dd>`).join('')}</dl></details>`;
  // 진행 기록 아래: 회사 담당자
  function teamHtml(r) {
    const d = S.data;
    // 회사 담당자: 같은 회사(회사 키) 행을 전화번호부처럼 · 가린 이름은 여기서 정보 열기
    const coRows = [r].concat(r.mates.map((id) => d.byId[id]).filter(Boolean));
    const team = coRows.filter((m) => String(m.name || '').trim()).sort(rank), dom = coRows.map(discDomain).find(Boolean) || '';
    // 지금 보는 담당자를 맨 위에. 목록이 왼쪽 진행 칸보다 길면 fitTeam 이 뒤쪽을 접고 ‘모두 보기’(#/team/<id>)를 보여 줍니다
    const side = team.filter((m) => m.id === r.id).concat(team.filter((m) => m.id !== r.id));
    const matesHtml = `<section class="card" id="team-card"><h2>회사 담당자${team.length ? ` ${team.length}명` : ''}</h2>${team.length ? `<ul class="pb pb-side">${side.map((m) => pbRow(m, r.id)).join('')}</ul>
      <a class="more team-more" href="#/team/${encodeURIComponent(r.id)}" hidden>담당자 ${team.length}명 모두 보기 →</a>` : `<p class="sub">아직 담당자가 없습니다. ‘다음 할 일’에서 찾아 저장하면 여기에 모입니다.</p>${dom ? `<p><a class="link" href="https://${esc(dom)}" target="_blank" rel="noopener noreferrer">회사 홈페이지 ↗</a></p>` : ''}`}
      ${team.length ? coFindBtns(r.company, dom, false) : ''}${team.length > 1 ? '<p class="sub">같은 회사에 짧은 기간 여러 번 연락하지 않도록 발송 간격을 확인합니다.</p>' : ''}</section>`;
    return matesHtml;
  }
  // 회사 담당자 칸 길이 맞추기: 두 칸으로 놓일 때는 오른쪽 칸이 왼쪽 진행 칸보다 길어지지 않을 만큼만(최소 3명), 한 칸일 때는 5명
  const TEAM_MIN = 2, TEAM_ONECOL = 5;
  function fitTeam() {
    const card = $('#team-card'), main = $('.bd-r'), aside = $('.bd-l'); // 담당자가 든 왼쪽 칸이 오른쪽 칸보다 길어지지 않게
    if (!card || !main || !aside) return;
    const items = [...card.querySelectorAll('.pb-side > .pb-r')], more = card.querySelector('.team-more');
    items.forEach((li) => { li.hidden = false; });
    if (more) more.hidden = true;
    if (items.length <= TEAM_MIN) return;
    let shown = items.length;
    const hide = () => { items[--shown].hidden = true; };
    if (aside.offsetLeft === main.offsetLeft) { while (shown > TEAM_ONECOL) hide(); }
    else { while (shown > TEAM_MIN && aside.offsetHeight > main.offsetHeight) hide(); }
    if (shown < items.length && more) { more.hidden = false; more.textContent = `담당자 ${items.length}명 모두 보기 (${items.length - shown}명 더) →`; }
  }
  // 회사 담당자 전체 (#/team/<바이어 id>): 상세 오른쪽 칸에서 접힌 사람까지 모두
  function renderTeam(id) {
    const d = S.data, r = d.byId[id];
    if (!r) { location.hash = '#/'; return; }
    setPage('buyer');
    document.title = `${r.company} 담당자 · ` + document.title;
    const coRows = [r].concat(r.mates.map((x) => d.byId[x]).filter(Boolean));
    const team = coRows.filter((m) => String(m.name || '').trim()).sort(rank), dom = coRows.map(discDomain).find(Boolean) || '';
    $('#main').innerHTML = `<nav class="crumb" aria-label="이동"><a class="btn btn-sm" href="${buyerHref(r.id)}">← ${esc(adPlain(r.name) || r.company)} 상세</a></nav>
      <section class="page-head"><div><h1>${esc(r.company)} <span class="muted">담당자 ${fmt(team.length)}명</span></h1><p class="lede">같은 회사로 시트에 저장한 담당자 전체입니다. 이름을 누르면 그 사람 상세로 갑니다. 같은 회사에 짧은 기간 여러 번 연락하지 않도록 발송 간격을 확인합니다.</p></div></section>
      <section class="card"><ul class="pb pb-side">${team.map((m) => pbRow(m, r.id)).join('')}</ul>${coFindBtns(r.company, dom, false)}</section>`;
    window.scrollTo(0, 0);
  }
  /* ---------- 수출 준비: 바이어 나라의 통관 기준 (v39) ----------
     회신이 온 바이어(P.REPLY_SALES) 상세 아래에만 나옵니다. aT CSV 3종을 브라우저에서 읽어(P.cusClean) 숨김 탭에 넣고, 그 나라 줄만 받아 보여 줍니다.
     통관 사례는 이미 있는 자료(CaseData, 수출 정보 › 통관 문제)가 기본이고, 새 CSV 를 넣으면 그 파일의 건별 사례로 바뀝니다.
     라벨 표시 기준과 호주 원재료 판정은 이미 있는 화면으로 보냅니다. */
  const cusState = () => S.cus || (S.cus = {got: {}, all: {}, food: '', busy: null, err: {}, note: {}, open: false});
  const cusMeta = (k) => ((S.data.api || {}).cusMeta || {})[k] || null;
  const cusOn = (r) => P.REPLY_SALES.includes(r.c.sales);
  const cusWeb = (k) => `https://www.data.go.kr/data/${P.CUS[k].id}/fileData.do`;
  const cusName = (s) => (s === 'CODEX' ? 'CODEX(국제식품규격)' : s === 'GCC' ? '걸프협력회의(GCC)' : s === 'EAEU' ? '유라시아경제연합' : s === 'EU' ? '유럽연합' : koCountry(s));
  const cusKey = (c) => c + '|' + cusState().food;
  async function cusLoad(c, force) {
    const x = cusState(), api = S.data.api || {}, k = cusKey(c), t = x.got[k];
    if (!cusMeta('case')) exLoadCases(force); // 넣은 사례 파일이 없으면 이미 있는 사례 요약
    if (!api.cus || !['add', 'res', 'case'].some(cusMeta) || (t && !force)) return;
    x.got[k] = {loading: true};
    if (force) cusPaint();
    try { x.got[k] = {data: await apiGet(Object.assign({action: 'cus', ctry: c}, x.food ? {food: x.food} : {}))}; } catch (e) { x.got[k] = {err: e.message || String(e)}; }
    cusPaint();
  }
  function cusPaint() {
    const el = $('#cus-card'), r = el && S.page === 'buyer' && S.data.byId[el.dataset.id];
    if (!r) return;
    const a = document.activeElement, id = a && el.contains(a) ? a.id : '';
    el.innerHTML = cusInner(r);
    if (id && $('#' + id)) $('#' + id).focus({preventScroll: true});
  }
  const cusHtml = (r) => (cusOn(r) ? `<section class="cus" id="cus-card" data-id="${esc(r.id)}" aria-labelledby="h-cus">${cusInner(r)}</section>` : '');
  function cusInner(r) {
    const c = isoOf(r), x = cusState(), api = S.data.api || {}, ok = /^[A-Z]{2}$/.test(c), t = x.got[cusKey(c)] || {}, d = t.data, any = ['add', 'res', 'case'].some(cusMeta);
    const links = ok ? [laOf(c) ? `<a class="link" href="#/export/customs/label/${laOf(c)}">라벨링 규정</a>` : '', c === 'AU' ? '<a class="link" href="#/export/au/ing">호주 원재료 점검</a>' : ''].filter(Boolean).join('') : '';
    const head = `<div class="cus-h"><div><h2 id="h-cus">수출 준비 <span class="cus-c">${ok ? ccFlag(c) + esc(koCountry(c)) : ''} 통관 기준</span></h2><p class="sub">회신이 온 바이어에게만 보입니다. 샘플이나 견적을 보내기 전에 그 나라 기준과 거부 사례를 확인하세요.</p></div>${links ? `<nav class="cus-n" aria-label="이 나라의 다른 규정 화면">${links}</nav>` : ''}</div>`;
    if (!ok) return `${head}<div class="pnl"><p class="nil">시트의 국가 칸(${esc(r.countryRaw || '빈 칸')})으로 나라를 알 수 없어 기준을 찾지 못했습니다. 국가 칸을 고치면 나옵니다.</p></div>`;
    let std = '';
    if (t.err) std = `<div class="pnl"><p class="nil" role="alert">기준을 불러오지 못했습니다: ${esc(t.err)} <button type="button" class="lk" id="cus-re" data-act="cus-retry" data-c="${c}">다시 시도</button></p></div>`;
    else if (cusMeta('add') || cusMeta('res')) std = d ? cusStdHtml(c, d) : `<div class="pnl"><p class="nil" aria-busy="true"><span class="spin"></span> 시트에서 ${esc(koCountry(c))} 기준을 찾는 중…</p></div>`;
    else if (api.cus) std = `<div class="pnl cus-no"><p>${icon('alert')}<span><b>첨가물·유해물질 기준은 아직 넣지 않았습니다.</b> 지금은 통관 거부 사례 자료만 있습니다.</span></p><button class="lk" type="button" id="cus-put" data-act="cus-put">넣는 곳으로${icon('chev')}</button></div>`;
    return `${head}${std}${cusCaseHtml(c, d, t)}${cusFileHtml(api, any)}`;
  }
  function cusStdHtml(c, d) {
    const near = d.foods.filter((f) => f[2]), rest = d.foods.filter((f) => !f[2]), opt = ([f, n]) => `<option value="${esc(f)}"${f === d.food ? ' selected' : ''}>${esc(f)} (${fmt(n)})</option>`;
    const sel = d.foods.length ? `<div class="cus-f"><label for="cus-food">식품유형</label><select id="cus-food" class="hm-in">${d.food ? '' : '<option value="" selected>골라 주세요</option>'}${near.length ? `<optgroup label="우리 제품과 가까운 유형">${near.map(opt).join('')}</optgroup><optgroup label="그 밖의 유형">${rest.map(opt).join('')}</optgroup>` : rest.map(opt).join('')}</select><span class="sub">품목제조보고서에 적힌 식품유형과 같은지 확인하세요.</span></div>` : '';
    return `${sel}<div class="cus-g">${cusTable('add', c, d)}${cusTable('res', c, d)}</div>`;
  }
  function cusTable(k, c, d) {
    const o = d[k], x = cusState(), m = cusMeta(k), id = 'cus-t-' + k;
    if (!o) return `<section aria-labelledby="${id}">${secH(id, P.CUS[k].ko)}<div class="pnl"><p class="nil">아직 파일을 넣지 않았습니다. 아래 ‘기준 자료 넣기’에서 올릴 수 있습니다.</p></div></section>`;
    const list = x.all[k] ? o.rows : o.rows.slice(0, 8);
    const nil = !o.any ? `이 파일에는 ${esc(koCountry(c))} 기준이 없습니다. 기준이 없다는 뜻은 아니니 수입사에 확인하세요.` : d.food ? `‘${esc(d.food)}’에 해당하는 줄이 없습니다. 다른 식품유형을 골라 보세요.` : '위에서 식품유형을 고르면 나옵니다.';
    return `<section aria-labelledby="${id}">${secH(id, P.CUS[k].ko, o.total ? `<span class="sub">${fmt(o.total)}줄</span>` : '')}<div class="pnl">${o.ref && o.total ? `<p class="cus-w">${icon('alert')}<span>파일에 ${esc(koCountry(c))} 기준이 없어 국제 기준(CODEX)을 참고로 보여 줍니다.</span></p>` : ''}${list.length ? `<table class="cus-t"><thead><tr><th scope="col">물질</th><th scope="col">기준</th></tr></thead><tbody>${list.map((r) => `<tr><th scope="row"><b>${esc(r.name)}</b>${r.local || r.s !== c || r.kind ? `<small>${[r.s !== c ? esc(cusName(r.s)) : '', /^(식품)?첨가물$|^유해물질$/.test(r.kind) ? '' : esc(r.kind), esc(r.local)].filter(Boolean).join(' · ')}</small>` : ''}</th><td><span>${esc(r.limit)}</span>${r.note ? `<small>${esc(r.note)}</small>` : ''}</td></tr>`).join('')}</tbody></table>` : `<p class="nil">${nil}</p>`}
      ${o.rows.length > 8 ? `<div class="ht-f"><span>${fmt(o.total)}줄 중 ${fmt(list.length)}줄${x.all[k] && o.total > o.rows.length ? ' · 전체는 시트 숨김 탭에 있습니다' : ''}</span><button type="button" class="lk" id="cus-all-${k}" data-act="cus-all" data-k="${k}" aria-expanded="${!!x.all[k]}">${x.all[k] ? '접기' : '더 보기'}${icon(x.all[k] ? 'up' : 'down')}</button></div>` : ''}
      <p class="cus-s">${esc(P.CUS[k].ko)} (aT)${m && m.date ? ` · 파일 날짜 ${esc(m.date)}` : ''}${m && m.at ? ` · ${esc(String(m.at).slice(0, 10))}에 넣음` : ''}</p></div></section>`;
  }
  function cusCaseHtml(c, d, t) {
    const x = cusState(), id = 'cus-t-case', up = cusMeta('case'), link = `<a class="lk" href="#/export/hs/190120/cases">품목별로 보기${icon('chev')}</a>`, n = koCountry(c);
    if (up) {
      if (t.err) return '';
      const o = d && d.cases;
      if (!o) return `<section aria-labelledby="${id}">${secH(id, '통관 거부 사례', link)}<div class="pnl"><p class="nil" aria-busy="true"><span class="spin"></span> 사례를 찾는 중…</p></div></section>`;
      const list = x.all.case ? o.rows : o.rows.slice(0, 6);
      return `<section aria-labelledby="${id}">${secH(id, `${o.ymOk ? '최근 ' : ''}통관 거부 사례${o.total ? `<span class="pill">${fmt(o.total)}건</span>` : ''}`, link)}<div class="pnl">${o.total ? `<p class="cus-k">한국산 <b>${fmt(o.kr)}건</b> · 우리 제품과 가까운 품목 <b>${fmt(o.near)}건</b>을 먼저 보여 줍니다.${o.ymOk ? '' : ' 파일의 발생연월이 자료 기간과 맞지 않아 날짜는 보여 주지 않습니다.'}</p>
        <ul class="xl xkc">${list.map((r) => `<li><span class="xl-t"><b>${esc(r.why)}</b><small>${[o.ymOk && r.ym ? esc(r.ym) : '', r.s !== c ? esc(cusName(r.s)) : '', esc(r.item), esc(r.place)].filter(Boolean).join(' · ')}</small></span>${r.kr ? '<span class="bdg b-now">한국산</span>' : ''}<span class="bdg">${esc(r.act || '조치 미상')}</span></li>`).join('')}</ul>` : `<p class="nil">넣은 파일에 ${esc(n)}의 거부 사례가 없습니다.</p>`}
        ${o.rows.length > 6 ? `<div class="ht-f"><span>${fmt(o.total)}건 중 ${fmt(list.length)}건</span><button type="button" class="lk" id="cus-all-case" data-act="cus-all" data-k="case" aria-expanded="${!!x.all.case}">${x.all.case ? '접기' : '더 보기'}${icon(x.all.case ? 'up' : 'down')}</button></div>` : ''}<p class="cus-s">농식품 통관문제 사례 (aT)${up.date ? ` · 파일 날짜 ${esc(up.date)}` : ''}</p></div></section>`;
    }
    // 이미 있는 사례 요약(CaseData): 이 나라의 이유별 건수와 한국산 원문
    const e = exState(), cd = e.cases;
    if (!cd) return `<section aria-labelledby="${id}">${secH(id, '통관 거부 사례', link)}<div class="pnl"><p class="nil"${e.caseErr ? '' : ' aria-busy="true"'}>${e.caseErr ? '사례를 불러오지 못했습니다: ' + esc(e.caseErr) : '<span class="spin"></span> 사례를 찾는 중…'}</p></div></section>`;
    const on = cd.ctry.map((q) => q === c || (q === 'EU' && LB_EU.includes(c))), why = new Map(); let tot = 0;
    cd.rows.forEach(([, j, k, m]) => { if (on[j]) { tot += m; why.set(k, (why.get(k) || 0) + m); } });
    const near = (q) => /베이커리 믹스|가루|반죽/.test(exItName(cd.items[q[0]][0])), kr = cd.kr.filter((q) => on[q[1]]).sort((a, b) => near(b) - near(a)), krN = kr.reduce((a, q) => a + q[5], 0), top = exWhyTop(why).slice(0, 5);
    return `<section aria-labelledby="${id}">${secH(id, `통관 거부 사례${tot ? `<span class="pill">${fmt(tot)}건</span>` : ''}`, link)}<div class="pnl">${tot || kr.length ? `<p class="cus-k">가공식품 전체 기준입니다.${kr.some(near) ? ' 믹스·가루 품목을 먼저 보여 줍니다.' : kr.length ? ' 믹스·가루 품목의 사례는 없습니다.' : ''} 많은 이유: ${top.map(([k, m]) => `${esc(exWhyName(cd, k))} <b>${fmt(m)}건</b>`).join(', ')}</p>${kr.length ? `${kr.some(near) ? '' : `<details class="more-d cus-d"><summary>다른 품목의 한국산 사례 ${fmt(krN)}건 보기</summary>`}<ul class="xl xkc">${kr.slice(0, 5).map((q) => `<li><span class="xl-t"><b>${esc(exWhyName(cd, q[2]))}${q[5] > 1 ? ` <span class="tn">${fmt(q[5])}건</span>` : ''}</b>${q[3] ? `<span class="xkc-o">${esc(q[3])}</span>` : ''}<small>${esc(exItName(cd.items[q[0]][0]))}</small></span><span class="bdg b-now">한국산</span><span class="bdg">${esc(q[4] || '조치 미상')}</span></li>`).join('')}</ul>${kr.some(near) ? '' : '</details>'}` : ''}` : `<p class="nil">${esc(n)}의 거부 사례가 자료에 없습니다.</p>`}<p class="cus-s">농식품 통관문제 사례 (aT, ${esc(cd.period)})${krN > 5 ? ` · 한국산 ${fmt(krN)}건` : ''} · 건별 날짜는 원본을 믿기 어려워 보여 주지 않습니다</p></div></section>`;
  }
  function cusFileHtml(api, any) {
    const x = cusState(), b = x.busy;
    if (!api.cus) return `<p class="sub cus-old">식품첨가물·유해물질 기준은 Apps Script를 39 버전으로 올리면 넣을 수 있습니다.</p>`;
    return `<details class="quiet cus-u"${x.open || b ? ' open' : ''}><summary>기준 자료 넣기</summary><p class="sub">공공데이터포털에서 받은 파일(.zip, .csv)을 압축을 풀지 않고 그대로 고르면 시트 숨김 탭에 저장됩니다. 새로 넣으면 그 자료만 바뀌고, 넣다가 끊기면 예전 자료가 남습니다.</p>
      <ul class="cus-l">${['add', 'res', 'case'].map((k) => { const m = cusMeta(k), on = b && b.k === k; return `<li><div><b>${P.CUS[k].ko}</b><small>${m ? `${fmt(m.rows)}줄 · ${fmt(m.ctrys)}개 나라·기구${m.date ? ` · 파일 날짜 ${esc(m.date)}` : ''}` : k === 'case' ? '넣지 않아도 이미 있는 요약을 보여 줍니다' : '아직 넣지 않음'}</small></div><a class="link" href="${cusWeb(k)}" target="_blank" rel="noopener noreferrer">파일 받기 ↗</a>
        ${on ? `<span class="sub" role="status" id="cus-st"><span class="spin"></span> ${esc(b.msg)}</span>` : `<label class="btn btn-sm${b ? ' disabled' : ''}">${m ? '새 파일로 바꾸기' : '파일 고르기'}<input type="file" class="sr cus-in" id="cus-in-${k}" data-k="${k}" accept=".csv,.zip,text/csv,application/zip"${b ? ' disabled' : ''} aria-label="${P.CUS[k].ko} 파일 고르기"></label>`}
        ${x.err[k] ? `<p class="cus-e" role="alert">${esc(x.err[k])}</p>` : x.note[k] ? `<p class="cus-ok" role="status">${esc(x.note[k])}</p>` : ''}</li>`; }).join('')}</ul></details>`;
  }
  // 받은 파일(zip 안의 csv 또는 csv)을 조금씩 풀어 한 줄씩 P.cusReader 로. 식품첨가물 실제 파일은 풀면 124MB·101만 줄이라 통째로 올리지 않습니다
  async function cusRead(k, file, onProg) {
    const sig = new Uint8Array(await file.slice(0, 4).arrayBuffer());
    let stream = file.stream(), size = file.size;
    if (sig[0] === 0x50 && sig[1] === 0x4b) {
      const ent = (await zipEntries(file)).filter((e) => /\.csv$/i.test(e.name)).sort((a, b) => b.size - a.size)[0];
      if (!ent) throw new Error('압축 파일 안에 csv 파일이 없습니다. 포털에서 받은 파일이 맞는지 확인해 주세요.');
      stream = await zipStream(file, ent); size = ent.size;
    }
    const rd = P.cusReader(k, {file: file.name}), reader = stream.getReader(), quotes = (s) => { let n = 0; for (let i = s.indexOf('"'); i >= 0; i = s.indexOf('"', i + 1)) n++; return n; };
    let dec = null, buf = '', open = '', read = 0, rows = 0, last = 0, first = true;
    const line = (l) => {
      if (open) l = open + '\n' + l;
      // 따옴표 안에서 줄이 바뀐 칸은 다음 줄과 이음
      if (l.includes('"') && quotes(l) % 2) { if (l.length > 1e5) throw new Error('따옴표가 닫히지 않은 줄이 있어 읽지 못했습니다. 포털에서 다시 받아 주세요.'); open = l; return; }
      open = '';
      if (l.endsWith('\r')) l = l.slice(0, -1);
      const r = csvRow(l);
      if (r.some((c) => c.trim())) { rd.add(r); rows++; }
    };
    const text = (s) => {
      if (first && s) { first = false; s = s.replace(/^\ufeff/, ''); if (/^\s*<(!doctype|html|\?xml)/i.test(s)) throw new Error('CSV가 아니라 웹 페이지가 저장된 파일입니다. 포털에서 다시 받아 주세요.'); }
      const parts = (buf + s).split('\n'); buf = parts.pop(); parts.forEach(line);
    };
    try {
      for (;;) {
        const {value, done} = await reader.read();
        if (done) break;
        read += value.byteLength;
        // 포털 CSV 는 UTF-8 또는 CP949. 첫 조각(머리글에 한글이 있음)으로 가림
        if (!dec) { try { new TextDecoder('utf-8', {fatal: true}).decode(value, {stream: true}); dec = new TextDecoder('utf-8'); } catch (e) { dec = new TextDecoder('euc-kr'); } }
        text(dec.decode(value, {stream: true}));
        const now = Date.now();
        if (now - last > 250) { last = now; onProg(size ? Math.min(read / size, 1) : 0, rows); await new Promise((ok) => setTimeout(ok)); }
      }
      if (dec) text(dec.decode());
      if (buf) line(buf);
      if (open) throw new Error('따옴표가 닫히지 않은 줄이 있어 읽지 못했습니다. 포털에서 다시 받아 주세요.');
      return rd.end();
    } catch (e) { reader.cancel().catch(() => {}); throw e; }
  }
  async function cusImport(k, file) {
    const x = cusState(); if (!file || x.busy || !P.CUS[k]) return;
    const st = (msg) => { x.busy = {k, msg}; const el = $('#cus-st'); if (el) el.innerHTML = `<span class="spin"></span> ${esc(msg)}`; else cusPaint(); };
    x.err[k] = ''; x.note[k] = ''; x.open = true; st('파일 읽는 중…');
    try {
      if (!/\.(csv|zip)$/i.test(file.name)) throw new Error('포털에서 받은 파일(.zip 또는 .csv)만 넣을 수 있습니다. 엑셀로 저장했다면 ‘CSV UTF-8’로 다시 저장해 주세요.');
      const c = await cusRead(k, file, (p, n) => st(`파일 읽는 중 ${Math.round(p * 100)}% · ${fmt(n)}줄`)), PART = 4000, n = Math.ceil(c.recs.length / PART); let r = null;
      for (let i = 0; i < n; i++) {
        st(`시트에 넣는 중 ${i + 1}/${n} · ${fmt(c.recs.length)}줄`);
        r = await apiPost({action: 'cusImport', kind: k, part: i, at: i * PART, last: i === n - 1, total: c.recs.length, all: c.all, date: c.date, file: file.name, ymOk: !!c.ymOk, recs: c.recs.slice(i * PART, (i + 1) * PART)}, '예전에 넣은 자료는 그대로 있습니다. 다시 넣어 주세요.');
      }
      if (S.data.api) S.data.api.cusMeta = r.meta;
      x.got = {}; x.all = {};
      x.note[k] = [`${fmt(c.recs.length)}줄을 넣었습니다.`, c.over ? `전체 ${fmt(c.all)}줄이 한도를 넘어 우리 제품과 가까운 식품유형만 남겼습니다.` : '', c.other ? `섞여 있던 유해물질 ${fmt(c.other)}줄은 뺐습니다. 유해물질 파일을 따로 넣어 주세요.` : '', c.home ? `대한민국 ${fmt(c.home)}줄은 수출국이 아니어서 뺐습니다.` : '', c.lost.length ? `나라를 알아보지 못해 뺀 줄 ${fmt(c.lost.reduce((a, q) => a + q[1], 0))}줄: ${c.lost.slice(0, 5).map(([q]) => q || '빈 칸').join(', ')}.` : '', c.blank ? `필요한 칸이 비어 뺀 줄 ${fmt(c.blank)}줄.` : '', `읽은 열: ${c.cols.map(([a, q]) => (a === q ? a : `${a}(${q})`)).join(', ')}.`, c.rest.length ? `비고에 붙인 열: ${c.rest.join(', ')}.` : ''].filter(Boolean).join(' ');
      toast(`${P.CUS[k].ko} ${fmt(c.recs.length)}줄을 넣었습니다`);
    } catch (e) { x.err[k] = '넣지 못했습니다. ' + (e.message || String(e)); if (S.page !== 'buyer') toast(x.err[k], true); }
    x.busy = null; cusPaint();
    const el = $('#cus-card'), row = el && S.page === 'buyer' && S.data.byId[el.dataset.id];
    if (row && /^[A-Z]{2}$/.test(isoOf(row))) cusLoad(isoOf(row));
  }
  const cusPick = (t) => { const f = t.files && t.files[0], k = t.dataset.k; t.value = ''; cusImport(k, f); };
  // 파일 창이 열려 있는 동안 칸을 다시 그리면 버튼이 새것으로 바뀌어 고른 파일이 사라지므로, 누른 버튼에 직접 걸어 둠
  document.addEventListener('click', (e) => { const t = e.target; if (t.classList && t.classList.contains('cus-in')) t.onchange = () => cusPick(t); });
  document.addEventListener('change', (e) => {
    const t = e.target;
    if (t.classList && t.classList.contains('cus-in')) cusPick(t);
    else if (t.id === 'cus-food') { const el = $('#cus-card'), r = el && S.data.byId[el.dataset.id], x = cusState(); x.food = t.value; x.all = {}; if (r) { cusLoad(isoOf(r)); cusPaint(); } }
  });
  document.addEventListener('toggle', (e) => { if (e.target.classList && e.target.classList.contains('cus-u')) cusState().open = e.target.open; }, true);

  function memoHits(r) {
    const nm = r.name.replace(/\(.*?\)/g, '').trim(), co = r.company.replace(/\(.*?\)/g, '').trim().toLowerCase();
    return S.data.memo.entries.filter((e) => (nm.length >= 4 && e.text.includes(nm)) || (co.length >= 4 && e.text.toLowerCase().includes(co))).reverse();
  }


  /* ---------- 발굴: 영국(HMRC) · 캐나다(CID) 수입사 ---------- */
  // 서버(Apps Script)가 공개 자료를 대신 읽습니다(HMRC API는 브라우저 직접 호출을 막고, CID는 웹 보고서). 찾은 회사는 시트의 후보 탭·바이어 탭에 추가합니다.
  const HM_ASIA = 'asia, oriental, orient, korea, japan, china, chinese, thai, viet, wing yip, loon fung, see woo, tazaki, sushi, noodle, kimchi, seoul, tokyo, far east, philippine, indo';
  // 이름 옆 표시. 저장된 회사는 왼쪽 ‘저장됨’이 이미 말하므로 여기서는 후보 탭에 있는 것만 알립니다
  const hmCand = (t) => (t.status === 'candidate' ? ` <span class="pill"${t.match ? ` data-tip="${esc(t.match)}"` : ''}>후보 탭에 있음</span>` : '');
  // 결과 제목 아래 한 줄: 몇 곳이고 그중 새 회사가 몇 곳인지. 조건·기준은 접어 둡니다
  const hmSum = (r, n) => [`${fmt(r.traders.length)}곳`, n.buyer || n.candidate ? `새 회사 ${fmt(n.new)}곳` : '', n.candidate ? `후보 탭 ${fmt(n.candidate)}곳` : ''].filter(Boolean).join(' · ');
  const hmHow = (lines) => `<details class="more-d hm-about hm-how"><summary>찾은 조건과 기준</summary><ul>${lines.filter(Boolean).map((x) => `<li>${x}</li>`).join('')}</ul></details>`;

  /* 국기: 윈도우는 국기 이모지(🇬🇧)를 'GB' 글자로 보여 주므로 작은 SVG 로 그립니다 (30×20, 단순화) */
  const starPts = (x, y, r, n, k) => Array.from({length: n * 2}, (_, i) => { const a = Math.PI * i / n - Math.PI / 2, d = i % 2 ? r * k : r; return (x + d * Math.cos(a)).toFixed(2) + ',' + (y + d * Math.sin(a)).toFixed(2); }).join(' ');
  const flagSvg = (label, body) => `<svg class="flag" viewBox="0 0 30 20" width="21" height="14" role="img" aria-label="${label}"><title>${label}</title>${body}</svg>`;
  const FLAG = {
    gb: flagSvg('영국', '<rect width="30" height="20" fill="#012169"/><path d="M0 0L30 20M30 0L0 20" stroke="#fff" stroke-width="4"/><path d="M0 0L30 20M30 0L0 20" stroke="#C8102E" stroke-width="1.6"/><path d="M15 0V20M0 10H30" stroke="#fff" stroke-width="6"/><path d="M15 0V20M0 10H30" stroke="#C8102E" stroke-width="3.4"/>'),
    ca: flagSvg('캐나다', '<rect width="30" height="20" fill="#fff"/><rect width="7.5" height="20" fill="#D80621"/><rect x="22.5" width="7.5" height="20" fill="#D80621"/><path d="M15 3.2l1.1 2.2 1.3-.6-.5 3 1.9-2 .4 1.1 2-.4-.7 2.1.9.4-3 2.4.3 1.1-3.1-.4V16h-.6v-3.9l-3.1.4.3-1.1-3-2.4.9-.4-.7-2.1 2 .4.4-1.1 1.9 2-.5-3 1.3.6z" fill="#D80621"/>'),
    co: flagSvg('콜롬비아', '<rect width="30" height="20" fill="#CE1126"/><rect width="30" height="15" fill="#003893"/><rect width="30" height="10" fill="#FCD116"/>'),
    uy: flagSvg('우루과이', '<rect width="30" height="20" fill="#fff"/><path d="M0 3.3h30M0 7.8h30M0 12.2h30M0 16.7h30" stroke="#0038A8" stroke-width="2.2"/><rect width="11" height="11" fill="#fff"/><circle cx="5.5" cy="5.5" r="3.3" fill="#FCD116" stroke="#7B3F00" stroke-width=".3"/>'),
    tw: flagSvg('대만', '<rect width="30" height="20" fill="#FE0000"/><rect width="15" height="10" fill="#000095"/><circle cx="7.5" cy="5" r="2.6" fill="#fff"/>'),
    jp: flagSvg('일본', '<rect width="30" height="20" fill="#fff" stroke="#d0d4dc" stroke-width=".6"/><circle cx="15" cy="10" r="6" fill="#BC002D"/>'),
    hk: flagSvg('홍콩', '<rect width="30" height="20" fill="#DE2910"/><g fill="#fff">' + [0, 72, 144, 216, 288].map((a) => `<ellipse cx="15" cy="6.6" rx="1.6" ry="3.4" transform="rotate(${a} 15 10)"/>`).join('') + '</g>'),
    ph: flagSvg('필리핀', '<rect width="30" height="10" fill="#0038A8"/><rect y="10" width="30" height="10" fill="#CE1126"/><path d="M0 0L17.3 10L0 20z" fill="#fff"/><circle cx="5.8" cy="10" r="2.2" fill="#FCD116"/>'),
    au: flagSvg('호주', '<rect width="30" height="20" fill="#012169"/><path d="M0 0L15 10M15 0L0 10" stroke="#fff" stroke-width="2"/><path d="M0 0L15 10M15 0L0 10" stroke="#C8102E" stroke-width=".8"/><path d="M7.5 0V10M0 5H15" stroke="#fff" stroke-width="3"/><path d="M7.5 0V10M0 5H15" stroke="#C8102E" stroke-width="1.7"/>'
      + [[7.5, 15, 2.2, 7], [22.5, 4, 1.1, 7], [19, 9, 1.1, 7], [25.5, 8, 1.1, 7], [22.5, 16, 1.1, 7], [24, 11.5, .6, 5]].map(([x, y, r, n]) => `<polygon fill="#fff" points="${starPts(x, y, r, n, .45)}"/>`).join('')),
    us: flagSvg('미국', '<rect width="30" height="20" fill="#fff"/>' + Array.from({length: 7}, (_, i) => `<rect y="${(i * 2 * 20 / 13).toFixed(2)}" width="30" height="${(20 / 13).toFixed(2)}" fill="#B22234"/>`).join('')
      + '<rect width="12" height="10.77" fill="#3C3B6E"/><g fill="#fff">' + Array.from({length: 20}, (_, i) => `<circle cx="${(1.3 + (i % 5) * 2.35 + (Math.floor(i / 5) % 2) * 1.1).toFixed(2)}" cy="${(1.4 + Math.floor(i / 5) * 2.5).toFixed(2)}" r=".45"/>`).join('') + '</g>'),
    nz: flagSvg('뉴질랜드', '<rect width="30" height="20" fill="#012169"/><path d="M0 0L15 10M15 0L0 10" stroke="#fff" stroke-width="2"/><path d="M0 0L15 10M15 0L0 10" stroke="#C8102E" stroke-width=".8"/><path d="M7.5 0V10M0 5H15" stroke="#fff" stroke-width="3"/><path d="M7.5 0V10M0 5H15" stroke="#C8102E" stroke-width="1.7"/>'
      + [[22.5, 16, 1.5], [19.6, 8.6, 1.3], [25.6, 7.4, 1.3], [22.5, 3.6, 1.15]].map(([x, y, r]) => `<polygon fill="#C8102E" stroke="#fff" stroke-width=".45" points="${starPts(x, y, r, 5, .4)}"/>`).join(''))
  };
  // 줄무늬·십자·별 국기(단순화). v 세로줄 · h 가로줄 · x 북유럽 십자. 없으면 ''
  const BANDS = {FR: ['v', '#0055A4', '#fff', '#EF4135'], IT: ['v', '#009246', '#fff', '#CE2B37'], BE: ['v', '#2D2926', '#FDDA24', '#EF3340'], IE: ['v', '#169B62', '#fff', '#FF883E'], RO: ['v', '#002B7F', '#FCD116', '#CE1126'],
    PE: ['v', '#D91023', '#fff', '#D91023'], MX: ['v', '#006847', '#fff', '#CE1126'], NG: ['v', '#008751', '#fff', '#008751'], DE: ['h', '#000', '#D00', '#FFCE00'], NL: ['h', '#AE1C28', '#fff', '#21468B'], RU: ['h', '#fff', '#0039A6', '#D52B1E'],
    PL: ['h', '#fff', '#DC143C'], ID: ['h', '#CE1126', '#fff'], MC: ['h', '#CE1126', '#fff'], AT: ['h', '#ED2939', '#fff', '#ED2939'], HU: ['h', '#CE2939', '#fff', '#477050'], UA: ['h', '#0057B7', '#FFD700'], BG: ['h', '#fff', '#00966E', '#D62612'],
    LT: ['h', '#FDB913', '#006A44', '#C1272D'], EE: ['h', '#0072CE', '#000', '#fff'], LU: ['h', '#ED2939', '#fff', '#00A1DE'], ES: ['h', '#AA151B', '#F1BF00', '#F1BF00', '#AA151B'], TH: ['h', '#A51931', '#fff', '#2D2A4A', '#2D2A4A', '#fff', '#A51931'],
    AR: ['h', '#74ACDF', '#fff', '#74ACDF'], IN: ['h', '#FF9933', '#fff', '#138808'], EG: ['h', '#CE1126', '#fff', '#000'], MM: ['h', '#FECB00', '#34B233', '#EA2839'], KH: ['h', '#032EA1', '#E00025', '#E00025', '#032EA1'], MN: ['v', '#C4272F', '#015197', '#C4272F'],
    KE: ['h', '#000', '#BB0000', '#006600'], YE: ['h', '#CE1126', '#fff', '#000'], LV: ['h', '#9E3039', '#9E3039', '#fff', '#9E3039', '#9E3039'], AE: ['h', '#00732F', '#fff', '#000'], KW: ['h', '#007A3D', '#fff', '#CE1126'], JO: ['h', '#000', '#fff', '#007A3D'], CL: ['h', '#fff', '#D52B1E'], CZ: ['h', '#fff', '#D7141A'], SG: ['h', '#EF3340', '#fff'], MY: ['h', '#CC0001', '#fff', '#CC0001', '#fff', '#CC0001', '#fff', '#CC0001', '#fff'],
    VN: ['h', '#DA251D'], CN: ['h', '#EE1C25'], TR: ['h', '#E30A17'], CH: ['h', '#DA291C'], KR: ['h', '#fff'], BR: ['h', '#009739'], MO: ['h', '#00785E'], BD: ['h', '#006A4E'], PK: ['h', '#01411C'], IL: ['h', '#fff'], SE: ['x', '#006AA7', '#FECC00'], DK: ['x', '#C8102E', '#fff'], FI: ['x', '#fff', '#002F6C'], NO: ['x', '#BA0C2F', '#fff', '#00205B'], GR: ['h', '#0D5EAF', '#fff', '#0D5EAF', '#fff', '#0D5EAF', '#fff', '#0D5EAF', '#fff', '#0D5EAF']};
  const BAND_MARK = {VN: () => `<polygon fill="#FF0" points="${starPts(15, 10.3, 5.6, 5, .38)}"/>`, CN: () => `<polygon fill="#FF0" points="${starPts(6, 6, 3.4, 5, .38)}"/>` + [[11.500, 2.500], [13.500, 4.800], [13.500, 7.800], [11.500, 10]].map(([a, b]) => `<polygon fill="#FF0" points="${starPts(a, b, 1.2, 5, .38)}"/>`).join(''), TR: () => `<circle cx="11" cy="10" r="5" fill="#fff"/><circle cx="12.300" cy="10" r="4" fill="#E30A17"/><polygon fill="#fff" points="${starPts(17.500, 10, 2.500, 5, .38)}"/>`,
    CH: () => '<path d="M15 5v10M10 10h10" stroke="#fff" stroke-width="3.2"/>', KR: () => '<g transform="rotate(-33 15 10)"><circle cx="15" cy="10" r="4.8" fill="#0047A0"/><path d="M10.200 10a4.800 4.800 0 0 1 9.600 0 2.400 2.400 0 0 1-4.800 0 2.400 2.400 0 0 0-4.800 0Z" fill="#CD2E3A"/></g><path d="M5 3.500 7.500 7M22.500 13 25 16.500M25 3.500 22.500 7M7.500 13 5 16.500" stroke="#000" stroke-width="1.800"/>',
    BR: () => '<path d="M15 2.500 27 10 15 17.500 3 10Z" fill="#FEDD00"/><circle cx="15" cy="10" r="4.300" fill="#012169"/>', BD: () => '<circle cx="13.500" cy="10" r="5.800" fill="#F42A41"/>', PK: () => '<rect width="7.500" height="20" fill="#fff"/><circle cx="18.500" cy="10" r="5" fill="#fff"/><circle cx="20" cy="8.800" r="4.600" fill="#01411C"/>', IL: () => '<path d="M0 3.500h30M0 16.500h30" stroke="#0038B8" stroke-width="2.600"/><path d="M15 6l3.500 6h-7zM15 14l-3.500-6h7z" fill="none" stroke="#0038B8" stroke-width="1"/>',
    MO: () => '<path d="M9 13c2-5 10-5 12 0Z" fill="#fff"/><polygon fill="#FBD116" points="' + starPts(15, 5, 2, 5, .38) + '"/>', AE: () => '<rect width="7.500" height="20" fill="#F00"/>', KW: () => '<path d="M0 0l7.500 6.700v6.600L0 20z" fill="#000"/>', JO: () => '<path d="M0 0l14 10L0 20z" fill="#CE1126"/>', CL: () => '<rect width="10" height="10" fill="#0039A6"/><polygon fill="#fff" points="' + starPts(5, 5, 2.800, 5, .38) + '"/>', CZ: () => '<path d="M0 0l15 10L0 20z" fill="#11457E"/>',
    SG: () => '<circle cx="6.500" cy="5" r="3.400" fill="#fff"/><circle cx="8" cy="5" r="3.200" fill="#EF3340"/><g fill="#fff"><circle cx="9.500" cy="3" r=".6"/><circle cx="8" cy="4.300" r=".6"/><circle cx="11" cy="4.300" r=".6"/><circle cx="8.600" cy="6.200" r=".6"/><circle cx="10.400" cy="6.200" r=".6"/></g>', MY: () => '<rect width="15" height="11.300" fill="#010066"/><circle cx="6.200" cy="5.600" r="3.600" fill="#FC0"/><circle cx="7.600" cy="5.600" r="3.100" fill="#010066"/><polygon fill="#FC0" points="' + starPts(10.300, 5.600, 2.300, 9, .5) + '"/>',
    GR: () => '<rect width="11.100" height="11.100" fill="#0D5EAF"/><path d="M5.550 0v11.100M0 5.550h11.100" stroke="#fff" stroke-width="2.200"/>', KH: () => '<path d="M10 13.500V10l1.500-1.500L13 10l2-3.500L17 10l1.500-1.500L20 10v3.500Z" fill="#fff"/>', IN: () => '<circle cx="15" cy="10" r="2.500" fill="none" stroke="#000080" stroke-width=".8"/>', MX: () => '<circle cx="15" cy="10" r="2" fill="#8C6A3A"/>', AR: () => '<circle cx="15" cy="10" r="2" fill="#F6B40E"/>', MM: () => `<polygon fill="#fff" points="${starPts(15, 10.500, 6, 5, .38)}"/>`, EG: () => '<circle cx="15" cy="10" r="1.800" fill="#C09300"/>'};
  function bandFlag(code, label) {
    const b = BANDS[code]; if (!b) return '';
    const cs = b.slice(1), w = 30 / cs.length, h = 20 / cs.length, f = (n) => n.toFixed(2);
    const body = b[0] === 'x' ? `<rect width="30" height="20" fill="${cs[0]}"/><path d="M10.500 0v20M0 10h30" stroke="${cs[1]}" stroke-width="${cs[2] ? 5 : 4}"/>${cs[2] ? `<path d="M10.500 0v20M0 10h30" stroke="${cs[2]}" stroke-width="2.4"/>` : ''}`
      : cs.map((c, i) => (b[0] === 'v' ? `<rect x="${f(i * w)}" width="${f(w + .1)}" height="20" fill="${c}"/>` : `<rect y="${f(i * h)}" width="30" height="${f(h + .1)}" fill="${c}"/>`)).join('');
    return flagSvg(label, body + (BAND_MARK[code] ? BAND_MARK[code]() : ''));
  }
  const HM_SRC = {
    uk: {key: 'hmrc', api: 'hmrc', flag: FLAG.gb, ko: '영국', name: 'HMRC', title: '영국 수입사 찾기', say: 'EU 밖에서 그 품목을 수입한 영국 회사입니다. 이름, 주소, 수입한 달 수가 나옵니다.', note: 'HMRC 통관 자료 · 매달 갱신(약 2개월 늦음) · 그 품목을 EU 밖에서 수입한 영국 회사 (회사명·주소·수입한 달 수, 원산지·금액·담당자는 없음)',
      codes: [['19012000', '1901.20 제과용 믹스'], ['190190', '1901.90 기타 가루 조제품'], ['210690', '2106.90 기타 조제 식료품'], ['1902', '1902 면류'], ['2103', '2103 소스·조미료']], def: ['19012000', '190190'], kw: HM_ASIA,
      custom: '직접 입력 (예: 19019099, 1905)', foot: 'HMRC 공개 API · 인증·비용 없음 · 결과는 30분 동안 저장해 다시 빠르게 보여 줍니다'},
    ca: {key: 'cid', api: 'cid', flag: FLAG.ca, ko: '캐나다', name: 'CID', title: '캐나다 수입사 찾기', say: '그 품목을 많이 수입한 캐나다 회사입니다. 이름과 도시가 나오고, 어느 나라에서 수입했는지로 거릅니다.', note: '캐나다 산업부(ISED) 수입사 DB · 1년 단위(최신 2024년) · 품목별 주요 수입사(수입액 상위 80%) 이름·도시·우편번호, 원산지 나라로 거르기 가능 (회사별 금액·담당자는 없음)',
      codes: [['190120', '1901.20 제과용 믹스'], ['190190', '1901.90 기타 가루 조제품'], ['210690', '2106.90 기타 조제 식료품'], ['190230', '1902.30 기타 면류'], ['210390', '2103.90 기타 소스']], def: ['190120', '190190'], kw: '',
      custom: '직접 입력 HS 6자리 (예: 190590)', foot: 'ISED 공개 보고서 · 인증·비용 없음 · 결과는 6시간 동안 저장합니다'},
    co: {key: 'dian', api: 'dian', flag: FLAG.co, ko: '콜롬비아', name: 'DIAN', title: '콜롬비아 수입사 찾기', say: '많이 수입한 품목 5개 안에 고른 품목이 있는 콜롬비아 회사입니다. 회사 전체 수입액이 나옵니다.', note: '콜롬비아 국세·관세청(DIAN) 수입사 디렉터리 · 매달 갱신(그해 누계) · 회사별 상위 5개 수입 품목에 그 코드가 있는 회사 · 회사별 전체 수입액(US$)·신고 건수 포함 · 개인 사업자는 제외',
      codes: [['1901', '1901 가루 조제품·믹스 전체'], ['190120', '1901.20 제과용 믹스'], ['190190', '1901.90 기타 가루 조제품'], ['2106', '2106 기타 조제 식료품'], ['1902', '1902 면류'], ['2103', '2103 소스·조미료']], def: ['1901'], kw: '',
      custom: '직접 입력 4~10자리 (예: 1905, 2104)', foot: 'DIAN 공개 파일 · 인증·비용 없음 · 원자료는 숨김 탭에 저장해 두고 검색합니다'},
    uy: {key: 'uy', api: 'uy', flag: FLAG.uy, ko: '우루과이', name: 'DUA', title: '우루과이 수입사 찾기', say: '수입 신고에 나온 우루과이 회사입니다. 품목과 원산지마다 금액과 무게까지 나옵니다.', note: '우루과이 관세청 수입 신고(DUA) 건별 자료 · 매달 갱신 · 회사별·품목(NCM)별·원산지별 신고 금액(US$)과 순중량까지 공개 (GitHub에서 받아 시트 숨김 탭에 저장)',
      codes: [['1901', '1901 가루 조제품·믹스 전체'], ['190120', '1901.20 제과용 믹스'], ['190190', '1901.90 기타 가루 조제품'], ['2106', '2106 기타 조제 식료품'], ['1902', '1902 면류'], ['2103', '2103 소스·조미료']], def: ['1901'], kw: '',
      custom: '직접 입력 4~10자리 (예: 1905, 2104)', foot: '우루과이 관세청 공개 자료(법 19.438 제43조) · 인증·비용 없음 · 원자료는 숨김 탭에 저장해 두고 검색합니다'},
    // 아래 넷은 통관 실적이 아닌 다른 공개 자료라 '근거(ev)'를 함께 보여 줍니다: try 수입 시도 · cap 수입 자격 · reg 판매 허가
    tw: {key: 'tw', api: 'gl', gl: true, ev: 'try', flag: FLAG.tw, ko: '대만', name: 'TFDA', title: '대만 수입사 찾기', say: '수입 식품 검사에서 걸린 적이 있는 대만 회사입니다.', note: '대만 식약서(TFDA) 수입 식품 검사 부적합 공개 자료 · 수시 갱신(2023년부터 누적) · 그 물건을 실제로 들여오려다 검사에서 걸린 수입사의 회사명·통일번호·주소·품목·사유',
      codes: [['1901', '1901 가루 조제품·믹스'], ['1902', '1902 면류'], ['1905', '1905 과자·빵'], ['2103', '2103 소스·조미료'], ['2106', '2106 기타 조제 식료품']], def: [], kw: '', q: '', origin: 'KR',
      custom: '직접 입력 HS (예: 0902, 2005)', qLabel: '제품명·사유에 들어간 단어', qPh: '중국어로 적거나 아래에서 고르기', words: [['粉', '가루'], ['麵', '면'], ['醬', '장·소스'], ['泡菜', '김치'], ['年糕', '떡']], lang: 'zh-Hant', foot: 'TFDA 공개 자료(데이터 52번) · 인증·비용 없음 · 대만 서버가 구글 서버를 막아 GitHub가 매주 월요일 대신 받아 숨김 탭에 넣습니다'},
    jp: {key: 'jp', api: 'gl', gl: true, ev: 'try', flag: FLAG.jp, ko: '일본', name: 'MHLW', title: '일본 수입사 찾기', say: '수입 식품 검사에서 걸린 적이 있는 일본 회사입니다.', note: '후생노동성 수입 식품 위반 사례 · 매주 갱신(올해·작년 회계연도 엑셀) · 검역소 검사에서 걸린 물건의 수입자·품명·위반 내용',
      codes: [], def: [], kw: '', q: '', origin: 'KR',
      qLabel: '품명·위반 내용에 들어간 단어', qPh: '일본어로 적거나 아래에서 고르기', words: [['粉', '가루'], ['麺', '면'], ['トッポッキ', '떡볶이'], ['キムチ', '김치'], ['冷凍', '냉동']], lang: 'ja', foot: '후생노동성 공개 엑셀 · 인증·비용 없음 · 숨김 탭에 저장해 두고 7일마다 새로 받습니다'},
    hk: {key: 'hk', api: 'gl', gl: true, ev: 'cap', flag: FLAG.hk, ko: '홍콩', name: 'FEHD', title: '홍콩 수입업자 찾기', say: '식품 수입업자로 등록한 홍콩 회사입니다. 주소와 전화가 나옵니다.', note: '홍콩 식품환경위생서(FEHD/CFS) 식품 수입·유통업자 등록부 · 수시 갱신 · 등록한 수입 분류(예: C1C 밀가루·전분·믹스)로 거르고, 회사명·주소·전화까지 공개',
      codes: [['C1C', 'C1C 밀가루·전분·믹스'], ['C1B', 'C1B 면류'], ['C12B', 'C12B 혼합 식품(수프·간편식)'], ['C12C', 'C12C 디저트·베이커리'], ['C13A', 'C13A 소스·장류'], ['C13B', 'C13B 소금·조미료']], def: ['C1C'], kw: 'korea, korean, 韓, 首爾, seoul, kimchi, 泡菜, k-food', q: '',
      custom: '분류 직접 입력 (예: C12E, C10)', foot: 'CFS 공개 JSON · 인증·비용 없음 · 숨김 탭에 저장해 두고 7일마다 새로 받습니다'},
    ph: {key: 'ph', api: 'gl', gl: true, ev: 'reg', flag: FLAG.ph, ko: '필리핀', name: 'FDA', title: '필리핀 수입·유통사 찾기', say: '그 제품을 팔려고 등록한 필리핀 회사입니다. 자료를 먼저 모아야 찾을 수 있습니다.', note: '필리핀 FDA 식품 제품 등록·영업 허가(LTO) · FDA가 대시보드 서버를 막아, 내 브라우저(북마클릿)로 FDA 조회 결과를 모아 붙여넣습니다 · 제품명·한국 브랜드로 찾으면 그 제품을 등록한 회사(수입품이면 현지 수입·유통사)와 영업 허가(수입·유통 여부, 주소)',
      codes: [], def: [], kw: '', q: 'pancake mix, batter mix, tempura, frying mix, breading mix, korean, kimchi, gochujang, tteokbokki, ottogi, beksul, bibigo, sempio, nongshim, samyang',
      qLabel: '찾을 제품·브랜드 단어 (영어, 쉼표로 구분, 최대 15개)', qPh: '예: pancake mix, kimchi, ottogi', foot: 'FDA 공개 조회(verification.fda.gov.ph) · 브라우저로 모은 자료는 숨김 탭에 두고 7일 동안 씁니다'},
    au: {key: 'au', api: 'au', gl: true, ev: 'recall', flag: FLAG.au, ko: '호주', name: 'FSANZ', title: '호주 수입·유통사 찾기', say: '식품 리콜을 한 호주 회사입니다. 제품과 판매처가 나옵니다.', note: '호주·뉴질랜드 식품기준청(FSANZ) 식품 리콜 공지 · 2023년 12월부터 누적, 새 공지 수시 · 리콜한 회사는 그 제품을 호주에 들여와 판 수입·유통사(또는 제조사)입니다 · 회사명·제품·판매처(예: Korean grocery stores in NSW)·공지에 적힌 전화·이메일·웹사이트 · ABN Lookup으로 사업자 등록 확인',
      codes: [], def: [], kw: '', q: 'korean, korea, kimchi, gochujang, tteok, mandu, bibigo, samyang, nongshim, ottogi, orion, seaweed, noodle, ramen, dumpling, gyoza, japanese, chinese, taiwanese, vietnamese, asian, pancake, batter, tempura',
      qLabel: '제품·판매처에 들어간 단어 (영어)', qPh: '예: korean, kimchi, noodle, pancake', foot: 'FSANZ 공개 리콜 공지 · 인증·비용 없음 · 숨김 탭에 저장해 두고 7일마다 새 공지만 더 읽습니다'},
    nz: {key: 'nz', api: 'gl', gl: true, ev: 'must', flag: FLAG.nz, ko: '뉴질랜드', name: 'MPI', title: '뉴질랜드 수입업자 찾기', say: '식품 수입업자로 등록한 뉴질랜드 회사입니다. 이름과 주소가 나옵니다.', note: '뉴질랜드 1차산업부(MPI) 식품 수입업자 등록부 · 수시 갱신 · 판매용 식품을 들여오는 회사는 모두 등록해야 해서(Food Act 2014) 식품 수입사가 빠짐없이 있습니다 · 법인명·상호·NZBN(사업자 번호)·주소 공개 (품목·물량·전화는 없음)',
      codes: [], def: [], kw: 'korea, korean, kimchi, seoul, k-food, asia, asian, oriental, orient, japan, chinese, thai, sushi, noodle, far east', q: '',
      qLabel: '주소·도시에 들어간 단어 (영어)', qPh: '예: Auckland, Christchurch, Wiri', foot: 'MPI 공개 등록부 · 인증·비용 없음 · 숨김 탭에 저장해 두고 7일마다 새로 받습니다'},
    us: {key: 'us', api: 'gl', gl: true, ev: 'recallUs', flag: FLAG.us, ko: '미국', name: 'FDA', title: '미국 수입·유통사 찾기', say: '식품 리콜을 한 미국 회사입니다. 주소와 제품, 판매 지역이 나옵니다.', note: '미국 식품의약국(FDA) 식품 리콜 기록(openFDA) · 최근 4년 · 매주 갱신 · 리콜한 회사는 그 제품을 미국 시장에 내놓은 수입·유통사(또는 제조사)입니다 · 회사명·주소·제품·사유·판매 지역(예: H-Mart, 주 이름) 공개 (전화·이메일은 없음)',
      codes: [], def: [], kw: '', q: 'korean, korea, kimchi, gochujang, tteok, rice cake, mandu, bibigo, samyang, nongshim, ottogi, orion, seaweed, ramen, ramyun, noodle, dumpling, gyoza, japanese, asian, pancake, batter, tempura, h-mart, h mart',
      qLabel: '제품·사유·판매 지역에 들어간 단어 (영어)', qPh: '예: korean, kimchi, noodle, H-Mart', foot: 'openFDA 공개 API · 인증·비용 없음 · 숨김 탭에 저장해 두고 7일마다 새로 받습니다'}
  };
  const HM_MANUAL = {}; // 자동 연동이 안 되는 자료를 안내만 하는 탭({manual: true})을 둘 때 씁니다
  const GL_EV = {
    try: ['warn', '근거: 수입 시도', '그 회사가 실제로 들여오려던 물건이 수입 검사에서 걸린 기록입니다. 그 품목을 수입한다는 강한 근거지만 통관 실적이 아니고 위반 이력이니, 연락할 때는 꺼내지 않는 편이 좋습니다.'],
    cap: ['', '근거: 수입 자격', '식품 수입업자로 등록돼 있다는 기록입니다. 수입 금액·물량은 공개되지 않아, 등록한 수입 분류로 다루는 품목을 가늠합니다.'],
    reg: ['new', '근거: 판매 허가', '필리핀에서 팔려고 FDA에 제품을 등록한 회사입니다. 수입품이면 등록 회사가 현지 수입·유통사입니다(현지 제조사일 수도 있으니 영업 허가의 활동을 보세요).'],
    must: ['', '근거: 수입 등록', '뉴질랜드에서 판매용 식품을 수입하려면 MPI 등록이 의무라, 이 목록은 식품 수입사 전체입니다. 다루는 품목·물량은 공개되지 않아 회사명·공식 사이트로 가늠합니다(한국·아시아 단어가 이름에 없는 종합 수입사도 많습니다).'],
    recallUs: ['warn', '근거: 리콜 책임', '그 제품을 미국 시장에 내놓아 FDA 리콜 책임을 진 회사입니다. 수입품이면 리콜한 회사가 미국 수입·유통사입니다(현지 제조사일 수도 있습니다). 미국 밖 회사(외국 제조·수출사)는 뺐습니다. 통관 실적이 아니고 리콜 이력이니, 연락할 때는 꺼내지 않는 편이 좋습니다.'],
    recall: ['warn', '근거: 리콜 책임', '그 제품을 호주 시장에 내놓아 리콜 책임을 진 회사입니다. 수입품이면 리콜한 회사가 호주 수입·유통사입니다(현지 제조사일 수도 있습니다). 통관 실적이 아니고 리콜 이력이니, 연락할 때는 꺼내지 않는 편이 좋습니다.']
  };
  const GL_KR = HM_SRC.hk.kw; // '韓'은 韓國·韓式·南韓을 모두 잡지만 韓進(한진) 같은 이름도 걸립니다
  const HK_ASIA = 'asia, asian, oriental, korea, japan, 韓國, 日本, 亞洲, 東方, 首爾, 泡菜, kimchi, sushi, noodle';
  const KW_PRESET = {hk: {kr: GL_KR, asia: HK_ASIA}, nz: {kr: 'korea, korean, kimchi, seoul, k-food, hansik', asia: HM_SRC.nz.kw}};
  const GL_ORIGINS = {
    tw: [['KR', '한국'], ['', '전체 나라'], ['日本', '일본'], ['中國', '중국'], ['泰國', '태국'], ['越南', '베트남'], ['美國', '미국']],
    jp: [['KR', '한국'], ['', '전체 나라'], ['中華人民共和国', '중국'], ['台湾', '대만'], ['タイ', '태국'], ['ベトナム', '베트남'], ['アメリカ', '미국']]
  };
  const GL_WEB = {tw: 'https://fbfh.trade.gov.tw/fb/web/queryBasicf.do', nz: 'https://mpi.my.salesforce-sites.com/publicregister/FoodImporterSearch', ph: 'https://verification.fda.gov.ph/', au: 'https://www.foodstandards.gov.au/food-recalls/recall-alert', us: 'https://www.accessdata.fda.gov/scripts/ires/index.cfm',
    abnReg: 'https://abr.business.gov.au/Tools/WebServicesAgreement', abnSearch: 'https://abr.business.gov.au/Search/ResultsActive?SearchText=', twReg: 'https://findbiz.nat.gov.tw/fts/query/QueryBar/queryInit.do',
    boft: 'https://www.trade.gov.tw/OpenData/getOpenData.aspx?oid=678DFEBC68102C72', boftInfo: 'https://data.gov.tw/dataset/79641'};
  // 영문 이름: 대만은 BOFT 공식 영문 상호가 이름(official), 그 밖의 한자·가나 이름은 서버가 붙인 번역(nameMt)
  const hasCjk = (s) => /[^\x00-\x7F]/.test(String(s || ''));
  const glEn = (t) => (hasCjk(t.name) ? t.nameMt || '' : t.name);
  const glLocal = (t) => (hasCjk(t.name) ? t.name : hasCjk(t.nameAlt) ? t.nameAlt : '');
  // 홍콩 FEHD 수입 분류(등록 신청서 FEHB 246 기준)
  const HK_CLASS = {C1: '곡물·곡물 가공품', C1A: '곡물·쌀·밀', C1B: '파스타·면류', C1C: '밀가루·전분·믹스', C1D: '아침 시리얼', C2: '과일·채소', C3: '생식용 수산물(회)', C4: '수산물', C5: '육류', C6: '달걀',
    C7: '유제품', C8: '냉동 디저트', C9: '유지·드레싱', C10: '음료', C11: '당류·단 과자', C12: '조리·혼합 식품', C12A: '딤섬', C12B: '혼합 식품(수프·간편식)', C12C: '디저트·베이커리', C12D: '스낵(팽화류)', C12E: '스낵(기타)',
    C13: '소스·조미료', C13A: '소스·간장·식초', C13B: '소금·조미료', C13C: '허브·향신료', C14: '한약재', C15: '영유아 식품', C16: '기타 식품'};
  const hkLabel = (c) => HK_CLASS[c] || HK_CLASS[String(c).replace(/[A-H]$/, '')] || '';
  // 부적합·위반 사유를 한국어 갈래로 (대만 '原因' 분류, 일본 '不適格内容' 문구 기준)
  const GL_WHY = [
    [/農藥|農薬|13条3項|ppm/, '잔류농약'], [/動物用藥|動物用医薬品|抗生物質|抗菌性物質/, '동물용 의약품'], [/重金屬|鎘|砷|汞|カドミウム|ヒ素|水銀|[^亜]鉛/, '중금속'],
    [/防腐|甜味|漂白|著色|抗氧化|添加物|使用基準|二酸化硫黄|安息香酸|ソルビン酸|サッカリン|ポリソルベート|TBHQ|アゾルビン/, '식품첨가물'],
    [/微生物|大腸|E\.?\s?coli|細菌|生菌|サルモネラ|リステリア|腸炎|沙門|李斯特/i, '미생물'], [/真菌毒素|黃麴|アフラトキシン|カビ毒/, '곰팡이 독소'],
    [/腐敗|変敗|異臭|カビの発生|發霉/, '부패·변질'], [/容器|溶出|器具/, '용기·포장 시험'], [/放射|輻射|原子塵/, '방사능·방사선'], [/污染物質|汚染/, '오염 물질'], [/其他衛生/, '기타 위생']
  ];
  const glWhy = (s) => { const hit = GL_WHY.filter(([rx]) => rx.test(s)).map(([, k]) => k); return hit.length ? hit : ['기타']; };
  const glWhyList = (recs) => [...new Set((recs || []).flatMap((x) => glWhy([x.reason, x.law].filter(Boolean).join(' '))))];
  // 한국 식품 대기업의 현지 법인·관계사일 수 있는 이름 (경쟁사일 수 있어 표시만 합니다)
  const KR_BIG = /\b(cj|nongshim|ottogi|samyang|daesang|pulmuone|lotte|paldo|binggrae|dongwon|sajo|coupang|nonghyup|bibigo|sempio|chung\s?jung\s?one|haitai|jongga)\b|農心|不倒翁|三養|大象|樂天|乐天|ロッテ|東遠|酷澎|農協|农协|オットギ|サムヤン|ビビゴ|宗家|海太|プルムウォン/i;
  const CA_ORIGINS = [['Korea', '한국'], ['', '전체 나라'], ['Japan', '일본'], ['China', '중국'], ['Thailand', '태국'], ['Vietnam', '베트남'], ['United States', '미국']];
  function hmState() {
    if (!S.hm) {
      const kf = S.data.sheets.find((x) => /k-?food/i.test(x.name)) || S.data.sheets[0];
      const per = (k) => ({codes: new Set(HM_SRC[k].def), custom: '', kw: HM_SRC[k].kw, q: HM_SRC[k].q || '', origin: HM_SRC[k].origin || '', res: null, err: '', sel: new Set(), view: []});
      S.hm = {src: 'uk', uk: per('uk'), ca: per('ca'), co: per('co'), uy: per('uy'), tw: per('tw'), jp: per('jp'), hk: per('hk'), ph: per('ph'), au: per('au'), nz: per('nz'), us: per('us'), uyOrigin: '', months: 12, min: 1, origin: 'Korea', hideDup: false, loading: false, sheet: kf ? kf.name : '', busy: false};
      const o = adStored().hm;
      if (o) { HM_KEEP.forEach((k) => { if (o[k] != null) S.hm[k] = o[k]; }); if (!HM_SRC[S.hm.src]) S.hm.src = 'uk'; if (!S.data.sheets.some((x) => x.name === S.hm.sheet)) S.hm.sheet = kf ? kf.name : ''; Object.entries(o.by || {}).forEach(([k, x]) => { if (S.hm[k] && HM_SRC[k]) Object.assign(S.hm[k], x, {codes: new Set(x.codes || [])}); }); }
    }
    return S.hm;
  }
  const hmCur = () => { const h = hmState(); return h[h.src]; };
  // LinkedIn 회사 검색(회사명만). 무료 계정의 '월간 프로필(사람) 검색 한도'에 걸리지 않고, 회사 페이지의 '직원' 탭에서 구매 담당자를 찾습니다.
  const coName = (company) => String(company || '').replace(/\(.*?\)/g, ' ').replace(/([a-z])ltd\.?\s*$/i, '$1 ')
    .replace(/\b(ltd|limited|plc|llc|inc|corp|corporation|co|company|s\.?\s?a\.?\s?s|sas|s\.?\s?a|ltda|gmbh|bv|pte|pty|e\.?\s?s\.?\s?p|c\.?\s?i)\b\.?/ig, ' ')
    .replace(/[.,&/]+\s*$/, '').replace(/\s{2,}/g, ' ').trim();
  const liSearch = (company) => 'https://www.linkedin.com/search/results/companies/?keywords=' + encodeURIComponent(coName(company) || String(company || '').trim());
  const ymd = (v) => String(v).replace(/(\d{4})(\d{2})/, '$1-$2');
  const candSrc = (c) => (/FDA 리콜|미국/i.test(c.sheet) ? 'us' : /FSANZ|호주/i.test(c.sheet) ? 'au' : /MPI|뉴질랜드/i.test(c.sheet) ? 'nz' : /CID|캐나다/i.test(c.sheet) ? 'ca' : /DIAN|콜롬비아/i.test(c.sheet) ? 'co' : /DUA|우루과이/i.test(c.sheet) ? 'uy'
    : /TFDA|대만/i.test(c.sheet) ? 'tw' : /MHLW|일본/i.test(c.sheet) ? 'jp' : /FEHD|홍콩/i.test(c.sheet) ? 'hk' : /FDA|필리핀/i.test(c.sheet) ? 'ph' : 'uk');
  const usd = (n) => 'US$' + (n >= 1e6 ? (n / 1e6).toFixed(1) + 'M' : n >= 1e3 ? Math.round(n / 1e3) + 'K' : fmt(n));
  // 콜롬비아 회사 등기(상공회의소 RUES 공개 자료): 법정대표자·등기 상태. 이 공개 자료에는 이메일·전화가 없습니다.
  const CIIU_KO = {'4631': '식품 도매', '4632': '음료·담배 도매', '4690': '종합 도매', '4711': '식품 위주 종합 소매', '4645': '의약품·화장품 도매', '1089': '기타 식품 제조', '2100': '의약품 제조'};
  const coRegState = (g) => (!g ? null : g.none ? ['', '등기 자료 없음'] : g.active && g.renewYear >= new Date().getFullYear() - 1 ? ['ok', `영업 중 · ${g.renewYear} 갱신`]
    : g.active ? ['warn', `등기 갱신 안 함 · 마지막 ${g.renewYear || '—'}`] : ['warn', g.state || '등기 말소']);
  const coRegLive = (g) => !!(g && !g.none && g.active && g.renewYear >= new Date().getFullYear() - 1);
  const coRegLine = (cur, t) => {
    const g = (cur.reg || {})[t.nit];
    if (!g) return cur.regReq && cur.regReq.has(t.nit) ? '<div class="sub muted">등기 확인 중…</div>' : '';
    const st = coRegState(g);
    return `<div class="sub">${g.rep ? `대표 <b>${esc(g.rep)}</b> · ` : ''}<span class="pill ${st[0]}">${esc(st[1])}</span></div>`;
  };
  const coRegNote = (cur, t) => { const g = (cur.reg || {})[t.nit]; return g && !g.none ? ` · 법정대표 ${g.rep || '—'} (등기 ${g.active ? '영업 중' : g.state}${g.renewYear ? ', ' + g.renewYear + ' 갱신' : ''})` : ''; };
  const webSearch = (person, company) => 'https://www.google.com/search?q=' + encodeURIComponent(person + ' ' + (coName(company) || company));

  // 회사만 적힌 바이어 행(담당자 찾기 전): Apollo 회사 검색·수입 자료로 넣은 회사. 회사 소개 문구로 출처를 읽습니다.
  const DISC_SRC = [['kotra', 'KOTRA', /KOTRA SNS/], ['ksure', 'K-SURE', /K-SURE/], ['apollo', 'Apollo', /apollo/i], ['hunter', 'Hunter', /Hunter Discover/], ['sial', 'SIAL', /SIAL/], ['hmrc', 'HMRC (영국)', /HMRC|UK Trade/i], ['cid', 'CID (캐나다)', /ISED|CID/], ['dian', 'DIAN (콜롬비아)', /DIAN/],
    ['uy', 'DUA (우루과이)', /DUA|우루과이/], ['tw', 'TFDA (대만)', /TFDA/], ['jp', 'MHLW (일본)', /후생노동성|MHLW/], ['hk', 'FEHD (홍콩)', /FEHD/], ['ph', 'FDA (필리핀)', /필리핀.*FDA|FDA 등록/], ['au', 'FSANZ (호주)', /FSANZ/], ['nz', 'MPI (뉴질랜드)', /MPI 등록부/], ['us', 'FDA (미국)', /FDA 리콜/]];
  const discSrc = (r) => (DISC_SRC.find((x) => x[2].test(r.intro || '')) || ['etc', '기타'])[0];
  const discoveredRows = () => (S.data ? S.data.rows.filter((r) => r.company && !String(r.name || '').trim()) : []);
  const discDomain = (r) => { const m = /\[출처:[^\]]*?\b((?:[a-z0-9-]+\.)+[a-z]{2,})\b/i.exec(r.intro || ''); return m ? m[1].toLowerCase() : ''; };
  const discDate = (r) => { const m = /\[출처:[^\]]*?(\d{4}-\d{2}-\d{2})/.exec(r.intro || ''); return m ? m[1] : ''; };
  const discIntro = (r) => String(r.intro || '').replace(/\s*\[출처:[^\]]*\]\s*/g, ' ').trim();

  // 저장한 회사: 발굴로 바이어 탭에 넣은 회사(회사만 적힌 행 · Apollo · 공개 수입 자료 · SIAL 출처)와 그 회사 담당자를 전화번호부처럼 묶습니다
  function savedCompanies() {
    const by = new Map(), out = [];
    S.data.rows.forEach((r) => { if (!by.has(r.ckey)) by.set(r.ckey, []); by.get(r.ckey).push(r); });
    by.forEach((rows, key) => {
      if (!rows.some((r) => !String(r.name || '').trim() || r.apolloId || discSrc(r) !== 'etc')) return;
      const base = rows.find((r) => !String(r.name || '').trim()) || rows[0];
      out.push({key, name: base.company, base, rows, people: rows.filter((r) => String(r.name || '').trim()).sort(rank),
        src: rows.map(discSrc).find((s) => s !== 'etc') || 'etc', dom: rows.map(discDomain).find(Boolean) || '', dt: rows.map(discDate).filter(Boolean).sort().pop() || '',
        country: base.country, sheets: [...new Set(rows.map((r) => r.label))]});
    });
    return out;
  }
  // 연락 현황 아이콘: LinkedIn 1촌 신청 · 콜드메일 발송 (했는지만, 시트·Gmail 기준 r.c)
  const liAsked = (m) => !!m.c && ['pending', 'connected', 'declined'].includes(m.c.li);
  const mailSent = (m) => !!(m.c && m.c.sent);
  const LI_KO = {pending: '1촌 신청함 — 수락 대기', connected: '1촌 신청함 — 수락(연결됨)', declined: '1촌 신청함 — 거절'};
  // 한 사람에게 한 연락을 말로(상세의 회사 담당자). 안 한 것은 적지 않습니다
  function reachWord(m) {
    const li = {pending: '1촌 신청함', connected: '1촌 연결됨', declined: '1촌 거절됨'}[m.c.li], l = [m.c.sales === 'bounced' ? ['bad', '메일 반송됨'] : P.REPLY_SALES.includes(m.c.sales) ? ['ok', '회신 옴'] : m.c.sent ? ['', `메일 보냄 ${P.md2(m.c.sent.date)}`] : null, li ? ['', li] : null].filter(Boolean);
    return l.map(([c, t]) => `<span class="pill ${c}">${t}</span>`).join('');
  }
  function reachIcons(people) {
    const n = people.length;
    if (!n) return '';
    const one = (ic, done, tip) => `<span class="rc rc-${!done ? 'no' : done === n ? 'all' : 'part'}" data-tip="${esc(tip)}">${icon(ic)}<b aria-hidden="true">${n > 1 ? `${done}/${n}` : done ? '✓' : '–'}</b><span class="sr">${esc(tip)}</span></span>`;
    const li = people.filter(liAsked), ml = people.filter(mailSent), conn = li.filter((m) => m.c.li === 'connected').length;
    return `<span class="reach">${one('linkedin', li.length, n > 1 ? `LinkedIn 1촌 신청 ${li.length}/${n}명${conn ? ` · 연결됨 ${conn}명` : ''}` : liAsked(people[0]) ? LI_KO[people[0].c.li] : 'LinkedIn 1촌 신청 안 함')}${one('mail', ml.length, n > 1 ? `콜드메일 발송 ${ml.length}/${n}명` : mailSent(people[0]) ? `콜드메일 발송함 — ${people[0].c.sent.date}` : '콜드메일 발송 안 함')}</span>`;
  }
  // 전화번호부 한 줄 (저장한 회사 · 바이어 상세 ‘회사 담당자’)
  function pbRow(m, curId) {
    const key = 'rv:' + m.id, busy = adBusy(key), cs = curStage(m);
    return `<li class="pb-r${m.id === curId ? ' me' : ''}"><span class="av" aria-hidden="true">${esc(initials(m) || '?')}</span>
      <div class="pb-n"><span class="pb-nm"><a class="link" href="${buyerHref(m.id)}" data-act="go"><b>${esc(adPlain(m.name))}</b></a>${m.masked ? ' <span class="muted" data-tip="Apollo 사람 검색으로 저장해 성 일부가 가려져 있습니다. 정보 열기를 하면 실제 이름·이메일로 바뀝니다.">성 일부 가림</span>' : ''}${m.id === curId ? ' <span class="pill">지금 보는 담당자</span>' : ''}</span>
        <span class="sub">${esc(m.title || '직책 미기재')}</span><span class="pb-st"><span class="pill">${m.cur + 1} ${esc(P.STAGES[m.cur].ko)}</span>${cs && cs.text ? `<span class="sub">${esc(stTxt(m, cs))}</span>` : ''}</span></div>${m.id === curId && S.page === 'buyer' && S.bid === m.id && !/^#\/team/.test(location.hash) ? '</li>' : `
      <div class="pb-c">${m.emailOk ? copyline(m.email) : `<span class="sub muted">${esc(noMail(m))}</span>`}</div>
      <div class="pb-a">${reachWord(m)}${m.liKey ? `<a class="link" href="${esc(m.linkedin)}" target="_blank" rel="noopener noreferrer">LinkedIn ↗</a>` : ''}${m.masked && m.apolloId ? `<button class="btn btn-sm" type="button" data-act="pb-rv" data-id="${esc(m.id)}"${busy ? ' disabled' : ''} data-tip="Apollo에서 이메일·LinkedIn을 열고(1크레딧) 이 줄을 실제 정보로 바꿉니다">${busy ? '<span class="spin"></span>' : '정보 열기 · 1크레딧'}</button>` : ''}</div></li>`}`;
  }
  const coFindBtns = (company, dom, primary) => `<div class="hero-act"><button class="btn btn-sm${primary ? ' btn-primary' : ''}" type="button" data-act="ad-for" data-co="${esc(company)}" data-dom="${esc(dom || '')}">Apollo에서 이 회사 담당자 찾기</button><a class="btn btn-sm" href="${liSearch(company)}" target="_blank" rel="noopener noreferrer">LinkedIn 회사 찾기 ↗</a>${dom ? `<a class="btn btn-sm" href="https://${esc(dom)}" target="_blank" rel="noopener noreferrer">${esc(dom)} ↗</a>` : ''}</div>`;
  // 홈페이지 주소를 아는 회사는 Hunter로도 담당자를 찾습니다. Apollo 유료 요금제가 없어도 됩니다
  const huCan = (dom) => { const api = S.data.api || {}; return !!dom && !!api.hunterDomain && !!api.hunterKey; };
  function huFor(c) {
    const a = adState(), m = (a.huMail || {})[c.dom], k = 'm:' + c.dom;
    if (!huCan(c.dom)) return '';
    return `<div class="hero-act">${m ? `<a class="btn btn-sm" href="#/discover/hunter/${encodeURIComponent(c.dom)}">Hunter에서 연 담당자 ${fmt(m.people.length)}명 보기</a>` : `<button class="btn btn-sm${c.people.length ? '' : ' btn-primary'}" type="button" data-act="hu-for" data-k="${esc(c.key)}"${busyAt(adBusy(k))}>${adBusy(k) ? '<span class="spin"></span>여는 중' : huOpenLabel(c.dom, 'Hunter로 담당자 이메일 찾기')}</button>`}${a.fail[k] ? `<span class="pill bad">${esc(a.fail[k])}</span>` : ''}</div>`;
  }
  function discSavedHtml() {
    const all = savedCompanies(), f = S.dsrc || '', w = S.dwho || '', q = String(S.dq || '').trim().toLowerCase();
    const n = {}; all.forEach((c) => { n[c.src] = (n[c.src] || 0) + 1; });
    const none = all.filter((c) => !c.people.length).length;
    const list = all.filter((c) => (!f || c.src === f) && (!w || (w === 'none' ? !c.people.length : c.people.length > 0))
      && (!q || [c.name, c.country, coKo(isoOf(c.base)), c.dom].concat(c.people.map((p) => p.name + ' ' + p.title)).join(' ').toLowerCase().includes(q)))
      .sort((a, b) => (b.dt || '').localeCompare(a.dt || '') || a.name.localeCompare(b.name));
    const sg = pageOf('saved', list, [f, w, q].join('|')), open = S.dopen || (S.dopen = {});
    const chip = (act, k, l, c, cur) => `<button type="button" data-act="${act}" data-k="${k}" aria-pressed="${k === cur}"${k === cur ? ' class="on"' : ''}>${esc(l)} <span class="muted">${fmt(c)}</span></button>`;
    const srcChips = [['', '전체', all.length]].concat(DISC_SRC.concat([['etc', '기타']]).filter(([k]) => n[k]).map(([k, l]) => [k, l, n[k]])).map(([k, l, c]) => chip('disc-src', k, l, c, f)).join('');
    const whoChips = [['', '전체', all.length], ['none', '담당자 찾기 전', none], ['has', '담당자 있음', all.length - none]].map(([k, l, c]) => chip('dsv-who', k, l, c, w)).join('');
    const items = sg.items.map((c) => {
      const src = DISC_SRC.find((x) => x[0] === c.src), link = rowLink(c.base), intro = discIntro(c.base);
      return `<details class="sv" data-k="${esc(c.key)}"${open[c.key] ? ' open' : ''}><summary>
        <span class="av av-sq" aria-hidden="true">${esc((c.name.replace(/^the\s+/i, '')[0] || '?').toUpperCase())}</span>
        <span class="sv-t"><b>${esc(c.name)}</b><span class="sub">${esc(coKo(isoOf(c.base)) || c.country || '—')} · ${c.sheets.map(esc).join(', ')}${c.dt ? ' · ' + esc(c.dt) : ''}</span></span>
        <span class="sv-p">${prodTags(c.base)}</span>
        <span class="sv-m">${reachIcons(c.people)}<span class="pill">${esc(src ? src[1] : '기타')}</span>${c.people.length ? `<span class="pill new">담당자 ${fmt(c.people.length)}명</span>` : '<span class="pill warn">담당자 찾기 전</span>'}</span></summary>
        <div class="sv-b">${intro ? `<p class="sub">${esc(intro)}</p>` : ''}
          ${c.people.length ? `<ul class="pb">${c.people.map((m) => pbRow(m, '')).join('')}</ul>` : '<p class="sub muted">아직 담당자가 없습니다. 구매·수입 담당자를 찾아 저장하면 여기에 모입니다.</p>'}
          ${huFor(c)}${coFindBtns(c.name, c.dom, !c.people.length && !huCan(c.dom))}
          <p class="sub"><a class="link" href="${buyerHref(c.base.id)}" data-act="go">회사 상세</a>${link ? ` · <a class="link" href="${esc(link)}" target="_blank" rel="noopener noreferrer">시트 행 ↗</a>` : ''}</p></div></details>`;
    }).join('');
    return `<section class="blk" aria-labelledby="h-disc"><div class="blk-h"><h2 id="h-disc">저장한 회사 <span class="muted">${fmt(all.length)}곳 · 담당자 찾기 전 ${fmt(none)}곳</span></h2><p>발굴에서 ‘저장’한 회사와 그 회사 담당자입니다. 회사를 누르면 담당자 목록이 펼쳐집니다.</p></div>
      ${all.length ? `<div class="disc-f"><span class="hm-l">담당자</span><div class="segsm" role="group" aria-label="담당자">${whoChips}</div></div>
      <div class="disc-f"><span class="hm-l">출처</span><div class="segsm" role="group" aria-label="출처">${srcChips}</div><input id="dsv-q" class="hm-in" type="search" placeholder="회사, 나라(독일), 담당자 이름" value="${esc(S.dq || '')}" aria-label="저장한 회사 찾기"></div>
      <div class="lg rc-lg"><span class="rc rc-all">${icon('linkedin')}</span>LinkedIn 1촌 신청 <span class="rc rc-all">${icon('mail')}</span>콜드메일 발송 <span class="muted">· 초록 = 담당자 모두 · 주황 = 일부 · 회색 = 아직 안 함 (숫자 = 한 사람 수 / 담당자 수)</span></div>
      ${pagerHtml(sg, '곳')}<div class="svl">${items || '<div class="empty"><b>조건에 맞는 회사가 없습니다</b><span>걸러 보기를 풀어 보세요.</span></div>'}</div>
      ${pagerHtml(sg, '곳', true)}`
      : '<div class="empty"><b>아직 저장한 회사가 없습니다</b><span>‘바이어 발굴’·‘회사 발굴’·‘공개 자료로 수입사 찾기’에서 저장을 누르면 여기에 모입니다.</span></div>'}
      <p class="sub" style="padding:0 18px 14px">저장한 회사는 시트에 한 줄로 들어갑니다. 저장을 누르고 5초 안에는 취소할 수 있고, 그 뒤에는 시트에서 그 줄을 지우고 새로고침하면 됩니다.</p></section>`;
  }

  /* ---------- Apollo 로 바이어·회사 발굴 (v19) ----------
     바이어 발굴: Apollo 사람 검색(0크레딧). 성 일부가 가려진 이름·직함·회사만 나오므로 회사별로 묶어 보여 주고, ‘저장’을 누른 회사·담당자만 시트에 남깁니다.
     회사 발굴: Apollo 회사 검색(1페이지 25곳 1크레딧, 누르기 전에 확인). 요금제 때문에 막히면 바이어 발굴이나 Apollo 웹 CSV 가져오기로 돌아갑니다. */
  const AD_COUNTRIES = [['', '모든 나라'], ['United States', '미국'], ['Canada', '캐나다'], ['United Kingdom', '영국'], ['Germany', '독일'], ['France', '프랑스'], ['Netherlands', '네덜란드'],
    ['Belgium', '벨기에'], ['Spain', '스페인'], ['Italy', '이탈리아'], ['Poland', '폴란드'], ['Sweden', '스웨덴'], ['Australia', '호주'], ['New Zealand', '뉴질랜드'], ['Japan', '일본'], ['Taiwan', '대만'],
    ['Hong Kong', '홍콩'], ['Singapore', '싱가포르'], ['Philippines', '필리핀'], ['Malaysia', '말레이시아'], ['Vietnam', '베트남'], ['Thailand', '태국'], ['Indonesia', '인도네시아'],
    ['United Arab Emirates', 'UAE'], ['Saudi Arabia', '사우디아라비아'], ['Mexico', '멕시코'], ['Colombia', '콜롬비아'], ['Chile', '칠레'], ['Uruguay', '우루과이'], ['Brazil', '브라질']];
  const AD_ROLES = [['buy', '구매·수입 담당'], ['exec', '대표·임원'], ['all', '직함 상관없음']];
  const AD_SIZES = [['', '규모 상관없음'], ['1,10', '1~10명'], ['11,50', '11~50명'], ['51,200', '51~200명'], ['201,1000', '201~1,000명'], ['1001,100000', '1,000명 넘음']];
  // 제품 칩: 사람 검색어 · 회사 검색 단어(쉼표로 여러 개)
  const AD_PROD = {kimchi: ['korean food', 'korean food, asian food'], pancake: ['korean food', 'korean food, asian grocery'], tempura: ['japanese food', 'japanese food, asian food'], chicken: ['fried chicken', 'fried chicken, food service']};
  const AD_EX = {people: ['asian food importer', '아시아 식품 수입사', 'korean grocery', 'food service distributor', 'halal food distributor'],
    company: ['asian grocery, food import', 'korean food', '아시아 식품 도매', 'food service distribution', 'ethnic food wholesale']};
  const AP_WEB = {people: 'https://app.apollo.io/#/people', company: 'https://app.apollo.io/#/companies'};
  // Hunter Discover(v20): 회사 찾기는 무료 호출, 한 번에 최대 100곳. 웹사이트에 쓴 업종·키워드로 찾습니다(실제 수입 품목은 모름)
  const HU_INDS = [['importer', '식품 도매·수출입'], ['retail', '식품 소매·마트'], ['food', '식품 업종 전체'], ['any', '업종 상관없음']];
  const HU_EX = ['korean food, asian food', 'asian grocery', 'frozen food', 'japanese food', 'halal food'];
  const HU_WEB = 'https://hunter.io/discover';
  // 찾는 곳: 이름, 비용, 무엇으로 찾는지
  const AD_ENG = [['hunter', 'Hunter', '무료', '홈페이지 단어로 찾기. 이메일 수가 보임'], ['apollo', 'Apollo', '1크레딧', '회사 목록에서 찾기. 유료 요금제 필요'], ['ksure', 'K-SURE', '무료', '나라와 업종으로 찾기. 연락처 없음'], ['kotra', 'KOTRA', '무료', '광고 보고 문의한 바이어. 연락처 없음']];
  const liPerson = (name, company) => 'https://www.linkedin.com/search/results/people/?keywords=' + encodeURIComponent([name, coName(company) || company].filter(Boolean).join(' ').replace(/\s+/g, ' ').trim());
  const ggPerson = (name, company) => 'https://www.google.com/search?q=' + encodeURIComponent(`"${String(name || '').trim()}" "${(coName(company) || String(company || '')).trim()}"`);
  const liCoSearch = (q) => 'https://www.linkedin.com/search/results/companies/?keywords=' + encodeURIComponent(String(q || '').replace(/\s*,\s*/g, ' ').trim());
  const adKey = (n) => P.companyKey(n) || String(n || '').toLowerCase().replace(/\s+/g, '');
  const adCountry = (place) => String(place || '').split(',').pop().trim();
  const adPlain = (n) => String(n || '').replace(/\s*\(.*?\)\s*/g, ' ').trim();
  // 마지막 검색 조건과 결과를 이 브라우저에 하루 둡니다(메일 창의 쓰던 내용과 같은 기간). 담당자 이름·이메일·CSV 내용은 남기지 않습니다
  const AD_KEEP = ['mode', 'q', 'country', 'roles', 'size', 'prods', 'eng', 'ind', 'ksCtry', 'ksInd', 'ktCtry', 'ktScope', 'keep', 'huFresh'], HM_KEEP = ['src', 'months', 'min', 'origin', 'uyOrigin', 'sheet'];
  function adSaveState() {
    const a = S.ad, h = S.hm, o = {t: Date.now()};
    const old = adStored();
    if (a) { o.ad = {}; AD_KEEP.forEach((k) => { o.ad[k] = a[k]; }); if (a.hu && a.hu.list.length <= 400) o.ad.hu = a.hu; if (a.ks && a.ks.list.length <= 300) o.ad.ks = a.ks; o.ad.huCo = a.huCo || {}; } else o.ad = old.ad;
    if (h) { o.hm = {by: {}}; HM_KEEP.forEach((k) => { o.hm[k] = h[k]; }); Object.keys(HM_SRC).forEach((k) => { const x = h[k]; o.hm.by[k] = {codes: [...x.codes], custom: x.custom, kw: x.kw, q: x.q, origin: x.origin}; }); } else o.hm = old.hm;
    store.set('lkp-ad', JSON.stringify(o));
  }
  function adStored() { try { const j = JSON.parse(store.get('lkp-ad') || 'null'); return j && Date.now() - j.t < 864e5 ? j : {}; } catch (e) { return {}; } }
  let adKeepT = 0;
  const adKeepSoon = () => { clearTimeout(adKeepT); adKeepT = setTimeout(() => { if (S.data) adSaveState(); }, 600); };
  function adState() {
    if (!S.ad) S.ad = Object.assign({mode: 'company', q: '', country: '', roles: 'buy', size: '', prods: [], domain: '', people: null, orgs: null, hu: null, eng: 'hunter', ind: 'importer', ksCtry: '450', ksInd: 'food', ks: null, ktCtry: '', ktScope: 'food', kt: null, keep: {}}, adStored().ad || {}, {loading: false, err: '', errCode: '', busy: {}, fail: {}, pick: new Map(), reg: [], auto: false});
    return S.ad;
  }
  // 회사 찾기와 사람 찾기는 검색어를 따로 가집니다. 처음 옮겨 갈 때만 지금 검색어를 이어 씁니다
  function adMode(m) {
    const a = adState(); if (a.mode === m) return;
    a.keep[a.mode] = {q: a.q, prods: a.prods, domain: a.domain};
    const x = a.keep[m]; a.mode = m; a.err = a.errCode = ''; a.pick = new Map(); a.domain = '';
    if (x) { a.q = x.q; a.prods = x.prods; a.domain = x.domain || ''; } else a.prods = P.prodsIn(a.q, a.prods, (k) => adProdTerms(k, m));
  }
  // 지금 조건. 결과를 찾을 때의 조건과 다르면 '다시 찾기'를 권합니다
  const adCond = () => { const a = adState(), e = a.mode === 'people' ? 'people' : a.eng; return JSON.stringify([e, adTerms(a.q).map((w) => w.toLowerCase()), e === 'people' ? [a.country, a.roles, a.domain] : e === 'ksure' ? [a.ksCtry, a.ksInd] : e === 'kotra' ? [a.ktCtry, a.ktScope] : e === 'hunter' ? [a.country, a.ind, a.size] : [a.country, a.size]]); };
  const adRes = () => { const a = adState(); return a.mode === 'people' ? a.people : a.eng === 'hunter' ? a.hu : a.eng === 'ksure' ? a.ks : a.eng === 'kotra' ? a.kt : a.orgs; };
  const adStale = () => { const r = adRes(); return !!r && !!r.cond && r.cond !== adCond(); };
  // 검색어를 직접 고치면 맞지 않게 된 품목 칩은 끕니다
  function adTyped() {
    const a = adState(), n = P.prodsIn(a.q, a.prods, (k) => adProdTerms(k, a.mode));
    if (n.length !== a.prods.length) { a.prods = n; document.querySelectorAll('#main [data-act="ad-prod"]').forEach((b) => { const on = n.includes(b.dataset.k); b.classList.toggle('on', on); b.setAttribute('aria-pressed', on); }); }
    const st = $('#ad-stale'); if (st) st.hidden = !adStale();
    adKeepSoon();
  }
  // 시트에 이미 있는 회사·사람: 회사 키별 행, Apollo ID별 행
  function adIndex() {
    const by = new Map(), ids = new Map();
    const mails = new Map();
    (S.data.rows || []).forEach((r) => { if (!by.has(r.ckey)) by.set(r.ckey, []); by.get(r.ckey).push(r); if (r.apolloId) ids.set(r.apolloId, r); if (r.emailOk) mails.set(r.email.toLowerCase(), r); });
    return {by, ids, co: (name) => by.get(adKey(name)) || [],
      person: (p) => ids.get(p.id) || (p.email && mails.get(String(p.email).toLowerCase())) || (by.get(adKey(p.org)) || []).find((r) => r.name && p.first && r.first.toLowerCase() === p.first.toLowerCase()) || null};
  }
  // 품목·예시 칩 여러 개 고르기: 검색어는 쉼표로 묶은 단어 목록이고, 칩을 누르면 그 단어를 넣거나 뺍니다
  const adTerms = P.wordsOf;
  const adHas = (q, w) => adTerms(q).some((x) => x.toLowerCase() === w.toLowerCase());
  const adProdTerms = (k, mode) => { const e = mode !== 'people' && adState().eng; return adTerms(e === 'ksure' ? KS_PROD[k] : e === 'kotra' ? KT_PROD[k] : AD_PROD[k][mode === 'people' ? 0 : 1]); };
  function adToggle(a, add, terms, keep) {
    let cur = adTerms(a.q);
    if (add) terms.forEach((w) => { if (!cur.some((x) => x.toLowerCase() === w.toLowerCase())) cur.push(w); });
    else cur = cur.filter((x) => !terms.some((w) => w.toLowerCase() === x.toLowerCase()) || keep.some((w) => w.toLowerCase() === x.toLowerCase()));
    a.q = cur.join(', ');
  }
  // 시트의 추천 제품 칸에 적을 품목: 그 결과를 찾을 때 고른 것(CSV처럼 검색 없이 연 목록은 지금 고른 것)
  const adRec = (r) => ((r && r.prods) || adState().prods).map((k) => P.PRODUCT_BY[k].ko).join(', ');
  const adRecHtml = (r) => { const t = adRec(r); return t ? `<p class="sub adr-rec">저장하면 시트의 추천 제품 칸에 <b>${esc(t)}</b>도 적습니다. <button type="button" class="link" data-act="ad-rec-x">적지 않기</button></p>` : ''; };
  const busyAt = (b) => (b ? ' aria-disabled="true"' : '');
  // 새로 시작할 때 앞의 오류 알림은 치웁니다
  const clearBad = () => $$('.toast.bad').forEach((x) => x.remove());
  // 원인 번호는 빼고 할 일만
  const plainErr = (e) => String((e && e.message) || e).replace(/\s*\(HTTP \d+\)/, '');
  // 저장이 안 됐거나 됐는지 모를 때: 누구인지 말하고, 다시 하기를 붙이고, 그 줄에도 남깁니다. 서버가 이미 있는 회사·사람은 건너뛰어 다시 눌러도 두 번 들어가지 않습니다
  function saveFail(name, key, e, again) {
    adState().fail[key] = e.unsure ? '저장됐는지 확인 안 됨' : '저장 안 됨';
    clearBad();
    toast(e.unsure ? `${name}: 저장됐는지 확인되지 않았습니다. 다시 저장해도 이미 있으면 한 번 더 들어가지 않습니다.` : `${name}: ${plainErr(e)}`, true, {label: '다시 저장', fn: again});
  }
  // 오늘 팀이 쓴 Apollo 횟수. 서버가 한 번 열 때마다 알려 줍니다(그 전에는 한도만 압니다)
  const apCap = () => (S.data.api || {}).apolloCap || 20;
  const apSeen = (r) => { if (r && r.used != null) S.apDay = {day: S.data.today, used: Number(r.used), cap: Number(r.cap) || apCap()}; };
  const apToday = () => (S.apDay && S.apDay.day === S.data.today ? S.apDay : null);
  const apFull = () => { const x = apToday(); return !!x && x.used >= x.cap; };
  const apNote = () => { const x = apToday(); return x ? `오늘 팀이 ${x.used}번 썼고 ${Math.max(0, x.cap - x.used)}번 남았습니다.` : `하루에 팀 전체가 ${apCap()}번까지 열 수 있습니다.`; };
  // 품목 칩은 찾는 곳마다 넣는 단어가 달라(K-SURE 는 품목명 단어), 바꿀 때 고른 칩의 단어만 새 단어로 바꿉니다. 직접 적은 단어는 그대로
  function adEng(k) {
    const a = adState(), old = [].concat(...a.prods.map((x) => adProdTerms(x, a.mode)));
    if (old.length) adToggle(a, false, old, []);
    a.eng = ['apollo', 'ksure', 'kotra'].includes(k) ? k : 'hunter'; a.err = a.errCode = ''; a.pick = new Map();
    a.prods.forEach((x) => adToggle(a, true, adProdTerms(x, a.mode), []));
    adKeepSoon();
  }
  const adReg = (o) => { const a = adState(); a.reg.push(o); return a.reg.length - 1; };
  const adBusy = (k) => !!adState().busy[k];

  async function adSearch(more) {
    const a = adState(), people = a.mode === 'people', hunter = !people && a.eng === 'hunter';
    if (a.loading) return;
    if (hunter) return huSearch();
    if (!people && a.eng === 'ksure') return ksSearch();
    if (!people && a.eng === 'kotra') return ktSearch();
    if (!a.q.trim() && !(people && a.domain)) return adNeed(people ? '찾을 바이어 특징이나 품목을 적어 주세요' : '찾을 회사 특징을 적어 주세요');
    const page = more ? ((people ? a.people : a.orgs) || {}).page + 1 || 1 : 1;
    if (!people) {
      const ok = await askBox('크레딧 1개를 써서 회사를 찾을까요?', [`“${a.q.trim()}”${a.country ? ' · ' + a.country : ''} · 최대 25곳`, '같은 검색은 24시간 동안 다시 차감하지 않습니다.', apFull() ? '오늘 팀이 쓸 수 있는 횟수를 다 썼습니다. 24시간 안에 했던 검색만 다시 볼 수 있습니다.' : apNote()], '찾기 · 1크레딧');
      if (!ok || a.loading) return;
    }
    const cond = adCond(), prods = a.prods.slice();
    a.more = !!more; adStart();
    try {
      if (people) {
        const r = await apiGet({action: 'apolloPeople', q: a.q.trim(), country: a.country, roles: a.roles, domain: a.domain, page});
        const prev = more && a.people ? a.people.list : [];
        const seen = new Set(prev.map((p) => p.id));
        a.people = {q: r.q, qEn: r.qEn, country: r.country, domain: r.domain, roles: r.roles, page: r.page, total: r.total, list: prev.concat(r.people.filter((p) => !seen.has(p.id))), last: r.people.length, cond, prods};
        toast(a.people.list.length ? `담당자 ${fmt(a.people.list.length)}명을 찾았습니다 · 0크레딧` : '조건에 맞는 사람이 없습니다');
      } else {
        const r = await apiPost({action: 'apolloOrgs', q: a.q.trim(), country: a.country, size: a.size, page}, '잠시 뒤 다시 시도해 주세요.');
        const prev = more && a.orgs ? a.orgs.list : [];
        a.orgs = {q: r.q, qEn: r.qEn, country: r.country, page: r.page, pages: r.pages, total: r.total, list: prev.concat(r.orgs), cached: r.cached, cond, prods}; apSeen(r);
        toast(r.cached ? '24시간 안에 같은 검색을 해서 크레딧을 쓰지 않았습니다' : `회사 ${fmt(r.orgs.length)}곳 · 크레딧 ${r.credits} 사용 (오늘 팀 ${r.used}/${r.cap})`);
      }
    } catch (e) { a.err = e.message || String(e); a.errCode = e.code || ''; }
    adDone();
  }
  // 찾기의 앞뒤: 앞 오류를 치우고, 끝나면 결과 제목으로 데려갑니다(휴대폰에서는 결과가 화면 밖에 있어서)
  function adStart() { const a = adState(); a.loading = true; a.err = a.errCode = ''; a.pick = new Map(); clearBad(); say('찾는 중입니다'); renderDiscover(); }
  function adDone() { const a = adState(); a.loading = false; say(''); adSaveState(); if (S.page === 'discover') { renderDiscover(); toResult('#h-adr', '#ad-form, .ask-eng, .empty, #ad-stale, .kt-top'); } }
  // 결과 제목으로. 그사이 다른 곳을 쓰고 있으면 초점은 건드리지 않습니다
  function toResult(sel, from) {
    const h = $(sel) || $('#main .empty[role]'), now = document.activeElement;
    if (!h) return;
    if (!now || now === document.body || (now.closest && now.closest(from))) focusTo(h);
    const t = h.getBoundingClientRect().top;
    if (t < 70 || t > window.innerHeight * 0.6) h.scrollIntoView({block: 'start'});
  }
  function adNeed(msg) { const q = $('#ad-q'); toast(msg); if (q) { q.setAttribute('aria-invalid', 'true'); q.focus(); } }
  // Hunter Discover 로 회사 찾기 (무료). 단어 조건으로 0곳이면 서버가 문장 검색(AI)으로 한 번 더 찾습니다
  async function huSearch() {
    const a = adState();
    if (!a.q.trim() && !a.country && a.ind === 'any') return adNeed('회사 특징 단어를 적거나 나라·업종을 골라 주세요');
    const cond = adCond(), prods = a.prods.slice();
    adStart();
    try {
      const r = await apiGet({action: 'hunterDiscover', q: a.q.trim(), country: a.country, ind: a.ind, size: a.size});
      a.hu = Object.assign(r, {cond, prods});
      toast(r.list.length ? `회사 ${fmt(r.list.length)}곳 (Hunter 전체 ${fmt(r.total)}곳) · 무료` : '조건에 맞는 회사가 없습니다');
    } catch (e) { a.err = e.message || String(e); a.errCode = e.code || ''; }
    adDone();
  }
  // 무료 플랜은 한 검색에 100곳까지라, 서버가 같은 조건을 직원 수·단어·업종·나라로 나눠 여러 번 찾은 뒤 합칩니다(more=1, 무료)
  async function huMore() {
    const a = adState(), r = a.hu;
    if (!r || a.huBusy) return;
    const run = a.huRun = (a.huRun || 0) + 1;
    a.huBusy = true; renderDiscover();
    try {
      const x = await apiGet({action: 'hunterDiscover', q: r.q, country: r.country, ind: r.ind, size: r.size, more: 1});
      if (a.hu !== r || a.huRun !== run) return;
      const before = r.list.length;
      a.hu = Object.assign(x, {cond: r.cond, prods: r.prods}); adSaveState();
      toast(x.list.length > before ? `회사 ${fmt(x.list.length - before)}곳을 더 찾아 모두 ${fmt(x.list.length)}곳 · 무료` : '더 찾은 회사가 없습니다');
    } catch (e) { if (a.huRun !== run) return; clearBad(); toast('더 찾지 못했습니다. ' + plainErr(e), true, {label: '다시 시도', fn: huMore}); } finally { if (a.huRun === run) a.huBusy = false; }
    if (S.page === 'discover') renderDiscover();
  }
  function huMoreHtml(r) {
    const a = adState(), m = r.more, api = S.data.api || {};
    if (!api.hunterMore || r.ai || r.total <= r.list.length && !m) return '';
    const btn = (label) => `<button class="btn" type="button" data-act="hu-more"${busyAt(a.huBusy)}>${a.huBusy ? '<span class="spin"></span> 나눠서 찾는 중… 1분쯤 걸립니다' : label}</button>${a.huBusy ? '<button class="btn" type="button" data-act="hu-stop">그만 찾기</button>' : ''}`;
    if (!m) return `<div class="hu-more-box"><p class="sub muted">Hunter 무료 플랜은 한 번에 100곳까지만 보여 줍니다. 아래 버튼을 누르면 같은 조건을 직원 수·단어·업종·나라별로 잘게 나눠 여러 번 찾은 뒤, 겹치는 회사를 빼고 합칩니다(무료).</p><div class="adr-more">${btn(`나머지 ${fmt(r.total - r.list.length)}곳도 찾기 · 무료`)}</div></div>`;
    const done = `${fmt(m.slices)}번 나눠 찾아 ${fmt(m.added)}곳을 더 모았습니다.`;
    if (m.stop === 'busy') return `<div class="hu-more-box"><p class="sub muted">${done} Hunter 요청 한도(분당 50번)에 걸려 여기서 멈췄습니다. 1분 뒤 이어서 찾으세요.</p><div class="adr-more">${btn('이어서 찾기 · 무료')}</div></div>`;
    if (m.stop === 'limit') return `<div class="hu-more-box"><p class="sub muted">${done} 한 번에 Hunter를 40번까지만 부릅니다. 남은 조건은 이어서 찾을 수 있습니다(이미 찾은 조건은 다시 묻지 않음).</p><div class="adr-more">${btn('이어서 찾기 · 무료')}</div></div>`;
    const gap = r.total - r.list.length;
    return `<p class="sub muted">${done}${gap > 0 ? ` 남은 ${fmt(gap)}곳은 Hunter에 직원 수 정보가 없거나${m.open ? ' 조건을 더 나눌 수 없어' : ''} 가져오지 못한 회사입니다. 나라·업종을 바꿔 찾으면 일부가 더 나옵니다.` : ''}</p>`;
  }
  async function huSaveKey(el) {
    const box = el.closest('.ch-key'), inp = box && box.querySelector('.ch-keyin'), key = inp ? inp.value.trim() : '';
    if (!key) return toast('키를 붙여 넣어 주세요', true);
    el.disabled = true; el.textContent = '확인 중…';
    try {
      const r = await apiPost({action: 'setHunterKey', key}, '잠시 뒤 다시 열어 확인해 주세요.');
      if (inp) inp.value = '';
      S.data.api.hunterKey = true; toast(`Hunter 키를 확인하고 저장했습니다${r.plan ? ' (' + r.plan + ' 플랜)' : ''}`);
      renderDiscover();
    } catch (e) { toast(e.message || String(e), true); el.disabled = false; el.textContent = '저장'; }
  }
  const huKeyForm = () => `<div class="ch-key"><p class="sub">Hunter는 회사 홈페이지와 이메일을 찾아 주는 서비스입니다. 무료로 가입하면 받는 비밀번호 같은 글자(<b>API 키</b>)를 여기에 한 번만 넣으면 됩니다. 회사 찾기는 무료이고, 키는 서버에만 저장됩니다.</p>
    <details class="more-d"><summary>키 받는 법 (약 2분)</summary><ol class="ch-steps"><li><a class="link" href="https://hunter.io/users/sign_up" target="_blank" rel="noopener noreferrer">hunter.io ↗</a>에 무료 가입하고 이메일 인증을 합니다.</li>
      <li>로그인 → 오른쪽 위 계정 메뉴 → <b>API</b> (<a class="link" href="https://hunter.io/api-keys" target="_blank" rel="noopener noreferrer">API 키 화면 ↗</a>)</li><li>나온 키를 복사해 아래 칸에 붙여 넣고 저장</li></ol></details>
    <div class="ch-keyrow"><input type="password" class="hm-in ch-keyin" autocomplete="off" spellcheck="false" placeholder="Hunter API 키" aria-label="Hunter API 키"><button class="btn btn-primary btn-sm" type="button" data-act="hu-key">저장</button></div></div>`;
  // 내 시트에 이미 있는 회사: 검색 단어가 회사명·소개·취급 품목에 들어 있고, 나라를 골랐으면 그 나라인 회사
  function adSheetHits() {
    const a = adState(), words = a.q.toLowerCase().split(/[,，;]+/).map((w) => w.trim()).filter((w) => w.length >= 2);
    const cty = AD_COUNTRIES.find(([k]) => k && k === a.country), m = new Map();
    if (!words.length && !cty) return [];
    (S.data.rows || []).forEach((r) => {
      if (!r.company) return;
      const hay = [r.company, r.intro, r.handles].join(' ').toLowerCase(), place = String(r.countryRaw || r.country || '').toLowerCase();
      if (words.length && !words.some((w) => hay.includes(w))) return;
      if (cty && !(place.includes(cty[0].toLowerCase()) || place.includes(cty[1]))) return;
      if (!m.has(r.ckey)) m.set(r.ckey, {name: r.company, rows: []});
      m.get(r.ckey).rows.push(r);
    });
    return [...m.values()];
  }
  // 회사 저장: 바이어 탭에 회사만 적힌 행(담당자 찾기 전). item.src 가 'hunter'·'ksure' 면 그 출처로 남깁니다
  /* 저장은 시트에 바로 들어가고 여기서 지울 수 없습니다. 그래서 누른 뒤 SAVE_HOLD 초를 기다렸다가 보냅니다. 그동안 같은 단추가 ‘저장 취소’입니다.
     창을 떠나거나 앱을 바꾸면 기다리지 않고 바로 보냅니다(눌렀는데 저장이 안 되는 일이 없게). 시간이 된 것은 줄을 세워 하나씩, 같은 종류의 회사는 한 번에 보냅니다 */
  const SAVE_HOLD = 5;
  const holds = new Map(), ready = [];
  let draining = false;
  const held = (key) => holds.has(key);
  function holdSave(key, name, job) {
    const draw = () => { if (S.page === 'discover') renderDiscover(); };
    if (holds.has(key)) { const x = holds.get(key); clearTimeout(x.t); if (x.el) x.el.remove(); holds.delete(key); draw(); toast(`${name}: 저장하지 않았습니다`); return; }
    if (adBusy(key) || ready.some((x) => x.key === key)) return;
    if (!job.sheet) return toast('저장할 바이어 탭을 먼저 고르세요', true);
    clearBad(); delete adState().fail[key];
    const x = {key, name, job, t: setTimeout(() => holdGo(key), SAVE_HOLD * 1000)};
    holds.set(key, x); draw();
    x.el = toast(`${name}: ${SAVE_HOLD}초 뒤 ${P.shortLabel(job.sheet)} 탭에 ${job.how || ''}저장합니다`, false, {label: '취소', fn: () => { if (holds.has(key)) holdSave(key, name, job); }});
  }
  function holdGo(key) {
    const x = holds.get(key); if (!x) return;
    clearTimeout(x.t); if (x.el) x.el.remove(); holds.delete(key); ready.push(x); holdDrain();
  }
  const holdAll = () => [...holds.keys()].forEach(holdGo);
  async function holdDrain() {
    if (draining) return;
    draining = true;
    while (ready.length) {
      const a = ready[0].job, same = a.kind === 'p' ? [ready[0]] : ready.filter((x) => x.job.kind === a.kind && x.job.src === a.src && x.job.sheet === a.sheet).slice(0, 100);
      same.forEach((x) => ready.splice(ready.indexOf(x), 1));
      try {
        if (a.kind === 'p') await adSavePerson(a.p, null, same[0].key);
        else if (a.kind === 'hm') { while (hmState().busy) await new Promise((r) => setTimeout(r, 200)); await hmAdd('buyers', same.map((x) => x.job.item), a.src, a.sheet); }
        else await adSaveCos(same.map((x) => [x.key, x.job.item]), a.sheet);
      } catch (e) { /* 저장 함수가 저마다 실패를 알립니다 */ }
    }
    draining = false;
  }
  const holdLabel = (key, l) => (held(key) ? '저장 취소' : l);
  const adSrc = (item) => (['hunter', 'ksure', 'kotra'].includes(item.src) ? item.src : 'apollo');
  async function adSaveCos(list, sheet) {
    const a = adState(), names = list.length > 1 ? `${list[0][1].name} 외 ${fmt(list.length - 1)}곳` : list[0][1].name;
    list = list.filter(([k]) => !a.busy[k]); if (!list.length) return;
    list.forEach(([k]) => { a.busy[k] = true; delete a.fail[k]; a.pick.delete(k); }); clearBad(); renderDiscover();
    try {
      const r = await apiPost({action: 'addCompanies', source: adSrc(list[0][1]), target: 'buyers', sheet, items: list.map(([, it]) => it)}, '시트에 들어갔는지 시트에서 확인해 주세요.');
      const ok = r.results.filter((x) => x.ok).length, no = r.results.find((x) => !x.ok);
      await reload(true);
      const row = ok && list.length === 1 && adIndex().co(list[0][1].name)[0];
      toast(ok ? `${P.shortLabel(r.sheet)} 탭에 “${names}” 저장${no ? ` · 건너뜀 ${fmt(r.results.length - ok)}곳` : ''}` : `${names}: ${(no && no.message) || '저장하지 않았습니다'}`, !ok, row ? {label: '담당자 찾으러 가기', fn: () => { S.back = {hash: curHash(), y: window.scrollY}; location.hash = buyerHref(row.id); }} : null);
    } catch (e) { list.forEach(([k]) => { a.fail[k] = e.unsure ? '저장됐는지 확인 안 됨' : '저장 안 됨'; }); saveFail(names, list[0][0], e, () => adSaveCos(list, sheet)); }
    list.forEach(([k]) => { delete a.busy[k]; });
    if (S.page === 'discover') renderDiscover();
  }
  // 고른 회사 한꺼번에. 어느 탭에 몇 곳이 들어가는지 먼저 묻습니다
  async function adSaveMany() {
    const h = hmState(), a = adState(), l = [...a.pick.entries()], ix = adIndex();
    if (a.busy.many) return;
    const todo = l.filter(([, it]) => !ix.co(it.name).length);
    if (!todo.length) return toast('저장할 회사를 고르세요');
    if (!h.sheet) return toast('저장할 바이어 탭을 먼저 고르세요', true);
    const rec = [...new Set(todo.map(([, it]) => it.recommend).filter(Boolean))].join(', ');
    if (!await askBox(`${fmt(todo.length)}곳을 시트에 저장할까요?`, [`저장할 탭: ${P.shortLabel(h.sheet)}${rec ? ` · 추천 제품: ${rec}` : ''}`, todo.slice(0, 5).map(([, it]) => it.name).join(', ') + (todo.length > 5 ? ` 외 ${fmt(todo.length - 5)}곳` : ''), '이미 시트에 있는 회사는 건너뜁니다. 저장한 줄은 이 화면에서 지울 수 없고, 시트에서 지워야 합니다.'], `${fmt(todo.length)}곳 저장`)) return;
    a.busy.many = true; clearBad(); renderDiscover();
    let ok = 0, skip = 0, sheet = h.sheet;
    try {
      for (let i = 0; i < todo.length; i += 100) {
        const part = todo.slice(i, i + 100), r = await apiPost({action: 'addCompanies', source: adSrc(part[0][1]), target: 'buyers', sheet: h.sheet, items: part.map(([, it]) => it)}, '시트에 들어갔는지 시트에서 확인해 주세요.');
        r.results.forEach((x) => { if (x.ok) ok++; else skip++; });
        part.forEach(([k]) => { a.pick.delete(k); delete a.fail[k]; }); sheet = r.sheet;
      }
      await reload(true);
      toast(`${P.shortLabel(sheet)} 탭에 ${fmt(ok)}곳 저장${skip ? ` · 이미 있어 건너뜀 ${fmt(skip)}곳` : ''}`);
    } catch (e) { a.pick.forEach((it, k) => { a.fail[k] = e.unsure ? '저장됐는지 확인 안 됨' : '저장 안 됨'; }); saveFail(`고른 ${fmt(a.pick.size)}곳`, 'many', e, adSaveMany); }
    delete a.busy.many;
    if (S.page === 'discover') renderDiscover();
  }
  // 담당자 저장: 같은 회사 행이 있으면 그 탭(회사만 적힌 행이면 그 줄)에, 없으면 고른 탭에 새 줄. 정보를 열면 가려진 줄을 실제 정보로 바꿉니다
  // 시트 저장 요청(addPerson). full = Apollo 정보 열기 결과(없으면 가려진 그대로 저장)
  function adPersonBody(p, full, sheet) {
    const a = adState(), nm = full ? full.name : p.full ? p.name : `${adPlain(p.name)} (성 일부 비공개, 열람 시 확인)`;
    return {action: 'addPerson', sheet, company: p.org, name: nm, title: (full && full.title) || p.title || '', email: full ? full.email : p.email || '',
      linkedin: full ? full.linkedin : p.linkedin || '', emailStatus: full ? full.emailStatus : p.emailStatus || '', apolloId: /^[A-Za-z0-9_-]{8,40}$/.test(p.id || '') ? p.id : '',
      country: p.country || adCountry(p.place), note: p.note || `Apollo 바이어 발굴${a.people && a.people.q ? ' · ' + a.people.q : ''}`};
  }
  const adPersonSheet = (p) => { const ix = adIndex(), rows = ix.co(p.org), mine = ix.ids.get(p.id); return p.sheet || (mine && mine.sheet) || adCoSheet(rows) || hmState().sheet; };
  // 담당자는 같은 회사가 이미 있는 탭에 들어갑니다(회사 줄이 비어 있으면 그 줄). 고른 탭과 다를 수 있어 저장하기 전에 알립니다
  const adCoSheet = (rows) => (rows.find((r) => !r.name) || rows[0] || {}).sheet || '';
  const adCoNote = (rows) => { const s = adCoSheet(rows); return s && s !== hmState().sheet ? `<p class="hu-foot adc-tab">담당자는 고른 탭이 아니라, 이 회사가 있는 <b>${esc(P.shortLabel(s))}</b> 탭에 저장됩니다.</p>` : ''; };
  async function adSavePerson(p, full, key) {
    const a = adState(), sheet = adPersonSheet(p);
    if (a.busy[key]) return;
    if (!sheet) return toast('저장할 바이어 탭을 먼저 고르세요', true);
    a.busy[key] = true; delete a.fail[key]; clearBad(); S.page === 'discover' ? renderDiscover() : route();
    try {
      const r = await apiPost(adPersonBody(p, full, sheet), '시트에 들어갔는지 시트에서 확인해 주세요.');
      toast(`${P.shortLabel(r.sheet)} 탭 ${r.row}행 ${r.replaced ? '가려진 이름을 실제 정보로 바꿈' : r.filled ? '회사 줄에 담당자 채움' : '담당자 추가'} · ${adPlain(full ? full.name : p.name)}${full || p.full ? '' : ' · 가린 이름, 이메일 없음'}`);
      await reload(true);
    } catch (e) { saveFail(adPlain(full ? full.name : p.name), key, e, () => adSavePerson(p, full, key)); }
    delete a.busy[key];
    if (S.page === 'discover') renderDiscover(); else route();
  }
  // 되돌릴 수 없는 일 앞의 확인 창. 다른 창과 같은 모양이고 Esc·바깥·뒤로 가기는 모두 취소입니다 → true/false
  function askBox(title, lines, yes) {
    if ($('#ask').open) return Promise.resolve(false); // 빠르게 두 번 눌러도 묻는 창은 하나
    return new Promise((ok) => {
      const dl = $('#ask'), was = document.activeElement; let over = false;
      const end = (v) => { if (over) return; over = true; if (dl.open) dl.close(); dl.innerHTML = ''; if (was && was.isConnected) focusTo(was); ok(v); }; // 닫힘 알림이 늦게 와도 다음에 연 창을 건드리지 않게 한 번만
      dl.innerHTML = `<div class="dlg-in"><header class="dlg-h"><h2 id="ask-t">${esc(title)}</h2></header><div class="dlg-b">${lines.map((l) => `<p>${esc(l)}</p>`).join('')}</div><footer class="dlg-f"><span class="spacer"></span><button class="btn" type="button" id="ask-no">취소</button><button class="btn btn-primary" type="button" id="ask-yes">${esc(yes)}</button></footer></div>`;
      $('#ask-yes').onclick = () => end(true); $('#ask-no').onclick = () => end(false);
      dl.addEventListener('close', () => end(false), {once: true});
      dlgOpen(dl); $('#ask-no').focus();
    });
  }
  async function adReveal(p, key) {
    const a = adState(), who = adPlain(p.name), draw = () => { if (S.page === 'discover') renderDiscover(); else route(); };
    if (a.busy[key]) return;
    if (apFull()) return toast(`오늘 팀 한도 ${apToday().cap}번을 다 썼습니다. 내일 다시 열 수 있습니다`, true);
    if (!await askBox('크레딧 1개를 써서 이메일을 열까요?', [`${who} · ${p.org}`, '주소를 찾았을 때만 1크레딧이 듭니다. 찾은 이메일과 LinkedIn 주소는 시트에 저장됩니다.', apNote()], '열기 · 1크레딧')) return;
    if (a.busy[key]) return;
    a.busy[key] = true; delete a.fail[key]; clearBad(); draw();
    let r = null;
    try { r = await apiPost({action: 'apolloReveal', id: p.id}, '크레딧을 썼는지는 Apollo에서 확인해 주세요.'); apSeen(r); }
    catch (e) {
      if (e.code === 'cap') S.apDay = {day: S.data.today, used: apCap(), cap: apCap()};
      else a.fail[key] = e.unsure ? '열렸는지 확인 안 됨' : '열지 못함';
      toast(e.unsure ? `${who}: 이메일이 열렸는지 확인되지 않았습니다. 크레딧을 썼는지는 Apollo에서 확인해 주세요. 6시간 안에 다시 열면 이미 연 정보에는 크레딧을 또 쓰지 않습니다.` : `${who}: ${plainErr(e)}`, true, e.code === 'cap' ? null : {label: '다시 열기', fn: () => adReveal(p, key)});
    }
    delete a.busy[key];
    if (r && !r.found) toast(`${who}: Apollo에서 정보를 찾지 못했습니다 (크레딧 0)`, true);
    else if (r) {
      toast(r.cached ? '6시간 안에 연 정보라 크레딧을 쓰지 않았습니다' : `정보를 열었습니다 · 크레딧 ${r.credits} (오늘 팀 ${r.used}/${r.cap})`);
      await adSavePerson(p, r.person, key);
      return;
    }
    draw();
  }
  // 이 브라우저에서 이메일을 연 적이 있는 회사인지. 연 때만 하루 기억하고 담당자 이름·이메일은 남기지 않습니다.
  // 서버가 결과를 6시간 갖고 있으므로 그 안에서만 0크레딧이라고 말합니다. 그 뒤에는 연 적이 있다고만 알립니다
  const huAgain = (dom) => { const x = (adState().huCo || {})[dom]; return x && x.got ? {free: !!x.at && Date.now() - x.at < 5.5 * 36e5} : null; };
  const huOpenLabel = (dom, l) => { const g = huAgain(dom); return !g ? l + ' · 최대 1크레딧' : g.free ? 'Hunter 이메일 다시 열기 · 0크레딧' : 'Hunter 이메일 다시 열기 · 연 적 있음'; };
  // Hunter 회사 카드의 ‘담당자 이메일’(v22): 도메인 검색으로 구매·경영·영업 담당자 이메일을 최대 10개 엽니다. 찾았을 때만 1크레딧, 같은 달 같은 회사는 0
  async function huMail(o, key) {
    const a = adState();
    if (a.busy[key]) return;
    a.busy[key] = true; // 남은 크레딧을 물어보는 동안 또 눌러도 한 번만
    let left = a.huLeft, yes = false; const again = huAgain(o.domain);
    if (left == null) { try { left = a.huLeft = (await apiGet({action: 'hunterCredits'})).left; } catch (e) { left = null; } }
    yes = await askBox('Hunter에서 담당자 이메일을 열까요?', [`${o.name} · ${o.domain}`, '구매·경영·영업 담당자 이메일을 최대 10명까지 엽니다. ' + (again && again.free ? '조금 전에 연 회사라 크레딧을 쓰지 않습니다.' : (again ? '전에 연 적이 있는 회사입니다. ' : '') + '찾았을 때만 1크레딧이 들고, 이번 달에 이미 찾은 회사는 0입니다.'), left != null ? `남은 Hunter 크레딧은 ${left}개입니다.` : '남은 크레딧은 확인하지 못했습니다.'], again && again.free ? '다시 열기 · 0크레딧' : '열기 · 최대 1크레딧');
    if (!yes) { delete a.busy[key]; return false; }
    delete a.fail[key]; clearBad(); if (S.page === 'discover') renderDiscover();
    let done = false;
    try {
      const r = await apiPost({action: 'hunterDomain', domain: o.domain}, '크레딧을 썼는지는 Hunter에서 확인해 주세요.');
      (a.huMail || (a.huMail = {}))[o.domain] = r; done = true;
      if (a.huHide) delete a.huHide[o.domain];
      const was = (a.huCo || (a.huCo = {}))[o.domain] || {};
      a.huCo[o.domain] = {name: o.name, domain: o.domain, country: o.country, city: o.city, emails: o.emails, got: r.people.length > 0, at: r.cached ? was.at || 0 : Date.now()};
      if (r.left != null) a.huLeft = r.left;
      adSaveState();
      toast(!r.people.length ? `${o.name}: Hunter가 담당자 이메일을 찾지 못했습니다 (크레딧 0)`
        : r.cached ? `6시간 안에 연 회사라 크레딧을 쓰지 않았습니다 · 담당자 ${r.people.length}명`
        : `담당자 ${r.people.length}명 이메일을 열었습니다 · 최대 1크레딧${r.left != null ? ` · 남은 크레딧 ${r.left}` : ''}`);
    } catch (e) {
      a.fail[key] = e.unsure ? '열렸는지 확인 안 됨' : '열지 못함';
      toast(e.unsure ? `${o.name}: 이메일이 열렸는지 확인되지 않았습니다. 다시 열어도 이번 달에 이미 찾은 회사에는 크레딧을 또 쓰지 않습니다.` : `${o.name}: ${plainErr(e)}`, true, {label: '다시 열기', fn: () => huMail(o, key)});
    }
    delete a.busy[key];
    if (S.page === 'discover') renderDiscover();
    return done;
  }
  const HU_ST = {valid: '확인된 주소', accept_all: '맞는 주소인지 확인 못 함(반송될 수 있음)', unknown: '확인 안 됨'};
  // 카드에는 앞의 HU_PREVIEW 명만, 나머지는 ‘모두 보기’ 페이지(#/discover/hunter/<도메인>)에서
  const HU_PREVIEW = 5;
  function huPeopleHtml(o, m, ix, all) {
    if (!m.people.length) return `<p class="hu-none">Hunter가 이 도메인에서 담당자 이메일을 찾지 못했습니다 (크레딧 0). LinkedIn이나 회사 웹사이트로 찾아보세요.</p>`;
    const extra = all ? 0 : Math.max(0, m.people.length - HU_PREVIEW);
    const list = (all ? m.people : m.people.slice(0, HU_PREVIEW)).map((x) => adPersonLi({id: 'hu:' + x.email, name: x.name || x.email.split('@')[0], first: x.first, full: true, title: x.title, email: x.email, linkedin: x.linkedin, hasEmail: true,
      emailStatus: x.status === 'valid' ? 'verified' : x.status ? 'unverified' : '', org: o.name, domain: o.domain, country: o.country,
      place: [x.decision ? '결정권자' : '', x.deptKo ? x.deptKo + ' 부서' : '', `정확도 ${x.confidence}%`, HU_ST[x.status] || ''].filter(Boolean).join(' · '),
      note: `Hunter 도메인 검색 · ${o.domain}`}, ix, true)).join('');
    return `<ul class="pb">${list}</ul>${extra ? `<a class="more hu-more" data-act="hu-all" href="#/discover/hunter/${encodeURIComponent(o.domain)}">담당자 ${m.people.length}명 모두 보기 (${extra}명 더) →</a>` : ''}${all ? '' : adCoNote(ix.co(o.name))}<p class="hu-foot">${m.all ? '구매·경영·영업 부서 이메일이 없어 부서 조건 없이 찾은 결과입니다. ' : ''}Hunter 전체 ${fmt(m.total)}명 중 ${fmt(m.people.length)}명 · 정확도는 Hunter가 추정한 값입니다. <b>담당자 저장</b>을 누른 사람만 시트에 들어갑니다.</p>`;
  }
  // Hunter 담당자 전체 (#/discover/hunter/<도메인>): 연 담당자를 모두 보고 골라 저장
  function renderHuPeople() {
    const a = adState(), dom = S.huDom || '', m = (a.huMail || {})[dom], o = (a.huCo || {})[dom] || {name: (m && m.org) || dom, domain: dom, country: '', emails: {total: 1}};
    a.reg = []; a.view = [];
    const ix = adIndex(), h = hmState(), d = S.data, rows = ix.co(o.name);
    const sheetOpts = d.sheets.map((x) => `<option value="${esc(x.name)}"${x.name === h.sheet ? ' selected' : ''}>${esc(x.label)}</option>`).join('');
    const busy = adBusy('m:' + dom);
    const body = m ? huPeopleHtml(o, m, ix, true) : `<div class="empty"><b>열어 둔 담당자 목록이 없습니다</b><span>담당자 이메일은 개인 정보라 이 브라우저에 남겨 두지 않습니다. 다시 열어도 같은 달에는 크레딧을 또 쓰지 않습니다.</span>${dom ? `<button class="btn btn-sm btn-primary" type="button" data-act="hu-mail" data-i="${adReg(o)}" data-k="${esc(dom)}"${busyAt(busy)}>${busy ? '<span class="spin"></span>' : '담당자 이메일 다시 열기'}</button>` : ''}</div>`;
    $('#main').innerHTML = `<nav class="crumb" aria-label="이동"><a class="btn btn-sm" href="#/discover">← 회사 발굴</a></nav>
      <section class="page-head"><div><h1>${esc(o.name)} <span class="muted">담당자${m ? ' ' + fmt(m.people.length) + '명' : ''}</span></h1>
        <p class="lede hu-lede"><a class="link" href="https://${esc(dom)}" target="_blank" rel="noopener noreferrer">${esc(dom)} ↗</a>${o.country ? ' · ' + esc([o.city, o.country].filter(Boolean).join(', ')) : ''}${rows.length ? ' · <span class="pill ok">회사 저장됨</span>' : ''}</p>
        <p class="lede hu-lede">연락할 사람만 <b>담당자 저장</b>을 누르세요.</p></div>
        ${adCoSheet(rows) ? `<p class="sub ask-save">저장되는 탭 <b>${esc(P.shortLabel(adCoSheet(rows)))}</b><br>이 회사가 있는 탭입니다</p>` : `<label class="ask-sel ask-save">저장할 탭 <select id="ad-sheet" aria-label="저장할 바이어 탭">${sheetOpts}</select></label>`}</section>
      <article class="adc hu-all">${body}</article>`;
    const sh = $('#ad-sheet'); if (sh) sh.addEventListener('change', () => { h.sheet = sh.value; adKeepSoon(); });
    document.title = `${o.name} 담당자 · ` + document.title;
    if (S.huShown !== dom) { S.huShown = dom; window.scrollTo(0, 0); }
  }
  // 상세·저장한 회사에서 “Apollo에서 이 회사 담당자 찾기”
  function adFindFor(company, domain) {
    const a = adState();
    delete S.ys['#/discover/people'];
    adMode('people'); a.domain = domain || ''; a.q = domain ? '' : adPlain(company); a.prods = []; a.people = null; a.err = ''; a.auto = true; // 회사 검색어는 따로 남아 있어 돌아오면 그대로입니다
    location.hash = '#/discover/people';
  }

  /* Apollo 웹에서 내보낸 CSV(People·Companies) 가져오기: 브라우저에서만 읽고, 저장을 누른 회사·담당자만 시트에 들어갑니다 */
  function csvParse(text) {
    const out = []; let row = [], cell = '', q = false;
    for (let i = 0; i < text.length; i++) {
      const ch = text[i];
      if (q) { if (ch === '"') { if (text[i + 1] === '"') { cell += '"'; i++; } else q = false; } else cell += ch; }
      else if (ch === '"') q = true;
      else if (ch === ',') { row.push(cell); cell = ''; }
      else if (ch === '\n' || ch === '\r') { if (ch === '\r' && text[i + 1] === '\n') i++; row.push(cell); if (row.some((c) => c.trim())) out.push(row); row = []; cell = ''; }
      else cell += ch;
    }
    row.push(cell); if (row.some((c) => c.trim())) out.push(row);
    return out;
  }
  function adCsvRead(text) {
    const rows = csvParse(String(text || '').replace(/^﻿/, ''));
    if (rows.length < 2) throw new Error('CSV에 내용이 없습니다.');
    const head = rows[0].map((h) => h.trim().toLowerCase());
    const at = (...names) => { for (const n of names) { const i = head.indexOf(n); if (i >= 0) return i; } return -1; };
    const c = {first: at('first name'), last: at('last name'), title: at('title'), co: at('company name', 'company', 'account name'), email: at('email'), est: at('email status'),
      li: at('person linkedin url'), web: at('website', 'company website'), coli: at('company linkedin url', 'linkedin url'), country: at('country', 'company country'), city: at('city', 'company city'),
      emp: at('# employees', 'employees'), ind: at('industry'), kw: at('keywords'), id: at('apollo contact id', 'apollo id', 'person id')};
    if (c.co < 0) throw new Error('‘Company’ 열이 없습니다. Apollo에서 People 또는 Companies 목록을 CSV로 내보낸 파일인지 확인해 주세요.');
    const g = (r, i) => (i >= 0 ? String(r[i] || '').trim() : '');
    const people = [], orgs = new Map();
    rows.slice(1, 2001).forEach((r) => {
      const org = g(r, c.co); if (!org) return;
      const k = adKey(org);
      if (!orgs.has(k)) orgs.set(k, {name: org, domain: g(r, c.web).replace(/^https?:\/\//, '').replace(/^www\./, '').replace(/\/.*$/, ''), website: g(r, c.web), linkedin: g(r, c.coli),
        country: g(r, c.country), city: g(r, c.city), employees: g(r, c.emp), industry: g(r, c.ind), keywords: g(r, c.kw).split(/\s*,\s*/).filter(Boolean).slice(0, 6), csv: true});
      const name = [g(r, c.first), g(r, c.last)].filter(Boolean).join(' ');
      if (name) people.push({id: g(r, c.id), name, first: g(r, c.first), title: g(r, c.title), org, domain: orgs.get(k).domain, email: g(r, c.email), emailStatus: g(r, c.est),
        linkedin: /^https:\/\/([a-z]{2,3}\.)?linkedin\.com\//i.test(g(r, c.li)) ? g(r, c.li) : '', place: [g(r, c.city), g(r, c.country)].filter(Boolean).join(', '), country: g(r, c.country), full: true, note: 'Apollo CSV'});
    });
    return {people, orgs: [...orgs.values()]};
  }
  function adCsvImport(file) {
    if (!file) return;
    if (file.size > 5e6) return toast('5MB보다 큰 CSV는 나눠서 넣어 주세요', true);
    const rd = new FileReader();
    rd.onload = () => {
      try {
        const x = adCsvRead(rd.result), a = adState();
        if (x.people.length) { adMode('people'); a.people = {q: file.name, csv: true, page: 1, total: x.people.length, list: x.people, last: 0}; a.csvOrgs = x.orgs; location.hash = '#/discover/people'; }
        else { adMode('company'); a.eng = 'apollo'; a.orgs = {q: file.name, csv: true, page: 1, pages: 1, total: x.orgs.length, list: x.orgs}; location.hash = '#/discover/company'; }
        a.err = ''; toast(`CSV에서 회사 ${fmt(x.orgs.length)}곳${x.people.length ? ` · 담당자 ${fmt(x.people.length)}명` : ''}을 읽었습니다. 저장을 누른 것만 시트에 들어갑니다`);
        renderDiscover();
      } catch (e) { toast(e.message || String(e), true); }
    };
    rd.readAsText(file);
  }

  /* ---------- K-SURE 바이어 검색 (v24, 공공데이터포털 무료) ----------
     한국무역보험공사가 가진 해외 바이어(바이어명·업종·품목)를 나라(필수)·업종코드·품목 단어로 찾습니다. 찾은 바이어는 시트 숨김 탭(DB)에 쌓입니다.
     나라·업종 코드는 사용자가 준 '바이어_검색_코드집.xlsx'(국가·업종 4 Level)에서 옮겼습니다. */
  const KS_CTRY = [["627","가나"],["625","가봉"],["534","가이아나"],["626","감비아"],["532","과달루프"],["530","과테말라"],["125","괌"],["531","그레나다"],["327","그리스"],["329","그린랜드"],["628","기니"],["629","기니비사우"],["652","나미비아"],["582","나바사섬"],["720","나우루"],["651","나이지리아"],["609","남수단"],["657","남아프리카공화국"],["741","남조지아.남샌드위치군도"],["349","네덜란드"],["155","네팔"],["350","노르웨이"],["745","노포크 아일랜드"],["703","뉴질랜드"],["704","뉴칼레도니아"],["768","니우에"],["650","니제르"],["552","니카라과"],["120","대만"],["317","덴마크"],["521","도미니카 연방"],["520","도미니카공화국"],["325","독일"],["782","동티모르"],["145","라오스"],["636","라이베리아"],["339","라트비아"],["361","러시아"],["240","레바논"],["635","레소토"],["655","레위니옹"],["353","루마니아"],["340","룩셈부르크"],["659","르완다"],["637","리비아"],["341","리투아니아"],["338","리히텐슈타인"],["638","마다가스카르"],["766","마샬군도"],["647","마요뜨"],["150","마카오"],["641","말라위"],["151","말레이시아"],["642","말리"],["547","말티니크"],["335","맨섬"],["550","멕시코"],["347","모나코"],["645","모로코"],["644","모리셔스"],["643","모리타니아"],["646","모잠비크"],["375","몬테네그로"],["548","몬트세라트"],["346","몰도바"],["152","몰디브"],["345","몰타"],["154","몽골"],["450","미국"],["581","미국령 버진군도"],["761","미국령 사모아"],["117","미얀마"],["713","미크로네시아"],["772","바누아투"],["210","바레인"],["508","바베이도스"],["362","바티칸"],["507","바하마"],["115","방글라데시"],["509","버뮤다"],["580","베네수엘라"],["605","베넹"],["176","베트남"],["315","벨기에"],["316","벨라루스"],["512","벨리즈"],["313","보스니아-헤르체코비나"],["606","보츠와나"],["510","볼리비아"],["607","부룬디"],["623","부르키나파소"],["116","부탄"],["153","북마리아나 군도"],["343","북마케도니아"],["104","북한"],["314","불가리아"],["511","브라질"],["118","브루나이"],["760","사모아"],["255","사우디아라비아"],["215","사이프러스"],["354","산 마리노"],["666","상투메프린시페"],["667","세네갈"],["356","세르비아"],["668","세이셸"],["566","세인트 루시아"],["571","세인트 빈센트 그레나딘"],["563","세인트 키츠 네비스"],["490","세인트 피에르 미켈론"],["675","세인트헬레나"],["670","소말리아"],["740","솔로몬제도"],["673","수단"],["570","수리남"],["175","스리랑카"],["372","스발바르"],["357","스웨덴"],["358","스위스"],["355","스페인"],["319","슬로바키아"],["370","슬로베니아"],["259","시리아"],["669","시에라리온"],["171","싱가포르"],["280","아랍에미리트 연합"],["505","아루바"],["306","아르메니아"],["503","아르헨티나"],["330","아이슬란드"],["540","아이티"],["331","아일랜드"],["307","아제르바이잔"],["110","아프가니스탄"],["310","안도라"],["371","알랜드아일랜드"],["305","알바니아"],["602","알제리"],["603","앙골라"],["504","앤티가 바부다"],["501","앵귈라"],["621","에리트리아"],["674","에스와티니"],["322","에스토니아"],["525","에콰도르"],["620","에티오피아"],["527","엘살바도르"],["360","영국"],["506","영국령 버진군도"],["137","영국령 인도양지역"],["285","예멘"],["245","오만"],["311","오스트리아"],["542","온두라스"],["230","요르단"],["687","우간다"],["575","우루과이"],["367","우즈베키스탄"],["366","우크라이나"],["774","월리스푸투나제도"],["221","이라크"],["220","이란"],["223","이스라엘"],["618","이집트"],["332","이탈리아"],["135","인도"],["136","인도네시아"],["140","일본"],["544","자메이카"],["692","잠비아"],["619","적도기니"],["323","조지아"],["121","중국"],["613","중앙아프리카공화국"],["617","지부티"],["326","지브랄타"],["694","짐바브웨"],["368","차넬군도(건지)"],["363","차넬군도(저지)"],["614","차드"],["318","체코"],["516","칠레"],["611","카나리 군도"],["610","카메룬"],["612","카보베르데"],["333","카자흐스탄"],["250","카타르"],["181","캄보디아"],["410","캐나다"],["630","케냐"],["513","케이만군도"],["608","코모로"],["376","코소보"],["518","코스타리카"],["744","코코스 군도"],["616","코트디부아르"],["517","콜롬비아"],["615","콩고"],["691","콩고민주공화국"],["519","쿠바"],["235","쿠웨이트"],["763","쿡제도"],["12","퀴라소"],["312","크로아티아"],["743","크리스마스섬"],["334","키르기즈공화국"],["765","키리바시"],["364","타지키스탄"],["690","탄자니아"],["180","태국"],["573","터크스 카이코스군도"],["680","토고"],["770","토켈라우"],["755","통가"],["365","투르크메니스탄"],["762","투발루"],["681","튀니지"],["275","튀르키예(구 터키)"],["572","트리니다드토바고"],["557","파나마"],["558","파라과이"],["160","파키스탄"],["732","파푸아뉴기니"],["730","팔라우"],["248","팔레스타인"],["781","페로군도"],["560","페루"],["352","포르투갈"],["528","포클랜드군도"],["351","폴란드"],["562","푸에르토리코"],["321","프랑스"],["709","프랑스령 극남군도"],["529","프랑스령 기아나"],["13","프랑스령 생마르탱"],["711","프랑스령 폴리네시아"],["702","피지"],["769","피트케안군도"],["320","핀란드"],["165","필리핀"],["712","허드섬"],["328","헝가리"],["701","호주"],["130","홍콩"]];
  const KS_IND_ALL = [["식료품 제조업",[["10110","도축업"],["10111","육류 도축업(가금류 제외)"],["10112","가금류 도축업"],["10121","가금류 가공 및 저장 처리업"],["10122","육류 포장육 및 냉동육 가공업 (가금류 제외)"],["10129","육류 기타 가공 및 저장처리업 (가금류 제외)"],["10211","수산동물 훈제, 조리 및 유사 조제식품 제조업"],["10212","수산동물 건조 및 염장품 제조업"],["10213","수산동물 냉동품 제조업"],["10219","기타 수산동물 가공 및 저장 처리업"],["10220","수산식물 가공 및 저장 처리업"],["10301","김치류 제조업"],["10302","과실 및 그 외 채소 절임식품 제조업"],["10309","기타 과실ㆍ채소 가공 및 저장 처리업"],["10401","동물성 유지 제조업"],["10402","식물성 유지 제조업"],["10403","식용 정제유 및 가공유 제조업"],["10411","동물성 유지 제조업"],["10412","식물성 유지 제조업"],["10413","식용 정제유 및 가공유 제조업"],["10421","액상시유 및 기타 낙농제품 제조업"],["10422","아이스크림 및 기타 식용빙과류 제조업"],["10501","액상시유 및 기타 낙농제품 제조업"],["10502","아이스크림 및 기타 식용빙과류 제조업"],["10511","곡물 도정업"],["10512","곡물 제분업"],["10513","곡물 혼합분말 및 반죽 제조업"],["10519","기타 곡물 가공품 제조업"],["10520","전분제품 및 당류 제조업"],["10601","떡류 제조업"],["10602","빵류 제조업"],["10603","과자류 및 코코아 제품 제조업"],["10611","곡물 도정업"],["10612","곡물 제분업"],["10613","곡물 혼합분말 및 반죽 제조업"],["10619","기타 곡물 가공품 제조업"],["10620","전분제품 및 당류 제조업"],["10701","도시락류 제조업"],["10709","기타 식사용 가공처리 조리식품 제조업"],["10711","떡류 제조업"],["10712","빵류 제조업"],["10713","과자류 및 코코아 제품 제조업"],["10720","설탕 제조업"],["10730","면류, 마카로니 및 유사식품 제조업"],["10741","식초, 발효 및 화학 조미료 제조업"],["10742","천연 및 혼합조제 조미료 제조업"],["10743","장류 제조업"],["10749","기타 식품 첨가물 제조업"],["10751","도시락류 제조업"],["10759","기타 식사용 가공처리 조리식품 제조업"],["10791","커피 가공업"],["10792","차류 가공업"],["10793","수프 및 균질화식품 제조업"],["10794","두부 및 유사식품 제조업"],["10795","인삼식품 제조업"],["10796","건강보조용 액화식품 제조업"],["10797","건강기능식품 제조업"],["10798","도시락 및 식사용 조리식품 제조업"],["10799","그 외 기타 식료품 제조업"],["10800","동물용 사료 및 조제식품 제조업"],["10801","배합 사료 제조업"],["10802","단미 사료 및 기타 사료 제조업"],["10810","설탕 제조업"],["10820","면류, 마카로니 및 유사식품 제조업"],["10831","식초, 발효 및 화학 조미료 제조업"],["10832","천연 및 혼합조제 조미료 제조업"],["10833","장류 제조업"],["10839","기타 식품 첨가물 제조업"],["10891","커피 가공업"],["10892","차류 가공업"],["10893","수프 및 균질화식품 제조업"],["10894","두부 및 유사식품 제조업"],["10895","인삼식품 제조업"],["10896","건강보조용 액화식품 제조업"],["10897","건강기능식품 제조업"],["10899","그 외 기타 식료품 제조업"],["10901","반려동물용 사료 제조업"],["10902","배합 사료 제조업"],["10903","단미 사료 및 기타 사료 제조업"]]],["음료 제조업",[["11111","탁주 및 약주 제조업"],["11112","맥아 및 맥주 제조업"],["11113","맥아 및 맥주 제조업"],["11119","발효주 제조업"],["11121","주정 제조업"],["11122","소주 제조업"],["11129","기타 증류주 및 합성주 제조업"],["11201","얼음 제조업"],["11202","생수 생산업"],["11209","기타 비알코올 음료 제조업"]]],["도매·상품 중개업",[["46201","곡물 및 유지작물 도매업"],["46202","종자 및 묘목 도매업"],["46203","사료 도매업"],["46204","화훼류 및 식물 도매업"],["46205","육지동물 및 반려동물 도매업"],["46209","기타 산업용 농산물 도매업"],["46311","과실류 도매업"],["46312","채소류, 서류 및 향신작물류 도매업"],["46313","육류 도매업"],["46314","건어물 및 젓갈류 도매업"],["46315","신선, 냉동 및 기타 수산물 도매업"],["46319","기타 신선식품 및 단순 가공식품 도매업"],["46321","육류 가공식품 도매업"],["46322","수산물 가공식품 도매업"],["46323","빵류, 과자류, 당류, 초콜릿 도매업"],["46324","낙농품 및 동.식물성 유지 도매업"],["46325","커피 및 차류 도매업"],["46326","조미료 도매업"],["46329","기타 가공식품 도매업"],["46331","주류 도매업"],["46332","비알코올음료 도매업"],["46333","담배 도매업"],["46800","상품 종합 도매업"]]],["소매업",[["47111","백화점"],["47112","대형 마트"],["47119","기타 대형 종합 소매업"],["47121","슈퍼마켓"],["47122","체인화 편의점"],["47129","기타 음ㆍ식료품 위주 종합 소매업"],["47130","면세점"],["47190","그 외 기타 종합 소매업"],["47211","곡물, 곡분 및 가축 사료 소매업"],["47212","육류 소매업"],["47213","건어물 및 젓갈류 소매업"],["47214","신선, 냉동 및 기타 수산물 소매업"],["47215","채소, 과실 및 뿌리작물 소매업"],["47216","빵류, 과자류 및 당류 소매업"],["47217","건강보조식품 소매업"],["47218","조리 반찬류 소매업"],["47219","기타 신선식품 및 단순 가공식품 소매업"],["47221","빵류, 과자류 및 당류 소매업"],["47222","건강보조식품 소매업"],["47223","조리 반찬류 소매업"],["47229","기타 가공식품 소매업"],["47231","음료 소매업"],["47232","담배 소매업"]]],["음식점·주점업",[["56111","한식 일반 음식점업"],["56112","한식 면요리 전문점"],["56113","한식 육류요리 전문점"],["56114","한식 해산물요리 전문점"],["56119","기타 외국식 음식점업"],["56120","기관구내식당업"],["56121","중식 음식점업"],["56122","일식 음식점업"],["56123","서양식 음식점업"],["56129","기타 외국식 음식점업"],["56130","기관 구내식당업"],["56131","출장 음식 서비스업"],["56132","이동 음식업"],["56141","출장 음식 서비스업"],["56142","이동 음식점업"],["56150","제과점업"],["56161","피자, 햄버거, 샌드위치 및 유사 음식점업"],["56162","치킨 전문점"],["56191","김밥 및 기타 간이 음식점업"],["56192","피자, 햄버거, 샌드위치 및 유사 음식점업"],["56193","치킨 전문점"],["56194","김밥 및 기타 간이 음식점업"],["56199","간이음식 포장 판매 전문점"],["56211","일반 유흥주점업"],["56212","무도 유흥주점업"],["56213","생맥주 전문점"],["56219","기타 주점업"],["56220","비알콜 음료점업"],["56221","커피 전문점"],["56229","기타 비알코올 음료점업"]]]];
  // 주요 나라(먼저 보임)와, 저장할 때 시트에 영어 나라 이름으로 적기 위한 표
  const KS_TOP = ['450', '410', '360', '325', '321', '349', '315', '355', '332', '351', '357', '701', '703', '140', '120', '130', '171', '165', '151', '176', '180', '136', '121', '135', '280', '255', '550', '517', '516', '575', '511'];
  const KS_EN = Object.fromEntries(AD_COUNTRIES.filter(([k]) => k).map(([en, ko]) => [ko, en]).concat([['아랍에미리트 연합', 'United Arab Emirates'], ['중국', 'China'], ['인도', 'India']]));
  const KS_NM = Object.fromEntries(KS_CTRY);
  // 락토코리아 추천 업종 (서버 KS_FOOD 와 같은 묶음, 'food' 로 한 번에 찾음)
  const KS_REC = [['46329', '기타 가공식품 도매업'], ['46326', '조미료 도매업'], ['46201', '곡물 및 유지작물 도매업'], ['46322', '수산물 가공식품 도매업'], ['46102', '음·식료품 중개업'],
    ['47121', '슈퍼마켓'], ['47129', '음·식료품 위주 종합 소매업'], ['10513', '곡물 혼합분말 및 반죽 제조업'], ['10512', '곡물 제분업'], ['10519', '기타 곡물 가공품 제조업'],
    ['10832', '천연 및 혼합조제 조미료 제조업'], ['10709', '기타 식사용 가공처리 조리식품 제조업'], ['10899', '그 외 기타 식료품 제조업'], ['10820', '면류 제조업'], ['10301', '김치류 제조업']];
  const KS_INDNM = Object.fromEntries([].concat(...KS_IND_ALL.map(([, l]) => l)).concat(KS_REC));
  // 품목 칩: K-SURE 품목명(영어·한글 부분 일치)에 넣을 단어
  const KS_PROD = {kimchi: 'kimchi, korean food', pancake: 'flour mix, korean food', tempura: 'batter, flour mix', chicken: 'batter, breading, flour mix'};
  const KS_EX = ['food', 'grocery', 'flour', 'noodle', 'sauce', '식품'];
  const KS_WEB = 'https://ksight.ksure.or.kr/find-buyer';
  const ksCtryNm = (c) => KS_NM[c] || c;
  function ksCtrySel(v) {
    const top = KS_TOP.filter((c) => KS_NM[c]).map((c) => `<option value="${c}"${c === v ? ' selected' : ''}>${esc(KS_NM[c])}</option>`).join('');
    const all = KS_CTRY.map(([c, n]) => `<option value="${c}"${c === v && !KS_TOP.includes(c) ? ' selected' : ''}>${esc(n)}</option>`).join('');
    return `<label class="ask-sel"><span class="sr">나라</span><select id="ks-ctry" aria-label="나라 (K-SURE 국가코드)"><optgroup label="주요 나라">${top}</optgroup><optgroup label="모든 나라 (가나다순)">${all}</optgroup></select></label>`;
  }
  function ksIndSel(v) {
    const o = (k, l) => `<option value="${k}"${k === v ? ' selected' : ''}>${esc(l)}</option>`;
    return `<label class="ask-sel"><span class="sr">업종</span><select id="ks-ind" aria-label="업종 (K-SURE 업종코드)">${o('food', '락토 추천 업종 전체')}${o('', '업종 상관없음 (품목 단어로)')}
      <optgroup label="락토 추천 업종">${KS_REC.map(([k, l]) => o(k, `${l} · ${k}`)).join('')}</optgroup>
      ${KS_IND_ALL.map(([g, list]) => `<optgroup label="${esc(g)}">${list.map(([k, l]) => o(k, `${l} · ${k}`)).join('')}</optgroup>`).join('')}</select></label>`;
  }
  async function ksSearch() {
    const a = adState();
    if (!a.ksCtry) return toast('나라를 골라 주세요', true);
    if (!a.ksInd && !a.q.trim()) return adNeed('업종을 고르거나 품목 단어를 적어 주세요');
    const cond = adCond(), prods = a.prods.slice();
    adStart();
    try {
      const r = await apiGet({action: 'ksure', ctry: a.ksCtry, ind: a.ksInd, q: a.q.trim()});
      a.ks = Object.assign(r, {cond, prods}); a.ksF = {q: '', ind: '', fresh: false};
      if (S.data.api) S.data.api.ksureDb = r.db;
      toast(r.source === 'db' ? `미리 모아 둔 자료에서 ${fmt(r.list.length)}곳을 찾았습니다` : r.list.length ? `바이어 ${fmt(r.list.length)}곳을 찾았습니다` : '조건에 맞는 바이어가 없습니다');
    } catch (e) { a.err = e.message || String(e); a.errCode = e.code || ''; }
    adDone();
  }
  async function ksSaveKey(el) {
    const box = el.closest('.ch-key'), inp = box && box.querySelector('.ch-keyin'), key = inp ? inp.value.trim() : '';
    if (!key) return toast('인증키를 붙여 넣어 주세요', true);
    el.disabled = true; el.textContent = '확인 중…';
    try {
      const r = await apiPost({action: 'setKsureKey', key}, '잠시 뒤 다시 열어 확인해 주세요.');
      if (inp) inp.value = '';
      S.data.api.ksureKey = true;
      toast(r.buyer && r.pay ? '인증키를 확인하고 저장했습니다 (바이어 검색·수출결제정보)' : `인증키를 저장했습니다. ${r.note || ''}`, !r.buyer);
      renderDiscover();
    } catch (e) { toast(e.message || String(e), true); el.disabled = false; el.textContent = '저장'; }
  }
  const ksKeyForm = () => `<div class="ch-key"><p class="sub"><b>공공데이터포털 인증키</b>를 한 번 넣으면 팀 화면에서 K-SURE 바이어를 찾습니다. 무료이고, 키는 서버에만 저장됩니다.</p>
    <details class="more-d"><summary>키 받는 법 (약 3분)</summary><ol class="ch-steps"><li><a class="link" href="https://www.data.go.kr" target="_blank" rel="noopener noreferrer">공공데이터포털 ↗</a>에 로그인합니다.</li>
      <li><a class="link" href="https://www.data.go.kr/data/15144480/openapi.do" target="_blank" rel="noopener noreferrer">한국무역보험공사_바이어 검색 ↗</a>과 <a class="link" href="https://www.data.go.kr/data/15144259/openapi.do" target="_blank" rel="noopener noreferrer">수출결제정보 ↗</a>에서 각각 <b>활용신청</b>(자동 승인, 반영까지 최대 1시간)</li>
      <li>마이페이지 → 데이터 활용 → 인증키의 <b>일반 인증키</b>를 복사해 아래 칸에 붙여 넣고 저장</li></ol></details>
    <div class="ch-keyrow"><input type="password" class="hm-in ch-keyin" autocomplete="off" spellcheck="false" placeholder="공공데이터포털 일반 인증키" aria-label="공공데이터포털 인증키"><button class="btn btn-primary btn-sm" type="button" data-act="ks-key">저장</button></div></div>`;
  // DB 모으기: 고른 나라(one) 또는 주요 나라 전체의 추천 업종 바이어를 숨김 탭에 쌓습니다. 서버가 약 4분씩 돌고 next 로 이어서 부릅니다
  async function ksCollect(all) {
    const a = adState();
    if (a.ksCol) return;
    const ctrys = all ? KS_TOP.slice() : [a.ksCtry];
    const n = ctrys.length * KS_REC.length;
    if (!await askBox(`${all ? `주요 ${ctrys.length}개 나라` : ksCtryNm(a.ksCtry)} 바이어를 모아 둘까요?`, ['추천 업종의 바이어를 모두 받아 시트의 숨김 탭에 쌓습니다. 무료입니다.', `공공데이터포털에 약 ${fmt(n)}번 이상 묻습니다. 하루에 물을 수 있는 횟수가 정해져 있습니다.${all ? ' 몇 분 걸리고, 이 화면을 열어 두어야 이어서 모읍니다.' : ''}`], '모으기') || a.ksCol) return;
    a.ksCol = {done: 0, total: ctrys.length, added: 0, found: 0}; renderDiscover();
    let from = 0;
    try {
      for (;;) {
        const r = await apiPost({action: 'ksureCollect', ctrys, from}, '숨김 탭에 들어갔는지 시트에서 확인해 주세요.');
        a.ksCol.done = r.next; a.ksCol.added += r.added; a.ksCol.found += r.found;
        if (S.data.api) S.data.api.ksureDb = r.db;
        if (S.page === 'discover') renderDiscover();
        if (r.done || r.next <= from) break;
        from = r.next;
      }
      toast(`DB 모으기 끝 · ${fmt(a.ksCol.found)}곳 확인, 새로 ${fmt(a.ksCol.added)}곳 저장 (DB ${fmt((S.data.api || {}).ksureDb || 0)}곳)`);
    } catch (e) { toast(e.message || String(e), true); }
    a.ksCol = null;
    if (S.page === 'discover') renderDiscover();
  }
  const ksPct = (v) => (v == null || !isFinite(v) ? '—' : (Math.round(v * 10) / 10).toLocaleString('ko-KR'));
  function ksPayHtml(r) {
    const p = r.pay;
    if (!p) return '';
    const where = `${ksCtryNm(r.ctry)}${p.ind ? ' · ' + esc(KS_INDNM[p.ind] || p.ind) : ' · 전체 업종'}`;
    if (p.error) return `<p class="sub muted">수출결제정보: ${esc(p.error)}</p>`;
    if (p.none) return `<p class="sub muted">수출결제정보: ${where} 자료가 없습니다.</p>`;
    const bars = (list) => list.slice(0, 4).map((g) => `<div class="ks-bar"><span>${esc(g.nm)}</span><span class="bar"><i style="width:${Math.max(2, Math.min(100, g.pct))}%"></i></span><b>${ksPct(g.pct)}%</b></div>`).join('');
    const trend = (p.lateTrend || []).filter((y) => isFinite(y.v)).map((y) => `${esc(y.y)} ${ksPct(y.v)}%`).join(' → ');
    return `<details class="ks-pay"><summary><b>수출결제정보</b> <span class="sub">${where} · ${esc(p.year)}년 · K-SURE 실제 결제 기록 통계 (회사별 아님)</span></summary>
      <div class="ks-pay-b"><div class="ks-kpi"><span>평균 결제기간</span><b>${ksPct(p.avgDays)}일</b></div><div class="ks-kpi"><span>연체율</span><b>${ksPct(p.lateRate)}%</b></div><div class="ks-kpi"><span>평균 연체기간</span><b>${ksPct(p.lateDays)}일</b></div>
      <div class="ks-bars"><span class="sub">결제조건</span>${bars(p.terms || []) || '<span class="sub muted">자료 없음</span>'}</div><div class="ks-bars"><span class="sub">결제기간</span>${bars(p.periods || []) || '<span class="sub muted">자료 없음</span>'}</div></div>
      ${trend ? `<p class="sub muted">연체율 추이: ${trend}${p.updated ? ` · 기준 ${esc(p.updated)}` : ''}</p>` : ''}</details>`;
  }
  function adKsRes() {
    const a = adState(), r = a.ks;
    if (!r) return '';
    const ix = adIndex(), f = a.ksF || (a.ksF = {q: '', ind: '', fresh: false});
    const inds = new Map();
    r.list.forEach((o) => { const k = o.ind || '업종 없음'; inds.set(k, (inds.get(k) || 0) + 1); });
    const fq = f.q.trim().toLowerCase();
    const list = r.list.filter((o) => (!f.ind || (o.ind || '업종 없음') === f.ind) && (!fq || (o.name + ' ' + o.prod).toLowerCase().includes(fq)) && (!f.fresh || !ix.co(o.name).length));
    const g = pageOf('ks', list, r);
    const en = KS_EN[ksCtryNm(r.ctry)] || '';
    const cards = g.items.map((o) => {
      const rows = ix.co(o.name), country = KS_EN[o.ctryNm] || o.ctryNm || en || ksCtryNm(r.ctry);
      const item = {src: 'ksure', name: o.name, country, no: o.no, ind: o.ind, prod: o.prod, recommend: adRec(r)};
      const ck = 'c:' + adKey(o.name), i = adReg(item);
      const gq = 'https://www.google.com/search?q=' + encodeURIComponent(`"${o.name}" ${KS_EN[o.ctryNm] || o.ctryNm || ''}`.trim());
      return `<article class="adc${rows.length ? ' saved' : ''}" data-card="${esc(ck)}" aria-labelledby="adn-${i}"><div class="adc-h">
        ${adSaveCell(rows, i, ck, item)}
        <div class="adc-t"><h3 class="adc-n" id="adn-${i}">${esc(o.name)}</h3><span class="sub">${[esc(o.ctryNm || ksCtryNm(r.ctry)), o.ind ? esc(o.ind) : '', o.no ? `<span class="muted" data-tip="K-SURE 바이어 번호(대상자번호)">No. ${esc(o.no)}</span>` : ''].filter(Boolean).join(' · ')}</span>
          ${o.prod ? `<span class="adc-d">품목: ${esc(o.prod)}</span>` : ''}</div>
        <div class="adc-a"><a class="link" href="${liSearch(o.name)}" target="_blank" rel="noopener noreferrer">LinkedIn ↗</a><a class="link" href="${gq}" target="_blank" rel="noopener noreferrer">Google ↗</a></div></div></article>`;
    }).join('');
    const indOpts = [...inds.entries()].sort((x, y) => y[1] - x[1]).map(([k, n]) => `<option value="${esc(k)}"${k === f.ind ? ' selected' : ''}>${esc(k)} (${fmt(n)})</option>`).join('');
    const cond = [ksCtryNm(r.ctry), r.ind === 'food' ? '락토 추천 업종' : r.ind ? (KS_INDNM[r.ind] || r.ind) : '', (r.words || []).join(', ')].filter(Boolean).map(esc).join(' · ');
    const src = r.source === 'db' ? `<span class="pill warn" data-tip="${esc(r.apiErr || '')}">미리 모아 둔 자료에서 찾음</span>` : `K-SURE 전체 ${fmt(r.total)}건 → 바이어 ${fmt(r.list.length)}곳`;
    const more = r.pending ? `<p class="sub muted">조건이 많아 한 번에 다 묻지 못했습니다(남은 조건 ${fmt(r.pending)}개). 업종을 하나로 좁히거나 ‘자료 미리 모아 두기’를 쓰세요.</p>` : '';
    const capped = r.source !== 'db' && r.total > r.list.length && r.list.length >= 3000 ? '<p class="sub muted">화면에는 3,000곳까지만 보여 줍니다. 나머지는 미리 모아 둔 자료에 들어 있습니다. 나라나 업종을 좁히면 볼 수 있습니다.</p>' : '';
    return `<section class="adr" aria-labelledby="h-adr"><div class="adr-h"><h2 id="h-adr">K-SURE 바이어 · ${cond}</h2>
      <p class="sub">${src} · 연락처는 없습니다. 저장한 뒤 담당자를 찾으세요.</p></div>
      ${adStaleHtml()}${adRecHtml(r)}${r.apiErr && r.source !== 'db' ? `<p class="sub muted">${esc(r.apiErr)}</p>` : ''}${more}${capped}
      ${r.list.length ? `<div class="ks-filter"><input type="search" id="ks-fq" class="hm-in" placeholder="결과 안에서 회사명·품목 거르기" value="${esc(f.q)}" aria-label="결과 안에서 거르기">
        <label class="ask-sel"><span class="sr">업종 거르기</span><select id="ks-find" aria-label="업종 거르기"><option value="">모든 업종 (${fmt(r.list.length)})</option>${indOpts}</select></label>
        <label class="chk"><input type="checkbox" id="ks-fresh"${f.fresh ? ' checked' : ''}> 시트에 없는 회사만</label><span class="sub">${fmt(list.length)}곳</span>${adPickBar()}</div>` : ''}
      ${pagerHtml(g, '곳')}
      ${cards ? cards + pagerHtml(g, '곳', true) : `<div class="empty"><b>${r.list.length ? '거른 조건에 맞는 회사가 없습니다' : '찾은 바이어가 없습니다'}</b><span>${r.list.length ? '거르기 조건을 지워 보세요.' : `${r.ind ? `업종을 ‘${r.ind === 'food' ? '업종 상관없음’으로' : '락토 추천 업종 전체’로'} 넓히거나, ` : ''}품목 단어를 줄이거나 영어로(예: food, flour) 바꿔 보세요.`}</span></div>`}
      ${ksPayHtml(r)}</section>`;
  }
  function ksDbBox() {
    const a = adState(), api = S.data.api || {}, c = a.ksCol;
    if (!api.ksure || !api.ksureKey) return '';
    const prog = c ? `<span class="sub"><span class="spin"></span> 모으는 중… ${fmt(c.done)}/${fmt(c.total)}개 나라 · 새로 ${fmt(c.added)}곳</span>` : '';
    return `<details class="more-d ks-db" id="ks-db"${c || a.ksDbOpen ? ' open' : ''}><summary>자료 미리 모아 두기 <span class="muted">· 모아 둔 바이어 ${fmt(api.ksureDb || 0)}곳</span></summary>
      <p class="sub">포털이 막혔을 때도 찾을 수 있게 바이어를 시트에 쌓아 둡니다. 매일 할 필요는 없습니다.</p>${prog}
      <div class="hero-act"><button class="btn btn-sm" type="button" data-act="ks-col" data-k="one"${busyAt(c)}>${esc(ksCtryNm(a.ksCtry))} 바이어 모으기</button>
      <button class="btn btn-sm" type="button" data-act="ks-col" data-k="all"${busyAt(c)}>주요 ${KS_TOP.length}개 나라 모으기</button></div></details>`;
  }

  /* ---------- KOTRA SNS 마케팅 수집 바이어 (v25, 공공데이터포털 파일데이터 15155497) ----------
     KOTRA 가 메타·링크드인 광고로 받은 바이어 문의 CSV(1회성 파일)를 브라우저에서 읽어, 정상적인 회사·담당자 이름만 남기고(P.ktClean)
     같은 나라·같은 회사를 한 줄로 묶어 시트 숨김 탭에 넣습니다. 검색은 그 탭에서 합니다. */
  const KT_WEB = 'https://www.data.go.kr/data/15155497/fileData.do';
  const KT_PROD = {kimchi: 'kimchi, korean food', pancake: 'flour, korean food, 1901', tempura: 'flour, batter, 1901', chicken: 'batter, fried chicken, 1901'};
  const KT_EX = ['food', 'snack', 'noodle', 'sauce', 'grocery', '2103', '1902'];
  const KT_WHY = {placeholder: '회사가 아닌 값(self-employed·none·student 등)', short: '너무 짧음', mash: '아무 글자', place: '도시·나라 이름', handle: '@계정·주소·이메일', empty: '빈칸', digits: '숫자만'};
  let ktDnKo = null, ktDnEn = null;
  const ktNm = (c, en) => {
    if (!/^[A-Z]{2}$/.test(c || '')) return c || '';
    try { const dn = en ? (ktDnEn = ktDnEn || new Intl.DisplayNames(['en'], {type: 'region'})) : (ktDnKo = ktDnKo || new Intl.DisplayNames(['ko'], {type: 'region'})); return dn.of(c) || c; } catch (e) { return c; }
  };
  const ktMeta = () => (S.data.api || {}).kotraMeta || null;
  const ktHas = () => { const m = ktMeta(); return !!(m && m.rows > 0); };
  function ktCtrySel(v) {
    const m = ktMeta() || {}, list = (m.ctrys || []).filter(([c]) => /^[A-Z]{2}$/.test(c) || c === v).map(([c, n]) => [c, `${ktNm(c)} (${fmt(n)})`]).sort((x, y) => x[1].localeCompare(y[1], 'ko'));
    return `<label class="ask-sel"><span class="sr">나라</span><select id="kt-ctry-sel" aria-label="나라"><option value="">모든 나라</option>${list.map(([c, l]) => `<option value="${esc(c)}"${c === v ? ' selected' : ''}>${esc(l)}</option>`).join('')}</select></label>`;
  }
  const ktScopeSel = (v) => `<label class="ask-sel"><span class="sr">범위</span><select id="kt-scope" aria-label="관심상품 범위"><option value="food"${v !== 'all' ? ' selected' : ''}>식품 관심 바이어만</option><option value="all"${v === 'all' ? ' selected' : ''}>모든 품목</option></select></label>`;
  const ktFileInput = (label, cls) => fileBtn(label, cls || 'link', 'class="kt-csv" accept=".csv,text/csv"');
  function ktFileForm() {
    const k = adState().ktImp;
    return `<div class="ch-key"><p class="sub">먼저 KOTRA의 무료 파일을 한 번 넣어야 합니다. 한 번 넣으면 팀이 함께 찾을 수 있습니다. 파일은 로그인 없이 받습니다.</p>
      <ol class="ch-steps"><li><a class="link" href="${KT_WEB}" target="_blank" rel="noopener noreferrer">대한무역투자진흥공사_SNS 마케팅 수집 바이어 정보 ↗</a>에서 CSV 다운로드</li>
        <li>아래 버튼으로 받은 파일을 고릅니다. 회사 이름이 제대로 적힌 줄만 들어갑니다.</li></ol>
      <div class="ch-keyrow">${k ? `<span class="sub"><span class="spin"></span> ${esc(k.msg)}</span>` : ktFileInput('CSV 파일 고르기', 'btn btn-primary btn-sm')}</div></div>`;
  }
  function ktFootHtml() {
    const m = ktMeta(), k = adState().ktImp;
    const info = m && m.rows ? `시트에 <b>${fmt(m.rows)}곳</b>(식품 관심 ${fmt(m.food || 0)}곳) · 자료 ${esc(m.date || '')}${m.lines ? ` · 파일 ${fmt(m.lines)}줄 중 ${fmt(m.lines - (m.kept || 0))}줄은 회사명이 정상이 아니라 뺌` : ''}` : '';
    return `<span class="sub">${info ? info + ' · ' : ''}자료: <a class="link" href="${KT_WEB}" target="_blank" rel="noopener noreferrer">KOTRA SNS 마케팅 수집 바이어 정보 ↗</a> (공공데이터포털)${m && m.rows ? ` · ${k ? `<span class="spin"></span> ${esc(k.msg)}` : ktFileInput('새 파일로 바꾸기')}` : ''}</span>`;
  }
  async function ktImport(file) {
    const a = adState();
    if (!file || a.ktImp) return;
    if (!(S.data.api && S.data.api.kotra)) return toast('Apps Script를 새 버전(25)으로 올리면 KOTRA 파일 넣기가 켜집니다', true);
    if (!/\.csv$/i.test(file.name)) return toast('KOTRA SNS 바이어 CSV 파일을 골라 주세요', true);
    const st = (msg) => { a.ktImp = {msg}; renderDiscover(); };
    st('파일 읽는 중…');
    try {
      const buf = await file.arrayBuffer();
      let text = new TextDecoder('utf-8').decode(buf);
      if (!/영어기업명/.test(text.slice(0, 500))) { try { text = new TextDecoder('euc-kr').decode(buf); } catch (e) { /* utf-8 그대로 */ } }
      const c = P.ktClean(csvParse(text.replace(/^﻿/, '')));
      if (!c.recs.length) throw new Error('회사명이 정상적인 줄이 없습니다.');
      const date = ((file.name.match(/(20\d{2})(\d{2})(\d{2})/) || []).slice(1).join('-')) || '';
      const PART = 4000, n = Math.ceil(c.recs.length / PART);
      let r = null;
      for (let i = 0; i < n; i++) {
        st(`시트에 넣는 중 ${i + 1}/${n} · ${fmt(c.recs.length)}곳`);
        r = await apiPost({action: 'kotraImport', part: i, last: i === n - 1, date, file: file.name, stats: {rows: c.rows, kept: c.kept, dropped: c.dropped}, recs: c.recs.slice(i * PART, (i + 1) * PART)}, '시트의 ‘_KOTRA SNS 바이어(파일)’ 숨김 탭을 확인해 주세요.');
      }
      if (r && r.meta && S.data.api) S.data.api.kotraMeta = r.meta;
      const out = Object.entries(c.dropped).sort((x, y) => y[1] - x[1]).map(([k, v]) => `${KT_WHY[k] || k} ${fmt(v)}`).join(', ');
      toast(`${fmt(c.rows)}줄 중 ${fmt(c.kept)}줄을 ${fmt(c.recs.length)}곳으로 묶어 넣었습니다 (뺀 줄: ${out || '없음'})`);
      a.ktImp = null; a.kt = null;
    } catch (e) { a.ktImp = null; toast('넣지 못했습니다: ' + (e.message || String(e)), true); }
    if (S.page === 'discover') renderDiscover();
  }
  async function ktSearch() {
    const a = adState();
    if (!ktHas()) return toast('KOTRA CSV를 먼저 넣어 주세요', true);
    const cond = adCond(), prods = a.prods.slice();
    adStart();
    try {
      const r = await apiGet({action: 'kotra', q: a.q.trim(), ctry: a.ktCtry, scope: a.ktScope});
      a.kt = Object.assign(r, {cond, prods}); a.ktF = {q: '', fresh: false};
      toast(r.list.length ? `바이어 ${fmt(r.total)}곳 · 무료` : '조건에 맞는 바이어가 없습니다');
    } catch (e) { a.err = e.message || String(e); a.errCode = e.code || ''; }
    adDone();
  }
  function adKtRes() {
    const a = adState(), r = a.kt;
    if (!r) return '';
    const ix = adIndex(), f = a.ktF || (a.ktF = {q: '', fresh: false}), fq = f.q.trim().toLowerCase(), m = r.meta || ktMeta() || {};
    const list = r.list.filter((o) => (!fq || (o.name + ' ' + o.what + ' ' + o.city).toLowerCase().includes(fq)) && (!f.fresh || !ix.co(o.name).length));
    const g = pageOf('kt', list, r);
    const cards = g.items.map((o) => {
      const rows = ix.co(o.name), en = ktNm(o.ctry, true);
      const item = {src: 'kotra', name: o.name, country: en, city: o.city, what: o.what, hs: o.hs, n: o.n, date: m.date || '', recommend: adRec(r)};
      const ck = 'c:' + adKey(o.name), i = adReg(item);
      const gq = 'https://www.google.com/search?q=' + encodeURIComponent(`"${o.name}" ${o.city.split(',')[0]} ${en}`.trim());
      return `<article class="adc${rows.length ? ' saved' : ''}" data-card="${esc(ck)}" aria-labelledby="adn-${i}"><div class="adc-h">
        ${adSaveCell(rows, i, ck, item)}
        <div class="adc-t"><h3 class="adc-n" id="adn-${i}">${esc(o.name)}</h3><span class="sub">${[esc(ktNm(o.ctry)), o.city ? esc(o.city) : '', o.n > 1 ? `<span class="muted" data-tip="KOTRA SNS 광고로 문의한 횟수">문의 ${fmt(o.n)}건</span>` : ''].filter(Boolean).join(' · ')}</span>
          ${o.what ? `<span class="adc-d">관심상품: ${esc(o.what)}</span>` : ''}${o.hs ? `<span class="adc-d muted">HS ${esc(o.hs)}${o.hsNm ? ' · ' + esc(o.hsNm) : ''}</span>` : ''}</div>
        <div class="adc-a"><a class="link" href="${liSearch(o.name)}" target="_blank" rel="noopener noreferrer">LinkedIn ↗</a><a class="link" href="${gq}" target="_blank" rel="noopener noreferrer">Google ↗</a></div></div></article>`;
    }).join('');
    const top = r.ctry ? '' : (r.ctrys || []).filter(([c]) => /^[A-Z]{2}$/.test(c)).slice(0, 8).map(([c, n]) => `<button type="button" class="ask-chip" data-act="kt-ctry" data-k="${esc(c)}">${esc(ktNm(c))} ${fmt(n)}</button>`).join('');
    const cond = [r.ctry ? ktNm(r.ctry) : '모든 나라', r.scope === 'all' ? '모든 품목' : '식품 관심', (r.words || []).join(', ')].filter(Boolean).map(esc).join(' · ');
    return `<section class="adr" aria-labelledby="h-adr"><div class="adr-h"><h2 id="h-adr">KOTRA SNS 바이어 · ${cond}</h2>
      <p class="sub">시트에 넣은 ${fmt(m.rows || 0)}곳 중 ${fmt(r.total)}곳${r.total > r.list.length ? ` (화면에는 ${fmt(r.list.length)}곳)` : ''} · 무료 · ${(r.words || []).length > 1 ? '맞은 단어가 많은 순, 같으면 문의 많은 순' : '문의 많은 순'}. 광고를 보고 문의한 회사라 식품과 관계없는 곳도 있으니, 저장하기 전에 확인하세요.</p></div>
      ${adStaleHtml()}${adRecHtml(r)}
      ${top ? `<div class="ask-chips kt-top" role="group" aria-label="많은 나라">${top}</div>` : ''}
      ${r.list.length ? `<div class="ks-filter"><input type="search" id="kt-fq" class="hm-in" placeholder="결과 안에서 회사명·관심상품·도시 거르기" value="${esc(f.q)}" aria-label="결과 안에서 거르기">
        <label class="chk"><input type="checkbox" id="kt-fresh"${f.fresh ? ' checked' : ''}> 시트에 없는 회사만</label><span class="sub">${fmt(list.length)}곳</span>${adPickBar()}</div>` : ''}
      ${pagerHtml(g, '곳')}
      ${cards ? cards + pagerHtml(g, '곳', true) : `<div class="empty"><b>${r.list.length ? '거른 조건에 맞는 회사가 없습니다' : '찾은 바이어가 없습니다'}</b><span>${r.list.length ? '거르기 조건을 지워 보세요.' : '나라를 ‘모든 나라’로 넓히거나, 범위를 ‘모든 품목’으로 바꾸거나, 단어를 줄여 보세요.'}</span></div>`}</section>`;
  }
  function adHeroHtml() {
    const a = adState(), d = S.data, api = d.api || {}, people = a.mode === 'people', h = hmState(), hunter = !people && a.eng === 'hunter', ks = !people && a.eng === 'ksure', kt = !people && a.eng === 'kotra';
    const res = people ? a.people : hunter ? a.hu : ks ? a.ks : kt ? a.kt : a.orgs, top = !!(res || a.err || a.loading);
    const on = hunter ? !!api.hunter : ks ? !!api.ksure : kt ? !!api.kotra : !!api.apolloSearch, key = hunter ? !!api.hunterKey : ks ? !!api.ksureKey : kt ? ktHas() : !!api.apolloKey;
    const sheetOpts = d.sheets.map((x) => `<option value="${esc(x.name)}"${x.name === h.sheet ? ' selected' : ''}>${esc(x.label)}</option>`).join('');
    const chips = P.PRODUCTS.map((p) => { const on = a.prods.includes(p.k); return `<button type="button" class="ask-chip${on ? ' on' : ''}" data-act="ad-prod" data-k="${p.k}" aria-pressed="${on}">${esc(p.ko)}</button>`; }).join('')
      + (hunter ? HU_EX : ks ? KS_EX : kt ? KT_EX : AD_EX[a.mode]).map((q) => { const on = adTerms(q).every((w) => adHas(a.q, w)); return `<button type="button" class="ask-chip ex${on ? ' on' : ''}" data-act="ad-ex" data-v="${esc(q)}" aria-pressed="${on}">${esc(q)}</button>`; }).join('');
    const sel = (id, list, v, label) => `<label class="ask-sel"><span class="sr">${label}</span><select id="${id}" aria-label="${label}">${list.map(([k, l]) => `<option value="${esc(k)}"${k === v ? ' selected' : ''}>${esc(l)}</option>`).join('')}</select></label>`;
    const old = on ? '' : `<div class="banner b-warn" role="status"><b>${hunter ? 'Hunter 회사 찾기' : ks ? 'K-SURE 바이어 검색' : kt ? 'KOTRA SNS 바이어' : 'Apollo 발굴'} 꺼짐</b><span>지금 연결된 Apps Script가 예전 버전입니다. Code.gs·Dashboard를 새로 붙여 넣고 새 버전으로 배포하면 켜집니다.</span></div>`;
    const keyBox = on && !key ? `<div class="ask-key">${hunter ? huKeyForm() : ks ? ksKeyForm() : kt ? ktFileForm() : apKeyForm('data-k="ad"')}</div>` : '';
    const eng = people ? '' : `<div class="ask-eng" role="group" aria-label="회사 찾는 곳">${AD_ENG.map(([k, l, c, t]) => `<button type="button" class="ask-e${a.eng === k ? ' on' : ''}" data-act="ad-eng" data-k="${k}" aria-pressed="${a.eng === k}"><b>${l} <span>${c}</span></b><small>${t}</small></button>`).join('')}</div><label class="hm-f ask-eng-m"><span class="hm-l">찾는 곳</span><select id="ad-eng-m">${AD_ENG.map(([k, l, c]) => `<option value="${k}"${a.eng === k ? ' selected' : ''}>${l} · ${c}</option>`).join('')}</select><small class="sub">${(AD_ENG.find(([k]) => k === a.eng) || AD_ENG[0])[3]}</small></label>`;
    const dis = on && key ? '' : ' disabled';
    return `${old}<section class="ask${top ? ' ask-top' : ''}" aria-labelledby="h-ask">
      <h2 id="h-ask" class="ask-h">${people ? '어떤 바이어를 찾을까요?' : '어떤 회사를 찾을까요?'}</h2>
      ${top ? '' : `<p class="ask-sub">${people ? '바이어 특징이나 품목을 적으면 Apollo에서 담당자를 찾아 <b>회사별로</b> 묶어 보여 줍니다. 찾기는 크레딧을 쓰지 않습니다.'
        : kt ? 'KOTRA 광고를 보고 문의한 해외 회사를 <b>관심상품이나 회사 이름</b>으로 찾습니다. 연락처는 없어 저장한 뒤 담당자를 찾습니다.'
        : ks ? '한국무역보험공사(K-SURE)가 가진 해외 바이어를 <b>나라·업종코드·품목 단어</b>로 찾습니다. 연락처는 없어 저장한 뒤 담당자를 찾습니다.'
        : hunter ? '회사 특징 단어와 나라·업종으로 찾습니다. 한 번에 최대 100곳입니다. 그 품목을 실제로 수입하는지는 ‘공개 자료로 수입사 찾기’에서 확인하세요.'
        : '회사 특징 단어로 Apollo 회사 목록을 찾습니다. 한 번 찾을 때(최대 25곳) <b>크레딧 1개</b>를 씁니다.'}</p>`}
      ${people && !(a.people && a.people.list.length) ? `<p class="ask-paid"><b>Apollo 유료 요금제가 있어야 찾을 수 있습니다.</b> 없으면 ‘회사 발굴’(Hunter 무료)이나 ‘공개 자료로 수입사 찾기’를 쓰세요. <a class="link" href="https://www.apollo.io/pricing" target="_blank" rel="noopener noreferrer">Apollo 요금제 ↗</a></p>` : ''}${eng}${keyBox}
      <form class="ask-box" id="ad-form" autocomplete="off">
        <textarea id="ad-q" rows="${top ? 1 : 2}" placeholder="${people ? '예: 미국 아시아 식품 수입사 구매 담당자, korean grocery' : hunter ? '예: korean food, asian grocery (쉼표로 여러 단어, 비워 두면 나라·업종만으로 찾음)' : kt ? '관심상품·회사명 단어 예: food, noodle, 1901 (쉼표로 여러 개 · 숫자는 HS 코드 앞자리 · 비워 두면 나라만으로 찾음)' : ks ? '품목 단어 예: flour, noodle, 김치 (쉼표로 여러 개 · 비워 두면 나라·업종만으로 찾음 · 5자리 숫자는 업종코드)' : '예: asian grocery, food import (쉼표로 여러 단어)'}" aria-label="검색어"${dis}>${esc(a.q)}</textarea>
        ${people && a.domain ? `<div class="ask-dom">회사 도메인 <b>${esc(a.domain)}</b> 안에서만 <button type="button" class="link" data-act="ad-dom-x">조건 빼기 ✕</button></div>` : ''}
        <div class="ask-tools">${ks ? ksCtrySel(a.ksCtry) + ksIndSel(a.ksInd) : kt ? ktCtrySel(a.ktCtry) + ktScopeSel(a.ktScope) : `${sel('ad-country', AD_COUNTRIES, a.country, '나라')}${hunter ? sel('ad-ind', HU_INDS, a.ind, '업종') : ''}${people ? sel('ad-roles', AD_ROLES, a.roles, '직함') : sel('ad-size', AD_SIZES, a.size, '직원 수')}`}
          <span class="ask-cost">${people ? '0크레딧' : hunter || ks || kt ? '무료' : '1크레딧'}</span>
          <button class="ask-go" id="ad-go" type="submit" aria-label="찾기"${dis || busyAt(a.loading)}>${a.loading ? '<span class="spin"></span>' : icon('arrow')}</button></div>
      </form>
      <div class="ask-chips" role="group" aria-label="품목·예시">${chips}</div>
      <div class="ask-foot"><label class="ask-sel ask-save">저장할 탭 <select id="ad-sheet" aria-label="저장할 바이어 탭">${sheetOpts}</select></label>
        ${kt ? ktFootHtml() : ks ? `<span class="sub">K-SURE 웹 <a class="link" href="${KS_WEB}" target="_blank" rel="noopener noreferrer">Find Buyer ↗</a> · 자료: 한국무역보험공사 바이어 검색·수출결제정보 (공공데이터포털)</span>`
          : hunter ? `<span class="sub">같은 검색을 <a class="link" href="${liCoSearch(a.q || (AD_COUNTRIES.find(([k]) => k === a.country) || ['', ''])[0] + ' food importer')}" target="_blank" rel="noopener noreferrer">LinkedIn에서 열기 ↗</a> · <a class="link" href="${HU_WEB}" target="_blank" rel="noopener noreferrer">Hunter 웹 ↗</a></span>`
          : `<span class="sub">Apollo 웹에서 찾았다면 <a class="link" href="${AP_WEB[a.mode]}" target="_blank" rel="noopener noreferrer">Apollo 웹 ↗</a> → 내보내기(CSV) → ${fileBtn('CSV 넣기', 'link', 'id="ad-csv" accept=".csv,text/csv"')}</span>`}</div>
      ${ks ? ksDbBox() : ''}
      ${keyBox && !kt ? '<p class="ask-free">키 없이 바로 찾으려면 <a class="btn btn-sm" href="#/discover/search">공개 자료로 수입사 찾기</a></p>' : ''}
    </section>`;
  }
  const adSavedPill = (rows) => `<a class="pill ok adc-ok" href="${buyerHref(rows[0].id)}" data-act="go" aria-label="${esc(rows[0].company)}, 저장됨, 상세 보기" data-tip="${esc(rows.map((r) => `${r.label} ${r.row}행`).slice(0, 4).join(' · '))}">저장됨 · 상세</a>`;
  // 카드 왼쪽: 고르기 칸과 저장. 저장이 안 됐으면 그 표시도 남깁니다
  function adSaveCell(rows, i, ck, item) {
    const a = adState(), busy = adBusy(ck), bad = a.fail[ck];
    if (rows.length) return `<div class="adc-s">${adSavedPill(rows)}</div>`;
    a.view.push([ck, item]);
    return `<div class="adc-s"><label class="adc-c"><input type="checkbox" data-ad-pick data-c="${esc(ck)}"${a.pick.has(ck) ? ' checked' : ''} aria-label="${esc(item.name)} 고르기"></label><button class="btn btn-sm${held(ck) ? '' : ' btn-primary'}" type="button" data-act="ad-co" data-i="${i}" data-k="${esc(ck)}"${busyAt(busy)} aria-label="${esc(item.name)} ${holdLabel(ck, bad ? '다시 저장' : '저장')}">${busy ? '<span class="spin"></span>저장 중' : holdLabel(ck, bad ? '다시 저장' : '저장')}</button>${bad ? `<span class="pill bad">${esc(bad)}</span>` : ''}</div>`;
  }
  // 고른 회사 한꺼번에 저장
  function adPickBar() {
    const a = adState(), n = a.pick.size, v = a.view.length, all = v > 0 && a.view.every(([k]) => a.pick.has(k));
    if (v < 2 && !n) return '';
    return `<div class="adr-pick" role="group" aria-label="한꺼번에 저장"><button class="btn btn-sm" type="button" id="ad-all" data-act="ad-all" data-v="${all ? '0' : '1'}">${all ? '고르기 비우기' : `이 페이지 새 회사 ${fmt(v)}곳 고르기`}</button><button class="btn btn-sm btn-primary" type="button" id="ad-many" data-act="ad-many"${n ? '' : ' disabled'}${busyAt(a.busy.many)}>${a.busy.many ? '<span class="spin"></span>저장 중' : n ? `고른 ${fmt(n)}곳 저장` : '고른 회사 저장'}</button></div>`;
  }
  const adStaleHtml = () => `<p class="adr-stale" id="ad-stale"${adStale() ? '' : ' hidden'}><span>조건이 바뀌었습니다. 아래는 바꾸기 전 조건의 결과입니다.</span><button class="btn btn-sm" type="button" data-act="ad-retry">다시 찾기</button></p>`;
  function adPersonLi(p, ix, co) {
    const got = ix.person(p), key = 'p:' + p.id + p.name, i = adReg(p), busy = adBusy(key);
    const nm = got && !got.masked ? got.name : adPlain(p.name);
    const bad = adState().fail[key], full = apFull();
    const right = got && !got.masked ? `<a class="link adc-ok" href="${buyerHref(got.id)}" data-act="go" aria-label="${esc(nm)}, 저장됨, 상세 보기">저장됨 · 상세</a>`
      : `${got ? '<span class="pill">가린 이름으로 저장됨</span>' : `<button class="btn btn-sm${held(key) || !p.full ? '' : ' btn-primary'}" type="button" data-act="ad-p" data-i="${i}" data-k="${esc(key)}"${busyAt(busy)} aria-label="${esc(nm)} ${holdLabel(key, p.full ? '담당자 저장' : '가린 이름으로 저장, 이메일 없이')}">${busy ? '<span class="spin"></span>저장 중' : holdLabel(key, p.full ? '담당자 저장' : '가린 이름으로 저장')}</button>`}
        ${p.full || !p.id ? '' : `<button class="btn btn-sm" type="button" data-act="ad-rv" data-i="${i}" data-k="${esc(key)}"${busyAt(busy || full)} aria-label="${esc(nm)} 정보 열기, 1크레딧" data-tip="${full ? '오늘 팀이 열 수 있는 횟수를 다 썼습니다. 내일 다시 열 수 있습니다' : 'Apollo에서 이메일·LinkedIn을 열고(1크레딧) 시트에 실제 이름으로 저장합니다'}">${full ? '오늘 한도를 다 씀' : '정보 열기 · 1크레딧'}</button>`}${bad ? `<span class="pill bad">${esc(bad)}</span>` : ''}`;
    return `<li class="pb-r" data-card="${esc(key)}"><span class="av" aria-hidden="true">${esc((adPlain(p.name)[0] || '?').toUpperCase())}</span>
      <div class="pb-n"><span class="pb-nm"><b>${esc(nm)}</b>${p.full ? '' : got && !got.masked ? '' : ' <span class="muted" data-tip="Apollo 사람 검색은 성 일부를 가려서 줍니다. 정보 열기를 하면 전체 이름이 나옵니다.">성 일부 가림</span>'}</span>
        <span class="sub">${esc(p.title || '직함 없음')}${p.place ? ' · ' + esc(p.place) : ''}${co && p.email ? ' · ' + esc(p.email) : ''}</span>${got && !got.masked && got.emailOk && !(co && p.email) ? copyline(got.email) : ''}</div>
      <div class="pb-t">${(p.hasEmail || p.email) && !(co && p.email) && !(got && got.emailOk) ? '<span class="pill new">이메일 있음</span>' : ''}</div><div class="pb-a">${right}</div></li>`;
  }
  function adPeopleRes() {
    const a = adState(), r = a.people;
    if (!r) return '';
    const ix = adIndex(), groups = new Map();
    r.list.forEach((p) => { const k = adKey(p.org); if (!groups.has(k)) groups.set(k, {name: p.org, domain: p.domain, country: p.country || adCountry(p.place), people: []}); const g = groups.get(k); if (!g.domain && p.domain) g.domain = p.domain; g.people.push(p); });
    const csvOrgs = new Map((a.csvOrgs && r.csv ? a.csvOrgs : []).map((o) => [adKey(o.name), o]));
    const cards = [...groups.entries()].map(([k, g]) => {
      const rows = ix.co(g.name), o = csvOrgs.get(k) || {}, item = Object.assign({name: g.name, domain: g.domain, country: g.country, recommend: adRec(r),
        note: r.csv ? [o.industry, o.employees ? '직원 ' + o.employees + '명' : '', o.city].filter(Boolean).join(' · ') : `Apollo 바이어 발굴 ‘${r.q || g.domain}’ · 담당자 후보 ${g.people.length}명`}, r.csv ? {website: o.website, linkedin: o.linkedin, csv: true} : {});
      const ck = 'c:' + k, i = adReg(item);
      return `<article class="adc${rows.length ? ' saved' : ''}" data-card="${esc(ck)}" aria-labelledby="adn-${i}"><div class="adc-h">
        ${adSaveCell(rows, i, ck, item)}
        <div class="adc-t"><h3 class="adc-n" id="adn-${i}">${esc(g.name)}</h3><span class="sub">${[g.domain ? `<a class="link" href="https://${esc(g.domain)}" target="_blank" rel="noopener noreferrer">${esc(g.domain)} ↗</a>` : '', esc(g.country || ''), `담당자 후보 ${g.people.length}명`].filter(Boolean).join(' · ')}</span></div>
        <div class="adc-a"><a class="link" href="${liSearch(g.name)}" target="_blank" rel="noopener noreferrer">LinkedIn ↗</a></div></div>
        ${adCoNote(rows)}<ul class="pb">${g.people.map((p) => adPersonLi(p, ix, r.csv)).join('')}</ul></article>`;
    }).join('');
    const more = !r.csv && r.last >= 25 && r.page < 20 && r.list.length < r.total;
    return `<section class="adr" aria-labelledby="h-adr"><div class="adr-h"><h2 id="h-adr">${r.csv ? `CSV <b>${esc(r.q)}</b>` : `“${esc(r.q || r.domain)}”`}${r.qEn ? ` <span class="muted">→ ${esc(r.qEn)}</span>` : ''}</h2>
      <p class="sub">${r.csv ? `담당자 ${fmt(r.list.length)}명 · 회사 ${fmt(groups.size)}곳` : `Apollo 전체 ${fmt(r.total)}명 중 ${fmt(r.list.length)}명 · 회사 ${fmt(groups.size)}곳${r.country ? ' · ' + esc(r.country) : ''}${r.domain ? ' · ' + esc(r.domain) : ''} · 0크레딧`} · 저장을 누른 것만 시트에 들어갑니다.</p></div>
      ${adStaleHtml()}${adRecHtml(r)}${r.list.some((p) => !p.full) ? '<p class="sub">‘가린 이름으로 저장’은 이름 일부가 가려진 채 <b>이메일 없이</b> 시트에 들어갑니다. 실제 이름과 이메일은 ‘정보 열기’(1크레딧)로 넣습니다.</p>' : ''}${adPickBar()}${cards || `<div class="empty"><b>찾은 사람이 없습니다</b><span>${a.roles === 'buy' ? '직함을 “직함 상관없음”으로 바꾸거나 ' : ''}검색어를 짧게(예: asian food) 바꿔 보세요. 한글은 영어로 옮겨 찾습니다.</span></div>`}
      ${more ? `<div class="adr-more"><button class="btn" type="button" data-act="ad-more"${busyAt(a.loading)}>${a.loading ? '<span class="spin"></span> 찾는 중' : '25명 더 보기 · 0크레딧'}</button></div>` : ''}</section>`;
  }
  function adOrgsRes() {
    const a = adState(), r = a.orgs;
    if (!r) return '';
    const ix = adIndex();
    const cards = r.list.map((o) => {
      const rows = ix.co(o.name), item = {name: o.name, domain: o.domain, website: o.website, linkedin: o.linkedin, country: o.country, csv: !!o.csv, recommend: adRec(r),
        note: [o.industry, o.employees ? '직원 ' + fmt(Number(o.employees) || 0) + '명' : '', o.city, o.phone ? '전화 ' + o.phone : '', o.keywords && o.keywords.length ? o.keywords.slice(0, 4).join(', ') : ''].filter(Boolean).join(' · ')};
      const ck = 'c:' + adKey(o.name), i = adReg(item), f = adReg(o);
      return `<article class="adc${rows.length ? ' saved' : ''}" data-card="${esc(ck)}" aria-labelledby="adn-${i}"><div class="adc-h">
        ${adSaveCell(rows, i, ck, item)}
        <div class="adc-t"><h3 class="adc-n" id="adn-${i}">${esc(o.name)}</h3><span class="sub">${[o.domain ? `<a class="link" href="https://${esc(o.domain)}" target="_blank" rel="noopener noreferrer">${esc(o.domain)} ↗</a>` : '', esc([o.city, o.country].filter(Boolean).join(', ')), o.employees ? '직원 ' + esc(fmt(Number(o.employees) || 0)) + '명' : '', esc(o.industry || '')].filter(Boolean).join(' · ')}</span>
          ${o.keywords && o.keywords.length ? `<span class="adc-kw">${o.keywords.slice(0, 5).map((k) => `<span class="tagc">${esc(k)}</span>`).join('')}</span>` : ''}</div>
        <div class="adc-a">${o.linkedin ? `<a class="link" href="${esc(o.linkedin)}" target="_blank" rel="noopener noreferrer">LinkedIn ↗</a>` : `<a class="link" href="${liSearch(o.name)}" target="_blank" rel="noopener noreferrer">LinkedIn ↗</a>`}
          <button class="btn btn-sm" type="button" data-act="ad-find" data-i="${f}" data-k="${esc(o.domain || o.name)}" aria-label="${esc(o.name)} 담당자 찾기"${o.domain ? '' : ' disabled'} data-tip="이 회사 도메인 안에서 구매·수입 담당자를 찾습니다 (0크레딧)">담당자 찾기</button></div></div></article>`;
    }).join('');
    const more = !r.csv && r.page < (r.pages || 1) && r.page < 20;
    return `<section class="adr" aria-labelledby="h-adr"><div class="adr-h"><h2 id="h-adr">${r.csv ? `CSV <b>${esc(r.q)}</b>` : `“${esc(r.q)}”`}${r.qEn ? ` <span class="muted">→ ${esc(r.qEn)}</span>` : ''}</h2>
      <p class="sub">${r.csv ? `회사 ${fmt(r.list.length)}곳` : `Apollo 전체 ${fmt(r.total)}곳 중 ${fmt(r.list.length)}곳${r.country ? ' · ' + esc(r.country) : ''}${r.cached ? ' · 저장본(0크레딧)' : ''}`} · 저장을 누른 것만 시트에 들어갑니다.</p></div>
      ${adStaleHtml()}${adRecHtml(r)}${adPickBar()}${cards || '<div class="empty"><b>찾은 회사가 없습니다</b><span>단어를 줄이거나(예: asian food) 나라·규모 조건을 빼 보세요.</span></div>'}
      ${more ? `<div class="adr-more"><button class="btn" type="button" data-act="ad-more"${busyAt(a.loading)}>${a.loading ? '<span class="spin"></span> 찾는 중' : '25곳 더 보기 · 1크레딧'}</button></div>` : ''}</section>`;
  }
  function adHuRes() {
    const a = adState(), r = a.hu, api = S.data.api || {};
    if (!r) return '';
    const ix = adIndex(), hitM = new Map(adSheetHits().map((c) => [adKey(c.name), c])), indL = (HU_INDS.find(([k]) => k === r.ind) || ['', ''])[1];
    r.list.forEach((o) => { const rows = ix.co(o.name), k = adKey(o.name); if (rows.length && !hitM.has(k)) hitM.set(k, {name: rows[0].company, rows}); }); // 아래 카드의 ‘저장됨’도 함께 셉니다
    const hits = [...hitM.values()], mine = hits.length ? `<div class="hu-mine"><b>내 시트에 이미 있는 회사 ${fmt(hits.length)}곳</b> ${hits.slice(0, 12).map((c) => `<a class="tagc" href="${buyerHref(c.rows[0].id)}" data-act="go">${esc(c.name)}</a>`).join(' ')}${hits.length > 12 ? ` <span class="sub">외 ${fmt(hits.length - 12)}곳</span>` : ''}</div>` : '';
    const huAll = r.list.filter((o) => !a.huFresh || !ix.co(o.name).length), hg = pageOf('hu', huAll.slice().sort((x, y) => ((y.emails || {}).total || 0) - ((x.emails || {}).total || 0)), r);
    const cards = hg.items.map((o) => {
      const rows = ix.co(o.name), e = o.emails || {}, item = {src: 'hunter', name: o.name, domain: o.domain, country: o.country, emails: e.total || 0, recommend: adRec(r),
        note: [o.industry, o.headcount ? '직원 ' + o.headcount + '명' : '', o.city, o.keywords && o.keywords.length ? o.keywords.slice(0, 4).join(', ') : ''].filter(Boolean).join(' · ')};
      const ck = 'c:' + adKey(o.name), i = adReg(item), f = adReg(o);
      const mail = e.total ? `<span class="pill ${e.personal ? 'new' : ''}" data-tip="Hunter가 이 도메인에서 찾은 이메일 수 (개인 ${fmt(e.personal || 0)} · 대표 ${fmt(e.generic || 0)}). 열람은 Hunter 도메인 검색(크레딧)으로 합니다">이메일 ${fmt(e.total)}개</span>` : '<span class="pill warn" data-tip="Hunter가 이 회사 이메일을 아직 못 찾았습니다. LinkedIn·웹사이트로 연락처를 찾아야 합니다">이메일 0</span>';
      const m = (a.huMail || {})[o.domain], mk = 'm:' + o.domain, mBusy = adBusy(mk), hid = !!(a.huHide || {})[o.domain];
      // 연 담당자 목록 숨기기/펼치기: 숨기면 다른 회사처럼 한 줄 카드
      const tog = m ? `<button class="btn btn-sm hu-tog" type="button" data-act="hu-tog" data-d="${esc(o.domain)}" aria-expanded="${!hid}">${hid ? '목록 펼치기 ▾' : '목록 숨기기 ▴'}</button>` : '';
      const mailBtn = !api.hunterDomain || !api.hunterKey || !e.total ? '' : m ? `<span class="pill ${m.people.length ? 'ok' : 'warn'}">${m.people.length ? `담당자 ${m.people.length}명` : '담당자 없음'}</span>${tog}`
        : `<button class="btn btn-sm hu-mail" type="button" data-act="hu-mail" data-i="${f}" data-k="${esc(o.domain)}"${busyAt(mBusy)} aria-label="${esc(o.name)} ${huOpenLabel(o.domain, 'Hunter 이메일 열기').replace(' · ', ', ')}" data-tip="Hunter 도메인 검색으로 구매·경영·영업 담당자 이메일을 최대 10명까지 엽니다. 찾았을 때만 1크레딧, 이번 달에 이미 찾은 회사는 0크레딧">${mBusy ? '<span class="spin"></span>' : icon('mail')}<span>${huOpenLabel(o.domain, 'Hunter 이메일 열기')}</span></button>${a.fail[mk] ? `<span class="pill bad">${esc(a.fail[mk])}</span>` : ''}`;
      return `<article class="adc${rows.length ? ' saved' : ''}" data-card="${esc(ck)}" aria-labelledby="adn-${i}"><div class="adc-h">
        ${adSaveCell(rows, i, ck, item)}
        <div class="adc-t"><h3 class="adc-n" id="adn-${i}">${esc(o.name)}</h3><span class="sub">${[`<a class="link" href="https://${esc(o.domain)}" target="_blank" rel="noopener noreferrer">${esc(o.domain)} ↗</a>`, esc([o.city, o.country].filter(Boolean).join(', ')), o.headcount ? '직원 ' + esc(o.headcount) + '명' : '', esc(o.industry || '')].filter(Boolean).join(' · ')}</span>
          ${o.desc ? `<span class="adc-d">${esc(o.desc)}</span>` : ''}
          ${o.keywords && o.keywords.length ? `<span class="adc-kw">${o.keywords.slice(0, 5).map((k) => `<span class="tagc">${esc(k)}</span>`).join('')}</span>` : ''}</div>
        <div class="adc-a">${mail}${mailBtn}<a class="link" href="${liSearch(o.name)}" target="_blank" rel="noopener noreferrer">LinkedIn ↗</a>
          ${api.apolloKey ? `<button class="btn btn-sm" type="button" data-act="ad-find" data-i="${f}" data-k="${esc(o.domain)}" aria-label="${esc(o.name)} Apollo에서 찾기, 유료 요금제" data-tip="이 회사 도메인 안에서 구매·수입 담당자를 Apollo로 찾습니다. 찾기는 크레딧을 쓰지 않지만 Apollo 유료 요금제가 있어야 합니다">Apollo에서 찾기 · 유료 요금제</button>` : ''}</div></div>${m && !hid ? huPeopleHtml(o, m, ix) : ''}</article>`;
    }).join('');
    const cond = [r.qEn || r.q, r.country, indL, r.size ? (AD_SIZES.find(([k]) => k === r.size) || ['', ''])[1] : ''].filter(Boolean).map(esc).join(' · ');
    return `<section class="adr" aria-labelledby="h-adr"><div class="adr-h"><h2 id="h-adr">${r.q ? `“${esc(r.q)}”` : '조건으로 찾기'}${r.qEn ? ` <span class="muted">→ ${esc(r.qEn)}</span>` : ''}</h2>
      <p class="sub">Hunter 전체 ${fmt(r.total)}곳 중 ${fmt(r.list.length)}곳 · ${cond} · 이메일 많은 순</p></div>
      ${adStaleHtml()}${adRecHtml(r)}
      ${r.list.length ? `<div class="ks-filter"><label class="chk"><input type="checkbox" id="hu-fresh"${a.huFresh ? ' checked' : ''}> 시트에 없는 회사만</label><span class="sub">${fmt(huAll.length)}곳</span>${adPickBar()}</div>` : ''}
      ${mine}${pagerHtml(hg, '곳')}
      ${cards ? cards + pagerHtml(hg, '곳', true) : `<div class="empty"><b>${r.list.length ? '모두 시트에 있는 회사입니다' : '찾은 회사가 없습니다'}</b><span>${r.list.length ? '‘시트에 없는 회사만’을 풀면 다시 보입니다.' : `단어를 줄이거나(예: asian food) 업종을 “식품 업종 전체”로 넓혀 보세요.${r.aiNote ? ' ' + esc(r.aiNote) : ''}`}</span></div>`}
      ${api.hunterMore ? huMoreHtml(r) : r.total > r.list.length ? '<p class="sub muted">무료 플랜은 한 번에 100곳까지만 봅니다. 나라·업종·직원 수를 좁히면 다른 회사가 나옵니다.</p>' : ''}
      ${r.list.length ? `<details class="more-d adr-how"><summary>이 결과 읽는 법</summary><ul>
        <li>Hunter는 회사 홈페이지에 적힌 업종과 단어로 고릅니다. 단어 하나만 맞아도 나옵니다. 그 품목을 실제로 수입하는지는 ‘공개 자료로 수입사 찾기’나 회사 홈페이지에서 확인하세요.</li>
        ${r.ai ? '<li>단어로는 0곳이라 같은 말을 문장으로 다시 찾은 결과입니다.</li>' : ''}
        ${r.list.length < 10 && r.ind !== 'any' && !r.ai ? '<li>결과가 적으면 업종을 ‘업종 상관없음’으로 바꿔 보세요. 식당이나 소매점이 섞일 수 있습니다.</li>' : ''}
        ${!r.list.some((o) => o.industry || o.desc) ? '<li>무료 플랜은 회사명, 홈페이지, 이메일 수만 줍니다. 업종과 규모는 홈페이지나 LinkedIn에서 확인하세요.</li>' : ''}
        <li>저장한 회사는 시트에 ‘담당자 찾기 전’으로 들어갑니다.</li></ul></details>` : ''}</section>`;
  }
  // 찾기가 실패했을 때: 할 일과 다시 시도를 앞에, 원인 번호는 ‘자세히’에. 결과가 없는 것과 달리 빨간 테두리입니다
  function errBox(title, msg, act) {
    const code = (String(msg).match(/HTTP \d+/) || [])[0];
    return `<div class="empty err" role="alert" tabindex="-1">${icon('alert')}<b>${esc(title)}</b><span>${esc(plainErr(msg))}</span><button class="btn btn-sm btn-primary" type="button" data-act="${act}">다시 시도</button>${code ? `<details class="more-d"><summary>자세히</summary><p class="sub mono">${esc(code)}</p></details>` : ''}</div>`;
  }
  // 파일 고르기. 칸을 숨기지 않고 눈에만 안 보이게 해서 키보드로도 엽니다
  const fileBtn = (label, cls, attrs, off) => `<label class="${cls} ask-file${off ? ' disabled' : ''}">${label}<input type="file" ${attrs}${off ? ' disabled' : ''}></label>`;
  function adErrHtml() {
    const a = adState();
    if (!a.err) return '';
    if (a.errCode === 'apollo_plan') return `<section class="adr"><div class="ask-plan" role="alert"><b>지금 Apollo 요금제로는 이 검색을 할 수 없습니다</b><p class="sub">Apollo의 회사 검색과 담당자 검색은 유료 요금제에서만 열립니다. 무료로 찾으려면 Hunter를 쓰거나, Apollo 웹에서 목록을 CSV로 내려받아 넣으세요.</p>
      <div class="hero-act"><button class="btn btn-primary btn-sm" type="button" data-act="ad-to-hunter">Hunter로 회사 찾기 · 무료</button><a class="btn btn-sm" href="${AP_WEB[a.mode]}" target="_blank" rel="noopener noreferrer">Apollo 웹 열기 ↗</a>${fileBtn('CSV 넣기', 'btn btn-sm', 'class="ad-csv2" accept=".csv,text/csv"')}</div></div></section>`;
    return `<section class="adr">${errBox('찾지 못했습니다', a.err, 'ad-retry')}</section>`;
  }
  function adPageHtml() {
    const a = adState();
    a.reg = []; a.view = [];
    const hunter = a.mode === 'company' && a.eng === 'hunter', ks = a.mode === 'company' && a.eng === 'ksure', kt = a.mode === 'company' && a.eng === 'kotra';
    const body = a.mode === 'people' ? adPeopleRes() : hunter ? adHuRes() : ks ? adKsRes() : kt ? adKtRes() : adOrgsRes();
    return adHeroHtml() + adErrHtml() + (a.loading && !body ? `<section class="adr"><div class="empty"><span class="spin"></span><span>${hunter ? 'Hunter' : ks ? 'K-SURE(공공데이터포털)' : kt ? 'KOTRA SNS 바이어(시트)' : 'Apollo'}에서 찾는 중…</span></div></section>` : body);
  }
  function adBind() {
    const a = adState(), h = hmState();
    const q = $('#ad-q');
    if (q) {
      q.addEventListener('input', () => { a.q = q.value; q.removeAttribute('aria-invalid'); adTyped(); });
      q.addEventListener('keydown', (e) => { if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); adSearch(false); } });
    }
    const f = $('#ad-form'); if (f) f.addEventListener('submit', (e) => { e.preventDefault(); adSearch(false); });
    [['kt-ctry-sel', 'ktCtry'], ['kt-scope', 'ktScope']].forEach(([id, k]) => { const el = $('#' + id); if (el) el.addEventListener('change', () => { a[k] = el.value; adTyped(); }); });
    const tq = $('#kt-fq'), tr = $('#kt-fresh'), tf = () => a.ktF || (a.ktF = {q: '', fresh: false});
    if (tq) tq.addEventListener('input', () => { tf().q = tq.value; if (S.pg && S.pg.kt) S.pg.kt.p = 0; renderDiscover(); const x = $('#kt-fq'); if (x) { x.focus(); x.setSelectionRange(x.value.length, x.value.length); } });
    if (tr) tr.addEventListener('change', () => { tf().fresh = tr.checked; if (S.pg && S.pg.kt) S.pg.kt.p = 0; renderDiscover(); });
    document.querySelectorAll('.kt-csv').forEach((el) => el.addEventListener('change', (e) => { const file = e.target.files && e.target.files[0]; e.target.value = ''; ktImport(file); }));
    [['ks-ctry', 'ksCtry'], ['ks-ind', 'ksInd']].forEach(([id, k]) => { const el = $('#' + id); if (el) el.addEventListener('change', () => { a[k] = el.value; adTyped(); if (k === 'ksCtry') renderDiscover(); }); });
    const fq = $('#ks-fq'), fi = $('#ks-find'), fr = $('#ks-fresh'), kf = () => a.ksF || (a.ksF = {q: '', ind: '', fresh: false});
    if (fq) fq.addEventListener('input', () => { kf().q = fq.value; if (S.pg && S.pg.ks) S.pg.ks.p = 0; renderDiscover(); const x = $('#ks-fq'); if (x) { x.focus(); x.setSelectionRange(x.value.length, x.value.length); } });
    if (fi) fi.addEventListener('change', () => { kf().ind = fi.value; if (S.pg && S.pg.ks) S.pg.ks.p = 0; renderDiscover(); });
    if (fr) fr.addEventListener('change', () => { kf().fresh = fr.checked; if (S.pg && S.pg.ks) S.pg.ks.p = 0; renderDiscover(); });
    [['ad-country', 'country'], ['ad-roles', 'roles'], ['ad-size', 'size'], ['ad-ind', 'ind']].forEach(([id, k]) => { const el = $('#' + id); if (el) el.addEventListener('change', () => { a[k] = el.value; adTyped(); }); });
    const em = $('#ad-eng-m'); if (em) em.addEventListener('change', () => { adEng(em.value); renderDiscover(); });
    const hf = $('#hu-fresh'); if (hf) hf.addEventListener('change', () => { a.huFresh = hf.checked; if (S.pg && S.pg.hu) S.pg.hu.p = 0; adKeepSoon(); renderDiscover(); });
    const kd = $('#ks-db'); if (kd) kd.addEventListener('toggle', () => { a.ksDbOpen = kd.open; });
    $$('#main [data-ad-pick]').forEach((el) => el.addEventListener('change', () => { const x = a.view.find(([k]) => k === el.dataset.c); if (!x) return; if (el.checked) a.pick.set(x[0], x[1]); else a.pick.delete(x[0]); renderDiscover(); }));
    const sh = $('#ad-sheet'); if (sh) sh.addEventListener('change', () => { h.sheet = sh.value; adKeepSoon(); renderDiscover(); });
    document.querySelectorAll('#ad-csv, .ad-csv2').forEach((el) => el.addEventListener('change', (e) => { const file = e.target.files && e.target.files[0]; e.target.value = ''; adCsvImport(file); }));
    if (a.auto) { a.auto = false; if (S.data.api && S.data.api.apolloKey && S.data.api.apolloSearch) adSearch(false); }
  }

  /* 이 화면은 누를 때마다 전체를 다시 그립니다. 그래서 그리기 전에 누른 것을 기억했다가 같은 것으로, 없어졌으면(저장 단추가 ‘저장됨’으로 바뀜) 같은 회사의 다음 것으로 초점을 돌립니다.
     다른 화면에서 왔거나 하위 화면이 바뀐 때의 초점은 hashchange 가 맡고, 여기서는 보던 자리만 되돌립니다 */
  function discKey(el) {
    if (el.id) return '#' + CSS.escape(el.id);
    const at = ['data-act', 'data-k', 'data-p', 'data-v', 'data-d', 'data-id', 'data-co', 'data-c', 'href', 'value'].filter((k) => el.hasAttribute(k)); if (!el.hasAttribute('data-k') && el.hasAttribute('data-i')) at.push('data-i');
    return at.length ? '#main ' + el.tagName.toLowerCase() + at.map((k) => `[${k}="${CSS.escape(el.getAttribute(k))}"]`).join('') : '';
  }
  function renderDiscover(sub) {
    const from = S.page, main = $('#main'), was = document.activeElement, inM = !!was && was !== document.body && main.contains(was), key = inM ? discKey(was) : '', card = inM && was.closest('[data-card]'), ck = card ? card.dataset.card : '';
    drawDiscover(sub);
    const here = curHash(), moved = from !== 'discover' || S.dHash !== here; S.dHash = here;
    if (moved) {
      // 하위 화면을 오갈 때도 보던 자리로. 결과는 그대로 남아 있기 때문입니다
      const y = from === 'discover' && !S.trav ? S.ys[here] : null;
      if (y) { S.back = {hash: here, y}; requestAnimationFrame(() => window.scrollTo(0, y)); } else restoreY(from, '');
      return;
    }
    if (!inM || (document.activeElement !== document.body && main.contains(document.activeElement))) return;
    const box = ck && [...main.querySelectorAll('[data-card]')].find((x) => x.dataset.card === ck), ok = (x) => x && !x.disabled;
    const el = [key && box && box.querySelector(key.replace(/^#main /, '')), key && (!ck || !box) && main.parentNode.querySelector(key), box && box.querySelector('a.adc-ok,[data-act="hm-detail"],button:not([disabled]),a[href]'), $('#h-adr'), $('#h-hmr'), $('#main h1')].find(ok);
    focusTo(el);
  }
  function drawDiscover(sub) {
    setPage('discover');
    const cands0 = S.data.candidates || [], openCand = cands0.filter((c) => !/옮김|이미/.test(c.status)).length;
    const DSUBS = [['company', '회사 발굴', 0], ['people', '바이어 발굴 (Apollo 유료)', 0], ['search', '공개 자료로 수입사 찾기', 0], ['saved', '저장한 회사', savedCompanies().length]].concat(cands0.length ? [['cand', '후보 탭', openCand]] : []);
    if (sub && sub.indexOf('hunter/') === 0) { S.huDom = decodeURIComponent(sub.slice(7)); sub = 'hunter'; }
    if (sub) S.dsub = sub;
    if (S.dsub === 'hunter') return renderHuPeople();
    S.huShown = null;
    if (!DSUBS.some(([k]) => k === S.dsub)) S.dsub = 'company';
    const dsub = S.dsub;
    if (dsub === 'people' || dsub === 'company') adMode(dsub);
    const dnav = `<nav class="segsm dsub" aria-label="발굴">${DSUBS.map(([k, l, c]) => `<a href="#/discover${k === 'company' ? '' : '/' + k}"${k === dsub ? ' aria-current="page"' : ''}>${l}${c ? ` <span class="count">${fmt(c)}</span>` : ''}</a>`).join('')}</nav>`;
    const LEDE = {people: 'Apollo에서 구매 담당자를 사람 단위로 찾습니다. Apollo 유료 플랜이 있어야 쓸 수 있습니다.',
      company: '나라·업종·키워드로 해외 회사를 찾습니다. 괜찮은 회사는 저장해 두고, 담당자 이메일까지 찾아 연락하세요.',
      search: '각 나라 정부가 공개한 자료로 식품을 들여오는 회사를 찾습니다. 수입 기록, 등록, 리콜처럼 나라마다 근거가 다릅니다.',
      saved: '저장한 회사와 담당자를 한곳에 모았습니다. 담당자가 없는 회사는 여기서 바로 찾을 수 있습니다.',
      cand: '예전에 후보로 모아 둔 회사입니다. 저장하면 바이어 탭으로 옮겨집니다.'};
    const d = S.data, h = hmState(), cfg = HM_SRC[h.src], cur = h[h.src] || {}, on = !!(d.api && d.api[cfg.api]), dis = on ? '' : ' disabled', uk = h.src === 'uk', uy = h.src === 'uy', co = h.src === 'co' || uy;
    const old = on ? '' : `<div class="banner b-warn" role="status"><b>${cfg.ko} 검색 꺼짐</b><span>지금 연결된 Apps Script는 이 검색을 지원하지 않는 예전 버전입니다. Code.gs·Dashboard를 새로 붙여 넣고 다시 배포하면 켜집니다. 아래 후보 목록은 시트에서 그대로 읽습니다.</span></div>`;
    const sheetOpts = d.sheets.map((x) => `<option value="${esc(x.name)}"${x.name === h.sheet ? ' selected' : ''}>${esc(x.label)}</option>`).join('');
    const tabs = `<div class="hm-tabs" role="group" aria-label="나라">${Object.entries(HM_SRC).map(([k, c]) => `<button type="button" class="hm-tab${c.manual ? ' manual' : ''}" data-act="hm-src" data-k="${k}" aria-pressed="${h.src === k}">${c.flag} ${c.ko}</button>`).join('')}</div>
      <label class="hm-f hm-tabs-m"><span class="hm-l">나라</span><select id="hm-src-m">${Object.entries(HM_SRC).map(([k, c]) => `<option value="${k}"${h.src === k ? ' selected' : ''}>${c.ko}</option>`).join('')}</select></label>`;
    // 자료 이름·갱신 주기·받은 때는 접어 둡니다. 매번 볼 것이 아닙니다
    const about = (lines) => `<details class="more-d hm-about"><summary>자료 정보</summary><ul>${lines.filter(Boolean).map((x) => `<li>${x}</li>`).join('')}</ul></details>`;
    const meta = d.api && (uy ? d.api.uyMeta : d.api.dianMeta);
    const span6 = (v) => esc(String(v).replace(/(\d{4})(\d{2})/, '$1-$2'));
    const uyBar = uy ? `<div class="hm-data"><span>${meta ? `<b>${span6(meta.from)} ~ ${span6(meta.to)}</b> 자료` : '아직 우루과이 자료가 없습니다.'}${h.uyStarted ? ` · <b>새 자료 받는 중</b> (${esc(h.uyStarted)} 시작, 15~25분)` : ''}</span>
      ${d.api && d.api.uyButton ? `<button class="btn btn-sm" type="button" data-act="hm-uy-refresh"${on ? '' : ' disabled'}${busyAt(h.refreshing)}>${h.refreshing ? '<span class="spin"></span> 요청 중' : '최신 자료 받기'}</button>` : '<span class="sub">매달 6일에 자동으로 받습니다</span>'}</div>` : '';
    const dianBar = h.src === 'co' ? `<div class="hm-data"><span>${meta ? `<b>${esc(meta.period || meta.year)}</b> 자료` : '처음 한 번 자료를 받아야 찾을 수 있습니다.'}</span>
      <button class="btn btn-sm${meta ? '' : ' btn-primary'}" type="button" data-act="hm-dian-refresh"${on ? '' : ' disabled'}${busyAt(h.refreshing)}>${h.refreshing ? '<span class="spin"></span> 받는 중 (1~2분)' : meta ? '최신 자료 받기' : '자료 받기'}</button></div>` : '';
    const aboutLines = [cfg.note, meta && uy ? `식품·농산물 수입 회사 ${fmt(meta.importers)}곳 · 받은 때 ${meta.receivedAt || meta.fetchedAt || ''}` : meta && h.src === 'co' ? `식품·농산물 수입사 ${fmt(meta.food)}곳 (전체 ${fmt(meta.importers)}곳) · 받은 때 ${meta.fetchedAt}` : '', cfg.foot].map((x) => x && esc(x));
    const form = cfg.gl ? glFormHtml(h, cfg, cur, on, tabs, about) : cfg.manual ? `<section class="blk" aria-labelledby="h-hm"><div class="blk-h"><h2 id="h-hm">${cfg.title}</h2><p>수동 확인용 · 대시보드 자동 연동 안 됨</p></div><div class="hm-form">${tabs}<div class="hm-manual">${HM_MANUAL[h.src]}</div></div></section>` : `<section class="blk" aria-labelledby="h-hm"><div class="blk-h"><h2 id="h-hm">${cfg.title}</h2><p>${esc(cfg.say)}</p></div>
      <div class="hm-form">${tabs}${dianBar}${uyBar}
        <div class="hm-f"><span class="hm-l">품목</span><div class="chips">${cfg.codes.map(([c, l]) => `<label class="chk hm-c"><input type="checkbox" data-hm="code" value="${c}"${cur.codes.has(c) ? ' checked' : ''}${dis}><span>${esc(l)}</span></label>`).join('')}
          <input id="hm-custom" class="hm-in" type="text" inputmode="numeric" placeholder="${esc(cfg.custom)}" aria-label="품목 코드 직접 넣기" value="${esc(cur.custom)}"${dis}></div></div>
        <div class="hm-row">
          ${uy ? `<label class="hm-f"><span class="hm-l">원산지</span><select id="hm-uyorigin"${dis}>${[['', '전체 나라'], ['Korea', '한국'], ['China', '중국'], ['Japan', '일본'], ['Argentina', '아르헨티나'], ['Brazil', '브라질'], ['United States', '미국']].map(([v, l]) => `<option value="${esc(v)}"${v === h.uyOrigin ? ' selected' : ''}>${l}</option>`).join('')}</select></label>` : co ? '' : uk ? `<label class="hm-f"><span class="hm-l">기간</span><select id="hm-months"${dis}>${[3, 6, 12, 24].map((m) => `<option value="${m}"${m === h.months ? ' selected' : ''}>최근 ${m}개월</option>`).join('')}</select></label>
          <label class="hm-f"><span class="hm-l">수입한 달 수</span><select id="hm-min"${dis}>${[1, 3, 6].map((m) => `<option value="${m}"${m === h.min ? ' selected' : ''}>${m}개월 이상</option>`).join('')}</select></label>`
          : `<label class="hm-f"><span class="hm-l">원산지 (어느 나라에서 수입했나)</span><select id="hm-origin"${dis}>${CA_ORIGINS.map(([v, l]) => `<option value="${esc(v)}"${v === h.origin ? ' selected' : ''}>${l}</option>`).join('')}</select></label>`}
          <label class="chk"><input type="checkbox" id="hm-hide"${h.hideDup ? ' checked' : ''}><span>시트에 이미 있는 회사 숨기기</span></label>
          ${h.src === 'co' && d.api && d.api.coReg ? `<label class="chk"><input type="checkbox" id="hm-live"${h.coLive ? ' checked' : ''}><span>등기상 영업 중인 회사만</span></label>` : ''}
        </div>
        <div class="hm-f"><span class="hm-l">회사명에 들어간 단어 <span class="muted">· 쉼표로 구분 · 비우면 전체</span></span>
          <div class="hm-kw"><input id="hm-kw" class="hm-in" type="text" aria-label="회사명에 들어간 단어" value="${esc(cur.kw)}"${dis}><button class="btn btn-sm" type="button" data-act="hm-kw" data-v="asia"${dis}>아시아 식품 단어</button><button class="btn btn-sm" type="button" data-act="hm-kw" data-v=""${dis}>비우기</button></div></div>
        <div class="hm-go"><button class="btn btn-primary" type="button" id="hm-go" data-act="hm-search"${on && !(co && !meta) ? '' : ' disabled'}${busyAt(h.loading)}>${h.loading ? '<span class="spin"></span> 찾는 중' : '찾기'}</button><span class="sub">무료</span></div>
        ${about(aboutLines)}
      </div></section>`;

    let res = '';
    if (cfg.gl) res = glResHtml(h, cfg, cur, sheetOpts);
    else if (cfg.manual) res = '';
    else if (cur.err) res = `<section class="blk">${errBox('찾지 못했습니다', cur.err, 'hm-search')}</section>`;
    else if (cur.res) {
      const r = cur.res, list = r.traders.filter((t) => !(h.hideDup && t.status !== 'new') && !(h.src === 'co' && h.coLive && (cur.reg || {})[t.nit] && !coRegLive(cur.reg[t.nit])));
      const n = {new: 0, candidate: 0, buyer: 0}; r.traders.forEach((t) => { n[t.status]++; });
      const head = r.source === 'uy'
        ? `${esc(r.period)} (${fmt(r.months)}개월) · ${r.origin ? `원산지 ${esc(r.origin)} · ` : ''}품목 ${r.codes.map(esc).join(', ')} · 수입 회사 ${fmt(r.total)}곳 중 ${fmt(r.traders.length)}곳 (검색 품목 수입액 큰 순)`
        : r.source === 'dian'
        ? `${esc(r.period || r.year)} 누계 · 품목 ${r.codes.map(esc).join(', ')} · 상위 5개 수입 품목에 이 코드가 있는 회사 ${fmt(r.total)}곳 중 ${fmt(r.traders.length)}곳 (수입액 큰 순)`
        : r.source === 'cid'
        ? `${esc(r.year || '')}년 · ${r.origin ? `원산지 ${esc(r.origin)} · ` : '모든 나라 · '}품목 ${r.codes.map(esc).join(', ')} · 주요 수입사 ${fmt(r.total)}곳 중 조건에 맞는 ${fmt(r.traders.length)}곳`
        : `${esc(ymd(r.period.from))} ~ ${esc(ymd(r.period.to))} · 품목 ${r.codes.map(esc).join(', ')} · 수입사 전체 ${fmt(r.total)}곳 중 조건에 맞는 ${fmt(r.traders.length)}곳`;
      const g = pageOf('hm:' + h.src, list, r), ix = adIndex();
      const rows = g.items.map((t, j, _a, i = g.from + j) => `<tr data-card="${esc(t.name)}"><td class="hm-s">${hmSaveCell(t, i, h, cur, ix)}</td>
        <td class="hm-nm"><h3 class="hm-h"><button type="button" class="hm-name" data-act="hm-detail" data-i="${i}" data-k="${esc(t.name)}" aria-expanded="${cur.open === t.name}">${esc(t.name)} <span class="hm-more">${cur.open === t.name ? '접기 ▲' : '수입 자료 ▼'}</span></button></h3>${hmCand(t)}<div class="sub">${esc(t.address)} ${esc(t.postcode)}${t.outside ? ' <span class="pill warn">캐나다 밖 주소</span>' : ''}</div>${h.src === 'co' ? coRegLine(cur, t) : ''}</td>
        ${uk ? `<td class="n" data-l="수입한 달">${t.months}<span class="muted">/${r.months}</span></td>` : ''}${co ? `<td class="n" data-l="${uy ? '품목 수입액·중량' : '전체 수입액'}" data-tip="${uy ? '검색한 품목의 신고 금액 합계' : '회사 전체 수입액(그해 누계, 모든 품목)'}">${usd(t.cif)}${uy && t.kg ? `<div class="sub">${tons(t.kg)}</div>` : ''}</td><td class="n" data-l="${uy ? '신고·원산지' : '신고 건수'}">${fmt(t.decl)}${uy && t.origins ? `<div class="sub">${esc(t.origins.slice(0, 2).join(', '))}</div>` : ''}</td>` : ''}
        <td class="sub" data-l="품목">${t.codes.map((c) => `<div>${hsHtml(c)}</div>`).join('')}</td>
        <td><a class="link" href="${liSearch(t.name)}" target="_blank" rel="noopener noreferrer" data-tip="LinkedIn에서 회사명으로 회사를 찾습니다. 회사 페이지의 ‘직원’ 탭에서 구매·수입 담당자를 고르세요.">LinkedIn 회사 찾기 ↗</a></td></tr>
        ${cur.open === t.name ? `<tr class="hm-det"><td></td><td colspan="${uk ? 4 : co ? 5 : 3}">${hmDetailHtml(h.src, t, r)}</td></tr>` : ''}`).join('');
      cur.view = list; cur.page = g.items;
      res = `<section class="blk" aria-labelledby="h-hmr"><div class="blk-h"><h2 id="h-hmr">검색 결과 · ${cfg.flag} ${cfg.ko}</h2><p>${hmSum(r, n)}${h.src === 'co' && cur.regErr ? ` · <span class="pill warn" data-tip="${esc(cur.regErr)}">등기 정보를 불러오지 못함</span>` : ''}</p></div>${hmStaleHtml()}
        ${hmBar(g.items, sheetOpts, h)}${pagerHtml(g, '곳')}
        ${list.length ? `<div class="tw"><table class="plain hm-t hm-res"><thead><tr><th scope="col"><span class="sr">저장</span></th><th scope="col">회사 · ${co ? '사업자번호' : '주소'}</th>${uk ? '<th scope="col" style="text-align:right">수입한 달</th>' : ''}${co ? `<th scope="col" style="text-align:right">${uy ? '품목 수입액·중량' : '전체 수입액'}</th><th scope="col" style="text-align:right">${uy ? '신고·원산지' : '신고 건수'}</th>` : ''}<th scope="col">품목</th><th scope="col"><span class="sr">LinkedIn</span></th></tr></thead><tbody>${rows}</tbody></table></div>${pagerHtml(g, '곳', true)}${hmHow([head].concat((r.notes || []).map(esc), h.src === 'co' && cur.regAsOf && !cur.regErr ? `대표·등기 상태: 상공회의소 등기 공개 자료(${esc(cur.regAsOf)} 기준)` : ''))}` : `<div class="empty"><b>조건에 맞는 회사가 없습니다</b><span>${uk ? '회사명 단어를 비우거나 기간을 늘려 보세요.' : co ? '품목 코드를 짧게(예: 1901) 하거나 회사명 단어를 비워 보세요.' : '원산지를 “전체 나라”로 바꾸거나 품목을 늘려 보세요.'}</span></div>`}</section>`;
    }

    const cands = d.candidates || [];
    const open = cands.filter((c) => !/옮김|이미/.test(c.status));
    const tabLinks = (d.candSheets || []).map((name) => { const c = cands.find((x) => x.sheet === name); return c && d.spreadsheet.url ? `<a class="link" href="${esc(d.spreadsheet.url)}#gid=${c.gid}" target="_blank" rel="noopener noreferrer">${esc(name)} ↗</a>` : esc(name); }).join(' · ');
    const cg = pageOf('cand', cands);
    const candHtml = `<section class="blk" aria-labelledby="h-cand"><div class="blk-h"><h2 id="h-cand">후보 탭 ${cands.length ? `<span class="muted">${fmt(open.length)}곳 진행 전 / 전체 ${fmt(cands.length)}</span>` : ''}</h2><p>${tabLinks || '아직 후보 탭이 없습니다. 검색 결과에서 “후보 탭에 추가”를 누르면 만들어집니다.'}</p></div>
      ${pagerHtml(cg, '곳')}${cands.length ? `<div class="tw"><table class="plain hm-t"><thead><tr><th>회사 · 주소</th><th>나라</th><th style="text-align:right">수입한 달</th><th>품목</th><th>진행 상태</th><th></th></tr></thead><tbody>${cg.items.map((c, j, _a, i = cg.from + j) => {
        const done = /옮김|이미/.test(c.status), cs = HM_SRC[candSrc(c)], can = !!(d.api && d.api[cs.api]) && !h.busy;
        return `<tr${done ? ' class="dim"' : ''}><td><b>${esc(c.name)}</b><div class="sub">${esc(c.address)} ${esc(c.postcode)}</div></td><td class="sub"><b>${cs.ko}</b><br>${esc(c.period || '')}</td><td class="n">${c.months || '—'}</td><td class="sub">${esc(c.codes)}</td>
          <td><span class="pill${done ? ' ok' : ''}">${esc(c.status || '—')}</span></td>
          <td class="hm-act">${done ? '' : `<a class="link" href="${liSearch(c.name)}" target="_blank" rel="noopener noreferrer" data-tip="LinkedIn에서 회사명으로 회사를 찾습니다. 회사 페이지의 ‘직원’ 탭에서 구매·수입 담당자를 고르세요.">LinkedIn 회사 찾기 ↗</a><button class="btn btn-sm" type="button" data-act="hm-move" data-i="${i}" aria-label="${esc(c.name)} 저장"${can ? '' : ' disabled'}>저장</button>`}</td></tr>`;
      }).join('')}</tbody></table></div>${pagerHtml(cg, '곳', true)}` : ''}
      <p class="sub" style="padding:0 18px 14px">바이어 탭으로 옮기면 회사명·회사 소개(자료 근거)·국가가 채워진 새 행이 생기고, 파이프라인 첫 화면 ① 발굴 단계에 나타납니다. 담당자(바이어 명·직책·LinkedIn)는 찾은 뒤 시트에 적어 주세요.</p></section>`;

    const ad = dsub === 'people' || dsub === 'company';
    const body = ad ? adPageHtml() : dsub === 'saved' ? discSavedHtml() : dsub === 'cand' ? candHtml : `${old}${form}${res}`;
    $('#main').innerHTML = `<section class="page-head"><div><h1>바이어 발굴</h1><p class="lede">${LEDE[dsub]}</p></div></section>${dnav}${body}`;
    if (ad) adBind();
    if (dsub !== 'company') document.title = `${dsub === 'people' ? 'Apollo에서 담당자 찾기' : DSUBS.find(([k]) => k === dsub)[1]} · ` + document.title;
    if (dsub === 'saved') {
      const dq = $('#dsv-q');
      if (dq) dq.addEventListener('input', () => { S.dq = dq.value; clearTimeout(S.dqT); S.dqT = setTimeout(() => { const pos = dq.selectionStart; renderDiscover(); const n = $('#dsv-q'); if (n) { n.focus(); n.setSelectionRange(pos, pos); } }, 250); });
      document.querySelectorAll('details.sv').forEach((el) => el.addEventListener('toggle', () => { (S.dopen || (S.dopen = {}))[el.dataset.k] = el.open; }));
    }
    const bind = (id, ev, fn) => { const el = $('#' + id); if (el) el.addEventListener(ev, fn); };
    bind('hm-custom', 'input', (e) => { cur.custom = e.target.value; hmTyped(); });
    bind('hm-kw', 'input', (e) => { cur.kw = e.target.value; hmTyped(); });
    ['hm-custom', 'hm-kw', 'hm-q'].forEach((id) => bind(id, 'keydown', (e) => { if (e.key === 'Enter' && !e.isComposing) { e.preventDefault(); const b = $('#hm-go'); if (b && !b.disabled) hmSearch(); } }));
    bind('hm-src-m', 'change', (e) => { h.src = e.target.value; adKeepSoon(); renderDiscover(); });
    bind('hm-months', 'change', (e) => { h.months = Number(e.target.value); hmTyped(); });
    bind('hm-min', 'change', (e) => { h.min = Number(e.target.value); hmTyped(); });
    bind('hm-origin', 'change', (e) => { h.origin = e.target.value; hmTyped(); });
    bind('hm-uyorigin', 'change', (e) => { h.uyOrigin = e.target.value; hmTyped(); });
    bind('hm-glorigin', 'change', (e) => { cur.origin = e.target.value; hmTyped(); });
    bind('hm-q', 'input', (e) => { cur.q = e.target.value; if (h.src === 'ph') phBmSync(); hmTyped(); });
    bind('tw-boft', 'change', (e) => { const f = e.target.files && e.target.files[0]; e.target.value = ''; twBoftImport(f); });
    bind('ph-paste', 'paste', (e) => { const txt = (e.clipboardData && e.clipboardData.getData('text')) || ''; if (/^\s*LKPH1/.test(txt)) setTimeout(() => phImport(txt), 0); });
    bind('hm-hide', 'change', (e) => { h.hideDup = e.target.checked; renderDiscover(); });
    document.querySelectorAll('details.gl-col').forEach((el) => el.addEventListener('toggle', () => { (h.colOpen || (h.colOpen = {}))[el.dataset.k] = el.open; }));
    bind('hm-live', 'change', (e) => { h.coLive = e.target.checked; renderDiscover(); });
    bind('hm-sheet', 'change', (e) => { h.sheet = e.target.value; adKeepSoon(); });
    document.querySelectorAll('[data-hm="code"]').forEach((el) => el.addEventListener('change', () => { el.checked ? cur.codes.add(el.value) : cur.codes.delete(el.value); hmTyped(); }));
    $$('#main [data-hm="pick"]').forEach((el) => el.addEventListener('change', () => { if (el.checked) cur.sel.add(el.dataset.k); else cur.sel.delete(el.dataset.k); renderDiscover(); }));
  }

  /* 회사 상세: 나라마다 공개 범위가 달라 보여 주는 내용이 다릅니다 */
  const gbp = (n) => '£' + (n >= 1e6 ? (n / 1e6).toFixed(1) + 'M' : n >= 1e3 ? Math.round(n / 1e3) + 'K' : fmt(Math.round(n)));
  const cad = (n) => 'C$' + (n >= 1e6 ? (n / 1e6).toFixed(1) + 'M' : n >= 1e3 ? Math.round(n / 1e3) + 'K' : fmt(Math.round(n)));
  const tons = (kg) => (kg >= 1e6 ? fmt(Math.round(kg / 1e3)) + 't' : kg >= 1e3 ? (kg / 1e3).toFixed(1) + 't' : fmt(Math.round(kg)) + 'kg');
  // 품목 코드를 우리말로: 위 품목 단추에 쓴 이름 가운데 가장 길게 맞는 것. 모르는 코드는 숫자만 보입니다
  const HS_KO = {}; Object.values(HM_SRC).forEach((x) => x.codes.forEach(([c, l]) => { if (/^\d+$/.test(c)) { const k = c === '19012000' ? '190120' : c; HS_KO[k] = HS_KO[k] || l.replace(/^[\d.]+\s*/, ''); } }));
  const hsKo = (c) => { const d = String(c).replace(/\D/g, ''); return HS_KO[d.slice(0, 6)] || HS_KO[d.slice(0, 4)] || ''; };
  const hsHtml = (c) => `${hsKo(c) ? esc(hsKo(c)) + ' ' : ''}<span class="mono muted">${codeFmt(c)}</span>`;
  // 미국 FDA 리콜 등급: 1등급이 가장 심각합니다
  const US_CLASS = {'Class I': '1등급 · 건강에 심각', 'Class II': '2등급 · 일시적 영향', 'Class III': '3등급 · 영향 적음'};
  const usClass = (c) => US_CLASS[c] || c;
  const codeFmt = (c) => String(c).replace(/^(\d{4})(\d{2})(\d{2})(\d{2})$/, '$1.$2.$3.$4').replace(/^(\d{4})(\d{2})(\d{2})$/, '$1.$2.$3').replace(/^(\d{4})(\d{2})$/, '$1.$2');
  const bars = (rows, total, money) => `<ul class="hm-bars">${rows.map((x) => `<li${x.hl ? ' class="hl"' : ''}><span class="nm">${esc(x.label)}</span><span class="bar"><i style="width:${total ? Math.max(2, Math.round(x.value / total * 100)) : 0}%"></i></span><span class="v">${money(x.value)}${x.extra ? ` <span class="muted">${x.extra}</span>` : ''}</span></li>`).join('')}</ul>`;
  function coRegHtml(cur, t) {
    if (!(S.data.api && S.data.api.coReg)) return '';
    const g = (cur.reg || {})[t.nit], title = `<div class="hm-l">등기 정보 <span class="muted">· 상공회의소 공개 자료${cur.regAsOf ? ' · ' + esc(cur.regAsOf) + ' 기준' : ''}</span></div>`;
    if (!g) return title + `<p class="sub">${cur.regReq && cur.regReq.has(t.nit) ? '<span class="spin"></span> 불러오는 중…' : esc(cur.regErr || '불러오지 않았습니다.')}</p>`;
    if (g.none) return title + '<p class="sub">공개 등기 자료에서 이 회사의 사업자번호(NIT)를 찾지 못했습니다.</p>';
    const st = coRegState(g);
    return title + `<div class="hm-kpis hm-reg"><div><span>법정대표자</span><b>${esc(g.rep || '—')}</b></div><div><span>등기 상태</span><b><span class="pill ${st[0]}">${esc(st[1])}</span></b></div>
      <div><span>상공회의소</span><b>${esc(g.chamber || '—')}</b></div><div><span>법인 형태</span><b>${esc(g.org || '—')}</b></div>
      <div><span>주 업종</span><b>${CIIU_KO[g.ciiu] ? `${CIIU_KO[g.ciiu]} <span class="muted">${esc(g.ciiu)}</span>` : g.ciiu ? `업종 코드 ${esc(g.ciiu)}` : '—'}</b></div><div><span>등기일</span><b>${esc(g.since || '—')}</b></div></div>
      <p class="sub">${g.rep ? `<a class="link" href="${webSearch(g.rep, t.name)}" target="_blank" rel="noopener noreferrer">대표 이름으로 웹 검색 ↗</a> · ` : ''}법정대표자는 보통 회사 대표(Gerente General)입니다. 이 공개 자료에는 이메일·전화가 없습니다. 회사 웹사이트의 메일 형식과 맞춰 보거나 LinkedIn·Apollo에서 구매 담당자를 확인하세요.</p>`;
  }
  async function hmCoReg(cur, nits) {
    if (!(S.data.api && S.data.api.coReg)) return;
    cur.reg = cur.reg || {}; cur.regReq = cur.regReq || new Set();
    nits = [...new Set(nits)].filter((n) => n && !cur.reg[n] && !cur.regReq.has(n)).slice(0, 100);
    if (!nits.length) return;
    nits.forEach((n) => cur.regReq.add(n));
    if (S.page === 'discover') renderDiscover();
    try {
      const r = await apiGet({action: 'coReg', nits: nits.join(',')});
      Object.assign(cur.reg, r.items || {}); cur.regAsOf = r.asOf || cur.regAsOf; cur.regErr = '';
    } catch (e) { cur.regErr = e.message || String(e); }
    nits.forEach((n) => cur.regReq.delete(n));
    if (S.page === 'discover' && hmState().src === 'co') renderDiscover();
  }
  /* ---------- 영국 법인 등기 (Companies House 공개 API) ----------
     영국 바이어 상세(담당자가 등기 임원인지까지)와 발굴 탭 영국 후보 상세에 보여 줍니다.
     서버(Apps Script) 스크립트 속성 CH_API_KEY 가 있어야 켜집니다. 결과는 서버가 회사별로 6시간 저장합니다. */
  const UK_RX = /united\s*kingdom|^u\.?k\.?$|great\s*britain|britain|england|scotland|wales|northern\s*ireland|영국/i;
  const isUK = (country) => UK_RX.test(String(country || '').trim());
  // 등기 임원일 가능성이 높은 직책. 구매·카테고리 담당 직책은 임원 명단에 없는 것이 정상입니다.
  const OFFICER_TITLE = /director|owner|founder|\bceo\b|chief\s*executive|chair|president|partner|proprietor|secretary|\bpsc\b|대표|이사|사장/i;
  // 최근 결산 유형 → 회사 규모 가늠 (영국 기준: 초소형 매출 £1m 이하, 소기업 £15m 이하, 중기업 £54m 이하 · 2025년 4월 개정)
  const CH_ACC = {'micro-entity': ['초소형', '매출 £1m 이하'], small: ['소기업', '매출 £15m 이하'], 'total-exemption-small': ['소기업', '감사 면제'], 'total-exemption-full': ['소기업', '감사 면제'],
    'unaudited-abridged': ['소기업', '요약 결산'], 'audited-abridged': ['소기업', '요약 결산'], medium: ['중기업', '매출 £54m 이하'], full: ['일반 결산', '중기업 이상일 수 있음'], group: ['그룹 연결', '모회사'],
    dormant: ['휴면', '영업 활동 없음'], 'audit-exemption-subsidiary': ['자회사', '감사 면제'], 'filing-exemption-subsidiary': ['자회사', '제출 면제'], initial: ['첫 결산', ''], interim: ['중간 결산', ''], 'partial-exemption': ['일부 면제', '']};
  const CH_STATUS = {active: ['ok', '영업 중'], open: ['ok', '영업 중'], dissolved: ['bad', '해산'], liquidation: ['bad', '청산 중'], receivership: ['bad', '법정관리(receivership)'],
    administration: ['bad', '법정관리(administration)'], 'voluntary-arrangement': ['warn', '채무 조정 중'], 'insolvency-proceedings': ['bad', '도산 절차'],
    'converted-closed': ['bad', '전환·폐쇄'], removed: ['bad', '등기 말소'], closed: ['bad', '폐쇄'], registered: ['warn', '등록']};
  const CH_ROLE = {director: '이사', secretary: '총무 담당(Secretary)', 'corporate-director': '법인 이사', 'corporate-secretary': '법인 총무', 'llp-member': 'LLP 멤버', 'llp-designated-member': 'LLP 지정 멤버', member: '멤버'};
  const SIC_KO = {'10890': '기타 식품 제조', '10850': '조리식품 제조', '46170': '식품 중개', '46310': '청과 도매', '46380': '기타 식품 도매', '46390': '식품·음료 종합 도매', '46900': '종합 도매',
    '47110': '식품 위주 종합 소매', '47190': '기타 종합 소매', '47290': '기타 식품 전문 소매', '47910': '통신·온라인 판매', '56101': '음식점(주류 판매)', '56102': '음식점·카페', '56103': '포장 음식점',
    '56210': '케이터링', '56290': '기타 급식', '70100': '지주회사 본사', '64209': '기타 지주회사', '82990': '기타 사업 지원', '52103': '창고·보관', '49410': '화물 운송', '99999': '휴면 회사'};
  const CH_WEB = 'https://find-and-update.company-information.service.gov.uk';
  const chApi = () => (S.data && S.data.api) || {};
  const chOn = () => !!(chApi().ukReg && chApi().chKey);
  const chPin = (company) => store.get('lkp-ch:' + P.companyKey(company)); // 이 브라우저에서 직접 고른 회사번호
  const chKeyOf = (company, person) => [P.companyKey(company), chPin(company), person || ''].join('|');
  const chStatus = (s) => { const v = CH_STATUS[s] || ['warn', s || '상태 미상']; return `<span class="pill ${v[0]}">${esc(v[1])}</span>`; };
  const chYear = (d) => (d ? String(d).slice(0, 4) + '년' : '');
  S.ukReg = {};
  async function ukRegLoad(company, person) {
    if (!chOn() || !company) return;
    const k = chKeyOf(company, person), st = S.ukReg[k];
    if (st && (st.loading || st.data)) return;
    S.ukReg[k] = {loading: true};
    chRepaint();
    try {
      const no = chPin(company);
      S.ukReg[k] = {data: await apiGet(Object.assign({action: 'ukReg', q: company}, no ? {no} : {}, person ? {person} : {}))};
    } catch (e) { S.ukReg[k] = {err: e.message || String(e)}; }
    chRepaint();
  }
  function chRepaint() {
    if (S.page === 'buyer') { const el = $('#ch-card'), r = el && S.data.byId[el.dataset.id]; if (r) keepFocus(el, () => { el.innerHTML = chCardInner(r); }); }
    else if (S.page === 'discover') renderDiscover();
  }
  function chVerdict(match, title) {
    const m = match || {};
    if (m.kind === 'officer') return ['ok', `등기 임원 일치 · ${CH_ROLE[m.role] || m.role}${m.since ? ' · ' + chYear(m.since) + '부터' : ''}`];
    if (m.kind === 'psc') return ['ok', '실질지배자(PSC) 일치'];
    if (OFFICER_TITLE.test(title || '')) return ['warn', '임원 명단에 없음 · 재직·직책 다시 확인'];
    return ['', '임원 아닌 직책 · 대조 대상 아님'];
  }
  // company: 시트·후보 회사명, person/title: 바이어 상세일 때만
  function ukRegBody(company, person, title) {
    const api = chApi(), btn = (act, label, no) => `<button class="btn btn-sm" type="button" data-act="${act}" data-co="${esc(company)}" data-person="${esc(person || '')}"${no != null ? ` data-no="${esc(no)}"` : ''}>${label}</button>`;
    if (!api.ukReg) return '<p class="sub">Apps Script를 새 버전으로 올리면 켜집니다.</p>';
    if (!api.chKey) return api.chKeySet ? chKeyForm(company, person) : '<p class="sub">Apps Script 스크립트 속성 <b>CH_API_KEY</b>에 Companies House API 키(무료)를 넣으면 켜집니다.</p>';
    const st = S.ukReg[chKeyOf(company, person)];
    if (!st || st.loading) return '<p class="sub"><span class="spin"></span> 영국 등기부를 확인하는 중…</p>';
    if (st.err) return `<p class="sub"><b>불러오지 못했습니다</b> ${esc(plainErr(st.err))}</p><div class="hero-act">${btn('ch-retry', '다시 시도')}</div>${/키가 맞지 않/.test(st.err) && api.chKeySet ? chKeyForm(company, person) : ''}`;
    const r = st.data, g = r.item || {}, pinned = chPin(company);
    const alts = (r.alts || []).length ? `<details class="more-d"><summary>다른 후보 법인 ${r.alts.length}곳</summary><ul class="ch-l">${r.alts.map((a) => `<li><a class="link" href="${CH_WEB}/company/${encodeURIComponent(a.number)}" target="_blank" rel="noopener noreferrer">${esc(a.name)} ↗</a><span class="mono muted">${esc(a.number)}</span>${chStatus(a.status)}${a.address ? `<span class="sub">${esc(a.address)}</span>` : ''}${btn('ch-pin', '이 법인으로 보기', a.number)}</li>`).join('')}</ul></details>` : '';
    const unpin = pinned ? `<p class="sub">이 브라우저에서 회사번호 ${esc(pinned)}로 직접 골랐습니다. ${btn('ch-pin', '자동 선택으로', '')}</p>` : '';
    if (g.none) return `<p class="sub">등기부에서 “${esc(company)}”와 맞는 법인을 찾지 못했습니다. 상호(브랜드)와 등기 법인명이 다를 수 있습니다. <a class="link" href="${esc(r.search)}" target="_blank" rel="noopener noreferrer">Companies House에서 직접 찾기 ↗</a></p>${unpin}${alts}`;
    const v = person ? chVerdict(r.match, title) : null, age = g.since ? Math.floor((Date.now() - Date.parse(g.since)) / 31557600000) : null;
    const weak = r.score < 100 && !pinned;
    // 한 줄 판정: 거래 상대로 문제될 것부터
    const bad = [g.status && g.status !== 'active' ? (CH_STATUS[g.status] || g.status) : '', g.insolvency ? '도산 이력' : '', g.liquidated ? '청산 이력' : ''].filter(Boolean);
    const warn = [g.accountsOverdue ? '결산 제출 지연' : '', g.confirmationOverdue ? '연례 확인서 지연' : '', g.accountsType === 'dormant' ? '휴면 법인(최근 결산)' : '', g.addressIssue ? (g.addressIssue === 'dispute' ? '등기 주소 분쟁' : '등기 주소로 우편 불가') : '',
      age != null && age < 2 ? '설립 2년 미만' : '', weak ? '법인명 일부만 일치' : ''].filter(Boolean);
    const verdict = bad.length ? `<span class="pill bad">주의</span> ${esc(bad.concat(warn).join(' · '))}`
      : warn.length ? `<span class="pill warn">확인 필요</span> ${esc(warn.join(' · '))}`
      : `<span class="pill ok">정상</span> 영업 중${age != null ? ` · 업력 ${age}년` : ''} · 결산 정상 제출`;
    const sic = (g.sic || []).map((c) => SIC_KO[c] || c);
    const facts = [['법인', `${esc(g.name)} <span class="mono muted">${esc(g.number)}</span>`],
      ['업력', g.since ? `${esc(chYear(g.since))} 설립${age != null ? ` <span class="muted">· ${age}년</span>` : ''}` : '—'],
      ['업종', esc(sic.slice(0, 2).join(', ') || '—')],
      ['규모', g.accountsType ? (CH_ACC[g.accountsType] ? `${CH_ACC[g.accountsType][0]}${CH_ACC[g.accountsType][1] ? ` <span class="muted">· ${CH_ACC[g.accountsType][1]}</span>` : ''}` : esc(g.accountsType)) : '—'],
      ['최근 결산', esc(g.lastAccounts || '—')]]
      .concat(v ? [['담당자', `<span class="pill ${v[0]}">${esc(v[1])}</span>`]] : []);
    const corp = (g.psc || []).filter((x) => x.kind === 'corporate').map((x) => `<li><b>${esc(x.name)}</b><span class="sub">법인 실질지배자${x.since ? ' · ' + esc(chYear(x.since)) + '부터' : ''}</span></li>`).join('');
    const more = `<details class="more-d"><summary>자세히 · 등기 주소${(g.prevNames || []).length ? ' · 이전 상호' : ''}${g.charges ? ' · 담보' : ''}</summary>
      <p class="sub"><b>등기 주소</b> ${esc(g.address || '—')}</p>
      ${g.charges ? '<p class="sub"><b>담보 설정</b> 있음 (은행 대출 등 · 영국 법인에 흔함, 그 자체로 위험 신호는 아님)</p>' : ''}
      ${(g.prevNames || []).length ? `<p class="sub"><b>이전 상호</b> ${g.prevNames.map((x) => esc(x.name) + (x.until ? ` <span class="muted">(${esc(chYear(x.until))}까지)</span>` : '')).join(' · ')}</p>` : ''}
      ${(g.sic || []).length ? `<p class="sub"><b>SIC</b> ${(g.sic || []).map((c) => esc(c) + (SIC_KO[c] ? ' ' + SIC_KO[c] : '')).join(' · ')}</p>` : ''}
      ${corp ? `<ul class="ch-l">${corp}</ul>` : ''}</details>`;
    const ppl = `<div class="hm-l">회사 사람 <span class="muted">· 등기 임원 ${fmt(g.officerCount || 0)}명${(g.psc || []).some((x) => x.kind !== 'corporate') ? ' · 실질지배자 포함' : ''} · LinkedIn·Apollo로 연락처 찾기</span></div>${chPeopleHtml(company, g, r.match)}${g.officerCount > (g.officers || []).length ? `<p class="sub muted">임원은 앞 ${(g.officers || []).length}명만 표시</p>` : ''}`;
    return `<p class="ch-v">${verdict}</p><div class="hm-kpis hm-reg">${facts.map(([k, val]) => `<div><span>${k}</span><b>${val}</b></div>`).join('')}</div>${ppl}${more}
      <p class="sub"><a class="link" href="${esc(g.link)}" target="_blank" rel="noopener noreferrer">등기부 원문 ↗</a> · 영국 정부 등기부(실시간 공개 자료), 이 화면은 6시간마다 새로 확인${r.query && r.query !== company ? ` · 검색어 “${esc(r.query)}”` : ''}</p>${unpin}${alts}`;
  }
  /* ---------- 회사 사람(등기 임원·개인 실질지배자) → LinkedIn·Apollo 로 찾기 → 바이어 탭에 추가 ----------
     Apollo 사람 찾기는 0크레딧, 정보 열기는 찾았을 때만 1크레딧(확인 창을 거침, 팀 전체 하루 한도는 서버가 지킴). */
  S.ap = {};
  const personName = (n) => {
    const s = String(n || '').replace(/^(mr|mrs|ms|miss|dr|sir|dame|lord|lady)\.?\s+/i, '').trim();
    if (!s.includes(',')) return s;
    const i = s.indexOf(','), last = s.slice(0, i).trim(), first = s.slice(i + 1).trim();
    return (first + ' ' + last.toLowerCase().replace(/(^|[\s'-])\S/g, (m) => m.toUpperCase())).trim();
  };
  const nameToks = (n) => String(n || '').toLowerCase().replace(/[^a-z\s]/g, ' ').split(/\s+/).filter((w) => w.length > 1);
  const sameName = (a, b) => { const x = nameToks(a), y = nameToks(b); if (!x.length || !y.length) return false; const [s, l] = x.length <= y.length ? [x, y] : [y, x]; return s.every((w) => l.includes(w)); };
  const coShort = (c) => String(c || '').replace(/\b(limited|ltd|plc|llp|uk)\b\.?/ig, '').replace(/\s+/g, ' ').trim();
  const sheetHas = (company, nm) => (S.data.rows || []).find((r) => P.companyKey(r.company) === P.companyKey(company) && sameName(r.name, nm));
  const apTargetSheet = () => (S.page === 'discover' ? hmState().sheet : S.apSheet) || '';
  function chPeopleHtml(company, g, match) {
    const people = (g.officers || []).map((o) => ({nm: personName(o.name), role: CH_ROLE[o.role] || o.role, since: o.since, me: !!(match && match.kind === 'officer' && match.name === o.name)}));
    (g.psc || []).filter((x) => x.kind !== 'corporate').forEach((x) => {
      const nm = personName(x.name), same = people.find((p) => sameName(p.nm, nm));
      if (same) same.role += ' · 실질지배자'; else people.push({nm, role: '실질지배자', since: x.since, me: !!(match && match.kind === 'psc' && match.name === x.name)});
    });
    if (!people.length) return '<p class="sub">등기된 현직 임원이 없습니다.</p>';
    return `<ul class="ch-l ch-ppl">${people.map((p) => apRow(company, p)).join('')}</ul>`;
  }
  function apRow(company, p) {
    const k = company + '|' + p.nm, st = S.ap[k] || {}, has = sheetHas(company, p.nm), data = `data-k="${esc(k)}" data-co="${esc(company)}" data-nm="${esc(p.nm)}" data-role="${esc(p.role)}"`;
    return `<li class="ch-p"><div class="ch-pr"><b>${esc(p.nm)}</b><span class="sub">${esc(p.role)}${p.since ? ' · ' + esc(chYear(p.since)) + '부터' : ''}</span>${p.me ? '<span class="pill ok">담당자</span>' : ''}${has ? `<span class="pill ok">시트에 있음${has.emailOk ? ' · 이메일' : ''}</span>` : ''}
      <span class="ch-pb"><a class="btn btn-sm" href="https://www.linkedin.com/search/results/people/?keywords=${encodeURIComponent(p.nm + ' ' + coShort(company))}" target="_blank" rel="noopener noreferrer">LinkedIn ↗</a>
      <button class="btn btn-sm${st.open ? ' btn-primary' : ''}" type="button" data-act="ap-open" ${data}>Apollo 찾기</button></span></div>
      ${st.open ? `<div class="ch-ap">${apPanel(k, company, p, data)}</div>` : ''}</li>`;
  }
  function apPanel(k, company, p, data) {
    const api = chApi(), st = S.ap[k], web = `<a class="link" href="https://app.apollo.io/#/people?qKeywords=${encodeURIComponent(p.nm)}" target="_blank" rel="noopener noreferrer">Apollo 웹에서 찾기 ↗</a>`;
    let top = '';
    if (!api.apollo) top = `<p class="sub">Apps Script를 새 버전으로 올리면 여기서 바로 찾습니다. 지금은 ${web}</p>`;
    else if (!api.apolloKey) top = apKeyForm(data) + `<p class="sub">키 없이 쓰려면 ${web}에서 찾은 뒤 아래 칸에 직접 적어 넣으세요.</p>`;
    else if (!st.res || st.loading) top = '<p class="sub"><span class="spin"></span> Apollo에서 찾는 중… (크레딧 0)</p>';
    else if (st.err) top = `<p class="sub"><b>찾지 못했습니다</b> ${esc(st.err)} <button class="btn btn-sm" type="button" data-act="ap-retry" ${data}>다시 시도</button></p>`;
    else {
      const list = st.res.people || [];
      top = list.length ? `<ul class="ap-c">${list.map((x) => {
        const rv = (st.rev || {})[x.id];
        return `<li><div><b>${esc(rv && rv.name || x.name)}</b> <span class="sub">${esc(rv && rv.title || x.title || '직함 없음')}${x.org ? ' · ' + esc(x.org) : ''}${x.place ? ' · ' + esc(x.place) : ''}</span>
          ${x.sameCo ? '<span class="pill ok">같은 회사</span>' : '<span class="pill">다른 회사</span>'}${x.hasEmail ? ' <span class="pill new">이메일 있음</span>' : ''}</div>
          ${rv ? `<div class="sub">${rv.email ? `<b>${esc(rv.email)}</b> <span class="pill ${/verified/i.test(rv.emailStatus) && !/un/i.test(rv.emailStatus) ? 'ok' : 'warn'}">${esc(rv.emailStatus || '상태 모름')}</span>` : '이메일 없음'}${rv.linkedin ? ` · <a class="link" href="${esc(rv.linkedin)}" target="_blank" rel="noopener noreferrer">LinkedIn ↗</a>` : ''}
            <button class="btn btn-sm" type="button" data-act="ap-use" data-id="${esc(x.id)}" ${data}>아래 칸에 넣기</button></div>`
          : `<button class="btn btn-sm" type="button" data-act="ap-rev" data-id="${esc(x.id)}" data-who="${esc(x.name)}" ${data}>정보 열기 · 1크레딧</button>`}</li>`; }).join('')}</ul>`
        : `<p class="sub">Apollo에 “${esc(p.nm)}” (영국)로 나오는 사람이 없습니다. ${web}</p>`;
      top += `<p class="sub muted">찾기는 크레딧 0 · 정보 열기는 찾았을 때만 1크레딧${st.used != null ? ` · 오늘 팀 사용 ${st.used}/${api.apolloCap || 20}` : ''}</p>`;
    }
    const f = st.form || {}, sheet = apTargetSheet();
    return `${top}<div class="ap-form" data-k="${esc(k)}">
      <label class="hm-f"><span class="hm-l">직함</span><input class="hm-in ap-title" value="${esc(f.title || '')}" placeholder="${esc(p.role)}"></label>
      <label class="hm-f"><span class="hm-l">이메일</span><input class="hm-in ap-email" type="email" value="${esc(f.email || '')}" placeholder="name@company.co.uk"></label>
      <label class="hm-f"><span class="hm-l">LinkedIn 주소</span><input class="hm-in ap-li" value="${esc(f.linkedin || '')}" placeholder="https://www.linkedin.com/in/…"></label>
      <button class="btn btn-primary btn-sm" type="button" data-act="ap-add" ${data}${sheet ? '' : ' disabled'}>${sheet ? `“${esc(P.shortLabel(sheet))}” 탭에 추가` : '바이어 탭을 먼저 고르세요'}</button></div>`;
  }
  const apKeyForm = (data) => `<div class="ch-key"><p class="sub"><b>Apollo API 키</b>를 한 번 넣으면 팀 화면에서 바로 찾습니다. 찾기는 크레딧을 쓰지 않고, 정보 열기만 1크레딧입니다. 키는 서버에만 저장됩니다.</p>
    <details class="more-d"><summary>키 받는 법</summary><ol class="ch-steps"><li>Apollo 로그인 → <b>Settings → Integrations → API</b> (<a class="link" href="https://docs.apollo.io/docs/create-api-key" target="_blank" rel="noopener noreferrer">안내 ↗</a>)</li>
      <li><b>Create new key</b> → 이름(예: LactoKorea Buyer Desk) → 허용 기능에서 <b>People Search</b>와 <b>People Enrichment</b>를 켜기 (또는 master 키)</li><li>나온 키를 아래 칸에 붙여 넣고 저장</li></ol></details>
    <div class="ch-keyrow"><input type="password" class="hm-in ch-keyin" autocomplete="off" spellcheck="false" placeholder="Apollo API 키" aria-label="Apollo API 키"><button class="btn btn-primary btn-sm" type="button" data-act="ap-key" ${data}>저장</button></div></div>`;
  function apKeep(k) {
    const box = [...document.querySelectorAll('.ap-form')].find((x) => x.dataset.k === k);
    if (box && S.ap[k]) S.ap[k].form = {title: box.querySelector('.ap-title').value.trim(), email: box.querySelector('.ap-email').value.trim(), linkedin: box.querySelector('.ap-li').value.trim(), status: (S.ap[k].form || {}).status || ''};
  }
  async function apFind(el) {
    const k = el.dataset.k, st = S.ap[k];
    if (!chApi().apolloKey || (st.res && !st.err) || st.loading) return;
    st.loading = true; st.err = ''; chRepaint();
    try { st.res = await apiGet({action: 'apolloFind', person: el.dataset.nm, company: el.dataset.co, country: 'United Kingdom'}); }
    catch (e) { st.err = e.message || String(e); st.res = {}; }
    st.loading = false; apKeep(k); chRepaint();
  }
  async function apReveal(el) {
    const k = el.dataset.k, st = S.ap[k];
    if (el.disabled || st.asking) return;
    if (apFull()) return toast(`오늘 팀 한도 ${apToday().cap}번을 다 썼습니다. 내일 다시 열 수 있습니다`, true);
    st.asking = true; const yes = await askBox('크레딧 1개를 써서 이메일을 열까요?', [el.dataset.who, '정보를 찾았을 때만 1크레딧이 듭니다.', apNote()], '열기 · 1크레딧'); st.asking = false;
    if (!yes) return;
    el.disabled = true; el.textContent = '여는 중…';
    try {
      const r = await apiPost({action: 'apolloReveal', id: el.dataset.id}, 'Apollo에서 크레딧이 쓰였는지 확인해 주세요.');
      st.used = r.used; apSeen(r);
      if (!r.found) { toast('Apollo에서 이 사람 정보를 찾지 못했습니다 (크레딧 0)', true); el.disabled = false; el.textContent = '정보 열기 · 1크레딧'; return; }
      st.rev = st.rev || {}; st.rev[el.dataset.id] = r.person;
      apKeep(k); const f = st.form || {};
      st.form = {title: f.title || r.person.title || '', email: f.email || r.person.email || '', linkedin: f.linkedin || r.person.linkedin || '', status: r.person.emailStatus || ''};
      toast(r.cached ? '6시간 안에 연 정보라 크레딧을 쓰지 않았습니다' : `정보를 열었습니다 · 크레딧 ${r.credits} 사용`);
      chRepaint();
    } catch (e) { toast(e.message || String(e), true); el.disabled = false; el.textContent = '정보 열기 · 1크레딧'; }
  }
  async function apAdd(el) {
    const k = el.dataset.k, st = S.ap[k] || {}; apKeep(k);
    const f = st.form || {}, sheet = apTargetSheet(), co = el.dataset.co;
    if (!sheet) return toast('추가할 바이어 탭을 먼저 고르세요', true);
    el.disabled = true;
    try {
      const r = await apiPost({action: 'addPerson', sheet, company: co, name: el.dataset.nm, title: f.title || el.dataset.role, email: f.email, linkedin: f.linkedin, emailStatus: f.status || '', country: 'United Kingdom',
        note: `UK 수입사 · Companies House 등기 ${el.dataset.role}${f.email ? ' · 연락처 Apollo' : ''}`}, '시트에 들어갔는지 시트에서 확인해 주세요.');
      toast(`${r.sheet} 탭 ${r.row}행에 ${r.filled ? '채웠습니다' : '추가했습니다'}`);
      await reload(true);
    } catch (e) { toast(e.message || String(e), true); }
    el.disabled = false; chRepaint();
  }
  async function apSaveKey(el) {
    const box = el.closest('.ch-key'), inp = box && box.querySelector('.ch-keyin'), key = inp ? inp.value.trim() : '';
    if (!key) return toast('키를 붙여 넣어 주세요', true);
    el.disabled = true; el.textContent = '확인 중…';
    try {
      await apiPost({action: 'setApolloKey', key}, '잠시 뒤 다시 열어 확인해 주세요.');
      if (inp) inp.value = '';
      S.data.api.apolloKey = true; toast('Apollo 키를 확인하고 저장했습니다 (크레딧 0)');
      if (el.dataset.k === 'ad') renderDiscover(); else apFind(el);
    } catch (e) { toast(e.message || String(e), true); el.disabled = false; el.textContent = '저장'; }
  }
  // 키 넣기: 대시보드에서 붙여 넣으면 서버가 시험 조회로 확인한 뒤 스크립트 속성에 저장합니다(화면·시트에는 남지 않음).
  const chKeyForm = (company, person) => `<div class="ch-key">
    <p class="sub"><b>Companies House API 키(무료)</b>를 한 번 넣으면 팀 전체 화면에서 영국 법인 등기 확인이 켜집니다. 키는 서버(Apps Script)에만 저장되고 화면·시트에는 보이지 않습니다.</p>
    <details class="more-d"><summary>키 받는 법 (약 3분)</summary><ol class="ch-steps">
      <li><a class="link" href="${CH_WEB.replace('find-and-update', 'developer')}/" target="_blank" rel="noopener noreferrer">Companies House 개발자 허브 ↗</a>에서 <b>Sign in / Register</b>로 계정을 만들고 이메일 인증을 합니다.</li>
      <li><b>Your applications → Create an application</b>: 이름(예: LactoKorea Buyer Desk)과 설명을 적고 환경은 <b>Live</b>를 고릅니다.</li>
      <li>만든 애플리케이션에서 <b>Create new key</b> → 종류 <b>REST</b> → Restricted IPs·JavaScript domains는 <b>비워 둔 채</b> 만듭니다.</li>
      <li>나온 키(영문·숫자 36자)를 복사해 아래 칸에 붙여 넣고 <b>저장</b>을 누릅니다. 서버가 시험 조회로 확인한 뒤 저장합니다.</li></ol></details>
    <div class="ch-keyrow"><input type="password" class="hm-in ch-keyin" autocomplete="off" spellcheck="false" placeholder="Companies House REST API 키" aria-label="Companies House API 키">
      <button class="btn btn-primary btn-sm" type="button" data-act="ch-key" data-co="${esc(company)}" data-person="${esc(person || '')}">저장</button></div></div>`;
  async function chSaveKey(el) {
    const box = el.closest('.ch-key'), inp = box && box.querySelector('.ch-keyin'), key = inp ? inp.value.trim() : '';
    if (!key) return toast('키를 붙여 넣어 주세요', true);
    el.disabled = true; el.textContent = '확인 중…';
    try {
      await apiPost({action: 'setChKey', key}, '잠시 뒤 영국 바이어 화면을 다시 열어 확인해 주세요.');
      if (inp) inp.value = '';
      S.data.api.chKey = true; S.ukReg = {};
      toast('키를 확인하고 저장했습니다');
      ukRegLoad(el.dataset.co, el.dataset.person);
    } catch (e) { toast(e.message || String(e), true); el.disabled = false; el.textContent = '저장'; }
  }
  const ukRegBlock = (company) => `<div class="hm-detail ch-blk"><div class="hm-l">영국 법인 등기 <span class="muted">· Companies House</span></div>${ukRegBody(company, '', '')}</div>`;
  const chCardInner = (r) => (S.apSheet = r.sheet, `${ukRegBody(r.company, r.name.replace(/\(.*?\)/g, '').trim(), r.title)}`);

  /* ---------- SIAL Paris 2026 바이어 (전시회 미팅 카탈로그 → 락토코리아 적합도 평가) ----------
     시트 탭 'SIAL Paris 2026 Top Buyer'(Top Buyer·VIP 리스트)와 'SIAL Paris 2026 Buyer'(카탈로그에서 새로 발굴)를 읽습니다.
     행이 많아 첫 응답에는 머리글·행 수만 오고, 이 페이지를 열 때 action=sial 로 탭 전체를 받습니다. 읽기 전용입니다. */
  const SIAL_PRIO = 'SIAL Paris 2026 우선순위';
  const SIAL_TABS = [{k: 'prio', ko: '우선순위 (재점검)', name: SIAL_PRIO, test: (n) => /우선순위/.test(n) && !/받는 중/.test(n)}, {k: 'top', ko: 'Top Buyer', name: 'SIAL Paris 2026 Top Buyer', test: (n) => /top\s*buyer/i.test(n) && !/받는 중/.test(n)},
    {k: 'buyer', ko: 'Buyer', name: 'SIAL Paris 2026 Buyer', test: (n) => /buyer\s*$/i.test(n) && !/top/i.test(n)}];
  S.sial = {};
  S.sf = {tab: '', q: '', grade: '', region: '', status: '', n: 100, sel: new Set(), sheet: '', busy: false, imp: null};
  const SIAL_RANK = {S: 0, A: 1, B: 2, C: 3, '참고': 4, '국내': 5, '제외': 6};
  const sialSheet = (k) => (S.data.sialSheets || []).find((x) => SIAL_TABS.find((t) => t.k === k).test(x.name));
  const sKey = (v) => String(v == null ? '' : v).replace(/\s+/g, '').toLowerCase();
  const sCut = (v, n) => (v && v.length > n ? v.slice(0, n) + '…' : v || '');
  function sialRows(values) {
    const head = (values[0] || []).map(sKey);
    const at = (...ns) => { for (const n of ns) { const i = head.indexOf(sKey(n)); if (i >= 0) return i; } for (const n of ns) { const k = sKey(n), i = head.findIndex((h) => h.startsWith(k)); if (i >= 0) return i; } return -1; };
    const c = {no: at('No', '순위'), grade: at('우선순위', '등급'), score: at('총점', '점수'), type: at('참가자 유형'), company: at('회사명', '회사'), name: at('담당자', '바이어 명'), title: at('직함', '직책'), role: at('구매 역할'),
      country: at('국가'), city: at('도시'), region: at('권역'), sector: at('업종 대분류', 'B2B 구분', '업종'), sub: at('업종 세부'), items: at('관심 품목'), theme: at('테마 관심사'), intro: at('회사 소개'),
      why: at('적합 근거', '판정 근거'), pitch: at('제안 포인트'), signal: at('플랫폼 신호'), status: at('미팅 요청 상태', '미팅'), memo: at('메모'), url: at('Vimeet 프로필 URL', 'Vimeet', '프로필 URL'),
      s1: at('품목점수'), s2: at('업종점수'), s3: at('테마점수'), s4: at('권역점수'), s5: at('키워드점수'),
      p1: at('HORECA'), p2: at('K-FOOD'), p3: at('가루·믹스'), p4: at('반가공(가점)'), p5: at('할랄 매칭(가점)'), p6: at('권역(가점)'), p7: at('플랫폼(가점)')};
    const g = (r, k) => (c[k] < 0 ? '' : String(r[c[k]] == null ? '' : r[c[k]]).trim());
    return values.slice(1).map((r, i) => ({row: i + 2, no: g(r, 'no'), grade: g(r, 'grade').toUpperCase(), score: Number(g(r, 'score')) || 0, type: g(r, 'type'), company: g(r, 'company'), name: g(r, 'name'),
      title: g(r, 'title'), role: g(r, 'role'), country: g(r, 'country'), city: g(r, 'city'), region: g(r, 'region'), sector: g(r, 'sector'), sub: g(r, 'sub'), items: g(r, 'items'), theme: g(r, 'theme'),
      intro: g(r, 'intro'), why: g(r, 'why'), pitch: g(r, 'pitch'), signal: g(r, 'signal').replace(/^-$/, ''), status: g(r, 'status'), memo: g(r, 'memo'), url: /^https?:\/\//.test(g(r, 'url')) ? g(r, 'url') : '',
      parts: [['품목', g(r, 's1')], ['업종', g(r, 's2')], ['테마', g(r, 's3')], ['권역', g(r, 's4')], ['키워드', g(r, 's5')],
        ['HORECA', g(r, 'p1')], ['K-FOOD', g(r, 'p2')], ['가루·믹스', g(r, 'p3')], ['반가공', g(r, 'p4')], ['할랄', g(r, 'p5')], ['권역', g(r, 'p6')], ['플랫폼', g(r, 'p7')]].filter(([, v]) => v !== '' && v !== '-')}))
      .filter((x) => x.company || x.name);
  }
  async function sialLoad(sh) {
    const st = S.sial[sh.name];
    if (st && (st.loading || st.rows)) return;
    S.sial[sh.name] = {loading: true};
    try { const r = await apiGet({action: 'sial', name: sh.name}); S.sial[sh.name] = {rows: sialRows(r.values || []), at: r.fetchedAt || ''}; }
    catch (e) { S.sial[sh.name] = {err: e.message || String(e)}; }
    if (S.page === 'sial') renderSial();
  }
  function renderSial() {
    setPage('sial');
    const d = S.data, f = S.sf;
    if (!f.tab) f.tab = sialSheet('prio') || !sialSheet('top') ? 'prio' : 'top';
    const sh = sialSheet(f.tab), st = sh ? S.sial[sh.name] : null, T = SIAL_TABS.find((t) => t.k === f.tab);
    const tabs = SIAL_TABS.map((t) => { const x = sialSheet(t.k); return `<button class="btn btn-sm${f.tab === t.k ? ' btn-primary' : ''}" type="button" data-act="sial-tab" data-k="${t.k}">${t.ko}${x ? ` · ${fmt(x.rows)}명` : ''}</button>`; }).join('');
    let body = '';
    if (!(d.api && d.api.sial)) body = '<div class="empty"><b>Apps Script를 새 버전으로 올리면 켜집니다</b></div>';
    else if (!sh) body = `<div class="empty"><b>시트에 “${esc(T.name)}” 탭이 아직 없습니다</b><span>${f.tab === 'prio' ? '위 ‘엑셀 넣기’에서 바이어 우선순위 엑셀(.xlsx)을 고르면 이 탭이 만들어집니다.' : f.tab === 'top' ? '엑셀을 시트로 가져온 뒤 탭 이름을 이렇게 바꾸면 여기에 나타납니다.' : 'SIAL 카탈로그에서 지침에 따라 발굴한 바이어가 이 탭에 쌓이면 여기에 나타납니다.'}</span></div>`;
    else if (!st || st.loading) { body = '<div class="empty"><span><span class="spin"></span> 시트에서 불러오는 중…</span></div>'; sialLoad(sh); }
    else if (st.err) body = `<div class="empty"><b>불러오지 못했습니다</b><span>${esc(st.err)}</span><button class="btn btn-sm" type="button" data-act="sial-retry">다시 시도</button></div>`;
    else {
      const all = st.rows, cnt = (fn) => all.filter(fn).length, uniq = (k) => [...new Set(all.map((r) => r[k]).filter(Boolean))].sort();
      const prio = all.some((r) => r.grade === 'S' || r.grade === '제외');
      const kpi = prio ? [['전체', all.length], ['S', cnt((r) => r.grade === 'S')], ['A', cnt((r) => r.grade === 'A')], ['B', cnt((r) => r.grade === 'B')], ['C', cnt((r) => r.grade === 'C')], ['제외', cnt((r) => r.grade === '제외')], ['바이어 시트에 있음', cnt((r) => sialInSheet(r.company, r.name))]]
        : [['전체', all.length], ['A등급', cnt((r) => r.grade === 'A')], ['B등급', cnt((r) => r.grade === 'B')], ['C등급', cnt((r) => r.grade === 'C')],
        ['미팅 요청함', cnt((r) => r.status && !/미요청/.test(r.status))], ['나라', uniq('country').length]];
      const sel = (id, label, vals, cur) => `<label class="hm-f"><span class="hm-l">${label}</span><select id="${id}"><option value="">전체</option>${vals.map((v) => `<option${v === cur ? ' selected' : ''}>${esc(v)}</option>`).join('')}</select></label>`;
      body = `<div class="hm-kpis sial-kpi">${kpi.map(([k, v]) => `<div><span>${k}</span><b>${fmt(v)}</b></div>`).join('')}</div>
        <div class="hm-form sial-f"><label class="hm-f"><span class="hm-l">검색 <span class="muted">· 회사·담당자·나라·품목·업종</span></span><input id="sial-q" class="hm-in" type="search" value="${esc(f.q)}" placeholder="예: Korean, United Kingdom, frozen"></label>
          ${sel('sial-g', prio ? '우선순위' : '등급', uniq('grade').sort((a, b) => (SIAL_RANK[a] ?? 9) - (SIAL_RANK[b] ?? 9)), f.grade)}${sel('sial-r', '권역', uniq('region'), f.region)}${sel('sial-s', '미팅 요청 상태', uniq('status'), f.status)}</div>
        <div id="sial-res">${sialResult(sh, st)}</div>`;
    }
    const imp = f.imp || {}, canImp = !!(d.api && d.api.sialImport);
    const impBox = `<div class="ph-bm tw-boft sial-imp"><div class="hm-l">엑셀 넣기 <span class="muted">· 바이어 우선순위 엑셀(.xlsx)의 ‘우선순위 리스트’ 시트를 시트의 ‘${SIAL_PRIO}’ 탭으로 통째로 넣습니다 (다시 넣으면 새 내용으로 바뀜)</span></div>
      <div class="ph-paste"><label class="btn btn-sm btn-primary${canImp && !imp.busy ? '' : ' disabled'}"><input type="file" id="sial-file" accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" hidden${canImp && !imp.busy ? '' : ' disabled'}>${imp.busy ? '<span class="spin"></span> 넣는 중' : '엑셀 고르기'}</label><span class="sub" id="sial-imp-st">${esc(imp.msg || (canImp ? '파일은 이 화면에서 읽고, 표의 값만 시트로 보냅니다' : 'Apps Script를 새 버전(17)으로 올리면 켜집니다'))}</span></div></div>`;
    $('#main').innerHTML = `<section class="page-head"><div><h1>SIAL Paris 2026 바이어</h1><p class="lede">SIAL Paris 미팅 요청 카탈로그(Vimeet)의 바이어를 락토코리아 적합도로 평가한 목록입니다. <b>우선순위 (재점검)</b>은 Grocery·B2B·HORECA·K-FOOD 기준으로 다시 매긴 Top Buyer·VIP 전체(S·A·B·C·제외)입니다. 고른 바이어는 <b>바이어 탭에 넣어</b> 콜드메일 파이프라인으로 이어 갑니다.</p></div></section>
      ${impBox}
      <div class="hero-act sial-tabs">${tabs}${sh && d.spreadsheet.url ? `<a class="btn btn-sm" href="${esc(d.spreadsheet.url)}#gid=${sh.gid}" target="_blank" rel="noopener noreferrer">시트 탭 열기 ↗</a>` : ''}</div>${body}`;
    const paint = () => { const el = $('#sial-res'); if (el) el.innerHTML = sialResult(sh, S.sial[sh.name]); };
    const on = (id, ev, k) => { const el = $('#' + id); if (el) el.addEventListener(ev, () => { f[k] = el.value; f.n = 100; paint(); }); };
    on('sial-q', 'input', 'q'); on('sial-g', 'change', 'grade'); on('sial-r', 'change', 'region'); on('sial-s', 'change', 'status');
    const fi = $('#sial-file'); if (fi) fi.addEventListener('change', (e) => { const x = e.target.files && e.target.files[0]; e.target.value = ''; sialImportFile(x); });
  }
  // SIAL 표의 고르기 칸·바이어 탭 고르기 (표는 다시 그려지므로 문서에 한 번만 겁니다)
  document.addEventListener('change', (e) => {
    if (e.target.matches && e.target.matches('[data-pg-per]')) {
      const k = e.target.closest('.pager').dataset.pg, st = (S.pg || {})[k], first = st ? st.p * perNow() : 0;
      store.set('lkp-per', e.target.value);
      if (st) st.p = Math.floor(first / perNow());
      renderDiscover(); return;
    }
    const el = e.target, f = S.sf;
    if (el.id === 'sial-sheet') { f.sheet = el.value; return; }
    if (!el.matches || !el.matches('[data-sial-pick]')) return;
    const k = Number(el.value); el.checked ? f.sel.add(k) : f.sel.delete(k);
    const c = $('#sial-n'); if (c) c.textContent = fmt(f.sel.size);
    const b = $('#sial-add'); if (b) b.disabled = !f.sel.size || f.busy;
  });
  // 바이어 시트(파이프라인)에 이미 있는 회사인지
  // 바이어 시트(파이프라인)에 이미 있는 사람인지: 같은 회사 + 같은 이름 (같은 회사의 다른 담당자는 따로 넣을 수 있음). 담당자가 없으면 회사만 봅니다
  const sialInSheet = (company, person) => { const k = P.companyKey(company); return !!k && (S.data.rows || []).some((r) => P.companyKey(r.company) === k && (!person || !r.name || sameName(r.name, person))); };
  // 제안 포인트 → 바이어 탭 '추천 제안 제품' (pipeline.js productKeys 가 읽는 말)
  function sialRecommend(pitch) {
    const t = String(pitch || ''), out = [];
    if (/tempura|튀김/i.test(t)) out.push('튀김가루');
    if (/chicken|치킨/i.test(t)) out.push('치킨튀김가루');
    if (/pancake|부침/i.test(t)) out.push('부침가루');
    if (/kimchi/i.test(t)) out.push('김치전믹스');
    return out.join(' · ');
  }
  async function sialImportFile(file) {
    const f = S.sf;
    if (!file) return;
    if (!(S.data.api && S.data.api.sialImport)) return toast('Apps Script를 새 버전(17)으로 올리면 엑셀 넣기가 켜집니다', true);
    if (!/\.xlsx$/i.test(file.name)) return toast('엑셀 파일(.xlsx)을 골라 주세요 (.xls 는 엑셀에서 .xlsx 로 다시 저장)', true);
    const st = (msg) => { f.imp.msg = msg; const el = $('#sial-imp-st'); if (el) el.textContent = msg; };
    f.imp = {busy: true, msg: '엑셀 읽는 중…'}; renderSial();
    try {
      const sheets = await xlsxSheets(file);
      const hasHead = (x) => (x.rows[0] || []).some((h) => /^회사명/.test(String(h).trim())) && (x.rows[0] || []).some((h) => /^(우선순위|등급)$/.test(String(h).trim()));
      const ws = sheets.find((x) => /우선순위\s*리스트/.test(x.name) && hasHead(x)) || sheets.find(hasHead);
      if (!ws) throw new Error('회사명·우선순위(또는 등급) 머리글이 있는 시트를 찾지 못했습니다. 바이어 우선순위 엑셀인지 확인해 주세요.');
      let head = ws.rows[0].map((h) => String(h || '').trim());
      while (head.length && !head[head.length - 1]) head.pop();
      const ci = head.findIndex((h) => /^회사명/.test(h));
      const rows = ws.rows.slice(1).map((r) => head.map((_, i) => String(r[i] == null ? '' : r[i]).trim())).filter((r) => r[ci]);
      if (!rows.length) throw new Error('‘' + ws.name + '’ 시트에 바이어 행이 없습니다.');
      const PART = 250, n = Math.ceil(rows.length / PART);
      let r = null;
      for (let i = 0; i < n; i++) {
        st(`시트에 넣는 중… ${fmt(Math.min((i + 1) * PART, rows.length))} / ${fmt(rows.length)}명`);
        r = await apiPost({action: 'sialImport', name: SIAL_PRIO, head, rows: rows.slice(i * PART, (i + 1) * PART), part: i, last: i === n - 1}, `시트에 ‘${SIAL_PRIO}’ 탭이 생겼는지 확인해 주세요.`);
      }
      f.imp = {busy: false, msg: `넣었습니다 · ‘${ws.name}’ 시트 ${fmt(r.rows)}명 → ‘${SIAL_PRIO}’ 탭`};
      delete S.sial[SIAL_PRIO]; f.tab = 'prio'; f.sel = new Set();
      toast(`SIAL 우선순위 ${fmt(r.rows)}명을 시트에 넣었습니다`);
      await reload(true, true);
      return;
    } catch (e) {
      f.imp = {busy: false, msg: '넣지 못했습니다: ' + (e.message || String(e))};
      toast(e.message || String(e), true);
    }
    if (S.page === 'sial') renderSial();
  }
  async function sialAddBuyers() {
    const f = S.sf, sh = sialSheet(f.tab), st = sh && S.sial[sh.name];
    if (!st || !st.rows || !f.sel.size) return;
    if (!(S.data.api && S.data.api.sialAdd)) return toast('Apps Script를 새 버전(17)으로 올리면 바이어 탭에 넣기가 켜집니다', true);
    const sheet = f.sheet || ((S.data.sheets || [])[0] || {}).name;
    if (!sheet) return toast('바이어 탭이 없습니다', true);
    const pick = st.rows.filter((r) => f.sel.has(r.row));
    const items = pick.map((r) => ({name: r.company, person: r.name, title: r.title, country: r.country, recommend: sialRecommend(r.pitch),
      note: [`우선순위 ${r.grade}${r.score ? ' (' + r.score + '점)' : ''}`, r.pitch && '제안: ' + r.pitch, r.why && '근거: ' + sCut(r.why, 220), r.signal && '플랫폼: ' + r.signal, [r.type, r.sector, r.sub].filter(Boolean).join(' · '), [r.city, r.region].filter(Boolean).join(' · '), r.url].filter(Boolean).join(' · ')}));
    f.busy = true; renderSial();
    try {
      let added = 0, dup = [];
      for (let i = 0; i < items.length; i += 100) {
        const res = await apiPost({action: 'addCompanies', source: 'sial', target: 'buyers', sheet, items: items.slice(i, i + 100)}, '바이어 탭에 들어갔는지 시트에서 확인해 주세요.');
        added += res.added || 0; dup = dup.concat((res.results || []).filter((x) => !x.ok).map((x) => x.name + ' (' + (x.message || '') + ')'));
      }
      f.sel = new Set();
      toast(`${sheet} 탭에 ${fmt(added)}명을 넣었습니다${dup.length ? ` · 이미 있어 건너뜀 ${fmt(dup.length)}곳` : ''}`, false);
      f.busy = false;
      await reload(true, true);
      return;
    } catch (e) { toast(e.message || String(e), true); }
    f.busy = false;
    if (S.page === 'sial') renderSial();
  }
  function sialResult(sh, st) {
    const f = S.sf, q = f.q.trim().toLowerCase();
    const list = st.rows.filter((r) => (!f.grade || r.grade === f.grade) && (!f.region || r.region === f.region) && (!f.status || r.status === f.status) &&
      (!q || [r.company, r.name, r.title, r.country, r.city, r.items, r.sector, r.sub, r.theme].join(' ').toLowerCase().includes(q)))
      .sort((a, b) => ((SIAL_RANK[a.grade] ?? 9) - (SIAL_RANK[b.grade] ?? 9)) || b.score - a.score || a.company.localeCompare(b.company));
    const prio = st.rows.some((r) => r.grade === 'S' || r.grade === '제외'), canAdd = !!(S.data.api && S.data.api.sialAdd);
    const gb = (g) => (/^[SABC]$/.test(g) ? gradeBadge(g) : g ? `<span class="pill">${esc(g)}</span>` : gradeBadge(''));
    const rows = list.slice(0, f.n).map((r) => { const inS = prio && sialInSheet(r.company, r.name); return `<tr>${prio ? `<td><input type="checkbox" data-sial-pick value="${r.row}"${f.sel.has(r.row) ? ' checked' : ''}${inS || !canAdd ? ' disabled' : ''} aria-label="고르기"></td>` : ''}<td>${gb(r.grade)}</td><td class="n">${r.score || '—'}</td>
      <td><a class="link" href="${liSearch(r.company)}" target="_blank" rel="noopener noreferrer" data-tip="LinkedIn에서 이 회사를 찾습니다"><b>${esc(r.company)}</b> ↗</a><div class="sub">${esc([r.type, r.sector].filter(Boolean).join(' · '))}</div></td>
      <td>${r.name ? `<span class="sial-p"><a class="link" href="${liPerson(r.name, r.company)}" target="_blank" rel="noopener noreferrer" data-tip="LinkedIn에서 이 담당자를 찾습니다 (이름 + 회사명)">${esc(r.name)} ↗</a><a class="ic-btn" href="${ggPerson(r.name, r.company)}" target="_blank" rel="noopener noreferrer" aria-label="${esc(r.name)} 담당자 검색" data-tip="담당자 검색: 구글에서 이름과 회사명을 함께 찾아 이메일·회사 소개 페이지·기사를 확인합니다">${icon('search')}</a></span>` : '—'}<div class="sub">${esc([r.title, r.role].filter(Boolean).join(' · '))}</div></td>
      <td>${esc(r.country || '—')}<div class="sub">${esc([r.city, r.region].filter(Boolean).join(' · '))}</div></td>
      <td class="sub">${esc(sCut(r.items, 90))}</td>
      <td>${inS ? '<span class="pill ok">바이어 시트에 있음</span>' : prio ? (r.pitch ? `<span class="sub">${esc(sCut(r.pitch, 70))}</span>` : '—') : `<span class="pill${r.status && !/미요청/.test(r.status) ? ' ok' : ''}">${esc(r.status || '—')}</span>`}</td>
      <td class="sial-w">${r.why || r.intro || r.memo || r.parts.length || r.url ? `<details class="more-d"><summary>근거</summary><div class="sial-why">${r.url ? `<p><a class="link" href="${esc(r.url)}" target="_blank" rel="noopener noreferrer">SIAL Business Meeting(Vimeet) 프로필 ↗</a> <span class="muted">출전사 로그인 필요</span></p>` : ''}${r.why ? `<p><b>적합 근거</b> ${esc(r.why)}</p>` : ''}${r.pitch ? `<p><b>제안 포인트</b> ${esc(r.pitch)}</p>` : ''}${r.signal ? `<p><b>플랫폼 신호</b> ${esc(r.signal)}</p>` : ''}${r.parts.length ? `<p><b>점수</b> ${r.parts.map(([k, v]) => esc(k + ' ' + v)).join(' · ')}</p>` : ''}${r.sub ? `<p><b>업종 세부</b> ${esc(r.sub)}</p>` : ''}${r.intro ? `<p><b>회사 소개</b> ${esc(r.intro)}</p>` : ''}${r.memo ? `<p><b>메모</b> ${esc(r.memo)}</p>` : ''}</div></details>` : ''}</td></tr>`; }).join('');
    const sheetOpts = (S.data.sheets || []).map((x) => `<option value="${esc(x.name)}"${x.name === f.sheet ? ' selected' : ''}>${esc(x.label)}</option>`).join('');
    const bar = prio ? `<div class="hero-act sial-add"><button class="btn btn-sm" type="button" data-act="sial-pick" data-v="SA"${canAdd ? '' : ' disabled'}>S·A 모두 고르기</button><button class="btn btn-sm" type="button" data-act="sial-pick" data-v="SAB"${canAdd ? '' : ' disabled'}>S·A·B 모두 고르기</button><button class="btn btn-sm" type="button" data-act="sial-pick" data-v=""${canAdd ? '' : ' disabled'}>고르기 비우기</button>
      <label class="sub">넣을 바이어 탭 <select id="sial-sheet">${sheetOpts}</select></label><button class="btn btn-sm btn-primary" type="button" id="sial-add" data-act="sial-add"${f.sel.size && !f.busy && canAdd ? '' : ' disabled'}>${f.busy ? '<span class="spin"></span> 넣는 중' : `고른 <b id="sial-n">${fmt(f.sel.size)}</b>명 바이어 탭에 넣기`}</button>
      <span class="sub">${canAdd ? '회사명·바이어 명·직책·국가·추천 제품과, 회사 소개에 우선순위·제안·근거·Vimeet 주소가 들어갑니다. 이미 바이어 시트에 있는 사람(같은 회사·같은 이름)은 건너뜁니다.' : 'Apps Script를 새 버전(17)으로 올리면 켜집니다'}</span></div>` : '';
    return `<section class="blk"><div class="blk-h"><h2>${esc(sh.name)} <span class="muted">${fmt(list.length)}명${list.length !== st.rows.length ? ' / 전체 ' + fmt(st.rows.length) : ''} · ${prio ? '우선순위·점수 순' : '총점 높은 순'}</span></h2><p>${st.at ? esc(st.at) + ' 시트 기준 · ' : ''}회사명·담당자를 누르면 LinkedIn 검색이 열립니다 · 🔍 아이콘은 담당자 구글 검색 · Vimeet 프로필은 ‘근거’ 안에 있습니다.</p></div>
      ${bar}${list.length ? `<div class="tw"><table class="plain hm-t sial-t"><thead><tr>${prio ? '<th></th>' : ''}<th>${prio ? '우선순위' : '등급'}</th><th style="text-align:right">${prio ? '점수' : '총점'}</th><th>회사</th><th>담당자</th><th>나라</th><th>관심 품목</th><th>${prio ? '제안 포인트' : '미팅 요청'}</th><th class="sial-w">근거</th></tr></thead><tbody>${rows}</tbody></table></div>` : '<div class="empty"><b>조건에 맞는 바이어가 없습니다</b><span>검색어나 거르기 조건을 줄여 보세요.</span></div>'}
      ${list.length > f.n ? `<div class="hero-act" style="padding:10px 18px 14px"><button class="btn btn-sm" type="button" data-act="sial-more">${fmt(Math.min(100, list.length - f.n))}명 더 보기 (${fmt(f.n)} / ${fmt(list.length)})</button></div>` : ''}</section>`;
  }

  function hmDetailHtml(src, t, r) {
    const cur = hmState()[src], det = (cur.det || {})[t.name];
    if (src === 'uy') {
      const unit = t.kg ? t.cif / t.kg : 0;
      return `<div class="hm-detail"><div class="hm-kpis"><div><span>검색 품목 신고 금액</span><b>${usd(t.cif)}</b></div><div><span>순중량</span><b>${t.kg ? tons(t.kg) : '—'}</b></div><div><span>kg당 평균</span><b>${unit ? 'US$' + unit.toFixed(2) : '—'}</b></div><div><span>수입 신고</span><b>${fmt(t.decl)}건</b></div><div><span>수입한 달</span><b>${fmt(t.months)}개월</b></div><div><span>마지막 신고</span><b>${esc(t.last || '—')}</b></div></div>
        <div class="hm-l">품목 × 원산지별 수입 (${esc(r.period)})</div>
        <div class="tw"><table class="plain hm-prod"><thead><tr><th>품목</th><th>원산지</th><th style="text-align:right">금액</th><th style="text-align:right">순중량</th><th style="text-align:right">kg당</th><th style="text-align:right">신고</th><th style="text-align:right">달 수</th><th>기간</th></tr></thead><tbody>
        ${(t.lines || []).map((l) => `<tr${/korea/i.test(l.origin) ? ' class="hl"' : ''}><td>${hsHtml(l.ncm)}</td><td>${esc(l.origin)}</td><td class="n">${usd(Math.round(l.value))}</td><td class="n">${l.kg ? tons(l.kg) : '—'}</td><td class="n">${l.kg ? 'US$' + (l.value / l.kg).toFixed(2) : '—'}</td><td class="n">${fmt(l.decl)}</td><td class="n">${fmt(l.months)}</td><td class="sub">${esc(l.first)} ~ ${esc(l.last)}</td></tr>`).join('')}</tbody></table></div>
        <p class="sub">우루과이 관세청 수입 신고(DUA) 건별 공개 자료를 회사·품목·원산지별로 합친 값입니다. 금액은 신고 가격(Valor en Aduana, US$)입니다.</p></div>`;
    }
    if (src === 'co') {
      const per = t.decl ? t.cif / t.decl : 0, unit = t.kg ? t.cif / t.kg : 0;
      return `<div class="hm-detail"><div class="hm-kpis"><div><span>전체 수입액 <small>운임·보험 포함(CIF)</small></span><b>${usd(t.cif)}</b></div><div><span>순중량</span><b>${t.kg ? tons(t.kg) : '—'}</b></div><div><span>수입 신고</span><b>${fmt(t.decl)}건</b></div><div><span>신고 1건 평균</span><b>${per ? usd(Math.round(per)) : '—'}</b></div><div><span>kg당 평균</span><b>${unit ? 'US$' + unit.toFixed(2) : '—'}</b></div></div>
        <p class="sub">${esc(r.period || '')} 누계, <b>이 회사가 수입한 모든 품목의 합계</b>입니다. 콜롬비아 공개 자료는 회사별 품목·원산지 금액을 나누어 주지 않습니다.</p>
        <div class="hm-l">상위 5개 수입 품목 (금액 순)</div><ol class="hm-subs">${(t.subs || []).map((c) => `<li${t.codes.includes(c) ? ' class="hl"' : ''}>${hsHtml(c)}${t.codes.includes(c) ? ' <span class="pill new">검색 품목</span>' : ''}</li>`).join('')}</ol>${coRegHtml(cur, t)}</div>`;
    }
    if (!det || det.loading) return `<div class="hm-detail"><span class="spin"></span> ${src === 'ca' ? '원산지 나라별 보고서를 하나씩 확인하는 중… (처음엔 최대 1분)' : '영국 세관 자료를 불러오는 중…'}</div>${src === 'uk' ? ukRegBlock(t.name) : ''}`;
    if (det.err) return `<div class="hm-detail"><b>불러오지 못했습니다</b> <span class="sub">${esc(plainErr(det.err))} 닫았다가 다시 열면 한 번 더 불러옵니다.</span></div>${src === 'uk' ? ukRegBlock(t.name) : ''}`;
    const d = det.data;
    if (src === 'uk') {
      const months = []; for (let m = d.period.from; m <= d.period.to; m = (m % 100 === 12 ? m + 89 : m + 1)) months.push(m);
      const prodRow = (p) => `<tr><td class="mono">${codeFmt(p.code)}</td><td class="sub">${hsKo(p.code) ? `<b>${esc(hsKo(p.code))}</b><br>` : ''}${esc(p.desc)}</td><td class="n">${p.months.length}</td><td><span class="hm-strip">${months.map((m) => `<i class="${p.months.includes(m) ? 'on' : ''}" title="${String(m).replace(/(\d{4})(\d{2})/, '$1-$2')}"></i>`).join('')}</span></td></tr>`;
      const mk = d.market.map((m) => `<div class="hm-mkt"><div class="hm-l">영국 전체 ${esc(codeFmt(m.code))} 수입 시장 · ${fmt(m.countries)}개국 · <b>${gbp(m.total.value)}</b> / ${tons(m.total.kg)}</div>
        ${bars(m.top.slice(0, 6).map((x) => ({label: x.country, value: x.value, extra: tons(x.kg)})).concat(m.korea && m.krRank > 6 ? [{label: m.korea.country + ' (' + m.krRank + '위)', value: m.korea.value, extra: tons(m.korea.kg), hl: true}] : []).map((x) => Object.assign(x, {hl: x.hl || /korea/i.test(x.label)})), m.top[0] ? m.top[0].value : 0, gbp)}
        <p class="sub">${m.korea ? `한국산 ${gbp(m.korea.value)} · ${tons(m.korea.kg)} (${m.krRank}위, 점유율 ${(m.korea.value / m.total.value * 100).toFixed(2)}%)` : '한국산 수입 기록 없음'}</p></div>`).join('');
      const want = ((cur.res || {}).codes || []).map((c) => String(c).replace(/\D/g, '')).filter(Boolean);
      const hit = (p) => want.some((c) => String(p.code).startsWith(c) || c.startsWith(String(p.code)));
      const mine = d.products.filter(hit), per = `${String(d.period.from).replace(/(\d{4})(\d{2})/, '$1-$2')} ~ ${String(d.period.to).replace(/(\d{4})(\d{2})/, '$1-$2')}`;
      const table = (list) => `<div class="tw"><table class="plain hm-prod"><thead><tr><th>품목 코드</th><th>세관이 적은 이름(영문)</th><th style="text-align:right">달 수</th><th>${months.length}개월</th></tr></thead><tbody>${list.map(prodRow).join('')}</tbody></table></div>`;
      const kr = d.market.map((m) => `${codeFmt(m.code)} ${m.korea ? '한국산 ' + m.krRank + '위' : '한국산 없음'}`).join(' · ');
      return `<div class="hm-detail"><div class="hm-l">검색 품목 수입 · ${per} <span class="muted">(칸 = 달, 색칠 = 그달 수입)</span></div>
        ${mine.length ? table(mine) : '<p class="sub">이 회사 수입 목록에 검색 품목 줄이 따로 없습니다. 아래 전체 목록을 펼쳐 보세요.</p>'}
        ${ukRegBlock(t.name)}
        <details class="more-d"><summary>전체 수입 품목 ${fmt(d.productCount)}개 보기</summary>${table(d.products)}</details>
        ${mk ? `<details class="more-d"><summary>영국 전체 시장${kr ? ' · ' + esc(kr) : ''}</summary>${mk}</details>` : ''}
        <p class="sub">영국은 회사별 수입 금액·물량을 공개하지 않습니다. 회사 규모는 수입한 달 수·품목 수로, 시장 규모는 영국 전체 통계로 가늠합니다.</p></div>`;
    }
    const items = d.items.map((it) => `<div class="hm-mkt"><div class="hm-l">캐나다 ${esc(codeFmt(it.code))} 수입 시장 (${esc(d.year)}) · 주요 수입사 ${fmt(it.majorImporters)}곳 · <b>${cad(it.total)}</b> · 이 회사 ${it.inAll ? '<span class="pill ok">전체 주요 수입사</span>' : '<span class="pill">전체 주요 수입사 아님</span>'}</div>
      ${it.memberOf.length ? `<p>이 회사가 <b>주요 수입사로 오른 원산지</b>: ${it.memberOf.map((c) => `<span class="pill ${/korea/i.test(c) ? 'new' : 'ok'}">${esc(c)}</span>`).join(' ')}</p>` : '<p class="sub">원산지별 주요 수입사 목록에는 없습니다.</p>'}
      ${bars(it.origins.slice(0, 8).map((o) => ({label: o.country + (o.member ? ' ✓' : ''), value: o.value, extra: o.importers + '곳', hl: o.member})), it.origins[0] ? it.origins[0].value : 0, cad)}</div>`).join('');
    return `<div class="hm-detail">${items}<p class="sub">막대 = 원산지 나라별 캐나다 수입액, ✓ = 이 회사가 그 나라 물건의 주요 수입사. 캐나다는 회사별 금액·물량을 공개하지 않습니다.</p></div>`;
  }
  async function hmDetail(i) {
    const h = hmState(), src = h.src, cur = h[src], t = (cur.view || [])[i];
    if (!t) return;
    cur.open = cur.open === t.name ? null : t.name;
    cur.det = cur.det || {};
    if (cur.open && src === 'co' && t.nit && !(cur.reg || {})[t.nit]) hmCoReg(cur, [t.nit]);
    if (cur.open && src === 'uk') ukRegLoad(t.name, '');
    if (cur.open && (src === 'ph' || src === 'au')) { renderDiscover(); await glDetail(cur, t); }
    if (cur.open && src !== 'co' && src !== 'uy' && !HM_SRC[src].gl && !(cur.det[t.name] && !cur.det[t.name].err)) {
      cur.det[t.name] = {loading: true};
      renderDiscover();
      try {
        const data = src === 'uk' ? await apiGet({action: 'hmrcCompany', id: t.id, codes: cur.res.codes.join(','), months: cur.res.months})
          : await apiGet({action: 'cidCompany', name: t.name, codes: t.codes.join(',')});
        cur.det[t.name] = {data};
      } catch (e) { cur.det[t.name] = {err: e.message || String(e)}; }
    }
    if (S.page === 'discover') renderDiscover();
  }

  // 지금 조건. 결과를 찾을 때의 조건과 다르면 '다시 찾기'를 권합니다(회사 발굴의 adCond 와 같은 일)
  const hmCond = () => { const h = hmState(), c = h[h.src], w = (s) => P.wordsOf(s).map((x) => x.toLowerCase()); return JSON.stringify([[...c.codes].sort(), String(c.custom || '').split(/[\s,;]+/).filter(Boolean), w(c.kw), w(c.q), c.origin || '', h.src === 'uk' ? [h.months, h.min] : h.src === 'ca' ? h.origin : h.src === 'uy' ? h.uyOrigin : '']); };
  const hmStale = () => { const r = hmCur().res; return !!r && !!r.cond && r.cond !== hmCond(); };
  const hmStaleHtml = () => `<p class="adr-stale" id="hm-stale"${hmStale() ? '' : ' hidden'}><span>조건이 바뀌었습니다. 아래는 바꾸기 전 조건의 결과입니다.</span><button class="btn btn-sm" type="button" data-act="hm-search">다시 찾기</button></p>`;
  function hmTyped() { const el = $('#hm-stale'); if (el) el.hidden = !hmStale(); $$('#main [data-act="hm-word"]').forEach((b) => { const on = adHas(hmCur().q, b.dataset.v); b.classList.toggle('on', on); b.setAttribute('aria-pressed', on); }); adKeepSoon(); }
  function hmStart(cur) { cur.asked = hmCond(); hmState().loading = true; cur.err = cur.errCode = ''; cur.fail = {}; clearBad(); say('찾는 중입니다'); renderDiscover(); }
  function hmDone(cur) {
    hmState().loading = false; say(''); if (cur.res) cur.res.cond = cur.asked; adSaveState();
    if (S.page !== 'discover') return;
    if (cur.res) toast(cur.res.traders.length ? `회사 ${fmt(cur.res.traders.length)}곳을 찾았습니다` : '조건에 맞는 회사가 없습니다');
    renderDiscover(); toResult('#h-hmr', '.hm-form, .empty');
  }
  async function hmSearch() {
    const h = hmState(), cur = hmCur(), uk = h.src === 'uk', co = h.src === 'co' || h.src === 'uy';
    if (HM_SRC[h.src].manual) return;
    if (HM_SRC[h.src].gl) return glSearch();
    const ok = uk ? [4, 6, 8] : co ? [4, 5, 6, 7, 8, 9, 10] : [6];
    const codes = [...cur.codes].concat(cur.custom.split(/[\s,;]+/).map((c) => c.replace(/\D/g, '')).filter((c) => ok.includes(c.length)));
    if (h.loading) return;
    if (!codes.length) return toast(uk ? '품목을 하나 이상 고르거나 코드를 넣어 주세요' : '품목을 고르거나 HS 6자리 코드를 넣어 주세요');
    hmStart(cur);
    try {
      cur.res = uk ? await apiGet({action: 'hmrc', codes: codes.join(','), months: h.months, min: h.min, kw: cur.kw})
        : h.src === 'uy' ? await apiGet({action: 'uy', codes: codes.join(','), origin: h.uyOrigin, kw: cur.kw})
        : co ? await apiGet({action: 'dian', codes: codes.join(','), kw: cur.kw})
        : await apiGet({action: 'cid', codes: codes.join(','), origin: h.origin, kw: cur.kw});
      cur.sel = new Set();
    } catch (e) { cur.err = e.message || String(e); cur.res = null; }
    hmDone(cur);
    if (h.src === 'co' && cur.res) { // 위쪽 25곳을 먼저, 나머지는 이어서 (25곳에 약 5초)
      const ns = cur.res.traders.slice(0, 100).map((t) => t.nit);
      hmCoReg(cur, ns.slice(0, 25)).then(() => hmCoReg(cur, ns.slice(25)));
    }
  }

  // 공개 자료 검색 결과: 왼쪽 ‘저장’ → 바이어 탭(담당자 찾기 전) · ‘저장한 회사’
  // 회사 발굴의 카드와 같은 부품입니다: 고르기 칸 · 저장(5초 안에 취소) · 저장됨 · 상세
  const hmSaveCell = (t, i, h, cur, ix) => {
    if (t.status === 'buyer') { const rows = ix.co(t.name); return `<div class="adc-s">${rows.length ? adSavedPill(rows) : `<span class="pill ok"${t.match ? ` data-tip="${esc(t.match)}"` : ''}>저장됨</span>`}</div>`; }
    const bad = (cur.fail || {})[t.name], key = 'hm:' + h.src + ':' + t.name, now = !!(cur.saving && cur.saving.has(t.name)), l = holdLabel(key, bad ? '다시 저장' : '저장');
    return `<div class="adc-s"><label class="adc-c"><input type="checkbox" data-hm="pick" value="${i}" data-k="${esc(t.name)}"${cur.sel.has(t.name) ? ' checked' : ''} aria-label="${esc(t.name)} 고르기"></label><button class="btn btn-sm${held(key) ? '' : ' btn-primary'}" type="button" data-act="hm-save" data-i="${i}" data-k="${esc(t.name)}"${busyAt(h.busy)} aria-label="${esc(t.name)} ${l}">${now ? '<span class="spin"></span>저장 중' : l}</button>${bad ? `<span class="pill bad">${esc(bad)}</span>` : ''}</div>`;
  };
  const hmFresh = (cur) => (cur.page || []).filter((t) => t.status !== 'buyer');
  const hmBar = (list, sheetOpts, h) => { const cur = h[h.src], v = list.filter((t) => t.status !== 'buyer'), n = cur.sel.size, all = v.length > 0 && v.every((t) => cur.sel.has(t.name));
    return `<div class="sendbar hm-bar"><div class="sb-t"><label class="ask-sel">저장할 탭 <select id="hm-sheet" aria-label="저장할 바이어 탭">${sheetOpts}</select></label></div>
      <div class="sb-a adr-pick" role="group" aria-label="한꺼번에 저장">${v.length > 1 || n ? `<button class="btn btn-sm" type="button" id="hm-all" data-act="hm-all" data-v="${all ? '0' : '1'}">${all ? '고르기 비우기' : `이 페이지 새 회사 ${fmt(v.length)}곳 고르기`}</button><button class="btn btn-sm btn-primary" type="button" id="hm-many" data-act="hm-many"${n ? '' : ' disabled'}${busyAt(h.busy)}>${h.busy && cur.saving && cur.saving.size > 1 ? '<span class="spin"></span>저장 중' : n ? `고른 ${fmt(n)}곳 저장` : '고른 회사 저장'}</button>` : ''}</div></div>`; };
  async function hmAdd(target, items, src, sheet) {
    const h = hmState();
    src = src || h.src;
    if (h.busy) return;
    if (!items.length) return toast('추가할 회사를 고르세요');
    const names = items.length > 1 ? `${items[0].name} 외 ${fmt(items.length - 1)}곳` : items[0].name;
    h.busy = true; h[src].saving = new Set(items.map((x) => x.name)); clearBad(); renderDiscover();
    try {
      const r = await apiPost({action: 'addCompanies', source: HM_SRC[src].key, target, sheet: sheet || h.sheet, items}, '시트에 들어갔는지 시트에서 확인해 주세요.');
      const ok = r.results.filter((x) => x.ok).length, no = r.results.find((x) => !x.ok);
      const res = h[src].res;
      if (res) r.results.forEach((x) => { const t = res.traders.find((y) => y.name === x.name); if (t && (x.ok || /이미/.test(x.message || ''))) t.status = target === 'buyers' || /바이어/.test(x.message || '') ? 'buyer' : 'candidate'; });
      items.forEach((x) => { h[src].sel.delete(x.name); if (h[src].fail) delete h[src].fail[x.name]; });
      await reload(true);
      const row = ok && items.length === 1 && adIndex().co(items[0].name)[0];
      toast(ok ? `${P.shortLabel(r.sheet)} 탭에 “${names}” 저장${no ? ` · 이미 있어 건너뜀 ${fmt(r.results.length - ok)}곳` : ''}` : `${names}: ${(no && no.message) || '저장하지 않았습니다'}`, !ok, row ? {label: '담당자 찾으러 가기', fn: () => { S.back = {hash: curHash(), y: window.scrollY}; location.hash = buyerHref(row.id); }} : null);
    } catch (e) { h[src].fail = h[src].fail || {}; items.forEach((x) => { h[src].fail[x.name] = e.unsure ? '저장됐는지 확인 안 됨' : '저장 안 됨'; }); saveFail(names, 'hm', e, () => hmAdd(target, items, src, sheet)); }
    h.busy = false; h[src].saving = null;
    if (S.page === 'discover') renderDiscover();
  }
  function hmPicked() {
    const h = hmState(), cur = hmCur(), r = cur.res;
    if (!r) return [];
    if (HM_SRC[h.src].gl) return glPicked(h.src, cur, r);
    const per = r.source === 'uy' || r.source === 'dian' ? String(r.period || r.year) : r.source === 'cid' ? String(r.year || '') : `${ymd(r.period.from)} ~ ${ymd(r.period.to)}`;
    return r.traders.filter((t) => cur.sel.has(t.name)).map((t) => ({name: t.name, address: t.address, postcode: t.postcode, months: t.months, codes: t.codes, period: per, origin: r.origin || '',
      note: r.source === 'dian' ? `전체 수입액 CIF ${usd(t.cif)} · 신고 ${fmt(t.decl)}건${coRegNote(cur, t)}` : r.source === 'uy' ? `검색 품목 신고 금액 ${usd(t.cif)} · ${tons(t.kg)} · 신고 ${fmt(t.decl)}건 · 원산지 ${(t.origins || []).slice(0, 3).join('/')}` : ''}));
  }
  async function hmUyRefresh() {
    const h = hmState();
    if (h.refreshing) return;
    h.refreshing = true; clearBad(); renderDiscover();
    try {
      const r = await apiPost({action: 'uyRefresh'}, '자료를 받기 시작했는지는 잠시 뒤 새로고침해 확인해 주세요.');
      h.uyStarted = r.started; toast(r.message);
    } catch (e) { toast(e.message || String(e), true); }
    h.refreshing = false;
    if (S.page === 'discover') renderDiscover();
  }
  async function hmDianRefresh() {
    const h = hmState();
    if (h.refreshing) return;
    h.refreshing = true; clearBad(); renderDiscover();
    try {
      const r = await apiPost({action: 'dianRefresh'}, '잠시 뒤 새로 불러와 자료가 받아졌는지 확인해 주세요.');
      toast(`DIAN 자료를 받았습니다 · ${r.meta.period} · 식품·농산물 수입사 ${fmt(r.meta.food)}곳`);
      await reload(true);
    } catch (e) { toast(e.message || String(e), true); }
    h.refreshing = false;
    if (S.page === 'discover') renderDiscover();
  }

  /* ---------- 필리핀 FDA 북마클릿 ----------
     FDA가 데이터센터 서버(Apps Script·GitHub)를 403 으로 막아, 사람 브라우저에서 FDA 조회 화면이 쓰는 /api/search 를 부릅니다.
     이 함수는 문자열로 바뀌어 FDA 화면에서 돌므로, 바깥 변수를 쓰지 않고 // 주석도 넣지 않습니다. */
  function phCollect(o) {
    var host = 'verification.fda.gov.ph';
    if (location.hostname !== host) { if (confirm('필리핀 FDA 조회 화면에서 눌러야 합니다. FDA 조회 화면을 열까요?')) location.href = 'https://' + host + '/'; return; }
    var prev = document.getElementById('lk-ph'); if (prev) prev.remove();
    var ask = prompt('FDA에서 모을 검색어 (쉼표로 구분, 최대 ' + o.max + '개)', o.terms);
    if (ask == null) return;
    var terms = [];
    ask.split(/[,，\n]+/).forEach(function (x) { x = x.trim(); if (x && terms.indexOf(x) < 0 && terms.length < o.max) terms.push(x); });
    if (!terms.length) return;
    var box = document.createElement('div'); box.id = 'lk-ph';
    box.style.cssText = 'position:fixed;z-index:2147483647;top:16px;right:16px;width:360px;max-height:80vh;overflow:auto;background:#fff;color:#111;border:2px solid #0a7d4f;border-radius:12px;padding:14px 16px;font:14px/1.5 system-ui,sans-serif;box-shadow:0 10px 30px rgba(0,0,0,.25)';
    var head = document.createElement('b'); head.textContent = 'Lacto · FDA 자료 모으는 중 (창을 닫지 마세요)'; box.appendChild(head);
    var log = document.createElement('div'); log.style.cssText = 'margin:8px 0;font-size:13px;white-space:pre-wrap'; box.appendChild(log);
    var bar = document.createElement('div'); box.appendChild(bar);
    document.body.appendChild(box);
    var line = function (x) { log.textContent += x + '\n'; box.scrollTop = box.scrollHeight; };
    var btn = function (label, fn) { var b = document.createElement('button'); b.type = 'button'; b.textContent = label; b.style.cssText = 'margin:6px 6px 0 0;padding:7px 14px;border:0;border-radius:8px;background:#0a7d4f;color:#fff;cursor:pointer;font:inherit;font-weight:600'; b.onclick = fn; bar.appendChild(b); return b; };
    var P = ['COMPANY_NAME', 'PRODUCT_NAME', 'BRAND_NAME', 'DENIAL_DATE', 'DATE_VALIDITY', 'ACCOUNTCODE', 'IS_CANCELED'];
    var L = ['ESTABLISHMENT_NAME', 'ESTABLISHMENT_OWNER', 'PRIMARY_ACTIVITY', 'ADDITIONAL_ACTIVITIES', 'ADDRESS', 'REGION', 'ESTABLISHMENT_STATUS', 'LTO_VALIDITY', 'LTO_NUMBER'];
    var pick = function (list, keys) { return (Array.isArray(list) ? list : []).map(function (x) { var y = {}; keys.forEach(function (k) { if (x && x[k] != null) y[k] = x[k]; }); return y; }); };
    var out = {}, fail = [], i = 0;
    var finish = function () {
      var n = Object.keys(out).length;
      head.textContent = n ? 'Lacto · 다 모았습니다' : 'Lacto · 모으지 못했습니다';
      if (!n) { line('FDA가 응답하지 않았습니다. 조회 화면에서 검색이 되는지 확인하고 다시 눌러 주세요.'); btn('닫기', function () { box.remove(); }); return; }
      var text = 'LKPH1' + JSON.stringify({v: 1, at: new Date().toISOString(), terms: out});
      line('검색어 ' + n + '개 · ' + Math.max(1, Math.round(text.length / 1024)) + 'KB' + (fail.length ? ' · 실패: ' + fail.join(', ') : ''));
      line('‘복사하기’를 누른 뒤, 대시보드 발굴 › 필리핀의 붙여넣기 칸에 붙여넣으세요.');
      var cb = null;
      var copied = function () { cb.textContent = '복사했습니다 ✓'; };
      var manual = function () {
        var ta = document.createElement('textarea'); ta.value = text; ta.readOnly = true; ta.style.cssText = 'width:100%;height:70px;margin-top:8px;font:12px monospace'; box.appendChild(ta); ta.focus(); ta.select();
        var ok = false; try { ok = document.execCommand('copy'); } catch (e) { ok = false; }
        if (ok) copied(); else line('자동 복사가 막혔습니다. 아래 칸이 선택돼 있으니 Ctrl+C(맥은 ⌘+C)로 복사하세요.');
      };
      cb = btn('복사하기', function () { if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(text).then(copied, manual); else manual(); });
      btn('닫기', function () { box.remove(); });
    };
    var next = function () {
      if (i >= terms.length) return finish();
      var t = terms[i++];
      line('(' + i + '/' + terms.length + ') ' + t + ' …');
      fetch('/api/search?q=' + encodeURIComponent(t), {credentials: 'same-origin', headers: {Accept: 'application/json'}})
        .then(function (r) { if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); })
        .then(function (j) { var p = pick(j && j.fdafoodproducts, P), l = pick(j && j.lto_food, L); out[t] = {fdafoodproducts: p, lto_food: l}; line('    제품 ' + p.length + ' · 영업 허가 ' + l.length); })
        .catch(function (e) { fail.push(t); line('    실패: ' + ((e && e.message) || e)); })
        .then(function () { setTimeout(next, 700); });
    };
    next();
  }
  const PH_MAX = 15;
  const phBmCode = (q) => '(' + phCollect.toString() + ')(' + JSON.stringify({terms: String(q || HM_SRC.ph.q), max: PH_MAX}) + ')';
  const phBmHref = (q) => 'javascript:' + encodeURIComponent(phBmCode(q));
  const phBmSync = () => { const a = $('.ph-bm-btn'); if (a) a.setAttribute('href', phBmHref(hmState().ph.q)); };
  async function phImport(text) {
    const h = hmState(), cur = h.ph;
    text = String(text || '').trim();
    if (!text) return toast('FDA 화면에서 복사한 내용을 붙여넣어 주세요', true);
    if (!/^LKPH1/.test(text)) return toast('FDA 모아 오기에서 복사한 내용이 아닙니다 (LKPH1 로 시작해야 합니다)', true);
    let j = null;
    try { j = JSON.parse(text.slice(5)); } catch (e) { return toast('붙여넣은 내용이 잘렸습니다. FDA 화면에서 ‘복사하기’를 다시 눌러 주세요', true); }
    const data = j && j.terms && typeof j.terms === 'object' && !Array.isArray(j.terms) ? j.terms : null;
    if (!data || !Object.keys(data).length) return toast('붙여넣은 내용에 FDA 자료가 없습니다', true);
    if (!(S.data.api && S.data.api.phImport)) return toast('Apps Script를 새 버전(15)으로 올리면 붙여넣기가 켜집니다', true);
    h.phImporting = true; renderDiscover();
    try {
      const r = await apiPost({action: 'phImport', data, at: j.at || '', kw: cur.kw}, '시트의 ‘_PH FDA(브라우저)’ 숨김 탭에 들어갔는지 확인해 주세요.');
      cur.res = r; cur.err = ''; cur.errCode = ''; cur.sel = new Set(); cur.open = null; cur.det = {};
      cur.q = r.terms.join(', ');
      if (r.meta && S.data.api) S.data.api.glMeta = Object.assign({}, S.data.api.glMeta, {ph: r.meta});
      const im = r.imported || {};
      toast(`필리핀 FDA 자료를 저장했습니다 · 검색어 ${fmt(im.terms || 0)}개 · 제품 ${fmt(im.products || 0)} · 영업 허가 ${fmt(im.lto || 0)}`);
    } catch (e) { toast(e.message || String(e), true); }
    h.phImporting = false;
    if (S.page === 'discover') renderDiscover();
  }

  /* ---------- 발굴: 대만(TFDA) · 일본(MHLW) · 홍콩(FEHD) · 필리핀(FDA) · 호주(FSANZ 리콜 + ABN Lookup) ----------
     서버 action=gl&src=… 가 공개 자료를 읽어 수입사별로 묶어 줍니다. 대만·일본·홍콩은 원자료를 시트 숨김 탭에 두고 7일마다 새로 받고,
     필리핀은 FDA 조회를 검색어마다 부릅니다. 회사 상세(필리핀만 서버 다시 조회)는 검색 결과에 담긴 기록으로 그립니다. */
  const glOn = () => !!(S.data.api && S.data.api.gl);
  function glMetaLine(src, m) {
    if (src === 'ph') {
      if (!m || !m.terms || !m.terms.length) return 'FDA가 대시보드 서버를 막아(403), 아래 순서대로 내 브라우저에서 모아 붙여넣습니다. 한 번 모은 단어는 7일 동안 그 자료로 찾습니다.';
      return `브라우저로 모은 FDA 자료: 검색어 <b>${fmt(m.terms.length)}개</b> (${m.terms.slice(0, 8).map(esc).join(', ')}${m.terms.length > 8 ? ` 외 ${m.terms.length - 8}개` : ''}) · 마지막으로 모은 때 ${esc(m.at || '')}`;
    }
    if (src === 'au' && m) return `자료: <b>${esc(m.from)} ~ ${esc(m.to)}</b> · 리콜 공지 ${fmt(m.rows)}건 · 회사 ${fmt(m.companies || 0)}곳 · 본문(판매처·연락처)을 읽은 공지 ${fmt(m.notices || 0)}건 · 받은 때 ${esc(m.fetchedAt || '')}${m.via === 'github' ? '' : ''}`;
    if (src === 'us' && m) return `자료: <b>${esc(m.from)} ~ ${esc(m.to)}</b> · FDA 리콜 ${fmt(m.rows)}건 · 미국 회사 ${fmt(m.companies || 0)}곳 · 받은 때 ${esc(m.fetchedAt || '')}${m.via === 'github' ? '' : ''}`;
    if (!m && src === 'us') return '아직 미국 자료를 받지 않았습니다. 첫 검색 때 FDA 리콜 기록 최근 4년치를 받습니다 (20~40초, 처음 한 번).';
    if (!m && src === 'au') return '아직 호주 자료를 받지 않았습니다. 첫 검색 때 리콜 목록과 공지 본문을 모두 읽습니다 (1~2분, 처음 한 번).';
    if (!m) return src === 'tw' ? '아직 대만 자료가 시트에 없습니다. 첫 검색 때 받아 보고, 대만 서버가 막으면 GitHub가 대신 받아 넣습니다 (2~3분).'
      : `아직 ${HM_SRC[src].ko} 자료를 받지 않았습니다. 첫 검색 때 자동으로 받습니다 (10~40초).`;
    const what = src === 'hk' || src === 'nz' ? `식품 수입업자 ${fmt(m.rows)}곳${src === 'nz' && m.active ? ` (등록 유지 ${fmt(m.active)}곳)` : ''}` : `${src === 'tw' ? '부적합' : '위반'} ${fmt(m.rows)}건`;
    const span = m.from ? `<b>${esc(m.from)} ~ ${esc(m.to)}</b> · ` : '';
    const files = src === 'jp' && m.files ? ` (${m.files.map((f) => esc(f.label || f.fy)).join(', ')})` : '';
    const noImp = src === 'jp' && m.noImporter ? ` · 수입자 이름이 없는 ${fmt(m.noImporter)}건은 검색에서 빠짐` : '';
    const co = src === 'tw' ? ((S.data.api || {}).glMeta || {}).twco : null;
    const en = src !== 'tw' ? '' : co ? ` · 공식 영문 상호 ${fmt(co.rows)}곳 (BOFT${co.via === 'browser' ? ' 파일' : ''} ${esc(String(co.fetchedAt || '').slice(0, 10))})` : ' · 공식 영문 상호는 아래 BOFT 파일을 넣으면 붙습니다';
    return `자료: ${span}${what}${files}${noImp} · 받은 때 ${esc(m.fetchedAt || '')}${m.via === 'github' ? '' : ''}${en}`;
  }
  function glFormHtml(h, cfg, cur, on, tabs, about) {
    const src = h.src, dis = on ? '' : ' disabled', meta = ((S.data.api || {}).glMeta || {})[src], ev = GL_EV[cfg.ev];
    const bar = src === 'ph' ? '' : `<div class="hm-data"><span>${meta ? `${meta.from ? `<b>${esc(meta.from)} ~ ${esc(meta.to)}</b> 자료` : `${esc(String(meta.fetchedAt || '').slice(0, 10))}에 받은 자료`}` : glMetaLine(src, meta)}</span><button class="btn btn-sm" type="button" data-act="hm-gl-refresh"${on ? '' : ' disabled'}${busyAt(h.refreshing || h.loading)}>${h.refreshing ? '<span class="spin"></span> 받는 중 (최대 1분)' : '최신 자료 받기'}</button></div>`;
    const evLine = `<div class="hm-ev"><span class="pill ${ev[0]}">${ev[1]}</span><span class="sub">${ev[2]}</span></div>`;
    // 이미 모은 자료가 있으면 모으는 과정은 접어 둡니다(펼친 상태는 h.colOpen 에 기억)
    const colOpen = (k, has) => ((h.colOpen || {})[k] != null ? h.colOpen[k] : !has) ? ' open' : '';
    // 필리핀은 자료를 먼저 모아야 합니다. 모으는 일은 PC에서 가끔 하는 준비라 접어 두고, 준비가 안 됐으면 그 사실과 부탁하는 길을 앞에 둡니다
    const phHas = !!(meta && meta.terms && meta.terms.length);
    const phNote = src !== 'ph' ? '' : phHas ? `<div class="hm-data"><span>모아 둔 단어: ${meta.terms.slice(0, 8).map(esc).join(', ')}${meta.terms.length > 8 ? ` 외 ${meta.terms.length - 8}개` : ''}. 이 단어로만 찾을 수 있습니다.</span></div>`
      : `<div class="hm-ready"><b>필리핀은 준비가 필요합니다</b><span>필리핀 정부 사이트가 이 화면의 접속을 막아, 자료를 PC에서 먼저 모아야 합니다. 한 번 모으면 7일 동안 쓸 수 있습니다. 어려우면 아래 글을 복사해 PC를 잘 아는 사람에게 부탁하세요. 다른 나라는 바로 찾을 수 있습니다.</span><div class="hero-act"><button class="btn btn-sm btn-primary" type="button" data-act="ph-open">모으는 순서 보기</button><button class="btn btn-sm" type="button" data-act="copy" data-text="${esc(`바이어 파이프라인에서 필리핀 자료를 모아 주세요.\n바이어 발굴 → 공개 자료로 수입사 찾기 → 필리핀 → ‘필리핀 자료 모으기’를 펼치면 순서가 나옵니다. PC에서 몇 분이면 됩니다.\n모을 단어: ${cur.q}`)}">부탁하는 글 복사</button></div></div>`;
    const bm = src !== 'ph' ? '' : `<details class="ph-bm gl-col" data-k="ph"${(h.colOpen || {}).ph ? ' open' : ''}><summary class="hm-l">필리핀 자료 모으기 <span class="muted">· PC에서만, 몇 분 걸립니다</span></summary>
      <ol class="ph-steps">
        <li><a class="btn btn-sm ph-bm-btn" href="${esc(phBmHref(cur.q))}" data-act="ph-bm" draggable="true" title="즐겨찾기 막대로 끌어다 놓으세요">${FLAG.ph} FDA 모아 오기</a> 버튼을 브라우저 위쪽 <b>즐겨찾기 막대로 끌어다 놓습니다.</b> <span class="muted">처음 한 번만 합니다. 막대가 안 보이면 Ctrl+Shift+B를 누르세요(맥은 ⌘+Shift+B).</span></li>
        <li><a class="link" href="${GL_WEB.ph}" target="_blank" rel="noopener noreferrer">필리핀 FDA 사이트 ↗</a>를 열고, 즐겨찾기 막대의 <b>FDA 모아 오기</b>를 누릅니다. 찾을 단어를 확인하면 하나씩 모읍니다.</li>
        <li>다 모이면 <b>복사하기</b>를 누르고, 이 화면으로 돌아와 아래 칸에 붙여넣습니다.</li>
      </ol>
      <div class="ph-paste"><textarea id="ph-paste" class="hm-in" rows="2" aria-label="모은 자료 붙여넣기" placeholder="여기에 붙여넣기 (Ctrl+V)"${dis}></textarea><button class="btn btn-sm btn-primary" type="button" data-act="ph-import"${on ? '' : ' disabled'}${busyAt(h.phImporting)}>${h.phImporting ? '<span class="spin"></span> 저장 중' : '저장하고 보기'}</button></div>
      <details class="more-d"><summary>즐겨찾기 막대를 쓸 수 없을 때 (개발자용)</summary><p class="sub"><button class="btn btn-sm" type="button" data-act="ph-code">코드 복사</button> 를 누르고, FDA 사이트에서 F12 → Console에 붙여넣은 뒤 Enter를 누릅니다. 크롬이 막으면 먼저 allow pasting을 입력합니다.</p></details></details>`;
    const bf = h.boft || {}, co = ((S.data.api || {}).glMeta || {}).twco;
    const boft = src !== 'tw' ? '' : `<details class="ph-bm tw-boft gl-col" data-k="tw"${colOpen('tw', !!co || !!bf.busy) || (bf.busy ? ' open' : '')}><summary class="hm-l">공식 영문 상호 넣기 (BOFT 파일) <span class="muted">· ${co ? `넣어 둔 영문 상호 ${fmt(co.rows)}곳 (${esc(String(co.fetchedAt || '').slice(0, 10))}) · 한 달에 한 번 새 파일을 넣을 때만 펼치세요` : '대만 무역서가 대시보드 서버를 막아 내 브라우저에서 받은 파일을 넣습니다 · 한 달에 한 번'}</span></summary>
      <ol class="ph-steps">
        <li><a class="link" href="${GL_WEB.boft}" target="_blank" rel="noopener noreferrer">BOFT 수출입업체 파일 받기 ↗</a> <span class="muted">(약 100MB · companyData.zip 또는 .csv · 안 받아지면 <a class="link" href="${GL_WEB.boftInfo}" target="_blank" rel="noopener noreferrer">자료 안내 페이지 ↗</a>에서 다운로드)</span></li>
        <li>받은 파일을 아래에서 고릅니다. 압축은 이 화면이 풀고, 약 37만 곳 가운데 시트의 대만 수입사만 골라 넣습니다 <span class="muted">(1분 안쪽 · 파일 자체는 어디에도 올라가지 않고, 고른 회사의 행만 시트로 갑니다)</span></li>
      </ol>
      <div class="ph-paste">${fileBtn(bf.busy ? '<span class="spin"></span> 넣는 중' : '파일 고르기', 'btn btn-sm btn-primary', 'id="tw-boft" accept=".zip,.csv,application/zip,text/csv"', !(on && !bf.busy))}<span class="sub" id="tw-boft-st">${esc(bf.msg || (co ? `지금 시트: 공식 영문 상호 ${fmt(co.rows)}곳 · ${co.fetchedAt || ''}` : '아직 넣은 적이 없습니다'))}</span></div></details>`;
    const chips = cfg.codes.length ? `<div class="hm-f"><span class="hm-l">${src === 'hk' ? '수입 분류 <span class="muted">· 등록 때 고른 분류 · 고르지 않으면 모든 분류</span>' : '품목 (HS) <span class="muted">· 고르지 않으면 모든 품목</span>'}</span><div class="chips">${cfg.codes.map(([c, l]) => `<label class="chk hm-c"><input type="checkbox" data-hm="code" value="${c}"${cur.codes.has(c) ? ' checked' : ''}${dis}><span>${esc(l)}</span></label>`).join('')}
      <input id="hm-custom" class="hm-in" type="text" placeholder="${esc(cfg.custom)}" aria-label="품목 코드 직접 넣기" value="${esc(cur.custom)}"${dis}></div></div>` : '';
    const origin = GL_ORIGINS[src] ? `<label class="hm-f"><span class="hm-l">원산지 (어느 나라 물건인가)</span><select id="hm-glorigin"${dis}>${GL_ORIGINS[src].map(([v, l]) => `<option value="${esc(v)}"${v === cur.origin ? ' selected' : ''}>${l}</option>`).join('')}</select></label>` : '';
    const q = cfg.qLabel ? `<div class="hm-f"><span class="hm-l">${esc(cfg.qLabel)}${src === 'ph' ? '' : ' <span class="muted">· 쉼표로 구분 · 비우면 전체</span>'}</span><div class="hm-kw"><input id="hm-q" class="hm-in" type="text" aria-label="${esc(cfg.qLabel)}" value="${esc(cur.q)}" placeholder="${esc(cfg.qPh)}"${dis}>${src === 'ph' || src === 'au' || src === 'us' ? `<button class="btn btn-sm" type="button" data-act="hm-q" data-v="def"${dis}>${src === 'au' || src === 'us' ? '아시아·한국 식품 단어' : '한국 식품 단어'}</button>` : ''}<button class="btn btn-sm" type="button" data-act="hm-q" data-v=""${dis}>비우기</button></div>${cfg.words ? `<div class="chips" role="group" aria-label="자주 쓰는 단어">${cfg.words.map(([w, ko]) => { const on = adHas(cur.q, w); return `<button type="button" class="ask-chip${on ? ' on' : ''}" data-act="hm-word" data-v="${esc(w)}" aria-pressed="${on}"${dis}>${esc(ko)} <span lang="${cfg.lang}">${esc(w)}</span></button>`; }).join('')}</div>` : ''}</div>` : '';
    const kw = `<div class="hm-f"><span class="hm-l">회사명에 들어간 단어 <span class="muted">· 쉼표로 구분 · 비우면 전체${src === 'hk' ? ' · 영문·중문 이름 모두' : src === 'nz' ? ' · 법인명·상호 모두' : ''}</span></span>
      <div class="hm-kw"><input id="hm-kw" class="hm-in" type="text" aria-label="회사명에 들어간 단어" value="${esc(cur.kw)}"${dis}>${KW_PRESET[src] ? `<button class="btn btn-sm" type="button" data-act="hm-kw" data-v="kr"${dis}>한국 관련 단어</button><button class="btn btn-sm" type="button" data-act="hm-kw" data-v="asia"${dis}>아시아 식품 단어</button>` : ''}<button class="btn btn-sm" type="button" data-act="hm-kw" data-v=""${dis}>비우기</button></div></div>`;
    return `<section class="blk" aria-labelledby="h-hm"><div class="blk-h"><h2 id="h-hm">${cfg.title}</h2><p>${esc(cfg.say)}</p></div>
      <div class="hm-form">${tabs}${bar}${phNote}${evLine}${chips}
        <div class="hm-row">${origin}<label class="chk"><input type="checkbox" id="hm-hide"${h.hideDup ? ' checked' : ''}><span>시트에 이미 있는 회사 숨기기</span></label></div>
        ${q}${kw}
        <div class="hm-go"><button class="btn${src === 'ph' && !phHas ? '' : ' btn-primary'}" type="button" id="hm-go" data-act="hm-search"${on && !(src === 'ph' && !phHas) ? '' : ' disabled'}${busyAt(h.loading || h.refreshing)}>${h.loading ? `<span class="spin"></span> ${src === 'ph' || meta ? '찾는 중' : src === 'au' ? '리콜 공지 읽는 중 (처음 한 번, 1~2분)' : src === 'us' ? 'FDA 리콜 기록 받는 중 (처음 한 번)' : '자료 받는 중 (처음 한 번)'}` : src === 'ph' ? '모아 둔 자료에서 찾기' : '찾기'}</button><span class="sub">무료</span></div>
        ${bm}${boft}${about([esc(cfg.note), meta ? glMetaLine(src, meta) : '', esc(cfg.foot)])}
      </div></section>`;
  }
  function glResHtml(h, cfg, cur, sheetOpts) {
    const src = h.src;
    if (cur.err && cur.errCode === 'relay') return `<section class="blk"><div class="empty" role="status"><span class="spin"></span><b>자료를 받아 오는 중입니다</b><span>2~3분 뒤 ‘찾기’를 다시 누르세요.</span></div></section>`;
    if (cur.err && src === 'ph' && cur.errCode === 'ph_blocked') return `<section class="blk"><div class="empty" role="status"><b>아직 모으지 않은 단어입니다</b><span>위 ‘필리핀 자료 모으기’에서 이 단어를 먼저 모으거나, 모아 둔 단어로 찾으세요.</span></div></section>`;
    if (cur.err) return `<section class="blk">${errBox('찾지 못했습니다', cur.err, 'hm-search')}</section>`;
    const r = cur.res;
    if (!r) return '';
    const list = r.traders.filter((t) => !(h.hideDup && t.status !== 'new'));
    const n = {new: 0, candidate: 0, buyer: 0}; r.traders.forEach((t) => { n[t.status]++; });
    const org = ((GL_ORIGINS[src] || []).find(([v]) => v === r.origin) || [0, r.origin])[1];
    const span = r.meta && r.meta.from ? `${esc(r.meta.from)} ~ ${esc(r.meta.to)} · ` : '';
    const head = src === 'tw' ? `${span}원산지 ${esc(org || '전체')} · ${r.codes.length ? 'HS ' + r.codes.map(esc).join(', ') : '모든 품목'}${r.q ? ' · 단어 ' + esc(r.q) : ''} · 부적합 ${fmt(r.records)}건 · 수입사 ${fmt(r.total)}곳`
      : src === 'jp' ? `${span}원산지 ${esc(org || '전체')}${r.q ? ' · 단어 ' + esc(r.q) : ''} · 위반 ${fmt(r.records)}건 · 수입자 ${fmt(r.total)}곳${r.hidden ? ` · 수입자 이름이 공개되지 않은 ${fmt(r.hidden)}건 제외` : ''}`
      : src === 'hk' ? `수입 분류 ${r.classes.length ? r.classes.map((c) => esc(c + ' ' + hkLabel(c))).join(', ') : '전체'} · 등록 수입업자 ${fmt(r.records)}곳 중 회사명 조건에 맞는 ${fmt(r.total)}곳`
      : src === 'nz' ? `${r.q ? '주소 ' + esc(r.q) + ' · ' : ''}등록 수입업자 ${fmt(r.records)}곳 중 회사명 조건에 맞는 ${fmt(r.total)}곳`
      : src === 'us' ? `${span}${r.q ? '단어 ' + esc(r.q.length > 80 ? r.q.slice(0, 80) + '…' : r.q) + ' · ' : ''}리콜 ${fmt(r.records)}건 · 미국 회사 ${fmt(r.total)}곳`
      : src === 'au' ? `${span}${r.q ? '단어 ' + esc(r.q.length > 80 ? r.q.slice(0, 80) + '…' : r.q) + ' · ' : ''}리콜 공지 ${fmt(r.records)}건 · 회사 ${fmt(r.total)}곳`
      : `검색어 ${r.terms.map(esc).join(', ')} · 제품 등록·영업 허가가 나온 회사 ${fmt(r.total)}곳`;
    const more = r.shown < r.total ? ` · 위쪽 ${fmt(r.shown)}곳만 보여 줌` : '';
    const sorted = src === 'hk' || src === 'nz' ? '이름 순' : src === 'ph' ? '검색어를 많이 맞힌 순' : '최근 기록 순';
    const idLabel = src === 'tw' ? '통일번호 ' : src === 'hk' || src === 'nz' ? '등록번호 ' : '';
    const g = pageOf('hm:' + src, list, r), ix = adIndex();
    const evCol = src === 'nz' ? '등록 · 만료' : src === 'hk' ? '등록 분류' : src === 'ph' ? '등록 제품' : src === 'au' ? '리콜 · 사유' : src === 'us' ? '리콜 · 등급' : (src === 'tw' ? '부적합' : '위반') + ' · 사유';
    const itemCol = src === 'nz' ? '사업자번호 · 도시' : src === 'hk' ? '검색 분류' : src === 'ph' ? '맞힌 검색어' : src === 'au' ? '제품 · 판매처' : src === 'us' ? '제품 · 판매 지역' : '품명';
    const evCol0 = esc(evCol), itemCol0 = esc(itemCol);
    const rows = g.items.map((t, j, _a, i = g.from + j) => {
      const big = KR_BIG.test(t.name + ' ' + (t.nameAlt || '')) ? ' <span class="pill warn" data-tip="한국 식품 대기업의 현지 법인·관계사일 수 있습니다. 경쟁사이거나 본사와 거래해야 할 수 있으니 확인하세요.">한국 기업 계열?</span>' : '';
      const sub = src === 'us' ? esc(t.address || '')
        : src === 'au' ? [t.locs.length ? '판매 지역 ' + t.locs.join(', ') : '', t.web ? t.web.replace(/^https?:\/\//, '') : '', t.phone ? '전화 ' + t.phone : ''].filter(Boolean).map(esc).join(' · ')
        : [t.nameAlt ? (src === 'nz' ? '상호 ' : '') + t.nameAlt : '', t.address, t.id ? idLabel + t.id : '', t.phone ? '전화 ' + t.phone : '', src === 'ph' ? t.postcode : ''].filter(Boolean).map(esc).join(' · ');
      const why = src === 'tw' || src === 'jp' ? glWhyList(t.recs) : [];
      const ev = src === 'nz' ? `등록 중<div class="sub">${esc(t.expiry || '—')} 만료</div>`
        : src === 'hk' ? `분류 ${fmt(t.classes.length)}개${t.dist ? `<div class="sub">유통 분류 ${fmt(t.dist)}개</div>` : ''}`
        : src === 'ph' ? `제품 ${fmt(t.n)}개${t.lto && t.lto.length ? `<div class="sub">영업 허가 ${fmt(t.lto.length)}건</div>` : ''}${t.last ? `<div class="sub">최근 ${esc(t.last)}</div>` : ''}`
        : src === 'us' ? `리콜 ${fmt(t.n)}건<div class="sub">최근 ${esc(t.last)}</div>${t.cls.length ? `<div class="sub">${t.cls.map((x) => esc(usClass(x))).join('<br>')}</div>` : ''}`
        : src === 'au' ? `리콜 ${fmt(t.n)}건<div class="sub">최근 ${esc(t.last)}</div>${t.types.length ? `<div class="sub">${t.types.map((x) => esc(AU_TYPE[x] || x)).join('·')}</div>` : ''}`
        : `${fmt(t.n)}건<div class="sub">최근 ${esc(t.last)}</div><div class="sub">${why.map(esc).join('·')}</div>`;
      const items = src === 'nz' ? `${t.nzbn ? `<span class="mono">${esc(t.nzbn)}</span>` : '<span class="muted">사업자번호 없음</span>'}${t.city ? `<div class="muted">${esc(t.city)}</div>` : ''}`
        : src === 'hk' ? t.codes.slice(0, 4).map((c) => `<span class="mono">${esc(c)}</span> ${esc(hkLabel(c))}`).join('<br>') + (t.codes.length > 4 ? `<br><span class="muted">외 ${t.codes.length - 4}개</span>` : '')
        : src === 'ph' ? t.terms.map(esc).join(', ') + (t.brands.length ? `<div class="muted">브랜드 ${esc(t.brands.slice(0, 3).join(', '))}</div>` : '')
        : src === 'us' ? t.products.slice(0, 2).map((x) => esc(x.length > 90 ? x.slice(0, 90) + '…' : x)).join('<br>') + (t.sold.length ? `<div class="muted">${esc(t.sold[0].length > 90 ? t.sold[0].slice(0, 90) + '…' : t.sold[0])}</div>` : '')
        : src === 'au' ? t.products.slice(0, 3).map(esc).join('<br>') + (t.sold.length ? `<div class="muted">${esc(t.sold[0].length > 90 ? t.sold[0].slice(0, 90) + '…' : t.sold[0])}</div>` : '')
        : t.products.slice(0, 3).map(esc).join('<br>') + (src === 'tw' && t.codes.length ? `<div class="mono muted">${t.codes.slice(0, 3).map(codeFmt).join(' ')}</div>` : '');
      return `<tr data-card="${esc(t.name)}"><td class="hm-s">${hmSaveCell(t, i, h, cur, ix)}</td>
        <td class="hm-nm"><h3 class="hm-h"><button type="button" class="hm-name" data-act="hm-detail" data-i="${i}" data-k="${esc(t.name)}" aria-expanded="${cur.open === t.name}">${esc(t.name)} <span class="hm-more">${cur.open === t.name ? '접기 ▲' : (src === 'hk' || src === 'nz' ? '등록 정보 ▼' : src === 'au' ? '공지·사업자 등록 보기 ▼' : '기록 보기 ▼')}</span></button></h3>${hmCand(t)}${t.nameGuess ? ' <span class="pill" data-tip="공지 제목에서 회사명을 나누지 못해 제품명을 그대로 보여 줍니다. 공지를 열어 리콜한 회사를 확인하세요.">회사명 확인 필요</span>' : ''}${t.official ? ' <span class="pill new" data-tip="대만 국제무역서(BOFT) 수출입업체 등록부의 공식 영문 상호입니다. 아래 작은 글씨가 중문 상호입니다.">공식 영문</span>' : ''}${big}
          ${t.nameMt ? `<div class="hm-en" data-tip="구글 번역으로 옮긴 이름입니다. 공식 상호가 아니니 LinkedIn·Apollo·구글 검색어로만 쓰고, 공식 사이트의 영문 표기를 확인하세요.">EN ${esc(t.nameMt)} <span class="muted">번역</span></div>` : ''}<div class="sub">${sub}</div></td>
        <td class="n" data-l="${evCol0}">${ev}</td><td class="sub" data-l="${itemCol0}">${items}</td>
        <td><a class="link" href="${liSearch(glEn(t) || t.name)}" target="_blank" rel="noopener noreferrer" data-tip="LinkedIn에서 ${t.nameMt && hasCjk(t.name) ? '번역한 영문 이름' : '영문 회사명'}으로 회사를 찾습니다. 회사 페이지의 ‘직원’ 탭에서 구매·수입 담당자를 고르세요. 안 나오면 이름을 눌러 ‘연락처 찾기’ 순서를 따르세요.">LinkedIn 회사 찾기 ↗</a></td></tr>
        ${cur.open === t.name ? `<tr class="hm-det"><td></td><td colspan="4">${glDetailHtml(src, t, cur)}</td></tr>` : ''}`;
    }).join('');
    cur.view = list; cur.page = g.items;
    return `<section class="blk" aria-labelledby="h-hmr"><div class="blk-h"><h2 id="h-hmr">검색 결과 · ${cfg.flag} ${cfg.ko} <span class="pill ${GL_EV[cfg.ev][0]}">${GL_EV[cfg.ev][1]}</span></h2><p>${hmSum(r, n)}${more}</p></div>${hmStaleHtml()}
      ${hmBar(g.items, sheetOpts, h)}${pagerHtml(g, '곳')}
      ${list.length ? `<div class="tw"><table class="plain hm-t hm-res"><thead><tr><th scope="col"><span class="sr">저장</span></th><th scope="col">회사 · 주소</th><th scope="col" style="text-align:right">${evCol}</th><th scope="col">${itemCol}</th><th scope="col"><span class="sr">LinkedIn</span></th></tr></thead><tbody>${rows}</tbody></table></div>${pagerHtml(g, '곳', true)}${hmHow([head, `${sorted}으로 보여 줍니다`].concat((r.notes || []).map(esc)))}`
        : `<div class="empty"><b>조건에 맞는 회사가 없습니다</b><span>${src === 'ph' ? '검색어를 더 짧게(예: kimchi, mix) 바꿔 보세요.' : src === 'au' ? '단어를 줄이거나 비워서 전체 리콜 공지를 보세요 (리콜은 3년에 약 230건).' : src === 'us' ? '단어를 줄이거나 비워서 전체 리콜 기록을 보세요 (최근 4년 약 6,400건).' : src === 'hk' ? '회사명 단어를 비우거나 분류를 늘려 보세요.' : src === 'nz' ? '회사명·주소 단어를 줄이거나 비워 보세요 (등록 수입업자는 약 4,000곳).' : '원산지를 “전체 나라”로 바꾸거나 품목·단어 조건을 비워 보세요.'}</span></div>`}
      ${list.some((t) => t.nameMt) ? '<p class="sub" style="padding:0 18px 14px">EN … <span class="muted">번역</span> 은 구글 번역으로 옮긴 이름입니다(공식 상호 아님). 시트에는 원래 이름이 들어가고, 번역 이름은 회사 소개 칸에 함께 적힙니다.</p>' : ''}</section>`;
  }
  function glDetailHtml(src, t, cur) {
    const ext = (href, label) => `<a class="link" href="${esc(href)}" target="_blank" rel="noopener noreferrer">${label} ↗</a>`;
    const google = 'https://www.google.com/search?q=' + encodeURIComponent((glLocal(t) || t.name) + (t.id && src === 'tw' ? ' ' + t.id : ''));
    const contact = glContactHtml(src, t);
    if (src === 'tw' || src === 'jp') {
      const why = {}; t.recs.forEach((x) => glWhy([x.reason, x.law].filter(Boolean).join(' ')).forEach((k) => { why[k] = (why[k] || 0) + 1; }));
      const kpi = `<div class="hm-kpis hm-reg"><div><span>${src === 'tw' ? '부적합' : '위반'} 기록</span><b>${fmt(t.n)}건</b></div><div><span>기간</span><b>${esc(t.first)}${t.first !== t.last ? ' ~ ' + esc(t.last) : ''}</b></div>
        <div><span>원산지</span><b>${esc((t.origins || []).join(', ') || '—')}</b></div>${src === 'tw' ? `<div><span>통일번호</span><b class="mono">${esc(t.id || '—')}</b></div>` : `<div><span>검역소</span><b>${esc((t.ports || []).join(', ') || '—')}</b></div>`}</div>`;
      const b = t.boft;
      const boft = src !== 'tw' ? '' : b ? `<div class="hm-l">대만 국제무역서(BOFT) 수출입업체 등록</div><div class="hm-kpis hm-reg"><div><span>공식 영문 상호</span><b>${esc(t.name)}</b></div><div><span>중문 상호</span><b>${esc(t.nameAlt || '—')}</b></div>
        <div><span>전화 · 팩스</span><b>${esc(b.phone || '—')}${b.fax ? `<span class="muted"> · 팩스 ${esc(b.fax)}</span>` : ''}</b></div><div><span>수입 · 수출 자격</span><b>${esc(b.imp || '—')} · ${esc(b.exp || '—')}</b></div><div><span>처음 등록</span><b>${esc(b.since || '—')}</b></div></div>
        ${b.addressEn ? `<p class="sub">영문 주소: ${esc(b.addressEn)}${b.rep ? ` · 대표자 ${esc(b.rep)}` : ''}</p>` : ''}`
        : `<p class="sub">대만 무역서 등록부(BOFT)에서 이 회사의 공식 영문 상호를 찾지 못했습니다${t.id ? '' : ' (통일번호가 공개되지 않은 수입사)'}.${t.nameMt ? ' 위 EN 이름은 번역입니다.' : ''}</p>`;
      const whyLine = `<p>사유 갈래: ${Object.entries(why).sort((a, b) => b[1] - a[1]).map(([k, v]) => `<span class="pill">${esc(k)} ${v}</span>`).join(' ')}</p>`;
      const table = src === 'tw'
        ? `<div class="tw"><table class="plain hm-prod"><thead><tr><th>발표일</th><th>품명 · 상표</th><th>사유</th><th>검출 내용</th><th>제조·수출사</th><th>HS</th></tr></thead><tbody>${t.recs.map((x) => `<tr><td class="mono">${esc(x.date)}</td><td>${esc(x.product)}${x.brand ? `<div class="sub">${esc(x.brand)}</div>` : ''}${x.weight ? `<div class="sub">${esc(x.weight)}</div>` : ''}</td><td class="sub">${esc(x.reason)}<div><span class="pill">${esc(glWhy(x.reason).join('·'))}</span></div></td><td class="sub">${esc(x.detail)}</td><td class="sub">${esc(x.maker)}</td><td class="mono sub">${esc(x.code)}</td></tr>`).join('')}</tbody></table></div>`
        : `<div class="tw"><table class="plain hm-prod"><thead><tr><th>공표일</th><th>품명</th><th>위반 내용</th><th>원인 · 조치</th><th>제조자</th></tr></thead><tbody>${t.recs.map((x) => `<tr><td class="mono">${esc(x.date)}</td><td>${esc(x.product)}<div class="sub">${esc(x.origin)}</div></td><td class="sub">${esc(x.reason)}<div class="muted">${esc(x.law)}</div><div><span class="pill">${esc(glWhy([x.reason, x.law].join(' ')).join('·'))}</span></div></td><td class="sub">${esc(x.cause)}${x.action ? `<div class="muted">${esc(x.action)}</div>` : ''}</td><td class="sub">${esc(x.maker)}${x.shipper && x.shipper !== x.maker ? `<div class="muted">선적 ${esc(x.shipper)}</div>` : ''}</td></tr>`).join('')}</tbody></table></div>`;
      const links = src === 'tw' ? `${ext(GL_WEB.tw, 'BOFT 수출입 업체 조회 (통일번호로 실적 구간 확인)')} · ${ext(google, '웹 검색')}` : ext(google, '웹 검색');
      return `<div class="hm-detail">${kpi}${boft}${whyLine}${table}${contact}<p class="sub">${links}${t.n > t.recs.length ? ` · 최근 ${t.recs.length}건만 보여 줍니다` : ''}</p>
        <p class="sub">${src === 'tw' ? '대만 TFDA가 공개한 수입 검사 부적합 기록입니다. 같은 수입사가 들여온 다른 물건은 검사를 통과했을 수 있고, 이 목록에는 나오지 않습니다.' : '후생노동성이 공개한 수입 식품 위반 사례입니다. 수입자 이름이 빈 건은 이 목록에 묶이지 않습니다.'}</p></div>`;
    }
    if (src === 'hk') {
      return `<div class="hm-detail"><div class="hm-kpis hm-reg"><div><span>등록번호</span><b class="mono">${esc(t.id || '—')}</b></div><div><span>전화</span><b>${esc(t.phone || '—')}</b></div><div><span>수입 분류</span><b>${fmt(t.classes.length)}개</b></div><div><span>유통 분류</span><b>${fmt(t.dist || 0)}개</b></div></div>
        ${t.nameAlt ? `<p>중문 상호: <b>${esc(t.nameAlt)}</b></p>` : ''}
        <p class="sub">${esc(t.address || '')}${t.addressAlt ? `<br>${esc(t.addressAlt)}` : ''}</p>
        <div class="hm-l">등록한 수입 분류</div><p>${t.classes.map((c) => `<span class="pill${t.codes.includes(c) ? ' new' : ''}">${esc(c)} ${esc(hkLabel(c))}</span>`).join(' ')}</p>${contact}
        <p class="sub">${t.address ? ext('https://www.google.com/maps/search/?api=1&query=' + encodeURIComponent(t.address), '지도에서 주소 보기') + ' · ' : ''}${ext(google, '웹 검색')} · 홍콩 식품 수입·유통업자 등록부(식품안전조례 제612장)입니다. 실제 수입 품목·물량은 공개되지 않으니, 분류가 넓고 많을수록 종합 수입상일 가능성이 큽니다.</p></div>`;
    }
    if (src === 'nz') {
      return `<div class="hm-detail"><div class="hm-kpis hm-reg"><div><span>등록번호</span><b class="mono">${esc(t.id || '—')}</b></div><div><span>사업자번호(NZBN)</span><b class="mono">${t.nzbn ? ext('https://www.nzbn.govt.nz/mynzbn/nzbndetails/' + t.nzbn + '/', esc(t.nzbn)) : '—'}</b></div><div><span>등록 만료</span><b>${esc(t.expiry || '—')}</b></div><div><span>도시</span><b>${esc(t.city || '—')}</b></div></div>
        ${t.nameAlt ? `<p>상호(Trading name): <b>${esc(t.nameAlt)}</b></p>` : ''}
        <p class="sub">${esc(t.address || '')}</p>${contact}
        <p class="sub">${t.address ? ext('https://www.google.com/maps/search/?api=1&query=' + encodeURIComponent(t.address + ', New Zealand'), '지도에서 주소 보기') + ' · ' : ''}${ext(GL_WEB.nz, 'MPI 등록부에서 보기')} · ${ext(google, '웹 검색')} · 뉴질랜드 식품 수입업자 등록부(Food Act 2014)입니다. 수입 품목·물량은 공개되지 않으니, 주소가 창고·공단(Wiri, East Tamaki, Penrose 등)이면 도매형 수입사일 가능성이 큽니다.</p></div>`;
    }
    if (src === 'au') return auDetailHtml(t, cur, contact, ext, google);
    if (src === 'us') {
      const kpi = `<div class="hm-kpis hm-reg"><div><span>FDA 리콜</span><b>${fmt(t.n)}건</b></div><div><span>기간</span><b>${esc(t.first)}${t.first !== t.last ? ' ~ ' + esc(t.last) : ''}</b></div>
        <div><span>주 · 도시</span><b>${esc([t.state, t.city].filter(Boolean).join(' · ') || '—')}</b></div><div><span>리콜 등급</span><b>${t.cls.map((x) => `${esc(usClass(x))} <span class="muted">${esc(x)}</span>`).join('<br>') || '—'}</b></div></div>`;
      const table = `<div class="tw"><table class="plain hm-prod"><thead><tr><th>보고일</th><th>제품</th><th>사유</th><th>판매 지역</th><th>등급 · 번호</th></tr></thead><tbody>${t.recs.map((x) => `<tr><td class="mono">${esc(x.date)}</td><td>${esc(x.product)}${x.qty ? `<div class="sub">${esc(x.qty)}</div>` : ''}</td><td class="sub">${esc(x.reason)}</td><td class="sub">${esc(x.dist)}</td><td class="sub">${esc(usClass(x.cls))}<div class="mono">${esc(x.no)}</div>${x.status ? `<div>${esc(x.status)}</div>` : ''}</td></tr>`).join('')}</tbody></table></div>`;
      return `<div class="hm-detail">${kpi}<p class="sub">${esc(t.address || '')}</p>${table}${contact}
        <p class="sub">${t.address ? ext('https://www.google.com/maps/search/?api=1&query=' + encodeURIComponent(t.address), '지도에서 주소 보기') + ' · ' : ''}${ext(GL_WEB.us, 'FDA 리콜 보고서 검색')} · ${ext(google, '웹 검색')}${t.n > t.recs.length ? ` · 최근 ${t.recs.length}건만 보여 줍니다` : ''} · FDA가 공개한 식품 리콜 기록입니다. 등급은 1등급이 가장 심각합니다. 같은 회사가 들여온 다른 물건은 리콜되지 않았을 수 있고, 이 목록에는 나오지 않습니다.</p></div>`;
    }
    const det = (cur.det || {})[t.name], d = det && det.data;
    const prods = d ? d.products : t.recs, lto = d ? d.lto : (t.lto || []);
    const ltoTable = lto.length ? `<div class="hm-l">영업 허가 ${fmt(lto.length)}건</div><div class="tw"><table class="plain hm-prod"><thead><tr><th>상호</th><th>주 활동 · 추가 활동</th><th>주소 · 지역</th><th>상태 · 유효기간</th></tr></thead><tbody>${lto.map((l) => `<tr><td>${esc(l.name)}${l.owner && l.owner !== l.name ? `<div class="sub">${esc(l.owner)}</div>` : ''}<div class="mono sub">${esc(l.no)}</div></td><td class="sub">${esc(l.activity)}${l.more && l.more !== 'N/A' ? `<div class="muted">${esc(l.more)}</div>` : ''}</td><td class="sub">${esc(l.address)}<div class="muted">${esc(l.region)}</div></td><td class="sub">${esc(l.status)}<div class="muted">${esc(l.until)}</div></td></tr>`).join('')}</tbody></table></div>` : '';
    const prodTable = `<div class="hm-l">등록 제품 ${fmt(d ? d.productCount : t.n)}개${d ? '' : ' (검색어로 찾은 것)'}</div><div class="tw"><table class="plain hm-prod"><thead><tr><th>제품</th><th>브랜드</th><th>등록번호</th><th>등록일 · 유효기간</th></tr></thead><tbody>${prods.map((x) => `<tr><td class="sub">${esc(x.product)}</td><td class="sub">${esc(x.brand)}</td><td class="mono sub">${esc(x.reg)}</td><td class="sub">${esc(x.date)}<div class="muted">${esc(x.until)}</div></td></tr>`).join('')}</tbody></table></div>`;
    const state = !det || det.loading ? '<p class="sub"><span class="spin"></span> 회사 이름으로 FDA 기록을 다시 모으는 중… (영업 허가·전체 등록 제품)</p>' : det.err ? `<p class="sub"><b>더 불러오지 못했습니다</b> ${esc(det.err)}</p>` : d && d.note ? `<p class="sub">${esc(d.note)}</p>` : '';
    return `<div class="hm-detail">${state}${d && d.brands.length ? `<p>브랜드: ${d.brands.map((b) => `<span class="pill">${esc(b)}</span>`).join(' ')}</p>` : ''}${ltoTable}${prodTable}${contact}
      <p class="sub">${ext(GL_WEB.ph, 'FDA 조회 화면')} · ${ext(google, '웹 검색')} · 영업 허가의 주 활동이 Importer·Distributor면 수입·유통사, Manufacturer면 현지 제조사입니다. 수입품은 보통 등록 회사가 수입사입니다.</p></div>`;
  }
  // 호주: 리콜 공지(판매처·문제·연락처)와 ABN Lookup 사업자 등록
  const AU_TYPE = {'Undeclared allergen': '알레르기 미표시', 'Microbial contamination': '미생물', 'Foreign matter': '이물', 'Labelling': '표시 오류', 'Packaging fault': '포장 결함', 'Chemical contamination': '화학 오염', 'Biotoxin': '생물독소', 'Other': '기타'};
  function auDetailHtml(t, cur, contact, ext, google) {
    const kpi = `<div class="hm-kpis hm-reg"><div><span>리콜 공지</span><b>${fmt(t.n)}건</b></div><div><span>기간</span><b>${esc(t.first)}${t.first !== t.last ? ' ~ ' + esc(t.last) : ''}</b></div>
      <div><span>판매 지역</span><b>${esc(t.locs.join(', ') || '—')}</b></div><div><span>공지의 연락처</span><b>${t.phone ? esc(t.phone) : '—'}${t.email ? `<div class="sub">${esc(t.email)}</div>` : ''}${t.web ? `<div class="sub">${ext(/^https?:/.test(t.web) ? t.web : 'https://' + t.web, esc(t.web.replace(/^https?:\/\//, '')))}</div>` : ''}</b></div></div>`;
    const table = `<div class="tw"><table class="plain hm-prod"><thead><tr><th>게시일</th><th>제품</th><th>사유 · 문제</th><th>판매처</th><th>공지</th></tr></thead><tbody>${t.recs.map((x) => `<tr><td class="mono">${esc(x.date)}</td><td>${esc(x.product)}${x.origin ? `<div class="sub">원산지 ${esc(x.origin)}</div>` : ''}</td>
      <td class="sub">${x.type ? `<span class="pill">${esc(AU_TYPE[x.type] || x.type)}</span> ` : ''}${esc(x.problem)}</td><td class="sub">${esc(x.sold || x.locs)}</td><td>${ext(x.url, '원문')}</td></tr>`).join('')}</tbody></table></div>`;
    return `<div class="hm-detail">${kpi}${table}${auAbnHtml(t, cur)}${contact}<p class="sub">${ext(GL_WEB.au, 'FSANZ 리콜 공지 목록')} · ${ext(google, '웹 검색')} · 리콜한 회사는 그 제품을 호주에 내놓은 책임 회사입니다. 판매처가 한국·아시아 식료품점이면 그 회사가 한국 식품을 들여와 그 가게들에 넣는 수입·도매상일 가능성이 큽니다.</p></div>`;
  }
  function auAbnHtml(t, cur) {
    const det = (cur.det || {})[t.name], head = '<div class="hm-l">호주 사업자 등록 <span class="muted">· ABN Lookup</span></div>';
    const manual = `<a class="link" href="${esc(GL_WEB.abnSearch + encodeURIComponent(t.name))}" target="_blank" rel="noopener noreferrer">ABN Lookup에서 직접 찾기 ↗</a>`;
    if (!det || det.nokey) return `<div class="ch-blk">${head}${(S.data.api || {}).abn ? abnKeyForm() : '<p class="sub">Apps Script를 새 버전으로 올리면 켜집니다.</p>'}<p class="sub">${manual}</p></div>`;
    if (det.loading) return `<div class="ch-blk">${head}<p class="sub"><span class="spin"></span> 사업자 등록을 찾는 중…</p></div>`;
    if (det.err) return `<div class="ch-blk">${head}<p class="sub"><b>불러오지 못했습니다</b> ${esc(det.err)}</p>${/abn_key/.test(det.code) ? abnKeyForm() : ''}<p class="sub">${manual}</p></div>`;
    const d = det.data, b = d.best;
    const best = b ? `<div class="hm-kpis hm-reg"><div><span>사업자번호(ABN)</span><b class="mono"><a class="link" href="${esc(b.url)}" target="_blank" rel="noopener noreferrer">${esc(b.abn.replace(/(\d{2})(\d{3})(\d{3})(\d{3})/, '$1 $2 $3 $4'))} ↗</a></b></div>
        <div><span>상태</span><b><span class="pill ${b.status === 'Active' ? 'ok' : 'warn'}">${esc(b.status || '—')}</span>${b.since ? `<div class="sub">${esc(b.since)}부터</div>` : ''}</b></div>
        <div><span>법인 종류</span><b>${esc(b.entityType || '—')}${b.acn ? `<div class="sub mono">ACN ${esc(b.acn)}</div>` : ''}</b></div><div><span>주 · 우편번호 · GST</span><b>${esc([b.state, b.postcode].filter(Boolean).join(' ') || '—')}<div class="sub">${b.gst ? 'GST 등록 ' + esc(b.gst) : 'GST 미등록'}</div></b></div></div>
      <p class="sub">등록 이름: <b>${esc(b.name)}</b>${b.businessNames.length ? ` · 등록 상호 ${b.businessNames.map(esc).join(', ')}` : ''}${b.score && b.score < 90 ? ` · <span class="pill warn">이름 일치 ${b.score}점: 같은 회사인지 확인하세요</span>` : ''}</p>` : '<p class="sub">이 이름으로 맞는 사업자를 찾지 못했습니다.</p>';
    const others = (d.names || []).slice(b ? 1 : 0, 6);
    return `<div class="ch-blk">${head}${best}${others.length ? `<details class="more-d"><summary>비슷한 이름 ${others.length}곳</summary><ul class="sub">${others.map((x) => `<li><a class="link mono" href="${esc('https://abr.business.gov.au/ABN/View?abn=' + x.abn)}" target="_blank" rel="noopener noreferrer">${esc(x.abn)}</a> ${esc(x.name)} <span class="muted">${esc([x.type, x.state, x.postcode, x.status].filter(Boolean).join(' · '))} · ${x.score}점</span></li>`).join('')}</ul></details>` : ''}<p class="sub">${manual} · 상태가 Active이고 GST 등록이 있으면 지금 영업 중인 회사입니다.</p></div>`;
  }
  // 담당자·공식 이메일 찾기 순서 (나라별). 한 회사에 15분을 넘기지 않습니다.
  const GL_ASK = {
    tw: ['전화 문구 (중문)', '您好，我們是韓國食品製造商 Lacto Korea，想寄產品資料給貴公司採購窗口，請問採購負責人的 email 是？'],
    jp: ['전화·문의 폼 문구 (일본어)', '韓国の食品メーカー、Lacto Korea と申します。仕入れご担当者様に製品資料をお送りしたく、メールアドレスを教えていただけますでしょうか。'],
    hk: ['전화·WhatsApp 문구 (영어)', 'Hi, this is Lacto Korea, a Korean food manufacturer. Could I have the email of the person in charge of purchasing / imports? We would like to send our product catalogue.'],
    ph: ['전화·Facebook 메시지 문구 (영어)', 'Hi, this is Lacto Korea, a Korean food manufacturer. Could I have the email of your purchasing / import team? We would like to send our product catalogue.'],
    au: ['전화 문구 (영어)', 'Hi, this is Lacto Korea, a Korean food manufacturer. Could I have the email of the person who looks after purchasing or new products? We would like to send our product catalogue.'],
    us: ['전화·문의 폼 문구 (영어)', 'Hi, this is Lacto Korea, a Korean food manufacturer. Could I have the email of the person who looks after purchasing or new products? We would like to send our product catalogue.'],
    nz: ['전화·문의 폼 문구 (영어)', 'Hi, this is Lacto Korea, a Korean food manufacturer. Could I have the email of the person who looks after purchasing or new products? We would like to send our product catalogue.']
  };
  function glContactHtml(src, t) {
    const ext = (href, label) => `<a class="link" href="${esc(href)}" target="_blank" rel="noopener noreferrer">${label} ↗</a>`;
    const g = (q) => 'https://www.google.com/search?q=' + encodeURIComponent(q);
    const qt = (x) => '"' + x + '"';
    const en = glEn(t), enKey = coName(en) || en, local = glLocal(t), main = local || t.name;
    const fb = (x) => ext('https://www.facebook.com/search/pages/?q=' + encodeURIComponent(x), 'Facebook 페이지');
    const people = en ? `${ext('https://app.apollo.io/#/people?qKeywords=' + encodeURIComponent(enKey), 'Apollo에서 사람 찾기')} · ${ext(liSearch(en), 'LinkedIn 회사 → 직원 탭')}${t.nameMt && hasCjk(t.name) ? ' <span class="muted">(번역 이름이라 안 맞으면 공식 사이트의 영문 표기로 다시)</span>' : ''}` : '<span class="muted">영문 이름이 없어 공식 사이트에서 영문 표기를 먼저 확인합니다</span>';
    const digits = String(t.phone || '').replace(/\D/g, '');
    const steps = src === 'tw' ? [
      ['회사 확인', `${t.id ? `${ext(g(qt(t.id)), '통일번호 ' + esc(t.id) + ' 검색')} (대표·주소·전화가 나온 회사 정보 페이지) · ` : ''}${ext(GL_WEB.twReg, '經濟部 商工登記 조회')} <span class="muted">(통일번호를 넣어 영업 중인지)</span>`],
      ['공식 사이트', `${ext(g(qt(main) + ' 官網'), '중문 이름 + 官網')}${en ? ' · ' + ext(g(qt(en)), '영문 이름') : ''}`],
      ['이메일', `${ext(g(qt(main) + ' email OR 信箱 OR 聯絡我們'), '이메일·연락처 페이지')} · ${ext(g('site:104.com.tw ' + qt(main)), '104 인력은행 회사 소개')} · ${fb(main)}`],
      ['담당자', `${people} <span class="muted">· 직함: 採購經理·進口部·Purchasing</span>`],
      ['전화로 묻기', t.phone ? `대표 전화 <b class="mono">${esc(t.phone)}</b>로 구매 담당 이메일을 묻습니다` : '회사 정보 페이지의 대표 전화로 구매 담당 이메일을 묻습니다']
    ] : src === 'jp' ? [
      ['회사 확인', `${ext(g(qt(main) + ' 法人番号'), '법인번호')} · ${ext(g(qt(main) + ' 会社概要'), '会社概要 (주소·대표·사업 내용)')}`],
      ['공식 사이트·문의 폼', `${ext(g(qt(main) + ' お問い合わせ'), '問い合わせ 페이지')} <span class="muted">· 일본 회사는 이메일 대신 문의 폼이 많습니다. 폼에 콜드메일 내용을 ‘仕入れご担当者様’ 앞으로 보냅니다</span>`],
      ['이메일', `${ext(g(qt(main) + ' メール OR mail OR "@"'), '이메일 검색')}`],
      ['담당자', `${people} <span class="muted">· 직함: 仕入·購買·輸入部·商品部</span>`],
      ['전화로 묻기', '会社概要의 대표 전화로 仕入れ担当 이메일을 묻습니다']
    ] : src === 'hk' ? [
      ['회사 확인', `${ext(g(qt(t.name) + ' Hong Kong'), hasCjk(t.name) ? '중문 상호' : '영문 상호')}${t.nameAlt ? ' · ' + ext(g(qt(t.nameAlt)), '중문 상호') : ''}`],
      ['공식 사이트·이메일', `${ext(g(qt(en || t.name) + ' email'), '이메일 검색')} · ${ext(g('site:yp.com.hk ' + qt(enKey || t.name)), '홍콩 옐로페이지')} · ${fb(enKey || main)}`],
      ['담당자', `${people} <span class="muted">· 직함: Purchasing·Procurement·Merchandiser</span>`],
      ['전화·WhatsApp', /^[569]\d{7}$/.test(digits) ? `등록 전화 <b class="mono">${esc(t.phone)}</b>는 휴대전화라 ${ext('https://wa.me/852' + digits, 'WhatsApp으로 묻기')}` : t.phone ? `등록 전화 <b class="mono">${esc(t.phone)}</b>(유선)로 구매 담당 이메일을 묻습니다` : '공식 사이트의 대표 전화로 묻습니다']
    ] : src === 'us' ? [
      ['회사 확인', `${ext(g(qt(enKey || t.name) + (t.city ? ' ' + t.city : '') + (t.state ? ' ' + t.state : '')), '회사명 + 도시 검색')} · ${ext('https://opencorporates.com/companies?q=' + encodeURIComponent(enKey || t.name), 'OpenCorporates 법인 등록')} <span class="muted">(주별 법인 상태·대표자)</span>`],
      ['공식 사이트', `${ext(g(qt(enKey || t.name) + ' importer OR distributor OR wholesale'), '수입·도매 사이트 찾기')} <span class="muted">· Korean·Asian food distributor 라고 소개하는지</span>`],
      ['이메일', `${ext(g(qt(enKey || t.name) + ' email OR "@"'), '이메일 검색')} · ${fb(enKey || t.name)}`],
      ['담당자', `${people} <span class="muted">· 직함: Purchasing·Buyer·Category Manager·Import·Sourcing</span>`],
      ['전화로 묻기', '공식 사이트의 대표 전화로 구매 담당 이메일을 묻습니다 <span class="muted">(미국 서부는 한국보다 17시간 늦음)</span>']
    ] : src === 'nz' ? [
      ['회사 확인', `${t.nzbn ? ext('https://www.nzbn.govt.nz/mynzbn/nzbndetails/' + t.nzbn + '/', 'NZBN 등록 정보') + ' <span class="muted">(영업 상태·업종·이사·때로 웹사이트와 이메일)</span> · ' : ''}${ext(g(qt(enKey || t.name) + ' New Zealand'), '웹 검색')}`],
      ['공식 사이트', `${t.nameAlt ? ext(g(qt(t.nameAlt) + ' New Zealand'), '상호로 찾기') + ' · ' : ''}${ext(g(qt(enKey || t.name) + ' wholesale OR importer OR distributor'), '수입·도매 사이트 찾기')}`],
      ['이메일', `${ext(g(qt(enKey || t.name) + ' email OR "@"'), '이메일 검색')} · ${fb(enKey || t.name)}`],
      ['담당자', `${people} <span class="muted">· 직함: Purchasing·Buyer·Category Manager·Import</span>`],
      ['전화로 묻기', '공식 사이트·NZBN의 대표 전화로 구매 담당 이메일을 묻습니다 <span class="muted">(한국과 시차 +3~4시간)</span>']
    ] : src === 'au' ? [
      ['회사 확인', `위 ABN Lookup(상태 Active·GST 등록) · ${ext(g(qt(enKey || t.name) + ' Australia'), '웹 검색')}`],
      ['공식 사이트', t.web ? `공지에 적힌 ${ext(/^https?:/.test(t.web) ? t.web : 'https://' + t.web, esc(t.web.replace(/^https?:\/\//, '')))} → Contact·About 페이지` : `${ext(g(qt(enKey || t.name) + ' wholesale OR importer OR distributor'), '수입·도매 사이트 찾기')}`],
      ['이메일', `${t.email ? `공지의 <b>${esc(t.email)}</b> (소비자 문의 창구일 수 있음) · ` : ''}${ext(g(qt(enKey || t.name) + ' email OR "@"'), '이메일 검색')}`],
      ['담당자', `${people} <span class="muted">· 직함: Purchasing·Buyer·Category Manager·Import</span>`],
      ['전화로 묻기', t.phone ? `공지의 전화 <b class="mono">${esc(t.phone)}</b>로 구매 담당 이메일을 묻습니다` : '공식 사이트의 대표 전화로 구매 담당 이메일을 묻습니다']
    ] : [
      ['회사 확인', `위 영업 허가(LTO)의 주 활동·주소 · ${ext(g(qt(t.name)), '웹 검색')}`],
      ['이메일', `${ext(g(qt(t.name) + ' email'), '이메일 검색')} · ${fb(enKey || t.name)} <span class="muted">(필리핀 수입·유통사는 Facebook 페이지에 이메일·전화를 많이 둡니다)</span>`],
      ['담당자', `${people} <span class="muted">· 직함: Purchasing·Procurement·Import</span>`],
      ['전화·메시지로 묻기', 'Facebook 페이지 메시지나 대표 전화로 구매 담당 이메일을 묻습니다']
    ];
    const ask = GL_ASK[src];
    return `<div class="ct-box"><div class="hm-l">연락처 찾기 <span class="muted">· 담당자·공식 이메일 · 위에서부터 차례로, 한 회사에 15분까지</span></div>
      <ol class="ct-steps">${steps.map(([k, v]) => `<li><b>${k}</b> ${v}</li>`).join('')}</ol>
      ${ask ? `<p class="sub"><b>${ask[0]}</b> <span class="ct-ask">${esc(ask[1])}</span> <button class="btn btn-sm" type="button" data-act="ct-copy" data-v="${esc(ask[1])}">복사</button></p>` : ''}
      <p class="sub">찾은 이메일은 바이어 탭 ‘이메일 주소’에, 어디서 찾았는지(공식 사이트·Apollo·전화 확인)는 ‘회사소개’ 끝에 적습니다. info@·sales@ 같은 대표 주소면 ‘구매 담당자께 전달 부탁드립니다’ 한 줄을 넣어 보냅니다. 15분 안에 못 찾으면 ‘이메일 못 찾음’으로 적고 다음 회사로 넘어갑니다.</p></div>`;
  }
  async function glSearch() {
    const h = hmState(), src = h.src, cur = h[src];
    const p = {action: 'gl', src, kw: cur.kw};
    if (src === 'tw' || src === 'hk') {
      const extra = cur.custom.split(/[\s,;]+/).map((c) => (src === 'hk' ? c.trim().toUpperCase() : c.replace(/\D/g, ''))).filter((c) => (src === 'hk' ? /^C\d{1,2}[A-H]?$/.test(c) : c.length >= 2 && c.length <= 11));
      p[src === 'hk' ? 'classes' : 'codes'] = [...new Set([...cur.codes, ...extra])].join(',');
    }
    if (src === 'tw' || src === 'jp') p.origin = cur.origin;
    if (src !== 'hk') p.q = cur.q;
    if (src === 'ph' && !cur.q.trim()) return toast('찾을 제품 단어를 넣어 주세요 (예: pancake mix, kimchi)', true);
    if (src === 'hk' && !p.classes && !cur.kw.trim()) return toast('홍콩 등록 수입업자는 수천 곳이라, 수입 분류를 고르거나 회사명 단어를 넣어 주세요', true);
    if (h.loading) return;
    hmStart(cur);
    try {
      cur.res = await apiGet(p);
      cur.sel = new Set(); cur.open = null; cur.det = {};
      if (cur.res.meta && S.data.api) S.data.api.glMeta = Object.assign({}, S.data.api.glMeta, {[src]: cur.res.meta});
    } catch (e) { cur.err = e.message || String(e); cur.errCode = e.code || ''; cur.res = null; }
    hmDone(cur);
  }
  /* 대만 BOFT 출진구 업체 파일(약 100MB zip/csv)을 브라우저에서 줄 단위로 풀어, 시트의 TFDA 수입사 통일번호만 골라 glImport(twco)로 보냅니다.
     zip 은 중앙 디렉터리에서 csv 항목을 찾아 DecompressionStream('deflate-raw')로 풉니다. 칸 순서는 tools/gl_feed.py BOFT_COLS 와 같습니다. */
  const BOFT_COLS = ['統一編號', '廠商英文名稱', '廠商中文名稱', '英文營業地址', '中文營業地址', '代表人', '電話號碼', '傳真號碼', '進口資格', '出口資格', '原始登記日期'];
  function csvRow(s) {
    const out = []; let f = '', q = false;
    for (let i = 0; i < s.length; i++) {
      const c = s[i];
      if (q) { if (c === '"') { if (s[i + 1] === '"') { f += '"'; i++; } else q = false; } else f += c; }
      else if (c === '"') q = true; else if (c === ',') { out.push(f); f = ''; } else f += c;
    }
    out.push(f);
    return out;
  }
  // zip: 끝의 EOCD → 중앙 디렉터리에서 항목 목록 (4GB 이상 zip64 는 안 됨)
  async function zipEntries(file) {
    const tailLen = Math.min(file.size, 65557), tail = new DataView(await file.slice(file.size - tailLen).arrayBuffer());
    let e = -1;
    for (let i = tail.byteLength - 22; i >= 0; i--) if (tail.getUint32(i, true) === 0x06054b50) { e = i; break; }
    if (e < 0) throw new Error('zip 파일이 끝까지 받아지지 않았습니다. 다시 받아 주세요.');
    const cdSize = tail.getUint32(e + 12, true), cdOff = tail.getUint32(e + 16, true);
    if (cdOff === 0xffffffff) throw new Error('이 zip 형식(4GB 이상용)은 풀지 못합니다. 압축을 풀어 넣어 주세요.');
    const cd = new DataView(await file.slice(cdOff, cdOff + cdSize).arrayBuffer()), dec = new TextDecoder(), out = [];
    let p = 0;
    while (p + 46 <= cd.byteLength && cd.getUint32(p, true) === 0x02014b50) {
      const nl = cd.getUint16(p + 28, true), xl = cd.getUint16(p + 30, true), cl = cd.getUint16(p + 32, true);
      out.push({name: dec.decode(new Uint8Array(cd.buffer, cd.byteOffset + p + 46, nl)), method: cd.getUint16(p + 10, true), comp: cd.getUint32(p + 20, true), size: cd.getUint32(p + 24, true), off: cd.getUint32(p + 42, true)});
      p += 46 + nl + xl + cl;
    }
    return out;
  }
  async function zipStream(file, ent) {
    const lh = new DataView(await file.slice(ent.off, ent.off + 30).arrayBuffer());
    if (lh.getUint32(0, true) !== 0x04034b50) throw new Error('zip 파일이 깨졌습니다. 다시 받아 주세요.');
    const start = ent.off + 30 + lh.getUint16(26, true) + lh.getUint16(28, true);
    const stream = file.slice(start, start + ent.comp).stream();
    if (ent.method === 0) return stream;
    if (ent.method !== 8) throw new Error('지원하지 않는 압축 방식입니다. 압축을 풀어 넣어 주세요.');
    if (typeof DecompressionStream === 'undefined') throw new Error('이 브라우저는 압축 파일을 풀지 못합니다. 크롬·엣지 최신판에서 열어 주세요 (BOFT 는 압축을 풀어 csv 를 넣어도 됩니다).');
    return stream.pipeThrough(new DecompressionStream('deflate-raw'));
  }
  async function boftStream(file) {
    const sig = new Uint8Array(await file.slice(0, 4).arrayBuffer());
    if (!(sig[0] === 0x50 && sig[1] === 0x4b)) return {stream: file.stream(), size: file.size};
    const ent = (await zipEntries(file)).find((x) => /\.csv$/i.test(x.name));
    if (!ent) throw new Error('zip 안에 csv 파일이 없습니다. BOFT 수출입업체 파일(companyData.zip)인지 확인해 주세요.');
    return {stream: await zipStream(file, ent), size: ent.size || ent.comp};
  }
  /* 엑셀(.xlsx) 읽기: zip 안의 workbook.xml·sharedStrings.xml·시트 xml 을 DOMParser 로 읽어 시트별 행 배열(글자)로.
     수식 칸은 엑셀이 저장해 둔 값(<v>)을 씁니다. 날짜 서식은 숫자 그대로 둡니다. */
  async function xlsxSheets(file) {
    const ents = await zipEntries(file), by = new Map(ents.map((e) => [e.name, e]));
    const xml = async (n) => { const e = by.get(n); return e ? new DOMParser().parseFromString(await new Response(await zipStream(file, e)).text(), 'application/xml') : null; };
    const all = (node, tag) => [...node.getElementsByTagNameNS('*', tag)];
    const wb = await xml('xl/workbook.xml');
    if (!wb) throw new Error('엑셀(.xlsx) 파일이 아닙니다.');
    const rels = await xml('xl/_rels/workbook.xml.rels'), tgt = {};
    if (rels) all(rels, 'Relationship').forEach((r) => { tgt[r.getAttribute('Id')] = r.getAttribute('Target'); });
    const sst = await xml('xl/sharedStrings.xml'), strs = sst ? all(sst, 'si').map((si) => all(si, 't').filter((t) => t.parentNode.localName !== 'rPh').map((t) => t.textContent).join('')) : [];
    const colOf = (ref) => { let n = 0; for (const ch of String(ref).replace(/\d+$/, '')) n = n * 26 + ch.charCodeAt(0) - 64; return n - 1; };
    const out = [];
    for (const sh of all(wb, 'sheet')) {
      const rid = [...sh.attributes].find((a) => a.localName === 'id' && a.prefix);
      const t = rid && tgt[rid.value];
      if (!t) continue;
      const doc = await xml(t.startsWith('/') ? t.slice(1) : 'xl/' + t.replace(/^\.\//, ''));
      if (!doc) continue;
      const rows = [];
      all(doc, 'row').forEach((row, ri) => {
        const rn = Number(row.getAttribute('r')) || ri + 1, cells = [];
        all(row, 'c').forEach((c, ci) => {
          const ty = c.getAttribute('t'), v = all(c, 'v')[0], ref = c.getAttribute('r');
          const val = ty === 's' ? strs[Number(v && v.textContent)] || '' : ty === 'inlineStr' ? all(c, 't').map((x) => x.textContent).join('') : ty === 'b' ? (v && v.textContent === '1' ? 'TRUE' : 'FALSE') : ty === 'e' ? '' : v ? v.textContent : '';
          cells[ref ? colOf(ref) : ci] = val;
        });
        rows[rn - 1] = Array.from(cells, (x) => (x == null ? '' : String(x)));
      });
      out.push({name: sh.getAttribute('name') || '', rows: Array.from(rows, (r) => r || [])});
    }
    return out;
  }
  // ids 에 든 통일번호의 행만 BOFT_COLS 순서로 돌려줍니다. onProg(읽은 비율, 찾은 수)
  async function boftPick(file, ids, onProg) {
    const {stream, size} = await boftStream(file);
    let read = 0;
    const count = new TransformStream({transform(ch, c) { read += ch.byteLength; c.enqueue(ch); }});
    const reader = stream.pipeThrough(count).pipeThrough(new TextDecoderStream('utf-8')).getReader();
    const found = new Map();
    let ix = null, rows = 0, buf = '', last = 0;
    const line = (l) => {
      if (l.endsWith('\r')) l = l.slice(0, -1);
      if (!ix) {
        const head = csvRow(l.replace(/^﻿/, '')).map((x) => x.trim());
        const miss = BOFT_COLS.filter((c) => !head.includes(c));
        if (miss.length) throw new Error('BOFT 수출입업체 파일이 아닙니다 (없는 칸: ' + miss.join(', ') + '). 위 ‘파일 받기’ 링크의 파일을 넣어 주세요.');
        ix = BOFT_COLS.map((c) => head.indexOf(c));
        return;
      }
      if (!l) return;
      rows++;
      const m = /^"?(\d{8})"?,/.exec(l);
      if (!m || !ids.has(m[1]) || found.has(m[1])) return;
      const r = csvRow(l);
      found.set(m[1], ix.map((i) => String(r[i] == null ? '' : r[i]).trim()));
    };
    for (;;) {
      const {value, done} = await reader.read();
      if (done) break;
      buf += value;
      const parts = buf.split('\n');
      buf = parts.pop();
      parts.forEach(line);
      const now = Date.now();
      if (now - last > 250) { last = now; onProg(size ? Math.min(read / size, 1) : 0, found.size); }
    }
    if (buf) line(buf);
    if (!ix) throw new Error('파일이 비어 있습니다.');
    return {recs: [...found.values()], rows};
  }
  async function twBoftImport(file) {
    const h = hmState();
    if (!file) return;
    if (!(S.data.api && S.data.api.twcoFile)) return toast('Apps Script를 새 버전(16)으로 올리면 BOFT 파일 넣기가 켜집니다', true);
    if (!/\.(zip|csv)$/i.test(file.name)) return toast('BOFT 파일(.zip 또는 .csv)을 골라 주세요', true);
    const st = (msg) => { h.boft.msg = msg; const el = $('#tw-boft-st'); if (el) el.textContent = msg; };
    h.boft = {busy: true, msg: '시트의 대만 수입사 목록을 읽는 중…'}; renderDiscover();
    try {
      const g = await apiGet({action: 'glIds', src: 'tw'});
      const ids = new Set(g.ids);
      st(`파일 읽는 중… (대만 수입사 ${fmt(ids.size)}곳을 찾습니다)`);
      const {recs, rows} = await boftPick(file, ids, (r, n) => st(`파일 읽는 중 ${Math.round(r * 100)}% · 찾은 회사 ${fmt(n)}곳`));
      if (!recs.length) throw new Error(`파일의 ${fmt(rows)}곳 가운데 시트의 대만 수입사가 한 곳도 없습니다. 최신 BOFT 파일인지 확인해 주세요.`);
      st(`찾은 ${fmt(recs.length)}곳을 시트에 넣는 중…`);
      const PART = 2000, n = Math.ceil(recs.length / PART);
      let r = null;
      for (let i = 0; i < n; i++) r = await apiPost({action: 'glImport', src: 'twco', via: 'browser', part: i, last: i === n - 1, total: rows, recs: recs.slice(i * PART, (i + 1) * PART)}, '시트의 ‘_TW 수출입업체(자동)’ 숨김 탭에 들어갔는지 확인해 주세요.');
      if (r && r.meta && S.data.api) S.data.api.glMeta = Object.assign({}, S.data.api.glMeta, {twco: r.meta});
      h.boft = {busy: false, msg: `넣었습니다 · 대만 수입사 ${fmt(ids.size)}곳 중 ${fmt(recs.length)}곳의 공식 영문 상호 (파일 전체 ${fmt(rows)}곳)`};
      toast(`공식 영문 상호 ${fmt(recs.length)}곳을 시트에 넣었습니다`);
      if (h.src === 'tw' && h.tw.res && S.page === 'discover') return glSearch();
    } catch (e) {
      h.boft = {busy: false, msg: '넣지 못했습니다: ' + (e.message || String(e))};
      toast(e.code === 'no_data' ? '먼저 대만 검색을 한 번 해서 대만 자료를 시트에 받아 주세요' : (e.message || String(e)), true);
    }
    if (S.page === 'discover') renderDiscover();
  }
  async function glRefresh() {
    const h = hmState(), src = h.src;
    if (h.refreshing || h.loading) return;
    h.refreshing = true; clearBad(); renderDiscover();
    try {
      const r = await apiPost({action: 'glRefresh', src}, '잠시 뒤 검색해 자료가 받아졌는지 확인해 주세요.');
      S.data.api.glMeta = Object.assign({}, S.data.api.glMeta, {[src]: r.meta});
      toast(`${HM_SRC[src].ko} 자료를 새로 받았습니다 · ${fmt(r.meta.rows)}${src === 'hk' || src === 'nz' ? '곳' : '건'}${src === 'au' && r.meta.notices != null ? ` (본문 읽은 공지 ${fmt(r.meta.notices)}건)` : ''}`);
    } catch (e) { toast(e.message || String(e), e.code !== 'relay'); }
    h.refreshing = false;
    if (S.page === 'discover') renderDiscover();
  }
  async function glDetail(cur, t) {
    if (cur.det[t.name] && !cur.det[t.name].err) return;
    const au = hmState().src === 'au';
    if (au && !(S.data.api || {}).abnKey) { cur.det[t.name] = {nokey: true}; return; }
    cur.det[t.name] = {loading: true};
    try { cur.det[t.name] = {data: await apiGet(au ? {action: 'abn', name: t.name} : {action: 'phCompany', name: t.name})}; } catch (e) { cur.det[t.name] = {err: e.message || String(e), code: e.code || ''}; }
  }
  // 호주 ABN Lookup GUID 넣기: 서버가 시험 조회로 확인한 뒤 스크립트 속성 ABN_GUID 에 저장합니다(화면·시트에는 남지 않음).
  const abnKeyForm = () => `<div class="ch-key"><p class="sub"><b>ABN Lookup GUID(무료)</b>를 한 번 넣으면 팀 화면에서 호주 회사의 사업자 등록(ABN 상태·법인 종류·GST·주·등록 상호)을 바로 확인합니다. GUID는 서버(Apps Script)에만 저장되고 화면·시트에는 보이지 않습니다.</p>
    <details class="more-d"><summary>GUID 받는 법 (신청서 작성 · 이메일로 받음)</summary><ol class="ch-steps">
      <li><a class="link" href="${GL_WEB.abnReg}" target="_blank" rel="noopener noreferrer">ABN Lookup 웹 서비스 약관 ↗</a>을 읽고 <b>Accept</b>를 누릅니다.</li>
      <li>신청서에 이름·회사(Lacto Korea)·이메일·용도(예: verify Australian food importers before contacting them)를 적어 보냅니다.</li>
      <li>검토가 끝나면 이메일로 GUID(8-4-4-4-12 자리)가 옵니다. 복사해 아래 칸에 붙여 넣고 <b>저장</b>을 누릅니다.</li></ol></details>
    <div class="ch-keyrow"><input type="password" class="hm-in ch-keyin" autocomplete="off" spellcheck="false" placeholder="ABN Lookup GUID" aria-label="ABN Lookup GUID"><button class="btn btn-primary btn-sm" type="button" data-act="abn-key">저장</button></div></div>`;
  async function abnSaveKey(el) {
    const box = el.closest('.ch-key'), inp = box && box.querySelector('.ch-keyin'), key = inp ? inp.value.trim() : '';
    if (!key) return toast('GUID를 붙여 넣어 주세요', true);
    el.disabled = true; el.textContent = '확인 중…';
    try {
      await apiPost({action: 'setAbnKey', key}, '잠시 뒤 호주 회사를 다시 열어 확인해 주세요.');
      if (inp) inp.value = '';
      S.data.api.abnKey = true;
      toast('ABN Lookup GUID를 확인하고 저장했습니다');
      const h = hmState(), cur = h.au, t = cur && (cur.view || []).find((x) => x.name === cur.open);
      if (t) { delete cur.det[t.name]; renderDiscover(); await glDetail(cur, t); }
      if (S.page === 'discover') renderDiscover();
    } catch (e) { toast(e.message || String(e), true); el.disabled = false; el.textContent = '저장'; }
  }
  // 후보 탭·바이어 탭에 넣을 내용: 근거(건수·사유·등록 분류·제품)를 note 로, 조회 기간을 period 로
  function glPicked(src, cur, r) {
    const meta = r.meta || {}, today = new Date().toISOString().slice(0, 10);
    const per = src === 'hk' || src === 'nz' ? `${String(meta.fetchedAt || today).slice(0, 10)} 기준` : src === 'ph' ? `${today} 조회` : meta.from ? `${meta.from} ~ ${meta.to}` : '';
    const org = r.origin ? ((GL_ORIGINS[src] || []).find(([v]) => v === r.origin) || [0, r.origin])[1] : '';
    return r.traders.filter((t) => cur.sel.has(t.name)).map((t) => {
      const names = [t.official && t.nameAlt ? '중문 ' + t.nameAlt : src === 'hk' ? t.nameAlt : '', t.nameMt ? '영문(번역) ' + t.nameMt : ''];
      const note = src === 'nz' ? [t.nameAlt ? '상호 ' + t.nameAlt : '', t.id ? 'MPI 등록번호 ' + t.id : '', t.nzbn ? 'NZBN ' + t.nzbn : '', t.expiry ? '등록 만료 ' + t.expiry : ''].filter(Boolean).join(' · ')
        : src === 'hk' ? names.concat([t.id ? '등록번호 ' + t.id : '', t.phone ? '전화 ' + t.phone : '', '수입 분류 ' + t.classes.slice(0, 10).join(' ')]).filter(Boolean).join(' · ')
        : src === 'ph' ? [`FDA 등록 제품 ${t.n}개 (${t.terms.join(', ')})`, t.brands.length ? '브랜드 ' + t.brands.slice(0, 4).join(', ') : '', t.postcode ? 'LTO ' + t.postcode : ''].filter(Boolean).join(' · ')
        : src === 'au' ? auNote(t, cur)
        : src === 'us' ? [`FDA 리콜 ${t.n}건 (최근 ${t.last})`, '제품 ' + t.products.slice(0, 2).map((x) => (x.length > 60 ? x.slice(0, 60) + '…' : x)).join(' / '), t.sold.length ? '판매 지역: ' + (t.sold[0].length > 80 ? t.sold[0].slice(0, 80) + '…' : t.sold[0]) : '', t.address ? '주소 ' + t.address : ''].filter(Boolean).join(' · ')
        : names.concat([`${src === 'tw' ? '부적합' : '위반'} ${t.n}건 (최근 ${t.last})`, '사유 ' + glWhyList(t.recs).join('·'), t.id ? '통일번호 ' + t.id : '', t.phone ? '전화 ' + t.phone : '', '품명 ' + t.products.slice(0, 3).join(', ')]).filter(Boolean).join(' · ');
      return {name: t.name, nameAlt: t.nameAlt || '', address: t.address || '', postcode: src === 'us' ? t.postcode || '' : '', months: '', period: per, origin: org, note,
        codes: src === 'nz' ? [] : src === 'us' ? t.products.slice(0, 3).map((x) => (x.length > 60 ? x.slice(0, 60) + '…' : x)) : src === 'hk' ? t.codes.slice(0, 4).map((c) => c + ' ' + hkLabel(c)) : src === 'tw' ? t.codes.slice(0, 4).map(codeFmt) : src === 'ph' ? t.terms : t.products.slice(0, 3)};
    });
  }
  // 호주 근거 한 줄: 리콜 건수·제품·판매처·공지의 연락처, 그리고 확인한 ABN(상세를 열어 본 회사만)
  function auNote(t, cur) {
    const det = (cur.det || {})[t.name], b = det && det.data && det.data.best;
    return [`리콜 ${t.n}건 (최근 ${t.last})`, '제품 ' + t.products.slice(0, 3).join(', '), t.sold.length ? '판매처: ' + t.sold[0] : t.locs.length ? '판매 지역 ' + t.locs.join(', ') : '',
      t.web ? '웹 ' + t.web : '', t.email ? '공지 이메일 ' + t.email : '', t.phone ? '전화 ' + t.phone : '', b ? `ABN ${b.abn} (${b.status}${b.state ? ', ' + b.state : ''})` : ''].filter(Boolean).join(' · ');
  }

  /* ---------- 팔로우업 ---------- */
  function renderFollowup() {
    const from = setPage('followup');
    const d = S.data, k = d.summary.kpi, sentRows = d.rows.filter((r) => r.c.sent);
    const day = (x) => esc(x.slice(5, 10).replace('-', '/')), reply = (r) => P.REPLY_SALES.includes(r.c.sales), was = S.fuOpen || [];
    const who = (r) => `<div class="fu-main"><div class="fu-top">${tierChip(r.prio)}${nameLink(r)}</div><span class="sub" translate="no">${esc(r.company)} · ${esc(ctKo(r))}</span></div>`;
    const line = (r, main, sub, tag, act) => `<li class="fu-row">${who(r)}<div class="fu-when">${main}${sub ? `<span class="sub">${sub}</span>` : ''}</div><div class="fu-tag">${tag || ''}</div><div class="fu-act">${act || ''}</div></li>`;
    const see = (r, l, why) => `<a class="btn btn-sm" href="${buyerHref(r.id)}" data-act="go" aria-label="${esc(r.name)}, ${why}, ${l}">${l}</a>`;
    const send = (r, l) => `<button class="btn btn-sm" type="button" data-act="fu-one" data-id="${esc(r.id)}" aria-label="${esc(r.name)}에게 ${l}">${l}</button>`;
    const fuRow = (r) => {
      const fu = r.c.fu, two = fu.step === 2, held = fuHeld(r), f = failOf('fu', r.id), w = `${P.md2(fu.win.from)}~${P.md2(fu.win.to)}`;
      const sub = [f ? `<b class="fr-w">${f.unsure ? '보냈는지 확인되지 않음' : '지난번에 보내지 못함'}</b>` : '', f && f.unsure ? '또 보내기 전에 Gmail 보낸편지함에서 먼저 확인하세요' : '', held === '주소 다름' ? '시트 주소와 실제로 보낸 주소가 다릅니다. 맞는 주소를 확인해야 보낼 수 있습니다' : held === 'Gmail 기록 없음' ? '시트에는 보냈다고 적혀 있는데 Gmail에는 없습니다. 확인해야 보낼 수 있습니다' : '', two && !f ? `콜드메일 ${day(r.c.sent.date)}` : '', fu.win.src === 'sheet' && !f ? '보낼 날짜는 시트에 적힌 대로' : ''].filter(Boolean).join(' · ');
      return line(r, `<span>${two ? `1차 팔로우업 ${day(fu.f1)}` : `콜드메일 ${day(r.c.sent.date)}`} · ${fuSince(r).replace(/^1차 보낸 뒤/, '발송 후')}</span>`, sub,
        `<span class="due${fu.state === 'overdue' ? ' due-bad' : fu.state === 'open' ? ' due-now' : ''}">${fu.state === 'upcoming' ? fuIn(fu) : `${fu.step}차`} · ${w}</span>`,
        held ? see(r, '확인하기', held) : !r.canFollow ? '' : f && f.unsure ? gmailFind(r, false, 'Gmail에서 확인', `${r.name}, Gmail에서 확인`) + send(r, `${fu.step}차 다시 보내기`) : send(r, `${fu.step}차 팔로우업 보내기`));
    };
    const sec = (id, title, tone, desc, list, draw) => (list.length ? `<section class="sec t-${tone}" aria-labelledby="${id}"><header><h3 id="${id}">${title}</h3><span class="count">${list.length}</span><p>${desc}</p></header><ul class="fu-l">${list.map(draw).join('')}</ul></section>` : '');
    const fold = (id, title, desc, html) => (html ? `<details class="quiet fu-d" id="${id}"${was.includes(id) ? ' open' : ''}><summary>${title}${desc ? ` <span class="sub">${desc}</span>` : ''}</summary>${html}</details>` : '');
    const due = (k) => sentRows.filter((r) => r.c.fu && r.c.fu.win && r.c.fu.state === k && !reply(r)).sort((a, b) => (a.c.fu.win.from < b.c.fu.win.from ? -1 : a.c.fu.win.from > b.c.fu.win.from ? 1 : 0));
    const rep = d.rows.filter(reply).map((r) => [r, replyInfo(r)]).sort((a, b) => (a[1].day < b[1].day ? 1 : a[1].day > b[1].day ? -1 : 0)), bnc = d.rows.filter((r) => r.c.sales === 'bounced');
    const no = d.rows.filter((r) => ['dnc', 'not_interested'].includes(r.c.sales)), end = sentRows.filter((r) => r.c.fu && r.c.fu.state === 'done' && !reply(r)), liWait = d.rows.filter((r) => r.c.li === 'pending' || r.c.li === 'connected');
    const lists = sec('fu-rep', '회신 옴', 'bad', '받은 메일을 읽고 답장하세요', rep, ([r, i]) => line(r, `<span>${i.day ? `<b>${day(i.day)}</b>에 ` : ''}회신이 왔습니다</span>`, i.what ? `시트 메모: ${esc(i.what)}` : '', i.st && r.c.sales !== 'replied' ? `<span class="pill">${esc(i.st.ko)}</span>` : '', r.c.action !== 'reply' ? '' : gmailOpen(r, 'btn btn-sm', 'Gmail에서 답장', `${r.name}에게 Gmail에서 답장`) || see(r, '확인하기', '회신 옴')))
      + sec('fu-late', '기간 지남', 'bad', due('overdue').some((r) => r.canFollow) ? '늦었지만 지금도 보낼 수 있습니다' : '확인을 마치면 보낼 수 있습니다', due('overdue'), fuRow) + sec('fu-now', '지금 보낼 차례', 'new', due('open').some((r) => r.canFollow) ? '이 기간 안에 보내면 됩니다' : '확인을 마치면 보낼 수 있습니다', due('open'), fuRow) + sec('fu-next', '예정', 'none', '아직 회신을 기다립니다', due('upcoming'), fuRow)
      + sec('fu-bnc', '반송', 'warn', '이 주소로는 더 보내지 않습니다', bnc, (r) => line(r, `<span>${r.c.sent ? `${day(r.c.sent.date)}에 보낸 메일이 돌아왔습니다` : '메일이 돌아왔습니다'}</span>`, '', '', see(r, '확인하기', '반송')));
    const folds = fold('fu-end', `더 보내지 않는 사람 ${fmt(no.length + end.length)}명`, [end.length ? `2차까지 보냄 ${fmt(end.length)}` : '', no.length ? `수신 거부·거래 의사 없음 ${fmt(no.length)}` : ''].filter(Boolean).join(' · '), no.length + end.length ? `<ul class="fu-l">${end.map((r) => line(r, `<span>2차까지 보냄${r.c.fu.f2 ? ` · ${day(r.c.fu.f2)}` : ''}</span>`, '회신이 없어 쉬고 있습니다')).join('')}${no.map((r) => line(r, '<span>이 바이어에게는 메일을 보내지 않습니다</span>', '', `<span class="pill">${esc(P.SALES_BY[r.c.sales].ko)}</span>`)).join('')}</ul>` : '')
      + fold('fu-li', `LinkedIn 1촌 ${fmt(liWait.length)}명`, '짧은 기간에 메일과 겹쳐 연락하지 않게 확인하세요', liWait.length ? `<ul class="fu-l">${liWait.map((r) => line(r, `<span>${r.c.li === 'pending' ? '1촌 수락을 기다립니다' : '1촌으로 연결됐습니다'}</span>`, '', `<span class="pill ${P.LI[r.c.li].tone}">${esc(P.LI[r.c.li].ko)}</span>`)).join('')}</ul>` : '')
      + fold('fu-rule', '팔로우업 기준', '언제 보내고 언제 멈추는지', `<dl class="hp-d fu-k"><div><dt>1차</dt><dd>콜드메일을 보내고 5~7영업일 동안 회신이 없을 때</dd></div><div><dt>2차</dt><dd>1차를 보내고 7~10영업일 동안 회신이 없을 때. 그 뒤에는 더 보내지 않고 쉽니다</dd></div><div><dt>반송</dt><dd>더 보내지 말고 재직과 이메일 주소를 다시 확인합니다</dd></div><div><dt>수신 거부</dt><dd>바로 멈추고 다시 연락하지 않습니다</dd></div><div><dt>영업일</dt><dd>주말만 빼고 셉니다. 공휴일은 빼지 않습니다</dd></div><div><dt>날짜를 바꾸려면</dt><dd>시트의 발송 이력 칸에 “1차 팔로우업 12/08~12/10”처럼 적으면 그 날짜를 씁니다</dd></div><div><dt>Gmail에서 직접 보내면</dt><dd>원래 메일에 답장하거나 콜드메일 3일 뒤 같은 주소로 보낸 메일은 팔로우업으로 셉니다. 다른 곳에서 보냈으면 발송 이력 칸에 “1차 팔로우업 발송 2026-12-08”처럼 적습니다</dd></div></dl>`);
    const none = `<div class="empty"><b>아직 보낸 콜드메일이 없습니다</b><span>콜드메일을 보내면 언제 팔로우업할지 여기에 나옵니다.</span><a class="btn btn-sm btn-primary" href="${k.canSend ? '#/?can=mail' : '#/discover'}">${k.canSend ? '콜드메일 보낼 바이어 보기' : '바이어 발굴하기'}</a></div>`;
    $('#main').innerHTML = `<section class="page-head"><div><h1>팔로우업</h1><p class="lede">회신 <b>${fmt(k.replied)}</b>명, 지금 팔로우업할 바이어 <b>${fmt(k.fuDue)}</b>명, 회신을 기다리는 바이어 <b>${fmt(k.fuWait)}</b>명.</p></div>${gmailSyncHtml()}</section>
      ${sentRows.length || (d.api && !d.api.followup) ? fuBarHtml() : ''}<div class="stack fu-all">${lists || (sentRows.length ? '' : none)}${folds}</div>`;
    restoreY(from, 'followup');
  }

  /* ---------- 점검·보고 ---------- */
  function renderCheck(sub) {
    setPage('check');
    const subs = [['audit', '데이터 점검'], ['log', '작업 로그'], ['report', '사이클 보고']];
    if (!subs.some(([key]) => key === sub)) sub = 'audit';
    $('#main').innerHTML = `<section class="page-head"><div><h1>데이터 점검</h1><p class="lede">시트 데이터 점검(지침 6-2 · 7-1 · 7-2), 메모 시트 작업 로그, 작업 사이클 보고(지침 12).</p></div></section>
      <nav class="segsm" aria-label="데이터 점검" style="justify-self:start">${subs.map(([key, l]) => `<a href="#/check${key === 'audit' ? '' : '/' + key}"${key === sub ? ' aria-current="page"' : ''}>${l}</a>`).join('')}</nav>
      <div id="checkbody">${({audit: auditHtml, log: logHtml, report: reportHtml})[sub]()}</div>`;
    window.scrollTo(0, 0);
  }

  function auditHtml() {
    const d = S.data;
    const secs = d.audit.map((a) => `<section class="sec t-${a.tone || 'none'}"><header><h3>${esc(a.title)}</h3><span class="count ${a.tone === 'bad' ? 'bad' : a.tone === 'warn' ? 'warn' : ''}">${a.items.length}</span></header>
      <p class="sec-desc">${esc(a.desc)}</p><ul class="sec-list">${a.items.map((it) => `<li>${it.ids
        ? it.ids.map((id) => d.byId[id]).map((r) => `${nameLink(r)}<span class="muted">${esc(r.label)} No.${esc(r.no)}</span>`).join('<span class="muted">·</span>') + `<span class="sub" style="flex-basis:100%">${esc(it.text)}</span>`
        : it.id ? `<a class="link" href="${buyerHref(it.id)}" data-act="go">${esc(it.text)}</a>` : esc(it.text)}</li>`).join('')}</ul></section>`).join('');
    const mark = (s, key, part) => {
      const has = key && s.idx[key] != null;
      if (has && !part) return '<span class="mk y" title="열 있음">●</span>';
      if (has || part) return '<span class="mk p" title="다른 열 문구에서 읽음">◐</span>';
      return '<span class="mk n" title="열 없음">○</span>';
    };
    const managed = `<section class="sec"><header><h3>관리 항목 대비 시트 열 (지침 7-1)</h3></header>
      <p class="sec-desc">● 열 있음 · ◐ 다른 열 문구에서 대시보드가 읽음 · ○ 없음. 없는 항목은 열 추가를 제안하고 승인 후 반영합니다.</p>
      <div class="tw"><table class="plain matrix"><thead><tr><th>관리 항목</th>${d.sheets.map((s) => `<th class="m">${esc(s.label)}</th>`).join('')}<th>비고</th></tr></thead><tbody>
      ${P.MANAGED.map(([item, key, note]) => `<tr><td>${esc(item)}</td>${d.sheets.map((s) => `<td class="m">${mark(s, key, !!note && (!key || s.idx[key] != null))}</td>`).join('')}<td class="sub">${esc(note || '')}</td></tr>`).join('')}
      </tbody></table></div></section>`;
    const rules = `<details class="quiet"><summary>우선순위·단계 판정 기준</summary><ul class="sec-list">
      <li>유효 바이어 = LinkedIn 재직 Verified + 이메일 Verified + 주소 있음(개인 메일 포함, 2026-12-24 변경). 1순위 유효·A, 2순위 유효·B, 3순위 재직 확인·이메일 미확보(A·B), 4순위 검증·평가 진행 중, 보류 = C등급·Mismatch·Left·반송·수신 거부·거래 의사 없음·2차 뒤 미회신.</li>
      <li>바이어별 단계는 ① 발굴 → ② 재직 확인 → ③ 적합성 평가 → ④ 이메일 주소 확보 → ⑤ LinkedIn 1촌 → ⑥ 콜드메일 → ⑦ 팔로우업 → ⑧ 회신 순으로, 아직 끝나지 않은 첫 단계를 ‘현재 단계’로 봅니다. 보류는 멈춘 단계를 표시합니다.</li>
      <li>이메일이 없으면(No email·이전 회사·미조회·Unverified) ④는 ‘경로 전환’, ⑤ LinkedIn 1촌이 지금 할 일이 됩니다. 유효 이메일이 있으면 ⑤는 선택입니다.</li>
      <li>콜드메일 발송 완료는 Gmail 보낸편지함 기준입니다. 임시보관함 초안은 발송이 아닙니다. 시트에 “Email Sent”가 있어도 보낸편지함에 없으면 ‘시트·Gmail 불일치’로 따로 표시하고 발송 대상에서 뺍니다. 주소는 받는 쪽 이름의 점(.)·대소문자를 무시하고 맞춥니다.</li>
      <li>Gmail 회신·반송은 시트에 아직 적혀 있지 않아도 판정에 반영합니다. 시트 발송 이력의 “회신 수신·관심·샘플 요청·협의·거래 성사·반송 발생·수신 거부” 문구도 함께 봅니다.</li>
      <li>대시보드에서 보내면 그 행의 발송 이력 칸에만 기록을 붙입니다. 다른 상태를 바꾸려면 구글 시트의 해당 칸을 고친 뒤 새로 불러오세요.</li></ul></details>`;
    return `<div class="two"><div class="stack">${secs || '<div class="empty"><b>발견된 문제가 없습니다</b></div>'}</div><div class="stack">${managed}${rules}</div></div>`;
  }

  function logHtml() {
    const d = S.data, m = d.memo, cr = m.credit;
    const credit = `<section class="sec ${cr && cr.staleAfter ? 't-warn' : ''}"><header><h3>Apollo 크레딧</h3></header><div class="sec-desc" style="padding-bottom:12px">${cr
      ? `메모에 남은 마지막 기록: <b>잔여 ${fmt(cr.left)}</b>${cr.used != null ? ` (그때 ${fmt(cr.used)} 사용)` : ''}, ${esc(cr.date || '날짜 없음')}.${cr.staleAfter ? ` 그 뒤 이메일 열람 기록이 ${cr.staleAfter}개 더 있지만 크레딧은 적혀 있지 않습니다. Apollo에서 현재 잔여량을 확인해 메모에 남겨 주세요(시트 지침 4).` : ''}`
      : '메모 시트에 “잔여 N” 형식의 크레딧 기록이 없습니다.'}</div></section>`;
    const list = m.entries.slice().reverse().map((e) => {
      const long = e.body.length > 260, open = S.memoOpen[e.i];
      return `<li><div class="log-h"><span class="due">${e.date ? esc(e.date) + (e.time ? ' ' + esc(e.time) : '') : '날짜 없음'}</span>${e.title ? `<b>${esc(e.title)}</b>` : ''}</div>
        <p class="log-t${long && !open ? ' clamp' : ''}">${esc(e.body)}</p>${long ? `<button class="morelink" data-act="memo-more" data-i="${e.i}">${open ? '접기' : '펼치기'}</button>` : ''}</li>`;
    }).join('');
    return `<div class="two"><section class="sec"><header><h3>${esc(d.memoName || '메모')} 시트</h3><span class="count">${m.entries.length}</span><p>최신 기록부터</p></header><ul class="log">${list || '<li class="muted">기록이 없습니다.</li>'}</ul></section>
      <aside class="stack">${credit}<section class="sec"><header><h3>메모에 남길 항목 (시트 지침 7)</h3></header><ul class="sec-list">
      <li>작업 일자, 탐색 국가·산업군</li><li>Apollo 검색 필터·키워드</li><li>신규 발굴·교차 검증·중복·부적합 제외 인원</li><li>Apollo 크레딧 사용량·잔여량</li><li>LinkedIn 신청·Gmail 발송 현황</li><li>오류·미완료, 다음 재개 지점</li></ul></section></aside></div>`;
  }

  function reportText() {
    const d = S.data, s = d.summary;
    const issues = d.audit.filter((a) => a.items.length).map((a) => `${a.title} ${a.items.length}건`);
    return [`[락토코리아 바이어 파이프라인 작업 사이클 보고] ${d.today} (KST) · 시트 기준 ${d.fetchedAt || '—'}`]
      .concat(s.report.map((r) => `- ${r.item}: ${r.value}`))
      .concat([`- 우선순위: ${s.matrix.map((p) => `${p.ko} ${p.n}`).join(' · ')} (유효 바이어 ${s.kpi.valid}명)`])
      .concat([`- 현재 단계: ${s.stages.slice(1).filter((x) => x.at).map((x) => `${x.ko} ${x.at}`).join(' · ')}`])
      .concat(d.memo.credit ? [`- Apollo 크레딧 잔여(메모 마지막 기록): ${d.memo.credit.left}${d.memo.credit.staleAfter ? ' — 이후 열람분 미기록' : ''}`] : [])
      .concat(issues.length ? ['- 데이터 점검: ' + issues.join(', ')] : [])
      .join('\n');
  }
  function reportHtml() {
    const rep = S.data.summary.report;
    return `<div class="two"><section class="sec"><header><h3>작업 사이클 보고 (지침 12)</h3><p><button class="btn btn-sm" data-act="copy-report">보고 문구 복사</button></p></header>
      <div class="tw"><table class="plain"><thead><tr><th>항목</th><th style="text-align:right">값</th><th>기준</th></tr></thead><tbody>
      ${rep.map((r) => `<tr><td>${esc(r.item)}</td><td class="n">${fmt(r.value)}</td><td class="sub">${esc(r.basis)}</td></tr>`).join('')}</tbody></table></div></section>
      <aside class="stack"><section class="sec"><header><h3>보고 문구 미리보기</h3></header><pre class="mail" style="margin:12px 16px">${esc(reportText())}</pre></section>
      <section class="sec"><header><h3>시트로 셀 수 없는 항목</h3></header><ul class="sec-list">
      <li>신규 발굴·시트 업데이트 수(이번 사이클): 최초 발굴일·최종 검증일 열이 없어 메모 시트 기록으로 확인</li>
      <li>Apollo 크레딧 사용량: 메모 시트 기록</li><li>LinkedIn 실제 신청 수: 1촌 신청 열이 없는 시트는 발송 이력 문구로만 확인</li></ul></section></aside></div>`;
  }

  /* ---------- 상태 알림 (가상 데이터 · Gmail 연동) ---------- */
  function drawBanner() {
    const e = S.loadErr, t = String(S.data.fetchedAt || '').split(' ')[1] || '', html = (e ? `<div class="banner b-bad" role="alert"><b>새로 불러오지 못했습니다${e.n > 1 ? ` · ${fmt(e.n)}번째` : ''} (${esc(e.at)})</b><span>${esc(e.msg)}${t ? ` 지금 화면은 ${esc(t)}에 읽은 자료입니다.` : ''}${S.sentN ? ` 그 뒤에 보낸 ${fmt(S.sentN)}명은 화면에 반영했습니다.` : ''}</span>${e.detail ? `<details><summary>자세히</summary><span>${esc(e.detail)}</span> <button class="link" type="button" data-act="copy" data-text="${esc(`${e.at} ${e.msg} ${e.detail}`)}">내용 복사</button></details>` : ''}<button class="btn btn-sm" type="button" data-act="reload">다시 시도</button></div>` : '') + bannerHtml();
    $('#banner').innerHTML = html; $('#banner').hidden = !html;
  }
  function bannerHtml() {
    const d = S.data;
    if (d.demo) return `<div class="banner b-demo" role="status"><b>가상 데이터</b><span>개발용 가짜 바이어입니다. 실제 시트·Gmail과 관계없고, 발송 버튼도 실제 메일을 보내지 않습니다.</span></div>`;
    if (!d.gmailOk) {
      const why = d.gmail && d.gmail.error ? `Gmail을 읽지 못했습니다 (${esc(d.gmail.error)}).` : '이 데이터 주소(Apps Script)는 Gmail 대조를 하지 않는 예전 버전입니다.';
      return `<div class="banner b-warn" role="status"><b>Gmail 미연동</b><span>${why} 지금 보이는 발송 표시는 시트 기록 기준(Gmail 확인 전)이고, 대시보드 발송은 꺼져 있습니다.</span></div>`;
    }
    return '';
  }
  function sendBlocked(r) {
    const d = S.data;
    if (!d.gmailOk) return 'Gmail 미연동 상태라 대시보드에서 보낼 수 없습니다.';
    if (!d.api || !d.api.send) return '이 데이터 주소는 발송을 지원하지 않습니다.';
    if (r.freeMail && !d.api.freeMail) return '개인 메일로 보내려면 데이터 서버(Code.gs)를 v38 이상으로 올려야 합니다.';
    if (r.dup) return '이미 보낸 사람입니다. 새로고침하면 보낸 기록이 화면에 나옵니다.';
    if (r.sheetOnly) return '시트엔 발송 기록이 있는데 Gmail 보낸편지함엔 없습니다. 실제 발송 여부를 확인하고 시트를 고친 뒤 보낼 수 있습니다.';
    if (r.prio !== 'p1' && r.prio !== 'p2' && !(r.unv && r.prio === 'p3')) return '대시보드 발송은 1·2순위(유효 바이어 A·B)와 재직 확인된 Unverified 이메일만 합니다.';
    return '';
  }
  // Gmail 대조 시각 + 다시 읽기. 화면이 열려 있으면 10분마다 Gmail을 새로 읽습니다(AUTO_SYNC_MS).
  function gmailSyncHtml() {
    const d = S.data;
    if (!d.gmailOk) return '';
    return `<div class="gm-sync"><span class="sub">${gmSyncT()}</span>
      <button class="btn btn-sm" type="button" data-act="reload">Gmail 다시 읽기</button></div>`;
  }
  function gmSyncT() {
    const at = String(S.data.gmail.checkedAt || ''), t = (at.match(/\d{1,2}:\d{2}/) || [])[0], old = at.slice(0, 10) !== S.data.today;
    return `${t ? `${old ? md(at.slice(0, 10)) + ' ' : ''}<b>${t}</b>에 Gmail 확인` : 'Gmail 확인'} · ${S.loadErr ? '<b class="fr-w">다시 읽지 못했습니다</b>' : '10분마다 자동'}`;
  }
  function fuBlocked(r) {
    const d = S.data, fu = r.c.fu;
    if (!d.gmailOk) return 'Gmail 미연동 상태라 대시보드에서 보낼 수 없습니다.';
    if (!d.api || !d.api.followup) return '이 데이터 주소(Apps Script)는 팔로우업 발송을 지원하지 않는 예전 버전입니다. Code.gs를 새로 붙여 넣고 다시 배포해 주세요.';
    if (r.sentSrc !== 'gmail') return 'Gmail 보낸편지함에서 원래 콜드메일을 확인하지 못해 대시보드에서 팔로우업할 수 없습니다.';
    if (r.dup) return '이미 보낸 사람입니다. 새로고침하면 보낸 기록이 화면에 나옵니다.';
    if (r.addrDiff) return '시트 주소와 실제 보낸 주소가 다릅니다. 시트 주소를 바로잡은 뒤 보낼 수 있습니다.';
    if (!fu || !fu.win) return '2차 팔로우업까지 끝났습니다.';
    if (fu.state === 'upcoming') return '콜드메일을 보낸 지 얼마 안 되어 회신을 조금 더 기다립니다.';
    return '';
  }
  function fuActHtml(r) {
    if (!r.c.fu) return '';
    const why = r.canFollow ? '' : fuBlocked(r);
    return why ? `<p class="sub">${esc(why)}</p>` : '<p class="sub">원래 콜드메일에 이어지는 답장으로 보냅니다.</p>';
  }
  const fuUnsure = (r) => { const f = failOf('fu', r.id); return !!f && !!f.unsure; };
  function fuBarHtml() {
    const d = S.data;
    if (!d.gmailOk) return '';
    const ready = d.rows.filter((r) => r.canFollow && !fuUnsure(r)), n1 = ready.filter((r) => r.fuStep === 1).length, n2 = ready.length - n1, q = d.gmail.quota;
    const old = d.api && !d.api.followup ? '<p class="sub">이 데이터 주소(Apps Script)는 예전 버전이라 팔로우업 발송이 꺼져 있습니다. Code.gs를 새로 붙여 넣고 다시 배포하면 켜집니다.</p>' : '';
    const held = d.rows.filter((r) => (fuHeld(r) && !r.dup) || fuUnsure(r)).length, b = (st, n, main) => `<button class="btn${main ? ' btn-primary' : ''}" type="button" data-act="fu-bulk" data-step="${st}"${n ? '' : ' disabled'}>${st}차 ${fmt(n)}명${n > 1 ? ' 중 고르기' : n ? ' 보내기' : ''}</button>`;
    return `<section class="blk" aria-labelledby="h-fusend"><div class="sendbar fu-bar">
      <div class="sb-t"><h2 id="h-fusend">팔로우업 발송</h2>
        <p>지금 보낼 수 있는 바이어 <b>${fmt(ready.length)}</b>명${held ? ` · 확인이 먼저인 바이어 <b>${fmt(held)}</b>명` : ''}. 원래 메일에 답장으로 보내고, 보낸 날짜를 시트에 적습니다.${q != null ? ` <span data-tip="Gmail 하루 발송 한도. 받는 사람과 참조를 모두 셉니다.">오늘 남은 발송 한도 ${fmt(q)}.</span>` : ''}</p>${old}</div>
      <div class="sb-a">${b(1, n1, n1)}${b(2, n2, !n1 && n2)}</div>${failHtml('fu')}</div></section>`;
  }
  function gmailMailHtml(r) {
    const c = r.c, g = r.gm, first = g && g.sent && g.sent[0];
    if (!c.sent) return '';
    const rows = first
      ? `<dt>보낸 때</dt><dd class="mono">${esc(first.at)} KST</dd><dt>받는 주소</dt><dd>${esc(first.to)}${r.addrDiff ? ` <span class="pill warn">시트 주소 ${esc(r.email)}와 다름</span>` : ''}</dd>
        <dt>제목</dt><dd>${esc(first.subject || '')}</dd>${g.sent.length > 1 ? `<dt>이후</dt><dd>${g.sent.slice(1).map((x) => esc(x.at)).join(' · ')}</dd>` : ''}
        ${g.reply ? `<dt>회신</dt><dd class="mono">${esc(g.reply.at)} · ${esc(g.reply.from)}</dd>` : ''}${g.bounce ? `<dt>반송</dt><dd class="mono">${esc(g.bounce.at)}</dd>` : ''}`
      : `<dt>기록</dt><dd>시트 ${esc(c.sent.date)} ${esc(c.sent.time)} — Gmail 미연동이라 보낸편지함과 대조하지 못했습니다</dd>`;
    const link = first && first.thread ? `${gmailOpen(r, 'btn btn-sm', 'Gmail에서 열기')}<span class="sub">발송 계정으로 로그인된 브라우저에서 열립니다</span>` : '';
    return `<div class="tl-box"><b>${first ? 'Gmail 보낸편지함 기록' : '시트 발송 기록 (확인 전)'}</b><dl class="kv">${rows}</dl>${link ? `<div class="hero-act">${link}</div>` : ''}</div>`;
  }

  /* ---------- 수출 업무 (#/export 수출 정보 · #/export/quote 운임·환율 · #/export/customs 수출 통관 · #/export/cargo 실시간 물류) ----------
     자료는 서버(Code.gs)가 관세청·유니패스·식품안전나라에서 받아 옵니다. 키가 없으면 그 자리에 키 넣는 칸이 나옵니다. */
  const EX_HS = [['190120', '제과용 믹스'], ['190190', '가루 조제품'], ['210690', '조제 식료품'], ['190230', '라면·면류'], ['210390', '소스·장류'], ['200599', '김치·채소']];
  const EX_SUBS = [['info', '', '수출 정보', 'globe'], ['quote', '/quote', '운임·환율', 'coins'], ['customs', '/customs', '수출 통관', 'stamp'], ['cargo', '/cargo', '실시간 물류', 'ship'], ['au', '/au', '호주 식품 규제', 'scale']];
  const exSubs = () => EX_SUBS.filter(([k]) => k !== 'quote' || exMeta().quote); // 서버가 v35 이상일 때만
  // 수출 정보 안의 세 화면. 나라별 수입·통관 문제는 서버가 v30 이상일 때만
  const EX_VIEWS = [['', '한국 수출', 'chart'], ['market', '나라별 수입', 'globe'], ['cases', '통관 문제', 'alert']];
  const EX_LEDE = {au: '제품 하나를 원재료부터 수입검사까지 호주 법령 원문과 맞춰 봅니다.', auing: '한글 원재료명을 붙여 넣으면 호주에서 쓸 수 있는지 보고, 라벨에 적을 영어 문구로 바꿉니다.', auclaim: '저지방, 단백질 함유처럼 포장에 내세우는 말을 써도 되는지 봅니다.', auhsr: '호주 식품 앞면에 붙는 별점을 정부 공식 계산기와 같은 계산식으로 셉니다.', aupack: '포장 크기를 넣으면 내용량 글자를 몇 mm로 적어야 하는지 나옵니다.', aucheck: '호주 통관에서 무엇을 얼마나 검사하고, 한국산이 왜 떨어졌는지 봅니다.', origin: '호주에서 팔 제품의 원산지 라벨을 고르면 호주 정부 도구가 만든 원본 파일을 받습니다.', nip: '배합비를 넣으면 호주·뉴질랜드 정부 계산기와 같은 영양정보표가 나옵니다.', price: '원가와 운임을 넣어 EXW·FOB·CFR·CIF 단가를 정합니다.', retail: '현지 소비자가에서 세금, 마진, 관세, 운임을 빼서 목표 FOB를 구합니다.', docs: '상업송장과 포장명세서를 예시를 보며 작성합니다.', label: '나라별 라벨에 무엇을 적는지 공식 예시로 보고, 규정이 바뀌면 알려 줍니다.', info: '품목마다 어느 나라에 시장이 있는지 보고, 그 나라의 바이어를 찾습니다.', quote: '견적에 쓸 환율과 부산발 컨테이너 운임을 확인합니다.', customs: '수출신고번호로 수리·선적·출항을 확인하고, 적재 기한을 놓치지 않게 챙깁니다.', cargo: '저장한 수출 건과 화물의 위치·통관 단계를 한 화면에서 봅니다.', calc: '박스 크기와 수량으로 CBM과 컨테이너 적재량을 계산합니다.'};
  const EX_HELP = `<section><h3>수출 업무</h3><dl class="hp-d">
          <div><dt>HS 코드</dt><dd>관세청 품목 번호. 6자리까지는 전 세계가 같고, 10자리는 한국 기준입니다.</dd></div>
          <div><dt>수출신고 수리</dt><dd>세관이 수출을 허락한 때. 이 날부터 30일이 적재의무기한입니다.</dd></div>
          <div><dt>적재의무기한</dt><dd>물건을 배나 비행기에 실어야 하는 마지막 날. 늦어질 것 같으면 세관에 기간 연장을 신청합니다.</dd></div>
          <div><dt>B/L 번호</dt><dd>선하증권 번호. 선사가 준 것이 마스터(M), 포워더가 준 것이 하우스(H)입니다.</dd></div>
          <div><dt>화물관리번호</dt><dd>한국에 들어온 화물에 세관이 붙이는 15~19자리 번호. B/L 번호를 모를 때 씁니다.</dd></div>
          <div><dt>한국 수출액</dt><dd>그 품목을 한국 회사들이 그 나라로 내보낸 금액을 모두 더한 값(관세청, FOB 기준 US$). 우리 회사 실적이 아니라 시장 크기입니다.</dd></div>
          <div><dt>나라별 수입액</dt><dd>그 나라 세관이 UN에 보고한 1년 치 수입액(UN Comtrade). 전 세계에서 사들인 금액이라 시장 크기를 봅니다. 운임·보험료가 들어간 값이 많아 한국 수출액과 딱 맞지는 않습니다.</dd></div>
          <div><dt>한국산 비중</dt><dd>그 나라 수입액 가운데 한국에서 온 것의 비율.</dd></div>
          <div><dt>통관 문제 사례</dt><dd>해외에서 통관 거부·폐기·리콜된 식품 기록(aT). 모든 나라 제품이 들어 있고, 한국산은 따로 모아 보여 줍니다.</dd></div>
          <div><dt>우리 바이어</dt><dd>바이어 시트에 있는 회사 수. 나라를 누르면 회사 이름과 진행 상태가 나옵니다.</dd></div>
          <div><dt>전년 대비</dt><dd>고른 기간을 지난해 같은 달들과 비교한 비율. 지난해가 US$1만 미만이면 ‘소액’으로 두고 비교하지 않습니다.</dd></div>
          <div><dt>기준율 · 받을 때</dt><dd>기준율은 은행 환율의 기준값, ‘받을 때’는 외화 대금을 원화로 바꿀 때 받는 값(전신환 매입률, TTB)입니다. 한국수출입은행이 영업일마다 고시합니다.</dd></div>
          <div><dt>부산발 해상 운임</dt><dd>한국해양진흥공사 KCCI. 부산에서 나가는 40피트 컨테이너 1대의 이번 주 시세(SPOT)입니다. 유류·통화 할증료는 들어 있고 THC·서류비 같은 항만 비용은 빠져 있어, 포워더 견적과는 다를 수 있습니다.</dd></div>
          <div><dt>닝보(선행)</dt><dd>중국 닝보발 운임지수(NCFI)의 앞주 대비 변동. 최근 2년(2024.12~2026.12) 동안 다음 주 KCCI와 같은 방향으로 움직인 주가 종합지수 87%, 항로별 79~84%였습니다. 참고 신호이고 예측값은 아닙니다.</dd></div>
          <div><dt>EXW · FOB · CFR · CIF</dt><dd>EXW는 공장에서 넘기는 값, FOB는 부산항 배에 싣는 데까지, CFR(CNF)은 도착항까지 해상운임을 더한 값, CIF는 거기에 적하보험료까지 더한 값입니다.</dd></div>
          <div><dt>국내 비용</dt><dd>내륙운송·THC·서류비처럼 부산항까지 드는 비용. ‘따로 더함’이면 CFR·CIF에 더하고 EXW는 내륙운송비만 뺍니다. ‘공급가에 포함’이면 CFR은 FOB + 해상운임이고, EXW는 국내 비용을 모두 뺀 값입니다.</dd></div>
          <div><dt>증감 색</dt><dd>파랑은 늘어남, 빨강은 줄어듦, 회색은 그대로입니다.</dd></div>
          <div><dt>CBM · R/T</dt><dd>CBM은 부피(가로×세로×높이, m³). 소수 넷째 자리까지 쓰고 그 아래는 올립니다. R/T는 혼적(LCL) 운임을 매기는 단위로, CBM과 톤 가운데 큰 쪽입니다.</dd></div>
          <div><dt>수출신고 평균 운임</dt><dd>수출신고서에 실제로 적힌 해상 운임을 관세청이 달마다 평균 낸 값(40피트 1대).</dd></div>
          <div><dt>위험지수 RI</dt><dd>한국무역보험공사(K-SURE)가 나라와 업종마다 매기는 값. RI1부터 RI5까지이고 숫자가 클수록 대금 회수에 주의합니다.</dd></div>
          <div><dt>수출 요건</dt><dd>수출신고 때 세관이 다른 법령의 허가·승인 서류를 확인하는 품목인지(세관장확인대상). 여기에 없어도 바이어 나라의 수입 요건은 따로 확인합니다.</dd></div></dl></section>
        `;
  const exState = () => S.ex || (S.ex = {hs: /^\d{4,10}$/.test(store.get('lkp-ex-hs')) ? store.get('lkp-ex-hs') : '190120', per: [3, 6, 12].includes(Number(store.get('lkp-ex-per'))) ? Number(store.get('lkp-ex-per')) : 12,
    sel: '', sort: 'u', dir: 'desc', all: false, view: '', trade: {}, market: {}, from: {}, q: {}, fxAll: false, cases: null, caseErr: '', krAll: false, krMore: false, hq: '', hsRows: null, hsErr: '', ships: null, shipErr: '', open: '', tab: {info: 'all', customs: 'all', cargo: 'live'}, found: {}, form: {no: '', bl: '', yy: '', mode: 'bl', mt: ''}, food: {q: ''}, fresh: new Set(), busy: {}});
  const exMeta = () => (S.data.api && S.data.api.expMeta) || {};
  const exOn = () => !!(S.data.api && S.data.api.exp);
  const hsDot = (c) => String(c).replace(/^(\d{4})(\d{2})(\d{4})$/, '$1.$2-$3').replace(/^(\d{4})(\d{2})$/, '$1.$2');
  const exUsd = (n) => { const a = Math.abs(n); return 'US$' + (a >= 1e9 ? (n / 1e9).toFixed(2) + 'B' : a >= 1e7 ? (n / 1e6).toFixed(1) + 'M' : a >= 1e6 ? (n / 1e6).toFixed(2) + 'M' : a >= 1e3 ? fmt(Math.round(n / 1e3)) + 'K' : fmt(Math.round(n))); };
  const exTon = (kg) => (kg >= 1e6 ? fmt(Math.round(kg / 1e3)) : kg >= 1e3 ? (kg / 1e3).toFixed(1) : (kg / 1e3).toFixed(2));
  const ym = (m) => { const [y, o] = String(m).split('-'); return `${y}년 ${Number(o)}월`; };
  const mdT = (v) => { const s = String(v || ''); return s.length < 10 ? '' : Number(s.slice(5, 7)) + '/' + Number(s.slice(8, 10)) + (s.length > 10 ? ' ' + s.slice(11, 16) : ''); };
  let exKo = null;
  const EX_KO = {AU: '호주', AE: 'UAE', HK: '홍콩', MO: '마카오', BA: '보스니아', CD: '콩고민주공화국'};
  const koCountry = (c, n) => { if (EX_KO[c]) return EX_KO[c]; try { exKo = exKo || new Intl.DisplayNames(['ko'], {type: 'region'}); const v = exKo.of(c); return v && v !== c ? v : n || c; } catch (e) { return n || c; } };
  const ccFlag = (c) => FLAG[String(c).toLowerCase()] || bandFlag(c, koCountry(c)) || `<span class="cc" aria-hidden="true">${esc(c)}</span>`;
  // 우리 바이어: 나라(ISO) → 회사별 담당자 줄과 파이프라인에서 찾을 단어
  function exBuyers() {
    const d = S.data;
    if (d._exBuyers) return d._exBuyers;
    const m = new Map();
    d.rows.forEach((r) => { const c = P.ktCountry(r.country), k = String(r.company || '').trim().toLowerCase(); if (!/^[A-Z]{2}$/.test(c) || !k) return; const e = m.get(c) || {cos: new Map(), q: r.country}, o = e.cos.get(k) || {name: r.company, rows: []}; o.rows.push(r); e.cos.set(k, o); m.set(c, e); });
    // 회신한 곳 → 최근에 보낸 곳 → 아직 안 보낸 곳(점수 높은 순)
    m.forEach((e) => { e.list = [...e.cos.values()].map(exCoStat).sort((a, b) => b.o - a.o || (a.at < b.at ? 1 : a.at > b.at ? -1 : 0) || b.sc - a.sc); });
    return (d._exBuyers = m);
  }
  function exCoStat(co) {
    const rep = co.rows.find((r) => P.REPLY_SALES.includes(r.c.sales)), sent = co.rows.filter((r) => r.c.sent).sort((a, b) => (sentKey(a) < sentKey(b) ? 1 : -1))[0], best = co.rows.slice().sort((a, b) => (b.score || 0) - (a.score || 0))[0], r = rep || sent || best;
    return {name: co.name, n: co.rows.filter((q) => q.name).length, r, o: rep ? 2 : sent ? 1 : 0, at: sent ? sentKey(sent) : '', sc: best.score || 0, bdg: rep ? '<span class="bdg x-ok">회신</span>' : sent ? `<span class="bdg b-now">${md(sent.c.sent.date)} 발송</span>` : '<span class="bdg">발송 전</span>'};
  }
  const exCos = () => { const m = new Map(); S.data.rows.forEach((r) => { if (r.company && !m.has(r.company)) m.set(r.company, P.ktCountry(r.country)); }); return m; };

  /* 수출 실적 계산: 최근 per 개월과 지난해 같은 기간 */
  const EX_TINY = 1e4;
  function exModel(t, per) {
    const n = t.months.length, add = (a, f, to) => { let s = 0; for (let i = f; i < to; i++) s += a[i] || 0; return s; }, B = exBuyers();
    const rows = t.rows.map((r) => { const u = add(r.u, n - per, n), k = add(r.k, n - per, n), pu = add(r.u, n - per - 12, n - 12), pk = add(r.k, n - per - 12, n - 12), b = B.get(r.c);
      // 지난해 실적이 너무 작으면 몇십 배로 튀어 순위를 흐리므로 비교하지 않습니다
      return {c: r.c, n: koCountry(r.c, r.n), u, k, pu, pk, price: k ? u / k : null, yoy: pu >= EX_TINY ? (u - pu) / pu : null, tiny: pu > 0 && pu < EX_TINY, buyers: b ? b.cos.size : 0, cos: b ? b.list : [], bq: b ? b.q : '', su: r.u, sk: r.k}; });
    const live = rows.filter((r) => r.u > 0), tot = {u: 0, k: 0, pu: 0, pk: 0};
    rows.forEach((r) => { tot.u += r.u; tot.k += r.k; tot.pu += r.pu; tot.pk += r.pk; });
    live.forEach((r) => { r.share = tot.u ? r.u / tot.u : 0; });
    return {rows: live, tot, months: t.months, per, asOf: t.asOf, months12: t.months.slice(-12)};
  }
  const yoyTb = (v, big, tiny) => (v == null ? `<span class="tb" title="${tiny ? '지난해 같은 기간이 US$1만 미만이라 비교하지 않습니다' : '지난해 같은 기간 실적이 없어 비교하지 않습니다'}">${tiny ? '소액' : big ? '비교 없음' : '새로 생김'}</span>` : trendTb(Math.abs(v) < 0.0005 ? 0 : v, Math.abs(v) < 0.0005 ? '0%' : Math.abs(v) >= 10 ? '10배 넘음' : Math.abs(v * 100).toFixed(Math.abs(v) < 0.1 ? 1 : 0) + '%', '지난해 같은 기간 대비', Math.abs(v) < 0.0005 ? '그대로' : v > 0 ? '늘어남' : '줄어듦'));

  async function exLoadTrade(force) {
    const x = exState(), hs = x.hs, t = x.trade[hs];
    if (!exMeta().trade || (t && (t.loading || (t.data && !force) || (t.err && !force)))) return;
    x.trade[hs] = {loading: true, data: t && t.data};
    if (force) exDraw();
    try { x.trade[hs] = {data: await apiGet({action: 'trade', hs})}; } catch (e) { x.trade[hs] = {err: e.message || String(e), code: e.code || ''}; }
    if (S.page === 'export' && x.sub === 'info' && x.hs === hs) exDraw();
  }
  // 나라별 수입(UN Comtrade)은 6자리까지만 있어 10자리 품목은 앞 6자리로 봅니다
  const exHs6 = () => exState().hs.slice(0, 6);
  async function exLoadMarket(force) {
    const x = exState(), hs = exHs6(), t = x.market[hs];
    if (t && (t.loading || ((t.data || t.err) && !force))) return;
    x.market[hs] = {loading: true};
    if (force) exDraw();
    try { x.market[hs] = {data: await apiGet({action: 'market', hs})}; } catch (e) { x.market[hs] = {err: e.message || String(e), code: e.code || ''}; }
    if (S.page === 'export' && x.sub === 'info' && x.view === 'market' && exHs6() === hs) { exLoadFrom(); exDraw(); }
  }
  // 고른 나라가 어디서 사 오는지
  async function exLoadFrom(force) {
    const x = exState(), hs = exHs6(), t = x.market[hs]; if (x.view !== 'market' || !x.sel || !t || !t.data) return;
    const r = exMktModel(t.data).rows.find((q) => q.c === x.sel); if (!r) return;
    const k = hs + r.c + r.y, f = x.from[k]; if (f && (f.loading || f.data || (f.err && !force))) return;
    x.from[k] = {loading: true};
    try { x.from[k] = {data: await apiGet({action: 'market', hs, ctry: r.c, y: r.y})}; } catch (e) { x.from[k] = {err: e.message || String(e)}; }
    if (S.page === 'export' && x.view === 'market' && x.sel === r.c && exHs6() === hs) exDraw();
  }
  async function exLoadCases(force) {
    const x = exState(); if (x.cases || x.caseBusy || (x.caseErr && !force)) return;
    x.caseBusy = true; x.caseErr = '';
    try { x.cases = await apiGet({action: 'caseFile'}); } catch (e) { x.caseErr = e.message || String(e); }
    x.caseBusy = false;
    if (S.page === 'export' && (x.sub === 'info' || x.label)) exDraw();
    if (S.page === 'buyer') cusPaint();
  }
  async function exLoadHs() {
    const x = exState();
    if (x.hsRows || x.hsBusy) return;
    x.hsBusy = true; x.hsErr = '';
    try { const r = await apiGet({action: 'hsFile'}); x.hsRows = r.rows; x.hsYear = r.year; x.hsBy = new Map(r.rows.map((a) => [a[0], a])); } catch (e) { x.hsErr = e.message || String(e); }
    x.hsBusy = false; exHsDraw();
    if (S.page === 'export' && x.sub === 'info' && !EX_HS.some(([c]) => c === x.hs)) exDraw();
  }
  // 상위 단계 이름을 붙여 '기타'만 보이지 않게
  function exHsPath(code) {
    const by = exState().hsBy, out = [];
    if (!by) return '';
    for (const n of [7, 8, 9, 10]) { const r = n <= code.length && by.get(code.slice(0, n)); const n1 = r && r[1].replace(/\([\u4e00-\u9fff]+\)/g, ''); if (n1 && out[out.length - 1] !== n1) out.push(n1); }
    return out.join(' › ');
  }
  function exHsName(code) {
    const p = EX_HS.find(([c]) => c === code); if (p) return p[1];
    const path = exHsPath(code); if (path) return path;
    const near = EX_HS.find(([c]) => code.indexOf(c) === 0); return near ? near[1] : `HS ${hsDot(code)}`;
  }
  // 부호표(식품 1~24류)에 있는 코드인지: true 있음, false 없음, 'wait' 여는 중, 'err' 부호표를 못 엶
  const exHsKnown = (c) => { const x = exState(); return EX_HS.some(([k]) => k === c) || (x.hsRows ? x.hsRows.some((r) => r[0].length === 10 && r[0].indexOf(c) === 0) : x.hsErr ? 'err' : 'wait'); };
  const exHsNo = (c) => (Number(String(c).slice(0, 2)) >= 1 && Number(String(c).slice(0, 2)) <= 24 ? `${hsDot(c)}는 관세청 부호표에 없는 코드입니다.` : `${hsDot(c)}는 이 화면의 부호표(식품 1~24류)에 없는 코드입니다.`);
  // 숫자는 앞자리, 글자는 한글·영문 품명에서 찾습니다. 이름이 정확히 같은 것부터
  function exHsFind(q) {
    const x = exState(), s = q.trim().toLowerCase(), num = s.replace(/[.\-\s]/g, '');
    if (!x.hsRows || !s) return [];
    if (/^\d{2,10}$/.test(num)) return x.hsRows.filter((r) => r[0].length === 10 && r[0].indexOf(num) === 0);
    const ws = s.split(/\s+/);
    return x.hsRows.filter((r) => { if (r[0].length !== 10) return false; const h = (exHsPath(r[0]) + ' ' + r[2] + ' ' + (r[3] || '')).toLowerCase(); return ws.every((w) => h.includes(w)); })
      .map((r) => { const n = r[1].toLowerCase(), ch = Number(r[0].slice(0, 2)); return [r, (n === s ? 0 : n.indexOf(s) === 0 ? 1 : n.includes(s) ? 2 : 3) + (ch >= 16 && ch <= 22 ? 0 : 2.5)]; }).sort((a, b) => a[1] - b[1] || (a[0][0] < b[0][0] ? -1 : 1)).map((a) => a[0]);
  }
  function exHsResHtml() {
    const x = exState(), q = x.hq.trim(), num = q.replace(/[.\-\s]/g, '');
    if (!q && !exRecent().length) return '';
    if (x.hsErr) return `<p class="nil">HS 부호표를 불러오지 못했습니다. ${esc(x.hsErr)} <button type="button" class="link" data-act="ex-hsload">다시 시도</button></p>`;
    if (!x.hsRows) return '<p class="nil"><span class="spin"></span> 관세청 HS 부호표를 여는 중…</p>';
    const list = exHsFind(q), shown = list.slice(0, 8), exact = /^\d{4}$|^\d{6}$/.test(num) ? num : '';
    const line = (code, name, sub) => `<li><button type="button" class="xh-go" data-act="ex-hs" data-c="${code}"><span class="mono">${hsDot(code)}</span><span class="xh-n"><b>${esc(name)}</b>${sub ? `<small>${esc(sub)}</small>` : ''}</span><span class="xh-a">수출 실적${icon('chev')}</span></button><button type="button" class="xh-cp" data-act="ex-copy" data-text="${code}" aria-label="${hsDot(code)} 복사" title="코드 복사">${icon('copy')}</button></li>`;
    if (!q) return `<p class="xh-f xh-r">최근 본 품목</p><ul class="xh">${exRecent().map((c) => line(c, exHsName(c), '')).join('')}</ul>`;
    if (exact && exHsKnown(exact) === false) return `<div class="nil"><p>${exHsNo(exact)} 숫자를 확인해 주세요.</p><button type="button" class="btn btn-sm" data-act="ex-hs" data-c="${exact}">그래도 열기</button></div>`;
    if (!shown.length && !exact) return `<p class="nil">‘${esc(q)}’에 맞는 품목이 없습니다. 더 짧은 단어(예: 면, 소스, 김치)나 코드 앞자리(예: 1901)로 찾아 보세요.</p>`;
    return `<ul class="xh">${exact ? line(exact, EX_HS.some(([c]) => c === exact) ? exHsName(exact) : `${hsDot(exact)} 전체`, `${exact.length}자리로 묶어 보기`) : ''}${shown.map((r) => line(r[0], exHsPath(r[0]), r[2])).join('')}</ul>${list.length > shown.length ? `<p class="xh-f">${fmt(list.length)}개 중 ${shown.length}개 · 단어를 더 넣으면 좁혀집니다</p>` : ''}`;
  }
  function exHsDraw() { const el = $('#ex-hres'); if (!el) return; el.innerHTML = exHsResHtml(); el.hidden = !el.innerHTML || !(exState().hq.trim() || exState().hqOn); const i = $('#ex-hq'); if (i) i.setAttribute('aria-expanded', String(!el.hidden)); }

  const exRecentAll = () => { try { const l = JSON.parse(store.get('lkp-ex-recent') || '[]'); return Array.isArray(l) ? l.filter((c) => /^\d{4,10}$/.test(c)) : []; } catch (e) { return []; } };
  const exRecent = () => exRecentAll().filter((c) => c !== exState().hs).slice(0, 5);
  const exSeen = (c) => { if (!EX_HS.some(([k]) => k === c)) store.set('lkp-ex-recent', JSON.stringify([c].concat(exRecentAll().filter((k) => k !== c)).slice(0, 6))); };

  /* 인증키 넣는 칸 */
  const FOOD_PAGE = 'https://www.foodsafetykorea.go.kr/api/openApiInfo.do?menu_grp=MENU_GRP31&menu_no=661&show_cnt=10&start_idx=1&svc_no=I1020';
  const EXIM_PAGE = 'https://www.koreaexim.go.kr/ir/HPHKIR020M01?apino=2&viewtype=C&searchselect=&searchword=';
  const EX_KEY = {
    fx: {t: '한국수출입은행 환율 연결', url: EXIM_PAGE, src: '한국수출입은행', steps: () => [`<a class="link" href="${EXIM_PAGE}" target="_blank" rel="noopener noreferrer">현재환율 API ↗</a>에서 <b>인증키 발급신청</b>을 누르고 신청합니다.`, '나온 <b>인증키</b>를 복사해 아래에 붙여 넣습니다.']},
    trade: {t: '관세청 수출입실적 연결', url: 'https://www.data.go.kr/data/15100475/openapi.do', src: '공공데이터포털', steps: () => ['공공데이터포털에 로그인합니다.', `<a class="link" href="https://www.data.go.kr/data/15100475/openapi.do" target="_blank" rel="noopener noreferrer">관세청_품목별 국가별 수출입실적 ↗</a>에서 <b>활용신청</b>을 누릅니다. 바로 승인되고, 반영까지 최대 1시간 걸립니다.`, '마이페이지에서 <b>일반 인증키</b>를 복사해 아래에 붙여 넣습니다.']},
    decl: {t: '유니패스 수출이행내역 연결', url: 'https://unipass.customs.go.kr', src: '유니패스', steps: () => ['<a class="link" href="https://unipass.customs.go.kr" target="_blank" rel="noopener noreferrer">유니패스 ↗</a>에 로그인합니다.', 'My메뉴 → 서비스관리 → <b>OpenAPI 사용관리</b>에서 ‘수출신고번호별 수출이행 내역’을 신청합니다.', '나온 <b>인증키</b>를 복사해 아래에 붙여 넣습니다. 유니패스 키는 API마다 따로 나옵니다.']},
    cargo: {t: '유니패스 화물통관진행정보 연결', url: 'https://unipass.customs.go.kr', src: '유니패스', steps: () => ['<a class="link" href="https://unipass.customs.go.kr" target="_blank" rel="noopener noreferrer">유니패스 ↗</a>에 로그인합니다.', 'My메뉴 → 서비스관리 → <b>OpenAPI 사용관리</b>에서 ‘화물통관 진행정보’를 신청합니다.', '나온 <b>인증키</b>를 복사해 아래에 붙여 넣습니다. 수출이행내역 키와는 다른 키입니다.']},
    food: {t: '식품안전나라 연결', url: FOOD_PAGE, src: '식품안전나라', steps: () => [`<a class="link" href="${FOOD_PAGE}" target="_blank" rel="noopener noreferrer">식품원재료 정보 ↗</a> 페이지에서 로그인하고 <b>OpenAPI 이용신청</b>을 누릅니다. 신청하면 바로 승인됩니다.`, '인증키 관리 → <b>인증키 신청 현황</b>에서 인증키를 복사해 아래에 붙여 넣습니다.']}
  };
  function exKeyHtml(w, mini) {
    const k = EX_KEY[w], x = exState();
    return `<form class="xk${mini ? ' mini' : ''}" data-exkey="${w}" autocomplete="off"><div class="xk-h">${mini ? '' : `<span class="ask-mark" aria-hidden="true">${icon('key')}</span>`}<div><h3>${k.t}</h3><p class="sub">무료 · 한 번만 넣으면 팀 모두가 씁니다 · 키는 서버에만 저장</p></div></div>
      <ol class="xk-s">${k.steps().map((s) => `<li>${s}</li>`).join('')}</ol>
      <label class="xk-l" for="ex-key-${w}">${k.src} 인증키</label><div class="ch-keyrow"><input id="ex-key-${w}" type="password" class="hm-in" autocomplete="off" spellcheck="false" placeholder="인증키 붙여 넣기" aria-describedby="ex-key-e-${w}"><button class="btn btn-primary" type="submit"${x.busy['key-' + w] ? ' disabled' : ''}>${x.busy['key-' + w] ? '<span class="spin"></span> 확인 중' : '확인하고 저장'}</button></div>
      <p class="xe" id="ex-key-e-${w}" role="alert"></p></form>`;
  }
  async function exSaveKey(form) {
    const w = form.dataset.exkey, inp = form.querySelector('input'), err = form.querySelector('.xe'), btn = form.querySelector('button[type=submit]'), key = inp.value.trim();
    if (!key) { err.textContent = '인증키를 붙여 넣어 주세요.'; inp.focus(); return; }
    err.textContent = ''; btn.disabled = true; btn.innerHTML = '<span class="spin"></span> 확인 중';
    try {
      const r = await apiPost({action: 'setExpKey', which: w, key}, '잠시 뒤 다시 열어 확인해 주세요.');
      S.data.api.expMeta = r.meta; const x = exState(); x.keyOpen = ''; if (w === 'trade') { x.trade = {}; x.q = x.q.kcci || x.q.fx ? {kcci: x.q.kcci, fx: x.q.fx} : {}; } else if (w === 'fx') delete x.q.fx; else if (w !== 'food') x.ships = null;
      toast(w === 'food' && r.meta.foodWait ? '인증키를 저장했습니다. 이용신청만 남았습니다' : '인증키를 확인하고 저장했습니다'); exGo();
      if (w === 'food' && !r.meta.foodWait && !r.meta.foodDb) exFoodSync();
    } catch (e) { err.textContent = e.message || String(e); btn.disabled = false; btn.textContent = '확인하고 저장'; inp.focus(); }
  }
  const exSrc = (list) => `<footer class="xs"><h2 class="sr">자료 출처</h2><ul>${list.map(([w, name, every, t, k], i) => { const on = exMeta()[w] !== false, bad = on && t && t.err; return `<li><span class="stg ${on && !bad ? 's-done' : 's-wait'}"><i aria-hidden="true"></i>${name}</span><span class="sub">${bad ? (exQReg(t) ? '활용신청 필요' : '지금 열리지 않습니다') : on ? every : '인증키 필요'}</span>${bad && k && exQReg(t) ? exQLink(k) : w !== 'file' && list.findIndex((q) => q[0] === w) === i ? `<button type="button" class="link" data-act="ex-key" data-w="${w}" aria-expanded="${exState().keyOpen === w}">${on ? '키 바꾸기' : '키 넣기'}</button>` : ''}</li>`; }).join('')}<li><button type="button" class="link" data-act="help">용어 설명</button></li></ul>${exState().keyOpen && list.some(([w]) => w === exState().keyOpen) ? `<div class="pnl pad">${exKeyHtml(exState().keyOpen, true)}</div>` : ''}</footer>`;

  /* 화면 틀 */
  function renderExport(arg) {
    const from = setPage('export'), x = exState(), parts = String(arg || '').split('/');
    if (parts[0] === 'customs' && /^(nip|origin)$/.test(parts[1] || '')) { parts[0] = 'au'; history.replaceState(null, '', '#/export/au/' + parts[1]); } // 예전 주소
    const sub = exSubs().some(([k]) => k === parts[0]) ? parts[0] : 'info';
    const view = sub === 'info' && exMeta().market && EX_VIEWS.some(([k]) => k && k === parts[2]) ? parts[2] : '';
    if (x.view !== view) { x.view = view; x.sort = 'u'; x.dir = 'desc'; x.all = false; }
    if (parts[0] === 'hs' && /^\d{4}$|^\d{6}$|^\d{10}$/.test(parts[1] || '')) { if (x.hs !== parts[1]) { x.sel = ''; x.all = false; x.krMore = false; } x.hs = parts[1]; store.set('lkp-ex-hs', x.hs); exSeen(x.hs); }
    x.calc = parts[0] === 'cargo' && parts[1] === 'calc'; x.price = sub === 'quote' && parts[1] === 'price'; x.retail = sub === 'quote' && parts[1] === 'retail'; x.docs = sub === 'customs' && parts[1] === 'docs'; x.label = sub === 'customs' && parts[1] === 'label'; x.au = sub === 'au' && AU_TAB.some(([k]) => k === parts[1]) ? parts[1] : ''; x.nip = x.au === 'nip'; x.origin = x.au === 'origin'; x.laCmp = x.label && parts[2] === 'all'; x.tools = x.label && parts[2] === 'tools'; if (x.tools) { const k = String(parts[3] || '').toUpperCase(); x.tl = LA_TL.some((q) => q.k === k) ? k : x.tl || 'HK'; }
    if (x.label) { const s = laState(), c = laOf(String(parts[2] || '').toUpperCase()); if (c && c !== s.c) { s.c = c; x.laAll = false; laKeep(); } }
    x.scr = x.calc ? 'calc' : x.price ? 'price' : x.retail ? 'retail' : x.docs ? 'docs' : x.label ? 'label' : x.nip ? 'nip' : x.origin ? 'origin' : x.au ? 'au' + x.au : '';
    if (parts[0] === 'cargo' && parts[1] && !x.calc) x.open = decodeURIComponent(parts[1]);
    if (x.sub !== sub) { x.keyOpen = ''; if (!parts[1]) x.open = ''; }
    x.sub = sub;
    // 품목을 주소에 남겨 뒤로 가기로 앞 품목에 돌아가게
    if (sub === 'info' && parts[0] !== 'hs' && exOn()) history.replaceState(null, '', '#/export/hs/' + x.hs);
    exDraw();
    const at = sub + '/' + x.scr;
    if (from !== 'export' || x.lastSub !== at) window.scrollTo(0, 0);
    x.lastSub = at;
    exGo();
  }
  // 화면에 필요한 자료를 부르고 다시 그립니다
  function exGo() {
    const x = exState();
    if (!exOn()) return;
    if (x.sub === 'info') { if (x.view === 'market') { exLoadMarket(); exLoadFrom(); } else if (!x.view) exLoadTrade(); if (exMeta().market) exLoadCases(); if (x.view !== 'cases') { exLoadQ('fta'); exLoadQ('risk'); } if (!x.view) exLoadQ('req:' + x.hs); if (!EX_HS.some(([c]) => c === x.hs)) exLoadHs(); exDraw(); } else if (x.sub === 'quote') { ['kcci', 'ncfi', 'fx', 'sea'].forEach((k) => exLoadQ(k)); exDraw(); if (x.retail) rtLoad(); } else if (x.sub === 'au') { npLoad(); auLoad(); if (x.origin) ogLoad(); if (!x.au || x.au === 'hsr') hxLoad(); if (!x.au || x.au === 'check') ifLoad(); exDraw(); } else if (x.label) { if (exMeta().market) exLoadCases(); laLoad(); laCase(); if (x.tools) { npLoad(); gnLoad(); } exDraw(); } else if (x.calc || x.docs) { if (!x.calc) laLoad(); exDraw(); } else { exLoadShips(); if (x.sub === 'customs') laLoad(); exDraw(); }
  }
  function exDraw() {
    if (S.page !== 'export') return;
    const x = exState(), sub = x.sub, act = document.activeElement, keep = act && act.id && $('#main').contains(act) ? {id: act.id, s: act.selectionStart, v: act.value} : null;
    // 적재 계산·수출 단가 칸은 상태에서 다시 그리므로 되살리지 않음(되살리면 단추로 넣은 값이 옛 글자에 덮임)
    const vals = {}; $$('#main input[id]').forEach((i) => { if (i.value !== i.defaultValue && !/^(cb|pl|pr|pc|po|np|og|au|rt)-/.test(i.id)) vals[i.id] = i.value; });
    const live = x.ships ? x.ships.filter((s) => !s.end).length : 0;
    const nav = `<nav class="segsm dsub" aria-label="수출 업무">${exSubs().map(([k, h, l, ic]) => `<a href="#/export${h}"${k === sub ? ' aria-current="page"' : ''}>${icon(ic)}${l}${k === 'customs' && live ? '' : ''}</a>`).join('')}</nav>`;
    const off = exOn() ? '' : '<div class="banner b-warn" role="status"><b>수출 업무 꺼짐</b><span>지금 연결된 Apps Script는 이 기능이 없는 예전 버전입니다. Code.gs·Dashboard·HsData를 새로 붙여 넣고 다시 배포하면 켜집니다.</span></div>';
    const body = !exOn() ? '' : sub === 'info' ? exInfoHtml() : sub === 'quote' ? qNav() + (x.price ? prHtml() : x.retail ? rtHtml() : exQuoteHtml()) : sub === 'customs' ? cuNav() + (x.docs ? dcHtml() : x.label ? (x.laCmp ? laCmpHtml() : x.tools ? laToolsHtml() : laHtml()) : exCustomsHtml()) : sub === 'au' ? auNav() + (x.nip ? npHtml() : x.origin ? ogHtml() : auHtml()) : cbNav() + (x.calc ? cbHtml() : exCargoHtml());
    $('#main').innerHTML = `<div class="page-head"><div><h1>수출 업무</h1><p class="lede">${EX_LEDE[x.scr || sub]}</p></div></div>${nav}${off}${body}`;
    Object.keys(vals).forEach((k) => { const i = document.getElementById(k); if (i) i.value = vals[k]; });
    $$('#main .xm').forEach((f) => { const d = x.draft && x.draft[f.dataset.exsave]; if (d) ['buyer', 'memo'].forEach((k) => { if (d[k] != null) f[k].value = d[k]; }); exDirty(f); });
    exHsDraw();
    if (keep) { const el = document.getElementById(keep.id); if (el) { el.focus({preventScroll: true}); if (keep.s != null && el.setSelectionRange && el.type === 'text') { try { el.setSelectionRange(keep.s, keep.s); } catch (e) { /* 무시 */ } } } }
  }

  /* 1. 수출 정보: 한국 수출(관세청) · 나라별 수입(UN Comtrade) · 통관 문제(aT) */
  const exWait = (t) => `<span role="status"><span class="spin"></span> ${t}</span>`;
  const exCsvBtn = (n) => `<button type="button" class="btn btn-sm" data-act="ex-csv"${n ? '' : ' disabled'}>${icon('download')}CSV</button>`;
  function exTitle(sub, act, code) {
    const x = exState(), hs = code || x.hs;
    const nav = exMeta().market ? `<nav class="xv" aria-label="수출 정보 자료">${EX_VIEWS.map(([k, l, ic]) => `<a href="#/export/hs/${x.hs}${k ? '/' + k : ''}"${k === x.view ? ' aria-current="page"' : ''}>${icon(ic)}${l}</a>`).join('')}</nav>` : '';
    return `<div class="xt"><div><h2 id="ex-h"><span class="mono">${hsDot(hs)}</span> ${esc(exHsName(hs))}</h2>${sub ? `<p class="sub">${sub}</p>` : ''}</div>${act ? `<div class="xt-a">${act}</div>` : ''}</div>${exHsKnown(hs) === false ? `<p class="adr-stale" role="status"><span>${exHsNo(hs)} 아래 숫자와 요건이 이 품목의 것인지 확인할 수 없습니다.</span></p>` : ''}${nav}`;
  }
  const exRuleSrc = () => [['trade', '재정경제부 FTA 추진현황', '1년에 한 번', exState().q.fta, 'fta'], ['trade', 'K-SURE 국가별 업종별 위험지수', '날마다', exState().q.risk, 'risk']];
  function exInfoHtml() {
    const x = exState(), t = x.trade[x.hs] || {}, on = exMeta().trade;
    const custom = !EX_HS.some(([c]) => c === x.hs);
    const pick = `<section class="xp" aria-label="품목 고르기"><div class="ask-chips" role="group" aria-label="락토코리아 품목">${EX_HS.map(([c, l]) => `<button type="button" class="ask-chip${c === x.hs ? ' on' : ''}" data-act="ex-hs" data-c="${c}" aria-pressed="${c === x.hs}"><span class="mono">${hsDot(c)}</span> ${l}</button>`).join('')}${custom ? `<button type="button" class="ask-chip on" aria-pressed="true" data-act="ex-hs" data-c="${x.hs}"><span class="mono">${hsDot(x.hs)}</span> <span id="ex-hs-n">${esc(exHsName(x.hs))}</span></button>` : ''}</div>
      <div class="xq"><label class="sr" for="ex-hq">품목 이름이나 HS 코드로 찾기</label>${icon('search')}<input id="ex-hq" type="text" class="hm-in" autocomplete="off" spellcheck="false" role="combobox" aria-expanded="false" aria-controls="ex-hres" placeholder="다른 품목 · HS 코드 찾기 (예: 고추장, 1902)" value="${esc(x.hq)}"><div id="ex-hres" class="xh-w" hidden></div></div></section>`;
    const per = `<div class="seg2" role="group" aria-label="기간">${[3, 6, 12].map((n) => `<button type="button" data-act="ex-per" data-n="${n}" aria-pressed="${n === x.per}">${n}개월</button>`).join('')}</div>`;
    const hsSrc = ['file', `관세청 HS부호표 ${x.hsYear || '2026'}`, '식품 1~24류'];
    if (x.view === 'market') return pick + exMarketHtml(exSrc([['file', 'UN Comtrade', '나라마다 1년에 한 번, 때가 다릅니다'], hsSrc, ...(exMeta().quote ? exRuleSrc() : [])]));
    if (x.view === 'cases') return pick + exCasesHtml(exSrc([['file', 'aT 농식품 통관문제 사례', '1년에 한 번 새로 나옵니다'], hsSrc]));
    const qSrc = exMeta().quote ? [['trade', '관세청 세관장확인대상물품', '고시가 바뀌면 바로', x.q['req:' + x.hs], 'req'], ...exRuleSrc()] : [];
    const src = exSrc([['trade', '관세청 품목별 국가별 수출입실적', '매달 15일쯤 전달 자료가 올라옵니다'], hsSrc, ...qSrc]);
    if (!on) return `${pick}${exTitle('')}<section class="pnl pad">${exKeyHtml('trade')}</section>${exSrc([['file', `관세청 HS부호표 ${x.hsYear || '2026'}`, '키 없이 쓸 수 있습니다']])}`;
    if (t.err) return `${pick}${exTitle('')}${exErrHtml('trade', t)}${src}`;
    if (!t.data) return `${pick}${exTitle(exWait('관세청에서 최근 24개월 실적을 받는 중입니다. 처음 보는 품목은 10초쯤 걸립니다.'))}<div aria-busy="true">${exSkel()}</div>${src}`;
    const m = exModel(t.data, x.per), T = m.tot, price = T.k ? T.u / T.k : 0, pp = T.pk ? T.pu / T.pk : 0, withB = m.rows.filter((r) => r.buyers).length;
    const range = `${ym(m.months[m.months.length - x.per]).replace('년 ', '.').replace('월', '')} ~ ${ym(m.asOf).replace('년 ', '.').replace('월', '')}`;
    const head = exTitle(`한국 전체 수출(관세청) · ${range} · FOB 기준`, `${per}${exCsvBtn(m.rows.length)}`);
    if (!m.rows.length) return `${pick}${head}<div class="empty"><b>이 기간에 수출 실적이 없습니다</b><span>기간을 12개월로 늘리거나, 앞자리 6자리 코드로 넓혀 보세요.</span>${x.hs.length === 10 ? `<button type="button" class="btn btn-sm" data-act="ex-hs" data-c="${x.hs.slice(0, 6)}">${hsDot(x.hs.slice(0, 6))} 전체 보기</button>` : x.per < 12 ? '<button type="button" class="btn btn-sm" data-act="ex-per" data-n="12">12개월 보기</button>' : ''}</div>${src}`;
    const gr = (a, b) => (b ? (a - b) / b : null);
    const cards = scHtml('수출 핵심 지표', [
      {ic: 'coins', l: '한국 수출액', v: exUsd(T.u).replace('US$', '<small class="cur">US$</small>'), badge: yoyTb(gr(T.u, T.pu), 1), f: `지난해 ${exUsd(T.pu)}`},
      {ic: 'scale', l: '수출 중량', v: exTon(T.k), small: '톤', badge: yoyTb(gr(T.k, T.pk), 1), f: `지난해 ${exTon(T.pk)}톤`},
      {ic: 'tag', l: 'kg당 단가', v: `<small class="cur">US$</small>${price.toFixed(2)}`, badge: yoyTb(gr(price, pp), 1), f: pp ? `지난해 US$${pp.toFixed(2)}` : '지난해 실적 없음'},
      {ic: 'users', l: '우리 바이어', v: fmt(m.rows.reduce((a, r) => a + r.buyers, 0)), small: '곳', mtr: pct(withB, m.rows.length), f: `${fmt(m.rows.length)}개 수출국 중 ${fmt(withB)}개 나라`}
    ]);
    return `${pick}${head}${cards}<div class="hg xg"><div class="hg-side"><section aria-labelledby="ex-ct">${exTableHtml(m)}</section>${exItemsHtml(t.data)}${exReqHtml()}</div><div class="hg-side">${exBuyHtml(m)}${exTrendHtml(m)}</div></div>${src}`;
  }
  const EX_SORT = {u: (r) => r.u, price: (r) => r.price, sh: (r) => r.sh, yoy: (r) => r.yoy, buyers: (r) => r.buyers * 1e12 + r.u};
  // 비교할 값이 없는 나라는 어느 방향으로 정렬해도 맨 뒤
  function exSorted(m, list) { const x = exState(), f = EX_SORT[x.sort] || EX_SORT.u, s = x.dir === 'asc' ? 1 : -1; return (list || m.rows).slice().sort((a, b) => { const p = f(a), q = f(b); return p == null || q == null ? (p == null) - (q == null) || b.u - a.u : s * (p - q) || b.u - a.u; }); }
  // 접힌 줄에 있는 나라를 골랐으면 그 줄도 보여 줍니다
  const exShown = (list, n) => { const x = exState(); if (x.all) return list; const top = list.slice(0, n), sel = list.find((r) => r.c === x.sel); return sel && !top.includes(sel) ? top.concat(sel) : top; };
  function exTableHtml(m) {
    const x = exState(), have = m.rows.filter((r) => r.buyers), none = m.rows.filter((r) => !r.buyers), tabs = [['all', '전체 나라', m.rows], ['have', '바이어 있음', have], ['none', '바이어 없음', none]], cur = tabs.find(([k]) => k === x.tab.info) || tabs[0];
    const rows = exSorted(m, cur[2]), top = Math.max(...m.rows.map((r) => r.u)), shown = exShown(rows, 10);
    const th = (k, l, cls) => { const on = x.sort === k; return `<th scope="col" class="${cls || ''}" aria-sort="${on ? (x.dir === 'asc' ? 'ascending' : 'descending') : 'none'}"><button type="button" class="th-s${on ? ' on' : ''}" id="ex-s-${k}" data-act="ex-sort" data-k="${k}">${l}${icon(on && x.dir === 'asc' ? 'up' : 'down')}</button></th>`; };
    const mk = m.kind === 'market', none2 = mk ? '이 품목을 수입하는 나라' : '이 품목을 수출하는 나라';
    return `${secH('ex-ct', '나라별 바이어와 시장', '<span class="sub">나라를 누르면 그 나라 바이어가 나옵니다</span>')}<div class="pnl"><div class="ht-bar">${exTabs('info', tabs)}</div><div class="ht-w"><table class="ht xtb xct"><thead><tr><th scope="col">나라</th>${th('buyers', '<span><span class="x-w">우리 </span>바이어</span>', 'x-b')}${th('u', mk ? '<span>수입액</span>' : '<span><span class="x-w">한국 </span>수출액</span>', 'x-u')}${th('yoy', '전년 대비', 'n x-y')}${mk ? th('sh', '<span>한국산<span class="x-w"> 비중</span></span>', 'n x-s') : th('price', 'kg당 US$', 'n x-p')}</tr></thead><tbody>
      ${shown.length ? shown.map((r) => `<tr class="${r.c === x.sel ? 'on' : ''}" data-exrow="${r.c}"><th scope="row"><button type="button" class="xr" id="ex-r-${r.c}" data-act="ex-sel" data-c="${r.c}" aria-pressed="${r.c === x.sel}">${ccFlag(r.c)}<span>${esc(r.n)}</span></button></th>
        <td class="x-b">${r.buyers ? `<span class="xbw"><b>${fmt(r.buyers)}곳</b><small translate="no" title="${esc(r.cos.map((c) => c.name).join(', '))}">${esc(r.cos[0].name)}${r.buyers > 1 ? ` <span translate="yes">외 ${fmt(r.buyers - 1)}</span>` : ''}</small></span>` : `<button type="button" class="x-find" data-act="ex-find" data-c="${r.c}" aria-label="${esc(r.n)} 바이어 찾기">${icon('search')}찾기</button>`}</td>
        <td class="x-u"><div class="xu"><span class="xb" aria-hidden="true"><i style="width:${Math.max(1.5, (100 * r.u) / top).toFixed(1)}%"></i></span><span class="xb-v"><b>${exUsd(r.u)}</b><small title="${mk ? (r.y !== m.year ? r.y + '년 통계(아직 ' + m.year + '년을 내지 않은 나라)' : '전 세계 수입액에서 차지하는 비중') : '한국 전체 수출액에서 차지하는 비중'}">${mk && r.y !== m.year ? r.y + '년' : exPct(r.share)}</small></span></div></td>
        <td class="n x-y">${yoyTb(r.yoy, 0, r.tiny)}</td>${mk ? `<td class="n x-s"><b class="xs-v" title="한국산 수입액 ${exUsd(r.k)}">${r.k ? exPct(r.sh) : '없음'}</b></td>` : `<td class="n x-p">${r.price == null ? '—' : r.price.toFixed(2)}</td>`}</tr>`).join('') : `<tr><td colspan="5" class="ht-nil">${cur[0] === 'have' ? none2 + ' 가운데 우리 바이어가 있는 곳이 없습니다.' : '모든 나라에 우리 바이어가 있습니다.'}</td></tr>`}</tbody></table></div>
      ${rows.length > 10 ? `<div class="ht-f xf"><span>${fmt(rows.length)}개 나라 중 ${fmt(shown.length)}개</span><button type="button" class="lk" data-act="ex-all" id="ex-all">${x.all ? '상위 10개만 보기' : '모두 보기'}${icon(x.all ? 'up' : 'down')}</button></div>` : ''}</div>`;
  }
  const exPct = (v) => (v < 0.001 ? '0.1% 미만' : (v * 100).toFixed(v < 0.1 ? 1 : 0) + '%');
  const exAx = (n) => (n >= 1e6 ? +(n / 1e6).toFixed(2) + 'M' : n >= 1e3 ? +(n / 1e3).toFixed(1) + 'K' : String(Math.round(n)));
  // 월별 막대 12개: 올해(진하게) 뒤에 지난해(옅게)
  function exTrendHtml(m) {
    const x = exState(), r = m.rows.find((q) => q.c === x.sel), n = m.months.length, src = r ? [r] : m.rows, at = (i) => src.reduce((a, q) => a + (q.su[i] || 0), 0);
    const cur = m.months12.map((_, i) => at(n - 12 + i)), prv = m.months12.map((_, i) => at(n - 24 + i)), mx = Math.max(1, ...cur, ...prv), st = Math.pow(10, Math.floor(Math.log10(mx))), top = [1, 2, 2.5, 4, 5, 8, 10].map((k) => k * st).find((v) => v >= mx) || mx;
    const bi = cur.indexOf(Math.max(...cur));
    return `<section aria-labelledby="ex-tr">${secH('ex-tr', r ? `${esc(r.n)} 월별 수출액` : '월별 수출액', r ? `<button type="button" class="lk" data-act="ex-sel" data-c="${r.c}">전체 나라 보기${icon('x')}</button>` : '')}
      <div class="pnl pad"><p class="tc-sum"><span><span class="k-cur"></span>최근 12개월</span><span><span class="k-prev"></span>그 전 12개월</span><span>최고 <b>${exUsd(cur[bi])}</b> · ${ym(m.months12[bi]).replace(/^\d+년 /, '')}</span></p>
      <div class="tc xc" role="img" aria-label="월별 수출액 막대그래프. 최근 12개월 합계 ${exUsd(cur.reduce((a, b) => a + b, 0))}, 그 전 12개월 ${exUsd(prv.reduce((a, b) => a + b, 0))}"><div class="tc-y" aria-hidden="true"><span>${exAx(top)}</span><span>${exAx(top / 2)}</span><span>0</span></div>
      <ol class="tc-b" style="--n:12">${m.months12.map((k, i) => `<li class="${i >= 12 - x.per ? 'in' : ''}" data-tip="${ym(k)} ${exUsd(cur[i])} · 지난해 ${exUsd(prv[i])}"><span class="xc-g"><i class="p" style="height:${((100 * prv[i]) / top).toFixed(1)}%"></i><i style="height:${((100 * cur[i]) / top).toFixed(1)}%"></i></span><span>${Number(k.slice(5))}월</span></li>`).join('')}</ol></div></div></section>`;
  }
  // 그 나라 수입사를 공개 자료로 찾을 수 있는 곳(회사 발굴 › 공개 자료로 수입사 찾기)
  const EX_REG = {GB: 'uk', CA: 'ca', CO: 'co', UY: 'uy', TW: 'tw', JP: 'jp', HK: 'hk', PH: 'ph', AU: 'au', NZ: 'nz', US: 'us'};
  const exRegBtn = (r) => (EX_REG[r.c] ? `<button type="button" class="btn btn-sm x-reg" data-act="ex-reg" data-c="${r.c}" aria-label="${esc(r.n)} 공개 자료로 수입사 찾기" title="${esc(HM_SRC[EX_REG[r.c]].title)} · ${HM_SRC[EX_REG[r.c]].name} 공개 자료">${icon('list')}수입사 자료</button>` : '');
  const exFindBtn = (r, main) => `<button type="button" class="btn btn-sm${main ? ' btn-primary' : ''}" data-act="ex-find" data-c="${r.c}" aria-label="${esc(r.n)} 바이어 찾기">${icon('search')}바이어 찾기</button>`;
  // 나라를 고르면 그 나라의 우리 바이어, 아니면 수출은 많은데 바이어가 없는 나라
  function exBuyHtml(m) {
    const x = exState(), r = m.rows.find((q) => q.c === x.sel);
    if (!r) {
      const gap = m.rows.filter((q) => !q.buyers && q.c !== 'KR').slice(0, 4);
      return gap.length ? `<section aria-labelledby="ex-by">${secH('ex-by', '바이어가 없는 큰 시장')}<ul class="pnl xl">${gap.map((q) => `<li>${ccFlag(q.c)}<span class="xl-t"><b>${esc(q.n)}</b><small>${m.kind === 'market' ? '수입액' : '한국 수출액'} ${exUsd(q.u)}</small></span>${exRegBtn(q)}${exFindBtn(q)}</li>`).join('')}</ul></section>` : '';
    }
    const facts = m.kind === 'cases' ? '' : m.kind === 'market' ? `<dl class="xby-f"><div><dt>수입액 <span class="xby-y">${r.y}</span></dt><dd>${exUsd(r.u)}</dd></div><div><dt>전년 대비</dt><dd>${yoyTb(r.yoy, 0, r.tiny)}</dd></div><div><dt>한국산</dt><dd>${exUsd(r.k)}</dd></div><div><dt>한국산 비중</dt><dd>${r.k ? exPct(r.sh) : '없음'}</dd></div></dl>` : `<dl class="xby-f"><div><dt>한국 수출액</dt><dd>${exUsd(r.u)}</dd></div><div><dt>중량</dt><dd>${exTon(r.k)}톤</dd></div><div><dt>kg당</dt><dd>${r.price == null ? '—' : 'US$' + r.price.toFixed(2)}</dd></div><div><dt>전년 대비</dt><dd>${yoyTb(r.yoy, 0, r.tiny)}</dd></div></dl>`;
    const list = r.cos.slice(0, 5).map((c) => `<li><a class="xby-a" href="${buyerHref(c.r.id)}" data-act="go"><span class="xl-t"><b translate="no">${esc(c.name)}</b><small>${[c.r.name ? `<span translate="no">${esc(c.r.name)}</span>${c.n > 1 ? ` 외 ${fmt(c.n - 1)}명` : ''}` : '담당자 찾기 전', esc(P.STAGES[c.r.cur].ko)].join(' · ')}</small></span>${c.bdg}${icon('chev')}</a></li>`).join('');
    return `<section id="ex-buy" aria-labelledby="ex-by">${secH('ex-by', `<span class="xby-t">${ccFlag(r.c)}${esc(r.n)} 바이어${r.buyers ? `<span class="pill">${fmt(r.buyers)}곳</span>` : ''}</span>`, `<button type="button" class="lk" data-act="ex-sel" data-c="${r.c}">닫기${icon('x')}</button>`)}<div class="pnl">${facts}
      ${r.buyers ? `<ul class="xl xby">${list}</ul>` : '<p class="xby-n">아직 이 나라에 우리 바이어가 없습니다.</p>'}
      ${m.kind === 'cases' ? '' : exCaseLink(r.c) + exRuleHtml(r.c)}${exLabelHtml(r.c)}<div class="xby-b">${r.buyers > 5 ? `<a class="lk" href="#/?q=${encodeURIComponent(r.bq)}" data-act="go">${fmt(r.buyers)}곳 모두 보기${icon('chev')}</a>` : ''}${exRegBtn(r)}${exFindBtn(r, !r.buyers)}</div></div></section>`;
  }
  function exItemsHtml(t) {
    const x = exState();
    if (x.hs.length === 10 || t.items.length < 2) return '';
    const list = t.items.filter((i) => i.u > 0).slice(0, 5), sum = t.items.reduce((a, i) => a + i.u, 0) || 1, top = list.length ? list[0].u : 1;
    const nm = (i) => (x.hsBy ? exHsPath(i.hs) : i.n) || i.n;
    return `<section aria-labelledby="ex-it">${secH('ex-it', '세부 품목 (10자리)', '<span class="sub">최근 12개월</span>')}<div class="pnl pad"><table class="dtb"><caption class="sr">10자리 품목별 수출액</caption><thead><tr><th scope="col">품목</th><th scope="col" class="bar-c"><span class="sr">비중 막대</span></th><th scope="col" class="num">수출액</th><th scope="col" class="num">비중</th></tr></thead><tbody>${list.map((i) => `<tr><th scope="row"><button type="button" class="xi" data-act="ex-hs" data-c="${i.hs}" title="${esc(nm(i))} 만 보기"><span class="mono">${hsDot(i.hs)}</span><small>${esc(nm(i))}</small></button></th><td class="bar-c"><span class="fn-bar"><i style="width:${((100 * i.u) / top).toFixed(1)}%"></i></span></td><td class="num"><b>${exUsd(i.u)}</b></td><td class="num">${Math.round((100 * i.u) / sum)}%</td></tr>`).join('')}</tbody></table></div></section>`;
  }
  /* 나라별 수입 (UN Comtrade). 통계를 낸 나라가 충분한 가장 최근 해를 기준으로 하고, 아직 안 낸 나라는 그 앞 해 값을 씁니다 */
  function exMktModel(t) {
    if (t._m) return t._m;
    const B = exBuyers(), n = t.years.length, cnt = t.years.map((_, i) => t.rows.filter((r) => r.w[i]).length), need = Math.max(...cnt) * 0.6;
    let base = n - 1; while (base > 0 && cnt[base] < need) base--;
    const tot = {u: 0, k: 0, cu: 0, pu: 0, ck: 0, pk: 0};
    const rows = t.rows.map((r) => {
      let i = base; while (i >= 0 && !r.w[i]) i--;
      if (i < 0) return null;
      const u = r.w[i], k = r.k[i] || 0, pu = i ? r.w[i - 1] : null, b = B.get(r.c);
      tot.u += u; tot.k += k;
      if (pu) { tot.cu += u; tot.pu += pu; tot.ck += k; tot.pk += r.k[i - 1] || 0; }
      return {c: r.c, n: koCountry(r.c), y: t.years[i], u, k, sh: k / u, yoy: pu >= EX_TINY ? (u - pu) / pu : null, tiny: pu > 0 && pu < EX_TINY, buyers: b ? b.cos.size : 0, cos: b ? b.list : [], bq: b ? b.q : ''};
    }).filter(Boolean).sort((a, b) => b.u - a.u);
    rows.forEach((r) => { r.share = r.u / tot.u; });
    return (t._m = {kind: 'market', rows, tot, year: t.years[base]});
  }
  const EX_BIG = 1e7;
  function exMarketHtml(src) {
    const x = exState(), hs = exHs6(), t = x.market[hs] || {};
    if (t.err) return `${exTitle('', '', hs)}${exErrHtml('', t)}${src}`;
    if (!t.data) return `${exTitle(exWait('UN Comtrade에서 최근 3년 통계를 받는 중입니다. 처음 보는 품목은 15초쯤 걸립니다.'), '', hs)}<div aria-busy="true">${exSkel()}</div>${src}`;
    const m = exMktModel(t.data), T = m.tot, gr = (a, b) => (b ? (a - b) / b : null), withB = m.rows.filter((r) => r.buyers).length, big = m.rows.filter((r) => r.u >= EX_BIG), bigN = big.filter((r) => !r.buyers).length;
    const head = exTitle(`전 세계에서 사들인 금액(UN Comtrade) · ${m.year || ''}년${x.hs.length === 10 ? ' · 10자리 자료가 없어 앞 6자리로 봅니다' : ''}`, exCsvBtn(m.rows.length), hs);
    if (!m.rows.length) return `${head}<div class="empty"><b>이 품목의 수입 통계가 없습니다</b><span>앞 4자리로 넓혀 보세요.</span>${hs.length === 6 ? `<button type="button" class="btn btn-sm" data-act="ex-hs" data-c="${hs.slice(0, 4)}">${hsDot(hs.slice(0, 4))} 전체 보기</button>` : ''}</div>${src}`;
    const cards = scHtml('수입 시장 핵심 지표', [
      {ic: 'globe', l: '<span>세계 수입<span class="x-w">액</span></span>', v: exUsd(T.u).replace('US$', '<small class="cur">US$</small>'), badge: yoyTb(gr(T.cu, T.pu), 1), f: `${fmt(m.rows.length)}개 나라 합계`},
      {ic: 'coins', l: '<span>한국산 수입<span class="x-w">액</span></span>', v: exUsd(T.k).replace('US$', '<small class="cur">US$</small>'), badge: yoyTb(gr(T.ck, T.pk), 1), f: `세계 수입액의 ${exPct(T.k / T.u)}`},
      {ic: 'chart', l: 'US$10M 이상 시장', v: fmt(big.length), small: '개 나라', f: `바이어 없는 나라 ${fmt(bigN)}곳`},
      {ic: 'users', l: '우리 바이어', v: fmt(m.rows.reduce((a, r) => a + r.buyers, 0)), small: '곳', mtr: pct(withB, m.rows.length), f: `${fmt(m.rows.length)}개 수입국 중 ${fmt(withB)}개 나라`}
    ]);
    return `${head}${cards}<div class="hg xg"><div class="hg-side"><section aria-labelledby="ex-ct">${exTableHtml(m)}</section></div><div class="hg-side">${exBuyHtml(m)}${exFromHtml(m)}</div></div>${src}`;
  }
  // 고른 나라가 사 오는 곳, 안 골랐으면 한국산이 이미 자리 잡은 나라
  function exFromHtml(m) {
    const x = exState(), r = m.rows.find((q) => q.c === x.sel);
    if (!r) {
      const top = m.rows.filter((q) => q.k >= 1e6).sort((a, b) => b.sh - a.sh).slice(0, 5);
      return top.length ? `<section aria-labelledby="ex-kr">${secH('ex-kr', '한국산 비중이 높은 나라')}<div class="pnl pad"><table class="dtb xfm"><caption class="sr">한국산 비중이 높은 나라</caption><tbody>${top.map((q) => exBarRow(ccFlag(q.c), q.n, q.sh / top[0].sh, exPct(q.sh), exUsd(q.k), false, q.c)).join('')}</tbody></table></div></section>` : '';
    }
    const f = x.from[exHs6() + r.c + r.y] || {loading: true}, d = f.data;
    const body = f.err ? `<p class="nil">${esc(f.err)} <button type="button" class="link" data-act="ex-from">다시 시도</button></p>` : !d ? `<p class="nil" aria-busy="true">${exWait('사 오는 나라를 받는 중…')}</p>`
      : !d.list.length ? '<p class="nil">나라별로 나눈 통계가 없습니다.</p>'
      : `<div class="xfm-p"><table class="dtb xfm"><caption class="sr">${esc(r.n)}의 수입 상대국</caption><tbody>${d.list.slice(0, d.kr && d.kr.rank <= 6 ? 6 : 5).map((q) => exBarRow(ccFlag(q.c), koCountry(q.c), q.v / d.list[0].v, exPct(q.v / d.total), exUsd(q.v), q.c === 'KR')).join('')}${d.kr && d.kr.rank > 6 ? exBarRow(ccFlag('KR'), `한국 <small>${fmt(d.kr.rank)}위</small>`, d.kr.v / d.list[0].v, exPct(d.kr.v / d.total), exUsd(d.kr.v), true) : ''}</tbody></table></div>`;
    return `<section aria-labelledby="ex-fr">${secH('ex-fr', `${esc(r.n)}은(는) 어디서 사 오나`.replace('은(는)', josa(r.n, '은', '는')), d && d.kr ? `<span class="sub">${fmt(d.n)}개 나라 중 한국 ${fmt(d.kr.rank)}위</span>` : '')}<div class="pnl">${body}</div></section>`;
  }
  /* ---------- 주기적으로 새로 나오는 자료 (v35) ----------
     #/export/quote 운임·환율, 나라 칸의 FTA·위험지수, 품목의 수출 요건. 자료마다 따로 불러 하나가 안 돼도 나머지는 보입니다.
     x.q 의 이름: kcci · ncfi · fx · sea · fta · risk · req:<HS 코드> */
  const DG = 'https://www.data.go.kr/data/';
  const EX_Q = {kcci: {}, ncfi: {}, fx: {w: 'fx'}, sea: {w: 'trade', u: DG + '15116850/fileData.do'}, fta: {w: 'trade', u: DG + '15121543/fileData.do'}, risk: {w: 'trade', u: DG + '15132755/openapi.do'}, req: {w: 'trade', u: DG + '15101589/openapi.do'}};
  const exQOf = (k) => EX_Q[k.split(':')[0]];
  const exQOn = (k) => !!exMeta().quote && (!exQOf(k).w || !!exMeta()[exQOf(k).w]);
  async function exLoadQ(k, force) {
    const x = exState(), t = x.q[k];
    if (!exQOn(k) || (t && (t.loading || !force))) return;
    const me = x.q[k] = {loading: true};
    if (force) exDraw();
    let v;
    try { v = {data: await apiGet(k.indexOf('req:') === 0 ? {action: 'expReq', hs: k.slice(4)} : {action: k})}; } catch (e) { v = {err: e.message || String(e), code: e.code || ''}; }
    if (x.q[k] !== me) return; // 그 사이 인증키를 바꿔 새로 부른 경우
    x.q[k] = v;
    if (S.page === 'export' && (x.sub === 'info' || x.sub === 'quote')) exDraw();
  }
  const exQReg = (t) => /_not_registered$/.test((t && t.code) || '');
  const exQLink = (k) => `<a class="link" href="${exQOf(k).u}" target="_blank" rel="noopener noreferrer">${/fileData/.test(exQOf(k).u) ? '‘오픈 API’에서 활용신청' : '활용신청'} ↗<span class="sr">, 새 탭에서 열림</span></a>`;
  const exQNote = (k, t) => `<p class="nil xqn" role="status"><span>${exQReg(t) ? '공공데이터포털에서 활용신청하면 열립니다. 바로 승인됩니다.' : esc(t.err)}</span>${exQReg(t) ? exQLink(k) : ''}<button type="button" class="link" data-act="ex-q" data-k="${k}">다시 시도</button></p>`;
  const exQWait = (n) => `<div class="sk-t xqs" aria-busy="true">${'<span class="sk"></span>'.repeat(n)}</div>`;
  function qDiff(v, p, t) {
    if (!p || v == null) return '<span class="tb" title="비교할 값이 없습니다">—</span>';
    const d = (v - p) / p, z = Math.abs(d) < 0.0005;
    return trendTb(z ? 0 : d, z ? '0%' : Math.abs(d * 100).toFixed(Math.abs(d) < 0.1 ? 1 : 0) + '%', t, z ? '그대로' : d > 0 ? '오름' : '내림');
  }
  const won = (n) => Number(n).toLocaleString('ko-KR', {minimumFractionDigits: 2, maximumFractionDigits: 2});
  const KC = {KUWI: '미국 서부', KUEI: '미국 동부', KNEI: '유럽', KMDI: '지중해', KMEI: '중동', KAUI: '호주', KLEI: '남미 동부', KLWI: '남미 서부', KSAI: '남아프리카', KWAI: '서아프리카', KCI: '중국', KJI: '일본', KSEI: '동남아시아'};
  // 종합지수에서 항로가 차지하는 비중(%)과 산출 자료·포함 항목: 한국해양진흥공사 KCCI 표준기술서, 2026-12-22 확인
  const KCW = {KUWI: 15, KUEI: 10, KNEI: 10, KMDI: 5, KMEI: 5, KAUI: 5, KLEI: 5, KLWI: 5, KSAI: 2.5, KWAI: 2.5, KCI: 15, KJI: 10, KSEI: 10};
  const KC_STD = 'https://www.kobc.or.kr/ebz/common/file/KCCI_Standards.pdf';
  const FX_TOP = ['USD', 'EUR', 'JPY', 'CNH', 'GBP', 'AUD', 'CAD', 'HKD', 'SGD', 'NZD', 'THB', 'IDR', 'MYR', 'AED'];
  // 환율 찾기: 통화 코드·이름 말고 나라 이름으로도. 뒤 목록은 수출입은행이 고시하지 않는 통화(찾으면 없다고 알려 줌)
  const FX_AKA = {USD: '미국 달라 usa dollar $ 에콰도르 엘살바도르 푸에르토리코 괌', EUR: '유로존 euro € 독일 프랑스 이탈리아 스페인 네덜란드 벨기에 오스트리아 아일랜드 포르투갈 그리스 핀란드 크로아티아 슬로바키아 슬로베니아 리투아니아 라트비아 에스토니아 룩셈부르크 몰타 키프로스 사이프러스 불가리아', JPY: '일본 엔화 yen', CNH: '중국 위안화 인민폐 cny rmb yuan', GBP: '영국 pound sterling £ 잉글랜드', AUD: '호주 오스트레일리아', CAD: '캐나다', HKD: '홍콩', SGD: '싱가포르 싱가폴', NZD: '뉴질랜드', THB: '태국 타이 바트', IDR: '인도네시아 루피아', MYR: '말레이시아 링깃', AED: '아랍에미리트 uae 두바이 아부다비 디르함', SAR: '사우디아라비아 리얄 riyal', KWD: '쿠웨이트 디나르', BHD: '바레인 디나르', BND: '브루나이', CHF: '스위스 프랑 리히텐슈타인', DKK: '덴마크 크로네', NOK: '노르웨이 크로네', SEK: '스웨덴 크로나'};
  const FX_NO = {QAR: '카타르 리얄', OMR: '오만 리알', VND: '베트남 동', INR: '인도 루피', TWD: '대만 달러', PHP: '필리핀 페소', MXN: '멕시코 페소', BRL: '브라질 헤알', TRY: '튀르키예(터키) 리라', ZAR: '남아프리카공화국(남아공) 랜드', PLN: '폴란드 즈워티', CZK: '체코 코루나', HUF: '헝가리 포린트', RUB: '러시아 루블', EGP: '이집트 파운드', MNT: '몽골 투그릭', KZT: '카자흐스탄 텡게', UZS: '우즈베키스탄 숨', ILS: '이스라엘 셰켈', JOD: '요르단 디나르', PKR: '파키스탄 루피', BDT: '방글라데시 타카', KHR: '캄보디아 리엘', MMK: '미얀마 짯', LAK: '라오스 킵', CLP: '칠레 페소', PEN: '페루 솔', COP: '콜롬비아 페소', NGN: '나이지리아 나이라', KES: '케냐 실링', MAD: '모로코 디르함'};
  const fxKey = (s) => String(s || '').toLowerCase().replace(/\s+/g, '');
  function fxListHtml() {
    const x = exState(), d = x.q.fx && x.q.fx.data, q = fxKey(x.fxq); if (!d) return '';
    const all = FX_TOP.map((c) => d.rows.find((r) => r.c === c)).filter(Boolean).concat(d.rows.filter((r) => !FX_TOP.includes(r.c)));
    const hit = (r) => [r.c, r.n].concat(String(FX_AKA[r.c] || '').split(' '), String(FX_AKA[r.c] || '')).some((w) => fxKey(w).includes(q));
    const list = q ? all.filter(hit) : x.fxAll ? all : all.slice(0, 8), no = q ? Object.keys(FX_NO).filter((c) => !d.rows.some((r) => r.c === c) && fxKey(c + ' ' + FX_NO[c]).includes(q)) : [];
    const rows = list.map((r) => `<tr><th scope="row"><span class="xqc">${ccFlag(r.c.slice(0, 2))}<span>${r.c}${r.per > 1 ? ' ' + r.per : ''}</span><small>${esc(r.n)}</small></span></th><td class="num"><b>${won(r.b)}</b></td><td class="num">${qDiff(r.b, r.p, `${mdT(d.prev)} ${won(r.p || 0)}원`)}</td><td class="num">${r.t ? won(r.t) : '—'}</td></tr>`);
    const more = q || all.length <= 8 ? '' : `<div class="xqf"><button type="button" class="lk" id="ex-fxall" data-act="ex-fxall" aria-expanded="${!!x.fxAll}">${x.fxAll ? '주요 통화만 보기' : `${fmt(all.length)}개 통화 모두 보기`}${icon(x.fxAll ? 'up' : 'down')}</button></div>`;
    const none = !q ? '' : no.length ? `<ul class="xfn">${no.slice(0, 3).map((c) => `<li><b>${FX_NO[c]} ${c}</b><span class="sub">수출입은행이 고시하지 않는 통화</span></li>`).join('')}</ul>` : list.length ? '' : `<p class="nil xqn"><span>‘${esc(x.fxq.trim())}’에 맞는 통화가 없습니다.</span><button type="button" class="link" data-act="ex-fxx">지우기</button></p>`;
    return (rows.length ? qTable('통화별 원화 환율', ['통화', '기준율', '전날 대비', '받을 때'], rows) : '') + none + more + `<p class="sr" role="status">${q ? `통화 ${list.length}개` : ''}</p>`;
  }
  document.addEventListener('input', (e) => { if (e.target.id !== 'ex-fxq') return; exState().fxq = e.target.value; const b = $('#ex-fxl'); if (b) b.innerHTML = fxListHtml(); });
  document.addEventListener('keydown', (e) => { if (e.target.id === 'ex-fxq' && e.key === 'Escape' && e.target.value) { e.stopPropagation(); exAct('ex-fxx', {dataset: {}}); } });
  const qTable = (cap, heads, rows) => `<table class="dtb xqt"><caption class="sr">${cap}</caption><thead><tr>${heads.map((t, i) => { const [h, c] = [].concat(t); return `<th scope="col" class="${i ? (h ? 'num' : 'bar-c') : ''}${c ? ' ' + c : ''}">${h || '<span class="sr">크기 막대</span>'}</th>`; }).join('')}</tr></thead><tbody>${rows.join('')}</tbody></table>`;
  const qBar = (w) => `<td class="bar-c"><span class="fn-bar"><i style="width:${Math.max(1.5, 100 * w).toFixed(1)}%"></i></span></td>`;
  function exQuoteHtml() {
    const x = exState(), get = (k) => (exQOn(k) ? x.q[k] || {loading: true} : {}), K = get('kcci'), N = get('ncfi'), F = get('fx'), W = get('sea'), kd = K.data, nd = N.data, fd = F.data, sd = W.data;
    const rate = (c) => fd && fd.rows.find((r) => r.c === c), route = (c) => kd && kd.rows.find((r) => r.k === c), lead = (c) => nd && nd.rows.find((r) => r.k === c), nq = (r) => qDiff(r.v, r.p, `닝보발 ${mdT(nd.date)} 기준, 앞주 대비`);
    const fxc = (c, l) => { const r = rate(c); return r && {ic: 'coins', l, v: won(r.b), small: '원', badge: qDiff(r.b, r.p, '앞 영업일 대비'), f: `받을 때 ${won(r.t)}원`}; };
    const kcc = (c, l) => { const r = route(c); return r && {ic: 'ship', l, v: `${c === 'KCCI' ? '' : '<small class="cur">US$</small>'}${fmt(r.v)}`, badge: qDiff(r.v, r.p, '지난주 대비'), f: `${c === 'KCCI' ? '종합지수' : '40피트 1대'}${r.y ? ` · 1년 전 ${fmt(r.y)}` : ''}`}; };
    const cards = K.loading || F.loading ? '' : [fxc('USD', '미국 달러'), fxc('EUR', '유로'), kcc('KCCI', '<span>운임지수<span class="x-w"> KCCI</span></span>'), ...[['KUWI', '미국 서부'], ['KUEI', '미국 동부'], ['KNEI', '유럽']].map(([c, l]) => kcc(c, `<span>${l}<span class="x-w"> 운임</span></span>`)), fxc('JPY', '일본 옌 (100)'), fxc('CNH', '중국 위안')].filter(Boolean).slice(0, 4);
    const top = cards ? (cards.length === 4 ? scHtml('운임·환율 핵심 지표', cards) : '') : '<div class="sk-c" aria-busy="true"><span class="sk"></span><span class="sk"></span><span class="sk"></span><span class="sk"></span></div>';
    const list = kd ? kd.rows.filter((r) => KC[r.k] && r.v) : [], mx = Math.max(1, ...list.map((r) => r.v));
    const freight = `<section aria-labelledby="ex-kcci">${secH('ex-kcci', '부산발 해상 운임', kd ? `<span class="sub">${mdT(kd.date)} 발표 · 40피트 1대</span>` : '')}<div class="pnl pad">${kd ? qTable('부산발 항로별 40피트 컨테이너 운임', ['항로', '', ['비중', 'x-kw'], 'US$', '지난주 대비', kd.year && ['1년 전 대비', 'x-ky'], nd && '닝보(선행)'].filter((h) => h || h === ''), list.map((r) => `<tr><th scope="row">${KC[r.k]}</th>${qBar(r.v / mx)}<td class="num x-kw">${KCW[r.k] ? KCW[r.k] + '%' : ''}</td><td class="num"><b>${fmt(r.v)}</b></td><td class="num">${qDiff(r.v, r.p, `${mdT(kd.prev)} US$${fmt(r.p || 0)}`)}</td>${kd.year ? `<td class="num x-ky">${qDiff(r.v, r.y, `${kd.year} US$${fmt(r.y || 0)}`)}</td>` : ''}${nd ? `<td class="num">${lead(r.k) ? nq(lead(r.k)) : '<span class="sub" title="먼저 움직인다고 볼 만한 항로가 아닙니다">—</span>'}</td>` : ''}</tr>`)) : K.err ? exQNote('kcci', K) : exQWait(8)}</div></section>`;
    const fxBox = !exMeta().fx ? `<div class="pnl pad">${exKeyHtml('fx')}</div>` : `<div class="pnl pad">${fd ? `<div class="xq xfq"><label class="sr" for="ex-fxq">통화나 나라 이름으로 환율 찾기</label>${icon('search')}<input id="ex-fxq" type="text" class="hm-in" autocomplete="off" spellcheck="false" maxlength="30" placeholder="통화·나라 찾기 (예: 사우디, SAR)" value="${esc(x.fxq || '')}"></div><div id="ex-fxl">${fxListHtml()}</div>` : F.err ? exQNote('fx', F) : exQWait(6)}</div>`;
    const fx = `<section aria-labelledby="ex-fx">${secH('ex-fx', '환율', fd ? `<span class="sub">${mdT(fd.date)} 고시 · 원</span>` : '')}${fxBox}</section>`;
    const smx = sd ? Math.max(1, ...sd.rows.map((r) => r.v)) : 1, man = (v) => `${fmt(Math.round(v / 10))}만 원`;
    const sea = `<section aria-labelledby="ex-sea">${secH('ex-sea', '수출신고 평균 운임', sd ? `<span class="sub">${ym(sd.asOf)} · 40피트 1대</span>` : '')}<div class="pnl pad">${!exQOn('sea') ? '<p class="nil xqn"><span>공공데이터포털 인증키가 있어야 보입니다.</span><button type="button" class="link" data-act="ex-key" data-w="trade">키 넣기</button></p>' : sd ? qTable('도착지별 수출신고 평균 해상 운임', ['도착지', '', '운임', '전달 대비', '1년 전 대비'], sd.rows.map((r) => `<tr><th scope="row">${esc(r.n.replace(/^미국(?=[서동])/, '미국 '))}</th>${qBar(r.v / smx)}<td class="num"><b>${man(r.v)}</b></td><td class="num">${qDiff(r.v, r.p, r.p ? `전달 ${man(r.p)}` : '')}</td><td class="num">${qDiff(r.v, r.y, r.y ? `1년 전 ${man(r.y)}` : '')}</td></tr>`)) : W.err ? exQNote('sea', W) : exQWait(6)}</div></section>`;
    const out = (u, t) => `<a class="link" href="${u}" target="_blank" rel="noopener noreferrer">${t} ↗<span class="sr">, 새 탭에서 열림</span></a>`, nc = lead('KCCI'), no = '<span class="sub">미포함</span>';
    const mk = (n, s, w, when, v) => `<tr><th scope="row">${n}<small>${s}</small></th>${w ? qBar(w / 100) : '<td class="bar-c"></td>'}<td class="num">${w ? `<b>${w}%</b>` : no}</td><td class="num x-kw">${when}</td><td class="num">${v}</td></tr>`;
    const made = `<section aria-labelledby="ex-mk">${secH('ex-mk', 'KCCI를 만드는 자료', `<span class="sub xqs-l">${out(KC_STD, '산출 기준서')}</span>`)}<div class="pnl pad">${qTable('KCCI 산출 자료와 비중', ['자료', '', '비중', ['나오는 때', 'x-kw'], '이번 값'], [
      mk('물류사·포워더 운임', 'LX판토스 등 패널', 75, '매주 월 14시', '<span class="sub">개별 값 비공개</span>'),
      mk('선사 공표운임', '해양수산부', 25, '<span title="공표한 운임보다 10% 넘게 바뀔 때. 정기 공표는 3·6·9·12월">시행 15일 전</span>', out(DG + '15029607/openapi.do', '공표운임 API')),
      mk('닝보발 지수', '한 주쯤 먼저', 0, '매주 금요일', nc ? `<span class="xqv"><b>${fmt(Math.round(nc.v))}</b>${nq(nc)}</span>` : N.err ? '<button type="button" class="link" data-act="ex-q" data-k="ncfi">다시 시도</button>' : '<span class="spin"></span>'),
      mk('내 포워더 견적', '실제 청구액', 0, '요청할 때', '<span class="sub">직접 받기</span>')])}</div></section>`;
    const inc = (n, s, on) => `<tr class="${on ? '' : 'off'}"><th scope="row">${n}<small>${s}</small></th><td class="num">${on ? `<span class="xin">${icon('tick')}들어 있음</span>` : '별도 견적'}</td></tr>`;
    const items = `<section aria-labelledby="ex-it">${secH('ex-it', '운임 항목', '<span class="sub">KCCI 값에 들어 있나</span>')}<div class="pnl pad">${qTable('운임 항목별 KCCI 포함 여부', ['항목', 'KCCI'], [inc('해상운임', 'O/F', 1), inc('유류·통화 할증료', 'BAF · CAF · LSS · EBS', 1), inc('터미널 비용', 'THC'), inc('서류비·부두사용료·봉인료', 'DOC · WFG · Seal'), inc('내륙 운송·통관·대행 수수료', '')])}</div></section>`;
    return `${top}<div class="hg xg"><div class="hg-side">${freight}${made}${items}</div><div class="hg-side">${fx}${sea}</div></div>${exSrc([...(exMeta().fx ? [['fx', '한국수출입은행 환율', '영업일 11시쯤 바뀝니다', F]] : []), ['file', '한국해양진흥공사 KCCI', '매주 월요일 오후에 바뀝니다', K], ['file', '닝보 운임지수(NCFI)', '금요일 기준', N], ['trade', '관세청 해상수출 운송비용', '매달 한 번 바뀝니다', W, 'sea']])}`;
  }
  // 나라 칸: 우리나라와의 FTA, K-SURE 위험지수. 위험지수는 나라 이름으로만 잇습니다(코드 체계가 자료마다 달라 엉뚱한 나라가 붙지 않게)
  const RI_NM = {AE: '아랍에미리트연합', ZA: '남아프리카공화국', DO: '도미니카공화국', CY: '사이프러스', KG: '키르기즈공화국', BA: '보스니아헤르체코비나'};
  const riKey = (n) => String(n || '').replace(/\(.*?\)/g, '').replace(/[\s·.\-]/g, '');
  const ksRowOf = (rows, c) => { const nm = riKey(RI_NM[c] || koCountry(c)); return rows.find((r) => riKey(r.n) === nm || P.ktCountry(r.n) === c); };
  const exRiskOf = (d, c) => ksRowOf(d.rows, c);
  function exRuleHtml(c) {
    if (!exQOn('fta') || c === 'EU') return '';
    const x = exState(), f = x.q.fta || {loading: true}, k = x.q.risk || {loading: true};
    const row = (ic, t, body) => `<div class="xlb"><p class="xlb-h">${icon(ic)}<b>${t}</b></p><div class="xru">${body}</div></div>`;
    const wait = (q, t) => (t.err ? `${exQReg(t) ? exQLink(q) : '<span class="sub">불러오지 못했습니다</span>'}<button type="button" class="link" data-act="ex-q" data-k="${q}">다시 시도</button>` : `<span class="sub" aria-busy="true">${exWait('확인 중')}</span>`);
    const l = f.data && f.data.by[c], when = (d) => d.slice(0, 7).replace('-', '.'), ri = k.data && exRiskOf(k.data, c), lv = (n, v) => (v ? `<span><b class="${v >= 4 ? 'hi' : ''}">RI${v}</b> ${n}</span>` : '');
    const fta = !f.data ? wait('fta', f) : l ? l.slice().sort((a, b) => (a.k < b.k ? -1 : a.k > b.k ? 1 : a.d < b.d ? -1 : 1)).map((a) => `<span><b>${esc(a.n)}</b> ${a.k === 'on' ? `${when(a.d)} 발효` : '타결 · 발효 전'}</span>`).join('') : f.data.miss.length ? `<span class="sub">새 협정(${esc(f.data.miss.join(', '))})이 있어 확인이 필요합니다</span>` : '<span class="sub">발효된 협정 없음</span>';
    return row('stamp', 'FTA', fta) + row('chart', '위험지수', !k.data ? wait('risk', k) : ri ? `${lv('도매', ri.w)}${lv('식료품 제조', ri.f)}<small>5가 가장 높음</small>` : '<span class="sub">K-SURE 자료 없음</span>');
  }
  // 품목: 수출신고 때 세관장이 확인하는 요건(법령·기관·서류)
  function exReqHtml() {
    const x = exState(), k = 'req:' + x.hs; if (!exQOn(k)) return '';
    const t = x.q[k] || {loading: true}, d = t.data, part = d && d.total > d.checked, known = exHsKnown(x.hs), sure = d && (d.rows.length || (d.checked > 0 && known === true));
    const hs = (r) => (x.hs.length === 10 ? '' : `<span class="sub mono">${r.hs.length === d.checked && !part ? '모든 세부 코드' : hsDot(r.hs[0]) + (r.hs.length > 1 ? ` 외 ${fmt(r.hs.length - 1)}개` : '')}</span>`);
    return `<section aria-labelledby="ex-req">${secH('ex-req', '수출 요건', d && sure ? `<span class="sub">10자리 ${part ? `${fmt(d.total)}개 중 ${fmt(d.checked)}개` : `${fmt(d.checked)}개`} 확인</span>` : '')}<div class="pnl">${d ? (d.rows.length ? `<ul class="xl xrq">${d.rows.map((r) => `<li><span class="xl-t"><b>${esc(r.law || r.doc)}</b><small>${esc([r.org, r.law ? r.doc : ''].filter(Boolean).join(' · '))}</small></span>${hs(r)}</li>`).join('')}</ul>` : known === 'wait' ? exQWait(1) : !sure ? `<p class="nil">수출 요건을 확인하지 못했습니다. ${known === 'err' ? '부호표를 열지 못해 맞는 코드인지 알 수 없습니다.' : '부호표에 없는 코드라 요건이 있는지 없는지 알 수 없습니다. 코드를 먼저 확인해 주세요.'}</p>` : `<p class="nil">${part ? '확인한 코드에는 ' : ''}수출신고 때 세관이 확인하는 요건이 없습니다.</p>`) : t.err ? exQNote(k, t) : `<p class="nil" aria-busy="true">${exWait('관세청에서 확인하는 중…')}</p>`}</div></section>`;
  }
  const josa = (w, a, b) => { const c = String(w).charCodeAt(String(w).length - 1) - 0xac00; return c >= 0 && c < 11172 ? (c % 28 ? a : b) : b; };
  const exBarRow = (flag, name, w, big, small, me, sel) => `<tr class="${me ? 'me' : ''}"><th scope="row">${sel ? `<button type="button" class="xr" data-act="ex-sel" data-c="${sel}">${flag}<span>${esc(name)}</span></button>` : `<span class="xr">${flag}<span>${name}</span></span>`}</th><td class="bar-c"><span class="fn-bar"><i style="width:${Math.max(1.5, 100 * w).toFixed(1)}%"></i></span></td><td class="num"><b>${big}</b></td><td class="num">${small}</td></tr>`;

  /* 통관 문제 사례 (aT). 파일 하나를 받아 브라우저에서 셉니다. 품목 코드는 tools/build-cases.py 의 규칙으로 이은 것 */
  function exCaseModel(d, hs) {
    d._by = d._by || {}; if (d._by[hs]) return d._by[hs];
    const hit = d.items.map(([, c]) => !!c && (c.indexOf(hs) === 0 || (c.length === 4 && hs.indexOf(c) === 0))), B = exBuyers(), by = new Map(), why = new Map(), names = new Map(), it = new Map(); let total = 0, krN = 0;
    const get = (j) => { if (!by.has(j)) { const c = d.ctry[j], b = B.get(c); by.set(j, {c, n: c === 'EU' ? '유럽연합' : koCountry(c), u: 0, kr: 0, why: new Map(), buyers: b ? b.cos.size : 0, cos: b ? b.list : [], bq: b ? b.q : ''}); } return by.get(j); };
    const add = (m, k, n) => m.set(k, (m.get(k) || 0) + n);
    d.rows.forEach(([i, j, k, n]) => { if (!hit[i]) return; const o = get(j); total += n; o.u += n; add(o.why, k, n); add(why, k, n); add(it, i, n); });
    const kr = d.kr.filter((r) => hit[r[0]]); kr.forEach((r) => { krN += r[5]; get(r[1]).kr += r[5]; });
    it.forEach((n, i) => names.set(d.items[i][0], n));
    const rows = [...by.values()].sort((a, b) => b.u - a.u);
    return (d._by[hs] = {kind: 'cases', rows, total, krN, kr, why, names: [...names].sort((a, b) => b[1] - a[1])});
  }
  const exWhyName = (d, k) => d.why[k][1] || '그 밖의 ' + (d.cats[d.why[k][0]] === '기타' ? '이유' : d.cats[d.why[k][0]]);
  const exWhyTop = (m) => [...m.entries()].sort((a, b) => b[1] - a[1]);
  // aT 품목명은 길고 괄호가 많아 앞부분만 보이고 나머지는 툴팁으로
  const exItName = (n) => (/혼합물과 가루반죽/.test(n) ? (/^쌀가루/.test(n) ? '베이커리 믹스·반죽(쌀가루)' : '베이커리 믹스·반죽') : /^기타\(알코올/.test(n) ? '그 밖의 음료' : String(n).split(/[(\[]/)[0].trim() || n);
  function exCaseLink(c) {
    const x = exState(), d = x.cases; if (!d) return '';
    const m = exCaseModel(d, exHs6()), r = m.rows.find((q) => q.c === c); if (!r || !r.u) return '';
    return `<a class="xcl-a" href="#/export/hs/${x.hs}/cases">${icon('alert')}<span><b>통관 문제 사례 ${fmt(r.u)}건</b><small>가장 많은 이유: ${esc(exWhyName(d, exWhyTop(r.why)[0][0]))}</small></span>${icon('chev')}</a>`;
  }
  /* 나라별 라벨 규정: 그 나라 정부의 표시 안내 + 식약처 '수출국 표시규정 개정 소식'을 나라 이름으로 검색한 목록.
     주소는 2026-12-21 내장 브라우저로 모두 열어 확인. 식약처 게시판은 [나라] 괄호로 찾으면 글을 놓쳐서 이름만 넣습니다 */
  const LB_EU = 'AT BE BG HR CY CZ DK EE FI FR DE GR HU IE IT LV LT LU MT NL PL PT RO SK SI ES SE'.split(' ');
  const MFDS = 'https://www.mfds.go.kr/brd/', LB_EN = '영어', LB_KO = '한국어';
  const LB = {
    EU: [['EU 표시 안내 (FLIS)', 'https://food.ec.europa.eu/food-safety/labelling-and-nutrition/food-labelling-information-system-flis_en', LB_EN], ['EU 규정 1169/2011', 'https://eur-lex.europa.eu/eli/reg/2011/1169/oj', LB_EN]],
    US: [['FDA 표시 가이드', 'https://www.fda.gov/regulatory-information/search-fda-guidance-documents/guidance-industry-food-labeling-guide', LB_EN], ['영양성분표 자료', 'https://www.fda.gov/food/nutrition-food-labeling-and-critical-foods/industry-resources-changes-nutrition-facts-label', LB_EN], ['식약처 미국 표시기준 정보집', MFDS + 'm_1143/view.do?seq=163', LB_KO]],
    CA: [['CFIA 표시 안내', 'https://inspection.canada.ca/en/food-labels/labelling/industry', LB_EN], ['영양표·원재료 서식', 'https://www.canada.ca/en/health-canada/services/technical-documents-labelling-requirements/design-templates-nutrition-facts-list-ingredients.html', LB_EN]],
    GB: [['GOV.UK 표시 안내', 'https://www.gov.uk/guidance/food-labelling-giving-food-information-to-consumers', LB_EN]],
    AU: [['FSANZ 표시 안내', 'https://www.foodstandards.gov.au/business/labelling', LB_EN]],
    NZ: [['MPI 표시 규칙', 'https://www.mpi.govt.nz/food-business/labelling-composition-food-drinks/food-and-drink-labelling-and-composition-rules', LB_EN], ['FSANZ 표시 안내', 'https://www.foodstandards.gov.au/business/labelling', LB_EN]],
    SG: [['SFA 표시 요건', 'https://www.sfa.gov.sg/regulatory-standards-frameworks-guidelines/food-labelling-packaging-guidelines/labelling-requirements-for-food', LB_EN]],
    HK: [['CFS 표시 FAQ', 'https://www.cfs.gov.hk/english/faq/faq_03.html', LB_EN], ['영양표시 안내', 'https://www.cfs.gov.hk/english/programme/programme_nifl/programme_nifl.html', LB_EN]],
    JP: [['소비자청 식품표시', 'https://www.caa.go.jp/policies/policy/food_labeling/', '일본어']],
    CN: [['식약처 GB 7718-2025 문답', MFDS + 'm_1148/view.do?seq=1004', LB_KO]]
  };
  // 표시규정 소식에 그 나라 글이 2건 넘게 있는 곳(게시판 제목에 쓰는 이름). 없으면 해외 규제 정보 게시판으로
  const LB_MF = {US: '미국', JP: '일본', CA: '캐나다', GB: '영국', DE: '독일', CN: '중국', FR: '프랑스', AU: '호주', TW: '대만', NZ: '뉴질랜드', IE: '아일랜드', BE: '벨기에', HK: '홍콩', ES: '스페인', IN: '인도', CH: '스위스', AR: '아르헨티나', ID: '인도네시아', MX: '멕시코', TH: '태국', VN: '베트남', PH: '필리핀', AT: '오스트리아', EU: '유럽연합'};
  const LB_MG = {SG: '싱가포르', RU: '러시아', KZ: '카자흐스탄', SA: '사우디', MN: '몽골', MY: '말레이시아'};
  function exLabelLinks(c) {
    const eu = LB_EU.includes(c), mf = LB_MF[c] || (eu ? LB_MF.EU : ''), q = (b, w) => `${MFDS}${b}/list.do?srchTp=0&srchWord=${encodeURIComponent(w)}`;
    return [...(LB[c] || (eu ? LB.EU : [])), mf ? ['식약처 표시규정 소식', q('m_1148', mf), LB_KO] : ['식약처 해외 규제 정보', LB_MG[c] ? q('m_1143', LB_MG[c]) : MFDS + 'm_1143/list.do', LB_KO]];
  }
  const exLabelHtml = (c) => `<div class="xlb"><p class="xlb-h">${icon('tag')}<b>라벨 규정</b>${laOf(c) ? `<a class="link" href="#/export/customs/label/${laOf(c)}">예시와 사례 보기</a>` : ''}</p><ul class="xlb-l">${exLabelLinks(c).map(([t, u, lang]) => `<li><a href="${u}" target="_blank" rel="noopener noreferrer"><span>${esc(t)}</span><small>${lang}</small><i aria-hidden="true">↗</i><span class="sr">, 새 탭에서 열림</span></a></li>`).join('')}</ul></div>`;
  function exCasesHtml(src) {
    const x = exState(), d = x.cases, hs = exHs6();
    if (x.caseErr) return `${exTitle('', '', hs)}${exErrHtml('', {err: x.caseErr, code: ''})}${src}`;
    if (!d) return `${exTitle(exWait('통관 문제 사례를 여는 중…'), '', hs)}<div aria-busy="true">${exSkel()}</div>${src}`;
    const m = exCaseModel(d, hs), r = m.rows.find((q) => q.c === x.sel), used = m.names;
    const head = exTitle(`해외에서 통관 거부·폐기·리콜된 식품(aT) · ${esc(d.period)}`, exCsvBtn(m.total), hs);
    const wide = hs.length === 6 && exCaseModel(d, hs.slice(0, 4)).total > 0;
    if (!m.total) return `${head}<div class="empty"><b>이 품목으로 모인 사례가 없습니다</b><span>${wide ? '앞 4자리로 넓히면 비슷한 품목의 사례를 볼 수 있습니다.' : '가공식품(16~22류)이 아니면 사례를 이어 두지 않았습니다.'}</span>${wide ? `<button type="button" class="btn btn-sm" data-act="ex-hs" data-c="${hs.slice(0, 4)}">${hsDot(hs.slice(0, 4))} 전체 보기</button>` : ''}</div><div class="xg xgs">${exKrHtml(d, m, null)}</div>${src}`;
    const top = m.rows[0], cats = d.cats.map((n, i) => [n, [...m.why].reduce((a, [k, v]) => a + (d.why[k][0] === i ? v : 0), 0)]).sort((a, b) => b[1] - a[1]);
    const cards = scHtml('통관 문제 핵심 지표', [
      {ic: 'alert', l: '사례', v: fmt(m.total), small: '건', f: `${esc(exItName(used[0][0]))}${used.length > 1 ? ` 외 ${fmt(used.length - 1)}개 품목` : ''}`},
      {ic: 'globe', l: '가장 많은 나라', v: esc(top.n), f: `${fmt(top.u)}건 · 전체의 ${exPct(top.u / m.total)}`},
      {ic: 'stamp', l: '가장 많은 유형', v: esc(cats[0][0]), f: `${fmt(cats[0][1])}건 · 전체의 ${exPct(cats[0][1] / m.total)}`},
      {ic: 'tag', l: '한국산', v: fmt(m.krN), small: '건', f: m.krN ? `전체의 ${exPct(m.krN / m.total)}` : '이 품목에는 없습니다'}
    ]);
    return `${head}<div class="xcs">${cards}</div><div class="hg xg xcg"><div class="hg-side"><section aria-labelledby="ex-cc">${exCaseTable(d, m)}</section>${exKrHtml(d, m, r)}</div><div class="hg-side">${exWhyHtml(d, m, r)}${!r ? '' : r.c !== 'EU' ? exBuyHtml(m) : `<section class="pnl xlb-p" aria-label="${esc(r.n)} 라벨 규정">${exLabelHtml('EU')}</section>`}</div></div>${src}`;
  }
  function exCaseTable(d, m) {
    const x = exState(), list = m.rows.filter((r) => r.u), shown = exShown(list, 8);
    return `${secH('ex-cc', '나라별 사례', '<span class="sub">나라를 누르면 이유와 바이어가 나옵니다</span>')}<div class="pnl"><div class="ht-w"><table class="ht xtb xct xcc"><thead><tr><th scope="col">나라</th><th scope="col" class="x-u">사례</th><th scope="col" class="x-r">가장 많은 이유</th><th scope="col" class="n x-k2">한국산</th></tr></thead><tbody>
      ${shown.map((r) => { const w = exWhyTop(r.why)[0]; return `<tr class="${r.c === x.sel ? 'on' : ''}" data-exrow="${r.c}"><th scope="row"><button type="button" class="xr" id="ex-r-${r.c}" data-act="ex-sel" data-c="${r.c}" aria-pressed="${r.c === x.sel}">${ccFlag(r.c)}<span>${esc(r.n)}</span></button></th>
        <td class="x-u"><div class="xu"><span class="xb" aria-hidden="true"><i style="width:${Math.max(1.5, (100 * r.u) / list[0].u).toFixed(1)}%"></i></span><span class="xb-v"><b>${fmt(r.u)}건</b></span></div></td>
        <td class="x-r"><span class="xrw">${esc(exWhyName(d, w[0]))}<small>${fmt(w[1])}건</small></span></td><td class="n x-k2">${r.kr ? `<b>${fmt(r.kr)}건</b>` : '<span class="sub">—</span>'}</td></tr>`; }).join('')}</tbody></table></div>
      ${list.length > 8 ? `<div class="ht-f xf"><span>${fmt(list.length)}개 나라 중 ${fmt(shown.length)}개</span><button type="button" class="lk" data-act="ex-all" id="ex-all">${x.all ? '상위 8개만 보기' : '모두 보기'}${icon(x.all ? 'up' : 'down')}</button></div>` : ''}</div>`;
  }
  function exWhyHtml(d, m, r) {
    const src = r ? r.why : m.why, tot = r ? r.u : m.total, all = exWhyTop(src), list = all.slice(0, 8), rest = all.slice(8).reduce((a, q) => a + q[1], 0);
    if (!list.length) return '';
    return `<section aria-labelledby="ex-wy">${secH('ex-wy', r ? `<span class="xby-t">${ccFlag(r.c)}${esc(r.n)}에서 걸린 이유</span>` : '걸린 이유', r ? `<button type="button" class="lk" data-act="ex-sel" data-c="${r.c}">전체 나라 보기${icon('x')}</button>` : `<span class="sub">${fmt(tot)}건</span>`)}<div class="pnl pad"><ol class="xwy">${list.map(([k, n]) => `<li><span class="xwy-t"><b>${esc(exWhyName(d, k))}</b>${d.why[k][0] === d.cats.length - 1 || !d.why[k][1] ? '' : `<small>${esc(d.cats[d.why[k][0]])}</small>`}</span><span class="xwy-n"><b>${fmt(n)}</b>건</span><span class="fn-bar" aria-hidden="true"><i style="width:${((100 * n) / list[0][1]).toFixed(1)}%"></i></span></li>`).join('')}</ol>${rest ? `<p class="xh-f">그 밖의 이유 ${fmt(rest)}건</p>` : ''}</div></section>`;
  }
  // 한국산 사례: 원문 그대로. 이 품목에 없으면 식품 전체로
  function exKrHtml(d, m, r) {
    const x = exState(), all = x.krAll || !m.kr.length, list = (all ? d.kr : m.kr).filter((k) => !r || d.ctry[k[1]] === r.c), sum = list.reduce((a, k) => a + k[5], 0), shown = x.krMore ? list.slice(0, 60) : list.slice(0, 5), tot = d._krN || (d._krN = d.kr.reduce((a, k) => a + k[5], 0));
    const pick = m.kr.length ? `<div class="seg2" role="group" aria-label="품목 범위">${[[0, '이 품목'], [1, '식품 전체']].map(([v, l]) => `<button type="button" data-act="ex-krall" data-n="${v}" aria-pressed="${!!v === all}">${l}</button>`).join('')}</div>` : `<span class="sub">식품 전체 ${fmt(tot)}건</span>`;
    return `<section aria-labelledby="ex-kc">${secH('ex-kc', `${r ? esc(r.n) + '에서 걸린 ' : ''}한국산 사례${sum ? `<span class="pill">${fmt(sum)}건</span>` : ''}`, pick)}<div class="pnl">${shown.length ? `<ul class="xl xkc">${shown.map((k) => `<li>${ccFlag(d.ctry[k[1]])}<span class="xl-t"><b>${esc(exWhyName(d, k[2]))}${k[5] > 1 ? ` <span class="tn">${fmt(k[5])}건</span>` : ''}</b>${k[3] ? `<span class="xkc-o">${esc(k[3])}</span>` : ''}<small title="${esc(d.items[k[0]][0])}">${esc(koCountry(d.ctry[k[1]]))} · ${esc(exItName(d.items[k[0]][0]))}</small></span><span class="bdg${k[4] === '리콜' ? ' b-now' : ''}">${esc(k[4] || '조치 미상')}</span></li>`).join('')}</ul>` : `<p class="xby-n">${r ? esc(r.n) + '에서 걸린 ' : ''}한국산 사례가 없습니다.</p>`}${list.length > 5 ? `<div class="ht-f xf"><span>${x.krMore && list.length > 60 ? `앞 60가지 · 전부는 CSV로` : `${fmt(list.length)}가지 중 ${fmt(shown.length)}가지`}</span><button type="button" class="lk" data-act="ex-krmore">${x.krMore ? '접기' : '더 보기'}${icon(x.krMore ? 'up' : 'down')}</button></div>` : ''}</div></section>`;
  }
  function exErrHtml(w, t) {
    const reg = t.code === 'trade_not_registered', key = !!w && /_key_(invalid|missing)$/.test(t.code), k = EX_KEY[w];
    return `<section class="empty xerr" role="alert"><span class="ask-mark" aria-hidden="true">${icon(reg || key ? 'key' : 'alert')}</span><b>${reg ? '활용신청만 하면 열립니다' : key ? '인증키를 확인해 주세요' : '자료를 불러오지 못했습니다'}</b><span>${esc(t.err)}</span>
      <div class="chips">${reg ? `<a class="btn btn-primary" href="${k.url}" target="_blank" rel="noopener noreferrer">활용신청하러 가기 ↗</a>` : ''}<button type="button" class="btn${reg ? '' : ' btn-primary'}" data-act="ex-retry">${icon('cycle')}다시 시도</button>${reg || key ? `<button type="button" class="btn" data-act="ex-key" data-w="${w}">다른 인증키 넣기</button>` : ''}</div></section>`;
  }
  const exSkel = (rows) => `<div class="sk-c">${'<span class="sk"></span>'.repeat(4)}</div><div class="sk-t">${'<span class="sk"></span>'.repeat(rows || 6)}</div>`;
  function exCsv() {
    const x = exState(), t = x.trade[x.hs]; if (!t || !t.data) return;
    const m = exModel(t.data, x.per), head = ['HS 코드', '품목', '기간', '나라 코드', '나라', '수출액(US$)', '중량(kg)', 'kg당 US$', '지난해 같은 기간(US$)', '전년 대비(%)', '우리 바이어(곳)', '우리 바이어 회사'].concat(m.months);
    const lines = [head].concat(exSorted(m).map((r) => [hsDot(x.hs), exHsName(x.hs), `${m.months[m.months.length - x.per]}~${m.asOf}`, r.c, r.n, r.u, r.k, r.price == null ? '' : r.price.toFixed(3), r.pu, r.yoy == null ? '' : (r.yoy * 100).toFixed(1), r.buyers, r.cos.map((c) => c.name).join('; ')].concat(r.su)));
    exDown(lines, `korea-export-${x.hs}-${m.asOf}.csv`);
    toast(`${fmt(m.rows.length)}개 나라를 CSV로 내보냈습니다`);
  }
  function exMarketCsv() {
    const t = exState().market[exHs6()]; if (!t || !t.data) return;
    const m = exMktModel(t.data), hs = exHs6();
    exDown([['HS 코드', '품목', '나라 코드', '나라', '통계 연도', '수입액(US$)', '전년 대비(%)', '한국산 수입액(US$)', '한국산 비중(%)', '우리 바이어(곳)', '우리 바이어 회사', '출처']].concat(exSorted(m).map((r) => [hsDot(hs), exHsName(hs), r.c, r.n, r.y, r.u, r.yoy == null ? '' : (r.yoy * 100).toFixed(1), r.k, (r.sh * 100).toFixed(2), r.buyers, r.cos.map((c) => c.name).join('; '), 'UN Comtrade'])), `import-market-${hs}-${m.year}.csv`);
    toast(`${fmt(m.rows.length)}개 나라를 CSV로 내보냈습니다`);
  }
  // 나라·이유별로 묶은 줄 뒤에 한국산 원문 사례
  function exCaseCsv() {
    const d = exState().cases, hs = exHs6(); if (!d) return;
    const m = exCaseModel(d, hs), lines = [['HS 코드', '구분', '나라', '분류', '이유', '원문', 'aT 품목명', '조치', '건수', '자료 기간', '출처']];
    m.rows.forEach((r) => exWhyTop(r.why).forEach(([k, n]) => lines.push([hsDot(hs), '전체', r.n, d.cats[d.why[k][0]], exWhyName(d, k), '', '', '', n, d.period, 'aT 농식품 통관문제 사례'])));
    m.kr.forEach((k) => lines.push([hsDot(hs), '한국산', koCountry(d.ctry[k[1]]), d.cats[d.why[k[2]][0]], exWhyName(d, k[2]), k[3], d.items[k[0]][0], k[4], k[5], d.period, 'aT 농식품 통관문제 사례']));
    exDown(lines, `customs-cases-${hs}.csv`);
    toast(`사례 ${fmt(m.total)}건을 이유별로 묶어 CSV로 내보냈습니다`);
  }
  function exDown(lines, name) {
    const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob(['\ufeff' + lines.map((l) => l.map(csvCell).join(',')).join('\r\n')], {type: 'text/csv;charset=utf-8'})); a.download = name;
    document.body.appendChild(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 500);
  }
  function exShipCsv() {
    const all = (exState().ships || []).filter((s) => s.kind === 'decl');
    exDown([['수출신고번호', '바이어', '상태', '수리일', '적재의무기한', '통관 포장', '통관 중량(kg)', '선적 포장', '선적 중량(kg)', 'B/L 번호', '출항일', '배·항공편', '메모']].concat(all.map((s) => { const d = s.data; return [exNo(s), s.buyer, s.state, d.acc, d.due, d.pkg, d.wt, d.sPkg, d.sWt, d.bls.map((b) => b.bl).join(' '), d.bls.map((b) => b.dep).join(' '), d.vessel, s.memo]; })), `export-customs-${S.data.today}.csv`);
    toast(`수출 건 ${fmt(all.length)}건을 CSV로 내보냈습니다`);
  }
  // 그 나라를 골라 둔 채 회사 발굴로. 품목에 맞는 검색어도 넣어 둡니다(직접 쓴 검색어가 있으면 그대로)
  const EX_WORD = {1901: 'korean food, asian grocery', 1902: 'noodles, asian food', 2103: 'sauces, asian food', 2005: 'kimchi, korean food', 2106: 'korean food, asian food'};
  function exFind(c) {
    const a = adState(), en = AD_COUNTRIES.find(([k]) => k && P.ktCountry(k) === c);
    adMode('company'); a.eng = 'hunter'; a.country = en ? en[0] : '';
    if (!en) { let nm = c; try { nm = new Intl.DisplayNames(['en'], {type: 'region'}).of(c); } catch (e) { /* 코드 그대로 */ } a.q = a.exQ = nm; }
    else if (!a.q || a.q === a.exQ) a.q = a.exQ = EX_WORD[exState().hs.slice(0, 4)] || 'korean food, asian food';
    S.back = {hash: curHash(), y: window.scrollY};
    location.hash = '#/discover';
    toast(`찾을 나라: ${koCountry(c)} · 화살표를 누르면 찾습니다`);
  }
  // 그 나라 공개 수입 자료로. 같은 품목 코드를 골라 둡니다
  function exReg(c) {
    const h = hmState(), k = EX_REG[c], cfg = HM_SRC[k], cur = h[k], hs = exState().hs, hit = cfg.codes.map(([v]) => v).filter((v) => /^\d/.test(v) && (v.indexOf(hs.slice(0, 6)) === 0 || hs.indexOf(v) === 0));
    h.src = k;
    if (hit.length) { cur.codes = new Set(hit.sort((p, q) => q.length - p.length).slice(0, 1)); cur.custom = ''; }
    else if (['uk', 'ca', 'co', 'uy'].includes(k)) { cur.codes = new Set(); cur.custom = hs.slice(0, 6); }
    S.back = {hash: curHash(), y: window.scrollY};
    location.hash = '#/discover/search';
    toast(`${cfg.title} · 품목을 확인하고 찾으세요`);
  }

  /* 2·3 공통: 저장한 수출 건·화물 */
  const EX_STALE = 3 * 3600e3;
  async function exLoadShips(force) {
    const x = exState();
    if (x.shipBusy || (x.ships && !force)) return;
    x.shipBusy = true; x.shipErr = '';
    try { x.ships = (await apiGet({action: 'ships'})).list; } catch (e) { x.shipErr = e.message || String(e); }
    x.shipBusy = false; exDraw();
    const old = (x.ships || []).filter((s) => !s.end && exAge(s.at) > EX_STALE && exMeta()[s.kind]);
    if (old.length) exRefresh(true);
  }
  const exTs = (v) => Date.parse(String(v || '').replace(' ', 'T').slice(0, 16) + ':00+09:00');
  const exAge = (v) => { const t = exTs(v); return t ? Date.now() - t : Infinity; };
  const exAgo = (v) => { const m = Math.round(exAge(v) / 6e4); return !isFinite(m) ? '—' : m < 1 ? '방금' : m < 60 ? `${m}분 전` : m < 1440 ? `${Math.floor(m / 60)}시간 전` : `${Math.floor(m / 1440)}일 전`; };
  async function exRefresh(quiet, ids) {
    const x = exState();
    if (x.refreshing) return;
    x.refreshing = true; exDraw();
    try {
      const r = await apiPost(Object.assign({action: 'shipRefresh'}, ids ? {ids} : {}), '잠시 뒤 다시 눌러 주세요.');
      x.ships = r.list; r.changed.forEach((i) => x.fresh.add(i));
      if (r.changed.length) toast(`${fmt(r.changed.length)}건에 새 소식이 있습니다`); else if (!quiet) toast(r.checked ? `${fmt(r.checked)}건을 확인했습니다. 바뀐 건은 없습니다` : '새로 확인할 건이 없습니다');
      if (r.failed && !quiet) toast(`${fmt(r.failed)}건은 조회하지 못했습니다. 잠시 뒤 다시 눌러 주세요`, true);
    } catch (e) { if (!quiet) toast(e.message || String(e), true); else x.shipWarn = e.message || String(e); }
    x.refreshing = false; exDraw();
  }
  const exLast = (list) => list.reduce((a, s) => (!a || s.at > a ? s.at : a), '');
  const exRefBtn = (list, csv) => { const x = exState(), n = list.filter((s) => !s.end).length; return `<div class="xt-a"><span class="sub" role="status">${x.refreshing ? '새로 조회하는 중…' : list.length ? `마지막 조회 ${exAgo(exLast(list))}` : ''}</span><button type="button" class="btn btn-sm" data-act="ex-refresh" id="ex-refresh"${x.refreshing || !n ? ' disabled' : ''}${n ? '' : ' title="진행 중인 건이 없습니다"'}>${x.refreshing ? '<span class="spin"></span>' : icon('cycle')}지금 새로 조회</button>${csv ? `<button type="button" class="btn btn-sm" data-act="ex-scsv">${icon('download')}CSV</button>` : ''}</div>`; };

  // 수출 건: 적재의무기한 D-day
  const exDue = (d) => { if (d.done) return {k: 'ok', l: '선적 완료', n: null}; if (!d.due) return {k: '', l: '—', n: null}; const n = P.dayDiff(S.data.today, d.due); return n < 0 ? {k: 'bad', l: `${-n}일 지남`, n} : n <= 7 ? {k: 'warn', l: n ? `D-${n}` : '오늘까지', n} : {k: '', l: `D-${n}`, n}; };
  const exNo = (s) => (s.kind === 'decl' ? String(s.key).replace(/^(.{5})(.{2})(.{6,})$/, '$1-$2-$3') : s.key);
  const exStateBdg = (s) => { const d = s.data; if (s.kind === 'cargo') return `<span class="bdg ${s.end ? 'x-ok' : 'b-now'}">${esc(s.state || '확인 중')}</span>`; const due = exDue(d); return `<span class="bdg ${d.done ? 'x-ok' : due.k === 'bad' ? 'b-due' : /일부/.test(s.state) ? 'b-now' : 'b-wait'}">${d.done ? '선적 완료' : /일부/.test(s.state) ? '일부 선적' : '선적 전'}</span>`; };
  const exSteps = (list, label) => `<ol class="xst" aria-label="${label}">${list.map((s) => `<li class="${s.st}"${s.st === 'now' ? ' aria-current="step"' : ''}><span class="xst-d" aria-hidden="true">${icon(s.ic)}${s.st === 'done' ? `<i>${icon('tick')}</i>` : ''}</span><span class="xst-t"><b>${s.l}</b><small>${s.sub || (s.st === 'wait' ? '예정' : '')}</small></span></li>`).join('')}</ol>`;
  function declSteps(d) {
    const dep = d.bls.map((b) => b.dep).filter(Boolean).sort()[0], part = !d.done && (d.sPkg || d.sWt || d.bls.length), due = exDue(d);
    return exSteps([{l: '수출신고 수리', ic: 'stamp', st: 'done', sub: mdT(d.acc)},
      {l: '선적', ic: 'box', st: d.done ? 'done' : due.k === 'bad' ? 'bad' : 'now', sub: d.done ? `${fmt(d.sPkg)}${un(d.unit)}` : part ? `${fmt(d.sPkg)} / ${fmt(d.pkg)}${un(d.unit)}${due.n == null ? '' : ' · ' + due.l}` : due.n == null ? '대기' : due.n < 0 ? `기한 ${due.l}` : `${mdT(d.due)}까지 · ${due.l}`},
      {l: '출항', ic: 'ship', st: dep ? 'done' : d.done ? 'now' : 'wait', sub: dep ? mdT(dep) : ''}], '수출 진행 단계');
  }
  const CG_STEPS = [['입항', /입항/, 'ship'], ['하역·반입', /하선|하기|반입|보세운송/, 'box'], ['수입신고', /수입.*신고|수입신고/, 'stamp'], ['신고 수리', /수입.*수리|수리후|통관목록심사완료/, 'check'], ['반출', /반출/, 'truck']];
  function cargoSteps(d) {
    const evs = d.ev.slice().reverse(), hit = CG_STEPS.map(([, re]) => evs.find((e) => re.test(e.t) && !(re.source === '입항' ? false : /입항/.test(e.t))));
    let last = -1; hit.forEach((h, i) => { if (h) last = i; });
    return exSteps(CG_STEPS.map(([l, , ic], i) => ({l, ic, st: i < last || (i === last && i === 4) ? 'done' : i === last ? 'now' : 'wait', sub: hit[i] ? mdT(hit[i].at).split(' ')[0] : i < last ? '지남' : i === 0 && d.eta ? `${mdT(d.eta)} 예정` : ''})), '화물 진행 단계');
  }
  const kvs = (list, cls) => `<dl class="xkv${cls ? ' ' + cls : ''}">${list.filter(([, , v]) => v).map(([ic, k, v]) => `<div><dt><span class="xkv-i" aria-hidden="true">${icon(ic)}</span>${k}</dt><dd>${v}</dd></div>`).join('')}</dl>`;
  const EX_UNIT = {CT: '박스', BX: '박스', CS: '케이스', PL: '팔레트', BG: '포대', DR: '드럼', RO: '롤', EA: '개', PK: '포장', GT: '포장', VR: '포장'};
  const un = (u) => (u ? EX_UNIT[String(u).toUpperCase()] || esc(u) : '');
  const wt = (n, u) => (n ? fmt(n) + (u || 'kg').toLowerCase() : '');
  // 저장·고치기 줄 (바이어는 파이프라인 회사 이름에서 고르거나 직접 씀)
  function exMemoHtml(s, isNew) {
    const x = exState(), busy = x.busy.save, id = s.id || 'new';
    return `<form class="xm" data-exsave="${isNew ? 'new' : esc(s.id)}" autocomplete="off"><label><span class="xm-l">${icon('building')}바이어</span><input type="text" class="hm-in" name="buyer" id="ex-b-${id}" list="ex-cos" value="${esc(s.buyer || '')}" placeholder="회사 이름"></label><label><span class="xm-l">${icon('pen')}메모</span><input type="text" class="hm-in" name="memo" id="ex-m-${id}" value="${esc(s.memo || '')}" placeholder="예: 1차 발주 20피트 1대" maxlength="300"></label>
      <button class="btn ${isNew ? 'btn-primary' : ''}" type="submit"${busy ? ' disabled' : ''}>${busy ? '<span class="spin"></span> 저장 중' : isNew ? `${icon('plus')}목록에 저장` : '저장'}</button>${isNew ? '<button type="button" class="btn" data-act="ex-x">닫기</button>' : `<button type="button" class="btn xdel" data-act="ex-del" data-id="${esc(s.id)}" aria-label="목록에서 지우기">${icon('trash')}지우기</button>`}</form>`;
  }
  const exCosList = () => `<datalist id="ex-cos">${[...exCos().keys()].slice(0, 400).map((c) => `<option value="${esc(c)}"></option>`).join('')}</datalist>`;
  const buyerLine = (s) => { if (!s.buyer) return '<span class="muted">바이어 미지정</span>'; const c = exCos().get(s.buyer); return `${c && /^[A-Z]{2}$/.test(c) ? ccFlag(c) : ''}<span translate="no">${esc(s.buyer)}</span>`; };
  const exShip = (d) => (d.vessel ? `<span translate="no">${esc(d.vessel)}</span>` : '<span class="muted">선적 전</span>');
  // 실시간 물류의 좁은 칸용
  function declFacts(d) {
    return kvs([['building', '수출자', esc(d.shipper)], ['factory', '제조자', esc(d.maker)], ['ship', '배·항공편', exShip(d)], ['stamp', '통관', `${fmt(d.pkg)}${un(d.unit)} · ${wt(d.wt)}`], ['box', '선적', d.sPkg || d.sWt ? `${fmt(d.sPkg)}${un(d.unit)} · ${wt(d.sWt)}` : '아직 없음'], ['cal', '적재의무기한', esc(d.due)]]);
  }
  // 수출 통관의 상세: 네 가지 사실 · 선적 현황 · B/L 목록
  function declOverview(d) {
    const due = exDue(d), r = d.done ? 100 : d.wt ? pct(d.sWt, d.wt) : pct(d.sPkg, d.pkg), bls = d.bls.slice().sort((a, b) => (a.dep < b.dep ? -1 : 1));
    const line = (ic, l, a, b, u) => (b ? `<li>${icon(ic)}<span>${l}</span><b>${fmt(a)}<small> / ${fmt(b)}${u}</small></b></li>` : '');
    return `<div class="xov">${kvs([['building', '수출자', esc(d.shipper) || '—'], ['factory', '제조자', esc(d.maker) || '—'], ['ship', '배·항공편', exShip(d)], ['cal', '적재의무기한', d.due ? `${esc(d.due)}${due.n == null ? '' : `<span class="xd ${due.k}">${due.l}</span>`}` : '—']], 'xov-k')}
      <div class="xov-b"><section><h4>${icon('box')}선적 현황<b class="xov-p">${r}%</b></h4><span class="xb" aria-hidden="true"><i class="${d.done ? 'ok' : ''}" style="width:${Math.min(100, r)}%"></i></span><ul class="xov-m">${line('cont', '포장', d.sPkg, d.pkg, un(d.unit))}${line('scale', '중량', d.sWt, d.wt, 'kg')}</ul></section>
      <section><h4>${icon('file')}B/L${bls.length ? `<span class="pill">${fmt(bls.length)}건</span>` : ''}</h4>${bls.length ? `<ul class="xov-l">${bls.map((b) => `<li><span class="xov-n"><span class="mono" translate="no">${esc(b.bl)}</span><button type="button" class="xh-cp" data-act="ex-copy" data-text="${esc(b.bl)}" aria-label="B/L ${esc(b.bl)} 복사" title="복사">${icon('copy')}</button></span><span class="xov-d">${b.dep ? `${icon('ship')}${esc(b.dep)} 출항` : '출항 전'}</span><span class="xov-w">${[b.pkg ? fmt(b.pkg) + un(b.unit) : '', wt(b.wt)].filter(Boolean).join(' · ')}</span></li>`).join('')}</ul>` : '<p class="xov-e">배나 비행기에 실리면 B/L 번호와 출항일이 여기에 나옵니다.</p>'}</section></div></div>`;
  }

  /* 2. 수출 통관 */
  function exShipsState(html, rows) {
    const x = exState();
    if (x.shipErr) return `<section class="empty xerr" role="alert"><span class="ask-mark" aria-hidden="true">${icon('alert')}</span><b>목록을 불러오지 못했습니다</b><span>${esc(x.shipErr)}</span><div class="chips"><button type="button" class="btn btn-primary" data-act="ex-retry">${icon('cycle')}다시 시도</button></div></section>`;
    if (!x.ships) return `<div aria-busy="true"><p class="sr" role="status">저장한 목록을 불러오는 중입니다</p>${exSkel(rows)}</div>`;
    return html();
  }
  function exFoundHtml(w) {
    const x = exState(), f = x.found[w];
    if (!f) return '';
    if (f.many) return `<div class="xfd"><p class="sub"><b>${fmt(f.many.length)}건</b>이 같은 번호로 나왔습니다. 볼 화물을 고르세요.</p><ul class="pnl xl">${f.many.map((m) => `<li><span class="xl-t"><b translate="no">${esc(m.goods || m.mt)}</b><small class="mono">${esc([m.mt, m.bl, m.eta].filter(Boolean).join(' · '))}</small></span><button type="button" class="btn btn-sm" data-act="ex-pick" data-mt="${esc(m.mt)}">이 화물 보기</button></li>`).join('')}</ul></div>`;
    const saved = (x.ships || []).find((s) => s.kind === f.kind && s.key === f.key);
    return `<div class="xfd pnl pad" role="region" aria-label="조회 결과"><div class="xfd-h"><span class="xkv-i" aria-hidden="true">${icon(f.kind === 'decl' ? 'stamp' : 'cont')}</span><b class="mono" translate="no">${esc(exNo(f))}</b><button type="button" class="xh-cp" data-act="ex-copy" data-text="${esc(exNo(f))}" aria-label="${esc(exNo(f))} 복사" title="복사">${icon('copy')}</button>${exStateBdg(f)}${saved ? '<span class="pill ok">목록에 있음</span>' : ''}</div>${f.kind === 'decl' ? declSteps(f.data) + declOverview(f.data) : cargoSteps(f.data) + cargoFacts(f.data)}${exMemoHtml({buyer: saved ? saved.buyer : '', memo: saved ? saved.memo : ''}, true)}</div>`;
  }
  const EX_NO_HINT = '수출신고필증 맨 위에 있는 번호입니다. 여러 건은 띄어 써서 한 번에 넣을 수 있습니다.';
  function exCustomsHtml() {
    const x = exState(), on = exMeta().decl, f = x.form;
    const look = on ? `<section class="pnl pad xlook" aria-labelledby="ex-lk"><form id="ex-decl" autocomplete="off"><label id="ex-lk" for="ex-no">수출신고번호로 조회</label><div class="ch-keyrow"><input id="ex-no" type="text" class="hm-in mono" inputmode="text" autocapitalize="characters" spellcheck="false" placeholder="12345-26-123456X" value="${esc(f.no)}" aria-describedby="ex-no-h"><button class="btn btn-primary" type="submit"${x.busy.decl ? ' disabled' : ''}>${x.busy.decl ? '<span class="spin"></span> 조회 중' : `${icon('search')}조회`}</button></div><p class="xh-t${x.declErr ? ' bad' : ''}" id="ex-no-h"${x.declErr ? ' role="alert"' : ''}>${x.declErr ? esc(x.declErr) : x.bulk || EX_NO_HINT}</p></form>${exFoundHtml('decl')}</section>`
      : `<section class="pnl pad">${exKeyHtml('decl')}</section>`;
    const src = exSrc([['decl', '유니패스 수출이행내역', '조회할 때마다 관세청에서 바로 받습니다'], ['food', '식품안전나라 식품원재료', '목록을 받아 두고 씁니다']]);
    const body = exShipsState(() => {
      const all = x.ships.filter((s) => s.kind === 'decl'), soon = all.filter((s) => !s.data.done && exDue(s.data).n != null && exDue(s.data).n <= 7), wait = all.filter((s) => !s.data.done), done = all.filter((s) => s.data.done);
      if (!all.length) return on ? `<div class="empty"><span class="ask-mark" aria-hidden="true">${icon('stamp')}</span><b>저장한 수출 건이 없습니다</b><span>위에서 수출신고번호를 조회해 저장하면, 적재 기한과 선적·출항을 여기서 이어서 챙깁니다.</span></div>` : '';
      const next = soon.filter((s) => exDue(s.data).n >= 0).sort((a, b) => (a.data.due < b.data.due ? -1 : 1))[0], late = soon.filter((s) => exDue(s.data).n < 0).length, kg = done.reduce((a, s) => a + s.data.sWt, 0);
      const cards = scHtml('수출 통관 현황', [
        {ic: 'clock', l: '기한 임박', v: fmt(soon.length), small: '건', badge: late ? `<span class="tb late">${fmt(late)}건 지남</span>` : '', f: next ? `다음 기한 ${mdT(next.data.due)} · ${exDue(next.data).l}` : '7일 안에 기한이 오는 건'},
        {ic: 'box', l: '선적 남음', v: fmt(wait.length), small: '건', mtr: pct(wait.length, all.length), f: `저장한 ${fmt(all.length)}건 중`},
        {ic: 'ship', l: '선적 완료', v: fmt(done.length), small: '건', mtr: pct(done.length, all.length), f: `선적 중량 ${exTon(kg)}톤`},
        {ic: 'building', l: '거래 바이어', v: fmt(new Set(all.map((s) => s.buyer).filter(Boolean)).size), small: '곳', f: `바이어 미지정 ${fmt(all.filter((s) => !s.buyer).length)}건`}]);
      const tabs = [['all', '전체', all], ['soon', '기한 임박', soon], ['wait', '선적 남음', wait], ['done', '선적 완료', done]], cur = tabs.find(([k]) => k === x.tab.customs) || tabs[0];
      const list = cur[2].slice().sort((a, b) => a.data.done - b.data.done || (a.data.done ? (a.data.acc < b.data.acc ? 1 : -1) : a.data.due < b.data.due ? -1 : 1));
      return `${cards}<section aria-labelledby="ex-cl"><div class="sh"><h2 id="ex-cl">저장한 수출 건</h2>${exRefBtn(all, true)}</div><div class="pnl"><div class="ht-bar">${exTabs('customs', tabs)}</div><div class="ht-w"><table class="ht xtb xcl"><thead><tr><th scope="col">수출 건</th><th scope="col" class="x-s">상태</th><th scope="col" class="x-k">수리일</th><th scope="col"><span class="xtip" data-tip="수리된 날부터 30일 안에 배나 비행기에 실어야 하는 날. 지나면 수출신고 수리가 취소될 수 있습니다.">적재의무기한</span></th><th scope="col" class="x-p">선적 중량</th><th scope="col" class="x-b">출항</th><th scope="col"><span class="sr">펼치기</span></th></tr></thead><tbody>
        ${list.length ? list.map(declRow).join('') : `<tr><td colspan="7" class="ht-nil">${cur[0] === 'soon' ? '7일 안에 기한이 오는 건이 없습니다.' : '해당하는 건이 없습니다.'}</td></tr>`}</tbody></table></div></div></section>`;
    }, 5);
    return `${look}${body}${exFoodHtml()}${exCosList()}${src}`;
  }
  const exTabs = (w, tabs) => { const cur = exState().tab[w]; return `<div class="tabs" role="group" aria-label="목록 거르기">${tabs.map(([k, l, r]) => `<button type="button" aria-pressed="${cur === k}" aria-selected="${cur === k}" data-act="ex-tab" data-w="${w}" data-k="${k}" id="ex-t-${w}-${k}">${l}<span class="tn">${fmt(r.length)}</span></button>`).join('')}</div>`; };
  function declRow(s) {
    const x = exState(), d = s.data, due = exDue(d), open = x.open === s.id, r = d.pkg ? pct(d.sPkg, d.pkg) : d.wt ? pct(d.sWt, d.wt) : 0, dep = d.bls.map((b) => b.dep).filter(Boolean).sort()[0];
    return `<tr class="${open ? 'on' : ''}" data-exopen="${esc(s.id)}"><th scope="row" class="c-who"><button type="button" class="xo" id="ex-o-${esc(s.id)}" data-act="ex-open" data-id="${esc(s.id)}" aria-expanded="${open}"><b class="mono" translate="no">${esc(exNo(s))}</b><span class="xo-b">${buyerLine(s)}</span><span class="xo-s">${exStateBdg(s)}</span></button></th>
      <td class="x-s">${exStateBdg(s)}${x.fresh.has(s.id) ? '<span class="pill new">새 소식</span>' : ''}</td><td class="x-k">${mdT(d.acc).split(' ')[0] || '—'}</td><td>${d.done ? '<span class="muted">—</span>' : `<span class="xd ${due.k}">${due.l}</span><small class="sub">${mdT(d.due)}</small>`}</td>
      <td class="x-p"><span class="xw"><span class="fn-bar" aria-hidden="true"><i style="width:${r}%"></i></span><small>${wt(d.sWt) || '0kg'} / ${wt(d.wt)}</small></span></td><td class="x-b">${dep ? `${mdT(dep)}<small class="sub xcl-v" translate="no">${icon('ship')}${esc(d.vessel)}</small>` : '<span class="muted">—</span>'}</td><td class="x-c">${icon(open ? 'up' : 'down')}</td></tr>
      ${open ? `<tr class="xdt"><td colspan="7">${declSteps(d)}${declOverview(d)}${exMemoHtml(s)}<p class="xnote">${dep ? `<a class="link" href="#/export/cargo/${esc(s.id)}">실시간 물류에서 보기</a>` : '수리된 날부터 30일 안에 배나 비행기에 실어야 합니다(관세법 제251조). 늦어질 것 같으면 세관에 기간 연장을 신청하세요.'}</p></td></tr>` : ''}`;
  }
  function exFoodHtml() {
    const x = exState(), f = x.food, on = exMeta().food;
    const tone = (u) => (/제한/.test(u) ? 'b-wait' : /불가|금지|사용할 수 없/.test(u) ? 'b-due' : 'x-ok');
    const res = f.err ? `<p class="xh-t bad" role="alert">${esc(f.err)}</p>` : f.res ? (f.res.list.length ? `<div class="ht-w"><table class="ht xtb xfo"><thead><tr><th scope="col">원재료</th><th scope="col">분류</th><th scope="col">쓰는 부위</th><th scope="col">사용 조건</th></tr></thead><tbody>${f.res.list.map((r) => `<tr><th scope="row"><b>${esc(r.ko)}</b><small class="sub" translate="no">${esc([r.en, r.sci].filter(Boolean).join(' · '))}</small></th><td>${esc(r.cls || '—')}</td><td>${esc(r.part || '—')}</td><td>${r.use ? `<span class="bdg ${tone(r.use)}">${esc(r.use)}</span>` : '—'}${r.note ? `<small class="sub">${esc(r.note)}</small>` : ''}</td></tr>`).join('')}</tbody></table></div>${f.res.total > f.res.list.length ? `<p class="ht-f">${fmt(f.res.total)}개 중 ${fmt(f.res.list.length)}개 · 이름을 더 자세히 넣으면 좁혀집니다</p>` : ''}` : `<p class="nil">‘${esc(f.res.q)}’로 나온 원재료가 없습니다. 더 짧은 이름으로 찾아 보세요.</p>`) : '';
    const M = exMeta(), db = M.foodDb, sy = f.sync, card = (ic, b, t, btns) => `<div class="xfw"><span class="xkv-i" aria-hidden="true">${icon(ic)}</span><div><b>${b}</b><p>${t}</p>${f.syncErr ? `<p class="xe" role="alert">${esc(f.syncErr)}</p>` : ''}</div><div class="xfw-b">${btns}</div></div>`;
    const body = !on ? `<details class="xfo-k"${x.keyOpen === 'food' ? ' open' : ''}><summary>${icon('key')}식품안전나라 인증키를 넣으면 쓸 수 있습니다</summary>${exKeyHtml('food', true)}</details>`
      : sy ? `<div class="xfw"><span class="xkv-i" aria-hidden="true">${icon('download')}</span><div role="status"><b>원재료 목록을 받는 중</b><p>${sy.total ? `${fmt(sy.rows)} / ${fmt(sy.total)}건` : '식품안전나라에 연결하는 중'} · 이 화면을 열어 두세요</p><span class="xb" aria-hidden="true"><i style="width:${sy.total ? Math.max(2, pct(sy.rows, sy.total)) : 2}%"></i></span></div></div>`
      : M.foodWait ? card('key', '이용신청만 하면 열립니다', '인증키는 맞아서 저장해 두었습니다. 식품안전나라 ‘식품원재료 정보’에서 <b>OpenAPI 이용신청</b>을 누르면 바로 승인됩니다.', `<a class="btn btn-primary" href="${FOOD_PAGE}" target="_blank" rel="noopener noreferrer">이용신청하러 가기 ↗</a><button type="button" class="btn" data-act="ex-fsync">${icon('cycle')}신청했어요</button>`)
      : !db ? card('download', '원재료 목록을 한 번 받아 둡니다', '약 2만 5천 건, 1~2분 걸립니다. 그다음부터는 바로 찾습니다.', `<button type="button" class="btn btn-primary" data-act="ex-fsync">${icon('download')}${f.syncErr ? '이어서 받기' : '목록 받기'}</button>`)
      : `<form id="ex-food" class="xfo-f" autocomplete="off"><label for="ex-fq" class="sr">원재료 이름</label><input id="ex-fq" type="text" class="hm-in" placeholder="원재료 이름 (예: 밀, 새우, 마늘)" value="${esc(f.q)}"><button class="btn" type="submit"${x.busy.food ? ' disabled' : ''}>${x.busy.food ? '<span class="spin"></span> 찾는 중' : `${icon('search')}찾기`}</button><span class="sub">수입국 기준은 나라마다 달라 따로 확인해야 합니다</span></form>${f.syncErr ? `<p class="xh-t bad xfo-e" role="alert">${esc(f.syncErr)}</p>` : ''}${res}`;
    return `<section aria-labelledby="ex-fd"><div class="sh"><h2 id="ex-fd">식품원재료 확인<span class="dt-t">국내 기준</span></h2>${on && db && !sy && !M.foodWait ? `<span class="sub">${fmt(db.rows)}건 · ${esc(String(db.at).slice(0, 10))} 받음 <button type="button" class="lk" data-act="ex-fsync" data-fresh="1">새로 받기${icon('cycle')}</button></span>` : ''}</div><div class="pnl">${body}</div></section>`;
  }

  // 목록을 3,000건씩 이어 받습니다(서버가 다 받았다고 할 때까지)
  async function exFoodSync(fresh) {
    const x = exState(), f = x.food;
    if (f.sync) return;
    f.sync = {rows: 0, total: 0}; f.syncErr = ''; exDraw();
    try {
      for (let i = 0; i < 40; i++) {
        const r = await apiPost({action: 'foodSync', fresh: !!fresh && !i}, '잠시 뒤 이어서 받아 주세요.');
        if (r.done) { S.data.api.expMeta = r.meta; f.res = null; toast(`원재료 ${fmt(r.rows)}건을 받았습니다`); break; }
        f.sync = r; exDraw();
      }
    } catch (e) { f.syncErr = e.message || String(e); if (e.code === 'food_not_registered') { S.data.api.expMeta = Object.assign({}, exMeta(), {foodWait: true}); f.syncErr = '아직 신청 내역이 보이지 않습니다. 방금 신청했다면 몇 분 뒤 다시 눌러 주세요.'; } else if (exMeta().foodWait) S.data.api.expMeta = Object.assign({}, exMeta(), {foodWait: false}); }
    f.sync = null; exDraw();
  }

  /* 3. 실시간 물류 */
  // 좁은 화면에서는 고른 화물 바로 아래에, 넓은 화면에서는 오른쪽에 자세히 보여 줍니다
  const exNarrow = matchMedia('(max-width:860px)');
  exNarrow.addEventListener('change', () => { if (S.page === 'export' && exState().sub === 'cargo') exDraw(); });
  // 자리: pre 선적 전 · sea 이동 중 · port 통관·반입 중 · done 끝
  function exWhere(s) {
    const d = s.data;
    if (s.kind === 'decl') { const dep = d.bls.map((b) => b.dep).filter(Boolean).sort().pop(); return !d.done && !dep ? 'pre' : dep && P.dayDiff(dep, S.data.today) > 60 ? 'done' : 'sea'; }
    if (s.end) return 'done';
    return d.ev.some((e) => /입항|하선|반입|수입/.test(e.t)) ? 'port' : 'sea';
  }
  const WH = {pre: ['선적 전', 'b-wait'], sea: ['이동 중', 'b-now'], port: ['통관·반입 중', 'b-now'], done: ['끝', 'x-ok']};
  const exLatest = (s) => { const d = s.data; if (s.kind === 'cargo') return {t: (d.ev[0] || {}).t || d.prog || d.clear, at: (d.ev[0] || {}).at || d.at}; const dep = d.bls.map((b) => b.dep).filter(Boolean).sort().pop(); return dep ? {t: '출항', at: dep} : d.done ? {t: '선적 완료', at: d.acc} : {t: '수출신고 수리', at: d.acc}; };
  function exRoute(s) {
    const d = s.data, w = exWhere(s), c = s.kind === 'decl' ? exCos().get(s.buyer) : '', from = s.kind === 'decl' ? '한국' : d.from || koCountry(d.fromC) || '출발지', to = s.kind === 'decl' ? (c && /^[A-Z]{2}$/.test(c) ? koCountry(c) : '도착지 미지정') : d.to || '한국';
    const p = w === 'pre' ? 6 : w === 'sea' ? 50 : 94;
    return {from, to, p, fc: s.kind === 'decl' ? 'KR' : d.fromC, tc: s.kind === 'decl' ? c : 'KR', w};
  }
  function exRouteHtml(s, big) {
    const r = exRoute(s), f = (c) => (c && /^[A-Z]{2}$/.test(c) ? ccFlag(c) : '');
    return `<span class="xrt${big ? ' big' : ''} w-${r.w}"><span class="xrt-p">${f(r.fc)}${esc(r.from)}</span><span class="xrt-l" aria-hidden="true"><i style="width:${r.w === 'done' ? 100 : r.w === 'pre' ? 0 : r.p}%"></i><em style="left:${r.p}%">${icon(r.w === 'pre' ? 'box' : 'ship')}</em></span><span class="xrt-p">${f(r.tc)}${esc(r.to)}</span></span>`;
  }
  function cargoFacts(d) {
    return kvs([['tag', '품명', `<span translate="no">${esc(d.goods)}</span>`], ['ship', '배·항차', d.vessel ? `<span translate="no">${esc([d.vessel, d.voy].filter(Boolean).join(' · '))}</span>` : ''], ['anchor', '선사', esc(d.line)], ['truck', '포워더', esc(d.fwd)], ['cal', '입항 예정', esc(d.eta)], ['stamp', '세관', esc(d.customs)], ['scale', '화물', [d.pkg ? fmt(d.pkg) + un(d.unit) : '', wt(d.wt, d.wu)].filter(Boolean).join(' · ')], ['cont', '컨테이너', d.cntr ? `<span class="mono">${esc(d.cntr)}</span>${d.cntrN > 1 ? ` 외 ${d.cntrN - 1}` : ''}` : ''], ['file', 'M B/L', d.mbl ? `<span class="mono">${esc(d.mbl)}</span>` : ''], ['file', 'H B/L', d.hbl ? `<span class="mono">${esc(d.hbl)}</span>` : ''], ['hash', '화물관리번호', d.mt ? `<span class="mono">${esc(d.mt)}</span>` : '']]);
  }
  const exTl = (ev) => `<ol class="xtl">${ev.map((e, i) => `<li class="${i ? '' : 'now'}"><span class="xtl-d" aria-hidden="true">${icon(/입항|출항|하선/.test(e.t) ? 'ship' : /신고|수리|심사|세관/.test(e.t) ? 'stamp' : /반출|운송/.test(e.t) ? 'truck' : 'box')}</span><span class="xtl-t"><b>${esc(e.t)}</b>${e.place || e.note ? `<small>${esc([e.place, e.note].filter(Boolean).join(' · '))}</small>` : ''}</span><time datetime="${esc(String(e.at).replace(' ', 'T'))}">${mdT(e.at)}</time></li>`).join('')}</ol>`;
  function exCargoDetail(s) {
    const d = s.data, decl = s.kind === 'decl', w = exWhere(s);
    const ev = decl ? d.bls.filter((b) => b.dep).sort((a, b) => (a.dep < b.dep ? 1 : -1)).map((b) => ({t: '출항', at: b.dep, place: `B/L ${b.bl}`, note: `${fmt(b.pkg)}${un(b.unit)} · ${wt(b.wt)}`})).concat([{t: '수출신고 수리', at: d.acc, place: exNo(s), note: ''}]) : d.ev;
    return `<div class="xcd pnl"><div class="xcd-h"><div><h3 class="mono" translate="no">${esc(decl ? (d.bls[0] || {}).bl || exNo(s) : d.hbl || d.mbl || s.key)}</h3><p class="xo-b">${buyerLine(s)}${s.memo ? `<span class="muted">· ${esc(s.memo)}</span>` : ''}</p></div><span class="bdg ${WH[w][1]}">${decl || w === 'sea' ? WH[w][0] : esc(s.state)}</span></div>
      <div class="xcd-r">${exRouteHtml(s, true)}</div>
      ${decl ? '' : `<div class="xcd-s">${cargoSteps(d)}</div>`}
      <div class="xcd-b"><section><h4>진행 기록</h4>${ev.length ? exTl(ev) : '<p class="nil">아직 기록이 없습니다.</p>'}</section><section><h4>화물 정보</h4>${decl ? declFacts(d) : cargoFacts(d)}</section></div>
      ${decl && w === 'sea' ? `<p class="xnote">출항한 뒤 해외 구간은 공공데이터에 나오지 않습니다. ${d.vessel ? `<a class="link" href="https://www.vesselfinder.com/vessels?name=${encodeURIComponent(d.vessel)}" target="_blank" rel="noopener noreferrer">VesselFinder에서 배 위치 보기 ↗</a>` : ''}</p>` : decl && w === 'pre' ? `<p class="xnote">아직 배에 실리지 않았습니다. <a class="link" href="#/export/customs">수출 통관에서 기한 보기</a></p>` : ''}
      ${exMemoHtml(s)}<p class="xcd-f sub">마지막 조회 ${exAgo(s.at)}</p></div>`;
  }
  function exCargoHtml() {
    const x = exState(), M = exMeta(), on = M.cargo, f = x.form, y = Number(String(S.data.today).slice(0, 4));
    const look = on ? `<section class="pnl pad xlook" aria-labelledby="ex-ck"><form id="ex-cargo" autocomplete="off"><div class="xlook-h"><label id="ex-ck" for="${f.mode === 'bl' ? 'ex-bl' : 'ex-mt'}">화물 추가</label><div class="seg2" role="group" aria-label="번호 종류"><button type="button" data-act="ex-mode" data-m="bl" aria-pressed="${f.mode === 'bl'}">B/L 번호</button><button type="button" data-act="ex-mode" data-m="mt" aria-pressed="${f.mode === 'mt'}">화물관리번호</button></div></div>
      <div class="ch-keyrow">${f.mode === 'bl' ? `<input id="ex-bl" type="text" class="hm-in mono" spellcheck="false" placeholder="마스터 또는 하우스 B/L" value="${esc(f.bl)}" aria-describedby="ex-c-h"><label class="sr" for="ex-yy">B/L 연도</label><select id="ex-yy" class="hm-in xyy">${[y + 1, y, y - 1, y - 2].map((v) => `<option${String(v) === String(f.yy || y) ? ' selected' : ''}>${v}</option>`).join('')}</select>` : `<input id="ex-mt" type="text" class="hm-in mono" spellcheck="false" placeholder="15~19자리" value="${esc(f.mt)}" aria-describedby="ex-c-h">`}<button class="btn btn-primary" type="submit"${x.busy.cargo ? ' disabled' : ''}>${x.busy.cargo ? '<span class="spin"></span> 조회 중' : `${icon('search')}조회`}</button></div>
      <p class="xh-t${x.cargoErr ? ' bad' : ''}" id="ex-c-h"${x.cargoErr ? ' role="alert"' : ''}>${x.cargoErr ? esc(x.cargoErr) : '한국에 들어오는 화물을 추적합니다. 수출 건은 ‘수출 통관’에서 저장하면 여기에 함께 나옵니다.'}</p></form>${exFoundHtml('cargo')}</section>`
      : `<section class="pnl"><details class="xfo-k"${x.keyOpen === 'cargo' || !(x.ships || []).length ? ' open' : ''}><summary>${icon('key')}유니패스 인증키를 넣으면 들어오는 화물도 추적합니다</summary>${exKeyHtml('cargo', true)}</details></section>`;
    const src = exSrc([['cargo', '유니패스 화물통관진행정보', '조회할 때마다 관세청에서 바로 받습니다'], ['decl', '유니패스 수출이행내역', '수출 건의 선적·출항']]);
    const body = exShipsState(() => {
      const all = x.ships;
      if (!all.length) return `<div class="empty"><span class="ask-mark" aria-hidden="true">${icon('ship')}</span><b>추적 중인 화물이 없습니다</b><span>B/L 번호로 화물을 추가하거나, 수출 통관에서 수출 건을 저장해 보세요.</span><div class="chips"><a class="btn btn-sm" href="#/export/customs">${icon('stamp')}수출 통관으로</a></div></div>`;
      const by = (k) => all.filter((s) => exWhere(s) === k), sea = by('sea'), port = by('port'), pre = by('pre'), done = by('done'), news = all.filter((s) => x.fresh.has(s.id)).length;
      const kg = sea.reduce((a, s) => a + (s.data.sWt || s.data.wt || 0), 0), eta = sea.filter((s) => s.kind === 'cargo' && s.data.eta >= S.data.today).sort((a, b) => (a.data.eta < b.data.eta ? -1 : 1))[0];
      const cards = scHtml('물류 현황', [
        {ic: 'box', l: '선적 전', v: fmt(pre.length), small: '건', mtr: pct(pre.length, all.length), f: '수출신고 수리 후 대기'},
        {ic: 'ship', l: '이동 중', v: fmt(sea.length), small: '건', mtr: pct(sea.length, all.length), f: eta ? `다음 입항 ${mdT(eta.data.eta)}` : kg ? `중량 ${exTon(kg)}톤` : '이동 중인 화물 없음'},
        {ic: 'stamp', l: '통관·반입 중', v: fmt(port.length), small: '건', mtr: pct(port.length, all.length), f: '국내에 도착한 화물'},
        {ic: 'tick', l: '끝난 건', v: fmt(done.length), small: '건', mtr: pct(done.length, all.length), f: '반출 완료 · 출항 60일 지남'}]);
      const tabs = [['live', '진행 중', pre.concat(sea, port)], ['exp', '수출', all.filter((s) => s.kind === 'decl')], ['imp', '수입', all.filter((s) => s.kind === 'cargo')], ['done', '끝난 건', done]], cur = tabs.find(([k]) => k === x.tab.cargo) || tabs[0];
      const list = cur[2].slice().sort((a, b) => Number(x.fresh.has(b.id)) - Number(x.fresh.has(a.id)) || (exLatest(a).at < exLatest(b).at ? 1 : -1)), sel = all.find((s) => s.id === x.open) || (exNarrow.matches ? null : list[0]);
      return `${cards}<section aria-labelledby="ex-sl"><div class="sh"><h2 id="ex-sl">화물 위치${news ? ` <span class="pill new">새 소식 ${fmt(news)}</span>` : ''}</h2>${exRefBtn(all)}</div>
        <div class="xmd"><div class="pnl xml"><div class="ht-bar">${exTabs('cargo', tabs)}</div>${list.length ? `<ul>${list.map((s) => { const l = exLatest(s), w = exWhere(s), on = sel && s.id === sel.id; return `<li class="${on ? 'on' : ''}"><button type="button" class="xmi" id="ex-o-${esc(s.id)}" data-act="ex-open" data-id="${esc(s.id)}" aria-pressed="${on}"><span class="xmi-h"><span class="bdg ${WH[w][1]}">${WH[w][0]}</span><span class="xmi-k">${s.kind === 'decl' ? '수출' : '수입'}</span>${x.fresh.has(s.id) ? '<span class="pill new">새 소식</span>' : ''}</span><b class="xo-b">${s.buyer ? buyerLine(s) : `<span class="mono" translate="no">${esc(s.kind === 'decl' ? (s.data.bls[0] || {}).bl || exNo(s) : s.data.hbl || s.data.mbl || s.key)}</span>`}</b>${exRouteHtml(s)}<span class="xmi-f"><span>${esc(l.t)}</span><time>${mdT(l.at)}</time></span></button>${on && exNarrow.matches ? `<div class="xmi-d">${exCargoDetail(s)}</div>` : ''}</li>`; }).join('')}</ul>` : '<p class="nil">해당하는 화물이 없습니다.</p>'}</div>
        ${exNarrow.matches ? '' : `<div class="xmr">${sel ? exCargoDetail(sel) : ''}</div>`}</div></section>`;
    }, 5);
    return `${look}${body}${exCosList()}${src}`;
  }

  /* ---------- 적재 계산 (#/export/cargo/calc): CBM 과 컨테이너별 카톤 수. 서버 없이 브라우저에서 셈(pipeline.js loadPlan) ---------- */
  const cbNav = () => `<nav class="xv xv2" aria-label="실시간 물류 화면">${[['', '화물 추적', 'ship'], ['/calc', '적재 계산', 'box']].map(([h, l, ic]) => `<a href="#/export/cargo${h}"${!!h === exState().calc ? ' aria-current="page"' : ''}>${icon(ic)}${l}</a>`).join('')}</nav>`;
  const CB_F = [['l', '가로', 'cm'], ['w', '세로', 'cm'], ['h', '높이', 'cm'], ['kg', '개당 무게', 'kg'], ['q', '카톤 수', '개']];
  const cbNum = (v) => { const n = Number(String(v || '').replace(/,/g, '').trim()); return n > 0 && isFinite(n) ? n : 0; };
  const cbBad = (v) => !!String(v || '').trim() && !cbNum(v);
  const cbNew = (id, o) => { const r = {id, n: ''}; CB_F.forEach(([k]) => { r[k] = ''; }); Object.keys(r).forEach((k) => { if (k !== 'id' && o && o[k] != null) r[k] = String(o[k]).slice(0, 40); }); return r; };
  function cbState() {
    const x = exState(); if (x.cb) return x.cb;
    let d = null; try { d = JSON.parse(store.get('lkp-cbm')); } catch (e) { d = null; }
    const rows = (d && Array.isArray(d.rows) ? d.rows : []).slice(0, 20).map((r, i) => cbNew(i + 1, r)); if (!rows.length) rows.push(cbNew(1));
    const v = (d && d.pl) || {}, pl = {k: PL_K.some(([k]) => k === v.k) ? v.k : '', two: !!v.two}; PL_F.forEach(([k]) => { pl[k] = String(v[k] == null ? '' : v[k]).slice(0, 9); });
    return (x.cb = {rows, pl, tip: !!(d && d.tip), pick: rows[0].id, seq: rows.length + 1});
  }
  const cbSave = () => { const c = cbState(); store.set('lkp-cbm', JSON.stringify({tip: c.tip, pl: c.pl, rows: c.rows.map((r) => Object.assign({}, r, {id: undefined}))})); };
  // 팔레트: 고르면 규격값이 칸에 들어가고, 칸에서 고칠 수 있음. 총높이 한도를 비우면 컨테이너 문 높이에 맞춤
  const PL_K = [['', '안 씀']].concat(P.PALLETS.map((v) => [v.k, v.n]), [['etc', '직접 입력']]);
  const PL_F = [['l', '가로', 'cm'], ['w', '세로', 'cm'], ['h', '높이', 'cm'], ['kg', '팔레트 무게', 'kg'], ['cap', '최대 적재', 'kg'], ['max', '총높이 한도', 'cm']];
  const cbPl = () => { const v = cbState().pl, o = {two: v.two}; if (!v.k) return null; PL_F.forEach(([k]) => { o[k] = cbNum(v[k]); }); return o.l && o.w && o.h ? o : null; };
  const plWait = () => !!cbState().pl.k && !cbPl();
  const plHtml = () => { const v = cbState().pl; return `<div class="pl-w"><div class="pl-h"><span id="pl-t">팔레트</span><div class="seg2" role="group" aria-labelledby="pl-t">${PL_K.map(([k, l]) => `<button type="button" id="cb-pl-${k}" data-act="cb-pl" data-k="${k}" aria-pressed="${k === v.k}">${l}</button>`).join('')}</div>${v.k ? `<label class="chk"><input type="checkbox" id="cb-two"${v.two ? ' checked' : ''}> 2단으로 쌓기</label>` : ''}</div>
    ${v.k ? `<div class="pl-f">${PL_F.map(([k, l, u]) => `<label class="pq-o"><span>${l} <small>${u}</small></span><input type="text" inputmode="decimal" id="pl-${k}" data-pl="${k}" class="hm-in num" maxlength="7" autocomplete="off"${k === 'max' ? ' placeholder="문 높이"' : ''} value="${esc(v[k])}"${cbBad(v[k]) ? ' aria-invalid="true"' : ''}></label>`).join('')}</div>` : ''}</div>`; };
  const cbName = (r) => { const c = cbState(); return r.n.trim() || `박스 ${c.rows.indexOf(r) + 1}`; };
  // 소수 넷째 자리까지, 그 아래는 올림. 올림 전 값은 cbRaw
  const cbCbm = (n) => P.ceil4(n).toLocaleString('ko-KR', {minimumFractionDigits: 4, maximumFractionDigits: 4});
  const cbRaw = (n) => n.toLocaleString('ko-KR', {maximumFractionDigits: 9});
  const cbPct = (v) => (v <= 0 ? '0%' : v < 0.01 ? '1% 미만' : v < 0.9999 ? Math.min(99, Math.round(100 * v)) + '%' : '100%');
  const cbPlan = () => { const c = cbState(); return P.loadPlan(c.rows.map((r) => ({id: r.id, l: cbNum(r.l), w: cbNum(r.w), h: cbNum(r.h), kg: cbNum(r.kg), q: Math.floor(cbNum(r.q))})).filter(() => !plWait()), c.tip, cbPl()); };
  const cbPick = (p) => { const c = cbState(), ok = c.rows.filter((r) => p.cts[0].each[r.id] !== undefined); return ok.find((r) => r.id === c.pick) || ok[0] || null; };
  function cbCards(p) {
    const nm = (v) => esc(cbName(v).replace(/ · /g, '·')); // 카드 아래 글은 ' · ' 에서 나뉨
    const b = p.best, r = cbPick(p), dash = '<span class="muted">—</span>', left = b && r ? b.left(r.id) : 0, miss = cbState().rows.filter((v) => cbNum(v.q) && !(cbNum(v.l) && cbNum(v.w) && cbNum(v.h))), pc = b ? b.need / b.count : 0;
    const a = p.pal, nil = plWait() ? '팔레트 크기를 넣어 주세요' : '크기와 카톤 수를 넣어 주세요', lcl = `혼적(LCL) ${p.rt ? cbCbm(p.rt) + ' R/T' : '—'}`;
    return scHtml('적재 요약', [
      {ic: 'box', l: a ? '부피 (팔레트 포함)' : '총 부피', v: p.qty ? cbCbm(a ? a.cbm : p.cbm) : dash, small: p.qty ? 'CBM' : '', f: p.qty && miss.length ? `<span class="cb-miss">${nm(miss[0])}${miss.length > 1 ? ` 외 ${miss.length - 1}개` : ''} 제외 (크기 확인)</span>` : !p.qty ? nil : a ? `박스만 ${cbCbm(p.cbm)} · ${lcl}` : `${cbRaw(p.cbm) === cbRaw(P.ceil4(p.cbm)) ? '' : `올림 전 ${cbRaw(p.cbm)} · `}${lcl}`},
      {ic: 'scale', l: a ? '중량 (팔레트 포함)' : '총중량', v: p.kg ? fmt(Math.round((a ? a.kg : p.kg) * 10) / 10) : dash, small: p.kg ? 'kg' : '', f: !p.qty ? '포장 포함 무게' : p.noKg ? '무게 빈 칸 있음' : `${fmt(p.qty)}카톤${a ? ` · 팔레트 ${fmt(a.n)}장` : ''}`},
      {ic: 'cont', l: '맞는 컨테이너', v: b ? b.n : dash, small: b ? `${fmt(b.count)}대` : '', mtr: b ? 100 * pc : 0, f: b ? `${cbPct(pc)} 참` : p.qty ? '들어가는 컨테이너 없음' : '20ft · 40ft · 40ft HC'},
      {ic: 'plus', l: '더 실을 수 있는 양', v: b && r ? fmt(left) : dash, small: b && r ? '카톤' : '', f: b && r ? nm(r) : '남는 자리'}]);
  }
  // 컨테이너를 비스듬히 본 그림. 짐은 상자를 하나하나 그리지 않고 한 덩어리로: 길이 = 지금 수량이 차지하는 비율, 높이 = 쌓은 높이
  function cbSvg(c, e, part) {
    const y0 = 344, at = (x, y, z) => `${(x + y * 0.42).toFixed(1)} ${(y0 - z - y * 0.3).toFixed(1)}`, face = (cls, ...q) => `<path class="${cls}" d="M${q.map((v) => at(...v)).join('L')}Z"/>`;
    const L = c.l, W = c.w, H = c.h, X = (1203 - L) / 2, box = (cls, l, h) => face(cls + ' f', [0, 0, 0], [l, 0, 0], [l, 0, h], [0, 0, h]) + face(cls + ' t', [0, 0, h], [l, 0, h], [l, W, h], [0, W, h]) + face(cls + ' s', [l, 0, 0], [l, W, 0], [l, W, h], [l, 0, h]);
    // 팔레트는 한 장을 한 덩어리로. 안쪽부터 채우고, 뒤에서 앞으로 겹쳐 그림
    const pals = (s, o) => {
      const at0 = e.bl.flatMap((k) => Array.from({length: k.nx * k.ny}, (_, i) => ({x: k.x + (i % k.nx) * k.p, y: k.y + Math.floor(i / k.nx) * k.q, a: k.p - P.PL_GAP, b: k.q - P.PL_GAP}))).sort((u, v) => u.x - v.x || u.y - v.y);
      let left = o.max ? s.f : Math.max(1, Math.round(s.pos * o.v)); const m = o.max ? ' m' : '', base = s.h - s.lay * s.bh;
      at0.forEach((v) => { v.t = Math.min(s.tiers, left); left -= v.t; });
      const cube = (cls, v, z0, z1, top) => face(cls + ' f', [v.x, v.y, z0], [v.x + v.a, v.y, z0], [v.x + v.a, v.y, z1], [v.x, v.y, z1]) + (top ? face(cls + ' t', [v.x, v.y, z1], [v.x + v.a, v.y, z1], [v.x + v.a, v.y + v.b, z1], [v.x, v.y + v.b, z1]) : '') + face(cls + ' s', [v.x + v.a, v.y, z0], [v.x + v.a, v.y + v.b, z0], [v.x + v.a, v.y + v.b, z1], [v.x + v.a, v.y, z1]);
      return at0.filter((v) => v.t).sort((u, v) => v.y - u.y || u.x - v.x).map((v) => Array.from({length: v.t}, (_, i) => cube('pb', v, i * s.h, i * s.h + base) + cube('b e' + m, v, i * s.h + base, (i + 1) * s.h, true)).join('')).join('');
    };
    return `<svg class="cg-p" viewBox="-6 0 1316 352" aria-hidden="true"><g transform="translate(${X})">${face('w', [0, W, 0], [L, W, 0], [L, W, H], [0, W, H])}${face('w', [0, 0, 0], [0, W, 0], [0, W, H], [0, 0, H])}${face('g', [0, 0, 0], [L, 0, 0], [L, W, 0], [0, W, 0])}${e && part ? (e.pal ? pals(e.pal, part) : box('b' + (part.max ? ' m' : ''), Math.max(L * part.v, 16), e.top)) : ''}${face('o', [0, 0, 0], [L, 0, 0], [L, 0, H], [0, 0, H])}${face('o', [0, 0, H], [L, 0, H], [L, W, H], [0, W, H])}${face('o', [L, 0, 0], [L, W, 0], [L, W, H], [L, 0, H])}</g></svg>`;
  }
  const dec1 = (n) => (Math.round(n * 10) / 10).toLocaleString('ko-KR');
  function cbTable(p) {
    const r = cbPick(p), c = cbState(), ok = c.rows.filter((v) => p.cts[0].each[v.id] !== undefined);
    const pick = ok.length > 1 ? `<div class="seg2" role="group" aria-label="최대 적재량을 볼 박스">${ok.map((v) => `<button type="button" data-act="cb-pick" data-id="${v.id}" aria-pressed="${v === r}">${esc(cbName(v))}</button>`).join('')}</div>` : `<span class="sub">${cbPl() ? '팔레트에 실었을 때' : '빈틈없이 쌓았을 때'}</span>`;
    const no = plWait() ? '팔레트 크기를 넣어 주세요' : '박스 크기를 넣어 주세요', off = cbPl() ? '팔레트에 올릴 수 없습니다' : '문이나 천장보다 큽니다';
    return `<section aria-labelledby="cb-t">${secT('cb-t', '컨테이너별 최대 적재량', 'load', pick)}<ul class="pnl cg">${p.cts.map((t) => {
      const e = r ? t.each[r.id] : null, on = p.best && p.best.k === t.k, part = t.count ? {v: Math.min(1, t.room / t.count)} : e && !p.qty ? {v: e.n / e.space, max: 1} : null;
      return `<li class="${on ? 'on' : ''}"><div class="cg-h"><h3>${t.n}</h3>${on ? '<span class="pill">이 수량에 맞음</span>' : ''}<small>${(t.l / 100).toFixed(2)} × ${(t.w / 100).toFixed(2)} × ${(t.h / 100).toFixed(2)} m · ${(t.kg / 1000).toFixed(1)}톤</small></div>${cbSvg(t, e || (t.count ? {top: t.h * 0.9} : null), part)}
        <p class="cg-n">${e ? `최대 <b>${fmt(e.n)}</b> 카톤${e.heavy ? `<span class="tb xhv" title="자리는 ${fmt(e.space)}카톤까지 있지만 무게가 먼저 찹니다">무게 한도</span>` : e.pal && e.pal.capd ? '<span class="tb xhv" title="팔레트 최대 적재 무게 때문에 단을 줄였습니다">팔레트 한도</span>' : ''}` : r ? '<b class="no">안 들어감</b>' : '<b class="no">—</b>'}</p>
        <p class="cg-l">${!e ? (r ? off : no) : e.pal ? `팔레트 ${fmt(e.pal.f)}장 × ${fmt(e.pal.n)}카톤 · 부피 ${cbPct(e.fill)}<br>한 층 ${fmt(e.per)}개 × ${fmt(e.lay)}단 · 총높이 ${dec1(e.pal.h)}cm${e.pal.tiers > 1 ? ' × 2단' : ''}` : `한 층 ${fmt(e.per)}개 × ${fmt(e.lay)}단 · 부피 ${cbPct(e.fill)}`}</p>
        <div class="cg-q">${t.count ? `<span class="mtr" aria-hidden="true"><i style="width:${Math.max(2, 100 * t.need / t.count).toFixed(1)}%"></i></span><span>${fmt(p.qty)}카톤이면 <b>${fmt(t.count)}대</b></span><span class="sub">${cbPct(t.need / t.count)}</span>` : ''}</div></li>`;
    }).join('')}</ul></section>`;
  }
  const cbRowHtml = (r, i, p) => { const v = cbNum(r.l) * cbNum(r.w) * cbNum(r.h) * Math.floor(cbNum(r.q)) / 1e6; return `<li class="cb-r" data-cb="${r.id}"><label class="cb-n"><span>품명</span><input type="text" id="cb-${r.id}-n" data-k="n" class="hm-in" maxlength="40" autocomplete="off" placeholder="박스 ${i + 1}" value="${esc(r.n)}"></label>${CB_F.map(([k, l, u]) => `<label><span>${l} <small>${u}</small></span><input type="text" inputmode="decimal" id="cb-${r.id}-${k}" data-k="${k}" class="hm-in num" maxlength="9" autocomplete="off" value="${esc(r[k])}"${cbBad(r[k]) ? ' aria-invalid="true"' : ''}></label>`).join('')}<span class="cb-v"><span>CBM</span><b id="cb-${r.id}-v"${v ? ` title="올림 전 ${cbRaw(v)}"` : ''}>${v ? cbCbm(v) : '—'}</b></span><button type="button" class="cb-x" data-act="cb-del" data-id="${r.id}" aria-label="${esc(cbName(r))} 지우기"${p > 1 ? '' : ' disabled'}>${icon('trash')}</button></li>`; };
  function cbHtml() {
    const c = cbState(), p = cbPlan();
    return `<div id="cb-sum">${cbCards(p)}</div>
      <section aria-labelledby="cb-h">${secH('cb-h', '박스', `<label class="chk"><input type="checkbox" id="cb-tip"${c.tip ? ' checked' : ''}> 눕혀 실어도 됨</label>`)}<form class="pnl pad" id="ex-cb" autocomplete="off"><ul class="cb">${c.rows.map((r, i) => cbRowHtml(r, i, c.rows.length)).join('')}</ul><div class="cb-f"><button type="button" class="btn btn-sm" id="cb-add" data-act="cb-add"${c.rows.length >= 20 ? ' disabled' : ''}>${icon('plus')}박스 추가</button><button type="button" class="link" data-act="cb-clear">모두 지우기</button></div>${plHtml()}</form></section>
      <div id="cb-ct">${cbTable(p)}</div><p class="sr" role="status" id="cb-st"></p>${exSrc([['file', '컨테이너 규격(DSV)', '선사·제조사마다 조금씩 다릅니다'], ['file', '팔레트 규격(EPAL·일본 NPC)', '제품마다 조금씩 다릅니다']])}`;
  }
  // 글자를 치는 동안에는 칸을 다시 그리지 않고 결과만 바꿉니다
  function cbOut() {
    const c = cbState(), p = cbPlan(); if (!$('#cb-sum')) return;
    $('#cb-sum').innerHTML = cbCards(p); $('#cb-ct').innerHTML = cbTable(p);
    c.rows.forEach((r) => { const v = cbNum(r.l) * cbNum(r.w) * cbNum(r.h) * Math.floor(cbNum(r.q)) / 1e6, el = document.getElementById(`cb-${r.id}-v`); if (el) { el.textContent = v ? cbCbm(v) : '—'; el.title = v ? `올림 전 ${cbRaw(v)}` : ''; } });
  }
  document.addEventListener('input', (e) => {
    const t = e.target, k = t.dataset && t.dataset.pl; if (!k) return;
    const v = cbState().pl; v[k] = t.value; if (cbBad(t.value)) t.setAttribute('aria-invalid', 'true'); else t.removeAttribute('aria-invalid');
    const std = P.PALLETS.find((s) => s.k === v.k); if (std && (k === 'l' || k === 'w') && cbNum(v[k]) !== std[k]) { v.k = 'etc'; $$('[data-act="cb-pl"]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.k === 'etc'))); }
    cbSave(); cbOut();
  });
  document.addEventListener('input', (e) => {
    const t = e.target, li = t.closest && t.closest('.cb-r[data-cb]'); if (!li || !t.dataset.k) return;
    const r = cbState().rows.find((v) => String(v.id) === li.dataset.cb); if (!r) return;
    r[t.dataset.k] = t.value; if (t.dataset.k !== 'n') { if (cbBad(t.value)) t.setAttribute('aria-invalid', 'true'); else t.removeAttribute('aria-invalid'); }
    cbSave(); cbOut();
  });
  document.addEventListener('change', (e) => {
    if (e.target.id === 'cb-tip') { cbState().tip = e.target.checked; cbSave(); cbOut(); }
    else if (e.target.id === 'cb-two') { cbState().pl.two = e.target.checked; cbSave(); cbOut(); }
    else if (!(e.target.closest && e.target.closest('.cb-r[data-cb], .pl-f'))) return;
    const p = cbPlan(), s = $('#cb-st'); if (s) s.textContent = p.best ? `총 ${cbCbm(p.pal ? p.pal.cbm : p.cbm)} CBM, ${p.best.n} ${p.best.count}대` : '';
  });
  function cbAct(k, d) {
    const c = cbState(); let to = '';
    if (k === 'cb-pick') { c.pick = Number(d.id); cbOut(); const b = $(`#cb-ct [data-id="${d.id}"]`); if (b) b.focus(); return; }
    if (k === 'cb-pl') { const s = P.PALLETS.find((v) => v.k === d.k); c.pl.k = d.k; if (s) ['l', 'w', 'h', 'kg', 'cap'].forEach((f) => { c.pl[f] = String(s[f]); }); to = d.k === 'etc' && !cbNum(c.pl.l) ? 'pl-l' : `cb-pl-${d.k}`; }
    if (k === 'cb-add') { const r = cbNew(c.seq++); c.rows.push(r); to = `cb-${r.id}-n`; }
    if (k === 'cb-del') { const i = c.rows.findIndex((r) => r.id === Number(d.id)); if (i < 0 || c.rows.length < 2) return; c.rows.splice(i, 1); to = `cb-${c.rows[Math.min(i, c.rows.length - 1)].id}-n`; }
    if (k === 'cb-clear') { c.rows = [cbNew(c.seq++)]; to = `cb-${c.rows[0].id}-l`; }
    cbSave(); exDraw(); const el = document.getElementById(to); if (el) el.focus();
  }

  /* ---------- 수출 단가 설정 (#/export/quote/price): 원가분석표처럼 LCL·20ft·40ft 를 나란히 놓고 EXW·FOB·CFR·CIF 를 셈(pipeline.js priceQuote). 넣은 값은 이 브라우저(lkp-price)에만 저장 ---------- */
  const qNav = () => `<nav class="xv xv2 xv3" aria-label="운임·환율 화면">${[['', '운임·환율', 'coins'], ['/price', '수출 단가 설정', 'tag'], ['/retail', '소매가 역산', 'repeat']].map(([h, l, ic]) => `<a href="#/export/quote${h}"${h === (exState().price ? '/price' : exState().retail ? '/retail' : '') ? ' aria-current="page"' : ''}>${icon(ic)}${l}</a>`).join('')}</nav>`;
  const PR_T = [['exw', 'EXW', '공장 인도'], ['fob', 'FOB', '본선 인도'], ['cfr', 'CFR', 'CNF'], ['cif', 'CIF', '운임·보험 포함']];
  const PR_M = [['lcl', 'LCL'], ['c20', '20ft'], ['c40', '40ft']];
  const PR_F = [['usd', '공급가격', 'US$/팩'], ['per', '입수', '팩/카톤'], ['lcl', 'LCL', '카톤'], ['c20', '20ft', '카톤'], ['c40', '40ft', '카톤']];
  // [키, 이름, 작은 글, 단위]. trk 까지가 원가분석표의 항목, etc 는 그 밖의 비용
  const PR_C = [['frt', '해상운임', '포워더 견적', 'US$'], ['ins', '적하보험', '보험료', '원'], ['trk', '내륙운송비', 'TRUCKING', '원'], ['thc', '터미널 비용', 'THC', '원'], ['whf', '부두사용료', 'WHARFAGE', '원'], ['psm', '항만보안료', 'PSM', '원'], ['pfs', '항만시설사용료', 'PFS', '원'], ['doc', '서류비', 'DOC FEE', '원'], ['seal', '봉인료', 'SEAL', '원'], ['hdl', '대행 수수료', 'HANDLING', 'US$'], ['clr', '통관 수수료', '수출신고', '원'], ['etc', '기타', '검사비 등', '원']];
  const PR_CN = Object.fromEntries(PR_C.map(([k, l]) => [k, l]));
  // 도착항: [UN/LOCODE, 항구, 나라, KCCI 항로]. 맞는 KCCI 항로가 없으면 빈 칸
  const PR_PORT = [['QAHMD', '하마드', '카타르', 'KMEI'], ['AEJEA', '제벨알리', 'UAE', 'KMEI'], ['SAJED', '제다', '사우디', 'KMEI'], ['SADMM', '담맘', '사우디', 'KMEI'], ['KWSWK', '슈와이크', '쿠웨이트', 'KMEI'], ['BHKBS', '칼리파 빈 살만', '바레인', 'KMEI'], ['OMSOH', '소하르', '오만', 'KMEI'], ['USLAX', '로스앤젤레스', '미국', 'KUWI'], ['USOAK', '오클랜드', '미국', 'KUWI'], ['USSEA', '시애틀', '미국', 'KUWI'], ['USNYC', '뉴욕', '미국', 'KUEI'], ['USSAV', '서배너', '미국', 'KUEI'], ['USHOU', '휴스턴', '미국', ''], ['CAVAN', '밴쿠버', '캐나다', ''], ['DEHAM', '함부르크', '독일', 'KNEI'], ['NLRTM', '로테르담', '네덜란드', 'KNEI'], ['BEANR', '안트베르펜', '벨기에', 'KNEI'], ['FRLEH', '르아브르', '프랑스', 'KNEI'], ['GBFXT', '펠릭스토', '영국', 'KNEI'], ['PLGDN', '그단스크', '폴란드', 'KNEI'], ['ESVLC', '발렌시아', '스페인', 'KMDI'], ['ITGOA', '제노바', '이탈리아', 'KMDI'], ['GRPIR', '피레에프스', '그리스', 'KMDI'], ['TRIST', '이스탄불', '튀르키예', 'KMDI'], ['AUSYD', '시드니', '호주', 'KAUI'], ['AUMEL', '멜버른', '호주', 'KAUI'], ['NZAKL', '오클랜드', '뉴질랜드', ''], ['SGSIN', '싱가포르', '싱가포르', 'KSEI'], ['MYPKG', '포트클랑', '말레이시아', 'KSEI'], ['THLCH', '램차방', '태국', 'KSEI'], ['VNSGN', '호찌민', '베트남', 'KSEI'], ['IDJKT', '자카르타', '인도네시아', 'KSEI'], ['PHMNL', '마닐라', '필리핀', 'KSEI'], ['JPTYO', '도쿄', '일본', 'KJI'], ['JPOSA', '오사카', '일본', 'KJI'], ['CNSHA', '상하이', '중국', 'KCI'], ['CNTAO', '칭다오', '중국', 'KCI'], ['HKHKG', '홍콩', '홍콩', ''], ['TWKEL', '지룽', '대만', ''], ['INNSA', '나바셰바', '인도', ''], ['BRSSZ', '산투스', '브라질', 'KLEI'], ['PECLL', '카야오', '페루', 'KLWI'], ['CLSAI', '산안토니오', '칠레', 'KLWI'], ['MXZLO', '만사니요', '멕시코', ''], ['ZADUR', '더반', '남아공', 'KSAI'], ['NGAPP', '아파파', '나이지리아', 'KWAI'], ['KEMBA', '몸바사', '케냐', ''], ['EGPSD', '포트사이드', '이집트', '']];
  const prNew = (id, o) => { const r = {id, n: ''}; PR_F.forEach(([k]) => { r[k] = ''; }); Object.keys(r).forEach((k) => { if (k !== 'id' && o && o[k] != null) r[k] = String(o[k]).slice(0, 40); }); return r; };
  function prState() {
    const x = exState(); if (x.pr) return x.pr;
    let d = null; try { d = JSON.parse(store.get('lkp-price')); } catch (e) { d = null; } d = d && typeof d === 'object' ? d : {};
    const rows = (Array.isArray(d.rows) ? d.rows : []).slice(0, 20).map((r, i) => prNew(i + 1, r)); if (!rows.length) rows.push(prNew(1));
    const c = {}, src = {}, s = (v) => String(v == null ? '' : v).slice(0, 14); PR_M.forEach(([m]) => { c[m] = {}; PR_C.forEach(([k]) => { c[m][k] = s(((d.c || {})[m] || {})[k]); }); src[m] = s((d.src || {})[m]); });
    return (x.pr = {rows, c, src, fx: s(d.fx), fxk: d.fxk === 't' ? 't' : 'b', up: s(d.up), clrR: s(d.clrR), inc: !!d.inc, step: ['0.01', '0.05', '0.1'].includes(d.step) ? d.step : '0.01', port: PR_PORT.some((p) => p[0] === d.port) ? d.port : '', m: PR_M.some(([m]) => m === d.m) ? d.m : 'c40', pick: rows[0].id, seq: rows.length + 1});
  }
  const prSave = () => { const s = prState(); store.set('lkp-price', JSON.stringify(Object.assign({}, s, {rows: s.rows.map((r) => Object.assign({}, r, {id: undefined})), pick: undefined, seq: undefined, sayT: undefined}))); };
  const prName = (r) => r.n.trim() || `제품 ${prState().rows.indexOf(r) + 1}`;
  const prRate = (k) => { const d = exState().q.fx && exState().q.fx.data, r = d && d.rows.find((v) => v.c === 'USD'); return r ? (k === 't' ? r.t : r.b) || 0 : 0; };
  const prN = (v) => P.moneyIn(v).n;
  const prFx = () => { const s = prState(); return prN(s.fx) || prRate(s.fxk); };
  const prSelf = (v) => (P.moneyIn(v).blank ? null : prN(v));
  // 잘못 넣은 칸의 까닭. 빈 칸은 잘못이 아닙니다
  const PR_BAD = {comma: '소수점은 마침표로 적어 주세요', minus: '마이너스는 넣을 수 없습니다', mark: '쉼표와 마침표 자리를 확인해 주세요', text: '숫자만 넣어 주세요'};
  const prWhy = (id, v) => { const p = P.moneyIn(v); return p.bad ? PR_BAD[p.bad] : id === 'po-fx' && !p.blank && !p.n ? '0보다 큰 환율을 넣어 주세요' : ''; };
  // 고른 제품과 방식의 단가에 쓰이는 칸 가운데 잘못된 것: [칸 id, 이름, 까닭]
  function prBads(r, m) {
    const s = prState(), ml = PR_M.find(([k]) => k === m)[1], l = [['usd', '공급가격'], ['per', '입수'], [m, ml + ' 카톤 수']].map(([k, n]) => [`pr-${r.id}-${k}`, n, r[k]]);
    return l.concat([['fx', '적용 환율'], ['up', '운임 마진'], ['clrR', '통관 수수료 %']].map(([k, n]) => ['po-' + k, n, s[k]]), PR_C.map(([k, n]) => [`pc-${m}-${k}`, `${n} ${ml}`, s.c[m][k]])).map(([id, n, v]) => [id, n, prWhy(id, v)]).filter((x) => x[2]);
  }
  const prMiss = (m) => P.priceMiss(prState().c[m], prState().clrR);
  // 빠진 국내 비용이 실제로 들어가야 할 조건에만 표시합니다(priceQuote 의 규칙 그대로)
  const prLess = (k, miss) => (k === 'cfr' || k === 'cif' ? !prState().inc && miss.length > 0 : k === 'exw' ? (prState().inc ? miss.length > 0 : miss.includes('trk')) : false);
  const prGap = () => { const s = prState(), g = P.fxGap(prN(s.fx), prRate(s.fxk)); return g ? `넣은 환율 ${esc(String(s.fx).trim())}이 고시 환율 ${won(prRate(s.fxk))}${/배|분의/.test(g) ? '의' : '보다'} ${g}. 맞는지 확인해 주세요.` : ''; };
  const prEr = (id, v, n) => { const w = prWhy(id, v), f = P.moneyIn(v).fix; return `<span class="pq-ew" id="ew-${id}"><span class="pq-er" id="er-${id}">${w ? (n ? esc(n) + ': ' : '') + w : ''}</span>${f ? `<button type="button" class="btn btn-sm" data-act="pr-fix" data-id="${id}" data-v="${esc(f)}">${esc(f)}로 바꾸기</button>` : ''}</span>`; };
  function prCalc(r, m) {
    if (prBads(r, m).length) return null;
    const s = prState(), c = {}; PR_C.forEach(([k]) => { c[k] = prSelf(s.c[m][k]); });
    return P.priceQuote({usd: prN(r.usd), per: Math.floor(prN(r.per)), q: Math.floor(prN(r[m]))}, c, {fx: prFx(), up: prN(s.up), clrR: prN(s.clrR), inc: s.inc, step: Number(s.step)});
  }
  const usd2 = (n, d) => Number(n).toLocaleString('en-US', {minimumFractionDigits: d || 2, maximumFractionDigits: d || 2});
  const PR_LACK = {frt: '해상운임을 넣어 주세요', ins: '적하보험료를 넣어 주세요', minus: '비용이 공급가격보다 큽니다'};
  const prPick = () => { const s = prState(); return s.rows.find((r) => r.id === s.pick) || s.rows[0]; };
  function prTop() {
    const s = prState(), r = prPick(), q = prCalc(r, s.m), dash = '<span class="muted">—</span>', ref = s.src[s.m], ml = PR_M.find(([m]) => m === s.m)[1], bads = prBads(r, s.m), miss = q ? prMiss(s.m) : [], gap = q ? prGap() : '';
    const why = bads.length ? '잘못 넣은 칸을 고치면 나옵니다' : !prN(r.usd) ? '공급가격을 넣어 주세요' : !prN(r.per) ? '카톤당 입수를 넣어 주세요' : !prN(r[s.m]) ? `${ml} 카톤 수를 넣어 주세요` : '환율을 넣어 주세요';
    const seg = (act, list, on, lab) => `<div class="seg2" role="group" aria-label="${lab}">${list.map(([k, l]) => `<button type="button" id="${act}-${k}" data-act="${act}" data-k="${k}" aria-pressed="${k === on}">${esc(l)}</button>`).join('')}</div>`;
    const less = PR_T.filter(([k]) => prLess(k, miss)), home = less.length > 0;
    // 공급가격의 쉼표는 천 단위로 맞게 적었어도 소수점이었을 수 있어, 읽은 값을 보여 줍니다
    const big = !bads.length && /^\d+,\d{3}$/.test(String(r.usd).trim()) ? `공급가격을 US$${usd2(prN(r.usd))}로 읽었습니다. ${esc(String(r.usd).trim().replace(',', '.'))}라면 마침표로 적어 주세요.` : '';
    const note = [bads.length ? `<li class="bad"><b>고칠 칸 ${bads.length}개</b><span>${bads.slice(0, 4).map(([id, n, w]) => `<button type="button" class="link" data-act="pr-go" data-id="${id}">${esc(n)}</button> ${w}`).join('<br>')}${bads.length > 4 ? `<br>외 ${bads.length - 4}개` : ''}</span></li>` : '',
      home ? `<li><b>국내 비용이 ${miss.length === P.PRICE_HOME.length ? '모두 비어 있습니다' : `${miss.length}개 비어 있습니다`}</b><span>${miss.length === P.PRICE_HOME.length ? '' : miss.map((k) => PR_CN[k]).join(', ') + '. '}${less.map(([, l]) => l).join('·')} 단가에 빠져 있습니다. 비용을 넣거나, 없는 비용이면 0을 넣어 주세요.</span><button type="button" class="btn btn-sm" data-act="pr-zero" data-m="${s.m}">${ml} 빈 칸은 비용 없음(0)</button></li>` : '',
      gap ? `<li><b>환율 확인</b><span>${gap}</span><button type="button" class="btn btn-sm" data-act="pr-fxk" data-k="${s.fxk}">고시 환율 쓰기</button></li>` : '', big ? `<li><b>공급가격 확인</b><span>${big}</span></li>` : ''].filter(Boolean).join('');
    return `<div class="pq-h"><h2 id="pq-t">${!q ? '수출 단가' : home || gap ? '임시 단가' : '최종 단가'} <span class="sub">US$/팩</span></h2>${s.rows.length > 1 ? seg('pr-pick', s.rows.map((v) => [v.id, prName(v)]), r.id, '제품') : ''}${seg('pr-m', PR_M, s.m, '운송 방식')}</div>
      ${scHtml('조건별 수출 단가', PR_T.map(([k, l, sub]) => { const t = q && q.terms[k]; return {l: `<span class="pq-k">${l}<small>${sub}</small></span>`, badge: t && !t.lack ? (prLess(k, miss) ? '<span class="tb pq-w1">비용 빠짐</span>' : '') + (ref && (k === 'cfr' || k === 'cif') ? '<span class="tb" title="포워더 견적이 아니라 참고 운임으로 셈한 값입니다">참고 운임</span>' : '') : '', v: t && !t.lack ? `<small class="cur">US$</small>${usd2(t.usd)}` : dash, f: !q ? why : t.lack ? PR_LACK[t.lack] : `카톤 ${usd2(t.ctn)} · 총 ${fmt(Math.round(t.total))}`}; }))}${note ? `<ul class="pq-nt">${note}</ul>` : ''}`;
  }
  const prRowHtml = (r, n) => `<li class="cb-r" data-pr="${r.id}"><label class="cb-n"><span>제품명</span><input type="text" id="pr-${r.id}-n" data-k="n" class="hm-in" maxlength="40" autocomplete="off" placeholder="제품 ${prState().rows.indexOf(r) + 1}" value="${esc(r.n)}"></label>${PR_F.map(([k, l, u]) => `<label><span>${l} <small>${u}</small></span><input type="text" inputmode="decimal" id="pr-${r.id}-${k}" data-k="${k}" class="hm-in num" maxlength="9" autocomplete="off" value="${esc(r[k])}" aria-describedby="er-pr-${r.id}-${k}"${prWhy('', r[k]) ? ' aria-invalid="true"' : ''}></label>`).join('')}<span class="cb-v"><span>US$/카톤</span><b id="pr-${r.id}-v">${prCtn(r)}</b></span><button type="button" class="cb-x" data-act="pr-del" data-id="${r.id}" aria-label="${esc(prName(r))} 지우기"${n > 1 ? '' : ' disabled'}>${icon('trash')}</button><div class="pq-es">${PR_F.map(([k, l]) => prEr(`pr-${r.id}-${k}`, r[k], l)).join('')}</div></li>`;
  const prCtn = (r) => { const v = prN(r.usd) * Math.floor(prN(r.per)); return v ? usd2(v) : '—'; };
  const prAuto = (m) => { const q = prCalc(prPick(), m); return q && q.clrAuto ? '자동 ' + fmt(q.won.clr) : ''; };
  function prCostHtml() {
    const s = prState(), cell = (k, l, u, m, ml) => `<td><input type="text" inputmode="decimal" id="pc-${m}-${k}" data-pc="${k}" data-m="${m}" class="hm-in num" maxlength="12" autocomplete="off" aria-label="${l} ${ml} ${u}" value="${esc(s.c[m][k])}"${k === 'clr' ? ` placeholder="${prAuto(m)}"` : ''} aria-describedby="er-pc-${m}-${k}"${prWhy('', s.c[m][k]) ? ' aria-invalid="true"' : ''}>${prEr(`pc-${m}-${k}`, s.c[m][k])}${k === 'frt' ? `<small class="pq-s" id="ps-${m}">${prSrcTag(m)}</small>` : ''}</td>`;
    const row = ([k, l, sub, u]) => `<tr${k === 'frt' ? ' class="pq-f"' : ''}><th scope="row">${l}<small>${sub}<span class="pq-m"> · ${u}</span></small></th><td class="pq-u">${u}</td>${PR_M.map(([m, ml]) => cell(k, l, u, m, ml)).join('')}</tr>`;
    return `<table class="dtb pq-c"><caption class="sr">선적 한 건의 비용</caption><thead><tr><th scope="col">항목</th><th scope="col"><span class="sr">통화</span></th>${PR_M.map(([, l]) => `<th scope="col" class="num">${l}</th>`).join('')}</tr></thead><tbody>${PR_C.slice(0, 2).map(row).join('')}</tbody><tbody><tr class="pq-g"><th scope="colgroup" colspan="5">국내 비용</th></tr>${PR_C.slice(2).map(row).join('')}</tbody></table>`;
  }
  // 무엇이 단가를 만드나: 고른 제품·방식의 팩당 금액을 항목별로
  function prMake() {
    const s = prState(), q = prCalc(prPick(), s.m); if (!q) return prBads(prPick(), s.m).length ? '<p class="nil">잘못 넣은 칸을 고치면 항목별 금액이 나옵니다.</p>' : '<p class="nil">제품과 환율을 넣으면 항목별 금액이 나옵니다.</p>';
    const t = q.terms, end = !t.cif.lack ? 'cif' : !t.cfr.lack ? 'cfr' : 'fob', per = (w) => w / prFx() / q.packs, sum = t[end].raw, name = PR_T.find(([k]) => k === end)[1];
    const list = [['공급가격', 'FOB', q.base]].concat(end === 'fob' ? [] : [['해상운임', prN(s.up) ? `${esc(s.up)}% 더함` : '', q.won.frt]], end === 'cif' ? [['적하보험', '', q.won.ins]] : [], end === 'fob' || s.inc ? [] : PR_C.map(([k]) => k).filter((k) => P.PRICE_HOME.includes(k) && q.won[k]).map((k) => [PR_CN[k], k === 'clr' && q.clrAuto ? `수출액의 ${esc(s.clrR)}%` : '', q.won[k]]));
    return `<table class="dtb xqt pq-b"><caption class="sr">${name} 단가 구성</caption><thead><tr><th scope="col">항목</th><th scope="col" class="bar-c"><span class="sr">크기 막대</span></th><th scope="col" class="num">US$/팩</th><th scope="col" class="num">비중</th></tr></thead><tbody>${list.map(([l, sub, w]) => `<tr><th scope="row">${l}${sub ? `<small>${sub}</small>` : ''}</th>${qBar(per(w) / sum)}<td class="num">${usd2(per(w), 4)}</td><td class="num">${per(w) / sum < 0.001 ? '0.1% 미만' : (100 * per(w) / sum).toFixed(1) + '%'}</td></tr>`).join('')}</tbody><tfoot><tr><th scope="row" colspan="2">${name} 올림 전</th><td class="num"><b>${usd2(sum, 4)}</b></td><td class="num"></td></tr></tfoot></table>`;
  }
  /* 운임 참고: 도착항 하나로 KCCI 항로 값과 Freightos 추정 범위를 같이 보여 줌.
     Freightos 는 누를 때만 브라우저에서 바로 묻습니다(도착항·컨테이너 크기만 보냄). 받은 값은 이 브라우저(lkp-fos)에 받은 때와 함께 두고 하루 동안 다시 묻지 않음(많이 부르면 1015 로 하루쯤 막힘).
     이용 조건(MSA 5.2.5): 값을 옮겨 적는 곳마다 출처와 www.freightos.com 링크, 값은 고치지 않음 */
  const FOS_A = '<a class="link" href="https://www.freightos.com" target="_blank" rel="noopener noreferrer">Freightos ↗<span class="sr">, 새 탭에서 열림</span></a>';
  const estAll = () => { const x = exState(); if (!x.est) { let d = null; try { d = JSON.parse(store.get('lkp-fos')); } catch (e) { d = null; } x.est = {}; Object.keys(d || {}).forEach((k) => { const v = d[k]; if (v && v.at > Date.now() - 30 * 864e5 && Array.isArray(v.d) && (v.c20 || v.c40)) x.est[k] = v; }); } return x.est; };
  const estKeep = () => { const o = {}; Object.entries(estAll()).forEach(([k, v]) => { if (v.at) o[k] = {c20: v.c20, c40: v.c40, d: v.d, at: v.at}; }); store.set('lkp-fos', JSON.stringify(o)); };
  const prSrcTag = (m) => { const w = prState().src[m]; return !w ? '' : (w === 'Freightos' ? FOS_A : esc(w)) + ' 참고'; };
  const FOS = 'https://ship.freightos.com/api/shippingCalculator?format=json&quantity=1&weight=10000&origin=KRPUS';
  function prRef() {
    const s = prState(), x = exState(), p = PR_PORT.find((v) => v[0] === s.port), K = x.q.kcci || {}, k = p && p[3] && K.data && K.data.rows.find((r) => r.k === p[3]), e = p && estAll()[p[0]], has = e && e.at, rng = (v) => (v ? `US$${fmt(Math.round(v[0]))}${Math.round(v[1]) > Math.round(v[0]) ? `–${fmt(Math.round(v[1]))}` : ''}` : '값 없음');
    const ask = (l) => `<button type="button" class="btn btn-sm" id="pr-est" data-act="pr-est"${e && e.wait ? ' disabled' : ''}>${e && e.wait ? '<span class="spin"></span> 받는 중' : e && e.err ? '다시 받기' : l}</button>`;
    const reg = [...new Set(PR_PORT.map((v) => v[2]))], put = (w, dis) => `<button type="button" class="btn btn-sm" data-act="pr-put" data-w="${w}"${dis ? ' disabled' : ''}>${w === 'kcci' ? '40ft에 넣기' : '높은 값 넣기'}</button>`;
    return `<label class="pq-p"><span>도착항</span><select id="pr-port" class="hm-in"><option value="">고르세요</option>${reg.map((c) => `<optgroup label="${c}">${PR_PORT.filter((v) => v[2] === c).map((v) => `<option value="${v[0]}"${v[0] === s.port ? ' selected' : ''}>${v[1]}</option>`).join('')}</optgroup>`).join('')}</select></label>
      ${!p ? '' : `<ul class="pq-r"><li><div><b>KCCI ${p[3] ? KC[p[3]] : ''}</b><small>${p[3] ? (K.data ? `40ft 시세 · ${mdT(K.data.date)}` : K.err ? '지금 열리지 않습니다' : '받는 중') : '이 지역 항로는 없습니다'}</small></div><span class="num">${k ? `US$${fmt(k.v)}` : '—'}</span>${put('kcci', !k)}</li>
      <li><div><b>Freightos 추정</b><small>${has ? `부산 → ${p[1]} · ${e.d[0]}–${e.d[1]}일 · ${mdT(P.todayKST(new Date(e.at)))} 받음` : e && e.err ? esc(e.err) : `부산 → ${p[1]}`}</small>${has && e.err ? `<small class="pq-x">${esc(e.err)}</small>` : ''}</div>${has ? `<span class="num pq-e"><span><small>20ft</small>${rng(e.c20)}</span><span><small>40ft</small>${rng(e.c40)}</span></span>${put('fos')}` : `<span></span>${ask('추정 받기')}`}</li></ul>${has && (e.err || e.wait || e.at < Date.now() - 864e5) ? `<p class="pq-ag">${ask('새로 받기')}</p>` : ''}`}
      <p class="pq-fs">출처 ${FOS_A}<span>www.freightos.com · 베타 추정값, 보증 없음</span></p>`;
  }
  async function prEst() {
    const all = estAll(), port = prState().port, old = all[port]; if (!port || (old && old.wait)) return;
    const show = () => { const b = $('#pr-ref'); if (b) b.innerHTML = prRef(); }; all[port] = Object.assign({}, old, {wait: true, err: ''}); show();
    const one = async (t) => {
      const r = await fetch(`${FOS}&destination=${port}&loadtype=${t}`, {credentials: 'omit', referrerPolicy: 'no-referrer', signal: AbortSignal.timeout(20000)}); if (!r.ok) throw new Error(String(r.status));
      const m = [].concat(((((await r.json()).response || {}).estimatedFreightRates) || {}).mode || []).find((v) => v.mode === 'FCL'); if (!m) return null;
      const a = (v) => (v.moneyAmount.currency === 'USD' ? Number(v.moneyAmount.amount) : NaN), out = [a(m.price.min), a(m.price.max)]; return out.every((v) => v > 0) ? {v: out, d: [m.transitTimes.min, m.transitTimes.max]} : null;
    };
    // 막히면(429) 답에 CORS 허용이 없어 까닭을 읽을 수 없음. 첫 물음이 실패하면 두 번째는 묻지 않고, 한쪽만 받았으면 그 값은 살림
    let a = null, b = null, bad = false; try { b = await one('container40'); a = await one('container20'); } catch (e) { bad = true; }
    const d = (b || a || {}).d, keep = Object.assign({}, old, {wait: false, err: !bad ? '이 항구는 추정값이 없습니다' : navigator.onLine === false ? '인터넷 연결을 확인해 주세요' : 'Freightos가 답하지 않습니다. 요청이 많으면 하루쯤 막힙니다.'});
    all[port] = d ? {c20: a && a.v, c40: b && b.v, d, at: Date.now(), err: bad ? '20ft 값은 받지 못했습니다' : ''} : keep; if (d) estKeep();
    show(); const st = $('#pr-st'); if (st) st.textContent = d ? '추정 운임을 받았습니다' : keep.err; const go = $('#pr-ref [data-w="fos"]') || $('#pr-est'); if (go && document.activeElement === document.body) go.focus();
  }
  // 제품 × 운송 방식 전체 표 (원가분석표의 마지막 줄)
  const prAll = () => prState().rows.flatMap((r) => PR_M.map(([m, l]) => ({r, m, l, q: prCalc(r, m)}))).filter((v) => v.q);
  // 잘못 넣은 칸 때문에 단가를 내지 않은 제품·방식
  const prOff = () => prState().rows.flatMap((r) => PR_M.filter(([m]) => prBads(r, m).length && !P.moneyIn(r[m]).blank && !P.moneyIn(r.usd).blank).map(([, l]) => `${prName(r)} ${l}`));
  function prSum() {
    const off = prOff(), list = prAll(), cell = (t) => (t.lack ? `<span class="sub" title="${PR_LACK[t.lack]}">—</span>` : `<b>${usd2(t.usd)}</b><small>${usd2(t.ctn)}</small>`);
    return `<section aria-labelledby="pq-s">${secH('pq-s', '제품별 단가', `<div class="xt-a"><span class="sub">US$/팩, 아래는 카톤</span><button type="button" class="btn btn-sm" data-act="pr-csv"${list.length ? '' : ' disabled'}>${icon('download')}CSV</button></div>`)}<div class="pnl pad">${list.length ? `<table class="dtb xqt pq-a"><caption class="sr">제품과 운송 방식별 단가</caption><thead><tr><th scope="col">제품</th><th scope="col">방식</th>${PR_T.map(([, l]) => `<th scope="col" class="num">${l}</th>`).join('')}</tr></thead><tbody>${list.map((v, i) => { const first = !i || list[i - 1].r !== v.r, n = list.filter((w) => w.r === v.r).length; return `<tr${first && i ? ' class="nw"' : ''}>${first ? `<th scope="rowgroup" rowspan="${n}">${esc(prName(v.r))}</th>` : ''}<td>${v.l}<small>${fmt(v.q.packs / Math.floor(prN(v.r.per)))}카톤${prState().src[v.m] && v.q.won.frt ? ' · 참고 운임' : ''}${PR_T.some(([k]) => prLess(k, prMiss(v.m)) && !v.q.terms[k].lack) ? ' · 비용 빠짐' : ''}</small></td>${PR_T.map(([k]) => `<td class="num">${cell(v.q.terms[k])}</td>`).join('')}</tr>`; }).join('')}</tbody></table>` : off.length ? '' : '<p class="nil">공급가격·입수·카톤 수를 넣으면 LCL, 20ft, 40ft 단가가 한 표로 나옵니다.</p>'}${off.length ? `<p class="pq-of">잘못 넣은 칸이 있어 셈하지 않았습니다: ${off.map(esc).join(', ')}</p>` : ''}</div></section>`;
  }
  function prHtml() {
    const s = prState(), rb = prRate('b'), rt = prRate('t'), seg = (act, list, on, lab) => `<div class="seg2" role="group" aria-label="${lab}">${list.map(([k, l]) => `<button type="button" id="${act}-${k}" data-act="${act}" data-k="${k}" aria-pressed="${k === on}">${l}</button>`).join('')}</div>`;
    const inp = (k, l, u, ph) => `<label class="pq-o"><span>${l} <small>${u}</small></span><input type="text" inputmode="decimal" id="po-${k}" data-po="${k}" class="hm-in num" maxlength="9" autocomplete="off" placeholder="${ph}" value="${esc(s[k])}" aria-describedby="er-po-${k}"${prWhy('po-' + k, s[k]) ? ' aria-invalid="true"' : ''}></label>`;
    const K = exState().q.kcci || {}, F = exState().q.fx || {};
    return `<section id="pr-top" aria-labelledby="pq-t">${prTop()}</section>
      <section aria-labelledby="pq-g">${secH('pq-g', '제품', '<button type="button" class="link" data-act="pr-load">적재 계산에서 카톤 수 가져오기</button>')}<form class="pnl pad" id="ex-pr" autocomplete="off"><ul class="cb">${s.rows.map((r) => prRowHtml(r, s.rows.length)).join('')}</ul><div class="cb-f"><button type="button" class="btn btn-sm" data-act="pr-add"${s.rows.length >= 20 ? ' disabled' : ''}>${icon('plus')}제품 추가</button></div>
        <div class="pq-w">${inp('fx', '적용 환율', '원/US$', prRate(s.fxk) ? won(prRate(s.fxk)) : '')}${rb ? `<div class="pq-o"><span>${mdT(F.data.date)} 고시</span>${seg('pr-fxk', [['b', '기준율'], ['t', '받을 때']], P.moneyIn(s.fx).blank ? s.fxk : '', '고시환율 고르기')}</div>` : ''}${inp('up', '운임 마진', '%', '0')}${inp('clrR', '통관 수수료', '수출액의 %', '')}<div class="pq-o"><span>올림 단위 <small>US$</small></span>${seg('pr-step', [['0.01', '0.01'], ['0.05', '0.05'], ['0.1', '0.10']], s.step, '최종 단가 올림 단위')}</div><div class="pq-o"><span>국내 비용</span>${seg('pr-inc', [['0', '따로 더함'], ['1', '공급가에 포함']], s.inc ? '1' : '0', '국내 비용을 공급가격에 넣었는지')}</div></div><div class="pq-es">${[['fx', '적용 환율'], ['up', '운임 마진'], ['clrR', '통관 수수료 %']].map(([k, l]) => prEr('po-' + k, s[k], l)).join('')}</div></form></section>
      <div class="hg pq-2"><div class="hg-side"><section aria-labelledby="pq-co">${secH('pq-co', '비용', '<span class="sub">선적 한 건 전체 금액</span>')}<div class="pnl pad">${prCostHtml()}</div></section></div>
      <div class="hg-side"><section aria-labelledby="pq-re">${secT('pq-re', '해상운임 참고', 'freight')}<div class="pnl pad" id="pr-ref">${prRef()}</div></section><section aria-labelledby="pq-mk">${secH('pq-mk', '단가 구성', '<span class="sub">고른 제품·방식</span>')}<div class="pnl pad" id="pr-mk">${prMake()}</div></section></div></div>
      <div id="pr-sum">${prSum()}</div><p class="sr" role="status" id="pr-st"></p>${exSrc([...(exMeta().fx ? [['fx', '한국수출입은행 환율', '영업일 11시쯤 바뀝니다', F]] : []), ['file', '한국해양진흥공사 KCCI', '매주 월요일 오후에 바뀝니다', K], ['file', FOS_A, '누를 때 받는 추정값']])}`;
  }
  // 글자를 치는 동안에는 칸을 두고 결과만 바꿉니다
  function prOut() {
    const s = prState(); if (!$('#pr-top')) return;
    $('#pr-top').innerHTML = prTop(); $('#pr-mk').innerHTML = prMake(); $('#pr-sum').innerHTML = prSum();
    s.rows.forEach((r) => { const el = document.getElementById(`pr-${r.id}-v`); if (el) el.textContent = prCtn(r); });
    // 칸마다 까닭을 바꾸고, 처음 잘못된 칸은 화면 읽기 프로그램에도 알립니다
    const all = s.rows.flatMap((r) => PR_F.map(([k, l]) => [`pr-${r.id}-${k}`, r[k], l])).concat([['po-fx', s.fx, '적용 환율'], ['po-up', s.up, '운임 마진'], ['po-clrR', s.clrR, '통관 수수료 %']], PR_M.flatMap(([m]) => PR_C.map(([k]) => [`pc-${m}-${k}`, s.c[m][k], ''])));
    all.forEach(([id, v, l]) => { const i = document.getElementById(id), w = document.getElementById('ew-' + id), h = prEr(id, v, l); if (i) { if (prWhy(id, v)) i.setAttribute('aria-invalid', 'true'); else i.removeAttribute('aria-invalid'); } if (w && w.outerHTML !== h) w.outerHTML = h; });
    clearTimeout(s.sayT); s.sayT = setTimeout(() => { const st = $('#pr-st'), b = prState().rows.flatMap((r) => PR_M.flatMap(([m]) => prBads(r, m)))[0], t = b ? `${b[1]}: ${b[2]}. 단가를 셈하지 않습니다` : ''; if (st && st.textContent !== t) st.textContent = t; }, 700);
    PR_M.forEach(([m]) => { const i = document.getElementById(`pc-${m}-clr`), n = document.getElementById(`ps-${m}`); if (i) i.placeholder = prAuto(m); if (n) n.innerHTML = prSrcTag(m); });
  }
  document.addEventListener('input', (e) => {
    const t = e.target, d = t.dataset || {}, li = t.closest && t.closest('.cb-r[data-pr]'), s = li || d.pc || d.po ? prState() : null; if (!s) return;
    if (li) { const r = s.rows.find((v) => String(v.id) === li.dataset.pr); if (!r || !d.k) return; r[d.k] = t.value; if (s.pick !== r.id) s.pick = r.id; } else if (d.pc) { s.c[d.m][d.pc] = t.value; if (d.pc === 'frt') s.src[d.m] = ''; } else s[d.po] = t.value;
    if (d.po === 'fx') $$('#ex-pr [data-act="pr-fxk"]').forEach((b) => b.setAttribute('aria-pressed', String(!t.value.trim() && b.dataset.k === s.fxk)));
    prSave(); prOut();
  });
  document.addEventListener('change', (e) => { if (e.target.id !== 'pr-port') return; prState().port = e.target.value; prSave(); $('#pr-ref').innerHTML = prRef(); const i = $('#pr-port'); if (i) i.focus(); });
  function prAct(k, d) {
    const s = prState(), x = exState(); let to = '';
    if (k === 'pr-est') { prEst(); return; }
    if (k === 'pr-csv') { prCsv(); return; }
    if (k === 'pr-go') { const el = document.getElementById(d.id); if (el) { el.scrollIntoView({block: 'center'}); el.focus({preventScroll: true}); el.select(); } return; }
    if (k === 'pr-fix') { const el = document.getElementById(d.id); if (el) { el.value = d.v; el.dispatchEvent(new Event('input', {bubbles: true})); el.focus(); } return; }
    if (k === 'pr-zero') {
      const ks = prMiss(d.m), ml = PR_M.find(([m]) => m === d.m)[1], put = (v) => { ks.forEach((q) => { s.c[d.m][q] = v; }); prSave(); if ($('#pr-top')) exDraw(); }; if (!ks.length) return;
      put('0'); toast(`${ml}의 빈 국내 비용 ${ks.length}개에 0을 넣었습니다`, false, {label: '되돌리기', fn: () => { ks.forEach((q) => { if (s.c[d.m][q] === '0') s.c[d.m][q] = ''; }); prSave(); if ($('#pr-top')) exDraw(); }}); const b = document.getElementById('pr-m-' + d.m); if (b) b.focus(); return;
    }
    if (k === 'pr-pick' || k === 'pr-m') { if (k === 'pr-m') s.m = d.k; else s.pick = Number(d.k); prSave(); prOut(); const b = document.getElementById(`${k}-${d.k}`); if (b) b.focus(); return; }
    if (k === 'pr-fxk') { s.fxk = d.k; s.fx = ''; to = `pr-fxk-${d.k}`; }
    if (k === 'pr-step') { s.step = d.k; to = `pr-step-${d.k}`; }
    if (k === 'pr-inc') { s.inc = d.k === '1'; to = `pr-inc-${d.k}`; }
    if (k === 'pr-add') { const r = prNew(s.seq++); s.rows.push(r); s.pick = r.id; to = `pr-${r.id}-n`; }
    if (k === 'pr-del') { const i = s.rows.findIndex((r) => r.id === Number(d.id)); if (i < 0 || s.rows.length < 2) return; s.rows.splice(i, 1); s.pick = s.rows[Math.min(i, s.rows.length - 1)].id; to = `pr-${s.pick}-n`; }
    if (k === 'pr-put') {
      const p = PR_PORT.find((v) => v[0] === s.port), K = x.q.kcci && x.q.kcci.data, e = p && estAll()[p[0]];
      if (d.w === 'kcci') { const r = K && p && K.rows.find((v) => v.k === p[3]); if (!r) return; s.c.c40.frt = fmt(r.v); s.src.c40 = 'KCCI'; } else if (e && e.at) [['c20', e.c20], ['c40', e.c40]].forEach(([m, v]) => { if (v) { s.c[m].frt = fmt(Math.round(v[1])); s.src[m] = 'Freightos'; } });
      to = 'pc-c40-frt'; toast(d.w === 'kcci' ? '해상운임에 참고값을 넣었습니다. 견적을 받으면 바꿔 주세요' : 'Freightos 값에는 터미널 비용이 들어 있습니다. THC 칸과 겹치지 않는지 봐 주세요');
    }
    if (k === 'pr-load') {
      const c = cbState(), p = cbPlan(), ok = c.rows.filter((r) => p.cts[0].each[r.id] !== undefined); if (!ok.length) { toast('적재 계산에 크기를 넣은 박스가 없습니다', true); return; }
      ok.forEach((b) => { const nm = cbName(b); let r = s.rows.find((v) => v.n.trim() === nm) || s.rows.find((v) => !v.n.trim() && !cbNum(v.lcl) && !cbNum(v.c20) && !cbNum(v.c40)); if (!r) { if (s.rows.length >= 20) return; r = prNew(s.seq++); s.rows.push(r); } r.n = nm; if (cbNum(b.q)) r.lcl = String(Math.floor(cbNum(b.q))); ['20', '40'].forEach((t) => { const v = p.cts.find((q) => q.k === t).each[b.id]; r['c' + t] = v && v.n ? String(v.n) : ''; }); s.pick = r.id; });
      to = `pr-${s.pick}-usd`; toast(`${fmt(ok.length)}개 박스의 카톤 수를 가져왔습니다`);
    }
    prSave(); exDraw(); const el = document.getElementById(to); if (el) el.focus();
  }
  function prCsv() {
    const s = prState(), list = prAll(), off = prOff(), gap = P.fxGap(prN(s.fx), prRate(s.fxk)); if (!list.length) return;
    const head = ['제품', '운송 방식', '카톤', '팩', '적용 환율', '공급가격(US$/팩)'].concat(PR_T.map(([, l]) => `${l}(US$/팩)`), PR_T.map(([, l]) => `${l} 올림 전`), PR_T.map(([, l]) => `${l}(US$/카톤)`), PR_C.map(([k, l]) => `${l}(원)`), ['해상운임 근거', '국내 비용', '확인할 점']);
    exDown([head].concat(list.map(({r, m, l, q}) => [prName(r), l, q.packs / Math.floor(prN(r.per)), q.packs, prFx(), prN(r.usd)].concat(PR_T.map(([k]) => (q.terms[k].lack ? '' : q.terms[k].usd)), PR_T.map(([k]) => (q.terms[k].lack ? '' : q.terms[k].raw.toFixed(4))), PR_T.map(([k]) => (q.terms[k].lack ? '' : q.terms[k].ctn.toFixed(2))), PR_C.map(([k]) => Math.round(q.won[k])), [q.won.frt ? (s.src[m] ? s.src[m] + ' 참고값' + (s.src[m] === 'Freightos' ? ' (www.freightos.com)' : '') : '직접 입력') : '', s.inc ? '공급가에 포함' : '따로 더함', [PR_T.some(([k]) => prLess(k, prMiss(m)) && !q.terms[k].lack) ? `빈 국내 비용: ${prMiss(m).map((k) => PR_CN[k]).join(' ')}` : '', gap ? `고시 환율과 차이: ${gap}` : ''].filter(Boolean).join(' / ')]))), `export-price-${P.todayKST ? P.todayKST() : 'today'}.csv`);
    toast(`단가표를 CSV로 내보냈습니다${off.length ? `. 잘못 넣은 칸이 있는 ${fmt(off.length)}줄은 뺐습니다` : ''}`);
  }

  /* ---------- 칸마다 붙는 도움말: 원리, 지금 넣은 값으로 푼 예, 자료 ---------- */
  /* ---------- 소매가 역산 (#/export/quote/retail): 현지 소비자가에서 세금·마진·관세·운임을 빼서 목표 FOB 를 셈(pipeline.js retailBack). 넣은 값은 이 브라우저(lkp-retail)에만 저장
     세율: 영국·EU 는 영국 정부 Trade Tariff API(키 없음, 브라우저에서 바로. 품목 코드와 도착 예정일만 보냄), 호주는 공개 API 가 없어 pipeline.js RT_MK 의 표(2026-12-31 확인)
     세율은 오늘이 아니라 도착 예정일로 묻습니다: 해마다 12-31 에 끝나고 1-1 에 이어지는 줄이 있어 연말에 '없음'으로 보임(EU 1901.20 한국산 0%) ---------- */
  const RT_API = 'https://www.trade-tariff.service.gov.uk/', RT_PG = 'https://export.business.gov.au/pricing-costs-and-finance/set-your-export-pricing', RT_XL = 'https://assets-au-01.kc-usercontent.com/574f6e99-bc42-02ba-ba0e-887a9ca3e669/0323d75f-7208-4e59-ab49-8d1334151da7/Demand%20based%20pricing%20template.xlsx';
  const RT_SRC = {
    AU: () => [['호주 관세율표 19류', 'https://www.abf.gov.au/importing-exporting-and-manufacturing/tariff-classification/current-tariff/schedule-3/section-iv/chapter-19'], ['한·호주 FTA 협정세율', 'https://www.dfat.gov.au/trade/agreements/in-force/kafta/official-documents/schedule-of-tariff-commitments-australia'], ['원산지 규정', 'https://www.dfat.gov.au/trade/agreements/in-force/kafta/official-documents/Pages/kafta-schedule-product-specific-rules-04']],
    GB: (s) => [['UK Trade Tariff', `${RT_API}commodities/${s.hs}?country=KR`], ['영국 VAT 안내 701/14', 'https://www.gov.uk/guidance/food-products-and-vat-notice-70114']],
    NL: (s) => [['EU TARIC', `https://ec.europa.eu/taxation_customs/dds2/taric/measures.jsp?Lang=en&SimDate=${s.day.replace(/-/g, '')}&Area=KR&Taric=${s.hs}&LangDescr=en`], ['네덜란드 식품 BTW', 'https://www.belastingdienst.nl/wps/wcm/connect/bldcontentnl/belastingdienst/zakelijk/btw/tarieven_en_vrijstellingen/goederen_9_btw/voedingsmiddelen/voedingsmiddelen']]
  };
  const RT_BY = ['p', 'vat', 'rm', 'im', 'cc', 'il', 'fx', 'mfn'], RT_ALL = ['kg', 'fi'], RT_ST = [['0', '5% 미만'], ['1', '5~25%'], ['2', '25~50%'], ['3', '50~75%'], ['4', '75% 이상']];
  const RT_N = {p: '소비자가', vat: '세율', rm: '소매점 마진', im: '수입사 마진', cc: '통관비', il: '현지 운송비', fx: '환율', mfn: '기본세율', kg: '순중량', fi: '운임·보험'};
  const rtDay = (n) => new Date(Date.now() + 9 * 36e5 + n * 864e5).toISOString().slice(0, 10);
  function rtState() {
    const x = exState(); if (x.rt) return x.rt;
    let d = null; try { d = JSON.parse(store.get('lkp-retail')); } catch (e) { d = null; } d = d && typeof d === 'object' ? d : {};
    const t = (v) => String(v == null ? '' : v).slice(0, 12), pick = (v, l, z) => (l.includes(v) ? v : z), by = {};
    Object.keys(P.RT_MK).forEach((m) => { by[m] = {}; RT_BY.forEach((k) => { by[m][k] = t(((d.by || {})[m] || {})[k]); }); });
    const s = {mk: pick(d.mk, Object.keys(P.RT_MK), 'AU'), hs: pick(d.hs, P.RT_HS.map(([c]) => c), P.RT_HS[0][0]), w: pick(d.w, ['q', 'i', 'k'], 'q'), st: pick(d.st, RT_ST.map(([k]) => k), '3'), sg: pick(d.sg, ['0', '5'], '0'), day: /^\d{4}-\d{2}-\d{2}$/.test(d.day || '') && d.day >= rtDay(0) ? d.day : rtDay(45), by}; RT_ALL.forEach((k) => { s[k] = t(d[k]); });
    return (x.rt = s);
  }
  const rtSave = () => { const s = rtState(); store.set('lkp-retail', JSON.stringify({mk: s.mk, hs: s.hs, w: s.w, st: s.st, sg: s.sg, day: s.day, kg: s.kg, fi: s.fi, by: s.by})); };
  const rtRaw = (k) => { const s = rtState(); return RT_ALL.includes(k) ? s[k] : s.by[s.mk][k]; };
  const rtWhy = (k) => { const v = rtRaw(k), p = P.moneyIn(v); return p.bad ? PR_BAD[p.bad] : p.blank ? '' : (k === 'rm' || k === 'im') && p.n >= 100 ? '100보다 작아야 합니다' : (k === 'fx' || k === 'kg' || k === 'p') && !p.n ? '0보다 커야 합니다' : ''; };
  const rtGov = (c) => { const d = exState().q.fx && exState().q.fx.data, r = (k) => { const v = d && d.rows.find((q) => q.c === k); return v ? v.b / (v.per || 1) : 0; }; return r('USD') && r(c) ? r(c) / r('USD') : 0; };
  // 수출 단가 설정에서 고른 제품·방식의 팩당 값: 운임·보험(= CIF - FOB), 국내 비용(= FOB - EXW), 공급가격
  function rtLink() { const r = prPick(), m = prState().m, q = prCalc(r, m), ml = PR_M.find(([k]) => k === m)[1]; if (!q) return null; const t = q.terms; return {name: prName(r), ml, usd: t.fob.raw, fi: t.cif.lack ? null : t.cif.raw - t.fob.raw, home: prLess('exw', prMiss(m)) || t.exw.lack ? null : t.fob.raw - t.exw.raw, miss: prLess('cif', prMiss(m))}; }
  const rtKey = () => { const s = rtState(); return [s.mk, s.hs, s.day, s.mk === 'NL' ? s.st + s.sg : ''].join(':'); };
  const rtGot = () => (exState().rtq || {})[rtKey()] || null;
  async function rtLoad(force) {
    const s = rtState(), m = P.RT_MK[s.mk], x = exState(), k = rtKey(), c = x.rtq || (x.rtq = {}); if (m.api == null || (c[k] && !(force && c[k].err))) return;
    c[k] = {loading: true}; rtOut(); const {hs, day} = s, get = async (u) => { const r = await fetch(RT_API + m.api + 'api/v2/' + u, {signal: AbortSignal.timeout(25000)}); if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); };
    const mu = s.mk === 'NL' ? '&filter[meursing_additional_code_id]=' + String(Number(s.st) + Number(s.sg)).padStart(3, '0') : '';
    try { const [t, o] = await Promise.all([get(`commodities/${hs}?as_of=${day}${mu}`), get(`rules_of_origin_schemes/${hs}/KR`).catch(() => null)]), v = P.tariffPick(t, day); if (!v) throw new Error('세율 줄을 찾지 못했습니다'); c[k] = Object.assign(v, {roo: o && P.rooPick(o)}); } catch (e) { c[k] = {err: '정부 관세 자료를 받지 못했습니다'}; }
    if (S.page === 'export' && x.retail) rtOut();
  }
  // 지금 나라·품목의 세율. 손으로 넣은 기본세율이 먼저
  function rtDuty() {
    const s = rtState(), m = P.RT_MK[s.mk], g = m.api == null ? null : rtGot(), f = (n) => (n == null ? null : {pct: n, kg100: 0, txt: n + ' %'}), own = P.moneyIn(rtRaw('mfn')), t = m.api == null ? {mfn: f(m.duty[s.hs].mfn), pre: f(m.duty[s.hs].pre), vat: m.vat} : g && g.mfn ? {mfn: g.mfn.pct == null ? null : g.mfn, pre: g.pre && g.pre.pct != null ? g.pre : null, vat: g.vat == null ? m.vat : g.vat, roo: g.roo} : {mfn: null, pre: null, vat: m.vat};
    return Object.assign(t, {auto: t.mfn, mfn: !own.blank && !own.bad ? f(own.n) : t.mfn, wait: !!(g && g.loading) || (m.api != null && !g), err: g && g.err, raw: g && g.mfn && g.mfn.pct == null ? g.mfn.txt : '', flour: m.api == null ? false : !(t.roo && !t.roo.flour)});
  }
  function rtCalc() {
    const s = rtState(), m = P.RT_MK[s.mk], d = rtDuty(), link = rtLink(), n = (k) => P.moneyIn(rtRaw(k)), bads = [...RT_BY, ...RT_ALL].map((k) => [k, rtWhy(k)]).filter((q) => q[1]), fi = !n('fi').blank ? n('fi').n : link && link.fi != null ? link.fi : null, fx = n('fx').n || rtGov(m.cur), kgNeed = d.mfn && d.mfn.kg100 > 0 && !(n('kg').n > 0);
    const miss = [['p', n('p').blank], ['rm', n('rm').blank], ['im', n('im').blank], ['fi', fi == null], ['fx', !fx], ['kg', kgNeed]].filter((q) => q[1]).map((q) => q[0]);
    const o = {p: n('p').n, vat: n('vat').blank ? d.vat : n('vat').n, rm: n('rm').n, im: n('im').n, cc: n('cc').n, il: n('il').n, fi: fi || 0, fx, kg: n('kg').n, base: m.base}, run = (t) => (t && !bads.length && !miss.filter((k) => k !== 'kg').length ? P.retailBack(Object.assign({duty: t}, o)) : null);
    const pre = run(d.pre), mfn = run(d.mfn), use = P.rateUse(!!pre, !!mfn, d.flour, s.w);
    return {s, m, d, o, link, bads, miss, pre, mfn, use, r: use === 'pre' ? pre : use ? mfn : null, duty: use === 'pre' ? d.pre : use ? d.mfn : null};
  }
  function rtTop() {
    const q = rtCalc(), {m, r, d, o, link, duty} = q, dash = '<span class="muted">—</span>', us = (v) => `<small class="cur">US$</small>${usd2(v)}`, why = q.bads.length ? '잘못 넣은 칸을 고치면 나옵니다' : q.miss.length ? '넣을 칸: ' + q.miss.map((k) => RT_N[k]).join(', ') : d.wait ? '세율을 받는 중입니다' : '기본세율을 넣어 주세요', ok = r && !r.minus;
    const up = ok && link ? P.retailUp(link.usd, Object.assign({duty}, o)) : null, gap = ok && link ? link.usd - r.usd.fob : 0, nm = q.use === 'pre' ? '협정세율' : '기본세율';
    const nt = [q.bads.length ? `<li class="bad"><b>고칠 칸 ${q.bads.length}개</b><span>${q.bads.map(([k, w]) => `<button type="button" class="link" data-act="rt-go" data-k="${k}">${RT_N[k]}</button> ${w}`).join('<br>')}</span></li>` : '',
      d.err ? `<li><b>세율 확인 필요</b><span>${d.err}. 다시 받거나 기본세율을 직접 넣어 주세요.</span><button type="button" class="btn btn-sm" data-act="rt-again">다시 받기</button></li>` : '',
      d.raw ? `<li><b>세율 확인 필요</b><span>이 품목의 세율은 ‘${esc(d.raw)}’라서 저절로 셈하지 않습니다. 기본세율을 직접 넣어 주세요.</span></li>` : '',
      r && r.minus ? '<li class="bad"><b>목표 FOB가 0 이하</b><span>마진과 비용의 합이 소비자가보다 큽니다. 소비자가와 마진을 확인해 주세요.</span></li>' : '',
      q.pre && q.mfn && d.flour && q.s.w === 'q' ? `<li><b>기본세율로 셈함</b><span>밀가루의 밀이 역내산이면 협정세율 ${P.dutyKo(d.pre)}로 셈해 목표 FOB가 US$${usd2(q.pre.usd.fob)}로 올라갑니다. 아래 ‘밀가루의 밀’을 골라 주세요.</span></li>` : '',
      ok && P.moneyIn(rtRaw('cc')).blank && P.moneyIn(rtRaw('il')).blank ? '<li><b>현지 비용 빠짐</b><span>통관비와 현지 운송비가 비어 있어 0으로 셈했습니다. 실제 목표 FOB는 이보다 낮습니다.</span></li>' : '',
      ok && link && P.moneyIn(rtRaw('fi')).blank && link.miss ? '<li><b>국내 비용 빠짐</b><span>수출 단가 설정의 국내 비용에 빈칸이 있어 운임·보험이 실제보다 작을 수 있습니다.</span></li>' : ''].filter(Boolean).join('');
    return `<div class="pq-h"><h2 id="rt-t">${m.ko} 목표 단가 <span class="sub">US$/팩</span></h2>${ok ? `<span class="sub">${nm} ${P.dutyKo(duty)} 기준</span>` : ''}</div>
      ${scHtml('목표 단가', [
        {l: '<span class="pq-k">목표 FOB<small>본선 인도</small></span>', v: ok ? us(r.usd.fob) : dash, f: ok ? '이 값 이하로 공급해야 소비자가를 맞춤' : why},
        {l: '<span class="pq-k">목표 CIF<small>운임·보험 포함</small></span>', v: ok ? us(r.usd.cif) : dash, f: ok ? `${m.cur} ${usd2(r.cif)}` : '—'},
        {l: '<span class="pq-k">공급가격과 차이</span>', badge: ok && link ? `<span class="tb ${gap > 0.005 ? 'down' : 'up'}">${gap > 0.005 ? '초과' : '여유'}</span>` : '', v: ok && link ? us(Math.abs(gap)) : dash, f: link ? `${esc(link.name)} 공급가격 US$${usd2(link.usd)}` : '수출 단가 설정에 공급가격을 넣어 주세요'},
        {l: '<span class="pq-k">그 공급가격의 소비자가</span>', v: up ? `<small class="cur">${m.cur}</small>${usd2(up)}` : dash, f: up ? `목표 소비자가 ${m.cur} ${usd2(o.p)}` : '—'}])}${nt ? `<ul class="pq-nt">${nt}</ul>` : ''}`;
  }
  function rtSteps() {
    const {m, pre, mfn, d, o, use} = rtCalc(), cs = [pre && ['협정세율', d.pre, pre, 'pre'], mfn && ['기본세율', d.mfn, mfn, 'mfn']].filter(Boolean); if (!cs.length) return '<p class="nil">소비자가와 마진을 넣으면 단계별 금액이 나옵니다.</p>';
    const row = (l, sub, f, st, us) => `<tr${st ? ' class="rt-s"' : ''}><th scope="row">${l}${sub ? `<small>${sub}</small>` : ''}</th>${cs.map((c) => `<td class="num${c[3] === use ? ' on' : ''}">${st || f(c[2]) < 0.005 ? '' : '−'}${usd2(f(c[2]))}${us ? `<small>US$${usd2(us(c[2]))}</small>` : ''}</td>`).join('')}</tr>`;
    const duty = () => row('관세', m.base === 'fob' ? 'FOB에 매김' : 'CIF에 매김', (r) => r.duty), fob = m.base === 'fob';
    return `<table class="dtb rt-tb"><caption class="sr">${m.ko} 소비자가에서 FOB까지 단계별 금액</caption><thead><tr><th scope="col">${m.cur}/팩</th>${cs.map((c) => `<th scope="col" class="num">${c[0]}<small>${P.dutyKo(c[1])}</small></th>`).join('')}</tr></thead><tbody>
      ${row('소비자가', '세금 포함', () => o.p, 1)}${row('세금', `${m.tax} ${o.vat}%`, (r) => r.tax)}${row('소매점 마진', `${o.rm}%`, (r) => r.rm)}${row('수입사 판매가', '소매점이 사는 값', (r) => r.sell, 1)}${row('수입사 마진', `${o.im}%`, (r) => r.im)}${row('통관비·현지 운송비', '', (r) => r.loc)}${duty()}${row('CIF', '도착항까지', (r) => r.cif, 1, (r) => r.usd.cif)}${row('운임·보험', fob ? '관세 대상 아님' : '', (r) => r.fi)}${row('FOB', '부산항 배에 싣는 데까지', (r) => r.fob, 1, (r) => r.usd.fob)}</tbody></table>`;
  }
  function rtRule() {
    const {s, m, d} = rtCalc(), hs = P.RT_HS.find(([c]) => c === s.hs), li = (l, v, sub) => `<div><dt>${l}</dt><dd><b>${v}</b>${sub ? `<small>${sub}</small>` : ''}</dd></div>`, w = d.wait ? '<span class="spin"></span> 받는 중' : '확인하지 못함', no = !d.wait && !d.err && !d.pre;
    const rule = no ? `${m.fta}에서 이 품목은 특혜 대상이 아니라 한국산도 기본세율을 냅니다.` : s.mk === 'AU' ? '밀가루는 수입 밀로 만들어도 됩니다. 유제품(4류), 쌀·쌀가루, 빵가루 같은 19류 재료는 역내산이어야 합니다.' : d.err || d.wait ? '' : !d.roo ? '원산지 규정을 받지 못했습니다.' : d.roo.flour ? '밀가루·전분(11류), 유제품(4류), 쌀은 모두 역내산이어야 하고, 당류(17류)는 공장도가격의 30% 이하여야 합니다. 조건에 맞지 않는 재료는 합쳐서 공장도가격의 10%까지만 쓸 수 있어, 수입 밀 밀가루가 주원료면 협정세율을 받지 못합니다. 재료를 단순히 섞기만 한 제품도 인정되지 않습니다.' : '규정이 바뀌었습니다. 아래 원문을 확인해 주세요.';
    return `<dl class="rt-d">${li('기본세율', d.mfn ? P.dutyKo(d.mfn) : w, d.mfn && !P.moneyIn(rtRaw('mfn')).blank ? '직접 넣은 값' : m.base === 'fob' ? 'FOB 값에 매김' : 'CIF 값에 매김')}${li('한국산 협정세율', d.pre ? P.dutyKo(d.pre) : no ? '없음' : w, m.fta)}${li(m.tax, `${d.vat}%`, s.mk === 'NL' ? '식품 세율' : '식품 믹스')}</dl>
      ${rule ? `<h3 class="rt-h">원산지 조건 <span class="sub">${hs[1]}</span></h3><p class="rt-p">${rule}</p>` : ''}${d.roo && !no ? `<details class="quiet"><summary>규정 원문</summary><p class="rt-p" lang="en">${esc(d.roo.txt)}</p></details>` : ''}
      <p class="rt-l">${RT_SRC[s.mk](s).map(([l, u]) => HA(u, l)).join('')}</p><p class="sub">${m.api == null ? '호주는 세율 API가 없어 2026-12-31에 확인한 값을 씁니다.' : `도착 예정일 ${esc(s.day)} 기준으로 정부 자료에서 받은 값입니다.`} 품목 코드는 수입국 세관이 정하므로, 튀김가루가 1901.90으로 분류되면 세율이 달라집니다.</p>`;
  }
  const rtEr = () => ['p', 'vat', 'rm', 'im', 'cc', 'il', 'fx', 'mfn', 'kg', 'fi'].map((k) => { const w = rtWhy(k); return `<span class="pq-ew"><span class="pq-er" id="er-rt-${k}">${w ? RT_N[k] + ': ' + w : ''}</span></span>`; }).join('');
  const rtPh = () => { const {m, d, link} = rtCalc(), g = rtGov(m.cur); return {vat: String(d.vat), fx: g ? g.toFixed(4) : '', mfn: d.auto ? P.dutyKo(d.auto).replace(/%$/, '') : '', fi: link && link.fi != null ? usd2(link.fi, 3) : ''}; };
  function rtHtml() {
    const s = rtState(), m = P.RT_MK[s.mk], ph = rtPh(), link = rtLink(), F = exState().q.fx || {}, seg = (act, list, on, lab) => `<div class="seg2" role="group" aria-label="${lab}">${list.map(([k, l]) => `<button type="button" id="${act}-${k}" data-act="${act}" data-k="${k}" aria-pressed="${k === on}">${l}</button>`).join('')}</div>`;
    const inp = (k, u, p) => `<label class="pq-o"><span>${k === 'vat' ? m.tax : RT_N[k]} <small>${u}</small></span><input type="text" inputmode="decimal" id="rt-${k}" data-rt="${k}" class="hm-in num" maxlength="12" autocomplete="off" placeholder="${esc(ph[k] || p || '')}" value="${esc(rtRaw(k))}" aria-describedby="er-rt-${k}"${rtWhy(k) ? ' aria-invalid="true"' : ''}></label>`;
    return `<section id="rt-top" aria-labelledby="rt-t">${rtTop()}</section>
      <section aria-labelledby="rt-g">${secT('rt-g', '조건', 'retail')}<div class="pnl pad" id="ex-rt"><div class="rt-c"><div class="pq-o"><span>나라</span>${seg('rt-mk', Object.entries(P.RT_MK).map(([k, v]) => [k, v.ko]), s.mk, '나라')}</div><div class="pq-o"><span>품목 코드</span>${seg('rt-hs', P.RT_HS.map(([c, l, n]) => [c, `${l} ${n}`]), s.hs, '품목 코드')}</div><label class="pq-o"><span>도착 예정일</span><input type="date" id="rt-day" class="hm-in" min="${rtDay(0)}" value="${esc(s.day)}"></label></div>
        <div class="rt-f">${inp('p', `${m.cur}/팩, 세금 포함`)}${inp('vat', '%')}${inp('rm', '판매가의 %')}${inp('im', '판매가의 %')}${inp('cc', `${m.cur}/팩`)}${inp('il', `${m.cur}/팩`)}${inp('fi', 'US$/팩')}${inp('fx', `US$/${m.cur}`)}${inp('mfn', '%, 비우면 자동')}${inp('kg', 'kg/팩')}</div>
        ${s.mk === 'AU' ? '' : `<div class="rt-c rt-c2"><div class="pq-o"><span>밀가루의 밀</span>${seg('rt-w', [['q', '모름'], ['i', '수입 밀'], ['k', '역내산']], s.w, '밀가루의 밀')}</div>${s.mk === 'NL' ? `<label class="pq-o"><span>전분·포도당 <small>EU 농산물 가산세</small></span><select id="rt-st" class="hm-in">${RT_ST.map(([k, l]) => `<option value="${k}"${k === s.st ? ' selected' : ''}>${l}</option>`).join('')}</select></label><div class="pq-o"><span>설탕</span>${seg('rt-sg', [['0', '5% 미만'], ['5', '5~30%']], s.sg, '설탕 함량')}</div>` : ''}</div>`}
        <div class="pq-es" id="rt-er">${rtEr()}</div><p class="sub rt-n">${link && link.fi != null ? `운임·보험을 비우면 수출 단가 설정의 ${esc(link.name)} ${link.ml} 값을 씁니다.` : '<a class="link" href="#/export/quote/price">수출 단가 설정</a>에 운임과 보험료를 넣어 두면 운임·보험이 저절로 채워집니다.'}</p></div></section>
      <div class="hg pq-2"><div class="hg-side"><section aria-labelledby="rt-sh">${secH('rt-sh', '소비자가에서 FOB까지')}<div class="pnl pad" id="rt-tb">${rtSteps()}</div></section></div>
      <div class="hg-side"><section aria-labelledby="rt-rh">${secH('rt-rh', '관세와 원산지')}<div class="pnl pad" id="rt-ru">${rtRule()}</div></section>
        <section aria-labelledby="rt-xh">${secH('rt-xh', 'Austrade 엑셀')}<div class="pnl pad"><p class="rt-p">호주 무역투자진흥청의 역산 엑셀을 공식 주소에서 받아 지금 값을 채웁니다. 틀린 수식 한 곳과 FOB 이름을 바로잡습니다.</p><div class="cb-f"><button type="button" class="btn btn-sm" id="rt-xl" data-act="rt-xl">${icon('download')}값을 채운 엑셀 받기</button>${HA(RT_PG, '공식 안내')}</div></div></section></div></div>
      <p class="sr" role="status" id="rt-st-s"></p>${exSrc([...(exMeta().fx ? [['fx', '한국수출입은행 환율', '영업일 11시쯤 바뀝니다', F]] : []), ['file', 'UK Trade Tariff API', '영국·EU 세율과 원산지 규정'], ['file', 'Austrade', '수요 기반 가격 템플릿']])}`;
  }
  // 글자를 치는 동안에는 칸을 두고 결과만 바꿉니다
  function rtOut() {
    if (!$('#rt-top')) return; const ph = rtPh(), top = rtTop(); if ($('#rt-top').innerHTML !== top) $('#rt-top').innerHTML = top; $('#rt-tb').innerHTML = rtSteps(); const op = $('#rt-ru details') && $('#rt-ru details').open; $('#rt-ru').innerHTML = rtRule(); if (op && $('#rt-ru details')) $('#rt-ru details').open = true; $('#rt-er').innerHTML = rtEr();
    [...RT_BY, ...RT_ALL].forEach((k) => { const i = document.getElementById('rt-' + k); if (!i) return; if (ph[k] != null) i.placeholder = ph[k]; if (rtWhy(k)) i.setAttribute('aria-invalid', 'true'); else i.removeAttribute('aria-invalid'); });
    const x = exState(); clearTimeout(x.rtSay); x.rtSay = setTimeout(() => { const q = rtCalc(), el = $('#rt-st-s'), t = q.r && !q.r.minus ? `목표 FOB ${usd2(q.r.usd.fob)}달러` : ''; if (el && el.textContent !== t) el.textContent = t; }, 900);
  }
  document.addEventListener('input', (e) => { const k = (e.target.dataset || {}).rt; if (!k) return; const s = rtState(); if (RT_ALL.includes(k)) s[k] = e.target.value; else s.by[s.mk][k] = e.target.value; rtSave(); rtOut(); });
  document.addEventListener('change', (e) => { const id = e.target.id; if (id !== 'rt-day' && id !== 'rt-st') return; const s = rtState(), v = e.target.value; if (id === 'rt-day') { if (!/^\d{4}-\d{2}-\d{2}$/.test(v) || v < rtDay(0)) { e.target.value = s.day; return; } s.day = v; } else s.st = v; rtSave(); rtOut(); rtLoad(); });
  function rtAct(k, d) {
    const s = rtState();
    if (k === 'rt-go') { const i = document.getElementById('rt-' + d.k); if (i) { i.scrollIntoView({block: 'center'}); i.focus({preventScroll: true}); i.select(); } return; }
    if (k === 'rt-again') { rtLoad(true); return; }
    if (k === 'rt-xl') { rtXl(); return; }
    const f = {'rt-mk': 'mk', 'rt-hs': 'hs', 'rt-w': 'w', 'rt-sg': 'sg'}[k]; if (!f) return; s[f] = d.k; rtSave(); exDraw(); rtLoad(); const b = document.getElementById(`${k}-${d.k}`); if (b) b.focus({preventScroll: true});
  }
  async function rtXl() {
    const {s, m, o, r, duty, link, use} = rtCalc(), b = $('#rt-xl'); if (!r || r.minus) { toast('목표 FOB가 나온 뒤에 받을 수 있습니다', true); return; } if (b) b.disabled = true;
    try {
      const res = await fetch(RT_XL, {signal: AbortSignal.timeout(25000)}); if (!res.ok) throw new Error('공식 엑셀을 받지 못했습니다');
      const out = await P.demandFill(await res.arrayBuffer(), Object.assign({day: P.todayKST(), mk: {AU: 'Australia', GB: 'United Kingdom', NL: 'Netherlands'}[s.mk], cur: m.cur, duty, home: link && link.home > 0 ? link.home : 0, name: `HS ${P.RT_HS.find(([c]) => c === s.hs)[1]}${use === 'pre' ? ', FTA rate' : ', general rate'}`}, o), r);
      lbSave(new Blob([out], {type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'}), `Austrade_Demand_Pricing_${s.mk}_${P.todayKST()}.xlsx`); toast('값을 채운 엑셀을 저장했습니다');
    } catch (e) { toast(/Austrade|공식/.test(e.message) ? e.message : '공식 엑셀을 받지 못했습니다', true); }
    if ($('#rt-xl')) $('#rt-xl').disabled = false;
  }
  const HA = (u, l) => `<a class="link" href="${u}" target="_blank" rel="noopener noreferrer">${l} ↗<span class="sr">, 새 탭에서 열림</span></a>`;
  const hpTb = (cap, head, rows) => `<div class="hp-s"><table class="dtb hp-tb"><caption class="sr">${cap}</caption><thead><tr>${head.map((h) => `<th scope="col">${h}</th>`).join('')}</tr></thead><tbody>${rows.map(([h, ...c]) => `<tr><th scope="row">${h}</th>${c.map((v) => `<td>${v}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`;
  const hpOl = (list) => `<ol class="hp-o">${list.map(([h, f, ex]) => `<li><b>${h}</b><span>${f}</span>${ex ? `<em>${ex}</em>` : ''}</li>`).join('')}</ol>`;
  const DSV_U = 'https://www.dsv.com/en/our-solutions/modes-of-transport/sea-freight/shipping-container-dimensions/';
  const HELP_T = {
    retail: () => { const q = rtCalc(), r = q.r; return ['소매가 역산', `<section><h3>셈하는 순서</h3><ol class="hp-u"><li>소비자가 ÷ (1 + 세율) = 세금 뺀 값</li><li>× (1 − 소매점 마진) = 수입사 판매가</li><li>× (1 − 수입사 마진) − 통관비 − 현지 운송비 = 관세까지 낸 원가</li><li>영국·EU는 ÷ (1 + 관세율) = CIF. 호주는 운임·보험을 먼저 빼고 ÷ (1 + 관세율) = FOB</li><li>CIF − 운임·보험 = FOB</li></ol>${r && !r.minus ? `<p class="hp-e">지금 값: ${q.m.cur} ${usd2(q.o.p)} → CIF ${usd2(r.cif)} → FOB ${usd2(r.fob)} (US$${usd2(r.usd.fob)})</p>` : ''}</section>
        <section><h3>마진과 마크업</h3><p>마진은 파는 값에 대한 비율, 마크업은 사 온 값에 붙이는 비율입니다. 여기에는 마진을 넣습니다. 마크업 50%는 마진 33.3%입니다.</p></section>
        <section><h3>Austrade 엑셀에서 고친 곳</h3>${hpTb('Austrade 엑셀에서 고친 곳', ['칸', '원본', '고친 값'], [['D33', '비용 합계에 CIF까지 더함', '운임과 보험만 더함'], ['D34', '이름이 CIP', 'FOB'], ['D41', '이름이 FOB', 'EXW'], ['D15', '소매점 마진만', '수입사 마진도 더함'], ['D21', '관세를 손으로 넣음', '세율로 셈해 넣음']])}<p>D33 때문에 원본은 어떤 값을 넣어도 FOB가 0보다 작게 나옵니다.</p></section>
        <section><h3>EU 농산물 가산세</h3><p>EU는 7.6%에 전분·설탕 함량에 따른 금액(100kg당 유로)을 더합니다. 유지방 1.5%, 유단백 2.5% 미만인 제품으로 셈합니다.</p></section>`]; },
    vf: () => ['재직 확인', '<section><h3>순서</h3><ul class="hp-u"><li>‘프로필 열기’를 누르면 LinkedIn이 새 탭에서 열립니다.</li><li>‘경력’의 맨 위에서 지금 회사와 직책을 봅니다.</li><li>시트와 같으면 ‘재직 확인’, 회사를 옮겼으면 ‘퇴사’, 회사는 같지만 구매와 상관없는 일이면 ‘업무 불일치’를 누릅니다.</li></ul></section><section><h3>확인할 수 없을 때</h3><ul class="hp-u"><li>프로필이 비공개이거나 없으면 아무것도 누르지 말고 창을 닫습니다. 할 일에 그대로 남습니다.</li></ul></section><section><h3>잘못 눌렀을 때</h3><ul class="hp-u"><li>기록한 뒤 나오는 알림의 ‘되돌리기’를 누릅니다. 알림이 사라졌으면 시트의 ‘담당자 상태’ 칸을 고칩니다.</li></ul></section>'],
    li: () => ['LinkedIn 1촌 신청', '<section><h3>순서</h3><ul class="hp-u"><li>‘프로필 열고 메시지 복사’를 누르면 LinkedIn이 열리고 메시지가 복사됩니다.</li><li>LinkedIn에서 연결, 메모 추가, 붙여넣기, 보내기를 차례로 누릅니다.</li><li>보냈으면 이 창에서 ‘신청함’을 누릅니다. 시트에 ‘신청 대기’로 적힙니다.</li></ul></section><section><h3>알아 둘 것</h3><ul class="hp-u"><li>무료 계정은 메모가 200자로 제한될 수 있습니다. 길면 창에서 줄이세요.</li><li>잘못 기록했으면 시트의 1촌 칸을 지웁니다.</li></ul></section>'],
    fit: () => ['적합성 평가 기준', `<section><h3>배점과 단계</h3>${P.FIT.map((f) => `<div class="ge-hp"><h4>${esc(f.ko)} <small>${f.max}점</small></h4><p>${esc(f.ask)}</p><ul>${f.lv.map(([p, l]) => `<li><b class="mono">${p}</b>${esc(l)}</li>`).join('')}</ul></div>`).join('')}</section>
        <section><h3>등급</h3><ul class="hp-u"><li>A 80~100점, B 60~79점, C 59점 이하. C는 보류로 옮겨집니다.</li><li>식품 회사가 아니거나 신선 농산물 중심이거나 추천 제품이 ‘보류’면 합계와 상관없이 C입니다.</li><li>80점·60점 앞뒤 2점은 ‘경계’로 표시합니다. 한 항목만 달라도 등급이 바뀌니 근거를 열어 보세요.</li><li>제품이나 유통 근거가 시트에 없으면 ‘정보 부족’으로 두고 점수를 매기지 않습니다. 회사 누리집을 보고 빈 항목을 고르면 등급이 나옵니다.</li></ul></section>
        <section><h3>더하고 빼는 점수</h3><ul class="hp-u"><li>부침·튀김 믹스를 이미 취급하면 제품 +2, 상담일지 관련성 ‘높음’이면 +1.</li><li>큰 회사는 유통 +2·B2B +1, 직원 20명 미만은 −2·−1, 통관·수입 등록 기록이 있으면 유통 +1.</li><li>상담 관심도 S는 B2B +2, A는 +1.</li><li>신뢰도는 3점에서 시작해 LinkedIn +2, 재직 확인 +2, 수입 기록 +1, 공공·전시 자료 +1, 업무 메일 +1. 개인 메일은 막지 않는 대신 1점을 주지 않습니다.</li></ul></section>`],
    label: () => ['라벨링 규정', `<section><h3>변동을 확인하는 방법</h3><p>수출 통관 화면을 열면 각 나라 공식 자료에서 지금 판의 날짜를 받아, 아래 설명을 쓸 때의 판과 비교합니다. 받은 값은 6시간 동안 다시 묻지 않습니다. 새 판이 나오면 나라 이름과 ‘라벨링 규정’ 탭에 점이 붙습니다.</p>${hpTb('나라별 확인 방법', ['나라', '확인하는 곳', '방법'], [['미국', '연방규정집 eCFR 21 CFR 101', '바로 확인'], ['일본', 'e-Gov 법령 API', '바로 확인'], ['영국', 'GOV.UK 콘텐츠 API, 안내 문서 2개', '바로 확인'], ['호주·뉴질랜드', '호주 법령등록부 API, 표시 기준 8개', '바로 확인'], ['EU', 'EU 출판국 SPARQL', '서버가 확인'], ['대만', '전국법규자료고', '서버가 확인'], ['캐나다·홍콩·싱가포르·중국', '공개 API 없음', '식약처 소식']])}</section>
        <section><h3>실제 사례</h3><ul class="hp-u"><li>미국은 FDA 리콜 가운데 제품 설명에 Korea가 들어가고 라벨 때문에 걸린 식품입니다. I등급이 가장 위험합니다.</li><li>영국은 FSA가 낸 최근 알레르기 경보이고, 모든 나라 제품이 들어 있습니다.</li><li>통관 건수는 aT 통관문제 사례에서 라벨 표기만 센 값입니다.</li></ul></section>
        <section><h3>쓰기 전에</h3><ul class="hp-u"><li>자동으로 바뀌는 것은 판 날짜, 소식, 사례입니다. 설명 글은 사람이 공식 문서를 읽고 고칩니다.</li><li>포장 가공식품에 공통인 항목만 담았습니다. 육류·유제품·건강 강조 문구는 규칙이 더 있습니다.</li><li>인쇄 전에는 바이어나 현지 표시 전문가의 확인을 받으세요.</li></ul></section>
        <section><h3>정부 제작 도구</h3><p>홍콩·대만·사우디 정부 도구는 다른 사이트에서 부르는 방법을 공개하지 않습니다. 그래서 같은 셈과 서식으로 이 화면에서 표를 만듭니다. 홍콩과 사우디는 정부 계산기가 낸 결과와, 대만은 규정의 서식과 맞췄습니다.</p></section>`],
    origin: () => ['원산지 라벨', `<section><h3>내려받는 파일</h3><ul class="hp-u"><li>모두 호주 정부 원산지 도구가 만든 원본입니다. 그 도구에서 한 장씩 만들어 받아 고치지 않고 담았습니다(2026-12-22, ‘Packed in’은 12-23).</li><li>담긴 문구: ‘Made in South Korea’와 나라 표현 5가지, 수입·여러 나라 원료 포장 2가지, ‘Korean pancake mix’ 같은 제품 문구 6가지, 호주산 비율 10–99%·100%·10% 미만은 ‘Made in’과 ‘Packed in’ 모두 세로형과 가로형으로.</li><li>PNG는 화면과 메일용(가로 255px), PDF는 인쇄용 벡터(CMYK)라 키워도 깨지지 않습니다.</li><li>그 밖의 문구는 정부 도구에서 고를 답을 순서대로 보여 줍니다. 호주 정부가 다른 사이트에서 라벨을 만들 수 있는 공개 API를 내주지 않기 때문입니다.</li></ul></section>
        <section><h3>막대에 적는 비율</h3>${hpTb('호주산 비율과 막대', ['호주산 비율', '문구', '막대'], [['100%', 'from 100%', '가득'], ['95–99%', 'from at least 95–99%', '95%'], ['10–94%', 'from at least + 내림한 정수', '10% 단위로 내림'], ['10% 미만', 'from less than 10%', '5%']])}<p>넣은 원료의 무게로 셉니다. 여러 나라 원료가 섞인 원료는 그 안의 호주산 몫만 셉니다.</p></section>
        <section><h3>붙이는 곳, 크기, 색</h3><p>‘원산지 라벨’ 제목 옆 도움말에 정부 가이드를 그림과 함께 정리했습니다.</p></section>
        <section><h3>자료 출처</h3><ul class="hp-u"><li>${HA(OG_T, '호주 정부 원산지 도구')} · ${HA(OG_G, '스타일 가이드 v2.1(PDF)')} · ${HA(OG_L, 'Country of Origin Food Labelling Information Standard 2016')}<small>© Commonwealth of Australia 2020, CC BY 3.0 AU. 호주 정부가 이 화면을 보증하는 것은 아닙니다.</small></li></ul></section>`],
    cool: () => ['호주 원산지 라벨 가이드', ogGuide()],
    au: () => ['호주 식품 규제', `<section><h3>쓰는 순서</h3>${hpOl([['원재료', '한글 원재료명을 붙여 넣습니다. 쓸 수 없는 원료부터 고칩니다.', ''], ['영양정보표', '배합비를 넣으면 강조 문구와 건강별점까지 같은 값으로 나옵니다.', ''], ['원산지 라벨, 용량 글자', '포장에 넣을 나머지 두 가지입니다.', ''], ['수입검사', '집중 검사 품목이면 시험성적서를 먼저 준비합니다.', '']])}</section>
        <section><h3>규정이 바뀌면</h3><p>화면을 열면 호주 법령등록부에서 규정 19개의 지금 판 날짜를 받아 이 화면이 쓰는 판과 비교합니다. 받은 값은 6시간 동안 다시 묻지 않습니다. 새 판이 나오면 ‘적용한 규정’에 표시됩니다.</p></section>
        <section><h3>넣은 값</h3><p>원재료, 배합비, 시험값은 이 브라우저에만 저장되고 어디로도 보내지 않습니다. 다른 컴퓨터에서는 다시 넣어야 합니다.</p></section>`],
    auing: () => ['원재료 점검', `<section><h3>판정하는 방법</h3>${hpTb('판정 기준', ['표시', '뜻', '예'], [['쓸 수 없음', '허용 목록에 없거나, 이 식품에는 허용되지 않거나, 금지 식물', '치자황색소, 명반, 고사리'], ['확인 필요', '이름만으로 알 수 없거나, 넣은 양에 한도가 있거나, 속 원료가 빠짐', '산도조절제, 소르빈산칼륨, 호박산이나트륨, 간장분말'], ['쓸 수 있음', '보통 식품 원료이거나 필요한 만큼 넣어도 되는 첨가물', '옥수수전분, 구연산']])}</section>
        <section><h3>잘 읽히게 넣는 법</h3><ul class="hp-u"><li>쉼표로 나눠 적습니다. 원산지(미국산)와 맨 끝의 ‘밀, 대두 함유’는 빼고 읽습니다.</li><li>첨가물은 용도 이름 옆 괄호에 물질을 적으면 바로 확인됩니다. 예: 산도조절제(구연산).</li><li>비율을 적으면 한도와 견줍니다. 예: 소르빈산칼륨 0.05%.</li></ul></section>
        <section><h3>식품 종류가 중요한 까닭</h3><p>같은 첨가물도 식품에 따라 다릅니다. 밀가루 그대로 팔면 첨가물을 하나도 넣을 수 없지만, 다른 원료와 섞은 부침가루는 구연산이나 탄산수소나트륨을 넣을 수 있습니다. 섞은 가루를 ‘그 밖의 식품(20.2)’으로 보는 것은 이 화면의 풀이이니 수입사에 확인하세요.</p></section>
        <section><h3>담지 않은 것</h3><ul class="hp-u"><li>가공보조제(Schedule 18), 유전자변형 원료 표시, 농약 잔류 기준은 보지 않습니다.</li><li>향미 물질은 번호 목록이 아니라 FEMA GRAS 같은 국제 목록으로 허용됩니다(1.1.2). 향료 안에 든 물질까지 하나씩 보지는 않습니다.</li><li>영문 이름은 이 화면이 옮긴 것입니다. 첨가물 이름과 번호만 법령 원문입니다.</li></ul></section>`],
    auclaim: () => ['영양 강조 문구', `<section><h3>기준</h3>${hpTb('Schedule 4 기준', ['문구', '고체 100g', '액체 100mL'], [['Low fat, 00% fat free', '지방 3g 이하', '1.5g 이하'], ['Low saturated fat', '포화+트랜스 1.5g 이하', '0.75g 이하'], ['Low sugar', '당류 5g 이하', '2.5g 이하'], ['Low salt', '나트륨 120mg 이하', '120mg 이하'], ['Low energy', '170kJ 이하', '80kJ 이하'], ['Source / Good source of protein', '1회분에 5g / 10g', '같음'], ['Source / Good / Excellent source of fibre', '1회분에 2g / 4g / 7g', '같음'], ['Reduced, Light', '비교 제품보다 25% 이상 적게', '같음']])}</section>
        <section><h3>쓸 때</h3><ul class="hp-u"><li>정해진 영어 문장은 없지만 뜻이 같으면 같은 기준이 적용됩니다(1.2.7—10).</li><li>물에 개어 먹는 제품이면 갠 뒤 값으로 보고, 그 상태를 문구 옆에 적습니다(1.2.7—7, 11).</li><li>표에 없는 영양소를 강조하면 영양정보표에도 그 값을 적습니다.</li></ul></section>`],
    auhsr: () => ['건강별점 계산', `<section><h3>계산식</h3><p>열량·포화지방·당류·나트륨이 많을수록 점수가 오르고, 단백질·식이섬유·과일과 채소가 많을수록 내려갑니다. 점수가 낮을수록 별이 많습니다. 나쁜 쪽 점수가 13점 이상이면 단백질은 빼 주지 않습니다.</p>${hpTb('일반 식품의 점수와 별', ['별', '점수'], [['5', '−11 이하'], ['4.5', '−10 ~ −7'], ['4', '−6 ~ −2'], ['3.5', '−1 ~ 2'], ['3', '3 ~ 6'], ['2.5', '7 ~ 11'], ['2', '12 ~ 15'], ['1.5', '16 ~ 20'], ['1', '21 ~ 24'], ['0.5', '25 이상']])}</section>
        <section><h3>어느 계산식인가</h3><p>지금 자율 제도의 계산식이고, 정부 공식 엑셀 계산기 4.2판과 같습니다. 식품 999가지와 음료 1,000가지 값을 두 곳에서 셈해 점수와 별점이 모두 같은 것을 확인했습니다(2026-12-25). 2026년 10월에 나온 의무화 초안도 같은 점수표를 쓰지만, 말리거나 농축한 과일·채소를 따로 쳐 주지 않습니다. 그래서 말린 채소가 많은 제품은 두 결과가 다를 수 있고, 다르면 별점 옆에 적어 둡니다.</p></section>
        <section><h3>공식 엑셀을 연결하면</h3><ul class="hp-u"><li>넣은 파일에 적힌 계산식과 표를 이 브라우저가 그대로 읽어 셈합니다. 정부가 새 판을 내면 새 파일로 바꿔 넣기만 하면 됩니다.</li><li>‘공식 엑셀 받기’는 넣은 원본의 2행에 제품 값을 채워 돌려줍니다. 다른 칸과 계산식은 건드리지 않습니다.</li><li>계산기는 ${HA(AU_ART + 'terms-and-conditions', '약관')}에 동의한 사람에게만 주는 것이라 이 사이트에 올려 두지 않았습니다. 쓰는 사람마다 한 번씩 넣어야 합니다.</li></ul></section>`],
    aupack: () => ['용량 글자 높이', `<section><h3>재는 방법</h3><ul class="hp-u"><li>상자나 봉지는 가로, 세로, 두께 가운데 가장 긴 길이로 봅니다. 둥근 통은 높이와 지름 가운데 긴 쪽입니다.</li><li>숫자뿐 아니라 g, mL 같은 단위 글자도 이 높이를 넘어야 합니다.</li><li>낱개 포장과 겉포장에 모두 적습니다. 운송용 상자와, 겉포장에만 넣어 파는 속포장은 빠집니다.</li></ul></section>
        <section><h3>이름과 주소</h3><p>계량 규정의 포장자 이름·주소 표시는 수입 포장 제품에는 적용되지 않습니다(4.8). 다만 식품기준코드 때문에 호주나 뉴질랜드 공급사의 이름과 주소는 적어야 합니다.</p></section>`],
    aucheck: () => ['수입검사', `<section><h3>검사 비율</h3><ul class="hp-u"><li>집중 검사 품목은 처음에 100% 검사합니다. 5번 이어서 합격하면 25%, 그 뒤 20번 이어서 합격하면 5%로 줄어듭니다.</li><li>한 번이라도 떨어지면 다시 100%입니다. 비율이 올라갔던 식품은 25%에서 5번 합격하면 5%가 됩니다.</li><li>비율은 제조사·포장사·공급사마다 따로 따집니다.</li><li>그 밖의 식품은 5%를 골라 검사합니다. 위험이 새로 확인되면 정부가 특정 식품을 100%로 올릴 수 있습니다.</li></ul></section>
        <section><h3>증명서</h3><ul class="hp-u"><li>쇠고기, 생햄류, 생우유 치즈, 조개, 모유는 수출국 정부 증명서가 있어야 합니다.</li><li>바로 먹는 생·냉동 베리와 석류알은 식품안전관리 인증서가 있어야 합니다.</li></ul></section>`],
    gnHK: () => ['홍콩 영양표시 규정', gnGuide('HK')], gnTW: () => ['대만 영양표시 규정', gnGuide('TW')], gnSA: () => ['사우디 영양표시 규정', gnGuide('SA')],
    nip: () => {
      const s = npState(), c = npCalc(), r = c.r, ex = (f) => (r ? f() : ''), n2 = (v) => v.toLocaleString('en-US', {maximumFractionDigits: 2});
      return ['영양정보표 계산', `<section><h3>정부 계산기와 같은 점</h3><ul class="hp-u"><li>원료 1,500종의 값이 FSANZ 계산기와 같고, 셈하는 순서와 반올림도 그대로 따릅니다. 같은 배합 20가지를 두 곳에 넣어 280칸이 모두 같은 것을 확인했습니다(2026-12-22).</li><li>정부가 따로 발급하는 표는 없고, 계산기도 넣은 배합으로 숫자를 셈해 보여 줍니다. 하루 기준치 % 칸만 이 화면에서 더할 수 있습니다.</li><li>정부 계산기 화면에서 나온 표와 PDF 보고서가 필요하면 ‘배합비 파일 받기’를 쓰세요. 그 계산기의 Restore recipes가 읽는 파일이라 원료를 다시 넣지 않아도 됩니다.</li></ul></section>
        <section><h3>계산하는 순서${r ? ' (지금 배합비의 나트륨)' : ''}</h3>${hpOl([
        ['원료마다', '100g당 값 × 넣은 양 ÷ 원료 합계. 소수 둘째 자리로 반올림합니다.', ''],
        ['100g당 합계', '원료마다 구한 값을 더합니다.', ex(() => `${n2(r.mix[6])}mg`)],
        ['무게 변화', '합계 × 100 ÷ (100 + 무게 변화 %). 물에 개면 늘고, 구우면 줄어듭니다.', ex(() => (r.wc ? `${n2(r.mix[6])} × 100 ÷ ${n2(100 + r.wc)}` : '변화 없음'))],
        ['표에 적는 값', '소수 첫째 자리, 그다음 유효숫자 3자리로 반올림합니다. 나트륨은 정수입니다.', ex(() => `100g당 <b>${P.nipFmt(r.unit[6], 6)}</b>${r.per ? `, 1회분 <b>${P.nipFmt(r.per[6], 6)}</b>` : ''}`)]])}</section>
        <section><h3>시험성적서 값을 직접 넣을 때</h3><ul class="hp-u"><li>김치처럼 FSANZ 자료에 없는 원료는 ‘값 직접 넣기’를 쓰세요.</li><li>한국 성적서의 탄수화물에는 식이섬유가 들어 있고, 호주는 식이섬유를 뺀 값을 적습니다. 식이섬유도 넣으면 빼고 계산합니다.</li><li>열량을 비우면 단백질과 탄수화물 17, 지방 37, 식이섬유 8 kJ/g으로 계산합니다.</li></ul></section>
        <section><h3>쓰기 전에</h3><ul class="hp-u"><li>원료 값은 호주에서 파는 식품의 평균입니다. 우리 원료와 다를 수 있어 바이어 상담용 초안으로 쓰고, 인쇄할 라벨에는 완제품 시험성적서 값을 넣으세요.</li><li>튀기거나 부칠 때 스며드는 기름은 원료로 넣어야 계산됩니다.</li><li>배합비는 이 브라우저에만 저장되고 서버나 다른 곳으로 보내지 않습니다. CSV에는 배합비가 들어 있고, 글자·PNG·PDF에는 들어 있지 않습니다.</li><li>하루 기준치는 ${P.NIP.map((d) => `${d.ko} ${fmt(d.di)}${d.u}`).join(', ')}입니다.</li></ul></section>
        <section><h3>자료 출처</h3><ul class="hp-u"><li>규정 ${HA(NP_STD, 'Standard 1.2.8')} · ${HA(NP_S11, 'Schedule 11 계산')} · ${HA(NP_S12, 'Schedule 12 서식')}</li><li>원료 값과 계산 방법 ${HA(NP_SRC, 'FSANZ Nutrition Panel Calculator')}<small>© Food Standards Australia New Zealand, CC BY 4.0. 100g당 값을 그대로 쓰고 한국어 이름을 붙였습니다. FSANZ가 이 화면을 보증하는 것은 아닙니다.</small></li></ul></section>`];
    },
    freight: () => {
      const s = prState(), q = prCalc(prPick(), s.m), v = prN(s.c[s.m].frt), up = prN(s.up), ml = PR_M.find(([m]) => m === s.m)[1];
      return ['해상운임 참고', `<section><h3>두 값의 차이</h3>${hpTb('KCCI와 Freightos 비교', ['', 'KCCI', 'Freightos 추정'], [
        ['무엇', '부산에서 그 항로로 가는 40ft 1대의 이번 주 시세', '부산항에서 고른 항구까지 운임의 최저–최고 추정'],
        ['만드는 곳', '한국해양진흥공사', '온라인 운임 비교 회사 Freightos'],
        ['단위', '40ft', '20ft와 40ft, 화물 10톤 기준'],
        ['바뀌는 때', '매주 월요일 오후', '누를 때. 받은 값은 하루 동안 그대로 씀'],
        ['든 비용', '해상운임, 유류·통화 할증료', '운임, 할증료, 터미널 비용'],
        ['빠진 비용', 'THC·서류비 같은 항만 비용', '관세·부가세'],
        ['쓸 때', '시세가 오르내리는 흐름을 볼 때', '항구마다 다른 금액을 어림할 때']])}</section>
        <section><h3>단가에 들어가는 방법</h3><p class="hp-f">팩당 해상운임 = 해상운임 × (1 + 운임 마진) ÷ 전체 팩 수</p>${q && v ? `<p class="hp-e">지금 값(${ml}): US$${usd2(v)} × ${(1 + up / 100).toLocaleString('en-US')} ÷ ${fmt(q.packs)}팩 = <b>US$${usd2(q.won.frt / prFx() / q.packs, 4)}</b></p>` : ''}<p>CFR에는 이 금액이, CIF에는 여기에 적하보험료까지 더해집니다. EXW와 FOB에는 들어가지 않습니다.</p></section>
        <section><h3>쓰기 전에</h3><ul class="hp-u"><li>Freightos 값에는 터미널 비용이 들어 있습니다. 비용의 THC 칸도 채우면 두 번 더해질 수 있습니다.</li><li>두 값 모두 참고용입니다. 바이어에게 보낼 단가는 포워더 견적으로 바꿔 주세요.</li><li>Freightos는 짧은 시간에 많이 요청하면 하루쯤 답하지 않습니다. 그동안은 KCCI나 포워더 견적을 쓰세요.</li></ul></section>
        <section><h3>자료 출처</h3><ul class="hp-u"><li>${HA('https://www.kobc.or.kr/ebz/shippinginfo/timeseries/gridList.do?mId=0304000000', '한국해양진흥공사 KCCI')} · ${HA(KC_STD, '산출 기준(PDF)')}</li><li>${HA('https://www.freightos.com', 'Freightos')} www.freightos.com · ${HA('https://www.freightos.com/freight-resources/freight-rate-free-calculator/', '운임 계산기 안내')} · ${HA('https://www.freightos.com/freightos-master-services-agreement/', '이용 약관')}<small>저작권은 Freightos Ltd에 있고, 약관에 따라 출처와 링크를 함께 적습니다. 베타 자료라 보증이 없습니다.</small></li></ul></section>`];
    },
    load: () => {
      const p = cbPlan(), r = cbPick(p), pl = cbPl(), c = r && ((p.best && p.best.each[r.id] && p.best) || p.cts.find((t) => t.each[r.id])), e = c && c.each[r.id], o = r && {h: cbNum(r.h), kg: cbNum(r.kg)}, ex = (f) => (e ? f() : ''), box = !pl && e, on = pl && e, lim = on ? Math.min(pl.max || Infinity, (c.dh - P.PL_TOP) / e.pal.tiers) : 0;
      const kgs = on ? e.n * o.kg + e.pal.f * pl.kg : 0;
      return ['컨테이너별 최대 적재량', `${e ? `<p class="hp-e">예는 지금 넣은 값(${esc(cbName(r))}, ${c.n})으로 풀었습니다.</p>` : ''}
        <section><h3>박스만 실을 때</h3>${hpOl([
          ['한 층', '바닥에 가로 방향과 세로 방향을 섞어 가장 많이 놓이는 배치를 찾습니다.', box ? `${fmt(e.per)}개` : ''],
          ['단수', '컨테이너 안쪽 높이 ÷ 박스 높이. 소수점은 버립니다.', box ? `${c.h} ÷ ${dec1(e.top / e.lay)} → ${fmt(e.lay)}단` : ''],
          ['무게 한도', '최대 적재중량 ÷ 카톤 무게', box && o.kg ? `${fmt(c.kg)} ÷ ${o.kg.toLocaleString('ko-KR')} → ${fmt(Math.floor(c.kg / o.kg + 1e-9))}개` : ''],
          ['최대 적재량', '한 층 × 단수와 무게 한도 가운데 작은 쪽', box ? `<b>${fmt(e.n)}카톤</b>` : '']])}</section>
        <section><h3>팔레트로 실을 때</h3>${hpOl([
          ['팔레트 한 층', '팔레트 밖으로 나가지 않게 놓을 수 있는 카톤 수', on ? `${fmt(e.per)}개` : ''],
          ['단수', '(총높이 한도 − 팔레트 높이) ÷ 카톤 높이. 한도를 비우면 문 높이에서 2cm를 뺀 값이고, 2단으로 쌓으면 그 절반입니다.', on ? `(${dec1(lim)} − ${pl.h}) ÷ ${dec1(e.pal.bh)} → ${fmt(e.lay)}단` : ''],
          ['팔레트당 카톤', '한 층 × 단수. 팔레트 최대 적재 무게를 넘지 않게 단을 줄입니다.', on ? `${fmt(e.pal.n)}카톤${o.kg ? `, ${fmt(Math.round(e.pal.n * o.kg))}kg` : ''}` : ''],
          ['컨테이너당 팔레트', '팔레트 사이를 1cm 띄우고 방향을 섞어 바닥에 놓을 수 있는 수. 2단이면 두 배입니다.', on ? `${fmt(e.pal.pos)}장` : ''],
          ['최대 적재량', '팔레트당 카톤 × 팔레트 수. 카톤과 팔레트 무게의 합이 최대 적재중량을 넘으면 줄입니다.', on ? `<b>${fmt(e.n)}카톤</b>${e.heavy ? ` (팔레트 ${fmt(e.pal.f)}장, ${fmt(Math.round(kgs))}kg)` : ''}` : '']])}</section>
        <section><h3>컨테이너 바닥에 놓이는 팔레트</h3>${hpTb('팔레트 규격과 컨테이너별 장수', ['팔레트', '크기(cm)', '무게', '최대 적재', '20ft', '40ft · HC'], P.PALLETS.map((v) => [v.n, `${v.l} × ${v.w} × ${v.h}`, `${v.kg}kg`, `${fmt(v.cap)}kg`].concat(P.BOXES.slice(0, 2).map((b) => P.packFloor(b.l, b.w, v.l + P.PL_GAP, v.w + P.PL_GAP).n + '장'))))}
          <p>물류 회사 안내도 T12 9–10장·20–21장, EUR 11장·23–25장으로 비슷합니다. T11은 한국·일본, T12는 한국·유럽·아시아, EUR은 유럽에서 많이 씁니다.</p></section>
        <section><h3>부피와 혼적 운임톤(R/T)</h3><p>팔레트를 쓰면 부피는 팔레트 가로 × 세로 × 쌓은 총높이로 셉니다. 박스 사이 빈 곳도 부피에 들어갑니다. R/T는 이 부피(m³)와 총중량(톤) 가운데 큰 쪽이고, 혼적은 한 팔레트 총높이를 183cm까지로 봅니다.</p></section>
        <section><h3>쓰기 전에</h3><ul class="hp-u"><li>계산으로 나온 최댓값입니다. 컨테이너마다 안쪽 치수가 조금 다르고 완충재 자리도 필요하니, 확정 전에 포워더에게 적재 도면을 받으세요.</li><li>2단으로 쌓기는 아래 화물이 위 팔레트 무게를 견딜 때만 고르세요.</li><li>나무 팔레트는 열처리와 IPPC 마크(ISPM 15)가 있어야 받는 나라가 많습니다. ${HA('https://www.ippc.int/static/media/uploads/ispm_15_2018_korean_2019-10-08.pdf', 'ISPM 15 한국어판(PDF)')}</li></ul></section>
        <section><h3>자료 출처</h3><ul class="hp-u"><li>컨테이너 치수·문 높이·중량 ${HA(DSV_U + 'dry-container', 'DSV 20ft·40ft')} · ${HA(DSV_U + 'high-cube-dry-container', '40ft HC')}</li><li>팔레트 규격 ${HA('https://uk-irl.epal-pallets.org/load-carriers/epal-euro-pallet', 'EUR = EPAL 1')} · ${HA('https://epal-pallets.org/eu-en/load-carriers/epal-2-pallet', 'T12 = EPAL 2')} · ${HA('https://nppc.co.jp/wp-content/uploads/2024/12/28-automated-strage.pdf', 'T11 = 일본 NPC(PDF)')}</li><li>컨테이너당 장수 ${HA('https://www.icontainers.com/help/how-many-pallets-fit-in-a-container', 'iContainers')} · ${HA('https://denholmgoodlogistics.com/number-pallets-fit-shipping-container/', 'Denholm Good Logistics')}</li><li>팔레트 총높이 ${HA('https://ship4wd.com/logistics-shipping/maximum-pallet-height-for-sea-freight', 'Ship4wd')}</li></ul></section>`];
    },
  };

  /* ---------- 서류 작성 (#/export/customs/docs): 상업송장·포장명세서 예시와 칸별 설명. 예시 회사·번호·금액은 모두 지어낸 것 ----------
     설명은 KITA 서식 안내, 미국 상무부(trade.gov), 19 CFR 141.86 을 읽고 새로 쓴 글 (2026-12-22 확인) */
  const cuNav = () => { const x = exState(), now = x.docs ? '/docs' : x.label ? '/label' : '', nw = laNew().length; return `<nav class="xv xv2 xv3" aria-label="수출 통관 화면">${[['', '통관 조회', 'stamp'], ['/docs', '서류 작성', 'file'], ['/label', '라벨링 규정', 'tag']].map(([h, l, ic]) => `<a href="#/export/customs${h}"${h === now ? ' aria-current="page"' : ''}>${icon(ic)}${l}${h === '/label' && nw ? `<i class="la-dot" aria-hidden="true"></i><span class="sr">, ${nw}개 나라 새로 개정됨</span>` : ''}</a>`).join('')}</nav>`; };
  const DC_MAKER = ['Shipper / Exporter', 'SAMPLE FOODS CO., LTD.\n00, Example-ro, Sample-gu\nBusan, Republic of Korea'], DC_CNEE = ['Consignee', 'EXAMPLE TRADING LLC\nP.O. Box 0000\nDubai, U.A.E.'];
  const DC_NO = 'SF-2701-001\nJan. 11, 2027', DC_SHIP = 'Busan, Korea → Jebel Ali, U.A.E.\nSAMPLE VESSEL V.001W\nOn or about Jan. 15, 2027', DC_MARK = 'EXAMPLE TRADING\nJEBEL ALI\nC/NO. 1–500\nMADE IN KOREA';
  const DC = {
    ci: {l: '상업송장', en: 'COMMERCIAL INVOICE', head: [[1, ...DC_MAKER], [3, 'Invoice No. & Date', DC_NO], [2, ...DC_CNEE], [4, 'Payment', 'T/T 30% in advance,\n70% against copy of B/L'], [5, 'Buyer (if other than consignee)', 'SAME AS CONSIGNEE'], [6, 'Shipment', DC_SHIP], [7, 'Terms of delivery', 'CIF JEBEL ALI, U.A.E.\n(INCOTERMS 2020)'], [8, 'Shipping marks', DC_MARK]],
      cols: [[9, 'Description of goods'], [10, 'Quantity'], [11, 'Unit price'], [12, 'Amount']], row: ['INSTANT NOODLES\n120 g × 40 packs / carton\nHS 1902.30', '500 CTNS\n(20,000 PACKS)', 'US$0.55\n/ PACK', 'US$11,000.00'], total: ['TOTAL', '500 CTNS', '', 'US$11,000.00'], foot: [[13, 'Country of origin', 'REPUBLIC OF KOREA'], [14, 'Signed by', 'Name, Title']],
      tip: [['수출자', '수출신고서와 B/L에 쓰는 영문 회사 이름·주소와 똑같이.'], ['수하인', '화물을 받을 회사. 신용장 거래면 신용장에 적힌 글자 그대로 옮깁니다.'], ['송장 번호·날짜', '회사 규칙대로 매깁니다. 포장명세서에도 같은 번호를 씁니다.'], ['결제 조건', 'T/T면 비율과 시기, 신용장이면 신용장 번호와 개설일.'], ['구매자', '돈을 내는 회사가 수하인과 다를 때만 따로 적습니다.'], ['선적 정보', '출발항·도착항·배 이름·출항 예정일. B/L이 나오면 그 내용에 맞춥니다.'], ['인도 조건', '조건 + 지명 + 규칙 연도. FOB는 선적항, CFR·CIF는 도착항을 씁니다.'], ['화인', '카톤에 찍은 표시 그대로. 세관과 창고가 이걸로 화물을 찾습니다.'], ['품명', '상표 이름만 쓰지 말고 무엇인지, 용량, 포장 단위까지. HS 코드 6자리를 넣으면 수입 통관이 빨라집니다.'], ['수량', '단가와 같은 단위로. 카톤과 팩을 같이 적으면 덜 헷갈립니다.'], ['단가', '통화와 단위를 붙입니다. 인도 조건에 맞는 단가인지 확인합니다.'], ['금액', '수량 × 단가. 수입 관세를 매기는 기준이라 실제 받는 금액과 같아야 합니다.'], ['원산지', '제조한 나라. 원산지증명서와 같게.'], ['서명', '서명한 사람 이름과 직책.']]},
    pl: {l: '포장명세서', en: 'PACKING LIST', head: [[1, ...DC_MAKER], [3, 'Invoice No. & Date', DC_NO], [2, ...DC_CNEE], [4, 'Shipment', DC_SHIP], [5, 'Shipping marks', DC_MARK]],
      cols: [[6, 'Description of goods'], [7, 'Quantity'], [8, 'N.W.'], [9, 'G.W.'], [10, 'Measurement']], row: ['INSTANT NOODLES\n120 g × 40 packs / carton', '500 CTNS\n(20,000 PACKS)', '2,400 KGS', '2,800 KGS', '15.0000 CBM'], total: ['TOTAL', '500 CTNS', '2,400 KGS', '2,800 KGS', '15.0000 CBM'], foot: [[11, 'Per carton', '40 × 30 × 25 cm · N.W. 4.8 kg · G.W. 5.6 kg'], [12, 'Signed by', 'Name, Title']],
      tip: [['수출자', '상업송장과 같게.'], ['수하인', '상업송장과 같게.'], ['송장 번호·날짜', '짝이 되는 상업송장의 번호와 날짜.'], ['선적 정보', '상업송장과 같게.'], ['화인·카톤 번호', '여러 품목이면 1–300, 301–500처럼 품목별 카톤 번호를 나눠 적습니다.'], ['품명', '상업송장과 같은 이름. 단가와 금액은 넣지 않습니다.'], ['수량', '포장 수와 낱개 수를 같이.'], ['순중량', '내용물 무게만. 카톤당 무게 × 카톤 수.'], ['총중량', '상자까지 더한 무게. B/L에 들어가는 값입니다.'], ['부피', '카톤 가로×세로×높이(m) × 카톤 수.'], ['카톤 규격', '포워더가 배차와 적재를 잡을 때 봅니다.'], ['서명', '상업송장에 서명한 사람과 같게.']]}
  };
  const DC_OTHER = [['수출신고필증', '모든 수출', '관세청 유니패스', 'https://unipass.customs.go.kr'], ['선하증권(B/L)·항공화물운송장(AWB)', '화물을 실은 뒤', '선사·포워더'], ['적하보험증권', 'CIF처럼 보험을 우리가 들 때', '보험사'], ['원산지증명서(C/O)', '바이어가 요청하거나 FTA 관세 혜택을 받을 때', '대한상공회의소', 'https://cert.korcham.net'], ['위생증명·자유판매증명', '수입국이 식품에 요구할 때', '식약처', 'https://www.mfds.go.kr/brd/m_1060/view.do?seq=15916']];
  const DC_SRC = [['상업송장 서식', '한국무역협회 · 한글·워드·PDF', 'https://www.kita.net/board/format/formatDetail.do?postIndex=1720212'], ['포장명세서 서식', '한국무역협회 · 한글·워드·PDF', 'https://www.kita.net/board/format/formatDetail.do?postIndex=1720213'], ['수출 서류 안내', '미국 상무부 · 영문', 'https://www.trade.gov/common-export-documents'], ['미국 수입 송장 기재 사항', '미국 연방규정 19 CFR 141.86 · 영문', 'https://www.ecfr.gov/current/title-19/section-141.86']];
  const dcOut = (u, t) => `<a class="link" href="${u}" target="_blank" rel="noopener noreferrer">${t} ↗<span class="sr">, 새 탭에서 열림</span></a>`;
  function dcHtml() {
    const x = exState(), k = x.dc === 'pl' ? 'pl' : 'ci', d = DC[k], br = (s) => esc(s).replace(/\n/g, '<br>'), no = (n) => `<i class="dq-n">${n}</i>`;
    const cell = ([n, l, v]) => `<div data-n="${n}"><dt>${no(n)}${l}</dt><dd>${br(v)}</dd></div>`;
    const paper = `<div class="pnl dq-p" lang="en"><p class="dq-t"><b>${d.en}</b><span lang="ko">가상 예시</span></p><dl class="dq-g">${d.head.map(cell).join('')}</dl><table class="dq-l"><thead><tr>${d.cols.map(([n, l]) => `<th scope="col" data-n="${n}">${no(n)}${l}</th>`).join('')}</tr></thead><tbody><tr>${d.row.map((v, i) => `<td data-n="${d.cols[i][0]}">${br(v)}</td>`).join('')}</tr></tbody><tfoot><tr>${d.total.map((v) => `<td>${v}</td>`).join('')}</tr></tfoot></table><dl class="dq-g dq-e">${d.foot.map(cell).join('')}</dl></div>`;
    const tips = `<ol class="pnl dq-o">${d.tip.map(([t, s], i) => `<li data-n="${i + 1}">${no(i + 1)}<div><b>${t}</b><p>${s}${k === 'pl' && t === '부피' ? ' <a class="link" href="#/export/cargo/calc">적재 계산에서 구하기</a>' : ''}</p></div></li>`).join('')}</ol>`;
    return `<div class="dq-w"><div class="hg-side"><section aria-labelledby="dq-h">${secH('dq-h', d.l, `<div class="seg2" role="group" aria-label="서류 고르기">${['ci', 'pl'].map((v) => `<button type="button" id="ex-dc-${v}" data-act="ex-dc" data-k="${v}" aria-pressed="${v === k}">${DC[v].l}</button>`).join('')}</div>`)}${paper}</section><section aria-labelledby="dq-c">${secH('dq-c', '보내기 전 확인')}<div class="pnl pad"><ul class="dq-k"><li><b>두 서류가 같은 칸</b>송장 번호, 수출자·수하인, 배와 항구, 화인, 품명, 수량</li><li><b>미국으로 보낼 때</b>원산지는 꼭 적고, CIF면 운임과 보험료를 금액으로 나눠 적습니다</li><li><b>신용장 거래</b>품명·금액·날짜를 신용장 글자와 똑같이 맞춥니다</li></ul></div></section><section aria-labelledby="dq-x">${secH('dq-x', '같이 준비하는 서류')}<div class="pnl pad"><table class="dtb dq-d"><caption class="sr">그 밖의 수출 서류</caption><thead><tr><th scope="col">서류</th><th scope="col">필요할 때</th><th scope="col">받는 곳</th></tr></thead><tbody>${DC_OTHER.map(([a, b, c, u]) => `<tr><th scope="row">${a}</th><td>${b}</td><td>${u ? dcOut(u, c) : c}</td></tr>`).join('')}</tbody></table></div></section></div>
      <div class="hg-side"><section aria-labelledby="dq-i">${secH('dq-i', '칸별 작성법')}${tips}</section>
      <section aria-labelledby="dq-s">${secH('dq-s', '공식 서식과 근거')}<div class="pnl"><ul class="dq-u">${DC_SRC.map(([a, b, u]) => `<li>${dcOut(u, a)}<small>${b}</small></li>`).join('')}</ul></div></section></div></div>`;
  }

  /* ---------- 라벨링 규정 (#/export/customs/label/나라) ----------
     설명은 각 나라 공식 문서를 읽고 새로 쓴 글(LA_AT 에 확인). rev 는 그때의 판 날짜이고, 공식 API 가 더 새 판을 알려 주면 '새로 개정됨'이 뜹니다.
     설명을 고치면 rev 와 LA_AT 를 함께 올리세요.
     그림: 재사용을 허용한 공식 자료만 잘라 assets/label/ 에 둠(일본 PDL 1.0 · 대만 정부자료개방 제1판 · 호주/뉴질랜드 CC BY 4.0 · 미국 연방정부 저작물). 나머지 나라는 허용되지 않아 링크만.
     tip: 그림 속 번호와 짝 [제목, 설명], more: 그림에 없는 것, pin: 그림에 번호가 없을 때 찍을 높이(%) */
  const LA_AT = '2026-12-23', LA_DIR = 'assets/label/';
  const LA_14 = '글루텐 곡물, 갑각류, 달걀, 생선, 땅콩, 대두, 우유, 견과류, 셀러리, 겨자, 참깨, 아황산염, 루핀, 연체동물';
  const LA = {
    US: {n: '미국', lang: '영어', law: '21 CFR Part 101', lu: 'https://www.ecfr.gov/current/title-21/chapter-I/subchapter-B/part-101', rev: '2025-04-28', by: 'eCFR',
      img: {f: 'us-mix.webp', w: 760, h: 1202, alt: '미국 영양성분표 예시. 가루 믹스 그대로와 구운 뒤의 값을 두 칸으로 나란히 적었다', cap: '가루 믹스용 영양성분표', src: '미국 FDA · 연방관보 2016-11867', su: 'https://www.federalregister.gov/documents/2016/05/27/2016-11867/food-labeling-revision-of-the-nutrition-and-supplement-facts-labels', lic: '미국 정부 저작물'},
      pin: [13, 21, 28, 34, 66, 77],
      tip: [['1회 제공량', '한 봉지가 몇 회분인지, 1회분은 컵·스푼 같은 단위와 g을 함께.'], ['믹스 그대로 · 조리한 뒤', '부침가루·튀김가루처럼 조리해 먹는 제품은 두 상태를 나란히 적을 수 있습니다. 두 칸은 같은 비중으로.'], ['열량', '표에서 가장 크게.'], ['% DV', '하루 2,000 kcal 기준으로 몇 %인지.'], ['첨가당', '총 당류 아래 줄에 따로.'], ['비타민 D·칼슘·철·칼륨', '네 가지는 양과 % 모두 필수.']],
      more: [['제품 이름', '앞면에. 일반적으로 부르는 이름으로.'], ['내용량', '앞면에. oz·lb로 적고 g을 함께.'], ['원재료', '많이 쓴 순서대로.'], ['알레르기 9종', '우유, 달걀, 생선, 갑각류, 견과류, 땅콩, 밀, 대두, 참깨. 원재료 옆 괄호나 바로 뒤 ‘Contains’ 문구로.'], ['회사 이름·주소', '제조사가 아니면 ‘Distributed by’처럼 관계를 밝힙니다.'], ['원산지', '영어로 ‘Product of Korea’.']],
      doc: [['FDA 영양성분표 서식 모음 (PDF)', 'https://www.fda.gov/media/99203/download', '가루 믹스 서식 포함'], ['알레르기 표시 조항', 'https://www.law.cornell.edu/uscode/text/21/343', '21 U.S.C. 343(w)']]},
    JP: {n: '일본', lang: '일본어', law: '식품표시기준', lu: 'https://laws.e-gov.go.jp/law/427M60000002010', rev: '2026-10-01', by: 'e-Gov 법령',
      img: {f: 'jp.webp', w: 1200, h: 931, alt: '일본어 식품 표시 예시. 야키소바용 조미료의 일괄표시란에 1번부터 10번까지 번호가 붙어 있다', cap: '조미료 일괄표시 예시', src: '일본 소비자청 리플릿', su: 'https://www.caa.go.jp/policies/policy/food_labeling/information/pamphlets/', lic: 'PDL 1.0 · 일부를 잘라 씀'},
      tip: [['명칭', '상품명이 아니라 무슨 식품인지 알 수 있는 일반 이름.'], ['원재료명', '많이 쓴 순서대로.'], ['알레르기 9종', '새우, 게, 밀, 메밀, 달걀, 우유, 땅콩, 호두, 캐슈넛. 캐슈넛은 2026년 4월에 추가됐고 2028년 3월 31일까지는 유예.'], ['첨가물', '원재료와 줄이나 기호로 나눠서.'], ['내용량', 'g이나 ml로.'], ['기한', '오래 두는 제품은 賞味期限, 빨리 상하는 제품은 消費期限.'], ['보관방법', '예: 고온다습을 피해 상온 보관.'], ['원산국명', '수입품은 필수. 韓国.'], ['수입자', '일본 수입회사의 이름과 주소.'], ['영양성분', '열량, 단백질, 지질, 탄수화물, 식염상당량. 나트륨이 아니라 소금으로 환산합니다.']],
      more: [], doc: [['알레르기 표시 안내', 'https://www.caa.go.jp/policies/policy/food_labeling/food_sanitation/allergy/', '소비자청']]},
    TW: {n: '대만', lang: '중국어 번체', law: '식품안전위생관리법', lu: 'https://law.moj.gov.tw/LawClass/LawAll.aspx?pcode=L0040001', rev: '2019-06-12', by: '전국법규자료고', srv: 'tw',
      img: {f: 'tw.webp', w: 1100, h: 956, alt: '대만 포장 비스킷 표시 예시. 품명부터 알레르기 문구까지 1번부터 10번까지 번호가 붙어 있다', cap: '비스킷 표시 예시', src: '대만 식품약물관리서 표시 안내서 32쪽', su: 'https://www.fda.gov.tw/tc/includes/GetFile.ashx?cid=42305&id=f639057139719594572&type=2', lic: '정부자료개방 이용조항 제1판'},
      tip: [['품명', '제품의 실제 내용과 맞는 이름.'], ['성분', '두 가지 이상이면 많이 든 순서대로.'], ['순중량', '무게, 부피 또는 개수.'], ['식품첨가물', '섞어 쓴 첨가물도 이름을 하나씩.'], ['회사 이름·전화·주소', '수입품은 대만 안에서 책임지는 회사.'], ['원산지', '韓國.'], ['유효기한', '연·월·일을 알 수 있게.'], ['영양표시', '1회분과 하루 기준치 %를 함께 적은 예.'], ['유전자변형 원료', '쓴 경우에 표시.'], ['알레르기 11종', '갑각류, 망고, 땅콩, 우유·산양유, 달걀, 견과류, 참깨, 글루텐 곡물, 대두, 생선, 아황산염.']],
      more: [], doc: []},
    AU: {n: '호주·뉴질랜드', f: ['AU', 'NZ'], lang: '영어', law: '식품기준코드 1.2', lu: 'https://www.foodstandards.gov.au/food-standards-code/legislation', rev: '2026-06-09', by: '호주 법령등록부',
      img: {f: 'au.webp', w: 1100, h: 1137, alt: '딸기 요구르트 포장 예시. 영양정보표, 원재료, 알레르기, 날짜에 1번부터 9번까지 번호가 붙어 있다', cap: '딸기 요구르트 포장 예시', src: '© Food Standards Australia New Zealand', su: 'https://www.foodstandards.gov.au/sites/default/files/2023-11/food%20label%20poster%20%281%29.pdf', lic: 'CC BY 4.0 · 일부를 잘라 씀'},
      tip: [['영양정보표', '1회분과 100g당 두 칸. 열량, 단백질, 지방, 포화지방, 탄수화물, 당류, 나트륨.'], ['주요 원료 비율', '이름에 내세운 원료는 %로. 예: strawberries (7%).'], ['식품 이름', '실제 내용과 맞게. 로트 번호와 호주·뉴질랜드 공급회사 이름·주소도 함께.'], ['알레르기', '지금은 원재료 안에서 굵게, 바로 옆에 굵은 ‘Contains’ 요약까지 필요합니다. 그림은 2024년 2월 새 기준 전이라 굵은 글씨가 없습니다. 맞는 모양은 아래 뉴질랜드 예시에 있습니다.', 1], ['날짜', '안전 때문이면 Use By, 품질 기준이면 Best Before(2년 미만 제품).'], ['원재료', '많이 쓴 순서대로.'], ['중량', '사실과 다르거나 오해하게 적으면 안 됩니다.'], ['첨가물', '기능 이름 뒤에 물질 이름이나 번호. 예: thickener (1442).'], ['보관·사용법', '지켜야 안전한 조건이 있으면 필수.']],
      more: [['원산지', '호주는 필수. 뉴질랜드는 품목마다 달라 MPI 안내를 확인합니다.']], doc: [['알레르기 표시 새 기준', 'https://www.foodstandards.gov.au/business/labelling/allergen-labelling', 'FSANZ'], ['영양정보표 계산기', 'https://www.foodstandards.gov.au/business/labelling/nutrition-panel-calculator/about-NPC', 'FSANZ · 무료'], ['원산지 라벨 도구', 'https://business.gov.au/products-and-services/product-labelling/country-of-origin-labelling-for-food/country-of-origin-labelling-tool', '호주 정부 · 무료']]},
    EU: {n: 'EU', lang: '판매국 언어', law: '규정 1169/2011', lu: 'https://eur-lex.europa.eu/eli/reg/2011/1169/oj', rev: '2025-04-01', by: 'EUR-Lex 통합본', srv: 'eu',
      more: [['식품 이름', '내용량과 한눈에 보이는 같은 면에.'], ['원재료', '많이 쓴 순서대로.'], ['알레르기 14종', LA_14 + '. 원재료 안에서 굵은 글씨 등으로 눈에 띄게. 미국·호주 라벨처럼 ‘Contains’ 문구로 다시 적으면 안 됩니다.'], ['주요 원료 비율', '이름이나 그림으로 내세운 원료는 %로.'], ['내용량', 'g이나 ml.'], ['날짜', 'Best before 또는 Use by.'], ['보관·조리법', '없으면 제대로 쓰기 어려운 제품에.'], ['회사 이름·주소', 'EU 안에 있는 회사. 없으면 EU 수입회사.'], ['원산지', '빼면 소비자가 오해할 때.'], ['영양성분', '100g(ml)당 열량, 지방, 포화지방, 탄수화물, 당류, 단백질, 소금.'], ['글자 크기', '소문자 x 높이 1.2mm 이상. 가장 넓은 면이 80cm²보다 작으면 0.9mm.']],
      eg: ['EU 표시 안내의 예시 보기', 'https://food.ec.europa.eu/food-safety/labelling-and-nutrition/food-labelling-information-system-flis_en'], doc: []},
    GB: {n: '영국', lang: '영어', law: '식품정보 표시 안내', lu: 'https://www.gov.uk/guidance/food-labelling-giving-food-information-to-consumers', rev: '2026-11-03', by: 'GOV.UK',
      more: [['식품 이름', '내용량과 한눈에 보이는 같은 면에.'], ['원재료', '‘Ingredients’ 제목 아래 많이 쓴 순서대로.'], ['알레르기 14종', LA_14 + '. 원재료 안에서 굵은 글씨 등으로 눈에 띄게. 미국·호주 라벨처럼 ‘Contains’ 문구로 다시 적으면 안 됩니다.'], ['주요 원료 비율', '이름이나 그림으로 내세운 원료는 %로.'], ['내용량', 'g이나 ml.'], ['날짜', 'Best before 또는 Use by.'], ['영국 주소', '영국 회사나 영국 수입회사의 실제 주소. 이메일·전화번호로 대신할 수 없습니다.'], ['보관법', '필요한 제품에.'], ['원산지', '포장 그림이나 말이 다른 나라를 떠올리게 할 때.'], ['글자 크기', '소문자 x 높이 1.2mm 이상.'], ['북아일랜드', 'NI나 EU 주소가 따로 필요합니다.']],
      eg: ['알레르기 표시 예문 보기', 'https://www.gov.uk/government/publications/food-allergen-labelling-and-information-requirements-technical-guidance/food-allergen-labelling-and-information-requirements-technical-guidance'], doc: []},
    CA: {n: '캐나다', lang: '영어 + 프랑스어', law: 'CFIA 표시 점검표', lu: 'https://inspection.canada.ca/en/food-labels/labelling/industry/requirements-checklist', rev: '',
      more: [['두 언어', '이름, 원재료, 알레르기, 영양표를 영어와 프랑스어로 같은 내용으로.'], ['식품 이름', '앞면에, 글자 높이 1.6mm 이상.'], ['내용량', '앞면에, 미터법으로. 숫자는 굵게.'], ['원재료·알레르기', '많이 쓴 순서대로. 알레르기는 원재료 안이나 끝의 ‘Contains’ 문구로. 달걀, 우유, 겨자, 땅콩, 갑각류·연체동물, 생선, 참깨, 대두, 아황산염, 견과류, 밀, 그리고 글루텐이 든 곡물.'], ['회사 이름·주소', '수입품은 ‘Imported by / importé par’ 뒤에 캐나다 회사.'], ['날짜', '품질유지기간 90일 이하면 ‘Best before / Meilleur avant’.'], ['영양성분표', '조리해 먹는 제품은 두 칸 서식(dual format).'], ['앞면 영양 심볼', '2026년 1월 1일부터. 포화지방·당류·나트륨이 기준 이상이면 필수.']],
      eg: ['영양성분표 서식 모음 보기', 'https://www.canada.ca/en/health-canada/services/technical-documents-labelling-requirements/directory-nutrition-facts-table-formats.html'], doc: [['앞면 영양 심볼 안내', 'https://www.canada.ca/front-package-labelling', '캐나다 보건부'], ['알레르기 원료 목록', 'https://inspection.canada.ca/en/food-labels/labelling/consumers/food-allergies', 'CFIA']]},
    HK: {n: '홍콩', lang: '영어 또는 중국어', law: '식품안전센터 표시 FAQ', lu: 'https://www.cfs.gov.hk/english/faq/faq_03.html', rev: '',
      more: [['언어', '두 언어를 함께 쓰면 이름과 원재료는 둘 다 적습니다.'], ['식품 이름', '오해를 주지 않는 이름.'], ['원재료', '많이 쓴 순서대로. 첨가물은 기능과 이름(또는 번호).'], ['알레르기 8종', '글루텐 곡물, 갑각류, 달걀, 생선, 땅콩·대두, 우유, 견과류, 아황산염(10ppm 이상).'], ['날짜', '‘Best before 此日期前最佳’ 또는 ‘Use by 此日期或之前食用’.'], ['보관·사용법', '특별한 조건이 있을 때.'], ['회사 이름·주소', '제조사나 포장회사의 전체 주소.'], ['내용량', '개수, 무게 또는 부피.'], ['영양표시 1+7', '열량과 단백질, 탄수화물, 지방, 포화지방, 트랜스지방, 나트륨, 당류. 한 해 3만 개 이하면 미리 신청해 면제받을 수 있습니다.']],
      eg: ['표시 예시가 있는 안내서 보기 (PDF)', 'https://www.cfs.gov.hk/english/committee/files/TCF_50/50_Labelling_of_Prepackaged_Food_e.pdf'], doc: [['소량 판매 면제', 'https://www.cfs.gov.hk/english/programme/programme_nifl/programme_nifl_Application_for_Exemption_from_NL_under_SVE.html', '식품안전센터']]},
    SG: {n: '싱가포르', lang: '영어', law: 'SFA 표시 요건', lu: 'https://www.sfa.gov.sg/regulatory-standards-frameworks-guidelines/food-labelling-packaging-guidelines/labelling-requirements-for-food', rev: '',
      more: [['식품 이름', '무슨 식품인지 알 수 있게.'], ['원재료·알레르기', '알레르기를 일으키는 원료를 분명히.'], ['내용량', '포장 안의 실제 양.'], ['수입회사 이름·주소', '싱가포르 수입·유통회사나 대리인.'], ['원산지', '수입품은 필수.'], ['로트 번호', '2026년 1월 30일부터. 공장과 생산 묶음을 알 수 있는 번호.'], ['사용·취급법', '2026년 1월 30일부터. 잘못 쓰면 안전하지 않은 제품에.']],
      eg: ['SFA 표시 안내서의 예시 보기 (PDF)', 'https://www.sfa.gov.sg/api/assets/6d49f810-e43c-4cef-a990-18a6f95dc969/a-guide-to-food-labelling-and-advertisements.pdf'], doc: []},
    CN: {n: '중국', lang: '중국어 간체', law: 'GB 7718-2025', lu: 'https://www.mfds.go.kr/brd/m_1148/view.do?seq=1004', rev: '', next: ['2027-03-16', '아래 설명은 이 새 기준(GB 7718-2025)입니다. 그 전까지는 GB 7718-2011을 따릅니다.'],
      more: [['식품 이름', '제품의 실제 속성을 나타내는 이름.'], ['배합료(원재료)', '식품첨가물 포함.'], ['알레르기 8종', '글루텐 곡물, 갑각류, 생선, 달걀, 땅콩, 대두, 우유, 견과류. 새 기준에서 권장이 아니라 의무.'], ['순함량', '무게나 부피.'], ['날짜', '생산일자와 만료일을 연·월·일 순서로. 6개월 이상 두는 제품은 만료일과 기간만 적을 수 있습니다.'], ['보관 조건', '품질유지기한은 이 조건을 지켰을 때의 기간입니다.'], ['디지털 라벨', 'QR로 일부 정보를 옮겨 적을 수 있습니다.']],
      eg: ['식약처의 한국어 문답 보기', 'https://www.mfds.go.kr/brd/m_1148/view.do?seq=1004'], doc: []}
  };
  // 화면이 직접 묻는 공식 API (모두 키 없음, 다른 사이트에서 부르는 것 허용). EU·대만·식약처는 서버(labelWatch)
  const LA_AUS = ['F2015L00386', 'F2015L00389', 'F2015L00397', 'F2015L00392', 'F2015L00401', 'F2015L00393', 'F2015L00395', 'F2015L00398'];
  const LA_REV = {
    US: 'https://www.ecfr.gov/api/versioner/v1/versions/title-21.json?part=101&issue_date%5Bgte%5D=2023-01-01',
    JP: 'https://laws.e-gov.go.jp/api/2/law_revisions/427M60000002010',
    GB: ['guidance/food-labelling-giving-food-information-to-consumers', 'government/publications/food-allergen-labelling-and-information-requirements-technical-guidance'].map((p) => 'https://www.gov.uk/api/content/' + p),
    AU: `https://api.prod.legislation.gov.au/v1/versions?%24filter=isLatest%20eq%20true%20and%20(${LA_AUS.map((id) => `titleId%20eq%20'${id}'`).join('%20or%20')})&%24select=titleId,name,start,registerId`
  };
  const LA_CASE = {
    US: ['https://api.fda.gov/food/enforcement.json?search=product_description:korea+AND+reason_for_recall:(undeclared+label)&sort=report_date:desc&limit=20', (j) => P.labelFda(j)],
    GB: ['https://data.food.gov.uk/food-alerts/id?_limit=25&_sort=-created', (j) => P.labelFsa(j)]
  };
  const LA_FR = 'https://www.federalregister.gov/api/v1/documents.json?per_page=20&order=newest&conditions%5Bterm%5D=%22food+labeling%22&conditions%5Bagencies%5D%5B%5D=food-and-drug-administration&fields%5B%5D=title&fields%5B%5D=type&fields%5B%5D=publication_date&fields%5B%5D=html_url';
  const LA_HOUR = 6 * 36e5, LA_MF = {US: ['미국'], JP: ['일본'], TW: ['대만'], AU: ['호주', '뉴질랜드'], GB: ['영국'], CA: ['캐나다'], HK: ['홍콩'], SG: ['싱가포르'], CN: ['중국'], EU: ['유럽연합', 'EU', '독일', '프랑스', '아일랜드', '벨기에', '스페인', '오스트리아', '이탈리아', '네덜란드']};
  const laOf = (c) => (LA[c] ? c : c === 'NZ' ? 'AU' : LB_EU.includes(c) ? 'EU' : '');
  // 이 브라우저에 남기는 것: 기관이 알려 준 판 날짜와 받은 때, 확인을 누른 판, 소식·사례 저장본. 끊겨도 마지막 값을 보여 줍니다
  function laState() {
    const x = exState(); if (x.la) return x.la;
    let d = null; try { d = JSON.parse(store.get('lkp-lb')); } catch (e) { d = null; }
    const o = (v) => (v && typeof v === 'object' && !Array.isArray(v) ? v : {}); d = o(d);
    return (x.la = {c: LA[d.c] ? d.c : 'US', rev: o(d.rev), seen: o(d.seen), cs: o(d.cs), news: Array.isArray(d.news) ? d.news : [], newsAt: d.newsAt || 0, fr: Array.isArray(d.fr) ? d.fr : [], frAt: d.frAt || 0, srvAt: d.srvAt || 0, err: {}, busy: {}, tried: {}, ph: {q: '', res: null, err: ''}});
  }
  const laKeep = () => { const s = laState(); store.set('lkp-lb', JSON.stringify({c: s.c, rev: s.rev, seen: s.seen, cs: s.cs, news: s.news, newsAt: s.newsAt, fr: s.fr, frAt: s.frAt, srvAt: s.srvAt})); };
  async function laJson(u) {
    const ac = new AbortController(), t = setTimeout(() => ac.abort(), 15000);
    try { const r = await fetch(u, {signal: ac.signal, credentials: 'omit', referrerPolicy: 'no-referrer'}); if (!r.ok) throw new Error('HTTP ' + r.status); return await r.json(); } finally { clearTimeout(t); }
  }
  // 물어볼 때가 됐는지. 받은 값은 LA_HOUR 동안 쓰고, 실패한 곳은 10분 동안 저절로 다시 묻지 않습니다(다시 그릴 때마다 묻는 것을 막음). '다시 확인'은 바로
  const laDue = (k, at, force) => { const t = laState().tried, now = Date.now(); if (!force && ((at > now - LA_HOUR && at <= now) || now - (t[k] || 0) < 6e5)) return false; t[k] = now; return true; };
  // 규정 판 날짜: 6시간마다 한 번. 받은 것부터 저장하고 다 끝나면 다시 그립니다
  async function laLoad(force) {
    const s = laState(), today = P.todayKST(); if (s.busy.rev) return;
    const jobs = Object.keys(LA_REV).filter((c) => laDue('rev' + c, (s.rev[c] || {}).at, force)).map(async (c) => {
      try { const u = LA_REV[c], r = P.labelRev(c, Array.isArray(u) ? await Promise.all(u.map(laJson)) : await laJson(u), today); if (!r) throw new Error('응답 모양이 바뀜'); s.rev[c] = Object.assign({at: Date.now()}, r); delete s.err[c]; } catch (e) { s.err[c] = 1; }
    });
    if (exMeta().label && laDue('srv', s.srvAt, force)) jobs.push((async () => {
      let r; try { r = await apiGet({action: 'labelWatch'}); } catch (e) { s.err.EU = s.err.TW = s.err.MF = 1; return; }
      [['EU', r.eu], ['TW', r.tw]].forEach(([c, v]) => { if (v && /^\d{4}-\d{2}-\d{2}$/.test(v.d)) { s.rev[c] = {d: v.d, next: '', note: '', at: Date.now()}; delete s.err[c]; } else s.err[c] = 1; });
      if (Array.isArray(r.news) && r.news.length) { s.news = r.news.slice(0, 40); s.newsAt = Date.now(); delete s.err.MF; } else s.err.MF = 1;
      if (!(r.miss || []).length) s.srvAt = Date.now();
    })());
    if (!jobs.length) return;
    s.busy.rev = true; if (force) exDraw();
    await Promise.all(jobs); s.busy.rev = false; laKeep();
    if (S.page === 'export' && exState().sub === 'customs') exDraw();
  }
  // 고른 나라의 실제 적발 사례와 미국 관보 소식
  async function laCase(force) {
    const s = laState(), c = s.c, k = 'cs' + c; if (!LA_CASE[c] || s.busy[k] || !laDue(k, (s.cs[c] || {}).at, force)) return;
    s.busy[k] = true; if (force) exDraw();
    const jobs = [laJson(LA_CASE[c][0]).then((j) => { s.cs[c] = {at: Date.now(), l: LA_CASE[c][1](j).slice(0, 12).map((r) => Object.assign(r, {t: r.t.length > 160 ? r.t.slice(0, 159) + '…' : r.t, why: r.why.slice(0, 240)}))}; delete s.err[k]; }, () => { s.err[k] = 1; })];
    if (c === 'US' && laDue('fr', s.frAt, force)) jobs.push(laJson(LA_FR).then((j) => { s.fr = (j.results || []).filter((r) => /label|allergen|nutrition fact|nutrient content/i.test(r.title) && /^https:\/\/www\.federalregister\.gov\//.test(r.html_url || '')).slice(0, 6).map((r) => ({d: r.publication_date, t: String(r.title).slice(0, 180), y: r.type, u: r.html_url})); s.frAt = Date.now(); }, () => {}));
    await Promise.all(jobs); s.busy[k] = false; laKeep();
    if (S.page === 'export' && exState().label) exDraw();
  }
  const laStat = (c) => { const s = laState(), a = LA[c], r = s.rev[c]; return a.rev ? P.labelState(a.rev, r && r.d, s.seen[c]) : 'link'; };
  const laNew = () => Object.keys(LA).filter((c) => laStat(c) === 'new');
  const laNews = (c) => laState().news.filter((r) => LA_MF[c].includes(r.n));
  const laWhen = (at) => { const d = new Date(at + 9 * 36e5).toISOString(); return `${Number(d.slice(5, 7))}/${Number(d.slice(8, 10))} ${d.slice(11, 16)}`; };
  const laFlag = (c) => (LA[c].f || [c]).map(ccFlag).join('');

  /* 실제 제품 사진: Open Food Facts 공식 검색 API. 누를 때만 한 번 묻습니다(사진은 이용자가 올린 것, CC BY-SA) */
  const LA_PH = [['부침가루', 'korean pancake mix'], ['튀김가루', 'korean frying mix'], ['치킨튀김가루', 'korean fried chicken mix'], ['김치전', 'kimchi pancake mix']];
  const LA_OFF = 'https://world.openfoodfacts.org/', LA_TAG = {US: ['united-states'], JP: ['japan'], TW: ['taiwan'], AU: ['australia', 'new-zealand'], GB: ['united-kingdom'], CA: ['canada'], HK: ['hong-kong'], SG: ['singapore'], CN: ['china'], EU: ['france', 'germany', 'spain', 'italy', 'netherlands', 'belgium', 'austria', 'sweden', 'finland', 'denmark', 'poland', 'ireland']};
  async function laPhoto(q) {
    const s = laState(), p = s.ph; if (s.busy.ph) return; if (p.q === q && p.res) return;
    Object.assign(p, {q, res: null, err: ''}); s.busy.ph = true; exDraw();
    try {
      const j = await laJson(`https://search.openfoodfacts.org/search?q=${encodeURIComponent(q)}&page_size=24&fields=code,product_name,brands,countries_tags,image_front_url,image_nutrition_url,image_ingredients_url`), ok = (u) => (/^https:\/\/images\.openfoodfacts\.org\//.test(u || '') ? u : '');
      p.res = (j.hits || []).map((h) => ({id: String(h.code || '').replace(/\D/g, ''), n: String(h.product_name || ''), b: [].concat(h.brands || []).map((v) => String(v).replace(/^\w\w:/, '')).join(', '), t: [].concat(h.countries_tags || []).map((v) => String(v).replace(/^\w\w:/, '')), f: ok(h.image_front_url), i: ok(h.image_ingredients_url), u: ok(h.image_nutrition_url)})).filter((h) => h.id && h.f && (h.i || h.u));
    } catch (e) { p.err = '사진을 불러오지 못했습니다. 잠시 뒤 다시 눌러 주세요.'; }
    s.busy.ph = false; if (S.page === 'export' && exState().label) exDraw();
  }

  function laStatHtml(c) {
    const s = laState(), a = LA[c], r = s.rev[c], st = laStat(c), bad = s.err[c], news = laNews(c);
    const next = r && r.next ? [r.next, ''] : a.next && a.next[0] > P.todayKST() ? a.next : null;
    const pill = s.busy.rev ? '<span class="pill" role="status"><span class="spin"></span>확인 중</span>' : st === 'link' ? '<span class="pill">자동 확인 없음</span>' : st === 'none' ? `<span class="pill${bad ? ' warn' : ''}">${bad ? '연결 안 됨' : '아직 확인 전'}</span>` : st === 'new' ? '<span class="pill warn">새로 개정됨</span>' : st === 'seen' ? '<span class="pill new">개정 확인함</span>' : '<span class="pill ok">바뀐 것 없음</span>';
    const kv = [['규정', dcOut(a.lu, esc(a.law))], ['표시 언어', a.lang], st === 'link' ? ['최근 소식', news[0] ? `<span class="mono">${news[0].d}</span>` : '—'] : ['지금 판', r ? `<span class="mono">${r.d}</span>${r.note ? `<small>${esc(r.note)}</small>` : ''}` : '—'], ['설명 확인일', `<span class="mono">${LA_AT}</span>`]];
    const bar = st === 'new' ? `<div class="la-al" role="status">${icon('alert')}<p><b>${r.d}에 새 판이 나왔습니다${r.note ? ` (${esc(r.note)})` : ''}</b><span>아래 설명은 ${a.rev} 판 기준입니다. 라벨을 확정하기 전에 공식 문서를 확인하세요.</span></p><a class="btn btn-sm btn-primary" href="${a.lu}" target="_blank" rel="noopener noreferrer">공식 문서 ↗<span class="sr">, 새 탭에서 열림</span></a><button type="button" class="btn btn-sm" data-act="ex-la-ok" id="ex-la-ok">확인했음</button></div>` : '';
    const soon = next ? `<div class="la-al la-nx">${icon('cal')}<p><b>${next[0]} 시행 예정</b><span>${esc(next[1] || '이미 공포된 개정이 이날부터 적용됩니다.')}</span></p></div>` : '';
    const at = r && r.at ? `${laWhen(r.at)} ${esc(a.by)} 확인` : st === 'link' ? '공개 API가 없어 식약처 소식으로 확인' : '';
    return `<section aria-labelledby="la-h">${secT('la-h', `<span class="la-hf">${laFlag(c)}</span>${esc(a.n)} 라벨링 규정`, 'label', `<span class="la-at">${at ? `<small>${at}</small>` : ''}<button type="button" class="btn btn-sm" data-act="ex-la-re" id="ex-la-re"${s.busy.rev ? ' disabled' : ''}>${icon('cycle')}다시 확인</button></span>`)}
      <div class="pnl la-s"><dl>${kv.map(([k, v]) => `<div><dt>${k}</dt><dd>${v}</dd></div>`).join('')}<div class="la-st"><dt>변동</dt><dd>${pill}${bad && r && !s.busy.rev ? '<small>지금은 연결되지 않아 마지막에 받은 값</small>' : ''}</dd></div></dl>${bar}${soon}${c === 'AU' ? `<div class="la-al la-nx">${icon('scale')}<p><b>호주 식품 규제에서 이어 하기</b><span>원재료 점검, 영양정보표, 강조 문구, 건강별점, 원산지 라벨, 수입검사 사례를 모았습니다.</span></p><a class="btn btn-sm btn-primary" href="#/export/au">제품 점검하기</a></div>` : ''}</div></section>`;
  }
  // aT 통관 문제 사례에서 그 나라의 '라벨 표기'만
  function laAt(c) {
    const d = exState().cases; if (!d) return null;
    d._la = d._la || {}; if (d._la[c]) return d._la[c];
    const cc = c === 'EU' ? ['EU'].concat(LB_EU) : LA[c].f || [c], on = d.ctry.map((v) => cc.includes(v)), why = new Map(); let n = 0;
    d.rows.forEach(([, j, k, v]) => { if (on[j] && d.why[k][0] === 0) { n += v; why.set(k, (why.get(k) || 0) + v); } });
    return (d._la[c] = {n, why: exWhyTop(why), kr: d.kr.filter((r) => on[r[1]] && d.why[r[2]][0] === 0)});
  }
  function laCaseHtml(c) {
    const s = laState(), x = exState(), k = 'cs' + c, cs = s.cs[c], a = laAt(c), d = x.cases, src = [];
    let live = '';
    if (LA_CASE[c]) {
      src.push(c === 'US' ? dcOut('https://open.fda.gov/apis/food/enforcement/', 'openFDA 리콜') : dcOut('https://data.food.gov.uk/food-alerts', '영국 FSA 경보'));
      live = cs && cs.l.length ? `<ul class="la-c">${cs.l.slice(0, x.laAll ? 12 : 4).map((r) => `<li><span class="la-d mono">${r.d}</span><div><b>${r.al.length ? `${r.al.map(esc).join('·')} 표시 빠짐` : '라벨 표시 잘못'}</b>${r.lv ? `<span class="pill${r.lv === 'I' ? ' bad' : r.lv === 'II' ? ' warn' : ''}" title="FDA 위험 등급. I이 가장 위험">${r.lv}등급</span>` : ''}<p lang="en" title="${esc(r.t)}">${esc(r.t)}</p><small>${esc(r.co)}${r.n > 1 ? ` · 제품 ${r.n}개` : ''}${r.u ? ` · ${dcOut(r.u, '경보 원문')}` : ''}</small></div></li>`).join('')}</ul>${cs.l.length > 4 ? `<div class="ht-f xf"><span>${c === 'US' ? '한국 관련 식품' : '최근 알레르기 경보'} ${fmt(cs.l.length)}건</span><button type="button" class="lk" data-act="ex-la-all" id="ex-la-all">${x.laAll ? '4건만 보기' : '모두 보기'}${icon(x.laAll ? 'up' : 'down')}</button></div>` : ''}`
        : s.err[k] ? `<p class="nil xqn" role="status"><span>${c === 'US' ? 'FDA' : 'FSA'} 사례를 받지 못했습니다.</span><button type="button" class="link" data-act="ex-la-cs">다시 시도</button></p>` : cs ? '<p class="nil">최근 라벨 사례가 없습니다.</p>' : exQWait(3);
    }
    let at = '';
    if (a && a.n) {
      src.push(`aT 통관문제 사례 ${esc(d.period)}`);
      const top = a.why.slice(0, 4), kr = a.kr.reduce((t, r) => t + r[5], 0);
      at = `<div class="la-w"><p><b>통관에서 라벨로 걸린 사례 ${fmt(a.n)}건</b><small>모든 나라 제품${kr ? `, 한국산 ${fmt(kr)}건` : ''}</small></p><ol class="xwy">${top.map(([w, n]) => `<li><span class="xwy-t"><b>${esc(exWhyName(d, w))}</b></span><span class="xwy-n"><b>${fmt(n)}</b>건</span><span class="xb" aria-hidden="true"><i style="width:${Math.max(1.5, (100 * n) / top[0][1]).toFixed(1)}%"></i></span></li>`).join('')}</ol>
        ${a.kr.length ? `<ul class="la-k">${a.kr.slice(0, 3).map((r) => `<li><b>${esc(r[3] || exWhyName(d, r[2]))}</b><small>한국산 ${esc(exItName(d.items[r[0]][0]))} · ${esc(r[4])}${r[5] > 1 ? ` · ${fmt(r[5])}건` : ''}</small></li>`).join('')}</ul>` : ''}</div>`;
    }
    if (!live && !at) return exMeta().market && !d && !x.caseErr ? `<section aria-labelledby="la-cs">${secH('la-cs', '실제 적발 사례')}<div class="pnl">${exQWait(3)}</div></section>` : '';
    return `<section aria-labelledby="la-cs">${secH('la-cs', '실제 적발 사례')}<div class="pnl">${live}${at}<p class="la-src">출처 ${src.join(' · ')}</p></div></section>`;
  }
  function laNewsHtml(c) {
    const s = laState(), l = laNews(c).map((r) => ({d: r.d, t: r.t, u: `${MFDS}m_1148/view.do?seq=${r.s}`, y: '식약처' + (LA_MF[c].length > 1 ? ' · ' + r.n : '')})).concat(c === 'US' ? s.fr : []).sort((a, b) => (a.d < b.d ? 1 : a.d > b.d ? -1 : 0)).slice(0, 5), more = exLabelLinks(c).slice(-1)[0];
    const wait = exMeta().label && !s.newsAt && !s.err.MF;
    return `<section aria-labelledby="la-nw">${secH('la-nw', '규정 소식', dcOut(more[1], '식약처 전체'))}<div class="pnl">${l.length ? `<ul class="dq-u la-n">${l.map((r) => `<li><a class="link" href="${esc(r.u)}" target="_blank" rel="noopener noreferrer"${/[가-힣]/.test(r.t) ? '' : ' lang="en"'}>${esc(r.t)} ↗<span class="sr">, 새 탭에서 열림</span></a><small><span class="mono">${r.d}</span> · ${esc(r.y === 'Rule' ? '연방관보 확정 규칙' : r.y === 'Proposed Rule' ? '연방관보 규칙안' : r.y === 'Notice' ? '연방관보 공지' : r.y)}</small></li>`).join('')}</ul>` : wait ? exQWait(3) : `<p class="nil">${s.err.MF && !s.newsAt ? '식약처 소식을 받지 못했습니다. ‘식약처 전체’에서 볼 수 있습니다.' : !exMeta().label ? '서버를 새로 배포하면 식약처 소식이 이어집니다.' : '최근 30건 가운데 이 나라 소식이 없습니다.'}</p>`}</div></section>`;
  }
  function laPhotoHtml(c) {
    const s = laState(), p = s.ph, here = (h) => h.t.some((t) => LA_TAG[c].includes(t)), l = p.res ? p.res.slice().sort((a, b) => here(b) - here(a)).slice(0, 8) : [];
    const pick = `<div class="seg2" role="group" aria-label="제품 고르기">${LA_PH.map(([k, q], i) => `<button type="button" id="ex-la-ph${i}" data-act="ex-la-ph" data-q="${q}" aria-pressed="${p.q === q}"${s.busy.ph ? ' disabled' : ''}>${k}</button>`).join('')}</div>`;
    const card = (h) => `<li class="pnl"><div class="la-pi">${[[h.f, '앞면'], [h.u, '영양성분'], [h.i, '원재료']].filter(([u]) => u).slice(0, 3).map(([u, t]) => `<a href="${esc(u.replace(/\.400\.jpg$/, '.full.jpg'))}" target="_blank" rel="noopener noreferrer"><img src="${esc(u)}" alt="${esc(h.n || h.b)} ${t} 사진" loading="lazy" referrerpolicy="no-referrer"><small>${t}</small></a>`).join('')}</div><p><b lang="en">${esc(h.n || '이름 없음')}</b><small>${esc(h.b)}${here(h) ? ` · <span class="la-hr">${esc(LA[c].n)} 판매 기록</span>` : ''}</small></p><a class="link" href="${LA_OFF}product/${h.id}" target="_blank" rel="noopener noreferrer">제품 정보 ↗<span class="sr">, 새 탭에서 열림</span></a></li>`;
    return `<section aria-labelledby="la-ph" class="la-ps">${secH('la-ph', '시중 제품 라벨 사진', pick)}${s.busy.ph ? `<div class="pnl">${exQWait(3)}</div>` : p.err ? `<div class="pnl"><p class="nil" role="alert">${p.err}</p></div>` : p.res ? (l.length ? `<ul class="la-g">${l.map(card).join('')}</ul>` : '<div class="pnl"><p class="nil">라벨 사진이 있는 제품을 찾지 못했습니다.</p></div>') : '<div class="pnl"><p class="nil">제품을 고르면 실제로 팔린 제품의 앞면·영양성분·원재료 사진이 나옵니다.</p></div>'}
      ${p.res ? `<p class="la-src">사진 ${dcOut(LA_OFF, 'Open Food Facts')} 이용자 · CC BY-SA. 규정에 맞는지 검증된 예시는 아닙니다.</p>` : ''}</section>`;
  }
  const laNav = (c) => { const B = exBuyers(); return `<nav class="xp la-p" aria-label="나라 고르기"><div class="ask-chips"><a class="ask-chip${c ? '' : ' on'}" href="#/export/customs/label/all"${c ? '' : ' aria-current="true"'}>${icon('grid')}한눈에 비교</a><a class="ask-chip${c === 'tools' ? ' on' : ''}" id="la-tools" href="#/export/customs/label/tools"${c === 'tools' ? ' aria-current="true"' : ''}>${icon('file')}정부 도구·가이드</a>${Object.keys(LA).map((k) => { const nw = laStat(k) === 'new', n = (LA[k].f || (k === 'EU' ? LB_EU : [k])).reduce((t, v) => t + (B.get(v) ? B.get(v).cos.size : 0), 0); return `<a class="ask-chip${k === c ? ' on' : ''}" id="la-${k}" href="#/export/customs/label/${k}"${k === c ? ' aria-current="true"' : ''}${n ? ` title="우리 바이어 ${fmt(n)}곳"` : ''}>${laFlag(k)}${LA[k].n}${nw ? '<i class="la-dot" aria-hidden="true"></i><span class="sr">, 새로 개정됨</span>' : ''}</a>`; }).join('')}</div></nav>`; };
  /* 한눈에 비교 (#/export/customs/label/all): 꼭 적어야 하는 알레르기 원료를 나라마다. 1 = 필수, 글자 = 일부만.
     근거: 나라 화면(LA)의 공식 문서. AU 는 FSANZ 표시 새 기준의 표 1, SG 는 SFA 표시 안내서의 표 2, CA 는 CFIA food-allergies 의 priority allergens(2026-12-22 확인) */
  const LA_ALC = ['밀', '대두', '우유', '달걀', '생선', '갑각류', '연체동물', '땅콩', '견과류', '참깨', '아황산염', '메밀', '겨자', '셀러리', '루핀', '망고'];
  const LA_ALG = {
    US: {밀: 1, 대두: 1, 우유: 1, 달걀: 1, 생선: 1, 갑각류: 1, 땅콩: 1, 견과류: 1, 참깨: 1},
    JP: {밀: 1, 우유: 1, 달걀: 1, 갑각류: '새우·게', 땅콩: 1, 견과류: '호두·캐슈넛', 메밀: 1},
    TW: {밀: 1, 대두: 1, 우유: 1, 달걀: 1, 생선: 1, 갑각류: 1, 땅콩: 1, 견과류: 1, 참깨: 1, 아황산염: 1, 망고: 1},
    AU: {밀: 1, 대두: 1, 우유: 1, 달걀: 1, 생선: 1, 갑각류: 1, 연체동물: 1, 땅콩: 1, 견과류: 1, 참깨: 1, 아황산염: 1, 루핀: 1},
    EU: {밀: 1, 대두: 1, 우유: 1, 달걀: 1, 생선: 1, 갑각류: 1, 연체동물: 1, 땅콩: 1, 견과류: 1, 참깨: 1, 아황산염: 1, 겨자: 1, 셀러리: 1, 루핀: 1},
    CA: {밀: 1, 대두: 1, 우유: 1, 달걀: 1, 생선: 1, 갑각류: 1, 연체동물: 1, 땅콩: 1, 견과류: 1, 참깨: 1, 아황산염: 1, 겨자: 1},
    HK: {밀: 1, 대두: 1, 우유: 1, 달걀: 1, 생선: 1, 갑각류: 1, 땅콩: 1, 견과류: 1, 아황산염: 1},
    SG: {밀: 1, 대두: 1, 우유: 1, 달걀: 1, 생선: 1, 갑각류: 1, 연체동물: 1, 땅콩: 1, 견과류: 1, 아황산염: 1},
    CN: {밀: 1, 대두: 1, 우유: 1, 달걀: 1, 생선: 1, 갑각류: 1, 땅콩: 1, 견과류: 1}
  };
  LA_ALG.GB = LA_ALG.EU;
  function laCmpHtml() {
    const s = laState(), B = exBuyers(), ks = Object.keys(LA), d = exState().cases, cs = ks.map((c) => { const a = laAt(c); return a && d.ctry.some((v) => (c === 'EU' ? ['EU'].concat(LB_EU) : LA[c].f || [c]).includes(v)) ? a : null; }), max = Math.max(1, ...cs.map((a) => (a ? a.n : 0)));
    const buy = (k) => (LA[k].f || (k === 'EU' ? LB_EU : [k])).reduce((t, v) => t + (B.get(v) ? B.get(v).cos.size : 0), 0), th = (k) => `<th scope="row"><a class="la-ca" href="#/export/customs/label/${k}"><span class="la-hf">${laFlag(k)}</span>${LA[k].n}</a></th>`;
    const st = (k) => { const v = laStat(k), nx = LA[k].next && LA[k].next[0] > P.todayKST() ? LA[k].next[0] : (s.rev[k] || {}).next; return nx ? `<span class="pill new">${esc(nx)} 시행</span>` : v === 'new' ? '<span class="pill warn">새로 개정됨</span>' : v === 'ok' || v === 'seen' ? `<span class="pill ok">바뀐 것 없음</span>` : v === 'link' ? '<span class="sub">자동 확인 없음</span>' : s.busy.rev ? '<span class="sub">확인 중</span>' : `<span class="sub">${s.err[k] ? '연결 안 됨' : '확인 전'}</span>`; };
    const one = ks.map((k, i) => { const a = cs[i], n = buy(k); return `<tr>${th(k)}<td>${LA[k].lang}</td><td>${st(k)}</td>${a ? `<td class="la-cb"><span class="fn-bar" aria-hidden="true"><i style="width:${a.n ? Math.max(1.5, (100 * a.n) / max).toFixed(1) : 0}%"></i></span><b>${fmt(a.n)}</b><small>건</small></td>` : `<td class="la-cb"><span class="sub">${exMeta().market && !d && !exState().caseErr ? '받는 중' : d ? '자료에 없는 나라' : '—'}</span></td>`}<td class="num">${n ? `<b>${fmt(n)}</b>곳` : '<span class="np-0">—</span>'}</td></tr>`; }).join('');
    const dot = (v, c, k) => `<td class="la-cd">${v ? (v === 1 ? `<i class="on"></i><span class="sr">필수</span>` : `<small>${v}</small>`) : '<i></i><span class="sr">필수 아님</span>'}</td>`;
    const al = ks.map((k) => `<tr>${th(k)}${LA_ALC.map((c) => dot(LA_ALG[k][c], c, k)).join('')}</tr>`).join('');
    return `${laNav('')}<section aria-labelledby="la-c1">${secH('la-c1', '나라별 한눈에', `<span class="la-at"><button type="button" class="btn btn-sm" data-act="ex-la-re" id="ex-la-re"${s.busy.rev ? ' disabled' : ''}>${icon('cycle')}규정 다시 확인</button></span>`)}<div class="pnl"><div class="hp-s"><table class="dtb la-ct"><caption class="sr">나라별 표시 언어, 규정 변동, 라벨 문제 통관 사례, 우리 바이어 수</caption><thead><tr><th scope="col">나라</th><th scope="col">표시 언어</th><th scope="col">규정 변동</th><th scope="col">라벨로 걸린 통관 사례</th><th scope="col" class="num">우리 바이어</th></tr></thead><tbody>${one}</tbody></table></div>${d ? `<p class="la-src">통관 사례: aT ${esc(d.period)}, 모든 나라 제품</p>` : ''}</div></section>
      <section aria-labelledby="la-c2">${secH('la-c2', '꼭 적어야 하는 알레르기 원료', '<span class="la-lg"><i class="on"></i>필수 <i></i>필수 아님</span>')}<div class="pnl"><div class="hp-s"><table class="dtb la-ax"><caption class="sr">나라별 필수 알레르기 원료</caption><thead><tr><th scope="col">나라</th>${LA_ALC.map((c) => `<th scope="col">${c}</th>`).join('')}</tr></thead><tbody>${al}</tbody></table></div><p class="la-src">밀은 글루텐이 든 곡물을 함께 적는 나라가 많습니다. 중국은 2027-03-16부터 필수입니다. 아황산염은 정한 양을 넘을 때 적습니다.</p></div></section>`;
  }
  /* ---------- 정부 도구와 가이드 (#/export/customs/label/tools[/HK]) ----------
     LA_GL: 정부가 낸 가이드와 서식 파일. 그림은 다시 써도 되는 곳만 assets/label/gov/ 에 잘라 둠(뉴질랜드 CC BY 4.0, 영국 OGL).
       일본 소비자청 가이드는 뒤표지에 무단 전재 금지라고 적혀 있어 링크만 */
  const LA_GL = [
    {c: 'JP', n: '일본', t: '알기 쉬운 식품표시 가이드(사업자용)', d: '표시 예시와 그림이 많은 소비자청 안내서', m: '일본어 · 2026년 10월판', u: 'https://www.caa.go.jp/policies/policy/food_labeling/information/pamphlets/assets/food_labeling_cms201_261120_01.pdf'},
    {c: 'HK', n: '홍콩', t: '식품 라벨과 영양표시 설명회 자료', d: '식품안전센터가 업계에 설명한 발표 자료', m: '영어·중국어 · 2025년', u: 'https://www.cfs.gov.hk/english/whatsnew/whatsnew_act/files/Food_Safety_Seminar_for_Trade_2025/10-food-labelling-nutrition-labelling-prepackaged-food-hong-kong.pdf'},
    {c: 'TW', n: '대만', t: '식품표시 법규집(영문판)', d: '표시 규정을 영어로 모은 책. 중국어판도 같은 곳에', m: '영어 · 2025년판', u: 'https://foodlabel.fda.gov.tw/FdaFrontEndApp/OtherData/Edit?SystemId=6f6ff402-ac13-44fb-a88b-ce6bdda86c8a&ClType=4'},
    {c: 'MX', n: '멕시코', t: 'NOM-051 표시 매뉴얼', d: '제품 그림으로 표시 항목과 경고 표시를 설명', m: '스페인어', u: 'https://www.gob.mx/cms/uploads/attachment/file/654130/MANUAL_DE_LA_MODIFICACION_NOM-051_.pdf'},
    {c: 'UY', n: '우루과이', t: '앞면 경고 표시 적용 매뉴얼', d: '검은 팔각형 표시를 붙이는 기준', m: '스페인어 · 2022년 4월', u: 'https://www.gub.uy/ministerio-salud-publica/sites/ministerio-salud-publica/files/documentos/publicaciones/MSP_MANUAL_APLICACION_ROTULADO_FRONTAL_ALIMENTOS.pdf'},
    {c: 'CA', n: '캐나다', t: '영양성분표와 원재료 서식', d: '실제 크기 디자인 원본. 신청하면 보내 줌', m: '인디자인', f: 1, u: 'https://www.canada.ca/en/health-canada/services/technical-documents-labelling-requirements/design-templates-nutrition-facts-list-ingredients.html'},
    {c: 'BR', n: '브라질', t: '영양성분표와 앞면 표시 서식', d: '표 모양과 돋보기 표시의 디자인 원본', m: 'PDF·인디자인·EPS', f: 1, u: 'https://www.gov.br/anvisa/pt-br/assuntos/alimentos/rotulagem/rotulagem-nutricional'}
  ];
  const LA_NZ = {u: 'https://www.mpi.govt.nz/dmsdocument/2965/direct', pin: [5.1, 18.5, 62.4, 72.3, 80.8, 92.5], tip: [['영양 강조 문구', '‘98% fat free’처럼 강조하려면 근거가 있어야 하고, 그 영양소를 영양정보표에도 적습니다.'], ['영양정보표', '1회분과 100g당 두 칸. 겉면이 100cm²보다 작은 포장은 생략할 수 있습니다.'], ['원재료', '많이 쓴 순서대로. 알레르기 원료는 정해진 이름을 굵게 적고, 이름에 내세운 원료는 비율(94%)을 붙입니다.'], ['Contains 문구', '원재료 바로 옆에 따로. 문구 전체를 원재료의 알레르기 이름과 같은 글꼴과 크기로 굵게 씁니다.'], ['보관 방법', '지켜야 안전한 조건이 있으면 적습니다.'], ['회사 이름과 주소', '뉴질랜드나 호주에 있는 회사의 실제 주소. 사서함, 이메일, 웹사이트만으로는 안 됩니다.']]};
  const LA_UK = {u: 'https://assets.publishing.service.gov.uk/media/5a80cd03ed915d74e33fc7c5/FoP_Nutrition_labelling_UK_guidance.pdf', row: [['지방', '3.0g까지', '17.5g까지', '17.5g 초과', '21g 초과'], ['포화지방', '1.5g까지', '5.0g까지', '5.0g 초과', '6.0g 초과'], ['당류', '5.0g까지', '22.5g까지', '22.5g 초과', '27g 초과'], ['소금', '0.3g까지', '1.5g까지', '1.5g 초과', '1.8g 초과']]};
  const laNzHtml = () => { const no = (n) => `<i class="dq-n">${n}</i>`; return `<section aria-labelledby="la-nz">${secH('la-nz', '새 알레르기 기준에 맞춘 예시 (뉴질랜드)', dcOut(LA_NZ.u, '가이드 원문'))}<div class="pnl gv-n"><figure class="la-us"><span class="la-im"><img src="${LA_DIR}gov/nz-panel.webp" width="640" height="1406" loading="lazy" alt="쌀 시리얼 옆면 예시. 영양정보표, 원재료, 굵은 Contains: soy 문구, 보관 방법, 회사 주소가 있다">${LA_NZ.pin.map((y, i) => `<span class="la-pin" style="top:${y}%" data-n="${i + 1}">${no(i + 1)}</span>`).join('')}</span></figure><ol class="dq-o">${LA_NZ.tip.map(([a, b], i) => `<li data-n="${i + 1}">${no(i + 1)}<div><b>${a}</b><p>${b}</p></div></li>`).join('')}</ol><p class="la-src">그림 ${dcOut('https://www.mpi.govt.nz/about-this-site/mpi-copyright', 'Ministry for Primary Industries')} CC BY 4.0. 일부를 자르고 화살표를 뺐습니다.</p></div></section>`; };
  const laUkHtml = () => `<section aria-labelledby="la-uk">${secH('la-uk', '영국 앞면 영양표시 (선택)', dcOut(LA_UK.u, '가이드 원문'))}<div class="pnl"><ol class="gv-u">${[['1회분 값', '열량과 지방, 포화지방, 당류, 소금을 이 순서로 적습니다.'], ['하루 섭취 기준의 %', '성인 하루 기준에서 얼마를 차지하는지 더합니다.'], ['초록·주황·빨강', '아래 기준으로 칸에 색을 넣습니다. 열량에는 색을 쓰지 않습니다.']].map(([a, b], i) => `<li><span class="gd-i"><img src="${LA_DIR}gov/gb-${i + 1}.webp" width="812" height="345" loading="lazy" alt="햄버거 패티 앞면 표시 예시 ${i + 1}단계"></span><p><b>${i + 1}. ${a}</b>${b}</p></li>`).join('')}</ol><div class="hp-s"><table class="dtb gv-t"><caption class="sr">식품 100g당 색 기준</caption><thead><tr><th scope="col">100g당</th><th scope="col"><i class="g"></i>초록</th><th scope="col"><i class="a"></i>주황</th><th scope="col"><i class="r"></i>빨강</th><th scope="col"><i class="r"></i>1회분당</th></tr></thead><tbody>${LA_UK.row.map((q) => `<tr><th scope="row">${q[0]}</th>${q.slice(1).map((w) => `<td>${w}</td>`).join('')}</tr>`).join('')}</tbody></table></div><p class="la-src">1회분이 100g보다 크면 1회분당 기준도 봅니다. 하나라도 넘으면 빨강입니다. 2016년 11월판. 그림 © Crown copyright, ${dcOut('https://www.nationalarchives.gov.uk/doc/open-government-licence/version/3/', 'OGL')}.</p></div></section>`;
  // 나라 화면에 붙는 짧은 목록
  function laGovHtml(c) {
    const t = LA_TL.find((q) => q.k === c), l = (t && !t.own ? [`<li><a class="link" href="#/export/customs/label/tools/${c}">${t.n} 영양성분표 만들기</a><small>PNG·PDF로 받기, 규정 도움말</small></li>`] : []).concat(LA_GL.filter((g) => g.c === c).map((g) => `<li>${dcOut(esc(g.u), g.t)}<small>${g.m}</small></li>`));
    return l.length ? `<section aria-labelledby="la-gv">${secH('la-gv', '정부 도구와 가이드', '<a class="lk" href="#/export/customs/label/tools">전체 보기' + icon('chev') + '</a>')}<div class="pnl"><ul class="dq-u">${l.join('')}</ul></div></section>` : '';
  }
  function laToolsHtml() {
    const tb = (f) => `<div class="pnl"><ul class="gv-l">${LA_GL.filter((g) => !!g.f === f).map((g) => `<li>${ccFlag(g.c)}<div><p>${dcOut(esc(g.u), g.t)}</p><small>${g.n} · ${g.d}</small></div><span class="sub">${g.m}</span></li>`).join('')}</ul></div>`;
    return `${laNav('tools')}${laToolHtml(exState().tl)}${laNzHtml()}${laUkHtml()}<section aria-labelledby="la-gl">${secH('la-gl', '다른 나라의 정부 가이드')}${tb(false)}</section><section aria-labelledby="la-gf">${secH('la-gf', '정부가 주는 서식 파일')}${tb(true)}</section>`;
  }
  /* ---------- 호주 수입검사 불합격 (호주 식품 규제 › 수입검사) ----------
     지난 달은 assets/label/ifis.json, 새로 나온 달과 고쳐 낸 달은 서버(action=auFail)가 받은 CSV 를 P.ifMerge 로 합침. 우리말 이름과 이유는 pipeline.js 의 IF_KO·IF_W */
  const IF_U = 'https://data.gov.au/data/dataset/imported-food-inspection-scheme-monthly-failing-food-reports', ifMo = (y) => `${y.slice(0, 4)}년 ${Number(y.slice(5))}월`;
  const ifStd = (f) => (P.IF_STD[f] ? dcOut(`https://www.legislation.gov.au/${P.IF_STD[f][1]}/latest/text`, `${f} ${P.IF_STD[f][0]}`) : f ? `<span>${f}</span>` : '');
  async function ifLoad(force) {
    const x = exState(), f = (x.fl = x.fl || {kr: true, cat: '', w: '', show: 8}); if (f.busy || (!force && (f.rows || f.err))) return;
    f.busy = true; f.err = false;
    if (!f.rows) try { const r = await fetch(LA_DIR + 'ifis.json', {signal: AbortSignal.timeout(20000)}); if (!r.ok) throw new Error(String(r.status)); const d = await r.json(); f.rows = P.ifRows(d); f.from = d.ym[0]; f.base = {last: d.last, upd: d.upd}; f.last = d.last; } catch (e) { f.err = true; }
    if (f.rows && exMeta().ifis) { f.chk = 'busy'; ifDraw(); try { const r = await apiGet({action: 'auFail', last: f.base.last, upd: f.base.upd.slice(0, 19)}); f.rows = P.ifMerge(f.rows, r.files); f.last = f.rows.reduce((m, q) => (q.y > m ? q.y : m), f.last); f.chk = 'ok'; } catch (e) { f.chk = 'bad'; } }
    f.busy = false; ifDraw();
  }
  function ifDraw() { const w = $('#au-why'), v = $('#la-if'); if (w && S.page === 'export') w.innerHTML = auWhy(); if (v && S.page === 'export') v.outerHTML = ifHtml(); }
  function ifHtml() {
    const f = exState().fl || {}, wrap = (right, h) => `<section id="la-if" aria-labelledby="la-ifh">${secH('la-ifh', '수입검사에서 떨어진 식품', right)}<div class="pnl">${h}</div></section>`;
    if (f.err) return wrap('', '<p class="nil xqn" role="status"><span>자료를 받지 못했습니다.</span><button type="button" class="link" data-act="if-re">다시 시도</button></p>');
    if (!f.rows) return wrap('', exQWait(5));
    const q = P.ifPick(f.rows, f), all = P.ifPick(f.rows, {kr: f.kr}), cat = P.IF_CAT.map(([k, n]) => [k, n, P.ifPick(f.rows, {kr: f.kr, cat: k}).n]).filter((c) => c[2]), kr = P.ifPick(f.rows, {kr: true}), nk = kr.n, vit = kr.list.filter((r) => r.g === 2).length, fl = P.ifPick(f.rows, {cat: 'mix', w: '비타민 C'}).list.filter((r) => r.c !== 'KR'), fy = fl.map((r) => r.d.slice(0, 4)).sort(), top = q.top.slice(0, 7);
    const right = `<span class="if-t"><span class="seg2" role="group" aria-label="원산지">${[['1', `한국산 ${fmt(nk)}`], ['0', `모든 나라 ${fmt(f.rows.length)}`]].map(([v, l]) => `<button type="button" id="if-kr-${v}" data-act="if-kr" data-v="${v}" aria-pressed="${f.kr === (v === '1')}">${l}</button>`).join('')}</span><select id="if-cat" class="hm-in" aria-label="품목">${[['', '모든 품목', all.n]].concat(cat).map(([k, n, c]) => `<option value="${k}"${k === f.cat ? ' selected' : ''}>${n} (${fmt(c)})</option>`).join('')}</select></span>`;
    const why = (r) => (r.w.length ? r.w.join(', ') : r.e && !/^composition:?$/i.test(r.e) ? `<span lang="en">${esc(r.e)}</span>` : '원문에 물질 이름 없음'), cut = (s) => { const l = s.split(', '); return l.length > 2 ? `${l.slice(0, -1).join(', ')}${/^[<>\d]/.test(l[l.length - 1]) ? ', ' : ' '}${l[l.length - 1]}` : s; };
    const li = (r) => { const ko = P.ifKo(r.p); return `<li><span class="la-d mono">${r.d}</span><div>${f.kr ? '' : `<span class="if-c">${r.c ? `${ccFlag(r.c)}${esc(koCountry(r.c))}` : ''}</span>`}<b${ko ? '' : ' lang="en"'}>${ko || esc(r.p)}</b>${ko ? `<small lang="en">${esc(r.p)}</small>` : ''}${r.m ? `<small>제조사 <span lang="en">${esc(r.m)}</span></small>` : ''}</div><div><b>${why(r)}</b>${r.s ? `<span class="pill">${r.s}</span>` : ''}${r.r ? `<small>${esc(cut(r.r))}</small>` : ''}</div><div class="if-s">${ifStd(r.f)}</div></li>`; };
    const tip = f.kr && !f.cat ? `<div class="if-k"><h3>수출 전에 확인할 것</h3><dl><dt>비타민·무기질</dt><dd>한국산 ${vit}건이 걸렸습니다. 영양을 보태는 비타민·무기질은 호주가 정한 식품에만 넣을 수 있습니다.</dd>${fl.length ? `<dt>밀가루의 비타민 C</dt><dd>${fy[0]}~${fy[fy.length - 1]}년에 다른 나라 밀가루 ${fl.length}건이 떨어졌습니다. 믹스에 쓰는 밀가루의 원재료를 확인하세요.</dd>` : ''}<dt>고사리</dt><dd>금지 식물이라 들깨탕처럼 국에 든 것도 걸렸습니다.</dd></dl></div>` : '';
    const chk = f.chk === 'busy' ? ' · 새 자료 확인 중' : f.chk === 'bad' ? ' · 새로 나온 달은 지금 확인하지 못했습니다' : '';
    return wrap(right, `<div class="if-w"><div><h3>떨어진 이유</h3><ol class="if-r">${top.map(([w, n]) => `<li><button type="button" id="if-w-${f.kr ? 1 : 0}-${top.findIndex((v) => v[0] === w)}" data-act="if-w" data-v="${esc(w)}" aria-pressed="${f.w === w}"><span>${esc(w)}</span><b>${fmt(n)}</b><span class="xb" aria-hidden="true"><i style="width:${Math.max(2, (100 * n) / top[0][1]).toFixed(1)}%"></i></span></button></li>`).join('')}</ol>${tip}</div>
      <div>${f.w ? `<p class="if-f"><b>${esc(f.w)}</b> 때문에 떨어진 ${fmt(q.list.length)}건<button type="button" class="link" data-act="if-w" data-v="${esc(f.w)}">모두 보기</button></p>` : ''}<ul class="if-l">${q.list.slice(0, f.show).map(li).join('')}</ul>${q.list.length > f.show ? `<div class="ht-f xf"><span>${fmt(q.list.length)}건 가운데 ${fmt(f.show)}건</span><button type="button" class="lk" id="if-more" data-act="if-more">더 보기${icon('down')}</button></div>` : ''}</div></div>
      <p class="la-src">출처 ${dcOut(IF_U, '호주 농업수산임업부 수입식품 검사')} CC&nbsp;BY&nbsp;4.0 · ${ifMo(f.from)}~${ifMo(f.last)}${chk} · 라벨 표기만 잘못된 제품은 이 자료에 없습니다. 우리말은 이 화면이 옮긴 것이고, 제조사는 원문 그대로입니다.</p>`);
  }
  function ifAct(a, d, id) {
    const f = exState().fl; if (!f) return; if (a === 'if-re') { ifLoad(true); ifDraw(); return; }
    if (a === 'if-kr') { f.kr = d.v === '1'; f.cat = f.w = ''; f.show = 8; } else if (a === 'if-w') { f.w = f.w === d.v ? '' : d.v; f.show = 8; } else if (a === 'if-more') f.show += 40;
    ifDraw(); const b = document.getElementById(id) || $('#la-if .if-r [aria-pressed="true"]') || $('#la-if .if-r button'); if (b) b.focus({preventScroll: true});
  }
  document.addEventListener('change', (e) => { if (e.target.id !== 'if-cat') return; const f = exState().fl; f.cat = e.target.value; f.w = ''; f.show = 8; ifDraw(); const b = $('#if-cat'); if (b) b.focus({preventScroll: true}); });
  function laHtml() {
    const s = laState(), c = s.c, a = LA[c], g = a.img, no = (n) => `<i class="dq-n">${n}</i>`;
    const li = ([t, d, w], i) => `<li${i == null ? '' : ` data-n="${i + 1}"`}>${i == null ? '<i class="la-ck" aria-hidden="true"></i>' : no(i + 1)}<div><b>${t}</b><p>${d}</p>${w ? '<span class="pill warn">그림과 다름</span>' : ''}</div></li>`;
    const more = `<ul class="pnl dq-o la-m">${a.more.map((m) => li(m)).join('')}</ul>`;
    const fig = g ? `<figure class="pnl la-f${a.pin ? ' la-us' : ''}"><a href="${LA_DIR}${g.f}" target="_blank" rel="noopener noreferrer"><span class="la-im"><img src="${LA_DIR}${g.f}" width="${g.w}" height="${g.h}" alt="${esc(g.alt)}">${(a.pin || []).map((y, i) => `<span class="la-pin" style="top:${y}%" data-n="${i + 1}">${no(i + 1)}</span>`).join('')}</span><span class="sr">크게 보기, 새 탭에서 열림</span></a><figcaption>출처 ${dcOut(g.su, g.src)}<span>${g.lic}</span></figcaption></figure>` : '';
    const docs = [[a.law, a.lu, a.next && a.next[0] > P.todayKST() ? a.next[0] + ' 시행' : '지금 규정']].concat(a.doc, exLabelLinks(c === 'EU' ? 'EU' : c).filter(([, u]) => u !== a.lu && !a.doc.some((q) => q[1] === u) && !LA_GL.some((q) => q.u === u) && !/list\.do/.test(u)), c === 'AU' ? LB.NZ.slice(0, 1) : []);
    const doc = `<section aria-labelledby="la-dc">${secH('la-dc', '공식 문서')}<div class="pnl"><ul class="dq-u">${docs.map(([t, u, m]) => `<li>${dcOut(esc(u), esc(t))}<small>${esc(m)}</small></li>`).join('')}</ul></div></section>`;
    const left = g ? `<section aria-labelledby="dq-h">${secH('dq-h', g.cap, '<span class="sub">누르면 크게 보입니다</span>')}${fig}</section>` : `<section aria-labelledby="dq-h">${secH('dq-h', '라벨에 적을 것', dcOut(a.eg[1], a.eg[0]))}${more}</section>`;
    const right = g ? `<section aria-labelledby="dq-i">${secH('dq-i', '번호별 설명')}<ol class="pnl dq-o">${a.tip.map(li).join('')}</ol></section>${a.more.length ? `<section aria-labelledby="la-mo">${secH('la-mo', '그림 밖에 더 적을 것')}${more}</section>` : ''}` : '';
    const cs = laCaseHtml(c), nw = laNewsHtml(c), gv = laGovHtml(c), ex = c === 'AU' ? laNzHtml() : c === 'GB' ? laUkHtml() : '';
    return `${laNav(c)}${laStatHtml(c)}<div class="dq-w la-b"><div class="hg-side">${left}${g ? cs : ''}</div><div class="hg-side">${right}${g ? '' : cs}${nw}${gv}${doc}</div></div>${ex}${laPhotoHtml(c)}`;
  }

  // 바꾼 것이 있을 때만 '저장'을 누를 수 있게
  /* ---------- 영양정보표 (#/export/au/nip) ----------
     배합비로 호주·뉴질랜드 영양정보표 초안을 셈(pipeline.js nipCalc). 배합비는 이 브라우저(lkp-nip)에만 두고 서버로 보내지 않습니다.
     원료 값: FSANZ 영양성분표 계산기 자료 2026판(CC BY 4.0), assets/label/npc.json 을 이 화면을 열 때 한 번 받음. 새 판은 tools/build-npc.py
     규정: Standard 1.2.8(2026-04-30 판), Schedule 11(에너지 계수·탄수화물), Schedule 12(표 서식). 숫자는 FSANZ 계산기와 같게(tests/npc-official.json 으로 확인). 2026-12-22 확인 */
  const NP_L = 'https://www.legislation.gov.au/', NP_STD = NP_L + 'F2015L00395/latest/text', NP_S11 = NP_L + 'F2015L00481/latest/text', NP_S12 = NP_L + 'F2015L00482/latest/text', NP_SRC = 'https://www.foodstandards.gov.au/business/labelling/nutrition-panel-calculator/about-NPC';
  // 원료 번호 → 한국어 이름(앞이 화면에 보이는 이름, '/' 뒤는 찾을 때만 쓰는 말)
  const NP_KO = {
    4007: '밀가루/중력분 박력분 소맥분', 4006: '강력 밀가루/강력분 소맥분', 4009: '베이킹파우더 든 밀가루/소맥분 셀프라이징', 4014: '통밀가루/소맥분', 3998: '쌀가루/미분', 3988: '옥수수전분/콘스타치', 8831: '감자전분', 9090: '타피오카 알갱이/타피오카전분', 4002: '콩가루/대두분', 3986: '병아리콩가루', 3230: '옥수수가루/콘밀', 4220: '밀글루텐/활성글루텐', 1683: '빵가루',
    7879: '소금/정제소금 식염', 7878: '요오드 소금/식염', 8976: '설탕/백설탕 정백당', 8969: '갈색설탕/황설탕', 4219: '물엿/포도당시럽', 4380: '꿀', 247: '베이킹파우더/팽창제', 248: '베이킹소다/탄산수소나트륨 중조 팽창제', 9606: '효모 가루/이스트', 5816: 'L-글루탐산나트륨/MSG 엠에스지 향미증진제', 3556: '5\'-리보뉴클레오티드이나트륨/핵산 향미증진제', 3505: '덱스트린', 4288: '구아검/증점제', 4289: '잔탄검/증점제', 5158: '대두 레시틴/유화제', 4402: '변성전분 1442/하이드록시프로필인산이전분', 35: '변성전분 1422/아세틸아디프산이전분', 8380: '산성알루미늄인산나트륨/팽창제', 8385: '탄산나트륨',
    6618: '후춧가루/흑후추', 2893: '고춧가루/고추', 6316: '파프리카 가루', 4210: '생강 가루', 9335: '강황 가루/울금', 5972: '겨자 가루', 2963: '계핏가루/시나몬', 8933: '육수 분말/스톡 치킨스톡',
    1996: '배추', 2015: '양배추', 2000: '사워크라우트/절임 양배추', 2276: '당근', 6225: '양파', 6250: '대파/쪽파 파', 2907: '차이브/부추', 4193: '마늘', 4213: '생강', 5164: '리크/대파', 9775: '애호박/호박 주키니', 7608: '무', 2901: '붉은 고추/홍고추', 2896: '풋고추/청고추', 5946: '양송이버섯', 5950: '말린 버섯/건버섯', 8204: '김/해조류',
    8065: '간장', 5702: '된장/콩 페이스트', 8004: '액젓/피시소스 멸치액젓', 6476: '새우 페이스트/새우젓', 8026: '굴소스', 9498: '식초', 7433: '새우', 8828: '오징어',
    3729: '달걀/계란 전란', 3737: '달걀노른자/계란 난황', 3706: '달걀흰자/계란 난백', 5650: '전지분유/우유', 5652: '탈지분유/우유', 1973: '버터', 2472: '모차렐라 치즈', 9176: '두부', 6188: '대두유/콩기름 식용유', 6159: '카놀라유/식용유', 6189: '해바라기유/식용유', 6181: '팜유', 6187: '참기름', 8214: '참깨', 9527: '물/정제수'
  };
  const NP_OWN = [['kj', '열량', 'kJ'], ['pro', '단백질', 'g'], ['fat', '지방', 'g'], ['sat', '포화지방', 'g'], ['cho', '탄수화물', 'g'], ['fib', '식이섬유', 'g'], ['sug', '당류', 'g'], ['na', '나트륨', 'mg']];
  const NP_AG = 'https://www.foodstandards.gov.au/business/labelling/nutrition-panel-calculator/agreement';
  const npDb = {by: null, err: false, busy: false, v: ''};
  const npKo = (f) => (NP_KO[f] || '').split('/')[0];
  // '0' 도 값이고 빈 칸은 '모름'입니다
  const npVal = (t) => { const s = String(t == null ? '' : t).replace(/,/g, '').trim(), n = Number(s); return !s ? null : isFinite(n) && n >= 0 ? n : NaN; };
  const npBad = (t) => Number.isNaN(npVal(t));
  const npNew = (id, o) => { const r = {id, f: 0, n: '', g: '', own: null}; if (o) { r.f = Number(o.f) || 0; r.n = String(o.n || '').slice(0, 60); r.g = String(o.g == null ? '' : o.g).slice(0, 9); r.au = !!o.au; if (o.own && typeof o.own === 'object') { r.f = 0; r.own = {}; NP_OWN.forEach(([k]) => { r.own[k] = String(o.own[k] == null ? '' : o.own[k]).slice(0, 9); }); } } return r; };
  function npState() {
    const x = exState(); if (x.np) return x.np;
    let d = null; try { d = JSON.parse(store.get('lkp-nip')); } catch (e) { d = null; } d = d && typeof d === 'object' ? d : {};
    const rows = (Array.isArray(d.rows) ? d.rows : []).slice(0, 40).map((r, i) => npNew(i + 1, r)); if (!rows.length) rows.push(npNew(1));
    const s = (v) => (typeof v === 'string' || typeof v === 'number' ? String(v).slice(0, 9) : '');
    return (x.np = {rows, serve: s(d.serve), pack: s(d.pack), water: s(d.water), fin: s(d.fin), wet: d.wet === true ? 1 : d.wet === 2 ? 2 : d.wet === 1 ? 1 : 0, di: d.pdi === true, ex: !!d.ex, seq: rows.length + 1});
  }
  const npSave = () => { const s = npState(); store.set('lkp-nip', JSON.stringify({rows: s.rows.map(({f, n, g, own, au}) => ({f, n, g, own, au})), serve: s.serve, pack: s.pack, water: s.water, fin: s.fin, wet: s.wet, pdi: s.di, ex: s.ex})); };
  async function npLoad(force) {
    if (npDb.by || npDb.busy || (npDb.err && !force)) return;
    npDb.busy = true; npDb.err = false;
    try { const r = await fetch(LA_DIR + 'npc.json', {signal: AbortSignal.timeout(20000)}); if (!r.ok) throw new Error(String(r.status)); const d = await r.json(); npDb.by = new Map(d.rows.map((v) => [v[0], {f: v[0], en: v[1], v: v.slice(2), q: `${NP_KO[v[0]] || ''} ${v[1]}`.toLowerCase()}])); npDb.v = String(d.v); } catch (e) { npDb.err = true; }
    npDb.busy = false; if (S.page === 'export' && (exState().sub === 'au' || exState().tools)) exDraw();
  }
  const npOwn = (r) => { const o = {}; NP_OWN.forEach(([k]) => { const n = npVal(r.own[k]); o[k] = Number.isNaN(n) ? null : n; }); return P.nipOwn(o); };
  const npFood = (r) => (r.f && npDb.by ? npDb.by.get(r.f) : null);
  const npVals = (r) => { if (r.own) return (npOwn(r) || {}).v || null; const f = npFood(r); return f ? f.v : null; };
  const npName = (r) => (r.own ? r.n.trim() || '직접 넣은 원료' : npKo(r.f) || (npFood(r) || {}).en || r.n.trim() || '고르지 않은 원료');
  // 계산 결과와 함께, 값이 없어 계산에서 빠진 원료도 알려 줍니다(모르고 틀린 표를 쓰지 않게)
  function npCalc() {
    const s = npState(), rows = s.rows.map((r) => ({g: npVal(r.g) || 0, v: npVals(r)}));
    // 물에 갠 뒤: 1회분과 봉지는 가루 무게로 받아 갠 무게로 바꿈. 굽거나 졸인 뒤: 완성 무게로 무게 변화(%)를 구하고 1회분과 봉지도 완성품 무게
    const g = Math.round(rows.reduce((t, r) => t + (r.v ? r.g : 0), 0) * 100) / 100, water = s.wet === 1 ? npVal(s.water) || 0 : 0, fin = s.wet === 2 ? npVal(s.fin) || 0 : 0, wc = water || (fin && g ? Number(((fin / g) * 100 - 100).toFixed(2)) : 0), sv = npVal(s.serve) || 0, made = Math.round(sv * (100 + water)) / 100, m1 = Math.round(made * 10) / 10;
    return {r: P.nipCalc(rows, {wc, serve: m1, pack: sv ? ((npVal(s.pack) || 0) * m1) / sv : 0}), need: s.wet === 1 && !water ? '넣는 물' : s.wet === 2 && !fin ? '완성 무게' : '', miss: s.rows.filter((r, i) => rows[i].g > 0 && !rows[i].v), noG: s.rows.filter((r, i) => rows[i].v && !rows[i].g)};
  }
  const npPct = (w) => (w <= 0 ? '0%' : w < 0.001 ? '0.1% 미만' : `${dec1(100 * w)}%`);
  const npDi = (v, k) => { const p = (100 * v) / P.NIP[k].di; return p > 0 && p < 1 ? '1% 미만' : `${Math.round(p)}%`; };
  function npTop(c) {
    const s = npState(), r = c.r, dash = '<span class="muted">—</span>', why = !r ? '원료와 양을 넣어 주세요' : '1회분 무게를 넣어 주세요';
    const card = (k) => { const d = P.NIP[k], t = !!(r && r.per); return {l: d.ko, v: t ? r.per[k].toLocaleString('en-US') : dash, small: t ? d.u : '', mtr: t ? Math.max(1, (100 * r.per[k]) / d.di) : 0, f: t ? `하루 기준치의 ${npDi(r.per[k], k)}${k ? '' : ` · 약 ${fmt(Math.round(r.per[0] / 4.184))}kcal`}` : why}; };
    return `<div class="pq-h"><h2 id="np-t">1회분에 든 양${r && r.per ? ` <span class="sub">${s.wet === 1 && r.wc ? '물에 갠 ' : ''}${dec1(r.serve)}g</span>` : ''}</h2>${s.ex ? '<span class="pill warn">지어낸 예시</span>' : ''}<span class="pill">배합비는 이 브라우저에만 저장</span></div>${scHtml('1회분 영양 요약', [card(0), card(6), card(3), card(5)])}`;
  }
  /* 원료 줄 */
  const npCell = (r, k, l, u) => `<label><span>${l} <small>${u}</small></span><input type="text" inputmode="decimal" id="np-${r.id}-${k}" data-o="${k}" class="hm-in num" maxlength="9" autocomplete="off" ${k === 'kj' ? 'placeholder="자동" ' : ''}value="${esc(r.own[k])}"${npBad(r.own[k]) ? ' aria-invalid="true"' : ''}></label>`;
  const npOwnNote = (r) => { const o = npOwn(r); if (!o) { const need = NP_OWN.filter(([k]) => k !== 'fib' && k !== 'kj' && !(npVal(r.own[k]) >= 0 && npVal(r.own[k]) != null)).map(([, l]) => l); return `<span class="np-w1">${need.join(', ')} 값이 있어야 계산에 들어갑니다. 없으면 0을 넣으세요.</span>`; } return o.bad ? `<span class="np-w1">${o.bad}</span>` : `열량 <b>${fmt(Math.round(o.v[0]))}kJ</b> (약 ${fmt(Math.round(o.v[0] / 4.184))}kcal), 호주식 탄수화물 <b>${dec1(o.v[4])}g</b>`; };
  function npRowHtml(r, c, i, n) {
    const food = npFood(r), nm = esc(npName(r)), wait = r.f && !npDb.by;
    const name = r.own ? `<input type="text" id="np-${r.id}-n" data-k="n" class="hm-in" maxlength="60" autocomplete="off" aria-label="원료 이름" placeholder="원료 이름 (예: 김치)" value="${esc(r.n)}">`
      : r.f ? `<button type="button" class="np-pk" id="np-${r.id}-pk" data-act="np-re" data-id="${r.id}" title="다른 원료로 바꾸기"><b>${wait ? esc(npKo(r.f) || '받는 중') : nm}</b>${food && npKo(r.f) ? `<small lang="en">${esc(food.en)}</small>` : ''}</button>`
      : `<span class="np-q"><input type="text" id="np-${r.id}-n" data-k="q" class="hm-in" maxlength="60" autocomplete="off" role="combobox" aria-expanded="false" aria-autocomplete="list" aria-controls="np-l${r.id}" aria-label="원료 찾기" placeholder="원료 찾기 (예: 밀가루, sugar)" value="${esc(r.n)}"><ul class="np-l" id="np-l${r.id}" role="listbox" aria-label="찾은 원료" hidden></ul></span>`;
    return `<li class="np-r" data-np="${r.id}"><div class="np-n">${name}</div>
      <label class="np-g"><span class="sr">${nm} 양</span><input type="text" inputmode="decimal" id="np-${r.id}-g" data-k="g" class="hm-in num" maxlength="9" autocomplete="off" placeholder="0" value="${esc(r.g)}"${npBad(r.g) ? ' aria-invalid="true"' : ''}><i aria-hidden="true">g</i></label>
      <span class="np-b" id="np-${r.id}-b">${npShare(c, i)}</span>
      <button type="button" class="cb-x" data-act="np-del" data-id="${r.id}" aria-label="${nm} 지우기"${n > 1 ? '' : ' disabled'}>${icon('trash')}</button>
      ${r.own ? `<div class="np-o"><p>이 원료 100g당 값. 시험성적서 숫자 그대로 넣으세요</p><div>${NP_OWN.map(([k, l, u]) => npCell(r, k, l, u)).join('')}</div><p class="np-on" id="np-${r.id}-on">${npOwnNote(r)}</p></div>` : ''}</li>`;
  }
  const npShare = (c, i) => { const w = c.r ? c.r.w[i] : 0; return `<span class="fn-bar" aria-hidden="true"><i style="width:${w ? Math.max(1.5, 100 * w).toFixed(1) : 0}%"></i></span><b>${w ? npPct(w) : '—'}</b>`; };
  /* 영양정보표: FSANZ 계산기가 내주는 표와 같은 숫자와 모양(pipeline.js nipLabel) */
  const NP_FOOT = '* Percentage daily intakes are based on an average adult diet of 8 700 kJ.';
  function npLabel(c) {
    const s = npState(), r = c.r, per = r && r.per, n1 = (v) => String(Math.round(v * 10) / 10);
    return {serves: r && r.serves ? n1(r.serves) : '', size: per ? [n1(r.serve), 'g'] : null, di: s.di, rows: P.NIP.map((d, k) => ({en: d.en, u: d.u, per: per ? String(r.per[k]) : '', di: per ? npDi(r.per[k], k).replace('1% 미만', '<1%') : '', unit: r ? String(r.unit[k]) : ''}))};
  }
  const npHead = (l) => ['', 'Average Quantity per Serving'].concat(l.di ? ['% Daily Intake* (per serving)'] : [], ['Average Quantity per 100 g']);
  const npBody = (l) => l.rows.map((v) => [v.en, `${v.per} ${v.u}`].concat(l.di ? [v.di] : [], [`${v.unit} ${v.u}`]));
  function npPanel(c) {
    const l = npLabel(c), r = c.r, used = npState().rows.some((q) => q.f);
    const warn = c.miss.length ? `<div class="la-al" role="status">${icon('alert')}<p><b>${c.miss.slice(0, 2).map((q) => esc(npName(q))).join(', ')}${c.miss.length > 2 ? ` 등 ${c.miss.length}개` : ''}의 값이 빠졌습니다</b><span>${r ? '아래 숫자는 이 원료를 빼고 계산한 값입니다.' : '값을 채우면 표가 나옵니다.'}</span></p></div>` : r && c.need ? `<div class="la-al" role="status">${icon('alert')}<p><b>${c.need} 칸이 비어 있습니다</b><span>아래 숫자는 무게가 바뀌지 않은 값입니다.</span></p></div>` : '';
    return `${warn}<div class="np-pw">${P.labelSvg(P.nipLabel(l), `Nutrition Information. ${npBody(l).map((v) => v.join(', ')).join('; ')}`)}</div>
      <div class="np-gov"><p><b>정부 계산기에서 원본 받기</b><small>배합비가 그대로 옮겨져 FSANZ 화면에서 표와 PDF 보고서가 나옵니다.</small></p><ol><li><button type="button" class="btn btn-sm" data-act="np-npc"${r && r.per && !c.miss.length ? '' : ' disabled'}>${icon('download')}배합비 파일 받기</button></li><li><a class="btn btn-sm" href="${NP_AG}" target="_blank" rel="noopener noreferrer">정부 계산기 열기 ↗<span class="sr">, 새 탭에서 열림</span></a><span>약관에 동의하고 <b lang="en">Restore recipes</b>에서 받은 파일을 고릅니다.</span></li><li><span>배합 이름을 열고 <b lang="en">Generate PDF report</b>를 누릅니다.</span></li></ol><small>그 계산기에 저장해 둔 배합이 있으면 이 파일로 바뀝니다. 먼저 <span lang="en">Backup recipes</span>로 저장하세요. PDF 보고서에는 배합비도 들어갑니다.</small></div>
      <p class="la-src">계산으로 만든 상담용 초안입니다. 인쇄할 라벨에는 시험성적서 값을 쓰세요.${used ? ` 원료 값 ${dcOut(NP_SRC, '©&nbsp;FSANZ')} CC&nbsp;BY&nbsp;4.0` : ''}</p>`;
  }
  /* 어느 원료가 어느 영양을 만드나: 많이 든 순서. 칸이 진할수록 몫이 큽니다 */
  function npMx(c) {
    const s = npState(), r = c.r, unit = s.wet ? '원료' : '제품'; if (!r) return '<p class="nil">원료를 넣으면 열량, 당류, 나트륨이 각각 어느 원료에서 왔는지 보입니다.</p>';
    const l = s.rows.map((v, i) => ({v, i, w: r.w[i]})).filter((q) => q.w > 0).sort((a, b) => b.w - a.w), top = P.NIP.map((_, k) => l.reduce((m, q) => (r.from[q.i][k] > (m ? r.from[m.i][k] : 0) ? q : m), null));
    const say = [6, 0].filter((k) => top[k]).map((k) => { const t = r.from[top[k].i][k]; return `${k ? P.NIP[k].ko : '열량'}의 <b>${npPct(t)}</b>가 <b>${esc(npName(top[k].v))}</b>에서 나옵니다.`; }).join(' ');
    const cell = (q, k) => { const t = r.from[q.i][k], a = Math.round(42 * t); return `<td class="num" style="background:color-mix(in srgb,var(--accent) ${a}%,transparent)" title="${esc(npName(q.v))}: ${unit} 100g당 ${esc(P.NIP[k].ko)} ${dec1(t * r.mix[k])}${P.NIP[k].u}">${t <= 0 ? '<span class="np-0">0</span>' : t < 0.01 ? '<1' : top[k] === q ? `<b>${Math.round(100 * t)}</b>` : Math.round(100 * t)}</td>`; };
    return `<p class="np-say">${say}</p><div class="hp-s"><table class="dtb np-mx"><caption class="sr">원료별로 각 영양에 보탠 몫(%)</caption><thead><tr><th scope="col">원료<small>많이 든 순</small></th><th scope="col" class="num">배합비</th>${P.NIP.map((d) => `<th scope="col" class="num">${d.ko}</th>`).join('')}</tr></thead><tbody>${l.map((q) => `<tr><th scope="row" title="${esc(npName(q.v))}">${esc(npName(q.v))}</th><td class="num np-wt">${npPct(q.w)}</td>${P.NIP.map((_, k) => cell(q, k)).join('')}</tr>`).join('')}</tbody><tfoot><tr><th scope="row">${unit} 100g당</th><td></td>${P.NIP.map((d, k) => `<td class="num">${dec1(r.mix[k])}<small>${d.u}</small></td>`).join('')}</tr></tfoot></table></div><p class="la-src">칸의 숫자는 %입니다. 라벨의 원재료명도 많이 든 순서로 적습니다.</p>`;
  }
  function npHtml() {
    const s = npState(), c = npCalc(), seg = (act, list, on, lab) => `<div class="seg2" role="group" aria-label="${lab}">${list.map(([k, l]) => `<button type="button" id="${act}-${k}" data-act="${act}" data-k="${k}" aria-pressed="${k === on}">${l}</button>`).join('')}</div>`;
    const inp = (k, l, u, ph) => `<label class="pq-o"><span>${l} <small>${u}</small></span><input type="text" inputmode="decimal" id="np-x-${k}" data-nx="${k}" class="hm-in num" maxlength="9" autocomplete="off" placeholder="${ph}" value="${esc(s[k])}"${npBad(s[k]) ? ' aria-invalid="true"' : ''}></label>`;
    const off = npDb.err ? `<div class="la-al" role="alert">${icon('alert')}<p><b>원료 자료를 받지 못했습니다</b><span>원료 값을 직접 넣는 방법은 그대로 쓸 수 있습니다.</span></p><button type="button" class="btn btn-sm" data-act="np-load">다시 받기</button></div>` : '';
    return `<section id="np-top" aria-labelledby="np-t">${npTop(c)}</section>
      <div class="np-2"><div class="hg-side"><section aria-labelledby="np-h">${secT('np-h', '배합비', 'nip', '<button type="button" class="link" data-act="np-ex" id="np-ex">예시로 채워 보기</button>')}<form class="pnl np-f" id="ex-np" autocomplete="off">${off}<p class="np-hd" aria-hidden="true"><span>원료</span><span>넣는 양</span><span>비율</span></p><ul class="np-u">${s.rows.map((r, i) => npRowHtml(r, c, i, s.rows.length)).join('')}</ul>
        <div class="cb-f"><button type="button" class="btn btn-sm" data-act="np-add"${s.rows.length >= 40 ? ' disabled' : ''}>${icon('plus')}원료 추가</button><button type="button" class="btn btn-sm" data-act="np-own"${s.rows.length >= 40 ? ' disabled' : ''}>${icon('pen')}값 직접 넣기</button><button type="button" class="link" data-act="np-clear">모두 지우기</button><span class="np-sum" id="np-sum">${npSum(c)}</span></div></form></section>
      <section aria-labelledby="np-s">${secH('np-s', '제품과 1회분')}<div class="pnl pad np-s">${inp('pack', '한 봉지', 'g', '1000')}${inp('serve', '1회분', s.wet === 1 ? '가루 g' : 'g', '30')}<div class="pq-o"><span>표에 적는 상태</span>${seg('np-wet', [['0', '그대로'], ['1', '물에 갠 뒤'], ['2', '굽거나 졸인 뒤']], String(s.wet), '표에 적는 상태')}</div>${s.wet === 1 ? inp('water', '넣는 물', '가루 100g당 g', '150') : s.wet === 2 ? inp('fin', '완성 무게', '위 배합 전체 g', c.r ? String(Math.round(c.r.g * 0.9)) : '900') : ''}<div class="pq-o"><span>하루 기준치 % 칸</span>${seg('np-di', [['0', '빼기'], ['1', '넣기']], s.di ? '1' : '0', '하루 기준치 % 칸')}</div><p class="np-hint">${s.wet === 2 ? '굽거나 말려 줄어든 무게를 넣으면 100g당 값이 그만큼 진해집니다. 한 봉지와 1회분도 완성품 무게로 넣으세요.' : s.wet ? '물에 개어 먹으라고 적은 제품은 갠 상태로 표시해야 합니다(1.2.8—11). 물이 섞인 만큼 100g당 값이 낮아집니다.' : '포장에 물에 개어 먹으라고 적는 제품이라면 ‘물에 갠 뒤’를 고르세요(1.2.8—11).'}</p></div></section></div>
      <section class="np-lb" aria-labelledby="np-lh">${secH('np-lh', '영양정보표', `<div class="xt-a"><button type="button" class="btn btn-sm" data-act="np-copy">${icon('copy')}글자</button><button type="button" class="btn btn-sm" data-act="np-png">${icon('download')}PNG</button><button type="button" class="btn btn-sm" data-act="np-pdf">${icon('download')}PDF</button><button type="button" class="btn btn-sm" data-act="np-csv">${icon('download')}CSV</button></div>`)}<div class="pnl" id="np-pn">${npPanel(c)}</div></section></div>
      <section aria-labelledby="np-m">${secH('np-m', '어느 원료에서 왔나')}<div class="pnl" id="np-mx">${npMx(c)}</div></section><p class="sr" role="status" id="np-st"></p>
      <footer class="xs"><h2 class="sr">자료 출처</h2><ul><li><span class="stg ${npDb.err ? 's-wait' : 's-done'}"><i aria-hidden="true"></i>${dcOut(NP_SRC, 'FSANZ 원료 1,500종')}</span><span class="sub">${npDb.err ? '지금 열리지 않습니다' : npDb.by ? `${esc(npDb.v)}년 판, 100g당 값` : '받는 중'}</span></li><li><span class="stg s-done"><i aria-hidden="true"></i>${dcOut(NP_STD, '식품기준코드 1.2.8')}</span><span class="sub">2026-04-30 판</span></li><li><span class="stg s-done"><i aria-hidden="true"></i><a class="link" href="#/export/customs/label/AU">라벨에 더 적을 것</a></span><span class="sub">알레르기, 원산지, 날짜</span></li></ul></footer>`;
  }
  const npSum = (c) => (c.r ? `합계 <b>${dec1(c.r.g)}g</b>${c.noG.length ? ` · 양이 빈 원료 ${c.noG.length}개` : ''}` : '');
  // 글자를 치는 동안에는 칸을 두고 결과만 바꿉니다
  function npOut() {
    const s = npState(), c = npCalc(); if (!$('#np-top')) return;
    $('#np-top').innerHTML = npTop(c); $('#np-pn').innerHTML = npPanel(c); $('#np-mx').innerHTML = npMx(c); $('#np-sum').innerHTML = npSum(c);
    s.rows.forEach((r, i) => { const b = document.getElementById(`np-${r.id}-b`), o = document.getElementById(`np-${r.id}-on`); if (b) b.innerHTML = npShare(c, i); if (o) o.innerHTML = npOwnNote(r); });
  }
  /* 원료 찾기: 띄어 쓴 말이 모두 든 원료. 한국어 이름이 있는 것, 이름 앞에서 맞는 것부터 */
  function npFind(q) {
    const w = q.toLowerCase().split(/[\s,]+/).filter(Boolean); if (!w.length || !npDb.by) return [];
    const out = []; npDb.by.forEach((f) => { if (w.every((t) => f.q.includes(t))) { const ko = npKo(f.f); out.push([ko === w[0] ? 0 : ko.startsWith(w[0]) ? 1 : NP_KO[f.f] ? 2 : f.en.toLowerCase().startsWith(w[0]) ? 3 : 4, f]); } });
    return out.sort((a, b) => a[0] - b[0] || a[1].en.length - b[1].en.length).slice(0, 8).map((v) => v[1]);
  }
  const npBox = (i) => i && i.closest('.np-q') && i.closest('.np-q').querySelector('.np-l');
  function npClose(i) { const l = npBox(i); if (!l) return; l.hidden = true; i.setAttribute('aria-expanded', 'false'); i.removeAttribute('aria-activedescendant'); }
  function npOpen(i) {
    const l = npBox(i), q = i.value.trim(), id = i.id.split('-')[1]; if (!l) return; if (!q) { npClose(i); return; }
    const r = npFind(q);
    l.innerHTML = r.map((f, n) => `<li role="option" id="np-o${id}-${n}" data-f="${f.f}" aria-selected="${n === 0}"><b>${esc(npKo(f.f) || f.en)}</b>${npKo(f.f) ? `<small lang="en">${esc(f.en)}</small>` : ''}<span>${fmt(Math.round(f.v[0]))}kJ, 나트륨 ${fmt(Math.round(f.v[6]))}mg</span></li>`).join('') || `<li class="np-no" role="presentation">${npDb.by ? `<span>맞는 원료가 없습니다. 영어 이름으로 찾거나 값을 직접 넣으세요.</span><button type="button" class="btn btn-sm" data-act="np-toown" data-id="${id}">‘${esc(q.slice(0, 20))}’ 값 직접 넣기</button>` : npDb.err ? '<span>원료 자료를 받지 못했습니다.</span>' : '<span><span class="spin"></span> 원료 자료를 받는 중</span>'}</li>`;
    l.hidden = false; i.setAttribute('aria-expanded', 'true'); if (r.length) i.setAttribute('aria-activedescendant', `np-o${id}-0`); else i.removeAttribute('aria-activedescendant');
  }
  function npPick(id, f) { const s = npState(), r = s.rows.find((v) => v.id === id); if (!r || !npDb.by.has(f)) return; r.f = f; r.n = ''; r.own = null; s.ex = false; npSave(); exDraw(); const g = document.getElementById(`np-${id}-g`); if (g) { g.focus(); g.select(); } }
  document.addEventListener('input', (e) => {
    const t = e.target, d = t.dataset || {}, li = t.closest && t.closest('.np-r'), s = li || d.nx ? npState() : null; if (!s) return;
    if (li) {
      const r = s.rows.find((v) => String(v.id) === li.dataset.np); if (!r) return;
      if (d.o) r.own[d.o] = t.value; else if (d.k === 'g') r.g = t.value; else r.n = t.value;
      if (d.k === 'q') { npOpen(t); npSave(); return; } s.ex = false;
    } else s[d.nx] = t.value;
    if (d.k !== 'n') { if (npBad(t.value)) t.setAttribute('aria-invalid', 'true'); else t.removeAttribute('aria-invalid'); }
    npSave(); npOut();
  });
  document.addEventListener('keydown', (e) => {
    const i = e.target, l = i.dataset && i.dataset.k === 'q' ? npBox(i) : null; if (!l || e.isComposing) return;
    const it = [...l.querySelectorAll('[role="option"]')], at = it.findIndex((v) => v.getAttribute('aria-selected') === 'true');
    if (e.key === 'Escape' && !l.hidden) { e.preventDefault(); e.stopPropagation(); npClose(i); } else if (e.key === 'Enter') { e.preventDefault(); if (!l.hidden && at >= 0) npPick(Number(i.id.split('-')[1]), Number(it[at].dataset.f)); } else if ((e.key === 'ArrowDown' || e.key === 'ArrowUp') && i.value.trim()) {
      e.preventDefault(); if (l.hidden) { npOpen(i); return; } if (!it.length) return;
      const n = (at + (e.key === 'ArrowDown' ? 1 : it.length - 1)) % it.length; it.forEach((v, k) => v.setAttribute('aria-selected', k === n)); it[n].scrollIntoView({block: 'nearest'}); i.setAttribute('aria-activedescendant', it[n].id);
    }
  });
  document.addEventListener('mousedown', (e) => { const o = e.target.closest && e.target.closest('.np-l'); if (o) e.preventDefault(); });
  document.addEventListener('click', (e) => { const o = e.target.closest && e.target.closest('.np-l [role="option"]'); if (o) npPick(Number(o.closest('.np-r').dataset.np), Number(o.dataset.f)); });
  document.addEventListener('focusin', (e) => { if (e.target.dataset && e.target.dataset.k === 'q' && e.target.closest('.np-r') && e.target.value.trim()) npOpen(e.target); });
  document.addEventListener('focusout', (e) => { if (e.target.dataset && e.target.dataset.k === 'q' && e.target.closest('.np-r')) npClose(e.target); });
  // 지어낸 배합. 실제 제품의 배합비를 넣지 마세요(공개 저장소)
  const NP_EX = {rows: [{f: 4007, g: '700'}, {f: 3988, g: '150'}, {f: 8831, g: '80'}, {f: 8976, g: '35'}, {f: 7879, g: '20'}, {f: 247, g: '10'}, {f: 6618, g: '5'}], serve: '50', pack: '1000', water: '150', wet: 0, ex: true};
  const npEmpty = () => { const s = npState(); return !s.rows.some((r) => r.f || r.own || r.n.trim() || r.g.trim()); };
  function npAct(k, d) {
    const s = npState(), x = exState(), at = s.rows.findIndex((r) => r.id === Number(d.id)); let to = '';
    if (k === 'np-load') { npLoad(true); exDraw(); return; }
    if (/^np-(copy|png|pdf|csv|npc)$/.test(k)) { npExport(k); return; }
    if (k === 'np-add') { const r = npNew(s.seq++); s.rows.push(r); to = `np-${r.id}-n`; }
    if (k === 'np-own' || k === 'np-toown') { const own = Object.fromEntries(NP_OWN.map(([v]) => [v, ''])), blank = at < 0 ? s.rows.find((r) => !r.f && !r.own && !r.n.trim() && !r.g.trim()) : s.rows[at], r = blank || npNew(s.seq++); if (!blank) s.rows.push(r); r.own = own; s.ex = false; to = `np-${r.id}-${r.n.trim() ? 'pro' : 'n'}`; }
    if (k === 'np-re') { if (at < 0) return; s.rows[at].n = ''; s.rows[at].f = 0; s.ex = false; to = `np-${s.rows[at].id}-n`; }
    if (k === 'np-del') { if (at < 0 || s.rows.length < 2) return; s.rows.splice(at, 1); s.ex = false; const n = s.rows[Math.min(at, s.rows.length - 1)]; to = `np-${n.id}-g`; }
    if (k === 'np-wet') { s.wet = Number(d.k); to = `np-wet-${d.k}`; }
    if (k === 'np-di') { s.di = d.k === '1'; to = `np-di-${d.k}`; }
    if (k === 'np-ex' || k === 'np-clear') {
      const old = store.get('lkp-nip'), had = !npEmpty() && !s.ex; store.set('lkp-nip', k === 'np-ex' ? JSON.stringify(NP_EX) : ''); x.np = null; npState(); npSave(); to = k === 'np-ex' ? 'np-ex' : `np-${npState().rows[0].id}-n`;
      toast(k === 'np-ex' ? '지어낸 배합으로 채웠습니다' : '배합비를 지웠습니다', false, had ? {label: '되돌리기', fn: () => { store.set('lkp-nip', old); x.np = null; if (S.page === 'export' && x.nip) exDraw(); }} : undefined);
    }
    npSave(); exDraw(); const el = document.getElementById(to); if (el) el.focus({preventScroll: k === 'np-ex'});
  }
  const npCredit = () => `Draft calculated from ingredient data${npState().rows.some((r) => r.f) ? `. Ingredient data (C) Food Standards Australia New Zealand ${npDb.v || '2026'}, CC BY 4.0` : ''}. Not a laboratory analysis.`;
  function npExport(k) {
    const c = npCalc(), l = npLabel(c); if (!c.r || !c.r.per) { toast(c.r ? '1회분 무게를 넣으면 내보낼 수 있습니다' : '원료와 양을 먼저 넣어 주세요', true); return; }
    if (c.miss.length) { toast(`${npName(c.miss[0])}의 값이 빠져 있습니다. 채우거나 지운 뒤 내보내세요`, true); return; }
    if (k === 'np-npc') {
      const s = npState(), rows = s.rows.map((q) => ({f: q.own ? 0 : q.f, g: npVal(q.g) || 0, v: npVals(q), name: q.own ? npName(q) : (npFood(q) || {}).en})).filter((q) => q.g > 0 && q.v), seen = new Set();
      if (rows.some((q) => q.f && (seen.has(q.f) || !seen.add(q.f)))) { toast('같은 원료가 두 줄에 있습니다. 정부 계산기는 한 줄만 받으니 합친 뒤 받으세요', true); return; }
      lbSave(new Blob([P.npcBackup(rows, {title: `Label draft ${P.todayKST()}`, date: new Date().toDateString(), wc: c.r.wc, serve: c.r.serve, serves: c.r.serves})], {type: 'text/plain;charset=utf-8'}), `NPC-${P.todayKST()}-Backup.txt`); toast('배합비 파일을 저장했습니다. 배합비가 들어 있으니 밖으로 보내지 마세요'); return;
    }
    if (k === 'np-png' || k === 'np-pdf') { lbFile(P.nipLabel(l), k.slice(3), 'au-nip-draft', 'Nutrition Information', 0.75); return; }
    const day = P.todayKST(), plain = npHead(l), body = npBody(l), top = ['NUTRITION INFORMATION'].concat(l.serves ? [`Servings per package: ${l.serves}`] : [], [`Serving size: ${l.size.join(' ')}`]), foot = (l.di ? [NP_FOOT] : []).concat([npCredit()]);
    if (k === 'np-copy') { copy(top.concat([plain.join('\t')], body.map((r) => r.join('\t')), foot).join('\n'), '영양정보표를 복사했습니다'); return; }
    if (k === 'np-csv') { const r = c.r; exDown(top.map((t) => [t]).concat([[], plain], body, [[]], foot.map((t) => [t]), [[], ['원료', '양(g)', '배합비(%)'].concat(P.NIP.map((d) => `${d.ko}에 보탠 몫(%)`))], npState().rows.map((v, i) => ({v, i})).filter((q) => r.w[q.i]).sort((a, b) => r.w[b.i] - r.w[a.i]).map(({v, i}) => [npName(v), npVal(v.g), (100 * r.w[i]).toFixed(2)].concat(r.from[i].map((t) => (100 * t).toFixed(1))))), `au-nip-draft-${day}.csv`); toast('CSV로 내보냈습니다. 배합비가 들어 있으니 밖으로 보낼 때 살펴 주세요'); return; }
  }
  /* 영양정보표 끝 */

  /* ---------- 파일로 저장. 영양정보표 그림은 이 브라우저 안에서만 만듭니다 ---------- */
  function lbSave(blob, name) { const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 5000); }
  function lbFile(L, kind, name, alt, scale) {
    const file = `${name}-${P.todayKST()}.${kind}`;
    if (kind === 'pdf') { const s = P.labelPdf(L, scale); lbSave(new Blob([Uint8Array.from(s, (c) => c.charCodeAt(0) & 255)], {type: 'application/pdf'}), file); toast('PDF로 저장했습니다'); return; }
    const u = URL.createObjectURL(new Blob([P.labelSvg(L, alt)], {type: 'image/svg+xml'})), i = new Image(), bad = () => { URL.revokeObjectURL(u); toast('그림을 만들지 못했습니다. PDF로 받아 보세요', true); };
    i.onload = () => { const k = 4, cv = document.createElement('canvas'); cv.width = L.W * k; cv.height = L.H * k; cv.getContext('2d').drawImage(i, 0, 0, cv.width, cv.height); URL.revokeObjectURL(u); cv.toBlob((b) => { if (!b) { bad(); return; } lbSave(b, file); toast('PNG로 저장했습니다'); }, 'image/png'); };
    i.onerror = bad; i.src = u;
  }

  /* ---------- 홍콩·대만·사우디 영양성분표 만들기 (#/export/customs/label/tools/HK|TW|SA) ----------
     계산과 그림은 pipeline.js(govNums, govText, govLabel). 글자는 assets/label/nip-font.json 의 윤곽선이라 글꼴이 없어도 같게 나옴. 넣은 값은 이 브라우저에만 둠(lkp-gov)
     LA_TL: 정부 도구와 규정 주소. 홍콩·사우디는 도구가 낸 결과와, 대만은 가입해야 열리는 도구 대신 규정과 문답집의 서식과 맞춤(2026-12-23) */
  const LA_TL = [
    {k: 'HK', n: '홍콩', by: '홍콩 식품안전센터', u: 'https://www.cfs.gov.hk/english/programme/programme_nifl/nlc-intro.html', un: '정부 계산기', same: '숫자, 문구, 줄 순서를 정부 계산기 결과와 맞췄습니다.', law: 'https://www.cfs.gov.hk/english/food_leg/files/nl_technical_guidance_e.pdf'},
    {k: 'TW', n: '대만', by: '대만 식품약물관리서', u: 'https://foodlabel.fda.gov.tw/FdaFrontEndApp/', un: '정부 서식 도구(회원가입)', same: '표 모양, 문구, 반올림을 식약서 예시 서식과 지금 규정에 맞췄습니다.', law: 'https://www.mohw.gov.tw/dl-78107-d363d71f-fd13-42e4-bfcc-5ad5f8ff003f.html', qa: 'https://www.fda.gov.tw/tc/includes/GetFile.ashx?id=f637914260682030864', br: 'https://www.fda.gov.tw/tc/includes/GetFile.ashx?id=f638255606792819690&type=4'},
    {k: 'SA', n: '사우디', by: '사우디 식약청', u: 'https://www.sfda.gov.sa/en/calculators/foodlabeling-calculator', ar: 'https://www.sfda.gov.sa/ar/calculators/foodlabeling-calculator', un: '정부 계산기', same: '문구, 줄 순서, 하루 기준치는 정부 계산기와, 반올림은 GSO 2233 초안의 표와 맞췄습니다.', law: 'https://apps.fas.usda.gov/newgainapi/api/Report/DownloadReportByFileName?fileName=FAIRS+Country+Report+Annual_Riyadh_Saudi+Arabia_SA2025-0013.pdf'},
    {k: 'AU', n: '호주·뉴질랜드', own: [['영양정보표', '#/export/au/nip', '배합비를 넣으면 정부 계산기와 같은 표가 나옵니다.', '영양정보표 만들기'], ['원산지 라벨', '#/export/au/origin', '정부 도구가 만든 원본 PNG와 PDF를 바로 받습니다.', '원산지 라벨 받기']]}
  ];
  const GN_K = Object.keys(P.GOV_F), gnFont = {}, GN_B = ['pro', 'fat', 'sat', 'carb', 'sug', 'na']; // GN_B: 두 칸 이상이 채워 준 값 그대로면 ‘지어낸 예시’·‘배합비로 계산’ 표시를 남김
  // 지어낸 값. 실제 제품의 값을 넣지 마세요(공개 저장소)
  const GN_EX = {v: {kcal: '', pro: '8.4', fat: '1.6', sat: '0.4', trans: '0', chol: '0', carb: '76.2', fib: '3.1', sug: '6.5', add: '4', na: '920'}, serve: '50', pack: '500', cb: 't'};
  const GN_O = {
    HK: {lang: ['표 언어', [['B', '영어 + 중국어'], ['E', '영어'], ['C', '중국어']]], col: ['칸', [['1', '100g당'], ['2', '100g + 1회분'], ['3', '1회분당']]], nrv: ['하루 기준치 %', [['0', '빼기'], ['1', '넣기']]], lin: ['모양', [['0', '표'], ['1', '한 줄로']]]},
    TW: {fm: ['칸', [['1', '1회분 + 100g'], ['2', '1회분 + 기준치 %']]], lin: ['모양', [['0', '표'], ['1', '한 줄로']]]},
    SA: {gap: ['줄 간격', [['g', '정부 계산기와 같게'], ['s', '좁게']]]}
  };
  function gnState() {
    const x = exState(); if (x.gn) return x.gn;
    let d = null; try { d = JSON.parse(store.get('lkp-gov')); } catch (e) { d = null; } const had = d && typeof d === 'object' && d.v && typeof d.v === 'object'; d = had ? d : {v: {}};
    const s = (v) => (typeof v === 'string' || typeof v === 'number' ? String(v).slice(0, 9) : ''), o = {v: Object.fromEntries(GN_K.map((k) => [k, s(d.v[k])])), serve: s(d.serve), pack: s(d.pack), cb: d.cb === 'a' ? 'a' : 't', fb: d.fb === true, src: d.src === 'ex' || d.src === 'np' ? d.src : '', base: d.base && typeof d.base === 'object' ? d.base : {}, had};
    Object.keys(GN_O).forEach((k) => { o[k] = {}; Object.keys(GN_O[k]).forEach((q) => { const l = GN_O[k][q][1].map((v) => v[0]), v = d[k] && d[k][q]; o[k][q] = l.includes(v) ? v : k === 'HK' && q === 'col' ? '2' : l[0]; }); });
    return (x.gn = o);
  }
  const gnSave = () => { const s = gnState(); s.had = true; store.set('lkp-gov', JSON.stringify(Object.assign({}, s, {had: undefined}))); };
  async function gnLoad(force) {
    if (gnFont.d || gnFont.busy || (gnFont.err && !force)) return; gnFont.busy = true; gnFont.err = false;
    try { const r = await fetch(LA_DIR + 'nip-font.json', {signal: AbortSignal.timeout(20000)}); if (!r.ok) throw new Error(String(r.status)); gnFont.d = await r.json(); } catch (e) { gnFont.err = true; }
    gnFont.busy = false; if (S.page === 'export' && exState().tools) gnOut();
    const h = $('#help'), k = h && h.open ? String(h.dataset.k || '') : ''; if (/^gn/.test(k)) { const b = h.querySelector('.dlg-b'), y = b.scrollTop; b.innerHTML = gnGuide(k.slice(2)); b.scrollTop = y; } // 도움말을 먼저 열었으면 그림을 채움
  }
  // 영양정보표 배합비로 셈한, 팔 때 상태의 값. 탄수화물은 식이섬유를 뺀 값이고 트랜스지방·콜레스테롤·식이섬유·첨가당은 원료 자료에 없음
  function gnNp() {
    const s = npState(), c = npCalc(), r = c.r; if (!r || c.miss.length) return null;
    const v = r.mix.map((q) => (s.wet === 2 ? (q * 100) / (100 + r.wc) : q)), n = (q, d) => String(Number(q.toFixed(d)));
    return {v: {pro: n(v[1], 2), fat: n(v[2], 2), sat: n(v[3], 2), carb: n(v[4], 2), sug: n(v[5], 2), na: n(v[6], 1)}, serve: s.serve, pack: s.pack, ex: s.ex};
  }
  function gnFill(q) { const s = gnState(); Object.assign(s.v, q.v); s.v.kcal = ''; s.cb = 'a'; if (npVal(q.serve) > 0) s.serve = q.serve; if (npVal(q.pack) > 0) s.pack = q.pack; s.src = q.ex ? 'ex' : 'np'; s.base = Object.assign({}, s.v); }
  const gnBlank = (s) => !s.serve.trim() && !s.pack.trim() && GN_K.every((q) => !s.v[q].trim());
  const gnNm = (q) => (q === 'serve' ? '1회분' : q === 'pack' ? '한 봉지' : P.GOV_F[q][0]);
  function gnNow(k) {
    const s = gnState(), num = (t) => { const n = npVal(t); return n == null || Number.isNaN(n) ? null : n; }, fb = k !== 'SA' && s.fb, o = Object.assign({}, s[k], {fb, nrv: s[k].nrv === '1', lin: s[k].lin === '1', tall: s[k].gap === 'g'});
    const n = P.govNums(k, Object.fromEntries(GN_K.map((q) => [q, num(s.v[q])])), {cb: s.cb, serve: num(s.serve), pack: num(s.pack), fb});
    return {s, k, o, n, need: (k === 'HK' && o.col === '1' ? [] : ['pack', 'serve'].filter((q) => !(num(s[q]) > 0))).concat(n.need), L: gnFont.d ? P.govLabel(n, o, gnFont.d) : null};
  }
  const gnRows = (k, s) => P.GOV[k].row.filter((q) => q !== 'fib').flatMap((q) => (q === 'carb' && (k === 'SA' || s.fb || (k === 'HK' ? s.cb === 't' : s.cb === 'a')) ? ['carb', 'fib'] : [q]));
  function gnForm(c) {
    const {k, s, n} = c, sub = P.GOV[k].sub, on = new Set(n.rows.map((r) => r.k));
    return gnRows(k, s).map((q) => {
      const [ko, u] = P.GOV_F[q], nm = P.GOV[k].n[q], alt = !on.has(q) ? '표에는 나오지 않음' : `<span lang="${k === 'HK' ? 'en' : k === 'TW' ? 'zh-Hant' : 'ar'}"${k === 'SA' ? ' dir="rtl"' : ''}>${k === 'HK' ? nm.join(' ') : nm.join(' … ')}</span>`;
      return `<li class="${sub.includes(q) || q === 'fib' ? 'sb' : ''}"><label for="gn-${q}"><b>${ko}</b><small>${alt}</small></label>${q === 'carb' ? `<div class="seg2" role="group" aria-label="탄수화물 값의 기준">${[['t', '식이섬유 포함'], ['a', '식이섬유 뺀 값']].map(([v, l]) => `<button type="button" id="gn-cb-${v}" data-act="gn-cb" data-v="${v}" aria-pressed="${s.cb === v}">${l}</button>`).join('')}</div>` : ''}<span class="np-g"><input type="text" inputmode="decimal" id="gn-${q}" data-gn="${q}" class="hm-in num" maxlength="9" autocomplete="off" value="${esc(s.v[q])}"${q === 'kcal' ? ` placeholder="${n.auto ? Math.round(n.x.kcal) : '자동'}"` : ''}${npBad(s.v[q]) ? ' aria-invalid="true"' : ''}><i>${u}</i></span></li>`;
    }).join('');
  }
  function gnOpts(c) {
    const {k, s} = c, inp = (q, l, ph) => `<label class="pq-o"><span>${l} <small>g</small></span><input type="text" inputmode="decimal" id="gn-${q}" data-gn="${q}" class="hm-in num" maxlength="9" autocomplete="off" placeholder="${ph}" value="${esc(s[q])}"${npBad(s[q]) ? ' aria-invalid="true"' : ''}></label>`;
    const seg = (q, l, list, on) => `<div class="pq-o${list.length > 2 ? ' gn-w' : ''}"><span>${l}</span><div class="seg2" role="group" aria-label="${l}">${list.map(([v, t]) => `<button type="button" id="gn-o-${q}-${v}" data-act="gn-o" data-k="${q}" data-v="${v}" aria-pressed="${v === on}">${t}</button>`).join('')}</div></div>`;
    const hint = c.o.lin ? `한 줄 모양은 포장 겉면을 모두 더해 ${k === 'HK' ? 200 : 100}cm²보다 작을 때만 쓸 수 있습니다.` : '';
    return `${inp('pack', '한 봉지', '1000')}${inp('serve', '1회분', '30')}${Object.keys(GN_O[k]).filter((q) => !(q === 'nrv' && c.o.lin)).map((q) => seg(q, ...GN_O[k][q], s[k][q])).join('')}${k === 'SA' ? '' : seg('fb', '식이섬유 줄', [['0', '빼기'], ['1', '넣기']], s.fb ? '1' : '0')}${hint ? `<p class="np-hint">${hint}</p>` : ''}`;
  }
  function gnPane(c) {
    const {k, s, n, L, need} = c, t = LA_TL.find((q) => q.k === k), blank = gnBlank(s), li = [];
    if (!L) return gnFont.err ? `<div class="la-al" role="alert">${icon('alert')}<p><b>글자 자료를 받지 못했습니다</b><span>인터넷 연결을 확인하고 다시 받아 주세요.</span></p><button type="button" class="btn btn-sm" data-act="gn-load">다시 받기</button></div>` : exQWait(5);
    const z = n.rows.filter((r) => r.z), auto = n.auto && !blank;
    if (z.length) li.push(`0으로 적은 값: ${z.map((r) => `${P.GOV_F[r.k][0]} ${n.x[r.k]}${P.GOV_F[r.k][1]}`).join(', ')}`);
    if (auto) li.push(`열량 ${Math.round(n.x.kcal)}kcal은 단백질 4, 지방 9, 탄수화물 4kcal로 계산했습니다.${k === 'TW' && s.fb ? ' 식이섬유는 2kcal입니다.' : ''}`);
    if (k === 'HK' && c.o.nrv && !c.o.lin && n.x.carb != null) { const w = c.o.col === '1' ? 100 : n.serve; if (w) li.push(`탄수화물 %는 정부 계산기처럼 300g으로 나눴습니다. 기술 지침의 식(275g)으로는 ${Math.round(((n.x.carb / 100) * w) / 2.75)}%입니다.`); }
    if (k === 'SA' && n.x.na > 5) li.push(`나트륨 %는 정부 계산기의 기준치 2,400mg으로 나눴습니다. 2025년판 초안의 2,000mg으로는 ${Math.round(Number(L.text.body.find((r) => r[0] === 'na')[2].split(' ')[0]) / 20)}%입니다. 어느 판인지 수입회사에 확인하세요.`);
    if (s.src === 'np') li.push('배합비로 계산한 값입니다. 인쇄하기 전에 시험성적서 값으로 바꾸세요.');
    const top = n.bad.length ? n.bad.map((q) => `<p class="og-need" role="status">${q}</p>`).join('') : blank ? '<p class="og-need gn-i">100g당 값을 넣으면 표가 채워집니다.</p>' : need.length ? `<p class="og-need" role="status"><b>${need.map(gnNm).join(', ')}</b> 값을 넣으면 내려받을 수 있습니다.</p>` : s.src === 'ex' ? '<p class="og-need" role="status"><b>지어낸 예시입니다.</b> 제품의 값으로 바꾸세요.</p>' : '';
    const mm = (v) => Math.round((v * L.scale * 25.4) / 72);
    return `${top}<div class="og-v gn-v">${P.labelSvg(L, `${t.n} 영양성분표. ${L.text.body.map((r) => `${P.GOV_F[r[0]][0]} ${r.slice(2).join(', ')}`).join('; ')}`)}</div>${li.length ? `<ul class="hp-u gn-n">${li.map((q) => `<li>${q}</li>`).join('')}</ul>` : ''}<p class="la-src">${t.same} 정부가 확인한 문서는 아닙니다. PDF 크기 ${mm(L.W)} × ${mm(L.H)}mm. ${dcOut(t.ar || t.u, t.un)}</p>`;
  }
  /* 정부 계산기에 옮겨 적기: 정부 화면의 칸 순서대로. 값을 누르면 복사됨. 대만 도구는 회원만 열 수 있어 칸을 확인하지 못해 넣지 않음 */
  const GN_IN = {name: ['원료 이름', '아무 이름이나'], amt: ['원료 양', ''], no: ['제품 번호', '표에는 나오지 않음'], serves: ['한 봉지의 횟수', ''], serve: ['1회분', ''], per: ['기준량', ''], lang: ['언어', ''], lin: ['모양', ''], nrv: ['하루 기준치 %', ''], round: ['반올림', '']};
  function gnTr(c) {
    const {k, s, n, o, need} = c, bad = n.bad.length || GN_K.concat('serve', 'pack').some((q) => npBad(q === 'serve' || q === 'pack' ? s[q] : s.v[q]));
    if (need.length || bad) return `<p class="nil">${gnBlank(s) ? '값을 넣으면' : bad ? '잘못 넣은 값을 고치면' : `<b>${need.map(gnNm).join(', ')}</b> 값까지 넣으면`} 정부 계산기의 칸 순서대로 여기에 정리됩니다.</p>`;
    const g = P.govSteps(n, o), all = g.put.concat(g.set), nm = (r) => (GN_IN[r.k] || [P.GOV_F[r.k][0], ''])[0], kbd = (t) => `<b class="gn-bt" lang="en">${t}</b>`, unit = (r) => (r.k === 'serve' || r.k === 'amt' ? 'g' : P.GOV_F[r.k] ? P.GOV_F[r.k][1] : '');
    const li = (r, i, no) => { const w = (GN_IN[r.k] || [])[1]; return `<li>${no ? `<i class="gn-no" aria-hidden="true">${i + 1}</i>` : ''}<div><b>${nm(r)}</b><small>${r.ar ? `<span lang="ar" dir="rtl">${r.ar}</span>` : r.pick ? '' : `<span lang="en">${r.en}</span>`}${w ? `${r.pick ? '' : ' · '}${w}` : ''}</small></div>${r.pick ? `<span class="gn-pk" lang="en">${r.en}</span>` : `<button type="button" class="gn-cp${r.fix ? ' fx' : ''}" id="gn-cp-${r.k}" data-act="gn-cp" data-k="${r.k}" data-v="${esc(r.t)}" aria-label="${nm(r)} ${r.fix ? `${esc(r.v)} 대신 ` : ''}${esc(r.t)} 복사">${r.fix ? `<s>${esc(r.v)}</s>` : ''}<span>${esc(r.t)}</span><small>${unit(r)}</small>${icon('copy')}</button>`}</li>`; };
    const ol = (l, no) => `<ol class="gn-ls${no ? ' tw' : ''}">${l.map((r, i) => li(r, i, no)).join('')}</ol>`, st = (i, t, h) => `<li><h3><i class="dq-n">${i}</i>${t}</h3>${h}</li>`, fix = all.filter((r) => r.fix), zero = fix.filter((r) => Number(r.t) === 0);
    const al = !fix.length ? '' : `<div class="la-al" role="status">${icon('alert')}<p>${k === 'HK' ? '<b>정부 계산기는 1회분을 0.1g 단위까지만 받습니다</b><span>1회분당 값이 이 화면의 표와 조금 다를 수 있습니다.</span>' : `<b>사우디 정부 계산기는 소수를 받지 않습니다</b><span>주황색 칸은 정수로 바꾼 값이라 정부 표의 숫자가 이 화면의 표와 달라집니다.${zero.length ? ` ${zero.map((r) => `${nm(r)} ${esc(r.v)}${unit(r)}`).join(', ')}은 0으로 나옵니다.` : ''} 쓰기 전에 수입회사에 확인하세요.</span>`}</p></div>`;
    const ex = s.src === 'ex' ? '<p class="og-need" role="status"><b>지어낸 예시입니다.</b> 제품의 값으로 바꾼 뒤 옮겨 적으세요.</p>' : '';
    if (k === 'HK') return `${ex}${al}<ol class="gn-st">${st(1, '영양소 고르기', `<p>약관에 동의하면 새 창이 열립니다.</p><p>${g.fib ? '<b lang="en">Dietary Fibre (g)</b>를 더 고르고, 나머지는 그대로 둡니다.' : '처음에 골라져 있는 그대로 둡니다.'}</p><p>${kbd('Submit')} ${kbd('Confirm')}</p>`)}${st(2, '값 넣기', `<p>${kbd('Add Ingredient(s)')}를 누르고 100g당 값을 넣습니다.</p>${ol(g.put)}<p>${kbd('Submit')} ${kbd('Next Step')}</p>`)}${st(3, '표 모양 고르기', `${ol(g.set)}<p>${kbd('To View')}를 누르면 표가 새 창에 나옵니다. Ctrl+P에서 PDF로 저장합니다.</p>`)}</ol>`;
    return `${ex}${al}<ol class="gn-st sa">${st(1, '값 넣기', `<p>아랍어 화면이라 오른쪽 위부터 왼쪽으로 채웁니다. 영양소마다 옆에 있는 회색 칸(기준치)은 비워 둡니다.</p>${ol(g.put, true)}`)}${st(2, '표 만들기', `<p>아래쪽 초록색 <b class="gn-bt" lang="ar">احسب</b> (계산) 단추를 누르면 표가 그 밑에 나옵니다. 표는 화면 캡처(Win+Shift+S)로 저장합니다.</p><p>영어 화면에서 만들면 표에 영어가 섞여 나오니 아랍어 화면을 쓰세요.</p>`)}</ol>`;
  }
  function laToolHtml(k) {
    const t = LA_TL.find((q) => q.k === k) || LA_TL[0], pick = `<div class="seg2" role="group" aria-label="나라 고르기">${LA_TL.map((q) => `<button type="button" id="ex-la-tl-${q.k}" data-act="ex-la-tl" data-k="${q.k}" aria-pressed="${q === t}">${q.n}</button>`).join('')}</div>`, top = `<div class="gn-top">${pick}</div>`;
    if (t.own) return `${top}<section aria-label="호주와 뉴질랜드 도구" class="tl"><div class="tl-w">${t.own.map(([a, u, d, b]) => `<div class="pnl pad tl-o"><b>${a}</b><p>${d}</p><a class="btn btn-sm btn-primary" href="${u}">${b}</a></div>`).join('')}</div></section>`;
    const s = gnState(); if (!s.had && gnBlank(s)) { const q = gnNp(); if (q) { gnFill(q); gnSave(); } }
    const c = gnNow(t.k), np = gnNp(), b = (a, l, i) => `<button type="button" class="btn btn-sm" data-act="gn-${a}">${icon(i || 'download')}${l}</button>`;
    return `${top}<div class="np-2 gn"><div class="hg-side"><section aria-labelledby="gn-h">${secH('gn-h', '100g당 값', `<span class="gn-a">${np ? '<button type="button" class="link" data-act="gn-np">배합비에서 가져오기</button>' : ''}<button type="button" class="link" data-act="gn-ex" id="gn-ex">예시로 채워 보기</button><button type="button" class="link" data-act="gn-clear" id="gn-clear">모두 지우기</button></span>`)}<form class="pnl" id="ex-gn" autocomplete="off"><ul class="gn-u">${gnForm(c)}</ul></form></section>
      <section aria-labelledby="gn-s">${secH('gn-s', '제품과 표 모양')}<div class="pnl pad np-s">${gnOpts(c)}</div></section></div>
      <section class="np-lb" aria-labelledby="gn-lh">${secT('gn-lh', `${t.n} 영양성분표`, 'gn' + t.k, `<div class="xt-a">${b('copy', '글자', 'copy')}${b('png', 'PNG')}${b('pdf', 'PDF')}</div>`)}<div class="pnl" id="gn-pv">${gnPane(c)}</div></section></div>${t.k === 'TW' ? '' : `<section class="gn-tr" aria-labelledby="gn-th">${secH('gn-th', '정부 계산기에 옮겨 적기', `<span class="gn-a">${dcOut(t.ar || t.u, `${t.n} 계산기 열기`)}</span>`)}<div class="pnl" id="gn-tr">${gnTr(c)}</div></section>`}`;
  }
  // 글자를 치는 동안에는 칸을 두고 표만 바꿉니다
  function gnOut() {
    const v = $('#gn-pv'); if (!v) return; const c = gnNow(exState().tl), i = document.getElementById('gn-kcal'); v.innerHTML = gnPane(c); const r = $('#gn-tr'); if (r) r.innerHTML = gnTr(c); if (i) i.placeholder = c.n.auto ? String(Math.round(c.n.x.kcal)) : '자동';
  }
  document.addEventListener('input', (e) => {
    const t = e.target, q = t.dataset && t.dataset.gn; if (!q) return; const s = gnState(); if (q === 'serve' || q === 'pack') s[q] = t.value; else s.v[q] = t.value;
    if (s.src && GN_B.filter((b) => s.v[b] === s.base[b]).length < 2) s.src = ''; if (npBad(t.value)) t.setAttribute('aria-invalid', 'true'); else t.removeAttribute('aria-invalid'); gnSave(); gnOut();
  });
  document.addEventListener('submit', (e) => { if (e.target.id === 'ex-gn') e.preventDefault(); });
  function gnAct(a, d) {
    const s = gnState(), k = exState().tl; let to = '';
    if (a === 'gn-load') { gnLoad(true); gnOut(); return; }
    if (/^gn-(copy|png|pdf)$/.test(a)) { gnExport(a.slice(3)); return; }
    if (a === 'gn-cp') { const b = document.getElementById('gn-cp-' + d.k); copy(d.v, `${(GN_IN[d.k] || P.GOV_F[d.k])[0]} ${d.v} 복사했습니다`); if (b) b.classList.add('on'); return; }
    if (a === 'gn-cb') { s.cb = d.v === 'a' ? 'a' : 't'; to = 'gn-cb-' + s.cb; }
    if (a === 'gn-o') { if (d.k === 'fb') s.fb = d.v === '1'; else if (GN_O[k] && GN_O[k][d.k]) s[k][d.k] = d.v; to = `gn-o-${d.k}-${d.v}`; }
    if (a === 'gn-ex' || a === 'gn-np' || a === 'gn-clear') {
      const old = JSON.stringify({v: s.v, serve: s.serve, pack: s.pack, cb: s.cb, src: s.src, base: s.base}), had = !gnBlank(s) && s.src !== 'ex';
      if (a === 'gn-ex') Object.assign(s, JSON.parse(JSON.stringify(GN_EX)), {src: 'ex', base: Object.assign({}, GN_EX.v)}); else if (a === 'gn-clear') Object.assign(s, {v: Object.fromEntries(GN_K.map((q) => [q, ''])), serve: '', pack: '', src: ''}); else { const q = gnNp(); if (!q) return; gnFill(q); }
      to = a === 'gn-clear' ? 'gn-pro' : 'gn-ex'; toast(a === 'gn-ex' ? '지어낸 값으로 채웠습니다' : a === 'gn-np' ? '배합비로 계산한 값을 가져왔습니다' : '값을 지웠습니다', false, had ? {label: '되돌리기', fn: () => { Object.assign(gnState(), JSON.parse(old)); gnSave(); if (S.page === 'export' && exState().tools) exDraw(); }} : undefined);
    }
    gnSave(); exDraw(); const el = document.getElementById(to); if (el) el.focus({preventScroll: true});
  }
  function gnExport(kind) {
    const c = gnNow(exState().tl), {L, n, need, s} = c, t = LA_TL.find((q) => q.k === c.k);
    if (!L) { toast('글자 자료를 받는 중입니다', true); return; }
    if (need.length) { toast(`${need.map(gnNm).join(', ')} 값을 먼저 넣어 주세요`, true); const el = document.getElementById('gn-' + need[0]); if (el) el.focus(); return; }
    if (n.bad.length || GN_K.concat('serve', 'pack').some((q) => npBad(q === 'serve' || q === 'pack' ? s[q] : s.v[q]))) { toast(n.bad[0] || '숫자가 아닌 값이 있습니다', true); return; }
    const T = L.text; if (kind === 'copy') { copy((L.line ? [T.title, L.line] : [T.title].concat(T.head, T.cols.length ? [''].concat(T.cols.map((q) => q.join(' '))).join('\t') : [], T.body.map((r) => r.slice(1).join('\t')), T.foot)).join('\n').replace(/~/g, ''), '표의 글자를 복사했습니다'); return; }
    lbFile(L, kind, `${{HK: 'hongkong', TW: 'taiwan', SA: 'saudi'}[c.k]}-nutrition-label${s.src === 'ex' ? '-example' : ''}`, `${t.n} 영양성분표`, L.scale);
  }
  /* 영양성분표 만들기 끝 */

  /* ---------- 영양성분표 도움말: 규정을 그림과 우리말로 ----------
     HK: 식품안전센터 Technical Guidance Notes on Nutrition Labelling and Nutrition Claims. 저작권이 정부에 있어 원문을 옮기지 않고 우리말로 요약하고 쪽 번호를 붙임
     TW: 包裝食品營養標示應遵行事項(2022-06-23 개정, 2024-07-01 시행), 문답집, 식약서 설명 자료(그림은 政府資料開放授權條款第1版, fda.gov.tw/Tc/opendata.aspx)
     SA: 시행 판의 최종본(GSO 2233:2021, :2025)은 유료라 받지 못함. WTO 에 통보된 최종 초안(2018)과 사우디 의견 수렴본(2024)에서 같은 항목, 정부 계산기의 셈, 미국 농무부 보고서 SA2025-0013 으로 정리 */
  const GN_GSO = {w: 'https://members.wto.org/crnattachments/2018/TBT/SAU/18_5864_00_e.pdf', d: 'https://istitlaa.scbc.gov.sa/ar/health/sfda/requirementsnutritionallabeling/Documents/%D8%A7%D8%B4%D8%AA%D8%B1%D8%A7%D8%B7%D8%A7%D8%AA%20%D8%A7%D9%84%D8%A8%D9%8A%D8%A7%D9%86%D8%A7%D8%AA%20%D8%A7%D9%84%D8%AA%D8%BA%D8%B0%D9%88%D9%8A%D8%A9%20%D8%B9%D9%84%D9%89%20%D8%A7%D9%84%D8%A8%D8%B7%D8%A7%D9%82%D8%A9.pdf', s: 'https://www.gso.org.sa/store/standards/GSO:948492/GSO%202233:2025?lang=en'};
  const gnEx = (k, o) => { const v = Object.fromEntries(GN_K.map((q) => [q, npVal(GN_EX.v[q])])); return gnFont.d ? P.govLabel(P.govNums(k, v, {cb: 't', serve: 50, pack: 500, fb: !!o.fb}), o, gnFont.d) : null; };
  const gnWait = () => `<small>${gnFont.err ? '그림을 받지 못했습니다. 화면에서 다시 받기를 누르세요.' : '그림을 받는 중'}</small>`;
  const gnFig = (k, o, alt, cap) => { const L = gnEx(k, o); return `<figure><span class="gd-i gn-i2">${L ? P.labelSvg(L, alt) : gnWait()}</span><figcaption>${cap}</figcaption></figure>`; };
  const gnPin = (k, o, alt, l) => { const L = gnEx(k, o), no = (i) => `<i class="dq-n">${i + 1}</i>`; return `<div class="gn-g"><figure><span class="la-im"${L ? ` style="max-width:${L.W + 34}px"` : ''}>${L ? P.labelSvg(L, alt) + l.map((q, i) => `<span class="la-pin" style="top:${((100 * (Array.isArray(q[0]) ? (L.at[q[0][0]] + L.at[q[0][1]]) / 2 : L.at[q[0]])) / L.H).toFixed(1)}%">${no(i)}</span>`).join('') : gnWait()}</span></figure><ol class="dq-o">${l.map((q, i) => `<li>${no(i)}<div><b>${q[1]}</b><p>${q[2]}</p></div></li>`).join('')}</ol></div>`; };
  const gnUl = (l) => `<ul class="hp-u">${l.map((v) => `<li>${v}</li>`).join('')}</ul>`;
  const GN_GD = {
    HK: {top: '열량과 영양소 7가지를 영어나 중국어로 적습니다. 한 해 3만 개까지만 팔 제품은 신청해서 면제받을 수 있습니다.', src: (n) => [LA_TL[0].law + '#page=' + n, n + '쪽'], s: () => [
      {k: 'read', n: '표 읽기', t: '표에 들어가는 것', p: [7, 9, 13], h: gnPin('HK', {lang: 'E', col: '2', nrv: true}, '번호를 붙인 홍콩 영양성분표 예시', [['title', '제목', 'Nutrition Information, Nutrition Label, Nutrition Facts 같은 제목을 답니다.'], ['head', '횟수와 1회분', '1회분당 값을 적으면 한 봉지의 횟수와 1회분 무게를 꼭 밝힙니다.'], ['cols', '기준량', '100g당, 1회분당, 한 봉지당(1회분 포장) 가운데 하나는 꼭 적습니다. % 칸은 선택입니다.'], ['kcal', '열량', 'kcal이나 kJ로 적습니다.'], ['fat', '지방', '포화지방과 트랜스지방까지 셋을 모두 적습니다. 지방을 강조한 제품은 콜레스테롤도 적습니다.'], ['carb', '탄수화물', '그냥 Carbohydrates라고 쓰면 식이섬유를 뺀 값입니다. Total로 쓰면 식이섬유도 함께 적어야 합니다.'], ['na', '나트륨', 'mg으로 적습니다. 단백질과 당류까지 더하면 꼭 적는 영양소가 7가지입니다.']])},
      {k: 'zero', n: '0 표시', t: '0으로 적는 기준', p: [12, 13], h: hpTb('0으로 적는 기준', ['100g당', '이 값 이하면 0', '예시'], [['열량', '4kcal (17kJ)', '3.8kcal → 0'], ['단백질·지방·탄수화물·당류', '0.5g', '0.45g → 0'], ['포화지방', '0.5g', '0.4g → 0'], ['트랜스지방', '0.3g', '0.2g → 0'], ['나트륨', '5mg', '4.3mg → 0'], ['식이섬유 / 콜레스테롤', '1.0g / 5mg', '0.9g → 0']]) + gnUl(['1회분당 칸도 100g당 값으로 판단합니다. 100g당 0이면 1회분도 %도 0입니다.'])},
      {k: 'round', n: '반올림', t: '숫자 맞추는 법', p: [9, 12, 13], h: hpTb('단위와 반올림', ['영양소', '단위', '자리'], [['열량', 'kcal 또는 kJ', '정수'], ['단백질·지방·탄수화물·당류', 'g', '소수 첫째 자리'], ['나트륨·콜레스테롤', 'mg', '정수'], ['하루 기준치 %', '%', '정수']]) + gnUl(['‘3g 이상’이나 ‘0.5mg 미만’ 같은 범위로는 적을 수 없습니다.', '숫자는 아라비아 숫자로 써도 됩니다.'])},
      {k: 'nrv', n: '하루 기준치', t: '하루 기준치 (% 칸을 넣을 때)', p: [10, 11, 12], h: hpTb('중국 영양 기준치', ['영양소', '기준치'], [['열량', '2,000kcal'], ['단백질', '60g'], ['지방', '60g'], ['포화지방', '20g'], ['탄수화물', '300g'], ['식이섬유', '25g'], ['나트륨', '2,000mg']]) + gnUl(['트랜스지방과 당류에는 기준치가 없어 표에 -- 로 나옵니다.', '지침 19항은 식이섬유를 뺀 탄수화물을 275g(300 - 25)으로 나누라고 합니다. 정부 계산기는 300g으로 나누며, 이 화면은 계산기를 따릅니다.'])},
      {k: 'form', n: '모양', t: '표 모양과 언어', p: [13, 14], h: `<div class="gd-f gd-2">${gnFig('HK', {lang: 'B', col: '1'}, '영어와 중국어를 함께 쓴 표', '<b>표</b>기본 모양. 포장에 영어와 중국어를 함께 쓰면 표도 두 언어로')}${gnFig('HK', {lang: 'E', col: '1', lin: true}, '한 줄로 이어 쓴 영양성분', '<b>한 줄로</b>겉면을 모두 더해 200cm²보다 작은 포장만')}</div>${gnUl(['포장에서 눈에 잘 띄는 곳에 둡니다.', '중국어는 번체와 간체 모두 됩니다.', '영양소 순서는 법으로 정해져 있지 않지만, 지방 아래 포화·트랜스, 탄수화물 아래 당류 순서를 권합니다.'])}`},
      {k: 'free', n: '면제', t: '표를 넣지 않아도 되는 식품', p: [27, 29, 50], h: gnUl(['겉면을 모두 더해 100cm²보다 작은 포장', '다른 원료를 넣지 않은 과일과 채소(말린 것 포함)', '열량과 영양소가 모두 0 기준 아래인 식품', '한 해 판매량이 3만 개를 넘지 않는 제품. 자동이 아니라 신청해서 허가를 받습니다.']) + `<div class="gn-c"><b>3만 개 면제 신청</b>${gnUl(['수입 제품은 홍콩 수입회사가 제품마다 신청합니다.', '수수료는 처음 HK$345, 해마다 갱신 HK$335로 안내돼 있습니다. 바뀔 수 있습니다.', '정해진 스티커와 면제 번호를 붙이고, 판매량을 달마다 보고합니다.', '‘저지방’처럼 영양을 강조하면 면제가 사라집니다.'])}</div>`},
      {k: 'tol', n: '허용 오차', t: '검사할 때의 허용 오차', p: [15], h: hpTb('허용 오차', ['영양소', '검사 값'], [['열량·지방·포화·트랜스·당류·나트륨·콜레스테롤', '적은 값의 120% 이하'], ['단백질·탄수화물·식이섬유', '적은 값의 80% 이상'], ['비타민·무기질 (넣은 것)', '적은 값 이상']])},
      {k: 'claim', n: '강조 문구', t: '‘저’, ‘무’를 쓸 수 있는 기준', p: [44, 45, 46], h: hpTb('강조 문구 기준', ['고체 100g당', '저 (Low)', '무 (Free)'], [['열량', '40kcal 이하', '액체만 가능'], ['지방', '3g 이하', '0.5g 이하'], ['당류', '5g 이하', '0.5g 이하'], ['나트륨', '120mg 이하', '5mg 이하']]) + gnUl(['1회분당으로 적은 제품도 강조 문구는 100g당 값으로 판단합니다.', '포화지방, 트랜스지방, 콜레스테롤에는 조건이 더 붙습니다.'])}
    ], ref: () => [HA(LA_TL[0].law, '영양표시와 강조 문구 기술 지침(영어, 54쪽)'), HA(LA_TL[0].u, '정부 계산기')], note: '그림은 이 화면이 지어낸 숫자로 그린 예시입니다. 설명은 지침을 줄여 옮긴 것이라, 다르면 원문을 따릅니다. 2026-12-23 확인.'},
    TW: {top: '열량과 영양소 7가지를 중국어 번체로 적습니다. 글자의 가로와 세로는 2mm 이상이어야 합니다.', src: (n) => (n[0] === 'q' ? [LA_TL[1].qa + '#page=' + n.slice(1), `문답 ${n.slice(1)}쪽`] : n[0] === 'b' ? [LA_TL[1].br + '#page=' + n.slice(1), `설명 자료 ${n.slice(1)}쪽`] : [LA_TL[1].law, `규정 ${n}쪽`]), s: () => [
      {k: 'read', n: '표 읽기', t: '표에 들어가는 것', p: ['1', 'q8'], h: gnPin('TW', {fm: '2'}, '번호를 붙인 대만 영양성분표 예시', [['title', '제목 營養標示', '표 맨 위에 ‘영양표시’라고 적습니다.'], ['head', '1회분과 횟수', '每一份量은 1회분 무게, 本包裝含은 한 봉지에 든 횟수입니다.'], ['cols', '칸 두 개', '1회분당 값은 꼭 넣고, 옆 칸은 100g당 값과 하루 기준치 % 가운데 고릅니다.'], ['kcal', '열량 大卡', '大卡는 kcal입니다.'], ['fat', '지방 脂肪', '포화지방(飽和)과 트랜스지방(反式)을 한 칸 들여 적습니다.'], ['carb', '탄수화물 碳水化合物', '식이섬유를 포함한 값입니다. 당류(糖)를 아래에 적습니다.'], ['foot', '기준치 설명', '% 칸을 쓰면 표 아래에 하루 기준치를 적습니다. ＊는 기준치가 없다는 뜻입니다.']]),
        o: [['「營養標示」之標題。', '‘영양표시’라는 제목.'], ['每一份量(或每一份、每份)○公克(或毫升、顆、粒、錠)、本包裝(含)○份。', '1회분 ○g(또는 ml, 알, 정), 이 포장에 ○회분.'], ['「每份」、「每100公克(或毫升)」或「每份」、「每日參考值百分比」。', '‘1회분’과 ‘100g(또는 ml)당’, 아니면 ‘1회분’과 ‘하루 기준치 %’.'], ['熱量。蛋白質含量。脂肪、飽和脂肪、反式脂肪含量。碳水化合物、糖含量。鈉含量。', '열량, 단백질, 지방·포화지방·트랜스지방, 탄수화물·당류, 나트륨.']]},
      {k: 'zero', n: '0 표시', t: '0으로 적을 수 있는 기준', p: ['3', '4', 'q21'], h: hpTb('0으로 적을 수 있는 기준', ['1회분과 100g당 모두', '이 값 이하'], [['열량', '4kcal, 그리고 아래 영양소가 모두 0일 때'], ['단백질·지방·탄수화물·당류', '0.5g'], ['포화지방', '0.1g'], ['트랜스지방', '0.3g, 또는 지방 전체가 1.0g'], ['나트륨', '5mg']]) + gnUl(['아래 항목이 0이 아니면 위 항목도 0으로 적을 수 없습니다. 예: 지방이 0.44g이라도 트랜스지방이 0.4g이면 둘 다 실제 값을 적습니다.', '‘미량(微量)’이라고 적을 수 없습니다.']),
        o: [['蛋白質、脂肪或碳水化合物項下之個別營養素，其實際含量不得以「０」標示者，其蛋白質、脂肪或碳水化合物亦不得以「０」標示。', '단백질, 지방, 탄수화물 아래의 영양소를 0으로 적을 수 없으면 단백질, 지방, 탄수화물도 0으로 적을 수 없습니다.']]},
      {k: 'round', n: '반올림', t: '숫자 맞추는 법', p: ['3', 'q23', 'b15'], h: `<div class="gd-f gd-1 gn-p"><figure><span class="gd-i"><img src="${LA_DIR}gov/tw-serve.webp" width="1100" height="434" alt="순중량 275g 과자. 1회분 20g에 13.7회분은 맞고, 25g에 11회분도 맞고, 20g에 14회분은 틀림"></span><figcaption><b>1회분 × 횟수는 순중량을 넘지 않게</b>275g 과자를 20g씩 나누면 13.7회분입니다. 14회분으로 올리면 280g이 되어 틀립니다.</figcaption></figure></div>${gnUl(['열량과 영양소, 횟수, %는 정수나 소수 첫째 자리까지 적습니다.', '반올림하거나 대만 국가표준 CNS 2925의 방식을 씁니다. 이 화면은 반올림하고, 횟수만 내립니다.', '1회분이 아주 적어 0.0이 되면 소수 둘째 자리까지 적을 수 있습니다.', '무게가 일정하지 않은 제품은 횟수를 정수로 맞추고 ‘約(약)’을 붙입니다.'])}`,
        o: [['每一份量、份數、每日參考值百分比，以整數或至小數點後一位標示。', '1회분, 횟수, 하루 기준치 %는 정수나 소수 첫째 자리까지 적습니다.'], ['數據修整應參照中華民國國家標準CNS2925「規定極限值之有效位數指示法」規定或四捨五入法。', '숫자는 국가표준 CNS 2925나 반올림으로 맞춥니다.']]},
      {k: 'kcal', n: '열량', t: '열량 계산', p: ['q27'], h: hpTb('열량 계산에 쓰는 값', ['1g당', 'kcal'], [['단백질', '4'], ['지방', '9'], ['탄수화물', '4'], ['식이섬유 (표에 따로 적을 때)', '2'], ['당알코올 / 에리스리톨', '2.4 / 0'], ['유기산 / 알코올', '3 / 7']]) + gnUl(['김치처럼 발효한 제품은 유기산이 있어 계산한 값이 시험성적서와 다를 수 있습니다.'])},
      {k: 'dv', n: '하루 기준치', t: '하루 기준치 (4세 이상)', p: ['q9', 'b17'], h: hpTb('하루 기준치', ['영양소', '기준치'], [['열량', '2,000kcal'], ['단백질', '60g'], ['지방', '60g'], ['포화지방', '18g'], ['탄수화물', '300g'], ['식이섬유', '25g'], ['나트륨', '2,000mg']]) + gnUl(['트랜스지방과 당류는 기준치가 없어 ＊로 적습니다.'])},
      {k: 'form', n: '모양', t: '표 모양과 글자 크기', p: ['2', 'q10', 'q17', 'b13'], h: `<div class="gd-f gd-3">${gnFig('TW', {fm: '1'}, '1회분과 100g당 칸이 있는 표', '<b>1회분 + 100g</b>기본 모양')}${gnFig('TW', {fm: '1', lin: true}, '한 줄로 이어 쓴 영양표시', '<b>한 줄로</b>겉면을 모두 더해 100cm²보다 작은 포장만')}<figure><span class="gd-i"><img src="${LA_DIR}gov/tw-face.webp" width="400" height="312" alt="상자를 펼쳐 여섯 면에 번호를 붙인 그림"></span><figcaption><b>겉면 넓이</b>여섯 면을 모두 더합니다</figcaption></figure></div>${gnUl(['글자의 가로와 세로는 각각 2mm 이상. 가장 넓은 면이 80cm²보다 작은 포장은 품명, 회사 이름, 유효기한만 2mm를 지키면 됩니다.', '용기나 포장 바깥의 눈에 띄는 곳에 인쇄합니다. 설명서로 대신할 수 없습니다.', '여러 맛이 표 하나를 함께 쓰면 칸을 옆으로 나눠 적을 수 있습니다.'])}`,
        o: [['總表面積小於一百平方公分之包裝食品，得以表格框橫向方式依第一項所列各款之順序標示。', '겉면을 모두 더해 100cm²보다 작은 포장은 테두리 안에 가로로 이어서 같은 순서로 적을 수 있습니다.']]},
      {k: 'free', n: '면제', t: '표를 넣지 않아도 되는 식품', p: ['b3'], h: gnUl(['물, 광천수, 얼음', '아무것도 넣지 않은 신선·냉장·냉동 과일, 채소, 고기, 달걀, 수산물', '원료를 더 넣지 않은 찻잎, 커피, 말린 콩, 허브와 꽃잎', '향신료와 조림용 향신료 주머니, 소금과 소금 대체품', '열량과 영양소가 모두 0 기준 아래인 식품', '소비자에게 바로 팔지 않는 식품과 원료']) + gnUl(['영양을 강조한 제품은 위에 해당해도 표를 넣어야 합니다.'])},
      {k: 'tol', n: '오차·벌금', t: '허용 오차와 벌금', p: ['q29'], h: hpTb('허용 오차', ['영양소', '검사 값'], [['단백질·탄수화물', '적은 값의 80–120%'], ['열량·지방·포화·트랜스·당류·나트륨', '적은 값의 120% 이하'], ['식이섬유', '적은 값의 80% 이상']]) + gnUl(['표가 없거나 규정에 어긋나면 3만–300만 대만달러, 사실과 다르면 4만–400만 대만달러의 벌금이 있습니다.'])}
    ], ref: () => [HA(LA_TL[1].law, '포장식품 영양표시 규정, 지금 판(중국어, 4쪽)'), HA(LA_TL[1].qa, '영양표시 문답집(중국어)'), HA(LA_TL[1].br, '식약서 설명 자료 2023년 6월(중국어)')], note: '과자 그림과 펼친 상자 그림은 대만 위생복리부 식품약물관리서 자료에서 잘라 썼습니다(政府資料開放授權條款 第1版). 나머지 그림은 이 화면이 지어낸 숫자로 그린 예시입니다. 규정은 2022-06-23 개정, 2024-07-01 시행 판이고 2026-12-23에 확인했습니다.'},
    SA: {top: '아랍어로 적고, 첨가당까지 영양소 10가지를 넣습니다. 2025년판이 승인됐으니 어느 판을 따르는지 수입회사에 확인하세요.', src: (n) => (n[0] === 'w' ? [GN_GSO.w + '#page=' + n.slice(1), `최종 초안 ${n.slice(1)}쪽`] : n[0] === 'd' ? [GN_GSO.d + '#page=' + n.slice(1), `2024 초안 ${n.slice(1)}쪽`] : [LA_TL[2].law + '#page=' + n, `보고서 ${n}쪽`]), s: () => [
      {k: 'read', n: '표 읽기', t: '표에 들어가는 것', p: ['w5', 'd7'], h: gnPin('SA', {}, '번호를 붙인 사우디 영양성분표 예시', [['title', '제목', '아랍어로 ‘영양 정보’. 글은 오른쪽에서 왼쪽으로 읽습니다.'], [['head', 'size'], '횟수와 1회분', '한 봉지에 든 횟수와 1회분 무게. 1회분은 크고 굵게 적습니다.'], ['cols', '기준량', '100g이나 100ml당, 또는 1회분당. 이 화면은 정부 계산기처럼 100g당으로 적습니다.'], ['kcal', '열량', '크고 굵게 적습니다. 단위는 kcal입니다.'], ['fat', '지방과 콜레스테롤', '지방, 포화지방, 트랜스지방, 콜레스테롤을 차례로 적습니다.'], ['na', '나트륨', 'mg으로 적습니다.'], ['carb', '탄수화물', '식이섬유를 포함한 값. 아래에 식이섬유와 총당류를 적습니다.'], ['add', '첨가당', '‘첨가당 ○g 포함’이라는 문구. 총당류와 따로 꼭 적습니다.'], ['pro', '단백질', '표의 마지막 줄입니다.'], ['foot', '기준 설명', '%는 하루 2,000kcal 식단을 기준으로 한다는 문장입니다.']])},
      {k: 'ed', n: '2025년판', t: '규정이 새 판으로 바뀌는 중입니다', p: ['d7', 'd8'], h: hpTb('판마다 다른 점', ['항목', '정부 계산기 (2021년판)', '2025년판의 2024 초안'], [['나트륨 기준치', '2,400mg', '2,000mg'], ['당알코올', '적지 않음', '들어 있으면 첨가당 아래에 적음'], ['제목', 'حقائق تغذوية', 'الحقائق التغذوية']]) + gnUl(['걸프 표준화기구(GSO)가 2025-04-30에 GSO 2233:2025를 승인했습니다. 최종본은 유료라 확인하지 못했고, 오른쪽 칸은 사우디 식약청이 의견을 받으려고 공개한 초안입니다.', '사우디에서 언제부터 의무인지도 찾지 못했습니다. 정부 계산기는 아직 이전 기준치를 씁니다(2026-12-23 확인).', '나트륨 %가 크게 달라지니 인쇄하기 전에 수입회사에 확인하세요.'])},
      {k: 'round', n: '반올림·0', t: '숫자 맞추는 법', p: ['w10', 'd10'], h: hpTb('반올림과 0 표시', ['100g당', '적는 자리', '0 표시'], [['열량', '1kcal', ''], ['지방·탄수화물·당류·단백질·식이섬유', '10g 이상은 1g, 그 아래는 0.1g', '0.5g 이하'], ['포화지방', '10g 이상은 1g, 그 아래는 0.1g', '0.1g 이하'], ['나트륨', '1g 이상은 0.1g, 그 아래는 0.01g(10mg)', '5mg 이하']]) + gnUl(['예: 탄수화물 76.2g은 76g, 나트륨 838mg은 840mg으로 적습니다.', '트랜스지방과 콜레스테롤은 표에 따로 없습니다. 이 화면은 트랜스지방을 포화지방처럼, 콜레스테롤을 1mg 단위로 맞춥니다.', '정부 계산기는 넣은 숫자를 그대로 찍고 소수는 받지 않습니다(2026-12-23 확인). 이 표의 숫자가 모두 정수면 그대로 넣었을 때 같은 표가 나옵니다.'])},
      {k: 'kcal', n: '열량', t: '열량 계산', p: ['w6'], h: hpTb('열량 계산에 쓰는 값', ['1g당', 'kcal'], [['단백질', '4'], ['지방', '9'], ['탄수화물', '4'], ['유기산', '3']]) + gnUl(['단백질은 질소에 6.25를 곱해 구합니다.'])},
      {k: 'dv', n: '하루 기준치', t: '하루 기준치', p: ['w8', 'd8'], h: hpTb('정부 계산기의 하루 기준치', ['영양소', '기준치'], [['열량', '2,000kcal'], ['지방 / 포화지방', '70g / 20g'], ['콜레스테롤', '300mg'], ['나트륨', '2,400mg'], ['탄수화물 / 식이섬유', '260g / 28g'], ['총당류 / 첨가당', '90g / 50g'], ['단백질', '50g']]) + gnUl(['트랜스지방에는 기준치가 없습니다.', '미국 표의 기준치(지방 78g, 나트륨 2,300mg)와 달라 미국용 표를 옮겨 쓰면 %가 틀립니다.'])},
      {k: 'free', n: '면제', t: '표를 넣지 않아도 되는 식품', p: ['w3'], h: gnUl(['포장이 25cm²보다 작은 식품', '쌀, 차, 커피, 설탕처럼 한 가지로 된 식품', '향신료처럼 열량과 영양소가 모두 0 기준 아래인 식품', '아무것도 넣지 않은 신선 과일과 채소, 고기, 생선(말린 과일과 채소는 표가 필요함)', '소비자에게 바로 팔지 않는 식품'])},
      {k: 'tol', n: '허용 오차', t: '검사할 때의 허용 오차', p: ['d11'], h: hpTb('허용 오차', ['100g당 들어 있는 양', '10g 미만', '10–40g', '40g 초과'], [['탄수화물·당류·단백질·식이섬유', '±2g', '±20%', '±8g'], ['지방', '±1.5g', '±20%', '±8g']]) + gnUl(['포화지방은 4g보다 적으면 ±0.8g, 그 이상은 ±20%입니다.', '나트륨은 500mg보다 적으면 ±150mg, 그 이상은 ±20%입니다.'])},
      {k: 'lang', n: '아랍어·스티커', t: '아랍어와 스티커', p: [10, 11], h: gnUl(['라벨은 아랍어로 쓰거나 아랍어 번역을 함께 넣습니다.', '아랍어를 스티커로 붙일 때는 제조사가 만들어 인쇄한 스티커 한 장이어야 합니다.', '제조일과 유통기한은 포장에 직접 찍습니다. 스티커로 붙이거나 두 번 적을 수 없습니다.', '유통기한이 3개월보다 짧으면 일-월-년, 길면 월-년으로 적습니다.']),
        o: [['Prepackaged food product labels should be in Arabic or include an Arabic language translation on the label.', '포장식품 라벨은 아랍어로 쓰거나 아랍어 번역을 함께 넣어야 합니다.'], ['Adding stickers for production and expiration dates is not permissible.', '제조일과 유통기한을 스티커로 붙이는 것은 허용되지 않습니다.']]}
    ], ref: () => [HA(GN_GSO.w, 'GSO 2233 최종 초안, WTO 통보본 2018(영어, 14쪽)'), HA(GN_GSO.d, 'GSO 2233:2024 초안, 사우디 의견 수렴본(아랍어, 14쪽)'), HA(GN_GSO.s, 'GSO 2233:2025 판매 페이지'), HA(LA_TL[2].law, '미국 농무부 보고서 SA2025-0013(영어, 44쪽)'), HA(LA_TL[2].u, '사우디 식약청 계산기')], note: '지금 시행하는 판의 최종본은 받지 못해, 공개된 두 초안에서 내용이 같은 항목과 정부 계산기의 셈으로 정리했습니다. 우리말 설명은 요약입니다. 그림은 지어낸 숫자로 그린 예시입니다. 2026-12-23 확인.'}
  };
  function gnGuide(k) {
    const g = GN_GD[k], l = g.s(), out = (n) => { const [u, t] = g.src(typeof n === 'number' ? n : String(n)); return `<a class="link" href="${esc(u)}" target="_blank" rel="noopener noreferrer">${t} ↗<span class="sr">, 새 탭에서 열림</span></a>`; }, lang = k === 'TW' ? 'zh-Hant' : 'en';
    return `<nav class="gd-n" aria-label="가이드 차례">${l.map((s) => `<button type="button" data-act="og-gd" data-k="${s.k}">${s.n}</button>`).join('')}</nav><p class="hp-f">${g.top}</p>
      ${l.map((s) => `<section class="gd-s" id="gd-${s.k}" tabindex="-1" aria-labelledby="gdh-${s.k}"><div class="gd-h"><h3 id="gdh-${s.k}">${s.t}</h3><span>${s.p.map(out).join('')}</span></div>${s.h}${s.o ? `<details class="gd-o"><summary>원문과 번역</summary><dl class="gn-o">${s.o.map(([a, b]) => `<div><dt lang="${lang}">${a}</dt><dd>${b}</dd></div>`).join('')}</dl></details>` : ''}</section>`).join('')}
      <section><h3>자료 출처</h3><ul class="hp-u"><li>${g.ref().join(' · ')}<small>${g.note}</small></li></ul></section>`;
  }
  /* 영양성분표 도움말 끝 */

  /* ---------- 원산지 라벨 (#/export/au/origin) ----------
     내려받는 파일은 모두 호주 정부 도구(business.gov.au)가 만든 원본. 2026-12-22 에 그 도구의 화면에서 한 장씩 만들어 받아 assets/label/cool/ 에 고치지 않고 둠(CC BY 3.0 AU, 목록은 pipeline.js originGov).
     원본이 없는 문구는 모양만 미리 보여 주고, 정부 도구에서 고를 답을 알려 줌. 정부 도구의 그림 생성 주소는 공개 API 가 아니라 부르지 않습니다.
     근거: Country of Origin Food Labelling Information Standard 2016, 스타일 가이드 v2.1. 넣은 값은 이 브라우저(lkp-origin)에만 저장 */
  // ‘만든 것’으로 볼지의 예시(가루를 섞기만 한 쌀·허브 제품은 아니라고 봄): ACCC 식품 원산지 가이드, 2021년 3월판
  const OG_A = 'https://www.accc.gov.au/system/files/Country%20of%20origin%20food%20labelling.pdf';
  const OG_T = 'https://business.gov.au/products-and-services/product-labelling/country-of-origin-labelling-for-food/country-of-origin-labelling-tool', OG_L = NP_L + 'F2016L00528/latest/text', OG_G = 'https://business.gov.au/-/media/Grants-and-programs/CoOL/Label-artwork/Country-of-Origin-Labelling-style-guide-pdf.pdf';
  // 9조의 '우선 표시 대상이 아닌 식품'. 그 밖은 모두 네모 상자가 필수(15조 4항)
  const OG_K = [['', '부침가루·튀김가루·김치 등 일반 식품'], ['s', '조미료 (소금, 향신료, 시즈닝)'], ['b', '과자·스낵'], ['c', '사탕·초콜릿·빙과'], ['w', '생수'], ['d', '탄산음료·이온음료'], ['t', '차·커피'], ['a', '술']];
  const OG_KO = {one: {made: '만든 나라', prod: '생산한 나라', kind: '나라 이름과 식품 종류', adj: '나라 이름을 앞에'}, many: {imp: '수입 원료로 포장', pmul: '여러 나라 원료로 포장', mul: '여러 나라에서 만듦', two: '두 나라에서 만듦', ptwo: '두 나라 원료로 포장', pone: '한 나라 원료와 수입 원료로 포장', fwith: '식품 종류와 원료 나라'}};
  const OG_KIND = ['pancake mix', 'frying mix', 'tempura mix', 'fried chicken mix', 'kimchi pancake mix', 'kimchi'];
  const OG_F = {c: ['나라', 'South Korea'], a: ['나라 형용사', 'Korean'], f: ['식품 종류', 'pancake mix'], c2: ['다른 나라', 'China'], c3: ['또 다른 나라', 'Vietnam']};
  const ogFont = {d: null, err: false, busy: false};
  function ogState() {
    const x = exState(); if (x.og) return x.og;
    let d = null; try { d = JSON.parse(store.get('lkp-origin')); } catch (e) { d = null; } d = d && typeof d === 'object' ? d : {};
    const s = (v, z) => (typeof v === 'string' ? v.slice(0, 80) : z || '');
    return (x.og = {many: !!d.many, has: !!d.has, au: s(d.au), kind: OG_K.some(([k]) => k === d.kind) ? d.kind : '', mark: d.mark !== false, form: s(d.form), v: s(d.v), c: s(d.c, 'South Korea'), a: s(d.a, 'Korean'), f: s(d.f), c2: s(d.c2), c3: s(d.c3), w: s(d.w), land: !!d.land, rec: false});
  }
  const ogSave = () => store.set('lkp-origin', JSON.stringify(Object.assign({}, ogState(), {rec: undefined})));
  async function ogLoad(force) {
    if (ogFont.d || ogFont.busy || (ogFont.err && !force)) return;
    ogFont.busy = true; ogFont.err = false;
    try { const r = await fetch(LA_DIR + 'origin-font.json', {signal: AbortSignal.timeout(20000)}); if (!r.ok) throw new Error(String(r.status)); ogFont.d = await r.json(); } catch (e) { ogFont.err = true; }
    ogFont.busy = false; if (S.page === 'export' && exState().origin) exDraw();
  }
  // 지금 고른 것으로 문구를 정함. need: 아직 비어 있는 칸
  function ogNow() {
    const s = ogState(), au = s.has ? npVal(s.au) : 0, okAu = !s.has || (au > 0 && au <= 100), bar = s.has && okAu && s.mark, forms = P.originForms(s.many, okAu ? au : 0, bar), fm = forms.find(([k]) => k === s.form) || forms[0], vs = fm[2] || [], v = vs.includes(s.v) ? s.v : vs[0] || '';
    const val = {v, p: bar ? P.originPct(au) : '', c: s.c, a: s.a, f: s.f, c2: s.c2, c3: s.c3, w: bar ? s.w : ''}, need = ['c', 'a', 'f', 'c2', 'c3'].filter((k) => fm[1].includes(`{${k}}`) && !val[k].trim()), text = P.originText(fm[1], Object.assign({}, val, Object.fromEntries(need.map((k) => [k, OG_F[k][1]])))), odd = ogFont.d ? [...new Set([...text].filter((c) => !ogFont.d.g[c]))].join('') : '';
    return {s, au, okAu, bar, forms, fm, vs, v, need, text, odd, box: !s.kind, gov: need.length || !okAu ? '' : P.originGov(text, bar && s.land), L: ogFont.d && !odd ? P.originLabel(text, {au: bar ? au : null, land: bar && s.land}, ogFont.d) : null};
  }
  // 정부 도구에서 고를 답(원본이 없는 문구일 때). 물음과 답은 그 화면의 영어 그대로
  function ogSteps(n) {
    const s = n.s, pct = !s.has ? '0%' : n.au >= 100 ? '100%' : n.au < 10 ? 'Less than 10%' : 'From 10% to 99%', kind = {'': 'None of these foods', s: 'Seasoning', b: 'Biscuits or snack foods', c: 'Confectionery', w: 'Bottled water', d: 'Soft drinks or sports drinks', t: 'Tea or coffee', a: 'Alcoholic beverages'}[s.kind];
    return `<ol class="og-s">${[['Place of sale', 'Yes → No'], ['Packaging and food type', `Yes → In another country → ${kind}`], ['Country of origin', `${s.many ? 'In 2 or more countries' : 'In a single overseas country'} → ${pct}${pct === 'From 10% to 99%' ? ' → Yes, always the same' : ''}`], ['Your product label', n.bar ? 'Create standard mark' : 'Create country of origin statement']].map(([a, b]) => `<li><b lang="en">${a}</b><span lang="en">${b}</span></li>`).join('')}</ol><p class="og-t"><span lang="en">${esc(n.text)}</span><button type="button" class="btn btn-sm" data-act="og-dl" data-k="txt">${icon('copy')}문구 복사</button><a class="btn btn-sm btn-primary" href="${OG_T}" target="_blank" rel="noopener noreferrer">정부 도구 열기 ↗<span class="sr">, 새 탭에서 열림</span></a></p>`;
  }
  function ogOut0(n) {
    if (!n.okAu) return '<p class="og-need" role="status">호주산 비율을 1에서 100 사이로 넣어 주세요.</p>';
    if (n.gov) return `<div class="og-v"><img src="${LA_DIR}cool/${n.gov}.png" alt="${esc(n.text)}" id="og-img"></div><p class="og-src"><span class="pill ok">${icon('check')}정부 도구가 만든 원본</span><small>호주 정부 원산지 도구에서 ${/^k[pl]/.test(n.gov) ? '2026-12-23' : '2026-12-22'}에 받은 파일 그대로. PDF는 인쇄용 벡터(CMYK)입니다.</small></p>`;
    if (n.need.length) return `<p class="og-need" role="status">${n.need.map((k) => OG_F[k][0]).join(', ')} 칸을 채워 주세요.</p>`;
    if (n.odd) return `<p class="nil" role="status">라벨은 영어로 적습니다. 쓸 수 없는 글자: ${esc(n.odd)}</p>`;
    return `<p class="og-need" role="status"><b>이 문구의 원본은 아직 담겨 있지 않습니다.</b> 아래 답대로 고르면 정부 도구에서 원본을 바로 받을 수 있습니다.</p>${ogSteps(n)}${n.L ? `<div class="og-v og-dim"><small>모양 미리보기</small>${P.labelSvg(n.L, n.text)}</div>` : ''}`;
  }
  function ogRules(n) {
    const li = (ok, h, p) => `<li>${ok ? icon('check') : icon('alert')}<div><b>${h}</b><small>${p}</small></div></li>`, own = /^(Grown|Produce|Product)/i.test(n.v) && !n.s.many || n.v === 'grown' || n.v === 'produced' || n.v === 'product';
    return `<ul class="og-r">${n.box ? li(1, '네모 상자 필수', '일반 식품은 원산지 문구를 상자 안에 넣어야 합니다(15조).') : li(1, '네모 상자 선택', '이 식품은 상자가 의무는 아니지만 넣어도 됩니다(9조·15조).')}
      ${n.bar ? li(1, '막대 표시는 선택', `호주산 원료가 있을 때만 쓸 수 있고, 비율은 내림한 정수로 적습니다(26조).`) : ''}
      ${n.s.has ? li(1, '캥거루는 넣을 수 없음', '호주에서 재배·생산·제조한 식품에만 쓰는 로고입니다. 수입식품은 원료가 모두 호주산이어도 쓸 수 없습니다(26조·29조).') : li(1, '막대와 캥거루는 쓰지 않음', '막대는 호주산 원료가 있을 때만, 캥거루는 호주에서 만든 식품에만 씁니다.')}
      ${own ? li(0, `‘${esc(n.v)}’은 조건이 있습니다`, '주요 원료가 모두 그 나라 것이고 거의 모든 공정을 그 나라에서 했을 때만 씁니다. 수입 원료를 쓰면 ‘Made in’이나 ‘Packed in’ 가운데서 고릅니다(8조).') : ''}
      ${own ? '' : /^made/i.test(n.v) || n.fm[0] === 'kind' ? li(0, '가루를 섞기만 했다면 ‘Packed in’', `‘Made’는 원료와 근본적으로 다른 식품이 됐을 때 씁니다(8조). 호주 경쟁소비자위원회는 수입 쌀과 허브를 섞기만 한 제품을 만든 것으로 보지 않습니다. 부침가루처럼 섞어 포장한 제품은 ‘여러 나라 식품을 섞음’을 고르고 수입회사에 확인하세요. ${dcOut(OG_A, 'ACCC 가이드')}`) : /^Packed/.test(n.text) ? li(1, '섞거나 포장만 한 식품에 쓰는 말', `새로운 식품이 되지 않았을 때 씁니다(8조). 굽거나 발효해 다른 식품이 됐다면 ‘Made in’도 됩니다. ${dcOut(OG_A, 'ACCC 가이드')}`) : ''}</ul>`;
  }
  function ogForms(n) {
    const s = n.s, KO = OG_KO[s.many ? 'many' : 'one'], ex = Object.fromEntries(Object.keys(OG_F).map((k) => [k, s[k].trim() || OG_F[k][1]]));
    const inp = (k, l, ph) => `<label class="pq-o"><span>${l}</span><input type="text" id="og-${k}" data-og="${k}" class="hm-in" maxlength="80" autocomplete="off" lang="en" placeholder="${ph}" value="${esc(s[k])}"${k === 'f' ? ' list="og-kinds"' : ''}></label>${k === 'f' ? `<datalist id="og-kinds">${OG_KIND.map((v) => `<option value="${v}">`).join('')}</datalist>` : ''}`, use = Object.keys(OG_F).filter((k) => n.fm[1].includes(`{${k}}`));
    return `<ul class="og-f" role="radiogroup" aria-label="라벨 문구">${n.forms.map(([k, t, vs]) => { const on = k === n.fm[0], tx = P.originText(t, Object.assign({}, ex, {v: on ? n.v : (vs || [])[0], p: n.bar ? P.originPct(n.au) : ''})); return `<li><label${on ? ' class="on"' : ''}><input type="radio" name="og-form" id="og-form-${k}" value="${k}"${on ? ' checked' : ''}><span><b lang="en">${esc(tx)}</b>${n.bar ? '' : `<small>${KO[k] || ''}</small>`}</span></label></li>`; }).join('')}</ul>
      <div class="og-g">${n.vs.length ? `<label class="pq-o"><span>표현</span><select id="og-v" class="hm-in">${n.vs.map((v) => `<option${v === n.v ? ' selected' : ''}>${v}</option>`).join('')}</select></label>` : ''}${use.map((k) => inp(k, OG_F[k][0], '예: ' + OG_F[k][1])).join('')}${n.bar ? inp('w', '원료 나라 덧붙이기 <small>선택</small>', '예: kimchi from South Korea') : ''}</div>`;
  }
  // 배합비(영양정보표 화면)에서 호주산 원료를 골라 비율을 셈. 11조: 넣은 무게 기준, 정수로 내림
  function ogRec() {
    const l = npState().rows.map((r) => ({r, g: npVal(r.g) || 0})).filter((q) => q.g > 0), sum = l.reduce((t, q) => t + q.g, 0), au = l.reduce((t, q) => t + (q.r.au ? q.g : 0), 0);
    if (!l.length) return '<p class="np-hint">영양정보표 화면에 배합비를 넣으면 여기서 호주산 원료를 고를 수 있습니다. <a class="link" href="#/export/au/nip">배합비 넣기</a></p>';
    return `<div class="og-rec"><p>호주산 원료를 고르세요</p><ul>${l.map(({r, g}) => `<li><label class="chk"><input type="checkbox" data-ogr="${r.id}"${r.au ? ' checked' : ''}> ${esc(npName(r))} <small>${npPct(g / sum)}</small></label></li>`).join('')}</ul><p>${au ? `<b>${dec1((100 * au) / sum)}%</b> ` : '고르면 위 비율 칸이 그 값으로 바뀝니다. '}물은 넣은 나라 것으로 셉니다(12조).</p></div>`;
  }
  /* 원산지 라벨 가이드 (도움말 cool): 호주 정부 스타일 가이드 v2.1 을 그림과 함께 우리말로 정리. en 은 가이드 원문 그대로(테스트가 아니라 사람이 고칠 때도 바꾸지 말 것)
     그림은 assets/label/guide/ (가이드 3–9쪽에서 잘라 씀, CC BY 3.0 AU). 표지의 정부 문장과 10쪽 Australian Made 상표는 허락 대상이 아니라 넣지 않음. 조항 번호는 정보표준 2016 의 2017-08-12 판 */
  const gf = (f, alt, cap, tag) => `<figure><span class="gd-i"><img src="${LA_DIR}guide/${f}.webp" alt="${alt}"></span><figcaption>${cap}${tag || ''}</figcaption></figure>`;
  const gdOk = '<span class="pill ok">한국산 사용 가능</span>', gdNo = (t) => `<span class="pill bad">${t}</span>`;
  const OG_GD = () => [
    {k: 'type', n: '라벨 종류', t: '캥거루 로고와 라벨 종류', p: [3, 4],
      h: `<div class="gd-f gd-3">${gf('three', '캥거루 로고, 막대, 문구가 있는 라벨. Made in Australia from at least 60% Australian ingredients', '<b>캥거루 + 막대 + 문구</b>호주에서 재배·생산·제조한 식품', gdNo('한국산 사용 불가'))}${gf('import', '막대와 문구만 있는 라벨. Made in Vietnam with at least 50% Australian ingredients', '<b>막대 + 문구</b>호주산 원료를 쓴 수입식품(선택). 호주에서 포장만 한 식품도 이 모양', gdOk)}${gf('box', '네모 상자 안의 문구. Produced in Mexico', '<b>네모 상자 + 문구</b>그 밖의 수입식품', gdOk)}</div>
      <ul class="hp-u"><li>캥거루는 호주에서 재배·생산·제조했다는 표시입니다. 원료가 모두 호주산이어도 한국에서 만들었으면 넣을 수 없습니다(정보표준 26조).</li><li>허용되지 않은 식품에 캥거루나 막대를 쓰는 것은 금지입니다. 포장뿐 아니라 광고와 매장 표시도 같습니다(정보표준 29조).</li><li>호주 공장에서 제조까지 하면 ‘Made in Australia’와 캥거루를 씁니다. 원료를 새로운 식품으로 바꾼 마지막 공정이 호주여야 합니다(정보표준 8조).</li></ul>`,
      en: ['Three component labels are for products that were grown, produced or made in Australia.', 'The kangaroo in a triangle logo indicates the product was grown, produced or made in Australia.', 'Two component labels are for: products that were packed in Australia only (not grown, produced or made), regardless of the percentage of Australian ingredients OR imported products with Australian ingredients that voluntarily use a standard mark.', 'A country of origin statement states the origin of a product and is used when you do not need or cannot use a standard mark label on your product. Statements may need to be in a clearly defined box.']},
    {k: 'bar', n: '막대', t: '막대 채우는 법', p: [3],
      h: `<div class="gd-f gd-2">${gf('bar70', '70% 문구와 70% 막대', '<b>70%</b>막대 70%')}${gf('bar77', '77% 문구와 70% 막대', '<b>77%</b>막대는 내림해서 70%')}${gf('bar97', '97% 문구와 95% 막대', '<b>95–99%</b>막대 95%')}${gf('bar10', '10% 미만 문구와 5% 막대', '<b>10% 미만</b>막대 5%')}</div>
      <ul class="hp-u"><li>눈금은 20%마다 하나씩 모두 네 개이고, 색은 10% 단위로 채웁니다.</li><li>문구에는 ‘at least 77%’처럼 내림한 정수를 적습니다.</li><li>그림은 호주산 제품이라 캥거루가 있습니다. 수입식품은 캥거루만 빠지고 막대 규칙은 같습니다.</li></ul>`,
      en: ['The bar chart indicates the percentage of Australian ingredients. Bar charts must have 20% incremental markings and generally must be filled in 10% increments.', 'between 10% and 94%, with the bar chart showing the lower decile mark', 'between 95% and 99%, with the bar chart showing 95%', '‘from less than 10%’, with the bar chart filled to 5%.']},
    {k: 'place', n: '붙이는 곳', t: '붙이는 곳', p: [5, 7],
      h: `<div class="gd-f gd-2">${gf('place', '상자의 앞이나 뒤, 옆, 위에 라벨을 붙인 그림', '<b>포장 제품</b>앞·뒤·옆·위 어디든. 바닥은 권하지 않음')}${gf('loose', '채소 묶음의 꼬리표와 매대 가격표에 라벨을 붙인 그림', '<b>포장하지 않은 식품</b>제품이나 바로 옆 매대 표시')}</div>
      <ul class="hp-u"><li>포장 제품은 낱개마다 하나씩 붙여야 합니다. 매대에 따로 거는 라벨은 선택입니다.</li></ul>`,
      en: ['For packaged products, country of origin labels must always be placed on each individual product.', 'Country of origin labels can be placed anywhere on the product packaging.', 'Country of origin labels for point of sale displays are optional for packaged products.', '* base not recommended.']},
    {k: 'size', n: '크기·여백', t: '방향, 크기, 여백', p: [7],
      h: `<div class="gd-f gd-4">${gf('colour', '세로형 라벨', '<b>세로형</b>로고와 막대가 문구 위')}${gf('bar70', '가로형 라벨', '<b>가로형</b>로고와 막대가 문구 왼쪽')}${gf('read', '글자가 또렷하게 읽히는 라벨', '<b>읽히는 크기</b>정해진 최소 크기는 없음')}${gf('clear', '라벨 둘레 3mm를 비워 둔 그림', '<b>둘레 3mm</b>아무것도 인쇄하지 않기(권장)')}</div>
      <ul class="hp-u"><li>글꼴은 Interstate Bold를 권합니다. 정부 원본 파일에는 이미 적용돼 있습니다.</li><li>막대 높이는 문구의 대문자 높이와 같게, 막대 길이는 삼각형 한 변과 같게 맞추는 것이 좋습니다.</li><li>매장 표시물의 글자는 9mm 이상, 점원이 꺼내 주는 냉장 진열장은 5mm 이상을 권합니다.</li><li>작은 포장은 막대 없이 상자와 문구만 넣어도 됩니다(정보표준 14조).</li></ul>`,
      en: ['There is no minimum font size for labels, however labels should be large enough so that the text is legible.', 'Bar chart should equal triangle side length', 'Bar chart height should equal explanatory text capital letter height', '5mm minimum font size for labelling displayed in a refrigerated assisted service display cabinet', '9mm minimum font size for all other labelling displayed in association with food products.', '3mm clear space is recommended around the whole label.']},
    {k: 'color', n: '색', t: '색과 인쇄 파일', p: [6],
      h: `<div class="gd-f gd-2 gd-c">${gf('colour', '초록, 금색, 검정으로 된 라벨', '<b>컬러</b>가능하면 이 조합을 권장')}${gf('mono', '검정과 회색으로 된 라벨', '<b>흑백</b>사용 가능')}</div>
      <div class="gd-sw">${[['#007A5E', '초록', 'Pantone 341', 'C100 M0 Y67 K29', '0 / 122 / 94'], ['#F7A30A', '금색', 'Pantone 137', 'C0 M35 Y90 K0', '247 / 163 / 10'], ['#000000', '검정', '100% K', 'C0 M0 Y0 K100', '0 / 0 / 0']].map(([c, n, a, b, r]) => `<div><i style="background:${c}" aria-hidden="true"></i><p><b>${n}</b> ${a}</p><small>CMYK ${b}<br>RGB ${r}<br>${c}</small></div>`).join('')}</div>
      <ul class="hp-u"><li>다른 색이나 투명 배경도 됩니다. 다만 모든 요소가 잘 읽히고 배경과 뚜렷하게 구분돼야 합니다.</li><li>포장 인쇄에는 PDF(CMYK), 쇼핑몰과 문서에는 PNG(RGB)를 씁니다.</li></ul>`,
      en: ['It is recommended the green, gold and black combination be used where possible.', 'There is no restriction on the use of colours of your choice.', 'All the components of the label, including the origin statement, must be legible and', 'All the components of the label, including the origin statement, must be prominent so as to contrast distinctly with the background of the label.', 'The CMYK (PDF) file should be used for all four colour process or digital printing applications.', 'The RGB (PNG) file should be used on material designed for computer and television screens.']},
    {k: 'dont', n: '하면 안 되는 것', t: '하면 안 되는 것', p: [8, 9],
      h: `<div class="gd-f gd-3 gd-x">${gf('x-shape', '세로로 늘어난 라벨', '<b>늘이거나 누르기</b>권장하지 않음')}${gf('x-split', '캥거루와 문구를 상자의 다른 면에 나눠 붙인 그림', '<b>나눠 붙이기</b>한 라벨은 한곳에')}${gf('x-text', 'Australian owned 라고 쓴 라벨', '<b>없는 문구</b>‘Australian owned’는 원산지가 아님')}${gf('x-more', 'at least 대신 more than 이라고 쓴 라벨', '<b>문구 바꾸기</b>‘more than’이 아니라 ‘at least’')}${gf('x-ticks', '눈금이 세 개뿐인 막대', '<b>눈금 바꾸기</b>네 개여야 하는데 세 개')}${gf('x-contrast', '주황 배경에 묻힌 라벨', '<b>배경에 묻히는 색</b>뚜렷하게 구분돼야 함')}${gf('x-notext', '캥거루와 막대만 있고 문구가 없는 라벨', '<b>문구 빼기</b>로고와 막대만은 안 됨')}${gf('x-alone', '캥거루만 있는 그림', '<b>캥거루만 쓰기</b>로고 하나만은 안 됨')}${gf('x-nobar', '막대가 없는 캥거루 라벨', '<b>막대 빼기</b>캥거루와 문구만은 안 됨')}</div>`,
      en: ['Label components must not be split and placed on different parts of the product.', 'Text must meet guidelines as per the Information Standard and CoOL Online Tool.', 'The bar chart must have four incremental markings at 20% each. Generally these are filled in 10% increments.', 'The kangaroo in a triangle and bar chart cannot be used without explanatory text.', 'The kangaroo in a triangle cannot be used on its own.', 'The kangaroo in a triangle and explanatory text cannot be used without a bar chart.']},
    {k: 'ad', n: '광고', t: '광고와 온라인몰', p: [5],
      h: `<div class="gd-f gd-1">${gf('ads', '텔레비전, 웹, 휴대폰 광고에 라벨을 넣은 그림', '<b>쇼핑몰·TV·인쇄·온라인 광고</b>식품 광고에는 쓸 수 있음')}</div>
      <ul class="hp-u"><li>라벨이 어느 식품의 것인지 분명해야 합니다.</li><li>원산지 문구와 호주산 비율이 모두 같은 제품끼리는 라벨 하나로 묶어도 됩니다.</li><li>식품이 아닌 제품, 회사 간판, 후원 광고에는 허가 없이 쓸 수 없습니다.</li></ul>`,
      en: ['labels are always associated with the relevant food product', 'one label can be used for a group of food products if they share the same origin statement, including the same percentage of Australian ingredients', 'country of origin food labels cannot be used for non-food products, corporate store signage or sponsorships without a licence.']},
    {k: 'made', n: '다른 로고', t: '‘Australian Made’ 로고와 다릅니다', p: [10],
      h: '<ul class="hp-u"><li>모양이 비슷한 초록 삼각형 캥거루지만, AMCL이라는 단체가 허가하는 별도 상표입니다.</li><li>2018년 7월 1일부터 호주에서 파는 식품에는 쓸 수 없고, 허가받은 업체가 비식품과 호주산 수출품에만 씁니다.</li></ul>',
      en: ['From 1 July 2018, the Australian Made Campaign Limited (AMCL) suite of logos can be used only by AMCL licensees on non-food and export products.', 'The Australian Made logos cannot be applied to food products sold in Australia after 1 July 2018.']},
    {k: 'law', n: '그 밖의 의무', t: '가이드에 없지만 법에 있는 것', p: [],
      h: '<ul class="hp-u"><li>원산지 문구는 영어로 적습니다. 다른 언어를 함께 써도 되지만 영어 내용과 어긋나면 안 됩니다(정보표준 28조).</li><li>원산지와 비율을 적은 근거 자료는 판매한 뒤 1년 동안 보관합니다(정보표준 31조).</li></ul>', en: []}
  ];
  function ogGuide() {
    const l = OG_GD(), pg = (n) => `<a class="link" href="${OG_G}#page=${n}" target="_blank" rel="noopener noreferrer">원문 ${n}쪽 ↗<span class="sr">, 새 탭에서 열림</span></a>`;
    return `<nav class="gd-n" aria-label="가이드 차례">${l.map((s) => `<button type="button" data-act="og-gd" data-k="${s.k}">${s.n}</button>`).join('')}</nav>
      <p class="hp-f">한국에서 만든 제품에는 캥거루를 넣을 수 없습니다. 호주산 원료를 쓰면 막대까지만 넣을 수 있습니다.</p>
      ${l.map((s) => `<section class="gd-s" id="gd-${s.k}" tabindex="-1" aria-labelledby="gdh-${s.k}"><div class="gd-h"><h3 id="gdh-${s.k}">${s.t}</h3><span>${s.p.length ? s.p.map(pg).join('') : HA(OG_L, '정보표준 원문')}</span></div>${s.h}${s.en.length ? `<details class="gd-o"><summary>영어 원문 보기</summary><div lang="en">${s.en.map((v) => `<p>${v}</p>`).join('')}</div></details>` : ''}</section>`).join('')}
      <section><h3>자료 출처</h3><ul class="hp-u"><li>${HA(OG_G, '호주 정부 스타일 가이드 v2.1 전체(PDF, 10쪽)')} · ${HA(OG_L, '원산지 표시 정보표준 2016')}<small>2017년 8월 판이 지금도 정부 사이트에 올라와 있는 가이드입니다(2026-12-23 확인). 그림과 영어 원문 © Commonwealth of Australia 2020, CC BY 3.0 AU. 그림은 일부를 자르고 안내선을 뺐으며 우리말 설명은 요약입니다. 가이드와 정보표준이 다르면 정보표준을 따릅니다.</small></li></ul></section>`;
  }
  function ogHtml() {
    const n = ogNow(), s = n.s, off = !n.gov, seg = (act, list, on, lab) => `<div class="seg2" role="group" aria-label="${lab}">${list.map(([k, l]) => `<button type="button" id="${act}-${k}" data-act="${act}" data-k="${k}" aria-pressed="${k === on}">${l}</button>`).join('')}</div>`, b = (k, l, ic) => `<button type="button" class="btn btn-sm" data-act="og-dl" data-k="${k}"${off ? ' disabled' : ''}>${icon(ic || 'download')}${l}</button>`;
    return `<div class="np-2 og"><div class="hg-side"><section aria-labelledby="og-h">${secT('og-h', '제품', 'origin')}<form class="pnl pad og-q" id="ex-og" autocomplete="off"><div class="pq-o"><span>만든 곳</span>${seg('og-many', [['0', '한 나라에서 만듦'], ['1', '여러 나라 식품을 섞음']], s.many ? '1' : '0', '만든 곳')}</div>
        <label class="pq-o"><span>식품 종류</span><select id="og-kind" class="hm-in">${OG_K.map(([k, l]) => `<option value="${k}"${k === s.kind ? ' selected' : ''}>${l}</option>`).join('')}</select></label>
        <div class="pq-o"><span>호주산 원료</span>${seg('og-has', [['0', '없음'], ['1', '있음']], s.has ? '1' : '0', '호주산 원료')}</div>
        ${s.has ? `<div class="og-p"><label class="pq-o"><span>호주산 비율 <small>무게 기준 %</small></span><input type="text" inputmode="decimal" id="og-au" data-og="au" class="hm-in num" maxlength="6" autocomplete="off" placeholder="예: 62" value="${esc(s.au)}"${s.au.trim() && !n.okAu ? ' aria-invalid="true"' : ''}></label><button type="button" class="btn btn-sm" data-act="og-rec" aria-expanded="${s.rec}">배합비에서 고르기</button></div><div class="pq-o"><span>라벨 모양</span>${seg('og-mark', [['1', '막대 표시'], ['0', '글자만']], s.mark ? '1' : '0', '라벨 모양')}</div>${s.rec ? ogRec() : ''}` : ''}</form></section>
      <section aria-labelledby="og-t">${secH('og-t', '라벨 문구')}<div class="pnl pad" id="og-forms">${ogForms(n)}</div></section></div>
      <section class="np-lb" aria-labelledby="og-lh">${secT('og-lh', '원산지 라벨', 'cool', `<div class="xt-a">${b('txt', '글자', 'copy')}${b('png', 'PNG')}${b('pdf', 'PDF')}</div>`)}<div class="pnl"><div class="og-o" id="og-o"${n.bar ? '' : ' hidden'}>${seg('og-land', [['0', '세로형'], ['1', '가로형']], s.land ? '1' : '0', '방향')}</div><div id="og-pv">${ogOut0(n)}</div><div id="og-ru">${ogRules(n)}</div></div></section></div>
      <footer class="xs"><h2 class="sr">자료 출처</h2><ul><li><span class="stg s-done"><i aria-hidden="true"></i>${dcOut(OG_L, '원산지 표시 정보표준 2016')}</span><span class="sub">2017-08-12 판</span></li><li><span class="stg s-done"><i aria-hidden="true"></i>${dcOut(OG_G, '스타일 가이드 v2.1')}</span><span class="sub">모양·색·크기</span></li><li><span class="stg s-done"><i aria-hidden="true"></i>${dcOut(OG_T, '호주 정부 원산지 도구')}</span><span class="sub">© Commonwealth of Australia, CC BY 3.0 AU</span></li></ul></footer>`;
  }
  // 글자를 치는 동안에는 칸을 두고 결과만 바꿉니다
  function ogOut() { const n = ogNow(); if (!$('#og-pv')) return; $('#og-o').hidden = !n.bar; $('#og-pv').innerHTML = ogOut0(n); $('#og-ru').innerHTML = ogRules(n); $$('.xt-a [data-act="og-dl"]').forEach((b) => { b.disabled = !n.gov; }); n.forms.forEach(([k, t, vs]) => { const l = document.getElementById('og-form-' + k), e = l && l.parentElement.querySelector('b'); if (e) e.textContent = P.originText(t, Object.assign(Object.fromEntries(Object.keys(OG_F).map((q) => [q, n.s[q].trim() || OG_F[q][1]])), {v: k === n.fm[0] ? n.v : (vs || [])[0], p: n.bar ? P.originPct(n.au) : ''})); }); }
  document.addEventListener('input', (e) => {
    const t = e.target, d = t.dataset || {}; if (!d.og) return; const s = ogState(), was = ogNow(); s[d.og] = t.value; ogSave(); const now = ogNow();
    if (d.og === 'au') { if (t.value.trim() && !now.okAu) t.setAttribute('aria-invalid', 'true'); else t.removeAttribute('aria-invalid'); if (was.forms !== now.forms) $('#og-forms').innerHTML = ogForms(now); }
    ogOut();
  });
  document.addEventListener('change', (e) => {
    const t = e.target, s = t.closest && t.closest('.og') ? ogState() : null; if (!s) return; let to = t.id;
    if (t.name === 'og-form') { s.form = t.value; s.v = ''; } else if (t.id === 'og-v') s.v = t.value; else if (t.id === 'og-kind') s.kind = t.value;
    else if (t.dataset.ogr) { const r = npState().rows.find((v) => String(v.id) === t.dataset.ogr); if (!r) return; r.au = t.checked; npSave(); const l = npState().rows.map((v) => [npVal(v.g) || 0, v.au]), sum = l.reduce((a, v) => a + v[0], 0), p = (100 * l.reduce((a, v) => a + (v[1] ? v[0] : 0), 0)) / sum; s.au = p ? String(Math.floor(p * 10 + 1e-6) / 10) : ''; to = ''; const id = t.dataset.ogr; ogSave(); exDraw(); const b = $(`[data-ogr="${id}"]`); if (b) b.focus({preventScroll: true}); return; } else return;
    ogSave(); exDraw(); const el = document.getElementById(to); if (el) el.focus({preventScroll: true});
  });
  // 원본 파일을 바이트 그대로 저장
  async function ogGet(file, kind) {
    try { const r = await fetch(LA_DIR + 'cool/' + file, {signal: AbortSignal.timeout(20000)}); if (!r.ok) throw new Error(String(r.status)); lbSave(await r.blob(), `country-of-origin-${file}`); toast(`정부 원본 ${kind.toUpperCase()}를 저장했습니다`); } catch (e) { toast('파일을 받지 못했습니다. 잠시 뒤 다시 눌러 주세요', true); }
  }
  function ogAct(k, d) {
    if (k === 'og-gd') { const t = document.getElementById('gd-' + d.k), b = t && t.closest('.dlg-b'); if (b) { t.focus({preventScroll: true}); b.scrollTo({top: b.scrollTop + t.getBoundingClientRect().top - b.getBoundingClientRect().top - $('.gd-n').offsetHeight, behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth'}); } return; }
    const s = ogState(); if (k === 'og-load') { ogLoad(true); exDraw(); return; }
    if (k === 'og-dl') { const n = ogNow(); if (d.k === 'txt') copy(n.text, '원산지 문구를 복사했습니다'); else if (n.gov) ogGet(`${n.gov}.${d.k}`, d.k); return; }
    if (k === 'og-many') { s.many = d.k === '1'; s.form = ''; s.v = ''; } if (k === 'og-has') s.has = d.k === '1'; if (k === 'og-mark') s.mark = d.k === '1'; if (k === 'og-land') s.land = d.k === '1'; if (k === 'og-rec') s.rec = !s.rec;
    ogSave(); exDraw(); const el = document.getElementById(`${k}-${d.k}`) || $(`[data-act="${k}"]`); if (el) el.focus({preventScroll: true});
  }
  /* 원산지 라벨 끝 */

  /* ---------- 호주 식품 규제 (#/export/au) ----------
     한 제품의 원재료 → 영양정보표 → 강조 문구 → 건강별점 → 원산지 → 용량 글자 → 수입검사를 한곳에서. 판정은 pipeline.js 의 au* 함수.
     자료: assets/label/au-reg.json(법령 원문 표, tools/build-aureg.py), au-ko.json(우리말 원료 사전), hsr/*.png(P1067 2차 문서의 Schedule 31 그림 그대로)
     원재료·배합비·시험값은 이 브라우저(lkp-au)에만 두고 서버로 보내지 않습니다. 법령 판 날짜는 등록부 공개 API 로 확인 */
  const AU_TAB = [['', '한눈에', 'grid'], ['ing', '원재료', 'list'], ['nip', '영양정보표', 'chart'], ['claim', '강조 문구', 'tag'], ['hsr', '건강별점', 'star'], ['origin', '원산지 라벨', 'globe'], ['pack', '용량 글자', 'pen'], ['check', '수입검사', 'search']];
  const AU_LAW = {F2015L00392: ['1.2.4', '원재료명'], F2015L00397: ['1.2.3', '알레르기·경고 표시'], F2015L00479: ['Schedule 9', '알레르기 원료 이름'], F2015L00477: ['Schedule 7', '첨가물 용도 이름'], F2015L00478: ['Schedule 8', '첨가물 번호'], F2015L00396: ['1.3.1', '식품첨가물'], F2015L00439: ['Schedule 15', '식품별 첨가물 허용표'], F2015L00442: ['Schedule 16', '적정량 첨가물·색소'], F2015L00400: ['1.3.2', '비타민·무기질'], F2015L00449: ['Schedule 17', '비타민·무기질 허용 식품'], F2015L00416: ['1.4.4', '금지·제한 식물'], F2015L00435: ['Schedule 23', '금지 식물 목록'], F2015L00438: ['Schedule 24', '제한 식물 목록'], F2015L00440: ['Schedule 25', '신소재 식품'], F2015L00394: ['1.2.7', '영양·건강 문구'], F2015L00474: ['Schedule 4', '강조 문구 기준'], F2009L03479: ['계량 규정', '용량 표시'], F2019L01233: ['수입식품 명령', '집중 검사 품목'], F2019L01006: ['수입식품 규정', '검사 비율']};
  const AU_P = 'https://www.foodstandards.gov.au/food-standards-code/proposals/p1067-health-star-rating-system', AU_ART = 'https://www.healthstarrating.gov.au/', AU_CALC = AU_ART + 'calculator', AU_SD5 = 'https://www.foodstandards.gov.au/sites/default/files/2026-05/P1067_SD5%20-%20Technical%20assessments_0.pdf';
  const AL_KO = {wheat: '밀', gluten: '글루텐', barley: '보리', oats: '귀리', rye: '호밀', soy: '대두', soybean: '대두', milk: '우유', egg: '계란', fish: '생선', crustacean: '갑각류', mollusc: '연체동물(조개·오징어)', peanut: '땅콩', sesame: '참깨', almond: '아몬드', 'Brazil nut': '브라질너트', cashew: '캐슈넛', hazelnut: '헤이즐넛', macadamia: '마카다미아', pecan: '피칸', 'pine nut': '잣', pistachio: '피스타치오', walnut: '호두', lupin: '루핀', sulphites: '아황산염'};
  const AU_ST = {bad: ['쓸 수 없음', 'bad', 'x'], warn: ['확인 필요', 'warn', 'alert'], ok: ['쓸 수 있음', 'ok', 'tick']};
  // 지어낸 예시. 실제 제품의 원재료를 넣지 마세요(공개 저장소)
  const AU_EX = '밀가루(밀:미국산, 호주산), 옥수수전분, 감자전분, 정제소금, 설탕, 대두분말, 마늘분말, 혼합제제(산성피로인산나트륨, 탄산수소나트륨, 옥수수전분), 복합조미식품{간장분말(탈지대두, 소맥, 천일염), L-글루탐산나트륨, 호박산이나트륨}, 산도조절제, 후춧가루, 치자황색소';
  const auDb = {D: null, err: false, busy: false}, auLaw = (id) => (AU_LAW[id] ? dcOut(`${NP_L}${id}/latest/text`, AU_LAW[id][0]) : '');
  const AU_V = ['kj', 'pro', 'fat', 'sat', 'cho', 'fib', 'sug', 'na'];
  function auState() {
    const x = exState(); if (x.auS) return x.auS;
    let d = null; try { d = JSON.parse(store.get('lkp-au')); } catch (e) { d = null; } d = d && typeof d === 'object' ? d : {};
    const s = (v, n) => (typeof v === 'string' || typeof v === 'number' ? String(v).slice(0, n || 9) : ''), o = (v) => (v && typeof v === 'object' && !Array.isArray(v) ? v : {}), fix = {};
    Object.entries(o(d.fix)).slice(0, 80).forEach(([k, v]) => { v = o(v); fix[k] = {en: s(v.en, 60), q: s(v.q, 6), al: Array.isArray(v.al) ? v.al.filter((a) => P.AU_AL.includes(a)) : null}; });
    return (x.auS = {txt: s(d.txt, 6000), food: P.AU_FOOD.some((f) => f[0] === d.food) ? d.food : '20.2', num: d.num !== false, ex: !!d.ex, fix, src: d.src === 'own' ? 'own' : 'nip', liq: !!d.liq, cat: P.AU_HSR.C[d.cat] ? String(d.cat) : '2', u: Object.fromEntries(AU_V.map((k) => [k, s(o(d.u)[k])])), serve: s(d.serve), fib: s(d.fib), fv: s(d.fv), fc: s(d.fc), pn: s(d.pn, 60), pc: s(d.pc, 60), of: /^(0\.5|[1-4](\.5)?|5)$/.test(o(d.of).st) ? {st: String(d.of.st), sig: s(d.of.sig, 120), at: s(d.of.at, 10)} : null, rk: ['fat', 'sat', 'sug', 'na', 'kj'].includes(d.rk) ? d.rk : 'na', rv: s(d.rv), w: s(d.w), h: s(d.h), dp: s(d.dp), net: s(d.net), un: ['g', 'kg', 'mL', 'L'].includes(d.un) ? d.un : 'g', rl: false});
  }
  const auSave = () => { const s = Object.assign({}, auState()); delete s.rl; store.set('lkp-au', JSON.stringify(s)); };
  async function auLoad(force) {
    if (!auDb.D && !auDb.busy && (!auDb.err || force)) {
      auDb.busy = true; auDb.err = false;
      try { const [a, b] = await Promise.all(['au-reg.json', 'au-ko.json'].map(async (f) => { const r = await fetch(LA_DIR + f, {signal: AbortSignal.timeout(20000)}); if (!r.ok) throw new Error(String(r.status)); return r.json(); })); auDb.D = P.auIndex(a, b); } catch (e) { auDb.err = true; }
      auDb.busy = false; if (S.page === 'export' && exState().sub === 'au') exDraw();
    }
    const v = auRev(); if (!auDb.D || v.busy || !laDue('auv', v.at, force)) return;
    v.busy = true; if (force) auRevDraw(); const ids = Object.keys(auDb.D.reg.v), q = (l) => `https://api.prod.legislation.gov.au/v1/versions?%24filter=${encodeURIComponent(`isLatest eq true and (${l.map((i) => `titleId eq '${i}'`).join(' or ')})`)}&%24select=titleId,start`; // 한 번에 물을 수 있는 조건 수가 정해져 있어 나눔
    try { const r = await Promise.all([ids.slice(0, 10), ids.slice(10)].map((l) => laJson(q(l)))), d = {}; r.forEach((j) => j.value.forEach((w) => { const t = String(w.start).slice(0, 10); if (/^\d{4}-\d{2}-\d{2}$/.test(t)) d[w.titleId] = t; })); if (Object.keys(d).length < ids.length) throw new Error('빠진 법령'); v.d = d; v.at = Date.now(); v.err = false; store.set('lkp-au-rev', JSON.stringify({at: v.at, d})); } catch (e) { v.err = true; }
    v.busy = false; auRevDraw();
  }
  function auRev() { const x = exState(); if (x.auV) return x.auV; let d = null; try { d = JSON.parse(store.get('lkp-au-rev')); } catch (e) { d = null; } return (x.auV = {at: (d && Number(d.at)) || 0, d: (d && d.d && typeof d.d === 'object' && d.d) || {}, err: false, busy: false}); }
  // 이 화면이 쓰는 판보다 새 판이 나온 법령
  const auNew = () => { const v = auRev(); return auDb.D ? Object.entries(auDb.D.reg.v).filter(([k, r]) => v.d[k] && v.d[k] > r[1]).map(([k]) => k) : []; };
  const auRevDraw = () => { const b = $('#au-rv'); if (b && S.page === 'export') b.outerHTML = auRevHtml(); };
  const auNav = () => { const now = exState().au; return `<nav class="xv xv2 xv3 xv5" aria-label="호주 식품 규제 화면">${AU_TAB.map(([k, l, ic]) => `<a href="#/export/au${k ? '/' + k : ''}"${k === now ? ' aria-current="page"' : ''}>${icon(ic)}${l}</a>`).join('')}</nav>`; };
  const auPill = (s) => `<span class="pill ${AU_ST[s][1]}">${AU_ST[s][0]}</span>`;
  const auSeg = (act, list, on, lab) => `<div class="seg2" role="group" aria-label="${lab}">${list.map(([k, l]) => `<button type="button" id="${act}-${k}" data-act="${act}" data-k="${k}" aria-pressed="${k === on}">${l}</button>`).join('')}</div>`;
  const auIn = (k, l, u, ph, v) => `<label class="pq-o"><span>${l}${u ? ` <small>${u}</small>` : ''}</span><input type="text" inputmode="decimal" id="au-x-${k}" data-au="${k}" class="hm-in num" maxlength="9" autocomplete="off" placeholder="${ph}" value="${esc(v)}"${npBad(v) ? ' aria-invalid="true"' : ''}></label>`;
  const auOff = () => (auDb.err ? `<div class="pnl"><p class="nil xqn" role="alert"><span>규정 자료를 받지 못했습니다.</span><button type="button" class="link" data-act="au-load">다시 받기</button></p></div>` : `<div class="pnl">${exQWait(5)}</div>`);
  const AU_SAY = '법령 원문과 대조한 결과입니다. 인쇄하기 전에 수입사에서 한 번 더 확인받으세요.';
  const auSrc = (ids, more) => `<footer class="xs"><h2 class="sr">자료 출처</h2><ul>${ids.map((k) => `<li><span class="stg s-done"><i aria-hidden="true"></i>${dcOut(`${NP_L}${k}/latest/text`, `${AU_LAW[k][0]} ${AU_LAW[k][1]}`)}</span><span class="sub">${auDb.D ? auDb.D.reg.v[k][1] : ''} 판</span></li>`).join('')}${more || ''}</ul></footer>`;
  const auJosa = (w, a, b) => { const c = w.charCodeAt(w.length - 1); return c >= 44032 && c <= 55203 && (c - 44032) % 28 ? a : b; };

  /* 1. 원재료 점검과 영문 원재료명 */
  const auRun = () => { const s = auState(); return auDb.D && s.txt.trim() ? P.auRun(auDb.D, s.txt, {food: s.food, num: s.num, fix: s.fix}) : null; };
  function auIngTop(r) {
    const dash = '<span class="muted">—</span>', al = r ? r.sum.map((a) => AL_KO[a]).join(', ') : '', c = (l, k, ic, f0, f1) => ({l, ic, v: r ? fmt(r.n[k]) : dash, small: r ? '개' : '', f: r ? (r.n[k] ? f1 : f0) : '원재료를 넣어 주세요'});
    return scHtml('원재료 점검 요약', [{l: '점검한 원료', ic: 'list', v: r ? fmt(r.list.length) : dash, small: r ? '개' : '', f: r ? '섞인 원료의 속 원료까지' : '원재료를 넣어 주세요'}, c('쓸 수 없음', 'bad', 'x', '걸린 원료가 없습니다', '배합을 바꿔야 합니다'), c('확인 필요', 'warn', 'alert', '더 물어볼 것이 없습니다', '제조사나 수입사에 물어보세요'), {l: '알레르기 표시', ic: 'tag', v: r ? fmt(r.sum.length) : dash, small: r ? '가지' : '', f: r ? al || '표시할 원료가 없습니다' : '원재료를 넣어 주세요'}]);
  }
  const auFix = (r) => {
    const k = P.auKey(r.n), f = auState().fix[k] || {}, own = !r.h || r.h.own, num = r.h && (r.h.k === 'k' || r.h.ask || f.q); if ((!own && !num) || r.wrap) return '';
    return num ? `<label class="au-fx"><span>INS 번호</span><input type="text" id="au-q-${r.id}" data-aufix="q" data-key="${esc(k)}" class="hm-in" maxlength="6" autocomplete="off" placeholder="예: ${r.h.q && / /.test(r.h.q) ? '150a' : '330'}" value="${esc(f.q || '')}"></label>`
      : `<span class="au-fx"><label><span>영문 이름</span><input type="text" id="au-e-${r.id}" data-aufix="en" data-key="${esc(k)}" class="hm-in" maxlength="60" autocomplete="off" placeholder="예: chive powder" value="${esc(f.en || '')}"></label><label><span>알레르기</span><select id="au-a-${r.id}" data-aufix="al" data-key="${esc(k)}" class="hm-in"><option value="">없음</option>${P.AU_AL.map((a) => `<option value="${a}"${(f.al || [])[0] === a ? ' selected' : ''}>${AL_KO[a]}</option>`).join('')}</select></label></span>`;
  };
  const auEn = (v) => { const h = v.h; if (!h) return ''; if (h.k === 'a') { const n = auDb.D.code.get(h.q); return `${v.cls} ${h.q}${n ? `, ${(h.n || n[0]).split(' or ')[0]}` : ''}`; } return h.en; };
  function auIngList(r) {
    if (!r) return '<p class="nil">원재료를 넣으면 원료마다 호주에서 쓸 수 있는지, 영어로 무엇이라 적는지 나옵니다.</p>';
    const row = (v) => `<li><div><b>${esc(v.n)}</b><small lang="en">${esc(auEn(v))}</small>${v.up ? `<small>${esc(v.up.n)}에 든 원료</small>` : ''}</div><div>${v.t ? `<p>${esc(v.t)}</p>` : ''}${auFix(v)}${v.law && auLaw(v.law) ? `<small>근거 ${auLaw(v.law)}</small>` : ''}</div></li>`;
    const sec = (k) => { const l = r.list.filter((v) => v.s === k), a = k === 'ok' ? l.filter((v) => (v.t && !/^필요한 만큼/.test(v.t)) || (v.h && v.h.own)) : l, b = k === 'ok' ? l.filter((v) => !a.includes(v)) : []; if (!l.length) return ''; return `<section class="au-g au-${k}" aria-label="${AU_ST[k][0]}"><h3>${icon(AU_ST[k][2])}${AU_ST[k][0]} <span>${fmt(l.length)}</span></h3>${a.length ? `<ul class="au-l">${a.map(row).join('')}</ul>` : ''}${b.length ? `<ul class="au-k">${b.map((v) => `<li><b>${esc(v.n)}</b><span lang="en">${esc(auEn(v))}</span></li>`).join('')}</ul>` : ''}</section>`; };
    return ['bad', 'warn', 'ok'].map(sec).join('');
  }
  function auLabHtml(r) {
    if (!r) return '<p class="nil">원재료를 넣으면 호주 라벨에 적을 영어 원재료명이 만들어집니다.</p>';
    const hole = r.seg.filter((q) => q[1] === 2).length, seg = r.seg.map(([t, k]) => (k === 1 ? `<b>${esc(t)}</b>` : k === 2 ? `<mark>${esc(t)}</mark>` : k === 3 ? `<s>${esc(t)}</s>` : esc(t))).join('');
    const bar = r.n.bad ? `<div class="la-al" role="status">${icon('alert')}<p><b>쓸 수 없는 원료 ${fmt(r.n.bad)}가지가 들어 있습니다</b><span>줄을 그은 원료입니다. 배합을 바꾼 뒤에 이 문구를 쓰세요.</span></p></div>` : hole ? `<div class="la-al" role="status">${icon('alert')}<p><b>채울 칸이 ${fmt(hole)}곳 있습니다</b><span>노란 칸은 ‘원료별 점검’에서 번호나 영문 이름을 넣으면 채워집니다.</span></p></div>` : '';
    const adv = r.adv.concat(r.lax.length ? ['Excess consumption may have a laxative effect'] : []), lax = r.lax.length ? `${r.lax.map((l) => `${esc(l.n)} ${l.min}%`).join(', ')} 이상 들었을 때 적습니다.` : '';
    return `${bar}<div class="au-lb" lang="en"><p><b class="au-t">Ingredients:</b> ${seg}.</p>${r.sum.length ? `<p class="au-c">Contains ${esc(r.sum.join(', '))}.</p>` : ''}${adv.map((a) => `<p class="au-a">${esc(a)}.</p>`).join('')}</div>
      <ul class="og-r">${[r.sum.length ? ['tick', '굵은 글자', '알레르기 원료 이름과 Contains 문구는 굵게, 다른 글자보다 작지 않게 적습니다. Contains 문구는 원재료명 바로 옆에 떼어 둡니다.', 'F2015L00397'] : null, [r.all ? 'tick' : 'alert', '많이 든 순서', r.all ? '넣은 비율이 큰 순서로 다시 늘어놓았습니다. 비율은 문구에 넣지 않습니다.' : '붙여 넣은 순서 그대로입니다. 무게가 많은 원료부터 적혀 있는지 보세요.', 'F2015L00392'], ['alert', '이름에 내세운 원료', '제품 이름이나 그림에 나오는 원료는 %를 붙입니다. 예: kimchi (12%).', ''], lax ? ['alert', '설사 안내 문구', lax, 'F2015L00397'] : null, r.bio.length ? ['alert', '생물보안 수입 조건', `${r.bio.slice(0, 3).map(esc).join(', ')}${r.bio.length > 3 ? ` 등 ${r.bio.length}가지` : ''}는 동물성 원료라 식품 검사와 따로 농업부 수입 조건(BICON)도 봐야 합니다.`, ''] : null].filter(Boolean).map(([ic, h, t, law]) => `<li>${icon(ic)}<div><b>${h}</b><span>${t}${law ? ` ${auLaw(law)}` : ''}</span></div></li>`).join('')}</ul><p class="la-src">${AU_SAY}</p>`;
  }
  function auIngHtml() {
    if (!auDb.D) return auOff();
    const s = auState(), r = auRun(), has = !npEmpty(), full = auDb.D.reg.cls.filter((c) => !P.AU_FOOD.some((f) => f[0] === c[0]) && !/^0/.test(c[0]) && !/^not assigned$/i.test(c[1]));
    return `<section aria-labelledby="au-t"><div class="pq-h"><h2 id="au-t">원재료 점검</h2>${s.ex ? '<span class="pill warn">지어낸 예시</span>' : ''}<span class="pill">이 브라우저에만 저장</span></div><div id="au-top">${auIngTop(r)}</div></section>
      <div class="np-2 au"><div class="hg-side"><section aria-labelledby="au-h">${secT('au-h', '한글 원재료명', 'auing', '<button type="button" class="link" data-act="au-ex" id="au-ex">예시로 채워 보기</button>')}<form class="pnl pad au-f" autocomplete="off"><label class="pq-o"><span>식품 종류</span><select id="au-food" class="hm-in"><optgroup label="자주 쓰는 종류">${P.AU_FOOD.map(([k, , l]) => `<option value="${k}"${k === s.food ? ' selected' : ''}>${l}</option>`).join('')}</optgroup><optgroup label="그 밖의 분류 (원문)">${full.map((c) => `<option value="${c[0]}"${c[0] === s.food ? ' selected' : ''}>${c[0]} ${esc(c[1])}</option>`).join('')}</optgroup></select></label>
        <label class="pq-o"><span>한글 라벨의 원재료명</span><textarea id="au-txt" class="hm-in" rows="6" maxlength="6000" spellcheck="false" placeholder="예: 밀가루(밀:미국산), 옥수수전분, 정제소금, 산도조절제(구연산)">${esc(s.txt)}</textarea></label>
        <div class="cb-f"><button type="button" class="btn btn-sm" data-act="au-nip" id="au-nip"${has ? '' : ' disabled'}>${icon('download')}영양정보표 배합비 가져오기</button><button type="button" class="link" data-act="au-clear">모두 지우기</button></div><p class="np-hint">섞어 만든 원료는 괄호 안에 속 원료까지 적어야 정확합니다. 예: 간장분말(대두, 밀, 소금)</p></form></section>
      <section aria-labelledby="au-lh">${secH('au-lh', '원료별 점검')}<div class="pnl" id="au-list">${auIngList(r)}</div></section></div>
      <section class="np-lb" aria-labelledby="au-eh">${secH('au-eh', '영문 원재료명', `<div class="xt-a">${auSeg('au-num', [['1', '번호로'], ['0', '이름으로']], s.num ? '1' : '0', '첨가물 적는 방법')}<button type="button" class="btn btn-sm" data-act="au-copy" id="au-copy"${r ? '' : ' disabled'}>${icon('copy')}복사</button></div>`)}<div class="pnl" id="au-lab">${auLabHtml(r)}</div></section></div>
      ${auSrc(['F2015L00392', 'F2015L00397', 'F2015L00439', 'F2015L00449', 'F2015L00435'], `<li><span class="sub">첨가물 ${fmt(auDb.D.code.size)}종, 식품 분류 ${fmt(auDb.D.cls.size)}개, 우리말 원료 ${fmt(auDb.D.by.size)}개. 법령 © Commonwealth of Australia, CC BY 4.0</span></li>`)}<p class="sr" role="status" id="au-st"></p>`;
  }
  const auIngOut = (list) => { const r = auRun(); if (!$('#au-lab')) return; $('#au-top').innerHTML = auIngTop(r); $('#au-lab').innerHTML = auLabHtml(r); $('#au-copy').disabled = !r; if (list) $('#au-list').innerHTML = auIngList(r); };
  async function auCopy() {
    const r = auRun(); if (!r) return; const t = P.auText(r), n = r.n.bad ? `복사했습니다. 쓸 수 없는 원료 ${r.n.bad}가지가 들어 있습니다` : r.seg.some((q) => q[1] === 2) ? '복사했습니다. 아직 채울 칸이 남아 있습니다' : '굵은 글자까지 복사했습니다';
    const html = `<p>Ingredients: ${r.seg.map(([v, k]) => (k === 1 ? `<b>${esc(v)}</b>` : esc(v))).join('')}.</p>${r.sum.length ? `<p><b>Contains ${esc(r.sum.join(', '))}.</b></p>` : ''}`;
    try { await navigator.clipboard.write([new ClipboardItem({'text/html': new Blob([html], {type: 'text/html'}), 'text/plain': new Blob([t], {type: 'text/plain'})})]); toast(n, !!r.n.bad); } catch (e) { copy(t, r.n.bad ? n : '글자만 복사했습니다. 알레르기 이름은 굵게 바꿔 주세요'); }
  }

  /* 2·3. 제품 값: 영양정보표에서 가져오거나 직접 넣음 */
  function auVals() {
    const s = auState(), num = (t) => { const n = npVal(t); return n == null || Number.isNaN(n) ? null : n; }, fv = Math.min(100, num(s.fv) || 0), fc = Math.min(100 - fv, num(s.fc) || 0);
    if (s.src === 'own') { const o = {}; AU_V.forEach((k) => { o[k] = num(s.u[k]); }); const r = P.nipOwn(o); return {ok: !!r, u: r ? r.v : null, bad: r ? r.bad : '', fib: o.fib, fv, fc, serve: num(s.serve), wet: 0, need: r ? '' : NP_OWN.filter(([k]) => !['kj', 'fib'].includes(k) && o[k] == null).map(([, l]) => l).join(', ')}; }
    const c = npCalc(), r = c.r; return {ok: !!r, u: r ? r.unit : null, fib: num(s.fib), fv, fc, serve: r && r.serve ? r.serve : null, wet: npState().wet, miss: c.miss.length};
  }
  function auValPanel(hsr) {
    const s = auState(), v = auVals(), g = NP_OWN.filter(([k]) => k !== 'fib');
    const show = v.ok ? `<dl class="au-dl">${P.NIP.map((d, i) => `<div><dt>${i ? d.ko : '열량'}</dt><dd>${v.u[i].toLocaleString('en-US')}<small>${d.u}</small></dd></div>`).join('')}</dl><p class="np-hint">${v.wet === 1 ? '물에 갠 뒤 ' : v.wet === 2 ? '굽거나 졸인 뒤 ' : ''}100g당 값이고, 1회분은 ${v.serve ? `${dec1(v.serve)}g` : '아직 없습니다'}입니다. <a class="link" href="#/export/au/nip">영양정보표에서 고치기</a>${v.miss ? ` 값이 없어 빠진 원료가 ${v.miss}개 있습니다.` : ''}</p>` : `<p class="au-no">영양정보표에 배합비를 넣으면 그 값으로 바로 확인합니다. <a class="link" href="#/export/au/nip">영양정보표 만들기</a><br>시험성적서가 있으면 ‘직접 넣기’를 고르세요.</p>`;
    const own = `${g.map(([k, l, u]) => auIn('u-' + k, l, u, k === 'kj' ? '자동' : '0', s.u[k])).join('')}${auIn('u-fib', '식이섬유', 'g', '모르면 빈칸', s.u.fib)}${auIn('serve', '1회분', s.liq ? 'mL' : 'g', '30', s.serve)}<p class="np-hint" id="au-vn">${auValNote(v)}</p>`;
    return `<section aria-labelledby="au-vh">${secH('au-vh', `제품 값 <span class="sub">${s.liq ? '100mL당' : '100g당'}</span>`, auSeg('au-src', [['nip', '영양정보표'], ['own', '직접 넣기']], s.src, '값 가져올 곳'))}<div class="pnl pad au-v">${s.src === 'own' ? own : show}${s.src === 'own' ? '' : auIn('fib', '식이섬유', 'g', '모르면 빈칸', s.fib)}${hsr ? `${auIn('fv', '과일·채소·견과·콩', '%', '0', s.fv)}${s.cat === '1' ? '' : auIn('fc', '말리거나 농축한 과일·채소', '%', '0', s.fc)}` : ''}<div class="pq-o"><span>먹는 형태</span>${auSeg('au-liq', [['0', '고체'], ['1', '액체']], s.liq ? '1' : '0', '먹는 형태')}</div>${hsr && s.cat !== '1' ? '<p class="np-hint">말린 양파, 김치 분말, 토마토 페이스트는 ‘말리거나 농축한’ 칸에 넣습니다. 견과, 콩가루, 향신료, 버섯, 김, 씨앗은 말렸어도 앞 칸에 넣습니다. 밀가루와 전분은 세지 않습니다.</p>' : ''}</div></section>`;
  }
  const auValNote = (v) => (v.bad ? esc(v.bad) : v.need ? `${v.need} 값을 넣어 주세요.` : v.ok ? `열량 ${fmt(Math.round(v.u[0]))}kJ, 호주식 탄수화물 ${dec1(v.u[4])}g. 물에 개어 먹는 제품이면 갠 뒤 값을 넣으세요.` : '');
  function auClaimList() {
    const v = auVals(), s = auState(), r = auRun(); if (!v.ok) return `<p class="nil">${s.src === 'own' ? '왼쪽 칸을 채우면' : '영양정보표에 배합비를 넣거나 값을 직접 넣으면'} 쓸 수 있는 문구가 나옵니다.</p>`;
    const l = P.auClaims({u: v.u, fib: v.fib, serve: v.serve, liq: s.liq, has: r && r.has}), g = [['ok', '쓸 수 있음', 'ok', 'tick'], ['chk', '확인하면 쓸 수 있음', 'warn', 'alert'], ['no', '쓸 수 없음', 'bad', 'x']];
    const row = (c) => { const has = c.v != null, p = has ? Math.min(100, (100 * c.v) / (c.dir === 'max' ? c.lim * 1.25 : c.lim)) : 0; return `<li><div><b lang="en">${c.en}</b><small>${c.ko}</small></div><div>${c.lim != null ? `<p class="au-m"><span>${c.base} ${has ? `<b>${Number(c.t).toLocaleString('en-US')}${c.unit}</b>` : '값 없음'}</span><span>기준 ${c.lim.toLocaleString('en-US')}${c.unit} ${c.dir === 'max' ? '이하' : '이상'}</span></p><span class="au-br" aria-hidden="true"><i class="${c.st}" style="width:${Math.max(has ? 1.5 : 0, p).toFixed(1)}%"></i>${c.dir === 'max' ? '<em></em>' : ''}</span>` : ''}${c.why ? `<small>${c.why}</small>` : ''}</div></li>`; };
    return g.map(([k, t, , ic]) => { const q = l.filter((c) => c.st === k); return q.length ? `<section class="au-g au-${k === 'ok' ? 'ok' : k === 'no' ? 'bad' : 'warn'}" aria-label="${t}"><h3>${icon(ic)}${t} <span>${q.length}</span></h3><ul class="au-l au-cl">${q.map(row).join('')}</ul></section>` : ''; }).join('');
  }
  const AU_RN = {na: ['나트륨', 'mg', 'Reduced salt', 6], sug: ['당류', 'g', 'Reduced sugar', 5], fat: ['지방', 'g', 'Reduced fat', 2], sat: ['포화지방', 'g', 'Reduced saturated fat', 3], kj: ['열량', 'kJ', 'Reduced energy', 0]};
  function auRedOut() {
    const s = auState(), v = auVals(), [l, u, en, i] = AU_RN[s.rk], ref = npVal(s.rv), r = v.ok && ref > 0 ? P.auReduce(ref, v.u[i]) : null;
    return r ? `<div class="au-rd"><span class="pill ${r.ok ? 'ok' : 'bad'}">${r.ok ? '쓸 수 있음' : '쓸 수 없음'}</span><p><b lang="en">${en}</b> 비교 제품보다 ${l}${auJosa(l, '이', '가')} <b>${r.p > 0 ? `${r.p}% 적습니다` : r.p < 0 ? `${-r.p}% 많습니다` : '같습니다'}</b>. ${r.ok ? '비교한 제품과 줄인 정도도 함께 적습니다.' : `${dec1(ref * 0.75)}${u} 이하여야 25% 줄였다고 할 수 있습니다.`}</p></div>` : `<p class="np-hint">비슷한 제품의 ${s.liq ? '100mL당' : '100g당'} ${l} 값을 넣으면 ‘줄였다(Reduced, Light)’고 적어도 되는지 나옵니다. 25% 이상 적어야 합니다.</p>`;
  }
  function auNpOut() {
    const v = auVals(), s = auState(); if (!v.ok) return ''; const c = ['1', '1D'].includes(s.cat) ? 1 : ['3', '3D'].includes(s.cat) ? 3 : 2, r = P.auNpsc({u: v.u, fib: v.fib, fv: v.fv, fc: v.fc}, c);
    return `<div class="au-np"><span class="pill ${r.ok ? 'ok' : 'bad'}">${r.ok ? '점수 통과' : '쓸 수 없음'}</span><p><b>영양 점수 ${r.score}점</b> (${r.lim}점 미만이어야 함)<small>‘뼈 건강에 좋다’처럼 몸에 좋다는 문구는 이 점수를 통과하고, 법이 정한 조합(Schedule 4)이거나 근거를 FSANZ에 미리 알린 것만 씁니다. 병을 막거나 고친다는 말은 어떤 제품도 쓸 수 없습니다(1.2.7—8).</small></p></div>`;
  }
  function auClaimHtml() {
    const s = auState();
    return `<div class="np-2 au"><div class="hg-side">${auValPanel()}<section aria-labelledby="au-rh">${secH('au-rh', '줄였다는 문구')}<div class="pnl pad au-v"><label class="pq-o"><span>영양소</span><select id="au-rk" class="hm-in">${Object.entries(AU_RN).map(([k, d]) => `<option value="${k}"${k === s.rk ? ' selected' : ''}>${d[0]}</option>`).join('')}</select></label>${auIn('rv', '비교 제품 값', AU_RN[s.rk][1], '980', s.rv)}<div class="au-w" id="au-red">${auRedOut()}</div></div></section><section aria-labelledby="au-nh">${secH('au-nh', '건강 효과 문구')}<div class="pnl" id="au-np">${auNpOut() || '<p class="nil">제품 값을 넣으면 점수가 나옵니다.</p>'}</div></section></div>
      <div class="hg-side"><section aria-labelledby="au-ch">${secT('au-ch', '영양 강조 문구', 'auclaim')}<div class="pnl" id="au-claims">${auClaimList()}</div></section></div></div>${auSrc(['F2015L00474', 'F2015L00394'], `<li><span class="sub">${AU_SAY}</span></li>`)}`;
  }

  /* 3. 건강별점 */
  const AU_CAT = [['2', '일반 식품'], ['1', '음료·젤리·빙과'], ['1D', '우유·두유 음료'], ['2D', '요구르트 같은 유제품'], ['3', '식용유·버터·유지'], ['3D', '치즈 (칼슘 320mg/100g 이상)']];
  const AU_HN = {kj: ['열량', 'kJ', 0], sat: ['포화지방', 'g', 3], sug: ['당류', 'g', 5], na: ['나트륨', 'mg', 6], fib: ['식이섬유', 'g', -1], fv: ['과일·채소·견과·콩', '%', -1], fc: ['말리거나 농축한 과일·채소', '%', -1], pro: ['단백질', 'g', -1]};
  // 공식 계산기가 받는 자릿수로 맞춘 값
  const auHq = (v) => P.auSig0({kj: v.u[0], pro: v.u[1], sat: v.u[3], sug: v.u[5], na: v.u[6], fib: v.fib || 0, fv: v.fv || 0, fc: auState().cat === '1' ? 0 : v.fc || 0});
  /* 공식 계산기로 넘기기: 공식 사이트는 다른 사이트가 부를 수 있는 API 가 없어, 값을 칸마다 복사해 옮기고 나온 별점을 적어 견줌 */
  const auSig = (v) => [auState().cat, auState().liq ? 1 : 0].concat(P.auHand(auHq(v), false).map((r) => r.t)).join('|');
  // 적어 둔 공식 결과. old: 적은 뒤 값이 바뀜, ok: 우리 계산과 같음
  function auOf() { const s = auState(), v = auVals(); if (!s.of || !v.ok) return null; const old = s.of.sig !== auSig(v), my = P.auHsr(auHq(v), s.cat).star; return {st: Number(s.of.st), at: s.of.at, old, my, ok: !old && Number(s.of.st) === my}; }
  function auOfSay() {
    const f = auOf(), s = auState(); if (!f) return '<p>나온 별점을 고르면 이 화면의 계산과 같은지 보여 주고, 날짜와 함께 적어 둡니다.</p>';
    if (f.old) return `<p class="au-ofr"><span class="pill warn">값이 바뀜</span><span>${esc(f.at)}에 별 ${f.st}개로 적은 뒤 제품 값이 바뀌었습니다. 공식 계산기에서 다시 확인해 고르세요.</span></p>`;
    if (f.ok) return `<p class="au-ofr"><span class="pill ok">같음</span><span>공식 계산기와 이 화면 모두 <b>별 ${f.st}개</b>입니다. ${esc(f.at)}에 적었습니다.</span></p>`;
    return `<p class="au-ofr"><span class="pill bad">다름</span><span>공식은 별 ${f.st}개, 이 화면은 별 ${f.my}개입니다. 라벨에는 공식 결과를 씁니다.</span></p><ul class="au-chk"><li>공식 계산기에서 고른 구분이 Category ${s.cat}인지</li><li>말리거나 농축한 과일·채소를 따로 넣었는지</li><li>빈칸 없이 0까지 넣었는지</li></ul>`;
  }
  /* 공식 엑셀 연동: 사용자가 정부 사이트에서 받은 HSR Calculator 파일을 이 브라우저(IndexedDB lkp-files)에만 두고, 그 파일의 계산식을 P.hsrRun 으로 그대로 돌림 */
  const hxDb = (mode, fn) => new Promise((ok, no) => { const r = indexedDB.open('lkp-files', 1); r.onupgradeneeded = () => r.result.createObjectStore('f'); r.onerror = () => no(r.error); r.onsuccess = () => { const t = r.result.transaction('f', mode), q = fn(t.objectStore('f')); t.oncomplete = () => { r.result.close(); ok(q.result); }; t.onerror = t.onabort = () => { r.result.close(); no(t.error); }; }; });
  const hx = {book: null, name: '', at: '', err: '', busy: false, tried: false};
  const hxDraw = () => { if (S.page !== 'export' || exState().sub !== 'au') return; if (exState().au === 'hsr') auOut(); else if (!exState().au) exDraw(); };
  async function hxLoad() {
    if (hx.tried) return; hx.tried = true; let d = null; try { d = await hxDb('readonly', (f) => f.get('hsr')); } catch (e) { return; }
    if (!d || hx.book) return; try { hx.book = await P.hsrBook(d.buf); hx.name = d.name; hx.at = d.at; } catch (e) { hx.err = '저장해 둔 공식 엑셀을 다시 읽지 못했습니다. 파일을 새로 넣어 주세요.'; } hxDraw();
  }
  async function hxTake(file) {
    if (!file || hx.busy) return; if (file.size > 2e7) { hx.err = '파일이 너무 큽니다. 공식 계산기는 1MB보다 작습니다.'; hxDraw(); return; }
    hx.busy = true; hx.err = ''; hxDraw();
    try { const buf = await file.arrayBuffer(), book = await P.hsrBook(buf); hx.book = book; hx.name = file.name.slice(0, 80); hx.at = P.todayKST(); try { await hxDb('readwrite', (f) => f.put({buf, name: hx.name, at: hx.at}, 'hsr')); toast('공식 엑셀을 연결했습니다'); } catch (e) { toast('연결했습니다. 이 브라우저에 저장하지 못해 다음에는 다시 넣어야 합니다', true); } } catch (e) { hx.err = e instanceof Error && /[가-힣]/.test(e.message) ? `${e.message}. 공식 사이트에서 받은 원본 .xlsm 파일을 넣어 주세요.` : '파일을 읽지 못했습니다. 공식 사이트에서 받은 원본 .xlsm 파일을 넣어 주세요.'; }
    hx.busy = false; hxDraw();
  }
  // 공식 파일의 계산 결과. ok: 우리 계산과 같음
  function hxNow() { const v = auVals(), c = auState().cat; if (!hx.book || !v.ok) return null; const q = auHq(v), my = P.auHsr(q, c); try { const r = P.hsrRun(hx.book, q, c); return Object.assign(r, {my, ok: r.star === my.star && r.n === my.n}); } catch (e) { return {err: true}; } }
  const auHandHtml = () => `${hxHtml()}<details class="gd-o au-on"${exState().auOn ? ' open' : ''}><summary>온라인 계산기로 확인하기</summary>${auOnHtml()}</details>`;
  function hxHtml() {
    const pick = (id, t, cls) => `<label class="btn btn-sm${cls || ''}" for="${id}">${t}</label><input type="file" class="sr" id="${id}" data-hx="1" accept=".xlsm,.xlsx">`, err = hx.err ? `<div class="la-al" role="alert">${icon('alert')}<p><b>공식 엑셀로 읽히지 않았습니다</b><span>${esc(hx.err)}</span></p></div>` : '', st = (i, t, h) => `<li><h3><i class="dq-n">${i}</i>${t}</h3>${h}</li>`;
    if (!hx.book) return `<div class="pnl">${err}<ol class="gn-st au-hx">${st(1, '공식 엑셀 받기', `<p>공식 사이트에서 약관에 동의하고 HSR Calculator 엑셀(.xlsm)을 받습니다. 이미 있으면 넘어가세요.</p><p><a class="btn btn-sm" href="${AU_CALC}" target="_blank" rel="noopener noreferrer">공식 사이트 ↗<span class="sr">, 새 창에서 열림</span></a></p>`)}${st(2, '여기에 넣기', `<div class="au-dz" id="au-dz">${hx.busy ? exWait('파일을 읽는 중') : `<p>파일을 끌어다 놓거나 고르세요.</p>${pick('au-hx', '엑셀 파일 고르기', ' btn-primary')}`}</div><p>파일은 이 브라우저에만 저장하고 밖으로 보내지 않습니다. 매크로는 실행하지 않습니다.</p>`)}${st(3, '바로 돌아갑니다', '<p>한 번만 넣으면 제품 값이 바뀔 때마다 공식 파일의 계산식으로 별점을 셈합니다. 값을 채운 공식 엑셀도 받을 수 있습니다.</p>')}</ol></div>`;
    const s = auState(), r = hxNow(), ver = hx.book.ver ? ` ${esc(hx.book.ver)}판` : '', one = s.cat === '1';
    const res = !r ? '<p class="nil">제품 값을 넣으면 공식 파일의 계산 결과가 나옵니다.</p>' : r.err ? '<p class="nil" role="alert">공식 파일이 이 값을 셈하지 못했습니다. 값이 너무 크거나 비율의 합이 100%를 넘는지 보세요.</p>'
      : `<div class="au-xr"><p class="au-hv">별 <b>${r.star}</b>개</p><span class="pill ${r.ok ? 'ok' : 'bad'}">${r.ok ? '이 화면의 계산과 같음' : `이 화면은 별 ${r.my.star}개`}</span></div><table class="dtb"><caption class="sr">공식 파일과 이 화면의 점수</caption><thead><tr><th scope="col">점수</th><th scope="col" class="num">공식 파일</th><th scope="col" class="num">이 화면</th></tr></thead><tbody>${(r.base == null ? [] : [['오르는 점수', r.base, r.my.b], ['빼 준 점수', r.mod, r.my.b - r.my.n]]).concat([['합계', r.n, r.my.n]]).map(([l, a, b]) => `<tr><th scope="row">${l}</th><td class="num"><b>${a}</b></td><td class="num">${b}</td></tr>`).join('')}</tbody></table>${r.ok ? '' : '<p class="np-hint">공식 파일이 새 판이면 계산식이 바뀌었을 수 있습니다. 라벨에는 공식 결과를 쓰세요.</p>'}`;
    const txt = (k, l, ph) => `<label class="pq-o"><span>${l}</span><input type="text" id="au-t-${k}" data-aut="${k}" class="hm-in" maxlength="60" autocomplete="off" placeholder="${ph}" value="${esc(s[k])}"></label>`;
    return `<div class="pnl">${err}<div class="au-xg"><section aria-labelledby="au-x1"><h3 id="au-x1">공식 엑셀${ver}의 계산 결과</h3>${res}</section><section aria-labelledby="au-x2"><h3 id="au-x2">값을 채운 공식 엑셀 받기${s.src === 'nip' && npState().ex ? '<span class="pill warn">지어낸 예시</span>' : ''}</h3><div class="au-xf">${txt('pn', '제품 이름 (영문)', 'Korean Pancake Mix')}${txt('pc', '회사 이름 (영문)', '비워도 됩니다')}</div><p><button type="button" class="btn btn-sm btn-primary" data-act="au-xd" id="au-xd"${r && !r.err ? '' : ' disabled'}>${icon('download')}공식 엑셀 받기</button></p><p>엑셀에서 열고 ‘편집 사용’을 누르면 엑셀이 다시 셈합니다. <b lang="en">${one ? 'Non-Dairy Beverages ONLY Calc.' : 'HSR Calculator'}</b> 시트의 2행에 있습니다.</p></section></div>
      <p class="la-src au-xs">연결한 파일 <b>${esc(hx.name)}</b> · ${esc(hx.at)} · 이 브라우저에만 저장 ${pick('au-hx', '다른 파일로 바꾸기')}<button type="button" class="link" data-act="au-xx" id="au-xx">연결 끊기</button></p></div>`;
  }
  function auOnHtml() {
    const v = auVals(), s = auState(); if (!v.ok) return '<div class="pnl"><p class="nil">제품 값을 넣으면 공식 계산기에 옮길 값이 순서대로 나옵니다.</p></div>';
    const done = exState().auCp || {}, st = (i, t, h) => `<li><h3><i class="dq-n">${i}</i>${t}</h3>${h}</li>`, kbd = (t) => `<b class="gn-bt" lang="en">${t}</b>`;
    const li = (r) => { const no = r.k === 'fib' && v.fib == null; return `<li><div><b>${AU_HN[r.k][0]}</b><small><span lang="en">${r.en}</span>${no ? ' · 값을 몰라 0' : ''}</small></div><button type="button" class="gn-cp${no ? ' fx' : ''}${done[r.k] === r.t ? ' on' : ''}" id="au-cp-${r.k}" data-act="au-cp" data-k="${r.k}" data-v="${esc(r.t)}" aria-label="${AU_HN[r.k][0]} ${esc(r.t)} 복사"><span>${esc(r.t)}</span><small>${r.u}</small>${icon('copy')}</button></li>`; };
    return `<div class="pnl">${s.src === 'nip' && npState().ex ? '<p class="og-need" role="status"><b>지어낸 예시입니다.</b> 제품의 값으로 바꾼 뒤 옮겨 적으세요.</p>' : ''}<ol class="gn-st au-ho">${st(1, '공식 계산기 열기', `<p>새 창으로 열립니다. 약관을 읽고 동의합니다.</p><p><a class="btn btn-sm btn-primary" id="au-go" href="${AU_CALC}" target="_blank" rel="noopener noreferrer">공식 계산기 ↗<span class="sr">, 새 창에서 열림</span></a></p><p>구분은 ${kbd('Category ' + s.cat)} (${AU_CAT.find((c) => c[0] === s.cat)[1]})을 고르고, 회사명과 제품명을 직접 적습니다.</p>`)}${st(2, '값 옮기기', `<p>누르면 복사됩니다. 칸 이름이 조금 달라도 영양소와 단위가 같은 칸에 붙여 넣으세요.</p><ol class="gn-ls tw">${P.auHand(auHq(v), s.liq).map(li).join('')}</ol>`)}${st(3, '공식 결과 적기', `<p>별점은 공식 화면 오른쪽 위에 나옵니다.</p><label class="pq-o"><span>공식 계산기의 별점</span><select id="au-of" class="hm-in"><option value="">아직 안 함</option>${[5, 4.5, 4, 3.5, 3, 2.5, 2, 1.5, 1, 0.5].map((n) => `<option value="${n}"${s.of && Number(s.of.st) === n ? ' selected' : ''}>별 ${n}개</option>`).join('')}</select></label><div id="au-ofs" role="status">${auOfSay()}</div>`)}</ol></div>`;
  }
  function auHsrOut() {
    const v = auVals(), c = auState().cat; if (!v.ok) return '<p class="nil">제품 값을 넣으면 별점과 점수가 나옵니다.</p>';
    const q = auHq(v), r = P.auHsr(q, c), dr = P.auHsr(q, c, true).star, of = auOf(), xn = hxNow(), use = P.AU_HSR.C[c][1], up = P.auHsrUp(q, c).filter((d) => d.k !== 'fv' || q.fv > 0), T = P.AU_HSR.T[P.AU_HSR.C[c][0]], mx = Math.max(10, ...Object.values(r.pt), r.p, r.f, r.v);
    const line = (l, val, n, cls, note) => `<tr><th scope="row">${l}${note ? `<small>${note}</small>` : ''}</th><td class="num">${val}</td><td class="bar-c"><span class="fn-bar" aria-hidden="true"><i class="${cls}" style="width:${((100 * n) / mx).toFixed(1)}%"></i></span></td><td class="num"><b>${cls === 'dn' && n ? '−' : ''}${n}</b></td></tr>`, val = (k) => `${q[k].toLocaleString('en-US')}${AU_HN[k][1]}`;
    const say = (d) => { const [l, u] = AU_HN[d.k]; return `<li><span>${l}${auJosa(l, '을', '를')} <b>${d.to.toLocaleString('en-US')}${u} ${d.dir === 'down' ? '이하' : '이상'}</b>${d.dir === 'down' ? '로 낮추면' : '으로 높이면'}</span><small>지금 ${d.from.toLocaleString('en-US')}${u}${d.from ? `, ${Math.abs(Math.round((100 * (d.to - d.from)) / d.from))}% ${d.dir === 'down' ? '줄이기' : '늘리기'}` : ''}</small><b class="au-s">별 ${d.star}개</b></li>`; };
    return `<div class="au-hs"><img src="${LA_DIR}hsr/${r.star}.png" width="180" height="180" alt="건강별점 ${r.star}개 표시"><div><p class="au-hv">별 <b>${r.star}</b>개</p><small>점수 ${r.n}점. 낮을수록 별이 많습니다.<br>공식 엑셀 4.2판과 같은 계산식입니다.${dr === r.star ? '' : `<br>의무화 초안 계산식으로는 별 ${dr}개입니다.`}</small>${(xn && xn.ok) || (of && of.ok) ? `<p class="au-ofp"><span class="pill ok">${icon('tick')}${xn && xn.ok ? '공식 엑셀로 확인함' : '공식 계산기와 같음'}</span></p>` : ''}</div></div>
      <div class="hp-s au-ht"><table class="dtb"><caption class="sr">별점 점수 계산</caption><thead><tr><th scope="col">항목</th><th scope="col" class="num">${auState().liq ? '100mL당' : '100g당'}</th><th scope="col" class="bar-c"><span class="sr">크기</span></th><th scope="col" class="num">점수</th></tr></thead><tbody>${Object.keys(T).map((k) => line(AU_HN[k][0], val(k), r.pt[k], 'up')).join('')}${use.includes('P') ? line('단백질', `${q.pro.toLocaleString('en-US')}g`, r.p, 'dn', r.blk ? '나쁜 점수가 13점 이상이라 빼 주지 않음' : '') : ''}${use.includes('F') ? line('식이섬유', v.fib == null ? '모름' : `${q.fib}g`, r.f, 'dn') : ''}${use.includes('V') ? line('과일·채소·견과·콩', `${dec1(q.fv + q.fc)}%`, r.v, 'dn', q.fc ? `그 가운데 말리거나 농축한 것 ${dec1(q.fc)}%` : '') : ''}</tbody><tfoot><tr><th scope="row">합계</th><td></td><td class="bar-c"></td><td class="num"><b>${r.n}</b></td></tr></tfoot></table></div>
      ${up.length ? `<div class="au-up"><h3>한 가지만 바꿔 별을 올리려면</h3><ul>${up.map(say).join('')}</ul></div>` : r.star >= 5 ? '' : '<div class="au-up"><h3>한 가지만 바꿔 별을 올리려면</h3><p class="np-hint">한 가지만 바꿔서는 다음 별까지 가지 못합니다. 나트륨과 열량을 함께 낮춰 보세요.</p></div>'}
      <p class="la-src">그림 © FSANZ, P1067 2차 문서의 Schedule 31 초안 그대로. 등록상표라 라벨에 넣을 파일은 ${dcOut(AU_ART, '공식 사이트')}에서 약관에 동의하고 받습니다.</p>`;
  }
  function auHsrHtml() {
    const s = auState(), step = [['지금', '자율 표시', '붙이지 않아도 됩니다. 붙이려면 정해진 계산식과 그림을 씁니다.', 1], ['2026-12-23', '2차 의견수렴 끝', '포장 식품 대부분에 의무로 하자는 초안을 FSANZ가 정리하고 있습니다.', 1], ['고시 뒤 3년', '바꾸는 기간', '예전 라벨과 새 라벨을 모두 쓸 수 있습니다.', 0], ['그 뒤 2년', '재고 소진', '바꾸는 기간에 포장한 제품까지 팔 수 있습니다.', 0]];
    return `<div class="np-2 au"><div class="hg-side"><section aria-labelledby="au-kh">${secH('au-kh', '별점 식품 구분')}<div class="pnl pad"><label class="pq-o"><span>구분</span><select id="au-cat" class="hm-in">${AU_CAT.map(([k, l]) => `<option value="${k}"${k === s.cat ? ' selected' : ''}>${l}</option>`).join('')}</select></label><p class="np-hint au-h1">부침가루·튀김가루·김치·소스는 ‘일반 식품’입니다. 포장에 물에 개어 먹으라고 적었으면 갠 뒤 값으로, 계란이나 우유를 넣으라고 적었으면 가루 그대로의 값으로 셉니다.</p></div></section>${auValPanel(true)}</div>
      <section class="np-lb" aria-labelledby="au-hh">${secT('au-hh', '건강별점', 'auhsr')}<div class="pnl" id="au-hsr">${auHsrOut()}</div></section></div>
      <section class="au-hd" aria-labelledby="au-dh">${secT('au-dh', '정부 공식 계산기 연동', 'auhsr')}<div id="au-hand">${auHandHtml()}</div></section>
      <section aria-labelledby="au-ph">${secH('au-ph', '의무가 되는 일정', dcOut(AU_P, 'P1067 진행 상황'))}<ol class="pnl au-tl">${step.map(([d, h, t, on]) => `<li${on ? ' class="on"' : ''}><small>${d}</small><b>${h}</b><p>${t}</p></li>`).join('')}</ol></section>
      <footer class="xs"><h2 class="sr">자료 출처</h2><ul><li><span class="stg s-done"><i aria-hidden="true"></i>${dcOut('https://www.foodstandards.gov.au/sites/default/files/2026-10/P1067%20Call%20for%20submissions-2nd%20CFS_0.pdf', '점수표와 의무화 초안')}</span><span class="sub">FSANZ, 2026년 10월, 확정 전</span></li><li><span class="stg s-done"><i aria-hidden="true"></i>${dcOut(AU_SD5, '지금 제도의 과일·채소 점수')}</span><span class="sub">FSANZ 기술 문서 표 18</span></li><li><span class="sub">${AU_SAY}</span></li></ul></footer>`;
  }

  /* 4. 용량 글자 */
  function auPackOut() {
    const s = auState(), n = (k) => npVal(s[k]) || 0, w = n('w'), h = n('h'), d = n('dp'), m = Math.max(w, h, d), c = P.auChar(m), net = `${s.net.trim() || '226'} ${s.un}`;
    const pic = () => { const K = Math.min(210 / w, 210 / h), W = w * K, H = h * K, x0 = 24, y0 = (270 - H) / 2, fs = (c * K) / 0.716, tx = x0 + W * 0.5, ty = y0 + H * 0.82, r = Math.max(12, net.length * fs * 0.32), z = 34, zf = z / 0.716, half = net.length * zf * 0.27, X = 420, Y = 135, R = 108; return `<svg viewBox="0 0 560 270" role="img" aria-label="앞면 ${w}×${h}mm에 높이 ${c}mm로 적은 내용량"><rect x="${x0}" y="${y0.toFixed(1)}" width="${W.toFixed(1)}" height="${H.toFixed(1)}" rx="4" fill="#F9FAFB" stroke="#98A2B3"/><path d="M${tx} ${(ty - r).toFixed(1)}L${X} ${Y - R}M${tx} ${(ty + r).toFixed(1)}L${X} ${Y + R}" stroke="#D0D5DD"/><circle cx="${tx}" cy="${ty.toFixed(1)}" r="${r.toFixed(1)}" fill="#fff" stroke="#2F55EB"/><text x="${tx}" y="${(ty + fs * 0.36).toFixed(1)}" text-anchor="middle" font-family="Arial, sans-serif" font-size="${fs.toFixed(2)}" fill="#101828">${esc(net)}</text><circle cx="${X}" cy="${Y}" r="${R}" fill="#fff" stroke="#2F55EB" stroke-width="1.5"/><text x="${X - 22}" y="${Y + z / 2}" text-anchor="middle" font-family="Arial, sans-serif" font-size="${zf.toFixed(1)}" fill="#101828">${esc(net)}</text><path d="M${(X - 22 + half + 8).toFixed(1)} ${Y + z / 2}h10m-5 0v${-z}m-5 0h10" stroke="#2F55EB" fill="none" stroke-width="1.5"/><text x="${X}" y="${Y + 52}" text-anchor="middle" font-family="Arial, sans-serif" font-size="15" font-weight="700" fill="#2F55EB">${c}mm</text></svg>`; };
    const row = [['120mm 이하', 2], ['120mm 넘고 230mm 이하', 2.5], ['230mm 넘고 360mm 이하', 3.3], ['360mm 넘음', 4.8]];
    return `${c ? `<p class="au-hv au-pk">숫자와 단위 모두 <b>${c}</b>mm 이상<small>가장 긴 변 ${dec1(m)}mm</small></p>${w && h ? `<div class="np-pw au-pv">${pic()}</div>` : ''}` : '<p class="nil">포장 크기를 넣으면 글자 높이가 나옵니다.</p>'}
      <div class="hp-s au-ht"><table class="dtb"><caption class="sr">포장 크기별 글자 높이</caption><thead><tr><th scope="col">가장 긴 변</th><th scope="col" class="num">글자 높이</th></tr></thead><tbody>${row.map(([l, v]) => `<tr${v === c ? ' class="on"' : ''}><th scope="row">${l}</th><td class="num"><b>${v.toFixed(1)}</b> mm 이상</td></tr>`).join('')}</tbody></table></div>`;
  }
  function auPackHtml() {
    const s = auState(), li = [['위치', '제품을 진열했을 때 보이는 앞면. 앞면이 둘 이상이면 적어도 두 곳에 적습니다.', '4.10'], ['방향과 자리', '제품 이름이나 상표 가까이에 같은 방향으로 적습니다.', '4.11'], ['여백', '포장 끝에서 2mm, 다른 글자나 그림에서도 사방 2mm를 띄웁니다.', '4.11'], ['색', '바탕과 뚜렷이 다른 색으로 인쇄합니다. 바탕색 그대로 눌러 새기면 높이가 3배여야 합니다.', '4.12'], ['단위', 'g, kg, mL처럼 영어로 쓰는 미터 단위. 1보다 작은 수는 0.5kg처럼 0을 붙입니다.', '4.11'], ['쓸 수 없는 말', '‘gross mass’처럼 포장 무게를 더한 표현은 쓰지 않습니다.', '4.28']];
    return `<div class="np-2 au"><div class="hg-side"><section aria-labelledby="au-gh">${secT('au-gh', '포장 크기', 'aupack')}<form class="pnl pad au-v" autocomplete="off">${auIn('w', '앞면 가로', 'mm', '150', s.w)}${auIn('h', '앞면 세로', 'mm', '210', s.h)}${auIn('dp', '두께', 'mm', '40', s.dp)}<div class="pq-o"><span>내용량</span><span class="au-nt"><input type="text" inputmode="decimal" id="au-x-net" data-au="net" class="hm-in num" maxlength="7" autocomplete="off" aria-label="내용량 숫자" placeholder="226" value="${esc(s.net)}"><select id="au-un" class="hm-in" aria-label="단위">${['g', 'kg', 'mL', 'L'].map((u) => `<option${u === s.un ? ' selected' : ''}>${u}</option>`).join('')}</select></span></div></form></section>
      <section aria-labelledby="au-rl">${secH('au-rl', '적는 방법')}<div class="pnl"><ul class="og-r">${li.map(([h, t, n]) => `<li>${icon('tick')}<div><b>${h}</b><span>${t} <small>${n}</small></span></div></li>`).join('')}</ul></div></section></div>
      <section class="np-lb" aria-labelledby="au-oh">${secH('au-oh', '내용량 글자 높이')}<div class="pnl" id="au-pack">${auPackOut()}</div></section></div>${auSrc(['F2009L03479'], `<li><span class="sub">${AU_SAY}</span></li>`)}`;
  }

  /* 5. 수입검사: 집중 검사 품목과 불합격 사례 */
  function auCheckHtml() {
    if (!auDb.D) return auOff() + ifHtml();
    const s = auState(), r = auRun(), mine = new Map((r ? r.risk : []).map((q) => [q.k, q])), all = auDb.D.reg.risk, some = all.filter(([k]) => P.AU_RISK[k][3] || mine.has(k)), l = (s.rl ? all : some).slice().sort((a, b) => (mine.has(b[0]) ? 1 : 0) - (mine.has(a[0]) ? 1 : 0));
    const row = ([k, t]) => { const q = P.AU_RISK[k], m = mine.get(k); return `<li${m ? ' class="on"' : ''}><div><b>${q[0]}</b><small lang="en">${esc(t)}</small></div><div>${m ? `<span class="pill ${m.on ? 'warn' : 'new'}">${esc(m.n.slice(0, 2).join(', '))} · ${m.on ? '우리 제품 해당' : '따로 보낼 때만'}</span>` : ''}${q[2] ? `<span class="pill">${q[2] === 'g' ? '정부 증명서' : '안전관리 인증서'}</span>` : ''}</div></li>`; };
    return `<section aria-labelledby="au-ih">${secT('au-ih', '검사하는 비율', 'aucheck')}${scHtml('수입검사 비율', [{l: '집중 검사 품목, 처음', v: '100', small: '%', mtr: 100, f: '들어오는 모든 물량을 검사합니다'}, {l: '5번 이어서 합격하면', v: '25', small: '%', mtr: 25, f: '넷 중 하나를 무작위로 검사합니다'}, {l: '20번 더 합격하면', v: '5', small: '%', mtr: 5, f: '한 번 떨어지면 다시 100%'}, {l: '그 밖의 모든 식품', v: '5', small: '%', mtr: 5, f: '라벨과 첨가물도 함께 봅니다'}])}</section>
      <section aria-labelledby="au-jh">${secH('au-jh', '집중 검사 품목', auSeg('au-rl', [['0', `한국에서 자주 보내는 식품 ${some.length}`], ['1', `전체 ${all.length}`]], s.rl ? '1' : '0', '보기'))}<div class="pnl"><ul class="au-r">${l.map(row).join('')}</ul><p class="la-src">쇠고기·조개·금지 식물은 섞인 제품에도 걸리고, 나머지는 그 식품을 그대로 보낼 때 해당합니다. ${r ? '' : '원재료를 넣으면 우리 원료에 해당하는 품목이 표시됩니다.'}</p></div></section>${ifHtml()}${auSrc(['F2019L01233', 'F2019L01006'])}`;
  }

  /* 한눈에: 제품 하나를 어디까지 확인했는지 */
  function auRevHtml() {
    const v = auRev(), D = auDb.D, nw = auNew(), st = v.busy ? '<span class="pill" role="status"><span class="spin"></span>확인 중</span>' : v.err ? '<span class="pill warn">연결 안 됨</span>' : nw.length ? `<span class="pill warn">새 판 ${nw.length}개</span>` : v.at ? '<span class="pill ok">바뀐 것 없음</span>' : '<span class="pill">아직 확인 전</span>';
    const row = (k) => { const on = nw.includes(k); return `<li><div>${dcOut(`${NP_L}${k}/latest/text`, AU_LAW[k][0])}<small>${AU_LAW[k][1]}</small></div><span class="mono">${D.reg.v[k][1]}${on ? ` → ${v.d[k]}` : ''}</span>${on ? '<span class="pill warn">새 판</span>' : ''}</li>`; };
    return `<section id="au-rv" aria-labelledby="au-vv">${secH('au-vv', `적용한 규정 ${st}`, `<span class="la-at">${v.at ? `<small>${laWhen(v.at)} 호주 법령등록부 확인</small>` : ''}<button type="button" class="btn btn-sm" data-act="au-rev" id="au-rev"${v.busy ? ' disabled' : ''}>${icon('cycle')}다시 확인</button></span>`)}<div class="pnl">${nw.length ? `<div class="la-al la-t" role="status">${icon('alert')}<p><b>새 판이 나온 규정이 있습니다</b><span>이 화면은 아래 날짜의 판으로 판정합니다. 라벨을 확정하기 전에 새 판을 확인하세요.</span></p></div>` : ''}<ul class="au-rv">${Object.keys(AU_LAW).map(row).join('')}</ul></div></section>`;
  }
  function auWhy() {
    const f = exState().fl, kr = f && f.rows ? P.ifPick(f.rows, {kr: true}) : null;
    return kr ? `<ol class="if-r au-y">${kr.top.slice(0, 6).map(([w, n]) => `<li><span>${esc(w)}</span><b>${fmt(n)}</b><span class="xb" aria-hidden="true"><i style="width:${Math.max(2, (100 * n) / kr.top[0][1]).toFixed(1)}%"></i></span></li>`).join('')}</ol><p class="la-src">2019년 6월부터 한국산 ${fmt(kr.n)}건. 한 건에 이유가 여럿일 수 있습니다.</p>` : f && f.err ? '<p class="nil">자료를 받지 못했습니다.</p>' : exQWait(4);
  }
  function auHomeHtml() {
    if (!auDb.D) return auOff();
    const s = auState(), r = auRun(), v = auVals(), og = ogNow(), pk = P.auChar(Math.max(...['w', 'h', 'dp'].map((k) => npVal(s[k]) || 0))), cl = v.ok ? P.auClaims({u: v.u, fib: v.fib, serve: v.serve, liq: s.liq, has: r && r.has}).filter((c) => c.st === 'ok') : [], hs = v.ok ? P.auHsr(auHq(v), s.cat) : null, of = auOf(), hn = hxNow(), bad = r ? r.n.bad : 0, wn = r ? r.n.warn : 0, touched = !!store.get('lkp-origin');
    const no = ['아직', '', '']; const card = (k, t, d, [p, c, say]) => `<li><a href="#/export/au/${k}">${icon(AU_TAB.find((q) => q[0] === k)[2])}<span><b>${t}</b><small>${say || d}</small></span><span class="pill ${c}">${p}</span></a></li>`;
    const list = [
      card('ing', '원재료', '한글 원재료명을 붙여 넣으면 쓸 수 있는지 보고 영어로 바꿉니다', r ? (bad ? [`쓸 수 없음 ${bad}`, 'bad', `${r.list.filter((q) => q.s === 'bad').slice(0, 3).map((q) => esc(q.n)).join(', ')}${bad > 3 ? ' 등' : ''}`] : wn ? [`확인 필요 ${wn}`, 'warn', `${r.list.filter((q) => q.s === 'warn').slice(0, 3).map((q) => esc(q.n)).join(', ')}${wn > 3 ? ' 등' : ''}`] : ['걸린 것 없음', 'ok', `원료 ${r.list.length}가지`]) : no),
      card('nip', '영양정보표', '배합비로 정부 계산기와 같은 표를 만듭니다', npCalc().r ? ['만듦', 'ok', `100g당 ${fmt(npCalc().r.unit[0])}kJ, 나트륨 ${fmt(npCalc().r.unit[6])}mg`] : no),
      card('claim', '강조 문구', 'Low fat, Source of protein 같은 말을 써도 되는지 봅니다', v.ok ? [`쓸 수 있음 ${cl.length}`, cl.length ? 'ok' : '', cl.length ? cl.slice(0, 3).map((c) => c.en).join(', ') : '기준에 드는 문구가 없습니다'] : no),
      card('hsr', '건강별점', '앞면에 붙이는 별점을 미리 셉니다. 의무화가 논의 중입니다', hs ? (hn && hn.ok ? [`별 ${hs.star}개`, 'ok', `공식 엑셀${hx.book.ver ? ` ${esc(hx.book.ver)}판` : ''}으로 확인함`] : hn && !hn.err ? [`공식 별 ${hn.star}개`, 'warn', `이 화면의 계산은 별 ${hs.star}개라 다릅니다`] : of && of.ok ? [`별 ${hs.star}개`, 'ok', '공식 계산기와 같음'] : of && !of.old ? [`공식 별 ${of.st}개`, 'warn', `이 화면의 계산은 별 ${hs.star}개라 다릅니다`] : [`별 ${hs.star}개`, 'new', of ? '값이 바뀌어 공식 계산기 확인이 다시 필요합니다' : '공식 계산기 확인 전']) : no),
      card('origin', '원산지 라벨', '호주 정부 도구가 만든 원본 라벨을 받습니다', touched && og.okAu && !og.need.length ? ['고름', 'ok', esc(og.text)] : no),
      card('pack', '용량 글자', '포장 크기에 맞는 내용량 글자 높이를 알려 줍니다', pk ? [`${pk}mm 이상`, 'new', `가장 긴 변 ${dec1(Math.max(...['w', 'h', 'dp'].map((k) => npVal(s[k]) || 0)))}mm`] : no),
      card('check', '수입검사', '집중 검사 품목과 한국산이 떨어진 이유를 봅니다', r ? ((l) => (l.length ? [`집중 검사 ${l.length}`, 'warn', l.slice(0, 2).map((q) => P.AU_RISK[q.k][0]).join(', ')] : ['집중 검사 아님', 'ok', r.risk.length ? `${esc(r.risk[0].n[0])}${auJosa(r.risk[0].n[0], '은', '는')} 그것만 따로 보낼 때 집중 검사를 받습니다` : '집중 검사 품목에 드는 원료가 없습니다']))(r.risk.filter((q) => q.on)) : no)
    ];
    return `<div class="xg au-hm"><section aria-labelledby="au-oh">${secT('au-oh', '제품 하나 점검하기', 'au')}<ul class="pnl au-go">${list.join('')}</ul></section>
      <div class="hg-side"><section aria-labelledby="au-yh">${secH('au-yh', '한국산이 떨어진 이유', `<a class="lk" href="#/export/au/check">모두 보기${icon('chev')}</a>`)}<div class="pnl" id="au-why">${auWhy()}</div></section><section aria-labelledby="au-mh">${secH('au-mh', '함께 볼 것')}<div class="pnl"><ul class="dq-u"><li><a class="link" href="#/export/customs/label/AU">호주·뉴질랜드 라벨 예시</a><small>포장에 적는 자리를 번호로 설명</small></li><li>${dcOut('https://www.foodstandards.gov.au/food-standards-code/legislation', '식품기준코드 전체')}<small>FSANZ, 영어</small></li><li>${dcOut('https://bicon.agriculture.gov.au/', 'BICON 생물보안 수입 조건')}<small>고기·계란·우유·꿀이 든 제품</small></li></ul></div></section></div></div>${auRevHtml()}<p class="la-src au-say">${AU_SAY} 법령 © Commonwealth of Australia, CC BY 4.0.</p>`;
  }
  const auHtml = () => { const k = exState().au; return k === 'ing' ? auIngHtml() : k === 'claim' ? auClaimHtml() : k === 'hsr' ? auHsrHtml() : k === 'pack' ? auPackHtml() : k === 'check' ? auCheckHtml() : auHomeHtml(); };

  /* 글자를 치는 동안에는 칸을 두고 결과만 바꿉니다 */
  function auOut() {
    const v = $('#au-vn'); if (v) v.innerHTML = auValNote(auVals());
    [['#au-claims', auClaimList], ['#au-red', auRedOut], ['#au-np', () => auNpOut() || '<p class="nil">제품 값을 넣으면 점수가 나옵니다.</p>'], ['#au-hsr', auHsrOut], ['#au-hand', auHandHtml], ['#au-pack', auPackOut]].forEach(([q, f]) => { const e = $(q); if (e) e.innerHTML = f(); });
  }
  document.addEventListener('input', (e) => {
    const t = e.target, d = t.dataset || {}; if (S.page !== 'export') return; const s = t.id === 'au-txt' || d.au || d.aufix || d.aut ? auState() : null; if (!s) return;
    if (d.aut) { s[d.aut] = t.value; auSave(); return; }
    if (t.id === 'au-txt') { s.txt = t.value; s.ex = false; auSave(); auIngOut(true); return; }
    if (d.aufix) { if (d.aufix === 'al') return; const f = (s.fix[d.key] = s.fix[d.key] || {en: '', q: '', al: null}); f[d.aufix] = d.aufix === 'q' ? t.value.trim().toLowerCase() : t.value; auSave(); auFixRow(t, d.key); return; }
    if (d.au.startsWith('u-')) s.u[d.au.slice(2)] = t.value; else s[d.au] = t.value;
    if (npBad(t.value)) t.setAttribute('aria-invalid', 'true'); else t.removeAttribute('aria-invalid'); auSave(); auOut();
  });
  document.addEventListener('change', (e) => {
    const t = e.target, d = t.dataset || {}; if (d.hx) { hxTake(t.files && t.files[0]); t.value = ''; return; } if (S.page !== 'export' || !(d.aufix || /^au-(food|cat|rk|un|of)$/.test(t.id))) return; const s = auState(), id = t.id;
    if (d.aufix) { const f = (s.fix[d.key] = s.fix[d.key] || {en: '', q: '', al: null}); if (d.aufix === 'al') f.al = t.value ? [t.value] : []; if (!f.en && !f.q && !f.al) delete s.fix[d.key]; auSave(); auFixRow(t, d.key); return; }
    if (id === 'au-of') { const v = auVals(); s.of = t.value && v.ok ? {st: t.value, sig: auSig(v), at: P.todayKST()} : null; auSave(); $('#au-ofs').innerHTML = auOfSay(); $('#au-hsr').innerHTML = auHsrOut(); return; }
    s[id.slice(3)] = t.value; auSave(); exDraw(); const b = document.getElementById(id); if (b) b.focus({preventScroll: true});
  });
  document.addEventListener('toggle', (e) => { if (e.target.classList && e.target.classList.contains('au-on')) exState().auOn = e.target.open; }, true);
  ['dragover', 'dragleave', 'drop'].forEach((n) => document.addEventListener(n, (e) => { const z = e.target.closest && e.target.closest('#au-dz'); if (!z) return; e.preventDefault(); z.classList.toggle('on', n === 'dragover'); if (n === 'drop') hxTake(e.dataTransfer.files[0]); }));
  // 공식 계산기는 넓은 화면이면 오른쪽 절반 창으로 띄워 값을 보며 옮길 수 있게. 막히면 보통 링크처럼 새 탭으로
  document.addEventListener('click', (e) => {
    const a = e.target.closest && e.target.closest('#au-go'); if (!a || e.ctrlKey || e.metaKey || e.shiftKey || innerWidth < 1000) return;
    const w = Math.round(screen.availWidth / 2), p = window.open('about:blank', 'lkHsr', `popup,width=${w},height=${screen.availHeight},left=${(screen.availLeft || 0) + screen.availWidth - w},top=${screen.availTop || 0}`); if (!p) return;
    e.preventDefault(); try { p.opener = null; } catch (x) { /* 무시 */ } p.location.replace(a.href);
  });
  // 칸을 고치는 동안에는 그 줄의 글자만 바꾸고, 목록을 벗어나면 다시 나눠 그림(누르던 칸이 사라지지 않게)
  function auFixRow(t, key) { const r = auRun(), li = t.closest('li'), v = r && r.list.find((q) => P.auKey(q.n) === key); auIngOut(false); if (!li || !v) return; li.querySelector('small[lang]').textContent = auEn(v); const p = li.querySelector('p'); if (p) p.textContent = v.t; }
  document.addEventListener('focusout', (e) => { const l = e.target.dataset && e.target.dataset.aufix && e.target.closest('#au-list'); if (l) setTimeout(() => { if (l.isConnected && !l.contains(document.activeElement)) auIngOut(true); }, 0); });
  function auAct(k, d) {
    const s = auState(), x = exState(); let to = d.k != null ? `${k}-${d.k}` : k;
    if (k === 'au-load') { auLoad(true); exDraw(); return; } if (k === 'au-rev') { auLoad(true); return; } if (k === 'au-copy') { auCopy(); return; }
    if (k === 'au-xx') { hxDb('readwrite', (f) => f.delete('hsr')).catch(() => {}); Object.assign(hx, {book: null, name: '', at: '', err: ''}); auOut(); toast('연결을 끊고 저장한 파일을 지웠습니다'); return; }
    if (k === 'au-xd') { const v = auVals(), n = s.pn.trim(); if (!hx.book || !v.ok) return; P.hsrFill(hx.book, auHq(v), s.cat, n, s.pc.trim()).then((b) => { lbSave(new Blob([b], {type: 'application/vnd.ms-excel.sheet.macroEnabled.12'}), `HSR_Calculator_${hx.book.ver || 'filled'}_${(n || 'product').replace(/[^\w-]+/g, '-').slice(0, 40)}_${P.todayKST()}.xlsm`); toast('값을 채운 공식 엑셀을 저장했습니다'); }, () => toast('파일을 만들지 못했습니다', true)); return; }
    if (k === 'au-cp') { const b = document.getElementById('au-cp-' + d.k); (x.auCp = x.auCp || {})[d.k] = d.v; copy(d.v, `${AU_HN[d.k][0]} ${d.v} 복사했습니다`); if (b) b.classList.add('on'); return; }
    if (k === 'au-num') s.num = d.k === '1'; if (k === 'au-src') s.src = d.k; if (k === 'au-liq') s.liq = d.k === '1'; if (k === 'au-rl') s.rl = d.k === '1';
    if (k === 'au-ex' || k === 'au-clear' || k === 'au-nip') {
      const old = [s.txt, s.ex, s.fix], had = s.txt.trim() && !s.ex;
      if (k === 'au-nip') { const c = npCalc(); if (!c.r) { toast('영양정보표에 원료와 양을 먼저 넣어 주세요', true); return; } s.txt = npState().rows.map((r, i) => [r, c.r.w[i]]).filter((q) => q[1] > 0).sort((a, b) => b[1] - a[1]).map(([r, w]) => `${npName(r).replace(/[,(){}[\]]/g, ' ').trim()} ${Math.round(w * 1e4) / 100}%`).join(', '); s.ex = npState().ex; } else { s.txt = k === 'au-ex' ? AU_EX : ''; s.ex = k === 'au-ex'; if (k === 'au-clear') s.fix = {}; }
      if (k !== 'au-ex') to = 'au-txt';
      toast(k === 'au-ex' ? '지어낸 원재료로 채웠습니다' : k === 'au-nip' ? '배합비를 가져왔습니다. 속 원료는 괄호로 더 적어 주세요' : '원재료를 지웠습니다', false, had ? {label: '되돌리기', fn: () => { [s.txt, s.ex, s.fix] = old; auSave(); if (S.page === 'export' && x.au === 'ing') exDraw(); }} : undefined);
    }
    auSave(); exDraw(); const el = document.getElementById(to); if (el) el.focus({preventScroll: true});
  }
  /* 호주 식품 규제 끝 */

  function exDirty(form) { const b = form.querySelector('button[type=submit]'); if (b && form.dataset.exsave !== 'new' && !exState().busy.save) { const on = [...form.querySelectorAll('input')].some((i) => i.value !== i.defaultValue); b.disabled = !on; b.classList.toggle('btn-primary', on); } }
  /* 동작 */
  // 번호 여러 개를 한 번에: 하나씩 조회해 바로 목록에 저장
  async function exBulk(list) {
    const x = exState(), bad = []; let ok = 0;
    x.busy.decl = true; x.declErr = ''; x.found.decl = null;
    for (const no of list) {
      x.bulk = `${fmt(list.length)}건 중 ${fmt(ok + bad.length + 1)}번째 조회 중`; exDraw();
      try { const r = await apiPost({action: 'shipSave', kind: 'decl', q: {no}, buyer: '', memo: ''}, '목록을 새로고침해 확인해 주세요.'); x.ships = (x.ships || []).filter((s) => s.id !== r.item.id).concat([r.item]); ok++; } catch (e) { bad.push([no, e.message || String(e)]); if (/_key_/.test(e.code || '')) break; }
    }
    x.busy.decl = false; x.bulk = ''; x.form.no = bad.map((b) => b[0]).join(' '); const i = $('#ex-no'); if (i) { i.value = x.form.no; i.defaultValue = x.form.no; }
    if (bad.length) x.declErr = `${fmt(ok)}건 저장, ${fmt(bad.length)}건 실패. 실패한 번호만 칸에 남겨 두었습니다. ${bad[0][1]}`;
    if (ok) toast(`수출 건 ${fmt(ok)}건을 목록에 저장했습니다`);
    exDraw();
  }
  const exNos = (v) => String(v).split(/[\s,;]+/).map((t) => t.replace(/[^0-9A-Za-z]/g, '').toUpperCase()).filter((t) => t.length >= 14 && t.length <= 16);
  async function exLookup(w, p) {
    const x = exState(), ek = w + 'Err';
    x[ek] = ''; x.found[w] = null; x.busy[w] = true; if (x.draft) x.draft.new = null; exDraw();
    try { x.found[w] = await apiGet(Object.assign({action: w}, p)); } catch (e) { x[ek] = e.message || String(e); if (/_key_(invalid|missing)$/.test(e.code || '')) x.keyOpen = w; }
    x.busy[w] = false; exDraw();
    const el = x[ek] ? $(w === 'decl' ? '#ex-no' : x.form.mode === 'bl' ? '#ex-bl' : '#ex-mt') : $('.xfd'); if (el) { if (x[ek]) el.focus(); else el.scrollIntoView({block: 'nearest', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth'}); }
  }
  function exSubmit(form) {
    const x = exState();
    if (form.dataset.exkey) return exSaveKey(form);
    if (form.dataset.exsave) return exSave(form);
    if (form.id === 'ex-decl') {
      const v = $('#ex-no').value.trim(), n = v.replace(/[^0-9A-Za-z]/g, ''), many = [...new Set(exNos(v))]; x.form.no = v;
      if (many.length > 1) return exBulk(many.slice(0, 20));
      if (n.length < 14 || n.length > 16) { x.found.decl = null; x.declErr = n ? `수출신고번호는 14~15자리입니다. 지금 ${n.length}자리입니다.` : '수출신고번호를 넣어 주세요.'; exDraw(); $('#ex-no').focus(); return; }
      return exLookup('decl', {no: n});
    }
    if (form.id === 'ex-cargo') {
      if (x.form.mode === 'bl') { const bl = $('#ex-bl').value.trim(), yy = $('#ex-yy').value; Object.assign(x.form, {bl, yy}); if (bl.replace(/[^0-9A-Za-z]/g, '').length < 5) { x.cargoErr = bl ? 'B/L 번호가 너무 짧습니다. 빈칸 없이 모두 넣어 주세요.' : 'B/L 번호를 넣어 주세요.'; exDraw(); $('#ex-bl').focus(); return; } return exLookup('cargo', {bl, yy}); }
      const mt = $('#ex-mt').value.trim(), n = mt.replace(/[^0-9A-Za-z]/g, ''); x.form.mt = mt;
      if (n.length < 15 || n.length > 19) { x.cargoErr = `화물관리번호는 15~19자리입니다. 지금 ${n.length}자리입니다.`; exDraw(); $('#ex-mt').focus(); return; }
      return exLookup('cargo', {mt: n});
    }
    if (form.id === 'ex-food') {
      const q = $('#ex-fq').value.trim(), f = x.food; f.q = q; f.err = ''; if (!q) { f.res = null; exDraw(); $('#ex-fq').focus(); return; }
      x.busy.food = true; exDraw();
      apiGet({action: 'foodRaw', q}).then((r) => { f.res = r; }, (e) => { f.res = null; f.err = e.message || String(e); }).then(() => { x.busy.food = false; exDraw(); });
    }
  }
  async function exSave(form) {
    const x = exState(), id = form.dataset.exsave, w = x.sub === 'customs' ? 'decl' : 'cargo', f = x.found[w], buyer = form.buyer.value.trim(), memo = form.memo.value.trim();
    if (x.busy.save || (id === 'new' && !f)) return;
    x.busy.save = true; const btn = form.querySelector('button[type=submit]'); btn.disabled = true; btn.innerHTML = '<span class="spin"></span> 저장 중';
    try {
      const r = await apiPost(id === 'new' ? {action: 'shipSave', kind: f.kind, q: f.q, buyer, memo} : {action: 'shipSave', id, buyer, memo}, '목록을 새로고침해 확인해 주세요.');
      if (x.draft) x.draft[id] = null;
      x.ships = (x.ships || []).filter((s) => s.id !== r.item.id).concat([r.item]);
      if (id === 'new') { x.found[w] = null; x.open = r.item.id; x.tab[x.sub] = x.sub === 'customs' ? 'all' : r.item.end ? 'done' : 'live'; if (w === 'decl') x.form.no = ''; else { x.form.bl = ''; x.form.mt = ''; } ['#ex-no', '#ex-bl', '#ex-mt'].forEach((q) => { const i = $(q); if (i) i.value = ''; }); }
      toast(id === 'new' ? (r.dup ? '이미 있던 건을 새로 고쳤습니다' : '목록에 저장했습니다') : '고쳤습니다');
    } catch (e) { toast(e.message || String(e), true); }
    x.busy.save = false; exDraw();
  }
  async function exDel(id) {
    const x = exState(), s = (x.ships || []).find((o) => o.id === id);
    if (!s || x.busy.del) return;
    x.busy.del = true;
    try {
      await apiPost({action: 'shipDel', id}, '목록을 새로고침해 확인해 주세요.');
      x.ships = x.ships.filter((o) => o.id !== id); if (x.open === id) x.open = '';
      toast(`${exNo(s)} 건을 목록에서 지웠습니다`, false, {label: '되돌리기', fn: async () => { try { const r = await apiPost({action: 'shipSave', kind: s.kind, q: s.q, buyer: s.buyer, memo: s.memo}, '목록을 새로고침해 확인해 주세요.'); x.ships = x.ships.concat([r.item]); x.open = r.item.id; toast('되돌렸습니다'); exDraw(); } catch (e) { toast(e.message || String(e), true); } }});
    } catch (e) { toast(e.message || String(e), true); }
    x.busy.del = false; exDraw();
  }
  function exAct(act, el) {
    const x = exState(), d = el.dataset;
    switch (act) {
      case 'ex-hs': { x.hq = ''; x.hqOn = false; const i = $('#ex-hq'); if (i) i.value = ''; const path = 'hs/' + d.c + (x.view ? '/' + x.view : ''), to = '#/export/' + path; if (location.hash === to) renderExport(path); else location.hash = to; break; }
      case 'ex-hsload': exLoadHs(); exHsDraw(); break;
      case 'ex-copy': copy(d.text, `${d.text} 복사했습니다`); break;
      case 'ex-per': x.per = Number(d.n); store.set('lkp-ex-per', d.n); exDraw(); { const b = $(`[data-act="ex-per"][data-n="${d.n}"]`); if (b) b.focus({preventScroll: true}); } break;
      case 'ex-sort': x.dir = x.sort === d.k && x.dir === 'desc' ? 'asc' : 'desc'; x.sort = d.k; exDraw(); break;
      case 'ex-all': x.all = !x.all; exDraw(); break;
      case 'ex-sel': x.sel = x.sel === d.c ? '' : d.c; x.krMore = false; exLoadFrom(); exDraw(); if (x.sel && matchMedia('(max-width:1080px)').matches) { const b = $(x.view === 'cases' ? '#ex-wy' : '#ex-buy'); if (b) b.scrollIntoView({block: 'nearest', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth'}); } break;
      case 'ex-csv': if (x.view === 'market') exMarketCsv(); else if (x.view === 'cases') exCaseCsv(); else exCsv(); break;
      case 'ex-krall': x.krAll = d.n === '1'; x.krMore = false; exDraw(); break;
      case 'ex-krmore': x.krMore = !x.krMore; exDraw(); break;
      case 'ex-from': exLoadFrom(true); exDraw(); break;
      case 'ex-scsv': exShipCsv(); break;
      case 'ex-find': exFind(d.c); break;
      case 'ex-reg': exReg(d.c); break;
      case 'ex-fsync': exFoodSync(!!d.fresh); break;
      case 'ex-retry': if (x.sub === 'info' && x.view === 'market') exLoadMarket(true); else if (x.sub === 'info' && x.view === 'cases') { exLoadCases(true); exDraw(); } else if (x.sub === 'info') exLoadTrade(true); else exLoadShips(true); break;
      case 'ex-q': exLoadQ(d.k, true); break;
      case 'ex-la-re': laLoad(true); laCase(true); break;
      case 'ex-la-cs': laCase(true); break;
      case 'ex-la-ok': { const s = laState(), r = s.rev[s.c]; if (r) { s.seen[s.c] = r.d; laKeep(); exDraw(); const h = $('#ex-la-re'); if (h) h.focus({preventScroll: true}); } break; }
      case 'ex-la-all': x.laAll = !x.laAll; exDraw(); break;
      case 'ex-la-ph': laPhoto(d.q); break;
      case 'ex-la-tl': { x.tl = d.k; history.replaceState(null, '', '#/export/customs/label/tools/' + d.k); exDraw(); const b = document.getElementById('ex-la-tl-' + d.k); if (b) b.focus({preventScroll: true}); break; }
      case 'ex-dc': x.dc = d.k; exDraw(); { const b = $('#ex-dc-' + d.k); if (b) b.focus({preventScroll: true}); } break;
      case 'cb-add': case 'cb-del': case 'cb-clear': case 'cb-pick': case 'cb-pl': cbAct(d.act, d); break;
      case 'ex-fxall': x.fxAll = !x.fxAll; exDraw(); break;
      case 'ex-fxx': { x.fxq = ''; const i = $('#ex-fxq'), b = $('#ex-fxl'); if (b) b.innerHTML = fxListHtml(); if (i) { i.value = ''; i.focus(); } break; }
      case 'ex-key': x.keyOpen = x.keyOpen === d.w ? '' : d.w; exDraw(); { const i = $(`#ex-key-${d.w}`); if (x.keyOpen && i) { i.focus(); i.scrollIntoView({block: 'center'}); } } break;
      case 'ex-refresh': exRefresh(false); break;
      case 'ex-tab': x.tab[d.w] = d.k; if (d.w === 'cargo') x.open = ''; if (d.w === 'info') x.all = false; exDraw(); break;
      case 'ex-open': x.fresh.delete(d.id); x.open = x.open === d.id && (x.sub === 'customs' || exNarrow.matches) ? '' : d.id; exDraw(); break;
      case 'ex-mode': x.form.mode = d.m; x.cargoErr = ''; exDraw(); break;
      case 'ex-pick': exLookup('cargo', {mt: d.mt}); break;
      case 'ex-x': x.found[x.sub === 'customs' ? 'decl' : 'cargo'] = null; exDraw(); { const i = $('#ex-no') || $('#ex-bl') || $('#ex-mt'); if (i) i.focus(); } break;
      case 'ex-del': exDel(d.id); break;
    }
  }
  document.addEventListener('submit', (e) => { if (S.page === 'export' && e.target.closest('#main')) { e.preventDefault(); exSubmit(e.target); } });
  document.addEventListener('input', (e) => {
    if (S.page !== 'export') return;
    const x = exState(), t = e.target;
    if (t.id === 'ex-hq') { x.hq = t.value; exLoadHs(); exHsDraw(); }
    if (t.id === 'ex-no') { x.form.no = t.value; const n = t.value.replace(/[^0-9A-Za-z]/g, '').length, h = $('#ex-no-h'), many = new Set(exNos(t.value)).size; if (h) { x.declErr = ''; h.className = 'xh-t' + (many ? ' ok' : ''); h.textContent = !n ? EX_NO_HINT : many > 1 ? `번호 ${Math.min(20, many)}개 · Enter로 모두 조회해 목록에 저장` : n < 14 ? `${n}자리 · ${14 - n}자리 더 넣어 주세요` : n > 16 ? `${n}자리 · 번호가 너무 깁니다` : `${n}자리 · Enter로 조회`; } }
    const fm = t.closest('.xm');
    if (fm) {
      const k = fm.dataset.exsave; x.draft = x.draft || {}; x.draft[k] = Object.assign({}, x.draft[k], {[t.name]: t.value});
      $$('.xm').forEach((f) => { if (f !== fm && f.dataset.exsave === k) f[t.name].value = t.value; exDirty(f); });
    }
    if (t.id === 'ex-bl') x.form.bl = t.value;
    if (t.id === 'ex-mt') x.form.mt = t.value;
  });
  // 엑셀에서 세로로 복사한 번호도 한 줄로 붙게
  document.addEventListener('paste', (e) => {
    if (S.page !== 'export' || e.target.id !== 'ex-no') return;
    const v = (e.clipboardData || {getData: () => ''}).getData('text'); if (!/[\r\n\t]/.test(v.trim())) return;
    e.preventDefault(); const t = e.target; t.setRangeText(v.trim().replace(/[\r\n\t]+/g, ' '), t.selectionStart, t.selectionEnd, 'end'); t.dispatchEvent(new Event('input', {bubbles: true}));
  });
  document.addEventListener('click', (e) => { if (S.page === 'export' && e.target.id === 'ex-hq' && !exState().hqOn) { exState().hqOn = true; exLoadHs(); exHsDraw(); } });
  document.addEventListener('change', (e) => { if (S.page === 'export' && e.target.id === 'ex-yy') exState().form.yy = e.target.value; });
  // 표의 빈 곳을 눌러도 그 줄이 열리게. 검색 결과는 바깥을 누르거나 Esc 로 닫힘
  document.addEventListener('click', (e) => {
    if (S.page !== 'export') return;
    if ((exState().hq || exState().hqOn) && !e.target.closest('.xq')) { exState().hq = ''; exState().hqOn = false; const i = $('#ex-hq'); if (i) i.value = ''; exHsDraw(); }
    if (e.target.closest('a,button,input,select,summary,label,.xdt') || String(window.getSelection())) return;
    const r = e.target.closest('[data-exrow],[data-exopen]');
    if (r) exAct(r.dataset.exrow ? 'ex-sel' : 'ex-open', {dataset: {c: r.dataset.exrow, id: r.dataset.exopen}});
  });
  document.addEventListener('keydown', (e) => {
    if (S.page !== 'export' || !e.target.closest || !e.target.closest('.xq')) return;
    const bs = $$('#ex-hres .xh-go'), i = bs.indexOf(document.activeElement);
    if (e.key === 'ArrowDown' && !bs.length && !exState().hq) { exState().hqOn = true; exLoadHs(); exHsDraw(); }
    if (e.key === 'ArrowDown' && bs.length) { e.preventDefault(); bs[Math.min(bs.length - 1, i + 1)].focus(); }
    else if (e.key === 'ArrowUp' && bs.length) { e.preventDefault(); if (i <= 0) $('#ex-hq').focus(); else bs[i - 1].focus(); }
    else if (e.key === 'Enter' && i < 0 && bs.length) { e.preventDefault(); bs[0].click(); }
    else if (e.key === 'Escape') { exState().hq = ''; exState().hqOn = false; const q = $('#ex-hq'); q.value = ''; exHsDraw(); q.focus(); }
  });

  /* ---------- 콜드메일 보내기 (단일·일괄) ---------- */
  // 템플릿은 Apps Script가 Gmail 임시보관함의 템플릿 제목 초안에서 읽습니다. 본문만 고칠 수 있고, 참조·첨부·배너·명함은 원본 그대로 붙습니다.
  const normText = (t) => String(t || '').replace(/\r\n/g, '\n').replace(/[ \t]+/g, ' ').replace(/\n{3,}/g, '\n\n').trim();
  async function apiGet(params) {
    const {ep, code} = S.creds;
    const q = Object.entries(Object.assign({code}, params)).map(([k, v]) => k + '=' + encodeURIComponent(v)).join('&');
    let res;
    try { res = await fetch(ep + (ep.includes('?') ? '&' : '?') + q, {redirect: 'follow', cache: 'no-store'}); }
    catch (e) { throw new Error('인터넷 연결을 확인한 뒤 다시 시도해 주세요.'); }
    const j = await res.json().catch(() => null);
    if (!j) throw new Error('서버가 응답하지 않습니다. 잠시 뒤 다시 시도해 주세요. (HTTP ' + res.status + ')');
    if (!j.ok) throw Object.assign(new Error(j.message || j.error || '요청이 실패했습니다.'), {code: j.error || ''});
    return j;
  }
  async function apiPost(body, check) {
    check = check || '발송됐는지 Gmail 보낸편지함에서 확인해 주세요.';
    let res;
    try {
      res = await fetch(S.creds.ep, {method: 'POST', redirect: 'follow', cache: 'no-store', headers: {'Content-Type': 'text/plain;charset=utf-8'}, body: JSON.stringify(Object.assign({code: S.creds.code}, body))});
    } catch (e) { throw Object.assign(new Error('인터넷 연결이 끊겼습니다. ' + check), {unsure: true}); }
    const j = await res.json().catch(() => null);
    if (!j) throw Object.assign(new Error('서버가 끝났다는 답을 주지 않았습니다. ' + check + ' (HTTP ' + res.status + ')'), {unsure: true}); // 요청은 갔으니 처리됐을 수도 있습니다
    if (!j.ok) throw Object.assign(new Error(j.message || j.error || '발송 요청이 실패했습니다.'), {code: j.error || ''});
    return j;
  }

  // kind: 'cold' 콜드메일 · 'fu' 팔로우업(step 1·2, 원래 스레드에 답장)
  async function openCompose(mode, id, kind, step, ids, o) {
    const d = S.data, dlg = $('#compose'), fu = kind === 'fu';
    const one = mode === 'one' ? d.byId[id] : null;
    if (fu && one) step = one.fuStep;
    const blocked = one && (fu ? (one.canFollow ? '' : fuBlocked(one) || '지금은 팔로우업할 수 없습니다.') : sendBlocked(one));
    if (blocked) return toast(blocked, true);
    const byWin = (a, b) => (a.c.fu.win.from < b.c.fu.win.from ? -1 : a.c.fu.win.from > b.c.fu.win.from ? 1 : rank(a, b));
    const only = !one && ids ? new Set(ids) : null, keep = (r) => !only || only.has(r.id); // ids: 단계 한 번에 진행에서 고른 사람만
    const pool = one ? [one] : fu ? d.rows.filter((r) => r.canFollow && r.fuStep === step && keep(r)).sort(byWin) : d.rows.filter((r) => r.canSend && keep(r)).sort(byPrio);
    if (!pool.length) return toast('보낼 수 있는 바이어가 없습니다', true);
    S.cm = {mode, kind: fu ? 'fu' : 'cold', step: fu ? step : 0, pool: pool.map((r) => r.id), only: only ? [...only] : null, sel: new Set(one ? [one.id] : pool.length === 1 ? [pool[0].id] : only ? pool.map((r) => r.id) : []), tpl: null, err: '', subject: '', text: '', ok: false, reok: false, view: one ? 'edit' : 'to', pi: 0, sendCode: '', sending: false, results: null, picked: (o && o.picked) || 0};
    const kept = S.cmKept[cmKey(S.cm)];
    if (kept) { S.cm.kept = true; if (!one && !only) kept.sel.forEach((x) => { if (S.cm.pool.includes(x)) S.cm.sel.add(x); }); }
    if (o && o.sel) S.cm.sel = new Set(o.sel.filter((x) => S.cm.pool.includes(x)));
    renderCompose();
    if (!dlg.open) dlg.showModal();
    if (!(history.state && history.state.dlg)) history.pushState({lk: 1, dlg: 1}, '');
    loadTpl(kept);
  }
  // 닫아도 고른 사람과 고친 글을 남겨 둡니다(이 브라우저 탭 안에서만, 승인 체크는 남기지 않음)
  const cmKey = (cm) => [cm.mode, cm.kind, cm.step, cm.mode === 'one' ? cm.pool[0] : cm.only ? cm.only.join() : ''].join(':');
  const cmEdited = (cm) => !!cm.tpl && ((cm.kind !== 'fu' && cm.subject !== tokRaw(cm.tpl.subject)) || normText(tokRaw(tokShow(cm.text))) !== normText(tokRaw(tokShow(cm.tpl.text))));
  const cmSig = (id) => { const r = S.data.byId[id]; let n = 7; for (const ch of r ? r.name + '|' + r.email : '') n = (n * 31 + ch.charCodeAt(0)) >>> 0; return n; };
  // 보내지 못했거나 보냈는지 모르는 사람. 다시 보내 성공하거나 보낼 대상에서 빠질 때까지(길어야 7일) 홈과 메일 창에 남깁니다
  const failOf = (kind, id) => { const x = S.cmFail[kind + ':' + id], r = S.data.byId[id]; return x && r && x.sig === cmSig(id) && Date.now() - x.t < 7 * 864e5 && (kind === 'fu' ? r.canFollow : r.canSend) ? x : null; };
  const failIds = (kind) => S.data.rows.filter((r) => failOf(kind, r.id)).map((r) => r.id);
  function failHtml(kind) {
    const ids = failIds(kind); if (!ids.length) return '';
    const uns = ids.filter((id) => failOf(kind, id).unsure).length, bad = ids.length - uns, who = S.data.byId[ids[0]].name;
    return `<p class="qr-f">${icon('alert')}<span><b>${[bad ? `${fmt(bad)}명 보내지 못함` : '', uns ? `${fmt(uns)}명 보냈는지 확인되지 않음` : ''].filter(Boolean).join(' · ')}</b> <span translate="no">${esc(who)}</span>${ids.length > 1 ? ` 외 ${fmt(ids.length - 1)}명` : ''}</span><button class="btn btn-sm" type="button" data-act="cm-fail" data-k="${kind}">이유 보기</button></p>`;
  }
  // 이유를 볼 사람만 고른 채로 메일 창을 엽니다
  function openFail(kind) {
    const ids = failIds(kind); if (!ids.length) return;
    openCompose('bulk', null, kind, kind === 'fu' ? S.data.byId[ids[0]].fuStep : 0, null, {sel: ids});
  }
  function cmSave() {
    store.set('lkp-cmf', Object.keys(S.cmFail).length ? JSON.stringify(S.cmFail) : '');
    const o = Object.entries(S.cmKept).map(([k, v]) => [k, Object.assign({}, v, {sel: v.sel.map((id) => [id, cmSig(id)])})]);
    store.set('lkp-cm', o.length ? JSON.stringify({t: Date.now(), o}) : '');
  }
  function cmLoad() {
    try { S.cmFail = JSON.parse(store.get('lkp-cmf') || 'null') || {}; } catch (e) { S.cmFail = {}; }
    try {
      const j = JSON.parse(store.get('lkp-cm') || 'null');
      if (j && Date.now() - j.t < 864e5) j.o.forEach(([k, v]) => { S.cmKept[k] = Object.assign(v, {sel: v.sel.filter(([id, n]) => S.data.byId[id] && cmSig(id) === n).map((x) => x[0])}); });
    } catch (e) { /* 읽을 수 없으면 새로 시작 */ }
  }
  function keepCompose(cm) {
    const old = S.cmKept[cmKey(cm)], picked = cm.mode !== 'one' && !cm.only && cm.sel.size > 0;
    if (!cm.tpl && old && old.edited) { old.sel = [...cm.sel]; return true; } // 메일 내용을 읽기 전에 닫았으면 전에 고친 글을 지킵니다
    const edited = cmEdited(cm);
    if (edited || picked) S.cmKept[cmKey(cm)] = {sel: [...cm.sel], edited, subject: cm.subject, text: cm.text};
    else delete S.cmKept[cmKey(cm)];
    return edited || picked;
  }
  // 템플릿 읽기. 다시 읽어도 고른 사람과 고친 글은 그대로 둡니다
  async function loadTpl(kept) {
    const mine = S.cm, fu = mine.kind === 'fu', one = mine.mode === 'one' ? S.data.byId[mine.pool[0]] : null, had = kept || (cmEdited(mine) ? {edited: true, subject: mine.subject, text: mine.text} : null);
    if (mine.loading) return;
    mine.err = ''; mine.loading = true;
    try {
      const tpl = fu ? await apiGet({action: 'fu_template', step: mine.step}) : await apiGet(Object.assign({action: 'template'}, one ? {to: one.email} : {}));
      if (S.cm !== mine) return;
      mine.tpl = tpl; mine.subject = had && had.edited ? had.subject : tokRaw(tpl.subject); mine.text = had && had.edited ? had.text : tokRaw(tpl.text); // 초안에 [이름]이라고 적어 두었어도 서버가 아는 표기로
      store.set('lkp-per-mail', String(1 + (tpl.cc || []).length));
    } catch (e) { if (S.cm !== mine) return; mine.err = e.message || String(e); }
    mine.loading = false; mine.readN = (mine.readN || 0) + 1; mine.readAt = new Date().toTimeString().slice(0, 5);
    renderCompose();
  }
  // 본문의 {{first_name}} 같은 자리 표시는 [이름]처럼 보여 주고, 보낼 때는 서버가 아는 표기로 되돌립니다
  const TOK = {first_name: '이름', name: '전체 이름', company: '회사명'}, TOK_R = {'이름': 'first_name', '전체 이름': 'name', '회사명': 'company'};
  const tokShow = (s) => String(s || '').replace(/\{\{\s*(first_name|name|company)\s*\}\}/gi, (m, k) => `[${TOK[k.toLowerCase()]}]`);
  const tokRaw = (s) => String(s || '').replace(/\[(이름|전체 이름|회사명)\]/g, (m, k) => `{{${TOK_R[k]}}}`);
  // 서버(Code.gs fill_)와 같은 규칙으로 채웁니다. 채운 곳은 표시하고, 비어 있으면 빨갛게
  // 제목·본문에 남은, 바뀌지 않고 그대로 나갈 자리 표시. 하나라도 있으면 보낼 수 없습니다
  const cmBad = (cm) => (!cm.tpl ? [] : (cm.kind === 'fu' ? [] : P.leftTokens(cm.subject, cm.tpl.subject).map((x) => Object.assign(x, {at: '제목', id: 'cm-subj'})))
    .concat(P.leftTokens(cm.text, cm.tpl.text).map((x) => Object.assign(x, {at: '본문', id: 'cm-text'}))));
  const cmBadHtml = (l, see) => l.map((x) => `<p><span>${see ? `${x.at}의 ` : ''}<b>“${esc(x.t)}”</b> 부분이 ${/회사/.test(x.fix) ? '회사명으로 바뀌지 않고 ' : x.fix ? '바이어 이름으로 바뀌지 않고 ' : ''}글자 그대로 나갑니다.${x.fix ? '' : ' 지우거나 [이름], [회사명]으로 바꿔 주세요.'}</span>${see ? '<button class="btn btn-sm" type="button" data-act="cm-view" data-k="edit">내용에서 고치기</button>'
    : `<button class="btn btn-sm" type="button" data-act="cm-tok" data-k="${x.id}" data-from="${esc(x.t)}" data-to="${esc(x.fix)}">${x.fix ? `${esc(x.fix)}으로 고치기` : '그 자리로 가기'}</button>`}</p>`).join('');
  let cmBadT = 0;
  function cmBadDraw(now) {
    clearTimeout(cmBadT);
    const draw = () => { if (!S.cm || S.cm.results) return; const l = cmBad(S.cm); ['cm-subj', 'cm-text'].forEach((id) => { const el = $('#' + id), box = $(`#${id}-bad`), v = cmBadHtml(l.filter((x) => x.id === id)); if (!box) return; if (box.innerHTML !== v) box.innerHTML = v; if (v) el.setAttribute('aria-invalid', 'true'); else el.removeAttribute('aria-invalid'); }); };
    if (now) draw(); else cmBadT = setTimeout(draw, 500); // 적는 도중에는 조금 기다렸다가 알립니다. 보내기는 바로 막힙니다
  }
  // 바르게 고치거나, 고칠 모양을 모르면 그 글자를 골라 줍니다
  function cmTokFix(id, from, to) {
    const el = $('#' + id); if (!el) return;
    if (to) { el.value = el.value.split(from).join(to); el.dispatchEvent(new Event('input', {bubbles: true})); cmBadDraw(true); }
    const i = el.value.indexOf(to || from); el.focus(); if (i >= 0) el.setSelectionRange(i, i + (to || from).length);
  }
  function tokFill(s, r, bad) {
    const clean = String(r.name || '').replace(/\(.*?\)/g, '').trim(), v = {name: clean, first_name: clean.split(/\s+/)[0], company: r.company};
    let raw = tokRaw(s);
    (bad || []).forEach((b) => { const x = tokRaw(b.t); raw = raw.split(x).join('\uE010' + x + '\uE011'); });
    return esc(raw).replace(/\{\{\s*(first_name|name|company)\s*\}\}/gi, (m, k) => { const x = v[k.toLowerCase()]; return x ? `<mark>${esc(x)}</mark>` : `<mark class="no">${TOK[k.toLowerCase()]} 없음</mark>`; }).replace(/\uE010/g, '<mark class="no">').replace(/\uE011/g, '</mark>');
  }
  function fuWarn(r) {
    const out = [dueBadge(r.c.fu)], f = failOf('fu', r.id);
    if (f) out.push(`<span class="pill bad">${f.unsure ? '보냈는지 확인되지 않음' : '지난번에 보내지 못함'}</span>`);
    if (r.c.li === 'pending') out.push('<span class="pill warn">1촌 신청 대기</span>');
    if (r.gm && r.gm.sent && r.gm.sent[0]) out.push(`<span class="pill" data-tip="원래 메일 제목: ${esc(r.gm.sent[0].subject || '')}">원래 메일 ${esc(r.gm.sent[0].at.slice(5, 10).replace('-', '/'))}</span>`);
    return out.join('');
  }

  // [색, 이름, 설명]. 고른 사람에게 해당하는 것만 명단 아래에 글로 풀어 줍니다(cmNotes)
  function cmWarnList(r, selected) {
    const out = [], f = S.cm && failOf(S.cm.kind, r.id);
    if (f) out.push(['bad', f.unsure ? '보냈는지 확인되지 않음' : '지난번에 보내지 못함', `${md(new Date(f.t + 9 * 36e5).toISOString().slice(0, 10))} ${f.at} · ${f.m}`]);
    if (S.cm && S.cm.kind === 'fu') { if (r.c.li === 'pending') out.push(['warn', '1촌 신청 대기', 'LinkedIn 1촌 신청도 기다리는 중입니다. 여러 곳에서 한꺼번에 연락하지 않도록 간격을 확인하세요.']); return out; }
    if (r.unv) out.push(['bad', '이메일 확인 안 됨 · 반송될 수 있음', '재직은 확인했지만, 받는 주소가 맞는지는 Apollo가 확인하지 못했습니다.']);
    if (r.draft && S.cm && S.cm.mode !== 'one') out.push(['warn', '써 둔 초안 있음', '초안 대신 이 창의 제목과 본문으로 나가고, 임시보관함의 초안은 사라집니다. 초안대로 보내려면 여기서 빼고 바이어 상세에서 보내세요.', (n) => `써 둔 초안 ${fmt(n)}개가 사라집니다`]);
    if (r.coSent) {
      const l = r.mates.map((id) => S.data.byId[id]).filter((m) => m && m.c.sent).sort(SORT_FN.sent), one = (m) => { const n = P.dayDiff(m.c.sent.date, S.data.today); return `${m.name}에게 ${md(m.c.sent.date)} 보냄(${n <= 0 ? '오늘' : n === 1 ? '어제' : `${fmt(n)}일 전`})`; };
      out.push(['warn', `같은 회사에 이미 보냄 · ${md(l[0].c.sent.date)}`, `${l.slice(0, 3).map(one).join(', ')}${l.length > 3 ? ` 외 ${fmt(l.length - 3)}명` : ''}. 짧은 기간에 되풀이되지 않는지 확인하세요.`]);
    }
    const mates = selected ? r.mates.filter((m) => selected.has(m)).length : 0;
    if (mates) out.push(['warn', '같은 회사 여러 명', '같은 회사 사람들에게 한꺼번에 보내게 됩니다.']);
    if (r.c.priorNote) out.push(['warn', '회사 단위 이력', r.c.priorNote]);
    if (r.freeMail) out.push(['warn', '개인 메일', FREE_TIP]);
    else if (r.emailOk && !P.domainMatches(r)) out.push(['warn', '도메인 확인', '이메일 주소의 도메인에 회사 이름이 없습니다. 계열사나 브랜드 주소인지 확인하세요.']);
    return out;
  }
  const cmWarn = (r, selected) => cmWarnList(r, selected).map(([tone, label]) => `<span class="pill ${tone}">${esc(label)}</span>`).join('');
  function cmNotes(ids) {
    const g = new Map();
    ids.forEach((id) => cmWarnList(S.data.byId[id], S.cm.sel).forEach(([tone, label, tip, k]) => { const key = label + tip; if (!g.has(key)) g.set(key, {tone, label, tip, k, who: []}); g.get(key).who.push(id); }));
    const many = ids.length > 1;
    return [...g.values()].sort((x, y) => (y.tone === 'bad') - (x.tone === 'bad')).map((x) => `<li class="t-${x.tone}"><b>${esc(x.label)}${many ? ` <span class="mono">${fmt(x.who.length)}명</span>` : ''}</b><span>${esc(x.tip)}</span>${many ? `<small translate="no">${x.who.slice(0, 4).map((id) => { const r = S.data.byId[id]; return `${esc(r.name)} (${esc(r.company)})`; }).join(', ')}${x.who.length > 4 ? ` 외 ${fmt(x.who.length - 4)}명` : ''}</small><button class="btn btn-sm" type="button" data-act="cm-drop" data-ids="${esc(x.who.join('|'))}">${fmt(x.who.length)}명 빼기</button>` : ''}</li>`).join('');
  }
  // 한 번에 고르기: [열쇠, 이름, 해당하는 사람]. 써 둔 초안이 있는 사람은 보내면 초안이 사라지니 한 명씩 고르게 뺍니다. 다시 누르면 그 묶음만 빠집니다
  function cmGroups(cm) {
    const by = (fn) => cm.pool.filter((id) => fn(S.data.byId[id]));
    return (cm.kind === 'fu' ? [['all', '모두', by(() => true)], ['overdue', '기간 지남', by((r) => r.c.fu && r.c.fu.state === 'overdue')]]
      : [['p1', '1순위(A등급)', by((r) => r.prio === 'p1' && !r.draft)], ['p2', '2순위(B등급)', by((r) => r.prio === 'p2' && !r.draft)]]).filter((x) => x[2].length);
  }
  // 받는 모습: 고른 사람에게 나갈 완성본을 한 명씩
  function cmSeeHtml(cm, foot) {
    const ids = cm.pool.filter((id) => cm.sel.has(id));
    if (!ids.length) return '<div class="empty"><b>받는 사람을 먼저 고르세요</b><span>고른 사람의 이름과 회사명이 채워진 메일을 여기서 봅니다.</span></div>';
    cm.pi = Math.min(Math.max(0, cm.pi), ids.length - 1); cm.seen = true;
    const r = S.data.byId[ids[cm.pi]], t = cm.tpl, fu = cm.kind === 'fu', subj = fu ? 'Re: ' + esc((r.gm && r.gm.sent && r.gm.sent[0] && r.gm.sent[0].subject) || '원래 제목') : tokFill(cm.subject, r, cmBad(cm).filter((x) => x.id === 'cm-subj')), notes = cmNotes([r.id]), bad = cmBad(cm), badB = bad.filter((x) => x.id === 'cm-text');
    const body = String(cm.text).replace(/\r\n/g, '\n').trim().split(/\n{2,}/).map((p) => `<p>${tokFill(p, r, badB).replace(/\*\*([^*]+?)\*\*/g, '<b>$1</b>').replace(/\n/g, '<br>')}</p>`).join('');
    return `<div class="cm-pg"><button class="btn btn-sm" type="button" data-act="cm-see" data-k="-1"${cm.pi ? '' : ' disabled'}>이전</button><span role="status"><b translate="no">${esc(r.name)}</b> <span class="mono">${fmt(cm.pi + 1)} / ${fmt(ids.length)}</span></span><button class="btn btn-sm" type="button" data-act="cm-see" data-k="1"${cm.pi < ids.length - 1 ? '' : ' disabled'}>다음</button></div>
      ${bad.length ? `<div class="cm-bad" role="alert">${cmBadHtml(bad, true)}</div>` : ''}${notes ? `<ul class="cm-notes">${notes}</ul>` : ''}
      <article class="cm-pv" aria-label="${esc(r.name)}에게 나갈 메일"><dl class="kv cm-meta"><dt>받는 사람</dt><dd>${esc(r.name)} &lt;${esc(r.email)}&gt;</dd><dt>참조(CC)</dt><dd>${esc((t.cc || []).join(', ') || '없음')}</dd><dt>제목</dt><dd><b>${subj}</b></dd></dl><div class="cm-bd">${body}</div>${foot}</article>`;
  }

  function renderCompose() {
    const dlg = $('#compose');
    const tb = dlg.querySelector(':scope > .toast-box'); // 창을 다시 그려도 떠 있던 알림(되돌리기 단추)은 남깁니다
    if (S.cm) keepFocus(dlg, () => { dlg.innerHTML = composeHtml(); if (tb) dlg.appendChild(tb); if (!S.cm.results && !S.cm.hold) { syncCompose(); cmBadDraw(true); } }, '#cm-title');
  }
  function composeHtml() {
    const cm = S.cm, d = S.data, one = cm.mode === 'one', rows = cm.pool.map((id) => d.byId[id]), fu = cm.kind === 'fu';
    const lead = one ? '바이어 1명에게' : cm.picked ? `목록에서 고른 ${fmt(cm.pool.length)}명${cm.picked > cm.pool.length ? `(고른 ${fmt(cm.picked)}명 중 ${fmt(cm.picked - cm.pool.length)}명은 아직 보낼 수 없어 뺌)` : ''}에게` : '고른 사람에게 한 명씩 따로';
    const head = `<header class="dlg-h"><div><h2 id="cm-title" tabindex="-1" autofocus>${fu ? cm.step + '차 팔로우업 보내기' : '콜드메일 보내기'}</h2><p class="sub">${lead} ${fu ? '원래 메일의 답장으로 ' : ''}실제 Gmail에서 나갑니다${S.loadErr ? ` · 명단은 ${esc(String(d.fetchedAt || '').split(' ')[1] || '')}에 읽은 자료(새로고침 실패)` : ''}${d.demo ? ' <b>(가상 데이터: 실제로는 보내지 않음)</b>' : ''}</p></div>
      <div class="dlg-ha"><button class="btn btn-sm" type="button" data-act="help" data-k="mail">도움말</button>${cm.results || cm.hold ? '' : '<button class="btn btn-sm" type="button" data-act="cm-close">닫기</button>'}</div></header>`;

    if (cm.hold) {
      const go = rows.filter((r) => cm.sel.has(r.id));
      return `<div class="dlg-in">${head}<div class="dlg-b"><div class="cm-res-h"><h3 id="cm-res-t" tabindex="-1"><span id="cm-left" aria-hidden="true">${cmLeft(cm)}</span><span class="sr">${HOLD_S}</span>초 뒤에 ${fmt(go.length)}명에게 보냅니다</h3></div><div class="cm-prog"><span class="mtr" aria-hidden="true"><i id="cm-hb" style="width:${pct(HOLD_S - cmLeft(cm), HOLD_S)}%"></i></span><p class="sub">아직 보내지 않았습니다. 취소하면 쓰던 화면으로 돌아갑니다.</p></div>
        <ul class="checks cm-res">${go.map((r) => `<li><span class="ck m">${icon('clock')}</span><span><b translate="no">${esc(r.name)}</b> <span class="muted" translate="no">${esc(r.company)} · ${esc(r.email)}</span></span></li>`).join('')}</ul></div>
        <footer class="dlg-f"><span class="spacer"></span><button class="btn" type="button" data-act="cm-now">지금 보내기</button><button class="btn btn-primary" type="button" data-act="cm-undo" id="cm-undo">보내기 취소</button></footer></div>`;
    }

    if (cm.results) {
      const done = cm.results.filter((x) => !x.stopped), okN = done.filter((x) => x.ok).length, uns = done.filter((x) => x.unsure).length, dup = done.filter((x) => x.dup).length, bad = done.length - okN - uns - dup, left = cm.results.length - done.length, total = cm.total;
      const via = (x) => (x.via === 'thread-reply' ? '원래 메일에 답장' : x.via === 'draft' ? '이 창 내용으로 보냄(초안과 같음)' : x.via === 'draft-updated' ? '써 둔 초안 대신 이 창 내용으로 보냄' : '이 창 내용으로 보냄') + (x.edited ? ' · 본문 고침' : '');
      const list = cm.results.map((x) => { const r = d.byId[x.id]; return `<li class="${x.ok ? 'ok' : x.stopped || x.unsure || x.dup ? '' : 'bad'}"><span class="ck ${x.ok ? 'y' : x.stopped || x.dup ? 'm' : x.unsure ? 'q' : 'n'}">${icon(x.ok || x.dup ? 'check' : x.stopped ? 'pause' : x.unsure ? 'alert' : 'x')}</span><span><b translate="no">${esc(r ? r.name : x.name || '')}</b> <span class="muted" translate="no">${esc(r ? r.company : x.company || '')} · ${esc(x.email || (r && r.email) || '')}</span>
        <span class="d">${x.ok ? `${esc(x.at || '')} 보냄 · ${via(x)}` : x.stopped ? esc(x.message || '멈춰서 보내지 않음') : x.dup ? `이미 보낸 사람이라 다시 보내지 않음 · ${esc(x.message)}` : x.unsure ? `보냈는지 확인되지 않음 · ${esc(x.message)}` : `보내지 못함 · ${esc(x.message || '이유를 받지 못했습니다')}`}</span></span></li>`; }).join('');
      const prog = cm.sending ? `<div class="cm-prog"><span class="mtr" aria-hidden="true"><i style="width:${pct(cm.results.length, total)}%"></i></span><p class="sub" role="status"><span class="spin"></span> ${fmt(total)}명 중 ${fmt(cm.results.length)}명 처리${cm.stop ? ' · 멈추는 중입니다. 지금 보내는 사람까지는 나갑니다' : ' · 창을 닫지 마세요'}</p></div>` : '';
      return `<div class="dlg-in">${head}<div class="dlg-b"><div class="cm-res-h"><h3 id="cm-res-t" tabindex="-1">${cm.sending ? '보내는 중' : okN ? `${fmt(okN)}명에게 보냈습니다` : uns ? '보냈는지 확인되지 않았습니다' : dup && !bad ? '이미 보낸 사람입니다. 다시 보내지 않았습니다' : '보내지 못했습니다'}</h3>${dup && (okN || uns || bad) ? `<span class="pill">이미 보냄 ${fmt(dup)}명</span>` : ''}${uns ? `<span class="pill warn">확인되지 않음 ${fmt(uns)}명</span>` : ''}${bad ? `<span class="pill bad">보내지 못함 ${fmt(bad)}명</span>` : ''}${left ? `<span class="pill">보내지 않음 ${fmt(left)}명</span>` : ''}${cm.quota != null ? `<span class="due">오늘 남은 한도 ${fmt(cm.quota)}명</span>` : ''}</div>${prog}<ul class="checks cm-res">${list}</ul>
        ${cm.sending ? '' : `<p class="sub">${okN ? `보낸 기록을 시트에 남겼습니다. ${fu ? (cm.step === 1 ? '회신이 없으면 7~10영업일 뒤 할 일에 2차 팔로우업으로 나옵니다. ' : '') : '회신이 없으면 5~7영업일 뒤 할 일에 1차 팔로우업으로 나옵니다. '}` : ''}${uns ? 'Gmail 보낸편지함에서 먼저 확인해 주세요. 다시 보내도 이미 간 사람에게는 또 가지 않습니다. ' : ''}${bad || left ? '고친 글과 남은 사람은 그대로 있습니다. 이유를 확인하고 다시 보낼 수 있습니다.' : ''}</p>`}</div>
        <footer class="dlg-f"><span class="spacer"></span>${cm.sending ? (total > SEND_STEP ? `<button class="btn" type="button" data-act="cm-stop"${cm.stop ? ' disabled' : ''}>남은 사람 멈추기</button>` : '') : `${uns ? (d.demo ? '<button class="btn btn-primary" type="button" data-act="gm-demo">Gmail 보낸편지함 열기 ↗</button>' : '<a class="btn btn-primary" href="https://mail.google.com/mail/#sent" target="_blank" rel="noopener noreferrer">Gmail 보낸편지함 열기 ↗</a>') : ''}${uns || bad || left ? `<button class="btn" type="button" data-act="cm-again">${uns ? `${fmt(uns + bad + left)}명 다시 보내기` : bad ? `보내지 못한 ${fmt(bad + left)}명 다시 보내기` : `남은 ${fmt(left)}명 이어서 보내기`}</button>` : ''}${cmNext(cm, okN && !uns && !bad)}<button class="btn${uns || cmNext(cm, okN && !uns && !bad) ? '' : ' btn-primary'}" type="button" data-act="cm-done">닫기</button>`}</footer></div>`;
    }

    const warn = (r, sel) => (fu ? fuWarn(r) : cmWarn(r, sel));
    const toHtml = one
      ? `<div class="cm-one">${tierChip(rows[0].prio)}<div><b translate="no">${esc(rows[0].name)}</b><span class="sub">${esc(rows[0].title || '')} · ${esc(rows[0].company)} · ${esc(coKo(isoOf(rows[0])) || rows[0].country)}</span><span class="mono">${esc(rows[0].email)}</span><span class="tagrow">${warn(rows[0], null)}</span></div></div>`
      : `<div class="cm-quick" role="group" aria-label="묶어서 고르기">${cmGroups(cm).map(([k, l, ids]) => `<button class="chipb" type="button" data-act="cm-pick" data-k="${k}">${l} <b>${fmt(ids.length)}</b></button>`).join('')}${cmGroups(cm).length ? '' : '<span class="sub">묶어서 고를 사람이 없습니다. 초안이 있거나 이메일이 확인 안 된 사람이라 한 명씩 확인하고 고르세요.</span>'}<button class="btn btn-sm" type="button" data-act="cm-pick" data-k="none">모두 해제</button></div>${fu ? '' : '<p class="sub cm-dr" id="cm-dr" hidden></p>'}
        ${rows.length > 5 ? `<div class="cm-fl"><select id="cm-show" aria-label="명단에서 볼 사람">${[['', `전체 ${fmt(rows.length)}명`], ['sel', '고른 사람만']].concat(fu ? [] : [['unv', `이메일 확인 안 됨 ${fmt(rows.filter((r) => r.unv).length)}명`], ['draft', `써 둔 초안 있음 ${fmt(rows.filter((r) => r.draft).length)}명`]]).map(([k, l]) => `<option value="${k}"${k === (cm.show || '') ? ' selected' : ''}>${l}</option>`).join('')}</select><input type="search" id="cm-q" class="cm-q" value="${esc(cm.q || '')}" aria-label="받는 사람 찾기" placeholder="이름, 회사, 나라, 품목" autocomplete="off"></div>` : ''}<ul class="cm-list">${rows.map((r) => `<li data-id="${esc(r.id)}" data-q="${esc([r.name, r.company, r.country, coKo(isoOf(r)), r.email].concat(r.prod.map((x) => (P.PRODUCT_BY[x] ? P.PRODUCT_BY[x].ko : ''))).join(' ').toLowerCase())}"><label><input type="checkbox" data-cm="pick" value="${esc(r.id)}"${cm.sel.has(r.id) ? ' checked' : ''}>${tierChip(r.prio)}<span class="cm-who"><b translate="no">${esc(r.name)}</b><span class="sub">${esc(r.company)} · ${esc(coKo(isoOf(r)) || r.country)}</span><span class="mono sub">${esc(r.email)}</span><span class="sub">${r.grade ? `${esc(r.grade)}등급 ${r.score != null ? r.score + '점' : ''}` : ''}${r.prod.length ? ' · ' + r.prod.map((x) => esc(P.PRODUCT_BY[x] ? P.PRODUCT_BY[x].ko : '')).filter(Boolean).join(', ') : ''}</span></span><span class="tagrow" data-warn="${esc(r.id)}">${warn(r, cm.sel)}</span></label><a class="cm-d" href="${buyerHref(r.id)}" target="_blank" aria-label="${esc(r.name)} 상세를 새 탭에서 열기">상세</a></li>`).join('')}</ul><p class="nil" id="cm-nil" role="status" hidden>맞는 사람이 없습니다.</p>`;

    const t = cm.tpl, tools = `<div class="cm-tools" role="group" aria-label="본문에 넣기"><button class="btn btn-sm" type="button" data-act="cm-ins" data-k="이름">이름 넣기</button><button class="btn btn-sm" type="button" data-act="cm-ins" data-k="회사명">회사명 넣기</button>${fu ? '' : '<button class="btn btn-sm" type="button" data-act="cm-bold">굵게</button>'}<span class="spacer"></span><button class="btn btn-sm" type="button" data-act="cm-reset">원문으로 되돌리기</button></div>`;
    const bodyFld = `<div class="fld"><label for="cm-text">본문</label>${tools}<textarea id="cm-text" rows="14" aria-describedby="cm-text-bad cm-hint">${esc(tokShow(cm.text))}</textarea><div class="cm-bad" id="cm-text-bad" role="alert"></div></div>
        <p class="sub" id="cm-hint">[이름]과 [회사명]은 받는 사람마다 바뀝니다. ${fu ? '가격·MOQ·독점 조건은 쓰지 않습니다.' : '**로 감싼 글자는 별표 없이 굵게 나갑니다.'} <span id="cm-edited" role="status"></span></p>`;
    let mail;
    if (cm.err) mail = `<div class="empty" role="alert"><b>메일 내용을 불러오지 못했습니다</b><span>${esc(cm.err)}</span><button class="btn btn-sm" type="button" data-act="cm-reload">다시 불러오기</button></div>`;
    else if (!t) mail = '<div class="empty" role="status"><span class="spin"></span><span>Gmail에서 메일 내용을 불러오는 중입니다</span></div>';
    else {
      const imgs = (t.images || []).map((im) => im.src ? `<img src="${esc(im.src)}" alt="${esc(im.name)}" style="width:${im.width ? Math.min(im.width, 420) + 'px' : 'auto'}">` : `<span class="reqc">${esc(im.name)}</span>`).join('');
      const att = (t.attachments || []).map((x) => `<span class="reqc">${esc(x.name)} <span class="muted">${fmt(Math.round(x.size / 1024))}KB</span></span>`).join(''), ff = t.fixedFrom;
      const fixed = fu ? '' : `<div class="cm-imgs">${imgs || '<span class="muted">이미지 없음</span>'}</div><div class="tagrow">${att || '<span class="pill bad">PDF 첨부 없음</span>'}</div>`;
      if (cm.view === 'see') mail = cmSeeHtml(cm, fixed);
      else if (fu) mail = `${t.gmailApi === false ? '<div class="banner b-warn" role="alert"><b>Gmail API 필요</b><span>Apps Script 편집기 왼쪽 <b>서비스 +</b> 에서 Gmail API를 추가하고 다시 배포해야 답장으로 보낼 수 있습니다.</span></div>' : ''}
        <dl class="kv cm-meta"><dt>보내는 계정</dt><dd>${esc(t.from || '')}</dd><dt>참조(CC)</dt><dd>원래 메일과 같게${(t.cc || []).length ? ` <span class="muted">(${esc(t.cc.join(', '))})</span>` : ''}</dd>${one && rows[0].gm && rows[0].gm.sent && rows[0].gm.sent[0] ? `<dt>원래 메일</dt><dd>${esc(md(rows[0].gm.sent[0].at.slice(0, 10)))} · ${esc(rows[0].gm.sent[0].subject || '')} ${gmailOpen(rows[0], 'link', '원래 메일 보기')}</dd>` : ''}<dt>본문 원본</dt><dd>${t.source === 'draft' ? `임시보관함 “${esc(t.draftSubject)}” 초안 · ${esc(t.sourceAt || '')}` : `기본 문구. 임시보관함에 제목이 “${esc(t.draftSubject)}”인 초안을 두면 그 본문을 씁니다`}</dd></dl>
        ${bodyFld}<p class="sub">제목은 원래 제목 앞에 Re: 가 붙습니다. 첨부와 배너는 원래 메일에 있어 다시 붙이지 않습니다.</p>`;
      else mail = `<dl class="kv cm-meta"><dt>보내는 계정</dt><dd>${esc(t.from || '')}</dd><dt>참조(CC)</dt><dd>${esc((t.cc || []).join(', ') || '없음')}</dd><dt>본문 원본</dt><dd>${esc(t.source === 'recipient-draft' ? '이 바이어 앞으로 써 둔 임시보관함 초안' : t.source === 'draft' ? '임시보관함의 기본 소개 메일' : '보낸편지함의 같은 제목 메일')} · ${esc(t.sourceAt || '')}${t.polished ? ' · 표기 오류를 바로잡음' : ''}</dd></dl>
        <div class="fld"><label for="cm-subj">제목</label><input id="cm-subj" type="text" value="${esc(tokShow(cm.subject))}" maxlength="250" autocomplete="off" aria-describedby="cm-subj-bad"><div class="cm-bad" id="cm-subj-bad" role="alert"></div></div>
        ${bodyFld}
        <div class="cm-fixed"><p class="sub"><b>자동으로 붙는 것</b> 본문 아래에 원본 그대로 붙습니다${ff ? ` · ${ff.attachments && ff.images ? '배너·명함·PDF' : ff.attachments ? 'PDF' : '배너·명함'}는 ${esc(ff.at || '')}에 보낸 콜드메일에서 가져옵니다` : ''}</p>${fixed}</div>`;
    }
    const seg = `<div class="seg2 cm-seg" role="group" aria-label="메일 창에서 볼 것">${[one ? null : ['to', '받는 사람'], ['edit', '내용'], ['see', '받는 모습']].filter(Boolean).map(([k, l]) => `<button type="button" data-act="cm-view" data-k="${k}">${l}${k === 'to' ? ' <b id="cm-n"></b>' : ''}</button>`).join('')}</div>`;
    return `<div class="dlg-in">${head}<div class="dlg-b"><div class="cm-top">${seg}${cm.kept ? '<p class="sub">지난번에 쓰던 내용을 이어서 열었습니다 <button class="link" type="button" data-act="cm-fresh">처음부터 쓰기</button></p>' : ''}</div><div class="cm-grid${one ? ' one' : ''}" data-view="${cm.view}"><section class="cm-to" aria-labelledby="cm-to-t"><h3 id="cm-to-t">받는 사람 <span class="sub" id="cm-count" role="status"></span></h3>${toHtml}<ul class="cm-notes" id="cm-notes" aria-label="보내기 전에 확인할 점"></ul></section><section class="cm-mail" aria-label="메일 내용">${mail}</section></div></div>
      <footer class="dlg-f cm-f" data-view="${cm.view}"><label class="chk cm-ok"><input type="checkbox" id="cm-ok" aria-describedby="cm-notes"${cm.ok ? ' checked' : ''}><span id="cm-ok-t"></span></label><span class="cm-nn" role="status"><button class="link" type="button" data-act="cm-tonote" id="cm-nn" hidden></button><button class="link" type="button" data-act="cm-view" data-k="see" id="cm-ns" hidden>받는 모습을 아직 보지 않았습니다. 보기</button></span><button class="btn btn-primary cm-next" type="button" data-act="cm-next"></button>${d.api && d.api.sendCode ? `<input id="cm-code" type="password" placeholder="발송 코드" aria-label="발송 코드" autocomplete="off" value="${esc(cm.sendCode)}">` : ''}
        <span class="spacer"></span><span class="cm-y"><span id="cm-why" role="status"></span><button class="btn btn-sm" type="button" id="cm-fix" data-act="cm-reload" hidden>다시 읽기</button><a class="btn btn-sm" id="cm-gm" href="https://mail.google.com/mail/#drafts" target="_blank" rel="noopener noreferrer" hidden>임시보관함 열기</a></span><button class="btn btn-primary" type="button" data-act="cm-send" id="cm-send" aria-describedby="cm-why" aria-keyshortcuts="Control+Enter" title="보내기 (Ctrl Enter)" disabled>보내기</button></footer></div>`;
  }

  // 받는 사람이나 내용이 바뀌면 승인은 처음부터 다시
  function cmTouch() {
    const cm = S.cm;
    if (!cm.ok) return;
    cm.ok = false; cm.reok = true;
    if ($('#cm-ok')) $('#cm-ok').checked = false;
  }
  function syncCompose() {
    const cm = S.cm, d = S.data;
    if (!cm || cm.results || cm.hold) return;
    const n = cm.sel.size, t = cm.tpl, fu = cm.kind === 'fu', put = (sel, v) => { const el = $(sel); if (el && el.textContent !== v) el.textContent = v; };
    const per = 1 + (t && t.cc ? t.cc.length : 0), quota = t && t.quota != null ? t.quota : null;
    const maxMails = quota == null ? Infinity : Math.floor(quota / per), noPdf = !!t && !fu && !(t.attachments || []).length, bad = cmBad(cm);
    cmBadDraw(!bad.length); // 다 고쳤으면 안내를 바로 지웁니다
    put('#cm-count', cm.mode === 'one' ? '' : `${fmt(cm.pool.length)}명 중 ${fmt(n)}명 고름${quota != null && n ? ` · 보내면 한도 ${fmt(quota)}명 중 ${fmt(n * per)}명을 씁니다${per > 1 ? `(${fmt(n)}명 + 참조 ${fmt(n * (per - 1))}명)` : ''}` : ''}`); put('#cm-n', fmt(n));
    put('#cm-edited', cmEdited(cm) ? '원문에서 고쳤습니다.' : '');
    put('#cm-ok-t', fu ? `받는 사람 ${n}명과 본문을 확인했고, ${cm.step}차 팔로우업 발송을 승인합니다. 보내기를 누르고 ${HOLD_S}초가 지나면 취소할 수 없습니다` : `받는 사람 ${n}명과 제목·본문·첨부 ${t ? (t.attachments || []).length : 0}개를 확인했고, 발송을 승인합니다. 보내기를 누르고 ${HOLD_S}초가 지나면 취소할 수 없습니다`);
    let why = '';
    if (!t) why = '';
    else if (fu && t.gmailApi === false) why = 'Gmail API를 추가한 뒤 보낼 수 있습니다';
    else if (noPdf) why = `${cm.readN > 1 ? `${cm.readAt}에 다시 읽었지만 PDF가 아직 없습니다.` : 'PDF 첨부가 없습니다.'} Gmail 임시보관함의 소개 메일 “${(t.subject || '').slice(0, 16)}…”에 붙인 뒤 다시 읽어 주세요`;
    else if (bad.length) why = `${bad[0].at}의 “${bad[0].t}”${bad.length > 1 ? ` 외 ${bad.length - 1}곳` : ''} 때문에 보낼 수 없습니다. 글자 그대로 나가니 먼저 고쳐 주세요`;
    else if (!n) why = '받는 사람을 고르세요';
    else if (fu ? !cm.text.trim() : !cm.subject.trim() || !cm.text.trim()) why = fu ? '본문을 비울 수 없습니다' : '제목과 본문을 비울 수 없습니다';
    else if (n > maxMails) why = `오늘 남은 한도로는 ${maxMails}명까지 보낼 수 있습니다`;
    else if (d.api && d.api.sendCode && !cm.sendCode) why = '발송 코드를 넣으세요';
    else if (!cm.ok) why = cm.reok ? '받는 사람이나 내용이 바뀌었습니다. 확인하고 다시 체크하세요' : '확인란에 체크하면 보낼 수 있습니다';
    put('#cm-why', why);
    $('#cm-fix').hidden = $('#cm-gm').hidden = !noPdf;
    const okb = $('#cm-ok'); okb.disabled = !n || !t || noPdf || !!bad.length;
    const btn = $('#cm-send');
    btn.disabled = !t || !!why;
    { const v = `${n ? `${n}명에게 보내기` : '보내기'}<kbd>Ctrl Enter</kbd>`; if (btn.innerHTML !== v) btn.innerHTML = v; }
    const wide = !matchMedia('(max-width:860px)').matches, nx = $('#compose .cm-next');
    if (nx) { nx.textContent = cm.back ? '받는 모습으로 돌아가기' : cm.view === 'to' ? (n ? `다음: ${n}명에게 보낼 내용` : '받는 사람을 고르세요') : '다음: 받는 모습 보기'; nx.disabled = !n || !t; }
    { const ids = cm.mode === 'one' ? cm.pool : cm.pool.filter((id) => cm.sel.has(id)), c = {}, b = $('#cm-nn');
      ids.forEach((id) => cmWarnList(d.byId[id], cm.sel).forEach((x) => { const l = x[1].split(' · ')[0]; (c[l] = c[l] || {n: 0, say: x[3]}).n++; }));
      const k = Object.keys(c), v = !k.length ? '' : !wide && cm.view === 'see' ? `보내기 전에 확인할 점 ${fmt(k.length)}가지 보기` : `보내기 전에 확인: ${k.map((x) => (c[x].say ? c[x].say(c[x].n) : `${x} ${fmt(c[x].n)}명`)).join(', ')}`; b.hidden = !k.length; if (b.textContent !== v) b.textContent = v; $('#cm-ns').hidden = !wide || !t || !n || !!cm.seen; }
    { const p = $('#cm-dr'); if (p) { // 체크된 것과 말이 어긋나지 않게 그때그때
      const l = cm.pool.filter((id) => d.byId[id].draft), on = l.filter((id) => cm.sel.has(id)).length, rest = cm.only ? cm.pool.filter((id) => !cm.sel.has(id) && !safeSel([id]).length).length : l.length;
      const v = on ? `써 둔 초안이 있는 ${fmt(on)}명이 들어 있습니다. 보내면 그 초안은 사라집니다.` : !rest ? '' : cm.only ? `초안이 있거나 확인할 점이 있는 ${fmt(rest)}명은 체크하지 않았습니다. 명단에서 한 명씩 고르세요.` : cmGroups(cm).length ? `써 둔 초안이 있는 ${fmt(rest)}명은 묶어 고르기에 넣지 않았습니다. 명단에서 한 명씩 고르세요.` : '';
      p.hidden = !v; if (p.textContent !== v) p.textContent = v; } }
    if (cm.q || cm.show) cmFind();
    $$('#compose .cm-seg button').forEach((b) => b.setAttribute('aria-pressed', b.dataset.k === (wide && cm.view === 'to' ? 'edit' : cm.view)));
    if (cm.mode === 'one') { const nt = $('#cm-notes'); if (nt) nt.innerHTML = cmNotes(cm.pool); return; }
    cmGroups(cm).forEach(([k, l, ids]) => { const b = $(`#compose [data-act="cm-pick"][data-k="${k}"]`), on = ids.filter((id) => cm.sel.has(id)).length; if (b) b.setAttribute('aria-pressed', on === ids.length ? 'true' : on ? 'mixed' : 'false'); });
    const none = $('#compose [data-act="cm-pick"][data-k="none"]'); if (none) { none.disabled = !n; none.hidden = !n && !cmGroups(cm).length; }
    const notes = cmNotes(cm.pool.filter((id) => cm.sel.has(id))), nt = $('#cm-notes'); if (nt.innerHTML !== notes) nt.innerHTML = notes;
    if (!fu) cm.pool.forEach((id) => { const el = $(`[data-warn="${CSS.escape(id)}"]`), v = cmWarn(d.byId[id], cm.sel); if (el && el.innerHTML !== v) el.innerHTML = v; });
  }
  // 보는 것만 바꿉니다: 받는 사람(좁은 화면) · 내용 · 받는 모습
  function cmView(k, step) {
    const cm = S.cm;
    if (!cm || cm.results || cm.hold) return;
    cm.back = false;
    if (step) cm.pi += step; else cm.view = k;
    renderCompose();
  }
  function cmInsert(t, wrap) {
    const el = $('#cm-text'); if (!el) return;
    const s = el.selectionStart, e = el.selectionEnd, v = wrap ? '**' + (el.value.slice(s, e) || '굵은 글자') + '**' : t;
    el.setRangeText(v, s, e, 'end'); el.focus();
    el.dispatchEvent(new Event('input', {bubbles: true}));
  }

  // 한 번에 보내는 사람 수. 작게 나눠야 도중에 멈출 수 있습니다(서버는 요청마다 다시 확인)
  const SEND_STEP = 3;
  // 보내기를 누르면 바로 나가지 않고 이만큼(초) 기다립니다. 그동안 취소할 수 있고, 창이나 탭을 닫아도 나가지 않습니다
  const HOLD_S = 10;
  const cmLeft = (cm) => Math.max(0, Math.ceil((cm.hold - Date.now()) / 1000));
  let holdT = 0;
  const cmCan = (cm) => !!cm && !cm.sending && !cm.results && !!cm.tpl && cm.ok && cm.sel.size > 0 && !cmBad(cm).length;
  function sendCompose() {
    const cm = S.cm;
    if (!cmCan(cm) || cm.hold || $('#cm-send').disabled) return;
    clearTimeout(cmTimer); keepCompose(cm); cmSave(); // 기다리는 동안 탭을 닫아도 고친 글은 남게
    cm.hold = Date.now() + HOLD_S * 1000;
    renderCompose(); focusTo($('#cm-undo'));
    say(`${HOLD_S}초 뒤에 보냅니다. 취소하려면 보내기 취소를 누르세요`);
    clearInterval(holdT);
    holdT = setInterval(() => {
      if (S.cm !== cm || !cm.hold) { clearInterval(holdT); return; }
      const n = cmLeft(cm), t = $('#cm-left'), b = $('#cm-hb');
      if (t) t.textContent = n; if (b) b.style.width = pct(HOLD_S - n, HOLD_S) + '%';
      if (n <= 0) cmHold(true);
    }, 250);
  }
  // 기다림을 끝냅니다: 보내거나(go), 취소하고 쓰던 화면으로. 취소하면 승인도 처음부터
  function cmHold(go) {
    const cm = S.cm;
    if (!cm || !cm.hold) return;
    clearInterval(holdT); cm.hold = 0; say('');
    if (go) { sendNow(); return; }
    cm.ok = cm.reok = false;
    renderCompose(); focusTo($('#cm-title'));
    toast('보내기를 취소했습니다. 메일은 나가지 않았습니다');
  }
  async function sendNow() {
    const cm = S.cm, d = S.data;
    if (!cmCan(cm)) return;
    { const tb = $('#compose .toast-box'); if (tb) tb.remove(); } // 앞서 취소했다는 알림이 결과와 섞이지 않게
    const items = cm.pool.filter((id) => cm.sel.has(id)).map((id) => d.byId[id]);
    cm.sending = true; cm.results = []; cm.total = items.length; cm.stop = false;
    renderCompose(); focusTo($('#cm-res-t'));
    const size = Math.min(SEND_STEP, (d.api && d.api.maxPerRequest) || 10);
    for (let i = 0; i < items.length; i += size) {
      if (cm.stop) { items.slice(i).forEach((r) => cm.results.push({id: r.id, stopped: true, email: r.email})); break; }
      const chunk = items.slice(i, i + size);
      try {
        const items = chunk.map((r) => Object.assign({sheet: r.sheet, row: r.row, email: r.email}, r.unv ? {unv: true} : {})); // unv: Unverified 경고를 보고 보내는 사람(v32)
        const res = await apiPost(cm.kind === 'fu'
          ? {action: 'followup', step: cm.step, confirm: true, items, text: cm.text, sendCode: cm.sendCode}
          : {action: 'send', confirm: true, items, subject: cm.subject, text: cm.text, sendCode: cm.sendCode});
        res.results.forEach((x, j) => cm.results.push(Object.assign({id: chunk[j].id, dup: !x.ok && P.alreadySent(x.message)}, x)));
        if (res.quota != null) cm.quota = res.quota;
      } catch (e) {
        const msg = e.message || String(e);
        chunk.forEach((r) => cm.results.push({id: r.id, ok: false, unsure: !!e.unsure, email: r.email, message: msg}));
        items.slice(i + size).forEach((r) => cm.results.push({id: r.id, stopped: true, email: r.email, message: '앞에서 오류가 나 보내지 않음'}));
        break;
      }
      renderCompose();
    }
    cm.sending = false; cm.sent = true;
    cm.results.forEach((x) => { const k = cm.kind + ':' + x.id; if (x.ok) delete S.cmFail[k]; else if (x.dup) delete S.cmFail[k]; else if (!x.stopped) S.cmFail[k] = {m: x.message || '이유를 받지 못했습니다', unsure: !!x.unsure, t: Date.now(), at: new Date().toTimeString().slice(0, 5), sig: cmSig(x.id)}; });
    applySent(cm);
    const left = cm.results.filter((x) => !x.ok && !x.dup).map((x) => x.id);
    if (left.length) S.cmKept[cmKey(cm)] = {sel: left, edited: cmEdited(cm), subject: cm.subject, text: cm.text}; else delete S.cmKept[cmKey(cm)];
    cmSave();
    renderCompose(); focusTo($('#cm-res-t'));
  }

  // 보내지 못한 사람만 남겨 같은 창에서 다시. 승인은 처음부터
  function cmAgain() {
    const cm = S.cm, ok = new Set(cm.results.filter((x) => x.ok || x.dup).map((x) => x.id));
    cm.pool = cm.pool.filter((id) => !ok.has(id)); cm.sel = new Set(cm.results.filter((x) => !x.ok && !x.dup).map((x) => x.id));
    if (cm.quota != null) cm.tpl.quota = cm.quota;
    Object.assign(cm, {results: null, ok: false, reok: false, pi: 0, view: cm.mode === 'one' ? 'edit' : 'to'});
    renderCompose(); focusTo($('#cm-title'));
  }
  // 상세에서 한 명에게 보낸 뒤: 보던 순서에서 다음으로 보낼 수 있는 사람
  function cmNext(cm, ok) {
    if (!ok || cm.sending || cm.mode !== 'one' || S.page !== 'buyer') return '';
    const l = S.lastIds, i = l.indexOf(cm.pool[0]), n = l.slice(i + 1).concat(l.slice(0, Math.max(0, i))).map((x) => S.data.byId[x]).find((r) => r && r.id !== cm.pool[0] && (cm.kind === 'fu' ? r.canFollow : r.canSend));
    return n ? `<button class="btn btn-primary" type="button" data-act="cm-next-buyer" data-id="${esc(n.id)}">다음 보낼 바이어: ${esc(n.name)}</button>` : '';
  }
  function closeCompose(refresh, drop) {
    const dlg = $('#compose'), cm = S.cm;
    if (cm && cm.sending) return;
    if (cm && cm.hold) { cmHold(false); return; } // Esc·뒤로 가기는 보내기 취소
    const sent = cm && cm.sent;
    if (cm && cm.results) cm.results.forEach((x) => { if (x.ok) S.pick.delete(x.id); });
    if (drop && cm) delete S.cmKept[cmKey(cm)];
    clearTimeout(cmTimer);
    const kept = cm && !cm.results && !drop && keepCompose(cm);
    S.cm = null;
    if (history.state && history.state.dlg) history.back();
    if (dlg.open) dlg.close();
    dlg.innerHTML = '';
    if (document.activeElement === document.body) focusTo($('#main h1'));
    if (sent && (S.page === 'home' || S.page === 'plist')) refreshHome();
    if (sent && S.page === 'buyer') keepFocus(document.body, () => renderBuyer(S.bid), '#h-next');
    if (sent && S.page === 'followup') { // 보낸 줄은 없어지므로 초점은 다음 사람에게
      const l = [...document.querySelectorAll('#main [data-act="fu-one"]')].map((x) => x.dataset.id), i = cm.mode === 'one' ? l.indexOf(cm.pool[0]) : -1, n = i < 0 ? '' : l[i + 1] || l[i - 1];
      keepFocus(document.body, renderFollowup, n ? `#main [data-act="fu-one"][data-id="${CSS.escape(n)}"]` : '#h-fusend');
    }
    if (sent && S.page === 'today') keepFocus(document.body, renderToday, '#main h1'); // 새로 읽기가 실패해도 보내지 못한 사람이 홈에 바로 보이게
    cmSave();
    if (kept) toast('쓰던 내용을 하루 동안 남겨 둡니다. 다시 열면 이어집니다');
    if (refresh || sent) reload(false, true);
  }

  const dlgEl = $('#compose');
  matchMedia('(max-width:860px)').addEventListener('change', () => syncCompose()); // 폭이나 방향이 바뀌면 위 탭의 선택 표시도 다시
  // 단축키로 연 창은 돌아갈 단추가 없으니 화면 제목으로
  ['#find', '#help'].forEach((s) => $(s).addEventListener('close', () => setTimeout(() => { if (document.activeElement === document.body && !document.querySelector('dialog[open]')) focusTo($('#main h1')); }, 0)));
  dlgEl.addEventListener('cancel', (e) => { e.preventDefault(); closeCompose(false); });
  // Esc를 거듭 누르면 브라우저가 막지 못하게 하고 창을 닫습니다. 보내는 중이거나 보내기를 막 취소했으면 다시 엽니다
  dlgEl.addEventListener('close', () => { if (S.cm && !dlgEl.open) { dlgEl.showModal(); focusTo($(S.cm.results ? '#cm-res-t' : '#cm-title')); } });
  dlgEl.addEventListener('input', (e) => {
    const cm = S.cm;
    if (!cm) return;
    if (e.target.id === 'cm-q') { cm.q = e.target.value; cmFind(); return; }
    if (e.target.id === 'cm-subj') { cm.subject = tokRaw(e.target.value); cm.seen = false; cmTouch(); }
    else if (e.target.id === 'cm-text') { cm.text = tokRaw(e.target.value); cm.seen = false; cmTouch(); }
    if (/^cm-(subj|text)$/.test(e.target.id)) cmKeepSoon();
    else if (e.target.id === 'cm-code') cm.sendCode = e.target.value;
    else return;
    syncCompose();
  });
  dlgEl.addEventListener('change', (e) => {
    const cm = S.cm;
    if (!cm) return;
    if (e.target.id === 'cm-show') { cm.show = e.target.value; cmFind(); return; }
    if (e.target.id === 'cm-ok') { cm.ok = e.target.checked; cm.reok = false; }
    else if (e.target.dataset.cm === 'pick') { if (e.target.checked) cm.sel.add(e.target.value); else cm.sel.delete(e.target.value); cmPicked(); return; }
    else return;
    syncCompose();
  });
  dlgEl.addEventListener('keydown', (e) => {
    if (e.key !== 'Enter' || !(e.ctrlKey || e.metaKey) || !S.cm || S.cm.results || S.cm.hold) return;
    e.preventDefault();
    if (!$('#cm-send').disabled) sendCompose(); else { const w = $('#cm-why').textContent; if (w) toast(w); if (!$('#cm-ok').disabled) $('#cm-ok').focus(); }
  });
  // 명단에서 볼 사람만 남깁니다. 고른 것은 바뀌지 않습니다
  function cmFind() {
    const cm = S.cm, w = String(cm.q || '').trim().toLowerCase().split(/\s+/).filter(Boolean), li = $$('#compose .cm-list li'); let n = 0;
    li.forEach((x) => { const r = S.data.byId[x.dataset.id], hit = w.every((t) => x.dataset.q.includes(t)) && (!cm.show || (cm.show === 'sel' ? cm.sel.has(r.id) : cm.show === 'unv' ? r.unv : r.draft)); x.hidden = !hit; if (hit) n++; });
    const nil = $('#cm-nil'); if (nil) nil.hidden = !!n;
  }
  // 고르거나 고칠 때마다 조금 뒤에 보관. 페이지를 떠날 때는 바로
  let cmTimer = 0;
  const cmKeepNow = () => { clearTimeout(cmTimer); if (S.cm && !S.cm.results && !S.cm.sending && S.cm.tpl) { keepCompose(S.cm); cmSave(); } };
  const cmKeepSoon = () => { clearTimeout(cmTimer); cmTimer = setTimeout(cmKeepNow, 400); };
  window.addEventListener('pagehide', cmKeepNow);
  document.addEventListener('visibilitychange', () => { if (document.hidden) holdAll(); });
  window.addEventListener('beforeunload', (e) => { if (holds.size || ready.length) { holdAll(); e.preventDefault(); e.returnValue = ''; } }); // 저장을 누르고 바로 닫을 때 한 번 묻습니다
  window.addEventListener('popstate', () => {
    if (!S.cm || (history.state && history.state.dlg)) return;
    if ($('#help').open) { history.pushState({lk: 1, dlg: 1}, ''); $('#help').close(); return; } // 메일 창 위에 띄운 도움말만 닫습니다
    if (S.cm.sending || S.cm.hold) { history.pushState({lk: 1, dlg: 1}, ''); if (S.cm.hold) cmHold(false); return; } // 보내는 동안에는 닫지 않습니다
    closeCompose(false);
  });
  const DLG_BACK = [['#help', () => $('#help').close()], ['#bulk', () => closeBulk()], ['#grade', () => closeGe()], ['#ask', () => $('#ask').close()], ['#find', () => $('#find').close()]];
  window.addEventListener('popstate', () => {
    if (history.state && history.state.dlg) return;
    DLG_BACK.forEach(([x, close]) => { if ($(x) && $(x).open) close(); });
    if (DLG_BACK.some(([x]) => $(x) && $(x).open)) history.pushState({lk: 1, dlg: 1}, ''); // 기록하는 중이라 닫지 않은 창
  });
  DLG_BACK.forEach(([x]) => { if ($(x)) $(x).addEventListener('close', () => { if (history.state && history.state.dlg && !document.querySelector('dialog[open]')) history.back(); }); });
  // 고른 사람이 바뀌었을 때: 승인을 풀고, 받는 모습을 보고 있었으면 그것도 다시
  function cmPicked() { cmKeepSoon(); cmTouch(); S.cm.seen = false; if (S.cm.view === 'see') renderCompose(); else syncCompose(); }
  function pickCompose(k) {
    const cm = S.cm, g = cmGroups(cm).find((x) => x[0] === k);
    if (k === 'none') cm.sel.clear();
    else if (g) { const all = g[2].every((id) => cm.sel.has(id)); g[2].forEach((id) => { if (all) cm.sel.delete(id); else cm.sel.add(id); }); }
    document.querySelectorAll('#compose [data-cm="pick"]').forEach((el) => { el.checked = cm.sel.has(el.value); });
    cmPicked();
  }

  /* ---------- 복사·내보내기 ---------- */
  /* ---------- 단계 한 번에 진행 (v31) ----------
     지금 목록에서 같은 단계·같은 할 일에 있는 바이어를 묶어, 그 단계 작업을 한 사람씩 이어서 합니다.
     · 1촌 신청: 신청은 사람이 LinkedIn 에서 직접. 프로필을 열면 메시지가 복사되고, '신청함'을 누르면 시트에 '신청 대기'(liMark)
     · 이메일 열기: Apollo 정보 열기를 차례로(1명당 최대 1크레딧). 서버의 하루 한도에 닿으면 멈춤 → 가려진 줄을 실제 정보로(addPerson)
     · 콜드메일·팔로우업: 이 사람들만 미리 고른 발송 창(보내기는 창에서 확인한 뒤) */
  const ST_I = Object.fromEntries(P.STAGES.map((s, i) => [s.k, i]));
  const BK = {
    vf: {st: 'verify', ko: '재직 확인', ic: 'ucheck', how: 'LinkedIn 프로필 보기 → 재직 확인·퇴사·불일치 → 시트에 기록'},
    ge: {st: 'grade', ko: '적합성 평가', ic: 'star', how: '시트 근거로 점수 제안 → 확인 → 등급·점수 기록'},
    li: {st: 'linkedin', ko: '1촌 신청', ic: 'linkedin', how: '프로필 열기 → 메시지 붙여 신청 → 시트에 기록'},
    rv: {st: 'email', ko: '이메일 주소 확보', ic: 'key', how: 'Apollo 1명당 최대 1크레딧 · 시트에 저장'},
    send: {st: 'mail', ko: '콜드메일', ic: 'send', how: '발송 창에서 확인한 뒤 보냄'},
    fu1: {st: 'followup', ko: '1차 팔로우업', ic: 'repeat', how: '원래 메일에 답장으로'},
    fu2: {st: 'followup', ko: '2차 팔로우업', ic: 'repeat', how: '원래 메일에 답장으로'}
  };
  const atStage = (r, k) => r.cur === ST_I[k] && r.stages[r.cur].state === 'now';
  const BK_OF = {
    vf: (r) => needVf(r),
    ge: (r) => P.needFit(r),
    li: (r) => atStage(r, 'linkedin') && !!r.liKey && r.c.li !== 'connected',
    rv: (r) => atStage(r, 'email') && r.c.action === 'reveal' && r.masked && !!r.apolloId,
    send: (r) => !!S.data.gmailOk && r.canSend,
    fu1: (r) => !!S.data.gmailOk && r.canFollow && r.fuStep === 1,
    fu2: (r) => !!S.data.gmailOk && r.canFollow && r.fuStep === 2
  };
  function bkGroups(list) {
    return Object.keys(BK).map((k) => {
      const ids = list.filter(BK_OF[k]).map((r) => r.id);
      return ids.length ? Object.assign({k, ids, n: ids.length, no: ST_I[BK[k].st] + 1}, BK[k]) : null;
    }).filter(Boolean).sort((a, b) => a.no - b.no);
  }
  const bkLab = (g) => `<i class="stn" aria-hidden="true">${g.no}</i><span class="sr">${g.no}단계 </span>${esc(g.ko)}`;
  function bkBar(list) {
    const gs = bkGroups(list);
    if (!gs.length || (gs.length === 1 && gs[0].k === 'send' && $('#ph-send'))) return ''; // 보내기만 남으면 위쪽 단추와 같습니다
    if (gs.length === 1) {
      const g = gs[0];
      return `<button class="btn btn-sm bk-b" id="bk-top" type="button" data-act="bk" data-k="${g.k}" data-tip="${esc(g.how)}">${icon('ff')}<span>${esc(g.ko)} ${fmt(g.n)}명 ${g.k === 'send' ? '보내기' : '진행'}</span></button>`;
    }
    return `<details class="bk-d"><summary class="btn btn-sm bk-b" id="bk-top">${icon('ff')}<span>단계 한 번에 진행</span></summary>
      <div class="bk-m">${gs.map((g) => `<button type="button" data-act="bk" data-k="${g.k}"><span class="bk-ic">${icon(g.ic)}</span><span class="bk-t"><b>${bkLab(g)}</b><small>${esc(g.how)}</small></span><span class="bk-n">${fmt(g.n)}명</span></button>`).join('')}</div></details>`;
  }
  function bkStart(k) {
    document.querySelectorAll('details.bk-d[open]').forEach((x) => { x.open = false; });
    const g = bkGroups(filtered()).find((x) => x.k === k);
    if (!g) return toast('지금 목록에 이 단계 바이어가 없습니다', true);
    if (k === 'ge') return openGe('all');
    if (k === 'send') return openCompose('bulk', null, 'cold', 0, g.ids, {sel: safeSel(g.ids)});
    if (k === 'fu1' || k === 'fu2') return openCompose('bulk', null, 'fu', k === 'fu1' ? 1 : 2, g.ids);
    if (k === 'rv') return bkReveal(g);
    S.bk = {k, ids: g.ids, i: 0, st: {}, msg: {}, note: {}, open: {}, pick: {}, wait: [], save: k === 'vf' || !!(S.data.api && S.data.api.liMark)};
    bkShow();
  }
  // 줄의 ‘재직 확인하기’: 그 사람 한 명만 같은 창에서. LinkedIn 프로필을 보고 나서 기록합니다
  function bkOne(id, k) { S.bk = {k: k || 'vf', ids: [id], from: id, i: 0, st: {}, msg: {}, note: k && S.liNote[id] != null ? {[id]: S.liNote[id]} : {}, open: {}, pick: {}, wait: [], save: k !== 'li' || !!(S.data.api && S.data.api.liMark)}; bkShow(); }
  function dlgOpen(dl) { if (dl.open) return; dl.showModal(); if (!(history.state && history.state.dlg)) history.pushState({lk: 1, dlg: 1}, ''); }
  function bkShow() {
    const dlg = $('#bulk');
    renderBulk();
    dlgOpen(dlg);
    bkFocus();
  }
  function bkFocus() { const b = $('#bulk .dlg-f .btn-primary'); if (b) b.focus(); }
  const BK_G = {done: '✓', skip: '–', err: '!', none: '–', left: '·'};
  const bkCount = () => { const o = {done: 0, skip: 0, err: 0, saving: 0, none: 0, left: 0}; Object.values(S.bk.st).forEach((v) => { o[v] = (o[v] || 0) + 1; }); return o; };
  function bkSub() {
    const b = S.bk, c = bkCount(), n = b.ids.length, end = b.i >= n;
    if (b.k === 'rv') {
      const tried = c.done + c.none + c.err;
      return `${b.run ? `${fmt(n)}명 중 <b>${fmt(Math.min(tried + 1, n))}</b>번째 여는 중` : `${fmt(n)}명 중 ${fmt(tried)}명 처리`} · 저장 ${fmt(c.done)} · 크레딧 ${fmt(b.credits)}${b.used != null ? ` · 오늘 팀 ${fmt(b.used)}/${fmt(b.cap)}` : ''}`;
    }
    const rest = b.ids.filter((id) => !b.st[id] || b.st[id] === 'skip').length;
    if (b.k === 'vf') {
      const v = b.ids.filter((id) => b.st[id] === 'done' && b.pick[id] === 'verified').length;
      return `${end ? '끝까지 봤습니다' : `${fmt(n)}명 중 <b>${fmt(b.i + 1)}</b>번째`} · 재직 확인 ${fmt(v)} · 퇴사·불일치 ${fmt(c.done - v)}${c.saving ? ` · 기록 중 ${fmt(c.saving)}` : ''} · ${end ? `아직 안 함 ${fmt(rest)}` : `건너뜀 ${fmt(c.skip)}`}${c.err ? ` · <span class="bad">기록 실패 ${fmt(c.err)}</span>` : ''}`;
    }
    return `${end ? '끝까지 봤습니다' : `${fmt(n)}명 중 <b>${fmt(b.i + 1)}</b>번째`} · 신청 ${fmt(c.done + c.saving)} · ${end ? `아직 안 함 ${fmt(rest)}` : `건너뜀 ${fmt(c.skip)}`}${c.err ? ` · <span class="bad">기록 실패 ${fmt(c.err)}</span>` : ''}`;
  }
  function bkRail() {
    const b = S.bk, d = S.data;
    return b.ids.map((id, i) => {
      const x = d.byId[id], s = b.st[id] || '';
      const x2 = b.k === 'vf' && s === 'done' && b.pick[id] !== 'verified'; // 퇴사·불일치로 기록한 사람
      const g = s === 'saving' ? '<span class="spin"></span>' : x2 ? '✕' : BK_G[s] || String(i + 1);
      const tip = b.msg[id] ? ` title="${esc(b.msg[id])}"` : '';
      const inner = `<i aria-hidden="true">${g}</i><span><b>${esc(adPlain(x.name))}</b><small>${esc(x.company)}</small></span>`;
      return b.k === 'rv' ? `<li class="s-${s || 'todo'}"${tip}>${inner}<em>${esc(b.msg[id] || (s === 'saving' ? '여는 중' : s ? '' : '대기'))}</em></li>`
        : `<li><button type="button" class="s-${x2 ? 'x' : s || 'todo'}" data-act="bk-go" data-i="${i}"${i === b.i ? ' aria-current="step"' : ''}${tip}>${inner}</button></li>`;
    }).join('');
  }
  // 저장이 끝날 때마다: 입력 중인 메시지는 건드리지 않고 진행 표시만 고칩니다
  function bkRefresh() {
    const b = S.bk;
    if (!b) return;
    const sub = $('#bk-sub'), rail = $('#bk-rail'), bar = $('#bk-bar');
    if (sub) sub.innerHTML = bkSub();
    if (rail) rail.innerHTML = bkRail();
    if (bar) { const c = bkCount(), v = b.k === 'rv' ? c.done + c.none + c.err : Math.min(b.i, b.ids.length); bar.firstElementChild.style.width = pct(v, b.ids.length) + '%'; bar.setAttribute('aria-valuenow', v); }
    if (b.k === 'rv' || b.i >= b.ids.length || (b.k === 'vf' && b.st[b.ids[b.i]] && !b.ask)) { const m = $('#bk-main'), f = $('#bk-foot'); if (m) m.innerHTML = bkMain(); if (f) f.innerHTML = bkFoot(); }
  }
  function renderBulk() {
    const b = S.bk, dlg = $('#bulk');
    if (!b) return;
    const g = BK[b.k], n = b.ids.length, tb = dlg.querySelector(':scope > .toast-box'); // 되돌리기 알림은 다시 그려도 남깁니다
    dlg.innerHTML = `<div class="dlg-in${n === 1 ? ' solo' : ''}"><header class="dlg-h"><div><h2 id="bk-title"><span class="bk-ic">${icon(g.ic)}</span>${b.k === 'rv' ? 'Apollo 이메일 열기' : b.k === 'vf' ? '재직 확인' : 'LinkedIn 1촌 신청'}</h2><p class="sub" id="bk-sub" aria-live="polite">${bkSub()}</p></div>
        <div class="dlg-ha">${b.k === 'rv' ? '' : `<button class="btn btn-sm" type="button" data-act="help" data-k="${b.k}">도움말</button>`}<button class="btn btn-sm" type="button" data-act="bk-close">닫기</button></div></header>
      <div class="dlg-b bk-body"><div class="bk-bar" id="bk-bar" role="progressbar" aria-label="진행" aria-valuemin="0" aria-valuemax="${n}" aria-valuenow="0"><i></i></div>
        <div class="bk-grid${b.k === 'rv' ? ' rv' : ''}"><ol class="bk-rail" id="bk-rail" aria-label="바이어 ${fmt(n)}명">${bkRail()}</ol><div class="bk-main" id="bk-main">${bkMain()}</div></div></div>
      <footer class="dlg-f" id="bk-foot">${bkFoot()}</footer></div>`;
    if (tb) dlg.appendChild(tb);
    bkRefresh();
    const ta = $('#bk-note');
    if (ta) ta.addEventListener('input', () => { S.bk.note[b.ids[b.i]] = ta.value; const c = $('#bk-cnt'); if (c) c.textContent = liLen(ta.value.length); });
  }
  function bkMain() {
    const b = S.bk, d = S.data, c = bkCount();
    if (b.k === 'rv') {
      if (b.run) return `<p class="bk-live"><span class="spin"></span>Apollo에서 차례로 열고 시트에 저장하는 중입니다. 창을 닫지 마세요.</p>`;
      const lines = [`<div class="bk-sum"><div class="ok"><b>${fmt(c.done)}</b><span>시트에 저장</span></div><div><b>${fmt(c.none)}</b><span>못 찾음</span></div><div><b>${fmt(b.credits)}</b><span>쓴 크레딧</span></div>${c.err ? `<div class="bad"><b>${fmt(c.err)}</b><span>실패</span></div>` : ''}</div>`];
      if (b.capHit) lines.push(`<p class="bk-warn">${icon('alert')}오늘 Apollo 한도(팀 전체 ${fmt(b.cap)}번)를 다 썼습니다. 남은 ${fmt(c.left)}명은 내일 다시 열어 주세요.</p>`);
      else if (c.left) lines.push(`<p class="bk-warn">${icon('alert')}${fmt(c.left)}명은 열지 않고 멈췄습니다.</p>`);
      return lines.join('');
    }
    if (b.k === 'vf') return bkVfMain();
    if (b.i >= b.ids.length && b.ids.length === 1 && b.save) return bkOneEnd();
    if (b.i >= b.ids.length) {
      const errs = b.ids.filter((id) => b.st[id] === 'err'), restAt = b.ids.findIndex((id) => !b.st[id] || b.st[id] === 'skip'), rest = b.ids.filter((id) => !b.st[id] || b.st[id] === 'skip').length;
      return `<div class="bk-sum"><div class="ok"><b>${fmt(c.done)}</b><span>${b.save ? '시트에 기록' : '신청함'}</span></div><div><b>${fmt(rest)}</b><span>아직 안 함</span></div>${c.saving ? `<div><b>${fmt(c.saving)}</b><span>기록 중</span></div>` : ''}${c.err ? `<div class="bad"><b>${fmt(c.err)}</b><span>기록 실패</span></div>` : ''}</div>
        ${errs.length ? `<ul class="bk-errs">${errs.map((id) => `<li><b>${esc(adPlain(d.byId[id].name))}</b> ${esc(b.msg[id] || '')}</li>`).join('')}</ul>` : ''}
        ${!b.save && c.done ? `<p class="bk-warn">${icon('alert')}데이터 서버가 아직 이 기능 전 버전이라 시트에 적지 못했습니다. 명단을 복사해 시트 1촌 열에 ‘신청 대기’로 적어 주세요.</p>` : ''}
        ${restAt >= 0 ? `<button class="lk" type="button" data-act="bk-go" data-i="${restAt}">아직 안 한 사람부터 다시${icon('chev')}</button>` : ''}`;
    }
    const id = b.ids[b.i], r = d.byId[id], note = b.note[id] != null ? b.note[id] : liNote(r), s = b.st[id];
    return `<div class="bk-p"><div class="bk-who"><b translate="no">${esc(adPlain(r.name))}</b><span class="sub">${esc(r.title || '직책 미기재')}</span><span>${esc(r.company)} · ${esc(coKo(isoOf(r)) || r.country)}</span><span class="muted">${esc(r.label)} No.${esc(r.no)}${r.grade ? ` · ${esc(r.grade)}등급` : ''}</span></div>
        ${s === 'done' ? `<span class="pill ok">${icon('tick')}${b.save ? '시트에 기록함' : '신청함'}</span>` : s === 'saving' ? '<span class="pill"><span class="spin"></span>기록 중</span>' : s === 'err' ? `<span class="pill bad" title="${esc(b.msg[id] || '')}">기록 실패</span>` : ''}</div>
      <div class="bk-msg"><label for="bk-note">신청 메시지 <span class="muted" id="bk-cnt">${liLen(note.length)}</span></label><textarea id="bk-note" rows="4" spellcheck="false">${esc(note)}</textarea>
        <p class="bk-hint">LinkedIn에서 <b>연결</b> → <b>메모 추가</b> → 붙여넣기 → <b>보내기</b></p></div>`;
  }
  // 재직 확인: 사람마다 LinkedIn 프로필을 보고 재직 확인·퇴사·업무 불일치 중 하나를 누르면 시트 '담당자 상태'에 적고 다음 사람으로
  // 한 명만 기록할 때의 끝 화면: 숫자 칸 대신 한 문장
  function bkOneEnd() {
    const b = S.bk, id = b.ids[0], nm = esc(adPlain(S.data.byId[id].name)), s = b.st[id];
    return s === 'err' ? `<p class="bk-warn" role="alert">${icon('alert')}<span><b>${nm}</b>: 시트에 기록하지 못했습니다. ${esc(b.msg[id] || '')}</span></p>` : `<p class="bk-live">${s === 'saving' ? '<span class="spin"></span>' : ''}<b>${nm}</b>: ${s === 'saving' ? '시트에 기록하는 중입니다' : '기록했습니다'}</p>`;
  }
  function bkVfMain() {
    const b = S.bk, d = S.data, c = bkCount();
    if (b.i >= b.ids.length) {
      const todo = (id) => !b.st[id] || b.st[id] === 'skip', errs = b.ids.filter((id) => b.st[id] === 'err'), restAt = b.ids.findIndex(todo), rest = b.ids.filter(todo).length;
      const v = b.ids.filter((id) => b.st[id] === 'done' && b.pick[id] === 'verified').length;
      if (b.ids.length === 1) return bkOneEnd();
      return `<div class="bk-sum"><div class="ok"><b>${fmt(v)}</b><span>재직 확인</span></div><div><b>${fmt(c.done - v)}</b><span>퇴사·불일치</span></div><div><b>${fmt(rest)}</b><span>아직 안 함</span></div>${c.saving ? `<div><b>${fmt(c.saving)}</b><span>기록 중</span></div>` : ''}${c.err ? `<div class="bad"><b>${fmt(c.err)}</b><span>기록 실패</span></div>` : ''}</div>
        ${errs.length ? `<ul class="bk-errs">${errs.map((id) => `<li><b>${esc(adPlain(d.byId[id].name))}</b> ${esc(b.msg[id] || '')}</li>`).join('')}</ul>` : ''}
        ${b.ids.filter((id) => b.st[id] === 'done' && b.was && b.was[id]).length ? `<ul class="bk-errs bk-did">${b.ids.filter((id) => b.st[id] === 'done' && b.was && b.was[id]).map((id) => `<li><b>${esc(adPlain(d.byId[id].name))}</b> ${PM_KO[b.pick[id]]} <button class="btn btn-sm" type="button" data-act="bk-undo" data-id="${esc(id)}">되돌리기</button></li>`).join('')}</ul>` : ''}
        ${restAt >= 0 ? `<button class="lk" type="button" data-act="bk-go" data-i="${restAt}">아직 안 한 사람부터 다시${icon('chev')}</button>` : ''}`;
    }
    const id = b.ids[b.i], r = d.byId[id], s = b.st[id], ok = b.pick[id] === 'verified';
    return `<div class="bk-p"><div class="bk-who"><b translate="no">${esc(adPlain(r.name))}</b><span class="sub">${esc(r.title || '직책 미기재')}</span><span>${esc(r.company)} · ${esc(coKo(isoOf(r)) || r.country)}</span><span class="muted">${esc(r.label)} No.${esc(r.no)}${r.grade ? ` · ${esc(r.grade)}등급` : ''}</span></div>
        ${s === 'done' ? `<span class="pill ${ok ? 'ok' : 'bad'}">${icon(ok ? 'tick' : 'x')}${esc(PM_KO[b.pick[id]])} 기록함</span>` : s === 'saving' ? '<span class="pill"><span class="spin"></span>기록 중</span>' : s === 'err' ? `<span class="pill bad" title="${esc(b.msg[id] || '')}">기록 실패</span>` : ''}</div>
      <div class="bk-vf"><dl class="kv"><dt>시트 직책</dt><dd>${esc(r.title || '—')}</dd><dt>시트 회사</dt><dd>${esc(r.company)}</dd><dt>담당자 상태</dt><dd>${esc(s === 'done' ? PM_KO[b.pick[id]] : koVal(r.person) || '빈 칸')}</dd>${r.emailOk ? `<dt>이메일</dt><dd translate="no">${esc(r.email)}${isUnvMail(r) ? ' <b class="unv-t">Unverified</b>' : ''}</dd>` : ''}</dl>
        <p class="bk-hint">LinkedIn <b>경력</b>의 현재 회사·직책이 같으면 <b>재직 확인</b>. 프로필이 비공개라 볼 수 없으면 기록하지 말고 ${b.ids.length === 1 ? '창을 닫으세요' : '건너뛰세요'}.</p></div>`;
  }
  function bkVfFoot() {
    const b = S.bk, id = b.ids[b.i], r = S.data.byId[id], s = b.st[id], did = s === 'done' || s === 'saving', opened = b.open[id] || did;
    if (b.ask && b.ask.id === id && !did) return `<span class="bk-ask" role="status"><b>${esc(adPlain(r.name))}</b> ${b.ask.st === 'verified' ? '님의 프로필을 아직 열지 않았습니다. 그래도 ‘재직 확인’으로 기록할까요?' : `님을 ‘${PM_KO[b.ask.st]}’로 시트에 기록할까요? 메일 보낼 대상에서 빠집니다.`}</span><span class="spacer"></span><button class="btn" type="button" data-act="bk-ask-no">취소</button><button class="btn btn-primary" type="button" data-act="bk-ask-yes">${PM_KO[b.ask.st]}${b.ask.st === 'verified' ? '으' : ''}로 기록</button>`;
    return `<button class="btn" type="button" data-act="bk-prev"${b.i ? '' : ' disabled'}>이전</button><button class="btn" type="button" data-act="bk-skip">${did ? '다음' : '건너뛰기'}</button><span class="spacer"></span>${s === 'done' && b.was && b.was[id] ? `<button class="btn" type="button" data-act="bk-undo" data-id="${esc(id)}">기록 되돌리기</button>` : ''}
      <a class="btn${opened ? '' : ' btn-primary'}" href="${esc(r.liKey ? r.linkedin : liPeople(r))}" target="_blank" rel="noopener noreferrer" data-act="bk-vopen">${icon('linkedin')}${r.liKey ? '프로필 열기' : 'LinkedIn에서 찾기'}<span aria-hidden="true">↗</span></a>
      ${did ? '' : `<button class="btn" type="button" data-act="bk-pick" data-st="left">${icon('ux')}퇴사</button><button class="btn" type="button" data-act="bk-pick" data-st="mismatch">${icon('x')}업무 불일치</button><button class="btn${opened ? ' btn-primary' : ''}" type="button" data-act="bk-pick" data-st="verified">${icon('ucheck')}${b.ids.length === 1 ? '재직 확인으로 기록' : '재직 확인 · 다음'}</button>`}`;
  }
  function bkFoot() {
    const b = S.bk;
    if (b.k === 'vf' && b.i < b.ids.length) return bkVfFoot();
    if (b.k === 'rv') return b.run ? `<span class="spacer"></span><button class="btn" type="button" data-act="bk-stop"${b.stop ? ' disabled' : ''}>${b.stop ? '지금 사람까지 하고 멈춤' : '멈추기'}</button>`
      : `<span class="spacer"></span><button class="btn btn-primary" type="button" data-act="bk-close">닫기</button>`;
    if (b.i >= b.ids.length) {
      const c = bkCount();
      return `${c.err ? `<button class="btn btn-primary" type="button" data-act="bk-retry">실패한 ${fmt(c.err)}명 다시 기록</button>` : ''}${!b.save && c.done ? '<button class="btn" type="button" data-act="bk-copy">명단 복사</button>' : ''}<span class="spacer"></span><button class="btn${c.err ? '' : ' btn-primary'}" type="button" data-act="bk-close">닫기</button>`;
    }
    const id = b.ids[b.i], r = S.data.byId[id], s = b.st[id], did = s === 'done' || s === 'saving', opened = b.open[id] || did;
    if (b.ask && b.ask.id === id && !did) return `<span class="bk-ask" role="status">LinkedIn을 아직 열지 않았습니다. <b>${esc(adPlain(r.name))}</b> 님에게 1촌 신청을 이미 보냈나요? 시트에 ‘신청 대기’로 적히고, 되돌리려면 시트에서 지워야 합니다.</span><span class="spacer"></span><button class="btn" type="button" data-act="bk-ask-no">취소</button><button class="btn btn-primary" type="button" data-act="bk-ask-yes">신청함으로 기록</button>`;
    return `<button class="btn" type="button" data-act="bk-prev"${b.i ? '' : ' disabled'}>이전</button><button class="btn" type="button" data-act="bk-skip">${did ? '다음' : '건너뛰기'}</button><span class="spacer"></span>${b.open[id] && !did ? `<span class="bk-cp" role="status">${icon('tick')}메시지 복사됨</span>` : ''}
      <a class="btn${opened ? '' : ' btn-primary'}" href="${esc(r.linkedin)}" target="_blank" rel="noopener noreferrer" data-act="bk-open">${icon('linkedin')}프로필 열고 메시지 복사<span aria-hidden="true">↗</span></a>
      ${did ? '' : `<button class="btn${opened ? ' btn-primary' : ''}" type="button" data-act="bk-done">${icon('tick')}${b.ids.length === 1 && b.save ? '신청함 · 시트에 기록' : '신청함 · 다음'}</button>`}`;
  }
  const liLen = (n) => `${fmt(n)}자${n > 200 ? ' · 무료 계정은 200자로 제한될 수 있어요' : ''}`;
  function bkKeep() { const b = S.bk, ta = $('#bk-note'), id = b && b.ids[b.i]; if (b && ta && b.i < b.ids.length) { b.note[id] = ta.value; if (ta.value !== liNote(S.data.byId[id])) S.liNote[id] = ta.value; } } // 상세의 메시지 칸과 같은 글을 씁니다
  function bkGo(i) { const b = S.bk; if (!b || b.k === 'rv') return; bkKeep(); b.ask = null; b.i = Math.max(0, Math.min(b.ids.length, i)); renderBulk(); bkFocus(); }
  function bkMove(step, mark) {
    const b = S.bk;
    if (!b) return;
    const id = b.ids[b.i];
    if (mark && id && !b.st[id]) b.st[id] = mark;
    bkGo(b.i + step);
  }
  function bkOpened() {
    const b = S.bk, ta = $('#bk-note');
    if (!b || b.i >= b.ids.length) return;
    b.open[b.ids[b.i]] = true;
    copy(ta ? ta.value : P.linkedinNote(S.data.byId[b.ids[b.i]]), '메시지를 복사했습니다 · LinkedIn 탭에서 붙여넣으세요');
    const f = $('#bk-foot'); if (f) f.innerHTML = bkFoot();
  }
  function bkSave(id) {
    const b = S.bk, r = S.data.byId[id];
    b.st[id] = 'saving'; delete b.msg[id];
    const p = apiPost({action: 'liMark', items: [{sheet: r.sheet, row: r.row, li: r.liKey}]}, '시트 1촌 열에서 확인해 주세요.')
      .then((j) => { const x = (j.results || [])[0]; if (x && x.ok) b.st[id] = 'done'; else { b.st[id] = 'err'; b.msg[id] = (x && x.message) || '기록하지 못했습니다'; } })
      .catch((e) => { b.st[id] = 'err'; b.msg[id] = e.message || String(e); })
      .finally(() => { b.dirty = true; if (S.bk !== b) return; if (b.ids.length === 1 && b.st[id] === 'done') return closeBulk(); bkRefresh(); if (b.ids.length === 1) focusTo($('#bk-foot [data-act="bk-retry"]')); }); // 한 명이면 바로 닫고 알림으로 되돌리기까지
    b.wait.push(p);
  }
  function bkPmSave(id) {
    const b = S.bk, r = S.data.byId[id], st = b.pick[id];
    b.st[id] = 'saving'; delete b.msg[id];
    const p = apiPost({action: 'personMark', items: [{sheet: r.sheet, row: r.row, name: r.name, st}]}, "시트 '담당자 상태' 칸에서 확인해 주세요.")
      .then((j) => { const x = (j.results || [])[0]; if (x && x.ok) { b.st[id] = 'done'; b.msg[id] = PM_KO[st] + ' 기록함'; pmMineSet(id, st === 'verified'); b.was = Object.assign({}, b.was, {[id]: x.already ? null : {prev: x.prev || '', was: x.value}}); } else { b.st[id] = 'err'; b.msg[id] = (x && x.message) || '기록하지 못했습니다'; } })
      .catch((e) => { b.st[id] = 'err'; b.msg[id] = e.message || String(e); })
      .finally(() => { b.dirty = true; if (S.bk !== b) return; if (b.ids.length === 1 && b.st[id] === 'done') return closeBulk(); bkRefresh(); if (b.ids.length === 1) focusTo($('#bk-foot [data-act="bk-retry"]')); }); // 한 명이면 바로 닫고 알림으로 되돌리기까지
    b.wait.push(p);
  }
  // 방금 적은 재직 상태를 되돌립니다. 시트의 값이 그사이 바뀌었으면 서버가 막습니다(목록의 되돌리기와 같은 요청)
  async function bkUndo(id) {
    const b = S.bk, r = S.data.byId[id], w = b && b.was && b.was[id];
    if (!w || b.st[id] !== 'done') return;
    b.st[id] = 'saving'; renderBulk();
    try {
      const j = await apiPost({action: 'personMark', items: [{sheet: r.sheet, row: r.row, name: r.name, st: 'undo', prev: w.prev, was: w.was}]}, "시트 '담당자 상태' 칸에서 확인해 주세요."), x = (j.results || [])[0];
      if (!x || !x.ok) throw new Error((x && x.message) || '되돌리지 못했습니다');
      pmMineSet(id, false); delete b.st[id]; delete b.pick[id]; delete b.msg[id]; b.was[id] = null; b.dirty = true;
      if (S.bk === b) { b.i = b.ids.indexOf(id); renderBulk(); bkFocus(); }
      toast(`${adPlain(r.name)}: 기록을 되돌렸습니다`);
    } catch (e) { b.st[id] = 'done'; if (S.bk === b) renderBulk(); toast(`${adPlain(r.name)}: ${e.message || String(e)}`, true); }
  }
  function bkPick(st, sure) {
    const b = S.bk;
    if (!b || b.k !== 'vf' || b.i >= b.ids.length || !PM_KO[st]) return;
    const id = b.ids[b.i];
    if ((st !== 'verified' || !b.open[id]) && !sure) { b.ask = {id, st}; const f = $('#bk-foot'); f.innerHTML = bkFoot(); f.querySelector('[data-act="bk-ask-no"]').focus(); return; } // 보류로 가는 기록과, 프로필을 열지 않은 재직 확인은 한 번 더 묻습니다
    b.ask = null;
    if (b.st[id] !== 'done' && b.st[id] !== 'saving') { b.pick[id] = st; bkPmSave(id); }
    bkGo(b.i + 1);
  }
  function bkVOpened() { const b = S.bk; if (!b || b.i >= b.ids.length) return; b.open[b.ids[b.i]] = true; const f = $('#bk-foot'); if (f) f.innerHTML = bkFoot(); }
  function bkDone(sure) {
    const b = S.bk;
    if (!b || b.i >= b.ids.length) return;
    bkKeep();
    const id = b.ids[b.i];
    if (b.save && !b.open[id] && !sure) { b.ask = {id, st: 'li'}; const f = $('#bk-foot'); f.innerHTML = bkFoot(); f.querySelector('[data-act="bk-ask-no"]').focus(); return; } // 1촌 기록은 되돌리는 기능이 없어 먼저 묻습니다
    b.ask = null;
    if (b.st[id] !== 'done' && b.st[id] !== 'saving') { if (b.save) bkSave(id); else b.st[id] = 'done'; }
    bkGo(b.i + 1);
  }
  function bkRetry() { const b = S.bk; if (!b) return; b.ids.filter((id) => b.st[id] === 'err').forEach((id) => (b.k === 'vf' ? bkPmSave(id) : bkSave(id))); bkRefresh(); }
  function bkPlainList() { const b = S.bk, d = S.data; return b ? b.ids.filter((id) => b.st[id] === 'done').map((id) => { const r = d.byId[id]; return `${r.label} No.${r.no}\t${adPlain(r.name)}\t${r.company}\t신청 대기 ${new Date(Date.now() + 9 * 3600e3).toISOString().slice(0, 10)}`; }).join('\n') : ''; }
  S.bkFail = {}; // 창을 닫을 때까지 시트에 기록하지 못한 사람 {id: 'vf'|'li'}. 줄에 배지로 남깁니다
  function closeBulk() {
    const b = S.bk, dlg = $('#bulk');
    if (!b) { if (dlg.open) dlg.close(); return; }
    if (b.run) { b.stop = true; bkRefresh(); return toast('지금 사람까지 열고 멈춥니다. 끝나면 닫아 주세요', true); }
    bkKeep();
    { const n = $('#li-note'); if (n && S.liNote[S.bid] != null && n.value !== S.liNote[S.bid]) { n.value = S.liNote[S.bid]; n.dispatchEvent(new Event('input')); } }
    S.bk = null;
    if (dlg.open) dlg.close();
    dlg.innerHTML = '';
    setTimeout(() => { if (document.activeElement === document.body) focusTo((b.from && $(`#plist .vf-b[data-id="${CSS.escape(b.from)}"]`)) || $('#ph-job:not([hidden])') || $('.nextbox .btn') || $('#bk-top') || $('#h-list') || $('#main h1')); }, 0); // 창을 연 메뉴 항목은 접혀 있어 돌아갈 수 없으니 그 메뉴로
    Promise.allSettled(b.wait || []).then(() => {
      if (b.k === 'rv') { if (b.dirty) reload(true); return; }
      const errs = b.ids.filter((id) => b.st[id] === 'err');
      b.ids.forEach((id) => { delete S.bkFail[id]; });
      errs.forEach((id) => { S.bkFail[id] = b.k; });
      refreshHome();
      // 실패한 사람만 담아 같은 창의 끝 화면(이유와 ‘다시 기록’)을 엽니다
      if (errs.length) toast(`${fmt(errs.length)}명은 시트에 기록하지 못했습니다`, true, {label: '다시 기록', fn: () => { const ids = errs.filter((id) => S.data.byId[id]); if (!ids.length || S.bk) return; S.bk = Object.assign({}, b, {ids, from: ids[0], i: ids.length, st: Object.fromEntries(ids.map((id) => [id, 'err'])), wait: [], dirty: false, ask: null}); bkShow(); }});
      if (!b.dirty) return;
      const id = b.ids[0], w = b.was && b.was[id];
      if (b.ids.length > 1 || b.st[id] !== 'done') return reload(true);
      // 한 명만 기록했을 때: 새로 읽은 뒤 다음 단계를 알려 주고 되돌릴 수 있게
      const r = S.data.byId[id];
      pmReload().then(() => { const n = S.data.byId[id]; toast(`${adPlain(r.name)}: ${b.k === 'li' ? '1촌 신청 기록 · 수락을 기다립니다' : `${PM_KO[b.pick[id]]} 기록`}${n && b.k !== 'li' ? (n.c.sales === 'bounced' ? ` · 다음은 ${bncChecked(n) ? '새 이메일 주소 찾기' : '다른 담당자 찾기'}` : ` · 다음 ${n.cur + 1} ${P.STAGES[n.cur].ko}`) : ''}`, false, w ? {label: '되돌리기', fn: () => pmUndo(r, w.prev, w.was, adPlain(r.name))} : null); });
    });
  }
  async function bkReveal(g) {
    const d = S.data, api = d.api || {}, cap = api.apolloCap || 20;
    if (api.apolloKey === false) return toast('Apollo 키가 없습니다. 바이어 발굴 › Apollo 에서 키를 먼저 넣어 주세요', true);
    const ids = g.ids.slice(0, cap), names = ids.map((id) => `${adPlain(d.byId[id].name)} · ${d.byId[id].company}`);
    if (!confirm(`Apollo 크레딧을 최대 ${ids.length}개 씁니다 (찾았을 때만 차감).\n팀 전체 하루 ${cap}번 한도에 닿으면 그 자리에서 멈춥니다.${g.n > ids.length ? `\n이번에는 앞의 ${ids.length}명만 엽니다 (전체 ${g.n}명).` : ''}\n\n${names.slice(0, 6).join('\n')}${names.length > 6 ? `\n외 ${names.length - 6}명` : ''}\n\n이메일·LinkedIn을 열고 시트에 저장할까요?`)) return;
    const b = S.bk = {k: 'rv', ids, i: 0, st: {}, msg: {}, run: true, stop: false, credits: 0, used: null, cap, wait: []};
    bkShow();
    for (const id of ids) {
      if (b.stop || S.bk !== b) break;
      const m = d.byId[id];
      b.st[id] = 'saving'; bkRefresh();
      let r = null;
      try { r = await apiPost({action: 'apolloReveal', id: m.apolloId}, '크레딧 사용 여부는 Apollo에서 확인해 주세요.'); }
      catch (e) { b.st[id] = 'err'; b.msg[id] = e.message || String(e); b.stop = true; b.capHit = e.code === 'cap'; if (b.capHit) b.st[id] = 'left'; bkRefresh(); break; }
      b.credits += r.credits || 0;
      if (r.used != null) b.used = r.used;
      if (!r.found) { b.st[id] = 'none'; b.msg[id] = 'Apollo에서 못 찾음 · 크레딧 0'; bkRefresh(); continue; }
      try {
        const p = {id: m.apolloId, name: m.name, org: m.company, title: m.title, country: m.countryRaw, sheet: m.sheet};
        await apiPost(adPersonBody(p, r.person, m.sheet), '시트에 들어갔는지 시트에서 확인해 주세요.');
        b.st[id] = 'done'; b.msg[id] = r.person && r.person.email ? r.person.email : '저장함'; b.dirty = true;
      } catch (e) { b.st[id] = 'err'; b.msg[id] = '시트 저장 실패 — 6시간 안에 다시 열면 크레딧 0 · ' + (e.message || String(e)); }
      bkRefresh();
    }
    ids.forEach((id) => { if (!b.st[id]) { b.st[id] = 'left'; b.msg[id] = '열지 않음'; } });
    b.run = false;
    if (S.bk === b) bkRefresh();
    if (b.dirty) { b.dirty = false; reload(true); }
  }
  const bulkEl = $('#bulk');
  if (bulkEl) bulkEl.addEventListener('cancel', (e) => { e.preventDefault(); closeBulk(); });

  async function copy(text, msg) {
    try { await navigator.clipboard.writeText(text); }
    catch (e) { const t = document.createElement('textarea'); t.value = text; t.style.position = 'fixed'; t.style.opacity = '0'; document.body.appendChild(t); t.select(); try { document.execCommand('copy'); } catch (x) { /* 무시 */ } t.remove(); }
    toast(msg || '복사했습니다');
  }
  /* ---------- 적합성 평가 (v38) ----------
     목록의 회사 소개·취급 품목·직책으로 항목별 점수를 제안하고(pipeline.js fitEval), 사람이 확인·수정한 뒤 시트에 적습니다.
     · 일괄: 지금 목록에서 등급이 빈 사람 모두(근거가 있는 사람은 미리 체크)
     · 선택: 목록에서 고른 사람만. 고른 사람이 없으면 같은 명단을 체크 없이 보여 줌. 이미 등급이 있는 사람은 직접 체크해야 덮어씀
     기록은 gradeMark(시트 등급·점수·빈 추천 제품 + 메모 탭 항목별 점수). 재직 확인을 기다리지 않습니다. */
  const canGe = () => !!(S.data && S.data.api && S.data.api.gradeMark);
  const GE_CHUNK = 40, GE_FLT = [['', '전체'], ['A', 'A'], ['B', 'B'], ['C', 'C'], ['edge', '경계'], ['need', '정보 부족']];
  const gePeers = (r) => r.mates.map((id) => S.data.byId[id]).filter(Boolean);
  // 제안 + 창에서 고친 값
  function geEv(id) {
    const g = S.ge, r = S.data.byId[id], b = g.base[id] || (g.base[id] = P.fitEval(r, gePeers(r))), ed = g.ed[id];
    if (!ed) return b;
    const parts = Object.assign({}, b.parts, ed.parts), why = Object.assign({}, b.why, ed.why), gate = ed.gate != null ? ed.gate : b.gate;
    return Object.assign({parts, why, gate, rec: ed.rec != null ? ed.rec : gate && !b.gate ? `보류(${gate})` : b.rec, edited: true}, P.fitTotal(parts, gate));
  }
  const geCut = (t, n) => (t.length > n ? t.slice(0, n) + '…' : t);
  const geIds = () => (S.ge.m === 'all' || !S.ge.pick.length ? S.ge.all : S.ge.pick).filter((id) => S.data.byId[id]); // 창을 연 사이 10분 자동 새로고침으로 없어진 줄은 뺌
  const geHit = (e, k) => !k || (k === 'need' ? !e.ready : k === 'edge' ? e.edge : e.ready && e.grade === k);
  function geReset() { const g = S.ge, d = S.data; g.flt = ''; g.sel = new Set(g.m === 'pick' && !g.pick.length ? [] : geIds().filter((id) => geEv(id).ready && (g.solo || !d.byId[id].grade) && (geIds().length === 1 || !geEv(id).edge))); }
  function openGe(m, ids) {
    const d = S.data, dlg = $('#grade');
    if (!d) return;
    const sel = (ids || [...S.pick]).map((id) => d.byId[id]).filter(Boolean), out = {};
    sel.forEach((r) => { const w = P.fitWhyNot(r); if (w) out[w] = (out[w] || 0) + 1; });
    const src = S.page === 'home' || S.page === 'plist' ? filtered() : d.rows;
    S.ge = {m, all: src.filter(P.needFit).sort(rank).map((r) => r.id), pick: sel.filter((r) => !P.fitWhyNot(r)).map((r) => r.id), out, narrow: src.length < d.rows.length, solo: !!ids && ids.length === 1, base: {}, ed: {}, sel: new Set(), open: '', flt: '', run: false, res: null};
    const g = S.ge;
    if (m === 'pick' && sel.length && !g.pick.length) { S.ge = null; return toast(`고른 ${fmt(sel.length)}명은 평가할 수 없습니다 · ${Object.keys(out).join(', ')}`, true); }
    if (m === 'all' && !g.all.length) { if (!g.pick.length) { S.ge = null; return toast('지금 목록에 등급이 빈 바이어가 없습니다'); } g.m = 'pick'; }
    geReset();
    if (g.m === 'pick' && g.pick.length === 1) g.open = g.pick[0];
    geDraw();
    dlgOpen(dlg);
  }
  function geDraw() {
    const g = S.ge, dlg = $('#grade');
    if (!g) return;
    if (g.res) { geDone(); return; }
    dlg.innerHTML = `<div class="dlg-in${g.solo ? ' ge-solo' : ''}"><header class="dlg-h"><div><h2 id="ge-title" tabindex="-1"><span class="bk-ic">${icon('star')}</span>적합성 평가</h2><p class="sub">시트의 회사 소개·취급 품목·직책으로 계산한 제안입니다. ${g.solo ? '점수를 확인하고 고칠 수 있습니다.' : '확인한 사람만 기록됩니다.'}</p></div>
        <div class="ge-hb"><button class="btn btn-sm" type="button" data-act="help" data-k="fit">평가 기준</button><button class="btn btn-sm" type="button" data-act="ge-close">닫기</button></div></header>
      <div class="ge-top"${g.solo ? ' hidden' : ''}><div class="seg2 ge-m" role="group" aria-label="평가할 사람">${[['all', '일괄', g.all.length], ['pick', '선택', g.pick.length]].map(([k, l, n]) => `<button type="button" data-act="ge-m" data-k="${k}" aria-pressed="${g.m === k}"${k === 'all' && !n ? ' disabled' : ''}>${l}<b>${fmt(n)}</b></button>`).join('')}</div><p class="sub" id="ge-note"></p><span class="spacer"></span><div class="chips" id="ge-flt" role="group" aria-label="결과로 거르기"></div></div>
      <div class="dlg-b ge-b"><div class="ge-th" aria-hidden="true"><label class="ge-ck"><input type="checkbox" id="ge-all" tabindex="-1"></label><span>바이어</span>${P.FIT.map((f) => `<span class="ge-n">${f.s}<small>/${f.max}</small></span>`).join('')}<span class="ge-n">제안</span><span></span></div><ul class="ge-l" id="ge-l"></ul></div>
      <footer class="dlg-f" id="ge-foot"></footer></div>`;
    geList();
  }
  function geList() {
    const g = S.ge, ids = geIds(), n = Object.fromEntries(GE_FLT.map(([k]) => [k, ids.filter((id) => geHit(geEv(id), k)).length]));
    if (g.flt && !n[g.flt]) g.flt = '';
    $('#ge-note').textContent = (g.m === 'all' ? (g.narrow ? '지금 목록에서 등급이 빈 바이어' : '등급이 빈 바이어 모두') : g.pick.length ? '목록에서 고른 바이어' + (Object.keys(g.out).length ? ` · 뺀 사람: ${Object.entries(g.out).map(([w, c]) => `${w} ${c}`).join(', ')}` : '') : '기록할 사람만 체크하세요') + (g.m === 'all' && n.edge ? ` · 등급이 갈리는 ${fmt(n.edge)}명은 체크하지 않았습니다. 확인하고 고르세요` : '');
    $('#ge-flt').innerHTML = GE_FLT.filter(([k]) => !k || n[k]).map(([k, l]) => `<button type="button" class="ge-c" data-act="ge-flt" data-k="${k}" aria-pressed="${g.flt === k}">${l} <b>${fmt(n[k])}</b></button>`).join('');
    $('#ge-l').innerHTML = ids.filter((id) => geHit(geEv(id), g.flt) || id === g.open).map(geRow).join('');
    geFoot();
  }
  function geRow(id) {
    const g = S.ge, r = S.data.byId[id], e = geEv(id), open = g.open === id, on = g.sel.has(id);
    const cells = P.FIT.map((f) => { const v = e.parts[f.k]; return `<span class="ge-n${v == null ? ' none' : ''}" title="${esc(f.ko + (e.why[f.k] ? ' — ' + e.why[f.k] : ' — 근거 없음'))}"><small class="ge-lb">${f.s}</small><b>${v == null ? '?' : v}</b><i aria-hidden="true"><u style="width:${v == null ? 0 : pct(v, f.max)}%"></u></i></span>`; }).join('');
    const was = r.grade ? `<span class="ge-was">지금 ${esc(r.grade)}${r.score != null ? ' ' + r.score : ''}</span>` : '';
    const flag = !e.ready ? '<span class="pill warn">정보 부족</span>' : e.gate ? `<span class="pill bad" title="${esc(e.gate)}">탈락 사유</span>` : e.edge ? '<span class="pill warn" title="등급이 갈리는 점수(80·60점) 바로 앞뒤입니다">경계</span>' : '';
    return `<li class="ge-r${on ? ' on' : ''}${open ? ' open' : ''}" data-id="${esc(id)}"><div class="ge-g"><label class="ge-ck"><input type="checkbox" data-ge="pick" value="${esc(id)}"${on ? ' checked' : ''}${e.ready ? '' : ' disabled'} aria-label="${esc(adPlain(r.name))} 기록"></label>
      <div class="ge-who"><b translate="no">${esc(adPlain(r.name))}</b><span class="sub">${esc(r.title || '직책 미기재')}</span><span class="ge-co">${esc(r.company)} · ${esc(coKo(isoOf(r)) || r.country)} <span class="muted">No.${esc(r.no)}</span></span></div>
      ${cells}<div class="ge-s">${was}${flag}${e.ready ? `${gradeBadge(e.grade)}<b class="mono">${e.score}</b>` : ''}</div>
      <button class="ge-x" type="button" data-act="ge-open" data-id="${esc(id)}" aria-expanded="${open}" aria-label="${esc(adPlain(r.name))} 근거 보기·고치기">${icon('chev')}</button></div>${open ? geEdit(r, e) : ''}</li>`;
  }
  function geEdit(r, e) {
    const peers = gePeers(r).filter((x) => x.grade), id = esc(r.id), blankRec = !r.recommend, rk = e.gate ? [] : P.productKeys(e.rec);
    const rows = P.FIT.map((f) => {
      const v = e.parts[f.k], has = f.lv.some(([p]) => p === v);
      return `<div class="ge-e"><div><label for="ge-${f.k}">${esc(f.ko)} <small>${f.max}점</small></label><span class="sub">${esc(f.ask)}</span></div>
        <select id="ge-${f.k}" data-ge="part" data-id="${id}" data-k="${f.k}">${v == null ? '<option value="" selected>고르세요</option>' : has ? '' : `<option value="${v}" selected>${v}점 · ${esc(e.why[f.k] || '')}</option>`}${f.lv.map(([p, l]) => `<option value="${p}"${p === v ? ' selected' : ''}>${p}점 · ${esc(l)}</option>`).join('')}</select>
        <span class="ge-w">${esc(e.why[f.k] || '시트에서 근거를 찾지 못했습니다')}</span></div>`;
    }).join('');
    return `<div class="ge-ed">${rows}
      <div class="ge-e"><div><b class="ge-lab">추천 제품</b><span class="sub">${blankRec ? '시트 빈 칸에 적습니다' : '시트에 적힌 값을 그대로 둡니다'}</span></div><div class="ge-p">${blankRec ? (e.gate ? `<span class="reqc">${esc(e.rec)}</span>` : P.PRODUCTS.map((p) => `<button type="button" class="ge-c" data-act="ge-rec" data-id="${id}" data-k="${p.k}" aria-pressed="${rk.includes(p.k)}">${esc(p.ko)}</button>`).join('')) : prodTags(r)}</div></div>
      <dl class="kv ge-kv"><dt>회사 소개</dt><dd>${esc(geCut(discIntro(r) || r.intro || '—', 420))}</dd><dt>취급 품목</dt><dd>${esc(geCut(r.handles || '—', 160))}</dd>${peers.length ? `<dt>같은 회사 등급</dt><dd>${peers.slice(0, 6).map((x) => `${esc(adPlain(x.name))} <b>${esc(x.grade)}${x.score != null ? ' ' + x.score : ''}</b>`).join(' · ')}${peers.length > 6 ? ` 외 ${peers.length - 6}명` : ''}</dd>` : ''}${e.gate ? `<dt>탈락 사유</dt><dd>${esc(e.gate)} — 합계와 상관없이 C등급, 59점까지</dd>` : ''}</dl></div>`;
  }
  function geFoot() {
    const g = S.ge, d = S.data, sel = geIds().filter((id) => g.sel.has(id)), c = {A: 0, B: 0, C: 0}, shown = geIds().filter((id) => geHit(geEv(id), g.flt) && geEv(id).ready), onN = shown.filter((id) => g.sel.has(id)).length;
    sel.forEach((id) => { c[geEv(id).grade]++; });
    const all = $('#ge-all'); if (all) { all.checked = !!shown.length && onN === shown.length; all.indeterminate = onN > 0 && onN < shown.length; all.disabled = !shown.length; }
    const over = sel.filter((id) => d.byId[id].grade).length, note = [c.C ? (g.solo ? 'C등급이면 보류로 옮겨집니다' : `C등급 ${fmt(c.C)}명은 보류로 옮겨집니다`) : '', over ? (g.solo ? `지금 ${d.byId[sel[0]].grade}등급${d.byId[sel[0]].score != null ? ` ${d.byId[sel[0]].score}점` : ''}을 덮어씁니다` : `${fmt(over)}명은 지금 등급을 덮어씁니다`) : ''].filter(Boolean).join(' · ');
    const f = $('#ge-foot');
    if (!f) return;
    if (g.run) { f.innerHTML = `<span class="bk-live"><span class="spin"></span>시트에 기록 중 ${fmt(g.doneN)} / ${fmt(g.total)}명 — 창을 닫지 마세요</span>`; return; }
    if (g.ask && sel.length) { const r = d.byId[sel[0]], e = geEv(sel[0]); f.innerHTML = `<span class="bk-ask" role="status">지금 <b>${esc(r.grade)}등급${r.score != null ? ` ${r.score}점` : ''}</b>을 <b>${e.grade}등급 ${e.score}점</b>으로 바꿀까요? 시트에 바로 적힙니다.</span><span class="spacer"></span><button class="btn" type="button" data-act="ge-no">취소</button><button class="btn btn-primary" type="button" data-act="ge-yes">바꾸기</button>`; return; }
    f.innerHTML = `<span class="ge-sum"><b>${fmt(sel.length)}명</b>${sel.length ? `<span class="sub">A ${fmt(c.A)} · B ${fmt(c.B)} · C ${fmt(c.C)}</span>` : ''}</span><span class="sub ge-fn${note || !canGe() ? ' must' : ''}">${canGe() ? esc(note || '시트 등급·점수와 빈 추천 제품 칸에 적고, 항목별 점수는 메모 탭에 남깁니다') : '데이터 서버가 v38 이전이라 시트에 적지 못합니다. 서버를 올리기 전에는 표로 복사해 붙여 넣으세요'}</span><span class="spacer"></span>
      ${canGe() ? '' : `<button class="btn" type="button" data-act="ge-copy"${sel.length ? '' : ' disabled'}>표로 복사</button>`}<button class="btn btn-primary" type="button" data-act="ge-save"${sel.length && canGe() ? '' : ' disabled'}>${g.solo ? (sel.length ? `${geEv(sel[0]).grade}등급 ${geEv(sel[0]).score}점으로 ${d.byId[sel[0]].grade ? '바꿔 ' : ''}시트에 기록` : '빈 점수를 골라 주세요') : sel.length ? `${fmt(sel.length)}명 시트에 기록` : '기록할 사람을 고르세요'}</button>`;
  }
  // 한 줄만 다시 그려 스크롤·포커스를 지킵니다
  function geRedraw(id, focus) {
    const li = document.querySelector(`#ge-l > li[data-id="${CSS.escape(id)}"]`);
    if (li) li.outerHTML = geRow(id);
    geFoot();
    const el = focus && $(focus); if (el) el.focus();
  }
  function geSetPart(id, k, v) {
    const g = S.ge, f = P.FIT.find((x) => x.k === k), lv = f.lv.find(([p]) => p === v), was = geEv(id).ready, ed = g.ed[id] || (g.ed[id] = {parts: {}, why: {}});
    ed.parts[k] = v; ed.why[k] = (lv ? lv[1] : g.base[id].why[k] || '') + (g.base[id].parts[k] === v ? '' : '(직접 고침)');
    if (k === 'prod') { ed.gate = v <= 8 && lv ? lv[1] : /^추천 제품 칸/.test(g.base[id].gate) ? g.base[id].gate : ''; delete ed.rec; }
    if ((g.solo || !was) && geEv(id).ready) g.sel.add(id); // 빈 항목을 다 채우면 기록할 사람으로
    g.ask = false;
    geRedraw(id, '#ge-' + k);
  }
  function geRec(id, k) {
    const g = S.ge, keys = P.productKeys(geEv(id).rec), next = keys.includes(k) ? keys.filter((x) => x !== k) : keys.concat(k);
    (g.ed[id] || (g.ed[id] = {parts: {}, why: {}})).rec = next.map((x) => P.PRODUCT_BY[x] && P.PRODUCT_BY[x].ko).filter(Boolean).join('·');
    geRedraw(id, `[data-act="ge-rec"][data-k="${k}"]`);
  }
  const geItem = (id) => { const r = S.data.byId[id], e = geEv(id); return {sheet: r.sheet, row: r.row, name: r.name, company: r.company, grade: e.grade, score: e.score, parts: P.FIT.map((f) => e.parts[f.k]), gate: e.gate, rec: r.recommend ? '' : e.rec, why: P.FIT.slice(0, 4).map((f) => (f.k === 'b2b' && String(e.why.chan).startsWith(e.why.b2b) ? '' : e.why[f.k])).filter(Boolean).join(', '), was: {grade: r.gradeRaw, score: r.scoreRaw}}; };
  const GE_CHECK = "시트 '등급'·'점수' 칸에서 확인해 주세요.";
  async function gePost(items, onEach) {
    const out = [];
    for (let i = 0; i < items.length; i += GE_CHUNK) {
      const part = items.slice(i, i + GE_CHUNK);
      try { const j = await apiPost({action: 'gradeMark', items: part}, GE_CHECK); part.forEach((x, k) => out.push((j.results || [])[k] || {ok: false, message: '응답이 없습니다. ' + GE_CHECK})); }
      catch (e) { items.slice(i).forEach(() => out.push({ok: false, message: e.message || String(e)})); break; }
      if (onEach) onEach(out.length);
    }
    return out;
  }
  async function geSave() {
    const g = S.ge;
    if (!g || g.run || !canGe()) return;
    const ids = geIds().filter((id) => g.sel.has(id) && geEv(id).ready), items = ids.map(geItem);
    if (!ids.length) return;
    if (g.solo && S.data.byId[ids[0]].grade && !g.ask) { g.ask = true; geFoot(); $('#ge-foot [data-act="ge-no"]').focus(); return; } // 이미 매긴 등급을 덮어쓸 때는 한 번 더 묻습니다
    g.ask = false; g.run = true; g.doneN = 0; g.total = ids.length;
    $$('#grade .ge-top button, #grade .ge-b input, #grade .ge-b select, #grade .ge-b button, #grade .dlg-h button').forEach((x) => { x.disabled = true; });
    geFoot();
    const res = await gePost(items, (n) => { g.doneN = n; geFoot(); });
    g.run = false; g.res = res.map((x, i) => Object.assign({id: ids[i], item: items[i]}, x));
    geDone();
  }
  function geDone() {
    const g = S.ge, d = S.data, ok = g.res.filter((x) => x.ok), bad = g.res.filter((x) => !x.ok), c = {A: 0, B: 0, C: 0};
    ok.forEach((x) => { c[x.item.grade]++; });
    $('#grade').innerHTML = `<div class="dlg-in"><header class="dlg-h"><div><h2 id="ge-title"><span class="bk-ic">${icon('star')}</span>적합성 평가</h2><p class="sub">${g.undone ? '되돌렸습니다' : `시트에 ${fmt(ok.length)}명을 기록했습니다`}</p></div></header>
      <div class="dlg-b">${g.solo && ok.length ? `<p class="bk-live"><b>${esc(adPlain(d.byId[ok[0].id].name))}</b>: ${g.undone ? '이전 등급으로 되돌렸습니다' : `${ok[0].item.grade}등급 ${ok[0].item.score}점으로 기록했습니다${ok[0].item.grade === 'C' ? '. 보류로 옮겨집니다' : ''}`}</p>` : ''}<div class="bk-sum"${g.solo ? ' hidden' : ''}><div class="ok"><b>${fmt(ok.length)}</b><span>${g.undone ? '되돌림' : '시트에 기록'}</span></div>${g.undone ? '' : `<div><b>${fmt(c.A)}</b><span>A등급</span></div><div><b>${fmt(c.B)}</b><span>B등급</span></div><div><b>${fmt(c.C)}</b><span>C등급 · 보류</span></div>`}${bad.length ? `<div class="bad"><b>${fmt(bad.length)}</b><span>${g.undone ? '되돌리지 못함' : '기록 실패'}</span></div>` : ''}</div>
        ${bad.length ? `<ul class="bk-errs">${bad.slice(0, 20).map((x) => `<li><b>${esc(adPlain(d.byId[x.id].name))}</b> ${esc(x.message || '')}</li>`).join('')}${bad.length > 20 ? `<li>외 ${fmt(bad.length - 20)}명</li>` : ''}</ul>` : ''}</div>
      <footer class="dlg-f">${ok.length && !g.undone ? `<button class="btn" type="button" data-act="ge-undo">${g.solo ? '' : `${fmt(ok.length)}명 `}기록 되돌리기</button>` : ''}<span class="spacer"></span><button class="btn btn-primary" type="button" data-act="ge-close">닫고 새로 불러오기</button></footer></div>`;
    const b = $('#grade .btn-primary'); if (b) b.focus();
  }
  async function geUndo(btn) {
    const g = S.ge, ok = g.res.filter((x) => x.ok);
    btn.disabled = true; btn.innerHTML = '<span class="spin"></span>되돌리는 중'; g.run = true;
    const res = await gePost(ok.map((x) => ({st: 'undo', sheet: x.item.sheet, row: x.item.row, name: x.item.name, company: x.item.company, prev: x.prev, was: x.value})));
    g.run = false; g.undone = true; g.res = res.map((x, i) => Object.assign({id: ok[i].id, item: ok[i].item}, x));
    geDone();
  }
  function geCopy() {
    const g = S.ge, rows = geIds().filter((id) => g.sel.has(id)).map((id) => { const r = S.data.byId[id], x = geItem(id); return [r.label, 'No.' + r.no, r.name, r.company, x.grade, x.score, r.recommend || x.rec, x.parts.join('/')].join('\t'); });
    copy(['시트\tNo\t바이어 명\t회사명\t등급\t점수\t추천 제품\t항목별 점수'].concat(rows).join('\n'), `${fmt(rows.length)}명을 복사했습니다`);
  }
  function closeGe() {
    const g = S.ge, dlg = $('#grade');
    if (g && g.run) return toast('시트에 적는 중입니다. 끝나면 닫아 주세요', true);
    S.ge = null;
    if (dlg.open) dlg.close();
    dlg.innerHTML = '';
    setTimeout(() => { if (document.activeElement === document.body) focusTo($('#bk-top') || $('#ph-ge') || $('#main h1')); }, 0);
    if (g && g.res) { g.res.forEach((x) => { if (x.ok) S.pick.delete(x.id); }); pmReload(); }
  }
  const geEl = $('#grade');
  if (geEl) {
    geEl.addEventListener('cancel', (e) => { e.preventDefault(); closeGe(); });
    geEl.addEventListener('change', (e) => {
      const g = S.ge, t = e.target;
      if (!g || g.run) return;
      if (t.id === 'ge-all') { geIds().filter((id) => geHit(geEv(id), g.flt) && geEv(id).ready).forEach((id) => { if (t.checked) g.sel.add(id); else g.sel.delete(id); }); $$('#ge-l input[data-ge="pick"]').forEach((x) => { const on = g.sel.has(x.value); x.checked = on; x.closest('.ge-r').classList.toggle('on', on); }); geFoot(); }
      else if (t.dataset.ge === 'pick') { if (t.checked) g.sel.add(t.value); else g.sel.delete(t.value); t.closest('.ge-r').classList.toggle('on', t.checked); geFoot(); }
      else if (t.dataset.ge === 'part' && t.value !== '') geSetPart(t.dataset.id, t.dataset.k, Number(t.value));
    });
  }
  function geAct(act, o, el) {
    const g = S.ge;
    if (act === 'ge') return openGe(o.m || 'all', o.id ? [o.id] : null);
    if (!g) return;
    if (act === 'ge-close') closeGe();
    else if (g.run) return;
    else if (act === 'ge-m') { if (g.m !== o.k) { g.m = o.k; g.open = ''; geReset(); geDraw(); const b = $(`[data-act="ge-m"][data-k="${o.k}"]`); if (b) b.focus(); } }
    else if (act === 'ge-flt') { g.flt = o.k; geList(); const b = $(`[data-act="ge-flt"][data-k="${g.flt}"]`); if (b) b.focus(); }
    else if (act === 'ge-open') { const was = g.open; g.open = was === o.id ? '' : o.id; if (was && was !== o.id) geRedraw(was); geRedraw(o.id, `[data-act="ge-open"][data-id="${CSS.escape(o.id)}"]`); }
    else if (act === 'ge-rec') geRec(o.id, o.k);
    else if (act === 'ge-save' || act === 'ge-yes') geSave();
    else if (act === 'ge-no') { g.ask = false; geFoot(); $('#ge-foot [data-act="ge-save"]').focus(); }
    else if (act === 'ge-copy') geCopy();
    else if (act === 'ge-undo') geUndo(el);
  }

  /* ---------- 재직 확인 기록 (v32) ---------- */
  // 목록·상세의 버튼 한 번: 시트 '담당자 상태'를 바꾸고 새로 불러와 다음 단계를 알려 줍니다. 8초 동안 되돌리기
  const waitIdle = async () => { for (let i = 0; i < 60 && S.loading; i++) await new Promise((ok) => setTimeout(ok, 250)); };
  async function pmReload() { const y = window.scrollY; await waitIdle(); await reload(true); window.scrollTo(0, y); }
  async function pmUndo(r, prev, was, name) {
    pmMineSet(r.id, false);
    try {
      const j = await apiPost({action: 'personMark', items: [{sheet: r.sheet, row: r.row, name: r.name, st: 'undo', prev: prev || '', was}]}, "시트 '담당자 상태' 칸에서 확인해 주세요.");
      const x = (j.results || [])[0];
      if (!x || !x.ok) throw new Error((x && x.message) || '되돌리지 못했습니다');
      await pmReload();
      toast(`${name} — 담당자 상태를 ‘${prev || '빈 칸'}’(으)로 되돌렸습니다`);
    } catch (e) { toast(e.message || String(e), true); }
  }
  // undo: {label, fn} 을 주면 누를 수 있는 단추를 붙이고 8초 동안 보여 줍니다
  // 띄운 알림을 돌려줍니다(기다리는 저장처럼 먼저 치워야 할 때)
  function toast(msg, bad, undo) {
    if ($$('.toast').some((x) => x.dataset.m === msg)) return; // 같은 알림이 이미 떠 있으면 하나만 둡니다
    const el = document.createElement('div'); el.className = 'toast' + (bad ? ' bad' : ''); el.textContent = msg; el.dataset.m = msg;
    if (bad) { el.setAttribute('role', 'alert'); const x = document.createElement('button'); x.type = 'button'; x.className = 't-x'; x.textContent = '×'; x.setAttribute('aria-label', '오류 닫기'); x.onclick = () => el.remove(); el.appendChild(x); }
    if (undo) { const u = document.createElement('button'); u.type = 'button'; u.className = 't-u'; u.textContent = undo.label; u.onclick = () => { el.remove(); undo.fn(); }; el.appendChild(u); }
    // 창(dialog)이 열려 있으면 그 창 안에 띄웁니다. 밖에 두면 창의 어두운 배경 뒤로 가려집니다
    const dlg = [...document.querySelectorAll('dialog[open]')].pop();
    let box = $('#toast');
    if (dlg) { box = dlg.querySelector(':scope > .toast-box'); if (!box) { box = document.createElement('div'); box.className = 'toast-box'; box.setAttribute('aria-live', 'polite'); dlg.appendChild(box); } }
    box.appendChild(el); if (!bad) setTimeout(() => el.remove(), undo ? 8000 : 4000);
    return el;
  }
  function csvCell(v) {
    let s = String(v == null ? '' : v);
    if (/^[=+\-@\t\r]/.test(s)) s = "'" + s; // 수식 주입 방지
    return /[",\n\r]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
  }
  function exportCsv() {
    const list = filtered();
    const head = ['우선순위', '유효 바이어', '현재 단계', '단계 상태', '시트', 'No', '회사명', '바이어 명', '직책', '국가/지역', '등급', '점수', '추천 제품', '담당자 상태', '이메일 상태', '이메일', 'LinkedIn', '영업 진행 상태', '다음 행동', '메모', '발송 일시', '발송 확인', '팔로우업 기간', '시트에 넣은 날', '이메일 확보한 날'];
    const lines = [head].concat(list.map((r) => {
      const s = curStage(r);
      return [P.PRIORITY_BY[r.prio].ko, r.valid ? 'Y' : '', CIRC[r.cur] + ' ' + P.STAGES[r.cur].ko, STATE[s.state].ko + (s.text ? ' — ' + s.text : ''), r.label, r.no, r.company, r.name, r.title, r.countryRaw,
        r.grade, r.score == null ? '' : r.score, r.recommend, r.person, r.mail, r.emailOk ? r.email : '', r.linkedin,
        P.SALES_BY[r.c.sales].en, P.ACTION_BY[r.c.action].ko, r.c.note, r.c.sent ? r.c.sent.date + ' ' + r.c.sent.time : '',
        r.c.sent ? (r.c.sent.src === 'gmail' ? 'Gmail 보낸편지함' : '시트 기록(Gmail 미확인)') : r.sheetOnly ? '시트에만 기록(Gmail 없음)' : r.draft ? '임시보관함 초안만(미발송)' : '',
        r.c.fu && r.c.fu.win ? r.c.fu.win.from + '~' + r.c.fu.win.to : '', r.addAt, r.emailOk ? r.gotAt : ''];
    }));
    const blob = new Blob(['﻿' + lines.map((l) => l.map(csvCell).join(',')).join('\r\n')], {type: 'text/csv;charset=utf-8'});
    const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = `lactokorea-buyers-${S.data.today}.csv`;
    document.body.appendChild(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 500);
    toast(`${list.length}명을 CSV로 내보냈습니다`);
  }

  /* ---------- 바닥글·테마 ---------- */
  const THEMES = [['', '자동'], ['light', '밝게'], ['dark', '어둡게']];
  function applyTheme() {
    const t = store.get('lkp-theme');
    if (t) document.documentElement.setAttribute('data-theme', t); else document.documentElement.removeAttribute('data-theme');
    // 브라우저 주소창 색도 직접 고른 테마를 따름
    document.querySelectorAll('meta[name="theme-color"]').forEach((mt) => {
      if (!mt.dataset.media) mt.dataset.media = mt.getAttribute('media') || '';
      if (t) { mt.removeAttribute('media'); mt.setAttribute('content', t === 'dark' ? '#0C0E13' : '#F5F6F8'); }
      else { mt.setAttribute('media', mt.dataset.media); mt.setAttribute('content', /dark/.test(mt.dataset.media) ? '#0C0E13' : '#F5F6F8'); }
    });
  }
  function renderFoot() {
    const d = S.data, t = store.get('lkp-theme');
    $('#foot').innerHTML = `<span>데이터: ${esc(d.spreadsheet.name)} · 바이어 시트 ${d.sheets.length}개 · ${d.gmailOk ? 'Gmail ' + esc(d.gmail.account || '') + ' 대조' : 'Gmail 미연동'}${(window.LK_CONFIG || {}).build ? ` · 화면 빌드 <span class="mono">${esc(window.LK_CONFIG.build)}</span>` : ''}</span>
      <span class="foot-act"><span class="seg2" role="group" aria-label="화면 색">${THEMES.map(([k, l]) => `<button type="button" data-act="theme" data-k="${k || 'auto'}" aria-pressed="${k === t}">${l}</button>`).join('')}</span><button data-act="logout">접속 코드 지우고 나가기</button></span>`;
  }

  /* ---------- 이벤트 ---------- */
  function setFilter(o) {
    S.push = true; S.fromHome = false;
    Object.assign(S.f, o);
    if (S.ftOpen) { ftOpen(false); $('#ft-tg').focus({preventScroll: true}); } // 표에서 고르면 접어서 걸러진 목록이 바로 보이게
    refreshHome();
    const t = listTop();
    if (t.el) t.el.scrollIntoView({behavior: 'smooth', block: t.block});
  }
  const goHash = (h) => { if (history.state && history.state.dlg) { if (h === location.hash) $('#find').close(); else { location.replace(h); $('#find').close(); } } else { $('#find').close(); location.hash = h; } };
  // 찾기 창에서 고르면 닫고 이동. 바깥을 눌러도 닫힘
  $('#find').addEventListener('click', (e) => { const a = e.target.closest('a.fd-r'); if (a) { if (S.page === 'home' || S.page === 'plist' || S.page === 'today') S.back = {hash: curHash(), y: window.scrollY}; else if (S.page !== 'buyer') S.back = null; if (!(e.ctrlKey || e.metaKey || e.shiftKey)) { e.preventDefault(); goHash(a.getAttribute('href')); } } else if (e.target === e.currentTarget) $('#find').close(); });
  // 키보드 이동: G 를 누른 뒤 H 홈 · R 리포트 · P 파이프라인 · F 팔로우업 · D 발굴 · E 수출 · S SIAL · C 점검. G 없이 M 콜드메일 · R 새로고침
  let gAt = 0;
  // 팝오버(<details>: 더보기 · 표시 설명) — Esc, 바깥 클릭, 포커스가 떠나면 닫기
  const POP = 'details.pn-more[open], details.lgd-d[open], details.bk-d[open]';
  document.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape') return;
    $('#tip').hidden = true;
    if (document.querySelector('dialog[open]')) return;
    const d = document.activeElement && document.activeElement.closest(POP);
    if (d) { d.open = false; d.querySelector('summary').focus(); return; }
    if (e.target.closest && e.target.closest('input[type=search],select')) return;
    if (S.ftOpen && $('#ft-tg')) { ftOpen(false); $('#ft-tg').focus(); return; }
    const c = S.pick.size && $('[data-act="pk-clear"]'); if (c) c.click(); // 고른 줄 풀기(되돌리기 알림이 뜸)
  });
  document.addEventListener('click', (e) => { document.querySelectorAll(POP).forEach((d) => { if (!d.contains(e.target)) d.open = false; }); });
  document.addEventListener('toggle', (e) => { const d = e.target; if (d.classList && d.classList.contains('fu-d') && d.isConnected) S.fuOpen = (S.fuOpen || []).filter((x) => x !== d.id).concat(d.open ? d.id : []); }, true); // 팔로우업의 펼친 칸은 다른 화면에 다녀와도 그대로
  document.addEventListener('focusout', (e) => { const d = e.target.closest && e.target.closest(POP); if (d && e.relatedTarget && !d.contains(e.relatedTarget)) d.open = false; });
  document.addEventListener('keydown', (e) => {
    if (S.data && (e.ctrlKey || e.metaKey) && !e.altKey && !e.shiftKey && String(e.key).toLowerCase() === 'k' && !document.querySelector('dialog[open]')) { e.preventDefault(); openFind(); return; }
    if (!S.data || e.metaKey || e.ctrlKey || e.altKey || e.isComposing) return;
    if (e.target.closest && e.target.closest('input:not([type=checkbox]),textarea,select,[contenteditable],dialog[open]')) return; // 줄을 고른 직후(체크박스)에도 단축키가 되게
    const k = /^Key[A-Z]$/.test(e.code || '') && !/^[a-z]$/i.test(e.key) ? e.code.slice(3).toLowerCase() : String(e.key).toLowerCase();
    if (store.get('lkp-nokeys')) return; // 도움말에서 한 글자 단축키를 끈 경우. Ctrl 단축키는 그대로
    if (e.key === '?') { e.preventDefault(); openHelp(); return; }
    if (e.key === '/') { const q = $('#f-q') || $('#ad-q:not(:disabled)') || $('#hm-kw') || $('#dsv-q') || $('#ex-hq') || $('#ex-no') || $('#ex-bl') || $('#ex-mt'); e.preventDefault(); if (q) q.focus(); else openFind(); return; }
    const pkOf = (x) => { const w = x && x.closest && x.closest('.brow-w'); return w && w.querySelector('input[data-pk]'); };
    if (k === 'x') { const c = pkOf(document.activeElement); if (c) { e.preventDefault(); c.click(); } return; }
    if (S.page === 'buyer' && 'jkm'.includes(k) && Date.now() - gAt >= 1000) { // 상세: 다음·이전 바이어, 이 바이어에게 메일
      const b = k === 'm' ? $('.nextbox [data-act="compose-one"], .nextbox [data-act="fu-one"]') : $(k === 'j' ? '#b-next' : '#b-prev');
      e.preventDefault();
      if (b) b.click(); else toast(k === 'm' ? '이 바이어에게는 지금 보낼 메일이 없습니다' : k === 'j' ? '마지막 바이어입니다' : '첫 번째 바이어입니다');
      return;
    }
    if (k === 'j' || k === 'k') {
      const items = [...document.querySelectorAll('#plist .brow, .fu-row .link, .adc[data-card], .sv > summary, .hm-res .hm-name, .qg .qr, .fr, .ht tbody a, .xr, .xo, .xmi')].filter((x) => x.checkVisibility ? x.checkVisibility() : x.offsetParent);
      if (!items.length) return;
      e.preventDefault();
      const w = document.activeElement.closest('.brow-w'), i = items.indexOf(w ? w.querySelector('.brow') : document.activeElement.closest('.adc[data-card]') || document.activeElement), n = i < 0 ? 0 : Math.max(0, Math.min(items.length - 1, i + (k === 'j' ? 1 : -1)));
      if (e.shiftKey) [items[i], items[n]].forEach((x) => { const c = pkOf(x); if (c && !c.checked) c.click(); }); // Shift+J·K: 지나는 줄을 이어서 고르기
      if (items[n].tabIndex < 0) items[n].setAttribute('tabindex', '-1');
      items[n].focus(); items[n].scrollIntoView({block: 'nearest'});
      return;
    }
    if (k === 'g') { gAt = Date.now(); return; }
    const to = Date.now() - gAt < 1000 && {h: '#/home', r: '#/report', p: '#/', f: '#/followup', d: '#/discover', e: '#/export', s: '#/sial', c: '#/check'}[k];
    gAt = 0;
    if (to) { e.preventDefault(); if (location.hash !== to) location.hash = to; return; }
    if (k === 'r') { e.preventDefault(); reload(false, true); return; }
    if (k === 'm' && S.page === 'followup') { // 줄에 있으면 그 사람에게, 아니면 1차·2차 가운데 보낼 수 있는 것
      const w = document.activeElement.closest('.fu-row'), b = w ? w.querySelector('[data-act="fu-one"]') : $('[data-act="fu-bulk"]:not([disabled])');
      e.preventDefault(); if (b) b.click(); else toast(w ? '이 바이어에게는 지금 보낼 팔로우업이 없습니다' : '지금 팔로우업을 보낼 바이어가 없습니다'); return;
    }
    if (k === 'm') { const b = $('.ph-act [data-act="compose-bulk"], .ph-act [data-act="pk-send"]'); if (b) { e.preventDefault(); if (b.disabled) toast('지금 콜드메일을 보낼 바이어가 없습니다'); else b.click(); } else if (S.page === 'today') toast('보낼 바이어가 없습니다. 먼저 바이어를 발굴해 저장하세요'); }
  });
  document.addEventListener('click', (e) => {
    const el = e.target.closest('[data-act]');
    if (!el) return;
    const act = el.dataset.act;
    if (act === 'hu-all') return; // 링크 기본 동작으로 이동, 돌아오면 같은 위치
    if (act === 'go') { goFrom(el); return; } // 링크 기본 동작으로 이동
    if (act === 'ph-bm') { e.preventDefault(); toast('이 버튼은 북마크바로 끌어다 놓은 뒤, 필리핀 FDA 조회 화면에서 누르세요', true); return; }
    if (act === 'skip') { e.preventDefault(); const mn = $('#main'); mn.setAttribute('tabindex', '-1'); mn.focus(); return; } // 본문으로 건너뛰기 (해시 라우팅을 건드리지 않음)
    if (act === 'bk-open') { bkOpened(); return; } // 링크 기본 동작(새 탭)은 그대로
    if (act === 'bk-vopen') { bkVOpened(); return; }
    if (el.tagName === 'A') return;
    if (/^ge(-|$)/.test(act)) { geAct(act, el.dataset, el); return; } // 적합성 평가
    if (/^if-/.test(act) && S.page === 'export') { ifAct(act, el.dataset, el.id); return; } // 호주 수입검사 불합격
    if (/^gn-/.test(act) && S.page === 'export') { gnAct(act, el.dataset); return; } // 홍콩·대만·사우디 영양성분표
    if (/^au-/.test(act) && S.page === 'export') { auAct(act, el.dataset); return; } // 호주 식품 규제
    if (/^og-/.test(act) && S.page === 'export') { ogAct(act, el.dataset); return; } // 원산지 라벨
    if (/^np-/.test(act) && S.page === 'export') { npAct(act, el.dataset); return; } // 영양정보표
    if (/^pr-/.test(act) && S.page === 'export') { prAct(act, el.dataset); return; } // 수출 단가
    if (/^rt-/.test(act) && S.page === 'export') { rtAct(act, el.dataset); return; } // 소매가 역산
    if (/^(ex|cb)-/.test(act)) { exAct(act, el); return; } // 수출 업무(ex-)와 적재 계산(cb-)
    switch (act) {
      case 'ph-import': { const ta = $('#ph-paste'); phImport(ta ? ta.value : ''); break; }
      case 'ph-code': copy(phBmCode(hmState().ph.q), '콘솔용 코드를 복사했습니다 · FDA 조회 화면에서 F12 → Console 에 붙여넣으세요'); break;
      case 'ct-copy': copy(el.dataset.v || '', '문구를 복사했습니다'); break;
      case 'top': if (location.hash !== '#/home') location.hash = '#/home'; else window.scrollTo({top: 0, behavior: 'smooth'}); break;
      case 'reload': reload(false, true); break;
      case 'help': openHelp(el.dataset.k); break;
      case 'help-close': $('#help').close(); break;
      case 'find': openFind(); break;
      case 'find-close': $('#find').close(); break;
      case 'find-clear': $('#fd-q').value = ''; findDraw(); $('#fd-q').focus(); break;
      case 'find-disc': findToDisc($('#fd-q').value.trim()); break;
      case 'view': S.push = true; S.fromHome = false; Object.assign(S.f, NO_JOB, {view: S.f.view === el.dataset.k ? '' : el.dataset.k}); S.flatN = 0; refreshHome(); break;
      case 'can': setFilter(Object.assign({}, NO_JOB, S.f.can === el.dataset.k || S.f.stage === el.dataset.k ? {} : $('.cy-v', el).classList.contains('z') ? {stage: el.dataset.k} : {can: el.dataset.k}, S.f.prio === 'hold' ? {prio: ''} : {})); break;
      case 'all': S.sort = ''; setFilter(Object.assign({}, EMPTY_F)); break;
      case 'flat-more': { const n = Math.max(FLAT_N, S.flatN || 0); S.flatN = n + FLAT_N; renderList(); const b = $$('#plist .brow')[n]; if (b) b.focus({preventScroll: true}); break; }
      case 'stage': setFilter({stage: S.f.stage === el.dataset.k ? '' : el.dataset.k}); break;
      case 'print': window.print(); break;
      case 'prio': if (el.dataset.k === 'hold' && el.matches('.cy')) { setFilter(Object.assign({}, NO_JOB, {prio: S.f.prio === 'hold' ? '' : 'hold', product: ''})); break; }
        setFilter(S.f.prio === el.dataset.k && !S.f.product ? {prio: ''} : {prio: el.dataset.k, product: ''}); break;
      case 'mx': { const on = S.f.prio === el.dataset.p && S.f.product === el.dataset.c; setFilter(on ? {prio: '', product: ''} : {prio: el.dataset.p, product: el.dataset.c}); break; }
      case 'product': S.f.product = el.dataset.v; refreshHome(); break;
      case 'clear': S.push = true; if (el.dataset.k === '*') { S.f = Object.assign({}, EMPTY_F); S.sort = ''; } else if (el.dataset.k === 'sort') S.sort = ''; else S.f[el.dataset.k] = ''; refreshHome(); break;
      case 'cus-put': { cusState().open = true; cusPaint(); const s = $('.cus-u > summary'); if (s) { s.focus(); s.scrollIntoView({block: 'center'}); } break; }
      case 'cus-go': { const h = $('#h-cus'); if (h) { h.setAttribute('tabindex', '-1'); h.focus({preventScroll: true}); h.scrollIntoView({behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth', block: 'start'}); } break; }
      case 'cus-all': { const x = cusState(), k = el.dataset.k; x.all[k] = !x.all[k]; cusPaint(); break; }
      case 'cus-retry': cusLoad(el.dataset.c, true); break;
      case 'copy': copy(el.dataset.text); break;
      case 'copy-note': { const ta = $('#li-note'); copy(ta ? ta.value : liNote(S.data.byId[el.dataset.id]), '1촌 신청 메시지를 복사했습니다'); break; }
      case 'copy-report': copy(reportText(), '보고 문구를 복사했습니다'); break;
      case 'csv': exportCsv(); break;
      case 'memo-more': S.memoOpen[el.dataset.i] = !S.memoOpen[el.dataset.i]; $('#checkbody').innerHTML = logHtml(); break;
      case 'theme': { const k = el.dataset.k; store.set('lkp-theme', k === 'auto' ? '' : k); applyTheme(); renderFoot(); focusTo($(`#foot [data-act="theme"][data-k="${k}"]`)); break; }
      case 'logout': if (!confirm('이 브라우저에 저장한 접속 코드를 지웁니다.\n다시 들어오려면 접속 코드를 넣어야 합니다. 나갈까요?')) break; S.cmKept = {}; store.set('lkp-cm', ''); store.set('lkp-ad', ''); holds.forEach((x) => clearTimeout(x.t)); holds.clear(); S.ad = S.hm = null; store.set('lkp-sheet', ''); store.set('lkp-code', ''); S.data = null; S.creds = null; showLogin(''); break;
      case 'compose-bulk': openCompose('bulk'); break;
      case 'compose-one': openCompose('one', el.dataset.id); break;
      case 'hm-search': hmSearch(); break;
      case 'ph-open': { const d = $('.ph-bm'); if (d) { d.open = true; d.scrollIntoView({block: 'center'}); focusTo(d.querySelector('summary')); } break; }
      case 'disc-src': { S.dsrc = el.dataset.k || ''; renderDiscover(); break; }
      case 'abn-key': abnSaveKey(el); break;
      case 'hm-src': { const h = hmState(); h.src = HM_SRC[el.dataset.k] ? el.dataset.k : 'uk'; adKeepSoon(); renderDiscover(); break; }
      case 'hm-dian-refresh': hmDianRefresh(); break;
      case 'ch-key': chSaveKey(el); break;
      case 'ap-open': { const k = el.dataset.k; S.ap[k] = S.ap[k] || {}; apKeep(k); S.ap[k].open = !S.ap[k].open; chRepaint(); focusTo($(`[data-act="ap-open"][data-k="${CSS.escape(k)}"]`)); if (S.ap[k].open) apFind(el); break; }
      case 'ap-retry': { const st = S.ap[el.dataset.k]; if (st) { st.res = null; st.err = ''; } apFind(el); break; }
      case 'ap-rev': apReveal(el); break;
      case 'ap-use': { const k = el.dataset.k, st = S.ap[k], p = st && (st.rev || {})[el.dataset.id]; if (p) { st.form = {title: p.title || '', email: p.email || '', linkedin: p.linkedin || '', status: p.emailStatus || ''}; chRepaint(); } break; }
      case 'ap-add': apAdd(el); break;
      case 'ap-key': apSaveKey(el); break;
      case 'sial-tab': S.sf.tab = SIAL_TABS.some((t) => t.k === el.dataset.k) ? el.dataset.k : 'prio'; S.sf.n = 100; S.sf.sel = new Set(); renderSial(); break;
      case 'sial-add': sialAddBuyers(); break;
      case 'sial-pick': {
        const sh = sialSheet(S.sf.tab), st = sh && S.sial[sh.name], v = el.dataset.v || '';
        S.sf.sel = new Set(v && st && st.rows ? st.rows.filter((r) => v.includes(r.grade) && r.grade.length === 1 && !sialInSheet(r.company, r.name)).map((r) => r.row) : []);
        if (v) { S.sf.grade = ''; }
        renderSial(); break;
      }
      case 'sial-more': { S.sf.n += 100; const sh = sialSheet(S.sf.tab), el2 = $('#sial-res'); if (sh && el2) el2.innerHTML = sialResult(sh, S.sial[sh.name]); break; }
      case 'sial-retry': { const sh = sialSheet(S.sf.tab); if (sh) delete S.sial[sh.name]; renderSial(); break; }
      case 'ch-retry': delete S.ukReg[chKeyOf(el.dataset.co, el.dataset.person)]; ukRegLoad(el.dataset.co, el.dataset.person); break;
      case 'ch-pin': store.set('lkp-ch:' + P.companyKey(el.dataset.co), el.dataset.no || ''); ukRegLoad(el.dataset.co, el.dataset.person); chRepaint(); break;
      case 'hm-uy-refresh': hmUyRefresh(); break;
      case 'hm-gl-refresh': glRefresh(); break;
      case 'hu-stop': { const a = adState(); a.huRun = (a.huRun || 0) + 1; a.huBusy = false; renderDiscover(); toast('더 찾기를 멈췄습니다. 지금까지 찾은 회사는 그대로 있습니다'); break; }
      case 'hm-q': { const cur = hmCur(); cur.q = el.dataset.v === 'def' ? HM_SRC[hmState().src].q : ''; $('#hm-q').value = cur.q; if (hmState().src === 'ph') phBmSync(); hmTyped(); break; }
      case 'hm-word': { const cur = hmCur(), w = el.dataset.v, ws = P.wordsOf(cur.q); cur.q = (adHas(cur.q, w) ? ws.filter((x) => x.toLowerCase() !== w.toLowerCase()) : ws.concat(w)).join(', '); $('#hm-q').value = cur.q; hmTyped(); break; }
      case 'hm-detail': if (S.data.api && S.data.api.detail === undefined && hmState().src !== 'co' && !HM_SRC[hmState().src].gl) { toast('Apps Script를 새 버전으로 올리면 회사 상세가 켜집니다', true); break; } hmDetail(Number(el.dataset.i)); break;
      case 'hm-kw': { const cur = hmCur(), pre = KW_PRESET[hmState().src] || {kr: GL_KR, asia: HM_ASIA}; cur.kw = pre[el.dataset.v] || ''; $('#hm-kw').value = cur.kw; hmTyped(); break; }
      case 'hm-all': { const cur = hmCur(); hmFresh(cur).forEach((t) => { if (el.dataset.v === '1') cur.sel.add(t.name); else cur.sel.delete(t.name); }); if (el.dataset.v !== '1') cur.sel.clear(); renderDiscover(); break; }
      case 'hm-many': {
        const cur = hmCur(), h = hmState(), src = h.src, list = cur.res ? cur.res.traders.filter((t) => cur.sel.has(t.name) && t.status !== 'buyer') : [];
        if (!list.length) { toast('저장할 회사를 고르세요'); break; }
        if (h.busy) break;
        askBox(`${fmt(list.length)}곳을 시트에 저장할까요?`, [`저장할 탭: ${P.shortLabel(h.sheet)}`, list.slice(0, 5).map((t) => t.name).join(', ') + (list.length > 5 ? ` 외 ${fmt(list.length - 5)}곳` : ''), '이미 시트에 있는 회사는 건너뜁니다. 저장한 줄은 이 화면에서 지울 수 없고, 시트에서 지워야 합니다.'], `${fmt(list.length)}곳 저장`).then((ok) => { if (ok && !h.busy && h.src === src) hmAdd('buyers', hmPicked().filter((x) => list.some((t) => t.name === x.name)), src); }); break;
      }
      case 'hm-save': { const cur = hmCur(), t = (cur.view || [])[Number(el.dataset.i)]; if (!t) break; const h = hmState(), was = cur.sel; cur.sel = new Set([t.name]); const item = hmPicked()[0]; cur.sel = was; if (item) holdSave('hm:' + h.src + ':' + t.name, t.name, {kind: 'hm', src: h.src, sheet: h.sheet, item}); break; }
      case 'ad-prod': { const a = adState(), k = el.dataset.k, on = !a.prods.includes(k);
        a.prods = on ? a.prods.concat(k) : a.prods.filter((x) => x !== k);
        adToggle(a, on, adProdTerms(k, a.mode), [].concat(...a.prods.map((x) => adProdTerms(x, a.mode))));
        adKeepSoon(); renderDiscover(); break; }
      case 'ad-ex': { const a = adState(), t = adTerms(el.dataset.v), on = !t.every((w) => adHas(a.q, w));
        adToggle(a, on, t, [].concat(...a.prods.map((x) => adProdTerms(x, a.mode))));
        adKeepSoon(); renderDiscover(); break; }
      case 'ad-dom-x': { adState().domain = ''; renderDiscover(); break; }
      case 'ad-eng': adEng(el.dataset.k); renderDiscover(); break;
      case 'ks-key': ksSaveKey(el); break;
      case 'ks-col': ksCollect(el.dataset.k === 'all'); break;
      case 'kt-ctry': { const a = adState(); a.ktCtry = el.dataset.k || ''; ktSearch(); break; }
      case 'hu-key': huSaveKey(el); break;
      case 'ad-more': adSearch(true); break;
      case 'ad-co': { const it = adState().reg[Number(el.dataset.i)]; if (it) holdSave('c:' + adKey(it.name), it.name, {kind: 'co', src: adSrc(it), sheet: hmState().sheet, item: it}); break; }
      case 'ad-p': { const p = adState().reg[Number(el.dataset.i)]; if (p) holdSave('p:' + p.id + p.name, adPlain(p.name), {kind: 'p', p, sheet: adPersonSheet(p), how: p.full ? '' : '가린 이름으로, 이메일 없이 '}); break; }
      case 'ad-rv': { const p = adState().reg[Number(el.dataset.i)]; if (p) adReveal(p, 'p:' + p.id + p.name); break; }
      case 'hu-more': huMore(); break;
      case 'hu-for': { const c = savedCompanies().find((x) => x.key === el.dataset.k); if (c && c.dom) huMail({name: c.name, domain: c.dom, country: c.country, emails: {total: 1}}, 'm:' + c.dom).then((ok) => { if (ok && S.page === 'discover') location.hash = '#/discover/hunter/' + encodeURIComponent(c.dom); }); break; }
      case 'hu-tog': { const a = adState(), dm = el.dataset.d, hu = a.huHide || (a.huHide = {}); hu[dm] = !hu[dm]; renderDiscover(); break; }
      case 'hu-mail': { const o = adState().reg[Number(el.dataset.i)]; if (o && o.domain) huMail(o, 'm:' + o.domain); break; }
      case 'ad-find': { const o = adState().reg[Number(el.dataset.i)]; if (o && o.domain) adFindFor(o.name, o.domain); break; }
      case 'ad-for': adFindFor(el.dataset.co, el.dataset.dom); break;
      case 'ad-to-hunter': { const a = adState(), go = () => { adEng('hunter'); huSearch(); }; if (a.mode === 'company') go(); else { const q = a.q; adMode('company'); if (q.trim()) a.q = q; adEng('hunter'); location.hash = '#/discover'; setTimeout(huSearch, 0); } break; }
      case 'ad-retry': adSearch(adState().more); break;
      case 'ad-many': adSaveMany(); break;
      case 'ad-all': { const a = adState(), on = el.dataset.v === '1'; (a.view || []).forEach(([k, it]) => { if (on) a.pick.set(k, it); else a.pick.delete(k); }); if (!on) a.pick.clear(); renderDiscover(); say(a.pick.size ? `${fmt(a.pick.size)}곳 골랐습니다` : '고른 회사가 없습니다'); break; }
      case 'ad-rec-x': { const r = adRes(); if (r) r.prods = []; adState().prods = r && r.csv ? [] : adState().prods; adState().pick = new Map(); renderDiscover(); toast('추천 제품은 적지 않습니다. 다시 적으려면 품목을 고르고 찾으세요'); break; }
      case 'pb-rv': { const m = S.data.byId[el.dataset.id]; if (m && m.apolloId) adReveal({id: m.apolloId, name: m.name, org: m.company, title: m.title, country: m.countryRaw, sheet: m.sheet}, 'rv:' + m.id); break; }
      case 'dsv-who': { S.dwho = el.dataset.k || ''; renderDiscover(); break; }
      case 'pg': {
        const st = (S.pg || {})[el.dataset.k]; if (!st) break;
        st.p = Number(el.dataset.p) || 0; renderDiscover();
        const top = document.querySelector(`.pager[data-pg="${el.dataset.k}"]`);
        if (top && el.closest('.pg-bot')) { top.scrollIntoView({block: 'start'}); focusTo(top.querySelector('.pg-b.on') || top); }
        break;
      }
      case 'hm-add': hmAdd(el.dataset.target, hmPicked()); break;
      case 'hm-move': {
        const c = (S.data.candidates || [])[Number(el.dataset.i)];
        if (!c) break;
        const cs = candSrc(c), gl = HM_SRC[cs].gl; // 대만·일본·홍콩·필리핀은 후보 탭 '출처' 칸의 근거(건수·사유 등)를 회사 소개로 옮깁니다
        hmAdd('buyers', [{name: c.name, address: c.address, postcode: c.postcode, months: c.months, codes: c.codes.split(/\s*\/\s*/), period: c.period,
          origin: gl ? '' : (c.source.match(/원산지 (.+)$/) || [])[1] || '', note: gl ? c.source.split(' · ').slice(1).filter((x) => !/^원산지 /.test(x)).join(' · ') : ''}], cs);
        break;
      }
      case 'fu-bulk': { const st = Number(el.dataset.step), all = S.data.rows.filter((r) => r.canFollow && r.fuStep === st), l = S.page === 'followup' ? all.filter((r) => !fuUnsure(r)) : all; // 보냈는지 모르는 사람은 줄에서 확인한 뒤 따로
        if (l.length && l.length < all.length) openCompose('bulk', null, 'fu', st, l.map((r) => r.id), l.length > 1 ? {sel: []} : null); else openCompose('bulk', null, 'fu', st); break; }
      case 'fu-one': openCompose('one', el.dataset.id, 'fu'); break;
      case 'bk': bkStart(el.dataset.k); break;
      case 'bk-one': bkOne(el.dataset.id); break;
      case 'bk-li': bkOne(el.dataset.id, 'li'); break;
      case 'bk-close': closeBulk(); break;
      case 'bk-done': bkDone(); break;
      case 'bk-pick': bkPick(el.dataset.st); break;
      case 'bk-ask-yes': if (S.bk.ask.st === 'li') bkDone(true); else bkPick(S.bk.ask.st, true); break;
      case 'bk-ask-no': S.bk.ask = null; $('#bk-foot').innerHTML = bkFoot(); bkFocus(); break;
      case 'bk-undo': bkUndo(el.dataset.id); break;
      case 'bk-skip': bkMove(1, 'skip'); break;
      case 'bk-prev': bkMove(-1); break;
      case 'bk-go': bkGo(Number(el.dataset.i)); break;
      case 'bk-retry': bkRetry(); break;
      case 'bk-stop': if (S.bk) { S.bk.stop = true; bkRefresh(); } break;
      case 'bk-copy': copy(bkPlainList(), '명단을 복사했습니다'); break;
      case 'cm-close': closeCompose(false); break;
      case 'cm-done': closeCompose(true); break;
      case 'cm-next-buyer': { const go = () => { location.hash = buyerHref(el.dataset.id); }; if (history.state && history.state.dlg) window.addEventListener('popstate', () => setTimeout(go, 0), {once: true}); else setTimeout(go, 0); closeCompose(true); break; }
      case 'cm-send': sendCompose(); break;
      case 'cm-pick': pickCompose(el.dataset.k); break;
      case 'cm-reload': loadTpl(); renderCompose(); break;
      case 'cm-view': cmView(el.dataset.k); break;
      case 'cm-next': cmView(S.cm.view === 'to' && !S.cm.back ? 'edit' : 'see'); $('#compose .dlg-b').scrollTop = 0; focusTo($(`#compose .cm-seg [data-k="${S.cm.view}"]`)); break;
      case 'cm-see': cmView('', Number(el.dataset.k)); break;
      case 'cm-ins': cmInsert('[' + el.dataset.k + ']'); break;
      case 'cm-bold': cmInsert('', true); break;
      case 'tip': tipAt(el); break;
      case 'sh-demo': toast('가상 데이터라 열 시트가 없습니다. 실제 화면에서는 구글 시트의 그 줄이 열립니다'); break;
      case 'gm-demo': toast('가상 데이터라 열 메일이 없습니다. 실제 화면에서는 Gmail이 열립니다'); break;
      case 'cm-again': cmAgain(); break;
      case 'cm-tonote': { const wide = !matchMedia('(max-width:860px)').matches; if (!wide && S.cm.view !== 'to' && S.cm.mode !== 'one') { const b = S.cm.view === 'see'; cmView('to'); S.cm.back = b; syncCompose(); } const n = (!wide && S.cm.view === 'see' && S.cm.mode === 'one' && $('.cm-mail .cm-notes')) || $('#cm-notes'); focusTo(n); n.scrollIntoView({block: 'nearest'}); break; }
      case 'cm-tok': cmTokFix(el.dataset.k, el.dataset.from, el.dataset.to); break;
      case 'cm-stop': if (S.cm && S.cm.sending) { S.cm.stop = true; renderCompose(); } break;
      case 'cm-drop': el.dataset.ids.split('|').forEach((id) => S.cm.sel.delete(id)); document.querySelectorAll('#compose [data-cm="pick"]').forEach((x) => { x.checked = S.cm.sel.has(x.value); }); cmPicked(); focusTo($('#cm-to-t')); break;
      case 'cm-fresh': {
        const c = S.cm, k = cmKey(c), was = {sel: [...c.sel], edited: cmEdited(c), subject: c.subject, text: c.text}, open = (o) => openCompose(c.mode, c.pool[0], c.kind, c.step, c.only, Object.assign({picked: c.picked}, o));
        clearTimeout(cmTimer); delete S.cmKept[k]; cmSave(); open(); focusTo($('#cm-title'));
        toast('처음부터 다시 엽니다', false, {label: '쓰던 내용 살리기', fn: () => { if (!S.cm || cmKey(S.cm) !== k || S.cm.results || S.cm.hold) return; S.cmKept[k] = was; open({sel: was.sel}); focusTo($('#cm-title')); }});
        break;
      }
      case 'cm-fail': openFail(el.dataset.k); break;
      case 'cm-undo': cmHold(false); break;
      case 'cm-now': cmHold(true); break;
      case 'pk-send': pickSend(); break;
      case 'pk-clear': { const was = [...S.pick]; S.pick.clear(); S.pkLast = null; syncPick(); if (!$('#plist').contains(document.activeElement)) focusTo($('#pk-all')); toast(`${fmt(was.length)}명 선택을 해제했습니다`, false, {label: '되돌리기', fn: () => { was.forEach((id) => S.pick.add(id)); syncPick(); }}); break; }
      case 'cm-reset': if (S.cm && S.cm.tpl) { if (cmEdited(S.cm)) { const c = S.cm, was = [c.subject, c.text]; toast('원문으로 되돌렸습니다', false, {label: '고친 글 살리기', fn: () => { if (S.cm !== c || c.results) return; [c.subject, c.text] = was; cmTouch(); renderCompose(); }}); } S.cm.subject = tokRaw(S.cm.tpl.subject); S.cm.text = tokRaw(S.cm.tpl.text); if ($('#cm-subj')) $('#cm-subj').value = tokShow(S.cm.subject); $('#cm-text').value = tokShow(S.cm.text); cmTouch(); syncCompose(); } break;
      default: break;
    }
  });
  // 홈에서 여는 도움말의 앞부분: 오늘 하는 일의 순서와, 할 일마다 무엇을 하는지
  const homeHelp = () => `<section><h3>콜드메일 보내기</h3><ol class="hp-st"><li><b>받는 사람 고르기</b> 1순위는 A등급, 2순위는 B등급입니다. 버튼을 누르면 묶어서 고릅니다.</li><li><b>받는 모습 보기</b> 이름과 회사명이 맞게 들어갔는지 한 사람씩 넘겨 봅니다.</li><li><b>확인란에 체크하고 보내기</b> 체크하기 전에는 메일이 나가지 않습니다.</li></ol></section>
        <section><h3>할 일마다 하는 일</h3><dl class="hp-d">${P.ACTIONS.filter((x) => !['wait', 'hold'].includes(x.k)).map((x) => `<div><dt>${esc(x.ko)}</dt><dd>${esc(noRef(x.hint))}</dd></div>`).join('')}</dl></section>
        <section><h3>표시의 뜻</h3><dl class="hp-d"><div><dt>1차 차례 · 기간 지남</dt><dd>팔로우업을 보낼 기간에 들어왔거나 이미 지났습니다.</dd></div><div><dt>회신 대기 · 5일 뒤 1차</dt><dd>회신을 기다리는 중이고, 5일 뒤에 1차 팔로우업 차례가 됩니다.</dd></div><div><dt>주소 다름</dt><dd>시트에 적힌 주소와 실제로 보낸 주소가 다릅니다. 맞는 주소를 확인해 시트를 고치면 팔로우업을 보낼 수 있습니다.</dd></div><div><dt>이메일 확인 안 됨</dt><dd>A·B등급이고 재직을 확인한 사람입니다. 받는 주소가 맞는지는 Apollo가 확인하지 못해 반송될 수 있으니, 경고를 보고 보낼지 정합니다.</dd></div></dl></section>
        <section><h3>새로고침이 안 될 때</h3><p>화면에는 마지막으로 읽은 자료가 남아 있습니다. 인터넷 연결을 확인하고 ‘다시 시도’를 누르세요. 계속 안 되면 ‘자세히’의 내용을 복사해 접속 코드를 알려 준 사람에게 보내 주세요.</p></section>`;
  // 메일 창 도움말. 홈 도움말에도 접어서 넣어 거기서 찾을 수 있게 합니다
  const MAIL_HELP = () => `<section><h3>보낸 메일 취소</h3><p>보내기를 누르고 ${HOLD_S}초 동안은 ‘보내기 취소’를 누를 수 있습니다. 그 뒤에 나간 메일은 되돌릴 수 없습니다.</p></section>
        <section><h3>첨부 바꾸기</h3><p>첨부 PDF는 Gmail 임시보관함에 있는 기본 소개 메일에서 가져옵니다. 그 초안의 PDF를 바꾼 뒤 메일 창을 다시 열면 바뀐 파일이 붙습니다.</p></section>
        <section><h3>써 둔 초안이 있는 사람</h3><p>여러 명에게 보낼 때는 초안 대신 이 창의 내용으로 나가고 초안은 사라집니다. 그래서 묶어 고르기에서 빠져 있습니다. 초안대로 보내려면 바이어 상세에서 한 명씩 보내세요.</p></section>
        <section><h3>오늘 보낼 수 있는 수</h3><p>Gmail은 하루에 보낼 수 있는 사람 수가 정해져 있고, 참조(CC)로 들어가는 주소도 셉니다. 참조가 1명이면 바이어 1명에게 보낼 때 2명이 줄어듭니다.</p></section>
        <section><h3>도중에 멈추기</h3><p>${SEND_STEP}명씩 나눠 보냅니다. ‘남은 사람 멈추기’를 누르면 지금 보내는 묶음까지만 나갑니다.</p></section>
        <section><h3>쓰다가 닫았을 때</h3><p>고른 사람과 고친 글은 이 브라우저에 하루 동안 남아 있습니다. 승인 체크는 남지 않습니다.</p></section>`;
  HELP_T.mail = () => ['메일 보내기 도움말', `<section><h3>보내는 순서</h3><ol class="hp-st"><li><b>받는 사람</b> 1순위는 A등급, 2순위는 B등급입니다. 이미 보낸 사람은 이 명단에 나오지 않습니다.</li><li><b>받는 모습</b> 이름과 회사명이 채워진 실제 메일을 한 사람씩 봅니다.</li><li><b>확인란 체크</b> 체크해야 보낼 수 있고, 받는 사람이나 내용을 바꾸면 다시 체크해야 합니다.</li></ol></section>
        ${MAIL_HELP()}`];
  const NUM_HELP = `<div><dt>오늘 할 일</dt><dd>큰 숫자는 ‘바로 처리’ 인원이고, 아래에 확인 후 진행과 여유 있을 때까지 더한 수가 있습니다. 재직 확인이나 평가는 ‘보낼 사람 늘리기’에 따로 셉니다.</dd></div>
          <div><dt>회신율</dt><dd>지금까지 콜드메일을 받은 사람 가운데 답장한 사람의 비율입니다.</dd></div>
          <div><dt>유효 바이어</dt><dd>재직과 이메일을 모두 확인한 사람입니다(시트에는 Verified로 적힘). 개인 메일도 포함합니다.</dd></div>
          <div><dt>남은 발송 한도</dt><dd>Gmail에서 오늘 더 보낼 수 있는 사람 수입니다. 참조(CC)로 들어가는 주소도 셉니다.</dd></div>`;
  HELP_T.funnel = () => ['발굴 퍼널 읽는 법', `<section><dl class="hp-d"><div><dt>바이어</dt><dd>그 단계까지 간 사람 수입니다. 처음부터 지금까지 모두 더한 누적입니다.</dd></div><div><dt>전환</dt><dd>바로 앞 단계 사람 가운데 이 단계까지 온 비율입니다.</dd></div><div><dt>병목</dt><dd>회신을 뺀 단계 가운데 전환이 가장 낮은 곳입니다. 70%보다 낮을 때만 표시합니다.</dd></div></dl></section>`];
  const LIST_HELP = `<section><h3>보낼 사람 찾아 보내기</h3><ol class="hp-st"><li><b>‘콜드메일’ 칸 누르기</b> 지금 보낼 수 있는 사람만 순위대로 나옵니다.</li><li><b>고르기</b> 줄 왼쪽 칸을 체크합니다. 한 명이면 줄의 ‘메일 쓰기’를 누릅니다.</li><li><b>확인하고 보내기</b> 받는 모습을 보고 확인란에 체크해야 보낼 수 있습니다. 누른 뒤 10초 동안 취소할 수 있습니다.</li></ol></section>
        <section><h3>여러 명 이어서 처리하기</h3><p>단계 칸을 누르면 위에 ‘재직 확인 19명 시작’ 같은 단추가 나옵니다. 한 명씩 이어서 처리하고, 중간에 닫아도 기록한 것은 남습니다.</p></section>
        <section><h3>재직을 잘못 기록했을 때</h3><p>같은 창에서 그 사람을 다시 누르면 ‘기록 되돌리기’가 있습니다. 창을 닫은 뒤에는 시트의 ‘담당자 상태’ 칸을 고치세요.</p></section>
        <section><h3>명단을 파일로 받기</h3><p>‘CSV 내보내기’는 지금 보이는 조건의 사람만 저장합니다. 휴대폰에서는 ‘필터’를 열면 나옵니다.</p></section>`;
  // 도움말: 지금 화면에서 하는 일 · 숫자 읽는 법 · 우선순위 · 발굴 사이클 · 단축키
  const BUYER_HELP = `<section><h3>이 화면에서 할 일</h3><p>‘다음 할 일’ 상자에 지금 할 일이 있습니다. 할 일이 있으면 파란 버튼을 누르고, 버튼이 파랗지 않으면 지금은 기다리는 중입니다. ‘발굴 사이클 진행’은 지금까지의 기록이고, 끝난 단계는 ‘기록 보기’를 누르면 나옵니다.</p></section>
        <section><h3>할 일이 막혔을 때</h3><dl class="hp-d"><div><dt>반송</dt><dd>주소가 틀렸거나 퇴사한 경우가 많습니다. 재직부터 확인하고, 퇴사했으면 같은 회사의 다른 담당자를 찾습니다.</dd></div><div><dt>주소 확인 필요</dt><dd>시트의 주소와 실제로 보낸 주소가 다릅니다. 시트의 이메일 칸을 맞는 주소로 고치면 풀립니다.</dd></div><div><dt>발송 기록 확인</dt><dd>시트에는 보냈다고 적혀 있는데 Gmail에는 없습니다. Gmail에서 주소를 찾아보고 시트를 고칩니다.</dd></div><div><dt>정보 열기</dt><dd>이메일 주소를 Apollo에서 엽니다. 찾았을 때만 1크레딧이 들고, 누르면 한 번 더 묻습니다.</dd></div></dl></section>`;
  const FIND_HELP = `<section><h3>어디서 찾을까</h3><dl class="hp-d"><div><dt>품목과 나라만 알 때</dt><dd>‘회사 발굴’의 Hunter부터 쓰세요. 무료이고, 회사마다 이메일이 몇 개 있는지 보입니다.</dd></div><div><dt>실제로 수입하는 회사를 볼 때</dt><dd>‘공개 자료로 수입사 찾기’를 쓰세요. 나라마다 근거가 다르고, 담당자 연락처는 거의 없습니다.</dd></div><div><dt>업종으로 찾을 때</dt><dd>K-SURE는 나라와 업종으로 찾습니다. 연락처는 없습니다.</dd></div><div><dt>문의한 적 있는 바이어를 볼 때</dt><dd>KOTRA는 광고를 보고 문의한 회사입니다. 연락처는 없고, 자료 파일을 한 번 넣어야 합니다.</dd></div><div><dt>담당자부터 찾을 때</dt><dd>‘바이어 발굴’은 Apollo에서 사람을 찾습니다. Apollo 유료 요금제가 필요합니다.</dd></div></dl></section>
        <section><h3>크레딧을 쓰는 때</h3><dl class="hp-d"><div><dt>Hunter 이메일 열기</dt><dd>찾았을 때만 1크레딧입니다. 이번 달에 이미 찾은 회사는 또 쓰지 않습니다.</dd></div><div><dt>Apollo 정보 열기</dt><dd>찾았을 때만 1크레딧입니다. 하루에 팀 전체가 열 수 있는 횟수가 정해져 있습니다.</dd></div><div><dt>Apollo 회사 찾기</dt><dd>한 번에 1크레딧입니다. 같은 검색은 24시간 동안 또 쓰지 않습니다.</dd></div><div><dt>나머지</dt><dd>모두 무료입니다. 크레딧을 쓰는 버튼은 누르면 먼저 묻습니다.</dd></div></dl></section>
        <section><h3>저장한 다음</h3><ol class="hp-st"><li>‘저장한 회사’에서 그 회사를 펼치고 담당자를 찾습니다.</li><li>연락할 사람만 ‘담당자 저장’을 누릅니다. 파이프라인에 들어갑니다.</li><li>저장을 누르고 5초 안에는 ‘저장 취소’를 누를 수 있습니다. 그 뒤에는 시트에서 그 줄을 지우고 새로고침합니다.</li></ol></section>`;
  const FU_HELP = `<section><h3>이 화면에서 할 일</h3><dl class="hp-d"><div><dt>회신 옴</dt><dd>받은 메일을 읽고 Gmail에서 답장합니다. 팔로우업은 보내지 않습니다.</dd></div><div><dt>기간 지남·지금</dt><dd>한 명씩 보내거나, 위의 1차·2차 단추로 여러 명을 골라 보냅니다. 받는 모습을 보고 승인해야 나갑니다.</dd></div><div><dt>보냈는지 확인되지 않음</dt><dd>보내다가 연결이 끊긴 경우입니다. Gmail 보낸편지함에 있으면 다시 보내지 말고 새로고침하세요.</dd></div><div><dt>주소 다름</dt><dd>시트의 주소와 실제로 보낸 주소가 다릅니다. 바이어 상세에서 두 주소를 보고 시트를 고칩니다.</dd></div></dl></section>`;
  function openHelp(k) {
    const dl = $('#help');
    if (!dl || dl.open) return;
    dl.dataset.k = k || '';
    dl.classList.toggle('wide', k === 'cool' || /^gn/.test(k || ''));
    if (HELP_T[k]) { const [t, body] = HELP_T[k](); dl.innerHTML = `<div class="dlg-in"><div class="dlg-h"><h2 id="help-t">${t}</h2><button class="btn btn-sm" type="button" data-act="help-close">닫기</button></div><div class="dlg-b hp ht-t">${body}</div></div>`; dl.showModal(); return; }
    const keys = [['M', '콜드메일 보내기 (바이어 상세에서는 그 바이어에게, 팔로우업에서는 팔로우업)'], ['R', '새로고침'], ['Ctrl Enter', '메일 창에서 보내기'], ['G 다음 H', '홈'], ['G 다음 R', '주간 리포트'], ['G 다음 P', '파이프라인'], ['G 다음 F', '팔로우업'], ['G 다음 D', '바이어 발굴'], ['G 다음 E', '수출 업무'], ['G 다음 S', 'SIAL 2026'], ['G 다음 C', '데이터 점검'], ['Ctrl K', '바이어 찾기'], ['/', '이 화면의 검색 칸 (없으면 바이어 찾기)'], ['J · K', '다음 · 이전 줄 (바이어 상세에서는 다음 · 이전 바이어)'], ...(S.page === 'followup' || S.page === 'discover' ? [] : [['X', '지금 줄 고르기'], ['Shift J · K', '이어서 고르기']]), ['Enter', '열기'], ['?', '이 도움말']];
    dl.innerHTML = `<div class="dlg-in"><div class="dlg-h"><h2 id="help-t">도움말</h2><button class="btn btn-sm" type="button" data-act="help-close">닫기</button></div>
      <div class="dlg-b hp">
        ${S.page === 'export' ? EX_HELP : S.page === 'today' ? homeHelp() : S.page === 'home' || S.page === 'plist' ? LIST_HELP : S.page === 'buyer' ? BUYER_HELP : S.page === 'followup' ? FU_HELP : S.page === 'discover' ? FIND_HELP : ''}
        <section><h3>숫자 읽는 법</h3><dl class="hp-d">
          ${S.page === 'home' || S.page === 'plist' ? '' : NUM_HELP}
          <div><dt>단계 칸의 숫자</dt><dd>그 단계의 일을 지금 바로 할 수 있는 사람 수입니다. 누르면 그 사람들만 나옵니다. 나라나 품목으로 거르면 숫자도 그 안에서 다시 셉니다.</dd></div><div><dt>대기</dt><dd>그 단계에 있지만 지금은 할 일이 없는 사람입니다. 회신이나 1촌 수락을 기다리는 경우입니다.</dd></div></dl></section>
        <section><h3>우선순위</h3><dl class="hp-d">${P.PRIORITY.map((p) => `<div><dt>${tierChip(p.k)}${esc(p.title)}</dt><dd>${esc(noRef(p.desc))}</dd></div>`).join('')}</dl></section>
        ${S.data.api && S.data.api.ksRisk ? `<section><h3>나라 배지 (K-SURE)</h3><dl class="hp-d"><div><dt>국가신용 6/7</dt><dd>그 나라의 국별신용등급입니다. 1이 가장 좋고 7이 가장 나쁩니다. 목록에는 6과 7만 표시하고, 나머지는 바이어 상세에 있습니다.</dd></div><div><dt>업종 위험 4/5</dt><dd>그 나라 식품 업종의 위험지수(RI)입니다. 5가 가장 위험합니다. 목록에는 4와 5만 표시합니다. ${KR_REF}.</dd></div></dl></section>` : ''}
        ${S.page === 'today' ? `<details class="hp-more"><summary>메일 창 자세히 (취소, 첨부, 초안, 한도)</summary>${MAIL_HELP()}</details><details class="hp-more"><summary>다른 화면에 나오는 말 (발굴 사이클, 진행 표시)</summary>` : ''}<section><h3>발굴 사이클</h3><dl class="hp-d">${P.STAGES.map((st, i) => `<div><dt><span class="hp-n">${i + 1}</span>${esc(st.ko)}</dt><dd>${esc(noRef(st.desc))}</dd></div>`).join('')}</dl></section>
        <section><h3>진행 표시</h3>${legendHtml()}</section>${S.page === 'today' ? '</details>' : ''}
        <section class="hp-keys"><h3>단축키</h3><label class="chk hp-kt"><input type="checkbox" id="hp-kt"${store.get('lkp-nokeys') ? '' : ' checked'}> 한 글자 단축키 쓰기</label><dl class="hp-k">${keys.map(([a, b]) => `<div><dt>${a.split(' ').map((x) => (/^(다음|·)$/.test(x) ? x : `<kbd>${x}</kbd>`)).join(' ')}</dt><dd>${b}</dd></div>`).join('')}</dl></section>
      </div></div>`;
    // 긴 도움말은 맨 위에서 골라 바로 내려갑니다
    const hs = [...dl.querySelectorAll('.dlg-b h3, .hp-more > summary')].filter((x) => !x.closest('.hp-more section') && !(x.closest('.hp-keys') && matchMedia('(pointer:coarse)').matches));
    dl.querySelector('.dlg-b').insertAdjacentHTML('afterbegin', `<input type="search" class="hp-q" aria-label="도움말에서 찾기" placeholder="도움말에서 찾기" autocomplete="off"><p class="sub" id="hp-n" role="status"></p><nav class="hp-nav" aria-label="도움말 찾아가기">${hs.map((x, i) => `<button class="chipb" type="button" data-hp="${i}">${esc(x.textContent.replace(/ \(.*$/, ''))}</button>`).join('')}</nav>`);
    dl.querySelector('.hp-nav').addEventListener('click', (e) => { const b = e.target.closest('[data-hp]'); if (b) { const x = hs[Number(b.dataset.hp)]; if (x.matches('summary')) x.parentNode.open = true; focusTo(x); x.scrollIntoView({block: 'start'}); } });
    dl.querySelector('.hp-q').addEventListener('input', (e) => {
      const q = e.target.value.trim().toLowerCase(), parts = dl.querySelectorAll('.dlg-b section dl > div, .dlg-b section li, .dlg-b section > p, .dlg-b section > .lg'); let n = 0;
      parts.forEach((x) => { const sec = x.closest('section').querySelector('h3'), hit = !q || (sec.textContent + x.textContent).toLowerCase().includes(q); x.hidden = !hit; if (hit) n++; });
      dl.querySelectorAll('.dlg-b section').forEach((s) => { s.hidden = !!q && ![...s.querySelectorAll('dl > div, li, p, .lg')].some((x) => !x.hidden); });
      dl.querySelectorAll('.hp-more').forEach((x) => { x.open = !!q; x.hidden = !!q && ![...x.querySelectorAll('section')].some((s) => !s.hidden); });
      dl.querySelector('.hp-nav').hidden = !!q; $('#hp-n').textContent = !q ? '' : n ? `${fmt(n)}개 찾음` : '찾은 내용이 없습니다. 다른 말로 찾아 보세요.';
    });
    $('#hp-kt').addEventListener('change', (e) => store.set('lkp-nokeys', e.target.checked ? '' : '1'));
    dlgOpen(dl);
    if (!matchMedia('(pointer:coarse)').matches) dl.querySelector('.hp-q').focus(); // 터치에서는 자판이 화면을 덮어서 그대로 둡니다
  }
  // 툴팁 설명을 스크린 리더도 읽도록 (aria-description), 화면이 바뀔 때마다 채웁니다
  new MutationObserver(() => {
    document.querySelectorAll('[data-tip]').forEach((el) => { if (el.getAttribute('aria-description') !== el.dataset.tip) el.setAttribute('aria-description', el.dataset.tip); });
  }).observe(document.body, {childList: true, subtree: true});
  // 진행 표시 툴팁
  const tip = $('#tip');
  document.addEventListener('pointermove', (e) => {
    const el = e.target.closest && e.target.closest('[data-tip]');
    if (!el) { tip.hidden = true; return; }
    const host = el.closest('dialog[open]') || document.body;   // 모달 창 위에도 툴팁이 보이도록
    if (tip.parentNode !== host) host.appendChild(tip);
    tip.textContent = el.dataset.tip; tip.hidden = false;
    const w = tip.offsetWidth, h = tip.offsetHeight;
    if (el.matches('.qr')) { // 할 일 줄은 바로 아래, 이름과 사람 수 사이 빈 곳에
      const r = el.getBoundingClientRect();
      tip.style.left = Math.max(8, r.right - w - 96) + 'px'; tip.style.top = Math.min(r.bottom + 4, innerHeight - h - 8) + 'px'; return;
    }
    tip.style.left = Math.max(8, Math.min(e.clientX + 12, innerWidth - w - 8)) + 'px';
    tip.style.top = Math.max(8, e.clientY - h - 12) + 'px';
  });
  document.addEventListener('scroll', () => { tip.hidden = true; }, true);
  // 키보드·터치로도 툴팁이 보이도록: 초점이 가면 그 요소 위에 띄움
  document.addEventListener('focusin', (e) => {
    const el = e.target.closest && e.target.closest('[data-tip]');
    if (!el || !el.matches(':focus-visible') || el.matches('.qr')) return; // 할 일 줄은 옮길 때마다 앞줄을 가려서 마우스로만
    tipAt(el);
  });
  function tipAt(el) {
    const host = el.closest('dialog[open]') || document.body;
    if (tip.parentNode !== host) host.appendChild(tip);
    tip.textContent = el.dataset.tip; tip.hidden = false;
    const r = el.getBoundingClientRect(), w = tip.offsetWidth, h = tip.offsetHeight;
    tip.style.left = Math.max(8, Math.min(r.left + r.width / 2 - w / 2, innerWidth - w - 8)) + 'px';
    tip.style.top = Math.max(8, r.top - h - 8) + 'px';
  }
  document.addEventListener('focusout', () => { tip.hidden = true; });
  // 상시 Gmail 대조: 화면이 보이는 동안 10분마다, 다른 창에서 돌아왔을 때 10분이 지났으면 Gmail을 새로 읽습니다(저장본 아님).
  // 메일 쓰기 창이 열려 있으면 건너뜁니다.
  const AUTO_SYNC_MS = 10 * 60e3;
  const autoSync = () => {
    if (document.visibilityState !== 'visible' || !S.creds || S.loading || S.cm || document.querySelector('dialog[open]')) return;
    if (Date.now() - S.loadedAt >= AUTO_SYNC_MS) reload(true, true);
  };
  document.addEventListener('visibilitychange', autoSync);
  setInterval(autoSync, 60e3);
  // 주소가 바뀌면 새 화면 제목으로 초점을 옮겨 키보드·스크린 리더가 바뀐 화면을 알 수 있게 (필터만 바뀐 경우는 제외)
  // 뒤로·앞으로 온 주소에는 우리가 남긴 표시(lk)가 있어, 새로 들어온 것과 가려집니다
  if (!history.state) history.replaceState({lk: 1}, '');
  window.addEventListener('hashchange', (e) => {
    ['#help', '#find'].forEach((x) => { if ($(x).open) $(x).close(); }); if ($('#bulk').open) closeBulk(); if ($('#grade').open) closeGe(); // 뒤 화면만 바뀌고 창이 남지 않게
    S.ys[(String(e.oldURL).match(/#.+$/) || ['#/home'])[0]] = window.scrollY;
    const old = (String(e.oldURL).match(/#.+$/) || ['#/home'])[0], was = document.activeElement;
    S.fs[old] = was && was !== document.body && $('#main').contains(was) ? focusSel(was) : '';
    S.trav = !!(history.state && history.state.lk);
    if (!S.trav) history.replaceState({lk: 1}, '');
    route();
    const same = (S.trav || (S.back && S.back.hash === curHash())) && S.fs[curHash()], row = same ? $(same) : null, list = S.toList && $('#h-list');
    S.trav = S.toList = false;
    focusTo(row || list || $('#main h1'));
  });
  window.addEventListener('resize', () => { clearTimeout(S.fitT); S.fitT = setTimeout(() => { if (S.page === 'buyer') fitTeam(); }, 150); });

  /* ---------- 불러오기·로그인 ---------- */
  // 화면에는 할 일을, 원인 번호는 ‘자세히’에. auth 는 접속 코드가 틀렸을 때만
  const loadError = (msg, detail, auth) => Object.assign(new Error(msg), {detail: detail || '', auth: !!auth});
  async function fetchData(ep, code, fresh) {
    const url = ep + (ep.includes('?') ? '&' : '?') + 'code=' + encodeURIComponent(code) + (fresh ? '&fresh=1' : '');
    let res;
    try { res = await fetch(url, {redirect: 'follow', cache: 'no-store'}); }
    catch (e) { throw loadError('인터넷 연결을 확인한 뒤 다시 시도해 주세요.', '데이터 주소에 연결하지 못함'); }
    if (!res.ok) throw loadError('자료를 주는 서버가 응답하지 않습니다. 잠시 뒤 다시 시도해 주세요.', 'HTTP ' + res.status);
    let j;
    try { j = await res.json(); } catch (e) { throw loadError('서버가 자료 대신 다른 답을 보냈습니다. 계속되면 ‘자세히’의 내용을 복사해 접속 코드를 알려 준 사람에게 보내 주세요.', 'JSON이 아닌 응답 · 웹 앱 주소(/exec)와 배포 권한(모든 사용자) 확인'); }
    if (!j.ok) throw loadError(j.message || '자료를 받지 못했습니다. 잠시 뒤 다시 시도해 주세요.', j.error || '', j.error === 'unauthorized');
    if (!j.sheets) throw loadError('구글 시트에서 읽은 내용이 없습니다. 시트가 열리는지 확인해 주세요.', '시트 데이터 없음');
    S.raw = j; S.sentN = 0; S.dup.clear(); // 새로 읽은 자료에는 보낸 기록이 들어 있으니, 화면에서만 반영해 둔 것은 비웁니다
    return P.build(j);
  }
  // 발송이 끝나면 새로고침을 기다리지 않고 바로 반영합니다. 이미 보낸 사람이라 서버가 막은 사람은 날짜를 모르니 보낼 대상에서만 뺍니다
  function applySent(cm) {
    const ok = cm.results.filter((x) => x.ok).map((x) => { const r = S.data.byId[x.id]; return {sheet: r.sheet, row: r.row, email: r.email, at: x.at, thread: x.thread, subject: cm.subject}; });
    cm.results.forEach((x) => { if (x.dup) S.dup.add(x.id); });
    if (!ok.length && !S.dup.size) return;
    if (ok.length && S.raw) {
      const raw = P.markSent(S.raw, cm.kind === 'fu' ? cm.step : 0, ok);
      if (raw.gmail && cm.quota != null) raw.gmail.quota = cm.quota;
      S.raw = raw; S.data = P.build(raw); S.sentN += ok.length;
    }
    const n = {cold: 0, fu: 0};
    S.dup.forEach((id) => { const r = S.data.byId[id]; if (!r) return; if (r.canSend) n.cold++; if (r.canFollow) n.fu++; r.canSend = r.canFollow = false; r.dup = true; });
    S.data.summary.kpi.canSend -= n.cold; S.data.summary.kpi.canFollow -= n.fu;
  }
  async function reload(quiet, fresh) {
    if (!S.creds || S.loading) return;
    S.loading = true;
    // 버튼을 잠그면 초점이 사라져서, 잠그는 대신 다시 눌러도 무시합니다(위 S.loading)
    const btn = $('#reload-btn'), html0 = btn.innerHTML; btn.setAttribute('aria-disabled', 'true'); btn.setAttribute('aria-busy', 'true');
    btn.style.width = btn.offsetWidth + 'px'; btn.style.padding = '0'; btn.innerHTML = '<span class="spin"></span>읽는 중';
    if (!quiet) say('시트와 Gmail을 새로 불러오는 중입니다');
    document.querySelectorAll('.gm-sync button').forEach((b) => { b.setAttribute('aria-disabled', 'true'); b.innerHTML = '<span class="spin"></span> 읽는 중'; });
    try {
      S.data = await fetchData(S.creds.ep, S.creds.code, fresh); S.loadedAt = Date.now(); S.loadErr = null;
      keepFocus(document.body, renderAll, !quiet ? '#main h1' : S.page === 'buyer' ? '#h-next' : '');
      if (!quiet) toast('시트와 Gmail을 새로 불러왔습니다');
    } catch (e) {
      S.loadErr = {msg: e.message || String(e), detail: e.detail || '', at: new Date().toTimeString().slice(0, 5), n: S.loadErr ? S.loadErr.n + 1 : 1};
      keepFocus(document.body, drawBanner, '#reload-btn');
      if (!quiet && $('#banner').getBoundingClientRect().bottom < 80) toast('새로 불러오지 못했습니다. ' + S.loadErr.msg, true, {label: '다시 시도', fn: () => reload(false, true)});
    } finally {
      S.loading = false; btn.removeAttribute('aria-disabled'); btn.removeAttribute('aria-busy'); btn.innerHTML = html0; btn.style.width = btn.style.padding = '';
      say('');
      document.querySelectorAll('.gm-sync button').forEach((b) => { b.removeAttribute('aria-disabled'); b.textContent = 'Gmail 다시 읽기'; });
      document.querySelectorAll('.gm-sync .sub').forEach((b) => { b.innerHTML = gmSyncT(); });
    }
  }
  function showUi(on) { $('#login').hidden = on; $('.topbar').inert = !on; $('.skip').hidden = !on; $('#main').hidden = !on; $('#foot').hidden = !on; $('#hdr-actions').hidden = !on; $('#pnav').hidden = !on; if (!on) $('#banner').hidden = true; }
  // 첫 화면은 셋 중 하나: form 접속 코드 넣기 · wait 불러오는 중 · fail 코드는 맞는데 자료를 못 읽음
  let lastTry = null, lastFail = null, failN = 0;
  function loginView(v) { ['form', 'wait', 'fail'].forEach((k) => { $('#lg-' + k).hidden = k !== v; }); }
  function showLogin(msg) {
    showUi(false);
    loginView('form');
    const code = $('#lg-code');
    $('#lg-err').textContent = msg || '';
    if (msg) code.setAttribute('aria-invalid', 'true'); else code.removeAttribute('aria-invalid');
    const ep = store.get('lkp-endpoint') || CFG.endpoint || '';
    $('#lg-ep').value = ep;
    $('#lg-ep-wrap').hidden = !!CFG.endpoint && !store.get('lkp-endpoint');
    setTimeout(() => (($('#lg-ep-wrap').hidden || ep) ? code : $('#lg-ep')).focus(), 0);
  }
  async function enter(ep, code, remember) {
    if (!lastTry || lastTry[0] !== ep || lastTry[1] !== code) lastTry = [ep, code, remember];
    showUi(false); loginView('wait'); focusTo($('#lg-wait'));
    try {
      S.data = await fetchData(ep, code); S.loadedAt = Date.now(); S.loadErr = null; S.creds = {ep, code};
      if (remember) { store.set('lkp-code', code); if (ep !== CFG.endpoint) store.set('lkp-endpoint', ep); }
      cmLoad();
      showUi(true);
      renderAll();
    } catch (e) {
      if (e.auth) { showLogin(e.message); return; }
      failN = lastTry === lastFail ? failN + 1 : 1; lastFail = lastTry;
      $('#lg-fail-t').textContent = (failN > 1 ? `${new Date().toTimeString().slice(0, 5)}에 ${failN}번째로 시도했지만 안 됩니다. ` : '') + (e.message || String(e));
      $('#lg-sheet').hidden = !store.get('lkp-sheet'); if (store.get('lkp-sheet')) $('#lg-sheet').href = store.get('lkp-sheet');
      $('#lg-fail-d').textContent = e.detail || ''; $('#lg-fail-x').hidden = !e.detail; $('#lg-copy').dataset.text = `${e.message} ${e.detail || ''}`;
      loginView('fail'); $('#lg-retry').focus();
    }
  }
  $('#lg-retry').addEventListener('click', () => { if (lastTry) enter(...lastTry); });
  $('#lg-other').addEventListener('click', () => { showLogin(''); $('#lg-back').hidden = false; });
  $('#lg-back').addEventListener('click', () => { $('#lg-back').hidden = true; if (lastTry) enter(...lastTry); });
  $('#login-form').addEventListener('submit', (e) => {
    e.preventDefault();
    const ep = ($('#lg-ep').value.trim() || CFG.endpoint || '').trim(), code = $('#lg-code').value;
    if (!ep) { $('#lg-err').textContent = '데이터 주소를 넣어 주세요.'; return; }
    if (!code) { $('#lg-err').textContent = '접속 코드를 넣어 주세요.'; $('#lg-code').setAttribute('aria-invalid', 'true'); $('#lg-code').focus(); return; }
    enter(ep, code, $('#lg-remember').checked);
  });

  applyTheme();
  const savedCode = store.get('lkp-code'), savedEp = store.get('lkp-endpoint') || CFG.endpoint || '';
  if (savedCode && savedEp) enter(savedEp, savedCode, false); else showLogin('');
})();
