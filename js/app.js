// ARSLANOĞLU Eğitim Sistemleri — Main Mobile App Controller
// ARSLANOĞLU YAZILIM & BİLİŞİM SİSTEMLERİ

(() => {
  const Store = window.ArslanogluStore;
  const Books = window.ArslanogluBooks;
  const AI = window.ArslanogluAI;
  const Cropper = window.ArslanogluCropper;
  const Paginator = window.ArslanogluPaginator;
  const QA = window.ArslanogluQA;
  const PdfExp = window.ArslanogluPdfExporter;
  const DocxExp = window.ArslanogluDocxExporter;

  const $ = (sel) => document.querySelector(sel);
  const $$ = (sel) => Array.from(document.querySelectorAll(sel));

  let uploadedPages = []; // { imageDataUrl, text? }[]
  let cropTargetQuestionId = null; // When cropping a diagram/graph directly onto an existing extracted question
  let stepScanPageIdx = 0;
  let stepMemoryQuestions = []; // Questions captured step-by-step in #modal-step-scan
  let stepCurrentDraft = null;
  let selectedBookId = null;
  let selectedBookFull = null;
  let manualImgDataUrl = '';
  let editImgDataUrl = '';
  let previewZoomMode = 'fit'; // 'fit' or number (0.4..1.4)
  let deferredInstallPrompt = null;
  let lastRenderedPageCount = 1;
  let lastQaReport = null;

  // ---------- UI Helpers ----------
  let toastTimer = null;
  function showToast(msg) {
    const el = $('#toast');
    el.textContent = msg;
    el.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => el.classList.remove('show'), 3200);
  }

  function showLoading(title, desc = 'ARSLANOĞLU Eğitim Sistemleri') {
    $('#loading-title').textContent = title;
    $('#loading-desc').textContent = desc;
    $('#loading-overlay').classList.add('open');
  }

  function hideLoading() {
    $('#loading-overlay').classList.remove('open');
  }

  function openModal(id) {
    $('#' + id).classList.add('open');
  }

  function closeModal(id) {
    $('#' + id).classList.remove('open');
  }

  function switchTab(tabId) {
    $$('.tab-panel').forEach((p) => p.classList.toggle('active', p.id === tabId));
    $$('.nav-tab').forEach((b) => b.classList.toggle('active', b.dataset.tab === tabId));
    if (tabId === 'tab-preview') {
      renderPreview();
      renderQaPanels(refreshQaSnapshot());
    }
    if (tabId === 'tab-export') {
      renderExportSummary();
      renderQaPanels(refreshQaSnapshot());
    }
    window.scrollTo({ top: 0, behavior: 'instant' });
  }

  function refreshQaSnapshot() {
    const snap = QA.inspectOnly(Store.getState());
    if (lastQaReport && lastQaReport.actionsLog) {
      snap.actionsLog = lastQaReport.actionsLog;
      snap.rounds = lastQaReport.rounds;
    }
    return snap;
  }

  // ---------- Render Functions ----------
  function renderStatusAndBadges() {
    const { questions } = Store.getState();
    const answered = questions.filter((q) => q.answer).length;

    $('#pill-q-count').textContent = `${questions.length} Soru`;
    $('#pill-ans-count').textContent = `${answered} Cevaplı`;
    $('#nav-q-badge').textContent = questions.length;
    $('#nav-q-badge').style.display = questions.length > 0 ? 'inline-flex' : 'none';

    const dot = $('#api-status-dot');
    const apiBadge = $('#pill-api-badge');
    dot.classList.add('ready');
    apiBadge.textContent = `🤖 AI: ${AI.getLastProvider() === 'Otomatik Yapay Zeka Ağı' ? 'Otomatik Hazır' : AI.getLastProvider()}`;
    apiBadge.className = 'pill success';
  }

  function renderPhotoQueue() {
    const wrap = $('#photo-queue-wrap');
    const grid = $('#photo-thumbs');
    if (!uploadedPages.length) {
      wrap.style.display = 'none';
      grid.innerHTML = '';
      return;
    }
    wrap.style.display = 'block';
    $('#photo-queue-label').textContent = `Yüklenen Soru Sayfaları (${uploadedPages.length})`;
    grid.innerHTML = uploadedPages
      .map(
        (page, i) => `<div class="photo-thumb">
          <img src="${page.imageDataUrl}" alt="Sayfa ${i + 1}">
          <div class="photo-thumb-actions">
            <button type="button" class="photo-thumb-btn" data-step-idx="${i}">🎯 Soru Soru</button>
            <button type="button" class="photo-thumb-btn del" data-del-photo="${i}">✕</button>
          </div>
        </div>`
      )
      .join('');
  }

  async function renderBookLibrary() {
    const container = $('#book-library-list');
    if (!container) return;
    try {
      const storageInfo = await Books.getStorageInfo();
      const bannerText = $('#book-storage-text');
      const openFolderBtn = $('#btn-book-open-folder');
      const nlmOpenFolderBtn = $('#btn-nlm-open-folder');
      if (bannerText) {
        bannerText.textContent = storageInfo.available
          ? `💾 Kalıcı Bilgisayar Hafızası Aktif — Tüm PDF'ler diske kaydedilir (${storageInfo.storageDir})`
          : '💾 Tarayıcı Kalıcı Hafızası (IndexedDB) Aktif';
      }
      if (openFolderBtn) openFolderBtn.style.display = storageInfo.available ? 'inline-flex' : 'none';
      if (nlmOpenFolderBtn) nlmOpenFolderBtn.style.display = storageInfo.available ? 'inline-flex' : 'none';

      const books = await Books.listBooks();

      // Mirror saved PDFs right inside the NotebookLM tab so teachers see their permanent library there too!
      const nlmPdfBox = $('#nlm-saved-pdfs');
      if (nlmPdfBox) {
        if (!books.length) {
          nlmPdfBox.innerHTML = 'Henüz hafızada kayıtlı PDF yok. <strong>"➕ PDF Yükle &amp; Sakla"</strong> ile ders kitabınızı ekleyin; kalıcı olarak saklanır.';
        } else {
          nlmPdfBox.innerHTML = books
            .map((b) => `<div>📘 <strong>${escHtml(b.title)}</strong> <span style="opacity:0.8;">(${b.pageCount} sayfa • ${(b.fileSize / (1024 * 1024)).toFixed(1)} MB)</span></div>`)
            .join('');
        }
      }

      if (!books.length) {
        container.innerHTML = '<div style="font-size:12.5px; color:var(--text-muted); text-align:center; padding:6px 0;">Henüz hafızaya kaydedilmiş ders kitabı yok. Yukarıdan bir PDF yükleyebilirsiniz.</div>';
        $('#book-selected-panel').style.display = 'none';
        return;
      }

      if (!selectedBookId || !books.some((b) => b.id === selectedBookId)) {
        selectedBookId = books[0].id;
        selectedBookFull = await Books.getBook(selectedBookId);
      }

      container.innerHTML = books
        .map((b) => {
          const mb = (b.fileSize / (1024 * 1024)).toFixed(1);
          const isSel = b.id === selectedBookId;
          return `<div class="book-item${isSel ? ' selected' : ''}" data-select-book="${b.id}">
            <div style="min-width:0;">
              <div class="book-title">📘 ${escHtml(b.title)}</div>
              <div class="book-meta">${b.pageCount} Sayfa • ${mb} MB • ${b.hasTextLayer ? 'Metin PDF' : 'Taranmış PDF'} • ${escHtml(b.addedAt || '')}</div>
            </div>
            <button type="button" class="btn btn-danger-outline btn-sm" data-del-book="${b.id}" style="flex-shrink:0;">Sil</button>
          </div>`;
        })
        .join('');

      if (selectedBookFull) {
        $('#book-selected-panel').style.display = 'block';
        $('#book-sel-title').textContent = `Seçili Kitap: ${selectedBookFull.title}`;
        $('#book-sel-pages').textContent = `${selectedBookFull.pageCount} Sayfa`;
        $('#book-start-page').max = selectedBookFull.pageCount;
        $('#book-end-page').max = selectedBookFull.pageCount;
        if (parseInt($('#book-end-page').value, 10) > selectedBookFull.pageCount) {
          $('#book-end-page').value = Math.min(5, selectedBookFull.pageCount);
        }
        // Populate supplementary PDF checkboxes when user has 2+ PDFs in memory
        const others = books.filter((b) => b.id !== selectedBookId);
        const extraWrap = $('#book-extra-sources-wrap');
        const extraList = $('#book-extra-sources-list');
        if (extraWrap && extraList) {
          if (others.length > 0) {
            extraWrap.style.display = 'block';
            extraList.innerHTML = others
              .map(
                (b) => `<label class="check-row" style="margin:0;">
                  <input type="checkbox" class="book-extra-cb" value="${b.id}" checked>
                  <span>📙 ${escHtml(b.title)} (${b.pageCount} sayfa)</span>
                </label>`
              )
              .join('');
          } else {
            extraWrap.style.display = 'none';
            extraList.innerHTML = '';
          }
        }
      }
    } catch (e) {
      container.innerHTML = `<div style="font-size:12px; color:var(--danger);">Kitaplık yüklenemedi: ${escHtml(e.message)}</div>`;
    }
  }

  async function renderAiChainStatus() {
    const listEl = $('#ai-chain-list');
    if (!listEl) return;
    const status = await AI.fetchServerStatus();
    const s = Store.getSettings();
    const clientKeyMap = {
      gemini: Boolean(s.geminiApiKey),
      claude: Boolean(s.claudeApiKey),
      openrouter: Boolean(s.openrouterApiKey),
      groq: Boolean(s.groqApiKey),
      openai: Boolean(s.openaiApiKey),
      'free-cloud': true
    };
    listEl.innerHTML = (status.providers || [])
      .map((p) => {
        const active = p.serverReady || clientKeyMap[p.id];
        return `<div class="ai-chain-row">
          <div>
            <strong>${p.priority}. ${escHtml(p.name)}</strong>
            <div style="font-size:11px; color:var(--text-muted);">${p.vision ? 'Metin + Fotoğraf/Görsel' : 'Sıfır Anahtarlı Ücretsiz Otomatik Yedek'}</div>
          </div>
          <span class="ai-chain-badge ${active ? 'on' : 'standby'}">${active ? 'Hazır' : 'Otomatik Yedek'}</span>
        </div>`;
      })
      .join('');
  }

  function renderOpticalAnswerKey() {
    const { meta, questions } = Store.getState();
    const grid = $('#ak-optical-grid');
    if (!questions.length) {
      grid.innerHTML = '<div style="grid-column:1/-1; color:var(--text-muted); font-size:13px; padding:8px 0;">Henüz soru yok.</div>';
      return;
    }
    const letters = meta.optionCount === 5 ? ['A', 'B', 'C', 'D', 'E'] : ['A', 'B', 'C', 'D'];
    grid.innerHTML = questions
      .map((q, idx) => {
        const qLetters = q.options && q.options.E ? ['A', 'B', 'C', 'D', 'E'] : letters;
        return `<div class="ak-row">
          <span class="ak-row-num">${idx + 1}.</span>
          <div class="ak-bubbles">
            ${qLetters
              .map(
                (l) => `<button type="button" class="ak-bubble${q.answer === l ? ' selected' : ''}" data-ak-idx="${idx}" data-ak-letter="${l}">${l}</button>`
              )
              .join('')}
          </div>
        </div>`;
      })
      .join('');
  }

  function escHtml(s) {
    return String(s || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function renderQuestionsList() {
    const { questions } = Store.getState();
    $('#q-list-heading').textContent = `📋 Soru Listesi (${questions.length})`;
    const container = $('#question-list-container');

    if (!questions.length) {
      container.innerHTML = `<div class="empty-state">
        <div style="font-size:34px;">📝</div>
        <h4>Henüz soru eklenmedi</h4>
        <p>Soru Ekle sekmesinden yapay zeka ile soru oluşturabilir veya fotoğraf yükleyebilirsiniz.</p>
      </div>`;
      return;
    }

    container.innerHTML = questions
      .map((q, idx) => {
        const optKeys = ['A', 'B', 'C', 'D', 'E'].filter((k) => q.options && q.options[k]);
        return `<div class="q-item">
          <div class="q-item-head">
            <div class="q-badge-group">
              <span class="q-num-badge">Soru ${idx + 1}</span>
              <span class="q-ans-badge${q.answer ? '' : ' empty'}">
                ${q.answer ? 'Cevap: ' + escHtml(q.answer) : 'Cevap Yok'}
              </span>
            </div>
            <div class="q-item-tools">
              <button type="button" class="mini-tool" data-move-up="${idx}" title="Yukarı Taşı">↑</button>
              <button type="button" class="mini-tool" data-move-down="${idx}" title="Aşağı Taşı">↓</button>
              <button type="button" class="mini-tool" data-edit-id="${q.id}" title="Düzenle">✎</button>
              <button type="button" class="mini-tool del" data-del-id="${q.id}" title="Sil">✕</button>
            </div>
          </div>
          ${q.passage ? `<div style="font-size:12.5px; color:#334155; background:#f8fafc; padding:6px 8px; border-left:3px solid var(--gold); border-radius:4px; margin-bottom:6px; white-space:pre-line;">${escHtml(q.passage)}</div>` : ''}
          ${q.imageDataUrl ? `<img class="q-item-img" src="${q.imageDataUrl}" alt="Soru ${idx + 1}">` : ''}
          ${
            q.sourcePageDataUrl
              ? `<div style="margin-bottom:6px;">
                  <button type="button" class="btn btn-outline btn-sm" data-crop-for-q="${q.id}">
                    ✂️ ${q.imageDataUrl ? 'Şekli/Grafiği Yeniden Kırp' : 'Fotoğraftan Şekil / Grafik Kırp & Ekle'}
                  </button>
                </div>`
              : ''
          }
          ${q.stem ? `<p class="q-item-stem">${escHtml(q.stem)}</p>` : ''}
          ${
            optKeys.length
              ? `<div class="q-item-opts">
                  ${optKeys
                    .map(
                      (k) => `<div class="q-item-opt${q.answer === k ? ' correct' : ''}">
                        <strong>${k})</strong> ${escHtml(q.options[k])}
                      </div>`
                    )
                    .join('')}
                </div>`
              : ''
          }
          ${
            q.conceptNote || q.solution
              ? `<div class="q-item-sol">
                  ${q.topicTag ? `<div style="font-weight:800; color:var(--obsidian); margin-bottom:3px;">📌 ${escHtml(q.topicTag)}</div>` : ''}
                  ${q.conceptNote ? `<div style="margin-bottom:4px;"><strong>Konu Notu:</strong> ${escHtml(q.conceptNote)}</div>` : ''}
                  ${q.solution ? `<div><strong>Çözüm:</strong> ${escHtml(q.solution)}</div>` : ''}
                </div>`
              : ''
          }
        </div>`;
      })
      .join('');
  }

  function syncMetaInputs() {
    const { meta } = Store.getState();
    $('#meta-title').value = meta.title || '';
    $('#meta-school').value = meta.schoolName || '';
    $('#meta-teacher').value = meta.teacherName || '';
    $('#meta-subject').value = meta.subject || '';
    $('#meta-level').value = meta.level || '';
    $('#meta-date').value = meta.date || '';
    $('#meta-fontsize').value = meta.fontSize || 'md';
    $('#meta-ak-placement').value = meta.answerKeyPlacement || 'backPage';
    $('#meta-student-bar').checked = Boolean(meta.showStudentBar);
    $('#meta-show-logo').checked = Boolean(meta.showLogo);
    $('#meta-watermark').checked = Boolean(meta.showWatermark);
    $('#meta-include-sol').checked = Boolean(meta.includeSolutions);
    $('#btn-reset-logo').style.display = meta.customLogoDataUrl ? 'inline-flex' : 'none';

    $$('#theme-swatches .swatch').forEach((b) =>
      b.classList.toggle('active', b.dataset.theme === (meta.theme || 'navy'))
    );
  }

  function renderPreview() {
    const state = Store.getState();
    const { htmlList, totalPages } = Paginator.renderSheetsHtml(state);
    lastRenderedPageCount = totalPages;

    const viewport = $('#preview-viewport');
    const availW = Math.max(260, viewport.clientWidth - 24);
    const scale = previewZoomMode === 'fit' ? Math.min(1, availW / Paginator.A4_WIDTH) : previewZoomMode;

    $('#preview-page-info').textContent = `Toplam ${totalPages} A4 Sayfa • İki Sütunlu Soru Bankası (${Math.round(scale * 100)}%)`;

    const scaledW = Math.round(Paginator.A4_WIDTH * scale);
    const scaledH = Math.round(Paginator.A4_HEIGHT * scale);

    viewport.innerHTML = htmlList
      .map(
        (sheetHtml) => `<div style="width:${scaledW}px; height:${scaledH}px; position:relative; flex-shrink:0;">
          <div class="a4-scale-wrap" style="width:${Paginator.A4_WIDTH}px; height:${Paginator.A4_HEIGHT}px; transform:scale(${scale}); transform-origin:top left;">
            ${sheetHtml}
          </div>
        </div>`
      )
      .join('');
  }

  function renderExportSummary() {
    const state = Store.getState();
    const { totalPages } = Paginator.renderSheetsHtml(state);
    lastRenderedPageCount = totalPages;
    const answered = state.questions.filter((q) => q.answer).length;

    $('#exp-stat-q').textContent = `${state.questions.length} Soru`;
    $('#exp-stat-ans').textContent = `${answered} Cevaplı`;
    $('#exp-stat-pages').textContent = `${totalPages} Sayfa (A4)`;

    renderArchiveList();
  }

  function renderArchiveList() {
    const archive = Store.getArchive();
    const container = $('#archive-list');
    if (!archive.length) {
      container.innerHTML = '<div style="font-size:13px; color:var(--text-muted); padding:8px 0;">Henüz kayıtlı çalışma kağıdı yok.</div>';
      return;
    }
    container.innerHTML = archive
      .map(
        (w) => `<div class="saved-item">
          <div style="min-width:0;">
            <div class="saved-item-title">${escHtml(w.name)}</div>
            <div class="saved-item-meta">${w.questionCount} Soru • ${escHtml(w.subject || '')} ${escHtml(w.level || '')} • ${escHtml(w.savedAt)}</div>
          </div>
          <div style="display:flex; gap:6px; flex-shrink:0;">
            <button type="button" class="btn btn-outline btn-sm" data-load-ws="${w.id}">Aç</button>
            <button type="button" class="btn btn-danger-outline btn-sm" data-del-ws="${w.id}">Sil</button>
          </div>
        </div>`
      )
      .join('');
  }

  function renderQaPanels(report) {
    const rep = report || lastQaReport || QA.inspectOnly(Store.getState());
    lastQaReport = rep;

    const statusMeta = {
      passed: {
        cls: 'passed',
        title: '✅ Kalite Kontrol Onaylı — Baskıya Hazır',
        sub: `PDF ve Word (.docx) uyumlu • ${rep.totalPages} A4 sayfa • 0 kayma, 0 eksik şık`
      },
      warning: {
        cls: 'warning',
        title: `⚠️ Kalite Kontrol: ${rep.warnings.length} İyileştirme Notu`,
        sub: `Kritik kayma yok • ${rep.totalPages} A4 sayfa • Son kontrol: ${rep.checkedAt || ''}`
      },
      error: {
        cls: 'error',
        title: `🛑 Kalite Kontrol: ${rep.errors.length} Hata / Kayma Tespit Edildi`,
        sub: 'Otomatik Düzelt ile onarabilir veya ilgili soruyu doğrudan düzenleyebilirsiniz.'
      },
      empty: {
        cls: 'warning',
        title: 'ℹ️ Denetim Bekleniyor',
        sub: 'Soru eklendiğinde otomatik kalite kontrol devreye girer.'
      }
    }[rep.status || 'passed'];

    const state = Store.getState();
    const issueHtml =
      rep.allIssues && rep.allIssues.length
        ? `<ul class="qa-issue-list">
            ${rep.allIssues
              .slice(0, 12)
              .map((iss) => {
                const qObj = iss.questionIndex !== undefined ? state.questions[iss.questionIndex] : null;
                const editBtn = qObj
                  ? `<button type="button" class="btn btn-outline btn-sm" data-qa-edit-id="${qObj.id}" style="flex-shrink:0;">Düzenle</button>`
                  : '';
                return `<li class="qa-issue-item ${iss.severity}">
                  <span>${escHtml(iss.message)}</span>
                  ${editBtn}
                </li>`;
              })
              .join('')}
          </ul>`
        : '';

    const logHtml =
      rep.actionsLog && rep.actionsLog.length
        ? `<ul class="qa-log-list">
            ${rep.actionsLog.map((line) => `<li class="qa-log-item">✓ ${escHtml(line)}</li>`).join('')}
          </ul>`
        : '';

    const inner = `<div class="qa-head">
        <div>
          <h3 class="qa-title">${statusMeta.title}</h3>
          <div class="qa-meta">${statusMeta.sub}${rep.rounds ? ` • ${rep.rounds} denetim turu` : ''}</div>
        </div>
        <button type="button" class="btn btn-outline btn-sm" data-run-qa="1" style="flex-shrink:0;">🔄 Denetle &amp; Düzelt</button>
      </div>
      ${issueHtml}
      ${logHtml}`;

    ['#qa-panel-preview', '#qa-panel-export'].forEach((sel) => {
      const el = $(sel);
      if (!el) return;
      el.className = `qa-card ${statusMeta.cls}`;
      el.innerHTML = inner;
    });
  }

  async function runAutoQaFlow({ silentOverlay = false, allowAiRepair = true, triggerLabel = 'Otomatik Kalite Kontrol' } = {}) {
    if (!silentOverlay) {
      showLoading(triggerLabel + '...', 'Sorular, şıklar ve A4 sayfa dağılımı denetleniyor');
    }
    try {
      const report = await QA.runFullVerificationLoop({
        allowAiRepair,
        onProgress: (msg) => {
          if (!silentOverlay) $('#loading-desc').textContent = msg;
        }
      });
      lastQaReport = report;
      renderAll();
      renderQaPanels(report);
      return report;
    } finally {
      if (!silentOverlay) hideLoading();
    }
  }

  async function ensureVerifiedBeforeExport(formatLabel) {
    const state = Store.getState();
    const quick = QA.inspectOnly(state);
    const hasFixableLayout = quick.allIssues.some(
      (i) => i.code === 'VERTICAL_OVERFLOW' || i.code === 'OPTION_CLIPPED' || i.code === 'ORPHAN_LAST_PAGE' || i.code === 'UNBALANCED_COLUMNS'
    );
    if (quick.errors.length > 0 || hasFixableLayout) {
      showLoading(`${formatLabel} öncesi otomatik denetim...`, 'Hata ve sayfa kaymaları düzeltiliyor');
      const report = await QA.runFullVerificationLoop({
        allowAiRepair: true,
        onProgress: (msg) => {
          $('#loading-desc').textContent = msg;
        }
      });
      lastQaReport = report;
      renderQaPanels(report);
      if (report.errors.length > 0) {
        hideLoading();
        const proceed = confirm(
          `Kalite kontrol ${report.errors.length} düzeltilmemiş hata tespit etti (ör. eksik şık). Yine de ${formatLabel} çıktısı almak ister misiniz?`
        );
        return proceed;
      }
    }
    return true;
  }

  function renderAll() {
    renderStatusAndBadges();
    renderOpticalAnswerKey();
    renderQuestionsList();
    syncMetaInputs();
    if ($('#tab-preview').classList.contains('active')) {
      renderPreview();
      renderQaPanels(refreshQaSnapshot());
    }
    if ($('#tab-export').classList.contains('active')) {
      renderExportSummary();
      renderQaPanels(refreshQaSnapshot());
    }
  }

  // ---------- Bulk Answer Key Parser ----------
  function parseBulkAnswerString(raw) {
    const text = String(raw || '').toUpperCase().trim();
    const map = {};
    // Pattern 1: numbered pairs like "1-A", "1. A", "1) B", "1:C"
    const numbered = [...text.matchAll(/(\d{1,3})\s*[-.):\s]\s*([A-E])\b/g)];
    if (numbered.length > 0) {
      numbered.forEach((m) => {
        map[parseInt(m[1], 10)] = m[2];
      });
      return map;
    }
    // Pattern 2: plain sequence like "A C D B A" or "ACDBA"
    const letters = text.match(/[A-E]/g) || [];
    letters.forEach((l, i) => {
      map[i + 1] = l;
    });
    return map;
  }

  // ---------- Event Listeners ----------
  function bindEvents() {
    // Bottom nav tabs
    $$('.nav-tab').forEach((btn) =>
      btn.addEventListener('click', () => switchTab(btn.dataset.tab))
    );

    // Sub-tabs in Tab 1
    $$('[data-subtab]').forEach((btn) =>
      btn.addEventListener('click', () => {
        const target = btn.dataset.subtab;
        $$('[data-subtab]').forEach((b) => b.classList.toggle('active', b === btn));
        ['mode-ai', 'mode-notebooklm', 'mode-book', 'mode-photo', 'mode-manual'].forEach((id) =>
          $('#' + id).classList.toggle('active', id === target)
        );
        if (target === 'mode-book') renderBookLibrary();
        if (target === 'mode-notebooklm') {
          refreshNotebookLmPrompt();
          renderBookLibrary();
        }
      })
    );

    // Sub-tabs in Answer Key card
    $$('[data-aksub]').forEach((btn) =>
      btn.addEventListener('click', () => {
        const target = btn.dataset.aksub;
        $$('[data-aksub]').forEach((b) => b.classList.toggle('active', b === btn));
        ['ak-optical', 'ak-upload'].forEach((id) =>
          $('#' + id).classList.toggle('active', id === target)
        );
      })
    );

    // Quick status badge -> open settings if no key
    $('#pill-api-badge').addEventListener('click', () => {
      openSettingsModal();
    });

    // Quick sample worksheet
    $('#btn-quick-sample').addEventListener('click', async () => {
      Store.loadSample();
      const rep = await runAutoQaFlow({ silentOverlay: true, allowAiRepair: false });
      showToast(`Örnek LGS testi yüklendi ve denetlendi (${rep.totalPages} A4 sayfa)!`);
    });

    // QA panel actions (Re-run QA & direct Edit Question link)
    document.addEventListener('click', async (e) => {
      const qaBtn = e.target.closest('[data-run-qa]');
      if (qaBtn) {
        const rep = await runAutoQaFlow({ triggerLabel: 'Otomatik Denetim & Düzeltme' });
        if (rep.status === 'passed') {
          showToast(`✅ Denetim onaylandı! ${rep.totalPages} sayfa baskıya hazır.`);
        } else if (rep.errors.length > 0) {
          showToast(`⚠️ ${rep.errors.length} hata manuel kontrol gerektiriyor.`);
        } else {
          showToast(`Denetim tamamlandı (${rep.warnings.length} not).`);
        }
        return;
      }
      const editQaBtn = e.target.closest('[data-qa-edit-id]');
      if (editQaBtn) {
        openEditQuestionModal(editQaBtn.dataset.qaEditId);
      }
    });

    // Settings Modal (Automatic Multi-AI Network + optional keys)
    function openSettingsModal() {
      const s = Store.getSettings();
      $('#set-api-key').value = s.geminiApiKey || '';
      $('#set-claude-key').value = s.claudeApiKey || '';
      $('#set-openrouter-key').value = s.openrouterApiKey || '';
      $('#set-groq-key').value = s.groqApiKey || '';
      $('#set-proxy-url').value = s.proxyUrl || '';
      renderAiChainStatus();
      openModal('modal-settings');
    }

    $('#btn-open-settings').addEventListener('click', openSettingsModal);

    $$('[data-close-modal]').forEach((btn) =>
      btn.addEventListener('click', () => closeModal(btn.dataset.closeModal))
    );

    $$('.modal-backdrop').forEach((bd) =>
      bd.addEventListener('click', (e) => {
        if (e.target === bd) bd.classList.remove('open');
      })
    );

    $('#btn-save-settings').addEventListener('click', () => {
      Store.updateSettings({
        geminiApiKey: $('#set-api-key').value.trim(),
        claudeApiKey: $('#set-claude-key').value.trim(),
        openrouterApiKey: $('#set-openrouter-key').value.trim(),
        groqApiKey: $('#set-groq-key').value.trim(),
        proxyUrl: $('#set-proxy-url').value.trim()
      });
      renderAiChainStatus();
      showToast('İsteğe bağlı ayarlar kaydedildi.');
    });

    $('#btn-test-api').addEventListener('click', async () => {
      showLoading('Otomatik Yapay Zeka Ağı test ediliyor...', '1. Gemini → 2. Claude → Ücretsiz Bulut AI');
      try {
        const res = await AI.testConnection((m) => { $('#loading-desc').textContent = m; });
        renderStatusAndBadges();
        showToast(`✅ Bağlantı başarılı: ${res.provider}`);
      } catch (err) {
        alert(err.message);
      } finally {
        hideLoading();
      }
    });

    // ---------- 1A: AI Question Generation (Zero-Key Auto Failover) ----------
    $('#btn-ai-generate').addEventListener('click', async () => {
      const subject = $('#ai-subject').value.trim() || 'Genel';
      const topic = $('#ai-topic').value.trim();
      const level = $('#ai-level').value;
      const optionCount = parseInt($('#ai-options').value, 10) || 4;
      const difficulty = $('#ai-difficulty').value;
      const count = Math.max(1, Math.min(25, parseInt($('#ai-count').value, 10) || 6));
      const extraNotes = $('#ai-notes').value.trim();
      const includeAnswers = $('#ai-include-answers').checked;
      const replace = $('#ai-append-mode').value === 'replace';

      if (!topic) {
        showToast('Lütfen önce bir konu veya kazanım yazın.');
        $('#ai-topic').focus();
        return;
      }

      showLoading('Sorular hazırlanıyor...', `${subject} • ${topic} (${count} soru)`);
      try {
        const { questions: list, provider } = await AI.generateQuestions({
          subject,
          topic,
          level,
          optionCount,
          difficulty,
          count,
          extraNotes,
          includeAnswers,
          onStatus: (m) => { $('#loading-desc').textContent = m; }
        });

        if (replace) Store.clearQuestions();
        Store.updateMeta({
          subject,
          level,
          optionCount,
          compactLevel: 0,
          balanceLastPage: true,
          title: `${topic} Çalışma Kağıdı`
        });
        Store.addQuestions(list);
        // Automatic QA & self-healing loop immediately after AI question generation
        $('#loading-title').textContent = 'Otomatik Kalite Kontrol Çalışıyor...';
        const qaRep = await QA.runFullVerificationLoop({
          allowAiRepair: true,
          onProgress: (msg) => { $('#loading-desc').textContent = msg; }
        });
        lastQaReport = qaRep;
        renderStatusAndBadges();
        showToast(`✅ ${Store.getState().questions.length} soru hazırlandı (${provider})!`);
        switchTab('tab-preview');
        renderQaPanels(qaRep);
      } catch (err) {
        alert(err.message);
      } finally {
        hideLoading();
      }
    });

    // ---------- 1B: Textbook PDF Library & Generate Questions from Book ----------
    $('#book-dropzone').addEventListener('click', () => $('#input-book-pdf').click());
    $('#input-book-pdf').addEventListener('change', async (e) => {
      const file = e.target.files?.[0];
      e.target.value = '';
      if (!file) return;
      showLoading('Ders kitabı PDF hafızaya alınıyor...', file.name);
      try {
        const record = await Books.addBookFromFile(
          file,
          {
            title: file.name.replace(/\.pdf$/i, ''),
            subject: Store.getState().meta.subject || '',
            level: Store.getState().meta.level || ''
          },
          (msg) => { $('#loading-desc').textContent = msg; }
        );
        selectedBookId = record.id;
        selectedBookFull = record;
        $('#book-start-page').value = 1;
        $('#book-end-page').value = Math.min(5, record.pageCount);
        $('#book-search-hits').innerHTML = '';
        await renderBookLibrary();
        showToast(`📚 "${record.title}" (${record.pageCount} sayfa) uygulama hafızasına kaydedildi!`);
      } catch (err) {
        alert('PDF okunamadı: ' + err.message);
      } finally {
        hideLoading();
      }
    });

    $('#book-library-list').addEventListener('click', async (e) => {
      const delBtn = e.target.closest('[data-del-book]');
      if (delBtn) {
        e.stopPropagation();
        const id = delBtn.dataset.delBook;
        if (confirm('Bu ders kitabı uygulama hafızasından silinsin mi?')) {
          await Books.deleteBook(id);
          if (selectedBookId === id) {
            selectedBookId = null;
            selectedBookFull = null;
          }
          await renderBookLibrary();
          showToast('Kitap hafızadan silindi.');
        }
        return;
      }
      const item = e.target.closest('[data-select-book]');
      if (item) {
        selectedBookId = item.dataset.selectBook;
        selectedBookFull = await Books.getBook(selectedBookId);
        $('#book-start-page').value = 1;
        $('#book-end-page').value = Math.min(5, selectedBookFull?.pageCount || 1);
        $('#book-search-hits').innerHTML = '';
        await renderBookLibrary();
      }
    });

    $('#btn-book-search').addEventListener('click', () => {
      const q = $('#book-search-input').value.trim();
      const hitsEl = $('#book-search-hits');
      if (!selectedBookFull || !q) {
        hitsEl.innerHTML = '';
        return;
      }
      const hits = Books.searchInBook(selectedBookFull, q);
      if (!hits.length) {
        hitsEl.innerHTML = '<div style="font-size:12px; color:var(--text-muted); padding:4px;">Eşleşen sayfa bulunamadı.</div>';
        return;
      }
      hitsEl.innerHTML = hits
        .map(
          (h) => `<button type="button" class="book-hit" data-hit-page="${h.page}">
            <strong style="color:var(--obsidian);">Sayfa ${h.page}:</strong> ${escHtml(h.snippet)}...
          </button>`
        )
        .join('');
    });

    $('#book-search-hits').addEventListener('click', (e) => {
      const btn = e.target.closest('[data-hit-page]');
      if (!btn || !selectedBookFull) return;
      const p = parseInt(btn.dataset.hitPage, 10);
      $('#book-start-page').value = p;
      $('#book-end-page').value = Math.min(selectedBookFull.pageCount, p + 2);
      showToast(`Sayfa ${p}–${Math.min(selectedBookFull.pageCount, p + 2)} aralığı seçildi.`);
    });

    $('#btn-book-generate').addEventListener('click', async () => {
      if (!selectedBookFull) {
        showToast('Önce hafızadan bir ders kitabı PDF seçin.');
        return;
      }
      const startPage = parseInt($('#book-start-page').value, 10) || 1;
      const endPage = parseInt($('#book-end-page').value, 10) || startPage;
      const count = Math.max(1, Math.min(20, parseInt($('#book-q-count').value, 10) || 6));
      const optionCount = parseInt($('#book-q-options').value, 10) || 4;
      const difficulty = $('#book-q-difficulty').value;
      const focusTopic = $('#book-focus-topic').value.trim();
      const lgsTactics = $('#book-lgs-tactics') ? $('#book-lgs-tactics').checked : true;
      const includeAnswers = $('#book-include-answers').checked;
      const replace = $('#book-append-mode').value === 'replace';

      showLoading('Ders kitabı ve yardımcı kaynaklar taranıyor...', `${selectedBookFull.title} • Sayfa ${startPage}-${endPage}`);
      try {
        const range = await Books.extractRangeContent(selectedBookFull, startPage, endPage, (m) => {
          $('#loading-desc').textContent = m;
        });

        // Gather matching excerpts from selected supplementary PDFs (yardımcı kaynaklar)
        let extraSourcesText = '';
        const checkedExtraIds = $$('.book-extra-cb:checked').map((cb) => cb.value);
        if (checkedExtraIds.length) {
          const searchTerm = focusTopic || $('#book-search-input')?.value?.trim() || '';
          const extraChunks = [];
          for (const exId of checkedExtraIds) {
            const exBook = await Books.getBook(exId);
            if (!exBook) continue;
            let exText = '';
            if (searchTerm && exBook.hasTextLayer) {
              const hits = Books.searchInBook(exBook, searchTerm).slice(0, 3);
              for (const h of hits) {
                const txt = (exBook.pagesText?.[h.page - 1] || '').trim();
                if (txt) exText += `[${exBook.title} - S.${h.page}]\n${txt.slice(0, 1500)}\n`;
              }
            }
            if (!exText && Array.isArray(exBook.pagesText) && exBook.pagesText.length) {
              exText = exBook.pagesText
                .slice(0, 3)
                .map((t, i) => `[${exBook.title} - S.${i + 1}]\n${(t || '').slice(0, 1200)}`)
                .join('\n');
            }
            if (exText.trim()) extraChunks.push(exText.trim());
          }
          extraSourcesText = extraChunks.join('\n\n');
        }

        const { questions: list, provider } = await AI.generateQuestionsFromTextbook({
          bookTitle: selectedBookFull.title,
          subject: selectedBookFull.subject || Store.getState().meta.subject,
          level: selectedBookFull.level || Store.getState().meta.level,
          startPage: range.startPage,
          endPage: range.endPage,
          textContent: range.text,
          extraSourcesText,
          lgsTactics,
          pageImages: range.images,
          optionCount,
          difficulty,
          count,
          focusTopic,
          includeAnswers,
          onStatus: (m) => { $('#loading-desc').textContent = m; }
        });

        if (replace) Store.clearQuestions();
        Store.updateMeta({
          optionCount,
          compactLevel: 0,
          balanceLastPage: true,
          title: `${selectedBookFull.title} (S. ${range.startPage}-${range.endPage})`
        });
        Store.addQuestions(list);

        $('#loading-title').textContent = 'Otomatik Kalite Kontrol Çalışıyor...';
        const qaRep = await QA.runFullVerificationLoop({
          allowAiRepair: true,
          onProgress: (m) => { $('#loading-desc').textContent = m; }
        });
        lastQaReport = qaRep;
        renderStatusAndBadges();
        showToast(`✅ Kitaptan ${list.length} soru hazırlandı (${provider})!`);
        switchTab('tab-preview');
        renderQaPanels(qaRep);
      } catch (err) {
        alert(err.message);
      } finally {
        hideLoading();
      }
    });

    // ---------- 1N: Google NotebookLM LGS Bridge ----------
    function getNotebookLmPromptText() {
      return AI.buildNotebookLmPrompt({
        subject: $('#nlm-subject')?.value?.trim() || 'Türkçe',
        level: $('#nlm-level')?.value || '8. Sınıf (LGS)',
        topic: $('#nlm-topic')?.value?.trim() || '',
        count: Math.max(1, Math.min(25, parseInt($('#nlm-count')?.value, 10) || 8)),
        optionCount: parseInt($('#nlm-options')?.value, 10) || 4,
        tactics: {
          meb: $('#nlm-tac-meb')?.checked !== false,
          premise: $('#nlm-tac-premise')?.checked !== false,
          multi: $('#nlm-tac-multi')?.checked !== false,
          notes: $('#nlm-tac-notes')?.checked !== false
        }
      });
    }

    function refreshNotebookLmPrompt() {
      const pre = $('#nlm-prompt-preview');
      if (pre) pre.textContent = getNotebookLmPromptText();
    }

    const savedNlmUrl = localStorage.getItem('arslanoglu_nlm_url') || '';
    if ($('#nlm-notebook-url') && savedNlmUrl) {
      $('#nlm-notebook-url').value = savedNlmUrl;
    }
    ['#nlm-subject', '#nlm-level', '#nlm-topic', '#nlm-count', '#nlm-options', '#nlm-tac-meb', '#nlm-tac-premise', '#nlm-tac-multi', '#nlm-tac-notes'].forEach((sel) => {
      const el = $(sel);
      if (el) {
        el.addEventListener('input', refreshNotebookLmPrompt);
        el.addEventListener('change', refreshNotebookLmPrompt);
      }
    });
    if ($('#nlm-notebook-url')) {
      $('#nlm-notebook-url').addEventListener('change', (e) => {
        localStorage.setItem('arslanoglu_nlm_url', e.target.value.trim());
      });
    }
    refreshNotebookLmPrompt();

    async function copyTextToClipboard(text) {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        try {
          await navigator.clipboard.writeText(text);
          return true;
        } catch (_) {}
      }
      const ta = document.createElement('textarea');
      ta.value = text;
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      const ok = document.execCommand('copy');
      document.body.removeChild(ta);
      return ok;
    }

    if ($('#btn-book-open-folder')) {
      $('#btn-book-open-folder').addEventListener('click', () => Books.openStorageFolder());
    }
    if ($('#btn-nlm-open-folder')) {
      $('#btn-nlm-open-folder').addEventListener('click', () => Books.openStorageFolder());
    }
    if ($('#btn-nlm-add-pdf')) {
      $('#btn-nlm-add-pdf').addEventListener('click', () => $('#input-book-pdf').click());
    }

    if ($('#btn-nlm-copy-only')) {
      $('#btn-nlm-copy-only').addEventListener('click', async () => {
        const promptText = getNotebookLmPromptText();
        refreshNotebookLmPrompt();
        await copyTextToClipboard(promptText);
        showToast('✅ LGS NotebookLM komutu panoya kopyalandı! Defterinize yapıştırabilirsiniz.');
      });
    }

    if ($('#btn-nlm-copy-open')) {
      $('#btn-nlm-copy-open').addEventListener('click', async () => {
        const promptText = getNotebookLmPromptText();
        refreshNotebookLmPrompt();
        await copyTextToClipboard(promptText);
        const customUrl = ($('#nlm-notebook-url')?.value || '').trim();
        if (customUrl) localStorage.setItem('arslanoglu_nlm_url', customUrl);
        const targetUrl = /^https:\/\/notebooklm\.google\.com\//i.test(customUrl)
          ? customUrl
          : 'https://notebooklm.google.com/';
        window.open(targetUrl, '_blank', 'noopener,noreferrer');
        showToast('✅ LGS komutu kopyalandı & NotebookLM açıldı! Yapıştırıp gelen soruları buraya aktarın.');
      });
    }

    if ($('#btn-nlm-parse')) {
      $('#btn-nlm-parse').addEventListener('click', async () => {
        const raw = ($('#nlm-paste-input')?.value || '').trim();
        if (!raw) {
          showToast('Önce NotebookLM cevabını metin kutusuna yapıştırın.');
          return;
        }
        const optionCount = parseInt($('#nlm-options')?.value, 10) || 4;
        const replace = ($('#nlm-append-mode')?.value || 'replace') === 'replace';
        const subject = ($('#nlm-subject')?.value || '').trim();
        const level = $('#nlm-level')?.value || '8. Sınıf (LGS)';
        const topic = ($('#nlm-topic')?.value || '').trim();

        const parsed = AI.parseNotebookLmOutput(raw, optionCount);
        if (!parsed.length) {
          alert('Yapıştırılan metinden çoktan seçmeli soru ayrıştırılamadı. NotebookLM\'ye yukarıdaki hazır komutu verdiğinizden emin olun.');
          return;
        }

        showLoading('NotebookLM soruları ARSLANOĞLU A4 taslağına işleniyor...', `${parsed.length} soru ayıklandı, atıf numaraları temizlendi`);
        try {
          if (replace) Store.clearQuestions();
          Store.updateMeta({
            subject: subject || Store.getState().meta.subject,
            level,
            optionCount,
            compactLevel: 0,
            balanceLastPage: true,
            includeSolutions: parsed.some((q) => q.solution || q.conceptNote),
            title: topic ? `${subject} — ${topic}` : `${subject} LGS Çalışma Kağıdı`
          });
          Store.addQuestions(parsed);
          $('#nlm-paste-input').value = '';

          const qaRep = await QA.runFullVerificationLoop({
            allowAiRepair: false,
            onProgress: (m) => { $('#loading-desc').textContent = m; }
          });
          lastQaReport = qaRep;
          renderStatusAndBadges();
          showToast(`✅ NotebookLM'den ${parsed.length} soru ARSLANOĞLU A4 taslağına aktarıldı!`);
          switchTab('tab-preview');
          renderQaPanels(qaRep);
        } finally {
          hideLoading();
        }
      });
    }

    // ---------- 1C: Multi-Question Photo / Test PDF Bulk Extraction ----------
    async function handleIncomingPhotoFiles(files) {
      if (!files || !files.length) return;
      showLoading('Soru sayfaları hazırlanıyor...');
      try {
        for (const f of Array.from(files)) {
          const dataUrl = await AI.compressImageFile(f, 1650, 0.88);
          uploadedPages.push({ imageDataUrl: dataUrl, text: '' });
        }
        renderPhotoQueue();
        showToast(`${files.length} soru sayfası eklendi.`);
      } catch (err) {
        alert(err.message);
      } finally {
        hideLoading();
      }
    }

    $('#photo-dropzone').addEventListener('click', () => $('#input-photo-gallery').click());
    $('#btn-photo-camera').addEventListener('click', () => $('#input-photo-camera').click());
    $('#btn-photo-gallery').addEventListener('click', () => $('#input-photo-gallery').click());
    $('#btn-photo-pdf').addEventListener('click', () => $('#input-photo-pdf').click());

    $('#input-photo-camera').addEventListener('change', (e) => {
      handleIncomingPhotoFiles(e.target.files);
      e.target.value = '';
    });
    $('#input-photo-gallery').addEventListener('change', (e) => {
      handleIncomingPhotoFiles(e.target.files);
      e.target.value = '';
    });
    $('#input-photo-pdf').addEventListener('change', async (e) => {
      const f = e.target.files?.[0];
      e.target.value = '';
      if (!f) return;
      showLoading('Soru PDF sayfaları ayrıştırılıyor...', f.name);
      try {
        const { pages } = await Books.extractTestPdfPages(f, 12, (m) => { $('#loading-desc').textContent = m; });
        uploadedPages.push(...pages.map((p) => ({ imageDataUrl: p.imageDataUrl, text: p.text })));
        renderPhotoQueue();
        showToast(`📄 PDF'ten ${pages.length} soru sayfası sıraya eklendi.`);
      } catch (err) {
        alert('Soru PDF okunamadı: ' + err.message);
      } finally {
        hideLoading();
      }
    });

    $('#btn-clear-photos').addEventListener('click', () => {
      uploadedPages = [];
      renderPhotoQueue();
    });

    // ---------- Step-by-Step Interactive Question Scanner Wizard ----------
    function renderStepMemory() {
      $('#step-memory-pill').textContent = `Hafızada: ${stepMemoryQuestions.length} Soru`;
      $('#btn-step-finish').disabled = stepMemoryQuestions.length === 0;
      const listEl = $('#step-memory-list');
      if (!stepMemoryQuestions.length) {
        listEl.innerHTML = '<div style="color:var(--text-muted); text-align:center; padding:4px;">Henüz soru alınmadı. Yukarıda 1. soruyu çerçeveleyip "✨ Bu Soruyu Oku"ya dokunun.</div>';
        return;
      }
      listEl.innerHTML = stepMemoryQuestions
        .map((q, i) => {
          const preview = (q.stem || q.passage || 'Görsel Soru').slice(0, 72);
          return `<div style="display:flex; align-items:center; justify-content:space-between; gap:6px; padding:5px 8px; background:#f8fafc; border:1px solid var(--border); border-radius:7px; margin-bottom:4px;">
            <span><strong>${i + 1}.</strong> ${escHtml(preview)}${preview.length >= 72 ? '...' : ''}</span>
            <button type="button" class="mini-tool del" data-step-del="${i}" style="width:24px;height:24px;">✕</button>
          </div>`;
        })
        .join('');
    }

    async function mountStepScanPage(idx) {
      stepScanPageIdx = Math.max(0, Math.min(uploadedPages.length - 1, idx));
      const nav = $('#step-page-nav');
      if (uploadedPages.length > 1) {
        nav.style.display = 'flex';
        $('#step-page-indicator').textContent = `Sayfa ${stepScanPageIdx + 1} / ${uploadedPages.length}`;
      } else {
        nav.style.display = 'none';
      }
      $('#step-draft-box').style.display = 'none';
      stepCurrentDraft = null;
      await Cropper.mount($('#step-crop-canvas'), uploadedPages[stepScanPageIdx].imageDataUrl);
    }

    async function openStepScanWizard(startIdx = 0) {
      if (!uploadedPages.length) {
        showToast('Önce en az bir soru sayfası fotoğrafı veya PDF yükleyin.');
        return;
      }
      stepMemoryQuestions = [];
      stepCurrentDraft = null;
      renderStepMemory();
      openModal('modal-step-scan');
      await mountStepScanPage(startIdx);
    }

    $('#btn-open-step-wizard').addEventListener('click', () => openStepScanWizard(0));
    $('#btn-step-prev-page').addEventListener('click', () => mountStepScanPage(stepScanPageIdx - 1));
    $('#btn-step-next-page').addEventListener('click', () => mountStepScanPage(stepScanPageIdx + 1));

    $('#btn-step-read-one').addEventListener('click', async () => {
      const croppedUrl = Cropper.getCroppedDataUrl();
      if (!croppedUrl) return;
      const optionCount = parseInt($('#photo-options').value, 10) || 4;
      showLoading(`Soru ${stepMemoryQuestions.length + 1} okunuyor...`, 'Tek soru yüksek netlikte satır satır analiz ediliyor');
      try {
        const { question, provider } = await AI.extractSingleQuestionFromCrop({
          croppedDataUrl: croppedUrl,
          sourcePageDataUrl: uploadedPages[stepScanPageIdx]?.imageDataUrl || croppedUrl,
          optionCount,
          onStatus: (m) => { $('#loading-desc').textContent = m; }
        });
        stepCurrentDraft = question;
        $('#step-d-passage').value = question.passage || '';
        $('#step-d-stem').value = question.stem || '';
        $('#step-d-a').value = question.options?.A || '';
        $('#step-d-b').value = question.options?.B || '';
        $('#step-d-c').value = question.options?.C || '';
        $('#step-d-d').value = question.options?.D || '';
        const hasE = optionCount === 5 || Boolean(question.options?.E);
        $('#step-d-e-wrap').style.display = hasE ? 'block' : 'none';
        $('#step-d-e').value = question.options?.E || '';
        const figWrap = $('#step-d-fig-wrap');
        const figImg = $('#step-d-fig-preview');
        if (figWrap && figImg) {
          if (question.imageDataUrl) {
            figImg.src = question.imageDataUrl;
            figWrap.style.display = 'block';
          } else {
            figImg.src = '';
            figWrap.style.display = 'none';
          }
        }
        $('#step-draft-box').style.display = 'block';
        renderStatusAndBadges();
        showToast(`✅ Soru okundu (${provider}) — kontrol edip Hafızaya Al'a basın.`);
      } catch (err) {
        alert(err.message);
      } finally {
        hideLoading();
      }
    });

    $('#btn-step-discard-draft').addEventListener('click', () => {
      stepCurrentDraft = null;
      $('#step-draft-box').style.display = 'none';
    });

    $('#btn-step-save-to-memory').addEventListener('click', () => {
      const options = {
        A: $('#step-d-a').value.trim(),
        B: $('#step-d-b').value.trim(),
        C: $('#step-d-c').value.trim(),
        D: $('#step-d-d').value.trim()
      };
      const optE = $('#step-d-e').value.trim();
      if (optE) options.E = optE;

      stepMemoryQuestions.push({
        ...(stepCurrentDraft || {}),
        passage: $('#step-d-passage').value.trim(),
        stem: $('#step-d-stem').value.trim(),
        options,
        sourcePageDataUrl: uploadedPages[stepScanPageIdx]?.imageDataUrl || ''
      });
      stepCurrentDraft = null;
      $('#step-draft-box').style.display = 'none';
      renderStepMemory();
      showToast(`💾 ${stepMemoryQuestions.length}. soru hafızaya alındı! Şimdi sıradaki soruyu seçebilirsiniz.`);
    });

    $('#btn-step-add-visual').addEventListener('click', async () => {
      let croppedUrl = Cropper.getCroppedDataUrl();
      if (!croppedUrl) return;
      if ($('#step-whiten')?.checked) {
        showLoading('Kağıt beyazlatılıyor...', 'Gölge ve sarı ton temizleniyor');
        try {
          croppedUrl = await AI.whitenImage(croppedUrl, 'color');
        } finally {
          hideLoading();
        }
      }
      stepMemoryQuestions.push({
        passage: '',
        stem: '',
        imageDataUrl: croppedUrl,
        hasVisual: true,
        sourcePageDataUrl: uploadedPages[stepScanPageIdx]?.imageDataUrl || '',
        options: { A: '', B: '', C: '', D: '' },
        answer: '',
        solution: ''
      });
      renderStepMemory();
      showToast(`🖼️ ${stepMemoryQuestions.length}. soru temizlenmiş birebir görsel olarak hafızaya alındı!`);
    });

    $('#step-memory-list').addEventListener('click', (e) => {
      const del = e.target.closest('[data-step-del]');
      if (!del) return;
      stepMemoryQuestions.splice(parseInt(del.dataset.stepDel, 10), 1);
      renderStepMemory();
    });

    $('#btn-step-finish').addEventListener('click', async () => {
      if (!stepMemoryQuestions.length) return;
      const optionCount = parseInt($('#photo-options').value, 10) || 4;
      const includeAnswers = $('#photo-solve-answers').checked;
      const replace = $('#photo-append-mode').value === 'replace';

      closeModal('modal-step-scan');
      showLoading('Çalışma kağıdı tasarlanıyor...', `${stepMemoryQuestions.length} soru yerleştiriliyor`);
      try {
        if (replace) Store.clearQuestions();
        Store.updateMeta({ optionCount, compactLevel: 0, balanceLastPage: true });
        Store.addQuestions(stepMemoryQuestions);
        const totalAdded = stepMemoryQuestions.length;
        stepMemoryQuestions = [];
        uploadedPages = [];
        renderPhotoQueue();

        if (includeAnswers) {
          $('#loading-title').textContent = 'Konu Anlatımlı Cevap Anahtarı Hazırlanıyor...';
          const curQs = Store.getState().questions;
          const ak = await AI.generateAnswerKey({
            questions: curQs,
            includeSolutions: true,
            onStatus: (m) => { $('#loading-desc').textContent = m; }
          });
          Store.applyBulkAnswers(ak.answers || []);
          Store.updateMeta({ includeSolutions: true });
        }

        $('#loading-title').textContent = 'Otomatik Kalite Kontrol & A4 Tasarım...';
        const qaRep = await QA.runFullVerificationLoop({
          allowAiRepair: true,
          onProgress: (m) => { $('#loading-desc').textContent = m; }
        });
        lastQaReport = qaRep;
        renderStatusAndBadges();
        showToast(`✅ ${totalAdded} soru sırayla hafızaya alınıp yeniden tasarlandı!`);
        switchTab('tab-preview');
        renderQaPanels(qaRep);
      } catch (err) {
        alert(err.message);
      } finally {
        hideLoading();
      }
    });

    $('#photo-thumbs').addEventListener('click', async (e) => {
      const delBtn = e.target.closest('[data-del-photo]');
      if (delBtn) {
        uploadedPages.splice(parseInt(delBtn.dataset.delPhoto, 10), 1);
        renderPhotoQueue();
        return;
      }
      const stepBtn = e.target.closest('[data-step-idx]');
      if (stepBtn) {
        await openStepScanWizard(parseInt(stepBtn.dataset.stepIdx, 10));
        return;
      }
      const cropBtn = e.target.closest('[data-crop-idx]');
      if (cropBtn) {
        const idx = parseInt(cropBtn.dataset.cropIdx, 10);
        const page = uploadedPages[idx];
        if (!page) return;
        cropTargetQuestionId = null;
        $('#crop-answer').value = '';
        $('#btn-crop-confirm').textContent = '➕ Kırpılan Görseli Soru Olarak Ekle';
        openModal('modal-crop');
        await Cropper.mount($('#crop-canvas'), page.imageDataUrl);
      }
    });

    $('#btn-crop-all').addEventListener('click', () => Cropper.selectAll());

    $('#btn-crop-confirm').addEventListener('click', async () => {
      let croppedUrl = Cropper.getCroppedDataUrl();
      if (!croppedUrl) return;
      if ($('#crop-whiten')?.checked) {
        showLoading('Kağıt beyazlatılıyor...', 'Gölge ve sarı kağıt tonu temizleniyor');
        try {
          croppedUrl = await AI.whitenImage(croppedUrl, 'color');
        } finally {
          hideLoading();
        }
      }
      if (cropTargetQuestionId) {
        Store.updateQuestion(cropTargetQuestionId, { imageDataUrl: croppedUrl, hasVisual: true });
        cropTargetQuestionId = null;
        closeModal('modal-crop');
        showToast('✅ Kırpılan ve beyazlatılan şekil/grafik soruya eklendi!');
        return;
      }
      Store.addQuestions([
        {
          passage: '',
          stem: '',
          imageDataUrl: croppedUrl,
          options: { A: '', B: '', C: '', D: '' },
          answer: $('#crop-answer').value || '',
          solution: ''
        }
      ]);
      closeModal('modal-crop');
      showToast('✅ Kırpılan görsel temizlenip soru olarak eklendi!');
    });

    $('#btn-photo-extract').addEventListener('click', async () => {
      if (!uploadedPages.length) {
        showToast('Önce en az bir soru sayfası fotoğrafı veya PDF yükleyin.');
        return;
      }

      const layoutMode = $('#photo-layout-mode')?.value || 'single-col';
      const optionCount = parseInt($('#photo-options').value, 10) || 4;
      const includeAnswers = $('#photo-solve-answers').checked;
      const replace = $('#photo-append-mode').value === 'replace';

      showLoading('Sayfa soru soru bölünüp hafızaya alınıyor...', `${uploadedPages.length} sayfa yatay boşluklara göre parçalara ayrılıyor`);
      try {
        if (replace) Store.clearQuestions();
        Store.updateMeta({ optionCount, compactLevel: 0, balanceLastPage: true });

        let streamedCount = 0;
        const { questions: extracted, provider } = await AI.extractBulkQuestionsFromPages({
          pages: uploadedPages,
          optionCount,
          includeAnswers,
          layoutMode,
          onQuestionReady: (q, idx) => {
            streamedCount = idx;
            $('#loading-title').textContent = `${idx}. Soru Hafızaya Alındı ✓`;
          },
          onStatus: (m) => { $('#loading-desc').textContent = m; }
        });
        Store.addQuestions(extracted);
        uploadedPages = [];
        renderPhotoQueue();

        $('#loading-title').textContent = 'Otomatik Kalite Kontrol & Yeniden Dizayn...';
        const qaRep = await QA.runFullVerificationLoop({
          allowAiRepair: true,
          onProgress: (msg) => { $('#loading-desc').textContent = msg; }
        });
        lastQaReport = qaRep;
        renderStatusAndBadges();
        showToast(`✅ ${extracted.length} soru sırayla hafızaya alınıp yeniden tasarlandı (${provider})!`);
        switchTab('tab-preview');
        renderQaPanels(qaRep);
      } catch (err) {
        alert(err.message);
      } finally {
        hideLoading();
      }
    });

    // ---------- 1D: Manual Question Add ----------
    $('#btn-m-img').addEventListener('click', () => $('#input-m-img').click());
    $('#input-m-img').addEventListener('change', async (e) => {
      const f = e.target.files?.[0];
      if (!f) return;
      manualImgDataUrl = await AI.compressImageFile(f, 1000, 0.86);
      $('#m-img-preview').src = manualImgDataUrl;
      $('#m-img-preview').style.display = 'block';
      $('#btn-m-img-clear').style.display = 'inline-flex';
      e.target.value = '';
    });
    $('#btn-m-img-clear').addEventListener('click', () => {
      manualImgDataUrl = '';
      $('#m-img-preview').style.display = 'none';
      $('#btn-m-img-clear').style.display = 'none';
    });

    $('#btn-manual-add').addEventListener('click', () => {
      const stem = $('#m-stem').value.trim();
      const passage = $('#m-passage').value.trim();
      if (!stem && !manualImgDataUrl) {
        showToast('Lütfen en azından soru kökü veya soru görseli girin.');
        return;
      }
      const options = {
        A: $('#m-opt-a').value.trim(),
        B: $('#m-opt-b').value.trim(),
        C: $('#m-opt-c').value.trim(),
        D: $('#m-opt-d').value.trim()
      };
      const optE = $('#m-opt-e').value.trim();
      if (optE) options.E = optE;

      Store.addQuestions([
        {
          passage,
          stem,
          imageDataUrl: manualImgDataUrl,
          options,
          answer: $('#m-answer').value,
          solution: $('#m-solution').value.trim()
        }
      ]);

      // Reset form
      ['#m-passage', '#m-stem', '#m-opt-a', '#m-opt-b', '#m-opt-c', '#m-opt-d', '#m-opt-e', '#m-solution'].forEach(
        (sel) => ($(sel).value = '')
      );
      $('#m-answer').value = '';
      manualImgDataUrl = '';
      $('#m-img-preview').style.display = 'none';
      $('#btn-m-img-clear').style.display = 'none';
      runAutoQaFlow({ silentOverlay: true, allowAiRepair: false }).then((rep) => {
        showToast(
          rep.errors.length
            ? `Soru eklendi — ⚠️ ${rep.errors.length} eksik/hata tespit edildi!`
            : '✅ Soru listeye eklendi ve otomatik denetlendi!'
        );
      });
    });

    // ---------- TAB 2: Answer Key & Question List Actions ----------
    $('#btn-ai-answer-key').addEventListener('click', async () => {
      const { questions } = Store.getState();
      if (!questions.length) {
        showToast('Önce soru ekleyin.');
        return;
      }

      const includeSolutions = $('#ak-ai-with-solutions').checked;
      showLoading('Cevap anahtarı hazırlanıyor...', `${questions.length} soru yapay zeka ağı tarafından çözülüyor`);
      try {
        const { answers, provider } = await AI.generateAnswerKey({
          questions,
          includeSolutions,
          onStatus: (m) => { $('#loading-desc').textContent = m; }
        });
        Store.applyBulkAnswers(answers);
        if (includeSolutions) {
          Store.updateMeta({ includeSolutions: true });
        }
        $('#loading-title').textContent = 'Sayfa & Cevap Anahtarı Denetleniyor...';
        const qaRep = await QA.runFullVerificationLoop({
          allowAiRepair: false,
          onProgress: (msg) => { $('#loading-desc').textContent = msg; }
        });
        lastQaReport = qaRep;
        renderStatusAndBadges();
        renderQaPanels(qaRep);
        showToast(`✅ ${answers.length} sorunun cevap anahtarı hazırlandı (${provider})!`);
      } catch (err) {
        alert(err.message);
      } finally {
        hideLoading();
      }
    });

    $('#ak-optical-grid').addEventListener('click', (e) => {
      const btn = e.target.closest('.ak-bubble');
      if (!btn) return;
      const idx = parseInt(btn.dataset.akIdx, 10);
      const letter = btn.dataset.akLetter;
      const current = Store.getState().questions[idx]?.answer;
      Store.setAnswer(idx, current === letter ? '' : letter);
    });

    $('#btn-ak-apply-bulk').addEventListener('click', () => {
      const raw = $('#ak-bulk-text').value.trim();
      if (!raw) {
        showToast('Lütfen cevap anahtarı metnini yazın (ör. 1-A 2-C 3-D).');
        return;
      }
      const map = parseBulkAnswerString(raw);
      const count = Object.keys(map).length;
      if (!count) {
        showToast('Geçerli şık (A-E) bulunamadı.');
        return;
      }
      Store.applyBulkAnswers(map);
      $('#ak-bulk-text').value = '';
      showToast(`✅ ${count} sorunun cevabı işlendi!`);
    });

    $('#btn-ak-photo').addEventListener('click', () => $('#input-ak-photo').click());
    $('#input-ak-photo').addEventListener('change', async (e) => {
      const f = e.target.files?.[0];
      e.target.value = '';
      if (!f) return;
      showLoading('Cevap anahtarı fotoğrafı okunuyor...');
      try {
        const dataUrl = await AI.compressImageFile(f, 1400, 0.88);
        const { answers: list, provider } = await AI.extractAnswerKeyFromImage({
          imageDataUrl: dataUrl,
          questionCount: Store.getState().questions.length,
          onStatus: (m) => { $('#loading-desc').textContent = m; }
        });
        Store.applyBulkAnswers(list);
        renderStatusAndBadges();
        showToast(`✅ Fotoğraftan ${list.length} cevap aktarıldı (${provider})!`);
      } catch (err) {
        alert(err.message);
      } finally {
        hideLoading();
      }
    });

    $('#btn-ak-clear').addEventListener('click', () => {
      if (confirm('Tüm cevap anahtarı seçimleri temizlensin mi?')) {
        Store.clearAnswers();
        showToast('Cevap anahtarı temizlendi.');
      }
    });

    $('#btn-clear-all-q').addEventListener('click', () => {
      if (!Store.getState().questions.length) return;
      if (confirm('Çalışma kağıdındaki TÜM sorular silinsin mi?')) {
        Store.clearQuestions();
        showToast('Tüm sorular temizlendi.');
      }
    });

    function openEditQuestionModal(qId) {
      const q = Store.getState().questions.find((x) => x.id === qId);
      if (!q) return;
      $('#edit-q-id').value = q.id;
      $('#edit-passage').value = q.passage || '';
      $('#edit-stem').value = q.stem || '';
      $('#edit-opt-a').value = q.options?.A || '';
      $('#edit-opt-b').value = q.options?.B || '';
      $('#edit-opt-c').value = q.options?.C || '';
      $('#edit-opt-d').value = q.options?.D || '';
      $('#edit-opt-e').value = q.options?.E || '';
      $('#edit-answer').value = q.answer || '';
      $('#edit-topic-tag').value = q.topicTag || '';
      $('#edit-concept-note').value = q.conceptNote || '';
      $('#edit-solution').value = q.solution || '';
      editImgDataUrl = q.imageDataUrl || '';
      $('#edit-img-preview').src = editImgDataUrl;
      $('#edit-img-preview').style.display = editImgDataUrl ? 'block' : 'none';
      $('#btn-edit-img-clear').style.display = editImgDataUrl ? 'inline-flex' : 'none';
      openModal('modal-edit-q');
    }

    // Question list item actions
    $('#question-list-container').addEventListener('click', async (e) => {
      const cropForQ = e.target.closest('[data-crop-for-q]');
      if (cropForQ) {
        const q = Store.getState().questions.find((x) => x.id === cropForQ.dataset.cropForQ);
        if (q && q.sourcePageDataUrl) {
          cropTargetQuestionId = q.id;
          $('#btn-crop-confirm').textContent = '✅ Kırpılan Şekli / Grafiği Bu Soruya Ekle';
          openModal('modal-crop');
          await Cropper.mount($('#crop-canvas'), q.sourcePageDataUrl);
        }
        return;
      }

      const up = e.target.closest('[data-move-up]');
      if (up) return Store.moveQuestion(parseInt(up.dataset.moveUp, 10), -1);

      const down = e.target.closest('[data-move-down]');
      if (down) return Store.moveQuestion(parseInt(down.dataset.moveDown, 10), 1);

      const del = e.target.closest('[data-del-id]');
      if (del) {
        Store.deleteQuestion(del.dataset.delId);
        showToast('Soru silindi.');
        return;
      }

      const edit = e.target.closest('[data-edit-id]');
      if (edit) {
        openEditQuestionModal(edit.dataset.editId);
      }
    });

    $('#btn-edit-img').addEventListener('click', () => $('#input-edit-img').click());
    $('#input-edit-img').addEventListener('change', async (e) => {
      const f = e.target.files?.[0];
      if (!f) return;
      editImgDataUrl = await AI.compressImageFile(f, 1000, 0.86);
      $('#edit-img-preview').src = editImgDataUrl;
      $('#edit-img-preview').style.display = 'block';
      $('#btn-edit-img-clear').style.display = 'inline-flex';
      e.target.value = '';
    });
    $('#btn-edit-img-clear').addEventListener('click', () => {
      editImgDataUrl = '';
      $('#edit-img-preview').style.display = 'none';
      $('#btn-edit-img-clear').style.display = 'none';
    });

    $('#btn-save-edit-q').addEventListener('click', () => {
      const id = $('#edit-q-id').value;
      const options = {
        A: $('#edit-opt-a').value.trim(),
        B: $('#edit-opt-b').value.trim(),
        C: $('#edit-opt-c').value.trim(),
        D: $('#edit-opt-d').value.trim()
      };
      const eVal = $('#edit-opt-e').value.trim();
      if (eVal) options.E = eVal;

      Store.updateQuestion(id, {
        passage: $('#edit-passage').value.trim(),
        stem: $('#edit-stem').value.trim(),
        imageDataUrl: editImgDataUrl,
        options,
        answer: $('#edit-answer').value,
        topicTag: $('#edit-topic-tag').value.trim(),
        conceptNote: $('#edit-concept-note').value.trim(),
        solution: $('#edit-solution').value.trim()
      });
      closeModal('modal-edit-q');
      runAutoQaFlow({ silentOverlay: true, allowAiRepair: false }).then((rep) => {
        showToast(
          rep.errors.length
            ? `Soru güncellendi — ⚠️ ${rep.errors.length} hata kaldı.`
            : '✅ Soru güncellendi ve denetim onaylandı!'
        );
      });
    });

    // ---------- TAB 3: Worksheet Meta & Design Controls ----------
    const bindMetaInput = (sel, key, isCheckbox = false) => {
      $(sel).addEventListener(isCheckbox ? 'change' : 'input', (e) => {
        Store.updateMeta({ [key]: isCheckbox ? e.target.checked : e.target.value });
      });
    };
    bindMetaInput('#meta-title', 'title');
    bindMetaInput('#meta-school', 'schoolName');
    bindMetaInput('#meta-teacher', 'teacherName');
    bindMetaInput('#meta-subject', 'subject');
    bindMetaInput('#meta-level', 'level');
    bindMetaInput('#meta-date', 'date');
    bindMetaInput('#meta-fontsize', 'fontSize');
    bindMetaInput('#meta-ak-placement', 'answerKeyPlacement');
    bindMetaInput('#meta-student-bar', 'showStudentBar', true);
    bindMetaInput('#meta-show-logo', 'showLogo', true);
    bindMetaInput('#meta-watermark', 'showWatermark', true);
    bindMetaInput('#meta-include-sol', 'includeSolutions', true);

    $('#theme-swatches').addEventListener('click', (e) => {
      const btn = e.target.closest('.swatch');
      if (!btn) return;
      Store.updateMeta({ theme: btn.dataset.theme });
    });

    $('#btn-custom-logo').addEventListener('click', () => $('#input-custom-logo').click());
    $('#input-custom-logo').addEventListener('change', async (e) => {
      const f = e.target.files?.[0];
      e.target.value = '';
      if (!f) return;
      const dataUrl = await AI.compressImageFile(f, 360, 0.92);
      Store.updateMeta({ customLogoDataUrl: dataUrl, showLogo: true });
      showToast('Özel kurum logosu uygulandı.');
    });
    $('#btn-reset-logo').addEventListener('click', () => {
      Store.updateMeta({ customLogoDataUrl: '', showLogo: true });
      showToast('Varsayılan Arslanoğlu logosu geri yüklendi.');
    });

    // Preview zoom
    $('#btn-zoom-fit').addEventListener('click', () => {
      previewZoomMode = 'fit';
      renderPreview();
    });
    $('#btn-zoom-in').addEventListener('click', () => {
      const viewport = $('#preview-viewport');
      const cur = previewZoomMode === 'fit' ? Math.min(1, (viewport.clientWidth - 24) / Paginator.A4_WIDTH) : previewZoomMode;
      previewZoomMode = Math.min(1.35, +(cur + 0.15).toFixed(2));
      renderPreview();
    });
    $('#btn-zoom-out').addEventListener('click', () => {
      const viewport = $('#preview-viewport');
      const cur = previewZoomMode === 'fit' ? Math.min(1, (viewport.clientWidth - 24) / Paginator.A4_WIDTH) : previewZoomMode;
      previewZoomMode = Math.max(0.35, +(cur - 0.15).toFixed(2));
      renderPreview();
    });

    window.addEventListener('resize', () => {
      if ($('#tab-preview').classList.contains('active') && previewZoomMode === 'fit') {
        renderPreview();
      }
    });

    // ---------- TAB 4: Export PDF / Word / Print / Archive ----------
    $('#btn-export-pdf').addEventListener('click', async () => {
      const state = Store.getState();
      if (!state.questions.length) {
        showToast('Önce en az bir soru ekleyin.');
        return;
      }
      const ok = await ensureVerifiedBeforeExport('PDF');
      if (!ok) return;

      showLoading('PDF hazırlanıyor...', 'Onaylı A4 iki sütunlu sayfalar oluşturuluyor');
      try {
        const fname = await PdfExp.downloadPdf(Store.getState(), (msg) => {
          $('#loading-desc').textContent = msg;
        });
        showToast(`✅ PDF indirildi: ${fname}`);
      } catch (err) {
        alert(err.message);
      } finally {
        hideLoading();
      }
    });

    $('#btn-export-docx').addEventListener('click', async () => {
      const state = Store.getState();
      if (!state.questions.length) {
        showToast('Önce en az bir soru ekleyin.');
        return;
      }
      const ok = await ensureVerifiedBeforeExport('Word (.docx)');
      if (!ok) return;

      showLoading('Word (.docx) belgesi hazırlanıyor...', 'Bölünmez soru blokları ve cevap anahtarı derleniyor');
      try {
        const fname = await DocxExp.downloadDocx(Store.getState());
        showToast(`✅ Word indirildi: ${fname}`);
      } catch (err) {
        alert(err.message);
      } finally {
        hideLoading();
      }
    });

    $('#btn-export-print').addEventListener('click', async () => {
      const state = Store.getState();
      if (!state.questions.length) {
        showToast('Önce en az bir soru ekleyin.');
        return;
      }
      const ok = await ensureVerifiedBeforeExport('Yazdırma');
      if (!ok) return;
      await PdfExp.printVectorPdf(Store.getState());
    });

    $('#btn-save-archive').addEventListener('click', () => {
      const state = Store.getState();
      const name = prompt('Çalışma kağıdı kayıt adı:', state.meta.title || 'Çalışma Kağıdı');
      if (name === null) return;
      Store.saveToArchive(name);
      renderArchiveList();
      showToast('✅ Çalışma kağıdı arşive kaydedildi.');
    });

    $('#btn-new-worksheet').addEventListener('click', () => {
      if (confirm('Mevcut soruları temizleyip yeni boş çalışma kağıdı başlatmak ister misiniz?')) {
        Store.clearQuestions();
        Store.updateMeta({ title: 'Yeni Çalışma Kağıdı' });
        switchTab('tab-add');
        showToast('Yeni boş çalışma kağıdı hazır.');
      }
    });

    $('#archive-list').addEventListener('click', (e) => {
      const loadBtn = e.target.closest('[data-load-ws]');
      if (loadBtn) {
        if (Store.loadFromArchive(loadBtn.dataset.loadWs)) {
          showToast('📂 Çalışma kağıdı yüklendi.');
          switchTab('tab-preview');
        }
        return;
      }
      const delBtn = e.target.closest('[data-del-ws]');
      if (delBtn) {
        if (confirm('Bu kayıt silinsin mi?')) {
          Store.deleteFromArchive(delBtn.dataset.delWs);
          renderArchiveList();
        }
      }
    });

    // PWA Install Prompt
    window.addEventListener('beforeinstallprompt', (e) => {
      e.preventDefault();
      deferredInstallPrompt = e;
      $('#btn-install-pwa').style.display = 'inline-flex';
    });

    $('#btn-install-pwa').addEventListener('click', async () => {
      if (!deferredInstallPrompt) return;
      deferredInstallPrompt.prompt();
      await deferredInstallPrompt.userChoice;
      deferredInstallPrompt = null;
      $('#btn-install-pwa').style.display = 'none';
    });
  }

  // ---------- Init ----------
  Store.subscribe(renderAll);
  bindEvents();
  renderAll();
  renderBookLibrary();
  AI.fetchServerStatus().then((status) => {
    const ocr = status?.localOcr;
    const banner = $('#local-ocr-banner');
    if (ocr && ocr.ok && banner) {
      banner.style.display = 'block';
      banner.textContent = `🖥️ Yerel Masaüstü OCR Aktif: ${ocr.primaryEngine || 'Yerel Türkçe OCR'} — Sınırsız Kota · Çevrimdışı · Otomatik Şekil & Beyazlatma`;
      const pill = $('#pill-api-badge');
      if (pill) {
        pill.textContent = '🖥️ Yerel OCR (Sınırsız)';
        pill.className = 'pill success';
      }
    }
  }).catch(() => {});

  // Run automatic layout check & orphan-page optimization on startup if questions exist
  if (Store.getState().questions.length > 0) {
    setTimeout(() => {
      runAutoQaFlow({ silentOverlay: true, allowAiRepair: false }).catch(() => {});
    }, 120);
  }

  if ('serviceWorker' in navigator) {
    navigator.serviceWorker.register('./sw.js').catch(() => {});
  }
})();
