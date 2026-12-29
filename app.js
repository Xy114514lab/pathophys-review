(() => {
  'use strict';

  const STORAGE_KEY = 'pathophys_review_v1';
  const IDB_NAME = 'med_review_store';
  const IDB_STORE = 'kv';
  const OPFS_FILE = 'med_review_memory.json';
  const TAILNET_SYNC_URL = 'https://xsz-20240115rhe.tail7f286f.ts.net:8790';
  const CLIENT_ID = 'c_' + Math.random().toString(36).slice(2, 10);
  const LETTERS = ['A', 'B', 'C', 'D', 'E'];

  // Request persistent storage so mobile Safari/Chrome won't evict local data
  try { navigator.storage && navigator.storage.persist && navigator.storage.persist().catch(() => {}); } catch {}

  let linkedFileHandle = null;

  async function opfsWrite(jsonStr) {
    try {
      if (!navigator.storage || !navigator.storage.getDirectory) return;
      const root = await navigator.storage.getDirectory();
      const fh = await root.getFileHandle(OPFS_FILE, { create: true });
      const w = await fh.createWritable();
      await w.write(jsonStr);
      await w.close();
    } catch {}
  }

  async function opfsRead() {
    try {
      if (!navigator.storage || !navigator.storage.getDirectory) return null;
      const root = await navigator.storage.getDirectory();
      const fh = await root.getFileHandle(OPFS_FILE);
      const file = await fh.getFile();
      const txt = await file.text();
      return txt ? JSON.parse(txt) : null;
    } catch { return null; }
  }

  async function writeLinkedFile(jsonStr) {
    if (!linkedFileHandle) return;
    try {
      const w = await linkedFileHandle.createWritable();
      await w.write(jsonStr);
      await w.close();
    } catch {}
  }

  function idbOpen() {
    return new Promise((resolve, reject) => {
      if (!window.indexedDB) return reject();
      const req = indexedDB.open(IDB_NAME, 1);
      req.onupgradeneeded = () => {
        if (!req.result.objectStoreNames.contains(IDB_STORE)) req.result.createObjectStore(IDB_STORE);
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
  }

  function idbSet(key, val) {
    idbOpen().then((db) => {
      const tx = db.transaction(IDB_STORE, 'readwrite');
      tx.objectStore(IDB_STORE).put(val, key);
    }).catch(() => {});
  }

  function idbGet(key) {
    return idbOpen().then((db) => new Promise((resolve) => {
      const tx = db.transaction(IDB_STORE, 'readonly');
      const req = tx.objectStore(IDB_STORE).get(key);
      req.onsuccess = () => resolve(req.result || null);
      req.onerror = () => resolve(null);
    })).catch(() => null);
  }

  function writeWindowName(jsonStr) {
    try { window.name = 'MED_STATE:' + jsonStr; } catch {}
  }

  function readWindowName() {
    try {
      if (typeof window.name === 'string' && window.name.startsWith('MED_STATE:')) {
        return JSON.parse(window.name.slice(10));
      }
    } catch {}
    return null;
  }

  const RAW = window.PATHOPHYS_DATA;
  if (!Array.isArray(RAW?.subjects) || !RAW.subjects.length) throw new Error('Missing question bank');
  const SUBJECTS = Array.isArray(RAW.subjects) && RAW.subjects.length ? RAW.subjects : [];

  const SUBJECT_MAP = {};
  SUBJECTS.forEach((subj) => {
    subj._allQuestions = [];
    subj._chapterMap = {};
    (subj.chapters || []).forEach((ch) => {
      subj._chapterMap[ch.id] = ch;
      (ch.questions || []).forEach((q) => {
        q._subjectId = subj.id;
        q._chapterId = ch.id;
        q._chapterNum = ch.num;
        q._chapterTitle = ch.title;
        subj._allQuestions.push(q);
      });
    });
    SUBJECT_MAP[subj.id] = subj;
  });
  const xiQuestionsById = new Map((SUBJECT_MAP.xi?._allQuestions || []).map((q) => [q.id, q]));
  const sprint = SUBJECT_MAP.pharma && window.createPharmaSprint?.(SUBJECT_MAP.pharma, esc);

  function normalizeProgress(p) {
    const defSubj = (SUBJECTS[0] && SUBJECTS[0].id) || 'pathophys';
    return {
      answers: (p && p.answers) || {},
      starred: (p && p.starred) || {},
      theme: (p && p.theme) || 'light',
      lastSubject: (p && p.lastSubject && SUBJECT_MAP[p.lastSubject]) ? p.lastSubject : defSubj,
      lastChapterBySubj: (p && p.lastChapterBySubj) || (p && p.lastChapter ? { pathophys: p.lastChapter } : {}),
      xiQuestionByChapter: (p && p.xiQuestionByChapter) || {},
      xiDraftByQuestion: (p && p.xiDraftByQuestion) || {},
      xiReviewByChapter: (p && p.xiReviewByChapter) || {},
      studyMode: (p && p.studyMode) || 'quiz',
      autoNext: p && typeof p.autoNext === 'boolean' ? p.autoNext : true,
    };
  }

  function loadProgress() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) return normalizeProgress(JSON.parse(raw));
    } catch {}
    const wn = readWindowName();
    if (wn) return normalizeProgress(wn);
    return normalizeProgress(null);
  }

  let progress = loadProgress();
  if (!SUBJECT_MAP[progress.lastSubject] && SUBJECTS[0]) progress.lastSubject = SUBJECTS[0].id;

  function getSyncBase() {
    if (location.hostname === 'xsz-20240115rhe.tail7f286f.ts.net' || location.hostname === '100.65.250.27' || location.hostname === '127.0.0.1' || location.hostname === 'localhost') {
      return location.origin;
    }
    return TAILNET_SYNC_URL;
  }

  let syncOnline = false;
  let syncLastTime = 0;
  let sseSource = null;
  let pushTimer = null;
  let pollTimer = null;
  let lastRemoteVersion = 0;

  function setSyncIndicator(online) {
    syncOnline = online;
    const dot = document.getElementById('syncStatusDot');
    if (dot) {
      dot.classList.toggle('online', online);
      dot.classList.toggle('offline', !online);
    }
    const statusEl = document.getElementById('tailnetStatusText');
    if (statusEl) {
      statusEl.innerHTML = online
        ? `<span style="color:var(--success);font-weight:700;">● Tailnet 实时同步已连接</span>${syncLastTime ? ` · ${new Date(syncLastTime).toLocaleTimeString()}` : ''}`
        : `<span class="muted">○ 离线本地模式（已自动存本地，连回 Tailnet 自动同步）</span>`;
    }
  }

  function startFallbackPoll() {
    if (pollTimer) return;
    pollTimer = setInterval(async () => {
      if (document.visibilityState !== 'visible') return;
      try {
        const resp = await fetch(`${getSyncBase()}/api/health`, { mode: 'cors', cache: 'no-store' });
        if (!resp.ok) throw new Error('err');
        const h = await resp.json();
        syncLastTime = Date.now();
        setSyncIndicator(true);
        if (h.version && h.version > lastRemoteVersion) {
          const r2 = await fetch(`${getSyncBase()}/api/memory`, { mode: 'cors', cache: 'no-store' });
          if (r2.ok) {
            const m = await r2.json();
            lastRemoteVersion = Number(m.version || 0);
            mergeRemoteIntoLocal(m);
          }
        }
      } catch {
        setSyncIndicator(false);
      }
    }, 3000);
  }

  function stopFallbackPoll() {
    if (pollTimer) { clearInterval(pollTimer); pollTimer = null; }
  }

  function isStarredActive(val) {
    return typeof val === 'object' && val !== null ? !!val.v : !!val;
  }

  function mergeRemoteIntoLocal(remote) {
    if (!remote || typeof remote !== 'object') return false;
    let changed = false;
    const rAns = remote.answers || {};
    const rStar = remote.starred || {};

    Object.entries(rAns).forEach(([qid, rec]) => {
      if (!rec || typeof rec !== 'object') return;
      const rTs = Number(rec.ts || 0);
      const cur = progress.answers[qid];
      const curTs = cur ? Number(cur.ts || 0) : 0;
      if (!cur || rTs > curTs) {
        progress.answers[qid] = { choice: rec.choice || null, ts: rTs };
        clearXiQuestionActivity(qid);
        changed = true;
      }
    });

    Object.entries(rStar).forEach(([qid, val]) => {
      const rTs = typeof val === 'object' && val !== null ? Number(val.ts || 0) : Number(remote.updatedAt || 0);
      const rV = isStarredActive(val);
      const cur = progress.starred[qid];
      const curTs = typeof cur === 'object' && cur !== null ? Number(cur.ts || 0) : 0;
      const curV = isStarredActive(cur);
      if (cur === undefined || rTs > curTs || (rTs === curTs && rV !== curV)) {
        progress.starred[qid] = { v: rV, ts: rTs };
        changed = true;
      }
    });

    if (changed) {
      saveLocalOnly();
      if (state.view === 'wrong') {
        state.wrongSnapshot = getWrong(curSubj()).slice();
      }
      render(false);
    }
    return changed;
  }

  function saveLocalOnly() {
    const jsonStr = JSON.stringify(progress);
    try { localStorage.setItem(STORAGE_KEY, jsonStr); } catch {}
    writeWindowName(jsonStr);
    idbSet(STORAGE_KEY, progress);
    opfsWrite(jsonStr);
    writeLinkedFile(jsonStr);
  }

  async function pushToTailnet(immediate = false) {
    clearTimeout(pushTimer);
    const run = async () => {
      try {
        const resp = await fetch(`${getSyncBase()}/api/memory/merge`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'X-Client-Id': CLIENT_ID },
          body: JSON.stringify({
            clientId: CLIENT_ID,
            updatedAt: Date.now(),
            answers: progress.answers || {},
            starred: progress.starred || {},
          }),
        });
        if (!resp.ok) throw new Error('HTTP ' + resp.status);
        const data = await resp.json();
        lastRemoteVersion = Number(data.version || lastRemoteVersion);
        syncLastTime = Date.now();
        setSyncIndicator(true);
        mergeRemoteIntoLocal(data);
      } catch {
        setSyncIndicator(false);
      }
    };
    if (immediate) return run();
    pushTimer = setTimeout(run, 80);
  }

  function connectTailnetSSE() {
    if (sseSource) { try { sseSource.close(); } catch {} sseSource = null; }
    try {
      const es = new EventSource(`${getSyncBase()}/api/events`);
      sseSource = es;
      es.onopen = () => {
        stopFallbackPoll();
        syncLastTime = Date.now();
        setSyncIndicator(true);
        pushToTailnet(true);
      };
      es.onmessage = (ev) => {
        try {
          const msg = JSON.parse(ev.data);
          lastRemoteVersion = Number(msg.version || lastRemoteVersion);
          syncLastTime = Date.now();
          setSyncIndicator(true);
          if (msg.origin && msg.origin === CLIENT_ID) return;
          mergeRemoteIntoLocal(msg);
        } catch {}
      };
      es.onerror = () => {
        try { es.close(); } catch {}
        sseSource = null;
        startFallbackPoll();
        setTimeout(connectTailnetSSE, 15000);
      };
    } catch {
      startFallbackPoll();
    }
  }

  function saveProgress() {
    saveLocalOnly();
    pushToTailnet(false);
  }

  // Flush on background/pagehide for mobile reliability
  window.addEventListener('pagehide', () => saveLocalOnly());
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') saveLocalOnly();
    else if (document.visibilityState === 'visible') pushToTailnet(true);
  });
  window.addEventListener('online', () => { pushToTailnet(true); if (!sseSource) connectTailnetSSE(); });

  // Async hydrate from IndexedDB & OPFS local file if localStorage was empty/cleared
  Promise.all([idbGet(STORAGE_KEY), opfsRead()]).then(([idbSaved, opfsSaved]) => {
    const candidates = [idbSaved, opfsSaved].filter((x) => x && typeof x === 'object');
    candidates.forEach((saved) => mergeRemoteIntoLocal(saved));
    connectTailnetSSE();
    pushToTailnet(true);
  });

  const state = {
    subjectId: progress.lastSubject,
    view: 'dashboard', // dashboard | chapter | wrong | starred | a2only | sprint | multionly | judgeonly | exam
    chapterId: null,
    filterType: 'ALL',
    currentIdx: 0,
    showKeyPoints: true,
    xiTraining: false,
    xiTipsExpanded: false,
    multiDraft: new Set(),
    wrongSnapshot: [],
    wrongAttempts: {},
    exam: null,
  };

  function curSubj() {
    return SUBJECT_MAP[state.subjectId] || SUBJECTS[0];
  }

  const mainEl = document.getElementById('mainContent');
  const globalNavEl = document.getElementById('globalNav');
  const chapterNavEl = document.getElementById('chapterNav');
  const sidebarEl = document.getElementById('sidebar');
  const backdropEl = document.getElementById('sidebarBackdrop');
  const toastEl = document.getElementById('toast');
  const topbarMoreEl = document.getElementById('btnTopbarMore');
  const topbarToolsEl = document.getElementById('topbarTools');

  function setTopbarMore(open) {
    topbarMoreEl.setAttribute('aria-expanded', String(open));
  }

  let toastTimer = null;
  function showToast(msg) {
    toastEl.textContent = msg;
    toastEl.classList.remove('hidden');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => toastEl.classList.add('hidden'), 2200);
  }

  function applyTheme() {
    const isDark = progress.theme === 'dark';
    document.documentElement.setAttribute('data-theme', isDark ? 'dark' : 'light');
    document.documentElement.setAttribute('data-subject', state.subjectId);
    document.getElementById('icoSun')?.classList.toggle('hidden', !isDark);
    document.getElementById('icoMoon')?.classList.toggle('hidden', isDark);
  }

  function esc(str) {
    return String(str ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function normAns(a) {
    return String(a || '').toUpperCase().split('').filter((c) => LETTERS.includes(c)).sort().join('');
  }

  function isAnswerCorrect(q, choice) {
    return normAns(choice) === normAns(q.answer);
  }

  function getStats(questions) {
    let done = 0, correct = 0, wrong = 0;
    questions.forEach((q) => {
      const rec = progress.answers[q.id];
      if (rec && rec.choice) {
        done++;
        if (isAnswerCorrect(q, rec.choice)) correct++;
        else wrong++;
      }
    });
    return { total: questions.length, done, correct, wrong, acc: done ? Math.round((correct / done) * 100) : 0 };
  }

  const getWrong = (s = curSubj()) => s._allQuestions.filter((q) => progress.answers[q.id] && progress.answers[q.id].choice && !isAnswerCorrect(q, progress.answers[q.id].choice));
  const getStarred = (s = curSubj()) => s._allQuestions.filter((q) => isStarredActive(progress.starred[q.id]));
  const getByType = (t, s = curSubj()) => s._allQuestions.filter((q) => q.type === t);

  function getCurrentList() {
    const subj = curSubj();
    let list = [];
    if (state.view === 'chapter' && subj._chapterMap[state.chapterId]) list = subj._chapterMap[state.chapterId].questions || [];
    else if (state.view === 'wrong') list = state.wrongSnapshot;
    else if (state.view === 'starred') list = getStarred(subj);
    else if (state.view === 'a2only') list = getByType('A2', subj);
    else if (state.view === 'sprint') list = sprint.list;
    else if (state.view === 'multionly') list = getByType('MULTI', subj);
    else if (state.view === 'judgeonly') list = getByType('JUDGE', subj);

    if (state.view === 'chapter') {
      if (state.filterType === 'A1') list = list.filter((q) => q.type === 'A1' || q.type === 'SINGLE');
      else if (state.filterType === 'A2') list = list.filter((q) => q.type === 'A2');
      else if (state.filterType === 'UNDONE') list = list.filter((q) => !(progress.answers[q.id] && progress.answers[q.id].choice));
      else if (state.filterType === 'WRONG') list = list.filter((q) => progress.answers[q.id] && progress.answers[q.id].choice && !isAnswerCorrect(q, progress.answers[q.id].choice));
    }
    return list;
  }

  function closeMobileSidebar() {
    sidebarEl.classList.remove('open');
    backdropEl.classList.add('hidden');
  }

  function switchSubject(subjId) {
    if (!SUBJECT_MAP[subjId] || subjId === state.subjectId) return;
    setTopbarMore(false);
    clearTimeout(autoNextTimer);
    if (state.exam && state.exam.timerId) clearInterval(state.exam.timerId);
    if (window.XiMengti) window.XiMengti.cleanup();
    state.exam = null;
    state.subjectId = subjId;
    state.view = 'dashboard';
    state.chapterId = null;
    state.currentIdx = 0;
    state.multiDraft.clear();
    progress.lastSubject = subjId;
    saveProgress();
    applyTheme();
    if (subjId === 'xi') openXiTraining();
    else render(true);
    closeMobileSidebar();
    showToast(`已切换：${curSubj().name}`);
  }

  function renderSubjectSwitchers() {
    const subj = curSubj();
    document.getElementById('brandMark').textContent = subj.mark || '医';
    document.getElementById('brandTitle').textContent = subj.name;
    document.getElementById('chapterNavLabel').textContent = `${subj.chapters.length} 章目录`;
    document.getElementById('examModalTitle').textContent = `${subj.name} · 模拟抽考`;

    const html = SUBJECTS.map((s) => {
      const selected = s.id === state.subjectId;
      return `<button class="subj-pill ${selected ? 'active' : ''}" role="tab" aria-selected="${selected}" data-subj="${esc(s.id)}">${esc(s.shortName || s.name)}</button>`;
    }).join('');

    [document.getElementById('subjectSwitcher'), document.getElementById('mobileSubjectBar')].forEach((el) => {
      if (!el) return;
      el.innerHTML = html;
      el.querySelectorAll('.subj-pill').forEach((b) => b.addEventListener('click', () => switchSubject(b.dataset.subj)));
    });
  }

  function updateSidebar() {
    const subj = curSubj();
    renderSubjectSwitchers();

    const a2Cnt = getByType('A2', subj).length;
    const multiCnt = getByType('MULTI', subj).length;
    const judgeCnt = getByType('JUDGE', subj).length;

    const isXi = subj.id === 'xi';
    const hasFullBank = isXi && window.XiMengti?.isAvailable();
    const topMtBtn = document.getElementById('btnXiMengtiTop');
    topMtBtn.classList.toggle('hidden', !isXi);
    if (isXiTrainingView()) topMtBtn.setAttribute('aria-current', 'page');
    else topMtBtn.removeAttribute('aria-current');
    document.getElementById('btnXiFullBank').classList.toggle('hidden', !hasFullBank);

    const navItems = [
      { v: 'dashboard', label: '全书总览', dot: '', badge: subj._allQuestions.length, bcls: '' },
      { v: 'wrong', label: '错题本', dot: 'dot-danger', badge: getWrong(subj).length, bcls: 'badge-danger' },
      { v: 'starred', label: '收藏夹', dot: 'dot-warn', badge: getStarred(subj).length, bcls: 'badge-warn' },
    ];
    if (a2Cnt > 0) navItems.push({ v: 'a2only', label: 'A2 病例专项', dot: 'dot-info', badge: a2Cnt, bcls: '' });
    if (subj.id === 'pharma' && sprint) navItems.push({ v: 'sprint', label: 'GPT帮你赌题', dot: 'dot-warn', badge: sprint.list.length, bcls: 'badge-warn' });
    if (multiCnt > 0) navItems.push({ v: 'multionly', label: '多选题专项', dot: 'dot-warn', badge: multiCnt, bcls: '' });
    if (judgeCnt > 0) navItems.push({ v: 'judgeonly', label: '判断题速刷', dot: 'dot-info', badge: judgeCnt, bcls: '' });
    if (hasFullBank) navItems.push({ v: 'mengti', label: '全量题库', dot: '', badge: '', bcls: '' });

    globalNavEl.innerHTML = navItems
      .map(
        (it) => `
      <button class="nav-item ${state.view === it.v ? 'active' : ''}" data-view="${it.v}">
        <span class="nav-dot ${it.dot}"></span>
        <span class="nav-text">${it.label}</span>
        ${it.badge !== '' ? `<span class="nav-badge ${it.bcls}">${it.badge}</span>` : ''}
      </button>`
      )
      .join('');

    globalNavEl.querySelectorAll('.nav-item').forEach((btn) => {
      btn.addEventListener('click', () => {
        const v = btn.dataset.view;
        if (v === 'dashboard') openDashboard();
        else if (v === 'mengti') openXiMengti();
        else openCollection(v);
        closeMobileSidebar();
      });
    });

    chapterNavEl.innerHTML = subj.chapters
      .map((ch) => {
        const st = getStats(ch.questions);
        const active = state.view === 'chapter' && state.chapterId === ch.id ? 'active' : '';
        return `
          <button class="nav-item ${active}" data-ch="${esc(ch.id)}">
            <span class="nav-ch-num">${ch.num}</span>
            <span class="nav-text">${esc(ch.title)}</span>
            <span class="nav-badge">${st.done}/${st.total}</span>
          </button>`;
      })
      .join('');

    chapterNavEl.querySelectorAll('.nav-item').forEach((btn) => {
      btn.addEventListener('click', () => {
        if (isXi) openXiTraining(btn.dataset.ch);
        else openChapter(btn.dataset.ch);
        closeMobileSidebar();
      });
    });
  }

  function openChapter(chId, idx = 0, { xiTraining = false, persist = true } = {}) {
    clearTimeout(autoNextTimer);
    if (state.exam && state.exam.timerId) clearInterval(state.exam.timerId);
    if (window.XiMengti) window.XiMengti.cleanup();
    state.exam = null;
    state.view = 'chapter';
    state.xiTraining = xiTraining;
    state.xiTipsExpanded = false;
    state.chapterId = chId;
    state.filterType = 'ALL';
    state.currentIdx = idx;
    state.multiDraft.clear();
    if (xiTraining) restoreXiPosition(curSubj()._chapterMap[chId].questions[idx]);
    progress.lastChapterBySubj[state.subjectId] = chId;
    if (persist) saveProgress();
    render(true);
  }

  function isXiTrainingView() {
    return state.subjectId === 'xi' && state.view === 'chapter' && state.xiTraining;
  }

  function xiQuestionKey(q) {
    return q.id || q.stem;
  }

  function getXiReviewQueue(chId) {
    const queue = progress.xiReviewByChapter[chId];
    return Array.isArray(queue) ? queue : [];
  }

  function clearXiQuestionActivity(qid) {
    const q = xiQuestionsById.get(qid);
    if (!q) return;
    const key = xiQuestionKey(q);
    delete progress.xiDraftByQuestion[key];
    const queue = getXiReviewQueue(q._chapterId);
    if (queue.includes(key)) {
      const remaining = queue.filter((id) => id !== key);
      if (remaining.length) progress.xiReviewByChapter[q._chapterId] = remaining;
      else delete progress.xiReviewByChapter[q._chapterId];
    }
    if (isXiTrainingView() && getCurrentList()[state.currentIdx] === q) state.multiDraft.clear();
  }

  function clearXiChapterActivity(ch) {
    delete progress.xiQuestionByChapter[ch.id];
    delete progress.xiReviewByChapter[ch.id];
    ch.questions.forEach((q) => { delete progress.xiDraftByQuestion[xiQuestionKey(q)]; });
  }

  function restoreXiPosition(q) {
    if (!q) return;
    const key = xiQuestionKey(q);
    progress.xiQuestionByChapter[state.chapterId] = key;
    const choices = progress.xiDraftByQuestion[key]?.choices;
    state.multiDraft = new Set(Array.isArray(choices) ? choices : []);
  }

  function saveXiDraft(q, retry) {
    const key = xiQuestionKey(q);
    if (retry || state.multiDraft.size) {
      progress.xiDraftByQuestion[key] = { choices: [...state.multiDraft], retry };
    } else {
      delete progress.xiDraftByQuestion[key];
    }
    saveLocalOnly();
  }

  function getCurrentAnswer(q) {
    if (state.view === 'sprint') return sprint.retry === q.id ? null : sprint.answers[q.id];
    if (state.view === 'wrong') return state.wrongAttempts[q.id];
    if (isXiTrainingView()) {
      const key = xiQuestionKey(q);
      if (progress.xiDraftByQuestion[key]?.retry || getXiReviewQueue(state.chapterId).includes(key)) return null;
    }
    return progress.answers[q.id];
  }

  function openXiTraining(chId = progress.lastChapterBySubj.xi, { questionId = null, persist = true } = {}) {
    const subj = curSubj();
    if (subj.id !== 'xi') return;
    const ch = subj._chapterMap[chId] || subj.chapters[0];
    if (!ch) return;
    const savedQuestion = questionId ?? progress.xiQuestionByChapter[ch.id];
    const savedIdx = ch.questions.findIndex((q) => xiQuestionKey(q) === savedQuestion);
    const firstUnanswered = ch.questions.findIndex((q) => !progress.answers[q.id]?.choice);
    openChapter(ch.id, savedIdx >= 0 ? savedIdx : Math.max(0, firstUnanswered), { xiTraining: true, persist });
    setTopbarMore(false);
    closeMobileSidebar();
  }

  function openCollection(viewName) {
    clearTimeout(autoNextTimer);
    if (state.exam && state.exam.timerId) clearInterval(state.exam.timerId);
    if (window.XiMengti) window.XiMengti.cleanup();
    state.exam = null;
    state.view = viewName;
    state.currentIdx = viewName === 'sprint' ? sprint.position : 0;
    state.multiDraft.clear();
    if (viewName === 'wrong') {
      state.wrongSnapshot = getWrong(curSubj()).slice();
      state.wrongAttempts = {};
    }
    render(true);
  }

  function openDashboard() {
    clearTimeout(autoNextTimer);
    if (state.exam?.timerId) clearInterval(state.exam.timerId);
    if (window.XiMengti) window.XiMengti.cleanup();
    state.exam = null;
    state.view = 'dashboard';
    render(true);
  }

  function openXiMengti() {
    if (curSubj().id !== 'xi' || !window.XiMengti || !window.XiMengti.isAvailable()) return;
    clearTimeout(autoNextTimer);
    if (state.exam && state.exam.timerId) clearInterval(state.exam.timerId);
    state.exam = null;
    state.view = 'mengti';
    render(true);
  }

  function renderDashboard() {
    const subj = curSubj();
    const st = getStats(subj._allQuestions);
    const pct = st.total ? Math.round((st.done / st.total) * 100) : 0;
    const lastChId = progress.lastChapterBySubj[subj.id];
    const resumeCh = lastChId && subj._chapterMap[lastChId] ? subj._chapterMap[lastChId] : subj.chapters[0];

    const isXi = subj.id === 'xi';

    mainEl.innerHTML = `
      <section class="hero-card">
        <div class="hero-top">
          <div>
            <h1 class="hero-title">${esc(subj.name)}</h1>
            <p class="hero-sub">${esc(subj.subtitle || '')} · 共 ${subj.chapters.length} 章 ${st.total} 题</p>
          </div>
          <div class="hero-actions">
            ${resumeCh ? `<button class="btn btn-primary" id="btnResume">继续：第${resumeCh.num}章</button>` : ''}
            <button class="btn btn-outline" id="btnDashRecite">背题速览</button>
          </div>
        </div>
        <div class="stats-grid">
          <div class="stat-box">
            <div class="stat-val">${st.done} <span class="muted">/ ${st.total}</span></div>
            <div class="stat-label">已刷进度 · ${pct}%</div>
          </div>
          <div class="stat-box">
            <div class="stat-val" style="color:var(--success)">${st.acc}%</div>
            <div class="stat-label">正确率（对 ${st.correct} 题）</div>
          </div>
          <div class="stat-box">
            <div class="stat-val" style="color:var(--danger)">${st.wrong}</div>
            <div class="stat-label">待消灭错题</div>
          </div>
          <div class="stat-box">
            <div class="stat-val" style="color:var(--warn)">${getStarred(subj).length}</div>
            <div class="stat-label">重点收藏</div>
          </div>
        </div>
        <div class="progress-bar"><div class="progress-fill" style="width:${pct}%"></div></div>
      </section>

      <div class="section-head">
        <h2>全书 ${subj.chapters.length} 章精选</h2>
        <span class="muted">每章附高频考点速记卡</span>
      </div>

      <section class="chapters-grid" id="chaptersGrid">
        ${subj.chapters
          .map((ch) => {
            const cst = getStats(ch.questions);
            const cpct = cst.total ? Math.round((cst.done / cst.total) * 100) : 0;
            return `
              <article class="chapter-card" data-ch="${esc(ch.id)}">
                <div class="ch-card-head">
                  <span class="ch-num-pill">第 ${ch.num} 章</span>
                  <div class="ch-meta-pills"><span>${cst.total} 题</span></div>
                </div>
                <div>
                  <div class="ch-card-title">${esc(ch.title)}</div>
                  <p class="ch-card-sub">${ch.sharedCount ? `${cst.total - ch.sharedCount} 单选 · ${ch.groupCount} 组共用选项（${ch.sharedCount} 小题）<br>` : ""}${esc(ch.subtitle || '')}</p>
                </div>
                <div class="progress-bar"><div class="progress-fill" style="width:${cpct}%"></div></div>
                <div class="ch-card-foot">
                  <span>已刷 ${cst.done}/${cst.total}</span>
                  <span>${cst.done ? `正确率 ${cst.acc}%` : '未开始'}</span>
                </div>
              </article>`;
          })
          .join('')}
      </section>
    `;

    document.getElementById('btnResume')?.addEventListener('click', () => {
      if (isXi) openXiTraining();
      else if (resumeCh) openChapter(resumeCh.id);
    });
    document.getElementById('btnDashRecite')?.addEventListener('click', () => {
      progress.studyMode = 'recite';
      saveProgress();
      if (resumeCh) openChapter(resumeCh.id);
    });

    mainEl.querySelectorAll('.chapter-card').forEach((card) => {
      card.addEventListener('click', () => isXi ? openXiTraining(card.dataset.ch) : openChapter(card.dataset.ch));
      card.addEventListener('pointermove', (e) => {
        const r = card.getBoundingClientRect();
        card.style.setProperty('--mx', `${e.clientX - r.left}px`);
        card.style.setProperty('--my', `${e.clientY - r.top}px`);
      });
    });
  }

  function typeLabel(t) {
    if (t === 'B1') return { text: '共用选项', cls: 'badge-a1' };
    if (t === 'A2') return { text: 'A2 病例', cls: 'badge-a2' };
    if (t === 'MULTI') return { text: '多选题', cls: 'badge-multi' };
    if (t === 'JUDGE') return { text: '判断题', cls: 'badge-a2' };
    if (t === 'SINGLE') return { text: '单选题', cls: 'badge-a1' };
    return { text: 'A1 单选', cls: 'badge-a1' };
  }

  function getXiChapterTips(ch) {
    const chapters = window.XI144_TIPS;
    return Array.isArray(chapters) ? chapters[ch.num - 1] : null;
  }

  function renderXiChapterIntro(ch, chapterTips) {
    const chapterStats = getStats(ch.questions);
    const options = curSubj().chapters.map((chapter) => {
      const st = getStats(chapter.questions);
      return `<option value="${esc(chapter.id)}" ${chapter === ch ? 'selected' : ''}>第 ${chapter.num} 章 · ${esc(chapter.title)} · 已练 ${st.done}/${st.total}</option>`;
    }).join('');
    const tips = chapterTips?.tips || [];
    const first = tips[0];
    return `
      <section class="xi-training-intro" aria-label="蒙题训练营">
        <div class="xi-training-nav">
          <span class="xi-chapter-name" aria-hidden="true">第 ${ch.num} 章 · ${esc(chapterTips?.title || ch.title)}</span>
          <span class="xi-chapter-progress" aria-hidden="true">已练 ${chapterStats.done}/${chapterStats.total} ▾</span>
          <select id="xiChapterSelect" aria-label="切换训练章节">${options}</select>
        </div>
        <div class="xi-training-tips">
          <h1>本章先看这招</h1>
          ${first ? `
          <p class="xi-tip-lead"><strong>${esc(first.cue)}</strong> · ${esc(first.method)}</p>
          <details id="xiMoreTips" ${state.xiTipsExpanded ? 'open' : ''}>
            <summary>更多技巧</summary>
            <ul class="xi-tip-list">${tips.map((tip, index) => `<li>
              ${index ? `<p><strong>${esc(tip.cue)}</strong> · ${esc(tip.method)}</p>` : ''}
              ${tip.trap ? `<p><strong>易错点</strong> · ${esc(tip.trap)}</p>` : ''}
              ${tip.example ? `<p><strong>例子</strong> · ${esc(tip.example)}</p>` : ''}
            </li>`).join('')}</ul>
          </details>` : '<p class="xi-tip-lead">先圈出题干限定词，再排除答非所问的选项。</p>'}
        </div>
      </section>`;
  }

  function findNextXiQuestion(list) {
    const remaining = getXiReviewQueue(state.chapterId);
    const isPending = (q, idx) => idx !== state.currentIdx && (remaining.length
      ? remaining.includes(xiQuestionKey(q))
      : !progress.answers[q.id]?.choice);
    const next = list.findIndex((q, idx) => idx > state.currentIdx && isPending(q, idx));
    return next >= 0 ? next : list.findIndex(isPending);
  }

  function reviewXiWrong(list) {
    const wrong = list.filter((q) => {
      const choice = progress.answers[q.id]?.choice;
      return choice && !isAnswerCorrect(q, choice);
    }).map(xiQuestionKey);
    if (!wrong.length) return;
    progress.xiReviewByChapter[state.chapterId] = wrong;
    gotoIdx(list.findIndex((q) => xiQuestionKey(q) === wrong[0]), { force: true });
  }

  function renderQuizView(animateSlide = false) {
    const subj = curSubj();
    const list = getCurrentList();
    const isSprint = state.view === 'sprint';
    const isChapter = state.view === 'chapter';
    const ch = isChapter ? subj._chapterMap[state.chapterId] : null;
    const isXiTraining = !!ch && isXiTrainingView();
    const chapterTips = isXiTraining ? getXiChapterTips(ch) : null;

    const titleMap = {
      chapter: ch ? `第 ${ch.num} 章 · ${ch.title}` : '',
      wrong: `${subj.name} · 错题本`,
      starred: `${subj.name} · 收藏夹`,
      a2only: `${subj.name} · A2 病例专项`,
      multionly: `${subj.name} · 多选题专项`,
      judgeonly: `${subj.name} · 判断题速刷`,
    };
    const subMap = {
      chapter: ch ? ch.subtitle : '',
      wrong: '直接点选即可重做错题，答对后自动移出错题本',
      starred: '考前重点复习收藏',
      a2only: '临床病例分析精选',
      multionly: '多选/漏选/错选均不得分，勾选后确认提交',
      judgeonly: '高频是非辨析速刷',
    };

    if (state.currentIdx >= list.length) state.currentIdx = Math.max(0, list.length - 1);
    const q = list[state.currentIdx];

    const keyPointsHtml =
      isChapter && ch && ch.keyPoints && ch.keyPoints.length
        ? `
      <section class="keypoints-card">
        <button class="keypoints-toggle" id="btnToggleKP">
          <span>高频考点速记（${ch.keyPoints.length} 条）</span>
          <span class="muted">${state.showKeyPoints ? '收起' : '展开'}</span>
        </button>
        <div class="keypoints-grid ${state.showKeyPoints ? '' : 'hidden'}">
          ${ch.keyPoints.map((kp) => `<div class="kp-item"><div class="kp-title">${esc(kp.title)}</div><div class="kp-detail">${esc(kp.detail)}</div></div>`).join('')}
        </div>
      </section>`
        : '';

    const hasA2InCh = isChapter && ch && ch.questions.some((x) => x.type === 'A2');
    const filterHtml = isChapter
      ? `
      <div class="segmented" id="filterSeg">
        <button class="seg-btn ${state.filterType === 'ALL' ? 'active' : ''}" data-f="ALL">全部</button>
        ${hasA2InCh ? `<button class="seg-btn ${state.filterType === 'A2' ? 'active' : ''}" data-f="A2">A2病例</button>` : ''}
        <button class="seg-btn ${state.filterType === 'UNDONE' ? 'active' : ''}" data-f="UNDONE">未做</button>
        <button class="seg-btn ${state.filterType === 'WRONG' ? 'active' : ''}" data-f="WRONG">错题</button>
      </div>`
      : '';

    let bodyHtml = '';
    if (!q) {
      bodyHtml = `
        <div class="empty-state">
          <h3 style="margin-top:0;">当前筛选下暂无题目</h3>
          <p class="muted">${state.view === 'wrong' ? '错题本已清空，状态极佳！' : '切换上方筛选条件或选择其他章节。'}</p>
          <button class="btn btn-primary" id="btnBackDash">返回总览</button>
        </div>`;
    } else {
      const isWrongView = state.view === 'wrong';
      const rawRec = getCurrentAnswer(q);
      const rec = rawRec && rawRec.choice ? rawRec : null;
      const isRecite = !isSprint && !isXiTraining && progress.studyMode === 'recite';
      const revealed = isRecite || !!rec;
      const isCorrect = rec ? isAnswerCorrect(q, rec.choice) : false;
      const isStar = isStarredActive(progress.starred[q.id]);
      const isMulti = q.type === 'MULTI';
      const isJudge = q.type === 'JUDGE';
      const ansSet = new Set(normAns(q.answer).split(''));
      const userSet = new Set(normAns(rec ? rec.choice : '').split(''));
      const tl = typeLabel(q.type);

      const optionsHtml = q.options
        .map((opt, i) => {
          const letter = LETTERS[i];
          let cls = 'option-btn' + (isMulti ? ' multi-opt' : '');
          if (revealed) {
            if (ansSet.has(letter)) cls += ' correct';
            else if (userSet.has(letter)) cls += ' wrong';
          } else if (isMulti && state.multiDraft.has(letter)) {
            cls += ' selected';
          }
          const keyDisp = isJudge ? (letter === 'A' ? '✓' : '✕') : letter;
          return `
            <button class="${cls}" data-letter="${letter}" ${isMulti && !revealed ? `aria-pressed="${state.multiDraft.has(letter)}"` : ''} ${revealed && !isRecite ? 'disabled' : ''}>
              <span class="option-key">${keyDisp}</span>
              <span>${esc(opt)}</span>
            </button>`;
        })
        .join('');

      const multiBtnHtml =
        isMulti && !revealed
          ? `<div class="multi-submit-bar"><button class="btn btn-primary" id="btnSubmitMulti" ${state.multiDraft.size === 0 ? 'disabled' : ''}>${
            isXiTraining
              ? (state.multiDraft.size ? `提交答案（已选 ${state.multiDraft.size} 项）` : '提交答案')
              : `确认提交（已选 ${[...state.multiDraft].sort().join('') || '0'}）`
          }</button></div>`
          : '';

      const ansDisp = isJudge ? (q.answer === 'A' ? '正确' : '错误') : q.answer;
      const userDisp = rec ? (isJudge ? (rec.choice === 'A' ? '正确' : '错误') : rec.choice) : '';
      const questionTip = rec && chapterTips?.byId?.[xiQuestionKey(q)];
      const explanation = esc(q.explanation || '暂无解析');
      const showMultiResult = isXiTraining && isMulti && rec;
      const missed = showMultiResult ? [...ansSet].filter((letter) => !userSet.has(letter)).join('') : '';
      const extra = showMultiResult ? [...userSet].filter((letter) => !ansSet.has(letter)).join('') : '';

      const expHtml = revealed
        ? `
        <div class="explanation-box ${rec && !isCorrect ? 'is-wrong' : ''}" ${isXiTraining ? 'id="xiFeedback" tabindex="-1"' : isSprint ? 'id="sprintFeedback" tabindex="-1"' : ''}>
          <div class="exp-head">
            <span>${
              isRecite
                ? `参考答案：${ansDisp}`
                : isXiTraining
                ? (isCorrect ? `答对了 · ${ansDisp}` : `正确答案是 ${ansDisp}`)
                : isCorrect
                ? `回答正确 · 答案：${ansDisp}`
                : `回答错误 · 你选了 ${userDisp}，正确答案：${ansDisp}`
            }</span>
            ${rec && !isRecite ? `<button class="btn btn-ghost btn-xs" id="btnRedoOne">重做</button>` : ''}
          </div>
          ${showMultiResult ? `<p class="xi-multi-result">
            你选 ${[...userSet].join('')}${missed ? ` · 漏选 ${missed}` : ''}${extra ? ` · 错选 ${extra}` : ''}
          </p>` : ''}
          ${questionTip ? `
            <p class="xi-question-tip"><strong>怎么看出来的</strong><span>${esc(questionTip)}</span></p>
            ${q.explanation ? `<details class="xi-original-explanation"><summary>原题解析</summary><div class="exp-body">${explanation}</div></details>` : ''}
          ` : `<div class="exp-body">${explanation}</div>`}
          ${isSprint ? sprint.notes(q) : ''}
        </div>`
        : '';

      const sheetHtml = list
        .map((item, idx) => {
          const r = isSprint ? sprint.answers[item.id] : isWrongView ? state.wrongAttempts[item.id] : progress.answers[item.id];
          let cls = 'sheet-num';
          if (idx === state.currentIdx) cls += ' current';
          if (r && r.choice) cls += isAnswerCorrect(item, r.choice) ? ' done-ok' : ' done-err';
          const status = !r?.choice ? '未答' : isAnswerCorrect(item, r.choice) ? '正确' : '错误';
          const accessibility = isSprint ? `aria-label="第${idx + 1}题，${status}" aria-current="${idx === state.currentIdx ? 'step' : 'false'}"` : '';
          return `<button class="${cls}" data-idx="${idx}" ${accessibility}>${idx + 1}</button>`;
        })
        .join('');

      const nextCh = isChapter && ch ? subj.chapters.find((c) => c.num === ch.num + 1) : null;
      const completed = isSprint ? Object.keys(sprint.answers).length : state.currentIdx + 1;
      const pctBar = list.length ? Math.round((completed / list.length) * 100) : 0;
      const jumpToGap = isSprint && state.currentIdx === list.length - 1 && list.some(item => !sprint.answers[item.id] && item !== q);
      const sprintComplete = isSprint && completed === list.length && rec;
      const remainingErrors = sprintComplete ? list.filter(item => sprint.answers[item.id].choice !== item.answer).length : 0;
      const nextXiIdx = isXiTraining && rec ? findNextXiQuestion(list) : -1;
      const xiComplete = isXiTraining && rec && nextXiIdx < 0;
      const xiFooter = xiComplete
        ? `<div class="xi-chapter-complete">
            <strong>本章已练完</strong>
            <div class="xi-complete-actions">
              ${getStats(list).wrong ? '<button class="btn btn-outline" id="btnXiReviewWrong">复习错题</button>' : ''}
              ${nextCh
                ? '<button class="btn btn-primary" id="btnNextChapter">下一章</button>'
                : '<button class="btn btn-primary" id="btnXiChapterProgress">查看各章进度</button>'}
            </div>
          </div>`
        : `${state.currentIdx > 0 ? '<button class="btn btn-outline" id="btnPrev">上一题</button>' : ''}
          ${rec ? '<button class="btn btn-primary" id="btnNext">下一题</button>' : ''}`;

      bodyHtml = `
        <div class="quiz-layout ${isXiTraining ? 'xi-training-quiz' : isSprint ? 'sprint-quiz' : ''}">
          <article class="question-card ${animateSlide ? 'anim-slide' : ''}" id="questionCard">
            ${isXiTraining ? '' : `<div class="q-top-bar"><div class="q-top-bar-fill" style="width:${pctBar}%"></div></div>`}
            <div class="q-meta">
              <div class="q-badges">
                <span class="badge ${tl.cls}">${tl.text}</span>
                ${isXiTraining || isSprint ? '' : `<span class="badge badge-tag">${q.group ? `第${q.group}组 · ${q.sub}/${q.groupSize} · ${esc(q.tag)}` : esc(q.tag || '核心考点')}</span>`}
                ${!isChapter && !isSprint ? `<span class="badge badge-tag">第${q._chapterNum}章</span>` : ''}
                ${q.corrected && !isSprint ? `<span class="badge badge-fix">已医学勘误</span>` : ''}
                ${isSprint ? `<span class="badge badge-tag">${sprint.retry === q.id ? '重练' : isJudge ? '原题改编' : '精选单选'}</span>` : ''}
              </div>
              <div style="display:flex;align-items:center;gap:8px;">
                <span class="muted">${isXiTraining ? `第 ${state.currentIdx + 1} 题` : `${state.currentIdx + 1} / ${list.length}`}</span>
                ${isSprint ? '' : `<button class="btn btn-ghost btn-sm" id="btnStar" title="收藏 (S)">
                  <svg class="btn-ico" viewBox="0 0 24 24" fill="${isStar ? 'var(--warn)' : 'none'}" stroke="${isStar ? 'var(--warn)' : 'currentColor'}" stroke-width="1.8"><polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"/></svg>
                  <span>${isStar ? '已收藏' : '收藏'}</span>
                </button>`}
              </div>
            </div>

            ${isXiTraining || isSprint ? `<h2 class="q-stem" id="${isSprint ? 'sprintStem' : 'xiQuestionStem'}" tabindex="-1">${esc(q.stem)}</h2>` : `<div class="q-stem">${esc(q.stem)}</div>`}
            <div class="options-list ${isJudge ? 'judge-grid' : ''}" id="optionsList">${optionsHtml}</div>
            ${multiBtnHtml}
            ${expHtml}

            ${isXiTraining ? (xiFooter.trim() ? `<div class="q-footer">${xiFooter}</div>` : '') : `<div class="q-footer">
              <button class="btn btn-outline" id="btnPrev" ${state.currentIdx === 0 ? 'disabled' : ''}>上一题</button>
              ${sprintComplete ? `<span class="sprint-score">本轮答对 ${completed - remainingErrors}/${completed}</span>` :
                '<span class="shortcut-hint">A-E / 1-5 选答 · ←/→ 切题 · 手机左右滑切题</span>'}
              ${
                sprintComplete && remainingErrors ? '<button class="btn btn-primary" data-sprint="wrong">重练错题</button>' :
                sprintComplete && state.currentIdx === list.length - 1 ? '<button class="btn btn-outline" id="btnSprintSheet">看答题卡</button>' :
                jumpToGap ? '<button class="btn btn-primary" id="btnNext">继续未答</button>' :
                state.currentIdx >= list.length - 1 && nextCh
                  ? `<button class="btn btn-primary" id="btnNextChapter">下一章 →</button>`
                  : `<button class="btn btn-primary" id="btnNext" ${state.currentIdx >= list.length - 1 ? 'disabled' : ''}>下一题</button>`
              }
            </div>`}
          </article>

          <aside class="sheet-card">
            <div class="sheet-title">
              <span>答题卡</span>
              ${isSprint ? '<button class="btn btn-ghost btn-xs" id="btnSprintReset">重置专项</button>' : ''}
              ${isChapter ? `<button class="btn btn-ghost btn-xs" id="btnResetChapter">重置本章</button>` : ''}
              ${isWrongView ? `<button class="btn btn-ghost btn-xs" id="btnRestartWrong">再刷一轮</button>` : ''}
            </div>
            <div class="sheet-grid" id="sheetGrid">${sheetHtml}</div>
          </aside>
        </div>`;
    }

    mainEl.innerHTML = `
      ${isSprint ? sprint.header() : isXiTraining ? renderXiChapterIntro(ch, chapterTips) : `
      <div class="quiz-header">
        <div class="quiz-title-wrap">
          <h1>${esc(titleMap[state.view] || '')}</h1>
          <p>${esc(subMap[state.view] || '')}</p>
        </div>
        <div class="toolbar-controls">
          ${filterHtml}
          <button class="toggle-chip ${progress.autoNext ? 'on' : ''}" id="btnAutoNext">答对自动切题：${progress.autoNext ? '开' : '关'}</button>
          <div class="segmented" id="modeSeg">
            <button class="seg-btn ${progress.studyMode === 'quiz' ? 'active' : ''}" data-m="quiz">刷题</button>
            <button class="seg-btn ${progress.studyMode === 'recite' ? 'active' : ''}" data-m="recite">背题</button>
          </div>
        </div>
      </div>
      ${keyPointsHtml}`}
      ${bodyHtml}
    `;

    document.getElementById('xiChapterSelect')?.addEventListener('change', (e) => openXiTraining(e.target.value));
    document.getElementById('xiMoreTips')?.addEventListener('toggle', (e) => {
      if (e.target.isConnected) state.xiTipsExpanded = e.target.open;
    });
    document.getElementById('btnToggleKP')?.addEventListener('click', () => { state.showKeyPoints = !state.showKeyPoints; renderQuizView(false); });
    document.querySelectorAll('#filterSeg .seg-btn').forEach((b) => b.addEventListener('click', () => { state.filterType = b.dataset.f; state.currentIdx = 0; state.multiDraft.clear(); renderQuizView(true); }));
    document.getElementById('btnAutoNext')?.addEventListener('click', () => { progress.autoNext = !progress.autoNext; saveProgress(); renderQuizView(false); showToast(progress.autoNext ? '已开启：答对自动下一题' : '已关闭自动切题'); });
    document.querySelectorAll('#modeSeg .seg-btn').forEach((b) => b.addEventListener('click', () => { progress.studyMode = b.dataset.m; saveProgress(); renderQuizView(false); }));
    document.getElementById('btnBackDash')?.addEventListener('click', openDashboard);

    if (q) {
      if (isSprint) {
        document.getElementById('btnSprintSheet')?.addEventListener('click', () => {
          const current = document.querySelector('#sheetGrid .current');
          current.focus({ preventScroll: true });
          current.scrollIntoView({ block: 'center' });
        });
        mainEl.querySelectorAll('[data-sprint]').forEach(btn => btn.addEventListener('click', () => {
          const action = btn.dataset.sprint;
          const index = sprint.target(action, state.currentIdx);
          if (index >= 0) gotoIdx(index, { force: true, retry: action === 'wrong' });
        }));
        document.getElementById('btnSprintReset').addEventListener('click', () => {
          if (!confirm('仅清空本机「GPT帮你赌题」的 70 题进度？原题库记录和收藏将保留。')) return;
          sprint.reset();
          syncSprintView(true);
        });
      }
      document.querySelectorAll('#optionsList .option-btn').forEach((btn) => {
        btn.addEventListener('click', () => handleSelectOption(q, btn.dataset.letter));
      });
      document.getElementById('btnSubmitMulti')?.addEventListener('click', () => submitMultiAnswer(q));
      document.getElementById('btnStar')?.addEventListener('click', () => toggleStar(q.id));
      document.getElementById('btnRedoOne')?.addEventListener('click', () => {
        if (isSprint) return gotoIdx(state.currentIdx, { force: true, retry: true });
        state.multiDraft.clear();
        if (isXiTraining) {
          saveXiDraft(q, true);
          renderQuizView(false);
          focusXiQuestion();
          return;
        }
        if (state.view === 'wrong') {
          delete state.wrongAttempts[q.id];
        } else {
          progress.answers[q.id] = { choice: null, ts: Date.now() };
          clearXiQuestionActivity(q.id);
          saveProgress();
        }
        updateSidebar();
        renderQuizView(false);
      });
      document.getElementById('btnRestartWrong')?.addEventListener('click', () => {
        openCollection('wrong');
        showToast('已刷新剩余错题，开始新一轮重做');
      });
      document.getElementById('btnPrev')?.addEventListener('click', () => gotoIdx(state.currentIdx - 1));
      document.getElementById('btnNext')?.addEventListener('click', () => {
        if (isXiTraining) gotoIdx(findNextXiQuestion(list));
        else if (isSprint && state.currentIdx === list.length - 1) gotoIdx(list.findIndex(item => !sprint.answers[item.id]));
        else gotoIdx(state.currentIdx + 1);
      });
      document.getElementById('btnXiReviewWrong')?.addEventListener('click', () => reviewXiWrong(list));
      document.getElementById('btnXiChapterProgress')?.addEventListener('click', openDashboard);
      document.getElementById('btnNextChapter')?.addEventListener('click', () => {
        const nextCh = ch ? subj.chapters.find((c) => c.num === ch.num + 1) : null;
        if (nextCh) {
          if (isXiTraining) openXiTraining(nextCh.id);
          else openChapter(nextCh.id);
        }
      });
      document.querySelectorAll('#sheetGrid .sheet-num').forEach((b) => b.addEventListener('click', () => gotoIdx(Number(b.dataset.idx))));
      document.getElementById('btnResetChapter')?.addEventListener('click', () => {
        if (!ch) return;
        const now = Date.now();
        ch.questions.forEach((item) => { progress.answers[item.id] = { choice: null, ts: now }; });
        if (subj.id === 'xi') clearXiChapterActivity(ch);
        saveProgress();
        state.currentIdx = 0;
        state.multiDraft.clear();
        updateSidebar();
        renderQuizView(true);
        showToast(`已重置第 ${ch.num} 章`);
      });

      const cardEl = document.getElementById('questionCard');
      if (cardEl) {
        let sx = 0, sy = 0;
        cardEl.addEventListener('touchstart', (e) => { sx = e.changedTouches[0].clientX; sy = e.changedTouches[0].clientY; }, { passive: true });
        cardEl.addEventListener('touchend', (e) => {
          const dx = e.changedTouches[0].clientX - sx;
          const dy = e.changedTouches[0].clientY - sy;
          if (Math.abs(dx) > 55 && Math.abs(dx) > Math.abs(dy) * 1.4) {
            if (dx < 0) gotoIdx(state.currentIdx + 1);
            else gotoIdx(state.currentIdx - 1);
          }
        }, { passive: true });
      }
    }
  }

  function focusXiQuestion() {
    const stem = document.getElementById('xiQuestionStem');
    if (!stem) return;
    stem.focus({ preventScroll: true });
    const card = stem.closest('.question-card');
    const header = document.getElementById('mobileSubjectBar');
    const headerBottom = header.offsetHeight ? header.getBoundingClientRect().bottom : document.querySelector('.topbar').offsetHeight;
    const top = card.getBoundingClientRect().top;
    if (top < headerBottom || top > window.innerHeight - 160) {
      card.scrollIntoView({ block: 'start', behavior: 'instant' });
    }
  }

  function syncSprintView(changedRound) {
    if (changedRound) sprint.retry = null;
    if (state.view !== 'sprint') return;
    if (changedRound) {
      state.currentIdx = sprint.position;
      window.scrollTo({ top: 0, behavior: 'instant' });
    }
    renderQuizView(false);
  }
  sprint?.onChange(syncSprintView);

  function gotoIdx(newIdx, { force = false, retry = false } = {}) {
    const list = getCurrentList();
    if (newIdx < 0 || newIdx >= list.length || (newIdx === state.currentIdx && !force)) return;
    clearTimeout(autoNextTimer);
    state.currentIdx = newIdx;
    state.multiDraft.clear();
    if (state.view === 'sprint') {
      sprint.retry = retry ? list[newIdx].id : null;
      if (!sprint.save(newIdx)) return syncSprintView(true);
    }
    if (isXiTrainingView()) {
      restoreXiPosition(list[newIdx]);
      saveLocalOnly();
    }
    renderQuizView(true);
    if (isXiTrainingView()) focusXiQuestion();
    if (state.view === 'sprint') {
      document.getElementById('sprintStem').focus({ preventScroll: true });
      window.scrollTo({ top: 0, behavior: 'instant' });
    }
  }

  let autoNextTimer = null;
  function commitAnswer(q, choice) {
    const rec = { choice: normAns(choice), ts: Date.now() };
    if (state.view === 'wrong') {
      state.wrongAttempts[q.id] = rec;
    }
    if (state.view === 'sprint') {
      sprint.retry = null;
      if (!sprint.save(state.currentIdx, rec.choice)) return syncSprintView(true);
    } else {
      clearXiQuestionActivity(q.id);
      progress.answers[q.id] = rec;
      saveProgress();
      updateSidebar();
    }
    state.multiDraft.clear();
    renderQuizView(false);
    const feedback = document.getElementById('xiFeedback') || document.getElementById('sprintFeedback');
    if (feedback) {
      feedback.focus({ preventScroll: true });
      const footer = feedback.parentElement.querySelector('.q-footer');
      const overflow = (footer || feedback).getBoundingClientRect().bottom - window.innerHeight;
      if (overflow > 0) {
        const feedbackTop = feedback.getBoundingClientRect().top;
        const safeTop = document.querySelector('.topbar').offsetHeight + document.getElementById('mobileSubjectBar').offsetHeight;
        window.scrollBy({ top: Math.max(0, Math.min(overflow + 12, feedbackTop - safeTop - 12)), behavior: 'instant' });
      }
      return;
    }
    if (progress.autoNext && isAnswerCorrect(q, choice)) {
      clearTimeout(autoNextTimer);
      autoNextTimer = setTimeout(() => {
        const list = getCurrentList();
        if (['chapter', 'wrong', 'starred', 'a2only', 'multionly', 'judgeonly'].includes(state.view) && state.currentIdx < list.length - 1) {
          gotoIdx(state.currentIdx + 1);
        }
      }, 220);
    }
  }

  function hasAnswered(q) {
    return !!getCurrentAnswer(q)?.choice;
  }

  function handleSelectOption(q, letter, { shortcut = false } = {}) {
    if ((progress.studyMode === 'recite' && !isXiTrainingView() && state.view !== 'sprint') || hasAnswered(q)) return;
    if (q.type === 'MULTI') {
      if (state.multiDraft.has(letter)) state.multiDraft.delete(letter);
      else state.multiDraft.add(letter);
      if (isXiTrainingView()) saveXiDraft(q, !!progress.xiDraftByQuestion[xiQuestionKey(q)]?.retry);
      renderQuizView(false);
      if (shortcut && state.multiDraft.size) document.getElementById('btnSubmitMulti')?.focus();
      else if (!shortcut && isXiTrainingView()) document.querySelector(`#optionsList [data-letter="${letter}"]`)?.focus({ preventScroll: true });
      return;
    }
    commitAnswer(q, letter);
  }

  function submitMultiAnswer(q) {
    if (!state.multiDraft.size || hasAnswered(q)) return;
    commitAnswer(q, [...state.multiDraft].sort().join(''));
  }

  function toggleStar(qId) {
    const nextVal = !isStarredActive(progress.starred[qId]);
    progress.starred[qId] = { v: nextVal, ts: Date.now() };
    saveProgress();
    updateSidebar();
    if (state.view === 'exam') renderExamView();
    else renderQuizView(false);
  }

  // Command Search Modal (Ctrl+K)
  const searchModal = document.getElementById('searchModal');
  const cmdInput = document.getElementById('cmdSearchInput');
  const cmdResults = document.getElementById('cmdResults');

  function highlight(text, kw) {
    const safe = esc(text);
    if (!kw) return safe;
    const escapedKw = kw.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    return safe.replace(new RegExp(escapedKw, 'gi'), (m) => `<mark>${m}</mark>`);
  }

  function openSearchModal() {
    searchModal.classList.remove('hidden');
    cmdInput.value = '';
    renderCmdResults('');
    setTimeout(() => cmdInput.focus(), 30);
  }

  function renderCmdResults(kw) {
    const subj = curSubj();
    const q = kw.trim();
    if (!q) {
      cmdResults.innerHTML = `<div class="muted" style="padding:20px;text-align:center;">在【${esc(subj.name)}】共 ${subj._allQuestions.length} 道题中即时搜索题干、考点或解析</div>`;
      return;
    }
    const lower = q.toLowerCase();
    const matched = subj._allQuestions.filter(
      (item) =>
        item.stem.toLowerCase().includes(lower) ||
        (item.tag || '').toLowerCase().includes(lower) ||
        (item.explanation || '').toLowerCase().includes(lower) ||
        item.options.some((o) => o.toLowerCase().includes(lower))
    );
    if (!matched.length) {
      cmdResults.innerHTML = `<div class="muted" style="padding:24px;text-align:center;">未找到匹配题目</div>`;
      return;
    }
    cmdResults.innerHTML = matched
      .slice(0, 40)
      .map(
        (item) => `
      <div class="cmd-item" data-ch="${esc(item._chapterId)}" data-qid="${esc(item.id)}">
        <div class="q-badges" style="margin-bottom:4px;">
          <span class="badge ${typeLabel(item.type).cls}">${typeLabel(item.type).text}</span>
          <span class="badge badge-tag">第${item._chapterNum}章</span>
          <span class="badge badge-a1">答案 ${item.type === 'JUDGE' ? (item.answer === 'A' ? '正确' : '错误') : item.answer}</span>
        </div>
        <div style="font-weight:600;font-size:0.9rem;">${highlight(item.stem, q)}</div>
      </div>`
      )
      .join('');

    cmdResults.querySelectorAll('.cmd-item').forEach((el) => {
      el.addEventListener('click', () => {
        const ch = subj._chapterMap[el.dataset.ch];
        const idx = ch ? ch.questions.findIndex((x) => x.id === el.dataset.qid) : 0;
        searchModal.classList.add('hidden');
        if (subj.id === 'xi') openXiTraining(el.dataset.ch, { questionId: el.dataset.qid });
        else openChapter(el.dataset.ch, Math.max(0, idx));
      });
    });
  }

  document.getElementById('btnSearchOpen')?.addEventListener('click', openSearchModal);
  cmdInput?.addEventListener('input', () => renderCmdResults(cmdInput.value));
  document.querySelectorAll('[data-close="searchModal"]').forEach((el) => el.addEventListener('click', () => searchModal.classList.add('hidden')));

  // Exam Mode
  let examCfg = { count: 30, type: 'ALL' };
  const examModal = document.getElementById('examModal');

  function openExamModal() { examModal.classList.remove('hidden'); }
  function shuffle(arr) {
    const a = arr.slice();
    for (let i = a.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [a[i], a[j]] = [a[j], a[i]];
    }
    return a;
  }

  function startExam() {
    const subj = curSubj();
    examModal.classList.add('hidden');
    let pool = subj._allQuestions.slice();
    if (examCfg.type === 'UNSEEN') {
      const priority = pool.filter((q) => !progress.answers[q.id] || !isAnswerCorrect(q, progress.answers[q.id].choice));
      pool = priority.length >= examCfg.count ? priority : [...shuffle(priority), ...shuffle(pool.filter((q) => !priority.includes(q)))];
    } else {
      pool = shuffle(pool);
    }
    const chosen = pool.slice(0, Math.min(examCfg.count, pool.length));
    if (!chosen.length) return showToast('题库为空');

    if (state.exam && state.exam.timerId) clearInterval(state.exam.timerId);
    if (window.XiMengti) window.XiMengti.cleanup();
    state.exam = { subjectName: subj.name, questions: chosen, answers: {}, startedAt: Date.now(), elapsedSec: 0, submitted: false, timerId: null };
    state.view = 'exam';
    state.currentIdx = 0;

    state.exam.timerId = setInterval(() => {
      if (!state.exam || state.exam.submitted) return;
      state.exam.elapsedSec = Math.floor((Date.now() - state.exam.startedAt) / 1000);
      const tEl = document.getElementById('examTimer');
      if (tEl) tEl.textContent = formatTime(state.exam.elapsedSec);
    }, 1000);
    render(true);
  }

  function formatTime(sec) {
    return `${String(Math.floor(sec / 60)).padStart(2, '0')}:${String(sec % 60).padStart(2, '0')}`;
  }

  function submitExam() {
    if (!state.exam) return;
    state.exam.submitted = true;
    clearInterval(state.exam.timerId);
    state.exam.questions.forEach((q) => {
      const c = state.exam.answers[q.id];
      if (c) {
        progress.answers[q.id] = { choice: normAns(c), ts: Date.now() };
        clearXiQuestionActivity(q.id);
      }
    });
    saveProgress();
    updateSidebar();
    renderExamView();
  }

  function renderExamView() {
    const ex = state.exam;
    if (!ex) return renderDashboard();
    const total = ex.questions.length;
    const answeredCount = Object.keys(ex.answers).length;
    const q = ex.questions[state.currentIdx];
    const isMulti = q.type === 'MULTI';
    const isJudge = q.type === 'JUDGE';

    if (ex.submitted) {
      let correct = 0;
      const byCh = {};
      ex.questions.forEach((item) => {
        if (!byCh[item._chapterId]) byCh[item._chapterId] = { num: item._chapterNum, title: item._chapterTitle, total: 0, ok: 0 };
        byCh[item._chapterId].total++;
        if (isAnswerCorrect(item, ex.answers[item.id])) { correct++; byCh[item._chapterId].ok++; }
      });
      const score = Math.round((correct / total) * 100);
      const chRows = Object.values(byCh).sort((a, b) => a.num - b.num);
      const userChoice = ex.answers[q.id] || '';
      const isOk = isAnswerCorrect(q, userChoice);
      const ansSet = new Set(normAns(q.answer).split(''));
      const userSet = new Set(normAns(userChoice).split(''));

      mainEl.innerHTML = `
        <section class="hero-card">
          <div class="hero-top">
            <div>
              <h1 class="hero-title">${esc(ex.subjectName)}模拟成绩：${score} 分（${correct}/${total}）</h1>
              <p class="hero-sub">用时 ${formatTime(ex.elapsedSec)} · 错题已自动归入错题本</p>
            </div>
            <div class="hero-actions">
              <button class="btn btn-primary" id="btnExamAgain">再考一套</button>
              <button class="btn btn-outline" id="btnExamHome">返回总览</button>
            </div>
          </div>
          <div style="margin-top:12px;">
            ${chRows.map((r) => `<div class="report-bar-row"><span>第${r.num}章 ${esc(r.title)}</span><div class="progress-bar" style="margin:0"><div class="progress-fill" style="width:${Math.round((r.ok / r.total) * 100)}%"></div></div><span style="text-align:right;font-weight:700;">${r.ok}/${r.total}</span></div>`).join('')}
          </div>
        </section>
        <div class="quiz-layout">
          <article class="question-card">
            <div class="q-meta">
              <div class="q-badges"><span class="badge ${typeLabel(q.type).cls}">${typeLabel(q.type).text}</span><span class="badge badge-tag">第${q._chapterNum}章</span></div>
              <span class="muted">复盘 ${state.currentIdx + 1}/${total}</span>
            </div>
            <div class="q-stem">${esc(q.stem)}</div>
            <div class="options-list ${isJudge ? 'judge-grid' : ''}">
              ${q.options.map((opt, i) => {
                const l = LETTERS[i];
                let cls = 'option-btn' + (isMulti ? ' multi-opt' : '');
                if (ansSet.has(l)) cls += ' correct';
                else if (userSet.has(l)) cls += ' wrong';
                return `<button class="${cls}" disabled><span class="option-key">${isJudge ? (l === 'A' ? '✓' : '✕') : l}</span><span>${esc(opt)}</span></button>`;
              }).join('')}
            </div>
            <div class="explanation-box ${isOk ? '' : 'is-wrong'}">
              <div class="exp-head">${isOk ? `正确（${q.answer}）` : `错题 · 你选了 ${userChoice || '未答'}，正确答案：${q.answer}`}</div>
              <div class="exp-body">${esc(q.explanation || '')}</div>
            </div>
            <div class="q-footer">
              <button class="btn btn-outline" id="btnExamPrev" ${state.currentIdx === 0 ? 'disabled' : ''}>上一题</button>
              <button class="btn btn-primary" id="btnExamNext" ${state.currentIdx >= total - 1 ? 'disabled' : ''}>下一题</button>
            </div>
          </article>
          <aside class="sheet-card">
            <div class="sheet-title"><span>复盘答题卡</span></div>
            <div class="sheet-grid" id="examSheet">
              ${ex.questions.map((item, idx) => `<button class="sheet-num ${idx === state.currentIdx ? 'current' : ''} ${isAnswerCorrect(item, ex.answers[item.id]) ? 'done-ok' : 'done-err'}" data-idx="${idx}">${idx + 1}</button>`).join('')}
            </div>
          </aside>
        </div>`;

      document.getElementById('btnExamAgain')?.addEventListener('click', openExamModal);
      document.getElementById('btnExamHome')?.addEventListener('click', () => { state.exam = null; state.view = 'dashboard'; render(true); });
      document.getElementById('btnExamPrev')?.addEventListener('click', () => { if (state.currentIdx > 0) { state.currentIdx--; renderExamView(); } });
      document.getElementById('btnExamNext')?.addEventListener('click', () => { if (state.currentIdx < total - 1) { state.currentIdx++; renderExamView(); } });
      document.querySelectorAll('#examSheet .sheet-num').forEach((b) => b.addEventListener('click', () => { state.currentIdx = Number(b.dataset.idx); renderExamView(); }));
      return;
    }

    const pickedSet = new Set(normAns(ex.answers[q.id] || '').split(''));
    mainEl.innerHTML = `
      <div class="quiz-header">
        <div class="quiz-title-wrap">
          <h1>${esc(ex.subjectName)} · 模拟抽考（${answeredCount}/${total}）</h1>
          <p>用时 <strong id="examTimer">${formatTime(ex.elapsedSec)}</strong></p>
        </div>
        <button class="btn btn-primary" id="btnSubmitExam">交卷评分</button>
      </div>
      <div class="quiz-layout">
        <article class="question-card">
          <div class="q-meta">
            <div class="q-badges"><span class="badge ${typeLabel(q.type).cls}">${typeLabel(q.type).text}</span><span class="badge badge-tag">第${q._chapterNum}章</span></div>
            <span class="muted">${state.currentIdx + 1}/${total}</span>
          </div>
          <div class="q-stem">${esc(q.stem)}</div>
          <div class="options-list ${isJudge ? 'judge-grid' : ''}" id="examOptions">
            ${q.options.map((opt, i) => {
              const l = LETTERS[i];
              return `<button class="option-btn ${isMulti ? 'multi-opt' : ''} ${pickedSet.has(l) ? 'selected' : ''}" data-letter="${l}"><span class="option-key">${isJudge ? (l === 'A' ? '✓' : '✕') : l}</span><span>${esc(opt)}</span></button>`;
            }).join('')}
          </div>
          <div class="q-footer">
            <button class="btn btn-outline" id="btnExamPrev" ${state.currentIdx === 0 ? 'disabled' : ''}>上一题</button>
            <button class="btn btn-primary" id="btnExamNext" ${state.currentIdx >= total - 1 ? 'disabled' : ''}>下一题</button>
          </div>
        </article>
        <aside class="sheet-card">
          <div class="sheet-title"><span>考卷答题卡</span></div>
          <div class="sheet-grid" id="examSheet">
            ${ex.questions.map((item, idx) => `<button class="sheet-num ${idx === state.currentIdx ? 'current' : ''} ${ex.answers[item.id] ? 'done-ans' : ''}" data-idx="${idx}">${idx + 1}</button>`).join('')}
          </div>
        </aside>
      </div>`;

    document.querySelectorAll('#examOptions .option-btn').forEach((b) => {
      b.addEventListener('click', () => {
        const l = b.dataset.letter;
        if (isMulti) {
          if (pickedSet.has(l)) pickedSet.delete(l); else pickedSet.add(l);
          const v = [...pickedSet].sort().join('');
          if (v) ex.answers[q.id] = v; else delete ex.answers[q.id];
        } else {
          ex.answers[q.id] = l;
        }
        renderExamView();
      });
    });
    document.getElementById('btnExamPrev')?.addEventListener('click', () => { if (state.currentIdx > 0) { state.currentIdx--; renderExamView(); } });
    document.getElementById('btnExamNext')?.addEventListener('click', () => { if (state.currentIdx < total - 1) { state.currentIdx++; renderExamView(); } });
    document.querySelectorAll('#examSheet .sheet-num').forEach((b) => b.addEventListener('click', () => { state.currentIdx = Number(b.dataset.idx); renderExamView(); }));
    document.getElementById('btnSubmitExam')?.addEventListener('click', () => {
      const unanswered = total - Object.keys(ex.answers).length;
      if (unanswered > 0 && !confirm(`还有 ${unanswered} 题未作答，确定交卷吗？`)) return;
      submitExam();
    });
  }

  function render(scrollTop = false) {
    updateSidebar();
    if (state.view === 'dashboard') renderDashboard();
    else if (state.view === 'exam') renderExamView();
    else if (state.view === 'mengti' && window.XiMengti && window.XiMengti.isAvailable()) {
      window.XiMengti.render(mainEl, {
        onUpdateSidebar: updateSidebar,
        showToast,
        onBackDashboard: () => openXiTraining(),
      });
    } else renderQuizView(true);
    if (scrollTop) window.scrollTo({ top: 0, behavior: 'instant' });
  }

  // Memory Sync Modal
  const syncModal = document.getElementById('syncModal');
  const syncExportText = document.getElementById('syncExportText');
  const syncImportText = document.getElementById('syncImportText');
  const syncSummary = document.getElementById('syncSummary');
  let syncImportMode = 'merge';

  function encodeMemoryCode() {
    const a = {};
    Object.entries(progress.answers || {}).forEach(([qid, rec]) => { if (rec && rec.choice) a[qid] = rec.choice; });
    const s = Object.keys(progress.starred || {}).filter((k) => isStarredActive(progress.starred[k]));
    const bytes = new TextEncoder().encode(JSON.stringify({ v: 1, a, s }));
    let bin = '';
    bytes.forEach((b) => (bin += String.fromCharCode(b)));
    return 'MED1:' + btoa(bin);
  }

  function decodeMemoryPayload(rawStr) {
    const text = (rawStr || '').trim();
    if (!text) throw new Error('EMPTY');
    const obj = text.startsWith('MED1:')
      ? JSON.parse(new TextDecoder().decode(Uint8Array.from(atob(text.slice(5).replace(/\s+/g, '')), (c) => c.charCodeAt(0))))
      : JSON.parse(text);
    const answers = {};
    Object.entries(obj.answers || obj.a || {}).forEach(([qid, rec]) => {
      const choice = normAns(typeof rec === 'string' ? rec : rec?.choice);
      if (choice) answers[qid] = { choice, ts: rec?.ts || Date.now() };
    });
    const starred = {};
    if (Array.isArray(obj.s)) obj.s.forEach((qid) => (starred[qid] = true));
    else Object.entries(obj.starred || {}).forEach(([qid, v]) => { if (v) starred[qid] = true; });
    return { answers, starred };
  }

  function applyImportedMemory(decoded, mode) {
    progress.answers = mode === 'replace' ? decoded.answers : { ...(progress.answers || {}), ...decoded.answers };
    progress.starred = mode === 'replace' ? decoded.starred : { ...(progress.starred || {}), ...decoded.starred };
    if (mode === 'replace') {
      progress.xiDraftByQuestion = {};
      progress.xiReviewByChapter = {};
      state.multiDraft.clear();
    } else {
      Object.keys(decoded.answers).forEach(clearXiQuestionActivity);
    }
    saveProgress();
    render(false);
    updateSyncSummary();
    showToast(`记忆同步成功（${mode === 'replace' ? '覆盖' : '合并'}：${Object.keys(decoded.answers).length} 题，${Object.keys(decoded.starred).length} 收藏）`);
  }

  function updateSyncSummary() {
    let totalDone = 0, totalWrong = 0;
    const parts = SUBJECTS.map((s) => {
      const st = getStats(s._allQuestions);
      totalDone += st.done; totalWrong += st.wrong;
      return `<span><strong>${esc(s.shortName || s.name)}</strong> ${st.done}/${st.total}</span>`;
    });
    syncSummary.innerHTML = `<span>累计已刷 <strong>${totalDone}</strong> 题 · 错题 <strong>${totalWrong}</strong></span>` + parts.join('');
  }

  function openSyncModal() {
    updateSyncSummary();
    setSyncIndicator(syncOnline);
    syncExportText.value = encodeMemoryCode();
    syncImportText.value = '';
    syncModal.classList.remove('hidden');
  }

  document.getElementById('btnTailnetSyncNow')?.addEventListener('click', async () => {
    await pushToTailnet(true);
    updateSyncSummary();
    showToast(syncOnline ? '已与 Tailnet 完成实时同步！' : '未连接到 Tailnet 同步服务（电脑可能未开机）');
  });

  document.getElementById('btnSyncOpen')?.addEventListener('click', openSyncModal);
  document.querySelectorAll('[data-close="syncModal"]').forEach((el) => el.addEventListener('click', () => syncModal.classList.add('hidden')));
  document.querySelectorAll('#syncModeSeg .seg-btn').forEach((b) => b.addEventListener('click', () => {
    syncImportMode = b.dataset.val;
    document.querySelectorAll('#syncModeSeg .seg-btn').forEach((x) => x.classList.toggle('active', x === b));
  }));
  document.getElementById('btnExtractCopy')?.addEventListener('click', async () => {
    const code = encodeMemoryCode();
    syncExportText.value = code;
    syncExportText.select();
    try { await navigator.clipboard.writeText(code); showToast('已一键提取并复制记忆口令码'); }
    catch { document.execCommand('copy'); showToast('已生成口令码，可直接复制'); }
  });
  document.getElementById('btnLinkLocalFile')?.addEventListener('click', async () => {
    if (!window.showSaveFilePicker) {
      showToast('当前手机浏览器已自动启用 OPFS + IndexedDB 本地持久保存，点「下载文件」可另存副本');
      return;
    }
    try {
      linkedFileHandle = await window.showSaveFilePicker({
        suggestedName: '医学复习记忆.json',
        types: [{ description: 'JSON 记忆文件', accept: { 'application/json': ['.json'] } }],
      });
      await writeLinkedFile(JSON.stringify(progress, null, 2));
      showToast('已绑定本地文件，之后每答一题自动实时落盘！');
    } catch {}
  });

  document.getElementById('btnDownloadJson')?.addEventListener('click', () => {
    const blob = new Blob([JSON.stringify(progress, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url; a.download = `期末复习记忆_${new Date().toISOString().slice(0, 10)}.json`; a.click();
    URL.revokeObjectURL(url);
    showToast('已下载记忆备份文件');
  });
  const fileImport = document.getElementById('fileImport');
  document.getElementById('btnImportFromFile')?.addEventListener('click', () => fileImport.click());
  fileImport?.addEventListener('change', (e) => {
    const f = e.target.files[0]; if (!f) return;
    const reader = new FileReader();
    reader.onload = () => {
      try { applyImportedMemory(decodeMemoryPayload(reader.result), syncImportMode); syncModal.classList.add('hidden'); }
      catch { showToast('导入失败：文件格式无效'); }
    };
    reader.readAsText(f); fileImport.value = '';
  });
  document.getElementById('btnApplyImport')?.addEventListener('click', () => {
    try { applyImportedMemory(decodeMemoryPayload(syncImportText.value), syncImportMode); syncModal.classList.add('hidden'); }
    catch { showToast('导入失败：请检查记忆口令码是否完整'); }
  });
  document.getElementById('btnResetSubject')?.addEventListener('click', () => {
    const subj = curSubj();
    if (!confirm(`确定清空【${subj.name}】的全部答题记录和收藏吗？`)) return;
    const now = Date.now();
    subj._allQuestions.forEach((q) => {
      progress.answers[q.id] = { choice: null, ts: now };
      progress.starred[q.id] = { v: false, ts: now };
    });
    if (subj.id === 'xi') {
      progress.xiQuestionByChapter = {};
      progress.xiDraftByQuestion = {};
      progress.xiReviewByChapter = {};
      if (isXiTrainingView()) {
        state.currentIdx = 0;
        state.multiDraft.clear();
      }
    }
    saveProgress();
    syncModal.classList.add('hidden');
    render(false);
    showToast(`已清空【${subj.name}】记录`);
  });

  // Global bindings
  document.getElementById('btnHome').addEventListener('click', openDashboard);
  document.getElementById('btnHome').addEventListener('keydown', (e) => {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      openDashboard();
    }
  });
  document.getElementById('btnXiMengtiTop')?.addEventListener('click', () => openXiTraining());
  document.getElementById('btnXiFullBank').addEventListener('click', openXiMengti);
  topbarMoreEl.addEventListener('click', () => setTopbarMore(topbarMoreEl.getAttribute('aria-expanded') !== 'true'));
  document.addEventListener('click', (e) => {
    if (topbarMoreEl.getAttribute('aria-expanded') === 'true' && !topbarMoreEl.contains(e.target)) {
      if (topbarToolsEl.contains(e.target) && !e.target.closest('button')) return;
      if (topbarToolsEl.contains(document.activeElement)) topbarMoreEl.focus();
      setTopbarMore(false);
    }
  });
  document.getElementById('btnThemeToggle').addEventListener('click', () => { progress.theme = progress.theme === 'dark' ? 'light' : 'dark'; saveProgress(); applyTheme(); });
  document.getElementById('btnSidebarToggle').addEventListener('click', () => { sidebarEl.classList.toggle('open'); backdropEl.classList.toggle('hidden'); });
  backdropEl.addEventListener('click', closeMobileSidebar);

  document.getElementById('btnExamQuick').addEventListener('click', openExamModal);
  document.querySelectorAll('[data-close="examModal"]').forEach((el) => el.addEventListener('click', () => examModal.classList.add('hidden')));
  document.querySelectorAll('#examCountSeg .seg-btn').forEach((b) => b.addEventListener('click', () => {
    examCfg.count = Number(b.dataset.val);
    document.querySelectorAll('#examCountSeg .seg-btn').forEach((x) => x.classList.toggle('active', x === b));
  }));
  document.querySelectorAll('#examTypeSeg .seg-btn').forEach((b) => b.addEventListener('click', () => {
    examCfg.type = b.dataset.val;
    document.querySelectorAll('#examTypeSeg .seg-btn').forEach((x) => x.classList.toggle('active', x === b));
  }));
  document.getElementById('btnStartExam').addEventListener('click', startExam);

  document.addEventListener('keydown', (e) => {
    if (e.defaultPrevented) return;
    if ((e.metaKey || e.ctrlKey) && !e.altKey && e.key.toLowerCase() === 'k') { e.preventDefault(); openSearchModal(); return; }
    if (e.metaKey || e.ctrlKey || e.altKey || e.isComposing) return;
    if (e.key === 'Escape') {
      if (topbarMoreEl.getAttribute('aria-expanded') === 'true') {
        setTopbarMore(false);
        topbarMoreEl.focus();
      }
      searchModal.classList.add('hidden');
      examModal.classList.add('hidden');
      syncModal.classList.add('hidden');
      if (state.view === 'mengti' && window.XiMengti) window.XiMengti.handleKeydown(e);
      return;
    }
    if (e.target.closest?.('input, textarea, select') || e.target.isContentEditable) return;
    if (topbarToolsEl.contains(e.target) && topbarMoreEl.getAttribute('aria-expanded') === 'true') return;
    if (!examModal.classList.contains('hidden') || !syncModal.classList.contains('hidden') || !searchModal.classList.contains('hidden')) return;

    if (state.view === 'mengti' && window.XiMengti) {
      window.XiMengti.handleKeydown(e);
      return;
    }

    if (['chapter', 'wrong', 'starred', 'a2only', 'multionly', 'judgeonly', 'sprint'].includes(state.view)) {
      const list = getCurrentList();
      const q = list[state.currentIdx];
      if (!q) return;
      const k = e.key.toUpperCase();
      if (LETTERS.includes(k) && LETTERS.indexOf(k) < q.options.length) handleSelectOption(q, k, { shortcut: true });
      else if (['1', '2', '3', '4', '5'].includes(e.key) && Number(e.key) <= q.options.length) handleSelectOption(q, LETTERS[Number(e.key) - 1], { shortcut: true });
      else if (k === 'S' && state.view !== 'sprint') toggleStar(q.id);
      else if (e.key === 'Enter' && !e.target.closest?.('button, summary, a[href]')) {
        if (q.type === 'MULTI' && !hasAnswered(q) && state.multiDraft.size > 0) submitMultiAnswer(q);
        else if (isXiTrainingView() || state.view === 'sprint') document.getElementById('btnNext')?.click();
        else gotoIdx(state.currentIdx + 1);
      } else if (e.key === 'ArrowRight') gotoIdx(state.currentIdx + 1);
      else if (e.key === 'ArrowLeft') gotoIdx(state.currentIdx - 1);
    }
  });

  applyTheme();
  if (curSubj().id === 'xi') openXiTraining(undefined, { persist: false });
  else render(true);
  window.finishReviewBoot?.();
})();
