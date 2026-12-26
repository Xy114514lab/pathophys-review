(() => {
  'use strict';

  const STORAGE_KEY = 'xi_mengti_v1';
  const LETTERS = ['A', 'B', 'C', 'D', 'E'];

  const BUILTIN_SYNONYMS = {
    '党的领导': ['中国共产党领导', '党领导', '党中央领导', '坚持党的领导'],
    '全面依法治国': ['依法治国', '法治'],
    '全体人民共同富裕': ['共同富裕', '共富'],
    '人民立场': ['以人民为中心', '人民至上', '站在人民立场'],
    '政治认同': ['两个确立', '两个维护', '四个意识', '四个自信'],
    '理论学习': ['学习理论', '学党史', '习近平新时代中国特色社会主义思想'],
    '理想信念': ['坚定理想', '坚定信念', '听党话跟党走'],
    '专业报国': ['立足专业', '学好专业', '专业本领'],
    '绿水青山': ['生态文明', '绿色发展', '绿色低碳', '两山'],
    '科技创新': ['科技自立自强', '自立自强', '创新驱动'],
    '对外开放': ['高水平对外开放', '开放发展'],
    '志愿服务': ['社会实践', '公益服务', '基层志愿'],
  };

  function getData() {
    const d = window.XI_MENGTI_DATA;
    if (!d || !Array.isArray(d.objective) || !Array.isArray(d.subjective)) return null;
    if (!d._indexed) {
      d._objMap = {};
      d.objective.forEach((q) => { d._objMap[q.id] = q; });
      d._subjMap = {};
      d.subjective.forEach((q) => { d._subjMap[q.id] = q; });
      d._ruleMap = {};
      (d.rules || []).forEach((r) => { d._ruleMap[r.id] = r; });
      d._pairItemMap = {};
      d._pairBySource = {};
      (d.confusionPairs || []).forEach((g) => {
        (g.items || []).forEach((it) => {
          it._groupId = g.id;
          it._groupTitle = g.title;
          d._pairItemMap[it.pairId] = it;
          if (it.source) d._pairBySource[it.source] = g;
        });
      });
      d._indexed = true;
    }
    return d;
  }

  function defaultStore() {
    return {
      version: 1,
      prefs: {
        tab: 'obj',
        objFilter: 'ALL',
        objOrder: 'seq',
        objTimerSec: 0,
        objAssist: false,
        cueMode: 'blitz',
        cueFilter: 'ALL',
        cueTimerSec: 0,
        cueMask: true,
        subjMode: 'assemble',
        subjFilter: 'ALL',
        subjReviewView: 'points',
        weakFilter: 'ALL',
      },
      objRecords: {},
      cueStats: {
        bestStreak: 0,
        streak: 0,
        totalDone: 0,
        totalCorrect: 0,
        weakRules: {},
        weakPairs: {},
      },
      subjRecords: {},
    };
  }

  const VALID_SUBJ_STATUS = new Set(['weak', 'consolidating', 'mastered']);

  function clampRate(val) {
    const n = Number(val);
    if (!Number.isFinite(n)) return 0;
    return Math.max(0, Math.min(100, Math.round(n)));
  }

  function sanitizeSubjRecords(raw) {
    const out = {};
    if (!raw || typeof raw !== 'object') return out;
    Object.entries(raw).forEach(([id, rec]) => {
      if (!rec || typeof rec !== 'object') return;
      const lastRate = clampRate(rec.lastRate);
      const bestRate = Math.max(lastRate, clampRate(rec.bestRate));
      const status = VALID_SUBJ_STATUS.has(rec.status) ? rec.status : getLevelFromRate(lastRate);
      const lastMode = ['assemble', 'dictate', 'review'].includes(rec.lastMode) ? rec.lastMode : 'assemble';
      const lastMissed = Array.isArray(rec.lastMissed) ? rec.lastMissed.map((x) => String(x)).filter(Boolean) : [];
      const attempts = Number.isFinite(Number(rec.attempts)) ? Math.max(0, Math.round(Number(rec.attempts))) : 1;
      const ts = Number.isFinite(Number(rec.ts)) ? Number(rec.ts) : 0;
      out[id] = { status, lastRate, bestRate, lastMode, lastMissed, attempts, ts };
    });
    return out;
  }

  function sanitizeObjRecords(raw) {
    const out = {};
    if (!raw || typeof raw !== 'object') return out;
    Object.entries(raw).forEach(([id, rec]) => {
      if (!rec || typeof rec !== 'object') return;
      out[id] = {
        choice: typeof rec.choice === 'string' ? normAns(rec.choice) : '',
        correct: !!rec.correct,
        uncertain: !!rec.uncertain,
        assisted: !!rec.assisted,
        ms: Number.isFinite(Number(rec.ms)) ? Math.max(0, Number(rec.ms)) : 0,
        attempts: Number.isFinite(Number(rec.attempts)) ? Math.max(0, Math.round(Number(rec.attempts))) : 1,
        ts: Number.isFinite(Number(rec.ts)) ? Number(rec.ts) : 0,
      };
    });
    return out;
  }

  function sanitizeWeakMap(raw) {
    const out = {};
    if (!raw || typeof raw !== 'object') return out;
    Object.entries(raw).forEach(([id, info]) => {
      if (!info || typeof info !== 'object') return;
      const wc = Number.isFinite(Number(info.wrongCount)) ? Math.max(0, Math.round(Number(info.wrongCount))) : 0;
      if (wc > 0) out[id] = { wrongCount: wc, ts: Number.isFinite(Number(info.ts)) ? Number(info.ts) : 0 };
    });
    return out;
  }

  function loadStore() {
    const def = defaultStore();
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return def;
      const p = JSON.parse(raw);
      if (!p || typeof p !== 'object') return def;
      const cs = p.cueStats && typeof p.cueStats === 'object' ? p.cueStats : {};
      const num0 = (v) => (Number.isFinite(Number(v)) ? Math.max(0, Math.round(Number(v))) : 0);
      return {
        version: 1,
        prefs: { ...def.prefs, ...(p.prefs && typeof p.prefs === 'object' ? p.prefs : {}) },
        objRecords: sanitizeObjRecords(p.objRecords),
        cueStats: {
          bestStreak: num0(cs.bestStreak),
          streak: num0(cs.streak),
          totalDone: num0(cs.totalDone),
          totalCorrect: num0(cs.totalCorrect),
          weakRules: sanitizeWeakMap(cs.weakRules),
          weakPairs: sanitizeWeakMap(cs.weakPairs),
        },
        subjRecords: sanitizeSubjRecords(p.subjRecords),
      };
    } catch {
      return def;
    }
  }

  let store = loadStore();

  function saveStore() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(store));
    } catch {}
  }

  // Runtime ephemeral UI state
  const rt = {
    mainEl: null,
    callbacks: { onUpdateSidebar: null, showToast: null, onBackDashboard: null },
    // Tab 1: Objective
    objIdx: 0,
    objRandOrder: null,
    objMultiDraft: new Set(),
    objHintLevel: 0, // 0 none, 1 keywords, 2 rule title
    objSheetOpen: false,
    objStartedAt: Date.now(),
    objTimerId: null,
    objTimerQid: null,
    objTimerSec: 0,
    objDeadlineAt: 0,
    objTimeLeft: 0,
    objTimedOut: false,
    objSessionStreak: 0,
    objExtOpen: false,
    objExtDraft: new Set(),
    objExtResult: null,
    // Tab 2: Cue blitz & match
    blitzList: [],
    blitzIdx: 0,
    blitzOptions: [],
    blitzMultiDraft: new Set(),
    blitzAnswered: null, // { picked: Set/array, correct: bool }
    blitzHint: false,
    blitzTimerId: null,
    blitzTimerRuleId: null,
    blitzTimerSec: 0,
    blitzDeadlineAt: 0,
    blitzTimeLeft: 0,
    blitzTimedOut: false,
    matchGroupId: 'RANDOM5',
    matchItems: [],
    matchRightOrder: [],
    matchSelLeft: null,
    matchSelRight: null,
    matchMatchedIds: new Set(),
    matchWrongPair: null,
    matchWrongTip: '',
    matchMistakeIds: new Set(),
    matchStartedAt: 0,
    matchFinishedMs: 0,
    tableSearch: '',
    tableRevealed: new Set(),
    // Tab 3: Subjective
    subjIdx: 0,
    subjPinnedId: null,
    subjShowMaterial: false,
    subjHighlightTrigger: false,
    subjShowFirstChar: false,
    subjPoolQid: null,
    subjPool: [], // [{ text, isTrue, isCurated }]
    subjSel: [], // selected indices in order
    subjAssembleQid: null,
    subjAssembleResult: null,
    subjDictateText: '',
    subjDictateQid: null,
    subjDictateResult: null,
    subjDictateRevealed: new Set(),
    subjDictateManualHits: new Set(),
    // Tab 4: Weak practice
    weakActive: false,
    weakQueue: [],
    weakIdx: 0,
    weakObjDraft: new Set(),
    weakObjAnswered: null,
    weakCueOptions: [],
    weakCueDraft: new Set(),
    weakCueAnswered: null,
    // Modal
    tplModalOpen: false,
  };

  function toast(msg) {
    if (rt.callbacks.showToast) rt.callbacks.showToast(msg);
  }

  function esc(str) {
    return String(str ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function shuffle(arr) {
    const a = arr.slice();
    for (let i = a.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [a[i], a[j]] = [a[j], a[i]];
    }
    return a;
  }

  function normAns(a) {
    return String(a || '').toUpperCase().split('').filter((c) => LETTERS.includes(c)).sort().join('');
  }

  function isObjCorrect(q, choice) {
    return normAns(choice) === normAns(q.answer);
  }

  function highlightAnchorFirst(rawText, anchor) {
    const text = String(rawText ?? '');
    const anc = String(anchor || '');
    if (!anc) return esc(text);
    const idx = text.indexOf(anc);
    if (idx < 0) return esc(text);
    return esc(text.slice(0, idx)) + '<mark class="mt-hl">' + esc(anc) + '</mark>' + esc(text.slice(idx + anc.length));
  }

  function highlightText(rawText, keywords) {
    const safe = esc(rawText);
    if (!keywords || !keywords.length) return safe;
    const uniq = [...new Set(keywords.map((k) => String(k || '').trim()).filter((k) => k.length >= 2))]
      .sort((a, b) => b.length - a.length);
    if (!uniq.length) return safe;
    const escapedPat = uniq.map((k) => esc(k).replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|');
    if (!escapedPat) return safe;
    return safe.replace(new RegExp(`(${escapedPat})`, 'g'), '<mark class="mt-hl">$1</mark>');
  }

  function normZh(s) {
    return String(s || '')
      .replace(/[０-９]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0xFEE0))
      .replace(/[Ａ-Ｚａ-ｚ]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0xFEE0))
      .toLowerCase()
      .replace(/[\s（）()\[\]【】《》“”"'‘’、，,。.：:；;？！?!·—\-/+]+/g, '');
  }

  function stripLeadVerb(core) {
    return core.replace(/^(坚持|推进|加强|做到|实现|建设|维护|促进|推动|增强|树立|践行|立足|牢记|要把|要)/, '');
  }

  function getBigrams(core) {
    const set = new Set();
    if (core.length < 2) {
      if (core) set.add(core);
      return set;
    }
    for (let i = 0; i < core.length - 1; i++) set.add(core.slice(i, i + 2));
    return set;
  }

  function bigramRecall(userCore, targetCore) {
    const tb = getBigrams(targetCore);
    if (!tb.size) return 0;
    const ub = getBigrams(userCore);
    let hit = 0;
    tb.forEach((bg) => { if (ub.has(bg)) hit++; });
    return hit / tb.size;
  }

  function clearTimers() {
    if (rt.objTimerId) { clearInterval(rt.objTimerId); rt.objTimerId = null; }
    if (rt.blitzTimerId) { clearInterval(rt.blitzTimerId); rt.blitzTimerId = null; }
  }

  // ===================== WEAK POOL COMPUTATION =====================

  function getWeakBuckets() {
    const d = getData();
    if (!d) return { obj: [], cue: [], subj: [], total: 0 };
    const obj = [];
    d.objective.forEach((q) => {
      const r = store.objRecords[q.id];
      if (r && (!r.correct || r.uncertain)) {
        obj.push({ kind: 'obj', id: q.id, reason: !r.correct ? '答错' : '靠猜', item: q, ts: r.ts || 0 });
      }
    });
    const cue = [];
    Object.entries(store.cueStats.weakRules || {}).forEach(([rid, info]) => {
      if (info && info.wrongCount > 0 && d._ruleMap[rid]) {
        cue.push({ kind: 'cue-rule', id: rid, reason: `抢答错${info.wrongCount}次`, item: d._ruleMap[rid], ts: info.ts || 0 });
      }
    });
    Object.entries(store.cueStats.weakPairs || {}).forEach(([pid, info]) => {
      if (info && info.wrongCount > 0 && d._pairItemMap[pid]) {
        cue.push({ kind: 'cue-pair', id: pid, reason: `配对错${info.wrongCount}次`, item: d._pairItemMap[pid], ts: info.ts || 0 });
      }
    });
    const subj = [];
    d.subjective.forEach((q) => {
      const r = store.subjRecords[q.id];
      if (r && (r.status === 'weak' || r.status === 'consolidating')) {
        subj.push({
          kind: 'subj',
          id: q.id,
          reason: r.status === 'weak' ? `薄弱 (${r.lastRate}%)` : `待巩固 (${r.lastRate}%)`,
          status: r.status,
          item: q,
          ts: r.ts || 0,
        });
      }
    });
    obj.sort((a, b) => b.ts - a.ts);
    cue.sort((a, b) => b.ts - a.ts);
    subj.sort((a, b) => (a.status === 'weak' ? 0 : 1) - (b.status === 'weak' ? 0 : 1) || b.ts - a.ts);
    return { obj, cue, subj, total: obj.length + cue.length + subj.length };
  }

  function getLevelFromRate(rate) {
    if (rate >= 85) return 'mastered';
    if (rate >= 60) return 'consolidating';
    return 'weak';
  }

  function levelBadgeHtml(rec) {
    if (!rec || !rec.status) return '<span class="mt-lv mt-lv-unseen">未练</span>';
    const rate = esc(clampRate(rec.lastRate));
    if (rec.status === 'mastered') return `<span class="mt-lv mt-lv-mastered">已拿捏 ${rate}%</span>`;
    if (rec.status === 'consolidating') return `<span class="mt-lv mt-lv-consolidating">待巩固 ${rate}%</span>`;
    return `<span class="mt-lv mt-lv-weak">薄弱 ${rate}%</span>`;
  }

  // ===================== DASHBOARD 4-CARD LAUNCHER =====================

  function renderDashboardSection() {
    const d = getData();
    if (!d) return '';
    const wb = getWeakBuckets();
    const objDone = Object.keys(store.objRecords).length;
    const objOk = Object.values(store.objRecords).filter((r) => r.correct && !r.uncertain).length;
    const subjMastered = Object.values(store.subjRecords).filter((r) => r.status === 'mastered').length;
    const bestStreak = store.cueStats.bestStreak || 0;

    return `
      <section class="mt-dash-section" id="xiMengtiDash">
        <div class="mt-dash-head">
          <h2><span>⚡ 习思想 · 蒙题训练营</span><span class="badge badge-a1">期末全量 682 客观 + 28 主观</span></h2>
          <span class="muted">打开即练 · 独立记忆不串扰原精选 144 题</span>
        </div>
        <div class="mt-dash-grid">
          <button class="mt-entry-card" data-mt-tab="obj">
            <div class="mt-entry-top">
              <span class="mt-entry-title">🎯 客观蒙题实战</span>
              <span class="badge badge-a1">682题</span>
            </div>
            <div class="mt-entry-desc">单选301 / 多选80 / 判断301 · 限时直觉 + 定位词法则 + 靠猜回炉</div>
            <div class="mt-entry-stat">独立答对 ${objOk} / 已练 ${objDone}</div>
          </button>
          <button class="mt-entry-card" data-mt-tab="cue">
            <div class="mt-entry-top">
              <span class="mt-entry-title">⚡ 定位词秒杀</span>
              <span class="badge badge-multi">55规律·10配对</span>
            </div>
            <div class="mt-entry-desc">4选1限时抢答 + 双列点击配对消除 + 遮罩自测速查</div>
            <div class="mt-entry-stat">最佳连击 🔥 ${bestStreak} · 累计 ${store.cueStats.totalDone || 0} 题</div>
          </button>
          <button class="mt-entry-card" data-mt-tab="subj">
            <div class="mt-entry-top">
              <span class="mt-entry-title">🧩 主观踩分实练</span>
              <span class="badge badge-a2">14组·28问</span>
            </div>
            <div class="mt-entry-desc">选词拼装（防作弊计分）+ 关键词默写自检 + 4套保底骨架</div>
            <div class="mt-entry-stat">已拿捏 ${subjMastered} / 28 问</div>
          </button>
          <button class="mt-entry-card" data-mt-tab="weak">
            <div class="mt-entry-top">
              <span class="mt-entry-title">🔁 薄弱回炉专练</span>
              <span class="badge ${wb.total > 0 ? 'badge-danger' : 'badge-tag'}">${wb.total} 项</span>
            </div>
            <div class="mt-entry-desc">自动汇总客观错题/靠猜 + 定位词错配 + 主观未拿捏题</div>
            <div class="mt-entry-stat">${wb.total > 0 ? `待消灭：客${wb.obj.length} · 词${wb.cue.length} · 主${wb.subj.length}` : '当前清空，状态极佳'}</div>
          </button>
        </div>
      </section>
    `;
  }

  function bindDashboardSection(rootEl, openTabFn) {
    rootEl.querySelectorAll('#xiMengtiDash [data-mt-tab]').forEach((btn) => {
      btn.addEventListener('click', () => openTabFn(btn.dataset.mtTab));
    });
  }

  // ===================== TAB 1: OBJECTIVE PRACTICE =====================

  function getObjList() {
    const d = getData();
    if (!d) return [];
    const f = store.prefs.objFilter;
    let list = d.objective;
    if (f === 'TRAP') list = list.filter((q) => !!q.highTrap);
    else if (f === 'RULE') list = list.filter((q) => (q.ruleIds && q.ruleIds.length > 0) || !!q.primaryRuleId);
    else if (f === 'SINGLE' || f === 'MULTI' || f === 'JUDGE') list = list.filter((q) => q.type === f);

    if (store.prefs.objOrder === 'rand') {
      const key = `${f}:${list.length}`;
      if (!rt.objRandOrder || rt.objRandOrder.key !== key) {
        rt.objRandOrder = { key, ids: shuffle(list.map((q) => q.id)) };
      }
      return rt.objRandOrder.ids.map((id) => d._objMap[id]).filter(Boolean);
    }
    return list;
  }

  function resetObjTimerState() {
    clearTimers();
    rt.objTimerQid = null;
    rt.objTimerSec = 0;
    rt.objDeadlineAt = 0;
    rt.objTimeLeft = 0;
    rt.objTimedOut = false;
  }

  function resetBlitzTimerState() {
    clearTimers();
    rt.blitzTimerRuleId = null;
    rt.blitzTimerSec = 0;
    rt.blitzDeadlineAt = 0;
    rt.blitzTimeLeft = 0;
    rt.blitzTimedOut = false;
  }

  function renderObjTimerDom(sec) {
    const fill = typeof document !== 'undefined' && document.getElementById ? document.getElementById('mtObjTimerFill') : null;
    const lbl = typeof document !== 'undefined' && document.getElementById ? document.getElementById('mtObjTimerText') : null;
    if (fill) {
      const pct = Math.max(0, Math.min(100, (rt.objTimeLeft / sec) * 100));
      fill.style.width = `${pct}%`;
      fill.classList.toggle('danger', rt.objTimeLeft <= 3);
    }
    if (lbl) lbl.textContent = `${Math.ceil(rt.objTimeLeft)}s`;
    if (rt.objTimeLeft <= 0) {
      rt.objTimedOut = true;
      const card = typeof document !== 'undefined' && document.getElementById ? document.getElementById('mtObjCard') : null;
      if (card && !document.getElementById('mtObjTimeoutBanner')) {
        const b = document.createElement('div');
        b.id = 'mtObjTimeoutBanner';
        b.className = 'mt-timer-banner';
        b.textContent = '⏰ 倒计时到！凭第一直觉作答（已保留选项，可继续选择）';
        const stem = card.querySelector('.q-stem');
        if (stem) stem.before(b);
      }
    }
  }

  function startObjTimerIfNeeded(q) {
    clearTimers();
    const sec = Number(store.prefs.objTimerSec || 0);
    if (!q || store.objRecords[q.id]) {
      resetObjTimerState();
      return;
    }
    if (rt.objTimerQid !== q.id) {
      rt.objStartedAt = Date.now();
    }
    if (!sec) {
      rt.objTimerQid = q.id;
      rt.objTimerSec = 0;
      rt.objDeadlineAt = 0;
      rt.objTimeLeft = 0;
      rt.objTimedOut = false;
      return;
    }
    const sameActive = rt.objTimerQid === q.id && rt.objTimerSec === sec && rt.objDeadlineAt > 0;
    if (!sameActive) {
      rt.objTimerQid = q.id;
      rt.objTimerSec = sec;
      rt.objStartedAt = Date.now();
      rt.objDeadlineAt = rt.objStartedAt + sec * 1000;
      rt.objTimeLeft = sec;
      rt.objTimedOut = false;
    } else {
      const wallLeft = Math.max(0, +((rt.objDeadlineAt - Date.now()) / 1000).toFixed(2));
      rt.objTimeLeft = Math.max(0, Math.min(rt.objTimeLeft, wallLeft));
    }
    renderObjTimerDom(sec);
    if (rt.objTimeLeft <= 0) return;

    rt.objTimerId = setInterval(() => {
      const wallLeft = Math.max(0, +((rt.objDeadlineAt - Date.now()) / 1000).toFixed(2));
      rt.objTimeLeft = Math.max(0, Math.min(+(rt.objTimeLeft - 0.25).toFixed(2), wallLeft));
      renderObjTimerDom(sec);
      if (rt.objTimeLeft <= 0) {
        clearInterval(rt.objTimerId);
        rt.objTimerId = null;
      }
    }, 250);
  }

  function commitObjAnswer(q, choice) {
    clearTimers();
    const norm = normAns(choice);
    const ok = isObjCorrect(q, norm);
    const ms = Math.max(200, Date.now() - rt.objStartedAt);
    const prev = store.objRecords[q.id];
    const assisted = !!(store.prefs.objAssist || rt.objHintLevel > 0);
    store.objRecords[q.id] = {
      choice: norm,
      correct: ok,
      uncertain: assisted && ok ? true : false,
      assisted,
      ms,
      attempts: (prev ? prev.attempts : 0) + 1,
      ts: Date.now(),
    };
    rt.objSessionStreak = ok ? rt.objSessionStreak + 1 : 0;
    rt.objMultiDraft.clear();
    saveStore();
    if (rt.callbacks.onUpdateSidebar) rt.callbacks.onUpdateSidebar();
    renderCurrent();
  }

  function renderObjTab() {
    const d = getData();
    const list = getObjList();
    if (rt.objIdx >= list.length) rt.objIdx = Math.max(0, list.length - 1);
    const q = list[rt.objIdx];

    const doneCount = list.filter((x) => !!store.objRecords[x.id]).length;
    const indepOkCount = list.filter((x) => store.objRecords[x.id] && store.objRecords[x.id].correct && !store.objRecords[x.id].uncertain).length;
    const guessCount = list.filter((x) => store.objRecords[x.id] && store.objRecords[x.id].uncertain).length;

    const timerSec = Number(store.prefs.objTimerSec || 0);
    const timerLabel = timerSec ? `${timerSec}s` : '关';

    let bodyHtml = '';
    let mobileBarHtml = '';

    if (!q) {
      bodyHtml = `<div class="empty-state"><h3>当前筛选下暂无题目</h3></div>`;
    } else {
      const rec = store.objRecords[q.id] || null;
      const revealed = !!rec;
      const isMulti = q.type === 'MULTI';
      const isJudge = q.type === 'JUDGE';
      const ansSet = new Set(normAns(q.answer).split(''));
      const userSet = new Set(normAns(rec ? rec.choice : '').split(''));
      const typeMeta = isMulti
        ? { text: '多选题', cls: 'badge-multi' }
        : isJudge
        ? { text: '判断题', cls: 'badge-a2' }
        : { text: '单选题', cls: 'badge-a1' };

      const primaryRule = q.primaryRuleId ? d._ruleMap[q.primaryRuleId] : null;
      const matchedRules = (q.ruleIds || []).map((rid) => d._ruleMap[rid]).filter(Boolean);
      const showKwHighlight = !revealed && (store.prefs.objAssist || rt.objHintLevel >= 1);
      const showRuleHint = !revealed && (store.prefs.objAssist || rt.objHintLevel >= 2);
      const stemHtml = showKwHighlight
        ? (q.anchor ? highlightAnchorFirst(q.stem, q.anchor) : esc(q.stem))
        : esc(q.stem);

      const hintStripHtml = showRuleHint
        ? `<div class="mt-hint-strip"><strong>💡 定位提示（不剧透答案）：</strong>${
            matchedRules.length
              ? matchedRules.map((r) => `【${esc(r.category)}】${esc(r.title)}（关键词：${esc((r.keywords || []).join('、'))}）`).join('；')
              : (q.anchor ? `聚焦定位词「${esc(q.anchor)}」，先排除偷换主体、混淆层级或范围绝对化的错项。` : '先圈题干核心限定词与主体，排掉偷换概念或绝对化错项。')
          }</div>`
        : '';

      const optionsHtml = q.options.map((opt, i) => {
        const letter = LETTERS[i];
        let cls = 'option-btn' + (isMulti ? ' multi-opt' : '');
        if (revealed) {
          if (ansSet.has(letter)) cls += ' correct';
          else if (userSet.has(letter)) cls += ' wrong';
        } else if (isMulti && rt.objMultiDraft.has(letter)) {
          cls += ' selected';
        }
        const keyDisp = isJudge ? (letter === 'A' ? '✓' : '✕') : letter;
        return `
          <button class="${cls}" data-letter="${letter}" ${revealed ? 'disabled' : ''}>
            <span class="option-key">${keyDisp}</span>
            <span>${esc(opt)}</span>
          </button>`;
      }).join('');

      const multiSubmitHtml = isMulti && !revealed
        ? `<div class="multi-submit-bar">
             <button class="btn btn-primary" id="mtObjMultiSubmit" ${rt.objMultiDraft.size === 0 ? 'disabled' : ''}>
               确认提交（已选 ${[...rt.objMultiDraft].sort().join('') || '0'}）
             </button>
           </div>`
        : '';

      let feedbackHtml = '';
      if (revealed) {
        const ansDisp = isJudge ? (q.answer === 'A' ? '正确' : '错误') : q.answer;
        const userDisp = isJudge ? (rec.choice === 'A' ? '正确' : '错误') : rec.choice;
        let multiDetail = '';
        if (isMulti && !rec.correct) {
          const missedL = [...ansSet].filter((x) => !userSet.has(x));
          const wrongL = [...userSet].filter((x) => !ansSet.has(x));
          const parts = [];
          if (missedL.length) parts.push(`漏选 ${missedL.join('')}`);
          if (wrongL.length) parts.push(`错选 ${wrongL.join('')}`);
          if (parts.length) multiDetail = `（${parts.join('，')}）`;
        }
        const secStr = rec.ms ? `${(rec.ms / 1000).toFixed(1)}s` : '';

        const rulesCardsHtml = matchedRules.map((r) => {
          const pairGrp = d._pairBySource[r.id];
          return `
            <div class="mt-rule-box">
              <div class="mt-rule-title">
                <span>🎯 命中法则 · ${esc(r.title)}</span>
                <span class="badge badge-a2">${esc(r.category)}</span>
                ${pairGrp ? `<button class="btn btn-outline btn-xs" data-goto-pair="${esc(pairGrp.id)}">换个问法：配对【${esc(pairGrp.title)}】</button>` : ''}
              </div>
              <div class="mt-rule-formula">${esc(r.rule)}</div>
              ${r.caveat ? `<div class="mt-caveat"><strong>⚠ 边界与反例提醒：</strong>${esc(r.caveat)}</div>` : ''}
            </div>`;
        }).join('');

        // Optional extendedMulti drill for 多41 / 多76
        let extHtml = '';
        if (primaryRule && primaryRule.mode === 'extendedMulti' && primaryRule.extraDistractor) {
          if (!rt.objExtOpen) {
            extHtml = `
              <div class="mt-ext-box">
                <div class="mt-ext-head">
                  <span>🔥 改编加练（本题原卷为 ABCD 全选，追加 1 项干扰项练辨别）</span>
                  <button class="btn btn-outline btn-xs" id="mtObjExtStart">开始 5 选 4 加练</button>
                </div>
                <div class="muted">改编练习独立判定，绝不混入原卷统计。</div>
              </div>`;
          } else {
            const extOpts = [...q.options, primaryRule.extraDistractor];
            extHtml = `
              <div class="mt-ext-box">
                <div class="mt-ext-head">
                  <span>🔥 改编加练（5 选 4 · 已混入干扰项，不计入原卷统计）</span>
                  <button class="btn btn-ghost btn-xs" id="mtObjExtClose">收起</button>
                </div>
                <div class="options-list" id="mtObjExtList">
                  ${extOpts.map((opt, idx) => {
                    const l = LETTERS[idx];
                    const isTrueOpt = idx < 4;
                    let cls = 'option-btn multi-opt';
                    if (rt.objExtResult) {
                      if (isTrueOpt) cls += ' correct';
                      else if (rt.objExtDraft.has(l)) cls += ' wrong';
                    } else if (rt.objExtDraft.has(l)) {
                      cls += ' selected';
                    }
                    return `<button class="${cls}" data-ext-l="${l}" ${rt.objExtResult ? 'disabled' : ''}>
                      <span class="option-key">${l}</span><span>${esc(opt)}</span>
                    </button>`;
                  }).join('')}
                </div>
                ${rt.objExtResult
                  ? `<div style="margin-top:8px;font-size:0.84rem;font-weight:700;color:${rt.objExtResult.ok ? 'var(--success)' : 'var(--danger)'};">
                       ${rt.objExtResult.ok ? '✅ 改编加练全对！成功识破追加干扰项「' + esc(primaryRule.extraDistractor) + '」' : '❌ 未全对，追加的干扰项为 E：' + esc(primaryRule.extraDistractor)}
                     </div>`
                  : `<div class="multi-submit-bar"><button class="btn btn-primary btn-sm" id="mtObjExtSubmit" ${rt.objExtDraft.size === 0 ? 'disabled' : ''}>校验改编加练</button></div>`}
              </div>`;
          }
        }

        const quickTipHtml = q.quickTip
          ? `<div class="exp-body" style="margin-top:6px;"><strong>⚡ 秒杀/排雷思路：</strong>${esc(q.quickTip)}</div>`
          : '';
        const sourceNoteHtml = q.sourceNote
          ? `<div class="mt-caveat" style="margin-top:8px;"><strong>📝 原卷排印备注：</strong>${esc(q.sourceNote)}</div>`
          : '';
        const origExpHtml = q.explanation
          ? `<details style="margin-top:10px;"><summary class="muted" style="cursor:pointer;font-weight:600;">展开原题解析</summary><div class="exp-body" style="margin-top:6px;">${esc(q.explanation)}</div></details>`
          : '';

        feedbackHtml = `
          <div class="explanation-box ${rec.correct ? '' : 'is-wrong'}">
            <div class="exp-head">
              <span>${
                rec.correct
                  ? `✅ 回答正确 · 答案：${ansDisp}${secStr ? ` · ${secStr}` : ''}`
                  : `❌ 回答错误 · 你选 ${userDisp}，正确：${ansDisp}${multiDetail}`
              }</span>
              <div style="display:flex;gap:6px;flex-wrap:wrap;">
                <button class="btn btn-outline btn-xs mt-guess-btn ${rec.uncertain ? 'active' : ''}" id="mtObjGuessBtn" title="即使答对也送入薄弱回炉">
                  ${rec.uncertain ? '已标：靠猜的（已入回炉）' : '？靠猜的'}
                </button>
                <button class="btn btn-ghost btn-xs" id="mtObjRedoBtn">重做</button>
              </div>
            </div>
            ${quickTipHtml}
            ${sourceNoteHtml}
            ${rec.assisted && rec.correct ? '<div class="muted" style="margin-top:6px;">本题作答时使用了定位提示，已自动标记为待回炉巩固（可点击上方按钮取消）。</div>' : ''}
            ${origExpHtml}
          </div>
          ${rulesCardsHtml}
          ${extHtml}
        `;
      }

      const sheetHtml = rt.objSheetOpen
        ? `<aside class="sheet-card">
             <div class="sheet-title">
               <span>题号速跳（${list.length}题）</span>
               <button class="btn btn-ghost btn-xs" id="mtObjCloseSheet">收起</button>
             </div>
             <div class="sheet-grid" id="mtObjSheetGrid">
               ${list.map((item, idx) => {
                 const r = store.objRecords[item.id];
                 let cls = 'sheet-num';
                 if (idx === rt.objIdx) cls += ' current';
                 if (r) cls += r.correct ? (r.uncertain ? ' done-ans' : ' done-ok') : ' done-err';
                 return `<button class="${cls}" data-idx="${idx}" title="${esc(item.sourceLabel)}">${idx + 1}</button>`;
               }).join('')}
             </div>
           </aside>`
        : '';

      const pctBar = list.length ? Math.round(((rt.objIdx + 1) / list.length) * 100) : 0;

      bodyHtml = `
        <div class="${rt.objSheetOpen ? 'quiz-layout' : ''}">
          <article class="question-card anim-slide" id="mtObjCard">
            ${timerSec && !revealed
              ? (() => {
                  const curLeft = rt.objTimerQid === q.id && rt.objTimerSec === timerSec && rt.objDeadlineAt > 0
                    ? Math.max(0, Math.min(rt.objTimeLeft, (rt.objDeadlineAt - Date.now()) / 1000))
                    : timerSec;
                  const pctLeft = Math.max(0, Math.min(100, (curLeft / timerSec) * 100));
                  return `<div style="display:flex;justify-content:space-between;align-items:center;font-size:0.77rem;color:var(--text-muted);margin-bottom:4px;">
                   <span>⏱ 直觉倒计时</span>
                   <strong id="mtObjTimerText">${Math.ceil(curLeft)}s</strong>
                 </div>
                 <div class="mt-timer-bar"><div class="mt-timer-fill ${curLeft <= 3 ? 'danger' : ''}" id="mtObjTimerFill" style="width:${pctLeft}%"></div></div>`;
                })()
              : `<div class="q-top-bar"><div class="q-top-bar-fill" style="width:${pctBar}%"></div></div>`}

            <div class="q-meta">
              <div class="q-badges">
                <span class="badge ${typeMeta.cls}">${typeMeta.text}</span>
                <span class="badge badge-tag">原卷 ${esc(q.sourceLabel)}</span>
                ${q.highTrap ? `<span class="badge badge-danger">🔥 高频陷阱</span>` : ''}
                ${primaryRule ? `<span class="badge badge-a2">核心规律 · ${esc(primaryRule.category)}</span>` : (matchedRules.length ? `<span class="badge badge-a2">关联规律</span>` : '')}
                ${q.duplicateOf ? `<span class="badge badge-fix" title="原Word题库与多15完全重复">原卷重复题</span>` : ''}
                ${rt.objSessionStreak >= 2 ? `<span class="badge badge-a1">🔥 ${rt.objSessionStreak} 连对</span>` : ''}
              </div>
              <div style="display:flex;align-items:center;gap:8px;">
                ${!revealed ? `<button class="btn btn-ghost btn-xs" id="mtObjHintBtn">💡 提示${rt.objHintLevel > 0 ? `(${rt.objHintLevel}/2)` : ''}</button>` : ''}
                <span class="muted">${rt.objIdx + 1} / ${list.length}</span>
              </div>
            </div>

            ${hintStripHtml}
            <div class="q-stem" style="white-space:pre-line;">${stemHtml}</div>
            <div class="options-list ${isJudge ? 'judge-grid' : ''}" id="mtObjOptions">${optionsHtml}</div>
            ${multiSubmitHtml}
            ${feedbackHtml}

            <div class="q-footer">
              <button class="btn btn-outline" id="mtObjPrev" ${rt.objIdx === 0 ? 'disabled' : ''}>上一题</button>
              <span class="shortcut-hint">A-D/1-4 选答 · H 提示 · G 靠猜 · Enter/←/→ 切题</span>
              <button class="btn btn-primary" id="mtObjNext" ${rt.objIdx >= list.length - 1 ? 'disabled' : ''}>下一题</button>
            </div>
          </article>
          ${sheetHtml}
        </div>
      `;

      mobileBarHtml = `
        <div class="mt-mobile-bar">
          <button class="btn btn-outline btn-compact" id="mtMobObjPrev" ${rt.objIdx === 0 ? 'disabled' : ''}>←</button>
          ${!revealed
            ? (isMulti
                ? `<button class="btn btn-primary" id="mtMobObjSubmit" ${rt.objMultiDraft.size === 0 ? 'disabled' : ''}>确认提交(${rt.objMultiDraft.size})</button>`
                : `<button class="btn btn-outline" id="mtMobObjHint">💡 定位提示</button>`)
            : `<button class="btn btn-outline mt-guess-btn ${rec.uncertain ? 'active' : ''}" id="mtMobObjGuess">${rec.uncertain ? '已标靠猜' : '？靠猜'}</button>`}
          <button class="btn btn-primary" id="mtMobObjNext" ${rt.objIdx >= list.length - 1 ? 'disabled' : ''}>下一题 →</button>
        </div>
      `;
    }

    const filters = [
      { k: 'ALL', label: `全部 (${d.meta.objectiveTotal})` },
      { k: 'TRAP', label: `🔥 高频陷阱 (${d.meta.highTrapTotal || 141})` },
      { k: 'RULE', label: `核心规律 (${d.meta.withRulesTotal || d.meta.rulesTotal})` },
      { k: 'SINGLE', label: `单选 (${d.meta.objectiveCounts.SINGLE})` },
      { k: 'MULTI', label: `多选 (${d.meta.objectiveCounts.MULTI})` },
      { k: 'JUDGE', label: `判断 (${d.meta.objectiveCounts.JUDGE})` },
    ];

    return {
      html: `
        <div class="mt-toolbar">
          <div class="mt-pills-row" id="mtObjFilterRow">
            ${filters.map((f) => `<button class="mt-pill ${store.prefs.objFilter === f.k ? 'active' : ''}" data-of="${f.k}">${f.label}</button>`).join('')}
          </div>
          <div class="mt-pills-row">
            <button class="toggle-chip ${timerSec ? 'on' : ''}" id="mtObjTimerToggle">⏱ 直觉倒计时：${timerLabel}</button>
            <button class="toggle-chip ${store.prefs.objAssist ? 'on' : ''}" id="mtObjAssistToggle">💡 辅助高亮：${store.prefs.objAssist ? '开' : '关'}</button>
            <button class="toggle-chip ${store.prefs.objOrder === 'rand' ? 'on' : ''}" id="mtObjOrderToggle">${store.prefs.objOrder === 'rand' ? '🎲 随机' : '🔢 顺序'}</button>
            <button class="toggle-chip ${rt.objSheetOpen ? 'on' : ''}" id="mtObjSheetToggle">📋 答题卡</button>
          </div>
        </div>
        <div class="mt-mini-stats">
          <span class="mt-stat-chip">独立答对 <strong>${indepOkCount}</strong> / 已练 <strong>${doneCount}</strong> / 共 <strong>${list.length}</strong></span>
          <span class="mt-stat-chip">靠猜待固 <strong>${guessCount}</strong></span>
          <span class="mt-stat-chip muted">答后停留看法则，不自动闪跳</span>
        </div>
        ${bodyHtml}
        ${mobileBarHtml}
      `,
      bind: () => {
        const curList = getObjList();
        const curQ = curList[rt.objIdx];
        startObjTimerIfNeeded(curQ);

        document.querySelectorAll('#mtObjFilterRow [data-of]').forEach((b) => {
          b.addEventListener('click', () => {
            store.prefs.objFilter = b.dataset.of;
            rt.objIdx = 0;
            rt.objRandOrder = null;
            rt.objMultiDraft.clear();
            rt.objHintLevel = 0;
            rt.objExtOpen = false;
            rt.objExtResult = null;
            resetObjTimerState();
            saveStore();
            renderCurrent();
          });
        });

        document.getElementById('mtObjTimerToggle')?.addEventListener('click', () => {
          const cycle = [0, 10, 8, 12];
          const next = cycle[(cycle.indexOf(Number(store.prefs.objTimerSec || 0)) + 1) % cycle.length];
          store.prefs.objTimerSec = next;
          resetObjTimerState();
          saveStore();
          renderCurrent();
          toast(next ? `已开启 ${next} 秒直觉倒计时` : '已关闭倒计时');
        });

        document.getElementById('mtObjAssistToggle')?.addEventListener('click', () => {
          store.prefs.objAssist = !store.prefs.objAssist;
          saveStore();
          renderCurrent();
        });

        document.getElementById('mtObjOrderToggle')?.addEventListener('click', () => {
          store.prefs.objOrder = store.prefs.objOrder === 'rand' ? 'seq' : 'rand';
          rt.objRandOrder = null;
          rt.objIdx = 0;
          rt.objMultiDraft.clear();
          rt.objHintLevel = 0;
          resetObjTimerState();
          saveStore();
          renderCurrent();
        });

        document.getElementById('mtObjSheetToggle')?.addEventListener('click', () => {
          rt.objSheetOpen = !rt.objSheetOpen;
          renderCurrent();
        });
        document.getElementById('mtObjCloseSheet')?.addEventListener('click', () => {
          rt.objSheetOpen = false;
          renderCurrent();
        });

        document.querySelectorAll('#mtObjSheetGrid [data-idx]').forEach((b) => {
          b.addEventListener('click', () => gotoObjIdx(Number(b.dataset.idx)));
        });

        if (curQ) {
          document.querySelectorAll('#mtObjOptions .option-btn').forEach((btn) => {
            btn.addEventListener('click', () => {
              if (store.objRecords[curQ.id]) return;
              const l = btn.dataset.letter;
              if (curQ.type === 'MULTI') {
                if (rt.objMultiDraft.has(l)) rt.objMultiDraft.delete(l);
                else rt.objMultiDraft.add(l);
                renderCurrent();
              } else {
                commitObjAnswer(curQ, l);
              }
            });
          });

          const doMultiSubmit = () => {
            if (!rt.objMultiDraft.size || store.objRecords[curQ.id]) return;
            commitObjAnswer(curQ, [...rt.objMultiDraft].sort().join(''));
          };
          document.getElementById('mtObjMultiSubmit')?.addEventListener('click', doMultiSubmit);
          document.getElementById('mtMobObjSubmit')?.addEventListener('click', doMultiSubmit);

          const doHint = () => {
            rt.objHintLevel = Math.min(2, rt.objHintLevel + 1);
            renderCurrent();
          };
          document.getElementById('mtObjHintBtn')?.addEventListener('click', doHint);
          document.getElementById('mtMobObjHint')?.addEventListener('click', doHint);

          const doGuess = () => {
            const r = store.objRecords[curQ.id];
            if (!r) return;
            r.uncertain = !r.uncertain;
            r.ts = Date.now();
            saveStore();
            if (rt.callbacks.onUpdateSidebar) rt.callbacks.onUpdateSidebar();
            renderCurrent();
            toast(r.uncertain ? '已标记为靠猜，送入「薄弱回炉」' : '已取消靠猜标记');
          };
          document.getElementById('mtObjGuessBtn')?.addEventListener('click', doGuess);
          document.getElementById('mtMobObjGuess')?.addEventListener('click', doGuess);

          document.getElementById('mtObjRedoBtn')?.addEventListener('click', () => {
            delete store.objRecords[curQ.id];
            rt.objMultiDraft.clear();
            rt.objHintLevel = 0;
            rt.objExtOpen = false;
            rt.objExtResult = null;
            resetObjTimerState();
            saveStore();
            if (rt.callbacks.onUpdateSidebar) rt.callbacks.onUpdateSidebar();
            renderCurrent();
          });

          document.querySelectorAll('[data-goto-pair]').forEach((b) => {
            b.addEventListener('click', () => {
              store.prefs.tab = 'cue';
              store.prefs.cueMode = 'match';
              rt.matchGroupId = b.dataset.gotoPair;
              initMatchRound();
              saveStore();
              renderCurrent();
            });
          });

          // Extended multi drill
          document.getElementById('mtObjExtStart')?.addEventListener('click', () => {
            rt.objExtOpen = true;
            rt.objExtDraft.clear();
            rt.objExtResult = null;
            renderCurrent();
          });
          document.getElementById('mtObjExtClose')?.addEventListener('click', () => {
            rt.objExtOpen = false;
            rt.objExtDraft.clear();
            rt.objExtResult = null;
            renderCurrent();
          });
          document.querySelectorAll('#mtObjExtList [data-ext-l]').forEach((b) => {
            b.addEventListener('click', () => {
              if (rt.objExtResult) return;
              const l = b.dataset.extL;
              if (rt.objExtDraft.has(l)) rt.objExtDraft.delete(l);
              else rt.objExtDraft.add(l);
              renderCurrent();
            });
          });
          document.getElementById('mtObjExtSubmit')?.addEventListener('click', () => {
            const picked = [...rt.objExtDraft].sort().join('');
            rt.objExtResult = { ok: picked === 'ABCD', picked };
            renderCurrent();
          });

          const prevFn = () => gotoObjIdx(rt.objIdx - 1);
          const nextFn = () => gotoObjIdx(rt.objIdx + 1);
          document.getElementById('mtObjPrev')?.addEventListener('click', prevFn);
          document.getElementById('mtObjNext')?.addEventListener('click', nextFn);
          document.getElementById('mtMobObjPrev')?.addEventListener('click', prevFn);
          document.getElementById('mtMobObjNext')?.addEventListener('click', nextFn);

          bindSwipe(document.getElementById('mtObjCard'), nextFn, prevFn);
        }
      },
    };
  }

  function gotoObjIdx(idx) {
    const list = getObjList();
    if (idx < 0 || idx >= list.length) return;
    resetObjTimerState();
    rt.objIdx = idx;
    rt.objMultiDraft.clear();
    rt.objHintLevel = 0;
    rt.objExtOpen = false;
    rt.objExtDraft.clear();
    rt.objExtResult = null;
    renderCurrent();
  }

  // ===================== TAB 2: CUE BLITZ & PAIR MATCH =====================

  function buildBlitzQueue() {
    const d = getData();
    if (!d) return;
    const f = store.prefs.cueFilter;
    let pool = d.rules.slice();
    if (f === 'single') pool = pool.filter((r) => r.mode === 'single');
    else if (f === 'judge') pool = pool.filter((r) => r.mode === 'judge');
    else if (f === 'multi') pool = pool.filter((r) => r.mode === 'multi' || r.mode === 'extendedMulti');
    rt.blitzList = shuffle(pool);
    rt.blitzIdx = 0;
    prepareBlitzItem();
  }

  function prepareBlitzItem() {
    resetBlitzTimerState();
    rt.blitzAnswered = null;
    rt.blitzMultiDraft.clear();
    rt.blitzHint = false;
    rt.blitzTimedOut = false;
    const r = rt.blitzList[rt.blitzIdx];
    if (!r) { rt.blitzOptions = []; return; }
    if (r.mode === 'judge') {
      rt.blitzOptions = ['正确', '错误'];
    } else if (Array.isArray(r.sourceOptions) && r.sourceOptions.length >= 2) {
      rt.blitzOptions = shuffle(r.sourceOptions);
    } else {
      const merged = [...(r.correctAnswer || []), ...(r.distractors || [])];
      rt.blitzOptions = shuffle([...new Set(merged)]);
    }
  }

  function renderBlitzTimerDom(sec) {
    const fill = typeof document !== 'undefined' && document.getElementById ? document.getElementById('mtBlitzTimerFill') : null;
    const lbl = typeof document !== 'undefined' && document.getElementById ? document.getElementById('mtBlitzTimerText') : null;
    if (fill) {
      fill.style.width = `${Math.max(0, Math.min(100, (rt.blitzTimeLeft / sec) * 100))}%`;
      fill.classList.toggle('danger', rt.blitzTimeLeft <= 2.5);
    }
    if (lbl) lbl.textContent = `${Math.ceil(rt.blitzTimeLeft)}s`;
    if (rt.blitzTimeLeft <= 0) {
      rt.blitzTimedOut = true;
      const card = typeof document !== 'undefined' && document.getElementById ? document.getElementById('mtBlitzCard') : null;
      if (card && !document.getElementById('mtBlitzTimeout')) {
        const b = document.createElement('div');
        b.id = 'mtBlitzTimeout';
        b.className = 'mt-timer-banner';
        b.textContent = '⏰ 时间到！赶紧凭直觉点选，不要停顿';
        const stem = card.querySelector('.q-stem');
        if (stem) stem.before(b);
      }
    }
  }

  function startBlitzTimerIfNeeded() {
    clearTimers();
    const sec = Number(store.prefs.cueTimerSec || 0);
    const curR = rt.blitzList[rt.blitzIdx];
    if (!sec || rt.blitzAnswered || !curR) {
      resetBlitzTimerState();
      return;
    }
    const sameActive = rt.blitzTimerRuleId === curR.id && rt.blitzTimerSec === sec && rt.blitzDeadlineAt > 0;
    if (!sameActive) {
      rt.blitzTimerRuleId = curR.id;
      rt.blitzTimerSec = sec;
      rt.blitzDeadlineAt = Date.now() + sec * 1000;
      rt.blitzTimeLeft = sec;
      rt.blitzTimedOut = false;
    } else {
      const wallLeft = Math.max(0, +((rt.blitzDeadlineAt - Date.now()) / 1000).toFixed(2));
      rt.blitzTimeLeft = Math.max(0, Math.min(rt.blitzTimeLeft, wallLeft));
    }
    renderBlitzTimerDom(sec);
    if (rt.blitzTimeLeft <= 0) return;

    rt.blitzTimerId = setInterval(() => {
      const wallLeft = Math.max(0, +((rt.blitzDeadlineAt - Date.now()) / 1000).toFixed(2));
      rt.blitzTimeLeft = Math.max(0, Math.min(+(rt.blitzTimeLeft - 0.25).toFixed(2), wallLeft));
      renderBlitzTimerDom(sec);
      if (rt.blitzTimeLeft <= 0) {
        clearInterval(rt.blitzTimerId);
        rt.blitzTimerId = null;
      }
    }, 250);
  }

  function submitBlitz(pickedTexts) {
    clearTimers();
    const r = rt.blitzList[rt.blitzIdx];
    if (!r || rt.blitzAnswered) return;
    const expected = new Set(r.correctAnswer || []);
    const picked = new Set(pickedTexts);
    const ok = expected.size === picked.size && [...expected].every((x) => picked.has(x));
    rt.blitzAnswered = { picked: [...picked], correct: ok };

    store.cueStats.totalDone = (store.cueStats.totalDone || 0) + 1;
    if (ok) {
      store.cueStats.totalCorrect = (store.cueStats.totalCorrect || 0) + 1;
      store.cueStats.streak = (store.cueStats.streak || 0) + 1;
      if (store.cueStats.streak > (store.cueStats.bestStreak || 0)) {
        store.cueStats.bestStreak = store.cueStats.streak;
      }
      if (store.cueStats.weakRules[r.id]) {
        delete store.cueStats.weakRules[r.id];
      }
    } else {
      store.cueStats.streak = 0;
      const prev = store.cueStats.weakRules[r.id];
      store.cueStats.weakRules[r.id] = { wrongCount: (prev ? prev.wrongCount : 0) + 1, ts: Date.now() };
    }
    saveStore();
    if (rt.callbacks.onUpdateSidebar) rt.callbacks.onUpdateSidebar();
    renderCurrent();
  }

  function initMatchRound(onlyIds = null) {
    const d = getData();
    if (!d) return;
    let items = [];
    if (Array.isArray(onlyIds) && onlyIds.length) {
      items = onlyIds.map((id) => d._pairItemMap[id]).filter(Boolean);
    } else if (rt.matchGroupId === 'RANDOM5') {
      const all = [];
      d.confusionPairs.forEach((g) => g.items.forEach((it) => all.push(it)));
      // Pick up to 5 items with distinct answer texts so matching is unambiguous!
      const usedAns = new Set();
      shuffle(all).forEach((it) => {
        if (items.length < 5 && !usedAns.has(it.answer)) {
          usedAns.add(it.answer);
          items.push(it);
        }
      });
    } else {
      const grp = d.confusionPairs.find((g) => g.id === rt.matchGroupId);
      items = grp ? grp.items.slice() : [];
    }
    rt.matchItems = items;
    rt.matchRightOrder = shuffle(items.map((it) => it.pairId));
    rt.matchSelLeft = null;
    rt.matchSelRight = null;
    rt.matchMatchedIds = new Set();
    rt.matchWrongPair = null;
    rt.matchWrongTip = '';
    rt.matchMistakeIds = new Set();
    rt.matchStartedAt = Date.now();
    rt.matchFinishedMs = 0;
  }

  function tryResolveMatch() {
    if (!rt.matchSelLeft || !rt.matchSelRight) return;
    const d = getData();
    const leftItem = d._pairItemMap[rt.matchSelLeft];
    const rightItem = d._pairItemMap[rt.matchSelRight];
    if (!leftItem || !rightItem) return;

    if (leftItem.pairId === rightItem.pairId || leftItem.answer === rightItem.answer) {
      rt.matchMatchedIds.add(leftItem.pairId);
      rt.matchWrongPair = null;
      rt.matchWrongTip = '';
      if (store.cueStats.weakPairs[leftItem.pairId]) {
        delete store.cueStats.weakPairs[leftItem.pairId];
      }
      if (rt.matchMatchedIds.size === rt.matchItems.length) {
        rt.matchFinishedMs = Math.max(500, Date.now() - rt.matchStartedAt);
      }
    } else {
      rt.matchWrongPair = { left: leftItem.pairId, right: rightItem.pairId };
      rt.matchWrongTip = `混淆提醒：${leftItem.source} 正确对应「${leftItem.answer}」；你点的「${rightItem.answer}」实际属于 ${rightItem.source}。${leftItem.tip ? ' ' + leftItem.tip : ''}`;
      rt.matchMistakeIds.add(leftItem.pairId);
      const prev = store.cueStats.weakPairs[leftItem.pairId];
      store.cueStats.weakPairs[leftItem.pairId] = { wrongCount: (prev ? prev.wrongCount : 0) + 1, ts: Date.now() };
    }
    rt.matchSelLeft = null;
    rt.matchSelRight = null;
    saveStore();
    if (rt.callbacks.onUpdateSidebar) rt.callbacks.onUpdateSidebar();
    renderCurrent();
  }

  function renderCueTab() {
    const d = getData();
    const mode = store.prefs.cueMode;
    let bodyHtml = '';
    let mobileBarHtml = '';

    if (mode === 'blitz') {
      if (!rt.blitzList.length) buildBlitzQueue();
      const r = rt.blitzList[rt.blitzIdx];
      const isMulti = r && (r.mode === 'multi' || r.mode === 'extendedMulti');
      const isJudge = r && r.mode === 'judge';
      const acc = store.cueStats.totalDone ? Math.round((store.cueStats.totalCorrect / store.cueStats.totalDone) * 100) : 0;
      const sec = Number(store.prefs.cueTimerSec || 0);

      if (!r) {
        bodyHtml = `<div class="empty-state"><h3>暂无题目</h3><button class="btn btn-primary" id="mtBlitzReload">重新洗牌</button></div>`;
      } else {
        const expectedSet = new Set(r.correctAnswer || []);
        const pickedSet = new Set(rt.blitzAnswered ? rt.blitzAnswered.picked : []);
        const pairGrp = d._pairBySource[r.id];

        const optsHtml = rt.blitzOptions.map((optText, i) => {
          const l = LETTERS[i];
          let cls = 'option-btn' + (isMulti ? ' multi-opt' : '');
          if (rt.blitzAnswered) {
            if (expectedSet.has(optText)) cls += ' correct';
            else if (pickedSet.has(optText)) cls += ' wrong';
          } else if (isMulti && rt.blitzMultiDraft.has(optText)) {
            cls += ' selected';
          }
          const keyDisp = isJudge ? (optText === '正确' ? '✓' : '✕') : l;
          return `<button class="${cls}" data-bidx="${i}" ${rt.blitzAnswered ? 'disabled' : ''}>
            <span class="option-key">${keyDisp}</span>
            <span>${esc(optText)}</span>
          </button>`;
        }).join('');

        let fbHtml = '';
        if (rt.blitzAnswered) {
          const contrastRows = pairGrp
            ? `<div style="margin-top:9px;padding-top:9px;border-top:1px dashed var(--border-strong);font-size:0.83rem;">
                 <div style="font-weight:700;margin-bottom:4px;color:var(--primary);">防混同组对比【${esc(pairGrp.title)}】：</div>
                 ${pairGrp.items.map((it) => `<div style="margin-bottom:3px;"><strong>${esc(it.source)}</strong>：${esc(it.prompt)} → <strong>${esc(it.answer)}</strong></div>`).join('')}
               </div>`
            : '';

          fbHtml = `
            <div class="explanation-box ${rt.blitzAnswered.correct ? '' : 'is-wrong'}">
              <div class="exp-head">
                <span>${rt.blitzAnswered.correct ? '✅ 秒杀命中！' : '❌ 踩坑了（已自动加入薄弱回炉）'}</span>
                <span class="badge badge-a2">${esc(r.id)}</span>
              </div>
              <div class="exp-body"><strong>规律：</strong>${esc(r.rule)}</div>
              ${r.caveat ? `<div class="mt-caveat"><strong>⚠ 防混边界：</strong>${esc(r.caveat)}</div>` : ''}
              ${contrastRows}
            </div>`;
        }

        bodyHtml = `
          <div class="mt-toolbar">
            <div class="mt-pills-row" id="mtBlitzFilterRow">
              <button class="mt-pill ${store.prefs.cueFilter === 'ALL' ? 'active' : ''}" data-cf="ALL">全部 (55)</button>
              <button class="mt-pill ${store.prefs.cueFilter === 'single' ? 'active' : ''}" data-cf="single">单选定位 (37)</button>
              <button class="mt-pill ${store.prefs.cueFilter === 'judge' ? 'active' : ''}" data-cf="judge">排雷判断 (11)</button>
              <button class="mt-pill ${store.prefs.cueFilter === 'multi' ? 'active' : ''}" data-cf="multi">多选规律 (7)</button>
            </div>
            <div class="mt-pills-row">
              <button class="toggle-chip ${sec ? 'on' : ''}" id="mtBlitzTimerToggle">⏱ 8s抢答：${sec ? '开' : '关'}</button>
              <button class="btn btn-outline btn-xs" id="mtBlitzReshuffle">🎲 重新洗牌</button>
            </div>
          </div>
          <div class="mt-mini-stats">
            <span class="mt-stat-chip">🔥 当前连击 <strong>${store.cueStats.streak || 0}</strong></span>
            <span class="mt-stat-chip">🏆 最佳连击 <strong>${store.cueStats.bestStreak || 0}</strong></span>
            <span class="mt-stat-chip">🎯 累计命中率 <strong>${acc}%</strong> (${store.cueStats.totalCorrect || 0}/${store.cueStats.totalDone || 0})</span>
          </div>
          <article class="question-card anim-slide" id="mtBlitzCard">
            ${sec && !rt.blitzAnswered
              ? `<div style="display:flex;justify-content:space-between;font-size:0.77rem;color:var(--text-muted);margin-bottom:4px;">
                   <span>⚡ 抢答倒计时</span><strong id="mtBlitzTimerText">${sec}s</strong>
                 </div>
                 <div class="mt-timer-bar"><div class="mt-timer-fill" id="mtBlitzTimerFill" style="width:100%"></div></div>`
              : `<div class="q-top-bar"><div class="q-top-bar-fill" style="width:${Math.round(((rt.blitzIdx + 1) / rt.blitzList.length) * 100)}%"></div></div>`}
            <div class="q-meta">
              <div class="q-badges">
                <span class="badge ${isMulti ? 'badge-multi' : isJudge ? 'badge-a2' : 'badge-a1'}">${isMulti ? '多选规律' : isJudge ? '判断排雷' : '4选1秒杀'}</span>
                <span class="badge badge-tag">${esc(r.category)} · ${esc(r.id)}</span>
                <span class="badge badge-tag">${esc(r.title)}</span>
              </div>
              <div style="display:flex;align-items:center;gap:8px;">
                ${!rt.blitzAnswered ? `<button class="btn btn-ghost btn-xs" id="mtBlitzHintBtn">💡 标关键词</button>` : ''}
                <span class="muted">${rt.blitzIdx + 1} / ${rt.blitzList.length}</span>
              </div>
            </div>
            <div class="q-stem">${rt.blitzHint || rt.blitzAnswered ? highlightText(r.prompt, r.keywords) : esc(r.prompt)}</div>
            <div class="options-list ${isJudge ? 'judge-grid' : ''}" id="mtBlitzOpts">${optsHtml}</div>
            ${isMulti && !rt.blitzAnswered
              ? `<div class="multi-submit-bar"><button class="btn btn-primary" id="mtBlitzMultiSubmit" ${rt.blitzMultiDraft.size === 0 ? 'disabled' : ''}>确认提交（已选 ${rt.blitzMultiDraft.size} 项）</button></div>`
              : ''}
            ${fbHtml}
            <div class="q-footer">
              <button class="btn btn-outline" id="mtBlitzPrev" ${rt.blitzIdx === 0 ? 'disabled' : ''}>上一题</button>
              <span class="shortcut-hint">1-4 秒选 · Enter 下一题</span>
              <button class="btn btn-primary" id="mtBlitzNext">${rt.blitzIdx >= rt.blitzList.length - 1 ? '再来一轮 ↻' : '下一题 →'}</button>
            </div>
          </article>
        `;

        mobileBarHtml = `
          <div class="mt-mobile-bar">
            <button class="btn btn-outline btn-compact" id="mtMobBlitzPrev" ${rt.blitzIdx === 0 ? 'disabled' : ''}>←</button>
            ${isMulti && !rt.blitzAnswered
              ? `<button class="btn btn-primary" id="mtMobBlitzSubmit" ${rt.blitzMultiDraft.size === 0 ? 'disabled' : ''}>提交(${rt.blitzMultiDraft.size})</button>`
              : `<button class="btn btn-outline" id="mtMobBlitzHint">💡 标关键词</button>`}
            <button class="btn btn-primary" id="mtMobBlitzNext">${rt.blitzIdx >= rt.blitzList.length - 1 ? '新一轮 ↻' : '下一题 →'}</button>
          </div>
        `;
      }
    } else if (mode === 'match') {
      if (!rt.matchItems.length) initMatchRound();
      const doneAll = rt.matchItems.length > 0 && rt.matchMatchedIds.size === rt.matchItems.length;

      bodyHtml = `
        <div class="mt-toolbar">
          <div class="mt-pills-row" id="mtMatchGrpRow">
            <button class="mt-pill ${rt.matchGroupId === 'RANDOM5' ? 'active' : ''}" data-mg="RANDOM5">🎲 随机5对混排</button>
            ${d.confusionPairs.map((g) => `<button class="mt-pill ${rt.matchGroupId === g.id ? 'active' : ''}" data-mg="${esc(g.id)}">${esc(g.title)} (${g.items.length})</button>`).join('')}
          </div>
        </div>
        <article class="question-card">
          <div class="q-meta">
            <div class="q-badges">
              <span class="badge badge-a1">点击配对（零拖拽）</span>
              <span class="badge badge-tag">已消除 ${rt.matchMatchedIds.size} / ${rt.matchItems.length}</span>
              ${rt.matchMistakeIds.size > 0 ? `<span class="badge badge-fix">错配 ${rt.matchMistakeIds.size}</span>` : ''}
            </div>
            <button class="btn btn-outline btn-xs" id="mtMatchReset">换一组 / 重洗</button>
          </div>
          <div class="muted">先点左侧题眼再点右侧对应表述（或先右后左均可），配对成功自动消除。</div>
          ${rt.matchWrongTip ? `<div class="mt-caveat" style="margin-top:10px;"><strong>⚠ 配对有误：</strong>${esc(rt.matchWrongTip)}</div>` : ''}
          ${doneAll
            ? `<div class="explanation-box" style="margin-top:14px;">
                 <div class="exp-head"><span>🎉 本组全部配对消除！用时 ${(rt.matchFinishedMs / 1000).toFixed(1)} 秒${rt.matchMistakeIds.size ? `（错配 ${rt.matchMistakeIds.size} 处）` : '（零失误！）'}</span></div>
                 <div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:10px;">
                   ${rt.matchMistakeIds.size ? `<button class="btn btn-outline btn-sm" id="mtMatchRetryMistakes">只重练错配 (${rt.matchMistakeIds.size})</button>` : ''}
                   <button class="btn btn-primary btn-sm" id="mtMatchNextGrp">继续下一组 →</button>
                 </div>
               </div>`
            : `<div class="mt-match-grid">
                 <div class="mt-match-col">
                   <div class="mt-match-col-title">左侧 · 题眼定位</div>
                   ${rt.matchItems.map((it) => {
                     const isMatched = rt.matchMatchedIds.has(it.pairId);
                     const isSel = rt.matchSelLeft === it.pairId;
                     const isWrong = rt.matchWrongPair && rt.matchWrongPair.left === it.pairId;
                     return `<button class="mt-match-card ${isMatched ? 'matched' : ''} ${isSel ? 'selected' : ''} ${isWrong ? 'wrong' : ''}" data-ml="${esc(it.pairId)}" ${isMatched ? 'disabled' : ''}>
                       <span class="mt-match-sub">${esc(it.source)}${it._groupTitle ? ' · ' + esc(it._groupTitle) : ''}</span>
                       ${esc(it.prompt)}
                     </button>`;
                   }).join('')}
                 </div>
                 <div class="mt-match-col">
                   <div class="mt-match-col-title">右侧 · 精准表述</div>
                   ${rt.matchRightOrder.map((pid) => {
                     const it = d._pairItemMap[pid];
                     if (!it) return '';
                     const isMatched = rt.matchMatchedIds.has(it.pairId);
                     const isSel = rt.matchSelRight === it.pairId;
                     const isWrong = rt.matchWrongPair && rt.matchWrongPair.right === it.pairId;
                     return `<button class="mt-match-card ${isMatched ? 'matched' : ''} ${isSel ? 'selected' : ''} ${isWrong ? 'wrong' : ''}" data-mr="${esc(it.pairId)}" ${isMatched ? 'disabled' : ''}>
                       ${esc(it.answer)}
                     </button>`;
                   }).join('')}
                 </div>
               </div>`}
        </article>
      `;
    } else {
      const renderTableGroupsHtml = () => {
        const kw = rt.tableSearch.trim().toLowerCase();
        const maskOn = store.prefs.cueMask;
        const html = d.confusionPairs.map((g) => {
          const filtered = g.items.filter((it) => !kw || g.title.toLowerCase().includes(kw) || it.prompt.toLowerCase().includes(kw) || it.answer.toLowerCase().includes(kw));
          if (!filtered.length) return '';
          return `
            <div class="mt-table-group">
              <div class="mt-table-head">
                <h3>${esc(g.title)}（${filtered.length} 组易混）</h3>
                <button class="btn btn-outline btn-xs" data-play-grp="${esc(g.id)}">拿这组去配对 →</button>
              </div>
              ${filtered.map((it) => {
                const rev = !maskOn || rt.tableRevealed.has(it.pairId);
                return `
                  <div class="mt-table-row">
                    <div><span class="badge badge-tag" style="margin-right:6px;">${esc(it.source)}</span>${esc(it.prompt)}</div>
                    <div>
                      <span class="mt-mask-ans ${rev ? 'revealed' : ''}" data-reveal-pid="${esc(it.pairId)}">
                        ${rev ? esc(it.answer) : '🙈 点击揭晓答案自测'}
                      </span>
                    </div>
                  </div>`;
              }).join('')}
            </div>`;
        }).join('');
        return html || '<div class="empty-state">无匹配易混组</div>';
      };

      const maskOn = store.prefs.cueMask;
      bodyHtml = `
        <div class="mt-toolbar">
          <input type="search" id="mtTableSearch" value="${esc(rt.tableSearch)}" placeholder="搜索易混定位词或表述..." style="flex:1;min-width:200px;padding:8px 12px;border-radius:10px;border:1px solid var(--border-strong);background:var(--surface);color:var(--text);font-size:0.86rem;" />
          <button class="toggle-chip ${maskOn ? 'on' : ''}" id="mtTableMaskToggle">🙈 遮罩自测：${maskOn ? '开' : '关'}</button>
        </div>
        <div id="mtTableList">${renderTableGroupsHtml()}</div>
      `;
    }

    return {
      html: `
        <div class="mt-toolbar">
          <div class="segmented" id="mtCueModeSeg">
            <button class="seg-btn ${mode === 'blitz' ? 'active' : ''}" data-cm="blitz">⚡ 4选1抢答</button>
            <button class="seg-btn ${mode === 'match' ? 'active' : ''}" data-cm="match">🧩 双列配对</button>
            <button class="seg-btn ${mode === 'table' ? 'active' : ''}" data-cm="table">📖 遮罩速查</button>
          </div>
          <span class="muted">练出“一眼区分孪生提法”的条件反射</span>
        </div>
        ${bodyHtml}
        ${mobileBarHtml}
      `,
      bind: () => {
        document.querySelectorAll('#mtCueModeSeg [data-cm]').forEach((b) => {
          b.addEventListener('click', () => {
            clearTimers();
            store.prefs.cueMode = b.dataset.cm;
            if (b.dataset.cm === 'match' && !rt.matchItems.length) initMatchRound();
            saveStore();
            renderCurrent();
          });
        });

        if (mode === 'blitz') {
          startBlitzTimerIfNeeded();
          document.querySelectorAll('#mtBlitzFilterRow [data-cf]').forEach((b) => {
            b.addEventListener('click', () => {
              store.prefs.cueFilter = b.dataset.cf;
              saveStore();
              buildBlitzQueue();
              renderCurrent();
            });
          });
          document.getElementById('mtBlitzTimerToggle')?.addEventListener('click', () => {
            store.prefs.cueTimerSec = store.prefs.cueTimerSec ? 0 : 8;
            resetBlitzTimerState();
            saveStore();
            renderCurrent();
          });
          document.getElementById('mtBlitzReshuffle')?.addEventListener('click', () => {
            buildBlitzQueue();
            renderCurrent();
            toast('已重新洗牌');
          });
          document.getElementById('mtBlitzReload')?.addEventListener('click', () => {
            buildBlitzQueue();
            renderCurrent();
          });

          const curR = rt.blitzList[rt.blitzIdx];
          if (curR) {
            const isMulti = curR.mode === 'multi' || curR.mode === 'extendedMulti';
            document.querySelectorAll('#mtBlitzOpts [data-bidx]').forEach((btn) => {
              btn.addEventListener('click', () => {
                if (rt.blitzAnswered) return;
                const txt = rt.blitzOptions[Number(btn.dataset.bidx)];
                if (isMulti) {
                  if (rt.blitzMultiDraft.has(txt)) rt.blitzMultiDraft.delete(txt);
                  else rt.blitzMultiDraft.add(txt);
                  renderCurrent();
                } else {
                  submitBlitz([txt]);
                }
              });
            });
            const doSubmitM = () => {
              if (!rt.blitzMultiDraft.size || rt.blitzAnswered) return;
              submitBlitz([...rt.blitzMultiDraft]);
            };
            document.getElementById('mtBlitzMultiSubmit')?.addEventListener('click', doSubmitM);
            document.getElementById('mtMobBlitzSubmit')?.addEventListener('click', doSubmitM);

            const doHint = () => { rt.blitzHint = true; renderCurrent(); };
            document.getElementById('mtBlitzHintBtn')?.addEventListener('click', doHint);
            document.getElementById('mtMobBlitzHint')?.addEventListener('click', doHint);

            const prevFn = () => {
              if (rt.blitzIdx > 0) { rt.blitzIdx--; prepareBlitzItem(); renderCurrent(); }
            };
            const nextFn = () => {
              if (rt.blitzIdx < rt.blitzList.length - 1) { rt.blitzIdx++; prepareBlitzItem(); renderCurrent(); }
              else { buildBlitzQueue(); renderCurrent(); toast('已开启新一轮抢答！'); }
            };
            document.getElementById('mtBlitzPrev')?.addEventListener('click', prevFn);
            document.getElementById('mtBlitzNext')?.addEventListener('click', nextFn);
            document.getElementById('mtMobBlitzPrev')?.addEventListener('click', prevFn);
            document.getElementById('mtMobBlitzNext')?.addEventListener('click', nextFn);
          }
        } else if (mode === 'match') {
          document.querySelectorAll('#mtMatchGrpRow [data-mg]').forEach((b) => {
            b.addEventListener('click', () => {
              rt.matchGroupId = b.dataset.mg;
              initMatchRound();
              renderCurrent();
            });
          });
          document.getElementById('mtMatchReset')?.addEventListener('click', () => {
            initMatchRound();
            renderCurrent();
          });
          document.querySelectorAll('[data-ml]').forEach((b) => {
            b.addEventListener('click', () => {
              const pid = b.dataset.ml;
              if (rt.matchMatchedIds.has(pid)) return;
              rt.matchSelLeft = rt.matchSelLeft === pid ? null : pid;
              rt.matchWrongPair = null;
              if (rt.matchSelLeft && rt.matchSelRight) tryResolveMatch();
              else renderCurrent();
            });
          });
          document.querySelectorAll('[data-mr]').forEach((b) => {
            b.addEventListener('click', () => {
              const pid = b.dataset.mr;
              if (rt.matchMatchedIds.has(pid)) return;
              rt.matchSelRight = rt.matchSelRight === pid ? null : pid;
              rt.matchWrongPair = null;
              if (rt.matchSelLeft && rt.matchSelRight) tryResolveMatch();
              else renderCurrent();
            });
          });
          document.getElementById('mtMatchRetryMistakes')?.addEventListener('click', () => {
            initMatchRound([...rt.matchMistakeIds]);
            renderCurrent();
          });
          document.getElementById('mtMatchNextGrp')?.addEventListener('click', () => {
            const ids = ['RANDOM5', ...d.confusionPairs.map((g) => g.id)];
            const next = ids[(ids.indexOf(rt.matchGroupId) + 1) % ids.length];
            rt.matchGroupId = next;
            initMatchRound();
            renderCurrent();
          });
        } else {
          const bindTableListActions = () => {
            const listEl = document.getElementById('mtTableList');
            if (!listEl) return;
            listEl.querySelectorAll('[data-reveal-pid]').forEach((el) => {
              el.addEventListener('click', () => {
                const pid = el.dataset.revealPid;
                if (rt.tableRevealed.has(pid)) rt.tableRevealed.delete(pid);
                else rt.tableRevealed.add(pid);
                refreshTableList();
              });
            });
            listEl.querySelectorAll('[data-play-grp]').forEach((b) => {
              b.addEventListener('click', () => {
                store.prefs.cueMode = 'match';
                rt.matchGroupId = b.dataset.playGrp;
                initMatchRound();
                saveStore();
                renderCurrent();
              });
            });
          };
          const refreshTableList = () => {
            const listEl = document.getElementById('mtTableList');
            if (!listEl) return;
            const kw = rt.tableSearch.trim().toLowerCase();
            const maskOn = store.prefs.cueMask;
            const html = d.confusionPairs.map((g) => {
              const filtered = g.items.filter((it) => !kw || g.title.toLowerCase().includes(kw) || it.prompt.toLowerCase().includes(kw) || it.answer.toLowerCase().includes(kw));
              if (!filtered.length) return '';
              return `
                <div class="mt-table-group">
                  <div class="mt-table-head">
                    <h3>${esc(g.title)}（${filtered.length} 组易混）</h3>
                    <button class="btn btn-outline btn-xs" data-play-grp="${esc(g.id)}">拿这组去配对 →</button>
                  </div>
                  ${filtered.map((it) => {
                    const rev = !maskOn || rt.tableRevealed.has(it.pairId);
                    return `
                      <div class="mt-table-row">
                        <div><span class="badge badge-tag" style="margin-right:6px;">${esc(it.source)}</span>${esc(it.prompt)}</div>
                        <div>
                          <span class="mt-mask-ans ${rev ? 'revealed' : ''}" data-reveal-pid="${esc(it.pairId)}">
                            ${rev ? esc(it.answer) : '🙈 点击揭晓答案自测'}
                          </span>
                        </div>
                      </div>`;
                  }).join('')}
                </div>`;
            }).join('');
            listEl.innerHTML = html || '<div class="empty-state">无匹配易混组</div>';
            bindTableListActions();
          };

          const searchInp = document.getElementById('mtTableSearch');
          let composing = false;
          searchInp?.addEventListener('compositionstart', () => { composing = true; });
          searchInp?.addEventListener('compositionend', (e) => {
            composing = false;
            rt.tableSearch = e.target.value;
            refreshTableList();
          });
          searchInp?.addEventListener('input', (e) => {
            rt.tableSearch = e.target.value;
            if (composing || e.isComposing) return;
            refreshTableList();
          });
          document.getElementById('mtTableMaskToggle')?.addEventListener('click', () => {
            store.prefs.cueMask = !store.prefs.cueMask;
            rt.tableRevealed.clear();
            saveStore();
            renderCurrent();
          });
          bindTableListActions();
        }
      },
    };
  }

  // ===================== TAB 3: SUBJECTIVE ACTIVE PRACTICE =====================

  function getSubjList() {
    const d = getData();
    if (!d) return [];
    const f = store.prefs.subjFilter;
    let list = d.subjective;
    if (f === 'S6') list = list.filter((q) => q.score === 6);
    else if (f === 'S9') list = list.filter((q) => q.score === 9);
    else if (f === 'UNMASTERED') list = list.filter((q) => !store.subjRecords[q.id] || store.subjRecords[q.id].status !== 'mastered');
    else if (f === 'MASTERED') list = list.filter((q) => store.subjRecords[q.id] && store.subjRecords[q.id].status === 'mastered');
    return list;
  }

  function ensureSubjPool(q, forceReshuffle = false) {
    if (!q || !q.guide) { rt.subjPool = []; return; }
    if (!forceReshuffle && rt.subjPoolQid === q.id && rt.subjPool.length) return;
    const truePts = q.guide.scorePoints || [];
    const curatedDist = q.guide.distractorPoints || [];
    const extraNeed = Math.min(2, Math.max(1, 8 - truePts.length - curatedDist.length));
    const extraDist = shuffle(q.guide.extraDistractors || []).slice(0, extraNeed);

    const rawPool = [
      ...truePts.map((t) => ({ text: t, isTrue: true, isCurated: false })),
      ...curatedDist.map((t) => ({ text: t, isTrue: false, isCurated: true })),
      ...extraDist.map((t) => ({ text: t, isTrue: false, isCurated: false })),
    ];
    rt.subjPool = shuffle(rawPool);
    rt.subjPoolQid = q.id;
    rt.subjSel = [];
    rt.subjAssembleQid = null;
    rt.subjAssembleResult = null;
  }

  function recordSubjScore(q, rate, mode, missedPoints) {
    const safeRate = clampRate(rate);
    const status = getLevelFromRate(safeRate);
    const prev = store.subjRecords[q.id];
    store.subjRecords[q.id] = {
      status,
      lastRate: safeRate,
      bestRate: Math.max(safeRate, prev ? clampRate(prev.bestRate) : 0),
      lastMode: mode,
      lastMissed: missedPoints || [],
      attempts: (prev ? prev.attempts : 0) + 1,
      ts: Date.now(),
    };
    saveStore();
    if (rt.callbacks.onUpdateSidebar) rt.callbacks.onUpdateSidebar();
  }

  function submitSubjAssemble(q) {
    if (!rt.subjSel.length) return;
    const trueTotal = (q.guide.scorePoints || []).length;
    if (!trueTotal) return;
    let hits = 0;
    let wrongPicks = 0;
    const hitTexts = new Set();
    rt.subjSel.forEach((idx) => {
      const chip = rt.subjPool[idx];
      if (!chip) return;
      if (chip.isTrue) { hits++; hitTexts.add(chip.text); }
      else wrongPicks++;
    });
    const missed = (q.guide.scorePoints || []).filter((t) => !hitTexts.has(t));
    // Anti-cheat formula: Math.max(0, (hits - 0.5 * wrongPicks) / trueTotal)
    const rate = Math.round(Math.max(0, (hits - 0.5 * wrongPicks) / trueTotal) * 100);
    rt.subjPinnedId = q.id;
    rt.subjAssembleQid = q.id;
    rt.subjAssembleResult = { hits, wrongPicks, trueTotal, missed, rate, status: getLevelFromRate(rate) };
    recordSubjScore(q, rate, 'assemble', missed);
    renderCurrent();
  }

  function evaluateDictation(rawInput, q) {
    const guide = q.guide || {};
    const scorePoints = guide.scorePoints || [];
    const aliasesMap = guide.aliases || {};
    const traps = guide.distractorPoints || [];
    const minRecall = guide.minimumRecall || null;

    // Preprocess contrast patterns like "不是甲，而是乙" / "并非甲而是乙" -> keep affirmative right clause
    const contrastSplit = [];
    String(rawInput || '')
      .split(/[。！？!?\n;；]+/)
      .forEach((sent) => {
        const s = sent.trim();
        if (!s) return;
        const m = s.match(/(?:而是|而要|应该是|应为|实为)(.+)$/);
        if (m && m[1].trim()) {
          contrastSplit.push(m[1].trim());
        } else {
          contrastSplit.push(s);
        }
      });

    // Split into tokens preserving multi-word phrases
    const rawTokens = contrastSplit
      .join('\n')
      .split(/[,，、;；\s\n/|。！？!?]+/)
      .map((t) => t.trim())
      .filter((t) => t.length > 0);
    const uniqTokens = [...new Set(rawTokens)];
    const validTokens = uniqTokens.filter((t) => normZh(t).length >= 2);

    // Step 1: Prefix & Infix Negation + Trap / wrong-pairing detection
    const conflicts = [];
    const cleanTokens = [];
    const extraTraps = [];
    if (q.index === '11.1') {
      const roles = [
        ['人民安全', '宗旨'],
        ['政治安全', '根本'],
        ['经济安全', '基础'],
        ['国际安全', '依托'],
      ];
      roles.forEach(([subjA]) => {
        roles.forEach(([subjB, roleB]) => {
          if (subjA !== subjB) {
            extraTraps.push(`${subjA}为${roleB}`);
            extraTraps.push(`${subjA.slice(0, 2)}为${roleB}`);
            extraTraps.push(`${subjA.slice(0, 2)}${roleB}`);
          }
        });
      });
    }
    const allTraps = [...traps, ...extraTraps];
    const prefixNegRe = /^(不是|并非|不能|绝非|绝不是|不以|非|错误|不对|不坚持|不走|没有|否认)/;
    const infixNegRe = /(不是|并非|绝非|绝不是|不以|不等于|并不是|不为|不能作为|不应作为|不可作为|不是以|并非以)/;

    validTokens.forEach((tok) => {
      const tc = normZh(tok);
      if (prefixNegRe.test(tc) || infixNegRe.test(tc)) {
        conflicts.push({ token: tok, trap: '否定/反向表述，请核对原文' });
        return;
      }
      let hitTrap = null;
      for (const trap of allTraps) {
        const trc = normZh(trap);
        if (!trc) continue;
        if (tc === trc || (tc.length >= 4 && (tc.includes(trc) || trc.includes(tc))) || (trc.length >= 5 && bigramRecall(tc, trc) >= 0.78)) {
          hitTrap = trap;
          break;
        }
      }
      if (hitTrap) conflicts.push({ token: tok, trap: hitTrap });
      else cleanTokens.push(tok);
    });

    // Step 2: Special minimumRecall handling (e.g., 1.1 新时代内涵 五选三 - label alone cannot satisfy)
    const matchedMap = {}; // sp -> byToken
    const usedTokenIdx = new Set();
    const partialNotes = [];

    if (minRecall && minRecall.point && Array.isArray(minRecall.candidates)) {
      const targetSp = minRecall.point;
      const reqCount = minRecall.distinctRequired || 3;
      const hitCands = [];
      const candTokIdxs = [];
      minRecall.candidates.forEach((cand) => {
        const cc = normZh(cand);
        for (let ti = 0; ti < cleanTokens.length; ti++) {
          const tc = normZh(cleanTokens[ti]);
          if (tc.includes(cc) || (tc.length >= 2 && cc.includes(tc) && tc.length / cc.length >= 0.45) || (cc.length >= 4 && bigramRecall(tc, cc) >= 0.6)) {
            hitCands.push(cand);
            candTokIdxs.push(ti);
            break;
          }
        }
      });
      if (hitCands.length >= reqCount) {
        matchedMap[targetSp] = hitCands.slice(0, reqCount).join(' / ');
        candTokIdxs.forEach((ti) => usedTokenIdx.add(ti));
      } else if (hitCands.length > 0) {
        partialNotes.push(`「${targetSp}」已写出 ${hitCands.length}/${reqCount} 条（${hitCands.join('、')}），需至少写出 ${reqCount} 条不同内涵方可计满该点`);
      } else if (cleanTokens.some((tok) => /(五个是|新时代内涵)/.test(normZh(tok)))) {
        partialNotes.push(`仅写「五个是 / 新时代内涵」标题不计分，请至少写出 ${reqCount} 条具体内涵（如承前启后、共同富裕、走近世界舞台中央等）`);
      }
    }

    // Step 3: Greedy 1-to-1 best-match across remaining scorePoints
    const pairs = [];
    for (let ti = 0; ti < cleanTokens.length; ti++) {
      if (usedTokenIdx.has(ti)) continue;
      const tok = cleanTokens[ti];
      const tc = normZh(tok);
      const tcStem = stripLeadVerb(tc);

      scorePoints.forEach((sp) => {
        if (matchedMap[sp]) return;
        const candAliases = new Set([sp, ...(aliasesMap[sp] || [])]);
        Object.entries(BUILTIN_SYNONYMS).forEach(([k, arr]) => {
          if (normZh(sp).includes(normZh(k))) {
            arr.forEach((s) => candAliases.add(s));
          }
        });
        // Skip minimumRecall raw sub-candidates if already handled by minimumRecall
        if (minRecall && sp === minRecall.point) return;

        let bestScore = 0;
        candAliases.forEach((al) => {
          const ac = normZh(al);
          if (!ac) return;
          const acStem = stripLeadVerb(ac);
          if (tc === ac || (tcStem.length >= 2 && tcStem === acStem)) {
            bestScore = Math.max(bestScore, 1.0);
            return;
          }
          // Inclusion match
          const shortLen = Math.min(tc.length, ac.length);
          const longLen = Math.max(tc.length, ac.length);
          if (shortLen >= 2 && (tc.includes(ac) || ac.includes(tc))) {
            const ratio = shortLen / longLen;
            if (ratio >= 0.45 || ac.length <= 3) {
              bestScore = Math.max(bestScore, 0.74 + 0.2 * ratio);
            }
          }
          // Bigram recall for >= 4 char targets
          if (ac.length >= 4 && tc.length >= 2) {
            const rec = bigramRecall(tc, ac);
            if (rec >= 0.6) {
              bestScore = Math.max(bestScore, 0.6 + 0.3 * rec);
            }
          }
        });

        if (bestScore >= 0.6) {
          pairs.push({ score: bestScore, len: tc.length, ti, sp, tok });
        }
      });
    }

    pairs.sort((a, b) => b.score - a.score || b.len - a.len);
    const assignedTokens = new Set();
    pairs.forEach((p) => {
      if (assignedTokens.has(p.ti) || matchedMap[p.sp]) return;
      assignedTokens.add(p.ti);
      matchedMap[p.sp] = p.tok;
    });

    const matched = scorePoints.filter((sp) => !!matchedMap[sp]).map((sp) => ({ point: sp, byToken: matchedMap[sp] }));
    const missed = scorePoints.filter((sp) => !matchedMap[sp]);
    const rate = scorePoints.length ? Math.round((matched.length / scorePoints.length) * 100) : 0;

    return { matched, missed, conflicts, partialNotes, rate, total: scorePoints.length };
  }

  function finalizeDictationScore(q) {
    const res = rt.subjDictateResult;
    if (!res) return;
    rt.subjPinnedId = q.id;
    rt.subjDictateQid = q.id;
    const total = res.total || 1;
    const hits = res.matched.length + rt.subjDictateManualHits.size;
    const rate = Math.min(100, Math.round((hits / total) * 100));
    const stillMissed = res.missed.filter((p) => !rt.subjDictateManualHits.has(p));
    recordSubjScore(q, rate, 'dictate', stillMissed);
  }

  function resolveSubjCurrent() {
    const d = getData();
    const list = getSubjList();
    if (rt.subjPinnedId && d && d._subjMap[rt.subjPinnedId]) {
      const pos = list.findIndex((x) => x.id === rt.subjPinnedId);
      if (pos >= 0) {
        rt.subjIdx = pos;
        return { list, q: list[pos], pinnedOut: false };
      }
      return { list, q: d._subjMap[rt.subjPinnedId], pinnedOut: true };
    }
    if (rt.subjIdx >= list.length) rt.subjIdx = Math.max(0, list.length - 1);
    return { list, q: list[rt.subjIdx] || null, pinnedOut: false };
  }

  function renderSubjTab() {
    const d = getData();
    const { list, q, pinnedOut } = resolveSubjCurrent();

    const masteredCnt = d.subjective.filter((x) => store.subjRecords[x.id] && store.subjRecords[x.id].status === 'mastered').length;
    const weakCnt = d.subjective.filter((x) => store.subjRecords[x.id] && store.subjRecords[x.id].status === 'weak').length;
    const mode = store.prefs.subjMode;

    let bodyHtml = '';
    let mobileBarHtml = '';

    if (!q) {
      bodyHtml = `<div class="empty-state"><h3>当前筛选下暂无主观题</h3><button class="btn btn-primary" id="mtSubjResetFilter">查看全部 28 题</button></div>`;
    } else {
      const rec = store.subjRecords[q.id] || null;
      const g = q.guide || {};
      const scorePoints = g.scorePoints || [];
      const effectiveMode = scorePoints.length === 0 ? 'review' : mode;
      if (effectiveMode === 'assemble') ensureSubjPool(q, false);

      const stemHtml = rt.subjHighlightTrigger ? highlightText(q.stem, g.triggerKeywords) : esc(q.stem);
      const materialHtml = q.material
        ? `<div class="mt-material-box">
             <button class="mt-material-toggle" id="mtSubjMatToggle">
               <span>📄 原题材料（第 ${q.groupNum} 组 · ${esc(q.topic)}）</span>
               <span class="muted">${rt.subjShowMaterial ? '收起 ▴' : '展开 ▾'}</span>
             </button>
             <div class="mt-material-body ${rt.subjShowMaterial ? '' : 'hidden'}">${esc(q.material)}</div>
           </div>`
        : '';

      const canGoPrev = pinnedOut ? rt.subjIdx > 0 : rt.subjIdx > 0;
      const canGoNext = pinnedOut ? list.length > 0 : rt.subjIdx < list.length - 1;

      let modeBodyHtml = '';

      if (effectiveMode === 'assemble') {
        const res = rt.subjAssembleQid === q.id ? rt.subjAssembleResult : null;
        const poolHtml = rt.subjPool.map((chip, idx) => {
          const selPos = rt.subjSel.indexOf(idx);
          let cls = 'mt-chip';
          let badge = '';
          if (res) {
            if (chip.isTrue && selPos >= 0) { cls += ' hit'; badge = '<span>✓</span>'; }
            else if (!chip.isTrue && selPos >= 0) { cls += ' wrong-pick'; badge = '<span>✕ 干扰</span>'; }
            else if (chip.isTrue && selPos < 0) { cls += ' missed'; badge = '<span>漏选</span>'; }
            else { cls += ' faded'; }
          } else if (selPos >= 0) {
            cls += ' selected';
            badge = `<span class="mt-chip-num">${selPos + 1}</span>`;
          }
          return `<button class="${cls}" data-cidx="${idx}" ${res ? 'disabled' : ''}>${badge}<span>${esc(chip.text)}</span></button>`;
        }).join('');

        modeBodyHtml = `
          <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;margin-top:4px;">
            <span class="muted">从下方真假词池点选本题核心踩分点（已选 <strong>${rt.subjSel.length}</strong> 项，防全选扣分）</span>
            <span class="muted">共 ${scorePoints.length} 个真踩分点</span>
          </div>
          <div class="mt-chip-pool" id="mtSubjChipPool">${poolHtml}</div>
          ${!res
            ? `<div class="multi-submit-bar">
                 <button class="btn btn-primary" id="mtSubjAssembleSubmit" ${rt.subjSel.length === 0 ? 'disabled' : ''}>确认拼装（已选 ${rt.subjSel.length} 项）</button>
               </div>`
            : `<div class="mt-score-card lv-${res.status}">
                 <div class="mt-score-head">
                   <div class="mt-score-big">踩分命中率：${res.rate}% <span class="muted">（命中 ${res.hits}/${res.trueTotal} · 错选 ${res.wrongPicks}）</span></div>
                   ${levelBadgeHtml({ status: res.status, lastRate: res.rate })}
                 </div>
                 <div class="muted">计分规则：max(0, (命中 − 0.5×错选) ÷ 总数) · ≥85% 自动拿捏，&lt;60% 自动入薄弱回炉</div>
                 ${g.mnemonic ? `<div class="mt-mnemonic"><span>💡 速记口诀：</span>${esc(g.mnemonic)}</div>` : ''}
                 <div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:12px;">
                   <button class="btn btn-outline btn-sm" id="mtSubjRetryAssemble">再拼一次</button>
                   <button class="btn btn-outline btn-sm" id="mtSubjGotoDictate">去默写检验</button>
                   <button class="btn btn-primary btn-sm" id="mtSubjGotoReview">核对完整答案 →</button>
                 </div>
               </div>`}
        `;

        mobileBarHtml = `
          <div class="mt-mobile-bar">
            <button class="btn btn-outline btn-compact" id="mtMobSubjPrev" ${!canGoPrev ? 'disabled' : ''}>←</button>
            ${!res
              ? `<button class="btn btn-primary" id="mtMobSubjAssembleSubmit" ${rt.subjSel.length === 0 ? 'disabled' : ''}>确认拼装 (${rt.subjSel.length})</button>`
              : `<button class="btn btn-outline" id="mtMobSubjReview">看完整答案</button>`}
            <button class="btn btn-primary" id="mtMobSubjNext" ${!canGoNext ? 'disabled' : ''}>下一题 →</button>
          </div>
        `;
      } else if (effectiveMode === 'dictate') {
        const res = rt.subjDictateQid === q.id ? rt.subjDictateResult : null;
        const firstChars = scorePoints.map((sp) => `${sp.slice(0, 1)}___`).join(' / ');
        let resHtml = '';
        if (res) {
          const hits = res.matched.length + rt.subjDictateManualHits.size;
          const rate = Math.min(100, Math.round((hits / (res.total || 1)) * 100));
          const lv = getLevelFromRate(rate);
          resHtml = `
            <div class="mt-score-card lv-${lv}">
              <div class="mt-score-head">
                <div class="mt-score-big">关键词召回率：${rate}% <span class="muted">（命中 ${hits}/${res.total} · 自查参考）</span></div>
                ${levelBadgeHtml({ status: lv, lastRate: rate })}
              </div>
              <div class="progress-bar" style="margin:6px 0 10px;"><div class="progress-fill" style="width:${rate}%"></div></div>
              ${res.conflicts.length
                ? `<div class="mt-caveat" style="margin-bottom:10px;">
                     <strong>⚠ 易混错配拦截（未自动计分，请核对原文）：</strong>
                     ${res.conflicts.map((c) => `「${esc(c.token)}」疑似错配（干扰陷阱：${esc(c.trap)}）`).join('；')}
                   </div>`
                : ''}
              ${res.partialNotes.length
                ? `<div class="mt-hint-strip" style="margin-bottom:10px;">${res.partialNotes.map((n) => esc(n)).join('<br/>')}</div>`
                : ''}
              ${res.matched.length
                ? `<div style="font-size:0.8rem;font-weight:700;color:var(--success);margin-top:4px;">✅ 已命中（${res.matched.length}）：</div>
                   <div class="mt-result-list">${res.matched.map((m) => `<span class="mt-res-pill ok">✓ ${esc(m.point)} <small style="opacity:.8">← “${esc(m.byToken)}”</small></span>`).join('')}</div>`
                : ''}
              ${res.missed.length
                ? `<div style="display:flex;justify-content:space-between;align-items:center;margin-top:10px;">
                     <span style="font-size:0.8rem;font-weight:700;color:var(--info);">⭕ 未命中踩分点（${res.missed.length}，点击逐条揭晓或口述补勾）：</span>
                     <button class="btn btn-ghost btn-xs" id="mtDictRevealAll">全部揭晓</button>
                   </div>
                   <div class="mt-result-list">
                     ${res.missed.map((pt, mi) => {
                       const rev = rt.subjDictateRevealed.has(pt);
                       const man = rt.subjDictateManualHits.has(pt);
                       if (man) {
                         return `<button class="mt-res-pill ok" data-man-pt="${mi}">✓ ${esc(pt)} <small>(已补勾)</small></button>`;
                       }
                       return rev
                         ? `<span class="mt-res-pill miss" style="cursor:default;">${esc(pt)} <button class="btn btn-ghost btn-xs" style="padding:1px 6px;" data-man-pt="${mi}">+补勾</button></span>`
                         : `<button class="mt-res-pill miss" data-rev-pt="${mi}">🙈 点击揭晓第 ${mi + 1} 处漏点</button>`;
                     }).join('')}
                   </div>`
                : ''}
              ${g.mnemonic ? `<div class="mt-mnemonic"><span>💡 速记口诀：</span>${esc(g.mnemonic)}</div>` : ''}
              <div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:12px;">
                <button class="btn btn-outline btn-sm" id="mtDictRetry">补漏重默</button>
                <button class="btn btn-outline btn-sm" id="mtDictToAssemble">去选词巩固</button>
                <button class="btn btn-primary btn-sm" id="mtDictToReview">核对完整答案 →</button>
              </div>
            </div>`;
        }

        modeBodyHtml = `
          <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;margin-bottom:8px;">
            <span class="muted">共 <strong>${scorePoints.length}</strong> 个核心踩分点 · 用空格、逗号、顿号或换行隔开（不用写整句）</span>
            <button class="toggle-chip ${rt.subjShowFirstChar ? 'on' : ''}" id="mtDictFirstChar">👀 首字提示</button>
          </div>
          ${rt.subjShowFirstChar ? `<div class="mt-hint-strip"><strong>首字提示：</strong>${esc(firstChars)}</div>` : ''}
          <textarea class="mt-dictate-input" id="mtDictInput" enterkeyhint="done" placeholder="输入你想到的关键词，例如：${esc(scorePoints[0] ? scorePoints[0].slice(0, 2) + '...' : '关键词1 关键词2')}（Ctrl+Enter 立即自检）">${esc(rt.subjDictateText)}</textarea>
          <div class="multi-submit-bar" style="justify-content:space-between;align-items:center;">
            <span class="muted">纯前端同义词+模糊自检，仅作召回参考</span>
            <button class="btn btn-primary" id="mtDictSubmit">立即自检</button>
          </div>
          ${resHtml}
        `;

        mobileBarHtml = `
          <div class="mt-mobile-bar">
            <button class="btn btn-outline btn-compact" id="mtMobSubjPrev" ${!canGoPrev ? 'disabled' : ''}>←</button>
            <button class="btn btn-primary" id="mtMobDictSubmit">立即自检</button>
            <button class="btn btn-outline btn-compact" id="mtMobSubjNext" ${!canGoNext ? 'disabled' : ''}>→</button>
          </div>
        `;
      } else {
        // Mode C: 骨架核对 / 完整答案
        const rv = store.prefs.subjReviewView;
        const lastMissedSet = new Set((rec && rec.lastMissed) || []);
        let rvHtml = '';
        if (rv === 'points') {
          rvHtml = `
            ${g.mnemonic ? `<div class="mt-mnemonic" style="margin-bottom:10px;"><span>💡 速记口诀：</span>${esc(g.mnemonic)}</div>` : ''}
            ${scorePoints.map((sp, i) => `
              <div class="mt-point-row ${lastMissedSet.has(sp) ? 'is-missed' : ''}">
                <strong>${i + 1}. ${esc(sp)}</strong>
                ${lastMissedSet.has(sp) ? '<span class="badge badge-danger" style="margin-left:6px;">刚漏掉</span>' : ''}
              </div>`).join('')}
            ${g.triggerKeywords && g.triggerKeywords.length ? `<div class="muted" style="margin-top:8px;">题干定位词：${g.triggerKeywords.map((k) => `【${esc(k)}】`).join(' ')}</div>` : ''}
          `;
        } else if (rv === 'full') {
          const pts = q.points && q.points.length ? q.points : q.answer.split('\n').filter(Boolean);
          rvHtml = `
            ${pts.map((p) => `<div class="mt-point-row">${highlightText(p, scorePoints)}</div>`).join('')}
            ${q.scoringNote ? `<div class="mt-caveat"><strong>📌 评分说明：</strong>${esc(q.scoringNote)}</div>` : ''}
          `;
        } else {
          const matchedTpl = (d.generalTemplates || []).find((t) => (t.examples || []).includes(q.index));
          rvHtml = `
            <div class="mt-tpl-card">
              <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;margin-bottom:6px;">
                <h4 style="margin:0;">本题保底话术（${esc(q.index)}）</h4>
                <button class="btn btn-outline btn-xs" id="mtCopyFallback">复制话术</button>
              </div>
              <p>${esc(g.fallbackTemplate || '暂无专属话术')}</p>
            </div>
            ${matchedTpl ? `
              <div class="mt-tpl-card">
                <h4>适配万能骨架：${esc(matchedTpl.title)}</h4>
                <p>${esc(matchedTpl.template)}</p>
              </div>` : ''}
          `;
        }

        modeBodyHtml = `
          <div class="mt-toolbar" style="margin-top:4px;">
            <div class="segmented" id="mtSubjRvSeg">
              <button class="seg-btn ${rv === 'points' ? 'active' : ''}" data-rv="points">精简踩分卡</button>
              <button class="seg-btn ${rv === 'full' ? 'active' : ''}" data-rv="full">完整参考答案</button>
              <button class="seg-btn ${rv === 'template' ? 'active' : ''}" data-rv="template">保底话术</button>
            </div>
            <div class="mt-pills-row">
              <button class="btn btn-outline btn-xs" data-manual-lv="weak">标薄弱</button>
              <button class="btn btn-outline btn-xs" data-manual-lv="consolidating">待巩固</button>
              <button class="btn btn-primary btn-xs" data-manual-lv="mastered">✓ 已拿捏</button>
            </div>
          </div>
          ${rvHtml}
        `;

        mobileBarHtml = `
          <div class="mt-mobile-bar">
            <button class="btn btn-outline btn-compact" id="mtMobSubjPrev" ${!canGoPrev ? 'disabled' : ''}>←</button>
            <button class="btn btn-outline" id="mtMobSubjBackPractice">去拼装实练</button>
            <button class="btn btn-primary" id="mtMobSubjNext" ${!canGoNext ? 'disabled' : ''}>下一题 →</button>
          </div>
        `;
      }

      const barPct = list.length ? Math.round(((Math.min(rt.subjIdx, list.length - 1) + 1) / list.length) * 100) : 100;
      bodyHtml = `
        <div class="quiz-layout">
          <article class="question-card anim-slide" id="mtSubjCard">
            <div class="q-top-bar"><div class="q-top-bar-fill" style="width:${barPct}%"></div></div>
            <div class="q-meta">
              <div class="q-badges">
                <span class="badge badge-a1">${esc(q.index)} · ${q.score}分</span>
                <span class="badge badge-a2">${esc(q.type)}</span>
                <span class="badge badge-tag">${esc(q.topic)}</span>
                ${levelBadgeHtml(rec)}
                ${pinnedOut ? `<span class="badge badge-a1">已移出当前筛选 · 点下一题继续</span>` : ''}
              </div>
              <div style="display:flex;align-items:center;gap:8px;">
                <button class="toggle-chip ${rt.subjHighlightTrigger ? 'on' : ''}" id="mtSubjTrigToggle">⚡ 标触发词</button>
                <span class="muted">${pinnedOut ? `剩余 ${list.length} 题` : `${rt.subjIdx + 1} / ${list.length}`}</span>
              </div>
            </div>
            ${materialHtml}
            <div class="q-stem">${stemHtml}</div>
            ${modeBodyHtml}
            <div class="q-footer">
              <button class="btn btn-outline" id="mtSubjPrev" ${!canGoPrev ? 'disabled' : ''}>上一题</button>
              <span class="shortcut-hint">1-9 选词 · Enter 提交/下一题 · ←/→ 切题</span>
              <button class="btn btn-primary" id="mtSubjNext" ${!canGoNext ? 'disabled' : ''}>下一题</button>
            </div>
          </article>

          <aside class="sheet-card">
            <div class="sheet-title">
              <span>28 问进度（拿捏 ${masteredCnt}/28）</span>
            </div>
            <div class="mt-subj-sheet" id="mtSubjSheet">
              ${list.map((item, idx) => {
                const r = store.subjRecords[item.id];
                let cls = 'sheet-num';
                if (idx === rt.subjIdx) cls += ' current';
                if (r) {
                  if (r.status === 'mastered') cls += ' done-ok';
                  else if (r.status === 'consolidating') cls += ' lv-consolidating';
                  else cls += ' done-err';
                }
                return `<button class="${cls}" data-sidx="${idx}" title="${esc(item.topic)}">${esc(item.index)}</button>`;
              }).join('')}
            </div>
          </aside>
        </div>
      `;
    }

    return {
      html: `
        <div class="mt-toolbar">
          <div class="segmented" id="mtSubjModeSeg">
            <button class="seg-btn ${mode === 'assemble' ? 'active' : ''}" data-sm="assemble">🧩 选词拼装 ★</button>
            <button class="seg-btn ${mode === 'dictate' ? 'active' : ''}" data-sm="dictate">✍ 关键词默写</button>
            <button class="seg-btn ${mode === 'review' ? 'active' : ''}" data-sm="review">📖 骨架核对</button>
          </div>
          <div class="mt-pills-row" id="mtSubjFilterRow">
            <button class="mt-pill ${store.prefs.subjFilter === 'ALL' ? 'active' : ''}" data-sf="ALL">全部 (28)</button>
            <button class="mt-pill ${store.prefs.subjFilter === 'S6' ? 'active' : ''}" data-sf="S6">6分简答 (14)</button>
            <button class="mt-pill ${store.prefs.subjFilter === 'S9' ? 'active' : ''}" data-sf="S9">9分论述 (14)</button>
            <button class="mt-pill ${store.prefs.subjFilter === 'UNMASTERED' ? 'active' : ''}" data-sf="UNMASTERED">未拿捏 (${28 - masteredCnt})</button>
            <button class="mt-pill ${store.prefs.subjFilter === 'MASTERED' ? 'active' : ''}" data-sf="MASTERED">已拿捏 (${masteredCnt})</button>
            <button class="btn btn-outline btn-xs" id="mtOpenTplModal">📋 4套保底骨架</button>
          </div>
        </div>
        <div class="mt-mini-stats">
          <span class="mt-stat-chip">已拿捏 <strong>${masteredCnt}</strong> / 28</span>
          <span class="mt-stat-chip">薄弱待回炉 <strong>${weakCnt}</strong></span>
          <span class="mt-stat-chip muted">同一道题无缝切「拼装 ⇄ 默写 ⇄ 完整答案」</span>
        </div>
        ${bodyHtml}
        ${mobileBarHtml}
      `,
      bind: () => {
        const { list: curList, q: curQ, pinnedOut } = resolveSubjCurrent();

        document.querySelectorAll('#mtSubjModeSeg [data-sm]').forEach((b) => {
          b.addEventListener('click', () => {
            store.prefs.subjMode = b.dataset.sm;
            saveStore();
            renderCurrent();
          });
        });

        document.querySelectorAll('#mtSubjFilterRow [data-sf]').forEach((b) => {
          b.addEventListener('click', () => {
            store.prefs.subjFilter = b.dataset.sf;
            rt.subjIdx = 0;
            resetSubjTransient();
            saveStore();
            renderCurrent();
          });
        });

        document.getElementById('mtSubjResetFilter')?.addEventListener('click', () => {
          store.prefs.subjFilter = 'ALL';
          rt.subjIdx = 0;
          resetSubjTransient();
          saveStore();
          renderCurrent();
        });

        document.getElementById('mtOpenTplModal')?.addEventListener('click', () => {
          rt.tplModalOpen = true;
          renderCurrent();
        });

        document.querySelectorAll('#mtSubjSheet [data-sidx]').forEach((b) => {
          b.addEventListener('click', () => gotoSubjIdx(Number(b.dataset.sidx)));
        });

        if (curQ) {
          document.getElementById('mtSubjMatToggle')?.addEventListener('click', () => {
            rt.subjShowMaterial = !rt.subjShowMaterial;
            renderCurrent();
          });
          document.getElementById('mtSubjTrigToggle')?.addEventListener('click', () => {
            rt.subjHighlightTrigger = !rt.subjHighlightTrigger;
            renderCurrent();
          });

          // Mode A bindings
          document.querySelectorAll('#mtSubjChipPool [data-cidx]').forEach((b) => {
            b.addEventListener('click', () => {
              if (rt.subjAssembleQid === curQ.id && rt.subjAssembleResult) return;
              const idx = Number(b.dataset.cidx);
              const pos = rt.subjSel.indexOf(idx);
              if (pos >= 0) rt.subjSel.splice(pos, 1);
              else rt.subjSel.push(idx);
              renderCurrent();
            });
          });
          const doAssembleSubmit = () => submitSubjAssemble(curQ);
          document.getElementById('mtSubjAssembleSubmit')?.addEventListener('click', doAssembleSubmit);
          document.getElementById('mtMobSubjAssembleSubmit')?.addEventListener('click', doAssembleSubmit);

          document.getElementById('mtSubjRetryAssemble')?.addEventListener('click', () => {
            ensureSubjPool(curQ, true);
            renderCurrent();
          });
          document.getElementById('mtSubjGotoDictate')?.addEventListener('click', () => {
            store.prefs.subjMode = 'dictate';
            saveStore();
            renderCurrent();
          });
          const gotoReview = () => {
            store.prefs.subjMode = 'review';
            store.prefs.subjReviewView = 'full';
            saveStore();
            renderCurrent();
          };
          document.getElementById('mtSubjGotoReview')?.addEventListener('click', gotoReview);
          document.getElementById('mtMobSubjReview')?.addEventListener('click', gotoReview);

          // Mode B bindings
          document.getElementById('mtDictFirstChar')?.addEventListener('click', () => {
            rt.subjShowFirstChar = !rt.subjShowFirstChar;
            renderCurrent();
          });
          const dictInp = document.getElementById('mtDictInput');
          const doDictSubmit = () => {
            const val = dictInp ? dictInp.value : rt.subjDictateText;
            rt.subjDictateText = val;
            if (!normZh(val)) {
              toast('请先输入想到的关键词（空格、逗号或换行隔开）');
              return;
            }
            rt.subjDictateRevealed.clear();
            rt.subjDictateManualHits.clear();
            rt.subjDictateQid = curQ.id;
            rt.subjDictateResult = evaluateDictation(val, curQ);
            finalizeDictationScore(curQ);
            renderCurrent();
          };
          dictInp?.addEventListener('input', (e) => { rt.subjDictateText = e.target.value; });
          dictInp?.addEventListener('keydown', (e) => {
            if (e.isComposing || e.keyCode === 229) return;
            if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
              e.preventDefault();
              doDictSubmit();
            }
          });
          document.getElementById('mtDictSubmit')?.addEventListener('click', doDictSubmit);
          document.getElementById('mtMobDictSubmit')?.addEventListener('click', doDictSubmit);
          document.getElementById('mtDictRevealAll')?.addEventListener('click', () => {
            if (rt.subjDictateQid === curQ.id && rt.subjDictateResult) {
              rt.subjDictateResult.missed.forEach((p) => rt.subjDictateRevealed.add(p));
              renderCurrent();
            }
          });
          document.querySelectorAll('[data-rev-pt]').forEach((b) => {
            b.addEventListener('click', () => {
              if (rt.subjDictateQid !== curQ.id || !rt.subjDictateResult) return;
              const pt = rt.subjDictateResult.missed[Number(b.dataset.revPt)];
              if (pt) { rt.subjDictateRevealed.add(pt); renderCurrent(); }
            });
          });
          document.querySelectorAll('[data-man-pt]').forEach((b) => {
            b.addEventListener('click', () => {
              if (rt.subjDictateQid !== curQ.id || !rt.subjDictateResult) return;
              const pt = rt.subjDictateResult.missed[Number(b.dataset.manPt)];
              if (!pt) return;
              if (rt.subjDictateManualHits.has(pt)) rt.subjDictateManualHits.delete(pt);
              else rt.subjDictateManualHits.add(pt);
              finalizeDictationScore(curQ);
              renderCurrent();
            });
          });
          document.getElementById('mtDictRetry')?.addEventListener('click', () => {
            rt.subjDictateText = '';
            rt.subjDictateQid = null;
            rt.subjDictateResult = null;
            rt.subjDictateRevealed.clear();
            rt.subjDictateManualHits.clear();
            renderCurrent();
          });
          document.getElementById('mtDictToAssemble')?.addEventListener('click', () => {
            store.prefs.subjMode = 'assemble';
            ensureSubjPool(curQ, true);
            saveStore();
            renderCurrent();
          });
          document.getElementById('mtDictToReview')?.addEventListener('click', gotoReview);

          // Mode C bindings
          document.querySelectorAll('#mtSubjRvSeg [data-rv]').forEach((b) => {
            b.addEventListener('click', () => {
              store.prefs.subjReviewView = b.dataset.rv;
              saveStore();
              renderCurrent();
            });
          });
          document.querySelectorAll('[data-manual-lv]').forEach((b) => {
            b.addEventListener('click', () => {
              const lv = b.dataset.manualLv;
              const rate = lv === 'mastered' ? 100 : (lv === 'consolidating' ? 75 : 40);
              rt.subjPinnedId = curQ.id;
              recordSubjScore(curQ, rate, 'review', lv === 'mastered' ? [] : (store.subjRecords[curQ.id]?.lastMissed || []));
              renderCurrent();
              toast(lv === 'mastered' ? '已标为「已拿捏」并移出回炉' : `已标为「${lv === 'weak' ? '薄弱' : '待巩固'}」`);
            });
          });
          document.getElementById('mtCopyFallback')?.addEventListener('click', async () => {
            const txt = curQ.guide?.fallbackTemplate || '';
            try { await navigator.clipboard.writeText(txt); toast('已复制本题保底话术'); }
            catch { toast('复制失败，请手动选中复制'); }
          });
          document.getElementById('mtMobSubjBackPractice')?.addEventListener('click', () => {
            store.prefs.subjMode = 'assemble';
            saveStore();
            renderCurrent();
          });

          const prevFn = () => {
            if (pinnedOut) {
              const target = Math.max(0, Math.min(rt.subjIdx - 1, curList.length - 1));
              gotoSubjIdx(target);
            } else {
              gotoSubjIdx(rt.subjIdx - 1);
            }
          };
          const nextFn = () => {
            if (pinnedOut) {
              if (!curList.length) { resetSubjTransient(); renderCurrent(); return; }
              const target = Math.min(rt.subjIdx, curList.length - 1);
              gotoSubjIdx(target);
            } else {
              gotoSubjIdx(rt.subjIdx + 1);
            }
          };
          document.getElementById('mtSubjPrev')?.addEventListener('click', prevFn);
          document.getElementById('mtSubjNext')?.addEventListener('click', nextFn);
          document.getElementById('mtMobSubjPrev')?.addEventListener('click', prevFn);
          document.getElementById('mtMobSubjNext')?.addEventListener('click', nextFn);

          if (store.prefs.subjMode !== 'dictate') {
            bindSwipe(document.getElementById('mtSubjCard'), nextFn, prevFn);
          }
        }
      },
    };
  }

  function resetSubjTransient() {
    rt.subjPinnedId = null;
    rt.subjPoolQid = null;
    rt.subjPool = [];
    rt.subjSel = [];
    rt.subjAssembleQid = null;
    rt.subjAssembleResult = null;
    rt.subjDictateText = '';
    rt.subjDictateQid = null;
    rt.subjDictateResult = null;
    rt.subjDictateRevealed.clear();
    rt.subjDictateManualHits.clear();
    rt.subjShowFirstChar = false;
  }

  function gotoSubjIdx(idx) {
    const list = getSubjList();
    if (idx < 0 || idx >= list.length) return;
    rt.subjIdx = idx;
    resetSubjTransient();
    renderCurrent();
  }

  // ===================== TAB 4: WEAK POOL DRILL =====================

  function buildWeakQueue() {
    const wb = getWeakBuckets();
    const f = store.prefs.weakFilter;
    let q = [];
    if (f === 'ALL') q = [...wb.obj, ...wb.cue, ...wb.subj];
    else if (f === 'OBJ') q = wb.obj.slice();
    else if (f === 'CUE') q = wb.cue.slice();
    else if (f === 'SUBJ') q = wb.subj.slice();
    return q;
  }

  function startWeakDrill(startIndex = 0) {
    rt.weakQueue = buildWeakQueue();
    if (!rt.weakQueue.length) {
      rt.weakActive = false;
      toast('当前无待回炉项');
      return;
    }
    rt.weakActive = true;
    rt.weakIdx = Math.min(startIndex, rt.weakQueue.length - 1);
    prepareWeakCurrent();
    renderCurrent();
  }

  function prepareWeakCurrent() {
    rt.weakObjDraft.clear();
    rt.weakObjAnswered = null;
    rt.weakCueDraft.clear();
    rt.weakCueAnswered = null;
    rt.weakCueOptions = [];
    const cur = rt.weakQueue[rt.weakIdx];
    if (!cur) return;
    if (cur.kind === 'cue-rule') {
      const r = cur.item;
      if (r.mode === 'judge') rt.weakCueOptions = ['正确', '错误'];
      else if (Array.isArray(r.sourceOptions) && r.sourceOptions.length) rt.weakCueOptions = shuffle(r.sourceOptions);
      else rt.weakCueOptions = shuffle([...new Set([...(r.correctAnswer || []), ...(r.distractors || [])])]);
    } else if (cur.kind === 'cue-pair') {
      const it = cur.item;
      rt.weakCueOptions = shuffle([...new Set([it.answer, ...(it.distractors || [])])]);
    } else if (cur.kind === 'subj') {
      ensureSubjPool(cur.item, true);
    }
  }

  function renderWeakTab() {
    const d = getData();
    const wb = getWeakBuckets();
    const wf = store.prefs.weakFilter;
    const list = buildWeakQueue();

    let bodyHtml = '';
    if (rt.weakActive && rt.weakQueue.length > 0) {
      if (rt.weakIdx >= rt.weakQueue.length) rt.weakIdx = 0;
      const entry = rt.weakQueue[rt.weakIdx];

      if (entry.kind === 'obj') {
        const q = entry.item;
        const isMulti = q.type === 'MULTI';
        const isJudge = q.type === 'JUDGE';
        const ansSet = new Set(normAns(q.answer).split(''));
        const userSet = new Set(normAns(rt.weakObjAnswered ? rt.weakObjAnswered.choice : '').split(''));
        const matchedRules = (q.ruleIds || []).map((rid) => d._ruleMap[rid]).filter(Boolean);

        bodyHtml = `
          <article class="question-card anim-slide">
            <div class="q-meta">
              <div class="q-badges">
                <span class="badge badge-danger">客观回炉 · ${esc(entry.reason)}</span>
                <span class="badge badge-tag">原卷 ${esc(q.sourceLabel)}</span>
              </div>
              <div style="display:flex;gap:8px;align-items:center;">
                <span class="muted">${rt.weakIdx + 1} / ${rt.weakQueue.length}</span>
                <button class="btn btn-ghost btn-xs" id="mtWeakExit">返回清单</button>
              </div>
            </div>
            <div class="q-stem" style="white-space:pre-line;">${esc(q.stem)}</div>
            <div class="options-list ${isJudge ? 'judge-grid' : ''}" id="mtWeakObjOpts">
              ${q.options.map((opt, i) => {
                const l = LETTERS[i];
                let cls = 'option-btn' + (isMulti ? ' multi-opt' : '');
                if (rt.weakObjAnswered) {
                  if (ansSet.has(l)) cls += ' correct';
                  else if (userSet.has(l)) cls += ' wrong';
                } else if (isMulti && rt.weakObjDraft.has(l)) cls += ' selected';
                return `<button class="${cls}" data-wl="${l}" ${rt.weakObjAnswered ? 'disabled' : ''}>
                  <span class="option-key">${isJudge ? (l === 'A' ? '✓' : '✕') : l}</span><span>${esc(opt)}</span>
                </button>`;
              }).join('')}
            </div>
            ${isMulti && !rt.weakObjAnswered ? `<div class="multi-submit-bar"><button class="btn btn-primary" id="mtWeakObjSubmit" ${rt.weakObjDraft.size === 0 ? 'disabled' : ''}>确认提交</button></div>` : ''}
            ${rt.weakObjAnswered ? `
              <div class="explanation-box ${rt.weakObjAnswered.ok ? '' : 'is-wrong'}">
                <div class="exp-head"><span>${rt.weakObjAnswered.ok ? '✅ 回炉通关！已自动移出薄弱池' : `❌ 仍未答对 · 正确答案：${isJudge ? (q.answer === 'A' ? '正确' : '错误') : q.answer}`}</span></div>
                ${q.quickTip ? `<div class="exp-body" style="margin-top:6px;"><strong>⚡ 秒杀/排雷思路：</strong>${esc(q.quickTip)}</div>` : ''}
                ${q.sourceNote ? `<div class="mt-caveat" style="margin-top:8px;"><strong>📝 原卷排印备注：</strong>${esc(q.sourceNote)}</div>` : ''}
              </div>
              ${matchedRules.map((r) => `<div class="mt-rule-box"><div class="mt-rule-title">🎯 ${esc(r.title)}</div><div class="mt-rule-formula">${esc(r.rule)}</div>${r.caveat ? `<div class="mt-caveat"><strong>⚠ 边界提醒：</strong>${esc(r.caveat)}</div>` : ''}</div>`).join('')}
            ` : ''}
            <div class="q-footer">
              <button class="btn btn-outline" id="mtWeakPrev" ${rt.weakIdx === 0 ? 'disabled' : ''}>上一项</button>
              <button class="btn btn-primary" id="mtWeakNext">${rt.weakIdx >= rt.weakQueue.length - 1 ? '完成本轮' : '下一项 →'}</button>
            </div>
          </article>
        `;
      } else if (entry.kind === 'cue-rule' || entry.kind === 'cue-pair') {
        const isPair = entry.kind === 'cue-pair';
        const promptText = entry.item.prompt;
        const expectedSet = new Set(isPair ? [entry.item.answer] : (entry.item.correctAnswer || []));
        const isMulti = !isPair && (entry.item.mode === 'multi' || entry.item.mode === 'extendedMulti');
        const isJudge = !isPair && entry.item.mode === 'judge';
        const pickedSet = new Set(rt.weakCueAnswered ? rt.weakCueAnswered.picked : []);

        bodyHtml = `
          <article class="question-card anim-slide">
            <div class="q-meta">
              <div class="q-badges">
                <span class="badge badge-danger">定位词回炉 · ${esc(entry.reason)}</span>
                <span class="badge badge-tag">${esc(isPair ? entry.item.source : entry.item.id)}</span>
              </div>
              <div style="display:flex;gap:8px;align-items:center;">
                <span class="muted">${rt.weakIdx + 1} / ${rt.weakQueue.length}</span>
                <button class="btn btn-ghost btn-xs" id="mtWeakExit">返回清单</button>
              </div>
            </div>
            <div class="q-stem">${esc(promptText)}</div>
            <div class="options-list ${isJudge ? 'judge-grid' : ''}" id="mtWeakCueOpts">
              ${rt.weakCueOptions.map((txt, i) => {
                let cls = 'option-btn' + (isMulti ? ' multi-opt' : '');
                if (rt.weakCueAnswered) {
                  if (expectedSet.has(txt)) cls += ' correct';
                  else if (pickedSet.has(txt)) cls += ' wrong';
                } else if (isMulti && rt.weakCueDraft.has(txt)) cls += ' selected';
                return `<button class="${cls}" data-wcidx="${i}" ${rt.weakCueAnswered ? 'disabled' : ''}>
                  <span class="option-key">${isJudge ? (txt === '正确' ? '✓' : '✕') : LETTERS[i]}</span><span>${esc(txt)}</span>
                </button>`;
              }).join('')}
            </div>
            ${isMulti && !rt.weakCueAnswered ? `<div class="multi-submit-bar"><button class="btn btn-primary" id="mtWeakCueSubmit" ${rt.weakCueDraft.size === 0 ? 'disabled' : ''}>确认提交</button></div>` : ''}
            ${rt.weakCueAnswered ? `
              <div class="explanation-box ${rt.weakCueAnswered.ok ? '' : 'is-wrong'}">
                <div class="exp-head"><span>${rt.weakCueAnswered.ok ? '✅ 回炉秒杀通过！已移出薄弱池' : '❌ 仍需巩固'}</span></div>
                <div class="exp-body">${esc(isPair ? (entry.item.tip || `正确答案：${entry.item.answer}`) : `${entry.item.rule}${entry.item.caveat ? ' · ' + entry.item.caveat : ''}`)}</div>
              </div>
            ` : ''}
            <div class="q-footer">
              <button class="btn btn-outline" id="mtWeakPrev" ${rt.weakIdx === 0 ? 'disabled' : ''}>上一项</button>
              <button class="btn btn-primary" id="mtWeakNext">${rt.weakIdx >= rt.weakQueue.length - 1 ? '完成本轮' : '下一项 →'}</button>
            </div>
          </article>
        `;
      } else {
        // Subjective item in weak drill -> jump directly to Subjective Tab on that question OR inline assemble!
        const q = entry.item;
        const g = q.guide || {};
        const res = rt.subjAssembleResult;
        bodyHtml = `
          <article class="question-card anim-slide">
            <div class="q-meta">
              <div class="q-badges">
                <span class="badge badge-danger">主观回炉 · ${esc(entry.reason)}</span>
                <span class="badge badge-a1">${esc(q.index)} · ${q.score}分</span>
                <span class="badge badge-tag">${esc(q.topic)}</span>
              </div>
              <div style="display:flex;gap:8px;align-items:center;">
                <span class="muted">${rt.weakIdx + 1} / ${rt.weakQueue.length}</span>
                <button class="btn btn-ghost btn-xs" id="mtWeakExit">返回清单</button>
              </div>
            </div>
            <div class="q-stem">${esc(q.stem)}</div>
            <div class="muted">选词拼装达 ≥85% 自动晋升「已拿捏」并移出回炉（共 ${(g.scorePoints || []).length} 个真踩分点）：</div>
            <div class="mt-chip-pool" id="mtWeakSubjPool">
              ${rt.subjPool.map((chip, idx) => {
                const selPos = rt.subjSel.indexOf(idx);
                let cls = 'mt-chip';
                let badge = '';
                if (res) {
                  if (chip.isTrue && selPos >= 0) { cls += ' hit'; badge = '<span>✓</span>'; }
                  else if (!chip.isTrue && selPos >= 0) { cls += ' wrong-pick'; badge = '<span>✕</span>'; }
                  else if (chip.isTrue && selPos < 0) { cls += ' missed'; badge = '<span>漏选</span>'; }
                  else cls += ' faded';
                } else if (selPos >= 0) {
                  cls += ' selected';
                  badge = `<span class="mt-chip-num">${selPos + 1}</span>`;
                }
                return `<button class="${cls}" data-wcchip="${idx}" ${res ? 'disabled' : ''}>${badge}<span>${esc(chip.text)}</span></button>`;
              }).join('')}
            </div>
            ${!res
              ? `<div class="multi-submit-bar"><button class="btn btn-primary" id="mtWeakSubjSubmit" ${rt.subjSel.length === 0 ? 'disabled' : ''}>确认拼装 (${rt.subjSel.length})</button></div>`
              : `<div class="mt-score-card lv-${res.status}">
                   <div class="mt-score-head">
                     <div class="mt-score-big">得分率：${res.rate}% ${res.status === 'mastered' ? '· 已拿捏并移出回炉！' : '· 仍需巩固'}</div>
                     ${levelBadgeHtml({ status: res.status, lastRate: res.rate })}
                   </div>
                   ${g.mnemonic ? `<div class="mt-mnemonic"><span>💡 口诀：</span>${esc(g.mnemonic)}</div>` : ''}
                 </div>`}
            <div class="q-footer">
              <button class="btn btn-outline" id="mtWeakPrev" ${rt.weakIdx === 0 ? 'disabled' : ''}>上一项</button>
              <button class="btn btn-primary" id="mtWeakNext">${rt.weakIdx >= rt.weakQueue.length - 1 ? '完成本轮' : '下一项 →'}</button>
            </div>
          </article>
        `;
      }
    } else if (!list.length) {
      bodyHtml = `
        <div class="empty-state">
          <h3 style="margin-top:0;">🎉 薄弱回炉已清空！</h3>
          <p class="muted">客观错题、靠猜题、定位词错配和主观薄弱项都会自动汇集于此。</p>
          <div style="display:flex;gap:8px;justify-content:center;flex-wrap:wrap;margin-top:12px;">
            <button class="btn btn-primary" id="mtWeakGoObj">去刷客观蒙题</button>
            <button class="btn btn-outline" id="mtWeakGoCue">去玩定位词秒杀</button>
            <button class="btn btn-outline" id="mtWeakGoSubj">去练主观踩分</button>
          </div>
        </div>`;
    } else {
      bodyHtml = `
        <div style="margin-bottom:12px;display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px;">
          <span class="muted">共 <strong>${list.length}</strong> 项待回炉 · 答对/达 ≥85% 自动移出</span>
          <button class="btn btn-primary" id="mtWeakStartAll">🚀 一键混合开练（${list.length} 项）</button>
        </div>
        <div class="mt-weak-list">
          ${list.map((entry, idx) => {
            const label = entry.kind === 'obj' ? `客观 · ${entry.item.sourceLabel}` : entry.kind === 'subj' ? `主观 · ${entry.item.index}` : `定位词 · ${entry.item.source || entry.item.id}`;
            const stem = entry.kind === 'obj' || entry.kind === 'subj' ? entry.item.stem : entry.item.prompt;
            return `
              <div class="mt-weak-item">
                <div class="mt-weak-main">
                  <div class="q-badges">
                    <span class="badge badge-danger">${esc(entry.reason)}</span>
                    <span class="badge badge-tag">${esc(label)}</span>
                  </div>
                  <div class="mt-weak-stem">${esc(stem)}</div>
                </div>
                <button class="btn btn-outline btn-sm" data-weak-play="${idx}">立即回炉 →</button>
              </div>`;
          }).join('')}
        </div>
      `;
    }

    return {
      html: `
        <div class="mt-toolbar">
          <div class="mt-pills-row" id="mtWeakFilterRow">
            <button class="mt-pill ${wf === 'ALL' ? 'active' : ''}" data-wf="ALL">全部回炉 (${wb.total})</button>
            <button class="mt-pill ${wf === 'OBJ' ? 'active' : ''}" data-wf="OBJ">客观错题&靠猜 (${wb.obj.length})</button>
            <button class="mt-pill ${wf === 'CUE' ? 'active' : ''}" data-wf="CUE">定位词错配 (${wb.cue.length})</button>
            <button class="mt-pill ${wf === 'SUBJ' ? 'active' : ''}" data-wf="SUBJ">主观未拿捏 (${wb.subj.length})</button>
          </div>
        </div>
        ${bodyHtml}
      `,
      bind: () => {
        document.querySelectorAll('#mtWeakFilterRow [data-wf]').forEach((b) => {
          b.addEventListener('click', () => {
            store.prefs.weakFilter = b.dataset.wf;
            rt.weakActive = false;
            saveStore();
            renderCurrent();
          });
        });

        document.getElementById('mtWeakGoObj')?.addEventListener('click', () => switchTab('obj'));
        document.getElementById('mtWeakGoCue')?.addEventListener('click', () => switchTab('cue'));
        document.getElementById('mtWeakGoSubj')?.addEventListener('click', () => switchTab('subj'));
        document.getElementById('mtWeakStartAll')?.addEventListener('click', () => startWeakDrill(0));
        document.querySelectorAll('[data-weak-play]').forEach((b) => {
          b.addEventListener('click', () => startWeakDrill(Number(b.dataset.weakPlay)));
        });
        document.getElementById('mtWeakExit')?.addEventListener('click', () => {
          rt.weakActive = false;
          renderCurrent();
        });

        if (rt.weakActive && rt.weakQueue[rt.weakIdx]) {
          const entry = rt.weakQueue[rt.weakIdx];
          if (entry.kind === 'obj') {
            const q = entry.item;
            const resolveWeakObj = (choice) => {
              const norm = normAns(choice);
              const ok = isObjCorrect(q, norm);
              rt.weakObjAnswered = { choice: norm, ok };
              store.objRecords[q.id] = {
                ...(store.objRecords[q.id] || {}),
                choice: norm,
                correct: ok,
                uncertain: false,
                attempts: ((store.objRecords[q.id] || {}).attempts || 0) + 1,
                ts: Date.now(),
              };
              saveStore();
              if (rt.callbacks.onUpdateSidebar) rt.callbacks.onUpdateSidebar();
              renderCurrent();
            };
            document.querySelectorAll('#mtWeakObjOpts [data-wl]').forEach((b) => {
              b.addEventListener('click', () => {
                if (rt.weakObjAnswered) return;
                const l = b.dataset.wl;
                if (q.type === 'MULTI') {
                  if (rt.weakObjDraft.has(l)) rt.weakObjDraft.delete(l);
                  else rt.weakObjDraft.add(l);
                  renderCurrent();
                } else {
                  resolveWeakObj(l);
                }
              });
            });
            document.getElementById('mtWeakObjSubmit')?.addEventListener('click', () => {
              if (rt.weakObjDraft.size) resolveWeakObj([...rt.weakObjDraft].sort().join(''));
            });
          } else if (entry.kind === 'cue-rule' || entry.kind === 'cue-pair') {
            const isPair = entry.kind === 'cue-pair';
            const isMulti = !isPair && (entry.item.mode === 'multi' || entry.item.mode === 'extendedMulti');
            const expectedSet = new Set(isPair ? [entry.item.answer] : (entry.item.correctAnswer || []));
            const resolveWeakCue = (pickedArr) => {
              const pSet = new Set(pickedArr);
              const ok = expectedSet.size === pSet.size && [...expectedSet].every((x) => pSet.has(x));
              rt.weakCueAnswered = { picked: pickedArr, ok };
              if (ok) {
                if (isPair) delete store.cueStats.weakPairs[entry.id];
                else delete store.cueStats.weakRules[entry.id];
                saveStore();
                if (rt.callbacks.onUpdateSidebar) rt.callbacks.onUpdateSidebar();
              }
              renderCurrent();
            };
            document.querySelectorAll('#mtWeakCueOpts [data-wcidx]').forEach((b) => {
              b.addEventListener('click', () => {
                if (rt.weakCueAnswered) return;
                const txt = rt.weakCueOptions[Number(b.dataset.wcidx)];
                if (isMulti) {
                  if (rt.weakCueDraft.has(txt)) rt.weakCueDraft.delete(txt);
                  else rt.weakCueDraft.add(txt);
                  renderCurrent();
                } else {
                  resolveWeakCue([txt]);
                }
              });
            });
            document.getElementById('mtWeakCueSubmit')?.addEventListener('click', () => {
              if (rt.weakCueDraft.size) resolveWeakCue([...rt.weakCueDraft]);
            });
          } else if (entry.kind === 'subj') {
            document.querySelectorAll('#mtWeakSubjPool [data-wcchip]').forEach((b) => {
              b.addEventListener('click', () => {
                if (rt.subjAssembleResult) return;
                const idx = Number(b.dataset.wcchip);
                const pos = rt.subjSel.indexOf(idx);
                if (pos >= 0) rt.subjSel.splice(pos, 1);
                else rt.subjSel.push(idx);
                renderCurrent();
              });
            });
            document.getElementById('mtWeakSubjSubmit')?.addEventListener('click', () => submitSubjAssemble(entry.item));
          }

          document.getElementById('mtWeakPrev')?.addEventListener('click', () => {
            if (rt.weakIdx > 0) { rt.weakIdx--; prepareWeakCurrent(); renderCurrent(); }
          });
          document.getElementById('mtWeakNext')?.addEventListener('click', () => {
            if (rt.weakIdx < rt.weakQueue.length - 1) {
              rt.weakIdx++;
              prepareWeakCurrent();
              renderCurrent();
            } else {
              rt.weakActive = false;
              renderCurrent();
              toast('本轮回炉结束！');
            }
          });
        }
      },
    };
  }

  // ===================== TOUCH SWIPE HELPER =====================

  function bindSwipe(el, onLeft, onRight) {
    if (!el) return;
    let sx = 0, sy = 0;
    el.addEventListener('touchstart', (e) => {
      sx = e.changedTouches[0].clientX;
      sy = e.changedTouches[0].clientY;
    }, { passive: true });
    el.addEventListener('touchend', (e) => {
      const dx = e.changedTouches[0].clientX - sx;
      const dy = e.changedTouches[0].clientY - sy;
      if (Math.abs(dx) > 55 && Math.abs(dx) > Math.abs(dy) * 1.4) {
        if (dx < 0 && onLeft) onLeft();
        else if (dx > 0 && onRight) onRight();
      }
    }, { passive: true });
  }

  // ===================== MAIN RENDER SHELL =====================

  function switchTab(tab) {
    clearTimers();
    if (store.prefs.tab !== tab) resetSubjTransient();
    store.prefs.tab = tab;
    if (tab !== 'weak') rt.weakActive = false;
    saveStore();
    renderCurrent();
  }

  function renderTemplatesModal() {
    const d = getData();
    if (!rt.tplModalOpen || !d) return '';
    return `
      <div class="modal" id="mtTplModal" role="dialog" aria-modal="true">
        <div class="modal-backdrop" data-close-tpl="1"></div>
        <div class="modal-card modal-wide">
          <div class="modal-header">
            <h3>📋 考场主观题 4 套保底万能骨架</h3>
            <button class="icon-btn" data-close-tpl="1" aria-label="关闭">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><path d="M18 6 6 18M6 6l12 12"/></svg>
            </button>
          </div>
          <div class="modal-body">
            <p class="muted" style="margin-top:0;">列举题直接写全，材料题逐点举证；第3、4、11、12组第二问按9条展开。</p>
            ${(d.generalTemplates || []).map((t, i) => `
              <div class="mt-tpl-card">
                <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;margin-bottom:4px;">
                  <h4 style="margin:0;">${i + 1}. ${esc(t.title)} <span class="badge badge-tag" style="margin-left:4px;">适用 ${esc((t.examples || []).join(' / '))}</span></h4>
                  <button class="btn btn-outline btn-xs" data-copy-tpl="${i}">复制</button>
                </div>
                <p>${esc(t.template)}</p>
              </div>
            `).join('')}
          </div>
        </div>
      </div>
    `;
  }

  function renderCurrent() {
    const d = getData();
    const el = rt.mainEl;
    if (!el) return;
    if (!d) {
      el.innerHTML = `<div class="empty-state"><h3>蒙题训练数据包未加载</h3><p class="muted">请确认 xi-mengti-data.js 已正常加载。</p></div>`;
      return;
    }

    const wb = getWeakBuckets();
    const tab = store.prefs.tab || 'obj';
    let tabContent;
    if (tab === 'cue') tabContent = renderCueTab();
    else if (tab === 'subj') tabContent = renderSubjTab();
    else if (tab === 'weak') tabContent = renderWeakTab();
    else tabContent = renderObjTab();

    el.innerHTML = `
      <div class="mt-wrap mt-has-mobile-bar">
        <div class="mt-header">
          <div class="mt-header-left">
            <h1>⚡ 习思想 · 蒙题训练营</h1>
            <p>期末全量 682 客观 + 55 规律/10 配对 + 28 主观踩分实练（独立记录于本机）</p>
          </div>
          <div class="mt-header-actions">
            <button class="btn btn-outline btn-sm" id="mtBackDash">← 习思想总览</button>
            <button class="btn btn-ghost btn-xs text-danger" id="mtResetBtn" title="仅清空蒙题训练营进度，不影响原六科记录">重置训练进度</button>
          </div>
        </div>

        <nav class="mt-tabs" id="mtMainTabs" role="tablist">
          <button class="mt-tab-btn ${tab === 'obj' ? 'active' : ''}" data-tab="obj">🎯 客观蒙题 <span class="nav-badge">${d.meta.objectiveTotal}</span></button>
          <button class="mt-tab-btn ${tab === 'cue' ? 'active' : ''}" data-tab="cue">⚡ 定位词秒杀 <span class="nav-badge">${d.meta.rulesTotal}</span></button>
          <button class="mt-tab-btn ${tab === 'subj' ? 'active' : ''}" data-tab="subj">🧩 主观踩分练 <span class="nav-badge">${d.meta.subjectiveTotal}</span></button>
          <button class="mt-tab-btn ${tab === 'weak' ? 'active' : ''}" data-tab="weak">🔁 薄弱回炉 <span class="nav-badge ${wb.total > 0 ? 'badge-danger' : ''}">${wb.total}</span></button>
        </nav>

        ${tabContent.html}
      </div>
      ${renderTemplatesModal()}
    `;

    document.querySelectorAll('#mtMainTabs [data-tab]').forEach((b) => {
      b.addEventListener('click', () => switchTab(b.dataset.tab));
    });

    document.getElementById('mtBackDash')?.addEventListener('click', () => {
      clearTimers();
      if (rt.callbacks.onBackDashboard) rt.callbacks.onBackDashboard();
    });

    document.getElementById('mtResetBtn')?.addEventListener('click', () => {
      if (!confirm('确定清空「习思想 · 蒙题训练营」的全部做题、连击、主观熟练度与薄弱回炉记录吗？（不会影响原六科刷题记录）')) return;
      resetObjTimerState();
      resetBlitzTimerState();
      const prevTab = store.prefs.tab;
      store = defaultStore();
      store.prefs.tab = prevTab;
      resetSubjTransient();
      rt.weakActive = false;
      rt.objIdx = 0;
      rt.subjIdx = 0;
      saveStore();
      if (rt.callbacks.onUpdateSidebar) rt.callbacks.onUpdateSidebar();
      renderCurrent();
      toast('已重置蒙题训练营进度');
    });

    // Template modal bindings
    document.querySelectorAll('[data-close-tpl]').forEach((b) => {
      b.addEventListener('click', () => { rt.tplModalOpen = false; renderCurrent(); });
    });
    document.querySelectorAll('[data-copy-tpl]').forEach((b) => {
      b.addEventListener('click', async () => {
        const t = (d.generalTemplates || [])[Number(b.dataset.copyTpl)];
        if (!t) return;
        try { await navigator.clipboard.writeText(t.template); toast(`已复制「${t.title}」骨架`); }
        catch { toast('复制失败，请手动复制'); }
      });
    });

    tabContent.bind();
  }

  // ===================== KEYBOARD HANDLER =====================

  function handleKeydown(e) {
    if (e.isComposing || e.keyCode === 229) return;
    if (e.key === 'Escape' && rt.tplModalOpen) {
      rt.tplModalOpen = false;
      renderCurrent();
      return;
    }
    if (e.target && (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA')) return;
    if (rt.tplModalOpen) return;

    const tab = store.prefs.tab;
    const k = e.key.toUpperCase();

    if (tab === 'obj') {
      const list = getObjList();
      const q = list[rt.objIdx];
      if (!q) return;
      const answered = !!store.objRecords[q.id];
      if (!answered) {
        let letter = null;
        if (LETTERS.includes(k) && LETTERS.indexOf(k) < q.options.length) letter = k;
        else if (['1', '2', '3', '4', '5'].includes(e.key) && Number(e.key) <= q.options.length) letter = LETTERS[Number(e.key) - 1];
        if (letter) {
          if (q.type === 'MULTI') {
            if (rt.objMultiDraft.has(letter)) rt.objMultiDraft.delete(letter);
            else rt.objMultiDraft.add(letter);
            renderCurrent();
          } else {
            commitObjAnswer(q, letter);
          }
          return;
        }
        if (k === 'H') { rt.objHintLevel = Math.min(2, rt.objHintLevel + 1); renderCurrent(); return; }
        if (e.key === 'Enter' && q.type === 'MULTI' && rt.objMultiDraft.size) {
          commitObjAnswer(q, [...rt.objMultiDraft].sort().join(''));
          return;
        }
      } else {
        if (k === 'G') {
          const r = store.objRecords[q.id];
          r.uncertain = !r.uncertain;
          r.ts = Date.now();
          saveStore();
          if (rt.callbacks.onUpdateSidebar) rt.callbacks.onUpdateSidebar();
          renderCurrent();
          return;
        }
        if (e.key === 'Enter') { gotoObjIdx(rt.objIdx + 1); return; }
      }
      if (e.key === 'ArrowRight') gotoObjIdx(rt.objIdx + 1);
      else if (e.key === 'ArrowLeft') gotoObjIdx(rt.objIdx - 1);
    } else if (tab === 'cue' && store.prefs.cueMode === 'blitz') {
      const r = rt.blitzList[rt.blitzIdx];
      if (!r) return;
      const isMulti = r.mode === 'multi' || r.mode === 'extendedMulti';
      if (!rt.blitzAnswered) {
        if (['1', '2', '3', '4'].includes(e.key) && Number(e.key) <= rt.blitzOptions.length) {
          const txt = rt.blitzOptions[Number(e.key) - 1];
          if (isMulti) {
            if (rt.blitzMultiDraft.has(txt)) rt.blitzMultiDraft.delete(txt);
            else rt.blitzMultiDraft.add(txt);
            renderCurrent();
          } else {
            submitBlitz([txt]);
          }
        } else if (e.key === 'Enter' && isMulti && rt.blitzMultiDraft.size) {
          submitBlitz([...rt.blitzMultiDraft]);
        }
      } else if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        if (rt.blitzIdx < rt.blitzList.length - 1) { rt.blitzIdx++; prepareBlitzItem(); renderCurrent(); }
        else { buildBlitzQueue(); renderCurrent(); }
      }
    } else if (tab === 'subj') {
      const { list, q, pinnedOut } = resolveSubjCurrent();
      if (!q) return;
      const hasAssembleRes = rt.subjAssembleQid === q.id && !!rt.subjAssembleResult;
      const stepNext = () => {
        if (pinnedOut) {
          if (!list.length) { resetSubjTransient(); renderCurrent(); return; }
          gotoSubjIdx(Math.min(rt.subjIdx, list.length - 1));
        } else {
          gotoSubjIdx(rt.subjIdx + 1);
        }
      };
      const stepPrev = () => {
        if (pinnedOut) gotoSubjIdx(Math.max(0, Math.min(rt.subjIdx - 1, list.length - 1)));
        else gotoSubjIdx(rt.subjIdx - 1);
      };
      if (store.prefs.subjMode === 'assemble') {
        if (!hasAssembleRes && ['1', '2', '3', '4', '5', '6', '7', '8', '9'].includes(e.key)) {
          const idx = Number(e.key) - 1;
          if (idx < rt.subjPool.length) {
            const pos = rt.subjSel.indexOf(idx);
            if (pos >= 0) rt.subjSel.splice(pos, 1);
            else rt.subjSel.push(idx);
            renderCurrent();
            return;
          }
        }
        if (e.key === 'Enter') {
          if (!hasAssembleRes && rt.subjSel.length) submitSubjAssemble(q);
          else if (hasAssembleRes) stepNext();
          return;
        }
      }
      if (e.key === 'ArrowRight') stepNext();
      else if (e.key === 'ArrowLeft') stepPrev();
    }
  }

  // Sync timers cleanly against wall-clock when tab returns from background
  if (typeof document !== 'undefined' && document.addEventListener) {
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState !== 'visible') return;
      if (rt.objTimerQid && rt.objTimerSec > 0 && rt.objDeadlineAt > 0) {
        const wallLeft = Math.max(0, +((rt.objDeadlineAt - Date.now()) / 1000).toFixed(2));
        rt.objTimeLeft = Math.max(0, Math.min(rt.objTimeLeft, wallLeft));
        renderObjTimerDom(rt.objTimerSec);
      }
      if (rt.blitzTimerRuleId && rt.blitzTimerSec > 0 && rt.blitzDeadlineAt > 0) {
        const wallLeft = Math.max(0, +((rt.blitzDeadlineAt - Date.now()) / 1000).toFixed(2));
        rt.blitzTimeLeft = Math.max(0, Math.min(rt.blitzTimeLeft, wallLeft));
        renderBlitzTimerDom(rt.blitzTimerSec);
      }
    });
  }

  // Public API
  window.XiMengti = {
    isAvailable: () => !!getData(),
    getWeakTotal: () => getWeakBuckets().total,
    renderDashboardSection,
    bindDashboardSection,
    openTab(tab) {
      if (tab && ['obj', 'cue', 'subj', 'weak'].includes(tab)) {
        store.prefs.tab = tab;
        if (tab !== 'weak') rt.weakActive = false;
        saveStore();
      }
    },
    render(mainEl, callbacks) {
      rt.mainEl = mainEl;
      rt.callbacks = callbacks || {};
      renderCurrent();
    },
    handleKeydown,
    cleanup: clearTimers,
    // Expose pure helpers for automated QA testing
    _test: { evaluateDictation, getLevelFromRate, getWeakBuckets, highlightAnchorFirst, isObjCorrect },
  };
})();
