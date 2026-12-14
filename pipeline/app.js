// 화면. 판정은 pipeline.js(LKPipeline)가 하고, 여기서는 페이지를 그립니다.
// #/ 파이프라인 · #/b/<id> 바이어 상세 · #/followup 팔로우업 · #/check[/log|/report] 점검·보고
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

  const CIRC = ['①', '②', '③', '④', '⑤', '⑥', '⑦', '⑧'];
  const circ = (i) => `<span aria-hidden="true">${CIRC[i]}</span><span class="sr">${i + 1}단계 </span>`;
  const STATE = {
    done: {ko: '완료', g: '✓', tone: 'ok'}, now: {ko: '지금 할 일', g: '', tone: 'new'}, wait: {ko: '대기', g: '', tone: 'warn'},
    alt: {ko: '경로 전환', g: '↷', tone: 'warn'}, fail: {ko: '중단', g: '✕', tone: 'bad'}, skip: {ko: '해당 없음', g: '–', tone: ''}, todo: {ko: '아직', g: '', tone: ''}
  };
  const HOME_LIMIT = 5; // 첫 화면은 순위마다 5명만, 나머지는 순위별 목록 화면(#/list/<순위>)에서
  const EMPTY_F = {q: '', prio: '', product: '', stage: '', sheet: '', act: ''};
  const S = {data: null, creds: null, loadedAt: 0, loading: false, page: '', f: Object.assign({}, EMPTY_F), more: {}, memoOpen: {}, back: null, plist: '', lastIds: [], cm: null};

  // 같은 우선순위 안에서는 급한 일(회신 → 팔로우업 → 발송 승인 → 열람 …) → 김치전믹스 추천 → 점수 순
  const AI = Object.fromEntries(P.ACTIONS.map((a, i) => [a.k, i]));
  const rank = (a, b) => AI[a.c.action] - AI[b.c.action] || (b.prod.includes('kimchi') - a.prod.includes('kimchi')) ||
    ((b.score == null ? -1 : b.score) - (a.score == null ? -1 : a.score)) || a.company.localeCompare(b.company) || a.name.localeCompare(b.name);

  /* ---------- 작은 조각 ---------- */
  const gradeBadge = (g) => `<span class="grade grade-${g || 'none'}" title="${g ? g + '등급' : '미평가'}">${g || '–'}</span>`;
  const tierChip = (k) => `<span class="tier t-${k}">${esc(P.PRIORITY_BY[k].ko)}</span>`;
  const prodTags = (r) => (r.prod.length ? r.prod.slice().sort((a, b) => (b === 'kimchi') - (a === 'kimchi')).map((p) => (p === 'hold' ? '<span class="reqc">제품 보류</span>' : `<span class="tagc${p === 'kimchi' ? ' k' : ''}">${esc(P.PRODUCT_BY[p].ko)}</span>`)).join('') : '<span class="reqc">품목 미지정</span>');
  const buyerHref = (id) => '#/b/' + encodeURIComponent(id);
  const nameLink = (r) => `<a class="link" href="${buyerHref(r.id)}" data-act="go">${esc(r.name || r.company + ' (담당자 찾기 전)')}</a>`;
  const rowLink = (r) => (S.data.spreadsheet.url && r.gid != null ? `${S.data.spreadsheet.url}#gid=${r.gid}&range=A${r.row}` : '');
  const liLink = (r, label) => (r.liKey ? `<a class="btn btn-sm" href="${esc(r.linkedin)}" target="_blank" rel="noopener noreferrer">${label || 'LinkedIn'} ↗</a>` : '');
  const copyline = (v) => `<span class="copyline"><span class="val">${esc(v)}</span><button class="copy" data-act="copy" data-text="${esc(v)}">복사</button></span>`;
  const glyph = (s, i) => STATE[s.state].g || String(i + 1);
  // 시트 지침 번호(지침 8-2 등)는 팀 내부 참조라 화면 문구에서는 뺍니다
  const noRef = (t) => String(t || '').replace(/\s*[(（]?(?:시트 |메시지 )?지침\s*\d+(?:[-–.]\d+)*[)）]?/g, '');
  const stageTip = (s, i) => `${i + 1}. ${P.STAGES[i].ko} — ${STATE[s.state].ko}${s.text ? ': ' + noRef(s.text) : ''}`;
  const curStage = (r) => r.stages[r.cur];

  function track(r, big) {
    const items = r.stages.map((s, i) => `<li class="s-${s.state}${i === r.cur ? ' cur' : ''}" data-tip="${esc(stageTip(s, i))}"><i class="nd" aria-hidden="true">${glyph(s, i)}</i>${big ? `<span>${esc(P.STAGES[i].ko)}</span><span class="st">${esc(STATE[s.state].ko)}</span>` : ''}</li>`).join('');
    return big ? `<ol class="trk big" aria-label="발굴 사이클 진행">${items}</ol>` : `<ol class="trk" aria-hidden="true">${items}</ol>`;
  }
  const curText = (r) => { const s = curStage(r); return `<span class="prog-t s-${s.state}"><b><i class="stn" aria-hidden="true">${r.cur + 1}</i><span class="sr">${r.cur + 1}단계 </span>${esc(P.STAGES[r.cur].ko)}</b><span>${esc(noRef(s.text) || STATE[s.state].ko)}</span></span>`; };
  const dueBadge = (fu) => {
    if (!fu || !fu.win) return '<span class="due">2차 이후</span>';
    const w = P.md2(fu.win.from) + '~' + P.md2(fu.win.to);
    if (fu.state === 'overdue') return `<span class="due due-bad">기간 지남 · ${w}</span>`;
    if (fu.state === 'open') return `<span class="due due-warn">지금 · ${w}</span>`;
    return `<span class="due">D-${fu.dleft} · ${w}</span>`;
  };
  const legendHtml = () => `<div class="lg" aria-label="단계 표시">${['done', 'now', 'wait', 'alt', 'fail', 'skip'].map((k) => `<span><i class="nd s-${k}" aria-hidden="true">${STATE[k].g}</i>${STATE[k].ko}</span>`).join('')}<span class="lg-k"><i aria-hidden="true"></i>현재 C/L 제품</span></div>`;

  /* ---------- 페이지 전환 ---------- */
  function renderAll() {
    const d = S.data, btn = $('#open-sheet'), ban = bannerHtml();
    btn.hidden = !d.spreadsheet.url;
    if (d.spreadsheet.url) btn.href = d.spreadsheet.url;
    $('#banner').innerHTML = ban; $('#banner').hidden = !ban;
    $('#reload-btn').title = `시트와 Gmail을 새로 불러옵니다 · 마지막 ${d.fetchedAt || '—'} (10분마다 자동)`;
    route();
  }
  // 파이프라인 필터를 주소에: #/?stage=mail&prio=p1&q=… (새로고침·공유해도 같은 목록)
  const SORTS = [['', '추천순'], ['score', '점수 높은 순'], ['sent', '최근 발송 순'], ['country', '나라순']];
  function fFromQs(qs) {
    const u = new URLSearchParams(qs), f = Object.assign({}, EMPTY_F);
    Object.keys(EMPTY_F).forEach((k) => { if (u.get(k)) f[k] = u.get(k); });
    S.sort = SORTS.some(([k]) => k === u.get('sort')) ? u.get('sort') : '';
    return f;
  }
  function syncUrl() {
    if (S.page !== 'home') return;
    const u = new URLSearchParams();
    Object.keys(EMPTY_F).forEach((k) => { if (S.f[k]) u.set(k, S.f[k]); });
    if (S.sort) u.set('sort', S.sort);
    const to = '#/' + (u.toString() ? '?' + u.toString() : '');
    if (location.hash !== to) history.replaceState(null, '', to);
  }
  function route() {
    if (!S.data) return;
    const raw = location.hash.replace(/^#\/?/, ''), qi = raw.indexOf('?');
    const parts = (qi < 0 ? raw : raw.slice(0, qi)).split('/');
    const page = parts[0], arg = parts.slice(1).join('/');
    if (!page && qi >= 0) S.f = fFromQs(raw.slice(qi + 1));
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
      ['followup', '#/followup', '팔로우업', k.fuDue ? `<span class="count bad">${fmt(k.fuDue)}</span>` : k.fuWait ? `<span class="count">${fmt(k.fuWait)}</span>` : ''],
      ['discover', '#/discover', '바이어 발굴', (() => { const n = discoveredRows().length + (d.candidates || []).filter((c) => !/옮김|이미/.test(c.status)).length; return n ? `<span class="count">${fmt(n)}</span>` : ''; })()],
      ['sial', '#/sial', 'SIAL 2026', ''],
      ['check', '#/check', '데이터 점검', issues ? `<span class="count warn">${fmt(issues)}</span>` : '']];
    const KEYS = {today: 'h', report: 'r', home: 'p', followup: 'f', discover: 'd', check: 'c'};
    const navA = ([key, href, label, badge], i) => `<a href="${href}"${i >= 4 ? ' class="pn-x"' : ''}${KEYS[key] ? ` aria-keyshortcuts="g ${KEYS[key]}" title="단축키 G 다음 ${KEYS[key].toUpperCase()}"` : ''}${p === key || ((p === 'buyer' || p === 'plist') && key === 'home') ? ' aria-current="page"' : ''}>${label}${badge}</a>`;
    // 좁은 화면: 앞 4개 + 더보기(나머지 3개, 배지가 있으면 점 표시)
    const rest = nav.slice(4), restOn = rest.some(([key]) => key === p), restBadge = rest.some((x) => x[3]);
    $('#pnav').innerHTML = nav.map(navA).join('') + `<details class="pn-more"><summary${restOn ? ' class="on"' : ''}>더보기${restBadge ? '<i class="pn-dot" aria-hidden="true"></i><span class="sr">, 알림 있음</span>' : ''}${restOn ? '<span class="sr">, 현재 페이지 포함</span>' : ''}</summary><div class="pn-pop">${rest.map((x, i) => navA(x, 0).replace('<a ', '<a data-i="' + i + '" ')).join('')}</div></details>`;
    renderFoot();
    const TITLES = {today: '홈', report: '주간 리포트', home: '파이프라인', plist: '바이어 목록', buyer: '바이어', followup: '팔로우업', discover: '바이어 발굴', sial: 'SIAL 2026', check: '데이터 점검'};
    document.title = (TITLES[p] ? TITLES[p] + ' · ' : '') + '락토코리아 바이어 파이프라인';
    const pn = $('#pnav'), cur = pn.querySelector('[aria-current]');
    if (cur && pn.scrollWidth > pn.clientWidth) pn.scrollLeft = cur.offsetLeft - (pn.clientWidth - cur.offsetWidth) / 2;
    return prev;
  }

  /* ---------- 파이프라인 (첫 화면) ---------- */
  function renderHome() {
    const from = setPage('home');
    const d = S.data, s = d.summary, k = s.kpi;
    const vOther = k.valid - s.matrix[0].n - s.matrix[1].n; // 유효하지만 C등급·미평가·거래 의사 없음 등
    const hm = (t) => String(t || '').split(' ')[1] || '—';
    const ready = d.rows.filter((r) => r.canSend), dr = ready.filter((r) => r.draft).length, q = d.gmailOk && d.gmail ? d.gmail.quota : null;
    const meta = [`시트 ${esc(hm(d.fetchedAt))} 기준`, d.gmailOk ? `Gmail ${esc(hm(d.gmail.checkedAt))} 대조` : 'Gmail 미연동', q != null ? `남은 발송 한도 ${fmt(q)}` : ''].filter(Boolean).join(' · ');
    const note = [dr ? `<a class="link" href="#/a/send">임시보관함 초안 ${fmt(dr)}건 · 아직 안 보냄</a>` : '', k.sheetOnly ? `<a class="link" href="#/check">시트·Gmail 불일치 ${fmt(k.sheetOnly)}명</a>` : ''].filter(Boolean).join('');
    $('#main').innerHTML = `<header class="ph" aria-labelledby="ph-h"><div><h1 id="ph-h">파이프라인</h1><p class="ph-meta">${meta}</p>${note ? `<p class="ph-note">${note}</p>` : ''}</div>
        ${d.gmailOk ? `<div class="ph-act"><button class="btn btn-primary" data-act="compose-bulk"${ready.length ? '' : ' disabled title="지금 보낼 바이어가 없습니다"'}>${icon('send')}콜드메일 보내기<span class="bn">${fmt(ready.length)}</span></button></div>` : ''}</header>
      <section class="blk" aria-labelledby="h-cyc"><div class="blk-h"><h2 id="h-cyc">발굴 사이클</h2></div><div id="cyc"></div></section>
      <section class="blk" aria-labelledby="h-mx"><details class="mxd" id="mxd"${store.get('lkp-mx') ? ' open' : ''}><summary><span class="mxd-ic">${icon('chev')}</span><h2 id="h-mx">우선순위 × 추천 품목</h2><span class="mxd-s">유효 바이어 ${fmt(k.valid)}명 · 1순위 ${fmt(s.matrix[0].n)} · 2순위 ${fmt(s.matrix[1].n)}${vOther > 0 ? ` · 기타 ${fmt(vOther)}` : ''}</span></summary><div id="mx"></div></details></section>
      <section class="blk" id="list-blk" aria-labelledby="h-list"><div class="blk-h"><h2 id="h-list">바이어별 진행</h2></div>
        ${toolbarHtml()}<div class="resbar"><div class="chips" id="fchips" aria-live="polite"></div><div class="rb-r"><details class="lgd-d"><summary>${icon('chev')}표시 설명</summary>${legendHtml()}</details><button class="btn btn-sm" data-act="csv">CSV 내보내기</button></div></div><div id="plist"></div></section>`;
    bindToolbar();
    $('#mxd').addEventListener('toggle', (e) => store.set('lkp-mx', e.target.open ? '1' : ''));
    refreshHome();
    restoreY(from, 'home');
  }
  /* ---------- 홈 (#/home) · 발굴 리포트 (#/report) ---------- */
  const ACT_IC = {reply: 'chat', followup: 'repeat', bounce: 'mail', send: 'send', reveal: 'mail', linkedin: 'linkedin', recheck: 'check', verify: 'check', evaluate: 'star', replace: 'users', wait: 'clock', hold: 'pause'};
  // 할 일을 누르면 갈 곳: 팔로우업 화면, 또는 파이프라인 목록을 그 단계로 거른 주소(#/s/<단계>)
  const ACT_HREF = {followup: '#/followup'};
  const ACT_STAGE = {send: 'mail', reveal: 'email', recheck: 'email', linkedin: 'linkedin', verify: 'verify', replace: 'verify', evaluate: 'grade'};
  const ACT_GROUP = [['bad', '바로 처리'], ['warn', '승인 후 진행'], ['new', '여유 있을 때']];
  const DOW = ['일', '월', '화', '수', '목', '금', '토'];
  const actHref = (k) => ACT_HREF[k] || `#/a/${k}`;
  const md = (key) => { const [, mo, da] = String(key).split('-').map(Number); return mo ? `${mo}월 ${da}일` : ''; };
  // 할 일 줄의 짧은 설명: 규칙 문장 대신 그 일에 필요한 숫자·조건만 (전체 지침은 마우스를 올리면)
  function actMeta(a, m) {
    const fu = m.d.rows.filter((r) => r.c.action === 'followup'), st = (n) => fu.filter((r) => r.c.fu && r.c.fu.step === n).length;
    switch (a.k) {
      case 'reply': return '답장 초안 작성';
      case 'followup': return [1, 2].filter((n) => st(n)).map((n) => `${n}차 ${fmt(st(n))}`).join(' · ') || '보낼 차례 확인';
      case 'bounce': return '발송 중지 · 연락처 재확인';
      case 'send': return '재직·이메일 확인 완료';
      case 'reveal': return `Apollo 크레딧 ${fmt(a.n)} 필요`;
      case 'linkedin': return '쓸 수 있는 이메일 없음 · 직접 신청';
      case 'recheck': return '확인 안 된 주소 · 발송 보류';
      case 'verify': return 'Apollo ↔ LinkedIn 재직 대조';
      case 'evaluate': return '100점 기준 등급';
      case 'replace': return '같은 회사 새 담당자';
      default: return '';
    }
  }
  const hintOf = (a) => noRef(a.hint);
  // 홈·리포트가 같이 쓰는 재료 (숫자는 모두 S.data 에서 — 새로 불러오는 것 없음)
  function homeModel() {
    const d = S.data, s = d.summary, k = s.kpi;
    const [y, mo, da] = String(d.today || '').split('-').map(Number);
    const dow = y ? DOW[new Date(y, mo - 1, da).getDay()] : '';
    const acts = s.actions.filter((a) => a.n && ['bad', 'warn', 'new'].includes(a.tone));
    const n = (t) => acts.filter((a) => a.tone === t).reduce((x, a) => x + a.n, 0);
    const time = String(d.fetchedAt || '').split(' ')[1] || '';
    const dateLine = `${y ? `${mo}월 ${da}일 ${dow}요일` : '오늘'}${time ? ` · 시트 ${esc(time)} 기준` : ''}`;
    // 퍼널: 앞 단계 대비 비율. 병목 = 마지막(회신) 단계를 뺀 곳 중 가장 낮은 전환, 70% 미만일 때만
    // 단계는 발굴 사이클과 같은 순서·번호 (①②③④⑥⑧). 앞 단계의 부분집합으로 세어 단조 감소
    const ab = (r) => r.grade === 'A' || r.grade === 'B';
    const v = d.rows.filter((r) => r.c.pk === 'verified'), g = v.filter(ab), e = g.filter((r) => r.valid), sn = e.filter((r) => r.c.sent);
    const steps = [[0, d.rows.length], [1, v.length], [2, g.length], [3, e.length], [5, sn.length], [7, sn.filter((r) => P.REPLY_SALES.includes(r.c.sales)).length]];
    const fn = steps.map(([si, value], i, arr) => ({si, label: `${CIRC[si]} ${P.STAGES[si].ko}`, value, cv: i ? pct(value, arr[i - 1][1]) : null}));
    let neck = -1; fn.forEach((f, i) => { if (i && i < fn.length - 1 && (neck < 0 || f.cv < fn[neck].cv)) neck = i; });
    if (neck > 0 && fn[neck].cv >= 70) neck = -1;
    const sendN = (s.actions.find((a) => a.k === 'send') || {n: 0}).n;
    const rest = s.actions.filter((a) => a.n && !a.tone && !['wait', 'hold'].includes(a.k));
    return {d, s, k, acts, rest, todo: n('bad') + n('warn') + n('new'), nBad: n('bad'), nWarn: n('warn'), dateLine, fn, neck, sendN};
  }
  const sendBtn = (m) => {
    const why = !m.d.gmailOk ? 'Gmail 연결 후 보낼 수 있습니다' : !m.k.canSend ? '지금 보낼 바이어가 없습니다' : '';
    return `<button class="btn btn-primary" data-act="compose-bulk"${why ? ` disabled title="${why}"` : ''}>${icon('send')}콜드메일 보내기<span class="bn">${fmt(m.k.canSend)}</span></button>`;
  };
  function queueHtml(m) {
    const g = ACT_GROUP.map(([tone, title]) => {
      const items = m.acts.filter((a) => a.tone === tone);
      if (!items.length) return '';
      return `<div class="qg t-${tone}"><h3 class="qg-h"><span class="dot" aria-hidden="true"></span>${esc(title)}<span class="cnt">${fmt(items.reduce((x, a) => x + a.n, 0))}</span></h3>
        ${items.map((a) => `<a class="qr" href="${actHref(a.k)}" data-tip="${esc(hintOf(a))}">${icon(ACT_IC[a.k] || 'clock')}
        <span class="qr-t"><b>${esc(a.ko)}</b><span>${esc(actMeta(a, m))}</span><span class="qr-h">${esc(hintOf(a))}</span></span>
        <span class="qr-n">${fmt(a.n)}<small>명</small></span>${icon('chev')}</a>`).join('')}</div>`;
    }).join('');
    const row = (a) => `<a class="qr" href="${actHref(a.k)}" data-tip="${esc(hintOf(a))}">${icon(ACT_IC[a.k] || 'clock')}
        <span class="qr-t"><b>${esc(a.ko)}</b><span>${esc(actMeta(a, m))}</span><span class="qr-h">${esc(hintOf(a))}</span></span>
        <span class="qr-n">${fmt(a.n)}<small>명</small></span>${icon('chev')}</a>`;
    const restN = m.rest.reduce((x, a) => x + a.n, 0);
    const rest = m.rest.length ? `<details class="qg qg-rest"${store.get('lkp-rest') ? ' open' : ''}><summary class="qg-h"><span class="mxd-ic">${icon('chev')}</span>진행 중 · 검증·평가<span class="cnt">${fmt(restN)}</span></summary>${m.rest.map(row).join('')}</details>` : '';
    return (g || '<p class="nil">오늘 처리할 일이 없습니다 · <a class="link" href="#/discover">바이어 발굴로</a></p>') + rest;
  }
  // 홈 팔로우업 목록: 상태는 팔로우업 화면과 같은 기준(기간 지남 · 지금 · 예정)
  const FU_ORD = {overdue: 0, open: 1, upcoming: 2, done: 3};
  function fuBadge(r) {
    const fu = r.c.fu;
    if (!fu || !fu.win) return '<span class="bdg">2차 후 보류</span>';
    if (fu.state === 'overdue') return `<span class="bdg b-due">${fu.step}차 · 기간 지남</span>`;
    if (fu.state === 'open') return `<span class="bdg b-now">${fu.step}차 차례</span>`;
    return `<span class="bdg b-wait">회신 대기 · D-${fu.dleft}</span>`;
  }
  function fuListHtml(m, max) {
    const fus = m.s.followups.slice().sort((a, b) => FU_ORD[a.c.fu.state] - FU_ORD[b.c.fu.state] || (a.c.fu.win.from < b.c.fu.win.from ? -1 : 1)).slice(0, max);
    const why = (r) => (r.c.sales !== 'followup' || r.canFollow || !m.d.gmailOk ? '' : r.sentSrc !== 'gmail' ? 'Gmail 기록 없음' : r.addrDiff ? '주소 불일치' : '');
    return fus.length ? fus.map((r) => `<a class="fr" href="${buyerHref(r.id)}">
        <span class="fr-t"><span class="fr-n"><b translate="no">${esc(r.name)}</b>${why(r) ? `<span class="fr-w">${why(r)}</span>` : ''}</span><span class="fr-m"><span class="fr-e">발송 후 ${fmt(r.c.fu.bizSince)}영업일</span><span class="fr-c" translate="no">${esc(r.company)}</span></span></span>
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
  const HELPQ = '<button class="hq" type="button" data-act="help" aria-label="퍼널 계산 방법" title="계산 방법">?</button>';
  const secH = (id, title, right) => `<div class="sh"><h2 id="${id}">${title}</h2>${right || ''}</div>`;
  const moreLink = (href, label) => `<a class="lk" href="${href}">${label}${icon('chev')}</a>`;

  /* 홈 지표 카드: 값 + 직전 기간 대비 + 한 줄 근거 */
  // 직전 7일 대비 배지: 차이가 작거나 표본이 적으면 색 없이
  function weekTrend(m) {
    const days = sendDays(m, 14), wk = days.slice(7).reduce((a, x) => a + x.n, 0), pw = days.slice(0, 7).reduce((a, x) => a + x.n, 0), diff = wk - pw;
    const quiet = Math.abs(diff) <= 2 || pw < 10;
    const badge = diff ? `<span class="tb${quiet ? '' : diff > 0 ? ' up' : ' down'}" title="직전 7일 대비">${icon(diff > 0 ? 'up' : 'down')}${fmt(Math.abs(diff))}<span class="sr">건 직전 7일보다 ${diff > 0 ? '많음' : '적음'}</span></span>` : '<span class="tb" title="직전 7일 대비">±0</span>';
    const mx = Math.max(1, wk, pw), bar = (l, v) => `<span><span>${l}</span><i><b style="width:${(100 * v) / mx}%"></b></i></span>`;
    return {wk, pw, badge, today: days[13].n, viz: `<span class="wk2" aria-hidden="true">${bar('최근 7일', wk)}${bar('직전 7일', pw)}</span>`};
  }
  function scHtml(label, cards) {
    return `<div class="scs" role="list" aria-label="${label}">${cards.map((x) => `<${x.href ? `a href="${x.href}"` : 'div'} class="sc" role="listitem">
        <span class="sc-h"><span>${x.ic ? icon(x.ic) : ''}${x.l}</span>${x.badge || ''}</span>
        <span class="sc-v">${x.v}${x.small ? `<small>${x.small}</small>` : ''}</span>
        ${x.mtr ? `<span class="mtr" aria-hidden="true"><i style="width:${Math.min(100, x.mtr)}%"></i></span>` : ''}${x.viz || ''}<span class="sc-f">${String(x.f).split(' · ').map((t) => `<span class="seg">${t}</span>`).join('')}</span></${x.href ? 'a' : 'div'}>`).join('')}</div>`;
  }
  function statCards(m) {
    const k = m.k, q = m.d.gmail && m.d.gmail.quota, t = weekTrend(m);
    return scHtml('핵심 지표', [
      {ic: 'send', l: '최근 7일 발송', v: fmt(t.wk), small: '건', badge: t.badge, viz: t.viz, f: `직전 7일 ${fmt(t.pw)}건 · 누적 ${fmt(k.sent)}건`, href: '#/report'},
      {ic: 'chat', l: '회신율', v: pct(k.replied, k.sent), small: '%', mtr: pct(k.replied, k.sent), f: `발송 ${fmt(k.sent)}건 중 회신 ${fmt(k.replied)}건`, href: k.replied ? '#/a/reply' : ''},
      {ic: 'users', l: '유효 바이어', v: fmt(k.valid), small: `/ ${fmt(k.people)}명`, mtr: pct(k.valid, k.people), f: `등록 바이어의 ${pct(k.valid, k.people)}% · 발송 대기 ${fmt(m.sendN)}명`, href: m.sendN ? '#/a/send' : ''},
      {ic: 'mail', l: '남은 발송 한도', v: q != null ? fmt(q) : '—', small: q != null ? '명' : '', mtr: q ? pct(Math.min(m.sendN, q), q) : null, f: q != null ? (m.sendN ? `발송 대기 ${fmt(m.sendN)}명이 한도의 ${pct(Math.min(m.sendN, q), q)}% · 참조 포함` : '오늘 남은 수신자 수 · 참조 포함') : 'Gmail 연결 후 표시'}
    ]);
  }
  /* 발송 추이: 일별 막대 + 눈금. 기간은 14·30일 */
  function trendHtml(m, n, split) {
    const days = sendDays(m, n), mx = Math.max(2, ...days.map((x) => x.n)), top = Math.ceil(mx / 2) * 2;
    const total = days.reduce((a, x) => a + x.n, 0), best = days.reduce((a, x) => (x.n > a.n ? x : a), days[0]);
    const step = n <= 14 ? 3 : 7, lab = (x, i) => ((days.length - 1 - i) % step === 0 ? `${Number(x.key.slice(5, 7))}/${x.d}` : '');
    const w2 = days.slice(-7).reduce((a, x) => a + x.n, 0);
    const sum = split ? `<div class="tc-sum"><span><i class="k-cur" aria-hidden="true"></i>최근 7일 <b>${fmt(w2)}</b>건</span><span><i class="k-prev" aria-hidden="true"></i>직전 7일 <b>${fmt(total - w2)}</b>건</span></div>`
      : `<div class="tc-sum"><span><b>${fmt(total)}</b>건 발송</span><span>하루 최대 <b>${fmt(best.n)}</b>건${best.n ? ` · ${md(best.key)}` : ''}</span></div>`;
    return `${sum}
      <div class="sr"><table><caption>최근 ${n}일 일별 발송 수 (합계 ${total}건)</caption><thead><tr><th scope="col">날짜</th><th scope="col">발송</th></tr></thead><tbody>${days.map((x) => `<tr><th scope="row">${md(x.key)}</th><td>${x.n}건</td></tr>`).join('')}</tbody></table></div>
      <div class="tc" style="--n:${days.length}">
        <span class="tc-y" aria-hidden="true"><span>${top}</span><span>${top / 2}</span><span>0</span></span>
        <ol class="tc-b${split ? ' split' : ''}" aria-hidden="true">${days.map((x, i) => `<li class="${x.dow === 0 || x.dow === 6 ? 'we' : ''}${i === days.length - 1 ? ' today' : ''}${split && i < days.length - 7 ? ' prev' : ''}" title="${md(x.key)} · ${x.n}건"><i style="--h:${(100 * x.n) / top}%">${x.n ? `<b>${x.n}</b>` : ''}</i><span>${lab(x, i)}</span></li>`).join('')}</ol>
      </div>`;
  }
  /* 바이어 표 (shadcn data table 형식): 탭으로 거르고, 등급·발송일로 정렬 */
  const HT_TABS = [
    ['todo', '할 일', (m) => m.d.rows.filter((r) => { const a = P.ACTION_BY[r.c.action]; return a && a.tone; })],
    ['fu', '팔로우업', (m) => m.s.followups.slice()],
    ['reply', '회신', (m) => m.d.rows.filter((r) => P.REPLY_SALES.includes(r.c.sales))],
    ['sent', '발송', (m) => m.d.rows.filter((r) => r.c.sent)]
  ];
  const TONE_ORD = {bad: 0, warn: 1, new: 2, '': 3};
  function htRows(m) {
    const st = S.ht, tab = HT_TABS.find((t) => t[0] === st.tab) || HT_TABS[0];
    const list = tab[2](m), dir = st.dir === 'asc' ? 1 : -1;
    const by = {
      score: (a, b) => dir * ((a.score == null ? -1 : a.score) - (b.score == null ? -1 : b.score)),
      sent: (a, b) => dir * (sentKey(a) < sentKey(b) ? -1 : sentKey(a) > sentKey(b) ? 1 : 0),
      auto: (a, b) => (TONE_ORD[(P.ACTION_BY[a.c.action] || {}).tone || ''] - TONE_ORD[(P.ACTION_BY[b.c.action] || {}).tone || '']) || (sentKey(a) < sentKey(b) ? 1 : -1)
    };
    return list.sort((a, b) => by[st.sort](a, b) || rank(a, b));
  }
  function htHtml(m) {
    if (!S.ht) S.ht = {tab: 'todo', sort: 'auto', dir: 'desc'};
    const st = S.ht, counts = HT_TABS.map((t) => t[2](m).length);
    const rows = htRows(m), shown = rows.slice(0, 8);
    const th = (key, label, cls) => {
      const on = st.sort === key, aria = on ? (st.dir === 'asc' ? 'ascending' : 'descending') : 'none';
      return `<th scope="col" class="${cls || ''}" aria-sort="${aria}"><button type="button" class="th-s${on ? ' on' : ''}" data-ht-sort="${key}">${label}${icon(on && st.dir === 'asc' ? 'up' : 'down')}</button></th>`;
    };
    const stage = (r) => { const s = curStage(r); return `<span class="stg s-${s.state}"><i aria-hidden="true"></i>${esc(P.STAGES[r.cur].ko)}</span>`; };
    // 빨강은 반송·기간 지난 팔로우업만. 회신·팔로우업 차례는 강조색, 승인 대기는 노랑
    const nxTone = (r, a) => (a.k === 'bounce' || (a.k === 'followup' && r.c.fu && r.c.fu.state === 'overdue') ? 'bad' : a.tone === 'bad' ? 'new' : a.tone === 'warn' ? 'warn' : 'none');
    const next = (r) => { const a = P.ACTION_BY[r.c.action]; return a && a.k !== 'wait' && a.k !== 'hold' ? `<span class="bdg nx t-${nxTone(r, a)}">${esc(a.ko)}${a.k === 'followup' && r.c.fu && r.c.fu.state === 'overdue' ? '<span class="nx-x">&nbsp;· 기간 지남</span>' : ''}</span>` : `<span class="muted">${a ? esc(a.ko) : '—'}</span>`; };
    const sent = (r) => (r.c.sent ? `<time datetime="${esc(r.c.sent.date)}">${esc(md(r.c.sent.date))}</time>${r.c.fu ? `<small>발송 후 ${fmt(r.c.fu.bizSince)}영업일</small>` : ''}` : '<span class="muted">—</span>');
    const body = shown.length ? shown.map((r) => `<tr data-href="${buyerHref(r.id)}">
        <td class="c-who"><a href="${buyerHref(r.id)}" data-act="go"><b translate="no">${esc(r.name || '담당자 찾기 전')}</b><span translate="no">${esc(r.company)}</span></a></td>
        <td class="c-ct">${esc(r.country || '—')}</td>
        <td class="c-gr">${gradeBadge(r.grade)}<span class="mono">${r.score != null ? r.score + '점' : ''}</span></td>
        <td class="c-pr"><span class="tagrow">${prodTags(r)}</span></td>
        <td class="c-st">${stage(r)}</td>
        <td class="c-se">${sent(r)}</td>
        <td class="c-nx">${next(r)}</td></tr>`).join('')
      : `<tr><td colspan="7" class="ht-nil">${st.tab === 'reply' ? '아직 회신한 바이어가 없습니다.' : st.tab === 'fu' ? '팔로우업 차례인 바이어가 없습니다.' : '해당하는 바이어가 없습니다.'}</td></tr>`;
    const more = $('#ht-more');
    if (more) { more.href = st.tab === 'todo' ? '#/' : st.tab === 'fu' ? '#/followup' : st.tab === 'reply' ? '#/a/reply' : '#/?sort=sent'; more.firstChild.textContent = rows.length > shown.length ? `${fmt(rows.length)}명 모두 보기` : '파이프라인에서 보기'; }
    return `<div class="ht-bar"><div class="tabs" role="tablist" aria-label="바이어 표 보기">${HT_TABS.map((t, i) => `<button type="button" role="tab" id="ht-t-${t[0]}" aria-selected="${st.tab === t[0]}" aria-controls="ht-p" tabindex="${st.tab === t[0] ? 0 : -1}" data-ht-tab="${t[0]}">${t[1]}<span class="tn">${fmt(counts[i])}</span></button>`).join('')}</div></div>
      <div class="ht-w" id="ht-p" role="tabpanel" aria-labelledby="ht-t-${st.tab}"><table class="ht"><thead><tr><th scope="col" class="c-who">바이어</th><th scope="col" class="c-ct">나라</th>${th('score', '등급', 'c-gr')}<th scope="col" class="c-pr">추천 품목</th><th scope="col" class="c-st">현재 단계</th>${th('sent', '마지막 발송', 'c-se')}<th scope="col" class="c-nx">다음 할 일</th></tr></thead>
        <tbody>${body}</tbody></table></div>
      ${rows.length > shown.length ? `<p class="ht-f">${fmt(rows.length)}명 중 ${fmt(shown.length)}명</p>` : ''}`;
  }
  function bindHome(m) {
    const root = $('#ht'), tc = $('#tc');
    const redraw = () => { root.innerHTML = htHtml(m); };
    root.addEventListener('click', (e) => {
      const tb = e.target.closest('[data-ht-tab]'), sb = e.target.closest('[data-ht-sort]');
      if (tb) { S.ht = {tab: tb.dataset.htTab, sort: 'auto', dir: 'desc'}; redraw(); $(`#ht-t-${S.ht.tab}`).focus(); return; }
      if (sb) { const k = sb.dataset.htSort; S.ht.dir = S.ht.sort === k && S.ht.dir === 'desc' ? 'asc' : 'desc'; S.ht.sort = k; redraw(); $(`[data-ht-sort="${k}"]`).focus(); return; }
      const tr = e.target.closest('tr[data-href]');
      if (tr && !e.target.closest('a')) { S.back = {hash: curHash(), y: window.scrollY}; location.hash = tr.dataset.href; }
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

  function homeA(m) {
    const tcN = store.get('lkp-tc') === '30' ? 30 : 14;
    return `<header class="ph" aria-labelledby="ph-h">
        <div><h1 id="ph-h">오늘 할 일 <span class="ph-n">${fmt(m.todo)}</span></h1><p class="ph-meta">${m.dateLine}</p></div>
        <div class="ph-act">${sendBtn(m)}</div>
      </header>
      ${statCards(m)}
      <div class="hg">
        <section aria-labelledby="h-q">${secH('h-q', '유형별 할 일')}<div class="pnl">${queueHtml(m)}</div></section>
        <div class="hg-side">
          <section aria-labelledby="h-t">${secH('h-t', '발송 추이', `<div class="seg2" role="group" aria-label="기간">${[14, 30].map((n) => `<button type="button" data-tc="${n}" aria-pressed="${tcN === n}">${n}일</button>`).join('')}</div>`)}<div class="pnl pad" id="tc">${trendHtml(m, tcN)}</div></section>
          <section aria-labelledby="h-f">${secH('h-f', '팔로우업 일정', moreLink('#/followup', '전체'))}<div class="pnl">${fuListHtml(m, 4)}</div></section>
        </div>
      </div>
      <section aria-labelledby="h-ht">${secH('h-ht', '바이어', `<a class="lk" id="ht-more" href="#/">파이프라인에서 보기${icon('chev')}</a>`)}<div class="pnl" id="ht"></div></section>
      <div class="hg2">
        <section aria-labelledby="h-fn">${secH('h-fn', `발굴 퍼널<span class="dt-t">누적</span>${HELPQ}`)}<div class="pnl pad">${funnelHtml(m)}</div></section>
        <section aria-labelledby="h-mk">${secH('h-mk', '시장별 바이어<span class="dt-t">누적</span>', '<p class="lgd" aria-hidden="true"><span><i class="b-n"></i>전체</span><span><i class="b-ab"></i>A·B</span><span><i class="b-s"></i>발송</span></p>')}<div class="pnl pad">${marketsHtml(m, 6)}</div></section>
      </div>`;
  }

  // 최근 14일 발송 수 (시트·Gmail 발송일 기준)
  function sendDays(m, days) {
    const t = new Date(m.d.today + 'T00:00:00'), cnt = {};
    m.d.rows.forEach((r) => { const x = r.c && r.c.sent && r.c.sent.date; if (x) cnt[x] = (cnt[x] || 0) + 1; });
    const out = [];
    for (let i = days - 1; i >= 0; i--) {
      const dt = new Date(t); dt.setDate(t.getDate() - i);
      const key = `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}-${String(dt.getDate()).padStart(2, '0')}`;
      out.push({key, n: cnt[key] || 0, d: dt.getDate(), dow: dt.getDay()});
    }
    return out;
  }
  function funnelHtml(m) {
    const top = Math.max(1, m.fn[0] ? m.fn[0].value : 1), st = m.s.stages;
    const QUAL = {2: ['A·B', `평가 ${fmt(st[2].done)}명 중 A·B 등급만 셉니다`], 3: ['유효', 'A·B 중 유효 이메일을 확보한 바이어']};
    if (st[5] && m.fn[4] && st[5].done !== m.fn[4].value) QUAL[5] = m.k.bounced ? ['반송 포함', `반송 ${fmt(m.k.bounced)}건을 포함한 발송 수`] : ['기록 기준', '시트·Gmail 발송 기록 기준'];
    const rows = m.fn.map((f, i) => `<tr class="${i === m.neck ? 'neck' : ''}"><th scope="row"${QUAL[f.si] ? ` title="${esc(QUAL[f.si][1])}"` : ''}>${esc(P.STAGES[f.si].ko)}${QUAL[f.si] ? `<small>${QUAL[f.si][0]}<span class="sr"> — ${esc(QUAL[f.si][1])}</span></small>` : ''}</th>
        <td class="bar-c"><span class="fn-bar" aria-hidden="true"><i style="width:${Math.max(1, (100 * f.value) / top)}%"></i></span></td>
        <td class="num"><b>${fmt(f.value)}</b></td><td class="num fn-cv">${i ? `${f.cv}%` : '—'}</td></tr>`).join('');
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
    const quiet = Math.abs(diff) <= 2 || pw < 10;
    const delta = diff ? `<span class="dl${quiet ? '' : diff > 0 ? ' up' : ' down'}">${diff > 0 ? '+' : '−'}${fmt(Math.abs(diff))}<span class="sr"> 직전 7일보다 ${diff > 0 ? '증가' : '감소'}</span></span>` : '<span class="dl">±0</span>';
    return `<header class="ph" aria-labelledby="ph-h">
        <div><h1 id="ph-h">주간 리포트</h1><p class="ph-meta">${range} · 시트 ${esc(String(m.d.fetchedAt || '').split(' ')[1] || '—')} 기준</p>
          <p class="ph-sum">최근 7일 ${fmt(wk)}건 발송(직전 7일 ${fmt(pw)}건) · 회신 ${fmt(k.replied)}/${fmt(k.sent)}${m.fn[m.neck] ? ` · 병목 ${esc(m.fn[m.neck - 1].label.slice(2))} → ${esc(m.fn[m.neck].label.slice(2))}` : ''}</p></div>
        <div class="ph-act"><button class="btn" type="button" data-act="print">${icon('printer')}인쇄·PDF</button></div>
      </header>
      ${scHtml('주간 지표', [
        {ic: 'send', l: '최근 7일 발송', v: fmt(wk), small: '건', badge: weekTrend(m).badge, viz: weekTrend(m).viz, f: `직전 7일 ${fmt(pw)}건`},
        {ic: 'chat', l: '회신율', v: pct(k.replied, k.sent), small: '%', mtr: pct(k.replied, k.sent), f: `누적 발송 ${fmt(k.sent)}건 중 ${fmt(k.replied)}건`, href: k.replied ? '#/a/reply' : ''},
        {ic: 'users', l: '유효 바이어', v: fmt(k.valid), small: `/ ${fmt(k.people)}명`, mtr: pct(k.valid, k.people), f: `등록 바이어의 ${pct(k.valid, k.people)}%`},
        {ic: 'clock', l: '발송 대기', v: fmt(m.sendN), small: '명', mtr: pct(m.sendN, k.valid), f: `유효 바이어의 ${pct(m.sendN, k.valid)}% · 승인 후 발송`, href: m.sendN ? '#/a/send' : ''}])}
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
    renderHome();
    const blk = $('#list-blk');
    if (blk) requestAnimationFrame(() => blk.scrollIntoView({block: 'start'}));
  }
  // #/a/<할 일>: 홈 할 일 줄과 같은 사람들만 (할 일 숫자 = 목록 숫자)
  function renderAct(k) {
    if (!P.ACTION_BY[k]) { location.hash = '#/'; return; }
    S.f = Object.assign({}, EMPTY_F, {act: k});
    renderHome();
    const blk = $('#list-blk');
    if (blk) requestAnimationFrame(() => blk.scrollIntoView({block: 'start'}));
  }
  // 바이어 상세에서 돌아오면 목록을 보던 자리로, 다른 화면에서 오면 맨 위로
  const curHash = () => (location.hash && location.hash !== '#' ? location.hash : '#/');
  function restoreY(from, page) {
    if (from === 'buyer' && S.back && S.back.hash === curHash()) { const y = S.back.y; requestAnimationFrame(() => window.scrollTo(0, y)); }
    else if (from !== page) window.scrollTo(0, 0);
  }

  /* ---------- 순위별 바이어 목록 (#/list/<순위>) ---------- */
  function renderPrioList(k) {
    const p = P.PRIORITY_BY[k];
    if (!p) { location.hash = '#/'; return; }
    const prevList = S.plist;
    S.plist = k;
    const from = setPage('plist'), n = {};
    S.data.rows.forEach((r) => { n[r.prio] = (n[r.prio] || 0) + 1; });
    const tabs = P.PRIORITY.filter((x) => n[x.k]).map((x) => `<a href="#/list/${x.k}"${x.k === k ? ' aria-current="page"' : ''}>${esc(x.ko)} <span class="count">${fmt(n[x.k])}</span></a>`).join('');
    $('#main').innerHTML = `<nav class="crumb" aria-label="이동"><a class="btn btn-sm" href="#/">← 파이프라인</a><span class="spacer"></span><div class="segsm" role="group" aria-label="순위">${tabs}</div></nav>
      <section class="page-head"><div><h1 class="ph-tier">${tierChip(k)}${esc(p.title)}</h1><p class="lede">${esc(p.desc)}</p></div></section>
      <section class="blk" id="list-blk" aria-labelledby="h-list"><div class="blk-h"><h2 id="h-list">${hIcon('list')}바이어 목록</h2><p>행을 누르면 바이어 상세 페이지로 갑니다</p></div>
        ${toolbarHtml()}<div class="resbar"><div class="chips" id="fchips" aria-live="polite"></div><div class="rb-r"><details class="lgd-d"><summary>${icon('chev')}표시 설명</summary>${legendHtml()}</details><button class="btn btn-sm" data-act="csv">CSV 내보내기</button></div></div><div id="plist"></div></section>`;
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
    chart: '<path d="M4 20V10M10 20V4M16 20v-7M22 20H2"/>',
    printer: '<path d="M7 9V3.5h10V9"/><rect x="3" y="9" width="18" height="8" rx="2"/><path d="M7 14h10v6.5H7z"/>',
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
    if (S.page === 'plist') { syncToolbar(); renderList(); return; }
    if (S.page !== 'home') return;
    $('#cyc').innerHTML = cycleHtml();
    $('#mx').innerHTML = matrixHtml();
    syncToolbar();
    renderList();
  }

  function cycleHtml() {
    const d = S.data, s = d.summary, k = s.kpi, f = S.f, total = k.people || 1;
    const cells = s.stages.map((st, i) => {
      const tip = `${st.n}. ${st.ko} — ${noRef(st.desc)}. 지금 ${st.at}명 · 완료 ${st.done}명${st.stop ? ` · 이 단계에서 보류 ${st.stop}명` : ''}`;
      if (i === 0) {
        return `<div class="cy" data-tip="${esc(tip)}"><span class="cy-l"><i>1</i>${esc(st.ko)}</span><span class="cy-v${st.at ? '' : ' z'}">${fmt(st.at)}<small>지금</small></span>
          <span class="cy-s">전체 ${fmt(k.people)}명 · ${fmt(k.companies)}개사</span><span class="cy-bar" aria-hidden="true"><i style="width:${pct(st.done, total)}%"></i></span><span class="cy-d">완료 ${fmt(st.done)}명</span></div>`;
      }
      // 큰 숫자(지금) = 처리 중 + 대기. 둘 다 있을 때만 나눠 보여 줌
      const parts = st.now && st.wait ? `처리 중 ${fmt(st.now)} · 대기 ${fmt(st.wait)}` : st.wait ? '회신·수락 대기' : st.at ? '처리 중' : '';
      const on = f.stage === st.k;
      return `<button class="cy${on ? ' on' : ''}" data-act="stage" data-k="${st.k}" aria-pressed="${on}" data-tip="${esc(tip)}"><span class="cy-l"><i>${i + 1}</i>${esc(st.ko)}</span>
        <span class="cy-v${st.at ? '' : ' z'}">${fmt(st.at)}<small>지금</small></span><span class="cy-s">${esc(parts)}</span><span class="cy-bar" aria-hidden="true"><i style="width:${pct(st.done, total)}%"></i></span><span class="cy-d">완료 ${fmt(st.done)}명</span></button>`;
    }).join('');
    const on = f.prio === 'hold';
    const hold = `<button class="cy cy-hold${on ? ' on' : ''}" data-act="prio" data-k="hold" aria-pressed="${on}" data-tip="${esc(P.PRIORITY_BY.hold.desc)}"><span class="cy-l"><i aria-hidden="true">${icon('pause')}</i>보류·중단</span>
      <span class="cy-v${k.hold ? '' : ' z'}">${fmt(k.hold)}</span><span class="cy-s">C등급·불일치·반송 등</span></button>`;
    return `<div class="cyc">${cells}${hold}</div>`;
  }

  function matrixHtml() {
    const s = S.data.summary, f = S.f, cols = s.pcols;
    const lab = (c) => (c === 'none' ? '미지정' : P.PRODUCT_BY[c].ko);
    const max = Math.max(1, ...s.matrix.flatMap((p) => cols.map((c) => p.cells[c])));
    const head = `<tr><th scope="col">우선순위</th>${cols.map((c) => `<th scope="col">${esc(lab(c))}${c === 'kimchi' ? '<small>현재 C/L 제품</small>' : ''}</th>`).join('')}<th scope="col">합계</th></tr>`;
    const body = s.matrix.map((p) => {
      const cells = cols.map((c) => {
        const n = p.cells[c];
        if (!n) return '<td><span class="zero">–</span></td>';
        const on = f.prio === p.k && f.product === c;
        return `<td><button class="mxc${p.k === 'hold' ? ' hold' : ''}${on ? ' on' : ''}" style="--a:${Math.round(8 + (52 * n) / max)}%" data-act="mx" data-p="${p.k}" data-c="${c}" aria-pressed="${on}" aria-label="${esc(`${p.ko} ${lab(c)} ${n}명`)}">${fmt(n)}</button></td>`;
      }).join('');
      return `<tr class="${f.prio === p.k && !f.product ? 'on' : ''}"><th scope="row"><button class="tier-btn" data-act="prio" data-k="${p.k}" data-tip="${esc(p.desc)}">${tierChip(p.k)}<span><b>${esc(p.title)}</b></span></button></th>${cells}<td class="tot">${fmt(p.n)}</td></tr>`;
    }).join('');
    return `<div class="mxw"><table class="mx"><thead>${head}</thead><tbody>${body}</tbody></table></div>
      <p class="mx-foot">유효 = 재직·이메일 Verified · 합계는 사람 수, 추천 품목이 여러 개면 칸마다 셉니다<span class="mx-swipe"> · 표를 옆으로 밀면 품목이 더 있습니다</span></p>`;
  }

  function toolbarHtml() {
    const d = S.data, f = S.f;
    const opt = (v, label, cur) => `<option value="${esc(v)}"${v === cur ? ' selected' : ''}>${esc(label)}</option>`;
    return `<div class="toolbar">
      <div class="search"><input type="search" id="f-q" placeholder="회사·바이어·직책·국가·이메일 검색" value="${esc(f.q)}" aria-label="검색"></div>
      <button type="button" class="btn ft-tg" id="ft-tg" aria-expanded="false" aria-controls="ft-more">필터<span class="bn" id="ft-n" hidden></span></button>
      <div class="ft-more" id="ft-more">
      <select id="f-prod" aria-label="추천 품목">${[['', '모든 품목']].concat(P.PRODUCTS.map((p) => [p.k, p.ko])).map(([v, l]) => opt(v, l, f.product)).join('')}</select>
      <select id="f-stage" aria-label="현재 단계">${opt('', '모든 단계', f.stage)}${d.summary.stages.slice(1).map((st, i) => opt(st.k, `${CIRC[i + 1]} ${st.ko} (${st.at})`, f.stage)).join('')}</select>
      <select id="f-sheet" aria-label="시트">${opt('', '모든 시트', f.sheet)}${d.sheets.map((s) => opt(s.name, `${s.label} (${s.count})`, f.sheet)).join('')}</select>
      <select id="f-act" aria-label="할 일">${opt('', '모든 할 일', f.act)}${d.summary.actions.filter((a) => a.n && a.k !== 'hold').map((a) => opt(a.k, `${a.ko} (${a.n})`, f.act)).join('')}</select>
      <select id="f-sort" aria-label="정렬">${SORTS.map(([v, l]) => opt(v, l, S.sort || '')).join('')}</select></div></div>`;
  }
  function bindToolbar() {
    $('#f-q').addEventListener('input', (e) => { S.f.q = e.target.value.trim(); renderList(); });
    $('#f-stage').addEventListener('change', (e) => { S.f.stage = e.target.value; refreshHome(); });
    $('#f-sheet').addEventListener('change', (e) => { S.f.sheet = e.target.value; refreshHome(); });
    $('#f-sort').addEventListener('change', (e) => { S.sort = e.target.value; renderList(); });
    $('#f-act').addEventListener('change', (e) => { S.f.act = e.target.value; refreshHome(); });
    $('#f-prod').addEventListener('change', (e) => { S.f.product = e.target.value; refreshHome(); });
    $('#ft-tg').addEventListener('click', (e) => { const tb = e.currentTarget.closest('.toolbar'), on = !tb.classList.contains('open'); tb.classList.toggle('open', on); e.currentTarget.setAttribute('aria-expanded', on); });
  }
  const sentKey = (r) => (r.c.sent ? r.c.sent.date + ' ' + (r.c.sent.time || '') : '');
  const SORT_FN = {
    score: (a, b) => (b.score == null ? -1 : b.score) - (a.score == null ? -1 : a.score) || rank(a, b),
    sent: (a, b) => (sentKey(a) < sentKey(b) ? 1 : sentKey(a) > sentKey(b) ? -1 : rank(a, b)),
    country: (a, b) => String(a.country).localeCompare(String(b.country)) || rank(a, b)
  };
  function syncToolbar() {
    const f = S.f;
    $('#f-prod').value = f.product;
    const fn = ['product', 'stage', 'sheet', 'act'].filter((k) => f[k]).length, ftn = $('#ft-n');
    if (ftn) { ftn.hidden = !fn; ftn.textContent = fn; }
    $('#f-stage').value = f.stage;
    $('#f-sheet').value = f.sheet;
    $('#f-act').value = f.act;
    if (document.activeElement !== $('#f-q')) $('#f-q').value = f.q;
  }

  function filtered() {
    const f = S.f, q = f.q.toLowerCase(), solo = S.page === 'plist' ? S.plist : '';
    return S.data.rows.filter((r) => (solo ? r.prio === solo : !f.prio || r.prio === f.prio) && (!f.sheet || r.sheet === f.sheet) &&
      (!f.product || (f.product === 'none' ? !r.prod.some((p) => p !== 'hold') : r.prod.includes(f.product))) &&
      (!f.stage || (P.STAGES[r.cur].k === f.stage && (f.prio === 'hold' || r.prio !== 'hold'))) && (!f.act || r.c.action === f.act) &&
      (!q || [r.name, r.company, r.title, r.countryRaw, r.email, r.intro, r.handles, r.recommend].join(' ').toLowerCase().includes(q)));
  }
  const FLABEL = {
    q: (v) => '“' + v + '”', prio: (v) => P.PRIORITY_BY[v].ko + ' · ' + P.PRIORITY_BY[v].title,
    product: (v) => (v === 'none' ? '품목 미지정' : P.PRODUCT_BY[v].ko),
    stage: (v) => { const i = P.STAGES.findIndex((s) => s.k === v); return '현재 단계 ' + CIRC[i] + ' ' + P.STAGES[i].ko; },
    sheet: (v) => P.shortLabel(v), act: (v) => '할 일 · ' + (P.ACTION_BY[v] ? P.ACTION_BY[v].ko : v)
  };
  function renderList() {
    if (S.page !== 'home' && S.page !== 'plist') return;
    const solo = S.page === 'plist' ? S.plist : '';
    const f = S.f, list = filtered().sort(SORT_FN[S.sort] || rank);
    S.lastIds = list.map((r) => r.id);
    const active = Object.keys(EMPTY_F).filter((k) => f[k] && !(solo && k === 'prio'));
    $('#fchips').innerHTML = `<b>${fmt(list.length)}명</b>` + (active.length
      ? active.map((k) => `<button class="fchip" data-act="clear" data-k="${k}" aria-label="필터 해제: ${esc(FLABEL[k](f[k]))}">${esc(FLABEL[k](f[k]))}<b>×</b></button>`).join('') + (active.length > 1 ? '<button class="fchip" data-act="clear" data-k="*">모두 지우기<b>×</b></button>' : '')
      : '<span class="muted">필터 없음</span>');
    const groups = P.PRIORITY.filter((p) => !solo || p.k === solo).map((p) => {
      const rows = list.filter((r) => r.prio === p.k);
      if (!rows.length) return '';
      const shown = solo ? rows : rows.slice(0, HOME_LIMIT);
      const head = `${tierChip(p.k)}<h3>${esc(p.title)}</h3><span class="n">${fmt(rows.length)}<small>명</small></span>`;
      const body = shown.map(rowHtml).join('') + (!solo && rows.length > HOME_LIMIT ? `<a class="more" href="#/list/${p.k}">${esc(p.ko)} ${fmt(rows.length)}명 모두 보기<span aria-hidden="true"> →</span></a>` : '');
      if (solo) return `<section class="grp t-${p.k}">${body}</section>`;
      if (p.k === 'hold' && f.prio !== 'hold') return `<details class="grp t-hold" data-grp="hold"${S.more.holdOpen || f.act || !list.some((r) => r.prio !== 'hold') ? ' open' : ''}><summary class="grp-h">${head}</summary>${body}</details>`;
      return `<section class="grp t-${p.k}"><header class="grp-h">${head}</header>${body}</section>`;
    }).join('');
    $('#plist').innerHTML = groups ? `<div class="groups">${groups}</div>` : `<div class="empty"><b>조건에 맞는 바이어가 없습니다</b><span>필터를 하나씩 풀어 보세요</span><div class="chips">${active.map((k) => `<button class="fchip" data-act="clear" data-k="${k}">${esc(FLABEL[k](f[k]))}<b>×</b></button>`).join('')}</div><button class="btn btn-sm" data-act="clear" data-k="*">필터 모두 지우기</button></div>`;
    const hd = $('#plist details[data-grp="hold"]');
    if (hd) hd.addEventListener('toggle', () => { S.more.holdOpen = hd.open; });
    syncUrl();
  }
  const rowHtml = (r) => `<a class="brow" href="${buyerHref(r.id)}" data-act="go">
      <div class="who-w"><div class="who">${r.name ? `<strong>${esc(r.name)}</strong><span class="sub">${esc(r.title || '직책 미기재')}</span>` : '<strong class="muted">담당자 찾기 전</strong><span class="sub">회사만 등록 · 발굴 탭에서 담당자 찾기</span>'}<span class="co-l">${esc(r.company)} · ${esc(r.country)}</span></div></div>
      <div class="fit"><span class="fit-g">${gradeBadge(r.grade)}${r.score != null ? `<span class="mono muted">${r.score}점</span>` : ''}</span><span class="tagrow">${prodTags(r)}</span></div>
      <div class="prog">${track(r)}${curText(r)}</div><span class="chev">${icon('chev')}</span></a>`;

  /* ---------- 바이어 상세 ---------- */
  function renderBuyer(id) {
    setPage('buyer');
    const d = S.data, r = d.byId[id];
    if (!r) {
      $('#main').innerHTML = '<div class="empty"><b>바이어를 찾을 수 없습니다</b><span>시트에서 행이 옮겨졌거나 지워졌을 수 있습니다.</span><a class="btn btn-sm" href="#/">바이어 목록으로</a></div>';
      return;
    }
    const ids = S.lastIds.includes(id) ? S.lastIds : d.rows.slice().sort(rank).map((x) => x.id);
    const i = ids.indexOf(id), prev = ids[i - 1], next = ids[i + 1];
    const p = P.PRIORITY_BY[r.prio], link = rowLink(r);
    $('#main').innerHTML = `
      <nav class="crumb" aria-label="바이어 이동"><a class="btn btn-sm" href="${esc(S.back ? S.back.hash : '#/')}">← 바이어 목록</a><span class="spacer"></span>
        ${prev ? `<a class="btn btn-sm" href="${buyerHref(prev)}">‹ 이전</a>` : ''}<span class="mono muted">${i + 1} / ${ids.length}</span>${next ? `<a class="btn btn-sm" href="${buyerHref(next)}">다음 ›</a>` : ''}</nav>
      <section class="hero" aria-labelledby="b-name">
        <div class="hero-top">${tierChip(r.prio)}<b>${esc(p.title)}</b><span class="sub">${r.valid ? 'Apollo·LinkedIn 상호 검증 + 업무용 이메일 확보' : esc(p.desc)}</span></div>
        <h1 id="b-name">${esc(r.name || r.company)}</h1>
        <p class="hero-sub">${esc([r.title, r.company, r.countryRaw].filter(Boolean).join(' · '))}</p>
        <div class="tagrow">${gradeBadge(r.grade)}<span class="mono" style="font-size:13px">${r.grade ? r.grade + '등급' : '미평가'}${r.score != null ? ' · ' + r.score + '점' : ''}</span>${prodTags(r)}<span class="reqc">${esc(r.label)} · No.${esc(r.no)}</span></div>
        <div class="hero-act">${r.emailOk ? `<button class="btn btn-sm" data-act="copy" data-text="${esc(r.email)}">이메일 복사</button>` : ''}${r.name ? '' : `<a class="btn btn-sm" href="${liSearch(r.company)}" target="_blank" rel="noopener noreferrer">LinkedIn 회사 찾기 ↗</a>`}${liLink(r, 'LinkedIn 프로필')}${link ? `<a class="btn btn-sm" href="${esc(link)}" target="_blank" rel="noopener noreferrer">시트 행 열기 ↗</a>` : ''}</div>
        <div class="hero-trk">${track(r, true)}</div>
      </section>
      <div class="bd">
        <section class="card" aria-labelledby="h-tl"><h2 id="h-tl">발굴 사이클 진행 <span class="sub">지금 ${CIRC[r.cur]} ${esc(P.STAGES[r.cur].ko)}</span></h2><ol class="tl">${r.stages.map((s, j) => tlItem(r, s, j)).join('')}</ol></section>
        <aside class="stack">${sideHtml(r)}</aside>
      </div>`;
    window.scrollTo(0, 0);
    fitTeam();
    if (isUK(r.countryRaw) || isUK(r.country)) ukRegLoad(r.company, r.name.replace(/\(.*?\)/g, '').trim());
    const ta = $('#li-note');
    if (ta) {
      const upd = () => { const n = ta.value.length; $('#li-count').innerHTML = `<span class="${n > 300 ? 'due due-bad' : n > 200 ? 'due due-warn' : 'due'}">${n}/300자</span>${n > 200 ? ' 무료 계정은 200자로 제한될 수 있어요' : ''}`; };
      ta.addEventListener('input', upd); upd();
    }
  }

  function tlItem(r, s, i) {
    const st = P.STAGES[i], cur = i === r.cur, sv = STATE[s.state], ev = evidence(r, st.k);
    return `<li class="s-${s.state}${cur ? ' cur' : ''}"><i class="nd" aria-hidden="true">${glyph(s, i)}</i><div>
      <div class="tl-h"><h3><span class="tl-no">${i + 1}</span>${esc(st.ko)}</h3><span class="pill ${sv.tone}">${cur ? '현재 · ' : ''}${sv.ko}</span><span class="tl-ref">${esc(st.ref)}</span></div>
      <p class="tl-t">${esc(s.text || (s.state === 'todo' ? '앞 단계가 끝나면 진행합니다' : s.state === 'skip' ? '지금 경로에서는 거치지 않는 단계입니다' : st.desc))}</p>${ev ? `<p class="tl-ev">${ev}</p>` : ''}${stageTool(r, st.k, s, cur)}</div></li>`;
  }

  function evidence(r, k) {
    const v = (label, val) => `<b>${esc(label)}</b> ${esc(val || '빈 칸')}`;
    switch (k) {
      case 'find': return [v('시트', r.sheet), v('행', String(r.row)), r.process ? v('프로세스', r.process) : ''].filter(Boolean).join(' · ');
      case 'verify': return v('담당자 상태', r.person) + ' · ' + v('LinkedIn', r.liKey ? 'URL 있음' : '');
      case 'grade': return [v('등급', r.gradeRaw), v('점수', r.score == null ? '' : String(r.score)), v('추천 제품', r.recommend)].join(' · ');
      case 'email': return v('이메일 상태', r.mail) + ' · ' + v('주소', r.email);
      case 'linkedin': { const sh = S.data.sheets.find((x) => x.name === r.sheet); return sh && sh.idx.li != null ? v('1촌 열', r.liCell) : '<b>1촌 열</b> 이 시트에는 없음 (발송 이력 문구로만 확인)'; }
      case 'mail': {
        const g = r.gm, gtxt = !S.data.gmailOk ? '미연동' : g && g.sent ? '보낸편지함 ' + g.sent.length + '건' : r.draft ? '임시보관함 초안만 있음(발송 아님)' : '보낸 기록 없음';
        return v('발송 이력(시트)', r.history) + ' · ' + v('Gmail', gtxt);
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
          const dom = [r].concat(r.mates.map((id) => S.data.byId[id]).filter(Boolean)).map(discDomain).find(Boolean) || '';
          return box(`<b>할 일 — 이 회사 구매·수입 담당자 찾기</b><ul><li>Apollo 바이어 발굴에서 이 회사 사람을 찾아 ‘담당자 저장’ (0크레딧, 성 일부 가림)</li><li>이메일이 필요하면 ‘정보 열기’ (1크레딧, 승인 후)</li><li>또는 LinkedIn 회사 페이지 ‘직원’ 탭에서 찾아 시트에 이름·직책·LinkedIn 기록</li></ul>${coFindBtns(r.company, dom, false)}`);
        }
        return cur ? box(`<b>할 일 — LinkedIn 재직 교차 검증</b><ul><li>LinkedIn 현재 회사·직책이 Apollo 정보와 같은지 확인</li><li>시트 '담당자 상태'에 Verified · Mismatch · Left Company 기록 (정보가 엇갈리면 Pending(추가확인))</li><li>프로필이 비공개라 확인할 수 없으면 검증 완료로 처리하지 않음</li></ul>
          <div class="hero-act">${liLink(r, 'LinkedIn 프로필 열기') || '<span class="sub">프로필 URL이 없습니다. LinkedIn에서 이름·회사로 찾아 시트에 기록하세요.</span>'}</div>`) : '';
      case 'grade':
        return cur ? box(`<b>할 일 — 적합성 평가 (100점)</b><ul><li>A 80~100 · B 60~79 · C 59 이하</li><li>근거: 회사 소개, 취급 품목, 판매 채널</li><li>시트 '등급 · 점수 · 추천 제품' 기록</li></ul>
          <dl class="kv"><dt>회사 소개</dt><dd>${esc(r.intro || '—')}</dd><dt>취급 품목</dt><dd>${esc(r.handles || '—')}</dd></dl>`) : '';
      case 'email': {
        if (!cur || s.state !== 'now') return '';
        const cr = S.data.memo.credit;
        return box(`<b>할 일 — Apollo 이메일 열람 승인</b><ul><li>열람은 1명당 1크레딧, 사용자 승인 후 진행</li><li>결과를 시트 '이메일 상태'(Verified · Unverified · No email)와 주소 칸에 기록</li><li>메모 시트에 사용 크레딧과 잔여량 기록</li></ul>
          <p class="sub">메모 기준 잔여 ${cr ? `<b>${fmt(cr.left)}</b> (${esc(cr.date || '날짜 없음')})${cr.staleAfter ? ` — 그 뒤 열람 ${cr.staleAfter}회분이 기록되지 않아 실제 잔여는 더 적습니다` : ''}` : '기록 없음'}</p>`);
      }
      case 'linkedin': {
        if (!r.liKey || s.state === 'done') return '';
        if (cur) return box(`<b>할 일 — 1촌 신청</b>${liNoteHtml(r)}`);
        if (s.state === 'skip' || s.state === 'todo') return `<details class="more-d"><summary>1촌 신청 메시지 보기</summary>${liNoteHtml(r)}</details>`;
        return '';
      }
      case 'mail': {
        if (s.state === 'done' || (s.state === 'fail' && c.sent)) return gmailMailHtml(r);
        if (s.state !== 'now') return '';
        const why = sendBlocked(r);
        const act = why ? `<p class="sub">${esc(why)}</p>` : `<div class="hero-act"><button class="btn btn-primary btn-sm" type="button" data-act="compose-one" data-id="${esc(r.id)}">콜드메일 쓰기·보내기</button><span class="sub">Gmail 템플릿을 불러와 내용을 확인·수정한 뒤 보냅니다</span></div>`;
        return box(`<b>할 일 — 발송 전 확인 (지침 9-4)</b>${checklistHtml(r)}${act}${S.data.gmailOk ? '' : `<details class="more-d"><summary>콜드메일 원문 (지침 C/L)</summary>${coldMailHtml(r)}</details>`}`);
      }
      case 'followup': {
        // 회신이 없으면 기간·로드맵 없이 발송 사실과 팔로우업 버튼만, 회신이 오면 이 칸은 비우고 ⑧ 회신 대응에서 안내합니다
        const fu = c.fu;
        if (!fu || P.REPLY_SALES.includes(c.sales) || ['not_interested', 'dnc', 'bounced'].includes(c.sales)) return '';
        return box(`<dl class="kv"><dt>발송</dt><dd class="mono">${esc(c.sent.date)} ${esc(c.sent.time)} KST · 회신 없음</dd></dl>${cur ? fuActHtml(r) : ''}`);
      }
      case 'reply':
        return cur && s.state === 'now' ? box('<b>할 일 — 회신 대응</b><ul><li>회신 내용을 분석하고 후속 답변 초안 작성</li><li>가격·MOQ·독점·계약 조건은 회사 승인 없이 쓰지 않음 (지침 11-11)</li><li>시트 발송 이력에 상태(관심 · 샘플 요청 · 조건 협의 등) 기록</li></ul>') : '';
      default: return '';
    }
  }
  function failGuide(r, k) {
    const c = r.c;
    if (k === 'verify') return c.pk === 'left' ? '퇴사·이직 확인 — 기존 이력은 두고 같은 회사의 후임 구매 담당자를 찾습니다 (지침 10-3).' : '현재 업무 불일치 — 같은 회사의 실제 구매 담당자를 다시 찾습니다 (지침 10-3).';
    if (k === 'grade') return 'C등급 — 보류합니다. 적합성이 높은 바이어에 먼저 집중합니다.';
    if (k === 'mail') return '반송 — 추가 발송을 멈추고 담당자·이메일을 다시 검증합니다 (지침 10-2).';
    if (k === 'linkedin') return '1촌 신청 거절 — 같은 사람에게 반복 신청하지 않습니다.';
    if (c.sales === 'dnc') return '수신 거부 — 즉시 영업을 멈추고 Do Not Contact로 관리합니다.';
    if (c.sales === 'not_interested') return '거래 의사 없음 — 영업을 끝내고 이력만 남깁니다.';
    return '2차 팔로우업 뒤에도 회신이 없어 영업 보류 — 추후 재검토합니다 (지침 10-2).';
  }
  function liNoteHtml(r) {
    return `<div class="msgbox"><textarea id="li-note" aria-label="1촌 신청 메시지">${esc(P.linkedinNote(r))}</textarea>
      <div class="msgbar"><span class="spacer" id="li-count"></span>${liLink(r, '프로필')}<button class="btn btn-sm" data-act="copy-note" data-id="${esc(r.id)}">메시지 복사</button></div>
      <p class="sub">지침 8-2 예시 문구에 이름·사업 분야만 넣었습니다. 신청 전에 기존 1촌·신청 대기·메시지 이력을 확인하고, 신청은 LinkedIn에서 직접 합니다. 만난 적 없는 바이어에게 전시회에서 만났다고 쓰지 않습니다.</p></div>`;
  }
  function checklistHtml(r) {
    const ck = (v) => (v === true ? '<span class="ck y" aria-label="충족">✓</span>' : v === false ? '<span class="ck n" aria-label="미충족">✕</span>' : '<span class="ck q" aria-label="확인 필요">?</span>');
    return `<ul class="checks">${P.checklist(r).map((x) => `<li>${ck(x.ok)}<span>${esc(x.label)}<span class="d">${esc(x.detail)}</span></span></li>`).join('')}
      ${P.MANUAL_CHECKS.map((m) => `<li><span class="ck m" aria-label="눈으로 확인">G</span><span>${esc(m)}<span class="d">${S.data.gmailOk ? '보내기 창 미리보기에서 확인' : 'Gmail 초안에서 확인'}</span></span></li>`).join('')}</ul>
      <p class="sub">이메일 검증 완료는 수신 동의가 아닙니다. 발송은 사용자가 승인한 대상·범위에서만 합니다.</p>`;
  }
  function coldMailHtml(r) {
    return `<div class="msgbar" style="margin-bottom:6px"><span class="spacer">제목·본문은 원문 그대로 씁니다</span><button class="btn btn-sm" data-act="copy" data-text="${esc(P.COLD_MAIL.subject)}">제목 복사</button><button class="btn btn-sm" data-act="copy" data-text="${esc(P.COLD_MAIL.body)}">본문 복사</button></div>
      <pre class="mail"><b>${esc(P.COLD_MAIL.subject)}</b>\n\n${esc(P.COLD_MAIL.body)}</pre>
      <p class="sub" style="margin-top:6px">받는 사람: ${r.emailOk ? esc(r.email) : '검증된 업무용 이메일'} · 참조: 지침 9-1 주소 · 첨부: 제품설명서·회사소개서 PDF 2종 · 명함·배너 이미지.</p>`;
  }

  function sideHtml(r) {
    const d = S.data, c = r.c, a = P.ACTION_BY[c.action];
    const next = `<div class="nextbox t-${a.tone || 'none'}"><span class="sub">다음 행동</span><b>${esc(a.ko)}</b><span>${esc(c.note)}</span>${r.canSend ? `<button class="btn btn-primary btn-sm" type="button" data-act="compose-one" data-id="${esc(r.id)}" style="justify-self:start;margin-top:6px">콜드메일 보내기</button>` : ''}${r.canFollow ? `<button class="btn btn-primary btn-sm" type="button" data-act="fu-one" data-id="${esc(r.id)}" style="justify-self:start;margin-top:6px">${r.fuStep}차 팔로우업 보내기</button>` : ''}${String(r.name || '').trim() ? '' : `<button class="btn btn-primary btn-sm" type="button" data-act="ad-for" data-co="${esc(r.company)}" data-dom="${esc(discDomain(r))}" style="justify-self:start;margin-top:6px">Apollo에서 이 회사 담당자 찾기</button>`}</div>`;
    const contact = `<section class="card"><h3>연락처</h3><dl class="kv">
      <dt>이메일</dt><dd>${r.emailOk ? copyline(r.email) : `<span class="muted">${esc(r.email || '없음')}</span>`}</dd>
      <dt>LinkedIn</dt><dd>${r.liKey ? `<span class="copyline"><a class="val" href="${esc(r.linkedin)}" target="_blank" rel="noopener noreferrer">${esc(r.liKey)}</a><button class="copy" data-act="copy" data-text="${esc(r.linkedin)}">복사</button></span>` : '<span class="muted">프로필 URL 없음</span>'}</dd>
      <dt>직책</dt><dd>${esc(r.title || '—')}</dd><dt>국가</dt><dd>${esc(r.countryRaw || '—')}</dd></dl></section>`;
    const company = `<section class="card"><h3>회사</h3><dl class="kv"><dt>회사</dt><dd>${esc(r.company)}</dd><dt>회사 소개</dt><dd>${esc(discIntro(r) || '—')}${discDate(r) ? `<div class="sub muted">${esc((DISC_SRC.find((x) => x[0] === discSrc(r)) || [0, '발굴'])[1])} · ${esc(discDate(r))} 저장</div>` : ''}</dd><dt>취급 품목</dt><dd>${esc(r.handles || '—')}</dd>
      <dt>추천 제품</dt><dd><span class="tagrow">${prodTags(r)}</span></dd></dl></section>`;
    // 회사 담당자: 같은 회사(회사 키) 행을 전화번호부처럼 · 가린 이름은 여기서 정보 열기
    const coRows = [r].concat(r.mates.map((id) => d.byId[id]).filter(Boolean));
    const team = coRows.filter((m) => String(m.name || '').trim()).sort(rank), dom = coRows.map(discDomain).find(Boolean) || '';
    // 지금 보는 담당자를 맨 위에. 목록이 왼쪽 진행 칸보다 길면 fitTeam 이 뒤쪽을 접고 ‘모두 보기’(#/team/<id>)를 보여 줍니다
    const side = team.filter((m) => m.id === r.id).concat(team.filter((m) => m.id !== r.id));
    const matesHtml = `<section class="card" id="team-card"><h3>회사 담당자${team.length ? ` ${team.length}명` : ''}</h3>${team.length ? `<ul class="pb pb-side">${side.map((m) => pbRow(m, r.id)).join('')}</ul>
      <a class="more team-more" href="#/team/${encodeURIComponent(r.id)}" hidden>담당자 ${team.length}명 모두 보기 →</a>` : '<p class="sub">아직 담당자가 없습니다. 구매·수입 담당자를 찾아 저장하면 이 회사 아래 전화번호부처럼 모입니다.</p>'}
      ${coFindBtns(r.company, dom, !team.length)}${team.length > 1 ? '<p class="sub">같은 회사에 짧은 기간 여러 번 연락하지 않도록 발송 간격을 확인합니다.</p>' : ''}</section>`;
    const memo = memoHits(r);
    const memoHtml = memo.length ? `<section class="card"><h3>메모 시트 기록 ${memo.length}건</h3><ul class="memo-l">${memo.slice(0, 6).map((e) => `<li><span><span class="due">${esc(e.date || '날짜 없음')}</span></span><span>${esc(e.text.length > 240 ? e.text.slice(0, 240) + '…' : e.text)}</span></li>`).join('')}</ul></section>` : '';
    const raw = `<details class="quiet"><summary>시트 원본 값 (${esc(r.label)} · ${r.row}행)</summary><dl class="raw">${r.raw.map(([h, v]) => `<dt>${esc(h)}</dt><dd>${esc(v)}</dd>`).join('')}</dl></details>`;
    const ch = isUK(r.countryRaw) || isUK(r.country) ? `<section class="card" id="ch-card" data-id="${esc(r.id)}">${chCardInner(r)}</section>` : '';
    return next + (String(r.name || '').trim() ? contact : '') + company + matesHtml + ch + memoHtml + raw;
  }
  // 회사 담당자 칸 길이 맞추기: 두 칸으로 놓일 때는 오른쪽 칸이 왼쪽 진행 칸보다 길어지지 않을 만큼만(최소 3명), 한 칸일 때는 5명
  const TEAM_MIN = 3, TEAM_ONECOL = 5;
  function fitTeam() {
    const card = $('#team-card'), main = $('.bd > .card'), aside = $('.bd > aside');
    if (!card || !main || !aside) return;
    const items = [...card.querySelectorAll('.pb-side > .pb-r')], more = card.querySelector('.team-more');
    items.forEach((li) => { li.hidden = false; });
    if (more) more.hidden = true;
    if (items.length <= TEAM_MIN) return;
    let shown = items.length;
    const hide = () => { items[--shown].hidden = true; };
    if (aside.offsetTop > main.offsetTop + 20) { while (shown > TEAM_ONECOL) hide(); }
    else { while (shown > TEAM_MIN && aside.offsetHeight > main.offsetHeight) hide(); }
    if (shown < items.length && more) { more.hidden = false; more.textContent = `담당자 ${items.length}명 모두 보기 (${items.length - shown}명 더) →`; }
  }
  // 회사 담당자 전체 (#/team/<바이어 id>): 상세 오른쪽 칸에서 접힌 사람까지 모두
  function renderTeam(id) {
    const d = S.data, r = d.byId[id];
    if (!r) { location.hash = '#/'; return; }
    setPage('buyer');
    const coRows = [r].concat(r.mates.map((x) => d.byId[x]).filter(Boolean));
    const team = coRows.filter((m) => String(m.name || '').trim()).sort(rank), dom = coRows.map(discDomain).find(Boolean) || '';
    $('#main').innerHTML = `<nav class="crumb" aria-label="이동"><a class="btn btn-sm" href="${buyerHref(r.id)}">← ${esc(adPlain(r.name) || r.company)} 상세</a></nav>
      <section class="page-head"><div><h1>${esc(r.company)} <span class="muted">담당자 ${fmt(team.length)}명</span></h1><p class="lede">같은 회사로 시트에 저장한 담당자 전체입니다. 이름을 누르면 그 사람 상세로 갑니다. 같은 회사에 짧은 기간 여러 번 연락하지 않도록 발송 간격을 확인합니다.</p></div></section>
      <section class="card"><ul class="pb pb-side">${team.map((m) => pbRow(m, r.id)).join('')}</ul>${coFindBtns(r.company, dom, false)}</section>`;
    window.scrollTo(0, 0);
  }
  function memoHits(r) {
    const nm = r.name.replace(/\(.*?\)/g, '').trim(), co = r.company.replace(/\(.*?\)/g, '').trim().toLowerCase();
    return S.data.memo.entries.filter((e) => (nm.length >= 4 && e.text.includes(nm)) || (co.length >= 4 && e.text.toLowerCase().includes(co))).reverse();
  }


  /* ---------- 발굴: 영국(HMRC) · 캐나다(CID) 수입사 ---------- */
  // 서버(Apps Script)가 공개 자료를 대신 읽습니다(HMRC API는 브라우저 직접 호출을 막고, CID는 웹 보고서). 찾은 회사는 시트의 후보 탭·바이어 탭에 추가합니다.
  const HM_ASIA = 'asia, oriental, orient, korea, japan, china, chinese, thai, viet, wing yip, loon fung, see woo, tazaki, sushi, noodle, kimchi, seoul, tokyo, far east, philippine, indo';
  const HM_STATUS = {new: ['new', '새 회사'], candidate: ['', '후보 탭에 있음'], buyer: ['ok', '바이어 시트에 있음']};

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
  const HM_SRC = {
    uk: {key: 'hmrc', api: 'hmrc', flag: FLAG.gb, ko: '영국', name: 'HMRC', title: '영국 수입사 찾기', note: 'HMRC 통관 자료 · 매달 갱신(약 2개월 늦음) · 그 품목을 EU 밖에서 수입한 영국 회사 (회사명·주소·수입한 달 수, 원산지·금액·담당자는 없음)',
      codes: [['19012000', '1901.20 제과용 믹스'], ['190190', '1901.90 기타 가루 조제품'], ['210690', '2106.90 기타 조제 식료품'], ['1902', '1902 면류'], ['2103', '2103 소스·조미료']], def: ['19012000', '190190'], kw: HM_ASIA,
      custom: '직접 입력 (예: 19019099, 1905)', foot: 'HMRC 공개 API · 인증·비용 없음 · 결과는 30분 동안 저장해 다시 빠르게 보여 줍니다'},
    ca: {key: 'cid', api: 'cid', flag: FLAG.ca, ko: '캐나다', name: 'CID', title: '캐나다 수입사 찾기', note: '캐나다 산업부(ISED) 수입사 DB · 1년 단위(최신 2024년) · 품목별 주요 수입사(수입액 상위 80%) 이름·도시·우편번호, 원산지 나라로 거르기 가능 (회사별 금액·담당자는 없음)',
      codes: [['190120', '1901.20 제과용 믹스'], ['190190', '1901.90 기타 가루 조제품'], ['210690', '2106.90 기타 조제 식료품'], ['190230', '1902.30 기타 면류'], ['210390', '2103.90 기타 소스']], def: ['190120', '190190'], kw: '',
      custom: '직접 입력 HS 6자리 (예: 190590)', foot: 'ISED 공개 보고서 · 인증·비용 없음 · 결과는 6시간 동안 저장합니다'},
    co: {key: 'dian', api: 'dian', flag: FLAG.co, ko: '콜롬비아', name: 'DIAN', title: '콜롬비아 수입사 찾기', note: '콜롬비아 국세·관세청(DIAN) 수입사 디렉터리 · 매달 갱신(그해 누계) · 회사별 상위 5개 수입 품목에 그 코드가 있는 회사 · 회사별 전체 수입액(US$)·신고 건수 포함 · 개인 사업자는 제외',
      codes: [['1901', '1901 가루 조제품·믹스 전체'], ['190120', '1901.20 제과용 믹스'], ['190190', '1901.90 기타 가루 조제품'], ['2106', '2106 기타 조제 식료품'], ['1902', '1902 면류'], ['2103', '2103 소스·조미료']], def: ['1901'], kw: '',
      custom: '직접 입력 4~10자리 (예: 1905, 2104)', foot: 'DIAN 공개 파일 · 인증·비용 없음 · 원자료는 숨김 탭에 저장해 두고 검색합니다'},
    uy: {key: 'uy', api: 'uy', flag: FLAG.uy, ko: '우루과이', name: 'DUA', title: '우루과이 수입사 찾기', note: '우루과이 관세청 수입 신고(DUA) 건별 자료 · 매달 갱신 · 회사별·품목(NCM)별·원산지별 신고 금액(US$)과 순중량까지 공개 (GitHub에서 받아 시트 숨김 탭에 저장)',
      codes: [['1901', '1901 가루 조제품·믹스 전체'], ['190120', '1901.20 제과용 믹스'], ['190190', '1901.90 기타 가루 조제품'], ['2106', '2106 기타 조제 식료품'], ['1902', '1902 면류'], ['2103', '2103 소스·조미료']], def: ['1901'], kw: '',
      custom: '직접 입력 4~10자리 (예: 1905, 2104)', foot: '우루과이 관세청 공개 자료(법 19.438 제43조) · 인증·비용 없음 · 원자료는 숨김 탭에 저장해 두고 검색합니다'},
    // 아래 넷은 통관 실적이 아닌 다른 공개 자료라 '근거(ev)'를 함께 보여 줍니다: try 수입 시도 · cap 수입 자격 · reg 판매 허가
    tw: {key: 'tw', api: 'gl', gl: true, ev: 'try', flag: FLAG.tw, ko: '대만', name: 'TFDA', title: '대만 수입사 찾기', note: '대만 식약서(TFDA) 수입 식품 검사 부적합 공개 자료 · 수시 갱신(2023년부터 누적) · 그 물건을 실제로 들여오려다 검사에서 걸린 수입사의 회사명·통일번호·주소·품목·사유',
      codes: [['1901', '1901 가루 조제품·믹스'], ['1902', '1902 면류'], ['1905', '1905 과자·빵'], ['2103', '2103 소스·조미료'], ['2106', '2106 기타 조제 식료품']], def: [], kw: '', q: '', origin: 'KR',
      custom: '직접 입력 HS (예: 0902, 2005)', qLabel: '제품명·사유에 들어간 단어', qPh: '중국어로 (예: 粉, 麵, 醬, 泡菜, 年糕)', foot: 'TFDA 공개 자료(데이터 52번) · 인증·비용 없음 · 대만 서버가 구글 서버를 막아 GitHub가 매주 월요일 대신 받아 숨김 탭에 넣습니다'},
    jp: {key: 'jp', api: 'gl', gl: true, ev: 'try', flag: FLAG.jp, ko: '일본', name: 'MHLW', title: '일본 수입사 찾기', note: '후생노동성 수입 식품 위반 사례 · 매주 갱신(올해·작년 회계연도 엑셀) · 검역소 검사에서 걸린 물건의 수입자·품명·위반 내용',
      codes: [], def: [], kw: '', q: '', origin: 'KR',
      qLabel: '품명·위반 내용에 들어간 단어', qPh: '일본어로 (예: 粉, 麺, トッポッキ, キムチ, 冷凍)', foot: '후생노동성 공개 엑셀 · 인증·비용 없음 · 숨김 탭에 저장해 두고 7일마다 새로 받습니다'},
    hk: {key: 'hk', api: 'gl', gl: true, ev: 'cap', flag: FLAG.hk, ko: '홍콩', name: 'FEHD', title: '홍콩 수입업자 찾기', note: '홍콩 식품환경위생서(FEHD/CFS) 식품 수입·유통업자 등록부 · 수시 갱신 · 등록한 수입 분류(예: C1C 밀가루·전분·믹스)로 거르고, 회사명·주소·전화까지 공개',
      codes: [['C1C', 'C1C 밀가루·전분·믹스'], ['C1B', 'C1B 면류'], ['C12B', 'C12B 혼합 식품(수프·간편식)'], ['C12C', 'C12C 디저트·베이커리'], ['C13A', 'C13A 소스·장류'], ['C13B', 'C13B 소금·조미료']], def: ['C1C'], kw: 'korea, korean, 韓, 首爾, seoul, kimchi, 泡菜, k-food', q: '',
      custom: '분류 직접 입력 (예: C12E, C10)', foot: 'CFS 공개 JSON · 인증·비용 없음 · 숨김 탭에 저장해 두고 7일마다 새로 받습니다'},
    ph: {key: 'ph', api: 'gl', gl: true, ev: 'reg', flag: FLAG.ph, ko: '필리핀', name: 'FDA', title: '필리핀 수입·유통사 찾기', note: '필리핀 FDA 식품 제품 등록·영업 허가(LTO) · FDA가 대시보드 서버를 막아, 내 브라우저(북마클릿)로 FDA 조회 결과를 모아 붙여넣습니다 · 제품명·한국 브랜드로 찾으면 그 제품을 등록한 회사(수입품이면 현지 수입·유통사)와 영업 허가(수입·유통 여부, 주소)',
      codes: [], def: [], kw: '', q: 'pancake mix, batter mix, tempura, frying mix, breading mix, korean, kimchi, gochujang, tteokbokki, ottogi, beksul, bibigo, sempio, nongshim, samyang',
      qLabel: '찾을 제품·브랜드 단어 (영어, 쉼표로 구분, 최대 15개)', qPh: '예: pancake mix, kimchi, ottogi', foot: 'FDA 공개 조회(verification.fda.gov.ph) · 브라우저로 모은 자료는 숨김 탭에 두고 7일 동안 씁니다'},
    au: {key: 'au', api: 'au', gl: true, ev: 'recall', flag: FLAG.au, ko: '호주', name: 'FSANZ', title: '호주 수입·유통사 찾기', note: '호주·뉴질랜드 식품기준청(FSANZ) 식품 리콜 공지 · 2023년 12월부터 누적, 새 공지 수시 · 리콜한 회사는 그 제품을 호주에 들여와 판 수입·유통사(또는 제조사)입니다 · 회사명·제품·판매처(예: Korean grocery stores in NSW)·공지에 적힌 전화·이메일·웹사이트 · ABN Lookup으로 사업자 등록 확인',
      codes: [], def: [], kw: '', q: 'korean, korea, kimchi, gochujang, tteok, mandu, bibigo, samyang, nongshim, ottogi, orion, seaweed, noodle, ramen, dumpling, gyoza, japanese, chinese, taiwanese, vietnamese, asian, pancake, batter, tempura',
      qLabel: '제품·판매처에 들어간 단어 (영어)', qPh: '예: korean, kimchi, noodle, pancake', foot: 'FSANZ 공개 리콜 공지 · 인증·비용 없음 · 숨김 탭에 저장해 두고 7일마다 새 공지만 더 읽습니다'},
    nz: {key: 'nz', api: 'gl', gl: true, ev: 'must', flag: FLAG.nz, ko: '뉴질랜드', name: 'MPI', title: '뉴질랜드 수입업자 찾기', note: '뉴질랜드 1차산업부(MPI) 식품 수입업자 등록부 · 수시 갱신 · 판매용 식품을 들여오는 회사는 모두 등록해야 해서(Food Act 2014) 식품 수입사가 빠짐없이 있습니다 · 법인명·상호·NZBN(사업자 번호)·주소 공개 (품목·물량·전화는 없음)',
      codes: [], def: [], kw: 'korea, korean, kimchi, seoul, k-food, asia, asian, oriental, orient, japan, chinese, thai, sushi, noodle, far east', q: '',
      qLabel: '주소·도시에 들어간 단어 (영어)', qPh: '예: Auckland, Christchurch, Wiri', foot: 'MPI 공개 등록부 · 인증·비용 없음 · 숨김 탭에 저장해 두고 7일마다 새로 받습니다'},
    us: {key: 'us', api: 'gl', gl: true, ev: 'recallUs', flag: FLAG.us, ko: '미국', name: 'FDA', title: '미국 수입·유통사 찾기', note: '미국 식품의약국(FDA) 식품 리콜 기록(openFDA) · 최근 4년 · 매주 갱신 · 리콜한 회사는 그 제품을 미국 시장에 내놓은 수입·유통사(또는 제조사)입니다 · 회사명·주소·제품·사유·판매 지역(예: H-Mart, 주 이름) 공개 (전화·이메일은 없음)',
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
  function reachIcons(people) {
    const n = people.length;
    if (!n) return '';
    const one = (ic, done, tip) => `<span class="rc rc-${!done ? 'no' : done === n ? 'all' : 'part'}" data-tip="${esc(tip)}">${icon(ic)}${n > 1 ? `<b>${done}/${n}</b>` : `<b>${done ? '✓' : '–'}</b>`}</span>`;
    const li = people.filter(liAsked), ml = people.filter(mailSent), conn = li.filter((m) => m.c.li === 'connected').length;
    return `<span class="reach">${one('linkedin', li.length, n > 1 ? `LinkedIn 1촌 신청 ${li.length}/${n}명${conn ? ` · 연결됨 ${conn}명` : ''}` : liAsked(people[0]) ? LI_KO[people[0].c.li] : 'LinkedIn 1촌 신청 안 함')}${one('mail', ml.length, n > 1 ? `콜드메일 발송 ${ml.length}/${n}명` : mailSent(people[0]) ? `콜드메일 발송함 — ${people[0].c.sent.date}` : '콜드메일 발송 안 함')}</span>`;
  }
  // 전화번호부 한 줄 (저장한 회사 · 바이어 상세 ‘회사 담당자’)
  function pbRow(m, curId) {
    const key = 'rv:' + m.id, busy = adBusy(key), cs = curStage(m);
    return `<li class="pb-r${m.id === curId ? ' me' : ''}"><span class="av" aria-hidden="true">${esc(initials(m) || '?')}</span>
      <div class="pb-n"><span class="pb-nm"><a class="link" href="${buyerHref(m.id)}"><b>${esc(adPlain(m.name))}</b></a>${m.masked ? ' <span class="muted" data-tip="Apollo 사람 검색으로 저장해 성 일부가 가려져 있습니다. 정보 열기를 하면 실제 이름·이메일로 바뀝니다.">성 일부 가림</span>' : ''}${m.id === curId ? ' <span class="pill">지금 보는 담당자</span>' : ''}</span>
        <span class="sub">${esc(m.title || '직책 미기재')} · ${CIRC[m.cur]} ${esc(P.STAGES[m.cur].ko)}${cs && cs.text ? ' — ' + esc(cs.text) : ''}</span></div>
      <div class="pb-c">${m.emailOk ? copyline(m.email) : `<span class="sub muted">${m.masked ? '이메일 미열람' : esc(m.email || '이메일 없음')}</span>`}</div>
      <div class="pb-a">${reachIcons([m])}${m.liKey ? `<a class="link" href="${esc(m.linkedin)}" target="_blank" rel="noopener noreferrer">LinkedIn ↗</a>` : ''}${m.masked && m.apolloId ? `<button class="btn btn-sm btn-primary" type="button" data-act="pb-rv" data-id="${esc(m.id)}"${busy ? ' disabled' : ''} data-tip="Apollo에서 이메일·LinkedIn을 열고(1크레딧) 이 줄을 실제 정보로 바꿉니다">${busy ? '<span class="spin"></span>' : '정보 열기 · 1크레딧'}</button>` : ''}</div></li>`;
  }
  const coFindBtns = (company, dom, primary) => `<div class="hero-act"><button class="btn btn-sm${primary ? ' btn-primary' : ''}" type="button" data-act="ad-for" data-co="${esc(company)}" data-dom="${esc(dom || '')}">Apollo에서 이 회사 담당자 찾기</button><a class="btn btn-sm" href="${liSearch(company)}" target="_blank" rel="noopener noreferrer">LinkedIn 회사 찾기 ↗</a>${dom ? `<a class="btn btn-sm" href="https://${esc(dom)}" target="_blank" rel="noopener noreferrer">${esc(dom)} ↗</a>` : ''}</div>`;
  function discSavedHtml() {
    const all = savedCompanies(), f = S.dsrc || '', w = S.dwho || '', q = String(S.dq || '').trim().toLowerCase();
    const n = {}; all.forEach((c) => { n[c.src] = (n[c.src] || 0) + 1; });
    const none = all.filter((c) => !c.people.length).length;
    const list = all.filter((c) => (!f || c.src === f) && (!w || (w === 'none' ? !c.people.length : c.people.length > 0))
      && (!q || [c.name, c.country, c.dom].concat(c.people.map((p) => p.name + ' ' + p.title)).join(' ').toLowerCase().includes(q)))
      .sort((a, b) => (b.dt || '').localeCompare(a.dt || '') || a.name.localeCompare(b.name));
    const sg = pageOf('saved', list, [f, w, q].join('|')), open = S.dopen || (S.dopen = {});
    const chip = (act, k, l, c, cur) => `<button type="button" data-act="${act}" data-k="${k}" aria-pressed="${k === cur}"${k === cur ? ' class="on"' : ''}>${esc(l)} <span class="muted">${fmt(c)}</span></button>`;
    const srcChips = [['', '전체', all.length]].concat(DISC_SRC.concat([['etc', '기타']]).filter(([k]) => n[k]).map(([k, l]) => [k, l, n[k]])).map(([k, l, c]) => chip('disc-src', k, l, c, f)).join('');
    const whoChips = [['', '전체', all.length], ['none', '담당자 찾기 전', none], ['has', '담당자 있음', all.length - none]].map(([k, l, c]) => chip('dsv-who', k, l, c, w)).join('');
    const items = sg.items.map((c) => {
      const src = DISC_SRC.find((x) => x[0] === c.src), link = rowLink(c.base), intro = discIntro(c.base);
      return `<details class="sv" data-k="${esc(c.key)}"${open[c.key] ? ' open' : ''}><summary>
        <span class="av av-sq" aria-hidden="true">${esc((c.name.replace(/^the\s+/i, '')[0] || '?').toUpperCase())}</span>
        <span class="sv-t"><b>${esc(c.name)}</b><span class="sub">${esc(c.country || '—')} · ${c.sheets.map(esc).join(', ')}${c.dt ? ' · ' + esc(c.dt) : ''}</span></span>
        <span class="sv-p">${prodTags(c.base)}</span>
        <span class="sv-m">${reachIcons(c.people)}<span class="pill">${esc(src ? src[1] : '기타')}</span>${c.people.length ? `<span class="pill new">담당자 ${fmt(c.people.length)}명</span>` : '<span class="pill warn">담당자 찾기 전</span>'}</span></summary>
        <div class="sv-b">${intro ? `<p class="sub">${esc(intro)}</p>` : ''}
          ${c.people.length ? `<ul class="pb">${c.people.map((m) => pbRow(m, '')).join('')}</ul>` : '<p class="sub muted">아직 담당자가 없습니다. Apollo나 LinkedIn에서 구매·수입 담당자를 찾아 저장하면 여기에 모입니다.</p>'}
          ${coFindBtns(c.name, c.dom, !c.people.length)}
          <p class="sub"><a class="link" href="${buyerHref(c.base.id)}">회사 상세 ↗</a>${link ? ` · <a class="link" href="${esc(link)}" target="_blank" rel="noopener noreferrer">시트 행 ↗</a>` : ''}</p></div></details>`;
    }).join('');
    return `<section class="blk" aria-labelledby="h-disc"><div class="blk-h"><h2 id="h-disc">저장한 회사 <span class="muted">${fmt(all.length)}곳 · 담당자 찾기 전 ${fmt(none)}곳</span></h2><p>발굴에서 ‘저장’한 회사와 그 회사 담당자입니다. 회사를 누르면 담당자 목록이 펼쳐집니다.</p></div>
      ${all.length ? `<div class="disc-f"><span class="hm-l">담당자</span><div class="segsm" role="group" aria-label="담당자">${whoChips}</div></div>
      <div class="disc-f"><span class="hm-l">출처</span><div class="segsm" role="group" aria-label="출처">${srcChips}</div><input id="dsv-q" class="hm-in" type="search" placeholder="회사·나라·담당자 이름" value="${esc(S.dq || '')}" aria-label="저장한 회사 찾기"></div>
      <div class="lg rc-lg"><span class="rc rc-all">${icon('linkedin')}</span>LinkedIn 1촌 신청 <span class="rc rc-all">${icon('mail')}</span>콜드메일 발송 <span class="muted">· 초록 = 담당자 모두 · 주황 = 일부 · 회색 = 아직 안 함 (숫자 = 한 사람 수 / 담당자 수)</span></div>
      ${pagerHtml(sg, '곳')}<div class="svl">${items || '<div class="empty"><b>조건에 맞는 회사가 없습니다</b><span>걸러 보기를 풀어 보세요.</span></div>'}</div>
      ${pagerHtml(sg, '곳', true)}`
      : '<div class="empty"><b>아직 저장한 회사가 없습니다</b><span>‘바이어 발굴’·‘회사 발굴’·‘공개 자료로 수입사 찾기’에서 저장을 누르면 여기에 모입니다.</span></div>'}
      <p class="sub" style="padding:0 18px 14px">저장한 회사는 바이어 탭에 한 줄로 들어가 파이프라인 첫 화면 ② 재직 검증 단계(담당자 찾기 전)에 함께 셉니다. 담당자를 저장하면 같은 회사 아래로 묶입니다.</p></section>`;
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
  const liPerson = (name, company) => 'https://www.linkedin.com/search/results/people/?keywords=' + encodeURIComponent([name, coName(company) || company].filter(Boolean).join(' ').replace(/\s+/g, ' ').trim());
  const ggPerson = (name, company) => 'https://www.google.com/search?q=' + encodeURIComponent(`"${String(name || '').trim()}" "${(coName(company) || String(company || '')).trim()}"`);
  const liCoSearch = (q) => 'https://www.linkedin.com/search/results/companies/?keywords=' + encodeURIComponent(String(q || '').replace(/\s*,\s*/g, ' ').trim());
  const adKey = (n) => P.companyKey(n) || String(n || '').toLowerCase().replace(/\s+/g, '');
  const adCountry = (place) => String(place || '').split(',').pop().trim();
  const adPlain = (n) => String(n || '').replace(/\s*\(.*?\)\s*/g, ' ').trim();
  function adState() {
    if (!S.ad) S.ad = {mode: 'company', q: '', country: '', roles: 'buy', size: '', prods: [], domain: '', people: null, orgs: null, hu: null, eng: 'hunter', ind: 'importer', ksCtry: '450', ksInd: 'food', ks: null, ktCtry: '', ktScope: 'food', kt: null, loading: false, err: '', errCode: '', busy: {}, reg: [], auto: false};
    return S.ad;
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
  const adTerms = (q) => String(q || '').split(/\s*[,，]\s*/).map((w) => w.trim()).filter(Boolean);
  const adHas = (q, w) => adTerms(q).some((x) => x.toLowerCase() === w.toLowerCase());
  const adProdTerms = (k, mode) => { const e = mode !== 'people' && adState().eng; return adTerms(e === 'ksure' ? KS_PROD[k] : e === 'kotra' ? KT_PROD[k] : AD_PROD[k][mode === 'people' ? 0 : 1]); };
  function adToggle(a, add, terms, keep) {
    let cur = adTerms(a.q);
    if (add) terms.forEach((w) => { if (!cur.some((x) => x.toLowerCase() === w.toLowerCase())) cur.push(w); });
    else cur = cur.filter((x) => !terms.some((w) => w.toLowerCase() === x.toLowerCase()) || keep.some((w) => w.toLowerCase() === x.toLowerCase()));
    a.q = cur.join(', ');
  }
  const adRec = () => adState().prods.map((k) => P.PRODUCT_BY[k].ko).join(', ');
  const adReg = (o) => { const a = adState(); a.reg.push(o); return a.reg.length - 1; };
  const adBusy = (k) => !!adState().busy[k];

  async function adSearch(more) {
    const a = adState(), people = a.mode === 'people', hunter = !people && a.eng === 'hunter';
    if (a.loading) return;
    if (hunter) return huSearch();
    if (!people && a.eng === 'ksure') return ksSearch();
    if (!people && a.eng === 'kotra') return ktSearch();
    if (!a.q.trim() && !(people && a.domain)) return toast(people ? '찾을 바이어 특징이나 품목을 적어 주세요' : '찾을 회사 특징을 적어 주세요', true);
    const page = more ? ((people ? a.people : a.orgs) || {}).page + 1 || 1 : 1;
    if (!people) {
      const ok = confirm(`Apollo 회사 검색은 한 번(최대 25곳)에 크레딧 1개를 씁니다.\n같은 검색은 24시간 동안 다시 차감하지 않습니다.\n\n“${a.q.trim()}”${a.country ? ' · ' + a.country : ''} 회사를 찾을까요?`);
      if (!ok) return;
    }
    a.loading = true; a.err = ''; a.errCode = ''; renderDiscover();
    try {
      if (people) {
        const r = await apiGet({action: 'apolloPeople', q: a.q.trim(), country: a.country, roles: a.roles, domain: a.domain, page});
        const prev = more && a.people ? a.people.list : [];
        const seen = new Set(prev.map((p) => p.id));
        a.people = {q: r.q, qEn: r.qEn, country: r.country, domain: r.domain, roles: r.roles, page: r.page, total: r.total, list: prev.concat(r.people.filter((p) => !seen.has(p.id))), last: r.people.length};
      } else {
        const r = await apiPost({action: 'apolloOrgs', q: a.q.trim(), country: a.country, size: a.size, page}, '잠시 뒤 다시 시도해 주세요.');
        const prev = more && a.orgs ? a.orgs.list : [];
        a.orgs = {q: r.q, qEn: r.qEn, country: r.country, page: r.page, pages: r.pages, total: r.total, list: prev.concat(r.orgs), cached: r.cached};
        toast(r.cached ? '24시간 안에 같은 검색을 해서 크레딧을 쓰지 않았습니다' : `회사 ${fmt(r.orgs.length)}곳 · 크레딧 ${r.credits} 사용 (오늘 팀 ${r.used}/${r.cap})`);
      }
    } catch (e) { a.err = e.message || String(e); a.errCode = e.code || ''; }
    a.loading = false;
    if (S.page === 'discover') renderDiscover();
  }
  // Hunter Discover 로 회사 찾기 (무료). 단어 조건으로 0곳이면 서버가 문장 검색(AI)으로 한 번 더 찾습니다
  async function huSearch() {
    const a = adState();
    if (!a.q.trim() && !a.country && a.ind === 'any') return toast('회사 특징 단어를 적거나 나라·업종을 골라 주세요', true);
    a.loading = true; a.err = ''; a.errCode = ''; renderDiscover();
    try {
      const r = await apiGet({action: 'hunterDiscover', q: a.q.trim(), country: a.country, ind: a.ind, size: a.size});
      a.hu = r;
      toast(r.list.length ? `회사 ${fmt(r.list.length)}곳 (Hunter 전체 ${fmt(r.total)}곳) · 무료` : '조건에 맞는 회사가 없습니다', !r.list.length);
    } catch (e) { a.err = e.message || String(e); a.errCode = e.code || ''; }
    a.loading = false;
    if (S.page === 'discover') renderDiscover();
  }
  // 무료 플랜은 한 검색에 100곳까지라, 서버가 같은 조건을 직원 수·단어·업종·나라로 나눠 여러 번 찾은 뒤 합칩니다(more=1, 무료)
  async function huMore() {
    const a = adState(), r = a.hu;
    if (!r || a.huBusy) return;
    a.huBusy = true; renderDiscover();
    try {
      const x = await apiGet({action: 'hunterDiscover', q: r.q, country: r.country, ind: r.ind, size: r.size, more: 1});
      if (a.hu !== r) return;
      const before = r.list.length;
      a.hu = x;
      toast(x.list.length > before ? `회사 ${fmt(x.list.length - before)}곳을 더 찾아 모두 ${fmt(x.list.length)}곳 · 무료` : '더 찾은 회사가 없습니다', x.list.length <= before);
    } catch (e) { toast(e.message || String(e), true); } finally { a.huBusy = false; }
    if (S.page === 'discover') renderDiscover();
  }
  function huMoreHtml(r) {
    const a = adState(), m = r.more, api = S.data.api || {};
    if (!api.hunterMore || r.ai || r.total <= r.list.length && !m) return '';
    const btn = (label) => `<button class="btn" type="button" data-act="hu-more"${a.huBusy ? ' disabled' : ''}>${a.huBusy ? '<span class="spin"></span> 나눠서 찾는 중… 1분쯤 걸립니다' : label}</button>`;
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
  const huKeyForm = () => `<div class="ch-key"><p class="sub"><b>Hunter API 키</b>(무료 계정 가능)를 한 번 넣으면 팀 화면에서 회사를 찾습니다. 회사 찾기는 무료이고, 키는 서버에만 저장됩니다.</p>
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
  async function adSaveCo(item, key) {
    const h = hmState(), a = adState();
    if (!h.sheet) return toast('저장할 바이어 탭을 먼저 고르세요', true);
    a.busy[key] = true; renderDiscover();
    try {
      const r = await apiPost({action: 'addCompanies', source: ['hunter', 'ksure', 'kotra'].includes(item.src) ? item.src : 'apollo', target: 'buyers', sheet: h.sheet, items: [item]}, '시트에 들어갔는지 시트에서 확인해 주세요.');
      const x = r.results[0] || {};
      toast(x.ok ? `${P.shortLabel(r.sheet)} 탭에 “${item.name}” 저장` : x.message || '저장하지 않았습니다', !x.ok);
      await reload(true);
    } catch (e) { toast(e.message || String(e), true); }
    delete a.busy[key];
    if (S.page === 'discover') renderDiscover(); else route();
  }
  // 담당자 저장: 같은 회사 행이 있으면 그 탭(회사만 적힌 행이면 그 줄)에, 없으면 고른 탭에 새 줄. 정보를 열면 가려진 줄을 실제 정보로 바꿉니다
  async function adSavePerson(p, full, key) {
    const h = hmState(), a = adState(), ix = adIndex(), rows = ix.co(p.org), mine = ix.ids.get(p.id);
    const sheet = p.sheet || (mine && mine.sheet) || (rows.find((r) => !r.name) || rows[0] || {}).sheet || h.sheet;
    if (!sheet) return toast('저장할 바이어 탭을 먼저 고르세요', true);
    a.busy[key] = true; S.page === 'discover' ? renderDiscover() : route();
    try {
      const nm = full ? full.name : p.full ? p.name : `${adPlain(p.name)} (성 일부 비공개, 열람 시 확인)`;
      const r = await apiPost({action: 'addPerson', sheet, company: p.org, name: nm, title: (full && full.title) || p.title || '', email: full ? full.email : p.email || '',
        linkedin: full ? full.linkedin : p.linkedin || '', emailStatus: full ? full.emailStatus : p.emailStatus || '', apolloId: /^[A-Za-z0-9_-]{8,40}$/.test(p.id || '') ? p.id : '',
        country: p.country || adCountry(p.place), note: p.note || `Apollo 바이어 발굴${a.people && a.people.q ? ' · ' + a.people.q : ''}`}, '시트에 들어갔는지 시트에서 확인해 주세요.');
      toast(`${P.shortLabel(r.sheet)} 탭 ${r.row}행 ${r.replaced ? '가려진 이름을 실제 정보로 바꿈' : r.filled ? '회사 줄에 담당자 채움' : '담당자 추가'}`);
      await reload(true);
    } catch (e) { toast(e.message || String(e), true); }
    delete a.busy[key];
    if (S.page === 'discover') renderDiscover(); else route();
  }
  async function adReveal(p, key) {
    if (!confirm(`Apollo 크레딧을 최대 1개 씁니다 (찾았을 때만 차감).\n${adPlain(p.name)} · ${p.org}\n이메일·LinkedIn을 열고 시트에 저장할까요?`)) return;
    const a = adState();
    a.busy[key] = true; S.page === 'discover' ? renderDiscover() : route();
    let r = null;
    try { r = await apiPost({action: 'apolloReveal', id: p.id}, '크레딧 사용 여부는 Apollo에서 확인해 주세요.'); }
    catch (e) { toast(e.message || String(e), true); }
    delete a.busy[key];
    if (r && !r.found) { toast('Apollo에서 이 사람 정보를 찾지 못했습니다 (크레딧 0)', true); }
    else if (r) {
      toast(r.cached ? '6시간 안에 연 정보라 크레딧을 쓰지 않았습니다' : `정보를 열었습니다 · 크레딧 ${r.credits} (오늘 팀 ${r.used}/${r.cap})`);
      await adSavePerson(p, r.person, key);
      return;
    }
    if (S.page === 'discover') renderDiscover(); else route();
  }
  // Hunter 회사 카드의 ‘담당자 이메일’(v22): 도메인 검색으로 구매·경영·영업 담당자 이메일을 최대 10개 엽니다. 찾았을 때만 1크레딧, 같은 달 같은 회사는 0
  async function huMail(o, key) {
    const a = adState();
    if (a.busy[key]) return;
    let left = a.huLeft;
    if (left == null) { try { left = (await apiGet({action: 'hunterCredits'})).left; } catch (e) { left = null; } }
    if (!confirm(`Hunter 크레딧을 최대 1개 씁니다.\n이메일을 찾았을 때만 차감하고, 이번 달에 이미 찾은 회사는 0입니다.\n\n${o.name} · ${o.domain}\n구매·경영·영업 담당자 이메일을 최대 10명까지 열까요?${left != null ? `\n\n지금 남은 Hunter 크레딧: ${left}` : ''}`)) return;
    a.busy[key] = true; renderDiscover();
    try {
      const r = await apiPost({action: 'hunterDomain', domain: o.domain}, '크레딧 사용 여부는 Hunter에서 확인해 주세요.');
      (a.huMail || (a.huMail = {}))[o.domain] = r;
      if (a.huHide) delete a.huHide[o.domain];
      (a.huCo || (a.huCo = {}))[o.domain] = {name: o.name, domain: o.domain, country: o.country, city: o.city, emails: o.emails};
      if (r.left != null) a.huLeft = r.left;
      toast(!r.people.length ? 'Hunter가 이 회사 담당자 이메일을 찾지 못했습니다 (크레딧 0)'
        : r.cached ? `6시간 안에 연 회사라 크레딧을 쓰지 않았습니다 · 담당자 ${r.people.length}명`
        : `담당자 ${r.people.length}명 이메일을 열었습니다 · 최대 1크레딧${r.left != null ? ` · 남은 크레딧 ${r.left}` : ''}`, !r.people.length);
    } catch (e) { toast(e.message || String(e), true); }
    delete a.busy[key];
    if (S.page === 'discover') renderDiscover();
  }
  const HU_ST = {valid: '확인된 주소', accept_all: '받는 서버가 모두 받음', unknown: '확인 안 됨'};
  // 카드에는 앞의 HU_PREVIEW 명만, 나머지는 ‘모두 보기’ 페이지(#/discover/hunter/<도메인>)에서
  const HU_PREVIEW = 5;
  function huPeopleHtml(o, m, ix, all) {
    if (!m.people.length) return `<p class="hu-none">Hunter가 이 도메인에서 담당자 이메일을 찾지 못했습니다 (크레딧 0). LinkedIn이나 회사 웹사이트로 찾아보세요.</p>`;
    const extra = all ? 0 : Math.max(0, m.people.length - HU_PREVIEW);
    const list = (all ? m.people : m.people.slice(0, HU_PREVIEW)).map((x) => adPersonLi({id: 'hu:' + x.email, name: x.name || x.email.split('@')[0], first: x.first, full: true, title: x.title, email: x.email, linkedin: x.linkedin, hasEmail: true,
      emailStatus: x.status === 'valid' ? 'verified' : x.status ? 'unverified' : '', org: o.name, domain: o.domain, country: o.country,
      place: [x.decision ? '결정권자' : '', x.deptKo ? x.deptKo + ' 부서' : '', `정확도 ${x.confidence}%`, HU_ST[x.status] || ''].filter(Boolean).join(' · '),
      note: `Hunter 도메인 검색 · ${o.domain}`}, ix, true)).join('');
    return `<ul class="pb">${list}</ul>${extra ? `<a class="more hu-more" data-act="hu-all" href="#/discover/hunter/${encodeURIComponent(o.domain)}">담당자 ${m.people.length}명 모두 보기 (${extra}명 더) →</a>` : ''}<p class="hu-foot">${m.all ? '구매·경영·영업 부서 이메일이 없어 부서 조건 없이 찾은 결과입니다. ' : ''}Hunter 전체 ${fmt(m.total)}명 중 ${fmt(m.people.length)}명 · 정확도는 Hunter가 추정한 값입니다. <b>담당자 저장</b>을 누른 사람만 시트에 들어갑니다.</p>`;
  }
  // Hunter 담당자 전체 (#/discover/hunter/<도메인>): 연 담당자를 모두 보고 골라 저장
  function renderHuPeople() {
    const a = adState(), dom = S.huDom || '', m = (a.huMail || {})[dom], o = (a.huCo || {})[dom] || {name: (m && m.org) || dom, domain: dom, country: '', emails: {total: 1}};
    a.reg = [];
    const ix = adIndex(), h = hmState(), d = S.data, rows = ix.co(o.name);
    const sheetOpts = d.sheets.map((x) => `<option value="${esc(x.name)}"${x.name === h.sheet ? ' selected' : ''}>${esc(x.label)}</option>`).join('');
    const busy = adBusy('m:' + dom);
    const body = m ? huPeopleHtml(o, m, ix, true) : `<div class="empty"><b>열어 둔 담당자 목록이 없습니다</b><span>화면을 새로 불러오면 목록이 사라집니다. 다시 열면 같은 달에는 Hunter 크레딧을 쓰지 않습니다.</span>${dom ? `<button class="btn btn-sm btn-primary" type="button" data-act="hu-mail" data-i="${adReg(o)}"${busy ? ' disabled' : ''}>${busy ? '<span class="spin"></span>' : '담당자 이메일 다시 열기'}</button>` : ''}</div>`;
    $('#main').innerHTML = `<nav class="crumb" aria-label="이동"><a class="btn btn-sm" href="#/discover">← 회사 발굴</a></nav>
      <section class="page-head"><div><h1>${esc(o.name)} <span class="muted">담당자${m ? ' ' + fmt(m.people.length) + '명' : ''}</span></h1>
        <p class="lede hu-lede"><a class="link" href="https://${esc(dom)}" target="_blank" rel="noopener noreferrer">${esc(dom)} ↗</a>${o.country ? ' · ' + esc([o.city, o.country].filter(Boolean).join(', ')) : ''}${rows.length ? ' · <span class="pill ok">회사 저장됨</span>' : ''}</p>
        <p class="lede hu-lede">연락할 사람만 <b>담당자 저장</b>을 누르세요.</p></div>
        <label class="ask-sel ask-save">저장할 탭 <select id="ad-sheet" aria-label="저장할 바이어 탭">${sheetOpts}</select></label></section>
      <article class="adc hu-all">${body}</article>`;
    const sh = $('#ad-sheet'); if (sh) sh.addEventListener('change', () => { h.sheet = sh.value; });
    if (S.huShown !== dom) { S.huShown = dom; window.scrollTo(0, 0); }
  }
  // 상세·저장한 회사에서 “Apollo에서 이 회사 담당자 찾기”
  function adFindFor(company, domain) {
    const a = adState();
    a.mode = 'people'; a.domain = domain || ''; a.q = domain ? '' : adPlain(company); a.people = null; a.err = ''; a.auto = true;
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
        if (x.people.length) { a.mode = 'people'; a.people = {q: file.name, csv: true, page: 1, total: x.people.length, list: x.people, last: 0}; a.csvOrgs = x.orgs; location.hash = '#/discover/people'; }
        else { a.mode = 'company'; a.orgs = {q: file.name, csv: true, page: 1, pages: 1, total: x.orgs.length, list: x.orgs}; location.hash = '#/discover/company'; }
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
    if (!a.ksInd && !a.q.trim()) return toast('업종을 고르거나 품목 단어를 적어 주세요', true);
    a.loading = true; a.err = ''; a.errCode = ''; renderDiscover();
    try {
      const r = await apiGet({action: 'ksure', ctry: a.ksCtry, ind: a.ksInd, q: a.q.trim()});
      a.ks = r; a.ksF = {q: '', ind: '', fresh: false};
      if (S.data.api) S.data.api.ksureDb = r.db;
      toast(r.source === 'db' ? `포털 대신 저장된 DB에서 ${fmt(r.list.length)}곳을 찾았습니다` : r.list.length ? `바이어 ${fmt(r.list.length)}곳 · 무료${r.stored ? ` · DB에 새로 ${fmt(r.stored)}곳 저장` : ''}` : '조건에 맞는 바이어가 없습니다', !r.list.length);
    } catch (e) { a.err = e.message || String(e); a.errCode = e.code || ''; }
    a.loading = false;
    if (S.page === 'discover') renderDiscover();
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
    if (!confirm(`${all ? `주요 ${ctrys.length}개 나라` : ksCtryNm(a.ksCtry)}의 락토 추천 업종 바이어를 모두 받아 시트 숨김 탭(_KSURE 바이어(자동))에 쌓습니다.\n\n무료이지만 공공데이터포털 호출을 약 ${fmt(n)}번 이상 씁니다(개발계정은 하루 호출 한도가 있음).${all ? '\n몇 분 걸리고, 이 화면을 열어 둔 동안 이어서 모읍니다.' : ''}\n\n모을까요?`)) return;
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
    return `<details class="ks-pay" open><summary><b>수출결제정보</b> <span class="sub">${where} · ${esc(p.year)}년 · K-SURE 실제 결제 기록 통계 (회사별 아님)</span></summary>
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
      const item = {src: 'ksure', name: o.name, country, no: o.no, ind: o.ind, prod: o.prod, recommend: adRec()};
      const ck = 'c:' + adKey(o.name), i = adReg(item), busy = adBusy(ck);
      const gq = 'https://www.google.com/search?q=' + encodeURIComponent(`"${o.name}" ${KS_EN[o.ctryNm] || o.ctryNm || ''}`.trim());
      return `<article class="adc${rows.length ? ' saved' : ''}"><div class="adc-h">
        <div class="adc-s">${rows.length ? adSavedPill(rows) : `<button class="btn btn-sm btn-primary" type="button" data-act="ad-co" data-i="${i}"${busy ? ' disabled' : ''}>${busy ? '<span class="spin"></span>' : '저장'}</button>`}</div>
        <div class="adc-t"><b>${esc(o.name)}</b><span class="sub">${[esc(o.ctryNm || ksCtryNm(r.ctry)), o.ind ? esc(o.ind) : '', o.no ? `<span class="muted" data-tip="K-SURE 바이어 번호(대상자번호)">No. ${esc(o.no)}</span>` : ''].filter(Boolean).join(' · ')}</span>
          ${o.prod ? `<span class="adc-d">품목: ${esc(o.prod)}</span>` : ''}</div>
        <div class="adc-a"><a class="link" href="${liSearch(o.name)}" target="_blank" rel="noopener noreferrer">LinkedIn ↗</a><a class="link" href="${gq}" target="_blank" rel="noopener noreferrer">Google ↗</a></div></div></article>`;
    }).join('');
    const indOpts = [...inds.entries()].sort((x, y) => y[1] - x[1]).map(([k, n]) => `<option value="${esc(k)}"${k === f.ind ? ' selected' : ''}>${esc(k)} (${fmt(n)})</option>`).join('');
    const cond = [ksCtryNm(r.ctry), r.ind === 'food' ? '락토 추천 업종' : r.ind ? (KS_INDNM[r.ind] || r.ind) : '', (r.words || []).join(', ')].filter(Boolean).map(esc).join(' · ');
    const src = r.source === 'db' ? `<span class="pill warn" data-tip="${esc(r.apiErr || '')}">포털 대신 저장된 DB에서 찾음</span>` : `K-SURE 전체 ${fmt(r.total)}건 → 바이어 ${fmt(r.list.length)}곳 · 무료 · 호출 ${fmt(r.calls)}번`;
    const more = r.pending ? `<p class="sub muted">조건이 많아 한 번에 다 묻지 못했습니다(남은 조건 ${fmt(r.pending)}개). 업종을 하나로 좁히거나 아래 ‘DB에 모으기’를 쓰세요.</p>` : '';
    const capped = r.source !== 'db' && r.total > r.list.length && r.list.length >= 3000 ? '<p class="sub muted">화면에는 3,000곳까지만 보여 줍니다. 나머지는 시트 숨김 탭(DB)에 들어갔습니다.</p>' : '';
    return `<section class="adr" aria-labelledby="h-adr"><div class="adr-h"><h2 id="h-adr">K-SURE 바이어 · ${cond}</h2>
      <p class="sub">${src} · <b>저장</b>한 회사만 바이어 탭에 ‘담당자 찾기 전’으로 들어갑니다. K-SURE 자료에는 연락처가 없어, 저장한 뒤 LinkedIn·Hunter로 담당자를 찾습니다.</p></div>
      ${r.apiErr && r.source !== 'db' ? `<p class="sub muted">${esc(r.apiErr)}</p>` : ''}${more}${capped}${ksPayHtml(r)}
      ${r.list.length ? `<div class="ks-filter"><input type="search" id="ks-fq" class="hm-in" placeholder="결과 안에서 회사명·품목 거르기" value="${esc(f.q)}" aria-label="결과 안에서 거르기">
        <label class="ask-sel"><span class="sr">업종 거르기</span><select id="ks-find" aria-label="업종 거르기"><option value="">모든 업종 (${fmt(r.list.length)})</option>${indOpts}</select></label>
        <label class="chk"><input type="checkbox" id="ks-fresh"${f.fresh ? ' checked' : ''}> 시트에 없는 회사만</label><span class="sub">${fmt(list.length)}곳</span></div>` : ''}
      ${pagerHtml(g, '곳')}
      ${cards ? cards + pagerHtml(g, '곳', true) : `<div class="empty"><b>${r.list.length ? '거른 조건에 맞는 회사가 없습니다' : '찾은 바이어가 없습니다'}</b><span>${r.list.length ? '거르기 조건을 지워 보세요.' : '업종을 ‘락토 추천 업종 전체’로 넓히거나, 품목 단어를 영어로(예: food, flour) 바꿔 보세요.'}</span></div>`}</section>`;
  }
  function ksDbBox() {
    const a = adState(), api = S.data.api || {}, c = a.ksCol;
    if (!api.ksure || !api.ksureKey) return '';
    const prog = c ? `<span class="sub"><span class="spin"></span> 모으는 중… ${fmt(c.done)}/${fmt(c.total)}개 나라 · 새로 ${fmt(c.added)}곳</span>` : '';
    return `<div class="ks-db"><span class="sub">K-SURE 바이어 DB(시트 숨김 탭) <b>${fmt(api.ksureDb || 0)}곳</b></span>${prog}
      <button class="btn btn-sm" type="button" data-act="ks-col" data-k="one"${c ? ' disabled' : ''}>${esc(ksCtryNm(a.ksCtry))} 추천 업종 DB에 모으기</button>
      <button class="btn btn-sm" type="button" data-act="ks-col" data-k="all"${c ? ' disabled' : ''}>주요 ${KS_TOP.length}개 나라 모으기</button></div>`;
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
  const ktFileInput = (label, cls) => `<label class="${cls || 'link'} ask-file">${label}<input type="file" class="kt-csv" accept=".csv,text/csv" hidden></label>`;
  function ktFileForm() {
    const k = adState().ktImp;
    return `<div class="ch-key"><p class="sub"><b>KOTRA SNS 마케팅 수집 바이어 정보</b> CSV를 한 번 넣으면 팀 화면에서 찾을 수 있습니다. 공공데이터포털에서 로그인 없이 받는 무료 파일이고, 시트 숨김 탭(_KOTRA SNS 바이어(파일))에 들어갑니다.</p>
      <ol class="ch-steps"><li><a class="link" href="${KT_WEB}" target="_blank" rel="noopener noreferrer">대한무역투자진흥공사_SNS 마케팅 수집 바이어 정보 ↗</a>에서 CSV 다운로드</li>
        <li>아래 버튼으로 파일을 고르면, 회사명이 정상적인 줄만 골라 같은 회사를 한 줄로 묶어 넣습니다(self-employed·none·student·도시 이름 같은 줄은 뺌).</li></ol>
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
    a.loading = true; a.err = ''; a.errCode = ''; renderDiscover();
    try {
      const r = await apiGet({action: 'kotra', q: a.q.trim(), ctry: a.ktCtry, scope: a.ktScope});
      a.kt = r; a.ktF = {q: '', fresh: false};
      toast(r.list.length ? `바이어 ${fmt(r.total)}곳 · 무료` : '조건에 맞는 바이어가 없습니다', !r.list.length);
    } catch (e) { a.err = e.message || String(e); a.errCode = e.code || ''; }
    a.loading = false;
    if (S.page === 'discover') renderDiscover();
  }
  function adKtRes() {
    const a = adState(), r = a.kt;
    if (!r) return '';
    const ix = adIndex(), f = a.ktF || (a.ktF = {q: '', fresh: false}), fq = f.q.trim().toLowerCase(), m = r.meta || ktMeta() || {};
    const list = r.list.filter((o) => (!fq || (o.name + ' ' + o.what + ' ' + o.city).toLowerCase().includes(fq)) && (!f.fresh || !ix.co(o.name).length));
    const g = pageOf('kt', list, r);
    const cards = g.items.map((o) => {
      const rows = ix.co(o.name), en = ktNm(o.ctry, true);
      const item = {src: 'kotra', name: o.name, country: en, city: o.city, what: o.what, hs: o.hs, n: o.n, date: m.date || '', recommend: adRec()};
      const i = adReg(item), busy = adBusy('c:' + adKey(o.name));
      const gq = 'https://www.google.com/search?q=' + encodeURIComponent(`"${o.name}" ${o.city.split(',')[0]} ${en}`.trim());
      return `<article class="adc${rows.length ? ' saved' : ''}"><div class="adc-h">
        <div class="adc-s">${rows.length ? adSavedPill(rows) : `<button class="btn btn-sm btn-primary" type="button" data-act="ad-co" data-i="${i}"${busy ? ' disabled' : ''}>${busy ? '<span class="spin"></span>' : '저장'}</button>`}</div>
        <div class="adc-t"><b>${esc(o.name)}</b><span class="sub">${[esc(ktNm(o.ctry)), o.city ? esc(o.city) : '', o.n > 1 ? `<span class="muted" data-tip="KOTRA SNS 광고로 문의한 횟수">문의 ${fmt(o.n)}건</span>` : ''].filter(Boolean).join(' · ')}</span>
          ${o.what ? `<span class="adc-d">관심상품: ${esc(o.what)}</span>` : ''}${o.hs ? `<span class="adc-d muted">HS ${esc(o.hs)}${o.hsNm ? ' · ' + esc(o.hsNm) : ''}</span>` : ''}</div>
        <div class="adc-a"><a class="link" href="${liSearch(o.name)}" target="_blank" rel="noopener noreferrer">LinkedIn ↗</a><a class="link" href="${gq}" target="_blank" rel="noopener noreferrer">Google ↗</a></div></div></article>`;
    }).join('');
    const top = r.ctry ? '' : (r.ctrys || []).filter(([c]) => /^[A-Z]{2}$/.test(c)).slice(0, 8).map(([c, n]) => `<button type="button" class="ask-chip" data-act="kt-ctry" data-k="${esc(c)}">${esc(ktNm(c))} ${fmt(n)}</button>`).join('');
    const cond = [r.ctry ? ktNm(r.ctry) : '모든 나라', r.scope === 'all' ? '모든 품목' : '식품 관심', (r.words || []).join(', ')].filter(Boolean).map(esc).join(' · ');
    return `<section class="adr" aria-labelledby="h-adr"><div class="adr-h"><h2 id="h-adr">KOTRA SNS 바이어 · ${cond}</h2>
      <p class="sub">시트에 넣은 ${fmt(m.rows || 0)}곳 중 ${fmt(r.total)}곳${r.total > r.list.length ? ` (화면에는 ${fmt(r.list.length)}곳)` : ''} · 무료 · ${(r.words || []).length > 1 ? '맞은 단어가 많은 순, 같으면 문의 많은 순' : '문의 많은 순'}. <b>저장</b>한 회사만 바이어 탭에 ‘담당자 찾기 전’으로 들어갑니다.
        광고를 보고 남긴 문의라 관심상품이 여러 분야에 걸친 회사가 많습니다. 저장하기 전에 회사 사이트·LinkedIn으로 식품 수입·유통을 하는지 확인하세요.</p></div>
      ${top ? `<div class="ask-chips kt-top" role="group" aria-label="많은 나라">${top}</div>` : ''}
      ${r.list.length ? `<div class="ks-filter"><input type="search" id="kt-fq" class="hm-in" placeholder="결과 안에서 회사명·관심상품·도시 거르기" value="${esc(f.q)}" aria-label="결과 안에서 거르기">
        <label class="chk"><input type="checkbox" id="kt-fresh"${f.fresh ? ' checked' : ''}> 시트에 없는 회사만</label><span class="sub">${fmt(list.length)}곳</span></div>` : ''}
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
    const eng = people ? '' : `<div class="ask-eng" role="group" aria-label="회사 찾는 곳">${[['hunter', 'Hunter', '무료'], ['apollo', 'Apollo', '1크레딧'], ['ksure', 'K-SURE', '무료'], ['kotra', 'KOTRA', '무료']].map(([k, l, c]) => `<button type="button" class="ask-chip${a.eng === k ? ' on' : ''}" data-act="ad-eng" data-k="${k}" aria-pressed="${a.eng === k}">${l} <span class="muted">${c}</span></button>`).join('')}</div>`;
    const dis = on && key ? '' : ' disabled';
    return `${old}<section class="ask${top ? ' ask-top' : ''}" aria-labelledby="h-ask">
      ${top ? '' : `<div class="ask-mark" aria-hidden="true">${icon(people ? 'users' : 'building')}</div>`}
      <h2 id="h-ask" class="ask-h">${people ? '어떤 바이어를 찾을까요?' : '어떤 회사를 찾을까요?'}</h2>
      ${top ? '' : `<p class="ask-sub">${people ? '바이어 특징이나 품목을 적으면 Apollo에서 담당자를 찾아 <b>회사별로</b> 묶어 보여 줍니다. 찾기는 크레딧을 쓰지 않습니다.'
        : kt ? 'KOTRA가 메타·링크드인 광고로 받은 <b>해외 바이어 문의</b>(공공데이터포털 파일)를 시트에 넣어 두고 <b>관심상품·HS 코드·회사명</b>으로 찾습니다. <b>무료</b>이고, 회사명이 정상적인 줄만 넣었습니다. 연락처는 없어 저장한 뒤 담당자를 찾습니다.'
        : ks ? '한국무역보험공사(K-SURE)가 가진 해외 바이어를 <b>나라·업종코드·품목 단어</b>로 찾습니다. <b>무료</b> 공공데이터이고, 찾은 바이어는 시트 숨김 탭(DB)에 쌓여 포털이 막혀도 다시 찾을 수 있습니다. 연락처는 없어 저장한 뒤 담당자를 찾습니다.'
        : hunter ? '회사 특징 단어와 나라·업종으로 Hunter에서 회사를 찾습니다. <b>무료</b>이고 한 번에 최대 100곳입니다. 품목을 실제로 수입하는지는 ‘공개 자료로 수입사 찾기’(HS 코드)로 확인하세요.'
        : '회사 특징 단어로 Apollo 회사 목록을 찾습니다. 한 번 찾을 때(최대 25곳) <b>크레딧 1개</b>를 씁니다.'}</p>`}
      ${people ? `<p class="ask-paid"><b>바이어 발굴은 Apollo 유료 플랜을 구매해야 사용할 수 있습니다.</b> 무료 플랜 계정의 API 키로는 담당자·회사 검색이 막혀 ‘플랜이 막혀 있음’ 안내만 나옵니다. 유료 플랜이 없으면 ‘회사 발굴’(Hunter 무료)과 ‘공개 자료로 수입사 찾기’를 쓰세요. <a class="link" href="https://www.apollo.io/pricing" target="_blank" rel="noopener noreferrer">Apollo 요금제 ↗</a></p>` : ''}${eng}${keyBox}
      <form class="ask-box" id="ad-form" autocomplete="off">
        <textarea id="ad-q" rows="${top ? 1 : 2}" placeholder="${people ? '예: 미국 아시아 식품 수입사 구매 담당자, korean grocery' : hunter ? '예: korean food, asian grocery (쉼표로 여러 단어, 비워 두면 나라·업종만으로 찾음)' : kt ? '관심상품·회사명 단어 예: food, noodle, 1901 (쉼표로 여러 개 · 숫자는 HS 코드 앞자리 · 비워 두면 나라만으로 찾음)' : ks ? '품목 단어 예: flour, noodle, 김치 (쉼표로 여러 개 · 비워 두면 나라·업종만으로 찾음 · 5자리 숫자는 업종코드)' : '예: asian grocery, food import (쉼표로 여러 단어)'}" aria-label="검색어"${dis}>${esc(a.q)}</textarea>
        ${people && a.domain ? `<div class="ask-dom">회사 도메인 <b>${esc(a.domain)}</b> 안에서만 <button type="button" class="link" data-act="ad-dom-x">조건 빼기 ✕</button></div>` : ''}
        <div class="ask-tools">${ks ? ksCtrySel(a.ksCtry) + ksIndSel(a.ksInd) : kt ? ktCtrySel(a.ktCtry) + ktScopeSel(a.ktScope) : `${sel('ad-country', AD_COUNTRIES, a.country, '나라')}${hunter ? sel('ad-ind', HU_INDS, a.ind, '업종') : ''}${people ? sel('ad-roles', AD_ROLES, a.roles, '직함') : sel('ad-size', AD_SIZES, a.size, '직원 수')}`}
          <span class="ask-cost">${people ? '0크레딧' : hunter || ks || kt ? '무료' : '1크레딧'}</span>
          <button class="ask-go" type="submit" aria-label="찾기"${dis || (a.loading ? ' disabled' : '')}>${a.loading ? '<span class="spin"></span>' : icon('arrow')}</button></div>
      </form>
      <div class="ask-chips" role="group" aria-label="품목·예시">${chips}</div>
      <div class="ask-foot"><label class="ask-sel ask-save">저장할 탭 <select id="ad-sheet" aria-label="저장할 바이어 탭">${sheetOpts}</select></label>
        ${kt ? ktFootHtml() : ks ? `<span class="sub">K-SURE 웹 <a class="link" href="${KS_WEB}" target="_blank" rel="noopener noreferrer">Find Buyer ↗</a> · 자료: 한국무역보험공사 바이어 검색·수출결제정보 (공공데이터포털)</span>`
          : hunter ? `<span class="sub">같은 검색을 <a class="link" href="${liCoSearch(a.q || (AD_COUNTRIES.find(([k]) => k === a.country) || ['', ''])[0] + ' food importer')}" target="_blank" rel="noopener noreferrer">LinkedIn에서 열기 ↗</a> · <a class="link" href="${HU_WEB}" target="_blank" rel="noopener noreferrer">Hunter 웹 ↗</a></span>`
          : `<span class="sub">Apollo 웹에서 찾았다면 <a class="link" href="${AP_WEB[a.mode]}" target="_blank" rel="noopener noreferrer">Apollo 웹 ↗</a> → 내보내기(CSV) → <label class="link ask-file">CSV 넣기<input type="file" id="ad-csv" accept=".csv,text/csv" hidden></label></span>`}</div>
      ${ks ? ksDbBox() : ''}
    </section>`;
  }
  const adSavedPill = (rows) => `<span class="pill ok" data-tip="${esc(rows.map((r) => `${r.label} ${r.row}행`).slice(0, 4).join(' · '))}">저장됨</span>`;
  function adPersonLi(p, ix, co) {
    const got = ix.person(p), key = 'p:' + p.id + p.name, i = adReg(p), busy = adBusy(key);
    const nm = got && !got.masked ? got.name : adPlain(p.name);
    const right = got && !got.masked ? `<a class="link" href="${buyerHref(got.id)}">저장됨 · 상세 ↗</a>`
      : `${got ? '<span class="pill">가린 이름으로 저장됨</span>' : `<button class="btn btn-sm" type="button" data-act="ad-p" data-i="${i}"${busy ? ' disabled' : ''}>${busy ? '<span class="spin"></span>' : '담당자 저장'}</button>`}
        ${p.full || !p.id ? '' : `<button class="btn btn-sm btn-primary" type="button" data-act="ad-rv" data-i="${i}"${busy ? ' disabled' : ''} data-tip="Apollo에서 이메일·LinkedIn을 열고(1크레딧) 시트에 실제 이름으로 저장합니다">정보 열기 · 1크레딧</button>`}`;
    return `<li class="pb-r"><span class="av" aria-hidden="true">${esc((adPlain(p.name)[0] || '?').toUpperCase())}</span>
      <div class="pb-n"><span class="pb-nm"><b>${esc(nm)}</b>${p.full ? '' : got && !got.masked ? '' : ' <span class="muted" data-tip="Apollo 사람 검색은 성 일부를 가려서 줍니다. 정보 열기를 하면 전체 이름이 나옵니다.">성 일부 가림</span>'}</span>
        <span class="sub">${esc(p.title || '직함 없음')}${p.place ? ' · ' + esc(p.place) : ''}${co && p.email ? ' · ' + esc(p.email) : ''}</span></div>
      <div class="pb-t">${p.hasEmail || p.email ? '<span class="pill new">이메일 있음</span>' : ''}</div><div class="pb-a">${right}</div></li>`;
  }
  function adPeopleRes() {
    const a = adState(), r = a.people;
    if (!r) return '';
    const ix = adIndex(), groups = new Map();
    r.list.forEach((p) => { const k = adKey(p.org); if (!groups.has(k)) groups.set(k, {name: p.org, domain: p.domain, country: p.country || adCountry(p.place), people: []}); const g = groups.get(k); if (!g.domain && p.domain) g.domain = p.domain; g.people.push(p); });
    const csvOrgs = new Map((a.csvOrgs && r.csv ? a.csvOrgs : []).map((o) => [adKey(o.name), o]));
    const cards = [...groups.entries()].map(([k, g]) => {
      const rows = ix.co(g.name), o = csvOrgs.get(k) || {}, item = Object.assign({name: g.name, domain: g.domain, country: g.country, recommend: adRec(),
        note: r.csv ? [o.industry, o.employees ? '직원 ' + o.employees + '명' : '', o.city].filter(Boolean).join(' · ') : `Apollo 바이어 발굴 ‘${r.q || g.domain}’ · 담당자 후보 ${g.people.length}명`}, r.csv ? {website: o.website, linkedin: o.linkedin, csv: true} : {});
      const ck = 'c:' + k, i = adReg(item), busy = adBusy(ck);
      return `<article class="adc${rows.length ? ' saved' : ''}"><div class="adc-h">
        <div class="adc-s">${rows.length ? adSavedPill(rows) : `<button class="btn btn-sm btn-primary" type="button" data-act="ad-co" data-i="${i}"${busy ? ' disabled' : ''}>${busy ? '<span class="spin"></span>' : '저장'}</button>`}</div>
        <div class="adc-t"><b>${esc(g.name)}</b><span class="sub">${[g.domain ? `<a class="link" href="https://${esc(g.domain)}" target="_blank" rel="noopener noreferrer">${esc(g.domain)} ↗</a>` : '', esc(g.country || ''), `담당자 후보 ${g.people.length}명`].filter(Boolean).join(' · ')}</span></div>
        <div class="adc-a"><a class="link" href="${liSearch(g.name)}" target="_blank" rel="noopener noreferrer">LinkedIn ↗</a></div></div>
        <ul class="pb">${g.people.map((p) => adPersonLi(p, ix, r.csv)).join('')}</ul></article>`;
    }).join('');
    const more = !r.csv && r.last >= 25 && r.page < 20 && r.list.length < r.total;
    return `<section class="adr" aria-labelledby="h-adr"><div class="adr-h"><h2 id="h-adr">${r.csv ? `CSV <b>${esc(r.q)}</b>` : `“${esc(r.q || r.domain)}”`}${r.qEn ? ` <span class="muted">→ ${esc(r.qEn)}</span>` : ''}</h2>
      <p class="sub">${r.csv ? `담당자 ${fmt(r.list.length)}명 · 회사 ${fmt(groups.size)}곳` : `Apollo 전체 ${fmt(r.total)}명 중 ${fmt(r.list.length)}명 · 회사 ${fmt(groups.size)}곳${r.country ? ' · ' + esc(r.country) : ''}${r.domain ? ' · ' + esc(r.domain) : ''} · 0크레딧`} · <b>저장</b>한 회사와 담당자만 바이어 탭에 들어가고 ‘저장한 회사’에 모입니다.</p></div>
      ${cards || `<div class="empty"><b>찾은 사람이 없습니다</b><span>${a.roles === 'buy' ? '직함을 “직함 상관없음”으로 바꾸거나 ' : ''}검색어를 짧게(예: asian food) 바꿔 보세요. 한글은 영어로 옮겨 찾습니다.</span></div>`}
      ${more ? `<div class="adr-more"><button class="btn" type="button" data-act="ad-more"${a.loading ? ' disabled' : ''}>${a.loading ? '<span class="spin"></span> 찾는 중' : '25명 더 보기 · 0크레딧'}</button></div>` : ''}</section>`;
  }
  function adOrgsRes() {
    const a = adState(), r = a.orgs;
    if (!r) return '';
    const ix = adIndex();
    const cards = r.list.map((o) => {
      const rows = ix.co(o.name), item = {name: o.name, domain: o.domain, website: o.website, linkedin: o.linkedin, country: o.country, csv: !!o.csv, recommend: adRec(),
        note: [o.industry, o.employees ? '직원 ' + fmt(Number(o.employees) || 0) + '명' : '', o.city, o.phone ? '전화 ' + o.phone : '', o.keywords && o.keywords.length ? o.keywords.slice(0, 4).join(', ') : ''].filter(Boolean).join(' · ')};
      const ck = 'c:' + adKey(o.name), i = adReg(item), busy = adBusy(ck), f = adReg(o);
      return `<article class="adc${rows.length ? ' saved' : ''}"><div class="adc-h">
        <div class="adc-s">${rows.length ? adSavedPill(rows) : `<button class="btn btn-sm btn-primary" type="button" data-act="ad-co" data-i="${i}"${busy ? ' disabled' : ''}>${busy ? '<span class="spin"></span>' : '저장'}</button>`}</div>
        <div class="adc-t"><b>${esc(o.name)}</b><span class="sub">${[o.domain ? `<a class="link" href="https://${esc(o.domain)}" target="_blank" rel="noopener noreferrer">${esc(o.domain)} ↗</a>` : '', esc([o.city, o.country].filter(Boolean).join(', ')), o.employees ? '직원 ' + esc(fmt(Number(o.employees) || 0)) + '명' : '', esc(o.industry || '')].filter(Boolean).join(' · ')}</span>
          ${o.keywords && o.keywords.length ? `<span class="adc-kw">${o.keywords.slice(0, 5).map((k) => `<span class="tagc">${esc(k)}</span>`).join('')}</span>` : ''}</div>
        <div class="adc-a">${o.linkedin ? `<a class="link" href="${esc(o.linkedin)}" target="_blank" rel="noopener noreferrer">LinkedIn ↗</a>` : `<a class="link" href="${liSearch(o.name)}" target="_blank" rel="noopener noreferrer">LinkedIn ↗</a>`}
          <button class="btn btn-sm" type="button" data-act="ad-find" data-i="${f}"${o.domain ? '' : ' disabled'} data-tip="이 회사 도메인 안에서 구매·수입 담당자를 찾습니다 (0크레딧)">담당자 찾기</button></div></div></article>`;
    }).join('');
    const more = !r.csv && r.page < (r.pages || 1) && r.page < 20;
    return `<section class="adr" aria-labelledby="h-adr"><div class="adr-h"><h2 id="h-adr">${r.csv ? `CSV <b>${esc(r.q)}</b>` : `“${esc(r.q)}”`}${r.qEn ? ` <span class="muted">→ ${esc(r.qEn)}</span>` : ''}</h2>
      <p class="sub">${r.csv ? `회사 ${fmt(r.list.length)}곳` : `Apollo 전체 ${fmt(r.total)}곳 중 ${fmt(r.list.length)}곳${r.country ? ' · ' + esc(r.country) : ''}${r.cached ? ' · 저장본(0크레딧)' : ''}`} · <b>저장</b>한 회사만 바이어 탭에 ‘담당자 찾기 전’으로 들어갑니다.</p></div>
      ${cards || '<div class="empty"><b>찾은 회사가 없습니다</b><span>단어를 줄이거나(예: asian food) 나라·규모 조건을 빼 보세요.</span></div>'}
      ${more ? `<div class="adr-more"><button class="btn" type="button" data-act="ad-more"${a.loading ? ' disabled' : ''}>${a.loading ? '<span class="spin"></span> 찾는 중' : '25곳 더 보기 · 1크레딧'}</button></div>` : ''}</section>`;
  }
  function adHuRes() {
    const a = adState(), r = a.hu, api = S.data.api || {};
    if (!r) return '';
    const ix = adIndex(), hits = adSheetHits().slice(0, 12), indL = (HU_INDS.find(([k]) => k === r.ind) || ['', ''])[1];
    const mine = hits.length ? `<div class="hu-mine"><b>내 시트에 이미 있는 회사 ${fmt(hits.length)}곳</b> ${hits.map((c) => `<a class="tagc" href="${buyerHref(c.rows[0].id)}">${esc(c.name)}</a>`).join(' ')}</div>` : '';
    const hg = pageOf('hu', r.list.slice().sort((x, y) => ((y.emails || {}).total || 0) - ((x.emails || {}).total || 0)), r);
    const cards = hg.items.map((o) => {
      const rows = ix.co(o.name), e = o.emails || {}, item = {src: 'hunter', name: o.name, domain: o.domain, country: o.country, emails: e.total || 0, recommend: adRec(),
        note: [o.industry, o.headcount ? '직원 ' + o.headcount + '명' : '', o.city, o.keywords && o.keywords.length ? o.keywords.slice(0, 4).join(', ') : ''].filter(Boolean).join(' · ')};
      const ck = 'c:' + adKey(o.name), i = adReg(item), busy = adBusy(ck), f = adReg(o);
      const mail = e.total ? `<span class="pill ${e.personal ? 'new' : ''}" data-tip="Hunter가 이 도메인에서 찾은 이메일 수 (개인 ${fmt(e.personal || 0)} · 대표 ${fmt(e.generic || 0)}). 열람은 Hunter 도메인 검색(크레딧)으로 합니다">이메일 ${fmt(e.total)}개</span>` : '<span class="pill warn" data-tip="Hunter가 이 회사 이메일을 아직 못 찾았습니다. LinkedIn·웹사이트로 연락처를 찾아야 합니다">이메일 0</span>';
      const m = (a.huMail || {})[o.domain], mk = 'm:' + o.domain, mBusy = adBusy(mk), hid = !!(a.huHide || {})[o.domain];
      // 연 담당자 목록 숨기기/펼치기: 숨기면 다른 회사처럼 한 줄 카드
      const tog = m ? `<button class="btn btn-sm hu-tog" type="button" data-act="hu-tog" data-d="${esc(o.domain)}" aria-expanded="${!hid}">${hid ? '목록 펼치기 ▾' : '목록 숨기기 ▴'}</button>` : '';
      const mailBtn = !api.hunterDomain || !api.hunterKey || !e.total ? '' : m ? `<span class="pill ${m.people.length ? 'ok' : 'warn'}">${m.people.length ? `담당자 ${m.people.length}명` : '담당자 없음'}</span>${tog}`
        : `<button class="btn btn-sm hu-mail" type="button" data-act="hu-mail" data-i="${f}"${mBusy ? ' disabled' : ''} data-tip="Hunter 도메인 검색으로 구매·경영·영업 담당자 이메일을 최대 10명까지 엽니다. 찾았을 때만 1크레딧, 이번 달에 이미 찾은 회사는 0크레딧">${mBusy ? '<span class="spin"></span>' : icon('mail')}<span>담당자 이메일</span></button>`;
      return `<article class="adc${rows.length ? ' saved' : ''}${e.total ? '' : ' dim'}"><div class="adc-h">
        <div class="adc-s">${rows.length ? adSavedPill(rows) : `<button class="btn btn-sm btn-primary" type="button" data-act="ad-co" data-i="${i}"${busy ? ' disabled' : ''}>${busy ? '<span class="spin"></span>' : '저장'}</button>`}</div>
        <div class="adc-t"><b>${esc(o.name)}</b><span class="sub">${[`<a class="link" href="https://${esc(o.domain)}" target="_blank" rel="noopener noreferrer">${esc(o.domain)} ↗</a>`, esc([o.city, o.country].filter(Boolean).join(', ')), o.headcount ? '직원 ' + esc(o.headcount) + '명' : '', esc(o.industry || '')].filter(Boolean).join(' · ')}</span>
          ${o.desc ? `<span class="adc-d">${esc(o.desc)}</span>` : ''}
          ${o.keywords && o.keywords.length ? `<span class="adc-kw">${o.keywords.slice(0, 5).map((k) => `<span class="tagc">${esc(k)}</span>`).join('')}</span>` : ''}</div>
        <div class="adc-a">${mail}${mailBtn}<a class="link" href="${liSearch(o.name)}" target="_blank" rel="noopener noreferrer">LinkedIn ↗</a>
          ${api.apolloKey ? `<button class="btn btn-sm" type="button" data-act="ad-find" data-i="${f}" data-tip="이 회사 도메인 안에서 구매·수입 담당자를 Apollo로 찾습니다 (0크레딧)">담당자 찾기</button>` : ''}</div></div>${m && !hid ? huPeopleHtml(o, m, ix) : ''}</article>`;
    }).join('');
    const cond = [r.qEn || r.q, r.country, indL, r.size ? (AD_SIZES.find(([k]) => k === r.size) || ['', ''])[1] : ''].filter(Boolean).map(esc).join(' · ');
    return `<section class="adr" aria-labelledby="h-adr"><div class="adr-h"><h2 id="h-adr">${r.q ? `“${esc(r.q)}”` : '조건으로 찾기'}${r.qEn ? ` <span class="muted">→ ${esc(r.qEn)}</span>` : ''}</h2>
      <p class="sub"><span data-tip="Hunter는 회사 웹사이트에 적힌 업종·키워드가 검색어와 맞는 회사를 고릅니다(단어 중 하나만 맞아도 포함). 실제 수입 품목은 ‘공개 자료로 수입사 찾기’나 회사 사이트로 확인하세요">Hunter 전체 ${fmt(r.total)}곳 중 ${fmt(r.list.length)}곳</span> · ${cond} · 무료${r.ai ? ` · <span data-tip="단어 조건으로 0곳이라 같은 말을 문장으로 다시 찾았습니다: ${esc(r.ai)}">문장 검색(AI)으로 다시 찾음</span>` : ''} · 이메일 많은 순 · <b>저장</b>한 회사만 바이어 탭에 ‘담당자 찾기 전’으로 들어갑니다. <a class="link" href="${liCoSearch(r.qEn || r.q || r.country)}" target="_blank" rel="noopener noreferrer">LinkedIn에서 같은 검색 ↗</a></p>
      ${(S.data.api || {}).hunterMore ? huMoreHtml(r) : r.total > r.list.length ? '<p class="sub muted">무료 플랜은 한 번에 100곳까지만 봅니다. 나라·업종·직원 수를 좁히면 다른 회사가 나옵니다.</p>' : ''}
      ${r.list.length && r.list.length < 10 && r.ind !== 'any' && !r.ai ? '<p class="sub muted">결과가 적으면 업종을 ‘업종 상관없음’으로 바꿔 보세요. 더 넓게 찾지만 식당·소매점이 섞일 수 있습니다.</p>' : ''}
      ${r.list.length && !r.list.some((o) => o.industry || o.desc) ? '<p class="sub muted">Hunter 무료 플랜은 회사명·도메인·이메일 수만 줍니다. 업종·규모는 도메인 링크나 LinkedIn으로 확인하세요.</p>' : ''}</div>
      ${mine}${pagerHtml(hg, '곳')}
      ${cards ? cards + pagerHtml(hg, '곳', true) : `<div class="empty"><b>찾은 회사가 없습니다</b><span>단어를 줄이거나(예: asian food) 업종을 “식품 업종 전체”로 넓혀 보세요.${r.aiNote ? ' ' + esc(r.aiNote) : ''}</span></div>`}</section>`;
  }
  function adErrHtml() {
    const a = adState();
    if (!a.err) return '';
    if (a.errCode === 'apollo_plan') return `<section class="adr"><div class="ask-plan"><b>이 Apollo 계정은 API 회사 검색이 막혀 있습니다</b><p class="sub">${esc(a.err)}</p>
      <div class="hero-act"><button class="btn btn-primary btn-sm" type="button" data-act="ad-to-people">같은 검색어로 바이어 발굴 (0크레딧)</button><a class="btn btn-sm" href="${AP_WEB.company}" target="_blank" rel="noopener noreferrer">Apollo 웹에서 회사 찾기 ↗</a><label class="btn btn-sm">CSV 넣기<input type="file" class="ad-csv2" accept=".csv,text/csv" hidden></label></div></div></section>`;
    return `<section class="adr"><div class="empty"><b>찾지 못했습니다</b><span>${esc(a.err)}</span></div></section>`;
  }
  function adPageHtml() {
    const a = adState();
    a.reg = [];
    const hunter = a.mode === 'company' && a.eng === 'hunter', ks = a.mode === 'company' && a.eng === 'ksure', kt = a.mode === 'company' && a.eng === 'kotra';
    const body = a.mode === 'people' ? adPeopleRes() : hunter ? adHuRes() : ks ? adKsRes() : kt ? adKtRes() : adOrgsRes();
    return adHeroHtml() + adErrHtml() + (a.loading && !body ? `<section class="adr"><div class="empty"><span class="spin"></span><span>${hunter ? 'Hunter' : ks ? 'K-SURE(공공데이터포털)' : kt ? 'KOTRA SNS 바이어(시트)' : 'Apollo'}에서 찾는 중…</span></div></section>` : body);
  }
  function adBind() {
    const a = adState(), h = hmState();
    const q = $('#ad-q');
    if (q) {
      q.addEventListener('input', () => { a.q = q.value; });
      q.addEventListener('keydown', (e) => { if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); adSearch(false); } });
    }
    const f = $('#ad-form'); if (f) f.addEventListener('submit', (e) => { e.preventDefault(); adSearch(false); });
    [['kt-ctry-sel', 'ktCtry'], ['kt-scope', 'ktScope']].forEach(([id, k]) => { const el = $('#' + id); if (el) el.addEventListener('change', () => { a[k] = el.value; }); });
    const tq = $('#kt-fq'), tr = $('#kt-fresh'), tf = () => a.ktF || (a.ktF = {q: '', fresh: false});
    if (tq) tq.addEventListener('input', () => { tf().q = tq.value; if (S.pg && S.pg.kt) S.pg.kt.p = 0; renderDiscover(); const x = $('#kt-fq'); if (x) { x.focus(); x.setSelectionRange(x.value.length, x.value.length); } });
    if (tr) tr.addEventListener('change', () => { tf().fresh = tr.checked; if (S.pg && S.pg.kt) S.pg.kt.p = 0; renderDiscover(); });
    document.querySelectorAll('.kt-csv').forEach((el) => el.addEventListener('change', (e) => { const file = e.target.files && e.target.files[0]; e.target.value = ''; ktImport(file); }));
    [['ks-ctry', 'ksCtry'], ['ks-ind', 'ksInd']].forEach(([id, k]) => { const el = $('#' + id); if (el) el.addEventListener('change', () => { a[k] = el.value; if (k === 'ksCtry') renderDiscover(); }); });
    const fq = $('#ks-fq'), fi = $('#ks-find'), fr = $('#ks-fresh'), kf = () => a.ksF || (a.ksF = {q: '', ind: '', fresh: false});
    if (fq) fq.addEventListener('input', () => { kf().q = fq.value; if (S.pg && S.pg.ks) S.pg.ks.p = 0; renderDiscover(); const x = $('#ks-fq'); if (x) { x.focus(); x.setSelectionRange(x.value.length, x.value.length); } });
    if (fi) fi.addEventListener('change', () => { kf().ind = fi.value; if (S.pg && S.pg.ks) S.pg.ks.p = 0; renderDiscover(); });
    if (fr) fr.addEventListener('change', () => { kf().fresh = fr.checked; if (S.pg && S.pg.ks) S.pg.ks.p = 0; renderDiscover(); });
    [['ad-country', 'country'], ['ad-roles', 'roles'], ['ad-size', 'size'], ['ad-ind', 'ind']].forEach(([id, k]) => { const el = $('#' + id); if (el) el.addEventListener('change', () => { a[k] = el.value; }); });
    const sh = $('#ad-sheet'); if (sh) sh.addEventListener('change', () => { h.sheet = sh.value; });
    document.querySelectorAll('#ad-csv, .ad-csv2').forEach((el) => el.addEventListener('change', (e) => { const file = e.target.files && e.target.files[0]; e.target.value = ''; adCsvImport(file); }));
    if (a.auto) { a.auto = false; if (S.data.api && S.data.api.apolloKey && S.data.api.apolloSearch) adSearch(false); }
  }

  function renderDiscover(sub) {
    setPage('discover');
    const cands0 = S.data.candidates || [], openCand = cands0.filter((c) => !/옮김|이미/.test(c.status)).length;
    const DSUBS = [['company', '회사 발굴', 0], ['people', '바이어 발굴 (Apollo 유료)', 0], ['search', '공개 자료로 수입사 찾기', 0], ['saved', '저장한 회사', savedCompanies().length]].concat(cands0.length ? [['cand', '후보 탭', openCand]] : []);
    if (sub && sub.indexOf('hunter/') === 0) { S.huDom = decodeURIComponent(sub.slice(7)); sub = 'hunter'; }
    if (sub) S.dsub = sub;
    if (S.dsub === 'hunter') return renderHuPeople();
    S.huShown = null;
    if (!DSUBS.some(([k]) => k === S.dsub)) S.dsub = 'company';
    const dsub = S.dsub;
    if (dsub === 'people' || dsub === 'company') { const a0 = adState(); if (a0.mode !== dsub) { a0.mode = dsub; a0.err = ''; } }
    const dnav = `<nav class="segsm dsub" aria-label="발굴">${DSUBS.map(([k, l, c]) => `<a href="#/discover${k === 'company' ? '' : '/' + k}"${k === dsub ? ' aria-current="page"' : ''}>${l}${c ? ` <span class="count">${fmt(c)}</span>` : ''}</a>`).join('')}</nav>`;
    const LEDE = {people: 'Apollo에서 구매 담당자를 사람 단위로 찾습니다. Apollo 유료 플랜이 있어야 쓸 수 있습니다.',
      company: '나라·업종·키워드로 해외 회사를 찾습니다. 괜찮은 회사는 저장해 두고, 담당자 이메일까지 찾아 연락하세요.',
      search: '각 나라 정부가 공개한 수입 기록(HS 코드)으로, 우리 품목을 실제로 수입하는 회사를 찾습니다.',
      saved: '저장한 회사와 담당자를 한곳에 모았습니다. 담당자가 없는 회사는 여기서 바로 찾을 수 있습니다.',
      cand: '예전에 후보로 모아 둔 회사입니다. 저장하면 바이어 탭으로 옮겨집니다.'};
    const d = S.data, h = hmState(), cfg = HM_SRC[h.src], cur = h[h.src] || {}, on = !!(d.api && d.api[cfg.api]), dis = on ? '' : ' disabled', uk = h.src === 'uk', uy = h.src === 'uy', co = h.src === 'co' || uy;
    const old = on ? '' : `<div class="banner b-warn" role="status"><b>${cfg.ko} 검색 꺼짐</b><span>지금 연결된 Apps Script는 이 검색을 지원하지 않는 예전 버전입니다. Code.gs·Dashboard를 새로 붙여 넣고 다시 배포하면 켜집니다. 아래 후보 목록은 시트에서 그대로 읽습니다.</span></div>`;
    const sheetOpts = d.sheets.map((x) => `<option value="${esc(x.name)}"${x.name === h.sheet ? ' selected' : ''}>${esc(x.label)}</option>`).join('');
    const tabs = `<div class="hm-tabs" role="tablist">${Object.entries(HM_SRC).map(([k, c]) => `<button type="button" role="tab" class="hm-tab${c.manual ? ' manual' : ''}" data-act="hm-src" data-k="${k}" aria-selected="${h.src === k}">${c.flag} ${c.ko} <span class="muted">${c.name}${c.manual ? ' · 수동' : ''}</span></button>`).join('')}</div>`;
    const meta = d.api && (uy ? d.api.uyMeta : d.api.dianMeta);
    const uyBar = uy ? `<div class="hm-data"><span>${meta ? `자료: <b>${esc(String(meta.from).replace(/(\d{4})(\d{2})/, '$1-$2'))} ~ ${esc(String(meta.to).replace(/(\d{4})(\d{2})/, '$1-$2'))}</b> (${fmt(meta.months)}개월) · 식품·농산물 수입 회사 ${fmt(meta.importers)}곳 · 받은 때 ${esc(meta.receivedAt || meta.fetchedAt || '')}` : '아직 우루과이 자료가 없습니다.'}${h.uyStarted ? ` · <b>GitHub에서 받는 중</b> (${esc(h.uyStarted)} 시작, 15~25분)` : ''}</span>
      ${d.api && d.api.uyButton ? `<button class="btn btn-sm" type="button" data-act="hm-uy-refresh"${on && !h.refreshing ? '' : ' disabled'}>${h.refreshing ? '<span class="spin"></span> 요청 중' : '우루과이 최신 자료 받기'}</button>` : '<span class="sub">매달 6일 자동으로 받습니다 · 버튼은 GitHub 토큰을 넣으면 켜집니다</span>'}</div>` : '';
    const dianBar = h.src === 'co' ? `<div class="hm-data"><span>${meta ? `자료: <b>${esc(meta.period || meta.year)}</b> · 식품·농산물 수입사 ${fmt(meta.food)}곳 (전체 ${fmt(meta.importers)}곳) · 받은 때 ${esc(meta.fetchedAt)}` : '아직 DIAN 자료를 받지 않았습니다. 처음 한 번 받아야 검색할 수 있습니다.'}</span>
      <button class="btn btn-sm" type="button" data-act="hm-dian-refresh"${on && !h.refreshing ? '' : ' disabled'}>${h.refreshing ? '<span class="spin"></span> 받는 중 (1~2분)' : 'DIAN 최신 자료 받기'}</button></div>` : '';
    const form = cfg.gl ? glFormHtml(h, cfg, cur, on, tabs) : cfg.manual ? `<section class="blk" aria-labelledby="h-hm"><div class="blk-h"><h2 id="h-hm">${cfg.title}</h2><p>수동 확인용 · 대시보드 자동 연동 안 됨</p></div><div class="hm-form">${tabs}<div class="hm-manual">${HM_MANUAL[h.src]}</div></div></section>` : `<section class="blk" aria-labelledby="h-hm"><div class="blk-h"><h2 id="h-hm">${cfg.title}</h2><p>${esc(cfg.note)}</p></div>
      <div class="hm-form">${tabs}${dianBar}${uyBar}
        <div class="hm-f"><span class="hm-l">품목</span><div class="chips">${cfg.codes.map(([c, l]) => `<label class="chk hm-c"><input type="checkbox" data-hm="code" value="${c}"${cur.codes.has(c) ? ' checked' : ''}${dis}><span>${esc(l)}</span></label>`).join('')}
          <input id="hm-custom" class="hm-in" type="text" inputmode="numeric" placeholder="${esc(cfg.custom)}" value="${esc(cur.custom)}"${dis}></div></div>
        <div class="hm-row">
          ${uy ? `<label class="hm-f"><span class="hm-l">원산지</span><select id="hm-uyorigin"${dis}>${[['', '전체 나라'], ['Korea', '한국'], ['China', '중국'], ['Japan', '일본'], ['Argentina', '아르헨티나'], ['Brazil', '브라질'], ['United States', '미국']].map(([v, l]) => `<option value="${esc(v)}"${v === h.uyOrigin ? ' selected' : ''}>${l}</option>`).join('')}</select></label>` : co ? '' : uk ? `<label class="hm-f"><span class="hm-l">기간</span><select id="hm-months"${dis}>${[3, 6, 12, 24].map((m) => `<option value="${m}"${m === h.months ? ' selected' : ''}>최근 ${m}개월</option>`).join('')}</select></label>
          <label class="hm-f"><span class="hm-l">수입한 달 수</span><select id="hm-min"${dis}>${[1, 3, 6].map((m) => `<option value="${m}"${m === h.min ? ' selected' : ''}>${m}개월 이상</option>`).join('')}</select></label>`
          : `<label class="hm-f"><span class="hm-l">원산지 (어느 나라에서 수입했나)</span><select id="hm-origin"${dis}>${CA_ORIGINS.map(([v, l]) => `<option value="${esc(v)}"${v === h.origin ? ' selected' : ''}>${l}</option>`).join('')}</select></label>`}
          <label class="chk"><input type="checkbox" id="hm-hide"${h.hideDup ? ' checked' : ''}><span>시트에 이미 있는 회사 숨기기</span></label>
          ${h.src === 'co' && d.api && d.api.coReg ? `<label class="chk"><input type="checkbox" id="hm-live"${h.coLive ? ' checked' : ''}><span>등기상 영업 중인 회사만</span></label>` : ''}
        </div>
        <div class="hm-f"><span class="hm-l">회사명에 들어간 단어 <span class="muted">· 쉼표로 구분 · 비우면 전체</span></span>
          <div class="hm-kw"><input id="hm-kw" class="hm-in" type="text" value="${esc(cur.kw)}"${dis}><button class="btn btn-sm" type="button" data-act="hm-kw" data-v="asia"${dis}>아시아 식품 단어</button><button class="btn btn-sm" type="button" data-act="hm-kw" data-v=""${dis}>비우기</button></div></div>
        <div class="hm-go"><button class="btn btn-primary" type="button" data-act="hm-search"${on && !h.loading && !(co && !meta) ? '' : ' disabled'}>${h.loading ? '<span class="spin"></span> 검색 중' : '검색'}</button><span class="sub">${esc(cfg.foot)}</span></div>
      </div></section>`;

    let res = '';
    if (cfg.gl) res = glResHtml(h, cfg, cur, sheetOpts);
    else if (cfg.manual) res = '';
    else if (cur.err) res = `<section class="blk"><div class="empty"><b>검색하지 못했습니다</b><span>${esc(cur.err)}</span></div></section>`;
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
      const g = pageOf('hm:' + h.src, list, r);
      const rows = g.items.map((t, j, _a, i = g.from + j) => `<tr><td class="hm-s">${hmSaveCell(t, i, h)}</td>
        <td><button type="button" class="hm-name" data-act="hm-detail" data-i="${i}" aria-expanded="${cur.open === t.name}">${esc(t.name)} <span class="hm-more">${cur.open === t.name ? '접기 ▲' : '수입 자료 ▼'}</span></button><div class="sub">${esc(t.address)} ${esc(t.postcode)}${t.outside ? ' <span class="pill warn">캐나다 밖 주소</span>' : ''}</div>${h.src === 'co' ? coRegLine(cur, t) : ''}</td>
        ${uk ? `<td class="n">${t.months}<span class="muted">/${r.months}</span></td>` : ''}${co ? `<td class="n" data-tip="${uy ? '검색한 품목의 신고 금액 합계' : '회사 전체 수입액(그해 누계, 모든 품목)'}">${usd(t.cif)}${uy && t.kg ? `<div class="sub">${tons(t.kg)}</div>` : ''}</td><td class="n">${fmt(t.decl)}${uy && t.origins ? `<div class="sub">${esc(t.origins.slice(0, 2).join(', '))}</div>` : ''}</td>` : ''}
        <td class="sub">${t.codes.map((c) => esc(c.replace(/^(\d{4})(\d{2})(\d{2})(\d{2})$/, '$1.$2.$3.$4').replace(/^(\d{4})(\d{2})(\d{2})$/, '$1.$2.$3').replace(/^(\d{4})(\d{2})$/, '$1.$2'))).join('<br>')}</td>
        <td><span class="pill ${HM_STATUS[t.status][0]}"${t.match ? ` data-tip="${esc(t.match)}"` : ''}>${HM_STATUS[t.status][1]}</span></td>
        <td><a class="link" href="${liSearch(t.name)}" target="_blank" rel="noopener noreferrer" data-tip="LinkedIn에서 회사명으로 회사를 찾습니다. 회사 페이지의 ‘직원’ 탭에서 구매·수입 담당자를 고르세요.">LinkedIn 회사 찾기 ↗</a></td></tr>
        ${cur.open === t.name ? `<tr class="hm-det"><td></td><td colspan="${uk ? 5 : co ? 6 : 4}">${hmDetailHtml(h.src, t, r)}</td></tr>` : ''}`).join('');
      cur.view = list; cur.page = g.items;
      res = `<section class="blk" aria-labelledby="h-hmr"><div class="blk-h"><h2 id="h-hmr">검색 결과 · ${cfg.flag} ${cfg.ko}</h2><p>${head} (새 회사 ${fmt(n.new)} · 후보 탭 ${fmt(n.candidate)} · 바이어 시트 ${fmt(n.buyer)})${r.notes && r.notes.length ? ' · ' + r.notes.map(esc).join(' · ') : ''}${h.src === 'co' && cur.regErr ? ` · <span class="pill warn" data-tip="${esc(cur.regErr)}">등기 정보를 불러오지 못함</span>` : h.src === 'co' && cur.regAsOf ? ` · 대표·등기 상태: 상공회의소 등기 공개 자료(${esc(cur.regAsOf)} 기준)` : ''}</p></div>
        ${hmBar(g.items, sheetOpts, h)}${pagerHtml(g, '곳')}
        ${list.length ? `<div class="tw"><table class="plain hm-t"><thead><tr><th></th><th>회사 · ${uy ? 'RUT' : co ? 'NIT' : '주소'}</th>${uk ? '<th style="text-align:right">수입한 달</th>' : ''}${co ? `<th style="text-align:right">${uy ? '품목 수입액·중량' : '전체 수입액'}</th><th style="text-align:right">${uy ? '신고·원산지' : '신고 건수'}</th>` : ''}<th>품목</th><th>시트</th><th></th></tr></thead><tbody>${rows}</tbody></table></div>${pagerHtml(g, '곳', true)}` : `<div class="empty"><b>조건에 맞는 회사가 없습니다</b><span>${uk ? '회사명 단어를 비우거나 기간을 늘려 보세요.' : co ? '품목 코드를 짧게(예: 1901) 하거나 회사명 단어를 비워 보세요.' : '원산지를 “전체 나라”로 바꾸거나 품목을 늘려 보세요.'}</span></div>`}</section>`;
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
          <td class="hm-act">${done ? '' : `<a class="link" href="${liSearch(c.name)}" target="_blank" rel="noopener noreferrer" data-tip="LinkedIn에서 회사명으로 회사를 찾습니다. 회사 페이지의 ‘직원’ 탭에서 구매·수입 담당자를 고르세요.">LinkedIn 회사 찾기 ↗</a><button class="btn btn-sm" type="button" data-act="hm-move" data-i="${i}"${can ? '' : ' disabled'}>저장</button>`}</td></tr>`;
      }).join('')}</tbody></table></div>${pagerHtml(cg, '곳', true)}` : ''}
      <p class="sub" style="padding:0 18px 14px">바이어 탭으로 옮기면 회사명·회사 소개(자료 근거)·국가가 채워진 새 행이 생기고, 파이프라인 첫 화면 ① 발굴 단계에 나타납니다. 담당자(바이어 명·직책·LinkedIn)는 찾은 뒤 시트에 적어 주세요.</p></section>`;

    const ad = dsub === 'people' || dsub === 'company';
    const body = ad ? adPageHtml() : dsub === 'saved' ? discSavedHtml() : dsub === 'cand' ? candHtml : `${old}${form}${res}`;
    $('#main').innerHTML = `<section class="page-head"><div><h1>바이어 발굴</h1><p class="lede">${LEDE[dsub]}</p></div></section>${dnav}${body}`;
    if (ad) adBind();
    if (ad && S.huY != null) { const y = S.huY; S.huY = null; requestAnimationFrame(() => window.scrollTo(0, y)); }
    if (dsub === 'saved') {
      const dq = $('#dsv-q');
      if (dq) dq.addEventListener('input', () => { S.dq = dq.value; clearTimeout(S.dqT); S.dqT = setTimeout(() => { const pos = dq.selectionStart; renderDiscover(); const n = $('#dsv-q'); if (n) { n.focus(); n.setSelectionRange(pos, pos); } }, 250); });
      document.querySelectorAll('details.sv').forEach((el) => el.addEventListener('toggle', () => { (S.dopen || (S.dopen = {}))[el.dataset.k] = el.open; }));
    }
    const bind = (id, ev, fn) => { const el = $('#' + id); if (el) el.addEventListener(ev, fn); };
    bind('hm-custom', 'input', (e) => { cur.custom = e.target.value; });
    bind('hm-kw', 'input', (e) => { cur.kw = e.target.value; });
    bind('hm-months', 'change', (e) => { h.months = Number(e.target.value); });
    bind('hm-min', 'change', (e) => { h.min = Number(e.target.value); });
    bind('hm-origin', 'change', (e) => { h.origin = e.target.value; });
    bind('hm-uyorigin', 'change', (e) => { h.uyOrigin = e.target.value; });
    bind('hm-glorigin', 'change', (e) => { cur.origin = e.target.value; });
    bind('hm-q', 'input', (e) => { cur.q = e.target.value; if (h.src === 'ph') phBmSync(); });
    bind('tw-boft', 'change', (e) => { const f = e.target.files && e.target.files[0]; e.target.value = ''; twBoftImport(f); });
    bind('ph-paste', 'paste', (e) => { const txt = (e.clipboardData && e.clipboardData.getData('text')) || ''; if (/^\s*LKPH1/.test(txt)) setTimeout(() => phImport(txt), 0); });
    bind('hm-hide', 'change', (e) => { h.hideDup = e.target.checked; renderDiscover(); });
    document.querySelectorAll('details.gl-col').forEach((el) => el.addEventListener('toggle', () => { (h.colOpen || (h.colOpen = {}))[el.dataset.k] = el.open; }));
    bind('hm-live', 'change', (e) => { h.coLive = e.target.checked; renderDiscover(); });
    bind('hm-sheet', 'change', (e) => { h.sheet = e.target.value; });
    document.querySelectorAll('[data-hm="code"]').forEach((el) => el.addEventListener('change', () => { el.checked ? cur.codes.add(el.value) : cur.codes.delete(el.value); }));
    document.querySelectorAll('[data-hm="pick"]').forEach((el) => el.addEventListener('change', () => {
      const t = cur.view[Number(el.value)]; if (!t) return;
      el.checked ? cur.sel.add(t.name) : cur.sel.delete(t.name);
      const c = $('#hm-n'); if (c) c.textContent = cur.sel.size;
    }));
  }

  /* 회사 상세: 나라마다 공개 범위가 달라 보여 주는 내용이 다릅니다 */
  const gbp = (n) => '£' + (n >= 1e6 ? (n / 1e6).toFixed(1) + 'M' : n >= 1e3 ? Math.round(n / 1e3) + 'K' : fmt(Math.round(n)));
  const cad = (n) => 'C$' + (n >= 1e6 ? (n / 1e6).toFixed(1) + 'M' : n >= 1e3 ? Math.round(n / 1e3) + 'K' : fmt(Math.round(n)));
  const tons = (kg) => (kg >= 1e6 ? fmt(Math.round(kg / 1e3)) + 't' : kg >= 1e3 ? (kg / 1e3).toFixed(1) + 't' : fmt(Math.round(kg)) + 'kg');
  const codeFmt = (c) => String(c).replace(/^(\d{4})(\d{2})(\d{2})(\d{2})$/, '$1.$2.$3.$4').replace(/^(\d{4})(\d{2})(\d{2})$/, '$1.$2.$3').replace(/^(\d{4})(\d{2})$/, '$1.$2');
  const bars = (rows, total, money) => `<ul class="hm-bars">${rows.map((x) => `<li${x.hl ? ' class="hl"' : ''}><span class="nm">${esc(x.label)}</span><span class="bar"><i style="width:${total ? Math.max(2, Math.round(x.value / total * 100)) : 0}%"></i></span><span class="v">${money(x.value)}${x.extra ? ` <span class="muted">${x.extra}</span>` : ''}</span></li>`).join('')}</ul>`;
  function coRegHtml(cur, t) {
    if (!(S.data.api && S.data.api.coReg)) return '';
    const g = (cur.reg || {})[t.nit], title = `<div class="hm-l">등기 정보 <span class="muted">· 상공회의소 등기(RUES) 공개 자료${cur.regAsOf ? ' · ' + esc(cur.regAsOf) + ' 기준' : ''}</span></div>`;
    if (!g) return title + `<p class="sub">${cur.regReq && cur.regReq.has(t.nit) ? '<span class="spin"></span> 불러오는 중…' : esc(cur.regErr || '불러오지 않았습니다.')}</p>`;
    if (g.none) return title + '<p class="sub">공개 등기 자료에서 이 NIT를 찾지 못했습니다.</p>';
    const st = coRegState(g);
    return title + `<div class="hm-kpis hm-reg"><div><span>법정대표자</span><b>${esc(g.rep || '—')}</b></div><div><span>등기 상태</span><b><span class="pill ${st[0]}">${esc(st[1])}</span></b></div>
      <div><span>상공회의소</span><b>${esc(g.chamber || '—')}</b></div><div><span>법인 형태</span><b>${esc(g.org || '—')}</b></div>
      <div><span>주 업종 (CIIU)</span><b>${esc(g.ciiu || '—')}${CIIU_KO[g.ciiu] ? ` <span class="muted">${CIIU_KO[g.ciiu]}</span>` : ''}</b></div><div><span>등기일</span><b>${esc(g.since || '—')}</b></div></div>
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
    if (S.page === 'buyer') { const el = $('#ch-card'), r = el && S.data.byId[el.dataset.id]; if (r) el.innerHTML = chCardInner(r); }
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
    if (st.err) return `<p class="sub"><b>불러오지 못했습니다</b> ${esc(st.err)}</p><div class="hero-act">${btn('ch-retry', '다시 시도')}</div>${/키가 맞지 않/.test(st.err) && api.chKeySet ? chKeyForm(company, person) : ''}`;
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
    return `<li class="ch-p"><div class="ch-pr"><b>${esc(p.nm)}</b><span class="sub">${esc(p.role)}${p.since ? ' · ' + esc(chYear(p.since)) + '부터' : ''}</span>${p.me ? '<span class="pill ok">담당자</span>' : ''}${has ? `<span class="pill ok">시트에 있음${has.email ? ' · 이메일' : ''}</span>` : ''}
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
    if (!confirm(`Apollo 크레딧을 최대 1개 씁니다 (찾았을 때만 차감).\n${el.dataset.who} 정보를 열까요?`)) return;
    el.disabled = true; el.textContent = '여는 중…';
    try {
      const r = await apiPost({action: 'apolloReveal', id: el.dataset.id}, 'Apollo에서 크레딧이 쓰였는지 확인해 주세요.');
      st.used = r.used;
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
  const chCardInner = (r) => (S.apSheet = r.sheet, `<h3>영국 법인 등기 <span class="sub">Companies House</span></h3>${ukRegBody(r.company, r.name.replace(/\(.*?\)/g, '').trim(), r.title)}`);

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
        <div class="tw"><table class="plain hm-prod"><thead><tr><th>품목(NCM)</th><th>원산지</th><th style="text-align:right">금액</th><th style="text-align:right">순중량</th><th style="text-align:right">kg당</th><th style="text-align:right">신고</th><th style="text-align:right">달 수</th><th>기간</th></tr></thead><tbody>
        ${(t.lines || []).map((l) => `<tr${/korea/i.test(l.origin) ? ' class="hl"' : ''}><td class="mono">${codeFmt(l.ncm)}</td><td>${esc(l.origin)}</td><td class="n">${usd(Math.round(l.value))}</td><td class="n">${l.kg ? tons(l.kg) : '—'}</td><td class="n">${l.kg ? 'US$' + (l.value / l.kg).toFixed(2) : '—'}</td><td class="n">${fmt(l.decl)}</td><td class="n">${fmt(l.months)}</td><td class="sub">${esc(l.first)} ~ ${esc(l.last)}</td></tr>`).join('')}</tbody></table></div>
        <p class="sub">우루과이 관세청 수입 신고(DUA) 건별 공개 자료를 회사·품목·원산지별로 합친 값입니다. 금액은 신고 가격(Valor en Aduana, US$)입니다.</p></div>`;
    }
    if (src === 'co') {
      const per = t.decl ? t.cif / t.decl : 0, unit = t.kg ? t.cif / t.kg : 0;
      return `<div class="hm-detail"><div class="hm-kpis"><div><span>전체 수입액 (CIF)</span><b>${usd(t.cif)}</b></div><div><span>순중량</span><b>${t.kg ? tons(t.kg) : '—'}</b></div><div><span>수입 신고</span><b>${fmt(t.decl)}건</b></div><div><span>신고 1건 평균</span><b>${per ? usd(Math.round(per)) : '—'}</b></div><div><span>kg당 평균</span><b>${unit ? 'US$' + unit.toFixed(2) : '—'}</b></div></div>
        <p class="sub">${esc(r.period || '')} 누계, <b>이 회사가 수입한 모든 품목의 합계</b>입니다. 콜롬비아 공개 자료는 회사별 품목·원산지 금액을 나누어 주지 않습니다.</p>
        <div class="hm-l">상위 5개 수입 품목 (금액 순)</div><ol class="hm-subs">${(t.subs || []).map((c) => `<li${t.codes.includes(c) ? ' class="hl"' : ''}><span class="mono">${codeFmt(c)}</span>${t.codes.includes(c) ? ' <span class="pill new">검색 품목</span>' : ''}</li>`).join('')}</ol>${coRegHtml(cur, t)}</div>`;
    }
    if (!det || det.loading) return `<div class="hm-detail"><span class="spin"></span> ${src === 'ca' ? '원산지 나라별 보고서를 하나씩 확인하는 중… (처음엔 최대 1분)' : '영국 세관 자료를 불러오는 중…'}</div>${src === 'uk' ? ukRegBlock(t.name) : ''}`;
    if (det.err) return `<div class="hm-detail"><b>불러오지 못했습니다</b> <span class="sub">${esc(det.err)}</span></div>${src === 'uk' ? ukRegBlock(t.name) : ''}`;
    const d = det.data;
    if (src === 'uk') {
      const months = []; for (let m = d.period.from; m <= d.period.to; m = (m % 100 === 12 ? m + 89 : m + 1)) months.push(m);
      const prodRow = (p) => `<tr><td class="mono">${codeFmt(p.code)}</td><td class="sub">${esc(p.desc)}</td><td class="n">${p.months.length}</td><td><span class="hm-strip">${months.map((m) => `<i class="${p.months.includes(m) ? 'on' : ''}" title="${String(m).replace(/(\d{4})(\d{2})/, '$1-$2')}"></i>`).join('')}</span></td></tr>`;
      const mk = d.market.map((m) => `<div class="hm-mkt"><div class="hm-l">영국 전체 ${esc(codeFmt(m.code))} 수입 시장 · ${fmt(m.countries)}개국 · <b>${gbp(m.total.value)}</b> / ${tons(m.total.kg)}</div>
        ${bars(m.top.slice(0, 6).map((x) => ({label: x.country, value: x.value, extra: tons(x.kg)})).concat(m.korea && m.krRank > 6 ? [{label: m.korea.country + ' (' + m.krRank + '위)', value: m.korea.value, extra: tons(m.korea.kg), hl: true}] : []).map((x) => Object.assign(x, {hl: x.hl || /korea/i.test(x.label)})), m.top[0] ? m.top[0].value : 0, gbp)}
        <p class="sub">${m.korea ? `한국산 ${gbp(m.korea.value)} · ${tons(m.korea.kg)} (${m.krRank}위, 점유율 ${(m.korea.value / m.total.value * 100).toFixed(2)}%)` : '한국산 수입 기록 없음'}</p></div>`).join('');
      const want = ((cur.res || {}).codes || []).map((c) => String(c).replace(/\D/g, '')).filter(Boolean);
      const hit = (p) => want.some((c) => String(p.code).startsWith(c) || c.startsWith(String(p.code)));
      const mine = d.products.filter(hit), per = `${String(d.period.from).replace(/(\d{4})(\d{2})/, '$1-$2')} ~ ${String(d.period.to).replace(/(\d{4})(\d{2})/, '$1-$2')}`;
      const table = (list) => `<div class="tw"><table class="plain hm-prod"><thead><tr><th>품목(CN8)</th><th>설명</th><th style="text-align:right">달 수</th><th>${months.length}개월</th></tr></thead><tbody>${list.map(prodRow).join('')}</tbody></table></div>`;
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

  async function hmSearch() {
    const h = hmState(), cur = hmCur(), uk = h.src === 'uk', co = h.src === 'co' || h.src === 'uy';
    if (HM_SRC[h.src].manual) return;
    if (HM_SRC[h.src].gl) return glSearch();
    const ok = uk ? [4, 6, 8] : co ? [4, 5, 6, 7, 8, 9, 10] : [6];
    const codes = [...cur.codes].concat(cur.custom.split(/[\s,;]+/).map((c) => c.replace(/\D/g, '')).filter((c) => ok.includes(c.length)));
    if (!codes.length) return toast(uk ? '품목을 하나 이상 고르거나 코드를 넣어 주세요' : '품목을 고르거나 HS 6자리 코드를 넣어 주세요', true);
    h.loading = true; cur.err = ''; renderDiscover();
    try {
      cur.res = uk ? await apiGet({action: 'hmrc', codes: codes.join(','), months: h.months, min: h.min, kw: cur.kw})
        : h.src === 'uy' ? await apiGet({action: 'uy', codes: codes.join(','), origin: h.uyOrigin, kw: cur.kw})
        : co ? await apiGet({action: 'dian', codes: codes.join(','), kw: cur.kw})
        : await apiGet({action: 'cid', codes: codes.join(','), origin: h.origin, kw: cur.kw});
      cur.sel = new Set();
    } catch (e) { cur.err = e.message || String(e); cur.res = null; }
    h.loading = false;
    if (S.page === 'discover') renderDiscover();
    if (h.src === 'co' && cur.res) { // 위쪽 25곳을 먼저, 나머지는 이어서 (25곳에 약 5초)
      const ns = cur.res.traders.slice(0, 100).map((t) => t.nit);
      hmCoReg(cur, ns.slice(0, 25)).then(() => hmCoReg(cur, ns.slice(25)));
    }
  }

  // 공개 자료 검색 결과: 왼쪽 ‘저장’ → 바이어 탭(담당자 찾기 전) · ‘저장한 회사’
  const hmSaveCell = (t, i, h) => (t.status === 'buyer' ? '<span class="pill ok">저장됨</span>'
    : `<button class="btn btn-sm btn-primary" type="button" data-act="hm-save" data-i="${i}"${h.busy ? ' disabled' : ''} aria-label="${esc(t.name)} 저장">저장</button>`);
  const hmBar = (list, sheetOpts, h) => { const n = list.filter((t) => t.status !== 'buyer').length;
    return `<div class="sendbar hm-bar"><div class="sb-t"><p>왼쪽 <b>저장</b>을 누른 회사만 바이어 탭에 ‘담당자 찾기 전’으로 들어가고 ‘저장한 회사’에 모입니다 · 이미 시트에 있는 회사는 서버가 다시 확인해 건너뜁니다</p></div>
      <div class="sb-a"><label class="ask-sel">저장할 탭 <select id="hm-sheet" aria-label="저장할 바이어 탭">${sheetOpts}</select></label><button class="btn" type="button" data-act="hm-all"${h.busy || !n ? ' disabled' : ''}>이 페이지 새 회사 ${fmt(n)}곳 모두 저장</button></div></div>`; };
  async function hmAdd(target, items, src) {
    const h = hmState();
    src = src || h.src;
    if (!items.length) return toast('추가할 회사를 고르세요', true);
    h.busy = true; renderDiscover();
    try {
      const r = await apiPost({action: 'addCompanies', source: HM_SRC[src].key, target, sheet: h.sheet, items}, '시트에 들어갔는지 시트에서 확인해 주세요.');
      const skipped = r.results.filter((x) => !x.ok);
      toast(`${r.sheet} 탭에 ${r.added}곳 추가${skipped.length ? ` · 건너뜀 ${skipped.length}곳 (이미 있음)` : ''}`, r.added === 0);
      const res = h[src].res;
      if (res) r.results.forEach((x) => { const t = res.traders.find((y) => y.name === x.name); if (t && (x.ok || /이미/.test(x.message || ''))) t.status = target === 'buyers' || /바이어/.test(x.message || '') ? 'buyer' : 'candidate'; });
      h[src].sel = new Set();
      await reload(true);
    } catch (e) { toast(e.message || String(e), true); }
    h.busy = false;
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
    h.refreshing = true; renderDiscover();
    try {
      const r = await apiPost({action: 'uyRefresh'}, 'GitHub 실행 여부는 잠시 뒤 새로 불러와 확인해 주세요.');
      h.uyStarted = r.started; toast(r.message);
    } catch (e) { toast(e.message || String(e), true); }
    h.refreshing = false;
    if (S.page === 'discover') renderDiscover();
  }
  async function hmDianRefresh() {
    const h = hmState();
    h.refreshing = true; renderDiscover();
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
    if (src === 'au' && m) return `자료: <b>${esc(m.from)} ~ ${esc(m.to)}</b> · 리콜 공지 ${fmt(m.rows)}건 · 회사 ${fmt(m.companies || 0)}곳 · 본문(판매처·연락처)을 읽은 공지 ${fmt(m.notices || 0)}건 · 받은 때 ${esc(m.fetchedAt || '')}${m.via === 'github' ? ' (GitHub 경유)' : ''}`;
    if (src === 'us' && m) return `자료: <b>${esc(m.from)} ~ ${esc(m.to)}</b> · FDA 리콜 ${fmt(m.rows)}건 · 미국 회사 ${fmt(m.companies || 0)}곳 · 받은 때 ${esc(m.fetchedAt || '')}${m.via === 'github' ? ' (GitHub 경유)' : ''}`;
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
    return `자료: ${span}${what}${files}${noImp} · 받은 때 ${esc(m.fetchedAt || '')}${m.via === 'github' ? ' (GitHub 경유)' : ''}${en}`;
  }
  function glFormHtml(h, cfg, cur, on, tabs) {
    const src = h.src, dis = on ? '' : ' disabled', meta = ((S.data.api || {}).glMeta || {})[src], ev = GL_EV[cfg.ev];
    const bar = `<div class="hm-data"><span>${glMetaLine(src, meta)}</span>${src === 'ph'
      ? `<a class="link" href="${GL_WEB.ph}" target="_blank" rel="noopener noreferrer">FDA 조회 화면 ↗</a>`
      : `<button class="btn btn-sm" type="button" data-act="hm-gl-refresh"${on && !h.refreshing && !h.loading ? '' : ' disabled'}>${h.refreshing ? '<span class="spin"></span> 받는 중 (최대 1분)' : `${cfg.ko} 최신 자료 받기`}</button>`}</div>`;
    const evLine = `<div class="hm-ev"><span class="pill ${ev[0]}">${ev[1]}</span><span class="sub">${ev[2]}</span></div>`;
    // 이미 모은 자료가 있으면 모으는 과정은 접어 둡니다(펼친 상태는 h.colOpen 에 기억)
    const colOpen = (k, has) => ((h.colOpen || {})[k] != null ? h.colOpen[k] : !has) ? ' open' : '';
    const bm = src !== 'ph' ? '' : `<details class="ph-bm gl-col" data-k="ph"${colOpen('ph', !!(meta && meta.terms && meta.terms.length))}><summary class="hm-l">FDA 자료 모아 오기 <span class="muted">· ${meta && meta.terms && meta.terms.length ? `모아 둔 검색어 ${fmt(meta.terms.length)}개 · 새 검색어를 더 모을 때만 펼치세요` : '필리핀 FDA가 대시보드 서버를 막아(403) 내 브라우저에서 모읍니다 · 한 번에 약 30초'}</span></summary>
      <ol class="ph-steps">
        <li><a class="btn btn-sm ph-bm-btn" href="${esc(phBmHref(cur.q))}" data-act="ph-bm" draggable="true" title="북마크바로 끌어다 놓으세요">${FLAG.ph} FDA 모아 오기</a> 버튼을 <b>북마크바로 끌어다 놓습니다</b> <span class="muted">(처음 한 번 · 북마크바가 안 보이면 Ctrl+Shift+B, 맥은 ⌘+Shift+B)</span></li>
        <li><a class="link" href="${GL_WEB.ph}" target="_blank" rel="noopener noreferrer">FDA 조회 화면 ↗</a>을 열고, 북마크바의 <b>FDA 모아 오기</b>를 누릅니다. 검색어(아래 칸의 단어)를 확인하면 하나씩 모읍니다.</li>
        <li>다 모이면 <b>복사하기</b> → 이 화면으로 돌아와 아래 칸에 붙여넣습니다. 바로 시트에 저장되고 검색 결과가 나옵니다.</li>
      </ol>
      <div class="ph-paste"><textarea id="ph-paste" class="hm-in" rows="2" placeholder="여기에 붙여넣기 (Ctrl+V · LKPH1 로 시작하는 글)"${dis}></textarea><button class="btn btn-sm btn-primary" type="button" data-act="ph-import"${on && !h.phImporting ? '' : ' disabled'}>${h.phImporting ? '<span class="spin"></span> 저장 중' : '저장하고 보기'}</button></div>
      <p class="sub">북마크바를 쓸 수 없으면 <button class="btn btn-sm" type="button" data-act="ph-code">콘솔용 코드 복사</button> → FDA 조회 화면에서 F12 → Console 탭에 붙여넣고 Enter (크롬이 막으면 먼저 allow pasting 입력). 검색어를 바꾸면 북마크바에 새로 끌어다 놓거나, FDA 화면에서 물어볼 때 고쳐 쓰면 됩니다.</p></details>`;
    const bf = h.boft || {}, co = ((S.data.api || {}).glMeta || {}).twco;
    const boft = src !== 'tw' ? '' : `<details class="ph-bm tw-boft gl-col" data-k="tw"${colOpen('tw', !!co || !!bf.busy) || (bf.busy ? ' open' : '')}><summary class="hm-l">공식 영문 상호 넣기 (BOFT 파일) <span class="muted">· ${co ? `넣어 둔 영문 상호 ${fmt(co.rows)}곳 (${esc(String(co.fetchedAt || '').slice(0, 10))}) · 한 달에 한 번 새 파일을 넣을 때만 펼치세요` : '대만 무역서가 대시보드 서버를 막아 내 브라우저에서 받은 파일을 넣습니다 · 한 달에 한 번'}</span></summary>
      <ol class="ph-steps">
        <li><a class="link" href="${GL_WEB.boft}" target="_blank" rel="noopener noreferrer">BOFT 수출입업체 파일 받기 ↗</a> <span class="muted">(약 100MB · companyData.zip 또는 .csv · 안 받아지면 <a class="link" href="${GL_WEB.boftInfo}" target="_blank" rel="noopener noreferrer">자료 안내 페이지 ↗</a>에서 다운로드)</span></li>
        <li>받은 파일을 아래에서 고릅니다. 압축은 이 화면이 풀고, 약 37만 곳 가운데 시트의 대만 수입사만 골라 넣습니다 <span class="muted">(1분 안쪽 · 파일 자체는 어디에도 올라가지 않고, 고른 회사의 행만 시트로 갑니다)</span></li>
      </ol>
      <div class="ph-paste"><label class="btn btn-sm btn-primary${on && !bf.busy ? '' : ' disabled'}"><input type="file" id="tw-boft" accept=".zip,.csv,application/zip,text/csv" hidden${on && !bf.busy ? '' : ' disabled'}>${bf.busy ? '<span class="spin"></span> 넣는 중' : '파일 고르기'}</label><span class="sub" id="tw-boft-st">${esc(bf.msg || (co ? `지금 시트: 공식 영문 상호 ${fmt(co.rows)}곳 · ${co.fetchedAt || ''}` : '아직 넣은 적이 없습니다'))}</span></div></details>`;
    const chips = cfg.codes.length ? `<div class="hm-f"><span class="hm-l">${src === 'hk' ? '수입 분류 <span class="muted">· 등록 때 고른 분류 · 고르지 않으면 모든 분류</span>' : '품목 (HS) <span class="muted">· 고르지 않으면 모든 품목</span>'}</span><div class="chips">${cfg.codes.map(([c, l]) => `<label class="chk hm-c"><input type="checkbox" data-hm="code" value="${c}"${cur.codes.has(c) ? ' checked' : ''}${dis}><span>${esc(l)}</span></label>`).join('')}
      <input id="hm-custom" class="hm-in" type="text" placeholder="${esc(cfg.custom)}" value="${esc(cur.custom)}"${dis}></div></div>` : '';
    const origin = GL_ORIGINS[src] ? `<label class="hm-f"><span class="hm-l">원산지 (어느 나라 물건인가)</span><select id="hm-glorigin"${dis}>${GL_ORIGINS[src].map(([v, l]) => `<option value="${esc(v)}"${v === cur.origin ? ' selected' : ''}>${l}</option>`).join('')}</select></label>` : '';
    const q = cfg.qLabel ? `<div class="hm-f"><span class="hm-l">${esc(cfg.qLabel)}${src === 'ph' ? '' : ' <span class="muted">· 쉼표로 구분 · 비우면 전체</span>'}</span><div class="hm-kw"><input id="hm-q" class="hm-in" type="text" value="${esc(cur.q)}" placeholder="${esc(cfg.qPh)}"${dis}>${src === 'ph' || src === 'au' || src === 'us' ? `<button class="btn btn-sm" type="button" data-act="hm-q" data-v="def"${dis}>${src === 'au' || src === 'us' ? '아시아·한국 식품 단어' : '한국 식품 단어'}</button>` : ''}<button class="btn btn-sm" type="button" data-act="hm-q" data-v=""${dis}>비우기</button></div></div>` : '';
    const kw = `<div class="hm-f"><span class="hm-l">회사명에 들어간 단어 <span class="muted">· 쉼표로 구분 · 비우면 전체${src === 'hk' ? ' · 영문·중문 이름 모두' : src === 'nz' ? ' · 법인명·상호 모두' : ''}</span></span>
      <div class="hm-kw"><input id="hm-kw" class="hm-in" type="text" value="${esc(cur.kw)}"${dis}>${KW_PRESET[src] ? `<button class="btn btn-sm" type="button" data-act="hm-kw" data-v="kr"${dis}>한국 관련 단어</button><button class="btn btn-sm" type="button" data-act="hm-kw" data-v="asia"${dis}>아시아 식품 단어</button>` : ''}<button class="btn btn-sm" type="button" data-act="hm-kw" data-v=""${dis}>비우기</button></div></div>`;
    return `<section class="blk" aria-labelledby="h-hm"><div class="blk-h"><h2 id="h-hm">${cfg.title}</h2><p>${esc(cfg.note)}</p></div>
      <div class="hm-form">${tabs}${bar}${evLine}${bm}${boft}${chips}
        <div class="hm-row">${origin}<label class="chk"><input type="checkbox" id="hm-hide"${h.hideDup ? ' checked' : ''}><span>시트에 이미 있는 회사 숨기기</span></label></div>
        ${q}${kw}
        <div class="hm-go"><button class="btn btn-primary" type="button" data-act="hm-search"${on && !h.loading && !h.refreshing ? '' : ' disabled'}>${h.loading ? `<span class="spin"></span> ${src === 'ph' || meta ? '검색 중' : src === 'au' ? '리콜 공지 읽는 중 (처음 한 번, 1~2분)' : src === 'us' ? 'FDA 리콜 기록 받는 중 (처음 한 번)' : '자료 받는 중 (처음 한 번)'}` : src === 'ph' ? '모아 둔 자료에서 검색' : '검색'}</button><span class="sub">${esc(cfg.foot)}</span></div>
      </div></section>`;
  }
  function glResHtml(h, cfg, cur, sheetOpts) {
    const src = h.src;
    if (cur.err) return `<section class="blk"><div class="empty"><b>${cur.errCode === 'relay' ? '<span class="spin"></span> GitHub에서 자료를 받아 오는 중입니다' : cur.errCode === 'ph_blocked' ? '아직 브라우저로 모으지 않은 검색어가 있습니다' : '검색하지 못했습니다'}</b><span>${esc(cur.err)}</span>${src === 'ph' ? `<span>위 ‘FDA 자료 모아 오기’ 1~3번을 따라 모아 붙여넣으면 바로 찾습니다.</span><a class="link" href="${GL_WEB.ph}" target="_blank" rel="noopener noreferrer">FDA 조회 화면 열기 ↗</a>` : ''}</div></section>`;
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
    const g = pageOf('hm:' + src, list, r);
    const rows = g.items.map((t, j, _a, i = g.from + j) => {
      const big = KR_BIG.test(t.name + ' ' + (t.nameAlt || '')) ? ' <span class="pill warn" data-tip="한국 식품 대기업의 현지 법인·관계사일 수 있습니다. 경쟁사이거나 본사와 거래해야 할 수 있으니 확인하세요.">한국 기업 계열?</span>' : '';
      const sub = src === 'us' ? esc(t.address || '')
        : src === 'au' ? [t.locs.length ? '판매 지역 ' + t.locs.join(', ') : '', t.web ? t.web.replace(/^https?:\/\//, '') : '', t.phone ? '전화 ' + t.phone : ''].filter(Boolean).map(esc).join(' · ')
        : [t.nameAlt ? (src === 'nz' ? '상호 ' : '') + t.nameAlt : '', t.address, t.id ? idLabel + t.id : '', t.phone ? '전화 ' + t.phone : '', src === 'ph' ? t.postcode : ''].filter(Boolean).map(esc).join(' · ');
      const why = src === 'tw' || src === 'jp' ? glWhyList(t.recs) : [];
      const ev = src === 'nz' ? `등록 중<div class="sub">${esc(t.expiry || '—')} 만료</div>`
        : src === 'hk' ? `분류 ${fmt(t.classes.length)}개${t.dist ? `<div class="sub">유통 분류 ${fmt(t.dist)}개</div>` : ''}`
        : src === 'ph' ? `제품 ${fmt(t.n)}개${t.lto && t.lto.length ? `<div class="sub">영업 허가 ${fmt(t.lto.length)}건</div>` : ''}${t.last ? `<div class="sub">최근 ${esc(t.last)}</div>` : ''}`
        : src === 'us' ? `리콜 ${fmt(t.n)}건<div class="sub">최근 ${esc(t.last)}</div>${t.cls.length ? `<div class="sub">${t.cls.map(esc).join('·')}</div>` : ''}`
        : src === 'au' ? `리콜 ${fmt(t.n)}건<div class="sub">최근 ${esc(t.last)}</div>${t.types.length ? `<div class="sub">${t.types.map((x) => esc(AU_TYPE[x] || x)).join('·')}</div>` : ''}`
        : `${fmt(t.n)}건<div class="sub">최근 ${esc(t.last)}</div><div class="sub">${why.map(esc).join('·')}</div>`;
      const items = src === 'nz' ? `${t.nzbn ? `<span class="mono">${esc(t.nzbn)}</span>` : '<span class="muted">NZBN 없음</span>'}${t.city ? `<div class="muted">${esc(t.city)}</div>` : ''}`
        : src === 'hk' ? t.codes.slice(0, 4).map((c) => `<span class="mono">${esc(c)}</span> ${esc(hkLabel(c))}`).join('<br>') + (t.codes.length > 4 ? `<br><span class="muted">외 ${t.codes.length - 4}개</span>` : '')
        : src === 'ph' ? t.terms.map(esc).join(', ') + (t.brands.length ? `<div class="muted">브랜드 ${esc(t.brands.slice(0, 3).join(', '))}</div>` : '')
        : src === 'us' ? t.products.slice(0, 2).map((x) => esc(x.length > 90 ? x.slice(0, 90) + '…' : x)).join('<br>') + (t.sold.length ? `<div class="muted">${esc(t.sold[0].length > 90 ? t.sold[0].slice(0, 90) + '…' : t.sold[0])}</div>` : '')
        : src === 'au' ? t.products.slice(0, 3).map(esc).join('<br>') + (t.sold.length ? `<div class="muted">${esc(t.sold[0].length > 90 ? t.sold[0].slice(0, 90) + '…' : t.sold[0])}</div>` : '')
        : t.products.slice(0, 3).map(esc).join('<br>') + (src === 'tw' && t.codes.length ? `<div class="mono muted">${t.codes.slice(0, 3).map(codeFmt).join(' ')}</div>` : '');
      return `<tr><td class="hm-s">${hmSaveCell(t, i, h)}</td>
        <td><button type="button" class="hm-name" data-act="hm-detail" data-i="${i}" aria-expanded="${cur.open === t.name}">${esc(t.name)} <span class="hm-more">${cur.open === t.name ? '접기 ▲' : (src === 'hk' || src === 'nz' ? '등록 정보 ▼' : src === 'au' ? '공지·ABN 보기 ▼' : '기록 보기 ▼')}</span></button>${t.nameGuess ? ' <span class="pill" data-tip="공지 제목에서 회사명을 나누지 못해 제품명을 그대로 보여 줍니다. 공지를 열어 리콜한 회사를 확인하세요.">회사명 확인 필요</span>' : ''}${t.official ? ' <span class="pill new" data-tip="대만 국제무역서(BOFT) 수출입업체 등록부의 공식 영문 상호입니다. 아래 작은 글씨가 중문 상호입니다.">공식 영문</span>' : ''}${big}
          ${t.nameMt ? `<div class="hm-en" data-tip="구글 번역으로 옮긴 이름입니다. 공식 상호가 아니니 LinkedIn·Apollo·구글 검색어로만 쓰고, 공식 사이트의 영문 표기를 확인하세요.">EN ${esc(t.nameMt)} <span class="muted">번역</span></div>` : ''}<div class="sub">${sub}</div></td>
        <td class="n">${ev}</td><td class="sub">${items}</td>
        <td><span class="pill ${HM_STATUS[t.status][0]}"${t.match ? ` data-tip="${esc(t.match)}"` : ''}>${HM_STATUS[t.status][1]}</span></td>
        <td><a class="link" href="${liSearch(glEn(t) || t.name)}" target="_blank" rel="noopener noreferrer" data-tip="LinkedIn에서 ${t.nameMt && hasCjk(t.name) ? '번역한 영문 이름' : '영문 회사명'}으로 회사를 찾습니다. 회사 페이지의 ‘직원’ 탭에서 구매·수입 담당자를 고르세요. 안 나오면 이름을 눌러 ‘연락처 찾기’ 순서를 따르세요.">LinkedIn 회사 찾기 ↗</a></td></tr>
        ${cur.open === t.name ? `<tr class="hm-det"><td></td><td colspan="5">${glDetailHtml(src, t, cur)}</td></tr>` : ''}`;
    }).join('');
    cur.view = list; cur.page = g.items;
    const evCol = src === 'nz' ? '등록 · 만료' : src === 'hk' ? '등록 분류' : src === 'ph' ? '등록 제품' : src === 'au' ? '리콜 · 사유' : src === 'us' ? '리콜 · 등급' : (src === 'tw' ? '부적합' : '위반') + ' · 사유';
    const itemCol = src === 'nz' ? 'NZBN · 도시' : src === 'hk' ? '검색 분류' : src === 'ph' ? '맞힌 검색어' : src === 'au' ? '제품 · 판매처' : src === 'us' ? '제품 · 판매 지역' : '품명';
    return `<section class="blk" aria-labelledby="h-hmr"><div class="blk-h"><h2 id="h-hmr">검색 결과 · ${cfg.flag} ${cfg.ko} <span class="pill ${GL_EV[cfg.ev][0]}">${GL_EV[cfg.ev][1]}</span></h2><p>${head}${more} (${sorted} · 새 회사 ${fmt(n.new)} · 후보 탭 ${fmt(n.candidate)} · 바이어 시트 ${fmt(n.buyer)})${r.notes && r.notes.length ? ' · ' + r.notes.map(esc).join(' · ') : ''}</p></div>
      ${hmBar(g.items, sheetOpts, h)}${pagerHtml(g, '곳')}
      ${list.length ? `<div class="tw"><table class="plain hm-t"><thead><tr><th></th><th>회사 · 주소</th><th style="text-align:right">${evCol}</th><th>${itemCol}</th><th>시트</th><th></th></tr></thead><tbody>${rows}</tbody></table></div>${pagerHtml(g, '곳', true)}`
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
        : `<p class="sub">BOFT 수출입업체 등록부에서 이 회사의 공식 영문 상호를 찾지 못했습니다${t.id ? '' : ' (통일번호가 공개되지 않은 수입사)'}.${t.nameMt ? ' 위 EN 이름은 번역입니다.' : ''}</p>`;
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
      return `<div class="hm-detail"><div class="hm-kpis hm-reg"><div><span>등록번호</span><b class="mono">${esc(t.id || '—')}</b></div><div><span>NZBN</span><b class="mono">${t.nzbn ? ext('https://www.nzbn.govt.nz/mynzbn/nzbndetails/' + t.nzbn + '/', esc(t.nzbn)) : '—'}</b></div><div><span>등록 만료</span><b>${esc(t.expiry || '—')}</b></div><div><span>도시</span><b>${esc(t.city || '—')}</b></div></div>
        ${t.nameAlt ? `<p>상호(Trading name): <b>${esc(t.nameAlt)}</b></p>` : ''}
        <p class="sub">${esc(t.address || '')}</p>${contact}
        <p class="sub">${t.address ? ext('https://www.google.com/maps/search/?api=1&query=' + encodeURIComponent(t.address + ', New Zealand'), '지도에서 주소 보기') + ' · ' : ''}${ext(GL_WEB.nz, 'MPI 등록부에서 보기')} · ${ext(google, '웹 검색')} · 뉴질랜드 식품 수입업자 등록부(Food Act 2014)입니다. 수입 품목·물량은 공개되지 않으니, 주소가 창고·공단(Wiri, East Tamaki, Penrose 등)이면 도매형 수입사일 가능성이 큽니다.</p></div>`;
    }
    if (src === 'au') return auDetailHtml(t, cur, contact, ext, google);
    if (src === 'us') {
      const kpi = `<div class="hm-kpis hm-reg"><div><span>FDA 리콜</span><b>${fmt(t.n)}건</b></div><div><span>기간</span><b>${esc(t.first)}${t.first !== t.last ? ' ~ ' + esc(t.last) : ''}</b></div>
        <div><span>주 · 도시</span><b>${esc([t.state, t.city].filter(Boolean).join(' · ') || '—')}</b></div><div><span>등급</span><b>${esc(t.cls.join(', ') || '—')}</b></div></div>`;
      const table = `<div class="tw"><table class="plain hm-prod"><thead><tr><th>보고일</th><th>제품</th><th>사유</th><th>판매 지역</th><th>등급 · 번호</th></tr></thead><tbody>${t.recs.map((x) => `<tr><td class="mono">${esc(x.date)}</td><td>${esc(x.product)}${x.qty ? `<div class="sub">${esc(x.qty)}</div>` : ''}</td><td class="sub">${esc(x.reason)}</td><td class="sub">${esc(x.dist)}</td><td class="sub">${esc(x.cls)}<div class="mono">${esc(x.no)}</div>${x.status ? `<div>${esc(x.status)}</div>` : ''}</td></tr>`).join('')}</tbody></table></div>`;
      return `<div class="hm-detail">${kpi}<p class="sub">${esc(t.address || '')}</p>${table}${contact}
        <p class="sub">${t.address ? ext('https://www.google.com/maps/search/?api=1&query=' + encodeURIComponent(t.address), '지도에서 주소 보기') + ' · ' : ''}${ext(GL_WEB.us, 'FDA 리콜 보고서 검색')} · ${ext(google, '웹 검색')}${t.n > t.recs.length ? ` · 최근 ${t.recs.length}건만 보여 줍니다` : ''} · FDA가 공개한 식품 리콜 기록입니다. 같은 회사가 들여온 다른 물건은 리콜되지 않았을 수 있고, 이 목록에는 나오지 않습니다.</p></div>`;
    }
    const det = (cur.det || {})[t.name], d = det && det.data;
    const prods = d ? d.products : t.recs, lto = d ? d.lto : (t.lto || []);
    const ltoTable = lto.length ? `<div class="hm-l">영업 허가(LTO) ${fmt(lto.length)}건</div><div class="tw"><table class="plain hm-prod"><thead><tr><th>상호</th><th>주 활동 · 추가 활동</th><th>주소 · 지역</th><th>상태 · 유효기간</th></tr></thead><tbody>${lto.map((l) => `<tr><td>${esc(l.name)}${l.owner && l.owner !== l.name ? `<div class="sub">${esc(l.owner)}</div>` : ''}<div class="mono sub">${esc(l.no)}</div></td><td class="sub">${esc(l.activity)}${l.more && l.more !== 'N/A' ? `<div class="muted">${esc(l.more)}</div>` : ''}</td><td class="sub">${esc(l.address)}<div class="muted">${esc(l.region)}</div></td><td class="sub">${esc(l.status)}<div class="muted">${esc(l.until)}</div></td></tr>`).join('')}</tbody></table></div>` : '';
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
    const best = b ? `<div class="hm-kpis hm-reg"><div><span>ABN</span><b class="mono"><a class="link" href="${esc(b.url)}" target="_blank" rel="noopener noreferrer">${esc(b.abn.replace(/(\d{2})(\d{3})(\d{3})(\d{3})/, '$1 $2 $3 $4'))} ↗</a></b></div>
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
    h.loading = true; cur.err = ''; cur.errCode = ''; renderDiscover();
    try {
      cur.res = await apiGet(p);
      cur.sel = new Set(); cur.open = null; cur.det = {};
      if (cur.res.meta && S.data.api) S.data.api.glMeta = Object.assign({}, S.data.api.glMeta, {[src]: cur.res.meta});
    } catch (e) { cur.err = e.message || String(e); cur.errCode = e.code || ''; cur.res = null; }
    h.loading = false;
    if (S.page === 'discover') renderDiscover();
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
    h.refreshing = true; renderDiscover();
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
    setPage('followup');
    const d = S.data, k = d.summary.kpi, sentRows = d.rows.filter((r) => r.c.sent);
    const groups = [
      ['overdue', '기간 지남', 'bad', '팔로우업 기간이 지났습니다. 바로 검토하세요.'],
      ['open', '지금 팔로우업 기간', 'warn', '검토 기간 안에 있습니다.'],
      ['upcoming', '예정', 'new', '아직 기간 전입니다.'],
      ['done', '2차 팔로우업 이후', '', '영업 보류 후 추후 재검토 (지침 10-2).']
    ];
    const who = (r) => `<div class="fu-main"><div class="fu-top">${tierChip(r.prio)}${nameLink(r)}</div><span class="sub">${esc(r.company)} · ${esc(r.country)}</span></div>`;
    const fuRow = (r) => `<div class="fu-row">${who(r)}
      <div class="mono">콜드메일 ${esc(r.c.sent.date.slice(5).replace('-', '/'))} ${esc(r.c.sent.time)}${r.c.fu && r.c.fu.f1 ? ' · 1차 팔로우업 ' + esc(r.c.fu.f1.slice(5).replace('-', '/')) : ''} · 영업일 ${r.c.fu ? r.c.fu.bizSince : '—'}일 경과<br><span class="muted">${r.c.fu ? r.c.fu.step + '차 · ' + (r.c.fu.win && r.c.fu.win.src === 'sheet' ? '시트에 적힌 날짜' : '발송일 + 영업일 계산') : ''}</span></div>
      <div class="fu-act">${dueBadge(r.c.fu)}${r.canFollow ? `<button class="btn btn-sm btn-primary" type="button" data-act="fu-one" data-id="${esc(r.id)}" data-tip="콜드메일은 이미 보냈습니다. 원래 메일 스레드에 ${r.fuStep}차 팔로우업을 답장으로 보냅니다.">${r.fuStep}차 팔로우업 보내기</button>` : ''}</div></div>`;
    const secs = groups.map(([key, title, tone, desc]) => {
      const list = sentRows.filter((r) => r.c.fu && r.c.fu.state === key && !P.REPLY_SALES.includes(r.c.sales)).sort((a, b) => (a.c.fu.win && b.c.fu.win ? (a.c.fu.win.from < b.c.fu.win.from ? -1 : 1) : 0));
      return list.length ? `<section class="sec t-${tone}"><header><h3>${title}</h3><span class="count">${list.length}</span><p>${desc}</p></header>${list.map(fuRow).join('')}</section>` : '';
    }).join('');
    const answered = d.rows.filter((r) => P.REPLY_SALES.includes(r.c.sales) || ['bounced', 'dnc', 'not_interested'].includes(r.c.sales));
    const after = answered.length ? `<section class="sec t-bad"><header><h3>회신·반송·수신 거부</h3><span class="count">${answered.length}</span></header>${answered.map((r) => `<div class="fu-row">${who(r)}<div class="sub">${esc(r.c.note)}</div><div><span class="pill">${esc(P.SALES_BY[r.c.sales].ko)}</span></div></div>`).join('')}</section>` : '';
    const liWait = d.rows.filter((r) => r.c.li === 'pending' || r.c.li === 'connected');
    const li = liWait.length ? `<section class="sec t-new"><header><h3>LinkedIn 1촌</h3><span class="count">${liWait.length}</span><p>신청 대기·연결</p></header>${liWait.map((r) => `<div class="fu-row">${who(r)}<div></div><div><span class="pill ${P.LI[r.c.li].tone}">${esc(P.LI[r.c.li].ko)}</span></div></div>`).join('')}</section>` : '';
    $('#main').innerHTML = `<section class="page-head"><div><h1>팔로우업</h1><p class="lede">콜드메일 <b>${fmt(k.sent)}</b>건 중 지금 팔로우업할 바이어 <b>${fmt(k.fuDue)}</b>명, 기간 전 <b>${fmt(k.fuWait)}</b>명, 회신 <b>${fmt(k.replied)}</b>명.</p></div>${gmailSyncHtml()}</section>
      ${fuBarHtml()}<div class="two"><div class="stack">${after}${secs || '<div class="empty"><b>발송 기록이 있는 바이어가 아직 없습니다</b><span>Gmail 보낸편지함에서 콜드메일 발송이 확인되면 여기에 나타납니다.</span></div>'}${li}</div>
      <aside class="stack"><section class="sec"><header><h3>팔로우업 기준 (지침 10-2)</h3></header><ul class="sec-list">
        <li>발송 후 5~7영업일 미회신 → 1차 팔로우업 검토</li><li>1차 후 7~10영업일 미회신 → 2차 팔로우업 검토</li><li>2차 후에도 미회신 → 영업 보류, 추후 재검토</li>
        <li>회신 → 내용 분석, 후속 답변 초안</li><li>반송 → 추가 발송 중단, 담당자·이메일 재검증</li><li>수신 거부 → 즉시 중단, Do Not Contact 등록</li>
        <li class="muted">LinkedIn과 Gmail로 같은 바이어에게 짧은 기간에 반복 연락하지 않습니다.</li></ul>
        <p class="sec-desc" style="padding-bottom:12px">시트에 “1차 팔로우업 12/08~12/10”처럼 날짜가 적혀 있으면 그 날짜를 쓰고, 없으면 발송일에서 영업일을 셉니다(주말만 제외, 공휴일 미반영). 1차 팔로우업을 보낸 뒤 “1차 팔로우업 발송 YYYY-MM-DD”를 적으면 2차 기간을 계산합니다. Gmail에서 직접 보낸 팔로우업(원래 메일에 답장, 또는 콜드메일 3일 뒤 같은 주소로 보낸 새 메일)과 바이어가 새 메일로 보낸 회신도 자동으로 셉니다. 화면이 열려 있으면 10분마다 Gmail을 다시 읽습니다.</p></section></aside></div>`;
    window.scrollTo(0, 0);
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
      <li>유효 바이어 = LinkedIn 재직 Verified + Apollo 이메일 Verified + 업무용 주소(개인 메일 제외). 1순위 유효·A, 2순위 유효·B, 3순위 재직 확인·이메일 미확보(A·B), 4순위 검증·평가 진행 중, 보류 = C등급·Mismatch·Left·반송·수신 거부·거래 의사 없음·2차 뒤 미회신.</li>
      <li>바이어별 단계는 ① 발굴 → ② 재직 검증 → ③ 적합성 평가 → ④ 이메일 확보 → ⑤ LinkedIn 1촌 → ⑥ 콜드메일 → ⑦ 팔로우업 → ⑧ 회신 순으로, 아직 끝나지 않은 첫 단계를 ‘현재 단계’로 봅니다. 보류는 멈춘 단계를 표시합니다.</li>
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
    if (r.sheetOnly) return '시트엔 발송 기록이 있는데 Gmail 보낸편지함엔 없습니다. 실제 발송 여부를 확인하고 시트를 고친 뒤 보낼 수 있습니다.';
    if (r.prio !== 'p1' && r.prio !== 'p2') return '대시보드 발송은 1·2순위(유효 바이어 A·B)만 합니다.';
    return '';
  }
  // Gmail 대조 시각 + 다시 읽기. 화면이 열려 있으면 10분마다 Gmail을 새로 읽습니다(AUTO_SYNC_MS).
  function gmailSyncHtml() {
    const d = S.data;
    if (!d.gmailOk) return '';
    const at = d.gmail.checkedAt || '—', ago = S.loadedAt ? Math.max(0, Math.round((Date.now() - S.loadedAt) / 60e3)) : 0;
    return `<div class="gm-sync"><span class="sub">Gmail 보낸편지함·회신 대조 <span class="mono">${esc(at)}</span>${d.gmail.cached ? ' (5분 안 저장본)' : ''} · ${ago ? ago + '분 전' : '방금'} · 10분마다 자동</span>
      <button class="btn btn-sm" type="button" data-act="reload">Gmail 다시 읽기</button></div>`;
  }
  function fuBlocked(r) {
    const d = S.data, fu = r.c.fu;
    if (!d.gmailOk) return 'Gmail 미연동 상태라 대시보드에서 보낼 수 없습니다.';
    if (!d.api || !d.api.followup) return '이 데이터 주소(Apps Script)는 팔로우업 발송을 지원하지 않는 예전 버전입니다. Code.gs를 새로 붙여 넣고 다시 배포해 주세요.';
    if (r.sentSrc !== 'gmail') return 'Gmail 보낸편지함에서 원래 콜드메일을 확인하지 못해 대시보드에서 팔로우업할 수 없습니다.';
    if (r.addrDiff) return '시트 주소와 실제 보낸 주소가 다릅니다. 시트 주소를 바로잡은 뒤 보낼 수 있습니다.';
    if (!fu || !fu.win) return '2차 팔로우업까지 끝났습니다.';
    if (fu.state === 'upcoming') return '콜드메일을 보낸 지 얼마 안 되어 회신을 조금 더 기다립니다.';
    return '';
  }
  function fuActHtml(r) {
    if (!r.c.fu) return '';
    const why = r.canFollow ? '' : fuBlocked(r);
    return why ? `<p class="sub">${esc(why)}</p>` : `<div class="hero-act"><button class="btn btn-primary btn-sm" type="button" data-act="fu-one" data-id="${esc(r.id)}">${r.fuStep}차 팔로우업 쓰기·보내기</button><span class="sub">원래 콜드메일 스레드에 답장(Re:)으로 보냅니다</span></div>`;
  }
  function fuBarHtml() {
    const d = S.data;
    if (!d.gmailOk) return '';
    const ready = d.rows.filter((r) => r.canFollow), n1 = ready.filter((r) => r.fuStep === 1).length, n2 = ready.length - n1, q = d.gmail.quota;
    const old = d.api && !d.api.followup ? '<p class="sub">이 데이터 주소(Apps Script)는 예전 버전이라 팔로우업 발송이 꺼져 있습니다. Code.gs를 새로 붙여 넣고 다시 배포하면 켜집니다.</p>' : '';
    return `<section class="blk" aria-labelledby="h-fusend"><div class="sendbar">
      <div class="sb-t"><h2 id="h-fusend">팔로우업 발송</h2>
        <p>지금 보낼 수 있는 바이어 <b>${fmt(ready.length)}</b>명 (1차 ${fmt(n1)} · 2차 ${fmt(n2)}) · 원래 콜드메일 스레드에 답장으로 보내고 시트 발송 이력에 자동 기록합니다.</p>${old}</div>
      <div class="sb-a">${q != null ? `<span class="due" data-tip="Gmail 하루 발송 한도. 받는 사람과 참조(CC)를 모두 셉니다.">남은 발송 한도 ${fmt(q)}</span>` : ''}
        <button class="btn${n1 ? ' btn-primary' : ''}" data-act="fu-bulk" data-step="1"${n1 ? '' : ' disabled'}>1차 팔로우업 ${fmt(n1)}명</button>
        <button class="btn${n2 ? ' btn-primary' : ''}" data-act="fu-bulk" data-step="2"${n2 ? '' : ' disabled'}>2차 팔로우업 ${fmt(n2)}명</button></div></div></section>`;
  }
  function gmailMailHtml(r) {
    const c = r.c, g = r.gm, first = g && g.sent && g.sent[0];
    if (!c.sent) return '';
    const rows = first
      ? `<dt>보낸 때</dt><dd class="mono">${esc(first.at)} KST</dd><dt>받는 주소</dt><dd>${esc(first.to)}${r.addrDiff ? ` <span class="pill warn">시트 주소 ${esc(r.email)}와 다름</span>` : ''}</dd>
        <dt>제목</dt><dd>${esc(first.subject || '')}</dd>${g.sent.length > 1 ? `<dt>이후</dt><dd>${g.sent.slice(1).map((x) => esc(x.at)).join(' · ')}</dd>` : ''}
        ${g.reply ? `<dt>회신</dt><dd class="mono">${esc(g.reply.at)} · ${esc(g.reply.from)}</dd>` : ''}${g.bounce ? `<dt>반송</dt><dd class="mono">${esc(g.bounce.at)}</dd>` : ''}`
      : `<dt>기록</dt><dd>시트 ${esc(c.sent.date)} ${esc(c.sent.time)} — Gmail 미연동이라 보낸편지함과 대조하지 못했습니다</dd>`;
    const link = first && first.thread && !S.data.demo ? `<a class="btn btn-sm" href="https://mail.google.com/mail/#all/${encodeURIComponent(first.thread)}" target="_blank" rel="noopener noreferrer">Gmail에서 열기 ↗</a><span class="sub">발송 계정으로 로그인된 브라우저에서 열립니다</span>` : '';
    return `<div class="tl-box"><b>${first ? 'Gmail 보낸편지함 기록' : '시트 발송 기록 (확인 전)'}</b><dl class="kv">${rows}</dl>${link ? `<div class="hero-act">${link}</div>` : ''}</div>`;
  }

  /* ---------- 콜드메일 보내기 (단일·일괄) ---------- */
  // 템플릿은 Apps Script가 Gmail 임시보관함의 템플릿 제목 초안에서 읽습니다. 본문만 고칠 수 있고, 참조·첨부·배너·명함은 원본 그대로 붙습니다.
  const normText = (t) => String(t || '').replace(/\r\n/g, '\n').replace(/[ \t]+/g, ' ').replace(/\n{3,}/g, '\n\n').trim();
  async function apiGet(params) {
    const {ep, code} = S.creds;
    const q = Object.entries(Object.assign({code}, params)).map(([k, v]) => k + '=' + encodeURIComponent(v)).join('&');
    let res;
    try { res = await fetch(ep + (ep.includes('?') ? '&' : '?') + q, {redirect: 'follow', cache: 'no-store'}); }
    catch (e) { throw new Error('데이터 주소에 연결하지 못했습니다.'); }
    const j = await res.json().catch(() => null);
    if (!j) throw new Error('JSON이 아닌 응답입니다 (HTTP ' + res.status + ').');
    if (!j.ok) throw Object.assign(new Error(j.message || j.error || '요청이 실패했습니다.'), {code: j.error || ''});
    return j;
  }
  async function apiPost(body, check) {
    check = check || '발송됐는지 Gmail 보낸편지함에서 확인해 주세요.';
    let res;
    try {
      res = await fetch(S.creds.ep, {method: 'POST', redirect: 'follow', cache: 'no-store', headers: {'Content-Type': 'text/plain;charset=utf-8'}, body: JSON.stringify(Object.assign({code: S.creds.code}, body))});
    } catch (e) { throw new Error('데이터 주소에 연결하지 못했습니다. ' + check); }
    const j = await res.json().catch(() => null);
    if (!j) throw new Error('JSON이 아닌 응답입니다 (HTTP ' + res.status + '). ' + check);
    if (!j.ok) throw Object.assign(new Error(j.message || j.error || '발송 요청이 실패했습니다.'), {code: j.error || ''});
    return j;
  }

  // kind: 'cold' 콜드메일 · 'fu' 팔로우업(step 1·2, 원래 스레드에 답장)
  async function openCompose(mode, id, kind, step) {
    const d = S.data, dlg = $('#compose'), fu = kind === 'fu';
    const one = mode === 'one' ? d.byId[id] : null;
    if (fu && one) step = one.fuStep;
    const blocked = one && (fu ? (one.canFollow ? '' : fuBlocked(one) || '지금은 팔로우업할 수 없습니다.') : sendBlocked(one));
    if (blocked) return toast(blocked, true);
    const byWin = (a, b) => (a.c.fu.win.from < b.c.fu.win.from ? -1 : a.c.fu.win.from > b.c.fu.win.from ? 1 : rank(a, b));
    const pool = one ? [one] : fu ? d.rows.filter((r) => r.canFollow && r.fuStep === step).sort(byWin) : d.rows.filter((r) => r.canSend).sort(rank);
    if (!pool.length) return toast('보낼 수 있는 바이어가 없습니다', true);
    S.cm = {mode, kind: fu ? 'fu' : 'cold', step: fu ? step : 0, pool: pool.map((r) => r.id), sel: new Set(one ? [one.id] : []), tpl: null, err: '', subject: '', text: '', ok: false, sendCode: '', sending: false, results: null};
    const mine = S.cm;
    renderCompose();
    if (!dlg.open) dlg.showModal();
    try {
      const tpl = fu ? await apiGet({action: 'fu_template', step}) : await apiGet(Object.assign({action: 'template'}, one ? {to: one.email} : {}));
      if (S.cm !== mine) return;
      S.cm.tpl = tpl; S.cm.subject = tpl.subject || ''; S.cm.text = tpl.text;
    } catch (e) { if (S.cm !== mine) return; S.cm.err = e.message || String(e); }
    renderCompose();
  }
  function fuWarn(r) {
    const out = [dueBadge(r.c.fu)];
    if (r.c.li === 'pending') out.push('<span class="pill warn" data-tip="LinkedIn 1촌 신청도 대기 중입니다. 짧은 기간 여러 채널로 반복 연락하지 않도록 간격을 확인하세요.">1촌 신청 대기</span>');
    if (r.gm && r.gm.sent && r.gm.sent[0]) out.push(`<span class="pill" data-tip="원래 메일 제목: ${esc(r.gm.sent[0].subject || '')}">원래 메일 ${esc(r.gm.sent[0].at.slice(5, 10).replace('-', '/'))}</span>`);
    return out.join('');
  }

  function cmWarn(r, selected) {
    const out = [];
    if (r.draft) out.push(['', '임시보관함 초안 있음', '이 사람 앞으로 쓴 초안이 있습니다. 보내면 초안이 이 창 내용으로 발송되고 임시보관함에서 사라집니다.']);
    if (r.coSent) out.push(['warn', `같은 회사 발송 ${r.coSent}명`, '같은 회사 다른 담당자에게 이미 보냈습니다. 짧은 기간 반복 접촉에 주의하세요.']);
    const mates = selected ? r.mates.filter((m) => selected.has(m)).length : 0;
    if (mates) out.push(['warn', `같은 회사 ${mates + 1}명 함께 선택`, '같은 회사 여러 명에게 한꺼번에 보내게 됩니다.']);
    if (r.c.priorNote) out.push(['warn', '회사 단위 이력', r.c.priorNote]);
    if (r.emailOk && !P.domainMatches(r)) out.push(['warn', '도메인 확인', '회사명 단어가 이메일 도메인에 없습니다. 계열사·브랜드 도메인인지 확인하세요.']);
    return out.map(([tone, label, tip]) => `<span class="pill ${tone}" data-tip="${esc(tip)}">${esc(label)}</span>`).join('');
  }

  function renderCompose() {
    const cm = S.cm, d = S.data, dlg = $('#compose');
    if (!cm) return;
    const one = cm.mode === 'one', rows = cm.pool.map((id) => d.byId[id]), fu = cm.kind === 'fu';
    const head = `<header class="dlg-h"><div><h2 id="cm-title">${fu ? cm.step + '차 팔로우업 보내기' : '콜드메일 보내기'}</h2><p class="sub">${one ? '바이어 1명' : '받는 사람을 골라 한 번에 보냅니다'} · ${fu ? '원래 콜드메일 스레드에 답장으로 ' : ''}실제 Gmail로 발송됩니다${d.demo ? ' <b>(가상 데이터: 실제로는 보내지 않음)</b>' : ''}</p></div>
      <button class="btn btn-sm" type="button" data-act="cm-close"${cm.sending ? ' disabled' : ''} aria-label="닫기">닫기</button></header>`;

    if (cm.results) {
      const okN = cm.results.filter((x) => x.ok).length, total = cm.pool.filter((id) => cm.sel.has(id)).length;
      const list = cm.results.map((x) => { const r = d.byId[x.id]; return `<li class="${x.ok ? 'ok' : 'bad'}"><span class="ck ${x.ok ? 'y' : 'n'}" aria-hidden="true">${x.ok ? '✓' : '✕'}</span><span><b>${esc(r ? r.name : x.name || '')}</b> <span class="muted">${esc(r ? r.company : x.company || '')} · ${esc(x.email || (r && r.email) || '')}</span>
        <span class="d">${x.ok ? `보냄 ${esc(x.at || '')} KST · ${x.via === 'thread-reply' ? '원래 스레드에 답장' : x.via === 'draft' ? '임시보관함 초안 그대로' : x.via === 'draft-updated' ? '초안을 이 내용으로 고쳐 보냄' : '템플릿으로 새로 보냄'}${x.edited ? ' · 본문 수정' : ''} · 시트 발송 이력 기록` : esc(x.message || '실패')}</span></span></li>`; }).join('');
      const pending = cm.sending ? `<p class="sub"><span class="spin"></span> 보내는 중… ${cm.results.length}/${total}명 — 창을 닫지 마세요</p>` : '';
      dlg.innerHTML = `<div class="dlg-in">${head}<div class="dlg-b"><div class="cm-res-h"><b>${cm.sending ? '발송 중' : '발송 결과'}</b><span class="pill ok">보냄 ${okN}</span>${cm.results.length - okN ? `<span class="pill bad">실패 ${cm.results.length - okN}</span>` : ''}${cm.quota != null ? `<span class="due">오늘 남은 한도 ${fmt(cm.quota)}</span>` : ''}</div>${pending}<ul class="checks cm-res">${list}</ul>
        ${!cm.sending ? `<p class="sub">보낸 사람은 시트 발송 이력 칸에 ${fu ? `“${cm.step}차 팔로우업 발송 날짜 시간 KST(대시보드 발송)${cm.step === 1 ? ' / 2차 팔로우업 기간' : ''}”` : '“Email Sent 날짜 시간 KST(대시보드 발송) / 1차 팔로우업 기간”'}이 앞에 붙고, 메모 탭에 발송 로그 한 줄이 남습니다.</p>` : ''}</div>
        <footer class="dlg-f"><span class="spacer"></span><button class="btn btn-primary" type="button" data-act="cm-done"${cm.sending ? ' disabled' : ''}>닫고 새로 불러오기</button></footer></div>`;
      return;
    }

    const warn = (r, sel) => (fu ? fuWarn(r) : cmWarn(r, sel));
    const picks = fu ? [['all', '모두 선택'], ['overdue', '기간 지난 사람'], ['none', '모두 해제']] : [['p1', '1순위 모두'], ['p2', '2순위 모두'], ['draft', '초안 있는 사람'], ['none', '모두 해제']];
    const toHtml = one
      ? `<div class="cm-one">${tierChip(rows[0].prio)}<div><b>${esc(rows[0].name)}</b><span class="sub">${esc(rows[0].title || '')} · ${esc(rows[0].company)} · ${esc(rows[0].country)}</span><span class="mono">${esc(rows[0].email)}</span><span class="tagrow">${warn(rows[0], null)}</span></div></div>`
      : `<div class="cm-quick">${picks.map(([k, l]) => `<button class="btn btn-sm" type="button" data-act="cm-pick" data-k="${k}">${l}</button>`).join('')}</div>
        <ul class="cm-list">${rows.map((r) => `<li><label><input type="checkbox" data-cm="pick" value="${esc(r.id)}"${cm.sel.has(r.id) ? ' checked' : ''}>${tierChip(r.prio)}<span class="cm-who"><b>${esc(r.name)}</b><span class="sub">${esc(r.company)} · ${esc(r.country)}</span><span class="mono sub">${esc(r.email)}</span></span><span class="tagrow" data-warn="${esc(r.id)}">${warn(r, cm.sel)}</span></label></li>`).join('')}</ul>`;

    let mail;
    if (cm.err) mail = `<div class="empty"><b>템플릿을 불러오지 못했습니다</b><span>${esc(cm.err)}</span><button class="btn btn-sm" type="button" data-act="cm-retry">다시 시도</button></div>`;
    else if (!cm.tpl) mail = '<div class="empty"><span class="spin"></span><span>Gmail에서 템플릿을 불러오는 중…</span></div>';
    else if (fu) {
      const t = cm.tpl;
      const src = t.source === 'draft' ? `임시보관함 “${esc(t.draftSubject)}” 초안 · ${esc(t.sourceAt || '')}` : `기본 문구 <span class="muted">— 임시보관함에 제목이 “${esc(t.draftSubject)}”인 초안을 만들어 두면 그 본문을 씁니다</span>`;
      mail = `${t.gmailApi === false ? '<div class="banner b-warn" role="alert"><b>Gmail API 필요</b><span>Apps Script 편집기 왼쪽 <b>서비스 +</b> 에서 Gmail API를 추가하고 다시 배포해야 답장으로 보낼 수 있습니다.</span></div>' : ''}
        <dl class="kv cm-meta"><dt>보내는 계정</dt><dd>${esc(t.from || '')}</dd><dt>보내는 방식</dt><dd>원래 콜드메일 스레드에 답장 · 제목은 “Re: 원래 제목”</dd><dt>참조(CC)</dt><dd>원래 메일과 같게${(t.cc || []).length ? ` <span class="muted">(${esc(t.cc.join(', '))})</span>` : ''}</dd><dt>원본</dt><dd>${src}</dd></dl>
        <div class="fld"><label for="cm-text">본문 <span class="muted">· 빈 줄로 문단을 나눕니다 · {{first_name}} {{name}} {{company}} 는 사람마다 바꿔 넣습니다 · 가격·MOQ·독점 조건은 쓰지 않습니다</span></label><textarea id="cm-text" rows="14">${esc(cm.text)}</textarea></div>
        <div class="msgbar"><span class="spacer" id="cm-edited"></span><button class="btn btn-sm" type="button" data-act="cm-reset">원문으로 되돌리기</button></div>
        <p class="sub">첨부·배너·명함은 다시 붙이지 않습니다. 받는 사람은 같은 스레드에서 원래 메일(첨부 포함)을 함께 봅니다. 보내기 직전에 서버가 회신·반송·기간·이미 보낸 팔로우업을 Gmail에서 다시 확인합니다.</p>`;
    } else {
      const t = cm.tpl;
      const src = t.source === 'recipient-draft' ? '이 바이어 앞으로 쓴 임시보관함 초안' : t.source === 'draft' ? '임시보관함 템플릿 초안' : '보낸편지함의 같은 제목 메일';
      const imgs = (t.images || []).map((im) => im.src ? `<img src="${esc(im.src)}" alt="${esc(im.name)}" style="width:${im.width ? Math.min(im.width, 420) + 'px' : 'auto'}">` : `<span class="reqc">${esc(im.name)}</span>`).join('');
      const att = (t.attachments || []).map((a) => `<span class="reqc">📎 ${esc(a.name)} <span class="muted">${fmt(Math.round(a.size / 1024))}KB</span></span>`).join('');
      mail = `<dl class="kv cm-meta"><dt>보내는 계정</dt><dd>${esc(t.from || '')}</dd><dt>참조(CC)</dt><dd>${esc((t.cc || []).join(', ') || '없음')}</dd><dt>원본</dt><dd>${esc(src)} · ${esc(t.sourceAt || '')}</dd></dl>
        <div class="fld"><label for="cm-subj">제목</label><input id="cm-subj" type="text" value="${esc(cm.subject)}" maxlength="250"></div>
        <div class="fld"><label for="cm-text">본문 <span class="muted">· 빈 줄로 문단을 나눕니다 · {{first_name}} {{name}} {{company}} 는 사람마다 바꿔 넣습니다</span></label><textarea id="cm-text" rows="14">${esc(cm.text)}</textarea></div>
        <div class="msgbar"><span class="spacer" id="cm-edited"></span><button class="btn btn-sm" type="button" data-act="cm-reset">원문으로 되돌리기</button></div>
        <div class="cm-fixed"><p class="sub"><b>고정 영역</b> — 본문 아래에 원본 그대로 붙습니다 (서식 Arial · 줄 간격도 원본과 같게)</p><div class="cm-imgs">${imgs || '<span class="muted">이미지 없음</span>'}</div><div class="tagrow">${att || '<span class="muted">첨부 없음</span>'}</div></div>`;
    }
    const needCode = d.api && d.api.sendCode;
    dlg.innerHTML = `<div class="dlg-in">${head}<div class="dlg-b"><div class="cm-grid${one ? ' one' : ''}"><section class="cm-to" aria-label="받는 사람"><h3>받는 사람 <span class="sub" id="cm-count"></span></h3>${toHtml}</section><section class="cm-mail" aria-label="메일 내용">${mail}</section></div></div>
      <footer class="dlg-f"><label class="chk cm-ok"><input type="checkbox" id="cm-ok"${cm.ok ? ' checked' : ''}><span id="cm-ok-t"></span></label>${needCode ? `<input id="cm-code" type="password" placeholder="발송 코드" aria-label="발송 코드" value="${esc(cm.sendCode)}">` : ''}
        <span class="spacer"></span><span class="sub" id="cm-why"></span><button class="btn" type="button" data-act="cm-close">취소</button><button class="btn btn-primary" type="button" data-act="cm-send" id="cm-send" disabled>보내기</button></footer></div>`;
    syncCompose();
  }

  function syncCompose() {
    const cm = S.cm, d = S.data;
    if (!cm || cm.results) return;
    const n = cm.sel.size, t = cm.tpl, fu = cm.kind === 'fu';
    const per = 1 + (t && t.cc ? t.cc.length : 0), quota = t && t.quota != null ? t.quota : null;
    const maxMails = quota == null ? Infinity : Math.floor(quota / per);
    const edited = t ? (!fu && cm.subject !== t.subject) || normText(cm.text) !== normText(t.text) : false;
    const c = $('#cm-count'); if (c) c.textContent = cm.mode === 'one' ? '' : `${n}명 선택 / ${cm.pool.length}명`;
    const ed = $('#cm-edited'); if (ed) ed.innerHTML = edited ? '<span class="pill warn">원문에서 수정됨</span> 시트에 “본문 수정”으로 기록됩니다' : '<span class="pill">원문 그대로</span>';
    $('#cm-ok-t').textContent = fu ? `받는 사람 ${n}명과 본문을 확인했고, ${cm.step}차 팔로우업 발송을 승인합니다` : `받는 사람 ${n}명과 제목·본문·첨부를 확인했고, 발송을 승인합니다`;
    let why = '';
    if (!t) why = '';
    else if (fu && t.gmailApi === false) why = 'Gmail API를 추가한 뒤 보낼 수 있습니다';
    else if (!n) why = '받는 사람을 고르세요';
    else if (fu ? !cm.text.trim() : !cm.subject.trim() || !cm.text.trim()) why = fu ? '본문을 비울 수 없습니다' : '제목과 본문을 비울 수 없습니다';
    else if (n > maxMails) why = `오늘 남은 한도로는 ${maxMails}명까지 보낼 수 있습니다`;
    else if (d.api && d.api.sendCode && !cm.sendCode) why = '발송 코드를 넣으세요';
    else if (!cm.ok) why = '확인란에 체크하세요';
    $('#cm-why').textContent = why;
    const btn = $('#cm-send');
    btn.disabled = !t || !!why;
    btn.textContent = n ? `${n}명에게 보내기` : '보내기';
    if (cm.mode !== 'one' && !fu) cm.pool.forEach((id) => { const el = $(`[data-warn="${CSS.escape(id)}"]`); if (el) el.innerHTML = cmWarn(d.byId[id], cm.sel); });
  }

  async function sendCompose() {
    const cm = S.cm, d = S.data;
    if (!cm || cm.sending || !cm.tpl || !cm.ok) return;
    const items = cm.pool.filter((id) => cm.sel.has(id)).map((id) => d.byId[id]);
    if (!items.length) return;
    cm.sending = true; cm.results = [];
    renderCompose();
    const size = (d.api && d.api.maxPerRequest) || 10;
    for (let i = 0; i < items.length; i += size) {
      const chunk = items.slice(i, i + size);
      try {
        const items = chunk.map((r) => ({sheet: r.sheet, row: r.row, email: r.email}));
        const res = await apiPost(cm.kind === 'fu'
          ? {action: 'followup', step: cm.step, confirm: true, items, text: cm.text, sendCode: cm.sendCode}
          : {action: 'send', confirm: true, items, subject: cm.subject, text: cm.text, sendCode: cm.sendCode});
        res.results.forEach((x, j) => cm.results.push(Object.assign({id: chunk[j].id}, x)));
        if (res.quota != null) cm.quota = res.quota;
      } catch (e) {
        const msg = e.message || String(e);
        items.slice(i).forEach((r) => cm.results.push({id: r.id, ok: false, email: r.email, message: msg}));
        break;
      }
      renderCompose();
    }
    cm.sending = false;
    renderCompose();
    const okN = cm.results.filter((x) => x.ok).length;
    toast(`${cm.kind === 'fu' ? cm.step + '차 팔로우업을 ' : ''}${okN}명에게 보냈습니다${cm.results.length - okN ? ` · 실패 ${cm.results.length - okN}명` : ''}`, okN === 0);
  }

  function closeCompose(refresh) {
    const dlg = $('#compose');
    if (S.cm && S.cm.sending) return;
    const sent = S.cm && S.cm.results && S.cm.results.some((x) => x.ok);
    S.cm = null;
    if (dlg.open) dlg.close();
    dlg.innerHTML = '';
    if (refresh || sent) reload(false, true);
  }

  const dlgEl = $('#compose');
  dlgEl.addEventListener('cancel', (e) => { e.preventDefault(); closeCompose(false); });
  dlgEl.addEventListener('input', (e) => {
    const cm = S.cm;
    if (!cm) return;
    if (e.target.id === 'cm-subj') cm.subject = e.target.value;
    else if (e.target.id === 'cm-text') cm.text = e.target.value;
    else if (e.target.id === 'cm-code') cm.sendCode = e.target.value;
    else return;
    syncCompose();
  });
  dlgEl.addEventListener('change', (e) => {
    const cm = S.cm;
    if (!cm) return;
    if (e.target.id === 'cm-ok') cm.ok = e.target.checked;
    else if (e.target.dataset.cm === 'pick') { if (e.target.checked) cm.sel.add(e.target.value); else cm.sel.delete(e.target.value); }
    else return;
    syncCompose();
  });
  function pickCompose(k) {
    const cm = S.cm, d = S.data;
    if (k === 'none') cm.sel.clear();
    else cm.pool.forEach((id) => { const r = d.byId[id]; if (k === 'all' || (k === 'overdue' && r.c.fu && r.c.fu.state === 'overdue') || (k === 'draft' && r.draft) || r.prio === k) cm.sel.add(id); });
    document.querySelectorAll('#compose [data-cm="pick"]').forEach((el) => { el.checked = cm.sel.has(el.value); });
    syncCompose();
  }

  /* ---------- 복사·내보내기 ---------- */
  async function copy(text, msg) {
    try { await navigator.clipboard.writeText(text); }
    catch (e) { const t = document.createElement('textarea'); t.value = text; t.style.position = 'fixed'; t.style.opacity = '0'; document.body.appendChild(t); t.select(); try { document.execCommand('copy'); } catch (x) { /* 무시 */ } t.remove(); }
    toast(msg || '복사했습니다');
  }
  function toast(msg, bad) {
    const el = document.createElement('div'); el.className = 'toast' + (bad ? ' bad' : ''); el.textContent = msg;
    if (bad) { el.setAttribute('role', 'alert'); const x = document.createElement('button'); x.type = 'button'; x.className = 't-x'; x.textContent = '×'; x.setAttribute('aria-label', '오류 닫기'); x.onclick = () => el.remove(); el.appendChild(x); }
    $('#toast').appendChild(el); if (!bad) setTimeout(() => el.remove(), 2200);
  }
  function csvCell(v) {
    let s = String(v == null ? '' : v);
    if (/^[=+\-@\t\r]/.test(s)) s = "'" + s; // 수식 주입 방지
    return /[",\n\r]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
  }
  function exportCsv() {
    const list = filtered().sort(rank);
    const head = ['우선순위', '유효 바이어', '현재 단계', '단계 상태', '시트', 'No', '회사명', '바이어 명', '직책', '국가/지역', '등급', '점수', '추천 제품', '담당자 상태', '이메일 상태', '이메일', 'LinkedIn', '영업 진행 상태', '다음 행동', '메모', '발송 일시', '발송 확인', '팔로우업 기간'];
    const lines = [head].concat(list.map((r) => {
      const s = curStage(r);
      return [P.PRIORITY_BY[r.prio].ko, r.valid ? 'Y' : '', CIRC[r.cur] + ' ' + P.STAGES[r.cur].ko, STATE[s.state].ko + (s.text ? ' — ' + s.text : ''), r.label, r.no, r.company, r.name, r.title, r.countryRaw,
        r.grade, r.score == null ? '' : r.score, r.recommend, r.person, r.mail, r.emailOk ? r.email : '', r.linkedin,
        P.SALES_BY[r.c.sales].en, P.ACTION_BY[r.c.action].ko, r.c.note, r.c.sent ? r.c.sent.date + ' ' + r.c.sent.time : '',
        r.c.sent ? (r.c.sent.src === 'gmail' ? 'Gmail 보낸편지함' : '시트 기록(Gmail 미확인)') : r.sheetOnly ? '시트에만 기록(Gmail 없음)' : r.draft ? '임시보관함 초안만(미발송)' : '',
        r.c.fu && r.c.fu.win ? r.c.fu.win.from + '~' + r.c.fu.win.to : ''];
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
      <span class="foot-act"><button data-act="theme">화면: ${(THEMES.find(([k]) => k === t) || THEMES[0])[1]}</button><button data-act="logout">접속 코드 지우고 나가기</button></span>`;
  }

  /* ---------- 이벤트 ---------- */
  function setFilter(o) {
    Object.assign(S.f, o);
    refreshHome();
    const blk = $('#list-blk');
    if (blk) blk.scrollIntoView({behavior: 'smooth', block: 'start'});
  }
  // 키보드 이동: G 를 누른 뒤 H 홈 · R 리포트 · P 파이프라인 · F 팔로우업 · D 발굴 · C 점검
  let gAt = 0;
  // 팝오버(<details>: 더보기 · 표시 설명) — Esc, 바깥 클릭, 포커스가 떠나면 닫기
  const POP = 'details.pn-more[open], details.lgd-d[open]';
  document.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape') return;
    if (document.querySelector('dialog[open]')) return;
    const d = document.activeElement && document.activeElement.closest(POP);
    if (d) { d.open = false; d.querySelector('summary').focus(); }
  });
  document.addEventListener('click', (e) => { document.querySelectorAll(POP).forEach((d) => { if (!d.contains(e.target)) d.open = false; }); });
  document.addEventListener('focusout', (e) => { const d = e.target.closest && e.target.closest(POP); if (d && e.relatedTarget && !d.contains(e.relatedTarget)) d.open = false; });
  document.addEventListener('keydown', (e) => {
    if (!S.data || e.metaKey || e.ctrlKey || e.altKey || e.isComposing) return;
    if (e.target.closest && e.target.closest('input,textarea,select,[contenteditable],dialog[open]')) return;
    const k = String(e.key).toLowerCase();
    if (e.key === '?') { e.preventDefault(); openHelp(); return; }
    if (e.key === '/' && $('#f-q')) { e.preventDefault(); $('#f-q').focus(); return; }
    if (k === 'j' || k === 'k') {
      const items = [...document.querySelectorAll('#plist .brow, .qg .qr, .fr')];
      if (!items.length) return;
      e.preventDefault();
      const i = items.indexOf(document.activeElement), n = i < 0 ? 0 : Math.max(0, Math.min(items.length - 1, i + (k === 'j' ? 1 : -1)));
      items[n].focus(); items[n].scrollIntoView({block: 'nearest'});
      return;
    }
    if (k === 'g') { gAt = Date.now(); return; }
    const to = Date.now() - gAt < 1000 && {h: '#/home', r: '#/report', p: '#/', f: '#/followup', d: '#/discover', c: '#/check'}[k];
    gAt = 0;
    if (to) { e.preventDefault(); if (location.hash !== to) location.hash = to; }
  });
  document.addEventListener('click', (e) => {
    const el = e.target.closest('[data-act]');
    if (!el) return;
    const act = el.dataset.act;
    if (act === 'hu-all') { S.huY = window.scrollY; return; } // 링크 기본 동작으로 이동, 돌아오면 같은 위치
    if (act === 'go') { if (S.page === 'home' || S.page === 'plist' || S.page === 'today') S.back = {hash: curHash(), y: window.scrollY}; return; } // 링크 기본 동작으로 이동
    if (act === 'ph-bm') { e.preventDefault(); toast('이 버튼은 북마크바로 끌어다 놓은 뒤, 필리핀 FDA 조회 화면에서 누르세요', true); return; }
    if (act === 'skip') { e.preventDefault(); const mn = $('#main'); mn.setAttribute('tabindex', '-1'); mn.focus(); return; } // 본문으로 건너뛰기 (해시 라우팅을 건드리지 않음)
    if (el.tagName === 'A') return;
    switch (act) {
      case 'ph-import': { const ta = $('#ph-paste'); phImport(ta ? ta.value : ''); break; }
      case 'ph-code': copy(phBmCode(hmState().ph.q), '콘솔용 코드를 복사했습니다 · FDA 조회 화면에서 F12 → Console 에 붙여넣으세요'); break;
      case 'ct-copy': copy(el.dataset.v || '', '문구를 복사했습니다'); break;
      case 'top': if (location.hash !== '#/home') location.hash = '#/home'; else window.scrollTo({top: 0, behavior: 'smooth'}); break;
      case 'reload': reload(false, true); break;
      case 'help': openHelp(); break;
      case 'help-close': $('#help').close(); break;
      case 'stage': setFilter({stage: S.f.stage === el.dataset.k ? '' : el.dataset.k}); break;
      case 'print': window.print(); break;
      case 'prio': setFilter(S.f.prio === el.dataset.k && !S.f.product ? {prio: ''} : {prio: el.dataset.k, product: ''}); break;
      case 'mx': { const on = S.f.prio === el.dataset.p && S.f.product === el.dataset.c; setFilter(on ? {prio: '', product: ''} : {prio: el.dataset.p, product: el.dataset.c}); break; }
      case 'product': S.f.product = el.dataset.v; refreshHome(); break;
      case 'clear': if (el.dataset.k === '*') S.f = Object.assign({}, EMPTY_F); else S.f[el.dataset.k] = ''; refreshHome(); break;
      case 'copy': copy(el.dataset.text); break;
      case 'copy-note': { const ta = $('#li-note'); copy(ta ? ta.value : P.linkedinNote(S.data.byId[el.dataset.id]), '1촌 신청 메시지를 복사했습니다'); break; }
      case 'copy-report': copy(reportText(), '보고 문구를 복사했습니다'); break;
      case 'csv': exportCsv(); break;
      case 'memo-more': S.memoOpen[el.dataset.i] = !S.memoOpen[el.dataset.i]; $('#checkbody').innerHTML = logHtml(); break;
      case 'theme': { const t = store.get('lkp-theme'), i = THEMES.findIndex(([k]) => k === t); store.set('lkp-theme', THEMES[(i + 1) % THEMES.length][0]); applyTheme(); renderFoot(); break; }
      case 'logout': store.set('lkp-code', ''); S.data = null; S.creds = null; showLogin(''); break;
      case 'compose-bulk': openCompose('bulk'); break;
      case 'compose-one': openCompose('one', el.dataset.id); break;
      case 'hm-search': hmSearch(); break;
      case 'disc-src': { S.dsrc = el.dataset.k || ''; renderDiscover(); break; }
      case 'abn-key': abnSaveKey(el); break;
      case 'hm-src': { const h = hmState(); h.src = HM_SRC[el.dataset.k] ? el.dataset.k : 'uk'; renderDiscover(); break; }
      case 'hm-dian-refresh': hmDianRefresh(); break;
      case 'ch-key': chSaveKey(el); break;
      case 'ap-open': { const k = el.dataset.k; S.ap[k] = S.ap[k] || {}; apKeep(k); S.ap[k].open = !S.ap[k].open; chRepaint(); if (S.ap[k].open) apFind(el); break; }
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
      case 'hm-q': { const cur = hmCur(); cur.q = el.dataset.v === 'def' ? HM_SRC[hmState().src].q : ''; $('#hm-q').value = cur.q; if (hmState().src === 'ph') phBmSync(); break; }
      case 'hm-detail': if (S.data.api && S.data.api.detail === undefined && hmState().src !== 'co' && !HM_SRC[hmState().src].gl) { toast('Apps Script를 새 버전으로 올리면 회사 상세가 켜집니다', true); break; } hmDetail(Number(el.dataset.i)); break;
      case 'hm-kw': { const cur = hmCur(), pre = KW_PRESET[hmState().src] || {kr: GL_KR, asia: HM_ASIA}; cur.kw = pre[el.dataset.v] || ''; $('#hm-kw').value = cur.kw; break; }
      case 'hm-all': {
        const cur = hmCur(), h = hmState(), list = (cur.page || cur.view || []).filter((t) => t.status !== 'buyer');
        if (!list.length) break;
        if (!confirm(`이 페이지의 새 회사 ${list.length}곳을 “${P.shortLabel(h.sheet)}” 탭에 저장할까요?\n이미 시트에 있는 회사는 건너뜁니다.`)) break;
        cur.sel = new Set(list.map((t) => t.name)); hmAdd('buyers', hmPicked()); break;
      }
      case 'hm-save': { const cur = hmCur(), t = (cur.view || [])[Number(el.dataset.i)]; if (!t) break; cur.sel = new Set([t.name]); hmAdd('buyers', hmPicked()); break; }
      case 'ad-prod': { const a = adState(), k = el.dataset.k, on = !a.prods.includes(k);
        a.prods = on ? a.prods.concat(k) : a.prods.filter((x) => x !== k);
        adToggle(a, on, adProdTerms(k, a.mode), [].concat(...a.prods.map((x) => adProdTerms(x, a.mode))));
        renderDiscover(); const q = $('#ad-q'); if (q) q.focus(); break; }
      case 'ad-ex': { const a = adState(), t = adTerms(el.dataset.v), on = !t.every((w) => adHas(a.q, w));
        adToggle(a, on, t, [].concat(...a.prods.map((x) => adProdTerms(x, a.mode))));
        renderDiscover(); const q = $('#ad-q'); if (q) q.focus(); break; }
      case 'ad-dom-x': { adState().domain = ''; renderDiscover(); break; }
      case 'ad-eng': { const a = adState(), k = el.dataset.k;
        // 품목 칩은 찾는 곳마다 넣는 단어가 달라(K-SURE 는 품목명 단어), 바꿀 때 고른 칩의 단어만 새 단어로 바꿉니다. 직접 적은 단어는 그대로
        const old = [].concat(...a.prods.map((x) => adProdTerms(x, a.mode)));
        if (old.length) adToggle(a, false, old, []);
        a.eng = ['apollo', 'ksure', 'kotra'].includes(k) ? k : 'hunter'; a.err = ''; a.errCode = '';
        a.prods.forEach((x) => adToggle(a, true, adProdTerms(x, a.mode), []));
        renderDiscover(); break; }
      case 'ks-key': ksSaveKey(el); break;
      case 'ks-col': ksCollect(el.dataset.k === 'all'); break;
      case 'kt-ctry': { const a = adState(); a.ktCtry = el.dataset.k || ''; ktSearch(); break; }
      case 'hu-key': huSaveKey(el); break;
      case 'ad-more': adSearch(true); break;
      case 'ad-co': { const it = adState().reg[Number(el.dataset.i)]; if (it) adSaveCo(it, 'c:' + adKey(it.name)); break; }
      case 'ad-p': { const p = adState().reg[Number(el.dataset.i)]; if (p) adSavePerson(p, null, 'p:' + p.id + p.name); break; }
      case 'ad-rv': { const p = adState().reg[Number(el.dataset.i)]; if (p) adReveal(p, 'p:' + p.id + p.name); break; }
      case 'hu-more': huMore(); break;
      case 'hu-tog': { const a = adState(), dm = el.dataset.d, hu = a.huHide || (a.huHide = {}); hu[dm] = !hu[dm]; renderDiscover(); break; }
      case 'hu-mail': { const o = adState().reg[Number(el.dataset.i)]; if (o && o.domain) huMail(o, 'm:' + o.domain); break; }
      case 'ad-find': { const o = adState().reg[Number(el.dataset.i)]; if (o && o.domain) adFindFor(o.name, o.domain); break; }
      case 'ad-for': adFindFor(el.dataset.co, el.dataset.dom); break;
      case 'ad-to-people': { const a = adState(); a.mode = 'people'; a.err = ''; a.errCode = ''; a.auto = true; if (location.hash === '#/discover/people') renderDiscover('people'); else location.hash = '#/discover/people'; break; }
      case 'pb-rv': { const m = S.data.byId[el.dataset.id]; if (m && m.apolloId) adReveal({id: m.apolloId, name: m.name, org: m.company, title: m.title, country: m.countryRaw, sheet: m.sheet}, 'rv:' + m.id); break; }
      case 'dsv-who': { S.dwho = el.dataset.k || ''; renderDiscover(); break; }
      case 'pg': {
        const st = (S.pg || {})[el.dataset.k]; if (!st) break;
        st.p = Number(el.dataset.p) || 0; renderDiscover();
        const top = document.querySelector(`.pager[data-pg="${el.dataset.k}"]`);
        if (top && el.closest('.pg-bot')) top.scrollIntoView({block: 'start', behavior: 'smooth'});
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
      case 'fu-bulk': openCompose('bulk', null, 'fu', Number(el.dataset.step)); break;
      case 'fu-one': openCompose('one', el.dataset.id, 'fu'); break;
      case 'cm-close': closeCompose(false); break;
      case 'cm-done': closeCompose(true); break;
      case 'cm-send': sendCompose(); break;
      case 'cm-pick': pickCompose(el.dataset.k); break;
      case 'cm-retry': openCompose(S.cm.mode, S.cm.pool[0], S.cm.kind, S.cm.step); break;
      case 'cm-reset': if (S.cm && S.cm.tpl) { S.cm.subject = S.cm.tpl.subject || ''; S.cm.text = S.cm.tpl.text; if ($('#cm-subj')) $('#cm-subj').value = S.cm.subject; $('#cm-text').value = S.cm.text; syncCompose(); } break;
      default: break;
    }
  });
  // 도움말: 단축키 · 우선순위 · 발굴 사이클 정의 (툴팁에만 있던 설명을 한곳에)
  function openHelp() {
    const dl = $('#help');
    if (!dl || dl.open) return;
    const keys = [['G 다음 H', '홈'], ['G 다음 R', '주간 리포트'], ['G 다음 P', '파이프라인'], ['G 다음 F', '팔로우업'], ['G 다음 D', '바이어 발굴'], ['G 다음 C', '데이터 점검'], ['/', '바이어 검색'], ['J · K', '다음 · 이전 줄'], ['Enter', '열기'], ['?', '이 도움말']];
    dl.innerHTML = `<div class="dlg-in"><div class="dlg-h"><h2 id="help-t">도움말</h2><button class="btn btn-sm" type="button" data-act="help-close">닫기</button></div>
      <div class="dlg-b hp">
        <section><h3>단축키</h3><dl class="hp-k">${keys.map(([a, b]) => `<div><dt>${a.split(' ').map((x) => (/^(다음|·)$/.test(x) ? x : `<kbd>${x}</kbd>`)).join(' ')}</dt><dd>${b}</dd></div>`).join('')}</dl></section>
        <section><h3>우선순위</h3><dl class="hp-d">${P.PRIORITY.map((p) => `<div><dt>${tierChip(p.k)}${esc(p.title)}</dt><dd>${esc(noRef(p.desc))}</dd></div>`).join('')}</dl></section>
        <section><h3>발굴 사이클</h3><dl class="hp-d">${P.STAGES.map((st, i) => `<div><dt><span class="hp-n">${i + 1}</span>${esc(st.ko)}</dt><dd>${esc(noRef(st.desc))}</dd></div>`).join('')}</dl></section>
        <section><h3>숫자 읽는 법</h3><dl class="hp-d">
          <div><dt>오늘 할 일</dt><dd>홈의 바로 처리 · 승인 후 진행 · 여유 있을 때. 재직 검증·평가처럼 진행 중인 일은 ‘진행 중’에 따로 셉니다.</dd></div>
          <div><dt>처리 중</dt><dd>발굴 사이클 칸에서, 그 단계에 지금 손댈 일이 있는 사람.</dd></div>
          <div><dt>유효 바이어</dt><dd>LinkedIn 재직 Verified + Apollo 이메일 Verified + 업무용 주소.</dd></div>
          <div><dt>전환</dt><dd>앞 단계 인원 중 다음 단계까지 간 비율. 퍼널은 누적입니다.</dd></div>
          <div><dt>병목</dt><dd>회신을 뺀 단계 중 전환이 가장 낮은 곳(70% 미만일 때만 표시).</dd></div></dl></section>
        <section><h3>진행 표시</h3>${legendHtml()}</section>
      </div></div>`;
    dl.showModal();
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
    tip.style.left = Math.max(8, Math.min(e.clientX + 12, innerWidth - w - 8)) + 'px';
    tip.style.top = Math.max(8, e.clientY - h - 12) + 'px';
  });
  document.addEventListener('scroll', () => { tip.hidden = true; }, true);
  // 키보드·터치로도 툴팁이 보이도록: 초점이 가면 그 요소 위에 띄움
  document.addEventListener('focusin', (e) => {
    const el = e.target.closest && e.target.closest('[data-tip]');
    if (!el || !el.matches(':focus-visible')) return;
    const host = el.closest('dialog[open]') || document.body;
    if (tip.parentNode !== host) host.appendChild(tip);
    tip.textContent = el.dataset.tip; tip.hidden = false;
    const r = el.getBoundingClientRect(), w = tip.offsetWidth, h = tip.offsetHeight;
    tip.style.left = Math.max(8, Math.min(r.left + r.width / 2 - w / 2, innerWidth - w - 8)) + 'px';
    tip.style.top = Math.max(8, r.top - h - 8) + 'px';
  });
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
  window.addEventListener('hashchange', () => {
    route();
    const h = $('#main h1');
    if (h && !/^#\/(s|a)\//.test(location.hash)) { h.setAttribute('tabindex', '-1'); h.focus({preventScroll: true}); }
  });
  window.addEventListener('resize', () => { clearTimeout(S.fitT); S.fitT = setTimeout(() => { if (S.page === 'buyer') fitTeam(); }, 150); });

  /* ---------- 불러오기·로그인 ---------- */
  async function fetchData(ep, code, fresh) {
    const url = ep + (ep.includes('?') ? '&' : '?') + 'code=' + encodeURIComponent(code) + (fresh ? '&fresh=1' : '');
    let res;
    try { res = await fetch(url, {redirect: 'follow', cache: 'no-store'}); }
    catch (e) { throw new Error('데이터 주소에 연결하지 못했습니다. 주소와 인터넷 연결을 확인해 주세요.'); }
    if (!res.ok) throw new Error('데이터 주소가 응답하지 않습니다 (HTTP ' + res.status + ').');
    let j;
    try { j = await res.json(); } catch (e) { throw new Error('JSON이 아닌 응답입니다. 웹 앱 주소(/exec)와 배포 권한(모든 사용자)을 확인해 주세요.'); }
    if (!j.ok) throw new Error(j.message || j.error || '데이터를 받지 못했습니다.');
    if (!j.sheets) throw new Error('시트 데이터가 없습니다. 접속 코드를 확인해 주세요.');
    return P.build(j);
  }
  async function reload(quiet, fresh) {
    if (!S.creds || S.loading) return;
    S.loading = true;
    const btn = $('#reload-btn'), html0 = btn.innerHTML; btn.disabled = true; btn.setAttribute('aria-busy', 'true');
    btn.innerHTML = '<span class="spin"></span><span class="long">불러오는 중</span><span class="short">불러오는 중</span>';
    document.querySelectorAll('.gm-sync button').forEach((b) => { b.disabled = true; b.innerHTML = '<span class="spin"></span> 읽는 중'; });
    try {
      S.data = await fetchData(S.creds.ep, S.creds.code, fresh); S.loadedAt = Date.now();
      renderAll();
      if (!quiet) toast('시트와 Gmail을 새로 불러왔습니다');
    } catch (e) { toast(e.message || String(e), true); }
    finally {
      S.loading = false; btn.disabled = false; btn.removeAttribute('aria-busy'); btn.innerHTML = html0;
      document.querySelectorAll('.gm-sync button').forEach((b) => { b.disabled = false; b.textContent = 'Gmail 다시 읽기'; });
    }
  }
  function showUi(on) { $('#login').hidden = on; $('#main').hidden = !on; $('#foot').hidden = !on; $('#hdr-actions').hidden = !on; $('#pnav').hidden = !on; if (!on) $('#banner').hidden = true; }
  function showLogin(msg) {
    showUi(false);
    $('#lg-err').textContent = msg || '';
    const ep = store.get('lkp-endpoint') || CFG.endpoint || '';
    $('#lg-ep').value = ep;
    $('#lg-ep-wrap').hidden = !!CFG.endpoint && !store.get('lkp-endpoint');
    setTimeout(() => (($('#lg-ep-wrap').hidden || ep) ? $('#lg-code') : $('#lg-ep')).focus(), 0);
  }
  async function enter(ep, code, remember) {
    const go = $('#lg-go'); go.disabled = true; go.innerHTML = '<span class="spin"></span> 불러오는 중';
    $('#lg-err').textContent = '';
    try {
      S.data = await fetchData(ep, code); S.loadedAt = Date.now(); S.creds = {ep, code};
      if (remember) { store.set('lkp-code', code); if (ep !== CFG.endpoint) store.set('lkp-endpoint', ep); }
      showUi(true);
      renderAll();
    } catch (e) { showLogin(e.message || String(e)); }
    finally { go.disabled = false; go.textContent = '입장'; }
  }
  $('#login-form').addEventListener('submit', (e) => {
    e.preventDefault();
    const ep = ($('#lg-ep').value.trim() || CFG.endpoint || '').trim(), code = $('#lg-code').value;
    if (!ep) { $('#lg-err').textContent = '데이터 주소를 넣어 주세요.'; return; }
    if (!code) { $('#lg-err').textContent = '접속 코드를 넣어 주세요.'; return; }
    enter(ep, code, $('#lg-remember').checked);
  });

  applyTheme();
  const savedCode = store.get('lkp-code'), savedEp = store.get('lkp-endpoint') || CFG.endpoint || '';
  if (savedCode && savedEp) { showLogin(''); enter(savedEp, savedCode, false); } else showLogin('');
})();
