(() => {
  'use strict';

  const STORAGE_KEY = 'pathophys_review_v1';
  const LETTERS = ['A', 'B', 'C', 'D', 'E'];

  const RAW = window.PATHOPHYS_DATA || { subjects: [] };
  const SUBJECTS = Array.isArray(RAW.subjects) && RAW.subjects.length
    ? RAW.subjects
    : [{ id: 'pathophys', name: '病理生理学', shortName: '病生', mark: '病', subtitle: '人卫第10版 · A1/A2 经典母题', chapters: RAW.chapters || [] }];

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

  function loadProgress() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        return {
          answers: parsed.answers || {},
          starred: parsed.starred || {},
          theme: parsed.theme || 'light',
          lastSubject: parsed.lastSubject || SUBJECTS[0].id,
          lastChapterBySubj: parsed.lastChapterBySubj || (parsed.lastChapter ? { pathophys: parsed.lastChapter } : {}),
          studyMode: parsed.studyMode || 'quiz',
          autoNext: !!parsed.autoNext,
        };
      }
    } catch {}
    return {
      answers: {},
      starred: {},
      theme: 'light',
      lastSubject: SUBJECTS[0].id,
      lastChapterBySubj: {},
      studyMode: 'quiz',
      autoNext: false,
    };
  }

  let progress = loadProgress();
  if (!SUBJECT_MAP[progress.lastSubject]) progress.lastSubject = SUBJECTS[0].id;

  function saveProgress() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(progress));
    } catch {}
  }

  const state = {
    subjectId: progress.lastSubject,
    view: 'dashboard', // dashboard | chapter | wrong | starred | a2only | search | exam
    chapterId: null,
    filterType: 'ALL',
    currentIdx: 0,
    showKeyPoints: true,
    searchQuery: '',
    exam: null,
  };

  function curSubj() {
    return SUBJECT_MAP[state.subjectId] || SUBJECTS[0];
  }

  // DOM refs
  const mainEl = document.getElementById('mainContent');
  const chapterNavEl = document.getElementById('chapterNav');
  const sidebarEl = document.getElementById('sidebar');
  const backdropEl = document.getElementById('sidebarBackdrop');
  const searchInput = document.getElementById('searchInput');
  const clearSearchBtn = document.getElementById('btnClearSearch');
  const toastEl = document.getElementById('toast');

  let toastTimer = null;
  function showToast(msg) {
    toastEl.textContent = msg;
    toastEl.classList.remove('hidden');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => toastEl.classList.add('hidden'), 2200);
  }

  function applyTheme() {
    document.documentElement.setAttribute('data-theme', progress.theme === 'dark' ? 'dark' : 'light');
    document.documentElement.setAttribute('data-subject', state.subjectId);
  }

  function esc(str) {
    return String(str ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function getStats(questions) {
    let done = 0;
    let correct = 0;
    let wrong = 0;
    questions.forEach((q) => {
      const rec = progress.answers[q.id];
      if (rec) {
        done++;
        if (rec.choice === q.answer) correct++;
        else wrong++;
      }
    });
    const acc = done ? Math.round((correct / done) * 100) : 0;
    return { total: questions.length, done, correct, wrong, acc };
  }

  function getWrongQuestions(subj = curSubj()) {
    return subj._allQuestions.filter((q) => {
      const rec = progress.answers[q.id];
      return rec && rec.choice !== q.answer;
    });
  }

  function getStarredQuestions(subj = curSubj()) {
    return subj._allQuestions.filter((q) => !!progress.starred[q.id]);
  }

  function getA2Questions(subj = curSubj()) {
    return subj._allQuestions.filter((q) => q.type === 'A2');
  }

  function getCurrentList() {
    const subj = curSubj();
    let list = [];
    if (state.view === 'chapter' && subj._chapterMap[state.chapterId]) {
      list = subj._chapterMap[state.chapterId].questions || [];
    } else if (state.view === 'wrong') {
      list = getWrongQuestions(subj);
    } else if (state.view === 'starred') {
      list = getStarredQuestions(subj);
    } else if (state.view === 'a2only') {
      list = getA2Questions(subj);
    }
    if (state.view === 'chapter') {
      if (state.filterType === 'A1') list = list.filter((q) => q.type === 'A1');
      else if (state.filterType === 'A2') list = list.filter((q) => q.type === 'A2');
      else if (state.filterType === 'UNDONE') list = list.filter((q) => !progress.answers[q.id]);
      else if (state.filterType === 'WRONG') list = list.filter((q) => progress.answers[q.id] && progress.answers[q.id].choice !== q.answer);
    }
    return list;
  }

  function closeMobileSidebar() {
    sidebarEl.classList.remove('open');
    backdropEl.classList.add('hidden');
  }

  function switchSubject(subjId) {
    if (!SUBJECT_MAP[subjId] || subjId === state.subjectId) return;
    if (state.exam && state.exam.timerId) clearInterval(state.exam.timerId);
    state.exam = null;
    state.subjectId = subjId;
    state.view = 'dashboard';
    state.chapterId = null;
    state.currentIdx = 0;
    state.searchQuery = '';
    searchInput.value = '';
    clearSearchBtn.classList.add('hidden');
    progress.lastSubject = subjId;
    saveProgress();
    applyTheme();
    render();
    closeMobileSidebar();
    showToast(`已切换至：${curSubj().name}`);
  }

  function renderSubjectSwitchers() {
    const subj = curSubj();
    document.getElementById('brandMark').textContent = subj.mark || '医';
    document.getElementById('brandTitle').textContent = subj.name;
    document.getElementById('brandSub').textContent = subj.subtitle || '';
    document.getElementById('chapterNavLabel').textContent = `${subj.chapters.length} 章精选目录`;
    document.getElementById('examModalTitle').textContent = `${subj.name} · 模拟抽考`;

    const html = SUBJECTS.map(
      (s) => `<button class="subj-pill ${s.id === state.subjectId ? 'active' : ''}" data-subj="${esc(s.id)}">${esc(s.name)}</button>`
    ).join('');

    const sw = document.getElementById('subjectSwitcher');
    const swm = document.getElementById('subjectSwitcherMobile');
    const msb = document.getElementById('mobileSubjectBar');
    [sw, swm, msb].forEach((el) => {
      if (!el) return;
      el.innerHTML = html;
      el.querySelectorAll('.subj-pill').forEach((b) => b.addEventListener('click', () => switchSubject(b.dataset.subj)));
    });
  }

  function updateSidebar() {
    const subj = curSubj();
    renderSubjectSwitchers();

    document.getElementById('badgeTotal').textContent = subj._allQuestions.length;
    document.getElementById('badgeWrong').textContent = getWrongQuestions(subj).length;
    document.getElementById('badgeStarred').textContent = getStarredQuestions(subj).length;
    document.getElementById('badgeA2').textContent = getA2Questions(subj).length;

    document.querySelectorAll('#globalNav .nav-item').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.view === state.view);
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
        openChapter(btn.dataset.ch);
        closeMobileSidebar();
      });
    });
  }

  function openChapter(chId, idx = 0, filterType = 'ALL') {
    if (state.exam && state.exam.timerId) clearInterval(state.exam.timerId);
    state.exam = null;
    state.view = 'chapter';
    state.chapterId = chId;
    state.filterType = filterType;
    state.currentIdx = idx;
    progress.lastChapterBySubj[state.subjectId] = chId;
    saveProgress();
    render();
  }

  function openCollection(viewName) {
    if (state.exam && state.exam.timerId) clearInterval(state.exam.timerId);
    state.exam = null;
    state.view = viewName;
    state.currentIdx = 0;
    render();
  }

  function renderDashboard() {
    const subj = curSubj();
    const st = getStats(subj._allQuestions);
    const pct = st.total ? Math.round((st.done / st.total) * 100) : 0;
    const a1Count = subj._allQuestions.filter((q) => q.type === 'A1').length;
    const a2Count = subj._allQuestions.length - a1Count;
    const lastChId = progress.lastChapterBySubj[subj.id];
    const resumeCh = lastChId && subj._chapterMap[lastChId] ? subj._chapterMap[lastChId] : subj.chapters[0];

    const otherSubj = SUBJECTS.find((s) => s.id !== subj.id);

    mainEl.innerHTML = `
      <section class="hero-card">
        <div class="hero-top">
          <div>
            <h1 class="hero-title">${esc(subj.name)} · 考前精选复习库</h1>
            <p class="hero-sub">全书 ${subj.chapters.length} 章精选母题，含 A1 概念题（${a1Count}题）+ A2 病例题（${a2Count}题），逐题医学核校并附核心考点解析。</p>
          </div>
          <div class="hero-actions">
            ${resumeCh ? `<button class="btn btn-primary" id="btnResume">继续学习：第${resumeCh.num}章</button>` : ''}
            <button class="btn btn-outline" id="btnDashRecite">背题速览模式</button>
            <button class="btn btn-outline" id="btnDashExam">模拟抽考</button>
            ${otherSubj ? `<button class="btn btn-outline" id="btnSwitchOther">切换：${esc(otherSubj.name)}</button>` : ''}
          </div>
        </div>
        <div class="stats-grid">
          <div class="stat-box">
            <div class="stat-val">${st.done} <span class="muted">/ ${st.total}</span></div>
            <div class="stat-label">已刷母题进度（${pct}%）</div>
          </div>
          <div class="stat-box">
            <div class="stat-val" style="color:var(--success)">${st.acc}%</div>
            <div class="stat-label">当前正确率（对 ${st.correct} 题）</div>
          </div>
          <div class="stat-box">
            <div class="stat-val" style="color:var(--danger)">${st.wrong}</div>
            <div class="stat-label">待消灭错题</div>
          </div>
          <div class="stat-box">
            <div class="stat-val" style="color:var(--warn)">${getStarredQuestions(subj).length}</div>
            <div class="stat-label">重点收藏题</div>
          </div>
        </div>
        <div class="progress-bar"><div class="progress-fill" style="width:${pct}%"></div></div>
      </section>

      <div class="section-head">
        <h2>${esc(subj.name)} · 全书 ${subj.chapters.length} 章入口</h2>
        <span class="muted">点击章节立即刷题 · 每章均含高频考点速记卡</span>
      </div>

      <section class="chapters-grid">
        ${subj.chapters
          .map((ch) => {
            const cst = getStats(ch.questions);
            const cpct = cst.total ? Math.round((cst.done / cst.total) * 100) : 0;
            const ca1 = ch.questions.filter((q) => q.type === 'A1').length;
            const ca2 = ch.questions.length - ca1;
            return `
              <article class="chapter-card" data-ch="${esc(ch.id)}">
                <div class="ch-card-head">
                  <span class="ch-num-pill">第 ${ch.num} 章</span>
                  <div class="ch-meta-pills">
                    <span>A1: ${ca1}</span>
                    ${ca2 > 0 ? `<span>A2: ${ca2}</span>` : ''}
                  </div>
                </div>
                <div>
                  <div class="ch-card-title">${esc(ch.title)}</div>
                  <p class="ch-card-sub">${esc(ch.subtitle || '')}</p>
                </div>
                <div class="progress-bar"><div class="progress-fill" style="width:${cpct}%"></div></div>
                <div class="ch-card-foot">
                  <span>已刷 ${cst.done}/${cst.total} 题</span>
                  <span>${cst.done ? `正确率 ${cst.acc}%` : '未开始'}</span>
                </div>
              </article>`;
          })
          .join('')}
      </section>
    `;

    document.getElementById('btnResume')?.addEventListener('click', () => {
      if (resumeCh) openChapter(resumeCh.id);
    });
    document.getElementById('btnDashRecite')?.addEventListener('click', () => {
      progress.studyMode = 'recite';
      saveProgress();
      if (resumeCh) openChapter(resumeCh.id);
    });
    document.getElementById('btnDashExam')?.addEventListener('click', openExamModal);
    document.getElementById('btnSwitchOther')?.addEventListener('click', () => {
      if (otherSubj) switchSubject(otherSubj.id);
    });

    mainEl.querySelectorAll('.chapter-card').forEach((card) => {
      card.addEventListener('click', () => openChapter(card.dataset.ch));
    });
  }

  function renderQuizView() {
    const subj = curSubj();
    const list = getCurrentList();
    const isChapter = state.view === 'chapter';
    const ch = isChapter ? subj._chapterMap[state.chapterId] : null;

    const titleMap = {
      chapter: ch ? `第 ${ch.num} 章 · ${ch.title}` : '',
      wrong: `${subj.name} · 错题本`,
      starred: `${subj.name} · 收藏夹`,
      a2only: `${subj.name} · A2 临床病例专项`,
    };
    const subMap = {
      chapter: ch ? ch.subtitle : '',
      wrong: '答错的题目会自动归入此处，重做答对后将自动移出',
      starred: '考前最后 10 分钟必看重点题',
      a2only: `精选 ${subj.name} 全书高频临床病例题`,
    };

    if (state.currentIdx >= list.length) state.currentIdx = Math.max(0, list.length - 1);
    const q = list[state.currentIdx];

    const keyPointsHtml =
      isChapter && ch && ch.keyPoints && ch.keyPoints.length
        ? `
      <section class="keypoints-card">
        <button class="keypoints-toggle" id="btnToggleKP">
          <span>本章高频考点速记（${ch.keyPoints.length} 条）</span>
          <span>${state.showKeyPoints ? '收起 ▲' : '展开 ▼'}</span>
        </button>
        <div class="keypoints-grid ${state.showKeyPoints ? '' : 'hidden'}">
          ${ch.keyPoints
            .map(
              (kp) => `
            <div class="kp-item">
              <div class="kp-title">${esc(kp.title)}</div>
              <div class="kp-detail">${esc(kp.detail)}</div>
            </div>`
            )
            .join('')}
        </div>
      </section>`
        : '';

    const filterHtml = isChapter
      ? `
      <div class="segmented" id="filterSeg">
        <button class="seg-btn ${state.filterType === 'ALL' ? 'active' : ''}" data-f="ALL">全部</button>
        <button class="seg-btn ${state.filterType === 'A1' ? 'active' : ''}" data-f="A1">A1</button>
        <button class="seg-btn ${state.filterType === 'A2' ? 'active' : ''}" data-f="A2">A2病例</button>
        <button class="seg-btn ${state.filterType === 'UNDONE' ? 'active' : ''}" data-f="UNDONE">未做</button>
        <button class="seg-btn ${state.filterType === 'WRONG' ? 'active' : ''}" data-f="WRONG">错题</button>
      </div>`
      : '';

    let bodyHtml = '';
    if (!q) {
      bodyHtml = `
        <div class="empty-state">
          <h3>当前筛选下没有题目</h3>
          <p class="muted">${state.view === 'wrong' ? '太棒了！错题本已经清空。' : '切换上方筛选条件或去其他章节看看吧。'}</p>
          <button class="btn btn-primary" id="btnBackDash">返回全书总览</button>
        </div>`;
    } else {
      const rec = progress.answers[q.id];
      const isRecite = progress.studyMode === 'recite';
      const revealed = isRecite || !!rec;
      const isCorrect = rec ? rec.choice === q.answer : false;
      const isStar = !!progress.starred[q.id];

      const optionsHtml = q.options
        .map((opt, i) => {
          const letter = LETTERS[i];
          let cls = 'option-btn';
          if (revealed) {
            if (letter === q.answer) cls += ' correct';
            else if (rec && rec.choice === letter) cls += ' wrong';
          }
          return `
            <button class="${cls}" data-letter="${letter}" ${revealed && !isRecite ? 'disabled' : ''}>
              <span class="option-key">${letter}</span>
              <span>${esc(opt)}</span>
            </button>`;
        })
        .join('');

      const expHtml = revealed
        ? `
        <div class="explanation-box ${rec && !isCorrect ? 'is-wrong' : ''}">
          <div class="exp-head">
            <span>${
              isRecite
                ? `正确答案：${q.answer}`
                : isCorrect
                ? `回答正确！答案：${q.answer}`
                : `回答错误 · 你选了 ${rec.choice}，正确答案：${q.answer}`
            }</span>
            ${rec && !isRecite ? `<button class="btn btn-ghost btn-xs" id="btnRedoOne">重做本题</button>` : ''}
          </div>
          <div class="exp-body">${esc(q.explanation || '暂无解析')}</div>
        </div>`
        : '';

      const sheetHtml = list
        .map((item, idx) => {
          const r = progress.answers[item.id];
          let cls = 'sheet-num';
          if (idx === state.currentIdx) cls += ' current';
          if (r) cls += r.choice === item.answer ? ' done-ok' : ' done-err';
          return `<button class="${cls}" data-idx="${idx}">${idx + 1}</button>`;
        })
        .join('');

      const nextCh = isChapter && ch ? subj.chapters.find((c) => c.num === ch.num + 1) : null;
      const pctBar = list.length ? Math.round(((state.currentIdx + 1) / list.length) * 100) : 0;

      bodyHtml = `
        <div class="quiz-layout">
          <article class="question-card" id="questionCard">
            <div class="q-top-bar"><div class="q-top-bar-fill" style="width:${pctBar}%"></div></div>
            <div class="q-meta">
              <div class="q-badges">
                <span class="badge ${q.type === 'A2' ? 'badge-a2' : 'badge-a1'}">${q.type}型题</span>
                <span class="badge badge-tag">${esc(q.tag || '高频考点')}</span>
                ${!isChapter ? `<span class="badge badge-tag">第${q._chapterNum}章 · ${esc(q._chapterTitle)}</span>` : ''}
                ${q.corrected ? `<span class="badge badge-fix" title="原题库答案存在错误，已按人卫第10版教材修正">已医学勘误</span>` : ''}
              </div>
              <div style="display:flex;align-items:center;gap:8px;">
                <span class="muted">${state.currentIdx + 1} / ${list.length}</span>
                <button class="btn btn-ghost btn-sm" id="btnStar" title="收藏题目 (S)">${isStar ? '★ 已收藏' : '☆ 收藏'}</button>
              </div>
            </div>

            <div class="q-stem">${esc(q.stem)}</div>
            <div class="options-list" id="optionsList">${optionsHtml}</div>
            ${expHtml}

            <div class="q-footer">
              <button class="btn btn-outline" id="btnPrev" ${state.currentIdx === 0 ? 'disabled' : ''}>← 上一题</button>
              <span class="shortcut-hint">A-E / 1-5 选答 · ←/→ 切题 · 手机左右滑切题</span>
              ${
                state.currentIdx >= list.length - 1 && nextCh
                  ? `<button class="btn btn-primary" id="btnNextChapter">下一章：第${nextCh.num}章 →</button>`
                  : `<button class="btn btn-primary" id="btnNext" ${state.currentIdx >= list.length - 1 ? 'disabled' : ''}>下一题 →</button>`
              }
            </div>
          </article>

          <aside class="sheet-card">
            <div class="sheet-title">
              <span>答题卡</span>
              ${isChapter ? `<button class="btn btn-ghost btn-xs" id="btnResetChapter">重置本章</button>` : ''}
            </div>
            <div class="sheet-grid" id="sheetGrid">${sheetHtml}</div>
          </aside>
        </div>`;
    }

    mainEl.innerHTML = `
      <div class="quiz-header">
        <div class="quiz-title-wrap">
          <h1>${esc(titleMap[state.view] || '')}</h1>
          <p>${esc(subMap[state.view] || '')}</p>
        </div>
        <div class="toolbar-controls">
          ${filterHtml}
          <button class="toggle-chip ${progress.autoNext ? 'on' : ''}" id="btnAutoNext" title="答对后自动滑入下一题">答对自动切题：${progress.autoNext ? '开' : '关'}</button>
          <div class="segmented" id="modeSeg">
            <button class="seg-btn ${progress.studyMode === 'quiz' ? 'active' : ''}" data-m="quiz">刷题模式</button>
            <button class="seg-btn ${progress.studyMode === 'recite' ? 'active' : ''}" data-m="recite">背题模式</button>
          </div>
        </div>
      </div>
      ${keyPointsHtml}
      ${bodyHtml}
    `;

    document.getElementById('btnToggleKP')?.addEventListener('click', () => {
      state.showKeyPoints = !state.showKeyPoints;
      renderQuizView();
    });

    document.querySelectorAll('#filterSeg .seg-btn').forEach((b) => {
      b.addEventListener('click', () => {
        state.filterType = b.dataset.f;
        state.currentIdx = 0;
        renderQuizView();
      });
    });

    document.getElementById('btnAutoNext')?.addEventListener('click', () => {
      progress.autoNext = !progress.autoNext;
      saveProgress();
      renderQuizView();
      showToast(progress.autoNext ? '已开启：答对自动切换下一题' : '已关闭自动切题');
    });

    document.querySelectorAll('#modeSeg .seg-btn').forEach((b) => {
      b.addEventListener('click', () => {
        progress.studyMode = b.dataset.m;
        saveProgress();
        renderQuizView();
      });
    });

    document.getElementById('btnBackDash')?.addEventListener('click', () => {
      state.view = 'dashboard';
      render();
    });

    if (q) {
      document.querySelectorAll('#optionsList .option-btn').forEach((btn) => {
        btn.addEventListener('click', () => handleSelectOption(q, btn.dataset.letter));
      });
      document.getElementById('btnStar')?.addEventListener('click', () => toggleStar(q.id));
      document.getElementById('btnRedoOne')?.addEventListener('click', () => {
        delete progress.answers[q.id];
        saveProgress();
        updateSidebar();
        renderQuizView();
      });
      document.getElementById('btnPrev')?.addEventListener('click', () => {
        if (state.currentIdx > 0) {
          state.currentIdx--;
          renderQuizView();
        }
      });
      document.getElementById('btnNext')?.addEventListener('click', () => {
        if (state.currentIdx < list.length - 1) {
          state.currentIdx++;
          renderQuizView();
        }
      });
      document.getElementById('btnNextChapter')?.addEventListener('click', () => {
        const nextCh = ch ? subj.chapters.find((c) => c.num === ch.num + 1) : null;
        if (nextCh) openChapter(nextCh.id);
      });
      // Touch swipe left/right on mobile question card
      const cardEl = document.getElementById('questionCard');
      if (cardEl) {
        let sx = 0, sy = 0;
        cardEl.addEventListener('touchstart', (e) => {
          sx = e.changedTouches[0].clientX;
          sy = e.changedTouches[0].clientY;
        }, { passive: true });
        cardEl.addEventListener('touchend', (e) => {
          const dx = e.changedTouches[0].clientX - sx;
          const dy = e.changedTouches[0].clientY - sy;
          if (Math.abs(dx) > 55 && Math.abs(dx) > Math.abs(dy) * 1.4) {
            if (dx < 0 && state.currentIdx < list.length - 1) { state.currentIdx++; renderQuizView(); }
            else if (dx > 0 && state.currentIdx > 0) { state.currentIdx--; renderQuizView(); }
          }
        }, { passive: true });
      }
      document.querySelectorAll('#sheetGrid .sheet-num').forEach((b) => {
        b.addEventListener('click', () => {
          state.currentIdx = Number(b.dataset.idx);
          renderQuizView();
        });
      });
      document.getElementById('btnResetChapter')?.addEventListener('click', () => {
        if (!ch) return;
        ch.questions.forEach((item) => delete progress.answers[item.id]);
        saveProgress();
        state.currentIdx = 0;
        updateSidebar();
        renderQuizView();
        showToast(`已重置第 ${ch.num} 章答题记录`);
      });
    }
  }

  let autoNextTimer = null;
  function handleSelectOption(q, letter) {
    if (progress.studyMode === 'recite') return;
    if (progress.answers[q.id]) return;
    progress.answers[q.id] = { choice: letter, ts: Date.now() };
    saveProgress();
    updateSidebar();
    renderQuizView();
    if (progress.autoNext && letter === q.answer) {
      clearTimeout(autoNextTimer);
      autoNextTimer = setTimeout(() => {
        const list = getCurrentList();
        if (['chapter', 'wrong', 'starred', 'a2only'].includes(state.view) && state.currentIdx < list.length - 1) {
          state.currentIdx++;
          renderQuizView();
        }
      }, 650);
    }
  }

  function toggleStar(qId) {
    if (progress.starred[qId]) delete progress.starred[qId];
    else progress.starred[qId] = true;
    saveProgress();
    updateSidebar();
    if (state.view === 'exam') renderExamView();
    else renderQuizView();
  }

  function highlight(text, kw) {
    const safe = esc(text);
    if (!kw) return safe;
    const escapedKw = kw.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    return safe.replace(new RegExp(escapedKw, 'gi'), (m) => `<mark>${m}</mark>`);
  }

  function renderSearchView() {
    const subj = curSubj();
    const kw = state.searchQuery.trim();
    const lower = kw.toLowerCase();
    const matched = subj._allQuestions.filter(
      (q) =>
        q.stem.toLowerCase().includes(lower) ||
        (q.tag || '').toLowerCase().includes(lower) ||
        (q.explanation || '').toLowerCase().includes(lower) ||
        q.options.some((o) => o.toLowerCase().includes(lower))
    );

    mainEl.innerHTML = `
      <div class="quiz-header">
        <div class="quiz-title-wrap">
          <h1>${esc(subj.name)}搜索：“${esc(kw)}”</h1>
          <p>在当前学科 ${subj._allQuestions.length} 道题中命中 ${matched.length} 题</p>
        </div>
        <button class="btn btn-outline" id="btnExitSearch">返回</button>
      </div>
      ${
        matched.length === 0
          ? `<div class="empty-state">未找到匹配题目，换个关键词或切换另一学科试试。</div>`
          : matched
              .map(
                (q) => `
            <div class="search-result-card" data-ch="${esc(q._chapterId)}" data-qid="${esc(q.id)}">
              <div class="q-badges" style="margin-bottom:6px;">
                <span class="badge ${q.type === 'A2' ? 'badge-a2' : 'badge-a1'}">${q.type}</span>
                <span class="badge badge-tag">第${q._chapterNum}章 · ${esc(q._chapterTitle)}</span>
                <span class="badge badge-tag">${highlight(q.tag || '', kw)}</span>
                <span class="badge badge-a1">答案：${q.answer}</span>
              </div>
              <div style="font-weight:600;margin-bottom:4px;">${highlight(q.stem, kw)}</div>
              <div class="muted">${highlight(q.explanation || '', kw)}</div>
            </div>`
              )
              .join('')
      }
    `;

    document.getElementById('btnExitSearch')?.addEventListener('click', () => {
      searchInput.value = '';
      clearSearchBtn.classList.add('hidden');
      state.searchQuery = '';
      state.view = 'dashboard';
      render();
    });

    mainEl.querySelectorAll('.search-result-card').forEach((card) => {
      card.addEventListener('click', () => {
        const ch = subj._chapterMap[card.dataset.ch];
        const idx = ch ? ch.questions.findIndex((x) => x.id === card.dataset.qid) : 0;
        openChapter(card.dataset.ch, Math.max(0, idx), 'ALL');
      });
    });
  }

  let examCfg = { count: 30, type: 'ALL' };
  const examModal = document.getElementById('examModal');

  function openExamModal() {
    examModal.classList.remove('hidden');
  }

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
    if (examCfg.type === 'A2') pool = pool.filter((q) => q.type === 'A2');
    else if (examCfg.type === 'UNSEEN') {
      const priority = pool.filter((q) => !progress.answers[q.id] || progress.answers[q.id].choice !== q.answer);
      pool = priority.length >= examCfg.count ? priority : [...shuffle(priority), ...shuffle(pool.filter((q) => !priority.includes(q)))];
    }
    if (!pool.length) {
      showToast('当前筛选条件下没有可抽取的题目');
      return;
    }

    const chosen = examCfg.type === 'UNSEEN' ? pool.slice(0, Math.min(examCfg.count, pool.length)) : shuffle(pool).slice(0, Math.min(examCfg.count, pool.length));
    if (state.exam && state.exam.timerId) clearInterval(state.exam.timerId);
    state.exam = {
      subjectName: subj.name,
      questions: chosen,
      answers: {},
      startedAt: Date.now(),
      elapsedSec: 0,
      submitted: false,
      timerId: null,
    };
    state.view = 'exam';
    state.currentIdx = 0;

    state.exam.timerId = setInterval(() => {
      if (!state.exam || state.exam.submitted) return;
      state.exam.elapsedSec = Math.floor((Date.now() - state.exam.startedAt) / 1000);
      const tEl = document.getElementById('examTimer');
      if (tEl) tEl.textContent = formatTime(state.exam.elapsedSec);
    }, 1000);

    render();
  }

  function formatTime(sec) {
    const m = String(Math.floor(sec / 60)).padStart(2, '0');
    const s = String(sec % 60).padStart(2, '0');
    return `${m}:${s}`;
  }

  function submitExam() {
    if (!state.exam) return;
    state.exam.submitted = true;
    clearInterval(state.exam.timerId);
    state.exam.questions.forEach((q) => {
      const choice = state.exam.answers[q.id];
      if (choice) {
        progress.answers[q.id] = { choice, ts: Date.now() };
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

    if (ex.submitted) {
      let correct = 0;
      const byCh = {};
      ex.questions.forEach((q) => {
        if (!byCh[q._chapterId]) byCh[q._chapterId] = { num: q._chapterNum, title: q._chapterTitle, total: 0, ok: 0 };
        byCh[q._chapterId].total++;
        if (ex.answers[q.id] === q.answer) {
          correct++;
          byCh[q._chapterId].ok++;
        }
      });
      const score = Math.round((correct / total) * 100);
      const chRows = Object.values(byCh).sort((a, b) => a.num - b.num);
      const q = ex.questions[state.currentIdx];
      const userChoice = ex.answers[q.id];
      const isOk = userChoice === q.answer;

      mainEl.innerHTML = `
        <section class="hero-card">
          <div class="hero-top">
            <div>
              <h1 class="hero-title">${esc(ex.subjectName)}模拟成绩：${score} 分（${correct} / ${total}）</h1>
              <p class="hero-sub">用时 ${formatTime(ex.elapsedSec)} · 错题已自动归入错题本，下方可逐题复盘。</p>
            </div>
            <div class="hero-actions">
              <button class="btn btn-primary" id="btnExamAgain">再考一套</button>
              <button class="btn btn-outline" id="btnExamHome">返回总览</button>
            </div>
          </div>
          <div style="margin-top:12px;">
            ${chRows
              .map((r) => {
                const p = Math.round((r.ok / r.total) * 100);
                return `
                <div class="report-bar-row">
                  <span>第${r.num}章 ${esc(r.title)}</span>
                  <div class="progress-bar" style="margin:0"><div class="progress-fill" style="width:${p}%"></div></div>
                  <span style="text-align:right;font-weight:700;">${r.ok}/${r.total}</span>
                </div>`;
              })
              .join('')}
          </div>
        </section>

        <div class="quiz-layout">
          <article class="question-card">
            <div class="q-meta">
              <div class="q-badges">
                <span class="badge ${q.type === 'A2' ? 'badge-a2' : 'badge-a1'}">${q.type}</span>
                <span class="badge badge-tag">第${q._chapterNum}章 · ${esc(q._chapterTitle)}</span>
                <span class="badge badge-tag">${esc(q.tag || '')}</span>
              </div>
              <span class="muted">复盘 ${state.currentIdx + 1} / ${total}</span>
            </div>
            <div class="q-stem">${esc(q.stem)}</div>
            <div class="options-list">
              ${q.options
                .map((opt, i) => {
                  const l = LETTERS[i];
                  let cls = 'option-btn';
                  if (l === q.answer) cls += ' correct';
                  else if (userChoice === l) cls += ' wrong';
                  return `<button class="${cls}" disabled><span class="option-key">${l}</span><span>${esc(opt)}</span></button>`;
                })
                .join('')}
            </div>
            <div class="explanation-box ${isOk ? '' : 'is-wrong'}">
              <div class="exp-head">${isOk ? `正确（${q.answer}）` : `错题 · 你选了 ${userChoice || '未作答'}，正确答案：${q.answer}`}</div>
              <div class="exp-body">${esc(q.explanation || '')}</div>
            </div>
            <div class="q-footer">
              <button class="btn btn-outline" id="btnExamPrev" ${state.currentIdx === 0 ? 'disabled' : ''}>← 上一题</button>
              <button class="btn btn-primary" id="btnExamNext" ${state.currentIdx >= total - 1 ? 'disabled' : ''}>下一题 →</button>
            </div>
          </article>
          <aside class="sheet-card">
            <div class="sheet-title"><span>复盘答题卡</span></div>
            <div class="sheet-grid" id="examSheet">
              ${ex.questions
                .map((item, idx) => {
                  const ok = ex.answers[item.id] === item.answer;
                  return `<button class="sheet-num ${idx === state.currentIdx ? 'current' : ''} ${ok ? 'done-ok' : 'done-err'}" data-idx="${idx}">${idx + 1}</button>`;
                })
                .join('')}
            </div>
          </aside>
        </div>
      `;

      document.getElementById('btnExamAgain')?.addEventListener('click', openExamModal);
      document.getElementById('btnExamHome')?.addEventListener('click', () => {
        state.exam = null;
        state.view = 'dashboard';
        render();
      });
      document.getElementById('btnExamPrev')?.addEventListener('click', () => {
        if (state.currentIdx > 0) { state.currentIdx--; renderExamView(); }
      });
      document.getElementById('btnExamNext')?.addEventListener('click', () => {
        if (state.currentIdx < total - 1) { state.currentIdx++; renderExamView(); }
      });
      document.querySelectorAll('#examSheet .sheet-num').forEach((b) => {
        b.addEventListener('click', () => { state.currentIdx = Number(b.dataset.idx); renderExamView(); });
      });
      return;
    }

    const q = ex.questions[state.currentIdx];
    const picked = ex.answers[q.id];

    mainEl.innerHTML = `
      <div class="quiz-header">
        <div class="quiz-title-wrap">
          <h1>${esc(ex.subjectName)} · 模拟抽考（已答 ${answeredCount}/${total}）</h1>
          <p>用时：<strong id="examTimer">${formatTime(ex.elapsedSec)}</strong> · 交卷后统一公布分数与解析</p>
        </div>
        <div class="toolbar-controls">
          <button class="btn btn-primary" id="btnSubmitExam">交卷评分</button>
        </div>
      </div>

      <div class="quiz-layout">
        <article class="question-card">
          <div class="q-meta">
            <div class="q-badges">
              <span class="badge ${q.type === 'A2' ? 'badge-a2' : 'badge-a1'}">${q.type}型题</span>
              <span class="badge badge-tag">第${q._chapterNum}章 · ${esc(q._chapterTitle)}</span>
            </div>
            <span class="muted">${state.currentIdx + 1} / ${total}</span>
          </div>
          <div class="q-stem">${esc(q.stem)}</div>
          <div class="options-list" id="examOptions">
            ${q.options
              .map((opt, i) => {
                const l = LETTERS[i];
                return `<button class="option-btn ${picked === l ? 'selected' : ''}" data-letter="${l}"><span class="option-key">${l}</span><span>${esc(opt)}</span></button>`;
              })
              .join('')}
          </div>
          <div class="q-footer">
            <button class="btn btn-outline" id="btnExamPrev" ${state.currentIdx === 0 ? 'disabled' : ''}>← 上一题</button>
            <button class="btn btn-primary" id="btnExamNext" ${state.currentIdx >= total - 1 ? 'disabled' : ''}>下一题 →</button>
          </div>
        </article>

        <aside class="sheet-card">
          <div class="sheet-title"><span>考卷答题卡</span></div>
          <div class="sheet-grid" id="examSheet">
            ${ex.questions
              .map((item, idx) => {
                const done = !!ex.answers[item.id];
                return `<button class="sheet-num ${idx === state.currentIdx ? 'current' : ''} ${done ? 'done-ans' : ''}" data-idx="${idx}">${idx + 1}</button>`;
              })
              .join('')}
          </div>
        </aside>
      </div>
    `;

    document.querySelectorAll('#examOptions .option-btn').forEach((b) => {
      b.addEventListener('click', () => {
        ex.answers[q.id] = b.dataset.letter;
        renderExamView();
      });
    });
    document.getElementById('btnExamPrev')?.addEventListener('click', () => {
      if (state.currentIdx > 0) { state.currentIdx--; renderExamView(); }
    });
    document.getElementById('btnExamNext')?.addEventListener('click', () => {
      if (state.currentIdx < total - 1) { state.currentIdx++; renderExamView(); }
    });
    document.querySelectorAll('#examSheet .sheet-num').forEach((b) => {
      b.addEventListener('click', () => { state.currentIdx = Number(b.dataset.idx); renderExamView(); });
    });
    document.getElementById('btnSubmitExam')?.addEventListener('click', () => {
      const unanswered = total - Object.keys(ex.answers).length;
      if (unanswered > 0 && !confirm(`还有 ${unanswered} 题未作答，确定现在交卷吗？`)) return;
      submitExam();
    });
  }

  function render() {
    updateSidebar();
    if (state.view === 'dashboard') renderDashboard();
    else if (state.view === 'search') renderSearchView();
    else if (state.view === 'exam') renderExamView();
    else renderQuizView();
    window.scrollTo({ top: 0, behavior: 'instant' });
  }

  document.getElementById('btnHome').addEventListener('click', () => {
    state.view = 'dashboard';
    render();
  });

  document.getElementById('btnThemeToggle').addEventListener('click', () => {
    progress.theme = progress.theme === 'dark' ? 'light' : 'dark';
    saveProgress();
    applyTheme();
  });

  document.getElementById('btnSidebarToggle').addEventListener('click', () => {
    sidebarEl.classList.toggle('open');
    backdropEl.classList.toggle('hidden');
  });
  backdropEl.addEventListener('click', closeMobileSidebar);

  document.querySelectorAll('#globalNav .nav-item').forEach((btn) => {
    btn.addEventListener('click', () => {
      const v = btn.dataset.view;
      if (v === 'dashboard') {
        state.view = 'dashboard';
        render();
      } else {
        openCollection(v);
      }
      closeMobileSidebar();
    });
  });

  searchInput.addEventListener('input', () => {
    const val = searchInput.value;
    clearSearchBtn.classList.toggle('hidden', !val);
    state.searchQuery = val;
    if (val.trim()) {
      state.view = 'search';
      render();
    } else if (state.view === 'search') {
      state.view = 'dashboard';
      render();
    }
  });

  clearSearchBtn.addEventListener('click', () => {
    searchInput.value = '';
    clearSearchBtn.classList.add('hidden');
    state.searchQuery = '';
    state.view = 'dashboard';
    render();
  });

  document.getElementById('btnExamQuick').addEventListener('click', openExamModal);
  document.querySelectorAll('[data-close="examModal"]').forEach((el) => {
    el.addEventListener('click', () => examModal.classList.add('hidden'));
  });
  document.querySelectorAll('#examCountSeg .seg-btn').forEach((b) => {
    b.addEventListener('click', () => {
      examCfg.count = Number(b.dataset.val);
      document.querySelectorAll('#examCountSeg .seg-btn').forEach((x) => x.classList.toggle('active', x === b));
    });
  });
  document.querySelectorAll('#examTypeSeg .seg-btn').forEach((b) => {
    b.addEventListener('click', () => {
      examCfg.type = b.dataset.val;
      document.querySelectorAll('#examTypeSeg .seg-btn').forEach((x) => x.classList.toggle('active', x === b));
    });
  });
  document.getElementById('btnStartExam').addEventListener('click', startExam);

  // Memory sync (one-click extract & import across browsers)
  const syncModal = document.getElementById('syncModal');
  const syncExportText = document.getElementById('syncExportText');
  const syncImportText = document.getElementById('syncImportText');
  const syncSummary = document.getElementById('syncSummary');
  let syncImportMode = 'merge';

  function encodeMemoryCode() {
    const compactAnswers = {};
    Object.entries(progress.answers || {}).forEach(([qid, rec]) => {
      if (rec && rec.choice) compactAnswers[qid] = rec.choice;
    });
    const compactStarred = Object.keys(progress.starred || {}).filter((k) => progress.starred[k]);
    const payload = { v: 1, a: compactAnswers, s: compactStarred };
    const json = JSON.stringify(payload);
    const bytes = new TextEncoder().encode(json);
    let bin = '';
    bytes.forEach((b) => (bin += String.fromCharCode(b)));
    return 'MED1:' + btoa(bin);
  }

  function decodeMemoryPayload(rawStr) {
    const text = (rawStr || '').trim();
    if (!text) throw new Error('EMPTY');
    if (text.startsWith('MED1:')) {
      const b64 = text.slice(5).replace(/\s+/g, '');
      const bin = atob(b64);
      const bytes = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
      const obj = JSON.parse(new TextDecoder().decode(bytes));
      const answers = {};
      Object.entries(obj.a || {}).forEach(([qid, choice]) => {
        if (choice) answers[qid] = { choice: String(choice).toUpperCase(), ts: Date.now() };
      });
      const starred = {};
      (obj.s || []).forEach((qid) => { starred[qid] = true; });
      return { answers, starred };
    }
    const obj = JSON.parse(text);
    const answers = {};
    Object.entries(obj.answers || obj.a || {}).forEach(([qid, rec]) => {
      const choice = typeof rec === 'string' ? rec : rec && rec.choice;
      if (choice) answers[qid] = { choice: String(choice).toUpperCase(), ts: (rec && rec.ts) || Date.now() };
    });
    const starred = {};
    if (Array.isArray(obj.s)) obj.s.forEach((qid) => (starred[qid] = true));
    else Object.entries(obj.starred || {}).forEach(([qid, v]) => { if (v) starred[qid] = true; });
    return { answers, starred };
  }

  function applyImportedMemory(decoded, mode) {
    if (mode === 'replace') {
      progress.answers = decoded.answers;
      progress.starred = decoded.starred;
    } else {
      progress.answers = { ...(progress.answers || {}), ...decoded.answers };
      progress.starred = { ...(progress.starred || {}), ...decoded.starred };
    }
    saveProgress();
    render();
    updateSyncSummary();
    const ansCnt = Object.keys(decoded.answers).length;
    const starCnt = Object.keys(decoded.starred).length;
    showToast(`记忆导入成功（${mode === 'replace' ? '覆盖' : '合并'}：${ansCnt} 道答题，${starCnt} 道收藏）`);
  }

  function updateSyncSummary() {
    if (!syncSummary) return;
    let totalDone = 0;
    let totalWrong = 0;
    const parts = SUBJECTS.map((s) => {
      const st = getStats(s._allQuestions);
      totalDone += st.done;
      totalWrong += st.wrong;
      return `<span><strong>${esc(s.name)}</strong> ${st.done}/${st.total}（错${st.wrong}）</span>`;
    });
    const totalStar = Object.keys(progress.starred || {}).filter((k) => progress.starred[k]).length;
    syncSummary.innerHTML = `<span>总已刷 <strong>${totalDone}</strong> 题 · 错题 <strong>${totalWrong}</strong> · 收藏 <strong>${totalStar}</strong></span>` + parts.join('');
  }

  function openSyncModal() {
    updateSyncSummary();
    syncExportText.value = encodeMemoryCode();
    syncImportText.value = '';
    syncModal.classList.remove('hidden');
  }

  document.getElementById('btnSyncOpen')?.addEventListener('click', openSyncModal);
  document.querySelectorAll('[data-close="syncModal"]').forEach((el) => {
    el.addEventListener('click', () => syncModal.classList.add('hidden'));
  });
  document.querySelectorAll('#syncModeSeg .seg-btn').forEach((b) => {
    b.addEventListener('click', () => {
      syncImportMode = b.dataset.val;
      document.querySelectorAll('#syncModeSeg .seg-btn').forEach((x) => x.classList.toggle('active', x === b));
    });
  });
  document.getElementById('btnExtractCopy')?.addEventListener('click', async () => {
    const code = encodeMemoryCode();
    syncExportText.value = code;
    syncExportText.select();
    try {
      await navigator.clipboard.writeText(code);
      showToast('已一键提取并复制记忆口令码！');
    } catch {
      document.execCommand('copy');
      showToast('已生成记忆口令码（可长按/Ctrl+C复制）');
    }
  });
  document.getElementById('btnDownloadJson')?.addEventListener('click', () => {
    document.getElementById('btnExportProgress').click();
  });
  document.getElementById('btnImportFromFile')?.addEventListener('click', () => {
    document.getElementById('fileImport').click();
  });
  document.getElementById('btnApplyImport')?.addEventListener('click', () => {
    try {
      const decoded = decodeMemoryPayload(syncImportText.value);
      applyImportedMemory(decoded, syncImportMode);
      syncModal.classList.add('hidden');
    } catch {
      showToast('导入失败：请检查粘贴的记忆口令码或 JSON 是否完整');
    }
  });

  document.getElementById('btnExportProgress').addEventListener('click', () => {
    const blob = new Blob([JSON.stringify(progress, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `医学复习记忆_${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
    showToast('已导出全部学科学习记忆文件');
  });

  const fileImport = document.getElementById('fileImport');
  document.getElementById('btnImportProgress').addEventListener('click', () => fileImport.click());
  fileImport.addEventListener('change', (e) => {
    const f = e.target.files[0];
    if (!f) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const decoded = decodeMemoryPayload(reader.result);
        applyImportedMemory(decoded, syncImportMode);
        syncModal?.classList.add('hidden');
      } catch {
        showToast('导入失败：文件格式无效');
      }
    };
    reader.readAsText(f);
    fileImport.value = '';
  });

  document.getElementById('btnResetAll').addEventListener('click', () => {
    const subj = curSubj();
    if (!confirm(`确定要清空【${subj.name}】的所有答题记录和收藏吗？（不影响其他学科）`)) return;
    subj._allQuestions.forEach((q) => {
      delete progress.answers[q.id];
      delete progress.starred[q.id];
    });
    saveProgress();
    render();
    showToast(`已清空【${subj.name}】进度`);
  });

  document.addEventListener('keydown', (e) => {
    if (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA') return;
    if (!examModal.classList.contains('hidden')) return;

    if (state.view === 'exam' && state.exam && !state.exam.submitted) {
      const q = state.exam.questions[state.currentIdx];
      if (!q) return;
      const k = e.key.toUpperCase();
      if (LETTERS.includes(k)) { state.exam.answers[q.id] = k; renderExamView(); }
      else if (['1', '2', '3', '4', '5'].includes(e.key)) { state.exam.answers[q.id] = LETTERS[Number(e.key) - 1]; renderExamView(); }
      else if (e.key === 'ArrowRight' || e.key === 'Enter') {
        if (state.currentIdx < state.exam.questions.length - 1) { state.currentIdx++; renderExamView(); }
      } else if (e.key === 'ArrowLeft') {
        if (state.currentIdx > 0) { state.currentIdx--; renderExamView(); }
      }
      return;
    }

    if (['chapter', 'wrong', 'starred', 'a2only'].includes(state.view)) {
      const list = getCurrentList();
      const q = list[state.currentIdx];
      if (!q) return;
      const k = e.key.toUpperCase();
      if (LETTERS.includes(k)) handleSelectOption(q, k);
      else if (['1', '2', '3', '4', '5'].includes(e.key)) handleSelectOption(q, LETTERS[Number(e.key) - 1]);
      else if (k === 'S') toggleStar(q.id);
      else if (e.key === 'ArrowRight' || e.key === 'Enter') {
        if (state.currentIdx < list.length - 1) { state.currentIdx++; renderQuizView(); }
      } else if (e.key === 'ArrowLeft') {
        if (state.currentIdx > 0) { state.currentIdx--; renderQuizView(); }
      }
    }
  });

  applyTheme();
  render();
})();
