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

  // Paginate questions with exact rendered height measurement
  function paginate(state) {
    const { meta, questions } = state;
    const sandbox = ensureSandbox();
    const cls = sheetClasses(meta);
    const metrics = getLayoutMetrics(meta);
    const colWidth = (A4_WIDTH - metrics.padX * 2 - GUTTER_W) / 2;

    // 1) Measure headers & footer heights
    sandbox.innerHTML = `<div class="${cls}" style="height:auto; position:static;">
      <div id="m-hero">${buildHeroHeaderHtml(meta, questions.length)}</div>
      <div id="m-run">${buildRunningHeaderHtml(meta)}</div>
      <div id="m-foot">${buildFooterHtml(meta, 1, 1)}</div>
      <div id="m-inline">${buildInlineAnswerKeyHtml(questions)}</div>
      <div id="m-col" style="width:${colWidth}px;">
        ${questions.map((q, i) => buildQuestionHtml(q, i, meta.optionCount)).join('')}
      </div>
    </div>`;

    const heroH = sandbox.querySelector('#m-hero').offsetHeight + (meta.compactLevel >= 2 ? 8 : meta.compactLevel === 1 ? 10 : 14);
    const runH = sandbox.querySelector('#m-run').offsetHeight + 12;
    const footH = sandbox.querySelector('#m-foot').offsetHeight + (meta.compactLevel >= 2 ? 8 : meta.compactLevel === 1 ? 10 : 14);
    const inlineAkH = sandbox.querySelector('#m-inline').offsetHeight + 12;

    const qNodes = sandbox.querySelectorAll('#m-col .ws-q');
    const qHeights = Array.from(qNodes).map((el) => Math.ceil(el.offsetHeight));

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

      // Smart Column Balancing on the last question page (avoids all questions piled in left column while right is empty)
      if (meta.balanceLastPage !== false && pages.length > 0) {
        const last = pages[pages.length - 1];
        const combined = [...last.left, ...last.right];
        const maxAllow = last.pageIndex === 0 ? p1AvailableH : pNAvailableH;
        if (combined.length >= 2) {
          const calcH = (arr) =>
            arr.reduce((sum, item, i) => sum + (qHeights[item.index] || 120) + (i > 0 ? metrics.colGap : 0), 0);
          let bestSplit = null;
          let bestDiff = Infinity;
          for (let split = 1; split < combined.length; split++) {
            const leftArr = combined.slice(0, split);
            const rightArr = combined.slice(split);
            const lH = calcH(leftArr);
            const rH = calcH(rightArr);
            if (lH <= maxAllow && rH <= maxAllow) {
              // Prefer left >= right slightly for natural top-to-bottom reading flow
              const diff = Math.abs(lH - rH) + (rH > lH ? 18 : 0);
              if (diff < bestDiff) {
                bestDiff = diff;
                bestSplit = { left: leftArr, right: rightArr };
              }
            }
          }
          if (bestSplit) {
            last.left = bestSplit.left;
            last.right = bestSplit.right;
          }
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
        pages.push({ type: 'answerKey', isMainKey: true, solutionsChunk: [] });
        inlineOnLastPage = false;
      }
    }

    // Back Page Answer Key (with optional solutions pagination)
    if (meta.answerKeyPlacement === 'backPage' && questions.length > 0) {
      const answeredSolutions = meta.includeSolutions
        ? questions
            .map((q, idx) => ({ number: idx + 1, answer: q.answer || '—', solution: q.solution }))
            .filter((x) => x.solution)
        : [];

      const firstChunk = answeredSolutions.slice(0, 14);
      pages.push({
        type: 'answerKey',
        isMainKey: true,
        solutionsChunk: firstChunk
      });

      // Extra solution pages if > 14 solutions
      for (let i = 14; i < answeredSolutions.length; i += 24) {
        pages.push({
          type: 'answerKey',
          isMainKey: false,
          solutionsChunk: answeredSolutions.slice(i, i + 24)
        });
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

      // Answer Key Page
      const keyGridHtml = page.isMainKey
        ? `<div class="ws-ak-banner">
            <div>
              <h2>CEVAP ANAHTARI</h2>
              <span>${esc(meta.title || 'Çalışma Kağıdı')} ${meta.subject ? '• ' + esc(meta.subject) : ''} ${meta.level ? '• ' + esc(meta.level) : ''}</span>
            </div>
            <div style="text-align:right; font-size:11px; font-weight:700;">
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
          </div>`
        : buildRunningHeaderHtml(meta);

      const solHtml =
        page.solutionsChunk && page.solutionsChunk.length > 0
          ? `<div class="ws-ak-solutions-title">${page.isMainKey ? 'Kısa Çözümler ve Açıklamalar' : 'Kısa Çözümler (Devam)'}</div>
             <div class="ws-ak-solutions-grid">
               ${page.solutionsChunk
                 .map(
                   (item) => `<div class="ws-ak-sol-item">
                     <strong>${item.number}. (${esc(item.answer)}):</strong> ${esc(item.solution)}
                   </div>`
                 )
                 .join('')}
             </div>`
          : '';

      return `<section class="${cls}" data-page="${pageNum}">
        ${watermark}
        <div class="ws-ak-body">
          ${keyGridHtml}
          ${solHtml}
        </div>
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
