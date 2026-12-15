// ARSLANOĞLU Eğitim Sistemleri — A4 Two-Column Soru Bankası Pagination Engine
// ARSLANOĞLU YAZILIM & BİLİŞİM SİSTEMLERİ

window.ArslanogluPaginator = (() => {
  const A4_WIDTH = 794;
  const A4_HEIGHT = 1123;
  const PAD_TOP = 36;
  const PAD_BOTTOM = 28;
  const PAD_X = 40;
  const GUTTER_W = 44;
  const COL_WIDTH = (A4_WIDTH - PAD_X * 2 - GUTTER_W) / 2; // 335px
  const COL_GAP = 12;

  function esc(str) {
    return String(str || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function formatDateTR(iso) {
    if (!iso) return '';
    const parts = iso.split('-');
    if (parts.length === 3) return `${parts[2]}.${parts[1]}.${parts[0]}`;
    return iso;
  }

  function getLogoSrc(meta) {
    return meta.customLogoDataUrl || window.ArslanogluStore.BRAND.defaultLogoUrl;
  }

  function buildQuestionHtml(q, index, optionCount) {
    const num = index + 1;
    const keys = ['A', 'B', 'C', 'D'];
    if (optionCount === 5 || (q.options && q.options.E)) keys.push('E');
    const validKeys = keys.filter((k) => q.options && String(q.options[k] || '').trim() !== '');

    const allShort =
      validKeys.length >= 4 &&
      validKeys.length <= 4 &&
      validKeys.every((k) => String(q.options[k]).trim().length <= 22);

    const optsHtml = validKeys.length
      ? `<div class="ws-q-options${allShort ? ' compact-grid' : ''}">
          ${validKeys
            .map(
              (k) => `<div class="ws-opt">
                <span class="ws-opt-key">${k})</span>
                <span class="ws-opt-val">${esc(q.options[k])}</span>
              </div>`
            )
            .join('')}
        </div>`
      : '';

    const passageHtml = q.passage
      ? `<div class="ws-q-passage">${esc(q.passage)}</div>`
      : '';

    const imgHtml = q.imageDataUrl
      ? `<img class="ws-q-img" src="${q.imageDataUrl}" alt="Soru ${num} görseli">`
      : '';

    const stemHtml = q.stem
      ? `<div class="ws-q-stem">${esc(q.stem)}</div>`
      : '';

    return `<article class="ws-q" data-q-index="${index}">
      <div class="ws-q-header-row">
        <span class="ws-q-num">${num}</span>
        <div class="ws-q-content">
          ${passageHtml}
          ${imgHtml}
          ${stemHtml}
          ${optsHtml}
        </div>
      </div>
    </article>`;
  }

  function buildHeroHeaderHtml(meta, totalQuestions) {
    const BRAND = window.ArslanogluStore.BRAND;
    const logoSrc = getLogoSrc(meta);
    const subtitleParts = [meta.schoolName, meta.subject, meta.level].filter(Boolean);
    const subtitle = subtitleParts.join('  •  ') || 'Çalışma Kağıdı';

    const metaLines = [];
    if (meta.date) metaLines.push(`<div><strong>Tarih:</strong> ${esc(formatDateTR(meta.date))}</div>`);
    metaLines.push(`<div><strong>Soru Sayısı:</strong> ${totalQuestions}</div>`);
    if (meta.teacherName) metaLines.push(`<div><strong>Öğretmen:</strong> ${esc(meta.teacherName)}</div>`);

    const studentBar = meta.showStudentBar
      ? `<div class="ws-student-bar">
          <div class="ws-student-field"><span>Adı Soyadı:</span><span class="ws-student-line"></span></div>
          <div class="ws-student-field" style="max-width: 170px;"><span>Sınıf / No:</span><span class="ws-student-line"></span></div>
          <div class="ws-student-field" style="max-width: 130px;"><span>D / Y:</span><span class="ws-student-line"></span></div>
        </div>`
      : '';

    return `<header class="ws-hero-header">
      <div class="ws-hero-top">
        <div class="ws-hero-brand">
          ${meta.showLogo ? `<img class="ws-logo-img" src="${logoSrc}" alt="Logo">` : ''}
          <div>
            <div class="ws-eyebrow">${esc(BRAND.appName)}</div>
            <div class="ws-title">${esc(meta.title || 'Çalışma Kağıdı')}</div>
            <div class="ws-subtitle">${esc(subtitle)}</div>
          </div>
        </div>
        <div class="ws-meta-box">${metaLines.join('')}</div>
      </div>
      ${studentBar}
    </header>`;
  }

  function buildRunningHeaderHtml(meta) {
    const BRAND = window.ArslanogluStore.BRAND;
    const logoSrc = getLogoSrc(meta);
    const rightParts = [meta.subject, meta.level, meta.title].filter(Boolean).join(' • ');
    return `<div class="ws-running-header">
      <div class="ws-running-left">
        ${meta.showLogo ? `<img src="${logoSrc}" alt="Logo">` : ''}
        <span>${esc(BRAND.appName)}</span>
      </div>
      <div class="ws-running-right">${esc(rightParts)}</div>
    </div>`;
  }

  function buildFooterHtml(meta, pageNum, totalPages) {
    const BRAND = window.ArslanogluStore.BRAND;
    const logoSrc = getLogoSrc(meta);
    return `<footer class="ws-footer">
      <div class="ws-footer-left">
        ${meta.showLogo ? `<img src="${logoSrc}" alt="Logo">` : ''}
        <span>${esc(BRAND.appName)}</span>
      </div>
      <div class="ws-footer-center">${esc(BRAND.company)}</div>
      <div class="ws-footer-right">Sayfa ${pageNum} / ${totalPages}</div>
    </footer>`;
  }

  function buildGutterHtml() {
    const BRAND = window.ArslanogluStore.BRAND;
    return `<div class="ws-gutter" aria-hidden="true">
      <div class="ws-gutter-line"></div>
      <div class="ws-gutter-badge">
        <span class="ws-gutter-dot"></span>
        <span>${esc(BRAND.appName)}</span>
        <span class="ws-gutter-dot"></span>
      </div>
    </div>`;
  }

  function buildWatermarkHtml(meta) {
    if (!meta.showWatermark) return '';
    return `<div class="a4-bg-watermark"><span>ARSLANOĞLU EĞİTİM SİSTEMLERİ</span></div>`;
  }

  function buildInlineAnswerKeyHtml(questions) {
    const items = questions
      .map((q, i) => `<span><strong>${i + 1}.</strong>${esc(q.answer || '—')}</span>`)
      .join(' &nbsp;|&nbsp; ');
    return `<div class="ws-inline-ak"><strong>CEVAP ANAHTARI:</strong> ${items}</div>`;
  }

  function ensureSandbox() {
    let box = document.getElementById('measure-sandbox');
    if (!box) {
      box = document.createElement('div');
      box.id = 'measure-sandbox';
      document.body.appendChild(box);
    }
    return box;
  }

  function sheetClasses(meta) {
    const compact = meta.compactLevel ? ` compact-${meta.compactLevel}` : '';
    return `a4-sheet theme-${meta.theme || 'navy'} size-${meta.fontSize || 'md'}${compact}`;
  }

  function getLayoutMetrics(meta) {
    const lvl = meta.compactLevel || 0;
    if (lvl >= 2) {
      return { padTop: 24, padBottom: 20, padX: 34, colGap: 6 };
    }
    if (lvl === 1) {
      return { padTop: 28, padBottom: 24, padX: 36, colGap: 8 };
    }
    return { padTop: PAD_TOP, padBottom: PAD_BOTTOM, padX: PAD_X, colGap: COL_GAP };
  }

  function buildStudyCardHtml(q, idx) {
    const num = idx + 1;
    const ans = q.answer || '—';
    const topicHtml = q.topicTag ? `<span class="ws-study-topic">${esc(q.topicTag)}</span>` : '';
    const conceptHtml = q.conceptNote
      ? `<div class="ws-study-concept"><strong>Konu Notu:</strong> ${esc(q.conceptNote)}</div>`
      : '';
    const solText = q.solution || (q.answer ? `Doğru seçenek ${q.answer} şıkkıdır.` : 'Cevap henüz belirlenmemiştir.');
    return `<article class="ws-study-card" data-ak-index="${idx}">
      <div class="ws-study-head">
        <span class="ws-study-badge"><span>Soru ${num}</span><span class="ws-study-ans-pill">${esc(ans)}</span></span>
        ${topicHtml}
      </div>
      ${conceptHtml}
      <div class="ws-study-sol"><strong>Çözüm:</strong> ${esc(solText)}</div>
    </article>`;
  }

  function buildAnswerKeyTopHtml(meta, questions) {
    return `<div class="ws-ak-top">
      <div class="ws-ak-banner">
        <div>
          <h2>${meta.includeSolutions ? 'CEVAP ANAHTARI VE KONU ANLATIMLI ÇÖZÜM REHBERİ' : 'CEVAP ANAHTARI'}</h2>
          <span>${esc(meta.title || 'Çalışma Kağıdı')} ${meta.subject ? '• ' + esc(meta.subject) : ''} ${meta.level ? '• ' + esc(meta.level) : ''}</span>
        </div>
        <div style="text-align:right; font-size:10px; font-weight:700; flex-shrink:0;">
          <div>${esc(window.ArslanogluStore.BRAND.appName)}</div>
          <div style="opacity:0.85;">Toplam ${questions.length} Soru</div>
        </div>
      </div>
      <div class="ws-ak-table">
        ${questions
          .map(
            (q, idx) => `<div class="ws-ak-cell">
              <div class="ws-ak-cell-num">${idx + 1}</div>
              <div class="ws-ak-cell-ans">${esc(q.answer || '—')}</div>
            </div>`
          )
          .join('')}
      </div>
      ${meta.includeSolutions ? '<div class="ws-ak-section-label">Öğrenci Konu Özeti ve Adım Adım Çözüm Notları</div>' : ''}
    </div>`;
  }

  function balanceTwoCols(combined, heightFn, colGap, maxAllow) {
    if (combined.length < 2) return null;
    const calcH = (arr) =>
      arr.reduce((sum, item, i) => sum + heightFn(item) + (i > 0 ? colGap : 0), 0);
    let bestSplit = null;
    let bestDiff = Infinity;
    for (let split = 1; split < combined.length; split++) {
      const leftArr = combined.slice(0, split);
      const rightArr = combined.slice(split);
      const lH = calcH(leftArr);
      const rH = calcH(rightArr);
      if (lH <= maxAllow && rH <= maxAllow) {
        const diff = Math.abs(lH - rH) + (rH > lH ? 18 : 0);
        if (diff < bestDiff) {
          bestDiff = diff;
          bestSplit = { left: leftArr, right: rightArr };
        }
      }
    }
    return bestSplit;
  }

  // Paginate questions + height-measured Answer Key / Student Study Guide pages
  function paginate(state) {
    const { meta, questions } = state;
    const sandbox = ensureSandbox();
    const cls = sheetClasses(meta);
    const metrics = getLayoutMetrics(meta);
    const colWidth = (A4_WIDTH - metrics.padX * 2 - GUTTER_W) / 2;

    const studyItems = meta.includeSolutions
      ? questions
          .map((q, idx) => ({ q, index: idx }))
          .filter((x) => x.q.conceptNote || x.q.solution || x.q.answer)
      : [];

    // 1) Measure headers, footer, questions AND study-note cards at exact 1-column width
    sandbox.innerHTML = `<div class="${cls}" style="height:auto; position:static;">
      <div id="m-hero">${buildHeroHeaderHtml(meta, questions.length)}</div>
      <div id="m-run">${buildRunningHeaderHtml(meta)}</div>
      <div id="m-foot">${buildFooterHtml(meta, 1, 1)}</div>
      <div id="m-inline">${buildInlineAnswerKeyHtml(questions)}</div>
      <div id="m-aktop">${buildAnswerKeyTopHtml(meta, questions)}</div>
      <div id="m-col" style="width:${colWidth}px;">
        ${questions.map((q, i) => buildQuestionHtml(q, i, meta.optionCount)).join('')}
      </div>
      <div id="m-akcol" style="width:${colWidth}px;">
        ${studyItems.map((it) => buildStudyCardHtml(it.q, it.index)).join('')}
      </div>
    </div>`;

    const heroH = sandbox.querySelector('#m-hero').offsetHeight + (meta.compactLevel >= 2 ? 8 : meta.compactLevel === 1 ? 10 : 14);
    const runH = sandbox.querySelector('#m-run').offsetHeight + 12;
    const footH = sandbox.querySelector('#m-foot').offsetHeight + (meta.compactLevel >= 2 ? 8 : meta.compactLevel === 1 ? 10 : 14);
    const inlineAkH = sandbox.querySelector('#m-inline').offsetHeight + 12;
    const akTopH = sandbox.querySelector('#m-aktop').offsetHeight + 10;

    const qNodes = sandbox.querySelectorAll('#m-col .ws-q');
    const qHeights = Array.from(qNodes).map((el) => Math.ceil(el.offsetHeight));

    const akNodes = sandbox.querySelectorAll('#m-akcol .ws-study-card');
    const akHeightsMap = new Map();
    Array.from(akNodes).forEach((el) => {
      akHeightsMap.set(parseInt(el.dataset.akIndex, 10), Math.ceil(el.offsetHeight));
    });

    const innerTotalH = A4_HEIGHT - metrics.padTop - metrics.padBottom;
    const p1AvailableH = Math.max(240, innerTotalH - heroH - footH - 6);
    const pNAvailableH = Math.max(240, innerTotalH - runH - footH - 6);

    const pages = [];
    if (questions.length === 0) {
      pages.push({ type: 'questions', pageIndex: 0, left: [], right: [] });
    } else {
      let curPage = { type: 'questions', pageIndex: 0, left: [], right: [] };
      let col = 'left';
      let usedH = 0;
      let maxH = p1AvailableH;

      questions.forEach((q, idx) => {
        const qH = qHeights[idx] || 120;
        const needed = usedH === 0 ? qH : qH + metrics.colGap;

        if (usedH > 0 && usedH + needed > maxH) {
          if (col === 'left') {
            col = 'right';
            usedH = 0;
          } else {
            pages.push(curPage);
            curPage = { type: 'questions', pageIndex: pages.length, left: [], right: [] };
            col = 'left';
            usedH = 0;
            maxH = pNAvailableH;
          }
        }

        curPage[col].push({ q, index: idx });
        usedH += usedH === 0 ? qH : qH + metrics.colGap;
      });

      pages.push(curPage);

      if (meta.balanceLastPage !== false && pages.length > 0) {
        const last = pages[pages.length - 1];
        const combined = [...last.left, ...last.right];
        const maxAllow = last.pageIndex === 0 ? p1AvailableH : pNAvailableH;
        const balanced = balanceTwoCols(combined, (it) => qHeights[it.index] || 120, metrics.colGap, maxAllow);
        if (balanced) {
          last.left = balanced.left;
          last.right = balanced.right;
        }
      }
    }

    // Reserve inline answer key space on last page if selected
    let inlineOnLastPage = false;
    if (meta.answerKeyPlacement === 'bottomLastPage' && questions.length > 0) {
      inlineOnLastPage = true;
      const last = pages[pages.length - 1];
      const maxAllow = (last.pageIndex === 0 ? p1AvailableH : pNAvailableH) - inlineAkH;
      const calcColH = (arr) =>
        arr.reduce((sum, item, idx) => sum + (qHeights[item.index] || 120) + (idx > 0 ? metrics.colGap : 0), 0);
      if (Math.max(calcColH(last.left), calcColH(last.right)) > maxAllow) {
        pages.push({ type: 'answerKey', isMainKey: true, left: [], right: [] });
        inlineOnLastPage = false;
      }
    }

    // Back Page Answer Key + Height-Measured 2-Column Pedagogical Student Study Guide!
    if (meta.answerKeyPlacement === 'backPage' && questions.length > 0) {
      if (!studyItems.length) {
        pages.push({ type: 'answerKey', isMainKey: true, left: [], right: [] });
      } else {
        const akGap = Math.max(6, metrics.colGap - 2);
        const akP1H = Math.max(220, innerTotalH - akTopH - footH - 8);
        const akPNH = Math.max(260, innerTotalH - runH - footH - 8);

        const akPages = [];
        let curAk = { type: 'answerKey', isMainKey: true, left: [], right: [] };
        let col = 'left';
        let usedH = 0;
        let maxH = akP1H;

        studyItems.forEach((item) => {
          const cH = akHeightsMap.get(item.index) || 95;
          const needed = usedH === 0 ? cH : cH + akGap;
          if (usedH > 0 && usedH + needed > maxH) {
            if (col === 'left') {
              col = 'right';
              usedH = 0;
            } else {
              akPages.push(curAk);
              curAk = { type: 'answerKey', isMainKey: false, left: [], right: [] };
              col = 'left';
              usedH = 0;
              maxH = akPNH;
            }
          }
          curAk[col].push(item);
          usedH += usedH === 0 ? cH : cH + akGap;
        });
        akPages.push(curAk);

        // Balance columns on the last Answer Key page so there is never an empty right half!
        const lastAk = akPages[akPages.length - 1];
        const akCombined = [...lastAk.left, ...lastAk.right];
        const akMax = lastAk.isMainKey ? akP1H : akPNH;
        const akBal = balanceTwoCols(akCombined, (it) => akHeightsMap.get(it.index) || 95, akGap, akMax);
        if (akBal) {
          lastAk.left = akBal.left;
          lastAk.right = akBal.right;
        }

        pages.push(...akPages);
      }
    }

    sandbox.innerHTML = '';
    return { pages, inlineOnLastPage };
  }

  function renderSheetsHtml(state) {
    const { meta, questions } = state;
    const { pages, inlineOnLastPage } = paginate(state);
    const totalPages = pages.length;
    const cls = sheetClasses(meta);

    const htmlList = pages.map((page, pIdx) => {
      const pageNum = pIdx + 1;
      const watermark = buildWatermarkHtml(meta);
      const footer = buildFooterHtml(meta, pageNum, totalPages);

      if (page.type === 'questions') {
        const header =
          pIdx === 0
            ? buildHeroHeaderHtml(meta, questions.length)
            : buildRunningHeaderHtml(meta);

        const leftHtml = page.left.map((item) => buildQuestionHtml(item.q, item.index, meta.optionCount)).join('');
        const rightHtml = page.right.map((item) => buildQuestionHtml(item.q, item.index, meta.optionCount)).join('');

        const emptyNote =
          questions.length === 0
            ? `<div style="grid-column:1/-1; text-align:center; padding:80px 30px; color:#64748b; font-size:14px;">
                Henüz soru eklenmedi.<br><strong>"Soru Ekle"</strong> sekmesinden Yapay Zeka ile soru üretebilir veya fotoğraf yükleyebilirsiniz.
              </div>`
            : '';

        const inlineBar =
          inlineOnLastPage && pIdx === pages.length - 1
            ? buildInlineAnswerKeyHtml(questions)
            : '';

        return `<section class="${cls}" data-page="${pageNum}">
          ${watermark}
          ${header}
          <div class="ws-columns-body">
            ${
              questions.length === 0
                ? emptyNote
                : `<div class="ws-col">${leftHtml}</div>
                   ${buildGutterHtml()}
                   <div class="ws-col">${rightHtml}</div>`
            }
          </div>
          ${inlineBar}
          ${footer}
        </section>`;
      }

      // Answer Key & Student Study Guide Page (2-Column Balanced with Center ARSLANOĞLU Divider!)
      const topBlock = page.isMainKey
        ? buildAnswerKeyTopHtml(meta, questions)
        : buildRunningHeaderHtml(meta);

      const hasStudyCols = (page.left && page.left.length > 0) || (page.right && page.right.length > 0);
      const bodyBlock = hasStudyCols
        ? `<div class="ws-columns-body">
            <div class="ws-col">${(page.left || []).map((it) => buildStudyCardHtml(it.q, it.index)).join('')}</div>
            ${buildGutterHtml()}
            <div class="ws-col">${(page.right || []).map((it) => buildStudyCardHtml(it.q, it.index)).join('')}</div>
          </div>`
        : `<div style="flex:1; position:relative; z-index:2;">
            <div class="ws-eval-box">
              <strong>Öğrenci Öz Değerlendirme ve Çalışma Notları</strong>
              <div class="ws-eval-grid">
                <div class="ws-eval-slot">Doğru<br><span style="font-size:16px; color:#94a3b8;">.....</span></div>
                <div class="ws-eval-slot">Yanlış<br><span style="font-size:16px; color:#94a3b8;">.....</span></div>
                <div class="ws-eval-slot">Boş<br><span style="font-size:16px; color:#94a3b8;">.....</span></div>
                <div class="ws-eval-slot">Başarı %<br><span style="font-size:16px; color:#94a3b8;">.....</span></div>
              </div>
              <div style="margin-top:12px; font-weight:700;">Tekrar Edilmesi Gereken Konular / Öğretmen Notu:</div>
              <div style="border-bottom:1px dotted #94a3b8; height:24px;"></div>
              <div style="border-bottom:1px dotted #94a3b8; height:24px;"></div>
              <div style="border-bottom:1px dotted #94a3b8; height:24px;"></div>
            </div>
          </div>`;

      return `<section class="${cls}" data-page="${pageNum}" data-page-type="answerKey">
        ${watermark}
        ${topBlock}
        ${bodyBlock}
        ${footer}
      </section>`;
    });

    return { htmlList, pages, totalPages };
  }

  return {
    A4_WIDTH,
    A4_HEIGHT,
    renderSheetsHtml
  };
})();
