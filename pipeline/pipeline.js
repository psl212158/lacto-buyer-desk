// 시트 값 → 담당자 행 → 상태 판정·집계.
// 화면(app.js)과 분리된 순수 함수입니다. Node에서는 tests/test-pipeline.js 로 확인합니다.
// 판정 기준은 '해외영업 및 바이어 발굴 프로젝트 지침'의 장 번호를 주석으로 달아 두었습니다.
(function (root) {
  'use strict';

  /* ---------- 지침 기준 상수 ---------- */

  // 지침 10-1 영업 진행 상태. phase 는 차트에서 묶어 보여 줄 단계입니다.
  const SALES = [
    {k: 'new', en: 'New Lead', ko: '신규 발굴', phase: 'find'},
    {k: 'researching', en: 'Researching', ko: '정보 조사 중', phase: 'find'},
    {k: 'verified', en: 'Verified', ko: '담당자 검증 완료', phase: 'verified'},
    {k: 'li_pending', en: 'LinkedIn Pending', ko: '1촌 신청 대기', phase: 'verified'},
    {k: 'li_connected', en: 'LinkedIn Connected', ko: '1촌 연결 완료', phase: 'verified'},
    {k: 'drafted', en: 'Email Drafted', ko: '초안 작성 완료', phase: 'ready'},
    {k: 'sent', en: 'Email Sent', ko: '콜드메일 발송', phase: 'sent'},
    {k: 'followup', en: 'Follow-up Required', ko: '후속 연락 필요', phase: 'sent'},
    {k: 'replied', en: 'Replied', ko: '회신 수신', phase: 'won'},
    {k: 'interested', en: 'Interested', ko: '제품 관심 확인', phase: 'won'},
    {k: 'sample', en: 'Sample Requested', ko: '샘플 요청', phase: 'won'},
    {k: 'negotiating', en: 'Negotiating', ko: '거래 조건 협의', phase: 'won'},
    {k: 'converted', en: 'Converted', ko: '거래 성사', phase: 'won'},
    {k: 'bounced', en: 'Bounced', ko: '이메일 반송', phase: 'hold'},
    {k: 'not_interested', en: 'Not Interested', ko: '거래 의사 없음', phase: 'hold'},
    {k: 'dnc', en: 'Do Not Contact', ko: '수신 거부', phase: 'hold'},
    {k: 'hold', en: 'On Hold', ko: '보류', phase: 'hold'}
  ];
  const PHASES = [
    {k: 'find', ko: '발굴·조사'}, {k: 'verified', ko: '검증 완료'}, {k: 'ready', ko: '발송 준비'},
    {k: 'sent', ko: '발송·팔로우업'}, {k: 'won', ko: '회신 이후'}, {k: 'hold', ko: '보류·제외'}
  ];
  const REPLY_SALES = ['replied', 'interested', 'sample', 'negotiating', 'converted'];

  // 메일에 남은 자리 표시 찾기. 서버(Code.gs fill_)가 채우는 {{name}}·{{first_name}}·{{company}} 말고, [이름 ]·{{firstname}}처럼 글자 그대로 나가 버릴 것.
  // 원본 메일에 처음부터 있던 대괄호 문구는 두지만, 이름·회사를 적으려던 것과 {{ }}는 원본에 있어도 잡습니다. fix 는 바르게 쓴 모양(모르면 빈 값)
  const TOKEN_KO = {first_name: '[이름]', name: '[전체 이름]', company: '[회사명]'};
  function leftTokens(text, orig) {
    const hold = {first_name: '\uE001', name: '\uE002', company: '\uE003'}, show = {'\uE001': '[이름]', '\uE002': '[전체 이름]', '\uE003': '[회사명]'};
    const s = String(text || '').replace(/\{\{\s*(first_name|name|company)\s*\}\}/gi, (m, k) => hold[k.toLowerCase()]), o = String(orig || ''), out = [];
    // 한 겹 중괄호·소괄호·꺾쇠는 안이 이름·회사명뿐일 때만 봅니다(평범한 괄호 글은 두게). 원본에 처음부터 있던 것도 둡니다
    const W = '(?:(?:your|buyer|contact|customer|recipient|first|last|full|전체|바이어|담당자|고객)[ _-]*)?(?:name|이름|성함|성명)|(?:your|buyer|바이어)?[ _-]*(?:company(?:[ _-]*name)?|회사(?:명|[ _-]*이름)?|업체명)', one = new RegExp(`^[{(<（＜｛]\\s*(?:${W})\\s*[})>）＞｝]$`, 'i');
    const rx = /\{\{[^{}\n]*\}\}|\{\{[^{}\n]{0,24}\}|\{[^{}\n]{0,24}\}\}|\{\{|\}\}|\[[^\[\]\n]*\]|[［【][^［【］】\n]*[］】]|\[\s*(?:전체\s*)?(?:이름|회사명?)|[{(<（＜｛][^{}()<>（）＜＞｛｝\n]{1,40}[})>）＞｝]/g;
    (s.match(rx) || []).forEach((m) => {
      if (/^[(<（＜｛]|^\{[^{].*[^}]\}$/.test(m) && (!one.test(m) || o.includes(m))) return;
      const x = m.replace(/[\uE001-\uE003]/g, (c) => show[c]);
      const fix = /[\uE001-\uE003]/.test(m) ? '' : /회사|업체|company/i.test(m) ? TOKEN_KO.company : /전체|full/i.test(m) ? TOKEN_KO.name : /이름|name|성함|성명/i.test(m) ? TOKEN_KO.first_name : '';
      if (!/[{}]/.test(m) && !fix && o.includes(m)) return;
      if (!out.some((y) => y.t === x)) out.push({t: x, fix});
    });
    return out;
  }

  // 발굴에서 고른 품목 가운데, 지금 검색어에 그 품목의 단어가 모두 남아 있는 것만. 품목을 고른 뒤 검색어를 바꾸면 그 품목은 저장하지 않습니다
  const wordsOf = (q) => String(q || '').split(/\s*[,，]\s*/).map((w) => w.trim()).filter(Boolean);
  function prodsIn(q, prods, termsOf) {
    const has = new Set(wordsOf(q).map((w) => w.toLowerCase()));
    return (prods || []).filter((k) => { const t = termsOf(k); return t.length > 0 && t.every((w) => has.has(w.toLowerCase())); });
  }

  // 담당자별 '다음 행동'. 순서가 곧 우선순위입니다.
  const ACTIONS = [
    {k: 'reply', ko: '회신 대응', tone: 'bad', hint: '받은 회신을 Gmail에서 읽고 답장한 뒤, 시트의 영업 상태를 고칩니다. (지침 10-2)'},
    {k: 'followup', ko: '팔로우업 메일', tone: 'bad', hint: '발송 후 5~7영업일 미회신이면 1차, 그 뒤 7~10영업일 미회신이면 2차 팔로우업을 검토합니다. (지침 10-2)'},
    {k: 'bounce', ko: '반송 주소 확인', tone: 'bad', hint: '메일이 되돌아왔습니다. 더 보내지 말고 담당자와 이메일 주소가 맞는지 다시 확인합니다. (지침 10-2)'},
    {k: 'send', ko: '콜드메일 보내기', tone: 'warn', hint: '재직을 확인했고 아직 보낸 기록이 없습니다. 이메일이 확인 안 된 사람은 따로 표시하니, 반송될 수 있다는 경고를 보고 보낼지 정합니다. 승인한 사람에게만 보냅니다. (지침 9-4)'},
    {k: 'reveal', ko: '이메일 주소 확보', tone: 'warn', hint: '재직은 확인했고 이메일 주소를 아직 열지 않았습니다. Apollo에서 열 때 1명당 1크레딧이 들어 승인 후 진행합니다. (시트 지침 4)'},
    {k: 'linkedin', ko: 'LinkedIn 1촌 신청', tone: 'new', hint: '재직은 확인됐지만 쓸 수 있는 이메일이 없습니다. 1촌 신청 메시지로 접촉합니다. 신청은 사람이 직접 합니다. (지침 8)'},
    {k: 'record', ko: '발송 기록 확인', tone: 'warn', hint: '시트에는 보냈다고 적혀 있는데 Gmail 보낸편지함에는 없는 사람입니다. 실제로 보냈는지 확인해 시트를 고치면 다음 할 일로 넘어갑니다.'},
    {k: 'recheck', ko: '이메일 추가 검증', tone: '', hint: '재직은 확인했지만 시트에 보낼 주소가 없습니다. 주소를 찾아 넣으면 메일을 보낼 수 있습니다. (지침 6-3)'},
    {k: 'verify', ko: '재직 확인', tone: '', hint: 'Apollo 담당자와 LinkedIn 현재 재직·직책이 같은지 확인합니다. (지침 5)'},
    {k: 'evaluate', ko: '적합성 평가', tone: '', hint: '제품 30 · 수입·유통 25 · B2B 20 · 담당자 15 · 신뢰도 10으로 평가해 A·B·C 등급을 매깁니다. (지침 6-1)'},
    {k: 'replace', ko: '대체 담당자 탐색', tone: '', hint: '담당 업무가 다르거나 퇴사한 사람입니다(시트에는 Mismatch, Left Company로 적힘). 기존 이력은 두고 같은 회사의 새 구매 담당자를 찾습니다. (지침 10-3)'},
    {k: 'wait', ko: '대기', tone: '', hint: '회신 또는 1촌 수락을 기다리는 중입니다.'},
    {k: 'hold', ko: '보류', tone: '', hint: 'C등급, 2차 팔로우업 뒤 미회신, 거래 의사 없음·수신 거부.'}
  ];

  // 제품 정보: 제품설명서·회사소개서 기준. 가격·MOQ는 넣지 않습니다(회사 승인 사항, 지침 11-11).
  const PRODUCTS = [
    {k: 'kimchi', ko: '김치전믹스', en: 'Kimchi Pancake Mix', fit: '아시안·한국 식품 유통사, 리테일', spec: '226g(믹스 100g·김치 100g·건조채소 26g) · 20입/박스 · 상온 24개월', claim: '물만 넣는 Ready-to-cook · 100% plant-based · HALAL · FDA 시설 등록'},
    {k: 'tempura', ko: '튀김가루', en: 'Tempura Batter Mix', fit: '일본 식품 수입사, 외식 식자재', spec: '1kg · 10입/박스(500g·10kg·20kg 가능) · 상온 12개월', claim: '채소·해산물·육류용 바삭한 튀김옷'},
    {k: 'pancake', ko: '부침가루', en: 'Korean Pancake Mix', fit: '한국 식품 유통, 한식 외식', spec: '1kg · 10입/박스(500g·10kg·20kg 가능) · 상온 12개월', claim: '전·부침용, 김치·해물·채소전'},
    {k: 'chicken', ko: '치킨튀김가루', en: 'Chicken Batter Mix', fit: '치킨 프랜차이즈, 식자재 유통', spec: '1kg · 10입/박스(500g·10kg·20kg 가능) · 상온 12개월', claim: '프라이드치킨용 바삭한 황금색 코팅'}
  ];
  const PRODUCT_BY = Object.fromEntries(PRODUCTS.map((p) => [p.k, p]));
  // 콜드메일 템플릿 (v41). k 와 ko 는 Code.gs TPL_KIND 와 같아야 합니다
  const TPLS = [{k: 'kimchi', ko: '김치전믹스', of: '김치전믹스', n: 2, inc: '순한맛·매운맛'}, {k: 'chicken', ko: '치킨튀김가루', of: '치킨튀김가루 3종', n: 3, inc: '덴푸라·치킨·매운 치킨'},
    {k: 'batter', ko: '튀김가루', of: '튀김가루 5종', n: 5, inc: '핫도그·덴푸라·치킨·매운 치킨·부침'}];
  const TPL_BY = Object.fromEntries(TPLS.map((x) => [x.k, x]));
  // 추천 품목 → 템플릿 (v42). 김치전믹스가 튀김가루·치킨튀김가루보다 먼저 적혀 있으면 김치전믹스.
  // 그 밖에는 추천 품목을 모두 보여 줄 수 있는 쪽: 치킨튀김가루만이면 3종, 튀김가루나 부침가루가 있으면 5종. 품목이 없으면 김치전믹스
  const tplOf = (prod) => {
    const l = prod || [], k = l.find((x) => /^(kimchi|tempura|chicken)$/.test(x));
    if (k === 'kimchi') return 'kimchi';
    return l.includes('tempura') || l.includes('pancake') ? 'batter' : k ? 'chicken' : 'kimchi';
  };

  const PERSON = {
    verified: {ko: 'Verified', tone: 'ok'}, pending: {ko: 'Pending', tone: 'warn'}, pending_more: {ko: 'Pending(추가확인)', tone: 'warn'},
    mismatch: {ko: 'Mismatch', tone: 'bad'}, left: {ko: 'Left Company', tone: 'bad'}, none: {ko: '미평가', tone: ''}, other: {ko: '기타', tone: ''}
  };
  const MAIL = {
    verified: {ko: 'Verified', tone: 'ok'}, unverified: {ko: 'Unverified', tone: 'bad'}, noemail: {ko: 'No email', tone: ''},
    unopened: {ko: '미열람', tone: 'warn'}, oldco: {ko: '이전 회사 메일', tone: 'bad'}, notfound: {ko: 'Apollo 미조회·미확인', tone: ''},
    none: {ko: '미평가', tone: ''}, other: {ko: '기타', tone: ''}
  };
  const LI = {
    connected: {ko: '1촌 연결', tone: 'ok'}, pending: {ko: '신청 대기', tone: 'warn'}, declined: {ko: '신청 거절', tone: 'bad'},
    target: {ko: '신청 대상', tone: 'new'}, none: {ko: '미신청', tone: ''}, nourl: {ko: '프로필 없음', tone: ''}
  };

  // 바이어 우선순위: ① Apollo·LinkedIn 상호 검증 + 이메일 보유(유효 바이어) ② 등급 순. 추천 품목은 종류(열)로 나눕니다.
  const PRIORITY = [
    {k: 'p1', n: 1, ko: '1순위', title: '유효 바이어 · A등급', desc: '재직과 이메일을 모두 확인했고 A등급(80점 이상)'},
    {k: 'p2', n: 2, ko: '2순위', title: '유효 바이어 · B등급', desc: '재직과 이메일을 모두 확인했고 B등급(60~79점)'},
    {k: 'p3', n: 3, ko: '3순위', title: '재직 확인 · 이메일 확인 필요', desc: 'A·B등급이고 재직은 확인. 이메일 주소를 아직 안 열었거나 없으면 Apollo 열람이나 LinkedIn 1촌으로, 확인 안 된 주소는 경고를 보고 발송'},
    {k: 'p4', n: 4, ko: '4순위', title: '검증·평가 진행 중', desc: '재직을 아직 확인하지 않았거나 등급이 없음'},
    {k: 'hold', n: 5, ko: '보류', title: '보류·중단', desc: 'C등급, 담당 업무가 다름, 퇴사, 반송, 수신 거부, 거래 의사 없음, 2차 팔로우업 뒤 미회신'}
  ];
  const PRIORITY_BY = Object.fromEntries(PRIORITY.map((p) => [p.k, p]));

  // 바이어 한 명이 거치는 발굴 사이클 (지침 업무 흐름: 발굴 → Apollo → LinkedIn 교차 검증 → 적합성 평가 → 시트 → 1촌 → Gmail → 팔로우업)
  // 단계 상태: done 완료 · now 지금 할 일 · wait 상대·기간 대기 · alt 경로 전환(이메일 없음 등) · skip 해당 없음 · fail 중단 · todo 아직
  const STAGES = [
    {k: 'find', n: 1, ko: '발굴·등록', ref: '흐름 1·2·5', desc: '전시회 참가사·Apollo 탐색으로 찾아 시트에 기록'},
    {k: 'verify', n: 2, ko: '재직 확인', ref: '지침 5', desc: 'Apollo 담당자와 LinkedIn 현재 재직·직책 교차 확인'},
    {k: 'grade', n: 3, ko: '적합성 평가', ref: '지침 6', desc: '제품 30 · 수입·유통 25 · B2B 20 · 담당자 15 · 신뢰도 10 → A 80~100 · B 60~79 · C 59 이하'},
    {k: 'email', n: 4, ko: '이메일 주소 확보', ref: '시트 지침 4', desc: 'Apollo에서 이메일 주소 열기(1명당 1크레딧, 승인 후)와 받는 주소 확인'},
    {k: 'linkedin', n: 5, ko: 'LinkedIn 1촌', ref: '지침 8', desc: '쓸 이메일이 없으면 1촌 신청으로 접촉 (메시지 지침 8-2)'},
    {k: 'mail', n: 6, ko: '콜드메일', ref: '지침 9', desc: '소개 메일 초안 → 발송 전 확인 → 승인한 사람에게만 발송'},
    {k: 'followup', n: 7, ko: '팔로우업', ref: '지침 10-2', desc: '5~7영업일 미회신 1차, 그 뒤 7~10영업일 2차'},
    {k: 'reply', n: 8, ko: '회신·상담', ref: '지침 10-1', desc: '회신·관심·샘플 요청·조건 협의·거래 성사'}
  ];

  // 지침 7-1 관리 항목 ↔ 시트 열. part 는 '발송 이력' 문구 등에서 대시보드가 대신 읽는 항목입니다.
  const MANAGED = [
    ['기업명', 'company'], ['국가', 'country'], ['기업 유형', 'intro', '회사 소개 문구'], ['주요 취급 제품', 'products'],
    ['기업 공식 홈페이지', ''], ['담당자명', 'name'], ['담당자 직책', 'title'], ['업무용 이메일', 'email'],
    ['LinkedIn 프로필 URL', 'linkedin'], ['Apollo 정보 출처', '', '메모 시트에만 기록'], ['바이어 최초 발굴 출처', '', '메모 시트에만 기록'],
    ['바이어 적합성 판단 근거', 'intro', '회사 소개 문구'], ['추천 제안 제품', 'recommend'], ['바이어 평가 점수 및 등급', 'grade'],
    ['담당자 검증 상태', 'person'], ['이메일 검증 상태', 'mail'], ['최초 발굴일', '', '메모 시트 날짜로만 추정'], ['최종 검증일', '', '메모 시트 날짜로만 추정'],
    ['LinkedIn 1촌 신청 상태', 'li'], ['이메일 발송 상태', 'history', '발송 이력 문구에서 읽음'], ['최종 연락일', 'history', '발송 이력 문구에서 읽음'],
    ['회신 여부 및 상담 현황', 'history', '발송 이력 문구에서 읽음'], ['다음 팔로우업 예정일', 'history', '발송 이력 문구 또는 영업일 계산'],
    ['특이사항 및 변경 이력', '', '메모 시트에만 기록']
  ];

  /* ---------- 문자열·날짜 도우미 ---------- */

  const str = (v) => (v == null ? '' : String(v)).trim();
  const hkey = (s) => str(s).toLowerCase().replace(/\s+/g, '');
  const isEmail = (s) => /^[^\s@()<>,;]+@[^\s@()<>,;]+\.[a-z]{2,}$/i.test(str(s));
  const FREE_MAIL = /@(gmail|googlemail|yahoo|hotmail|outlook|live|msn|aol|icloud|me|naver|daum|hanmail|qq|163|126)\./i;

  function ymd(d) { return d.toISOString().slice(0, 10); }
  function parseYmd(s) { const [y, m, d] = s.split('-').map(Number); return new Date(Date.UTC(y, m - 1, d)); }
  function todayKST(now) { return ymd(new Date((now == null ? Date.now() : +now) + 9 * 3600e3)); }
  function dayDiff(a, b) { return Math.round((parseYmd(b) - parseYmd(a)) / 864e5); }
  // 주말만 제외한 영업일 계산(공휴일은 반영하지 않습니다).
  function addBiz(s, n) {
    const d = parseYmd(s);
    let k = 0;
    while (k < n) { d.setUTCDate(d.getUTCDate() + 1); const w = d.getUTCDay(); if (w !== 0 && w !== 6) k++; }
    return ymd(d);
  }
  function bizDays(a, b) { // a 다음 날부터 b까지의 영업일 수 (b가 앞이면 음수)
    if (a === b) return 0;
    const sign = a < b ? 1 : -1, d = parseYmd(sign > 0 ? a : b), end = sign > 0 ? b : a;
    let k = 0;
    while (ymd(d) < end) { d.setUTCDate(d.getUTCDate() + 1); const w = d.getUTCDay(); if (w !== 0 && w !== 6) k++; }
    return sign * k;
  }

  /* ---------- 시트 읽기 ---------- */

  const COLS = [
    ['no', ['no', '번호'], true],
    ['company', ['회사명', '기업명']],
    ['intro', ['회사소개']],
    ['name', ['바이어명', '담당자명']],
    ['title', ['바이어직책', '담당자직책', '직책']],
    ['products', ['취급품목', '주요취급제품']],
    ['email', ['이메일주소', '업무용이메일']],
    ['linkedin', ['링크드인프로필', 'linkedin프로필', 'linkedinurl', '링크드인']],
    ['country', ['국가/지역', '국가']],
    ['history', ['발송이력']],
    ['grade', ['등급']],
    ['score', ['점수']],
    ['recommend', ['추천제품', '추천제안제품']],
    ['person', ['담당자상태', '담당자검증상태']],
    ['mail', ['이메일상태', '이메일검증상태']],
    ['process', ['프로세스']],
    ['li', ['1촌']]
  ];
  const REQUIRED = ['company', 'name', 'grade', 'person', 'mail', 'history'];
  const COL_LABEL = {company: '회사명', name: '바이어 명', grade: '등급', person: '담당자 상태', mail: '이메일 상태', history: '기존 발송 이력(Gmail)'};

  function mapHeader(head) {
    const h = head.map(hkey), idx = {}, used = new Set();
    for (const [k, aliases, exactOnly] of COLS) {
      let at = -1;
      for (const a of aliases) { at = h.findIndex((x, i) => !used.has(i) && x === a); if (at >= 0) break; }
      if (at < 0 && !exactOnly) for (const a of aliases) { at = h.findIndex((x, i) => !used.has(i) && x.includes(a)); if (at >= 0) break; }
      if (at >= 0) { idx[k] = at; used.add(at); }
    }
    return idx;
  }

  function shortLabel(name) {
    return str(name).replace(/^\d{4}\s*(상|하)반기\s*/, '').replace(/\s*참가사\s*구매\s*담당$/, '').replace(/\s*바이어$/, '').trim() || str(name);
  }

  // 서버 응답(새 형식: sheets 배열, 예전 형식: {at,kfood,horeca,memo} 객체)을 같은 모양으로 맞춥니다.
  const LEGACY = {at: '2026 하반기 aT 수출상담회 참가사 구매담당', kfood: 'K-Food·Asia Food 바이어', horeca: '한식 외식(HORECA) 바이어', memo: '메모'};
  function normalizeResponse(j) {
    let sheets = j && j.sheets;
    if (sheets && !Array.isArray(sheets)) sheets = Object.keys(sheets).map((k) => ({name: LEGACY[k] || k, gid: null, values: sheets[k]}));
    return {
      fetchedAt: (j && j.fetchedAt) || '',
      spreadsheet: (j && j.spreadsheet) || {name: 'LactoKorea_Apollo-Linkedin 연계_Buyer_List', url: ''},
      sheets: (sheets || []).map((s) => ({name: str(s.name), gid: s.gid == null ? null : s.gid, values: Array.isArray(s.values) ? s.values : [], rows: s.rows == null ? null : Number(s.rows)})),
      gmail: (j && j.gmail) || null, api: (j && j.api) || null, demo: !!(j && j.demo)
    };
  }

  /* ---------- Gmail 대조 ---------- */

  // 주소 비교 열쇠: 소문자, 받는 쪽 이름의 점·+태그 무시 (j.noteboom@ = jnoteboom@). Code.gs 의 mkey_ 와 같아야 합니다.
  function addrKey(addr) {
    const a = str(addr).toLowerCase(), at = a.lastIndexOf('@');
    if (at < 1) return '';
    return a.slice(0, at).split('+')[0].replace(/\./g, '') + '@' + a.slice(at + 1);
  }

  const atMs = (at) => Date.parse(str(at).replace(' ', 'T') + ':00+09:00');
  function fuPick(sent, thread) {
    const list = (sent || []).map((x) => Object.assign({t: atMs(x.at)}, x)).filter((x) => !isNaN(x.t)).sort((a, b) => a.t - b.t);
    if (!list.length) return [];
    const t0 = list[0].t, out = [];
    let last = t0;
    for (const x of list.slice(1)) {
      if (x.thread !== thread && x.t - t0 < 72 * 3600e3) continue;
      if (x.t - last < 24 * 3600e3) continue;
      out.push(x); last = x.t;
    }
    return out;
  }

  // '발송 완료'는 Gmail 보낸편지함 기준입니다. 시트의 Email Sent 문구는 Gmail에 실제 발송이 있을 때만 씁니다.
  // Gmail 회신·반송은 시트에 아직 없으면 판정용 이력(r.hist)에 덧붙입니다. 시트 값(r.history)은 그대로 둡니다.
  function applyGmail(r, gm) {
    const sm = r.history.match(RX.sent);
    r.sheetSent = sm ? {date: sm[1], time: sm[2] || ''} : null;
    r.hist = r.history; r.sentSrc = sm ? 'sheet' : ''; r.gm = null; r.draft = null; r.sheetOnly = null; r.addrDiff = ''; r.gmFu = 0;
    if (!gm) return;
    r.sentSrc = '';
    const e = r.emailOk && gm.contacts ? gm.contacts[addrKey(r.email)] || null : null;
    r.gm = e;
    const first = e && e.sent && e.sent[0];
    let h = r.history;
    if (first) {
      const tag = 'Email Sent ' + first.at;
      h = sm ? h.replace(RX.sent, tag) : h && h !== '없음' ? tag + ' / ' + h : tag;
      r.sentSrc = 'gmail';
      if (first.to && first.to.toLowerCase() !== r.email.toLowerCase()) r.addrDiff = first.to;
      // 팔로우업 = 원래 스레드에서 내가 다시 보낸 메일, 또는 다른 스레드라도 콜드메일 72시간 뒤 같은 주소로 보낸 메일
      // (24시간 안에 여러 통이면 한 번). 시트에 아직 없으면 판정용 이력에 덧붙입니다. Code.gs fuPick_ 와 같은 기준.
      const fus = fuPick(e.sent, first.thread);
      r.gmFu = fus.length;
      [1, 2].forEach((n) => {
        const x = fus[n - 1];
        if (x && !new RegExp(n + '차\\s*팔로우업\\s*(?:발송|Sent|완료)', 'i').test(h)) h += ' / ' + n + '차 팔로우업 발송 ' + x.at.slice(0, 10) + '(Gmail)';
      });
      const answered = [RX.replied, RX.interested, RX.sample, RX.negotiating, RX.converted, RX.notInterested].some((x) => x.test(h));
      if (e.reply && !answered) h += ' / 회신 수신 ' + e.reply.at.slice(0, 10) + '(Gmail)';
      if (e.bounce && !RX.bounced.test(h)) h += ' / 반송 발생 ' + e.bounce.at.slice(0, 10) + '(Gmail)';
    } else {
      if (sm) { r.sheetOnly = r.sheetSent; h = h.replace(/Email\s*Sent/gi, '시트 발송 기록(Gmail 없음)'); }
      if (e && e.draft) r.draft = e.draft;
    }
    r.hist = h;
  }

  function sheetKind(s) {
    const idx = mapHeader((s.values[0] || []).map(str));
    // 전시회 카탈로그 탭(SIAL Paris 2026 우선순위·Top Buyer·Buyer): 파이프라인과 따로 보여 줌.
    // 'SIAL…' 이라도 바이어 탭 양식(이메일 주소·담당자 상태 열)이면 바이어 탭 (예: SIAL K-할랄 쇼케이스 바이어, v34). Code.gs sialCatalog_ 와 같음
    if (s.sial || (/^SIAL/i.test(s.name) && !(idx.email != null && idx.person != null))) return 'sial';
    if (/메모|memo/i.test(s.name)) return 'memo';
    if (idx.company != null && idx.name != null) return 'buyers';
    if (idx.company != null && /후보|HMRC/i.test(s.name)) return 'cand'; // HMRC 등으로 찾은 회사 후보 (담당자 찾기 전)
    return 'other';
  }

  function splitCountry(s) {
    const t = str(s), m = t.match(/^([^(]+?)\s*\((.+)\)\s*$/);
    return m ? {country: m[1].trim(), region: m[2].trim()} : {country: t, region: ''};
  }

  function linkedinKey(url) {
    let u = str(url);
    if (!/linkedin\.com\/in\//i.test(u)) return {key: '', id: ''};
    try { u = decodeURIComponent(u); } catch (e) { /* 깨진 인코딩은 그대로 */ }
    const slug = u.toLowerCase().split(/linkedin\.com\/in\//)[1].split(/[/?#]/)[0];
    const m = slug.match(/-([0-9a-z]{6,})$/);
    return {key: slug, id: m && /\d/.test(m[1]) ? m[1] : ''};
  }

  function productKeys(text) {
    const keys = [], t = str(text);
    for (const part of t.split(/[·,/、]+/)) {
      const p = part.trim();
      let k = '';
      if (/보류/.test(p)) k = 'hold';
      else if (/치킨/.test(p)) k = 'chicken';
      else if (/김치전/.test(p)) k = 'kimchi';
      else if (/부침/.test(p)) k = 'pancake';
      else if (/튀김/.test(p)) k = 'tempura';
      if (k && !keys.includes(k)) keys.push(k);
    }
    return keys;
  }

  function companyKey(name) {
    return str(name).toLowerCase().replace(/\(.*?\)/g, ' ')
      .replace(/\b(inc|ltd|llc|llp|co|corp|corporation|company|gmbh|bv|b\.v|sdn\s*bhd|pte|jsc|ag|sa|sas|sarl|limited|group|plc|pty)\b\.?/g, ' ')
      .replace(/[^a-z0-9가-힣]/g, '');
  }

  function personKey(v) {
    const t = str(v);
    if (!t) return 'none';
    if (/^verified$/i.test(t)) return 'verified';
    if (/left/i.test(t)) return 'left';
    if (/mismatch/i.test(t)) return 'mismatch';
    if (/추가|pending/i.test(t)) return /추가/.test(t) ? 'pending_more' : 'pending';
    return 'other';
  }
  function mailKey(v) {
    const t = str(v);
    if (!t) return 'none';
    if (/^verified$/i.test(t)) return 'verified';
    if (/unverified|catch[- ]?all/i.test(t)) return 'unverified';
    if (/이전\s*회사/.test(t)) return 'oldco';
    if (/no\s*email|이메일\s*없음/i.test(t)) return 'noemail';
    if (/미열람/.test(t)) return 'unopened';
    if (/미조회|미확인|미등록|not\s*found/i.test(t)) return 'notfound';
    return 'other';
  }

  function readBuyerSheet(s) {
    const head = (s.values[0] || []).map(str), idx = mapHeader(head);
    const get = (r, k) => (idx[k] == null ? '' : str(r[idx[k]]));
    const out = [];
    s.values.slice(1).forEach((r, i) => {
      if (!r || !r.some((c) => str(c) !== '')) return;
      const company = get(r, 'company'), name = get(r, 'name');
      if (!company && !name) return;
      const cty = splitCountry(get(r, 'country')), li = linkedinKey(get(r, 'linkedin')), email = get(r, 'email');
      const sc = get(r, 'score'), grade = get(r, 'grade').toUpperCase().replace(/등급/, '').trim();
      const no = get(r, 'no') || String(i + 1);
      out.push({
        id: s.gid != null ? s.gid + ':' + (i + 2) : shortLabel(s.name) + ':' + (i + 2),
        sheet: s.name, label: shortLabel(s.name), gid: s.gid, row: i + 2, no,
        company, ckey: companyKey(company) || hkey(company), intro: get(r, 'intro'),
        name, masked: /비공개|열람\s*시\s*확인/.test(name), first: name.replace(/\(.*?\)/g, '').trim().split(/\s+/)[0] || '',
        title: get(r, 'title'), handles: get(r, 'products'),
        email, emailOk: isEmail(email), freeMail: isEmail(email) && FREE_MAIL.test(email),
        apolloId: (/apollo:([A-Za-z0-9_-]{8,40})/.exec(email) || [])[1] || '',
        linkedin: get(r, 'linkedin'), liKey: li.key, liId: li.id,
        countryRaw: get(r, 'country'), country: cty.country || '미기재', region: cty.region,
        history: get(r, 'history'), grade: /^[ABC]$/.test(grade) ? grade : '', gradeRaw: get(r, 'grade'),
        score: sc === '' || isNaN(Number(sc)) ? null : Number(sc), scoreRaw: sc,
        recommend: get(r, 'recommend'), prod: productKeys(get(r, 'recommend')),
        person: get(r, 'person'), mail: get(r, 'mail'), process: get(r, 'process'), liCell: get(r, 'li'),
        raw: head.map((h, j) => [h, str(r[j])]).filter(([h, v]) => h && v)
      });
    });
    return {rows: out, idx, head, missing: REQUIRED.filter((k) => idx[k] == null).map((k) => COL_LABEL[k] || k)};
  }

  // 회사 후보 탭 (예: 'UK 수입사 후보(HMRC)'): 회사 단위, 담당자 없음
  function readCandSheet(s) {
    const head = (s.values[0] || []).map(str), h = head.map(hkey);
    const at = (...names) => { for (const n of names) { const i = h.indexOf(hkey(n)); if (i >= 0) return i; } return -1; };
    const c = {no: at('No', '번호'), name: at('회사명'), country: at('국가/지역', '국가'), address: at('주소'), postcode: at('우편번호'), codes: at('HS 품목', '품목'),
      months: at('수입한 달 수'), period: at('조회 기간'), source: at('출처'), dup: at('바이어 시트 중복'), status: at('진행 상태'), added: at('추가일')};
    const g = (r, k) => (c[k] < 0 ? '' : str(r[c[k]]));
    return s.values.slice(1).map((r, i) => ({
      sheet: s.name, gid: s.gid, row: i + 2, no: g(r, 'no'), name: g(r, 'name'), country: g(r, 'country'), address: g(r, 'address'), postcode: g(r, 'postcode'),
      codes: g(r, 'codes'), months: Number(g(r, 'months')) || 0, period: g(r, 'period'), source: g(r, 'source'), dup: g(r, 'dup'), status: g(r, 'status'), added: g(r, 'added')
    })).filter((x) => x.name);
  }

  /* ---------- 메모 시트 ---------- */

  function readMemo(values) {
    const rows = (values || []).slice(1).map((r) => [str(r && r[0]), str(r && r[1])]).filter(([a, b]) => a || b);
    let lastDate = '';
    const entries = rows.map(([a, b], i) => {
      const title = b ? a : '', body = b || a, text = a + ' ' + b;
      let date = (text.match(/(\d{4})-(\d{2})-(\d{2})/) || [])[0] || '';
      if (!date) {
        const md = a.match(/(\d{1,2})\/(\d{1,2})/);
        if (md && lastDate) date = lastDate.slice(0, 4) + '-' + md[1].padStart(2, '0') + '-' + md[2].padStart(2, '0');
      }
      if (date) lastDate = date;
      const time = (text.match(/(\d{1,2}:\d{2})\s*KST/) || [])[1] || '';
      return {i, title: title || (date ? '' : ''), body, date, time, text};
    });
    // Apollo 크레딧: 가장 마지막 '잔여 N' 기록과 그 뒤에 '열람' 기록이 더 있는지
    let credit = null;
    entries.forEach((e) => {
      const m = e.text.match(/잔여\s*(?:약\s*)?(\d+)/g);
      if (m) {
        const left = Number(m[m.length - 1].match(/(\d+)/)[1]);
        const used = (e.text.match(/크레딧\s*(\d+)\s*사용|크레딧\s*사용\s*(\d+)/) || []).slice(1).find(Boolean);
        credit = {left, used: used ? Number(used) : null, date: e.date, entry: e.i};
      }
    });
    if (credit) credit.staleAfter = entries.filter((e) => e.i > credit.entry && /열람/.test(e.text)).length;
    return {entries, credit};
  }

  /* ---------- 들어온 때와 이메일을 확보한 때 ---------- */
  // 메모 로그: '2026-12-20 23:40 KST <탭> 탭 담당자 회사 줄에 채움 (Apollo)' | '22명: No.234, 246~249' 또는 '1명: 회사 · 이름'
  const RX_LOG = /^(?:\d{4}-\d{2}-\d{2}\s+\d{1,2}:\d{2}(?::\d{2})?\s*KST\s+)?(.+?) 탭(?:에)? (.+)$/;
  function logNos(body) {
    const m = /^No\.?\s*((?:\d+(?:\s*[~\-–]\s*\d+)?(?:\s*,\s*(?:No\.?\s*)?)?)+)/i.exec(str(body).replace(/\([^)]*\)/g, ' ').replace(/^\s*\d+\s*(?:명|곳|건)\s*:\s*/, ''));
    return m && m[1].split(',').map((x) => x.replace(/No\.?/i, '').split(/[~\-–]/).map((n) => Number(n.trim()))).filter((x) => x[0]).map((x) => [x[0], x[1] || x[0]]);
  }
  // 목록 글에 그 말이 한 항목으로 들어 있는지 ('ABC' 가 'ABC Foods' 에 걸리지 않게)
  function logHas(body, what) {
    for (let i = body.indexOf(what); i >= 0; i = body.indexOf(what, i + 1)) if (/^$|[\s:,]$/.test(body.slice(0, i)) && /^\s*($|[,(]| · )/.test(body.slice(i + what.length))) return true;
    return false;
  }
  // r.addAt 시트에 넣은 날 · r.gotAt 담당자(이메일)를 확보한 날 · r.gotBy 'Apollo' 또는 ''
  function applyOrigin(rows, entries) {
    const by = {};
    rows.forEach((r) => {
      (by[r.sheet] = by[r.sheet] || []).push(r);
      const d = (/\[출처:[^\]]*?(\d{4}-\d{2}-\d{2})/.exec(r.intro) || [])[1] || '', ap = /\[출처: Apollo [^\]]*담당자 확보/.test(r.intro);
      r.addAt = d; r.gotAt = ap ? d : ''; r.gotBy = ap ? 'Apollo' : '';
    });
    entries.forEach((e) => {
      const m = e.date && RX_LOG.exec(e.title), list = m && by[m[1]];
      if (!list) return;
      const who = /담당자 (?:회사 줄에 채움|추가|정보 열기로 채움)/.test(m[2]), add = /회사 추가/.test(m[2]);
      if (!who && !add) return;
      const nos = logNos(e.body);
      list.forEach((r) => {
        if (nos ? !nos.some(([a, b]) => Number(r.no) >= a && Number(r.no) <= b) : !r.company || !logHas(e.body, r.company + (who ? ' · ' + r.name : ''))) return;
        if (!r.addAt && (add || /담당자 추가/.test(m[2]))) r.addAt = e.date;
        if (who ? r.name : r.name && e.body.includes(r.name)) { r.gotAt = e.date; r.gotBy = /\(Apollo\)/.test(m[2]) ? 'Apollo' : ''; }
      });
    });
  }

  /* ---------- 바이어 검색 ---------- */
  // '234' · 'No.234' · '234~260' · '234, 240'  번호   |  '캐나다 김치전'  모두 들어맞는 것   |  쉼표  이 중 하나   |  "…"  그대로
  const fold = (v) => str(v).normalize('NFD').replace(/[̀-ͯ]/g, '').normalize('NFC').toLowerCase().replace(/['’`´]/g, '');
  const tight = (v) => fold(v).replace(/[^\p{L}\p{N}]+/gu, '');
  const CO_TAIL = /^(?:inc|ltd|llc|llp|co|corp|gmbh|bv|b\.v|s\.?a|s\.?r\.?l|limited|plc|pty|pte|jsc|(?:co|pty|pte)\.?\s*ltd)\.?$/i;
  let koRegion = null;
  function countryWords(r) {
    const c = ktCountry(r.country), out = [r.country, r.countryRaw];
    if (!/^[A-Z]{2}$/.test(c)) return out;
    try { koRegion = koRegion || new Intl.DisplayNames(['ko'], {type: 'region'}); out.push(koRegion.of(c)); } catch (e) { /* 한글 이름 없이 */ }
    return out.concat({AE: ['UAE', '두바이'], HK: ['홍콩'], MO: ['마카오'], GB: ['UK', '잉글랜드'], US: ['USA', 'America']}[c] || [], c);
  }
  // [항목, 무게, 글…]
  function searchIndex(r) {
    if (r._ix) return r._ix;
    const f = [['company', 10, r.company], ['name', 9, r.name], ['email', 8, r.emailOk ? r.email : ''], ['linkedin', 7, r.liKey], ['site', 6, (/\[출처:[^\]]*?\b((?:[a-z0-9-]+\.)+[a-z]{2,})\b/i.exec(r.intro) || [])[1]], ['title', 4, r.title],
      ['tag', 4, r.label], ['tag', 4, r.grade ? r.grade + '등급' : ''], ['recommend', 3, r.recommend], ['handles', 2, r.handles], ['intro', 2, r.intro], ['history', 1, r.history]]
      .concat(countryWords(r).map((c) => ['country', 6, c])).concat(r.prio && PRIORITY_BY[r.prio] ? [['tag', 4, PRIORITY_BY[r.prio].ko]] : []);
    return (r._ix = f.filter((x) => str(x[2])).map(([k, w, v]) => ({k, w, v: fold(v), t: tight(v)})));
  }
  function parseQuery(q) {
    let s = str(q).replace(/[“”]/g, '"').replace(/(?:\bno\.?|번호|#)\s*(?=\d)/gi, '#').replace(/(^|[\s,~\-–#])(\d{1,5})\s*번(?=$|[\s,~\-–])/g, (m, a, n) => (a === '#' ? '#' : a + '#') + n)
      .replace(/(\d)\s*[~〜～]\s*#?(?=\d)/g, '$1~').replace(/(^|[\s,])(#?\d{1,5})\s*[-–]\s*#?(\d{1,5})(?=$|[\s,])/g, '$1$2~$3');
    const parts = [];
    (s.match(/"[^"]*"|[^,，;；\n"]+|[,，;；\n]/g) || []).reduce((open, x) => { if (/^[,，;；\n]$/.test(x)) return false; if (open) parts[parts.length - 1] += x; else parts.push(x); return true; }, false);
    const alts = [];
    parts.forEach((raw) => {
      const part = raw.trim();
      if (!part) return;
      if (alts.length && CO_TAIL.test(part)) return; // 'ABC Foods, Inc.' 의 뒤쪽
      const toks = (part.match(/"[^"]+"|\S+/g) || []).map((x) => {
        let m = /^#?(\d{1,5})~(\d{1,5})$/.exec(x);
        if (m) { const a = Number(m[1]), b = Number(m[2]); return {no: [Math.min(a, b), Math.max(a, b)], only: true}; }
        if ((m = /^(#?)(\d{1,5})$/.exec(x))) return {no: [Number(m[2]), Number(m[2])], only: !!m[1], raw: m[2], v: m[2], t: m[2]};
        let v = x.replace(/^"|"$/g, '');
        const li = linkedinKey(v).key;
        if (li) return {li, raw: v};
        if (/^(https?:\/\/|www\.)/i.test(v)) v = v.replace(/^https?:\/\//i, '').replace(/^www\./i, '').replace(/[\/?#].*$/, '');
        return {raw: v, v: fold(v), t: tight(v)};
      }).filter((k) => k.no || k.li || k.v);
      if (!toks.length) return;
      if (toks.every((k) => k.no)) toks.forEach((k) => alts.push([k])); else alts.push(toks); // 번호만 여럿이면 각각
    });
    return alts;
  }
  const isWordCh = (c) => /[\p{L}\p{N}]/u.test(c || '');
  function fieldHit(k, f) {
    if (f.v === k.v) return 4;
    let best = 0;
    for (let i = f.v.indexOf(k.v); i >= 0; i = f.v.indexOf(k.v, i + 1)) {
      best = Math.max(best, i === 0 ? 3 : !isWordCh(f.v[i - 1]) ? 2.5 : k.v.length >= 3 || /[가-힣]/.test(k.v) ? 1.2 : 0);
      if (best >= 2.5) break;
    }
    if (!best && k.t.length >= 3 && f.t.includes(k.t)) best = f.t.startsWith(k.t) ? 2 : 1;
    return best;
  }
  // 글자 하나 빠짐·더함·바뀜·자리바꿈 수
  function typoDist(a, b) {
    const d = Array.from({length: a.length + 1}, (_, i) => [i]);
    for (let j = 1; j <= b.length; j++) d[0][j] = j;
    for (let i = 1; i <= a.length; i++) for (let j = 1; j <= b.length; j++) {
      d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) d[i][j] = Math.min(d[i][j], d[i - 2][j - 2] + 1);
    }
    return d[a.length][b.length];
  }
  const near = (k, r) => k.t && k.t.length >= 4 && searchIndex(r).some((f) => (f.k === 'company' || f.k === 'name') && f.v.split(/[^\p{L}\p{N}]+/u).concat(f.t).some((w) => w.length >= 4 && Math.abs(w.length - k.t.length) <= 2 && typoDist(w, k.t) <= (k.t.length >= 8 ? 2 : 1)));
  function altScore(r, toks, loose, why) {
    const ix = searchIndex(r), no = Number(r.no);
    let sum = 0;
    for (const k of toks) {
      let best = 0, at = '';
      if (k.no && no >= k.no[0] && no <= k.no[1]) { best = 100; at = 'no'; }
      else if (k.li) { if (r.liKey === k.li) { best = 100; at = 'linkedin'; } }
      // 번호처럼 쓴 숫자는 번호가 아니면 이름 속 단어로만 봅니다
      else if (k.v && !k.only) ix.forEach((f) => { const h = !k.no ? fieldHit(k, f) : (f.k === 'company' || f.k === 'name') && f.v.split(/[^\p{L}\p{N}]+/u).includes(k.v) ? 2.5 : 0; if (h * f.w > best) { best = h * f.w; at = f.k; } });
      if (!best && loose && near(k, r)) { best = 1; at = 'near'; }
      if (!best) return 0;
      sum += best; why.push(at);
    }
    const whole = toks.length > 1 && toks.every((k) => k.v) ? toks.map((k) => k.t).join('') : '';
    const nm = whole ? ix.filter((f) => f.k === 'company' || f.k === 'name').map((f) => f.t) : [];
    return sum + (nm.includes(whole) ? 60 : nm.some((t) => t.startsWith(whole)) ? 30 : 0);
  }
  // 돌려줌: list [{r, s 점수, why 맞은 항목}] 점수순(번호만 물으면 번호순) · near 똑같은 것이 없어 비슷한 이름을 찾았는지 · words 강조할 말
  function search(rows, q) {
    const alts = parseQuery(q), numeric = alts.length > 0 && alts.every((a) => a.every((k) => k.no));
    const run = (loose) => rows.map((r) => alts.reduce((b, a) => { const why = [], s = altScore(r, a, loose, why); return s > b.s ? {r, s, why} : b; }, {r, s: 0, why: []})).filter((x) => x.s > 0);
    let list = alts.length ? run(false) : rows.map((r) => ({r, s: 1, why: []})), loose = false;
    if (alts.length && !list.length) { list = run(true); loose = list.length > 0; }
    list.sort((a, b) => b.s - a.s || (numeric ? Number(a.r.no) - Number(b.r.no) : 0));
    return {list, near: loose, numeric, words: [...new Set(alts.flat().filter((k) => k.v && !k.li).map((k) => k.raw))]};
  }

  /* ---------- 판정 ---------- */

  const RX = {
    dnc: /Do Not Contact|수신\s*거부|unsubscribe/i,
    bounced: /반송\s*(발생|확인됨|됨|처리)|\bBounced\b/i,
    converted: /\bConverted\b|거래\s*성사|오더\s*(확정|수주)|첫\s*발주/i,
    negotiating: /Negotiat|조건\s*협의|가격\s*협의|협상\s*중/i,
    sample: /Sample\s*Request|샘플\s*(요청|발송)/i,
    notInterested: /Not\s*Interested|거래\s*의사\s*없|관심\s*없/i,
    interested: /\bInterested\b|관심\s*(표명|있음|확인)/i,
    replied: /\bReplied\b|회신\s*(수신|받음|옴|있음|도착)/i,
    sent: /Email\s*Sent\s+(\d{4}-\d{2}-\d{2})(?:\s+(\d{1,2}:\d{2}))?/i,
    liPending: /1촌\s*신청\s*(대기|완료|함|보냄)/,
    liConnected: /1촌\s*(연결|수락)/
  };

  function followup(hist, sentDate, today) {
    const y0 = Number(sentDate.slice(0, 4)), m0 = Number(sentDate.slice(5, 7));
    const md = (m, d) => (Number(m) < m0 ? y0 + 1 : y0) + '-' + String(m).padStart(2, '0') + '-' + String(d).padStart(2, '0');
    const w = hist.match(/1차\s*팔로우업\s*(\d{1,2})\/(\d{1,2})\s*[~\-–]\s*(\d{1,2})\/(\d{1,2})/);
    const first = w ? {from: md(w[1], w[2]), to: md(w[3], w[4]), src: 'sheet'} : {from: addBiz(sentDate, 5), to: addBiz(sentDate, 7), src: 'calc'};
    const f1 = (hist.match(/1차\s*팔로우업\s*(?:발송|Sent|완료)\s*(\d{4}-\d{2}-\d{2})/i) || [])[1] || '';
    const f2 = (hist.match(/2차\s*팔로우업\s*(?:발송|Sent|완료)\s*(\d{4}-\d{2}-\d{2})/i) || [])[1] || '';
    let step = 1, win = first;
    if (f2) { step = 3; win = null; } else if (f1) { step = 2; win = {from: addBiz(f1, 7), to: addBiz(f1, 10), src: 'calc'}; }
    const state = !win ? 'done' : today < win.from ? 'upcoming' : today <= win.to ? 'open' : 'overdue';
    return {step, win, state, first, f1, f2, dleft: win ? dayDiff(today, win.from) : null, bizSince: bizDays(sentDate, today)};
  }

  function classify(r, ctx) {
    const today = ctx.today, hist = r.hist != null ? r.hist : r.history, g = r.grade;
    const pk = personKey(r.person), mk = mailKey(r.mail);
    const sm = hist.match(RX.sent);
    const sent = sm ? {date: sm[1], time: sm[2] || '', src: r.sentSrc || 'sheet', to: r.addrDiff || ''} : null;
    // 재직이 확인됐으면(담당자 상태 Verified) Unverified 주소로도 보냅니다. 화면은 경고를 붙입니다 (사용자 결정 2026-12-21)
    const usable = r.emailOk && (mk === 'verified' || mk === 'unverified');
    const c = {pk, mk, sent, fu: null, li: 'none', sales: '', action: '', note: '', priorNote: ''};

    if (/연결|수락|connected|accepted/i.test(r.liCell) || RX.liConnected.test(hist)) c.li = 'connected';
    else if (/대기|신청|pending|sent/i.test(r.liCell) || RX.liPending.test(hist)) c.li = 'pending';
    else if (/거절|declined|ignored/i.test(r.liCell)) c.li = 'declined';
    else if (!r.liKey) c.li = 'nourl';
    else if (pk === 'verified' && (g === 'A' || g === 'B') && !sent) c.li = 'target';

    // 이 담당자에게 보낸 기록은 아니지만 계열사·회사 단위로 남은 메모 (예: "Makro 스페인에 기발송")
    // "없음(LinkedIn 1촌 신청 대기)"처럼 '없음'으로 시작하고 발송 언급이 없으면 이력으로 보지 않습니다.
    if (!sent && !r.sheetOnly && hist && !(/^없음/.test(hist) && !/발송|contact|sent/i.test(hist.slice(2)))) c.priorNote = hist;

    let s;
    if (RX.dnc.test(hist)) s = 'dnc';
    else if (RX.bounced.test(hist)) s = 'bounced';
    else if (RX.converted.test(hist)) s = 'converted';
    else if (RX.negotiating.test(hist)) s = 'negotiating';
    else if (RX.sample.test(hist)) s = 'sample';
    else if (RX.notInterested.test(hist)) s = 'not_interested';
    else if (RX.interested.test(hist)) s = 'interested';
    else if (RX.replied.test(hist)) s = 'replied';
    else if (sent) {
      c.fu = followup(hist, sent.date, today);
      s = c.fu.state === 'done' ? 'hold' : c.fu.state === 'open' || c.fu.state === 'overdue' ? 'followup' : 'sent';
    }
    else if (g === 'C' || pk === 'mismatch' || pk === 'left') s = 'hold';
    else if (!g) s = 'new';
    else if (pk !== 'verified') s = 'researching';
    else if (usable) s = 'drafted';
    else if (c.li === 'connected') s = 'li_connected';
    else if (c.li === 'pending') s = 'li_pending';
    else s = 'verified';
    c.sales = s;

    let a = 'hold', note = '';
    switch (s) {
      case 'replied': case 'interested': case 'sample': case 'negotiating': a = 'reply'; note = SALES_BY[s].ko + ' — 답변 초안 작성'; break;
      case 'converted': a = 'reply'; note = '거래 성사 — 주문·출고 조건은 회사 승인'; break;
      case 'followup': a = 'followup'; note = '회신 없음 — ' + c.fu.step + '차 팔로우업 가능'; break;
      case 'sent': a = 'wait'; note = '회신 대기'; break;
      case 'bounced': a = 'bounce'; note = '반송 — 추가 발송 중단, 재검증'; break;
      case 'dnc': a = 'hold'; note = '수신 거부 — 즉시 영업 중단'; break;
      case 'not_interested': a = 'hold'; note = '거래 의사 없음'; break;
      case 'hold':
        if (sent) note = '2차 팔로우업 뒤 미회신 — 추후 재검토';
        else if (g !== 'C' && (pk === 'mismatch' || pk === 'left')) { a = 'replace'; note = pk === 'left' ? '퇴사·이직 확인 — 후임 구매 담당자 탐색' : '현재 업무 불일치 — 대체 담당자 탐색'; }
        else note = g === 'C' ? '적합성 낮음(C등급)' : '보류';
        break;
      case 'new': a = 'evaluate'; note = '적합성 평가 + LinkedIn 재직 확인'; break;
      case 'researching': a = 'verify'; note = pk === 'pending_more' ? '정보 상충 — 추가 확인' : 'LinkedIn에서 재직 확인'; break;
      case 'drafted':
        if (r.sheetOnly) { a = 'record'; note = '시트엔 발송 기록, Gmail 보낸편지함엔 없음 — 확인'; }
        else { a = 'send'; note = (mk === 'unverified' ? 'Unverified 주소 — 반송 위험 확인 · ' : '') + (r.draft ? '임시보관함 초안 있음(안 보냄) → 발송' : '콜드메일 발송 승인'); }
        break;
      case 'li_pending': a = 'wait'; note = '1촌 수락 대기'; break;
      case 'li_connected': a = 'linkedin'; note = '1촌 연결됨 — LinkedIn 메시지로 제품 소개'; break;
      case 'verified':
        if (mk === 'unopened' || mk === 'none') { a = 'reveal'; note = 'Apollo 이메일 열람 (1크레딧)'; }
        else if (mk === 'unverified') { a = 'recheck'; note = 'Unverified — 발송 보류, 추가 검증'; }
        else if (mk === 'verified' && !r.emailOk) { a = 'recheck'; note = '이메일 상태는 Verified인데 주소 칸이 비어 있음'; }
        else { a = 'linkedin'; note = mk === 'oldco' ? '이전 회사 메일 사용 금지 — LinkedIn 접촉' : mk === 'notfound' ? 'Apollo 매칭 실패 — LinkedIn 접촉 또는 재검색' : '이메일 없음 — LinkedIn 접촉'; }
        if (c.li === 'nourl' && a === 'linkedin') note += ' (프로필 URL 없음)';
        break;
      default: break;
    }
    c.action = a; c.note = note;
    return c;
  }
  function md2(s) { return s ? Number(s.slice(5, 7)) + '/' + Number(s.slice(8, 10)) : ''; }

  /* ---------- 우선순위 · 바이어별 단계 ---------- */

  // 유효 바이어: LinkedIn 재직 Verified + 이메일 Verified + 주소 있음.
  // 개인 메일(Gmail 등)도 업무용 주소와 똑같이 봅니다. 화면은 '개인 메일' 표시만 붙입니다 (사용자 결정 2026-12-24, 지침 11-6 변경)
  function isValid(r, c) { return c.pk === 'verified' && c.mk === 'verified' && r.emailOk; }
  // 재직 확인 + Unverified 주소: 유효 바이어는 아니지만 경고를 보고 보낼 수 있음
  function isUnv(r, c) { return c.pk === 'verified' && c.mk === 'unverified' && r.emailOk; }

  function priorityOf(r, c) {
    if (['bounced', 'dnc', 'not_interested', 'hold'].includes(c.sales) || r.grade === 'C' || c.pk === 'mismatch' || c.pk === 'left') return 'hold';
    const ab = r.grade === 'A' || r.grade === 'B';
    if (isValid(r, c) && ab) return r.grade === 'A' ? 'p1' : 'p2';
    if (c.pk === 'verified' && ab) return 'p3';
    return 'p4';
  }

  function stagesOf(r, c) {
    const g = r.grade, ab = g === 'A' || g === 'B', valid = isValid(r, c), st = (state, text) => ({state, text: text || ''});
    const scoreTxt = r.score != null ? ' · ' + r.score + '점' : '';
    const o = {find: st('done', r.label + ' · No.' + r.no)};
    o.verify = c.pk === 'verified' ? st('done', 'Verified — Apollo·LinkedIn 일치')
      : c.pk === 'mismatch' ? st('fail', 'Mismatch — 현재 업무 불일치')
      : c.pk === 'left' ? st('fail', 'Left Company — 퇴사·이직')
      : c.pk === 'pending_more' ? st('now', 'Pending(추가 확인) — 정보 상충')
      : !String(r.name || '').trim() ? st('now', '담당자 찾기 전 — 회사만 등록')
      : st('now', (c.pk === 'none' ? '확인 전' : r.person) + (r.liKey ? '' : ' · LinkedIn URL 없음'));
    o.grade = ab ? st('done', g + '등급' + scoreTxt) : g === 'C' ? st('fail', 'C등급' + scoreTxt + ' — 적합성 낮음') : st('now', '미평가');

    if (valid) o.email = st('done', 'Verified · ' + r.email + (r.freeMail ? ' (개인 메일)' : ''));
    else if (c.mk === 'verified' && r.emailOk) o.email = st('todo', 'Verified 주소 있음 — 재직 확인 뒤 발송 가능');
    else if (c.mk === 'verified') o.email = st('now', '상태는 Verified인데 주소 칸이 비어 있음');
    else if (isUnv(r, c)) o.email = st('done', 'Unverified · ' + r.email + (r.freeMail ? ' (개인 메일)' : '') + ' — 반송 위험, 경고 보고 발송');
    else if (c.mk === 'unverified' && r.emailOk) o.email = st('todo', 'Unverified 주소 — 재직 확인 뒤 발송 가능');
    else if (c.mk === 'unverified') o.email = st('alt', 'Unverified — 발송 보류, 추가 검증');
    else if (c.mk === 'noemail') o.email = st('alt', 'No email — LinkedIn으로 접촉');
    else if (c.mk === 'oldco') o.email = st('alt', '이전 회사 메일만 있음 — 사용 금지');
    else if (c.mk === 'notfound') o.email = st('alt', (r.mail || 'Apollo 미조회') + ' — LinkedIn으로 접촉');
    else if (c.pk === 'verified') o.email = st('now', 'Apollo 열람 승인 대기 (1크레딧)');
    else o.email = st('todo', '재직 확인 뒤 열람');
    const mailRoute = o.email.state === 'done', noEmail = o.email.state === 'alt';

    o.linkedin = c.li === 'connected' ? (noEmail && !c.sent ? st('now', '1촌 연결 — LinkedIn 메시지로 제품 소개') : st('done', '1촌 연결'))
      // 이메일로 갈 수 있으면 1촌 수락을 기다리지 않습니다. 재직 확인이 핵심이고 1촌은 이메일이 없을 때의 경로입니다 (2026-12-21)
      : c.li === 'pending' ? (mailRoute || c.sent ? st('skip', '1촌 신청 대기 — 수락 없이 이메일로 진행') : st('wait', '1촌 신청 — 수락 대기'))
      : c.li === 'declined' ? (mailRoute || c.sent ? st('skip', '1촌 신청 거절 — 이메일로 접촉') : st('fail', '1촌 신청 거절'))
      : noEmail && c.pk === 'verified' ? st('now', r.liKey ? '1촌 신청 (메시지 지침 8-2)' : 'LinkedIn 프로필 URL부터 찾기')
      : mailRoute || c.sent ? st('skip', '선택 — 이메일로 접촉')
      : st('todo', '');

    const sentTxt = c.sent ? '발송 ' + md2(c.sent.date) + (c.sent.time ? ' ' + c.sent.time : '') + (c.sent.src === 'gmail' ? ' · Gmail 보낸편지함' : ' · 시트 기록(Gmail 미확인)') : '';
    o.mail = c.sales === 'bounced' ? st('fail', '반송' + (c.sent ? ' — ' + md2(c.sent.date) + ' 발송분' : ''))
      : c.sent ? st('done', sentTxt)
      : r.sheetOnly ? st('now', '시트엔 발송 기록(' + md2(r.sheetOnly.date) + '), Gmail 보낸편지함엔 없음 — 확인 필요')
      : mailRoute ? st('now', (isUnv(r, c) ? 'Unverified 주소 — ' : '') + (r.draft ? '임시보관함 초안 있음(아직 안 보냄) → 발송' : r.draftNoted ? '메모에 C/L 초안 기록 → 발송 승인' : '템플릿 확인 → 발송 승인'))
      : noEmail ? st('skip', '쓸 수 있는 이메일 없음') : st('todo', '');

    const fu = c.fu;
    const answered = REPLY_SALES.includes(c.sales) || c.sales === 'not_interested' || c.sales === 'dnc';
    const f1 = /1차\s*팔로우업\s*(?:발송|Sent|완료)/i.test(r.hist != null ? r.hist : r.history);
    o.followup = !c.sent ? st(noEmail ? 'skip' : 'todo', '')
      : c.sales === 'bounced' ? st('skip', '반송으로 중단')
      : answered ? st(f1 ? 'done' : 'skip', f1 ? '팔로우업 뒤 회신' : '팔로우업 전에 회신')
      : !fu ? st('todo', '')
      : fu.state === 'done' ? st('done', '2차까지 발송')
      // 회신이 없을 때는 날짜 기간을 보이지 않습니다(사용자 요청 2026-12-09). 기간 계산은 팔로우업 탭·발송 가능 여부에만 씁니다
      : fu.state === 'overdue' || fu.state === 'open' ? st('now', '회신 없음 — ' + fu.step + '차 팔로우업 가능')
      : st('wait', '회신 대기');

    o.reply = c.sales === 'converted' ? st('done', '거래 성사')
      : REPLY_SALES.includes(c.sales) ? st('now', SALES_BY[c.sales].ko + ' — 답변 초안 작성')
      : c.sales === 'not_interested' ? st('fail', '거래 의사 없음')
      : c.sales === 'dnc' ? st('fail', '수신 거부 — Do Not Contact')
      : c.sent && fu && fu.state === 'done' ? st('fail', '2차 팔로우업 뒤 미회신 — 영업 보류')
      : c.sent && c.sales !== 'bounced' ? st('wait', '회신 대기') : st(noEmail ? 'skip' : 'todo', '');

    const list = STAGES.map((s) => Object.assign({k: s.k}, o[s.k]));
    let cur = list.findIndex((s) => s.state === 'fail');
    if (cur < 0) cur = list.findIndex((s) => s.state === 'now' || s.state === 'wait' || s.state === 'todo');
    if (cur < 0) cur = list.length - 1;
    return {list, cur};
  }
  const SALES_BY = Object.fromEntries(SALES.map((s) => [s.k, s]));
  const ACTION_BY = Object.fromEntries(ACTIONS.map((a) => [a.k, a]));

  /* ---------- 방금 보낸 메일을 화면 자료에 먼저 반영 ---------- */

  // 발송에 성공했는데 새로고침이 실패해도 보낸 사람이 할 일과 명단에서 빠지게, 서버가 시트와 Gmail에 남긴 것과 같은 기록을 받은 자료의 사본에 적습니다.
  // step: 0 콜드메일, 1·2 팔로우업. items: 발송 결과(sheet, row, email, at, thread). 원래 자료는 바꾸지 않습니다
  function markSent(raw, step, items) {
    const sheets = (raw.sheets || []).map((s) => Object.assign({}, s)), gm = raw.gmail ? Object.assign({}, raw.gmail, {contacts: Object.assign({}, raw.gmail.contacts)}) : raw.gmail;
    items.forEach((x) => {
      const s = sheets.find((y) => y.name === x.sheet), at = str(x.at).slice(0, 16), day = at.slice(0, 10), i = Number(x.row) - 1;
      const col = s ? mapHeader((s.values[0] || []).map(str)).history : null;
      if (col == null || !s.values[i] || !/^\d{4}-\d{2}-\d{2}$/.test(day)) return;
      const was = str(s.values[i][col]), win = (a, b) => [a, b].map((n) => addBiz(day, n).slice(5).replace('-', '/')).join('~');
      const note = step ? `${step}차 팔로우업 발송 ${at} KST(대시보드 발송)` + (step === 1 ? ' / 2차 팔로우업 ' + win(7, 10) : '') : `Email Sent ${at} KST(대시보드 발송${TPL_BY[x.tpl] ? `, ${TPL_BY[x.tpl].ko} 템플릿` : ''}) / 1차 팔로우업 ${win(5, 7)}`;
      s.values = s.values.slice(); s.values[i] = s.values[i].slice(); s.values[i][col] = was && was !== '없음' ? note + ' / ' + was : note;
      if (!gm) return;
      const k = addrKey(x.email), c = gm.contacts[k] || {}, first = (c.sent || [])[0];
      const mail = {at, subject: step && first ? 'Re: ' + str(first.subject) : str(x.subject), thread: x.thread || (first && first.thread) || '', to: step && first ? first.to : x.email};
      gm.contacts[k] = Object.assign({}, c, {sent: (step ? c.sent || [] : []).concat([mail]), draft: null});
    });
    return Object.assign({}, raw, {sheets, gmail: gm});
  }
  // 서버가 '이미 보낸 사람'이라 막은 것인지(Code.gs sendOne_·followOne_ 의 문구). 보내지 못한 것과 달리 다시 보낼 필요가 없습니다
  // 보낸 메일의 날짜들: 콜드메일과 1·2차 팔로우업. 발송 추이가 한도에서 줄어든 메일과 맞게 셉니다
  function sentDates(r) {
    const out = r.c && r.c.sent && r.c.sent.date ? [{date: r.c.sent.date, step: 0}] : [], h = str(r.hist != null ? r.hist : r.history);
    if (out.length) [1, 2].forEach((n) => { const m = h.match(new RegExp(n + '차\\s*팔로우업\\s*(?:발송|Sent|완료)\\s*(\\d{4}-\\d{2}-\\d{2})', 'i')); if (m) out.push({date: m[1], step: n}); });
    return out;
  }
  const alreadySent = (message) => /이미 발송 기록이 있습니다|보낸 메일이 이미 있습니다|이미 \d차 팔로우업을 보냈습니다|팔로우업까지 보냈습니다/.test(str(message));

  /* ---------- 전체 묶음 ---------- */

  function build(response, opts) {
    const o = opts || {};
    const today = o.today || todayKST(o.now);
    const norm = normalizeResponse(response);
    const buyerSheets = [], otherSheets = [], candSheets = [], sialSheets = [];
    let candidates = [];
    let memo = {entries: [], credit: null}, memoName = '';
    const missing = [];
    let rows = [];
    for (const s of norm.sheets) {
      const kind = sheetKind(s);
      if (kind === 'memo') { memo = readMemo(s.values); memoName = s.name; continue; }
      if (kind === 'sial') { sialSheets.push({name: s.name, gid: s.gid, rows: s.rows != null ? s.rows : Math.max(0, s.values.length - 1), head: (s.values[0] || []).map(str)}); continue; }
      if (kind === 'cand') { candidates = candidates.concat(readCandSheet(s)); candSheets.push(s.name); continue; }
      if (kind !== 'buyers') { otherSheets.push(s.name); continue; }
      const res = readBuyerSheet(s);
      buyerSheets.push({name: s.name, label: shortLabel(s.name), gid: s.gid, head: res.head, idx: res.idx, count: res.rows.length});
      if (res.missing.length) missing.push({sheet: s.name, cols: res.missing});
      rows = rows.concat(res.rows);
    }
    applyOrigin(rows, memo.entries); applyFitLog(rows, memo.entries);
    const draftText = memo.entries.filter((e) => /초안/.test(e.text)).map((e) => e.text).join('\n');
    const gm = norm.gmail && norm.gmail.ok ? norm.gmail : null;
    const ctx = {today};
    const apiFree = !!(norm.api && norm.api.freeMail); // 개인 메일을 막던 예전 Apps Script(v37 이하)면 개인 메일은 보낼 사람에서 뺌
    const apiFu = !!(norm.api && norm.api.followup); // 예전 Apps Script(팔로우업 발송 없음)면 팔로우업 버튼을 켜지 않음
    for (const r of rows) {
      applyGmail(r, gm);
      r.c = classify(r, ctx);
      const nm = r.name.replace(/\(.*?\)/g, '').trim();
      r.draftNoted = r.c.sales === 'drafted' && nm.length >= 4 && draftText.includes(nm);
      r.prio = priorityOf(r, r.c);
      r.valid = isValid(r, r.c);
      r.unv = isUnv(r, r.c);
      const sg = stagesOf(r, r.c);
      r.stages = sg.list; r.cur = sg.cur;
      // 대시보드에서 바로 보낼 수 있는 사람: Gmail 연동 + (유효 바이어 A·B 또는 재직 확인된 Unverified A·B) + Gmail 발송 없음 + 시트 발송 기록 없음
      r.canSend = !!gm && (r.valid ? r.prio === 'p1' || r.prio === 'p2' : r.unv && r.prio === 'p3') && r.c.sales === 'drafted' && !r.sheetOnly && (!r.freeMail || apiFree);
      // 대시보드에서 바로 팔로우업할 수 있는 사람: Gmail 보낸편지함에 원래 메일 있음 + 팔로우업 기간 시작(지남 포함) + 회신·반송 없음
      r.fuStep = r.c.fu && r.c.fu.win ? r.c.fu.step : 0;
      r.canFollow = !!gm && apiFu && r.sentSrc === 'gmail' && r.c.sales === 'followup' && r.fuStep > 0 && r.fuStep <= 2 && !r.addrDiff;
    }
    // 같은 회사 묶음
    const byCo = new Map();
    for (const r of rows) { if (!byCo.has(r.ckey)) byCo.set(r.ckey, []); byCo.get(r.ckey).push(r); }
    for (const r of rows) {
      const mates = byCo.get(r.ckey).filter((x) => x !== r);
      r.mates = mates.map((x) => x.id);
      r.coSent = mates.filter((x) => x.c.sent).length;
      // 시트에 튀김가루와 치킨튀김가루가 함께 적힌 사람은 한쪽으로 (v42). 시트 값(r.recommend)은 그대로 둡니다
      if (r.prod.includes('tempura') && r.prod.includes('chicken')) { r.fry = fryLine(r, mates); r.prod = r.prod.filter((p) => p !== (r.fry.k === 'chicken' ? 'tempura' : 'chicken')); }
    }
    const data = {
      today, fetchedAt: norm.fetchedAt, spreadsheet: norm.spreadsheet, sheets: buyerSheets, otherSheets, candidates, candSheets, sialSheets, memoName,
      gmail: norm.gmail, gmailOk: !!gm, api: norm.api, demo: norm.demo,
      rows, byId: Object.fromEntries(rows.map((r) => [r.id, r])), memo, missing
    };
    data.companies = companies(rows);
    data.dupes = duplicates(rows);
    data.summary = summarize(data);
    data.audit = audit(data);
    return data;
  }

  const GRADE_ORDER = {A: 0, B: 1, C: 2, '': 3};
  function companies(rows) {
    const m = new Map();
    for (const r of rows) {
      let co = m.get(r.ckey);
      if (!co) { co = {key: r.ckey, name: r.company, intro: r.intro, handles: r.handles, rows: [], countries: new Set(), sheets: new Set(), prod: new Set()}; m.set(r.ckey, co); }
      co.rows.push(r); co.countries.add(r.country); co.sheets.add(r.label); r.prod.forEach((p) => p !== 'hold' && co.prod.add(p));
      if (!co.intro && r.intro) co.intro = r.intro;
    }
    return [...m.values()].map((co) => {
      const graded = co.rows.filter((r) => r.grade);
      const best = graded.sort((a, b) => GRADE_ORDER[a.grade] - GRADE_ORDER[b.grade] || (b.score || 0) - (a.score || 0))[0];
      return Object.assign(co, {
        grade: best ? best.grade : '', score: best ? best.score : null,
        sent: co.rows.filter((r) => r.c.sent).length, drafted: co.rows.filter((r) => r.c.sales === 'drafted').length,
        verified: co.rows.filter((r) => r.c.pk === 'verified').length,
        replied: co.rows.filter((r) => REPLY_SALES.includes(r.c.sales)).length,
        countries: [...co.countries], sheets: [...co.sheets], prod: [...co.prod]
      });
    });
  }

  // 지침 7-2: LinkedIn URL · 이메일 · 담당자명+회사 기준 중복. LinkedIn 끝의 고유 번호가 같으면 동일 인물로 의심합니다.
  function duplicates(rows) {
    const groups = [], seen = new Set();
    const add = (type, label, list) => {
      const ids = list.map((r) => r.id).sort(), sig = type + ids.join('|');
      if (list.length > 1 && !seen.has(sig)) { seen.add(sig); groups.push({type, label, ids}); }
    };
    const by = (f) => { const m = new Map(); for (const r of rows) { const k = f(r); if (!k) continue; if (!m.has(k)) m.set(k, []); m.get(k).push(r); } return m; };
    for (const [k, list] of by((r) => r.liKey)) add('linkedin', 'LinkedIn URL 같음 (' + k + ')', list);
    for (const [k, list] of by((r) => r.liId)) if (new Set(list.map((r) => r.liKey)).size > 1) add('linkedin-id', 'LinkedIn 고유 번호 같음 (…' + k + ') — 동일 인물 의심', list);
    for (const [k, list] of by((r) => (r.emailOk ? r.email.toLowerCase() : ''))) add('email', '이메일 같음 (' + k + ')', list);
    for (const [, list] of by((r) => (r.masked ? '' : r.ckey + '|' + hkey(r.name)))) add('name', '회사·담당자명 같음 (' + list[0].name + ' · ' + list[0].company + ')', list);
    return groups;
  }

  function summarize(data) {
    const rows = data.rows, n = rows.length;
    const cnt = (f, list) => (list || rows).reduce((a, r) => a + (f(r) ? 1 : 0), 0);
    const ab = (r) => r.grade === 'A' || r.grade === 'B';
    const kpi = {
      people: n, companies: data.companies.length, countries: new Set(rows.map((r) => r.country)).size,
      A: cnt((r) => r.grade === 'A'), B: cnt((r) => r.grade === 'B'), C: cnt((r) => r.grade === 'C'), ungraded: cnt((r) => !r.grade),
      personVerified: cnt((r) => r.c.pk === 'verified'), mailOpened: cnt((r) => !['none', 'unopened'].includes(r.c.mk)),
      mailVerified: cnt((r) => r.c.mk === 'verified' && r.emailOk), drafted: cnt((r) => r.c.sales === 'drafted'),
      draftNoted: cnt((r) => r.draftNoted), sent: cnt((r) => r.c.sent), replied: cnt((r) => REPLY_SALES.includes(r.c.sales)),
      bounced: cnt((r) => r.c.sales === 'bounced'), dnc: cnt((r) => r.c.sales === 'dnc'),
      fuDue: cnt((r) => r.c.sales === 'followup'), fuWait: cnt((r) => r.c.sales === 'sent'),
      liTarget: cnt((r) => r.c.li === 'target'), liPending: cnt((r) => r.c.li === 'pending'), liConnected: cnt((r) => r.c.li === 'connected'),
      processDone: cnt((r) => /^완료$/.test(r.process)),
      gmailDrafts: cnt((r) => r.draft && !r.c.sent), sheetOnly: cnt((r) => r.sheetOnly), canSend: cnt((r) => r.canSend), canFollow: cnt((r) => r.canFollow),
      addrDiff: cnt((r) => r.addrDiff), sentGmail: cnt((r) => r.c.sent && r.c.sent.src === 'gmail')
    };
    kpi.graded = n - kpi.ungraded;
    kpi.ab = kpi.A + kpi.B;

    // 발굴 → 회신 전환 (앞 단계의 부분집합으로 계산해 단조 감소)
    const s3 = rows.filter(ab), s4 = s3.filter((r) => r.c.pk === 'verified'), s5 = s4.filter((r) => !['none', 'unopened'].includes(r.c.mk));
    const s6 = s5.filter((r) => r.c.mk === 'verified' && r.emailOk);
    const funnel = [
      ['발굴·시트 등록', n, '세 시트 전체 담당자'], ['적합성 평가', kpi.graded, '등급이 매겨진 담당자'], ['A·B 등급', s3.length, '80점 이상 A, 60~79점 B'],
      ['LinkedIn 재직 Verified', s4.length, 'A·B 중 Apollo·LinkedIn 일치'], ['Apollo 이메일 열람', s5.length, '열람 결과가 기록된 담당자'],
      ['유효 이메일', s6.length, 'Apollo 상태 Verified'], ['콜드메일 발송', kpi.sent, data.gmailOk ? 'Gmail 보낸편지함에서 확인' : '시트 Email Sent 기록(Gmail 미연동)'], ['회신', kpi.replied, '회신·관심·샘플·협의·성사']
    ].map(([label, value, desc], i) => ({step: i + 1, label, value, desc}));

    const actions = ACTIONS.map((a) => Object.assign({}, a, {n: cnt((r) => r.c.action === a.k)}));
    const sales = SALES.map((s) => Object.assign({}, s, {n: cnt((r) => r.c.sales === s.k)}));
    const phaseOf = (list) => PHASES.map((p) => ({k: p.k, ko: p.ko, n: cnt((r) => SALES_BY[r.c.sales].phase === p.k, list)}));
    const sheets = data.sheets.map((s) => {
      const list = rows.filter((r) => r.sheet === s.name);
      return {name: s.name, label: s.label, gid: s.gid, n: list.length, done: cnt((r) => /^완료$/.test(r.process), list),
        A: cnt((r) => r.grade === 'A', list), B: cnt((r) => r.grade === 'B', list), C: cnt((r) => r.grade === 'C', list), ungraded: cnt((r) => !r.grade, list),
        sent: cnt((r) => r.c.sent, list), phases: phaseOf(list)};
    });

    // 점수 분포 (5점 간격). 막대 색은 그 칸의 등급 구간을 따릅니다.
    const bins = [];
    for (let lo = 45; lo <= 95; lo += 5) bins.push({lo, hi: lo === 95 ? 100 : lo + 4, A: 0, B: 0, C: 0, n: 0});
    for (const r of rows) {
      if (r.score == null) continue;
      const b = bins.find((x) => r.score >= x.lo && r.score <= x.hi) || (r.score < 45 ? bins[0] : bins[bins.length - 1]);
      b.n++; if (r.grade) b[r.grade]++;
    }

    const products = PRODUCTS.map((p) => Object.assign({}, p, {
      n: cnt((r) => r.prod.includes(p.k)), ab: cnt((r) => ab(r) && r.prod.includes(p.k)),
      sent: cnt((r) => r.c.sent && r.prod.includes(p.k))
    }));
    const cm = new Map();
    for (const r of rows) { const e = cm.get(r.country) || {country: r.country, n: 0, ab: 0, sent: 0}; e.n++; if (ab(r)) e.ab++; if (r.c.sent) e.sent++; cm.set(r.country, e); }
    const countries = [...cm.values()].sort((a, b) => b.n - a.n || a.country.localeCompare(b.country));

    const fus = rows.filter((r) => r.c.fu && r.c.fu.win).sort((a, b) => (a.c.fu.win.from < b.c.fu.win.from ? -1 : a.c.fu.win.from > b.c.fu.win.from ? 1 : 0));
    const nextFu = fus.find((r) => r.c.fu.state === 'upcoming') || null; // 아직 시작 전인 가장 가까운 기간

    // 발굴 사이클 단계별: 지금 이 단계에 머무는 바이어(at, 보류 제외), 완료(done), 이 단계에서 멈춘 보류(stop)
    const stages = STAGES.map((s, i) => {
      const live = rows.filter((r) => r.prio !== 'hold' && r.cur === i);
      return Object.assign({}, s, {
        at: live.length, now: live.filter((r) => r.stages[i].state === 'now').length, wait: live.filter((r) => r.stages[i].state === 'wait').length,
        done: cnt((r) => r.stages[i].state === 'done'), stop: cnt((r) => r.prio === 'hold' && r.cur === i)
      });
    });
    // 우선순위 × 추천 품목 (한 바이어가 품목 여러 개면 각 열에 셉니다)
    const PCOLS = PRODUCTS.map((p) => p.k).concat(['none']);
    const prodOf = (r) => (r.prod.some((p) => p !== 'hold') ? r.prod.filter((p) => p !== 'hold') : ['none']);
    const matrix = PRIORITY.map((p) => {
      const list = rows.filter((r) => r.prio === p.k);
      return Object.assign({}, p, {n: list.length, cells: Object.fromEntries(PCOLS.map((k) => [k, list.filter((r) => prodOf(r).includes(k)).length]))});
    });
    kpi.valid = cnt((r) => r.valid);
    kpi.hold = cnt((r) => r.prio === 'hold');
    return {kpi, funnel, actions, sales, phases: phaseOf(rows), sheets, bins, products, countries, followups: fus, nextFu, report: report(data, kpi), stages, matrix, pcols: PCOLS};
  }

  // 지침 12장 작업 사이클 보고 항목 중 시트로 셀 수 있는 값
  function report(data, k) {
    const rows = data.rows, cnt = (f) => rows.filter(f).length;
    const dupeIds = new Set(data.dupes.flatMap((g) => g.ids.slice(1)));
    return [
      ['등록 기업 수', k.companies, '회사명 기준 묶음(법인 형태 표기 무시)'],
      ['등록 담당자 수', k.people, '바이어 시트 ' + data.sheets.length + '개 전체 행'],
      ['Apollo·LinkedIn 교차 검증 완료', k.personVerified, '담당자 상태 Verified'],
      ['A등급 바이어', k.A, '80~100점'], ['B등급 바이어', k.B, '60~79점'], ['C등급 바이어', k.C, '59점 이하'], ['미평가', k.ungraded, '등급 빈 칸'],
      ['유효 이메일 확보', k.mailVerified, 'Apollo 이메일 Verified + 주소 있음'],
      ['중복 의심', dupeIds.size, '데이터 점검 탭의 중복 묶음(첫 행 제외)'],
      ['부적합·보류', cnt((r) => r.c.sales === 'hold'), 'C등급, Mismatch, Left Company 등'],
      ['LinkedIn 1촌 신청 준비', cnt((r) => r.c.action === 'linkedin'), '재직 확인 + 쓸 이메일 없음'],
      ['LinkedIn 1촌 실제 신청', k.liPending + k.liConnected, '1촌 열 또는 발송 이력의 신청 기록'],
      ['발송 대기(유효·미발송)', k.drafted, 'Verified 이메일, Gmail 발송 없음' + (data.gmailOk ? ' · 임시보관함 초안 ' + k.gmailDrafts + '명(초안은 발송 아님)' : ' · 메모에 초안 기록 ' + k.draftNoted + '명')],
      ['Gmail 실제 발송', k.sent, data.gmailOk ? 'Gmail 보낸편지함에서 확인' : '시트 Email Sent 기록 (Gmail 미연동 — 확인 전)'],
      ['회신', k.replied, '회신·관심·샘플·협의·성사'], ['반송', k.bounced, '발송 이력의 반송 기록'], ['수신 거부', k.dnc, 'Do Not Contact'],
      ['팔로우업 진행 필요', k.fuDue, '팔로우업 기간이 시작된 담당자'], ['팔로우업 예정', k.fuWait, '발송 후 회신 대기'],
      ['이메일 열람 승인 대기', cnt((r) => r.c.action === 'reveal'), '열람 시 1명당 1크레딧'],
      ['추가 확인 필요', cnt((r) => r.c.pk === 'pending_more'), '담당자 상태 Pending(추가확인)'],
      ['이메일 발송 보류', cnt((r) => r.c.action === 'recheck' || r.c.action === 'record'), '보낼 주소 없음, 발송 기록 확인 전']
    ].map(([item, value, basis]) => ({item, value, basis}));
  }

  // 데이터 점검: 지침 7-2 중복, 6-2 등급 구간, 개인 메일, 필수 열, 7-1 관리 항목
  function audit(data) {
    const rows = data.rows, out = [];
    const push = (k, title, tone, desc, items) => { if (items.length) out.push({k, title, tone, desc, items}); };
    push('missing-cols', '필수 열을 찾지 못한 시트', 'bad', '열 이름이 바뀌면 판정이 틀어집니다. 시트 열 이름을 되돌리거나 pipeline.js 의 COLS 별칭을 고쳐 주세요.',
      data.missing.map((m) => ({text: m.sheet + ': ' + m.cols.join(', ')})));
    push('gmail-sheet-only', '시트엔 발송 기록, Gmail 보낸편지함엔 없음', 'bad', '발송 완료는 Gmail 보낸편지함 기준입니다. 실제로 보냈는지 확인하고 시트를 고쳐 주세요. 확인 전까지 대시보드 발송 대상에서 뺍니다.',
      rows.filter((r) => r.sheetOnly).map((r) => ({id: r.id, text: r.name + ' · ' + r.company + ' — 시트 ' + r.sheetOnly.date + ' / ' + r.email})));
    push('gmail-addr', '시트 주소와 실제 보낸 주소가 다름', 'warn', '받는 쪽 이름의 점(.)만 다른 주소로 보낸 기록입니다. 어느 주소가 맞는지 확인하고 시트를 맞춰 주세요.',
      rows.filter((r) => r.addrDiff).map((r) => ({id: r.id, text: r.name + ' · 시트 ' + r.email + ' / 보낸 주소 ' + r.addrDiff})));
    push('gmail-unrecorded', 'Gmail로 보냈는데 시트에 발송 기록 없음', 'warn', '발송 이력 칸에 Email Sent 날짜를 적어 두면 시트만 보는 사람도 알 수 있습니다.',
      rows.filter((r) => r.sentSrc === 'gmail' && !r.sheetSent).map((r) => ({id: r.id, text: r.name + ' · ' + r.company + ' — Gmail ' + r.gm.sent[0].at})));
    push('gmail-events', 'Gmail 회신·반송이 시트에 없음', 'warn', '대시보드는 Gmail 기준으로 판정했습니다. 시트 발송 이력 칸에도 적어 주세요.',
      rows.filter((r) => /\(Gmail\)/.test(r.hist || '')).map((r) => ({id: r.id, text: r.name + ' · ' + r.company + ' — ' + r.hist.split(' / ').filter((x) => /\(Gmail\)/.test(x)).join(', ')})));
    push('dupes', '중복 의심 (지침 7-2)', 'bad', '같은 담당자를 두 번 등록하지 않습니다. 하나만 남기고 나머지 행에 이력을 합쳐 주세요.',
      data.dupes.map((g) => ({text: g.label, ids: g.ids})));
    push('grade-band', '등급과 점수 구간이 다름 (지침 6-2)', 'warn', 'A 80~100, B 60~79, C 59 이하.',
      rows.filter((r) => r.grade && r.score != null && fitBand(r.score) !== r.grade).map((r) => ({id: r.id, text: r.name + ' · ' + r.company + ' — ' + r.grade + '등급, ' + r.score + '점'})));
    push('mail-mismatch', '이메일 상태와 주소 칸이 맞지 않음', 'warn', '상태는 Verified인데 주소가 없거나, 주소는 있는데 상태가 비어 있습니다.',
      rows.filter((r) => (r.c.mk === 'verified' && !r.emailOk) || (r.emailOk && r.c.mk === 'none')).map((r) => ({id: r.id, text: r.name + ' · ' + r.company + ' — ' + (r.mail || '상태 빈 칸') + ' / ' + (r.emailOk ? r.email : '주소 없음')})));
    push('free-mail', '개인 메일 주소', '', '보낼 수 있습니다(2026-12-24 지침 변경). 업무용 주소를 알게 되면 바꿔 주세요.',
      rows.filter((r) => r.freeMail).map((r) => ({id: r.id, text: r.name + ' · ' + r.email})));
    push('domain', '이메일 도메인과 회사명 확인 (지침 5-4)', '', '회사명 단어가 도메인에 없습니다. 계열사·브랜드 도메인일 수 있으니 홈페이지로 확인해 주세요.',
      rows.filter((r) => r.emailOk && !r.freeMail && !domainMatches(r)).map((r) => ({id: r.id, text: r.company + ' — ' + r.email.split('@')[1]})));
    push('no-linkedin', 'LinkedIn 프로필 URL 없음 (지침 5)', '', 'LinkedIn 재직 확인을 못 하면 검증 완료로 처리하지 않습니다.',
      rows.filter((r) => !r.liKey).map((r) => ({id: r.id, text: r.name + ' · ' + r.company + (r.c.pk === 'verified' ? ' — 담당자 상태는 Verified' : '')})));
    push('masked', '이름 일부 비공개', '', 'Apollo 열람 때 전체 이름을 확인해 고쳐 주세요.',
      rows.filter((r) => r.masked).map((r) => ({id: r.id, text: r.name + ' · ' + r.company})));
    push('prior', '회사 단위 발송·언급 이력', '', '이 담당자에게 보낸 기록은 아니지만 같은 회사·계열사에 대한 기록이 있습니다. 신규 콜드메일 전에 이전 이력을 확인합니다. (시트 지침 5)',
      rows.filter((r) => r.c.priorNote).map((r) => ({id: r.id, text: r.name + ' · ' + r.company + ' — ' + r.c.priorNote})));
    if (data.otherSheets.length) push('other-sheets', '읽지 않은 시트', '', '회사명·바이어 명 열이 없어 바이어 시트로 보지 않았습니다.', data.otherSheets.map((n) => ({text: n})));
    return out;
  }

  function domainMatches(r) {
    const dom = r.email.split('@')[1].toLowerCase().replace(/[^a-z0-9.]/g, '');
    const words = r.company.toLowerCase().replace(/\(.*?\)/g, ' ').split(/[^a-z0-9]+/)
      .filter((w) => w.length >= 3 && !/^(inc|ltd|llc|llp|corp|gmbh|pte|jsc|the|and|group|limited|company|foods?|trading|international)$/.test(w));
    if (!words.length) return true;
    const compact = dom.replace(/\./g, '');
    return words.some((w) => compact.includes(w)) || compact.includes(words.map((w) => w[0]).join(''));
  }

  /* ---------- 적합성 평가 (지침 6-1 배점 + 항목별 기준, v38) ----------
     배점 30·25·20·15·10 과 등급 구간(6-2)은 지침 그대로 두고, 항목마다 '무엇이 있으면 몇 점'을 정했습니다.
     시트에 적힌 말(회사 소개·취급 품목·직책·상담일지)로만 계산한 제안이고, 기록은 사람이 확인한 뒤에 합니다.
     2026-12-24 사람이 매긴 214명과 견주면 등급 일치 약 80%, 점수 차이 평균 4점. 규칙을 고치면 다시 견줘 볼 것.
     lv: 화면에서 고를 수 있는 단계 [점수, 설명] */
  const FIT = [
    {k: 'prod', ko: '제품 적합성', s: '제품', max: 30, ask: '우리 4개 품목을 팔거나 쓸 곳인가', lv: [[28, '한국 식품 + 부침·튀김 믹스 취급'], [26, '한국 식품 취급·관심, 한국식 치킨'], [21, '아시아 식품 취급'], [18, '월드푸드·외식 식자재·할랄'], [15, '일반 식료품'], [8, '신선식품 등 다른 품목 중심'], [0, '식품 회사가 아님']]},
    {k: 'chan', ko: '수입·유통 역량', s: '수입·유통', max: 25, ask: '직접 수입해 넓게 팔 수 있나', lv: [[24, '대형 수입·도매사'], [22, '수입·도매사'], [20, '리테일 체인'], [18, '수입 무역·유통사'], [16, '온라인·소매점'], [10, '단독 식당'], [5, '수입 경험 확인 안 됨']]},
    {k: 'b2b', ko: 'B2B 구매 가능성', s: 'B2B', max: 20, ask: '박스 단위로 되풀이해 살 곳인가', lv: [[19, '대형 도매·외식 도매'], [18, '도매·외식 도매'], [16, '리테일 체인·수입 유통'], [15, '외식 체인·무역사'], [12, '온라인·소매점·중개'], [9, '단독 식당'], [4, '확인 안 됨']]},
    {k: 'who', ko: '담당자 적합성', s: '담당자', max: 15, ask: '이 품목의 구매를 정하는 사람인가', lv: [[15, '아시아·월드푸드 구매 담당'], [14, '구매 책임자'], [13, '구매 담당'], [12, '대표·소유주'], [10, '구매 보조'], [8, '운영·물류'], [6, '영업·마케팅'], [4, '다른 품목 담당']]},
    {k: 'src', ko: '정보 신뢰도', s: '신뢰도', max: 10, ask: '회사·담당자 정보를 믿을 수 있나', lv: [[10, 'LinkedIn·재직·공공자료·업무 메일 모두'], [8, '재직 확인 + 근거 한 가지 더'], [5, 'LinkedIn 프로필만 있음'], [3, '확인된 근거 없음']]}
  ];
  const FIT_EDGE = 2; // 80점·60점에서 이만큼 안쪽이면 '경계'
  const fitBand = (s) => (s >= 80 ? 'A' : s >= 60 ? 'B' : 'C');
  const FR = {
    non: /도자기|섬유|비식품|의류|가구/, fresh: /신선\s*농산물|수경재배|채소|과일|청과|농산물\s*생산/,
    mix: /부침|튀김|김치전|프리믹스|덴푸라|tempura|batter|pancake|frying\s*mix|1901|제과용\s*믹스|곡물\s*가루|\bflours?\b/i,
    kr: /한국|한식|한인|korea|k-?food|k-?푸드|농심|오뚜기|비비고|종가|삼양|팔도|\bcj\b|떡볶이|라볶이|김치|고추장/i,
    south: /남아시아|인도(?!네시아)/, asia: /아시아|아시안|동양|일본|중국|태국|베트남|oriental|asian|스시/i,
    world: /월드푸드|세계\s*식품|할랄|비건|유기농|외식|푸드서비스|food\s*service|horeca|catering|식자재|간편식|밀키트|딤섬|다른\s*국가\s*제품|여러\s*(?:나라|국가)\s*제품/i,
    food: /식료품|식품|그로서리|grocery|food|fmcg|식음료/i,
    buy: /buy(?:er|ing)|purchas|procure|sourc|import|categor|merchandis|einkauf|einkäuf|achat|acheteur|catman|product|produit|kategori|구매|소싱/i
  };
  // 회사 설명에서 판단에 쓸 말만 남깁니다: 출처·검증 꼬리표, 우리가 적은 제안 문구, '… 확인 필요' 는 근거가 아님
  function fitText(r) {
    return [r.intro, r.handles].map(str).join(' · ').replace(/\[SIAL Paris 2026[^\]]*상담\]/g, ' ').replace(/제안:.*?(?=·\s*근거:|$)/g, ' ')
      .replace(/\[(?:검증|출처):[^\]]*\]/g, ' ').replace(/\[[^\]]*한국관\]/g, ' ').replace(/[^·\[\]]*확인\s*필요/g, ' ');
  }
  const rawCell = (r, re) => { const x = (r.raw || []).find(([h]) => re.test(h.replace(/\s/g, ''))); return x ? x[1] : ''; };

  /* ---------- 튀김가루와 치킨튀김가루 나누기 (v42) ----------
     치킨튀김가루 군: 덴푸라·치킨·매운 치킨(배너 3종). 튀기는 메뉴가 정해진 곳.
     튀김가루 군: 거기에 핫도그·부침까지(배너 5종). 여러 품목을 되파는 곳, 핫도그·부침 메뉴도 있는 곳.
     보는 순서: ① 담당 품목 ② 취급 품목·메뉴 ③ 업태(회사명·소개 → SIAL 에 스스로 고른 업종) ④ 근거가 없으면 3종을 다 담은 5종.
     같은 회사는 결과가 같도록 그 회사 줄들의 소개를 모아서 봅니다. 우리가 적은 제안·제품 이름은 근거로 세지 않습니다 */
  const FRY = {
    chick: /치킨|닭|너겟|가라아게|chicken|poultry|nugget|karaage|\bwings?\b/i,
    main: /치킨\s*(?:전문|프랜차이즈|체인|레스토랑|매장|조리|외식|제조|운영|브랜드)|(?:한국식|프라이드|코팅|냉동)\s*치킨|치킨\s*\S{0,6}\s*(?:제조|가공)/,
    wide: /핫\s*도그|콘\s*도그|분식|길거리\s*음식|부침|파전|해물전|pancake|corn\s*-?dogs?|hot\s*-?dogs?|street\s*food/i,
    fixed: /가맹점\s*공동구매|(?:정해진|고정)\s*메뉴/,
    sell: /도매|유통|수입|무역|공급|납품|조달|공동구매|캐시앤캐리|슈퍼마켓(?!\s*안)|하이퍼마켓|마트|리테일러|리테일\s*체인|대형\s*(?:소매|리테일)|온라인|cash\s*(?:&|and)?\s*(?:and\s*)?carry|wholesal|distribut|import|export|supermarket|hypermarket/i,
    cook: /레스토랑|식당|외식\s*(?:그룹|브랜드|프랜차이즈|체인|기업|법인)|프랜차이즈|패스트\s*(?:캐주얼|푸드)|피자|버거|스테이크|바비큐|이자카야|야키토리|스시|호텔|리조트|크루즈|기내식|케이터링|급식|restaurant|caf[eé]|catering|hotel|cruise|\bbbq\b|\bqsr\b/i,
    nameSell: /cash\s*(?:&|and)?\s*(?:and\s*)?carry|wholesal|distribut|food\s*service|\bimports?\b|trading/i, nameCook: /restaurant|burger|pizza|steak|\bbbq\b|hotel|cruise/i
  };
  const fryRole = (t) => (FRY.fixed.test(t) ? 'cook' : FRY.sell.test(t) ? 'sell' : FRY.cook.test(t) ? 'cook' : '');
  function fryLine(r, mates) {
    if (r.prod.includes('pancake')) return {k: 'tempura', why: '부침가루도 함께 추천'};
    if (/poultry|chicken|가금|닭/i.test(r.title)) return {k: 'chicken', why: '닭고기 담당'};
    const own = [r].concat(mates || []), name = own.map((x) => x.company).join(' · ');
    // 소개: SIAL 표시 앞은 사람이 확인해 적은 글, 뒤는 바이어가 등록할 때 고른 업종. 통관 기록(HMRC … 수입)과 관심 분야는 업태가 아니라 뺌
    const cut = own.map((x) => fitText({intro: x.intro}).replace(/테마 관심사:[^·/]*(?:\/\s*Foodservice[^·/]*)?/g, ' ').replace(/HMRC\s*[\d.·\s]+(?:\d+개월)?\s*수입/g, ' ').replace(/(?:치킨\s*)?(?:튀김|부침)\s*가루|김치전\s*믹스/g, ' ').split(/SIAL\s*Paris\s*2026/));
    const head = cut.map((c) => c[0]).join(' · '), tail = cut.map((c) => c.slice(1).join(' ')).join(' · ');
    const goods = own.map((x) => str(x.handles).replace(/상담 품목:.*/, '')).filter(Boolean), said = [name, head].concat(goods).join(' · ');
    const role = (FRY.nameSell.test(name) ? 'sell' : '') || fryRole(head + ' · ' + goods.join(' · ')) || (FRY.nameCook.test(name) ? 'cook' : '') || fryRole(tail);
    if (FRY.wide.test(said)) return {k: 'tempura', why: '핫도그·부침 메뉴도 취급'};
    if (FRY.chick.test(said) && (role !== 'sell' || FRY.chick.test(name) || FRY.main.test(head) || goods.some((g) => FRY.chick.test(g) && g.split(/[·,/、]/).length <= 2))) return {k: 'chicken', why: '치킨 메뉴가 중심'};
    if (role === 'sell') return {k: 'tempura', why: '여러 품목을 되파는 곳'};
    if (role === 'cook') return {k: 'chicken', why: '정해진 메뉴를 직접 조리하는 곳'};
    return {k: 'tempura', why: '업태를 알 수 없어 품목이 더 많은 쪽', guess: true};
  }

  // 한 사람 평가 제안. peers: 같은 회사 다른 줄(소개가 비었을 때 근거로, 추천 제품·기존 등급 비교에)
  // → {parts:{prod,chan,b2b,who,src} (근거가 없으면 null), why:{…}, gate:탈락 사유, ready, score, grade, edge, rec}
  function fitEval(r, peers) {
    const mates = peers || [], met = rawCell(r, /관심도/), rel = rawCell(r, /관련성$/), relWhy = rawCell(r, /관련성판단근거/).replace(/[^.·]*확인\s*필요/g, ' ');
    let own = fitText(r);
    if (!FR.food.test(own) && !FR.kr.test(own)) { const m = mates.find((x) => FR.food.test(fitText(x))); if (m) own += ' · ' + fitText(m); }
    const t = own + ' · ' + relWhy, all = r.company + ' · ' + t, notSeen = t.replace(/상담 품목:[^·]*/g, ' '); // 상담 품목은 우리 쪽 부스 품목이라 '취급'으로 세지 않음
    const n = Number(((/약\s*([\d,]+)\s*명/.exec(t) || [])[1] || '').replace(/,/g, '')) || 0, big = n >= 100 || /최대|대형/.test(t), small = /소규모/.test(t) || (n > 0 && n < 20);
    const customs = /HMRC|통관|수입사 DB|FDA 등록|수입업자|수입검사/.test(r.intro);
    const parts = {prod: null, chan: null, b2b: null, who: 5, src: 3}, why = {};
    let gate = r.prod.includes('hold') ? '추천 제품 칸에 ' + r.recommend : '';

    // ① 제품 적합성
    const mix = FR.mix.test(notSeen) || /김치전/.test(t), chicken = /치킨/.test(notSeen);
    const P1 = FR.non.test(t) ? [0, '식품 회사가 아님'] : FR.fresh.test(t) && !FR.kr.test(t) && !FR.asia.test(t) ? [8, '신선 농산물 중심']
      : chicken ? [25, '치킨 튀김옷 수요'] : FR.kr.test(all) ? [FR.asia.test(t) && !/한국\s*(?:식품|가공)|한식|한인/.test(t) ? 24 : 26, '한국 식품 취급·관심']
      : FR.south.test(t) ? [14, '남아시아 식품 중심'] : FR.asia.test(all) ? [21, '아시아 식품 취급'] : FR.world.test(all) ? [18, '외식 식자재·월드푸드·할랄'] : FR.food.test(t) ? [15, '일반 식료품'] : null;
    if (P1) {
      [parts.prod, why.prod] = P1;
      if (P1[0] <= 8) gate = gate || P1[1];
      else {
        if (mix) { parts.prod += 2; why.prod += ' + 믹스·가루'; }
        if (/높음/.test(rel)) { parts.prod += 1; why.prod += ' + 상담 관련성 높음'; }
      }
    }

    // ②③ 수입·유통 역량, B2B 구매 가능성
    const imp = /수입/.test(t) || /\bimport/i.test(r.company), whole = /도매|cash\s*&?\s*(?:and\s*)?carry|wholesal|식자재 마트/i.test(all);
    const fs = /푸드서비스|food\s*service|외식 유통|외식 식자재 (?:유통|공급)|외식 도매/i.test(all), dist = /유통|공급|distribut/i.test(t);
    const eat = /레스토랑|외식 (?:브랜드|프랜차이즈|그룹)|치킨|BBQ|패스트캐주얼|호텔|스테이크하우스|무한리필/i.test(notSeen) && !/공급|납품|유통사/.test(t);
    const C1 = eat ? (/체인|프랜차이즈|그룹|법인|다수 매장/.test(t) ? [17, 15, '외식 체인'] : [10, 9, '단독 식당'])
      : /슈퍼마켓|하이퍼마켓|마트 체인|리테일 체인|대형 소매|대형 리테일|리테일러/.test(t) && !whole ? [20, 16, '리테일 체인']
      : /온라인|배달/.test(t) && !whole && !imp ? [16, 12, '온라인 판매'] : /브로커|벤더|대행/.test(t) ? [15, 12, '중개']
      : imp && whole ? [22, 18, '수입·도매'] : whole || fs ? [21, 18, fs ? '외식 도매' : '도매'] : imp && dist ? [21, 16, '수입·유통'] : /제조/.test(t) ? [15, 13, '제조']
      : imp || /무역/.test(t) ? [18, 15, '수입·무역'] : dist ? [18, 15, '유통'] : /마트|소매|리테일|매장|store|market/i.test(all) ? [16, 12, '소매점'] : null;
    if (C1) {
      const liked = /S/.test(met) ? 2 : /A/.test(met) ? 1 : 0;
      parts.chan = Math.min(25, C1[0] + (big ? 2 : 0) - (small ? 2 : 0) + (customs ? 1 : 0));
      parts.b2b = Math.min(20, C1[1] + (big ? 1 : 0) - (small ? 1 : 0) + liked);
      why.chan = C1[2] + (big ? ' · 큰 회사' : small ? ' · 작은 회사' : '') + (customs ? ' · 수입 기록 있음' : '');
      why.b2b = C1[2] + (liked ? ' · 상담 관심도 ' + met : '');
    }

    // ④ 담당자 적합성
    const ti = r.title, buyer = FR.buy.test(ti);
    if (/produce|seafood|non-?food|confect|biscuit|meat|vegetable/i.test(ti)) { parts.who = 4; why.who = '다른 품목 담당'; }
    else if (buyer) {
      if (/world|asia|orient|korea|japan|ethnic|grocer/i.test(ti)) {
        parts.who = 15; why.who = '아시아·월드푸드 구매 담당';
        if (parts.prod != null && !gate && parts.prod < 21) { parts.prod = 21; why.prod += ' + 담당 품목'; }
      } else if (/head|director|chief|\bvp\b|vice president|leit|responsable|senior|\bsr\b|총괄/i.test(ti)) { parts.who = 14; why.who = '구매 책임자'; }
      else if (/assistant|junior|\bjr\b|admin|büro|mitarbeiter|coordinator|executive\b/i.test(ti)) { parts.who = 10; why.who = '구매 보조'; }
      else { parts.who = 13; why.who = '구매 담당'; }
    } else if (/franchise/i.test(ti)) { parts.who = 9; why.who = '가맹점주'; }
    else if (/ceo|chief executive|owner|founder|president|managing director|chairman|geschäftsführer|gérant|director|partner|pdg|대표/i.test(ti) && !/sales|marketing|operation|project|supply|general/i.test(ti)) {
      const far = n >= 100 || /최대|대형|체인/.test(t); parts.who = far ? 9 : 12; why.who = far ? '큰 회사 대표 — 구매 실무와 멂' : '대표·소유주';
    } else if (/general manager|operation|\bcoo\b|supply|logist/i.test(ti)) { parts.who = 8; why.who = '운영·물류'; }
    else if (ti) { parts.who = 6; why.who = '영업·마케팅 등'; }
    else why.who = '직책 모름';

    // ⑤ 정보 신뢰도. 개인 메일은 막지 않는 대신 업무 메일 1점을 주지 않습니다
    const pk = personKey(r.person), seen = [];
    if (r.liKey) { parts.src += 2; seen.push('LinkedIn'); }
    if (pk === 'verified') { parts.src += 2; seen.push('재직 확인'); }
    if (customs) { parts.src += 1; seen.push('수입 기록'); }
    if (customs || /Companies House|SIAL|K-SURE/.test(r.intro)) { parts.src += 1; seen.push('공공·전시 자료'); }
    if (r.emailOk && !r.freeMail) { parts.src += 1; seen.push('업무 메일'); }
    parts.src = Math.min(10, parts.src); why.src = seen.join(' · ') || '확인된 근거 없음';

    return Object.assign({parts, why, gate}, r.prod.length ? {rec: '', recWhy: ''} : fitRec(why, gate, mates, r), fitTotal(parts, gate));
  }
  // 점수·등급. 탈락 사유가 있으면 합계가 높아도 59점(C)에서 멈춥니다. 빈 항목이 있으면 등급을 내지 않습니다
  function fitTotal(parts, gate) {
    if (FIT.some((f) => parts[f.k] == null)) return {ready: false, score: null, grade: '', edge: false};
    const sum = FIT.reduce((a, f) => a + parts[f.k], 0), score = gate ? Math.min(59, sum) : sum;
    return {ready: true, score, grade: fitBand(score), edge: !gate && [80, 60].some((c) => score >= c - FIT_EDGE && score < c + FIT_EDGE)};
  }
  // 추천 제품 제안: 같은 회사에 이미 적힌 것 → 업태·취급 품목 (기존 시트에서 많이 쓴 짝).
  // 튀김가루와 치킨튀김가루는 함께 적지 않고 fryLine 이 고른 한쪽만 적습니다 (v42)
  function fitRec(why, gate, mates, r) {
    if (gate) return {rec: '보류(' + gate + ')', recWhy: ''};
    const m = mates.find((x) => x.prod.some((p) => p !== 'hold'));
    if (m) return {rec: m.fry ? m.prod.map((x) => PRODUCT_BY[x].ko).join('·') : m.recommend, recWhy: '같은 회사에 적힌 품목'};
    const p = why.prod || '', c = why.chan || '', kr = /한국 식품/.test(p), one = (rec) => ({rec, recWhy: ''});
    const fry = () => { const f = fryLine(r, mates); return {rec: PRODUCT_BY[f.k].ko, recWhy: f.why}; };
    if (/치킨/.test(p) || /외식 도매/.test(c)) return fry();
    if (/외식 체인|단독 식당/.test(c)) return kr ? one('부침가루·김치전믹스') : fry();
    if (/도매|리테일 체인/.test(c)) return one(kr ? '김치전믹스·부침가루' : '김치전믹스·튀김가루');
    return one(p ? '김치전믹스' : '');
  }
  // 평가 대상: 담당자가 있는데 등급이 비어 있고, 중복·퇴사·반송으로 멈춘 줄이 아닌 사람. 재직 확인 전이라도 됩니다
  const fitWhyNot = (r) => (!str(r.name) ? '담당자 찾기 전' : /중복/.test(r.process) ? '중복 줄' : r.c && (r.c.pk === 'left' || r.c.pk === 'mismatch') ? '퇴사·업무 불일치' : r.c && ['bounced', 'dnc', 'not_interested'].includes(r.c.sales) ? '반송·거절' : '');
  const needFit = (r) => !r.grade && !fitWhyNot(r);
  // 메모 탭에 남긴 평가 기록에서 이 사람의 항목별 점수 (Code.gs gradeMark_ 가 적는 모양): '이름(회사) A 84(26/22/18/13/5) 근거'
  function applyFitLog(rows, entries) {
    const logs = entries.filter((e) => /적합성 평가 기록$/.test(e.title));
    if (!logs.length) return;
    rows.forEach((r) => {
      if (!r.grade || r.score == null || !r.name) return;
      const head = r.name + '(' + r.company + ') ' + r.grade + ' ' + r.score + '(';
      for (let i = logs.length - 1; i >= 0; i--) {
        const b = logs[i].body, at = b.indexOf(head);
        const m = at >= 0 && /^(\d+)\/(\d+)\/(\d+)\/(\d+)\/(\d+)\)([^|]*)/.exec(b.slice(at + head.length));
        if (m) { r.fitLog = {date: logs[i].date, parts: m.slice(1, 6).map(Number), why: m[6].trim()}; return; }
      }
    });
  }

  /* ---------- 접촉 준비: 체크리스트·메시지 ---------- */

  // 지침 9-4 발송 전 체크리스트. auto 는 시트로 확인, manual 은 Gmail에서 사람이 확인합니다.
  function checklist(r) {
    const c = r.c, items = [];
    const it = (ok, label, detail) => items.push({ok, label, detail: detail || ''});
    it(c.pk === 'verified' ? true : false, '현재 재직 확인', PERSON[c.pk] ? '담당자 상태 ' + (r.person || '빈 칸') : '');
    it(r.grade === 'A' || r.grade === 'B' ? true : false, '적합성 A·B 등급', r.grade ? r.grade + '등급 ' + (r.score == null ? '' : r.score + '점') : '미평가');
    it(c.mk === 'verified' && r.emailOk ? true : isUnv(r, c) ? null : false, 'Apollo 이메일 Verified', r.emailOk ? r.email + (isUnv(r, c) ? ' · Unverified — 반송될 수 있음' : '') : (r.mail || '미열람'));
    it(r.emailOk ? (!r.freeMail && domainMatches(r) ? true : null) : null, '메일 도메인', r.emailOk ? (r.freeMail ? '개인 메일 — 명함·상담에서 받은 주소인지 확인' : domainMatches(r) ? r.email.split('@')[1] : '회사명과 도메인 다름 — 확인') : '');
    it(!c.sent && !r.sheetOnly, '이 담당자 기존 발송 없음', c.sent ? (c.sent.src === 'gmail' ? 'Gmail 발송 ' : '시트 기록 ') + c.sent.date : r.sheetOnly ? '시트에 발송 기록 ' + r.sheetOnly.date + ' (Gmail엔 없음)' : '');
    it(!['dnc', 'bounced', 'not_interested'].includes(c.sales), '수신 거부·반송 없음', '');
    it(c.priorNote ? null : true, '회사 단위 이전 이력', c.priorNote || '없음');
    it(r.coSent ? null : true, '같은 회사 다른 담당자 발송', r.coSent ? r.coSent + '명 발송됨 — 단기간 반복 접촉 주의' : '없음');
    it(r.prod.some((p) => p !== 'hold') ? true : false, '제안 제품 지정', r.recommend || '');
    it(null, '수신국 광고성 메일 규정', lawHint(r.country));
    return items;
  }
  const MANUAL_CHECKS = ['C/L 템플릿 적용, 제목·본문 원문 유지', '참조(CC) 주소 (지침 9-1)', '첨부 2종: 제품설명서 · 회사소개서 PDF', '명함·배너 이미지 본문 삽입', '수신자 이름·회사명, 오탈자'];

  function lawHint(country) {
    const c = str(country).toLowerCase();
    if (/canada/.test(c)) return '캐나다 CASL 확인';
    if (/usa|united states/.test(c)) return '미국 CAN-SPAM 확인';
    if (/united kingdom/.test(c)) return '영국 PECR·UK GDPR 확인';
    if (/australia/.test(c)) return '호주 Spam Act 확인';
    if (/netherlands|germany|france|belgium|spain|ireland|denmark|switzerland|italy|sweden|austria|poland/.test(c)) return /switzerland/.test(c) ? '스위스 UWG·FADP 확인' : 'EU GDPR·각국 규정 확인';
    if (/singapore/.test(c)) return '싱가포르 Spam Control Act 확인';
    return '현지 규정 확인';
  }

  function category(r) {
    const t = r.intro + ' ' + r.handles + ' ' + r.company;
    const region = /한국|한식|한인|k-?food|korean/i.test(t) ? 'Korean ' : /아시아|아시안|동양|오리엔탈|oriental|asian/i.test(t) ? 'Asian ' : /일본|japan/i.test(t) ? 'Japanese ' : '';
    if (/치킨|chicken/i.test(t)) return 'Korean fried chicken';
    if (/레스토랑|외식|bbq|restaurant|hospitality|리조트|horeca/i.test(t)) return (region || 'Asian ') + 'restaurants and foodservice';
    if (/온라인|e-?commerce|online/i.test(t)) return (region || 'Asian ') + 'grocery e-commerce';
    if (/밀키트|간편식/.test(t)) return 'ready-to-cook meal solutions';
    if (/슈퍼마켓|마켓 체인|리테일|retail|창고형/i.test(t)) return region + 'grocery retail';
    return (region || '') + 'food import and distribution';
  }

  // 지침 8-2 예시 문구를 그대로 두고 이름·사업 분야만 바꿉니다.
  function linkedinNote(r) {
    return 'Hi ' + (r.first || 'there') + ", I'm from LactoKorea, a Korean food company specializing in pancake and frying mixes. Given your company's focus on " +
      category(r) + ", I'd love to connect and explore potential B2B opportunities.";
  }

  // 지침 9-4 하단 콜드메일 원문. 임의로 바꾸지 않습니다.
  const COLD_MAIL = {
    subject: '[Innovative K-Food] Ready-to-Cook Kimchi Pancake Mix from LactoKorea Co., Ltd.',
    body: 'Dear Sir / Madam,\n\nI hope this email finds you well.\nGreetings from LactoKorea Co., Ltd.\n\nWe obtained your information through our business network and official channels.\n\n' +
      'Our Kimchi Pancake Mix by Lactokorea Co., Ltd. is an ready-to-cook product stored at room temperature.\nIn addition, it is a 100% plant-based vegan product, and we hold both HALAL certification and FDA facility registration.\n\n' +
      'I have attached our product video, company Introduction for your review.\nIf you have any inquiries or require further details, please feel free to contact us.\n\n' +
      'We look forward to exploring potential business opportunities with you.\n\nBest regards,\nYoung\nLactoKorea Co., Ltd. | Oversea Sales Staff'
  };


  /* ---------- KOTRA SNS 마케팅 수집 바이어 CSV (공공데이터포털 15155497, 1회성 파일) ----------
     KOTRA 가 메타·링크드인 광고로 받은 바이어 문의입니다. 회사명 칸에 회사·사람 이름이 아닌 값(self-employed, none, student,
     도시 이름, 아무 글자)이 많아 정상적인 회사 이름 또는 담당자 이름이 적힌 줄만 남기고, 같은 나라·같은 회사는 한 줄로 묶습니다. */
  const KT_BAD = new Set(('self employed|selfemployed|self|none|na|n a|nil|null|no|non|yes|ok|okay|y|ye|si|test|testing|student|students|business|businessman|' +
    'businesswoman|business owner|private|freelance|freelancer|own business|own|my own business|my business|my company|own company|personal|individual|home|' +
    'housewife|no company|nothing|unknown|independiente|independent|wiraswasta|wiraswasta mandiri|facebook|instagram|tiktok|google|youtube|whatsapp|fox|abc|abcd|' +
    'xyz|any|hi|hello|me|myself|founder|ceo|owner|manager|director|teacher|doctor|engineer|retired|unemployed|employee|employed|empleado|entrepreneur|company|online|' +
    'online business|online shop|online store|shop|store|sales|seller|reseller|buyer|trader|trading|importer|exporter|distributor|retailer|wholesaler|consultant|' +
    'agent|marketing|beauty|cosmetics|food|nan|not applicable|no name|name|company name|the krusty krab|krusty krab|particular|emprendedor|emprendedora|' +
    'comerciante|autonomo|negocio propio|propio|ninguna|ninguno|otro|other|others|work|job|jobless|house|family|friend|xxx|xx|aaa|asd|asdf|qwerty|' +
    'test company|demo|sample|vendedor|ama de casa|estudiante|new|info|call|phone|mobile|email|mail|contact|contact me|whatsapp me|website|hey|good|nice|thanks|thank you|please|help|great|love|work|home based|logistics|hospital|pharmacy|pharmacist|consumer goods|tbd|kotra|korea|fiverr|' +
    'league of legends|politech|lostin|poler|masty|roxar|fiba|los cocos|oracle b h|da company|strong nation|my own business institute|online network marketing|' +
    'beauty princess|صاحب مهنة حرة|работа не по наиму|арт директор|самозанятыи|частное лицо|нет|娛樂城').split('|'));
  const KT_BAD_RE = /self[\s-]*employ|freelanc|unemploy|\bnot yet\b|stay[\s-]*at[\s-]*home|house\s*wife|\bretired\b|\bstudying\b|(master|bachelor)'?s? degree|work(ing)? from home|job\s*seeker|looking for (a )?job/i;
  const KT_SCRIPT = /[぀-ヿ㐀-鿿가-힯Ѐ-ӿ؀-ۿ฀-๿]/;
  const KT_ALIAS = {usa: 'US', 'u s a': 'US', us: 'US', 'united states of america': 'US', uk: 'GB', 'great britain': 'GB', england: 'GB', uae: 'AE', turkiye: 'TR', turkey: 'TR',
    'viet nam': 'VN', russia: 'RU', 'south korea': 'KR', 'republic of korea': 'KR', '日本': 'JP', '中国': 'CN', 'ivory coast': 'CI', 'cote d ivoire': 'CI', 'czech republic': 'CZ', eswatini: 'SZ',
    'hong kong': 'HK', macau: 'MO', espana: 'ES', brasil: 'BR', netherland: 'NL', holland: 'NL', korea: 'KR', 'republica dominicana': 'DO', sverige: 'SE', hrvatska: 'HR',
    cameroun: 'CM', deutschland: 'DE', italia: 'IT', polska: 'PL', palestine: 'PS', 'アメリカ合衆国': 'US', 'ελλαδα': 'GR', 'россия': 'RU', 'việt nam': 'VN'};
  // 소문자·악센트 제거·구두점을 빈칸으로
  const ktNorm = (v) => str(v).normalize('NFKD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[\s.,;:!?\-_\/\\'"()&]+/g, ' ').trim();
  let ktNamesCache = null;
  // 없어진 코드(DD·VD·BU…)는 지금 코드로(DE·VN·MM)
  const ktCode = (c) => { try { return new Intl.Locale('und-' + c).region || c; } catch (e) { return c; } };
  // 영어 나라 이름 → ISO 2자리 (브라우저·Node 의 Intl 로 만듦)
  function ktNames() {
    if (ktNamesCache) return ktNamesCache;
    const out = {};
    try {
      const dn = new Intl.DisplayNames(['en'], {type: 'region'}), A = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';
      for (const a of A) for (const b of A) { const c = a + b, n = dn.of(c); if (!n || n === c || ktCode(c) !== c) continue;
        [n, n.replace(/\s*\(.*\)/, ''), n.replace(/ SAR China$/, '')].forEach((x) => { const k = ktNorm(x); if (k && !out[k]) out[k] = c; }); }
    } catch (e) { /* Intl 이 없으면 별칭만 */ }
    return (ktNamesCache = out);
  }
  function ktCountry(raw) {
    let s = str(raw);
    if (!s) return '';
    if (/^[A-Za-z]{2}$/.test(s)) return ktCode(s.toUpperCase());
    s = s.split(/[\/,(]/)[0];
    const k = ktNorm(s);
    return KT_ALIAS[k] || KT_ALIAS[s.trim()] || ktNames()[k] || s.trim().slice(0, 40);
  }
  // 이름이 회사·담당자 이름이 아니면 까닭을 돌려줍니다('' = 정상). places: 파일에 자주 나온 도시·나라 이름
  function ktNameWhy(name, city, places) {
    const n = str(name).replace(/\s+/g, ' '), k = ktNorm(n);
    if (!k) return 'empty';
    if (KT_BAD.has(k) || KT_BAD_RE.test(n)) return 'placeholder';
    if (/^(@|https?:\/\/|www\.)/i.test(n) || /\S+@\S+\.\w+/.test(n)) return 'handle';
    if (/^[\d\s+()\-.]+$/.test(n)) return 'digits';
    if (KT_SCRIPT.test(n) ? n.replace(/\s/g, '').length < 2 : n.replace(/[^A-Za-z0-9]/g, '').length < 3) return 'short';
    if (/^[a-z]{3}$/.test(n)) return 'short'; // 소문자 세 글자(ssa·dyf·pop)는 이름이 아님. 대문자 약칭(TTG·BDO)은 남김
    const c = ktNorm(city);
    if (c && (k === c || (k.startsWith(c + ' ') && k.split(' ').length <= c.split(' ').length + 2))) return 'place';
    if (places && places.has(k)) return 'place';
    if (/^[a-z]{4,10}$/.test(k) && !/[aeiouy]/.test(k)) return 'mash';
    if (!k.includes(' ') && /[bcdfghjklmnpqrstvwxz]{5,}/.test(k)) return 'mash';
    return '';
  }
  const KT_FOOD_RE = /\b(foods?|snacks?|noodles?|ramen|ramyeon|sauces?|kimchi|flour|batter|seasonings?|spices?|grocer(y|ies)|beverages?|drinks?|tea|coffee|frozen|bakery|confection\w*|halal|rice|tteok|cereals?|condiments?)\b/i;
  const KT_NOT_FOOD = /machin|equipment|packag|pet food|animal feed|fodder/i;
  const ktHs = (v) => { const d = str(v).replace(/\D/g, ''); return d.length === 5 ? '0' + d : d.length > 6 ? d.slice(0, 6) : d.length >= 4 ? d : ''; };
  // HS 02~22류(식품·음료) 또는 관심상품에 식품 단어
  const ktFood = (hs, interest) => /^(0[2-9]|1\d|2[0-2])/.test(hs) || (KT_FOOD_RE.test(interest) && !KT_NOT_FOOD.test(interest));
  // rows: csvParse 결과(머리글 포함). 돌려줌: recs [회사명, 나라, 도시, 관심상품, HS, HS 품명, 문의 수, 식품 1/0], 거른 까닭별 줄 수
  function ktClean(rows) {
    const head = (rows[0] || []).map((h) => str(h).replace(/^﻿/, ''));
    const at = (n) => head.indexOf(n), ix = {name: at('영어기업명'), ctry: at('인솔바이어국가명'), city: at('인솔바이어도시명'), what: at('관심상품내용'), hs: at('HS코드'), hsNm: at('한글HS코드명')};
    if (ix.name < 0 || ix.ctry < 0) throw new Error('KOTRA SNS 바이어 파일이 아닙니다 (영어기업명·인솔바이어국가명 열이 없음).');
    const body = rows.slice(1), cell = (r, i) => (i < 0 ? '' : str(r[i]));
    const seen = new Map();
    body.forEach((r) => { const c = ktNorm(cell(r, ix.city)); if (c) seen.set(c, (seen.get(c) || 0) + 1); });
    const places = new Set([...seen].filter(([, n]) => n >= 3).map(([c]) => c).concat(Object.keys(ktNames())));
    const by = new Map(), dropped = {};
    let kept = 0;
    body.forEach((r) => {
      const name = cell(r, ix.name).replace(/\s+/g, ' '), city = cell(r, ix.city);
      const why = ktNameWhy(name, city, places);
      if (why) { dropped[why] = (dropped[why] || 0) + 1; return; }
      kept++;
      const ctry = ktCountry(cell(r, ix.ctry)), hs = ktHs(cell(r, ix.hs)), what = cell(r, ix.what).replace(/_/g, ' ').replace(/\s+/g, ' ').trim();
      const key = (companyKey(name) || ktNorm(name)) + '|' + ctry;
      let o = by.get(key);
      if (!o) by.set(key, o = {name, ctry, city: new Set(), what: new Set(), hs: new Set(), hsNm: new Set(), n: 0, food: false});
      o.n++;
      if (city) o.city.add(city);
      if (what) o.what.add(what);
      if (hs) o.hs.add(hs);
      if (cell(r, ix.hsNm)) o.hsNm.add(cell(r, ix.hsNm));
      if (ktFood(hs, what)) o.food = true;
    });
    const join = (set, sep, n) => [...set].join(sep).slice(0, n);
    const recs = [...by.values()].map((o) => [o.name.slice(0, 200), o.ctry, join(o.city, ', ', 80), join(o.what, ' | ', 500), [...o.hs].slice(0, 12).join(' '), join(o.hsNm, ' | ', 300), o.n, o.food ? 1 : 0]);
    return {recs, rows: body.length, kept, dropped};
  }

  /* ---------- 컨테이너 적재 계산 ----------
     안쪽 치수(cm)·문 치수·최대 적재중량(kg)은 DSV 공개 규격(2026-12-22 확인). 실제 컨테이너는 선사·제조사마다 조금씩 다릅니다. */
  const BOXES = [
    {k: '20', n: '20ft', l: 590, w: 235, h: 239, dw: 234, dh: 228, kg: 25000},
    {k: '40', n: '40ft', l: 1203, w: 235, h: 239, dw: 234, dh: 228, kg: 27600},
    {k: '40h', n: '40ft HC', l: 1203, w: 235, h: 270, dw: 234, dh: 258, kg: 28560}];
  const flo = (a, b) => Math.floor(a / b + 1e-9);
  // CBM·R/T 표시: 소수 넷째 자리까지, 그 아래는 올림 (1e-6 은 부동소수 오차만 걸러냄)
  const ceil4 = (n) => Math.ceil(n * 1e4 - 1e-6) / 1e4 || 0;
  // 바닥 한 층에 a×b 상자를 몇 개 놓나. 같은 방향으로 깐 구역을 두 번까지 나눠 가장 많은 배치를 고릅니다
  function packFloor(L, W, a, b) {
    const one = (x, y, l, w) => [[a, b], [b, a]].map(([p, q]) => ({x, y, p, q, nx: flo(l, p), ny: flo(w, q)})).map((r) => ({n: r.nx * r.ny, bl: r.nx * r.ny ? [r] : []})).reduce((m, r) => (r.n > m.n ? r : m));
    const cuts = (len) => { const s = new Set(); [a, b].forEach((v) => { for (let i = 1; i <= flo(len, v); i++) s.add(i * v); }); return s; };
    const split = (x, y, l, w, deep) => {
      let m = one(x, y, l, w);
      if (!deep || !m.n) return m;
      const cap = flo(l * w, a * b), add = (p, q) => { if (p.n + q.n > m.n) m = {n: p.n + q.n, bl: p.bl.concat(q.bl)}; };
      for (const c of cuts(l)) { if (m.n >= cap) return m; add(split(x, y, c, w, deep - 1), split(x + c, y, l - c, w, deep - 1)); }
      for (const c of cuts(w)) { if (m.n >= cap) return m; add(split(x, y, l, c, deep - 1), split(x, y + c, l, w - c, deep - 1)); }
      return m;
    };
    return split(0, 0, L, W, Math.min(a, b) < 12 ? 1 : 2);
  }
  // 상자 하나로 컨테이너를 채울 때. tip: 눕혀 실어도 되는지
  function loadOne(ct, b, tip) {
    const ways = tip ? [[b.l, b.w, b.h], [b.l, b.h, b.w], [b.w, b.h, b.l]] : [[b.l, b.w, b.h]];
    let m = null;
    ways.forEach(([p, q, h]) => {
      if (h > ct.dh || Math.min(p, q) > ct.dw) return; // 문을 못 지나감
      const f = packFloor(ct.l, ct.w, p, q), lay = flo(ct.h, h), n = f.n * lay;
      if (n && (!m || n > m.space)) m = {space: n, per: f.n, lay, top: lay * h, bl: f.bl};
    });
    if (!m) return null;
    const byKg = b.kg > 0 ? flo(ct.kg, b.kg) : Infinity;
    m.n = Math.min(m.space, byKg); m.heavy = byKg < m.space;
    m.fill = m.n * b.l * b.w * b.h / (ct.l * ct.w * ct.h);
    return m;
  }
  /* 팔레트 치수(cm)·무게·최대 적재(kg). EUR·T12 는 EPAL 1·EPAL 2 공식 규격, T11 은 일본 NPC 1100×1100×150 제품(18.5~24kg, 1,000kg) 기준. 화면에서 고칠 수 있음 (2026-12-22 확인) */
  const PALLETS = [
    {k: 't11', n: 'T11', l: 110, w: 110, h: 15, kg: 20, cap: 1000},
    {k: 't12', n: 'T12', l: 120, w: 100, h: 16.2, kg: 35, cap: 1250},
    {k: 'eur', n: 'EUR', l: 120, w: 80, h: 14.4, kg: 25, cap: 1500}];
  // 팔레트 사이 1cm(업계 안내 수량 T12 20~21장, EUR 23~24장과 맞는 값), 문 높이에서 2cm 뺀 총높이, 혼적(LCL) 총높이 지침 183cm(72인치)
  const PL_GAP = 1, PL_TOP = 2, PL_LCL = 183;
  // 팔레트 한 장 위에 카톤 쌓기. top: 팔레트까지 더한 총높이 한도(cm). 카톤은 팔레트 밖으로 나가지 않게
  function palStack(b, tip, pl, top) {
    const ways = tip ? [[b.l, b.w, b.h], [b.l, b.h, b.w], [b.w, b.h, b.l]] : [[b.l, b.w, b.h]], most = pl.cap > 0 && b.kg > 0 ? flo(pl.cap, b.kg) : Infinity;
    let m = null;
    ways.forEach(([p, q, h]) => {
      const f = packFloor(pl.l, pl.w, p, q), room = flo(top - pl.h, h); if (!f.n || room < 1) return;
      const capd = most < f.n * room, lay = capd ? Math.max(1, flo(most, f.n)) : room, n = Math.min(f.n * lay, most);
      if (n && (!m || n > m.n)) m = {n, per: f.n, lay, bh: h, h: pl.h + lay * h, capd};
    });
    return m;
  }
  // 팔레트 pos 장까지 쓸 때 카톤을 가장 많이 싣는 장수 f. slack: 이미 있는 팔레트의 빈자리, avail: 남은 무게(kg)
  function palMost(pos, per, slack, avail, kg, pkg) {
    const at = (f) => Math.max(0, Math.min(f * per + slack, kg > 0 ? flo(avail - f * pkg, kg) : Infinity)), top = kg > 0 ? (avail - slack * kg) / (per * kg + pkg) : pos;
    return [Math.floor(top), Math.ceil(top)].map((f) => Math.max(0, Math.min(pos, f))).map((f) => ({f, n: at(f)})).reduce((m, v) => (v.n > m.n ? v : m));
  }
  function palOne(ct, b, tip, pl) {
    if (Math.min(pl.l, pl.w) > ct.dw) return null;
    const tiers = pl.two ? 2 : 1, s = palStack(b, tip, pl, Math.min(pl.max > 0 ? pl.max : Infinity, (ct.dh - PL_TOP) / tiers)), fl = packFloor(ct.l, ct.w, pl.l + PL_GAP, pl.w + PL_GAP), pos = fl.n * tiers;
    if (!s || !pos) return null;
    const r = palMost(pos, s.n, 0, ct.kg, b.kg, pl.kg || 0); if (!r.n) return null;
    return {space: pos * s.n, n: r.n, heavy: r.n < pos * s.n, per: s.per, lay: s.lay, top: s.h * tiers, bl: fl.bl, fill: r.n * b.l * b.w * b.h / (ct.l * ct.w * ct.h), pal: Object.assign({}, s, {f: r.f, pos, floor: fl.n, tiers})};
  }
  // 카톤 q 개를 팔레트에 올렸을 때 장수와 팔레트까지 더한 부피(m³). 마지막 팔레트는 쌓은 만큼만
  function palVol(q, s, pl) {
    const full = Math.floor(q / s.n), rem = q - full * s.n, high = (n) => pl.h + Math.ceil(n / s.per) * s.bh;
    return {n: full + (rem ? 1 : 0), cbm: pl.l * pl.w * (full * high(s.n) + (rem ? high(rem) : 0)) / 1e6};
  }
  // rows: [{id, l, w, h (cm), kg (한 카톤), q (카톤 수)}], pl: 팔레트 {l, w, h, kg, cap, max (총높이 한도), two (2단)}. 비면 박스만 싣는 셈
  function loadPlan(rows, tip, pl) {
    if (!(pl && pl.l > 0 && pl.w > 0 && pl.h > 0)) pl = null;
    const ok = rows.filter((r) => r.l > 0 && r.w > 0 && r.h > 0), has = ok.filter((r) => r.q > 0), sum = (f) => has.reduce((t, r) => t + f(r), 0);
    const cbm = sum((r) => r.l * r.w * r.h * r.q) / 1e6, kg = sum((r) => (r.kg || 0) * r.q), noKg = has.some((r) => !(r.kg > 0));
    const onPal = (get) => { const v = has.map((r) => palVol(r.q, get(r), pl)), n = v.reduce((t, a) => t + a.n, 0); return {n, cbm: v.reduce((t, a) => t + a.cbm, 0), kg: kg + n * (pl.kg || 0)}; };
    const cts = BOXES.map((c) => {
      const each = {}; ok.forEach((r) => { each[r.id] = pl ? palOne(c, r, tip, pl) : loadOne(c, r, tip); });
      const o = Object.assign({each, need: 0, count: 0}, c);
      if (!has.length || has.some((r) => !each[r.id] || !each[r.id].n)) return o;
      if (pl) {
        const a = o.pal = onPal((r) => each[r.id].pal), pos = each[has[0].id].pal.pos;
        o.room = a.n / pos; o.need = has.length === 1 ? has[0].q / each[has[0].id].n : Math.max(o.room, a.kg / c.kg);
        o.count = Math.ceil(o.need - 1e-9);
        o.left = (id) => { const e = each[id], r = ok.find((v) => v.id === id); if (!e) return 0; if (has.length === 1 && has[0].id === id) return e.n * o.count - r.q; return palMost(o.count * pos - a.n, e.pal.n, r.q > 0 ? Math.ceil(r.q / e.pal.n) * e.pal.n - r.q : 0, o.count * c.kg - a.kg, r.kg, pl.kg || 0).n; };
        return o;
      }
      const share = sum((r) => r.q / each[r.id].space);
      o.room = share; o.need = has.length === 1 ? has[0].q / each[has[0].id].n : Math.max(share, kg / c.kg);
      o.count = Math.ceil(o.need - 1e-9);
      o.left = (id) => { const e = each[id], r = ok.find((v) => v.id === id); if (!e) return 0; if (has.length === 1 && has[0].id === id) return e.n * o.count - r.q; return Math.max(0, Math.floor(Math.min((o.count - share) * e.space, r.kg > 0 ? (o.count * c.kg - kg) / r.kg : Infinity) + 1e-6)); };
      return o;
    });
    const best = cts.filter((c) => c.count).reduce((m, c) => (!m || c.count < m.count ? c : m), null);
    const out = {n: ok.length, qty: sum((r) => r.q), cbm, kg, rt: Math.max(cbm, kg / 1000), noKg, cts, best, pal: null, lcl: null};
    if (pl && has.length) { // 혼적(LCL)은 총높이 183cm 까지로 따로 셈
      const st = {}; has.forEach((r) => { st[r.id] = palStack(r, tip, pl, Math.min(pl.max > 0 ? pl.max : Infinity, PL_LCL)); });
      out.lcl = has.every((r) => st[r.id]) ? onPal((r) => st[r.id]) : null; out.pal = best ? best.pal : out.lcl; out.rt = out.lcl ? Math.max(out.lcl.cbm, out.lcl.kg / 1000) : 0;
    }
    return out;
  }

  /* ---------- 수출 단가 (EXW·FOB·CFR·CIF) ----------
     p: {usd: 공급가격 US$/팩, per: 카톤당 팩, q: 카톤 수}
     c: 그 선적 전체 비용. frt·hdl 은 US$, 나머지는 원. clr 가 비면 clrR(수출액의 %)로 셈해 1,000원 단위로 맞춥니다
     o: {fx, up: 해상운임에 더할 %, clrR, inc: 국내 비용이 공급가격에 이미 들어 있는지, step: 최종 단가 올림 단위 US$}
     inc=false(따로 더함): 공급가격 = 공장에서 내주는 값. EXW = 공급가격, FOB = 공급가격 + 국내 비용 전부
     inc=true(공급가에 포함): 공급가격 = 부산항까지의 값. FOB = 공급가격, EXW = 공급가격 - 국내 비용 전부
     둘 다 CFR = FOB + 해상운임, CIF = CFR + 적하보험료. %로 셈하는 통관 수수료의 기준 금액은 늘 공급가격 × 팩 수 */
  /* 금액 칸에 넣은 글자를 읽습니다 → {n, blank, bad, fix}. 읽지 못하는 값을 0으로 셈하면 단가가 낮게 나오므로 bad 로 알리고 셈하지 않습니다.
     쉼표는 천 단위(1,234.5)일 때만 받습니다. 2,5 처럼 소수점일 수도 있는 쉼표는 짐작하지 않고 fix(2.5)를 보여 주며 묻습니다 */
  function moneyIn(v) {
    const s = String(v == null ? '' : v).trim();
    if (!s) return {n: 0, blank: true, bad: '', fix: ''};
    if (/^(\d+\.?\d*|\.\d+)$/.test(s) || /^[1-9]\d{0,2}(,\d{3})+(\.\d*)?$/.test(s)) return {n: Number(s.replace(/,/g, '')), blank: false, bad: '', fix: ''};
    return {n: 0, blank: false, bad: /^\d+,\d+$/.test(s) ? 'comma' : /^[-−]/.test(s) ? 'minus' : /^[\d,.]+$/.test(s) ? 'mark' : 'text', fix: /^\d+,\d+$/.test(s) ? s.replace(',', '.') : ''};
  }
  // 비워 둔 국내 비용. 통관 수수료는 수출액의 %로 셈하면 비어 있어도 됩니다. 0을 넣은 칸은 '없는 비용'이라는 뜻이라 빼지 않습니다
  const priceMiss = (c, clrR) => PRICE_HOME.filter((k) => moneyIn(c[k]).blank && !(k === 'clr' && moneyIn(clrR).n > 0));
  // 넣은 환율이 고시 환율과 얼마나 다른지. 10% 안이면 ''
  function fxGap(v, base) {
    if (!(v > 0 && base > 0)) return '';
    const r = v / base; if (Math.abs(r - 1) <= 0.1) return '';
    return r >= 2 ? `${Math.round(r * 10) / 10}배입니다` : r <= 0.5 ? `${Math.round(10 / r) / 10}분의 1입니다` : `${Math.round(100 * Math.abs(r - 1))}% ${r > 1 ? '높습니다' : '낮습니다'}`;
  }
  const PRICE_HOME = ['thc', 'whf', 'psm', 'pfs', 'doc', 'seal', 'trk', 'hdl', 'clr', 'etc'];
  // 원가(원/팩)와 이익률(파는 값에서 이익이 차지하는 비율, %)로 공급가격 US$/팩. 여기서는 반올림하지 않고 최종 단가에서만 올립니다
  const supplyUsd = (won, fx, mg) => (won > 0 && fx > 0 && mg >= 0 && mg < 100 ? won / fx / (1 - mg / 100) : 0);
  // 거꾸로: 공급가격에서 실제 이익률(%). 원가보다 낮으면 0보다 작습니다. 같은 이익을 원가에 붙이는 비율로 말하면 markup
  const marginOf = (usd, fx, won) => (usd > 0 && fx > 0 ? 100 * (1 - won / (usd * fx)) : 0);
  const markup = (mg) => (100 * mg) / (100 - mg);
  function priceQuote(p, c, o) {
    const packs = (p.per || 0) * (p.q || 0), fx = o.fx || 0;
    if (!(p.usd > 0 && packs > 0 && fx > 0)) return null;
    const won = {}, base = p.usd * fx * packs;
    PRICE_HOME.concat('ins').forEach((k) => { won[k] = (c[k] || 0) * (k === 'hdl' ? fx : 1); });
    const auto = c.clr == null && o.clrR > 0; if (auto) won.clr = Math.round(base * o.clrR / 100 / 1000) * 1000;
    won.frt = (c.frt || 0) * fx * (1 + (o.up || 0) / 100);
    const home = PRICE_HOME.reduce((t, k) => t + won[k], 0), step = o.step || 0.01;
    const cfr = base + won.frt + (o.inc ? 0 : home), all = {exw: base - (o.inc ? home : 0), fob: base + (o.inc ? 0 : home), cfr, cif: cfr + won.ins};
    const lack = {cfr: c.frt > 0 ? '' : 'frt'}; lack.cif = lack.cfr || (c.ins > 0 ? '' : 'ins');
    const terms = {};
    Object.keys(all).forEach((k) => { const raw = all[k] / fx / packs, usd = Math.round(Math.ceil(raw / step - 1e-6) * step * 1e4) / 1e4; terms[k] = {lack: lack[k] || (raw > 0 ? '' : 'minus'), raw, usd, won: all[k] / packs, ctn: usd * p.per, total: usd * packs}; });
    return {packs, base, won, home, clrAuto: auto, terms};
  }

  /* 여러 제품을 한 번에 실을 때: 선적 한 건의 비용을 제품끼리 나눕니다. 제품마다 나눈 몫을 넣어 priceQuote 로 셈하므로 단가 규칙은 따로 실을 때와 같습니다.
     items: [{usd, per, q, m3: 카톤 하나의 부피 ㎥ 또는 0}] · 모두 그 선적에 싣는 제품. c·o 는 priceQuote 와 같습니다
     해상운임·국내 비용: 모두 부피가 있으면 부피 비율, 하나라도 없으면 카톤 수 비율 / 적하보험·%로 셈하는 통관 수수료: 제품 금액 비율
     %로 셈하는 통관 수수료는 전체 금액으로 한 번 셈하고 1,000원 단위로 맞춘 뒤 나눕니다. 반환은 items 순서대로 priceQuote 결과 + mix */
  function priceShare(items, c, o) {
    const by = items.every((p) => p.m3 > 0) ? 'cbm' : 'ctn', sz = (p) => p.q * (by === 'cbm' ? p.m3 : 1), amt = (p) => p.usd * o.fx * (p.per * p.q);
    const S = items.reduce((t, p) => t + sz(p), 0), A = items.reduce((t, p) => t + amt(p), 0), auto = c.clr == null && o.clrR > 0, clr = auto ? Math.round(A * o.clrR / 100 / 1000) * 1000 : null;
    return items.map((p) => {
      const w = sz(p) / S, v = amt(p) / A, k = {}; Object.keys(c).forEach((n) => { k[n] = c[n] == null ? null : c[n] * (n === 'ins' ? v : w); }); if (auto) k.clr = clr * v;
      const q = priceQuote(p, k, o); return q && Object.assign(q, {clrAuto: auto, mix: {by, w, v, clr}});
    });
  }

  /* ---------- 소매가 역산 (현지 소비자가 → CIF → FOB) ----------
     호주 Austrade 'Demand based pricing template'(소비자가에서 거꾸로 내려오는 엑셀)의 순서를 따르되 아래 네 곳을 고쳤습니다(2026-12-31 받은 파일로 확인).
       1) 원본 D33 =SUM(D30:D32) 은 비용 합계에 CIF 자신을 더해, D34 가 늘 -(운임+보험)이 됩니다 → 운임·보험만 더합니다
       2) 원본은 CIF 에서 운임·보험을 뺀 값을 CIP, 거기서 수출국 내륙운송·서류비까지 뺀 값을 FOB 라고 부릅니다. 같은 기관의 Cost plus 템플릿대로면 앞의 것이 FOB 입니다
       3) 원본은 관세를 손으로 셈해 넣습니다(CIF 를 알아야 관세를 알 수 있음) → 세율로 풀어 셈합니다
       4) 원본에는 수입사 마진 칸이 없습니다
     마진은 '파는 값'에 대한 비율입니다(원가에 붙이는 마크업이 아님).
     base: 관세를 매기는 값. 영국·EU 는 CIF, 호주는 FOB(국제 운임·보험을 뺀 Customs value)
     세율 pre 는 한국산 협정세율, mfn 은 기본세율. hs 에 없는 pre 는 협정세율이 없는 품목 */
  const RT_HS = [['1901200000', '1901.20', '제과용 믹스'], ['1901909990', '1901.90', '그 밖의 가루 조제품']];
  const RT_MK = {
    AU: {ko: '호주', cur: 'AUD', tax: 'GST', vat: 0, base: 'fob', api: null, fta: '한·호주 FTA', duty: {1901200000: {mfn: 5, pre: 0}, 1901909990: {mfn: 5, pre: 0}}},
    GB: {ko: '영국', cur: 'GBP', tax: 'VAT', vat: 0, base: 'cif', api: '', fta: '한·영 FTA'},
    NL: {ko: '네덜란드', cur: 'EUR', tax: 'BTW', vat: 9, base: 'cif', api: 'xi/', fta: '한·EU FTA'}
  };
  // o: {p 소비자가(세금 포함), vat, rm 소매점 마진, im 수입사 마진 (%), cc 통관비, il 현지 운송비 (현지 통화/팩), fi 운임·보험(US$/팩), fx 현지 통화 1 = US$, kg 팩 순중량, base, duty {pct, kg100 현지 통화/100kg}}
  function retailBack(o) {
    const d = o.duty, v = (k) => (o[k] || 0) / 100; if (!(o.p > 0 && o.fx > 0 && d && v('rm') < 1 && v('im') < 1) || (d.kg100 > 0 && !(o.kg > 0))) return null;
    const net = o.p / (1 + v('vat')), rm = net * v('rm'), sell = net - rm, im = sell * v('im'), land = sell - im, loc = (o.cc || 0) + (o.il || 0), fi = (o.fi || 0) / o.fx, spec = d.kg100 > 0 ? (d.kg100 * o.kg) / 100 : 0, t = d.pct / 100;
    const cif = o.base === 'fob' ? (land - loc - spec - fi) / (1 + t) + fi : (land - loc - spec) / (1 + t), fob = cif - fi, duty = land - loc - cif;
    return {net, tax: o.p - net, rm, sell, im, land, loc, duty, cif, fi, fob, usd: {cif: cif * o.fx, fob: fob * o.fx}, minus: !(fob > 0)};
  }
  // 거꾸로: FOB(US$/팩)로 팔면 현지 소비자가(세금 포함)가 얼마가 되는지
  function retailUp(fobUsd, o) {
    const d = o.duty, v = (k) => (o[k] || 0) / 100; if (!(fobUsd > 0 && o.fx > 0 && d && v('rm') < 1 && v('im') < 1) || (d.kg100 > 0 && !(o.kg > 0))) return null;
    const fob = fobUsd / o.fx, fi = (o.fi || 0) / o.fx, cif = fob + fi, duty = ((o.base === 'fob' ? fob : cif) * d.pct) / 100 + (d.kg100 > 0 ? (d.kg100 * o.kg) / 100 : 0);
    return ((cif + duty + (o.cc || 0) + (o.il || 0)) / (1 - v('im')) / (1 - v('rm'))) * (1 + v('vat'));
  }
  // 세율 글자 → {pct, kg100, txt}. '7.60 % + 27.25 EUR / 100 kg' 까지만 읽고, 모르는 모양(MAX, EA 그대로 등)은 null (짐작하지 않음)
  function dutyRead(s) {
    const txt = String(s == null ? '' : s).replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim(), m = /^(\d+(?:\.\d+)?) ?%(?: ?\+ ?(\d+(?:\.\d+)?) ?(?:EUR|GBP) ?\/ ?100 ?kg)?$/.exec(txt);
    return m ? {pct: Number(m[1]), kg100: Number(m[2] || 0), txt} : null;
  }
  const dutyKo = (d) => `${d.pct}%${d.kg100 > 0 ? ` + €${d.kg100}/100kg` : ''}`;
  // 어느 세율로 셈할지: 밀가루까지 역내산이어야 하는 규정이면 역내산(k)이라고 고른 때만 협정세율. 모르면(q) 기본세율
  const rateUse = (pre, mfn, flour, w) => (pre && (!flour || w === 'k') ? 'pre' : mfn ? 'mfn' : '');
  // 영국 정부 Trade Tariff API(v2 commodities) 응답 → {mfn, pre, vat, ea, end}. day 에 살아 있는 줄만. xi/ 주소는 북아일랜드용이라 EU 세율(TARIC)과 같음
  function tariffPick(j, day, c) {
    const inc = {}; (j.included || []).forEach((x) => { inc[x.type + ':' + x.id] = x; });
    const of = (x, k) => { const r = (x.relationships || {})[k], q = r && r.data; return (q && inc[q.type + ':' + q.id]) || (q ? {id: q.id, attributes: {}} : null); }, out = {mfn: null, pre: null, vat: null, ea: false, code: String(((j.data || {}).attributes || {}).goods_nomenclature_item_id || '')}, vats = new Set();
    (j.included || []).filter((x) => x.type === 'measure' && x.attributes.import).forEach((x) => {
      const a = x.attributes, s = ymd10(a.effective_start_date), e = ymd10(a.effective_end_date), ty = (of(x, 'measure_type') || {}).id, ar = (of(x, 'geographical_area') || {}).id, raw = ((of(x, 'duty_expression') || {}).attributes || {}).base;
      if ((s && s > day) || (e && e < day)) return;
      const d = dutyRead(a.resolved_duty_expression || raw), put = (k) => { if (out[k] && out[k].pct != null) return; out[k] = d || {pct: null, kg100: 0, txt: String(raw || '').replace(/<[^>]+>/g, '')}; };
      if (ty === '103' && ar === '1011') { put('mfn'); out.ea = /\bEA\b/.test(raw || ''); } else if (ty === '142' && ar === (c || 'KR')) put('pre'); else if (ty === '305' && raw) vats.add(raw.replace(/<[^>]+>/g, ''));
    });
    if (vats.size === 1) { const d = dutyRead([...vats][0]); out.vat = d ? d.pct : null; }
    return out.mfn ? out : null;
  }
  // 원산지 규정 응답 → {txt 원문, flour: 밀가루(11류)까지 역내산이어야 하는지}. 규정이 바뀌면 flour 가 false 로 바뀝니다
  function rooPick(j) {
    const r = (j.included || []).filter((x) => x.type === 'rules_of_origin_rule').map((x) => String(x.attributes.rule || '').replace(/\{\{[^}]*\}\}/g, '').replace(/<[^>]+>/g, ' ').replace(/arewholly/g, 'are wholly').replace(/\s*\n\s*/g, ' ').trim()).filter(Boolean);
    return r.length ? {txt: r.join(' / '), flour: r.some((t) => /Chapter 11\b[^,]*wholly obtained/i.test(t))} : null;
  }
  /* Austrade 공식 엑셀(받은 그대로)에 값을 채우고 틀린 수식·이름을 바로잡은 파일. 파일이 우리가 확인한 모양과 다르면(이미 고쳐졌거나 판이 바뀜) 만들지 않습니다
     r: retailBack 결과, o: 넣은 값 */
  async function demandFill(buf, o, r) {
    const b = await xlOpen(buf), path = 'xl/worksheets/sheet1.xml', no = () => { throw new Error('Austrade 엑셀의 모양이 확인한 판과 다릅니다'); };
    let xml = await b.get(path); const wb = await b.get('xl/workbook.xml'), f = (ref) => { const m = new RegExp(`<c r="${ref}"[^>]*>\\s*<f>([^<]*)</f>`).exec(xml); return m ? m[1] : ''; };
    if (f('D33') !== 'SUM(D30:D32)' || f('D34') !== 'D30-D33' || f('D24') !== 'D19-D23' || f('D41') !== 'D37-D40' || f('D23') !== 'SUM(D20:D22)') no();
    const n = (x) => Math.round(x * 1e4) / 1e4, put = {C5: `Filled ${o.day}. ${o.name || 'Product'}, ${o.mk}, per pack. D33 formula and FOB/EXW labels corrected.`, C9: `Retail price incl. tax (${o.cur})`, D9: n(o.p), D10: n(r.tax), C15: `Retailer margin ${o.rm || 0}% + importer margin ${o.im || 0}%`, D15: n(r.rm + r.im), D20: n(o.cc || 0), C21: `Import duty (${o.duty.txt || o.duty.pct + ' %'}, on ${o.base.toUpperCase()} value)`, D21: n(r.duty), D22: n(o.il || 0),
      C26: 'CIF converted to US dollars', C27: `CIF named place in USD (1 ${o.cur} = ${n(o.fx)} USD)`, D27: {f: `D24*${n(o.fx)}`}, C29: 'Free on Board (FOB) in USD', C30: 'CIF named place in USD', C31: 'Freight and insurance', D31: n(o.fi || 0), D32: 0, D33: {f: 'SUM(D31:D32)'}, C34: 'FOB named place in USD', C36: 'Ex Works (EXW) in USD', C37: 'FOB named place in USD', C38: 'Freight to port and export costs', D38: n(o.home || 0), D39: 0, C41: 'EXW named place in USD', C43: 'EXW after duty drawback in USD', C44: 'EXW named place in USD', C46: 'EXW after duty drawback in USD'};
    Object.entries(put).forEach(([ref, v]) => {
      const re = new RegExp(`<c r="${ref}"([^>]*?)(?:/>|>[\\s\\S]*?</c>)`); if (!re.test(xml)) no();
      xml = xml.replace(re, (a, at) => { const s = (/\bs="\d+"/.exec(at) || [''])[0], h = `<c r="${ref}"${s ? ' ' + s : ''}`; return typeof v === 'number' ? `${h}><v>${v}</v></c>` : v.f ? `${h}><f>${v.f}</f></c>` : `${h} t="inlineStr"><is><t xml:space="preserve">${xlEsc(v)}</t></is></c>`; });
    });
    xml = xml.replace(/(<c\b[^>]*>\s*<f>[^<]*<\/f>)<v>[^<]*<\/v>/g, '$1');
    return xlSave(b, {[path]: xml, 'xl/workbook.xml': /<calcPr\b/.test(wb) ? wb.replace(/<calcPr\b/, '<calcPr fullCalcOnLoad="1"') : wb.replace('</workbook>', '<calcPr fullCalcOnLoad="1"/></workbook>')});
  }

  // Eurostat Comext(JSON-stat) → 품목마다 마지막 달까지 12개월: {cn, val 유로, prev 그 전 12개월, ton, kg 유로/kg, last 'YYYY-MM'}. 아직 안 나온 달은 빈 값이라 건너뜀
  function comextPick(j) {
    const id = j.id || [], size = j.size || [], v = j.value || {}, at = (d, k) => ((((j.dimension || {})[d] || {}).category || {}).index || {})[k], keys = (d) => { const x = (((j.dimension || {})[d] || {}).category || {}).index || {}; return Object.keys(x).sort((a, b) => x[a] - x[b]); };
    const get = (o) => { let n = 0; id.forEach((d, i) => { n = n * size[i] + (o[d] == null ? 0 : at(d, o[d])); }); return v[n]; }, ts = keys('time');
    return keys('product').map((cn) => {
      const m = ts.map((t) => ({t, e: get({product: cn, indicators: 'VALUE_IN_EUROS', time: t}), q: get({product: cn, indicators: 'QUANTITY_IN_100KG', time: t})})); let k = -1; m.forEach((x, i) => { if (x.e > 0) k = i; }); if (k < 11) return null;
      const sum = (a, f) => a.reduce((n, x) => n + (Number(x[f]) || 0), 0), now = m.slice(k - 11, k + 1), old = k >= 23 ? m.slice(k - 23, k - 11) : [], val = sum(now, 'e'), kg = sum(now, 'q') * 100;
      return {cn, val, prev: sum(old, 'e'), ton: kg / 1000, kg: kg > 0 ? val / kg : 0, last: m[k].t};
    }).filter(Boolean);
  }

  /* ---------- 라벨링 규정 변동: 기관마다 다른 응답에서 '지금 판의 날짜'와 '앞으로 시행될 판'만 꺼냅니다 ----------
     반환 {d: 지금 판, next: 다음 시행일 또는 '', note} · 읽지 못하면 null(화면은 마지막으로 받은 값을 그대로 둡니다) */
  const isYmd = (s) => /^\d{4}-\d{2}-\d{2}$/.test(s || '');
  function revPick(list, today) {
    const ok = list.filter((r) => isYmd(r.d)).sort((a, b) => (a.d < b.d ? -1 : a.d > b.d ? 1 : 0)), past = ok.filter((r) => r.d <= today), next = ok.find((r) => r.d > today);
    if (!past.length) return null;
    const d = past[past.length - 1].d;
    return {d, next: next ? next.d : '', note: [...new Set(past.filter((r) => r.d === d).map((r) => r.note).filter(Boolean))].slice(0, 4).join(', ')};
  }
  const ymd10 = (s) => String(s || '').slice(0, 10);
  const LABEL_REV = {
    US: (j, t) => revPick((j.content_versions || []).map((v) => ({d: ymd10(v.amendment_date), note: v.identifier ? '§' + v.identifier : ''})), t),
    JP: (j, t) => revPick((j.revisions || []).filter((v) => !/^Repeal/i.test(v.current_revision_status || '')).map((v) => ({d: ymd10(v.amendment_enforcement_date)})), t),
    // 표시 안내와 알레르기 기술 안내 두 문서. 하나라도 비면 어느 쪽이 최신인지 알 수 없어 읽지 못한 것으로
    GB: (j, t) => { const l = [].concat(j).map((o) => ((o.details || {}).change_history || []).map((v) => ({d: ymd10(v.public_timestamp), note: /allergen/i.test(o.base_path || '') ? '알레르기 기술 안내' : '표시 안내'}))); return l.every((h) => h.length) ? revPick(l.flat(), t) : null; },
    AU: (j, t) => revPick((j.value || []).map((v) => ({d: ymd10(v.start), note: (/Standard (\d[\d.]*\d)/.exec(v.name) || [])[1] || ''})), t)
  };
  function labelRev(c, j, today) { try { return LABEL_REV[c](j, today); } catch (e) { return null; } }
  // base: 화면 설명을 쓸 때의 판, seen: 사용자가 '확인'을 누른 판
  const labelState = (base, d, seen) => (!isYmd(d) ? 'none' : d <= base ? 'ok' : isYmd(seen) && seen >= d ? 'seen' : 'new');
  // 리콜 사유(영문)에서 빠진 알레르기 원료를 우리말로
  const LABEL_AL = [[/peanut/i, '땅콩'], [/tree ?nut|almond|walnut|cashew|hazelnut|pecan|pistachio|macadamia|\bnuts?\b/i, '견과류'], [/\bmilk\b|dairy|whey|casein/i, '우유'], [/\beggs?\b/i, '달걀'], [/wheat|gluten/i, '밀·글루텐'], [/\bsoy/i, '대두'], [/sesame/i, '참깨'], [/shellfish|crustacea|shrimp|\bcrab/i, '갑각류'], [/(^|[^l])fish\b|anchov|\btuna\b/i, '생선'], [/mollus|squid|oyster/i, '연체동물'], [/sulph?it|sulphur|sulfur/i, '아황산염'], [/mustard/i, '겨자'], [/celery/i, '셀러리'], [/lupin/i, '루핀'], [/yellow ?(no\.? ?|#)?\d|\bred ?(no\.? ?|#)?\d|colou?r/i, '색소']];
  const labelAllergens = (s) => LABEL_AL.filter(([re]) => re.test(String(s || ''))).map(([, k]) => k);
  // 미국 FDA 리콜(openFDA) → 라벨 때문에 걸린 식품만. 같은 회사·같은 날·같은 사유는 한 건으로
  function labelFda(j) {
    const by = new Map();
    (j.results || []).forEach((r) => {
      const why = String(r.reason_for_recall || ''), al = labelAllergens(why);
      if (!/undeclar|not declar|label|allergen/i.test(why) || (!al.length && !/label/i.test(why)) || /drug|sildenafil|tadalafil/i.test(why)) return;
      const d = String(r.report_date || '').replace(/^(\d{4})(\d{2})(\d{2})$/, '$1-$2-$3'), k = [r.recalling_firm, d, al.join()].join('|'), o = by.get(k);
      if (o) { o.n++; return; }
      by.set(k, {d, t: String(r.product_description || '').replace(/\s+/g, ' ').trim(), co: String(r.recalling_firm || ''), al, why, lv: (/Class (I{1,3})\b/.exec(r.classification) || [])[1] || '', n: 1});
    });
    return [...by.values()].filter((r) => isYmd(r.d)).sort((a, b) => (a.d < b.d ? 1 : a.d > b.d ? -1 : 0));
  }
  // 영국 FSA 알레르기 경보(AA). 같은 경보의 갱신본은 최신 것만
  function labelFsa(j) {
    const by = new Map();
    (j.items || []).forEach((a) => {
      if (![].concat(a.type || []).some((t) => /\/AA$/.test(t))) return;
      const id = String(a.notation || '').replace(/-update-\d+$/i, ''), al = [...new Set([].concat(a.problem || []).flatMap((p) => [].concat(p.allergen || [])).flatMap((l) => labelAllergens(l.label)))], pr = [].concat(a.productDetails || []);
      if (by.has(id) || !/^https:\/\/alerts\.food\.gov\.uk\//.test(a.alertURL || '')) return;
      by.set(id, {d: ymd10(a.created), t: String((pr[0] || {}).productName || a.title || ''), co: String((a.reportingBusiness || {}).commonName || '').replace(/^Update \d+ - /i, ''), al, why: String(a.title || ''), u: a.alertURL, n: pr.length || 1});
    });
    return [...by.values()].filter((r) => isYmd(r.d));
  }

  /* ---------- 영양정보표 계산 (호주·뉴질랜드) ----------
     FSANZ Nutrition Panel Calculator 와 같은 숫자가 나오도록 셈하는 순서와 반올림까지 그대로 따름(그 화면의 build-recipe.js 를 읽고 맞춤, 2026-12-22).
       원료마다 100g당 몫을 소수 둘째 자리로 → 더해서 둘째 자리로 → 무게 변화 반영 → 둘째 자리 → 첫째 자리(절반이면 짝수 쪽) → 유효숫자 3자리. 나트륨은 정수
     규정: Standard 1.2.8 의 유효숫자 3자리 이하(1.2.8—7(3)), 하루 기준치(—8), 물에 개어 먹는 제품은 갠 상태 기준(—11)
     값 순서는 NIP 와 같음: 열량·단백질·지방·포화지방·탄수화물·당류·나트륨. 공식 결과와의 비교는 tests/npc-official.json */
  const NIP = [
    {k: 'kj', ko: '열량', en: 'Energy', u: 'kJ', di: 8700}, {k: 'pro', ko: '단백질', en: 'Protein', u: 'g', di: 50}, {k: 'fat', ko: '지방', en: 'Fat, total', u: 'g', di: 70},
    {k: 'sat', ko: '포화지방', en: '- saturated', u: 'g', di: 24}, {k: 'cho', ko: '탄수화물', en: 'Carbohydrate', u: 'g', di: 310}, {k: 'sug', ko: '당류', en: '- sugars', u: 'g', di: 90}, {k: 'na', ko: '나트륨', en: 'Sodium', u: 'mg', di: 2300}
  ];
  const nipR2 = (v) => Math.round(v * 100) / 100;
  const nipBank = (v, d) => { const m = 10 ** d, n = Number((v * m).toFixed(8)), i = Math.floor(n), f = n - i; return (Math.abs(f - 0.5) < 1e-8 ? (i % 2 ? i + 1 : i) : Math.round(n)) / m; };
  const nipEnd = (v, k) => { const y = nipBank(Number(Number(v).toFixed(2)), 1); if (!(y > 0)) return 0; const m = 10 ** (3 - Math.floor(Math.log(y) / Math.LN10) - 1), z = Math.round(y * m) / m; return k === 6 ? nipBank(z, 0) : z; };
  // rows: [{g: 넣은 양(g), v: 100g당 값 7개}], o: {wc: 무게 변화(%), serve: 1회분(완성된 상태의 g), pack: 한 봉지(serve 와 같은 상태의 g)}
  function nipCalc(rows, o) {
    const use = rows.map((r) => (r.g > 0 && r.v ? r : null)), g = nipR2(use.reduce((t, r) => t + (r ? r.g : 0), 0)); if (!(g > 0)) return null;
    const part = use.map((r) => NIP.map((_, k) => (r ? (r.v[k] * r.g) / g : 0))), mix = NIP.map((_, k) => nipR2(part.reduce((t, p) => t + nipR2(p[k]), 0))), sum = NIP.map((_, k) => part.reduce((t, p) => t + p[k], 0));
    const wc = o.wc > -100 ? o.wc : 0, end = mix.map((v) => (v * 100) / (100 + wc)), serve = o.serve > 0 ? o.serve : 0, pack = o.pack > 0 ? o.pack : 0;
    return {g, wc, mix, unit: end.map((v, k) => nipEnd(v, k)), per: serve ? end.map((v, k) => nipEnd((v / 100) * serve, k)) : null, serve, serves: serve && pack ? pack / serve : 0,
      w: use.map((r) => (r ? r.g / g : 0)), from: part.map((p) => p.map((v, k) => (sum[k] ? v / sum[k] : 0)))};
  }
  // 시험성적서 값(100g당, 모르면 null) → 계산에 쓰는 값 7개. 열량(kJ)을 비우면 Schedule 11 의 계수(단백질·탄수화물 17, 지방 37, 식이섬유 8 kJ/g)로 셈.
  // 한국 성적서의 탄수화물에는 식이섬유가 들어 있고 호주식 탄수화물(S11—3)은 식이섬유를 뺀 값이라 여기서 뺌
  function nipOwn(o) {
    if (['pro', 'fat', 'sat', 'cho', 'sug', 'na'].some((k) => o[k] == null)) return null;
    const fib = o.fib || 0, cho = Math.max(0, Math.round((o.cho - fib) * 1000) / 1000), v = [o.kj == null ? 17 * o.pro + 37 * o.fat + 17 * cho + 8 * fib : o.kj, o.pro, o.fat, o.sat, cho, o.sug, o.na];
    const bad = o.sat > o.fat ? '포화지방이 지방보다 많습니다.' : fib > o.cho ? '식이섬유가 탄수화물보다 많습니다.' : o.sug > cho ? '당류가 식이섬유를 뺀 탄수화물보다 많습니다.' : o.pro + o.fat + o.cho > 100 ? '단백질, 지방, 탄수화물의 합이 100g을 넘습니다.' : '';
    return {v, bad};
  }
  const nipFmt = (v, k) => `${v} ${NIP[k].u}`;

  // FSANZ 계산기의 'Restore' 단추가 읽는 백업 파일. 그 화면의 backup()/restore() 와 같은 꼴: [배합 목록, 직접 만든 원료 목록]
  // rows: [{f: FSANZ 번호 또는 0, name, g, v: 값 7개}], o: {title, date: 'Tue Dec 22 2026', wc, serve, serves}
  function npcBackup(rows, o) {
    const id = (r, i) => (r.f ? 'F' + String(r.f).padStart(6, '0') : `lactokorea-custom-${String(i + 1).padStart(4, '0')}`), n = (v) => String(Math.round(v * 100) / 100);
    const ing = rows.map((r, i) => ({PFK: r.f ? id(r, i) : '', ID: id(r, i), NAME: r.name, DESCRIPTION: '', SPECIFICGRAVITY: 0, ENERGY: r.v[0], PROTEIN: r.v[1], FAT: r.v[2], SATURATED: r.v[3], CARBOHYDRATE: r.v[4], SUGARS: r.v[5], SODIUM: r.v[6], AMOUNT: n(r.g), MEASURE: 'g'}));
    const own = rows.map((r, i) => ({r, i})).filter(({r}) => !r.f).map(({r, i}) => ({id: id(r, i), name: r.name, description: 'Test report', energy: String(r.v[0]), protein: String(r.v[1]), fat: String(r.v[2]), saturated: String(r.v[3]), carbohydrate: String(r.v[4]), sugars: String(r.v[5]), sodium: String(r.v[6]), specificGravity: 0}));
    return JSON.stringify([[{title: o.title, datestamp: o.date, datemodify: o.date, ingredients: JSON.stringify(ing), nip: JSON.stringify({SERVESIZEMEASURE: 'g', WEIGHTCHANGE: String(o.wc || 0), SERVESPERPACKAGE: n(o.serves || 0), SERVESIZE: n(o.serve || 0), SPECIFICGRAVITY: 0})}], own]);
  }

  /* ---------- 라벨 그림: 그릴 것 목록 {W, H, it} 하나로 SVG(화면·PNG)와 PDF(인쇄, 선으로 된 벡터)를 만듦 ----------
     it: {d: 경로, x, y, k: 배율, fill, stroke, sw} 또는 {s: 글자, x, y, z: 크기, b: 굵게, a: 'r' 이면 오른쪽 맞춤, tr: 자간} */
  const lbRound = (x, y, w, h, r) => { const c = r * 0.4477; return r ? `M${x + r} ${y}L${x + w - r} ${y}C${x + w - c} ${y} ${x + w} ${y + c} ${x + w} ${y + r}L${x + w} ${y + h - r}C${x + w} ${y + h - c} ${x + w - c} ${y + h} ${x + w - r} ${y + h}L${x + r} ${y + h}C${x + c} ${y + h} ${x} ${y + h - c} ${x} ${y + h - r}L${x} ${y + r}C${x} ${y + c} ${x + c} ${y} ${x + r} ${y}Z` : `M${x} ${y}L${x + w} ${y}L${x + w} ${y + h}L${x} ${y + h}Z`; };
  const lbX = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  function labelSvg(L, alt) {
    return `<svg xmlns="http://www.w3.org/2000/svg" width="${L.W}" height="${L.H}" viewBox="0 0 ${L.W} ${L.H}" role="img" aria-label="${lbX(alt || '')}">${L.it.map((i) => (i.s != null ? `<text x="${i.x}" y="${i.y}" font-family="Arial, Helvetica, sans-serif" font-size="${i.z}"${i.b ? ' font-weight="700"' : ''}${i.a === 'r' ? ' text-anchor="end"' : ''}${i.tr ? ` letter-spacing="${i.tr}"` : ''} fill="#000">${lbX(i.s)}</text>`
      : `<path d="${i.d}"${i.x || i.y || i.k ? ` transform="translate(${i.x || 0} ${i.y || 0}) scale(${i.k || 1})"` : ''} fill="${i.fill || 'none'}"${i.stroke ? ` stroke="${i.stroke}" stroke-width="${i.sw}"` : ''}/>`)).join('')}</svg>`;
  }
  // 색: 화면은 정부 도구 그림의 색, 인쇄(PDF)는 스타일 가이드의 CMYK 값(Pantone 341 녹색, 137 금색, 먹 100%)
  const LB_C = {green: '#008265', gold: '#fcb034', ink: '#000000'}, LB_K = {'#008265': '1 0 0.67 0.29', '#fcb034': '0 0.35 0.9 0', '#000000': '0 0 0 1', '#ffffff': '0 0 0 0', '#006666': '0.9 0.42 0.53 0.22', '#333333': '0 0 0 1'};
  const lbW = (s, z) => [...s].reduce((t, c) => t + ({'.': 278, ',': 278, ' ': 278, '%': 889, '<': 584}[c] || 556), 0) * z / 1000; // Helvetica 숫자 폭(오른쪽 맞춤은 숫자에만 씀)
  function labelPdf(L, scale) {
    const n = (v) => String(Math.round(v * 1000) / 1000), z = scale || 1, out = [`${n(z)} 0 0 ${n(-z)} 0 ${n(L.H * z)} cm`];
    L.it.forEach((i) => {
      if (i.s != null) { out.push(`BT /F${i.b ? 2 : 1} ${n(i.z)} Tf ${n(i.tr || 0)} Tc 0 0 0 1 k 1 0 0 -1 ${n(i.a === 'r' ? i.x - lbW(i.s, i.z) : i.x)} ${n(i.y)} Tm (${i.s.replace(/[\\()]/g, '\\$&').replace(/[^\x20-\x7e]/g, '?')}) Tj ET`); return; }
      const k = i.k || 1, X = (v) => n((i.x || 0) + v * k), Y = (v) => n((i.y || 0) + v * k); let cx = 0, cy = 0, sx = 0, sy = 0; const p = [];
      (i.d.match(/[MLHVQCZ][^MLHVQCZ]*/g) || []).forEach((q) => {
        const a = (q.slice(1).match(/-?[\d.]+/g) || []).map(Number), to = (x, y, op) => { p.push(`${X(x)} ${Y(y)} ${op}`); cx = x; cy = y; }, st = {M: 2, L: 2, H: 1, V: 1, Q: 4, C: 6}[q[0]] || 0;
        if (q[0] === 'Z') { p.push('h'); cx = sx; cy = sy; return; }
        for (let j = 0; j < a.length; j += st) { const b = a.slice(j, j + st); if (q[0] === 'M' && !j) { to(b[0], b[1], 'm'); sx = cx; sy = cy; } else if (q[0] === 'M' || q[0] === 'L') to(b[0], b[1], 'l'); else if (q[0] === 'H') to(b[0], cy, 'l'); else if (q[0] === 'V') to(cx, b[0], 'l');
          else if (q[0] === 'Q') { p.push(`${X(cx + (2 / 3) * (b[0] - cx))} ${Y(cy + (2 / 3) * (b[1] - cy))} ${X(b[2] + (2 / 3) * (b[0] - b[2]))} ${Y(b[3] + (2 / 3) * (b[1] - b[3]))}`); to(b[2], b[3], 'c'); } else { p.push(`${X(b[0])} ${Y(b[1])} ${X(b[2])} ${Y(b[3])}`); to(b[4], b[5], 'c'); } }
      });
      if (i.fill) out.push(`${LB_K[i.fill]} k`); if (i.stroke) out.push(`${LB_K[i.stroke]} K ${n(i.sw)} w`); out.push(p.join(' ') + (i.fill && i.stroke ? ' B' : i.fill ? ' f' : ' S'));
    });
    const c = out.join('\n'), tx = L.it.some((i) => i.s != null), f = (b) => `<</Type/Font/Subtype/Type1/BaseFont/Helvetica${b ? '-Bold' : ''}/Encoding/WinAnsiEncoding>>`;
    const ob = ['<</Type/Catalog/Pages 2 0 R>>', '<</Type/Pages/Kids[3 0 R]/Count 1>>', `<</Type/Page/Parent 2 0 R/MediaBox[0 0 ${n(L.W * z)} ${n(L.H * z)}]/Contents 4 0 R/Resources<<${tx ? '/Font<</F1 5 0 R/F2 6 0 R>>' : ''}>>>>`, `<</Length ${c.length}>>stream\n${c}\nendstream`].concat(tx ? [f(0), f(1)] : []);
    let s = '%PDF-1.4\n'; const at = ob.map((o, i) => { const v = s.length; s += `${i + 1} 0 obj\n${o}\nendobj\n`; return v; }), xr = s.length;
    return s + `xref\n0 ${ob.length + 1}\n0000000000 65535 f \n${at.map((v) => String(v).padStart(10, '0') + ' 00000 n \n').join('')}trailer\n<</Size ${ob.length + 1}/Root 1 0 R>>\nstartxref\n${xr}\n%%EOF`;
  }
  // 영양정보표 그림: FSANZ 계산기의 표와 같은 모양(가로 282, 줄 높이 31). l: {serves, size: [수, 단위], note, di, rows: [{en, u, per, unit, di}]}
  function nipLabel(l) {
    const di = !!l.di, W = di ? 352 : 282, it = [], t = (s, x, y, o) => it.push(Object.assign({s: String(s), x, y, z: 14}, o)), line = (y) => it.push({d: `M0 ${y}L${W} ${y}`, stroke: LB_C.ink, sw: 1}), c1 = 181, u1 = 188, c2 = di ? 322 : 246, u2 = c2 + 7, cd = 256;
    it.push({d: lbRound(0, 0, W, 1000, 0), fill: '#ffffff'});
    t('NUTRITION INFORMATION', (W - 244.4) / 2, 21, {z: 16, b: 1, tr: 2}); t('Servings per package:', 4, 52); t(l.serves || '-', 150, 52); t('Serving size:', 4, 83); t(l.size ? l.size[0] : '-', 150, 83); if (l.size) t(l.size[1], u1, 83);
    let y = 93; if (l.note) { t(l.note, 4, 106, {z: 11}); y = 114; }
    line(y + 0.5); [['Average', 'Quantity per', 'Serving', 150]].concat(di ? [['% Daily', 'Intake*', '(per serving)', 222]] : [], [['Average', 'Quantity per', '100 g', di ? 290 : 217]]).forEach((h) => h.slice(0, 3).forEach((s, i) => t(s, h[3], y + 15 + i * 14, {z: 11}))); y += 49; line(y + 0.5);
    l.rows.forEach((r, i) => { const b = y + 21 + i * 31; t(r.en, 4, b); [[r.per, c1, u1], [r.unit, c2, u2]].forEach(([v, x, u]) => { t(v == null || v === '' ? '-' : v, x, b, {a: 'r'}); t(r.u, u, b); }); if (di) t(r.di || '-', cd, b, {a: 'r'}); });
    y += l.rows.length * 31; line(y + 0.5); if (di) { t('* Percentage daily intakes are based on an average', 4, y + 16, {z: 11}); t('adult diet of 8 700 kJ.', 4, y + 30, {z: 11}); y += 36; }
    const H = y + 1; it[0].d = lbRound(0, 0, W, H, 0); return {W, H, it};
  }

  /* ---------- 홍콩·대만·사우디 영양성분표 (#/export/customs/label/tools) ----------
     HK: 식품안전센터 Nutrition Label Calculator 와 같은 반올림(toFixed2), 0 처리, 문구, 표 모양. 2026-12-23 도구 결과와 대조
     TW: 包裝食品營養標示應遵行事項(2022-06-23 개정, 2024-07-01 시행)의 0 표시 조건(附表二), 반올림(9점), 양식 1·2
     SA: 식약청 Food Labeling Calculator 와 같은 하루 기준치(나눠서 반올림)와 문구, 순서. 계산기는 넣은 수를 그대로 찍으므로 값은 GSO 2233 표 5 로 맞춤(WTO 에 통보된 최종 초안과 2024 초안의 표 5 가 같음)
     v: 100g당 {kcal, pro, fat, sat, trans, chol, carb, fib, sug, add, na}, 비었으면 null. o: {cb: 'a' 이면 carb 가 식이섬유를 뺀 값, serve, pack, fb: 식이섬유 줄} */
  const GOV_F = {kcal: ['열량', 'kcal'], pro: ['단백질', 'g'], fat: ['지방', 'g'], sat: ['포화지방', 'g'], trans: ['트랜스지방', 'g'], chol: ['콜레스테롤', 'mg'], carb: ['탄수화물', 'g'], fib: ['식이섬유', 'g'], sug: ['당류', 'g'], add: ['첨가당', 'g'], na: ['나트륨', 'mg']};
  const GOV = {
    HK: {row: ['kcal', 'pro', 'fat', 'sat', 'trans', 'carb', 'sug', 'fib', 'na'], sub: ['sat', 'trans', 'sug'], zero: {kcal: 4, pro: 0.5, fat: 0.5, sat: 0.5, trans: 0.3, carb: 0.5, sug: 0.5, fib: 1, na: 5}, dv: {kcal: 2000, pro: 60, fat: 60, sat: 20, carb: 300, fib: 25, na: 2000},
      n: {kcal: ['Energy', '能量'], pro: ['Protein', '蛋白質'], fat: ['Fat, Total', '脂肪總量'], sat: ['Saturated fatty acids', '飽和脂肪酸'], trans: ['Trans fatty acids', '反式脂肪酸'], carb: ['Carbohydrates', '碳水化合物'], sug: ['Sugars', '糖'], fib: ['Dietary Fibre', '膳食纖維'], na: ['Sodium', '鈉']}, u: {kcal: ['kcal', '千卡'], g: ['g', '克'], mg: ['mg', '毫克']}},
    TW: {row: ['kcal', 'pro', 'fat', 'sat', 'trans', 'carb', 'sug', 'fib', 'na'], sub: ['sat', 'trans', 'sug', 'fib'], zero: {kcal: 4, pro: 0.5, fat: 0.5, sat: 0.1, trans: 0.3, carb: 0.5, sug: 0.5, na: 5}, dv: {kcal: 2000, pro: 60, fat: 60, sat: 18, carb: 300, fib: 25, na: 2000},
      n: {kcal: ['熱量'], pro: ['蛋白質'], fat: ['脂肪'], sat: ['飽和脂肪'], trans: ['反式脂肪'], carb: ['碳水化合物'], sug: ['糖'], fib: ['膳食纖維'], na: ['鈉']}, u: {kcal: ['大卡'], g: ['公克'], mg: ['毫克']}},
    SA: {row: ['kcal', 'fat', 'sat', 'trans', 'chol', 'na', 'carb', 'fib', 'sug', 'add', 'pro'], sub: ['sat', 'trans', 'fib', 'sug', 'add'], zero: {}, dv: {kcal: 2000, pro: 50, fat: 70, sat: 20, chol: 300, carb: 260, fib: 28, sug: 90, add: 50, na: 2400},
      n: {kcal: ['السعرات الحرارية'], fat: ['الدهون الكلية'], sat: ['دهون مشبعة'], trans: ['دهون متحولة'], chol: ['كوليسترول'], na: ['صوديوم'], carb: ['الكربوهيدرات الكلية'], fib: ['الألياف الغذائية'], sug: ['سكريات كلية'], add: ['يتضمن', 'سكر مضاف'], pro: ['بروتين']}, u: {kcal: [''], g: ['غرام'], mg: ['ملغرام']}}
  };
  // 1회분 × 횟수가 순중량을 넘지 않게 횟수(serves)는 내림(대만 식약서 설명 자료 15쪽).
  // CFS 의 toFixed2: 소수를 d 자리에서 자르고 다음 숫자가 5 이상이면 올림(7.249999 → 7.2)
  const gvCut = (n, d) => { const [a, b = ''] = (/e/.test(String(n)) ? n.toFixed(12) : String(n)).split('.'), m = 10 ** d; return ((Number(a) * m + Number(b.padEnd(d, '0').slice(0, d) || 0) + (Number(b[d] || 0) >= 5 ? 1 : 0)) / m).toFixed(d); };
  const gvR3 = (n) => Math.round(n * 1000) / 1000;
  // GSO 2233 표 5: 10g 이상은 정수, 그 아래는 0.1g. 나트륨은 1g 이상 0.1g, 그 아래 0.01g 단위. 콜레스테롤은 표에 없어 정수로
  const gvSa = (q, n) => (q === 'kcal' || q === 'chol' ? Math.round(n) : q === 'na' ? (n >= 1000 ? Math.round(n / 100) * 100 : Math.round(n / 10) * 10) : n >= 10 ? Math.round(n) : Number(gvCut(n, 1)));
  function govNums(k, v, o) {
    const g = GOV[k], has = (q) => v[q] != null, r3 = (q) => (has(q) ? gvR3(v[q]) : null), fib = r3('fib'), net = o.cb === 'a';
    const av = !has('carb') ? null : net ? r3('carb') : fib == null ? null : Math.max(0, gvR3(v.carb - fib)), tot = !has('carb') ? null : !net ? r3('carb') : fib == null ? null : gvR3(v.carb + fib);
    const x = {kcal: r3('kcal'), pro: r3('pro'), fat: r3('fat'), sat: r3('sat'), trans: r3('trans'), chol: r3('chol'), carb: k === 'HK' ? av : tot, fib, sug: r3('sug'), add: r3('add'), na: r3('na')};
    const rows = g.row.filter((q) => q !== 'fib' || k === 'SA' || o.fb), auto = x.kcal == null && x.pro != null && x.fat != null && x.carb != null && !(k === 'TW' && o.fb && fib == null);
    // 열량을 비우면: 홍콩은 식이섬유를 뺀 탄수화물 4, 대만은 탄수화물 4(식이섬유를 적으면 그만큼 2), 사우디는 탄수화물 4(GSO 2233 표 1. 식이섬유 값이 따로 없고 표 2 예시의 230kcal 도 이 셈과 맞음)
    if (auto) x.kcal = gvR3(4 * x.pro + 9 * x.fat + 4 * x.carb - (k === 'TW' && o.fb ? 2 * fib : 0));
    const need = rows.filter((q) => x[q] == null && q !== 'kcal' && !(q === 'carb' && has('carb'))); if (x.carb == null && has('carb') && !need.includes('fib')) need.push('fib');
    if (x.kcal == null && !need.length) need.push('kcal');
    const serve = o.serve > 0 ? o.serve : 0, pack = o.pack > 0 ? o.pack : 0, serves = serve && pack ? Math.floor(gvR3(pack / serve) * 10 + 1e-6) / 10 : 0, z = {}, m = Math.max(1, serve / 100), le = (q) => x[q] != null && gvR3(x[q] * m) <= g.zero[q];
    if (k === 'HK') rows.forEach((q) => { z[q] = x[q] != null && (x[q] / 100) * 100 <= g.zero[q]; });
    if (k === 'TW') {
      z.sat = le('sat'); z.trans = le('trans') || (x.fat != null && gvR3(x.fat * m) <= 1); z.sug = le('sug'); z.pro = le('pro'); z.na = le('na'); z.fat = le('fat') && z.sat && z.trans; z.carb = le('carb') && z.sug && !(o.fb && fib > 0);
      z.kcal = le('kcal') && z.pro && z.fat && z.sat && z.trans && z.carb && z.sug;
    }
    if (k === 'SA') {
      const lo = (q, m0) => x[q] != null && x[q] <= m0; z.sat = lo('sat', 0.1); z.trans = lo('trans', 0.1); z.add = lo('add', 0.5); z.fib = lo('fib', 0.5); z.pro = lo('pro', 0.5); z.na = lo('na', 5); z.sug = lo('sug', 0.5) && z.add; z.fat = lo('fat', 0.5) && z.sat && z.trans; z.carb = lo('carb', 0.5) && z.sug && z.fib;
    }
    const int = (q) => q === 'kcal' || q === 'na' || q === 'chol', two = (n) => { const a = Number(gvCut(gvR3(n), 1)); return String(a || !(n > 0) ? a : Number(gvCut(n, 2))); };
    const amt = (q, w) => {
      if (x[q] == null) return null; const n = (x[q] / 100) * w;
      if (k === 'HK') return z[q] ? (int(q) ? '0' : '0.0') : int(q) ? String(Math.round(n)) : gvCut(n, 1);
      if (k === 'TW') return z[q] ? '0' : two(n);
      return z[q] ? '0' : String(gvSa(q, gvR3(n)));
    };
    const pct = (q, w) => {
      if (x[q] == null) return null; if (!g.dv[q]) return ''; if (z[q]) return '0'; const n = (x[q] / 100) * w;
      return k === 'HK' ? gvCut((n / g.dv[q]) * 100, 0) : k === 'TW' ? String(Number(gvCut(gvR3((n / g.dv[q]) * 100), 1))) : String(Math.round((Number(amt(q, w)) / g.dv[q]) * 100));
    };
    const bad = [];
    if (has('fat') && (v.sat || 0) + (v.trans || 0) > v.fat + 0.05) bad.push('포화지방과 트랜스지방의 합이 지방보다 많습니다.');
    if (!net && has('carb') && fib > v.carb) bad.push('식이섬유가 탄수화물보다 많습니다.'); else if (av != null && x.sug > av + 0.05) bad.push('당류가 식이섬유를 뺀 탄수화물보다 많습니다.'); else if (has('carb') && x.sug > v.carb + 0.05) bad.push('당류가 탄수화물보다 많습니다.');
    if (k === 'SA' && has('sug') && x.add > v.sug + 0.05) bad.push('첨가당이 당류보다 많습니다.');
    if ((v.pro || 0) + (v.fat || 0) + (tot != null ? tot : v.carb || 0) > 100.5) bad.push('단백질, 지방, 탄수화물의 합이 100g을 넘습니다.');
    if (serve && pack && serve > pack) bad.push('1회분이 한 봉지보다 많습니다.');
    return {k, x, need, bad, auto, serve, pack, serves, rows: rows.map((q) => ({k: q, sub: g.sub.includes(q), z: !!z[q] && x[q] > 0, a: amt(q, 100), s: serve ? amt(q, serve) : null, pa: pct(q, 100), ps: serve ? pct(q, serve) : null}))};
  }
  // 정부 계산기의 칸 이름과 순서(2026-12-24 에 두 화면에서 확인). 홍콩은 GOV.HK.row 와 순서가 같고, 사우디는 아랍어 화면의 이름(영어 화면도 순서가 같지만 표에 영어 단위와 문구가 섞여 나와 쓰지 않음)
  const GOV_IN = {
    HK: {kcal: 'Energy (kcal)', pro: 'Protein (g)', fat: 'Fat, Total (g)', sat: 'Saturated fatty acids (g)', trans: 'Trans fatty acids (g)', carb: 'Carbohydrates (g)', sug: 'Sugars (g)', fib: 'Dietary Fibre (g)', na: 'Sodium (mg)'},
    SA: [['kcal', 'Calories', 'السعرات الحرارية'], ['pro', 'Protein', 'البروتين'], ['fat', 'Fats', 'الدهون'], ['sat', 'Saturated fatty acids', 'الاحماض الدهنية المشبعة'], ['chol', 'Cholesterol', 'الكوليسترول'], ['carb', 'Carbohydrates', 'الكربوهيدرات'], ['fib', 'Fiber', 'الألياف'], ['sug', 'Total sugars', 'مجموع السكريات'], ['add', 'Added sugar', 'السكر المضاف'], ['na', 'Sodium', 'الصوديوم'], ['trans', 'Trans Fats', 'دهون متحولة']]
  };
  // 정부 계산기에 옮겨 적을 값. put: 써 넣는 칸, set: 고르는 칸. v 는 우리 값이고 t 는 그 칸에 쓸 값(계산기가 받는 자리로 맞춤). v 와 t 가 다르면 fix
  // 홍콩은 반올림을 계산기가 하므로 넣은 값 그대로, 사우디는 넣은 수가 그대로 찍히고 정수만 받으므로 표에 찍힌 값을 정수로
  function govSteps(n, o) {
    const row = (k, en, v, t, x) => Object.assign({k, en, v: String(v), t: String(t), fix: String(v) !== String(t)}, x), pick = (k, en, x) => Object.assign({k, en, pick: true}, x);
    if (n.k === 'HK') {
      const one = n.serves === 1, by = one ? 'Per Package' : 'Per Serving', c1 = o.col !== '3', c2 = o.lin ? o.col === '3' : o.col === '2' || o.col === '3', d1 = (q) => Math.round(q * 10) / 10;
      const set = [pick('lang', {B: 'Both', E: 'English', C: 'Chinese'}[o.lang || 'B']), pick('lin', o.lin ? 'Linear Format' : 'Tabular Format')].concat(c1 ? [pick('per', 'Per 100g')] : [], c2 ? [pick('per', by)] : [], o.nrv && !o.lin ? [pick('nrv', '%Chinese NRV ' + (c2 ? by : 'Per 100g'))] : [], c2 ? [row('serves', 'Serving(s) Per Package', n.serves, n.serves), row('serve', 'Serving Size (g)', n.serve, d1(n.serve))] : [], [pick('round', 'To view in Rounded format')]);
      return {fib: n.rows.some((r) => r.k === 'fib'), put: [row('name', 'Ingredient Name', 'Product', 'Product'), row('amt', 'Ingredient Amount (g)', 100, 100)].concat(n.rows.map((r) => row(r.k, GOV_IN.HK[r.k], n.x[r.k], n.x[r.k]))), set};
    }
    const a = Object.fromEntries(n.rows.map((r) => [r.k, r.a]));
    return {put: [row('no', 'Product reference number', 1, 1, {ar: 'الرقم المرجعي للمنتج'}), row('serves', 'Servings per container', n.serves, Math.floor(n.serves), {ar: 'عدد الحصص في العبوة'}), row('serve', 'Serving size', n.serve, Math.round(n.serve), {ar: 'حجم الحصة'}), pick('per', '100g', {ar: 'الكمية لكل', at: 'Amount per'})].concat(GOV_IN.SA.map(([k, en, ar]) => row(k, en, a[k], Math.round(Number(a[k])), {ar}))), set: []};
  }
  // 표에 찍히는 글자. head: 위 줄, cols: 칸 이름(줄 나눔), body: [영양소, 이름, 칸 값…], foot: 아래 글
  function govText(n, o) {
    const g = GOV[n.k], nil = '-', sv = n.serve ? String(n.serve) : nil, ss = n.serves ? String(n.serves) : nil, u = (q) => g.u[GOV_F[q][1]];
    if (n.k === 'HK') {
      const L = o.lang || 'B', j = (a, sep) => (L === 'E' ? a[0] : L === 'C' ? a[1] : a[0] + (sep || ' / ') + a[1]), one = n.serves === 1, by = one ? ['Per Package', '每包裝'] : ['Per Serving', '每食用分量'], h = (a) => (L === 'B' ? [`${a[0]} /`, a[1]] : [j(a)]), nr = (a) => (L === 'C' ? [] : ['%Chinese NRV', a[0] + (L === 'B' ? ' /' : '')]).concat(L === 'E' ? [] : [a[1] + '的', '中國營養素參考值', '百分比']);
      const H = ['Per 100 g', '每 100 克'], c1 = o.col !== '3', c2 = o.col === '2' || o.col === '3', am = (r, q) => `${r[q] == null ? nil : r[q]} ${j(u(r.k))}`, cols = [], cell = [];
      if (c1) { cols.push(h(H)); cell.push((r) => am(r, 'a')); } if (c2) { cols.push(h(by)); cell.push((r) => am(r, 's')); } if (o.nrv && !o.lin) { cols.push(nr(c2 ? by : H)); cell.push((r) => { const p = c2 ? r.ps : r.pa; return p === '' ? '--' : p == null ? nil : p + '%'; }); }
      const sp = [`${j(['Serving(s) Per Package', '每包裝所含食用分量數目'], '/')}: ${ss}`, `${j(['Serving Size', '食用分量'], '/')}: ${sv} ${j(['g', '克'], '/')}`];
      return {title: L === 'B' ? 'Nutrition Information 營養資料' : j(['Nutrition Information', '營養資料']), head: c2 ? sp : [], cols, body: n.rows.map((r) => [r.k, j(g.n[r.k])].concat(cell.map((f) => f(r)))), foot: [], unit: c1 ? j(H) : j(by), note: c1 ? '' : one ? j(['(1 Serving Per Package)', '(每包裝含 1 食用分量)']) : `(${sp.join('; ')})`};
    }
    if (n.k === 'TW') {
      const two = o.fm === '2', am = (r, q) => `${r[q] == null ? nil : r[q]} ${u(r.k)[0]}`;
      return {title: '營養標示', head: [`每一份量 ${sv} 公克`, `本包裝含 ${ss} 份`], cols: [['每份'], [two ? '每日參考值百分比' : '每100公克']], body: n.rows.map((r) => [r.k, g.n[r.k][0], am(r, 's'), two ? (r.ps === '' ? '＊' : r.ps == null ? nil : r.ps + '%') : am(r, 'a')]),
        foot: two ? ['＊參考值未訂定'].concat(`每日參考值：熱量2000大卡、蛋白質60公克、脂肪60公克、飽和脂肪18公克、碳水化合物300公克、${o.fb ? '膳食纖維25公克、' : ''}鈉2000毫克`) : []};
    }
    const am = (r) => (r.a == null ? nil : r.a);
    return {title: 'حقائق تغذوية', head: [`عدد الحصص في العبوة ${ss}`, 'حجم الحصة', `${sv}~غرام`, 'الكمية لكل 100~غرام', '* نسبة الاحتياج اليومي %'], cols: [], body: n.rows.map((r) => [r.k, g.n[r.k][0], r.k === 'kcal' ? am(r) : `${am(r)} ${u(r.k)[0]}${r.k === 'add' ? ' ' + g.n.add[1] : ''}`, r.k === 'kcal' || r.pa === '' ? '' : r.pa == null ? nil : '%' + r.pa]), foot: ['* تدل نسبة الاحتياج اليومي على المغذيات في الحصة الواحدة مبنية على نظام غذائي محتوي على 2000 سعرة حرارية .']};
  }
  // 윤곽선 글자로 그리는 붓. F: assets/label/nip-font.json
  function gvPen(F) {
    const it = [], g = (c, b) => F[b ? 'b' : 'r'][c] || F[b ? 'b' : 'r']['?'], w = (s, z, b) => ([...String(s)].reduce((t, c) => t + g(c, b)[0], 0) * z) / F.upm, put = (v, x, y, z, c) => { if (v[1]) it.push({d: v[1], x: nipR2(x), y: nipR2(y), k: z / F.upm, fill: c || LB_C.ink}); };
    const t = (s, x, y, z, q) => { const p = q || {}; let X = p.a === 'r' ? x - w(s, z, p.b) : p.a === 'c' ? x - w(s, z, p.b) / 2 : x; [...String(s)].forEach((c) => { const v = g(c, p.b); put(v, X, y, z, p.c); X += (v[0] * z) / F.upm; }); return X; };
    // 아랍어: 띄어 쓴 조각을 오른쪽부터 놓음. '~' 는 띄지 않고 붙임
    const run = (s, z, b) => { const l = []; let W = 0; String(s).split(' ').forEach((q, i) => { if (i) W += w(' ', z, b); q.split('~').forEach((p) => { const a = F[b ? 'b' : 'r'][p], n = a && p.length > 1 ? (a[0] * z) / F.upm : w(p, z, b); W += n; l.push([p, W, a && p.length > 1 ? a : null]); }); }); return {l, W}; };
    const ar = (s, x, y, z, q) => { const p = q || {}, r = run(s, z, p.b), X = p.a === 'l' ? x + r.W : p.a === 'c' ? x + r.W / 2 : x; r.l.forEach(([c, d, a]) => { if (a) put(a, X - d, y, z, p.c); else t(c, X - d, y, z, p); }); return X - r.W; };
    return {it, w, t, ar, aw: (s, z, b) => run(s, z, b).W, box: (x, y, W, H, c) => it.push({d: lbRound(x, y, W, H, 0), fill: c || LB_C.ink})};
  }
  const GV_TEAL = '#006666', GV_GREY = '#333333';
  function govLabel(n, o, F) {
    const p = gvPen(F), T = govText(n, o), at = {}, bg = {d: '', fill: '#ffffff'}; p.it.push(bg); let W = 0, y = 0;
    const done = (scale) => { bg.d = lbRound(0, 0, W, y, 0); return {W: Math.round(W), H: Math.round(y), it: p.it, at, scale, text: T}; };
    const frame = (s, H) => { p.box(0, 0, W, s); p.box(0, H - s, W, s); p.box(0, 0, s, H); p.box(W - s, 0, s, H); };
    // 글을 폭에 맞춰 나눔. cjk: 글자마다 나누되 숫자와 닫는 문장부호는 앞 글자에 붙임
    const wrap = (s, width, z, cjk, first) => { const tk = cjk ? s.match(/[\d.]+[％%]?|[^\d]/g).reduce((a, c) => { if (a.length && /^[，、。：）；]/.test(c)) a[a.length - 1] += c; else if (a.length && /（$/.test(a[a.length - 1])) a[a.length - 1] += c; else a.push(c); return a; }, []) : s.split(' '), sp = cjk ? 0 : p.w(' ', z), out = [[]]; let x = first || 0; tk.forEach((c) => { const q = p.w(c, z); if (x + q > width && out[out.length - 1].length) { out.push([]); x = 0; } out[out.length - 1].push(c); x += q + sp; }); return out; };
    if (n.k === 'HK' && o.lin) {
      W = 400; const z = 13.3, ln = 22, X = 7; let x = p.t(T.title, X, 26, 16, {b: 1, c: GV_TEAL}) + 16; at.title = 20; let yy = 26;
      if (x + p.w(T.unit, 14, 0) > W - X) { x = X; yy += ln; } p.t(T.unit, x, yy, 14, {c: GV_GREY}); at.unit = yy - 5;
      if (T.note) wrap(T.note, W - 2 * X, 12).forEach((q) => { yy += 18; p.t(q.join(' '), X, yy, 12, {c: GV_GREY}); });
      const l = wrap(T.body.map((r) => `${r[1]} ${r[2]}`).join(', '), W - 2 * X, z); l.forEach((q, i) => { yy += ln; if (!i) at.body = yy - 5; const free = W - 2 * X - q.reduce((s, c) => s + p.w(c, z), 0), gap = i < l.length - 1 && q.length > 1 ? free / (q.length - 1) : p.w(' ', z); let q0 = X; q.forEach((c) => { p.t(c, q0, yy, z, {c: GV_GREY}); q0 += p.w(c, z) + gap; }); });
      y = yy + 9; frame(1, y); return done(0.55);
    }
    if (n.k === 'HK') {
      const z = 16, ind = (r) => (GOV.HK.sub.includes(r[0]) ? 10 : 0), c0 = Math.max(...T.body.map((r) => p.w(r[1], z) + ind(r))) + 20, cw = T.cols.map((c, i) => Math.max(...c.map((s) => p.w(s, z)), ...T.body.map((r) => p.w(r[i + 2], z))) + 20), sum = c0 + cw.reduce((a, b) => a + b, 0);
      W = Math.ceil(Math.max(sum, p.w(T.title, 19.2, 1) + 40, ...T.head.map((s) => p.w(s, z, 1) + 10)) + 20); const ex = W - 20 - sum, rx = cw.map((_, i) => 10 + c0 + ex + cw.slice(0, i + 1).reduce((a, b) => a + b, 0) - 10);
      p.t(T.title, W / 2, 26, 19.2, {b: 1, a: 'c', c: GV_TEAL}); at.title = 20; p.box(0, 38, W, 5); y = 43;
      if (T.head.length) { T.head.forEach((s, i) => p.t(s, 10, y + 21 + i * 23, z, {b: 1, c: GV_GREY})); at.head = y + 28; y += 56; p.box(0, y, W, 2); y += 2; }
      y += 2; const hn = Math.max(...T.cols.map((c) => c.length)); T.cols.forEach((c, i) => c.forEach((s, j) => p.t(s, rx[i], y + 19 + j * 23, z, {a: 'r', c: GV_GREY}))); at.cols = y + (hn * 23) / 2; at.colx = rx; y += hn * 23 + 2; p.box(10, y, W - 20, 1); y += 1;
      T.body.forEach((r, i) => { p.t(r[1], 20 + ind(r), y + 19, z, {c: GV_GREY}); r.slice(2).forEach((s, j) => p.t(s, rx[j], y + 19, z, {a: 'r', c: GV_GREY})); at[r[0]] = y + 13.5; y += 27; if (!(T.body[i + 1] && ind(T.body[i + 1]))) { p.box(10, y, W - 20, 1); y += 1; } });
      y += 33; frame(1, y); return done(0.5);
    }
    if (n.k === 'TW' && o.lin) {
      W = 400; const z = 14, X = 9, two = o.fm === '2'; p.t(T.title, W / 2, 24, 16, {b: 1, a: 'c'}); at.title = 18; y = 24;
      const s = `${T.head[0].replace(/ /g, '')}，${T.head[1].replace(/ /g, '')}。每份（${two ? '每日參考值百分比' : '每100公克'}）：${T.body.map((r) => `${r[1]}${r[2].replace(' ', '')}（${r[3].replace(' ', '').replace('%', '％')}）`).join('、')}。${two ? '＊參考值未訂定' : ''}`;
      wrap(s, W - 2 * X, z, true).forEach((q, i) => { y += 21; if (!i) at.head = y - 5; p.t(q.join(''), X, y, z); }); at.body = y - 26; y += 11; frame(1, y); const L = done(0.5); L.line = s; return L;
    }
    if (n.k === 'TW') {
      const z = 16, ind = (r) => (GOV.TW.sub.includes(r[0]) ? 16 : 0), c0 = Math.max(...T.body.map((r) => p.w(r[1], z) + ind(r))) + 30, cw = T.cols.map((c, i) => Math.max(p.w(c[0], z), ...T.body.map((r) => p.w(r[i + 2], z))) + 24);
      W = Math.ceil(Math.max(300, c0 + cw[0] + cw[1])); const rest = (W - c0 - cw[0] - cw[1]) / 2, rx = [c0 + rest / 2 + cw[0] / 2, W - rest / 2 - cw[1] / 2];
      [...T.title].forEach((c, i) => p.t(c, W / 2 + (i - 1.5) * 26, 25, 17, {a: 'c'})); at.title = 20; p.box(0, 37, W, 1); T.head.forEach((s, i) => p.t(s, 12, 59 + i * 23, z)); at.head = 65; p.box(0, 92, W, 1);
      T.cols.forEach((c, i) => p.t(c[0], rx[i], 114, z, {a: 'c'})); at.cols = 108; p.box(0, 123, W, 1); y = 127; T.body.forEach((r) => { p.t(r[1], 12 + ind(r), y + 18, z); p.t(r[2], rx[0], y + 18, z, {a: 'c'}); p.t(r[3], rx[1], y + 18, z, {a: 'c'}); at[r[0]] = y + 12.5; y += 25; });
      y += 5; frame(1, y); if (T.foot.length) { y += 4; T.foot.forEach((s, i) => wrap(s, W - 4, 13, true).forEach((q) => { y += 18; if (!i) at.foot = y - 4; p.t(q.join(''), 2, y, 13); })); y += 6; } return done(0.5);
    }
    // 사우디: 오른쪽에서 왼쪽으로. o.tall 이면 정부 도구 화면과 같은 줄 간격
    W = 350; const tall = !!o.tall, h = tall ? 47 : 25, z = 12, R = W - 6, X = 6, dn = (q) => (tall ? q[1] : q[0]), cal = T.body[0]; let q = dn([37, 42]);
    p.ar(T.title, W / 2, q - 11, 25, {b: 1, a: 'c'}); at.title = q / 2; p.box(0, q, W, 1); let b = q + dn([19, 27]); p.ar(T.head[0], R, b, z, {b: 1}); at.head = b - 4; b += dn([27, 64]); p.ar(T.head[1], R, b, 22, {b: 1}); p.ar(T.head[2], X, b, 22, {b: 1, a: 'l'}); at.size = b - 7;
    q = b + dn([11, 36]); p.box(0, q, W, 3); b = q + dn([19, 31]); p.ar(T.head[3], R, b, z, {b: 1}); at.cols = b - 4; b += dn([33, 84]); p.ar(cal[1], R, b, 32, {b: 1}); p.t(cal[2], X, b, 32, {b: 1}); at.kcal = b - 11; q = b + dn([13, 46]); p.box(0, q, W, 2);
    y = q + 2; p.ar(T.head[4], X + 6, y + h / 2 + 4, z, {b: 1, a: 'l'}); at.pct = y + h / 2; y += h;
    T.body.slice(1).forEach((r) => { p.box(0, y, W, 1); const s = GOV.SA.sub.includes(r[0]), v = p.ar(r[1], R - (s ? 20 : 0), y + h / 2 + 4.5, z, {b: !s}); p.ar(r[2], v - p.w(' ', z), y + h / 2 + 4.5, z); if (r[3]) p.t(r[3], X, y + h / 2 + 4.5, z); at[r[0]] = y + h / 2; y += h; });
    p.box(0, y, W, 3); y += 7; const fl = [[]]; T.foot[0].split(' ').forEach((c) => { const l = fl[fl.length - 1]; if (l.length && p.aw(l.concat(c).join(' '), z) > W - 14) fl.push([c]); else l.push(c); }); fl.forEach((l, i) => { y += 17; if (!i) at.foot = y; p.ar(l.join(' '), R, y, z); }); y += 11; frame(2, y); return done(0.6);
  }

  /* ---------- 호주 원산지 라벨 (외국에서 만들고 포장한 식품) ----------
     근거: Country of Origin Food Labelling Information Standard 2016 15·16·26조, 스타일 가이드 v2.1, business.gov.au 원산지 도구가 내주는 그림의 치수(2026-12-22)
     호주에서 만들거나 포장한 식품(캥거루 로고)은 다루지 않음. 문구 {c} 나라, {a} 나라 형용사, {f} 식품 종류, {v} 고르는 말, {c2} {c3} 다른 나라, {p} 비율 */
  const ORIGIN = {
    one: [['made', '{v} {c}', ['Made in', 'Grown in', 'Produced in']], ['prod', '{v} {c}', ['Product of', 'Produce of']], ['kind', '{a} {f}'], ['adj', '{a} {v}', ['made', 'grown', 'produced', 'product']]],
    many: [['imp', 'Packed in {c} from imported ingredients'], ['pmul', 'Packed in {c} from multiple origins'], ['mul', '{v} multiple origins', ['Made in', 'Grown in', 'Produced in']], ['two', '{v} {c} and {c2}', ['Made in', 'Grown in', 'Produced in']], ['ptwo', 'Packed in {c} with ingredients from {c2} and {c3}'], ['pone', 'Packed in {c} from {c2} and imported ingredients'], ['fwith', '{f} with ingredients from {c} and {c2}']],
    oneAu: [['made', '{v} in {c} from {p} Australian ingredients', ['Made', 'Packed']], ['adj', '{a} made from {p} Australian ingredients'], ['kind', '{a} {f} from {p} Australian ingredients']],
    oneFull: [['made', 'Made in {c} from {p} Australian ingredients']],
    manyAu: [['pack', 'Packed in {c} from {p} Australian ingredients']]
  };
  // au: 호주 원료 비율(%). mark: 막대 표시를 쓸지. 막대는 호주 원료가 있을 때만 쓸 수 있음(26·29조)
  const originForms = (many, au, mark) => (mark && au > 0 ? (many ? ORIGIN.manyAu : au >= 100 ? ORIGIN.oneFull : ORIGIN.oneAu) : many ? ORIGIN.many : ORIGIN.one);
  const originPct = (au) => (au >= 100 ? '100%' : au < 10 ? 'less than 10%' : `at least ${Math.floor(au + 1e-9)}%`);
  // 막대: 10% 단위로 내려 채우고, 10% 미만은 5%, 95~99% 는 95%
  const originBar = (au) => (au >= 100 ? 100 : au >= 95 ? 95 : au < 10 ? 5 : Math.floor((au + 1e-9) / 10) * 10);
  function originText(t, x) { const m = String(t).replace(/\{(\w+)\}/g, (_, k) => String(x[k] || '').trim()).replace(/\s+/g, ' ').trim(); return m && x.w && /Australian ingredients$/.test(m) ? `${m} with ${String(x.w).trim()}` : m; }
  // 정부 도구가 만든 원본 파일(assets/label/cool/<이름>.png·pdf). 글자 하나까지 같은 문구만. land: 가로형(막대가 있을 때만)
  const ORIGIN_GOV = {'Made in South Korea': 'made', 'Produced in South Korea': 'produced', 'Grown in South Korea': 'grown', 'Product of South Korea': 'product', 'Produce of South Korea': 'produce', 'Packed in South Korea from imported ingredients': 'imported', 'Packed in South Korea from multiple origins': 'multiple'};
  ['pancake mix', 'frying mix', 'tempura mix', 'fried chicken mix', 'kimchi pancake mix', 'kimchi'].forEach((f) => { ORIGIN_GOV['Korean ' + f] = 'kind-' + f.replace(/ /g, '-'); });
  function originGov(text, land) {
    const m = /^(Made|Packed) in South Korea from (?:at least ([1-9]\d)%|(100)%|(less than 10)%) Australian ingredients$/.exec(text);
    return m ? (m[1] === 'Packed' ? 'k' : '') + (land ? 'l' : 'p') + (m[2] || m[3] || '9') : land ? '' : ORIGIN_GOV[text] || '';
  }
  // 원본이 없는 문구의 모양 미리보기. o: {au: 막대 비율 또는 null, land: 가로형}, F: assets/label/origin-font.json
  function originLabel(text, o, F) {
    const cap = 26.5, max1 = 233, base = cap / F.cap, tr = 0.01 * F.upm, bar = o.au != null, LH = 45.67, adv = (s) => [...s].reduce((t, c) => t + (F.g[c] || F.g['?'])[0] + tr, -tr) * base, words = String(text).split(/\s+/).filter(Boolean);
    const col = LB_C.green, bd = bar ? col : LB_C.ink, it = []; let lines = [], k = 1;
    if (o.land) { // 가로형: 세 줄까지, 가장 긴 줄이 가장 짧아지게
      const n = Math.min(bar ? 3 : words.length > 4 ? 2 : 1, words.length); let best = null;
      const go = (i, left, a) => { if (left === 1) { const l = a.concat([words.slice(i).join(' ')]), w = Math.max(...l.map(adv)); if (!best || w < best.w - 0.01) best = {w, l}; return; } for (let j = i + 1; j <= words.length - left + 1; j++) go(j, left - 1, a.concat([words.slice(i, j).join(' ')])); };
      if (words.length) go(0, n, []); lines = best ? best.l : [];
    } else { k = Math.min(1, max1 / Math.max(1, ...words.map(adv))); words.forEach((w) => { const n = lines.length ? lines[lines.length - 1] + ' ' + w : w; if (lines.length && adv(n) * k <= max1) lines[lines.length - 1] = n; else lines.push(w); }); }
    const max = Math.max(0, ...lines.map(adv)), x0 = bar ? 142 : 24, W = o.land ? Math.round(x0 + max + (bar ? 28 : 24)) : 255, H = o.land && bar ? 156 : Math.round((bar && !o.land ? 131 : 31.6) + LH * lines.length);
    it.push({d: lbRound(3.5, 3.5, W - 7, H - 7, bar ? 10 : 0), fill: '#ffffff', stroke: bd, sw: 7});
    if (bar) {
      const [x, y, w, h, s, r] = o.land ? [27.6, 58.6, 92.4, 39.8, 3.2, 2.5] : [41.5, 28.5, 173, 68.5, 5, 5], fill = originBar(o.au) / 100;
      it.push({d: lbRound(x, y, w, h, r), fill: '#ffffff'}, {d: `M${x} ${y}L${x + w * fill} ${y}L${x + w * fill} ${y + h}L${x} ${y + h}Z`, fill: LB_C.gold});
      [1, 2, 3, 4].forEach((n) => it.push({d: `M${x + (w * n) / 5} ${y + h * 0.6}L${x + (w * n) / 5} ${y + h}`, stroke: col, sw: s})); it.push({d: lbRound(x, y, w, h, r), stroke: col, sw: s});
    }
    const y0 = o.land && bar ? 42.5 + (3 - lines.length) * LH / 2 : bar ? 149.7 : 49.7;
    lines.forEach((s, n) => { let x = o.land ? x0 : (W - adv(s) * k) / 2; [...s].forEach((c) => { const g = F.g[c] || F.g['?']; if (g[1]) it.push({d: g[1], x: Math.round(x * 100) / 100, y: Math.round((y0 + n * LH) * 100) / 100, k: base * k, fill: LB_C.ink}); x += (g[0] + tr) * base * k; }); });
    return {W, H, it, lines};
  }

  /* ---------- 호주 수입검사 불합격 (DAFF Imported Food Inspection Scheme, data.gov.au, CC BY 4.0) ----------
     달마다 나오는 CSV 는 칸 이름과 순서가 13가지라 자리로 읽지 않고 내용으로 알아봄(날짜 칸을 찾고 그 뒤로 제품·나라·제조사, 기준이 나오기 전까지가 이유).
     이유는 물질 이름을 찾아 우리말로. 못 찾으면 원문 그대로. 원문의 오타(나라 이름 등)는 나라 코드로만 바로잡음
     묶음(g) 순서는 IF_G, 품목(k)은 IF_CAT 의 첫 칸. 지난 자료는 tools/build-ifis.js 가 assets/label/ifis.json 으로 만듦 */
  const IF_G = ['병원균·위생', '잔류농약', '비타민·무기질', '식품첨가물', '중금속·독소', '금지 식물·새 원료', '수의약품', '그 밖'];
  const IF_STD = {'1.3.1': ['식품첨가물', 'F2015L00396'], '1.3.2': ['비타민·무기질', 'F2015L00400'], '1.4.1': ['오염물질·자연독소', 'F2015L00408'], '1.4.2': ['농약·동물약품', 'F2015L00415'], '1.4.4': ['금지·제한 식물', 'F2015L00416'], '1.5.1': ['새로운 식품', 'F2015L00403'], '1.5.3': ['방사선 조사', 'F2015L00406'], '1.6.1': ['미생물 기준', 'F2015L00411'], '2.6.4': ['카페인 음료', 'F2015L00467'], '2.8.2': ['꿀', 'F2015L00407'], '2.9.3': ['식사대용·보충 식품', 'F2015L00419'], '2.9.4': ['운동 보충 식품', 'F2015L00421']};
  const IF_W = [
    ['살모넬라', 0, /salmonel/i], ['리스테리아', 0, /listeria/i], ['대장균', 0, /\be\.? ?coli\b|escherichia/i], ['일반세균수', 0, /plate count/i], ['바실루스 세레우스', 0, /bac+il+[iu]s cereus/i], ['비브리오', 0, /vibrio/i], ['포도상구균', 0, /staphylo/i], ['곰팡이', 0, /\bmou?ld\b|fungi/i], ['크로노박터', 0, /cronobacter/i],
    ['엔로플록사신', 6, /enrofloxacin/i], ['시프로플록사신', 6, /ciprofloxacin/i], ['오플록사신', 6, /\bofloxacin/i], ['레보플록사신', 6, /levoflox/i], ['니트로푸란', 6, /nitrofur/i], ['말라카이트그린', 6, /malachite/i], ['클로람페니콜', 6, /chloramphenicol/i], ['플루메퀸', 6, /flumequin/i], ['플루오로퀴놀론계', 6, /moxifloxacin|sarafloxacin/i], ['푸라졸리돈', 6, /furazolidone/i],
    ['아플라톡신', 4, /aflatoxin/i], ['시안화수소', 4, /hydrocyanic/i], ['히스타민', 4, /histamine/i], ['납', 4, /\blead\b/i], ['무기비소', 4, /inorganic arsenic/i], ['비소', 4, /(?:^|[^c] )arsenic/i], ['카드뮴', 4, /cadmium/i], ['수은', 4, /mercury/i], ['마비성 패류독소', 4, /paralytic/i],
    ['빈랑', 5, /areca|betel/i], ['고사리', 5, /pteridium|bracken|fernbrake/i], ['알로카시아', 5, /alocasia/i], ['세인트존스워트', 5, /john'?s? ?wort|hypericum/i], ['피마자', 5, /ricinus|castor/i], ['하르말라', 5, /peganum/i], ['승인 안 된 새 원료', 5, /novel food/i],
    ['에리스로신(적색 색소)', 3, /erythrosine/i], ['안식향산', 3, /benzo(ate|ic)/i], ['홍국 색소', 3, /monascus/i], ['잇꽃 색소', 3, /carthamus|safflower/i], ['치자 색소', 3, /gardenia/i], ['리톨 루빈 색소', 3, /lithol/i], ['특허청색 V', 3, /patented? blue/i], ['안나토 색소', 3, /annatto/i], ['산화방지제 BHT', 3, /\bbht\b/i], ['카페인', 3, /caffeine/i], ['테아닌', 3, /theanine/i], ['적색 색소', 3, /red colou?r/i], ['멜라토닌', 3, /melatonin/i], ['시네프린', 3, /synephrine/i],
    ['나이아신(B3)', 2, /niacin/i], ['판토텐산(B5)', 2, /pantothen/i], ['엽산(B9)', 2, /folic|folate/i], ['비오틴(B7)', 2, /biotin/i], ['콜린', 2, /choline/i], ['비타민 A', 2, /retin(ol|yl)/i], ['비타민 B1', 2, /thiamine?/i], ['비타민 B2', 2, /riboflavin/i], ['칼슘', 2, /calcium (?!d?-? ?pantoth)|\bcalcium$/i], ['철', 2, /\biron\b|ferric|ferrous/i], ['아연', 2, /\bzinc\b/i], ['구리', 2, /\bcopper\b/i], ['셀레늄', 2, /selenium/i], ['망간', 2, /manganese/i], ['마그네슘', 2, /magnesium/i], ['인', 2, /phosphorus/i], ['크롬', 2, /chromium/i],
    ['BSE(소해면상뇌증) 증명서', 7, /\bbse\b/i], ['크레아틴', 7, /creatine/i], ['수입할 수 없는 제품', 7, /non[- ]permitted import/i], ['식품안전 증명서', 7, /food safety management/i], ['우유 표시 빠짐', 7, /undeclared milk/i], ['가짜 꿀', 7, /artificial honey|blended|adulterat/i], ['꿀의 당 함량', 7, /reducing sugar/i], ['허용 안 된 방사선 조사', 7, /irradiat/i], ['먹기에 부적합', 7, /unfit|insects? present|foreign object|not suitable for|infest|non-?food grade/i]
  ];
  const IF_E = {120: '코치닐 색소', 123: '아마란스(적색 색소)', 127: '에리스로신(적색 색소)', 131: '특허청색 V', '160b': '안나토 색소', 165: '치자 색소', 210: '안식향산', 211: '안식향산'}, IF_B = {B3: '나이아신(B3)', B5: '판토텐산(B5)', B7: '비오틴(B7)', B9: '엽산(B9)'};
  const IF_P = {chlorpyrifos: '클로르피리포스', cyhalothrin: '시할로트린', carbendazim: '카벤다짐', difenoconazole: '디페노코나졸', cypermethrin: '사이퍼메트린', profenofos: '프로페노포스', acephate: '아세페이트', procymidone: '프로사이미돈', tebuconazole: '테부코나졸', permethrin: '퍼메트린', thiamethoxam: '티아메톡삼', propargite: '프로파자이트', dimethoate: '디메토에이트', hexaconazole: '헥사코나졸', pyraclostrobin: '피라클로스트로빈', methamidophos: '메타미도포스', iprodione: '이프로디온', fipronil: '피프로닐', bifenthrin: '비펜트린', metalaxyl: '메탈락실', thiabendazole: '티아벤다졸', azoxystrobin: '아족시스트로빈', paclobutrazol: '파클로부트라졸', propiconazole: '프로피코나졸', monocrotophos: '모노크로토포스', fenvalerate: '펜발레레이트', deltamethrin: '델타메트린', imidacloprid: '이미다클로프리드', acetamiprid: '아세타미프리드', 'pirimiphos-methyl': '피리미포스메틸', hexythiazox: '헥시티아족스'};
  const IF_CAT = [
    ['nut', '견과·씨앗', /peanut|pistachio|almond|cashew|walnut|hazelnut|pecan|macadamia|kernel|\bnuts?\b|sesame seed|sunflower seed|melon seed/i],
    ['sea', '해조류', /kelp|seaweed|kombu|konbu|hijiki|sea tangle|\bnori\b|laver|wakame|\bkombu|fucus|bladderwrack|dulse|varech/i],
    ['kimchi', '김치·절임', /kimchi|pickle|preserved|fermented|sauerkraut|marinated/i],
    ['mix', '밀가루·믹스', /flour|batter|pre-?mix|pancake|bread ?crumb|panko|tempura|frying mix|coating|starch|semolina|\bdough|baking|(cake|bread|muffin|falafel|dessert|pudding) mix|\batta\b|besan/i],
    ['noodle', '면류', /noodle|vermicelli|ramen|udon|soba|pasta|spaghetti|macaroni/i],
    ['drink', '음료·차', /drink|juice|soda|\btea\b|coffee|beverage|soy ?milk|rice milk|cordial|concentrate|water\b|energy shot|cocoa/i],
    ['fish', '수산물', /fish|prawn|shrimp|crab|squid|octopus|cuttle|clam|cockle|mussel|oyster|scallop|abalone|shell meat|roe\b|tuna|mackerel|sardine|anchov|saury|salmon|barramundi|basa|tilapia|eel|croaker|seafood|surimi|herring|bonito|pangasius|pomfret/i],
    ['sauce', '양념·소스', /sauce|paste|seasoning|curry|marinade|dressing|stock|bouillon|\bsoup|stew|gravy|vinegar|chutney|sambal|condiment|dip\b/i],
    ['spice', '향신료', /pepper|chilli|chili|paprika|cumin|turmeric|spice|masala|cinnamon|clove|cardamom|coriander|fenugreek|curry leaves|oregano|nutmeg|ginger|mustard/i],
    ['snack', '과자·간식', /biscuit|cookie|cracker|candy|jelly|gum\b|chocolate|snack|chip|crisp|lolli|sweet|confection|bar\b|cake|wafer|marshmallow|dessert|pudding|ice cream|cereal|bread|bun\b|puff/i],
    ['dairy', '유제품·고기', /cheese|milk|yoghurt|yogurt|butter|cream|meat|beef|chicken|pork|sausage|ham\b|salami|egg/i],
    ['supp', '건강식품', /supplement|protein|sports|capsule|tablet|vitamin|ginseng|powdered? extract|formulated|meal replacement|honey/i],
    ['veg', '채소·과일·콩', /./]
  ];
  // 한국산과 자주 나오는 제품의 우리말 이름. 앞에서부터 맞는 것 하나
  const IF_KO = [[/cut sea tangle|cut kelp/i, '자른 다시마'], [/kelp powder/i, '다시마 가루'], [/sea tangle|dried kelp|kelp|kombu/i, '다시마'], [/hijiki/i, '톳'], [/dried seaweed/i, '건조 해조류'], [/roasted seaweed|laver|nori/i, '김'], [/seaweed/i, '해조류'], [/boiled bracken|bracken|fernbrake/i, '고사리'], [/(cooked|spicy|frozen).*(ark ?shell)|ark ?shell/i, '꼬막살'], [/cockle/i, '꼬막'], [/baby clam/i, '바지락살 양념'], [/dried oyster/i, '건굴'], [/seasoned crab/i, '양념 게 튀김'], [/pollock roe/i, '양념 명란'], [/salted mackerel/i, '간고등어'], [/saury/i, '꽁치'], [/squid dumpling/i, '오징어 만두'], [/canned yellow peach/i, '황도 통조림'], [/white peach/i, '백도 통조림'], [/rice milk/i, '쌀 음료'], [/soy ?milk/i, '두유'], [/lemon soft drink/i, '레몬 탄산음료'], [/fruit drink/i, '과일 음료'], [/passion fruit concentrate/i, '패션프루트 농축액'], [/red ginseng tea/i, '홍삼차'], [/calorie (balance )?bar/i, '열량 바'], [/fruit jam/i, '과일잼'], [/^jelly/i, '젤리'], [/coconut biscuit/i, '코코넛 비스킷'], [/^biscuit/i, '비스킷'], [/plum & peach candy/i, '자두·복숭아 사탕'], [/rice noodle soup/i, '쌀국수 컵(매운맛)'], [/sesame stew/i, '들깨탕'], [/perilla stew/i, '버섯 들깨탕'], [/enoki/i, '팽이버섯'],
    [/(wheat|wheaten|gluten).*flour|^flour\b/i, '밀가루'], [/rice flour/i, '쌀가루'], [/(corn|maize) ?flour/i, '옥수수 가루'], [/cassava flour/i, '카사바 가루'], [/instant noodle/i, '즉석면'], [/chilli powder|chili powder/i, '고춧가루'], [/chilli sauce|chili sauce/i, '칠리소스'], [/dried chilli|dried chili|whole chilli/i, '건고추'], [/fermented bean ?curd|bean curd/i, '발효 두부'], [/kimchi/i, '김치'], [/bread ?crumb|panko/i, '빵가루'], [/tempura/i, '튀김가루'], [/soy(a)? sauce/i, '간장'], [/black pepper/i, '후추'], [/peanut/i, '땅콩'], [/pistachio/i, '피스타치오'], [/tuna/i, '참치'], [/prawn|shrimp/i, '새우']];
  const ifCsv = (t) => { const out = []; let r = [], c = '', q = false; for (let i = 0; i < t.length; i++) { const h = t[i]; if (q) { if (h === '"') { if (t[i + 1] === '"') { c += '"'; i++; } else q = false; } else c += h; } else if (h === '"') q = true; else if (h === ',') { r.push(c); c = ''; } else if (h === '\n') { r.push(c); out.push(r); r = []; c = ''; } else if (h !== '\r') c += h; } if (c || r.length) { r.push(c); out.push(r); } return out; };
  const ifDay = (s) => { let m = /^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4}|\d{2})$/.exec(s); if (m) return Number(m[2]) > 12 ? '' : `${m[3].length === 2 ? '20' + m[3] : m[3]}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}`; m = /^(4\d{4})$/.exec(s); return m ? new Date(Date.UTC(1899, 11, 30) + Number(m[1]) * 864e5).toISOString().slice(0, 10) : ''; };
  const ifLand = (s) => (/korea/i.test(s) ? 'KR' : /\biran\b/i.test(s) ? 'IR' : /tanzania/i.test(s) ? 'TZ' : /syria/i.test(s) ? 'SY' : /e[gq]ypt/i.test(s) ? 'EG' : /phil+ip/i.test(s) ? 'PH' : /unite. king/i.test(s) ? 'GB' : /south af/i.test(s) ? 'ZA' : /bosnia/i.test(s) ? 'BA' : ktCountry(s));
  const IF_REF = /^\W*(FSC|FSANZ|IFCA|Schedule \d|Standard \d|Section ?3|Imported food control|[A-Z]{3}\s*\d{1,2}\/\d{3,4})/i;
  function ifWhy(t, ref, p) {
    const w = [], g = [], add = (n, k) => { if (!w.includes(n)) { w.push(n); g.push(k); } }, vit = /vit[am]+ins?/i.test(t);
    IF_W.forEach(([n, k, re]) => { if (re.test(t)) add(n, k); });
    if (vit) { const s = t.replace(/^[\s\S]*?vit[am]+ins?/i, ''); (s.match(/\b(?:[AC](?![a-z])|[BDEK] ?-?\d{0,2})(?![\w.])/g) || []).forEach((q) => { const v = q.replace(/[ -]/g, ''); if (/^(A|C|E|K[12]?|B([1-9]|1[0-2])?|D[23]?)$/.test(v)) add(IF_B[v] || '비타민 ' + v, 2); }); if (!g.includes(2)) add('비타민', 2); }
    if (/iodine/i.test(t)) add('요오드', g.includes(2) || /1\.3\.2/.test(ref) ? 2 : 4);
    const f = t.toLowerCase(); Object.keys(IF_P).forEach((q) => { if (new RegExp('(^|[^a-z])' + q.slice(0, 9)).test(f)) add(IF_P[q], 1); });
    if (!w.length && (/residue screen/i.test(t) || /1\.4\.2/.test(ref))) { const q = t.replace(/fruit (and|&) vegetable residue screen/i, '').replace(/not permitted[\s\S]*|detected[\s\S]*|exceed[\s\S]*|[<>]?\d[\s\S]*/i, '').replace(/chemical/i, '').replace(/^[\s:–,-]+|[\s:–,-]+$/g, ''); add(q && q.length < 60 ? q : '잔류농약', 1); }
    if (!w.length && /prohibited plant|restricted plant|1\.4\.4/i.test(t + ref)) { IF_W.forEach(([n, k, re]) => { if (k === 5 && re.test(p)) add(n, k); }); if (!w.length) add('금지 식물', 5); }
    if (!w.length && /additive|colou?r/i.test(t)) { const q = /\bE? ?(\d{3}[a-z]?)\b/i.exec(t); add(q ? IF_E[q[1].toLowerCase()] || `첨가물 ${q[1]}` : '식품첨가물', 3); }
    const o = w.map((n, i) => [n, g[i]]); if (/1\.3\.2/.test(ref)) o.sort((a, b) => (b[1] === 2) - (a[1] === 2)); else if (/1\.3\.1/.test(ref)) o.sort((a, b) => (b[1] === 3) - (a[1] === 3));
    return {w: o.map((q) => q[0]), g: o.length ? o[0][1] : /1\.6\.1/.test(ref) ? 0 : /1\.3\.2/.test(ref) ? 2 : /1\.3\.1/.test(ref) ? 3 : 7};
  }
  const ifSt = (t, g) => (/not permitted|prohibited|unapproved|not allowed|not approved/i.test(t) ? '허용 안 됨' : /excess|exceed|greater than/i.test(t) ? '기준 초과' : g === 0 && /detected/i.test(t) ? '검출' : '');
  // 값: 첫 단위에서 거꾸로 숫자와 부호만 모음. 표본 5개를 쉼표로 이어 적기도 함
  function ifRes(t) {
    const u = /mg ?\/ ?kg|[µμu]g ?\/ ?kg|cfu ?\/ ?g|mpn ?\/ ?g|mg ?\/ ?l\b|g ?\/ ?kg/i.exec(t); if (!u) return ''; const l = t.replace(/ ?(mg ?\/ ?kg|cfu ?\/ ?g|mpn ?\/ ?g)(?=.*\/)/gi, ''), k = l.search(/mg ?\/ ?kg|[µμu]g ?\/ ?kg|cfu ?\/ ?g|mpn ?\/ ?g|mg ?\/ ?l\b|g ?\/ ?kg/i); let i = k; while (i > 0 && /[\d.,<>≥≤ ]/.test(l[i - 1])) i--;
    if (!/\d/.test(l.slice(i, k))) { const m = /(\d[\d.,]*)\s*[-–]?\s*(?:exceeds|exceeded|detected|not permitted)[^\d]*$/i.exec(l.slice(0, k)); return m ? `${m[1].replace(/[.,]+$/, '')} ${u[0].replace(/ /g, '')}` : ''; } // ‘0.18 - Exceeds permitted MRL mg/kg’
    const n = k < 0 ? '' : l.slice(i, k).replace(/^[\s.,]+|[\s.,]+$/g, ''); return /\d/.test(n) ? `${n} ${u[0].replace(/ /g, '')}` : '';
  }
  // t: CSV 글자 → [{d, p, c, m, w: [이유], g, s, r, f}]. 같은 날 같은 제품은 한 건으로 묶음
  function ifParse(t) {
    const clean = (s) => String(s).replace(/[\u00a0\ufffd\u200b]/g, ' ').replace(/\s+/g, ' ').trim(), out = [], by = new Map(); let last = null;
    ifCsv(String(t).replace(/^\ufeff/, '')).map((r) => r.map(clean)).forEach((r) => {
      const i = r.findIndex((c) => ifDay(c)), more = i < 0 && last && !r[1] && r.filter(Boolean).length > 1 && r.some((c) => IF_REF.test(c)); if ((i < 0 || i > 1) && !more) return;
      const rest = r.slice(more ? 4 : i + 4), f = rest.findIndex((x) => IF_REF.test(x)), ref = f < 0 ? '' : rest[f], tx = (f < 0 ? rest.filter((x) => !/^(risk|surveillance)/i.test(x)) : rest.slice(0, f)).filter((x) => x && !/^\W*n\/?a$/i.test(x)).join(' '), y = ifWhy(tx, ref, more ? last.p : r[i + 1]);
      const row = more ? last : {d: ifDay(r[i]), p: r[i + 1], c: ifLand(r[i + 2]), m: r[i + 3], w: [], g: y.g, s: ifSt(tx, y.g), r: ifRes(tx), f: (/\d\.\d\.\d/.exec(ref) || [''])[0], e: ''}, k = more ? '' : [row.d, row.p, row.c, row.m].join('|').toLowerCase(), old = by.get(k), a = old && !more ? old : row;
      if (!y.w.length) a.e = a.e || tx.slice(0, 160); y.w.forEach((w) => { if (!a.w.includes(w)) a.w.push(w); });
      if (a !== row || more) { const v = ifRes(tx), st = ifSt(tx, y.g); if (v && !a.r.split(' / ').includes(v)) a.r = a.r ? a.r + ' / ' + v : v; if (st && !a.s.includes(st)) a.s = a.s ? a.s + '·' + st : st; }
      if (!more && !old) { by.set(k, row); out.push(row); } last = a;
    });
    return out;
  }
  const ifCat = (p) => IF_CAT.find((q) => q[2].test(p))[0], ifKo = (p) => (IF_KO.find((q) => q[0].test(p)) || [])[1] || '';
  const IF_MON = ['january', 'february', 'march', 'april', 'may', 'june', 'july', 'august', 'september', 'october', 'november', 'december'];
  const ifYm = (n) => { const m = new RegExp('(' + IF_MON.join('|') + ')\\W+(20\\d\\d)', 'i').exec(String(n)); return m ? `${m[2]}-${String(IF_MON.indexOf(m[1].toLowerCase()) + 1).padStart(2, '0')}` : ''; };
  // 저장 파일(ifis.json)을 화면이 쓰는 행으로. y: 그 행이 실린 달
  const ifRows = (d) => d.rows.map(([y, day, p, c, m, w, g, st, r, f, e]) => ({y: d.ym[y], d: day, p, c, m, w: w.map((i) => d.w[i]), g, s: d.st[st], r, f, e: e || ''}));
  // files: 서버가 준 [{n: 자료 이름, t: CSV}]. 고쳐 낸 달은 통째로 바꿈. 읽은 행이 없으면 버림
  function ifMerge(rows, files) {
    let out = rows; (files || []).forEach((q) => { const y = ifYm(q.n), l = y ? ifParse(q.t) : []; if (l.length) out = out.filter((r) => r.y !== y).concat(l.map((r) => Object.assign({y}, r))); });
    return out.slice().sort((a, b) => (a.d < b.d ? 1 : a.d > b.d ? -1 : 0));
  }
  // q: {kr, cat, w} → {n, top: [[이유, 건수]], list}
  function ifPick(rows, q) {
    const l = rows.filter((r) => (!q.kr || r.c === 'KR') && (!q.cat || ifCat(r.p) === q.cat)), c = new Map(); l.forEach((r) => r.w.forEach((w) => c.set(w, (c.get(w) || 0) + 1)));
    return {n: l.length, top: [...c].sort((a, b) => b[1] - a[1]), list: q.w ? l.filter((r) => r.w.includes(q.w)) : l};
  }

  /* ---------- 호주 식품 규제 (화면 #/export/au) ----------
     원문 표는 assets/label/au-reg.json(tools/build-aureg.py 가 연방 법령 등록부에서 추림), 우리말 원료 사전은 assets/label/au-ko.json.
     원료 줄 → 허용 여부와 영문 원재료명(1.2.3, 1.2.4, 1.3.1, 1.3.2, 1.4.4), 영양 강조 문구(Schedule 4), 건강별점(P1067 2차 의견수렴안의 Schedule 30), 용량 글자 높이(National Trade Measurement Regulations 4.12). 2026-12-25 확인 */
  // 식품 종류: [Schedule 15 분류, Schedule 17 식품 이름의 앞부분, 화면 이름]
  const AU_FOOD = [
    ['20.2', '', '섞은 가루 (부침가루, 튀김가루, 시즈닝)'], ['6.2', 'Cereal flours', '밀가루·전분 그대로'], ['6.4', 'Pasta', '국수·라면·만두피'], ['6.3', 'Breakfast cereals', '시리얼·떡 같은 곡물 가공품'], ['7.1', 'Bread', '빵'], ['7.2', 'Biscuits', '과자·케이크'],
    ['4.3.7', '', '김치 같은 발효 채소'], ['4.3.2', '', '장아찌·절임 채소'], ['4.3.1', '', '말린 채소·버섯'], ['20.2.0.4', '', '소스·양념장·장류'], ['20.2.0.5', 'Soups', '국물·수프 베이스'], ['20.2.0.6', '', '감자·전분 스낵'],
    ['20.2.0.2', '', '젤리'], ['5.2', '', '사탕·캐러멜'], ['5.1', '', '초콜릿'], ['3', 'Ice cream', '아이스크림'], ['14.1.3', '', '음료수 (물에 향을 더한 음료)'], ['14.1.2.2.1', 'Fruit drinks', '과일 음료'], ['14.1.2.2.3', 'Beverages containing no less than 3%', '두유'], ['14.1.5', '', '차·커피'],
    ['8.3', '', '소시지·다진 고기 제품'], ['9.2', '', '어묵·생선 가공품'], ['2.1', 'Edible oils', '식용유·참기름'], ['12.1.1', '', '소금'], ['12.3', '', '식초']
  ];
  const AU_SUM = {wheat: ['wheat', 'gluten'], barley: ['gluten'], oats: ['gluten'], rye: ['gluten'], soybean: ['soy']};
  const AU_BOLD = ['sulphites', 'barley', 'oats?', 'rye', 'wheat', 'almonds?', 'Brazil nuts?', 'cashews?', 'hazelnuts?', 'macadamias?', 'pecans?', 'pine nuts?', 'pistachios?', 'walnuts?', 'crustaceans?', 'eggs?', 'fish', 'lupin', 'milk', 'molluscs?', 'peanuts?', 'sesame', 'soya', 'soybeans?', 'soy'];
  const AU_AL = ['wheat', 'barley', 'oats', 'rye', 'soy', 'milk', 'egg', 'fish', 'crustacean', 'mollusc', 'peanut', 'sesame', 'almond', 'Brazil nut', 'cashew', 'hazelnut', 'macadamia', 'pecan', 'pine nut', 'pistachio', 'walnut', 'lupin', 'sulphites'];
  const auWord = (a) => new RegExp('\\b(' + AU_BOLD.filter((w) => (/^soy/.test(a) ? /^soy/.test(w) : new RegExp('^(?:' + w + ')$').test(a))).join('|') + ')\\b', 'i');
  const auKey = (s) => String(s || '').toLowerCase().replace(/[^0-9a-z가-힣βδ]/g, '');
  function auIndex(reg, ko) {
    const by = new Map(), code = new Map(), en = new Map(), cls = new Map(), use = new Map();
    ko.rows.forEach((r) => { const o = Object.assign({ko: r[0], en: r[2], k: r[3], a: r[4] ? r[4].split(',') : []}, r[5] || {}); [r[0]].concat(r[1] ? r[1].split(' ') : []).forEach((n) => { const k = auKey(n); if (!by.has(k)) by.set(k, o); }); if (o.en && !en.has(auKey(o.en))) en.set(auKey(o.en), o); if (o.k === 'a' && !use.has(o.q)) use.set(o.q, o.c); });
    reg.name.forEach(([c, n]) => { if (!c) return; if (!code.has(c)) code.set(c, []); code.get(c).push(n); n.split(' or ').forEach((v) => { const k = auKey(v); if (k.length > 4 && !en.has(k)) en.set(k, {q: c, k: 'a', a: [], en: '', n}); }); });
    reg.cls.forEach(([no, t, none, r]) => cls.set(no, {no, t, none: !!none, r}));
    return {reg, by, code, en, cls, use, gmp: {a: new Set(reg.gmp.a), c: new Set(reg.gmp.c), m: new Set(reg.gmp.m)}};
  }
  // 용도 이름이 없을 때: 사전에 있으면 그 용도, 없으면 번호대로 짐작(라벨에는 용도 이름을 함께 적어야 함)
  const AU_USE = [[199, 'colour'], [252, 'preservative'], [297, 'acidity regulator'], [321, 'antioxidant'], [322, 'emulsifier'], [385, 'acidity regulator'], [392, 'antioxidant'], [418, 'thickener'], [422, 'humectant'], [445, 'emulsifier'], [452, 'stabiliser'], [466, 'thickener'], [492, 'emulsifier'], [504, 'raising agent'], [519, 'mineral salt'], [530, 'acidity regulator'], [559, 'anticaking agent'], [580, 'acidity regulator'], [641, 'flavour enhancer'], [914, 'glazing agent'], [969, 'sweetener'], [1451, 'thickener']];
  const auUse = (D, q) => D.use.get(q) || (AU_USE.find((r) => parseInt(q, 10) <= r[0]) || [0, 'stabiliser'])[1];
  // 첨가물이 그 분류의 식품에 허용되는지. 그 분류와 윗분류에 적힌 것이 모두 허용(Schedule 15 S15—2)
  function auAdd(D, q, no) {
    const up = []; for (let n = no; n; n = n.includes('.') ? n.slice(0, n.lastIndexOf('.')) : '') if (D.cls.has(n)) up.push(D.cls.get(n));
    const out = []; if (up.length && up[0].none) return out;
    up.forEach((c) => c.r.forEach(([codes, desc, mpl, cond]) => { const g = D.gmp[codes]; if (g ? g.has(q) : codes.split(' ').includes(q)) out.push({no: c.no, mpl, cond, grp: g ? codes : ''}); }));
    return out;
  }
  const auElse = (D, q) => { const l = []; D.cls.forEach((c) => { if (c.r.some(([codes]) => (D.gmp[codes] ? D.gmp[codes].has(q) : codes.split(' ').includes(q)))) l.push(c.no); }); return l; };

  /* 한글 원재료명 나누기 */
  const AU_CC = '국내|국|외국|수입|한국|미국|호주|캐나다|중국|베트남|태국|인도네시아|인도|말레이시아|러시아|우크라이나|브라질|아르헨티나|파라과이|프랑스|독일|이탈리아|스페인|튀르키예|터키|그리스|뉴질랜드|네덜란드|덴마크|벨기에|폴란드|아일랜드|영국|칠레|페루|멕시코|일본|대만|필리핀|미얀마|파키스탄|이집트|남아프리카공화국|헝가리|루마니아|불가리아|카자흐스탄|원양|유럽연합|EU|기타';
  const AU_ORG = new RegExp('^(?:[^:：]{1,14}[:：]\\s*)?(?:(?:' + AU_CC + ')(?:산)?\\s*[:：]?\\s*(?:\\d+(?:\\.\\d+)?\\s*%)?\\s*[/·와과및,]*\\s*)+(?:등|산)?$', 'i');
  const AU_KAL = '밀|대두|우유|유제품|계란|달걀|난류|알류|땅콩|메밀|돼지고기|쇠고기|소고기|닭고기|새우|게|고등어|오징어|조개류|굴|전복|홍합|토마토|복숭아|호두|잣|아황산류|참깨';
  const AU_HAM = new RegExp('(?:(?:' + AU_KAL + ')(?:\\([^)]*\\))?\\s*[,、·]\\s*)*(?:' + AU_KAL + ')(?:\\([^)]*\\))?\\s*[을를]?\\s*함유', 'g');
  function auSplit(t) {
    const out = []; let d = 0, s = '';
    for (const ch of t) { if (/[([{（〔［｛]/.test(ch)) d++; else if (/[)\]}）〕］｝]/.test(ch)) d = Math.max(0, d - 1); if (d === 0 && /[,，、;]/.test(ch)) { out.push(s); s = ''; } else s += ch; }
    out.push(s); return out.map((v) => v.trim()).filter(Boolean);
  }
  function auParse(text) {
    let t = String(text || '').slice(0, 6000).replace(/^\s*\[?원재료(?:명)?(?:\s*및\s*함량)?\]?\s*[:：]?/, '').replace(/[※*]?[^\n.]*(?:같은|동일한?)\s*(?:제조\s*)?시설[^\n.]*\.?/g, '').replace(AU_HAM, '');
    t = /[,，、;]/.test(t) ? t.replace(/\s*\n\s*/g, ' ') : t.replace(/\n+/g, ',');
    const node = (s) => {
      const i = s.search(/[([{（〔［｛]/), j = Math.max(...[...')]}）〕］｝'].map((c) => s.lastIndexOf(c))); let pct = null;
      const num = (v) => v.replace(/(\d+(?:\.\d+)?)\s*(?:%|퍼센트|％)/g, (m, n) => { if (pct == null) pct = Number(n); return ' '; });
      const head = num(i < 0 ? s : `${s.slice(0, i)} ${j > i ? s.slice(j + 1) : ''}`).replace(/[.。]+$/, '').replace(/\s+/g, ' ').trim();
      const kids = i < 0 ? [] : auSplit(s.slice(i + 1, j > i ? j : undefined)).filter((v) => { if (/^\s*\d+(?:\.\d+)?\s*[%％]\s*$/.test(v)) { num(v); return false; } if (AU_ORG.test(v.trim())) { if (pct == null && /%/.test(v)) num(v); return false; } return true; }).map(node).filter((v) => v.n);
      return {n: head, pct, kids};
    };
    return auSplit(t).filter((v) => !AU_ORG.test(v)).map(node).filter((v) => v.n && !/^[.\-·]+$/.test(v.n));
  }
  /* 사전에서 찾기. 없으면 앞뒤 말(건조, 분말, 추출물…)을 떼고 다시 봄 */
  const AU_SUF = [[/(?:농축분말|농축액|농축)$/, 'concentrate'], [/(?:추출농축액|추출분말|추출물분말|추출물|추출액|엑기스분말|엑기스)$/, 'extract'], [/(?:퓨레|퓌레)$/, 'puree'], [/페이스트$/, 'paste'], [/(?:플레이크|후레이크)$/, 'flakes'], [/(?:혼합분말|분말|가루|파우더|분태|분)$/, 'powder']];
  const AU_PRE = [[/^(?:동결건조)/, 'freeze-dried '], [/^(?:건조|말린|건)/, 'dried '], [/^(?:볶은|볶음|구운)/, 'roasted '], [/^(?:절인|절임|염장)/, 'salted '], [/^(?:냉동)/, 'frozen '], [/^(?:유기농)/, 'organic '], [/^(?:국내산|국산|수입산|수입|정제|생|다진|깐)/, '']];
  function auFind(D, name) {
    const k = auKey(name), hit = D.by.get(k); if (hit) return hit;
    const c = /^(?:e|ins|no)?\s*\.?\s*(\d{3,4})\s*([a-f]?)(?:\s*\(?[ivx]+\)?)?$/i.exec(String(name).trim()); if (c && D.code.has(c[1] + c[2].toLowerCase())) return {ko: name, en: '', k: 'a', a: [], q: c[1] + c[2].toLowerCase()};
    if (D.en.has(k)) return Object.assign({ko: name}, D.en.get(k));
    for (const [re, w] of AU_SUF) { const b = k.replace(re, ''), h = b !== k && b.length ? D.by.get(b) : null; if (h) return h.k === 'f' && !h.cmp && !new RegExp(`${w}|powder|flour|starch|extract`).test(h.en) ? Object.assign({}, h, {en: `${h.en.replace(/^(shiitake|enoki) mushrooms?$/, '$1 mushroom').replace(/([^s])s$/, '$1')} ${w}`}) : h; }
    for (const [re, w] of AU_PRE) { const b = k.replace(re, ''); if (b === k || !b) continue; const h = auFind(D, b); if (h && h.k !== '?') return h.k === 'f' && w && !h.en.startsWith(w) ? Object.assign({}, h, {en: w + h.en}) : h; }
    if (/(?:제제|액|용액)$/.test(k)) { const h = D.by.get(k.replace(/(?:제제|용액|액)$/, '')); if (h) return h; }
    if (/향(?:분말|료)?$/.test(k) && k.length > 1) return D.by.get('향료');
    if (/색소$/.test(k)) return {ko: name, en: 'colour', k: 'x', a: [], col: 1, s: 'warn', w: '이 이름의 색소를 찾지 못했습니다. 공급사에 INS 번호를 물어보세요.', ask: 1};
    return null;
  }
  const AU_LAX = {966: 10, 965: 10, 421: 10, 967: 10, 968: 25, 953: 25, 1200: 25, 420: 25};
  const AU_NA = new Set(['201', '211', '221', '222', '223', '250', '251', '262', '281', '301', '316', '325', '331', '335', '337', '339', '350', '365', '385', '401', '450', '451', '452', '466', '481', '500', '514', '524', '535', '541', '554', '576', '621', '627', '631', '635', '954', '1450']);
  /* 한 줄의 판정: ok 쓸 수 있음 · warn 확인 필요 · bad 쓸 수 없음. law 는 근거 법령 번호 */
  function auJudge(D, v, no, vit, up) {
    const h = v.h, sev = (s, t, law) => ({s, t, law}); if (!h) return sev('warn', '사전에 없는 원료입니다. 영문 이름을 넣고 알레르기 원료를 고르세요.', 'F2015L00392');
    if (h.k === 'p') return sev('bad', `금지 식물(${h.b})입니다. 한 조각만 들어도 통관되지 않습니다.`, 'F2015L00435');
    if (h.k === 'x') return sev(h.s || 'bad', h.w || '호주 허용 색소 목록에 없습니다. 2020년에 한국산 젤리가 치자·잇꽃 색소로 떨어졌습니다.', h.l || 'F2015L00439');
    if (h.k === 'k') return sev('warn', `용도 이름만으로는 확인할 수 없습니다. 제조사에 물질 이름을 물어보고 INS 번호를 넣으세요.${h.w ? ` ${h.w}` : ''}`, 'F2015L00392');
    if (h.k === 'e') return sev('ok', '효소는 종류를 적지 않고 enzyme 으로만 적어도 됩니다.', 'F2015L00392');
    if (h.k === 'v') {
      const food = up && up.h && up.h.flour ? 'Cereal flours' : vit, f = food && D.reg.vit.find((r) => r[0].startsWith(food)), at = f && f[2].find((r) => r[0].startsWith(h.vit));
      return at ? sev('ok', `${f[1] === 'a normal serving' ? '1회분' : f[1].split(' ')[0] === 'the' ? '마른 면 35 g' : f[1]}에 든 양을 ${at[1]}까지만 강조할 수 있습니다${at[2] ? `. 넣을 수 있는 최대량 ${at[2]}` : ''}.`, 'F2015L00449') : sev('bad', `이 식품에는 영양을 보태는 ${h.ko}을(를) 넣을 수 없습니다. 원료 밀가루에 이미 들어 있던 것이면 밀가루 옆 괄호에 적어 다시 확인하세요.`.replace(/을\(를\)/, /[가-힣]$/.test(h.ko) && (h.ko.charCodeAt(h.ko.length - 1) - 44032) % 28 === 0 ? '를' : '을'), 'F2015L00400');
    }
    if (h.k === 'a') {
      const l = auAdd(D, h.q, no), mg = v.pct != null && !up ? v.pct * 1e4 : null, note = h.w ? ` ${h.w}` : '';
      if (!l.length) {
        const oth = auElse(D, h.q);
        if (h.q === '541' || (up && oth.some((c) => /^0/.test(c)))) return sev('warn', '베이킹파우더 같은 첨가물 제제에 들어 있을 때만 됩니다.', 'F2015L00439');
        if (up && oth.length) return sev('warn', '완제품에 바로 넣을 수는 없고, 원료에 들어 있다가 넘어온 양까지만 됩니다(1.3.1—3).', 'F2015L00396');
        return sev('bad', D.cls.get(no) && D.cls.get(no).none ? '밀가루·전분에는 첨가물을 넣을 수 없습니다.' : oth.length ? '이 식품에는 허용되지 않습니다. 기름 같은 원료에 들어 있던 것이면 그 원료 옆 괄호에 적어 다시 확인하세요.' : '호주 허용 첨가물 목록에 없습니다.', 'F2015L00439');
      }
      const free = l.find((p) => !p.mpl && !p.cond && p.grp !== 'm'); if (free) return sev('ok', `필요한 만큼 넣을 수 있습니다(GMP).${note}`, 'F2015L00442');
      const p = l.reduce((a, b) => (b.no.length > a.no.length || (b.no === a.no && b.mpl > a.mpl) ? b : a)), max = p.grp === 'm' ? (/^14|^20\.1/.test(no) ? 70 : 290) : p.mpl, unit = /^14|^20\.1/.test(no) ? 'mg/L' : 'mg/kg';
      const txt = max ? `${p.grp === 'm' ? '이런 색소를 모두 더해 ' : ''}최대 ${max.toLocaleString('en-US')} ${unit}` : '필요한 만큼(GMP)', cond = p.cond ? ` 조건: ${p.cond}` : '';
      if (mg != null && max && mg > max) return sev('bad', `${txt}인데 지금 ${Math.round(mg).toLocaleString('en-US')} mg/kg입니다.${cond}`, 'F2015L00439');
      if (mg != null && max && !cond) return sev('ok', `${txt}. 지금 ${Math.round(mg).toLocaleString('en-US')} mg/kg입니다.${note}`, 'F2015L00439');
      return sev('warn', `${txt}.${max ? ' 넣은 양을 확인하세요.' : ''}${cond}${note}`, 'F2015L00439');
    }
    if (h.cmp && !v.kids.length) return v.pct != null && v.pct < 5 ? sev('ok', '5% 미만이라 알레르기 원료와 작용하는 첨가물만 적어도 됩니다.', 'F2015L00392') : sev('warn', `여러 원료를 섞은 것이라 속 원료도 적어야 합니다. 괄호 안에 넣어 주세요. 예: ${v.n}(원료, 원료)`, 'F2015L00392');
    return sev(h.s || 'ok', h.nv ? '허가된 신소재 식품입니다. 넣을 수 있는 식품과 조건이 정해져 있습니다.' : h.w || '', h.l ? h.l : h.nv ? 'F2015L00440' : h.r ? 'F2019L01233' : h.b ? 'F2015L00435' : /학명|투존/.test(h.w || '') ? 'F2015L00438' : h.flour ? 'F2015L00439' : /\([a-z]+\)|표시/.test(h.w || '') ? 'F2015L00397' : '');
  }
  const AU_NAME = (D, h) => { const l = D.code.get(h.q) || [], n = (h.n || l[0] || '').split(' or ')[0]; return /^[A-Z][^A-Z]*$/.test(n) ? n[0].toLowerCase() + n.slice(1) : n; };
  /* 원재료 점검 한 번에: opt {food: Schedule 15 분류, num: 번호로 적기, fix: {열쇠: {en, al, q}}} */
  function auRun(D, text, opt) {
    const o = Object.assign({food: '20.2', num: true, fix: {}}, opt), vit = (AU_FOOD.find((f) => f[0] === o.food) || [])[1] || '', flat = [];
    const look = (v) => { const f = o.fix[auKey(v.n)] || {}, h0 = auFind(D, v.n); let h = h0; if (f.q && D.code.has(f.q)) h = {ko: v.n, en: '', k: 'a', a: h0 ? h0.a : [], q: f.q, c: h0 && h0.k === 'k' && h0.en !== 'modified starch' ? h0.en : ''}; else if (!h0 && (f.en || !/[가-힣]/.test(v.n))) { const en = (f.en || v.n).trim(); h = {ko: v.n, en, k: 'f', a: AU_AL.filter((a) => auWord(a).test(en)), s: f.en ? 'ok' : 'warn', w: f.en ? '직접 넣은 영문 이름입니다.' : '사전에 없는 영문 이름이라 적은 그대로 씁니다. 알레르기 원료인지 고르세요.', own: 1}; } return h && f.al ? Object.assign({}, h, {a: [...new Set(h.a.concat(f.al))]}) : h; };
    const make = (v, up, cls) => {
      const h = look(v), kh = v.kids.map((c) => ({c, h: look(c)}));
      // 용도 이름(산도조절제…)이나 혼합제제는 껍데기: 속 원료를 한 단계 올림
      if (h && (h.k === 'k' || h.k === 'w') && v.kids.length && kh.some((q) => q.h)) return kh.flatMap((q) => make(q.c, up, h.k === 'k' ? h.en : cls));
      const r = {n: v.n, pct: v.pct, h: h && h.k === 'w' ? null : h, wrap: h && h.k === 'w', cls: '', src: [], kids: [], up: up || null, id: flat.length}; flat.push(r);
      const role = kh.find((q) => q.h && q.h.k === 'k'), rest = kh.filter((q) => !(q.h && q.h.k === 'k' && h && (h.k === 'a' || h.k === 'x'))); if (h && h.k === 'a') r.cls = (role && role.h.en !== 'modified starch' && role.h.en) || cls || h.c || auUse(D, h.q);
      const own = h && h.k === 'f' && !h.cmp ? h.en.toLowerCase() : '';
      const same = (q) => q.h && q.h.k === 'f' && !q.c.kids.length && new RegExp(`\\b${q.h.en.toLowerCase().replace(/s$/, '').replace(/[^a-z -]/g, '')}\\b`).test(own);
      if (own && rest.every((q) => same(q) || (q.h && q.h.k === 'v'))) for (let i = rest.length - 1; i >= 0; i--) if (same(rest[i])) rest.splice(i, 1); // 밀가루(밀) 처럼 같은 말
      const solo = h && !h.cmp && rest.length === 1 && rest[0].h && rest[0].h.k === 'f' && !rest[0].c.kids.length;
      if (solo || (h && h.k !== 'f' && h.k !== 'p')) r.src = rest.flatMap((q) => (q.h ? q.h.a : [])); else r.kids = rest.flatMap((q) => make(q.c, r, ''));
      r.a = h ? [...new Set((h.cmp && r.kids.length ? [] : h.a).concat(r.src))] : [];
      return [r];
    };
    let top = auParse(text).flatMap((v) => make(v, null, '')); const all = top.length > 1 && top.every((r) => r.pct != null);
    if (all) top = top.map((r, i) => [r, i]).sort((a, b) => b[0].pct - a[0].pct || a[1] - b[1]).map((r) => r[0]);
    const list = []; const walk = (l, d) => l.forEach((r) => { r.d = d; Object.assign(r, auJudge(D, Object.assign({}, r), o.food, vit, r.up)); if (r.wrap) { r.s = 'warn'; r.t = '혼합제제는 속 물질을 하나씩 적어야 합니다. 괄호 안에 넣어 주세요.'; } list.push(r); walk(r.kids, d + 1); }); walk(top, 0);
    // 영문 원재료명: [글자, 종류] 0 보통 1 굵게 2 채워야 할 칸 3 쓸 수 없는 원료
    const seg = [], put = (t, k) => { const p = seg[seg.length - 1]; if (p && p[1] === (k || 0)) p[0] += t; else seg.push([t, k || 0]); }, seen = [];
    const mark = (a) => { if (!seen.includes(a)) seen.push(a); };
    const bold = (en, al, st) => { let s = en; const miss = []; const hits = []; al.forEach((a) => { mark(a); const m = auWord(a).exec(en); if (m) hits.push([m.index, m[0]]); else miss.push(a); }); hits.sort((a, b) => a[0] - b[0]); let at = 0; hits.forEach(([i, w]) => { if (i < at) return; put(s.slice(at, i), st); put(w, 1); at = i + w.length; }); put(s.slice(at), st); return miss; };
    const names = (l) => { l.forEach((a, i) => { if (i) put(', '); put(a, 1); }); };
    const write = (l) => {
      for (let i = 0; i < l.length; i++) {
        const r = l[i], h = r.h; if (i) put(', '); const st = r.s === 'bad' ? 3 : 0;
        if (!h) { put(`[${r.n}: ${r.wrap ? 'ingredients' : 'English name'}?]`, 2); if (r.kids.length) { put(' ('); write(r.kids); put(')'); } continue; }
        const group = h.k === 'a' || h.k === 'v', cls = (q) => (q.h ? (q.h.k === 'a' ? q.cls : q.h.k === 'v' ? (/^vitamin|^(thiamin|riboflavin|niacin|folic)/.test(q.h.en) ? 'vitamin' : 'mineral') : '') : '');
        if (group) {
          let j = i; while (j + 1 < l.length && l[j + 1].h && (l[j + 1].h.k === 'a' || l[j + 1].h.k === 'v') && cls(l[j + 1]) === cls(r)) j++;
          const g = l.slice(i, j + 1); put(`${cls(r)}${j > i ? 's' : ''} (`);
          g.forEach((q, n) => { if (n) put(', '); put(q.h.k === 'v' ? q.h.en : o.num ? q.h.q : AU_NAME(D, q.h), q.s === 'bad' ? 3 : 0); if (q.a.length) { q.a.forEach(mark); put(' from '); names(q.a); } }); put(')'); i = j; continue;
        }
        if (h.k === 'k' || h.ask) { put(`${h.ask ? 'colour' : h.en} (`); put('INS number?', 2); put(')'); continue; }
        const deep = (q) => q.kids.flatMap((c) => c.a.concat(deep(c))), sub = r.kids.length ? deep(r) : []; const miss = bold(h.en || r.n, r.kids.length ? [...new Set(r.a.concat(sub))].filter((a) => auWord(a).test(h.en)) : r.a, st), pc = r.pct != null && !all && r.d === 0 ? `${r.pct}%` : '';
        if (r.kids.length || miss.length || pc) { put(' ('); if (pc) put(pc + (r.kids.length || miss.length ? ', ' : '')); if (r.kids.length) write(r.kids); else names(miss); put(')'); }
      }
    };
    write(top);
    const sum = []; seen.forEach((a) => (AU_SUM[a] || [a]).forEach((n) => { if (!sum.includes(n)) sum.push(n); }));
    const adv = [...new Set(list.map((r) => r.h && r.h.adv).filter(Boolean))], lax = list.filter((r) => r.h && r.h.k === 'a' && AU_LAX[r.h.q] && !(r.pct != null && !r.up && r.pct < AU_LAX[r.h.q]));
    return {top, list, seg: seg.filter((s) => s[0]), sum, adv, lax: lax.map((r) => ({n: r.n, min: AU_LAX[r.h.q], sure: r.pct != null && !r.up})), all, n: {bad: list.filter((r) => r.s === 'bad').length, warn: list.filter((r) => r.s === 'warn').length, ok: list.filter((r) => r.s === 'ok').length},
      has: {al: seen, sug: list.some((r) => r.h && r.h.sug), salt: list.some((r) => r.h && (r.h.salt || (r.h.k === 'a' && AU_NA.has(r.h.q)))), open: list.some((r) => !r.h || r.h.k === 'k' || r.h.ask)}, risk: auRiskOf(list, top), bio: list.filter((r) => r.h && r.h.bio).map((r) => r.n)};
  }
  // 집중 검사 품목에 드는 원료. on: 지금 제품에도 해당(섞여도 걸리는 품목이거나, 그 원료만 보내거나, 30%를 넘을 때)
  function auRiskOf(list, top) {
    const m = new Map(); list.forEach((r) => { let k = r.h && (r.h.k === 'p' ? '21' : r.h.r); if (!k) return; const more = top.length > 1 && !r.up && r.pct > 30; if (more && k === '9') k = '10'; if (more && k === '14') k = '15'; const q = m.get(k) || {k, n: [], on: false}; if (!q.n.includes(r.n)) q.n.push(r.n); q.on = q.on || !!AU_RISK[k][1] || top.length === 1 || (more && ['10', '15'].includes(k)); m.set(k, q); });
    return [...m.values()];
  }
  const auText = (r) => `Ingredients: ${r.seg.map((s) => s[0]).join('')}.${r.sum.length ? `\n\nContains ${r.sum.join(', ')}.` : ''}`;

  /* ---------- 영양 강조 문구 (Schedule 4, S4—3) ----------
     u: 100g(mL)당 [열량 kJ, 단백질, 지방, 포화지방, 탄수화물, 당류, 나트륨 mg], fib: 100g당 식이섬유, serve: 1회분 g, liq: 액체, has: auRun 의 has(없으면 원재료를 모름) */
  function auClaims(q) {
    const [kj, pro, fat, sat, , sug, na] = q.u, L = q.liq ? 1 : 0, per = q.liq ? '100mL당' : '100g당', f1 = (n) => String(Math.round(n * 10) / 10), sv = q.serve > 0 ? q.serve / 100 : null, out = [], h = q.has;
    const max = (k, ko, en, v, lim, unit, extra) => { const st = v <= lim ? (extra && extra.st) || 'ok' : 'no'; out.push({k, ko, en, v, lim, unit, dir: 'max', st, base: per, why: st === 'no' ? '' : (extra && extra.why) || ''}); return st; };
    const min = (k, ko, en, v, lim, unit) => out.push({k, ko, en, v, lim, unit, dir: 'min', base: '1회분에', st: v == null ? 'chk' : v >= lim ? 'ok' : 'no', why: v == null ? (k.startsWith('fib') && q.fib == null ? '식이섬유 값을 넣으면 확인됩니다.' : '1회분 무게를 넣으면 확인됩니다.') : k.startsWith('fib') && v >= lim ? '식이섬유를 강조하면 영양정보표에도 그 값을 적습니다.' : ''});
    max('fat', '저지방', 'Low fat', fat, [3, 1.5][L], 'g'); max('fatx', '무지방 비율', `${Math.floor(100 - fat)}% fat free`, fat, [3, 1.5][L], 'g');
    max('sat', '저포화지방', 'Low saturated fat', sat, [1.5, 0.75][L], 'g', {st: 'chk', why: '트랜스지방까지 더한 값이 기준 안이어야 합니다. 시험성적서를 확인하세요.'});
    max('sug', '저당', 'Low sugar', sug, [5, 2.5][L], 'g');
    out.push({k: 'sug0', ko: '설탕 넣지 않음', en: 'No added sugar', v: h && h.sug ? null : sug, lim: h && h.sug ? null : [10, 7.5][L], unit: 'g', dir: 'max', base: per, st: sug > [10, 7.5][L] || (h && h.sug) ? 'no' : 'chk', why: h && h.sug ? '원재료에 당류가 있습니다.' : sug > [10, 7.5][L] ? '' : h ? '공정에서 당을 만들지 않았는지 확인하세요.' : '원재료 점검을 먼저 하면 당류를 넣었는지 확인됩니다.'});
    max('na', '저염', 'Low salt', na, 120, 'mg');
    out.push({k: 'na0', ko: '소금 넣지 않음', en: 'No added salt', st: h && h.salt ? 'no' : 'chk', why: h && h.salt ? '원재료에 소금이나 나트륨 첨가물이 있습니다.' : h ? '속 원료에도 나트륨을 넣지 않았는지 확인하세요.' : '원재료 점검을 먼저 하면 확인됩니다.'});
    max('kj', '저열량', 'Low energy', kj, [170, 80][L], 'kJ');
    min('pro', '단백질 함유', 'Source of protein', sv ? pro * sv : null, 5, 'g'); min('pro2', '단백질 풍부', 'Good source of protein', sv ? pro * sv : null, 10, 'g');
    const fb = sv && q.fib != null ? q.fib * sv : null; min('fib', '식이섬유 함유', 'Source of fibre', fb, 2, 'g'); if (fb != null) { min('fib2', '식이섬유 풍부', 'Good source of fibre', fb, 4, 'g'); min('fib3', '식이섬유 매우 풍부', 'Excellent source of fibre', fb, 7, 'g'); }
    const gl = h && h.al.filter((a) => ['wheat', 'barley', 'oats', 'rye'].includes(a)); out.push({k: 'glu', ko: '글루텐 없음', en: 'Gluten free', st: gl && gl.length ? 'no' : 'chk', why: gl && gl.length ? `원재료에 ${gl.map((a) => ({wheat: '밀', barley: '보리', oats: '귀리', rye: '호밀'})[a]).join('·')}이(가) 있습니다.`.replace(/([가-힣])이\(가\)/, (m, c) => c + ((c.charCodeAt(0) - 44032) % 28 ? '이' : '가')) : '글루텐이 검출되지 않았다는 시험성적서가 있어야 합니다. 귀리도 안 됩니다.'});
    out.forEach((c) => { if (c.v != null) c.t = c.unit === 'g' ? f1(c.v) : String(Math.round(c.v)); });
    return out;
  }
  const auReduce = (ref, v) => (ref > 0 && v >= 0 ? {p: Math.round((1000 * (ref - v)) / ref) / 10, ok: v <= ref * 0.75 + 1e-9} : null);
  const auOver = (v, list) => list.reduce((n, t) => n + (v > t ? 1 : 0), 0), auProP = (v, n) => { let p = 0; [1.6, 3.2, 4.8, 6.4, 8, 9.6, 11.6, 13.9, 16.7, 20, 24, 28.9, 34.7, 41.6, 50].slice(0, n).forEach((t, i) => { if (i === 1 ? v >= t : v > t) p = i + 1; }); return p; };
  const AU_FIB = [0.9, 1.9, 2.8, 3.7, 4.7, 5.4, 6.3, 7.3, 8.4, 9.7, 11.2, 13, 15, 17.3, 20], auStep = (a, d, n) => Array.from({length: n}, (_, i) => Math.round((a + d * i) * 10) / 10);
  // 말리거나 농축한 과일·채소(fc)와 그 밖의 과일·채소·견과·콩(fv)이 섞이면 물기를 되돌린 셈으로 합침(S5—4(8)). 견과·콩·향신료·버섯·해조류·씨앗은 말렸어도 fv
  const auMix = (fv, fc) => { const a = fv + 2 * fc, n = a + Math.max(0, 100 - fv - fc); return n > 0 ? (100 * a) / n : 0; };
  // 건강 효과 문구의 기준 점수(Schedule 5). c: 1 음료 · 2 그 밖 · 3 치즈·기름
  function auNpsc(q, c) {
    const [kj, pro, , sat, , sug, na] = q.u, b = auOver(kj, auStep(335, 335, c === 3 ? 11 : 10)) + auOver(sat, auStep(1, 1, c === 3 ? 30 : 10)) + auOver(sug, [5, 9, 13.5, 18, 22.5, 27, 31, 36, 40, 45]) + auOver(na, auStep(90, 90, c === 3 ? 30 : 10)), fc = q.fc || 0, only = fc > 0 && !q.fv, fv = fc ? auMix(q.fv || 0, fc) : q.fv || 0, v = only ? (fc >= 100 ? 8 : fc >= 67 ? 5 : fc >= 43 ? 2 : fc >= 25 ? 1 : 0) : fv >= 100 ? 8 : fv > 80 ? 5 : fv > 60 ? 2 : fv > 40 ? 1 : 0;
    const p = b >= 13 && v < 5 ? 0 : auProP(pro, 5), f = c === 1 ? 0 : auOver(q.fib || 0, AU_FIB.slice(0, 5)), lim = [0, 1, 4, 28][c]; return {score: b - v - p - f, lim, ok: b - v - p - f < lim};
  }
  /* ---------- 건강별점 ----------
     점수표는 P1067 2차 의견수렴안 Attachment A 의 Schedule 30 에서 옮김. FSANZ 는 점수표와 별 환산표를 바꾸지 않았다고 밝힘(2차 문서 3.1.2.2)이라 지금 자율 제도(공식 계산기)도 같은 표.
     지금 제도와 초안이 다른 것은 말리거나 농축한 과일·채소: 지금은 따로 표(P1067 1차 기술 문서 SD5 표 18)가 있고, 초안은 구별하지 않음
     표 2: 유제품 음료(1D)·일반(2)·유제품(2D), 표 3: 기름(3)·치즈(3D), 표 1: 음료·젤리·빙과(1) */
  const AU_HSR = {
    T: {
      1: {kj: [-1, 31, 61, 91, 121, 151, 181, 211, 241, 271], sug: [0.1, 1.6, 3.1, 4.6, 6.1, 7.6, 9.1, 10.6, 12.1, 13.6]},
      2: {kj: auStep(335, 335, 11), sat: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11.2, 12.5, 13.9, 15.5, 17.3, 19.3, 21.6, 24.1, 26.9, 30, 33.5, 37.4, 41.7, 46.6, 52, 58, 64.7, 72.3, 80.6, 90], sug: [5, 8.9, 12.8, 16.8, 20.7, 24.6, 28.5, 32.4, 36.3, 40.3, 44.2, 48.1, 52, 55.9, 59.8, 63.8, 67.7, 71.6, 75.5, 79.4, 83.3, 87.3, 91.2, 95.1, 99], na: auStep(90, 90, 30)},
      3: {kj: auStep(335, 335, 11), sat: auStep(1, 1, 30), sug: [5, 9, 13.5, 18, 22.5, 27, 31, 36, 40, 45], na: auStep(90, 90, 30)}
    },
    // [점수표, 지금 제도에서 빼 주는 것, 의무화 초안에서 빼 주는 것]. 지금 제도의 공식 계산기는 유제품에도 과일·채소 점수를 줌
    C: {1: [1, 'V', 'V'], '1D': [2, 'VP', 'P'], 2: [2, 'VPF', 'VPF'], '2D': [2, 'VPF', 'PF'], 3: [3, 'VPF', 'VPF'], '3D': [3, 'VPF', 'PF']},
    // 별 5, 4.5 … 1 의 가장 높은 점수(그보다 높으면 0.5). null 은 그 별이 없음
    S: {1: [null, null, 0, 1, 3, 5, 7, 9, 11], '1D': [-2, -1, 0, 1, 2, 3, 4, 5, 6], 2: [-11, -7, -2, 2, 6, 11, 15, 20, 24], '2D': [-2, 0, 2, 3, 5, 7, 8, 10, 12], 3: [13, 16, 20, 23, 27, 30, 34, 37, 41], '3D': [24, 26, 28, 30, 31, 33, 35, 37, 39]}
  };
  const auV = (fv, c) => (String(c) === '1' ? [25, 33, 41, 49, 57, 65, 73, 81, 89, 96].filter((t) => fv >= t).length : auOver(fv, [40, 60, 67, 75, 80, 90, 95]) + (fv >= 100 ? 1 : 0));
  // 지금 제도의 과일·채소 점수(공식 엑셀 4.2판과 같게). 말리거나 농축한 것만 있으면 첫째 칸, 섞였으면 합쳐서 둘째 칸. 100% 대신 99.5% 부터 만점. 음료는 말린 것을 따로 보지 않음
  const auVnow = (fv, fc, c) => (String(c) === '1' ? auV(fv, c) : fc && !fv ? [25, 43, 52, 63, 67, 80, 90, 99.5].filter((t) => fc >= t).length : auOver(Math.round(auMix(fv, fc) * 100) / 100, [40, 60, 67, 75, 80, 90, 95, 99.5]));
  // q: {kj, sat, sug, na, pro, fib, fv, fc} 100g(mL)당. draft: 의무화 초안의 셈
  function auHsr(q, c, draft) {
    const [t, u0, u1] = AU_HSR.C[c], use = draft ? u1 : u0, T = AU_HSR.T[t], pt = {}; let b = 0; Object.keys(T).forEach((k) => { pt[k] = auOver(q[k] || 0, T[k]); b += pt[k]; });
    const v = !use.includes('V') ? 0 : draft ? auV(Math.min(100, (q.fv || 0) + (q.fc || 0)), c) : auVnow(q.fv || 0, q.fc || 0, c), blk = b >= 13 && v < 5, p0 = use.includes('P') ? auProP(q.pro || 0, 15) : 0, p = blk ? 0 : p0, f = use.includes('F') ? auOver(q.fib || 0, AU_FIB) : 0, n = b - v - p - f, i = AU_HSR.S[c].findIndex((m) => m != null && n <= m);
    return {pt, b, v, p, p0, blk: blk && p0 > 0, f, n, star: i < 0 ? 0.5 : 5 - i / 2};
  }
  // 한 가지만 바꿔 별을 0.5 올리려면
  function auHsrUp(q, c) {
    const now = auHsr(q, c), T = AU_HSR.T[AU_HSR.C[c][0]], use = AU_HSR.C[c][1], out = []; if (now.star >= 5) return out;
    Object.keys(T).forEach((k) => { for (let p = now.pt[k] - 1; p >= 0; p--) { const to = T[k][p]; if (to < 0) break; const r = auHsr(Object.assign({}, q, {[k]: to}), c); if (r.star > now.star) { out.push({k, dir: 'down', to, from: q[k] || 0, star: r.star}); break; } } });
    if (use.includes('F')) for (const t of AU_FIB) { if (t < (q.fib || 0)) continue; const r = auHsr(Object.assign({}, q, {fib: t + 0.1}), c); if (r.star > now.star) { out.push({k: 'fib', dir: 'up', to: Math.round((t + 0.1) * 10) / 10, from: q.fib || 0, star: r.star}); break; } }
    if (use.includes('V') && !q.fc) for (const t of (String(c) === '1' ? [25, 33, 41, 49, 57, 65, 73, 81, 89, 96] : [41, 61, 68, 76, 81, 91, 96, 100])) { if (t <= (q.fv || 0)) continue; const r = auHsr(Object.assign({}, q, {fv: t}), c); if (r.star > now.star) { out.push({k: 'fv', dir: 'up', to: t, from: q.fv || 0, star: r.star}); break; } }
    return out;
  }
  // 공식 계산기에 넣는 자릿수(엑셀 4.2판의 칸 설명): 열량·나트륨은 정수, 나머지는 소수 첫째 자리
  const auSig0 = (q) => { const o = {}; ['kj', 'na'].forEach((k) => { o[k] = Math.round(q[k] || 0); }); ['sat', 'sug', 'fib', 'pro', 'fc', 'fv'].forEach((k) => { o[k] = Math.round((q[k] || 0) * 10) / 10; }); return o; };
  /* 공식 계산기로 넘길 값: 공식 엑셀의 칸 이름과 순서. 빈 칸이 없어야 해서 모르는 값은 0 */
  function auHand(q, liq) {
    const u = liq ? '100 mL' : '100 g', v = auSig0(q);
    return [['kj', 'Energy', 'kJ/' + u], ['sat', 'Saturated Fat', 'g/' + u], ['sug', 'Total Sugars', 'g/' + u], ['na', 'Sodium', 'mg/' + u], ['fib', 'Fibre', 'g/' + u], ['pro', 'Protein', 'g/' + u], ['fc', 'Concentrated Fruit and Vegetable', '%'], ['fv', 'FVNL', '%']].map(([k, en, unit]) => ({k, en, u: unit, t: String(v[k])}));
  }
  // 용량 글자의 가장 낮은 높이(mm). 포장에서 가장 긴 변(mm)으로 정함(4.12)
  const AU_CHAR = [[120, 2], [230, 2.5], [360, 3.3], [Infinity, 4.8]], auChar = (mm) => (mm > 0 ? AU_CHAR.find((r) => mm <= r[0])[1] : 0);
  // 위험 식품(집중 검사). 원문은 au-reg.json 의 risk. [우리말, 섞인 제품에도 걸리는지, 증명서(g 정부 · s 안전관리 인증), 한국에서 자주 보내는 식품]
  const AU_RISK = {1: ['쇠고기와 쇠고기 제품', 1, 'g', 1], 2: ['바로 먹는 생햄·생소시지·말린 고기', 0, 'g'], 3: ['바로 먹는 익힌 고기 가공품', 0], 4: ['바로 먹는 익힌 닭고기·가금류', 0], 5: ['가금류 파테·간 요리', 0], 6: ['리스테리아가 자랄 수 있는 치즈', 0], 7: ['생우유 치즈', 0, 'g'], 8: ['바로 먹는 익힌 새우·게', 0], 9: ['고등어·참치·멸치·정어리·꽁치류', 0, '', 1], 10: ['그 생선이 30% 넘게 든 제품', 0, '', 1], 11: ['바로 먹는 생선', 0], 12: ['굴·홍합·바지락·꼬막 같은 조개', 1, 'g', 1], 13: ['다시마·미역·톳 같은 갈조류', 0, '', 1], 14: ['땅콩·피스타치오와 그 제품', 0, '', 1], 15: ['땅콩·피스타치오가 30% 넘게 든 식품', 0], 16: ['바로 먹는 참깨·참깨 제품', 0, '', 1], 17: ['바로 먹는 생·냉동 베리', 0, 's'], '17A': ['바로 먹는 말린 베리', 0], 18: ['바로 먹는 생·냉동 석류알', 0, 's'], '18A': ['바로 먹는 말린 석류알', 0], 19: ['말린 파프리카', 0, '', 1], 20: ['말린 후추', 0, '', 1], 21: ['금지 식물·버섯 (고사리 등)', 1, '', 1], 22: ['바로 먹는 카사바칩', 0], 23: ['모유와 모유 제품', 0, 'g'], 24: ['카페인 함량이 높은 식품', 0], 25: ['카바', 0], 26: ['생 팽이버섯', 0, '', 1]};
  /* 호주 식품 규제 끝 */

  /* ---------- 공식 건강별점 엑셀 계산기 (HSR Calculator .xlsm) ----------
     사용자가 정부 사이트에서 받은 파일을 브라우저 안에서 열어, 그 파일에 적힌 계산식과 표를 그대로 돌림(4.2판의 구조로 만듦). 매크로는 읽지 않음.
     xlOpen(파일) → 책, hsrBook(책) → 칸 자리, hsrRun(자리, 값, 구분) → 공식 결과, hsrFill(…) → 값을 채운 공식 파일.
     파일은 약관에 동의한 사람만 쓰는 것이라 저장소와 공개 사이트에 넣지 않음 */
  const XL_CRC = Array.from({length: 256}, (_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
  const xlCrc = (b) => { let c = 0xffffffff; for (let i = 0; i < b.length; i++) c = XL_CRC[(c ^ b[i]) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
  const xlPipe = async (b, S) => new Uint8Array(await new Response(new Blob([b]).stream().pipeThrough(S)).arrayBuffer());
  async function xlOpen(buf) {
    const b = buf instanceof Uint8Array ? buf : new Uint8Array(buf), v = new DataView(b.buffer, b.byteOffset, b.byteLength), bad = () => { throw new Error('엑셀 파일이 아닙니다'); };
    let e = b.length - 22; while (e >= 0 && e > b.length - 66000 && v.getUint32(e, true) !== 0x06054b50) e--; if (e < 0 || v.getUint32(e, true) !== 0x06054b50) bad();
    const list = [], dec = new TextDecoder(); let p = v.getUint32(e + 16, true), sum = 0;
    for (let n = v.getUint16(e + 10, true); n > 0; n--) {
      if (p + 46 > b.length || v.getUint32(p, true) !== 0x02014b50) bad(); const nl = v.getUint16(p + 28, true), xl = v.getUint16(p + 30, true), cl = v.getUint16(p + 32, true), lo = v.getUint32(p + 42, true), cs = v.getUint32(p + 20, true), us = v.getUint32(p + 24, true), at = lo + 30 + v.getUint16(lo + 26, true) + v.getUint16(lo + 28, true);
      sum += us; if (sum > 2e8 || at + cs > b.length) bad(); list.push({name: dec.decode(b.subarray(p + 46, p + 46 + nl)), m: v.getUint16(p + 10, true), t: v.getUint32(p + 12, true), crc: v.getUint32(p + 16, true), us, raw: b.subarray(at, at + cs)}); p += 46 + nl + xl + cl;
    }
    const get = async (name) => { const f = list.find((q) => q.name === name); if (!f || (f.m !== 0 && f.m !== 8)) bad(); return dec.decode(f.m ? await xlPipe(f.raw, new DecompressionStream('deflate-raw')) : f.raw); };
    return {list, get};
  }
  // 바꾼 파일만 새로 압축하고 나머지는 받은 바이트 그대로
  async function xlSave(book, put) {
    const enc = new TextEncoder(), part = [], dir = []; let at = 0;
    for (const f of book.list) {
      let q = f; if (put[f.name] != null) { const d = enc.encode(put[f.name]); q = {name: f.name, m: 8, t: f.t, crc: xlCrc(d), us: d.length, raw: await xlPipe(d, new CompressionStream('deflate-raw'))}; }
      const n = enc.encode(q.name), h = new Uint8Array(30 + n.length), v = new DataView(h.buffer), c = new Uint8Array(46 + n.length), w = new DataView(c.buffer);
      v.setUint32(0, 0x04034b50, true); v.setUint16(4, 20, true); v.setUint16(6, 2048, true); v.setUint16(8, q.m, true); v.setUint32(10, q.t, true); v.setUint32(14, q.crc, true); v.setUint32(18, q.raw.length, true); v.setUint32(22, q.us, true); v.setUint16(26, n.length, true); h.set(n, 30);
      w.setUint32(0, 0x02014b50, true); w.setUint16(4, 20, true); w.setUint16(6, 20, true); c.set(h.subarray(6, 28), 8); w.setUint16(30, 0, true); w.setUint32(42, at, true); c.set(n, 46);
      part.push(h, q.raw); dir.push(c); at += h.length + q.raw.length;
    }
    const e = new Uint8Array(22), v = new DataView(e.buffer), ds = dir.reduce((a, c) => a + c.length, 0); v.setUint32(0, 0x06054b50, true); v.setUint16(8, dir.length, true); v.setUint16(10, dir.length, true); v.setUint32(12, ds, true); v.setUint32(16, at, true);
    const out = new Uint8Array(at + ds + 22); let o = 0; part.concat(dir, [e]).forEach((x) => { out.set(x, o); o += x.length; }); return out;
  }
  const xlUn = (s) => s.replace(/&(lt|gt|quot|apos|amp|#\d+|#x[\da-f]+);/gi, (m, k) => ({lt: '<', gt: '>', quot: '"', apos: "'", amp: '&'}[k] || String.fromCodePoint(k[1] === 'x' ? parseInt(k.slice(2), 16) : Number(k.slice(1))))), xlEsc = (s) => String(s).replace(/[&<>]/g, (c) => ({'&': '&amp;', '<': '&lt;', '>': '&gt;'}[c]));
  const xlCol = (s) => [...s].reduce((n, c) => n * 26 + c.charCodeAt(0) - 64, 0), xlName = (n) => { let s = ''; for (; n > 0; n = Math.floor((n - 1) / 26)) s = String.fromCharCode(65 + ((n - 1) % 26)) + s; return s; };
  const XL_TOK = /\s*(?:(\d+(?:\.\d+)?(?:E[+-]?\d+)?)|"((?:[^"]|"")*)"|((?:'(?:[^']|'')+'|[A-Za-z_][\w.]*)!)?(\$?[A-Z]{1,3}\$?\d+)(?::(\$?[A-Z]{1,3}\$?\d+))?(?![\w(])|([A-Z][A-Z.]*)(?=\()|(TRUE|FALSE)\b|(<>|<=|>=|[-+*/&=<>(),%]))/iy;
  // 계산식 → 나무. 이 파일이 쓰는 문법만(비교, 사칙, &, %, 함수, 다른 시트의 칸과 범위)
  function xlParse(src) {
    const k = []; XL_TOK.lastIndex = 0; while (XL_TOK.lastIndex < src.trimEnd().length) { const m = XL_TOK.exec(src); if (!m) throw new Error('읽지 못하는 계산식: ' + src.slice(0, 40)); k.push(m[1] != null ? {n: Number(m[1])} : m[2] != null ? {s: m[2].replace(/""/g, '"')} : m[4] ? {r: m[4], to: m[5], sh: m[3] ? m[3].slice(0, -1).replace(/^'|'$/g, '').replace(/''/g, "'") : ''} : m[6] ? {f: m[6].toUpperCase()} : m[7] ? {b: /true/i.test(m[7])} : {o: m[8]}); }
    let i = 0; const is = (...o) => k[i] && o.includes(k[i].o), need = (o) => { if (!is(o)) throw new Error('계산식이 끊겼습니다'); i++; };
    const bin = (next, ...ops) => () => { let a = next(); while (is(...ops)) { const o = k[i++].o; a = {o, a, b: next()}; } return a; };
    const prim = () => { const t = k[i++]; if (!t) throw new Error('계산식이 끊겼습니다'); let v = t; if (t.o === '(') { v = cmp(); need(')'); } else if (t.o === '-' || t.o === '+') { const a = prim(); return t.o === '-' ? {o: 'neg', a} : a; } else if (t.f) { need('('); const g = []; while (!is(')')) { g.push(cmp()); if (is(',')) i++; } i++; v = {f: t.f, g}; } else if (t.o) throw new Error('읽지 못하는 계산식'); while (is('%')) { i++; v = {o: '/', a: v, b: {n: 100}}; } return v; };
    const cmp = bin(bin(bin(bin(prim, '*', '/'), '+', '-'), '&'), '=', '<>', '<', '>', '<=', '>='), out = cmp(); if (i < k.length) throw new Error('읽지 못하는 계산식'); return out;
  }
  const XL_REF = /^(\$?)([A-Z]+)(\$?)(\d+)$/i, xlPos = (r) => { const m = XL_REF.exec(r); return [xlCol(m[2].toUpperCase()), Number(m[4])]; };
  // 시트 하나를 칸 표로. rows 를 주면 그 줄까지만. 함께 쓰는 식(shared)은 처음 칸에서 밀어서 풂
  function xlSheet(xml, str, last) {
    const cell = new Map(), base = {}, rr = /<row\b[^>]*?\br="(\d+)"[^>]*?(?:\/>|>([\s\S]*?)<\/row>)/g; let m;
    while ((m = rr.exec(xml))) {
      if (last && Number(m[1]) > last) break; const cr = /<c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g; let c;
      while (m[2] && (c = cr.exec(m[2]))) {
        const at = (/\br="([A-Z]+\d+)"/.exec(c[1]) || [])[1], ty = (/\bt="(\w+)"/.exec(c[1]) || [])[1], body = c[2] || '', f = /<f\b([^>]*?)(?:\/>|>([\s\S]*?)<\/f>)/.exec(body), v = /<v>([\s\S]*?)<\/v>/.exec(body), is = /<is>([\s\S]*?)<\/is>/.exec(body); if (!at) continue;
        const q = {v: ty === 's' ? str[Number(v && v[1])] : ty === 'inlineStr' ? xlUn((is ? is[1].match(/<t[^>]*>[\s\S]*?<\/t>/g) || [] : []).map((x) => x.replace(/<[^>]+>/g, '')).join('')) : !v ? null : ty === 'str' || ty === 'e' ? xlUn(v[1]) : ty === 'b' ? v[1] === '1' : Number(v[1])};
        if (f) { const si = (/\bsi="(\d+)"/.exec(f[1]) || [])[1]; if (f[2]) { q.f = xlUn(f[2]); if (si) base[si] = [at, q.f]; } else if (si && base[si]) { const [c0, r0] = xlPos(base[si][0]), [c1, r1] = xlPos(at); q.f = base[si][1].replace(/("(?:[^"]|"")*")|('(?:[^']|'')+'!)|(\$?)([A-Z]{1,3})(\$?)(\d+)(?![\w(])/g, (a, s, sh, d1, C, d2, R) => (s || sh ? a : `${d1}${d1 ? C : xlName(xlCol(C) + c1 - c0)}${d2}${d2 ? R : Number(R) + r1 - r0}`)); } }
        cell.set(at, q);
      }
    }
    return cell;
  }
  // 계산. over 는 바꿔 넣은 칸 {'F2': 1430}
  function xlCalc(sheets, sheet, at, over) {
    const memo = new Map(), tree = new Map(), num = (v) => { if (v == null || v === '') return 0; if (typeof v === 'boolean') return v ? 1 : 0; const n = Number(v); if (Number.isNaN(n)) throw new Error('숫자가 아닌 칸'); return n; };
    const val = (sh, ref) => {
      const k = `${sh}!${ref}`; if (memo.has(k)) { if (memo.get(k) === memo) throw new Error('돌고 도는 계산식'); return memo.get(k); }
      if (sh === sheet && over && ref in over) return over[ref]; if (!sheets[sh]) throw new Error('없는 시트: ' + sh); const c = sheets[sh].get(ref); if (!c) return null; if (!c.f) return c.v;
      memo.set(k, memo); if (!tree.has(c.f)) tree.set(c.f, xlParse(c.f)); const v = run(tree.get(c.f), sh); memo.set(k, v); return v;
    };
    const grid = (t, sh) => { const [c0, r0] = xlPos(t.r), [c1, r1] = xlPos(t.to || t.r), out = []; for (let r = r0; r <= r1; r++) { const l = []; for (let c = c0; c <= c1; c++) l.push(val(t.sh || sh, xlName(c) + r)); out.push(l); } return out; };
    const cmp = (a, b) => { const t = (v) => (typeof v === 'string' ? 1 : typeof v === 'boolean' ? 2 : 0); if (a == null) a = t(b) === 1 ? '' : 0; if (b == null) b = t(a) === 1 ? '' : 0; if (t(a) !== t(b)) return t(a) - t(b); if (t(a) === 1) { a = a.toLowerCase(); b = b.toLowerCase(); } return a < b ? -1 : a > b ? 1 : 0; };
    const look = (key, g, col, near) => { let hit = -1; for (let i = 0; i < g.length; i++) { const v = g[i][0]; if (v == null || typeof v !== typeof key) continue; const d = cmp(v, key); if (d === 0) { hit = i; if (!near || typeof key === 'string') break; } else if (d < 0) { if (near) hit = i; } else if (near && typeof key === 'number') break; } if (hit < 0) throw new Error('표에 없는 값'); return g[hit][col - 1]; };
    const F = {IF: (g, sh) => (truth(run(g[0], sh)) ? run(g[1], sh) : g[2] ? run(g[2], sh) : false), AND: (g, sh) => g.every((x) => truth(run(x, sh))), OR: (g, sh) => g.some((x) => truth(run(x, sh))), SUM: (g, sh) => g.reduce((a, x) => a + (x.r ? grid(x, sh).flat().reduce((s, v) => s + (typeof v === 'number' ? v : 0), 0) : num(run(x, sh))), 0),
      ROUND: (g, sh) => { const v = num(run(g[0], sh)), p = 10 ** num(run(g[1], sh)), a = Math.abs(v) * p; return (Math.sign(v) * Math.round(Number(a.toPrecision(15)))) / p; }, VLOOKUP: (g, sh) => look(run(g[0], sh) == null ? 0 : run(g[0], sh), grid(g[1], sh), num(run(g[2], sh)), g[3] ? truth(run(g[3], sh)) : true)};
    const truth = (v) => (typeof v === 'boolean' ? v : num(v) !== 0);
    const run = (t, sh) => {
      if (t.r) { if (t.to) throw new Error('범위를 값으로 쓴 계산식'); return val(t.sh || sh, t.r.replace(/\$/g, '').toUpperCase()); } if ('n' in t) return t.n; if ('s' in t) return t.s; if (t.g) { if (!F[t.f]) throw new Error('모르는 함수: ' + t.f); return F[t.f](t.g, sh); } if (t.o === 'neg') return -num(run(t.a, sh)); if (!t.o) return t.b;
      const a = run(t.a, sh), b = run(t.b, sh); if (t.o === '&') return `${a == null ? '' : a}${b == null ? '' : b}`; if (/[=<>]/.test(t.o)) { const d = cmp(a, b); return {'=': d === 0, '<>': d !== 0, '<': d < 0, '>': d > 0, '<=': d <= 0, '>=': d >= 0}[t.o]; }
      const x = num(a), y = num(b); if (t.o === '/' && !y) throw new Error('0으로 나눔'); return t.o === '+' ? x + y : t.o === '-' ? x - y : t.o === '*' ? x * y : x / y;
    };
    return val(sheet, at);
  }
  /* 공식 파일에서 칸 자리를 제목으로 찾음(칸이 옮겨 가도 읽히게). 제목이 다르면 공식 계산기가 아니라고 봄 */
  const HSR_IN = {cat: /^hsr category/i, food: /^food$/i, co: /^company/i, kj: /^energy/i, sat: /^saturated fat/i, sug: /^total sugars/i, na: /^sodium/i, fib: /^fibre/i, pro: /^protein/i, fc: /^concentrated fruit/i, fv: /^fvnl/i, n: /^hsr profiler score/i, st: /^hsr star points/i, base: /^total baseline points/i, mod: /^total modifying points/i}, HSR_BV = {food: /^product/i, co: /^company/i, kj: /^energy/i, sug: /^total sugars/i, fv: /^fvnl/i, n: /^points$/i, st: /^hsr star points/i};
  async function hsrBook(buf) {
    const b = await xlOpen(buf), no = () => { throw new Error('건강별점 공식 계산기(HSR Calculator) 파일이 아닙니다'); }; if (!b.list.some((f) => f.name === 'xl/workbook.xml')) no();
    const wb = await b.get('xl/workbook.xml'), rel = await b.get('xl/_rels/workbook.xml.rels'), str = b.list.some((f) => f.name === 'xl/sharedStrings.xml') ? ((await b.get('xl/sharedStrings.xml')).match(/<si>[\s\S]*?<\/si>|<si\/>/g) || []).map((s) => xlUn((s.replace(/<rPh[\s\S]*?<\/rPh>/g, '').match(/<t[^>]*>[\s\S]*?<\/t>/g) || []).map((x) => x.replace(/<[^>]+>/g, '')).join(''))) : [];
    const path = {}; (wb.match(/<sheet\b[^>]*>/g) || []).forEach((s) => { const id = /r:id="([^"]+)"/.exec(s), r = id && new RegExp(`<Relationship\\b[^>]*\\bId="${id[1]}"[^>]*>`).exec(rel), t = r && /Target="([^"]+)"/.exec(r[0]); if (t) path[xlUn(/\bname="([^"]*)"/.exec(s)[1])] = 'xl/' + t[1].replace(/^\/?(xl\/)?/, ''); });
    const S = Object.keys(path).find((n) => /^hsr calculator$/i.test(n)), B = Object.keys(path).find((n) => /^non-dairy beverages/i.test(n)); if (!S || !B) no();
    const sheets = {}, xml = {}; for (const n of Object.keys(path)) { if (/^details/i.test(n)) continue; xml[n] = await b.get(path[n]); sheets[n] = xlSheet(xml[n], str, n === S ? 2 : n === B ? 40 : 0); }
    const map = (n, want) => { const out = {}; for (let c = 1; c <= 60; c++) { const h = sheets[n].get(xlName(c) + '1'), t = h && typeof h.v === 'string' ? h.v.replace(/\s+/g, ' ').trim() : ''; Object.keys(want).forEach((k) => { if (!out[k] && want[k].test(t)) out[k] = xlName(c) + '2'; }); } if (Object.keys(want).some((k) => !out[k])) no(); return out; };
    const at = map(S, HSR_IN), bv = map(B, HSR_BV), cats = {}; Object.keys(sheets).forEach((n) => { if (/^lookups$/i.test(n)) sheets[n].forEach((c) => { const m = typeof c.v === 'string' && /^(1D|2D|2|3D|3) - /.exec(c.v); if (m && !cats[m[1]]) cats[m[1]] = c.v; }); }); if (Object.keys(cats).length < 5) no();
    const hist = Object.keys(sheets).filter((n) => /amendments/i.test(n)).flatMap((n) => [...sheets[n].values()].map((c) => (typeof c.v === 'string' ? /^version\s+(\d+(?:\.\d+)?)\s*$/i.exec(c.v) : null)).filter(Boolean).map((m) => m[1]));
    const book = {b, path, xml, sheets, S, B, at, bv, cats, ver: hist.length ? hist[hist.length - 1] : '', wb}; hsrRun(book, {kj: 1000, sat: 1, sug: 5, na: 300, fib: 2, pro: 6, fc: 0, fv: 0}, '2'); hsrRun(book, {kj: 100, sug: 5, fv: 0}, '1'); return book; // 한 번씩 돌려 보고 계산식을 못 읽으면 여기서 멈춤
  }
  const hsrCells = (k, q, c, food, co) => { const one = c === '1', m = one ? k.bv : k.at, o = {}; ['kj', 'sat', 'sug', 'na', 'fib', 'pro', 'fc', 'fv'].forEach((n) => { if (m[n]) o[m[n]] = q[n] || 0; }); o[m.food] = food || 'Product'; if (co) o[m.co] = co; if (!one) o[m.cat] = k.cats[c]; return o; };
  // 공식 파일의 계산식으로 셈: 별, 점수, 기본 점수, 빼 준 점수
  function hsrRun(k, q, c) {
    const one = String(c) === '1', sh = one ? k.B : k.S, m = one ? k.bv : k.at, over = hsrCells(k, q, String(c)), get = (n) => (m[n] ? xlCalc(k.sheets, sh, m[n], over) : null), st = get('st'); if (typeof st !== 'number' || st < 1 || st > 10) throw new Error('공식 계산식의 결과를 읽지 못했습니다');
    return {star: st / 2, n: get('n'), base: get('base'), mod: get('mod')};
  }
  // 값을 채운 공식 파일. 그 줄의 예전 결과는 지우고, 열 때 엑셀이 다시 셈하게 함
  async function hsrFill(k, q, c, food, co) {
    const n = String(c) === '1' ? k.B : k.S, put = hsrCells(k, q, String(c), food, co), xml = k.xml[n].replace(/(<row\b[^>]*?\br="2"[^>]*>)([\s\S]*?)(<\/row>)/, (a, h, body, t) => {
      const l = (body.match(/<c\b[^>]*?(?:\/>|>[\s\S]*?<\/c>)/g) || []).map((s) => [/\br="([A-Z]+)\d+"/.exec(s)[1], s]);
      Object.entries(put).forEach(([ref, v]) => { const col = ref.replace(/\d+/, ''), i = l.findIndex((x) => x[0] === col), st = i >= 0 ? (/\bs="\d+"/.exec(l[i][1]) || [''])[0] : '', s = `<c r="${ref}"${st ? ' ' + st : ''}${typeof v === 'number' ? `><v>${v}</v>` : ` t="inlineStr"><is><t xml:space="preserve">${xlEsc(v)}</t></is>`}</c>`; if (i >= 0) l[i][1] = s; else l.push([col, s]); });
      return h + l.sort((x, y) => xlCol(x[0]) - xlCol(y[0])).map(([, s]) => (/<f\b/.test(s) ? s.replace(/<v>[\s\S]*?<\/v>/, '').replace(/(<c\b[^>]*?) t="\w+"/, '$1') : s)).join('') + t;
    });
    const wb = /<calcPr\b/.test(k.wb) ? k.wb.replace(/<calcPr\b/, '<calcPr fullCalcOnLoad="1"') : k.wb.replace('</workbook>', '<calcPr fullCalcOnLoad="1"/></workbook>');
    return xlSave(k.b, {[k.path[n]]: xml, 'xl/workbook.xml': wb});
  }
  /* 공식 엑셀 계산기 끝 */

  /* ---------- 나라별 통관 기준 (v39, aT 파일데이터 3종) ----------
     사람이 공공데이터포털에서 받은 CSV 를 브라우저에서 읽어, 화면에 필요한 칸만 골라 나라 순서로 묶습니다(시트에는 app.js cusImport 가 보냄).
     열 이름은 2026-12-25 에 받은 실제 파일의 이름을 먼저, 비슷한 이름도 함께 찾습니다. 포털이 파일을 바꿀 수 있어
     못 찾으면 무엇이 없고 파일에 어떤 열이 있는지 알려 주고, 쓰지 않은 열은 '조건·비고'에 이름과 함께 남깁니다. */
  const CUS_CTRY = [['ctry', '나라', ['수출국가명', '수입국가명', '수출대상국가명', '수출대상국가', '수출대상국', '수출국가', '수입국가', '대상국가', '국가명', '국가', '나라', '수출국', '수입국']]];
  const CUS_STD = (name, limit) => CUS_CTRY.concat([['food', '한국 식품유형', ['한국 식품유형', '한국식품유형명', '국내 식품유형', '식품유형명', '식품유형']], ['local', '수출국 식품유형', ['수출국 식품유형', '수출국가 식품유형', '수입국 식품유형', '해외 식품유형', '현지 식품유형']],
    ['name', '물질명', name], ['limit', '기준', limit], ['note', '조건·비고', ['비고', '사용조건', '조건', '제한사항', '참고사항']], ['kind', '구분', ['구분', '물질구분명', '구분명', '분류']]]);
  const CUS = {
    add: {ko: '식품첨가물 사용기준', id: '15177492', need: ['ctry', 'food', 'name', 'limit'], cols: CUS_STD(['물질명', '식품첨가물명', '첨가물명', '식품첨가물', '첨가물', '성분명'], ['물질 사용 기준', '사용기준', '첨가물 사용기준', '허용기준', '최대사용량', '최대허용량', '사용량', '기준값', '기준치', '기준'])},
    res: {ko: '유해물질 잔류허용기준', id: '15177496', need: ['ctry', 'food', 'name', 'limit'], cols: CUS_STD(['물질명', '유해물질명', '유해물질', '성분명'], ['잔류허용기준', '허용기준', '최대허용량', '기준값', '기준치', '기준'])},
    case: {ko: '농식품 통관문제 사례', id: '15071796', need: ['ctry', 'item', 'why'], cols: CUS_CTRY.concat([['ym', '발생연월', ['발생연월', '발생년월', '발생일자', '발생일', '통보일자']], ['big', '대분류', ['대분류명', '대분류']], ['item', '품목', ['품목명', '제품명', '품목']],
      ['place', '검역소', ['검역소정보', '검역소', '검역소명']], ['why', '사유', ['사유정보', '사유', '거부사유', '위반내용', '부적합사유']], ['act', '조치', ['조치사항', '조치', '조치내용']], ['kind', '구분', ['구분명', '구분']]])}
  };
  // 시트에 넣는 줄 수 한도. 넘으면 우리 제품과 가까운 식품유형(통관 사례는 한국산도)만 남깁니다
  const CUS_MAX = 60000;
  const cusHead = (h) => str(h).replace(/^\uFEFF/, '').replace(/[\s_()\[\]·ㆍ/.\-]/g, '');
  // 머리글 → {ix: {칸: 열 번호}, miss: [없는 칸]}. 똑같은 이름을 모두 먼저 찾고, 남은 열에서 이름이 들어 있는 것
  function cusCols(kind, row) {
    const head = row.map(cusHead), ix = {}, used = new Set(), C = CUS[kind];
    const put = (k, i) => { ix[k] = i; used.add(i); };
    C.cols.forEach(([k, , names]) => { for (const n of names) { const i = head.findIndex((h, j) => h === cusHead(n) && !used.has(j)); if (i >= 0) return put(k, i); } });
    C.cols.forEach(([k, , names]) => { if (ix[k] != null) return; for (const n of names) { const i = head.findIndex((h, j) => !used.has(j) && cusHead(n).length > 1 && h.includes(cusHead(n)) && !/일자|일시|번호|코드|주소|URL/i.test(h) && !(k === 'ctry' && /유형|품목/.test(h))); if (i >= 0) return put(k, i); } });
    return {ix, miss: C.need.filter((k) => ix[k] == null)};
  }
  // 다른 칸에 넣을 파일을 고른 것인지: 머리글의 뚜렷한 낱말 → 파일 이름
  function cusKindOf(row, file) {
    const h = row.map(cusHead).join('|'), f = str(file).normalize('NFC');
    if (/사유정보|발생연월|검역소/.test(h)) return 'case';
    if (/잔류허용|유해물질/.test(h)) return 'res';
    if (/첨가물|사용기준/.test(h)) return 'add';
    return /통관\s*문제/.test(f) ? 'case' : /잔류\s*허용/.test(f) ? 'res' : /첨가물/.test(f) ? 'add' : '';
  }
  // 우리말 나라 이름 → 코드. 나라가 아닌 기구는 EU · CODEX · GCC(걸프) · EAEU(유라시아)
  const CUS_ALIAS = {'유럽연합': 'EU', '유럽': 'EU', 'eu': 'EU', 'codex': 'CODEX', '코덱스': 'CODEX', '국제식품규격위원회': 'CODEX', '국제식품규격': 'CODEX', 'gcc': 'GCC', '걸프협력회의': 'GCC', '걸프협력이사회': 'GCC', 'eaeu': 'EAEU', '유라시아경제연합': 'EAEU',
    '호주': 'AU', '터키': 'TR', '튀르키예': 'TR', 'uae': 'AE', '아랍에미리트연합': 'AE', '아랍에미리트연합국': 'AE', '사이프러스': 'CY', '키프로스공화국': 'CY', '체코공화국': 'CZ', '북아일랜드': 'GB', '타이완': 'TW', '타이': 'TH', '사우디': 'SA', '남아공': 'ZA', '러시아연방': 'RU', '마카오': 'MO', '홍콩': 'HK', '미얀마': 'MM'};
  let cusNames = null;
  function cusOne(s) {
    const k = s.replace(/\s+/g, '').toLowerCase();
    if (!k) return '';
    if (CUS_ALIAS[k]) return CUS_ALIAS[k];
    if (!cusNames) {
      cusNames = {};
      try { const dn = new Intl.DisplayNames(['ko'], {type: 'region'}), A = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ'; for (const a of A) for (const b of A) { const c = a + b, n = dn.of(c); if (n && n !== c && ktCode(c) === c) cusNames[n.replace(/\(.*\)/, '').replace(/\s+/g, '').toLowerCase()] = c; } } catch (e) { /* Intl 이 없으면 별칭만 */ }
    }
    const v = cusNames[k] || ktCountry(s);
    return /^[A-Z]{2}$/.test(v) ? v : '';
  }
  // '유럽연합(EU)' · '호주/뉴질랜드'(두 나라) · 'USA'. 모르면 빈 배열
  function cusCountry(raw) {
    const s = str(raw).normalize('NFC'), bare = s.replace(/[(（\[].*?[)）\]]/g, ' ').trim(), one = cusOne(bare) || cusOne((/[(（]([^)）]+)/.exec(s) || [])[1] || '');
    if (one) return [one];
    const list = bare.split(/\s*(?:[,/·ㆍ&+]|\s및\s)\s*/).filter(Boolean).map(cusOne);
    return list.length > 1 && list.every(Boolean) ? [...new Set(list)] : [];
  }
  // 우리 제품(부침·튀김·치킨튀김가루, 김치전믹스)과 가까운 식품유형·품목. 어디까지나 처음에 골라 두는 값이고 화면에서 바꿀 수 있음.
  // aT 기준 파일은 곡류가공품을 따로 두지 않고 윗갈래인 '기타 농산가공품류'로 묶음. mix 가 먼저 골라지고 flour·kimchi 는 가까운 유형으로만 나옴
  const cusTag = (s) => (/곡류\s*가공품|기타\s*농산\s*가공품|부침\s*가루|튀김\s*가루|프리믹스|제조용\s*혼합물|가루\s*반죽/.test(s) ? 'mix' : /^밀가루류?$/.test(str(s)) ? 'flour' : /^김치/.test(str(s)) ? 'kimchi' : '');
  // '기타 농산가공품류'에는 과일·채소도 들어 있어, 수출국 식품유형 이름으로 앞에 보일 것을 고름: 반죽·튀김옷 → 곡물·가루 → 모든 식품 → 나머지
  const cusNear = (s) => (/튀김\s*(가루|반죽)|배터\s*\(|반죽\s*\(|코팅용\s*반죽|브레딩|프리믹스|베이킹제품용|베이커리\s*제품용|batter|breading|premix/i.test(s) ? 0 : /곡류|곡분|곡물|밀가루|전분|세몰리나|cereal|flour|starch/i.test(s) && !/디저트|스낵|간식|dessert|snack/i.test(s) ? 1 : /모든\s*식품|all foods/i.test(s) ? 2 : 3);
  const cusYm = (v) => { const m = /^(20\d{2})\s*[.\-/년]?\s*(1[0-2]|0?[1-9])(?!\d{3})/.exec(str(v)); return m ? m[1] + '-' + m[2].padStart(2, '0') : ''; };
  const cusFileDate = (f) => { const m = /(20\d{2})[-_.]?(0[1-9]|1[0-2])[-_.]?(0[1-9]|[12]\d|3[01])(?!\d)/.exec(str(f)); return m ? m.slice(1).join('-') : ''; };
  // rows: csvParse 결과(머리글 포함). recs 는 나라 순서. 시트 탭의 칸 순서(Code.gs CUS)와 같아야 함
  //   add·res [나라, 한국 식품유형, 수출국 식품유형, 물질명, 기준, 조건·비고, 구분, 우리 제품]
  //   case    [나라, 발생연월, 품목, 대분류, 사유, 조치, 검역소, 한국산 Y, 우리 제품]
  function cusClean(kind, rows, o) {
    const rd = cusReader(kind, o);
    rows.forEach(rd.add);
    return rd.end();
  }
  // 한 줄씩 받는 읽기(식품첨가물 실제 파일은 101만 줄). add(칸 배열) → end(): cusClean 결과
  function cusReader(kind, o) {
    o = o || {};
    const C = CUS[kind], file = str(o.file), max = o.max || CUS_MAX, STD = kind !== 'case', HEAD = 5;
    const ctryOf = new Map(), unknown = new Map(), yms = new Set();
    let m = null, names = [], rest = [], head = [], seen = new Set(), recs = [], rows = 0, all = 0, blank = 0, dup = 0, home = 0, other = 0, over = false;
    const clip = (s, n) => (s.length > n ? s.slice(0, n - 1) + '…' : s), near = (x) => x[x.length - 1] || (!STD && x[7] === 'Y');
    const cell = (r, k) => (m.ix[k] == null ? '' : str(r[m.ix[k]]).replace(/\s+/g, ' '));
    // 머리글 위에 제목 줄이 있을 수 있어 앞 5줄에서 찾음
    function start() {
      if (!head.length || !head[0].some((c) => str(c))) throw new Error('빈 파일입니다. 공공데이터포털에서 다시 받아 주세요.');
      let hi = 0; m = cusCols(kind, head[0]);
      for (let i = 1; m.miss.length && i < head.length; i++) { const t = cusCols(kind, head[i]); if (!t.miss.length) { hi = i; m = t; } }
      const is = cusKindOf(head[hi], file);
      if (is && is !== kind) throw new Error(`이 파일은 ‘${CUS[is].ko}’ 파일로 보입니다. 그 자료의 버튼으로 넣어 주세요.`);
      names = head[hi].map((h) => str(h).replace(/^\uFEFF/, '')); const nm = (k) => C.cols.find((c) => c[0] === k);
      if (m.miss.length) throw new Error(`‘${C.ko}’에 꼭 필요한 열을 찾지 못했습니다: ${m.miss.map((k) => `${nm(k)[1]}(찾은 이름: ${nm(k)[2].slice(0, 4).join(', ')})`).join(' / ')}. 이 파일의 열: ${names.slice(0, 20).map((n) => (n.length > 24 ? n.slice(0, 24) + '…' : n) || '(빈 이름)').join(', ')}`);
      const at = Object.values(m.ix); rest = names.map((n, i) => [n, i]).filter(([n, i]) => n && !at.includes(i) && !/^(no|번호|순번|연번)$/i.test(n));
      const body = head.slice(hi + 1); head = null; body.forEach(row);
    }
    function row(r) {
      rows++;
      const raw = cell(r, 'ctry');
      if (C.need.some((k) => k !== 'limit' && !cell(r, k))) { blank++; return; }
      let cs = ctryOf.get(raw); if (!cs) ctryOf.set(raw, cs = cusCountry(raw));
      if (!cs.length) { unknown.set(raw, (unknown.get(raw) || 0) + 1); return; }
      // 수출국 기준만 필요하므로 대한민국 줄은 뺌. 식품첨가물 파일에는 유해물질 파일과 같은 줄이 섞여 있어 그것도 뺌
      if (STD && cs[0] === 'KR') { home++; return; }
      if (kind === 'add' && /^유해물질/.test(cell(r, 'kind'))) { other++; return; }
      const tag = cusTag(cell(r, STD ? 'food' : 'item')), kr = !STD && /^(한국|국내|우리)/.test(cell(r, 'kind')) ? 'Y' : '';
      const ym = STD ? '' : cusYm(cell(r, 'ym')); if (ym) yms.add(ym);
      if (over && !tag && !kr) { all += cs.length; return; }
      const extra = STD ? clip([cell(r, 'note')].concat(rest.map(([n, i]) => (str(r[i]) ? `${n}: ${str(r[i])}` : ''))).filter(Boolean).join(' · ').replace(/\s+/g, ' '), 400) : '';
      cs.forEach((c) => {
        const x = STD ? [c, clip(cell(r, 'food'), 80), clip(cell(r, 'local'), 200), clip(cell(r, 'name'), 200), clip(cell(r, 'limit'), 400) || '값 없음', extra, clip(cell(r, 'kind'), 60), tag]
          : [c, ym, clip(cell(r, 'item'), 200), clip(cell(r, 'big'), 60), clip(cell(r, 'why'), 400), clip(cell(r, 'act'), 80), clip(cell(r, 'place'), 80), kr, tag];
        // 기준은 똑같은 줄을 한 번만. 통관 사례는 같은 내용이 여러 건일 수 있어 그대로 둠
        if (STD) { const k = x.join('\u0001'); if (seen.has(k)) { dup++; return; } seen.add(k); }
        all++; recs.push(x);
      });
      if (!over && recs.length > max) { over = true; recs = recs.filter(near); seen = new Set(STD ? recs.map((x) => x.join('\u0001')) : []); }
      if (over && recs.length > max) tooMany();
    }
    function tooMany() {
      throw new Error(`줄이 너무 많습니다(${all.toLocaleString('ko-KR')}줄${recs.length ? ' 넘게 읽음' : ''}, 한도 ${max.toLocaleString('ko-KR')}줄). 우리 제품과 가까운 줄만 골라도 ${recs.length ? '한도를 넘어' : '남는 줄이 없어'} 넣지 않았습니다.`);
    }
    function add(r) {
      if (!head) return row(r);
      head.push(r);
      if (head.length >= HEAD || !cusCols(kind, r).miss.length) start();
    }
    function end() {
      if (head) start();
      const lost = [...unknown].sort((a, b) => b[1] - a[1]);
      if (!recs.length) {
        if (over) tooMany();
        throw new Error(lost.length ? `나라 이름을 하나도 알아보지 못했습니다. ‘${names[m.ix.ctry]}’ 열의 값: ${lost.slice(0, 5).map(([n]) => n.slice(0, 30)).join(', ')}` : home || other ? '파일에 다른 나라의 기준이 없습니다. 받은 파일이 맞는지 확인해 주세요.' : '머리글 아래에 읽을 줄이 없습니다. 파일이 끝까지 받아졌는지 확인해 주세요.');
      }
      // 발생연월을 믿을 수 있는지: 2026년 3월까지의 자료가 모든 줄을 2026년으로 적은 적이 있음(파일 날짜보다 뒤의 달이 나옴)
      const date = cusFileDate(file), last = [...yms].sort().pop() || '', oneYear = new Set([...yms].map((y) => y.slice(0, 4))).size === 1;
      const ymOk = !!last && last <= (date || o.today || todayKST()).slice(0, 7) && !(oneYear && yms.size === 12 && !date);
      // 나라 순서. 같은 나라에서는 기준은 부침·튀김가루에 가까운 수출국 유형부터, 사례는 발생연월을 믿을 수 있으면 최근 것부터
      const rank = new Map(), rk = (x) => { if (!STD) return 0; let v = rank.get(x[2]); if (v == null) rank.set(x[2], v = cusNear(x[2])); return v; };
      recs = recs.map((r, i) => [r, i]).sort(([a, i], [b, j]) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : rk(a) - rk(b) || (!STD && ymOk && a[1] !== b[1] ? (a[1] > b[1] ? -1 : 1) : i - j))).map(([r]) => r);
      return {kind, recs, rows, all, over, blank, dup, home, other, lost, date, ymOk: STD ? null : ymOk, cols: C.cols.filter(([k]) => m.ix[k] != null).map(([k, ko]) => [ko, names[m.ix[k]]]), rest: STD ? rest.map(([n]) => n) : []};
    }
    return {add, end};
  }

  const api = {
    CUS, CUS_MAX, cusCols, cusCountry, cusClean, cusReader, cusTag, cusYm,
    NIP, nipCalc, nipOwn, nipFmt, npcBackup, nipLabel, labelSvg, labelPdf, GOV, GOV_F, govNums, govSteps, govText, govLabel, ORIGIN, originForms, originPct, originBar, originText, originLabel, originGov, ORIGIN_GOV, IF_G, IF_STD, IF_CAT, ifParse, ifCat, ifKo, ifYm, ifRows, ifMerge, ifPick, AU_FOOD, AU_RISK, AU_HSR, AU_CHAR, AU_AL, auKey, auIndex, auAdd, auParse, auFind, auRun, auText, auClaims, auReduce, auNpsc, auHsr, auHsrUp, auHand, auSig0, xlOpen, xlSave, xlParse, xlSheet, xlCalc, hsrBook, hsrRun, hsrFill, auChar, labelRev, labelState, labelAllergens, labelFda, labelFsa,
    BOXES, PALLETS, PL_GAP, PL_TOP, PL_LCL, packFloor, loadOne, palStack, palMost, palOne, loadPlan, ceil4, PRICE_HOME, supplyUsd, marginOf, markup, priceQuote, priceShare, comextPick, RT_HS, RT_MK, retailBack, retailUp, dutyRead, dutyKo, rateUse, tariffPick, rooPick, demandFill, moneyIn, priceMiss, fxGap,
    SALES, SALES_BY, PHASES, ACTIONS, ACTION_BY, PRODUCTS, PRODUCT_BY, TPLS, TPL_BY, tplOf, PERSON, MAIL, LI, MANAGED, MANUAL_CHECKS, COLD_MAIL, REPLY_SALES,
    PRIORITY, PRIORITY_BY, STAGES, isValid, isUnv, priorityOf, stagesOf, addrKey, applyGmail, fuPick,
    build, classify, followup, mapHeader, shortLabel, normalizeResponse, readMemo, productKeys, companyKey, linkedinKey,
    personKey, mailKey, FIT, fryLine, fitEval, fitTotal, fitBand, fitWhyNot, needFit, checklist, leftTokens, wordsOf, prodsIn, markSent, sentDates, alreadySent, linkedinNote, category, domainMatches, lawHint,
    search, parseQuery, applyOrigin,
    todayKST, addBiz, bizDays, dayDiff, md2, isEmail, ktClean, ktNameWhy, ktCountry, ktHs, ktFood
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.LKPipeline = api;
})(typeof self !== 'undefined' ? self : this);
