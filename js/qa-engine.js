// ARSLANOĞLU Eğitim Sistemleri — Otomatik Kalite Kontrol & Sayfa Denetim Motoru
// İçerik/Şık Bütünlüğü + Gerçek Piksel Kayma/Taşma Denetimi + Otomatik Geri Gönderim & Düzeltme Döngüsü
// ARSLANOĞLU YAZILIM & BİLİŞİM SİSTEMLERİ

window.ArslanogluQA = (() => {
  const MAX_ROUNDS = 3;

  function cleanOptionPrefix(val) {
    return String(val || '')
      .trim()
      .replace(/^[A-Ea-e]\s*[).:-]\s+/, '')
      .trim();
  }

  function normalizeTextForCompare(val) {
    return String(val || '')
      .toLocaleLowerCase('tr-TR')
      .replace(/\s+/g, ' ')
      .replace(/[.,;:!?'"()]/g, '')
      .trim();
  }

  // 1) Local fast hygiene pass (strips stray "A)" prefixes, trims whitespace)
  function runLocalHygiene(questions) {
    const fixedLog = [];
    const next = questions.map((q, idx) => {
      let changed = false;
      const newOpts = { ...(q.options || {}) };
      ['A', 'B', 'C', 'D', 'E'].forEach((k) => {
        if (newOpts[k] !== undefined) {
          const cleaned = cleanOptionPrefix(newOpts[k]);
          if (cleaned !== newOpts[k]) {
            newOpts[k] = cleaned;
            changed = true;
          }
        }
      });
      const cleanPassage = String(q.passage || '').replace(/\n{3,}/g, '\n\n').trim();
      const cleanStem = String(q.stem || '').replace(/\n{3,}/g, '\n\n').trim();
      if (cleanPassage !== (q.passage || '') || cleanStem !== (q.stem || '')) changed = true;

      if (changed) {
        fixedLog.push(`Soru ${idx + 1}: Şık öneki ve boşluk biçimlendirmesi temizlendi.`);
        return { ...q, passage: cleanPassage, stem: cleanStem, options: newOpts };
      }
      return q;
    });
    return { questions: next, fixedLog };
  }

  // 2) Content & Option Integrity Audit
  function auditQuestionsContent(state) {
    const { meta, questions } = state;
    const expectedCount = meta.optionCount === 5 ? 5 : 4;
    const expectedKeys = expectedCount === 5 ? ['A', 'B', 'C', 'D', 'E'] : ['A', 'B', 'C', 'D'];
    const issues = [];

    questions.forEach((q, idx) => {
      const num = idx + 1;
      const isPureVisual = Boolean(q.imageDataUrl) && !q.stem && !expectedKeys.some((k) => q.options?.[k]);

      // Skip option text requirement for pure cropped image questions (image itself contains options)
      if (!isPureVisual) {
        if (!q.stem || q.stem.trim().length < 6) {
          issues.push({
            category: 'content',
            severity: 'error',
            questionIndex: idx,
            code: 'MISSING_STEM',
            message: `Soru ${num}: Soru kökü eksik veya çok kısa.`
          });
        }

        const missingOpts = expectedKeys.filter((k) => !q.options || !String(q.options[k] || '').trim());
        if (missingOpts.length > 0) {
          issues.push({
            category: 'content',
            severity: 'error',
            questionIndex: idx,
            code: 'MISSING_OPTIONS',
            missingOpts,
            message: `Soru ${num}: Eksik şık tespit edildi (${missingOpts.join(', ')}).`
          });
        }

        // Duplicate option detection
        const seen = new Map();
        expectedKeys.forEach((k) => {
          const val = String(q.options?.[k] || '').trim();
          if (!val) return;
          const norm = normalizeTextForCompare(val);
          if (norm && seen.has(norm)) {
            issues.push({
              category: 'content',
              severity: 'error',
              questionIndex: idx,
              code: 'DUPLICATE_OPTIONS',
              message: `Soru ${num}: ${seen.get(norm)} ve ${k} şıkları aynı metni içeriyor.`
            });
          } else if (norm) {
            seen.set(norm, k);
          }
        });
      }

      // Answer key validation
      if (q.answer) {
        if (!expectedKeys.includes(q.answer)) {
          issues.push({
            category: 'content',
            severity: 'error',
            questionIndex: idx,
            code: 'INVALID_ANSWER_KEY',
            message: `Soru ${num}: Doğru cevap (${q.answer}) ${expectedCount} şıklı yapı ile uyumsuz.`
          });
        } else if (!isPureVisual && (!q.options || !String(q.options[q.answer] || '').trim())) {
          issues.push({
            category: 'content',
            severity: 'error',
            questionIndex: idx,
            code: 'ANSWER_POINTS_EMPTY_OPT',
            message: `Soru ${num}: Cevap anahtarı (${q.answer}) boş olan bir şıkkı gösteriyor.`
          });
        }
      } else if (meta.answerKeyPlacement !== 'none') {
        issues.push({
          category: 'answerKey',
          severity: 'warning',
          questionIndex: idx,
          code: 'MISSING_ANSWER',
          message: `Soru ${num}: Cevap anahtarı henüz belirlenmemiş.`
        });
      }

      if (meta.answerKeyPlacement !== 'none' && meta.includeSolutions && (!q.solution || !q.conceptNote)) {
        issues.push({
          category: 'answerKey',
          severity: 'warning',
          questionIndex: idx,
          code: 'MISSING_STUDY_NOTE',
          message: `Soru ${num}: Öğrenci konu özeti / çözüm rehberi henüz tamamlanmamış.`
        });
      }
    });

    return issues;
  }

  // 3) Real DOM Pixel-Level Page & Column Layout Audit
  function auditLayout(state) {
    const Paginator = window.ArslanogluPaginator;
    const { htmlList, pages, totalPages } = Paginator.renderSheetsHtml(state);
    const issues = [];

    if (!state.questions.length) {
      return { issues, totalPages, pages };
    }

    // Mount sheets offscreen at exact 1:1 A4 size (794x1123px) to inspect real rendered geometry
    const host = document.createElement('div');
    host.style.cssText = 'position:fixed; left:-15000px; top:0; width:794px; visibility:hidden; pointer-events:none;';
    host.innerHTML = htmlList.join('');
    document.body.appendChild(host);

    try {
      const sheets = Array.from(host.querySelectorAll('.a4-sheet'));
      const seenQuestionIndices = new Set();

      sheets.forEach((sheet, sIdx) => {
        const pageNum = sIdx + 1;
        const isAnswerPage = sheet.dataset.pageType === 'answerKey';
        const body = sheet.querySelector('.ws-columns-body');
        if (!body) return;

        const bodyRect = body.getBoundingClientRect();
        const footer = sheet.querySelector('.ws-footer');
        const footerRect = footer ? footer.getBoundingClientRect() : null;
        const cols = Array.from(sheet.querySelectorAll('.ws-col'));

        cols.forEach((col, cIdx) => {
          const colName = cIdx === 0 ? 'Sol Sütun' : 'Sağ Sütun';
          const colRect = col.getBoundingClientRect();
          const cards = Array.from(col.querySelectorAll(isAnswerPage ? '.ws-study-card' : '.ws-q'));

          cards.forEach((qEl) => {
            const qIdx = parseInt(isAnswerPage ? qEl.dataset.akIndex : qEl.dataset.qIndex, 10);
            const qNum = qIdx + 1;
            if (!isAnswerPage) seenQuestionIndices.add(qIdx);
            const qRect = qEl.getBoundingClientRect();

            // Check vertical overflow / clipping past column body or into footer
            if (qRect.bottom > bodyRect.bottom + 2 || (footerRect && qRect.bottom > footerRect.top - 2)) {
              issues.push({
                category: 'layout',
                severity: 'error',
                questionIndex: qIdx,
                code: 'VERTICAL_OVERFLOW',
                message: `Sayfa ${pageNum} (${colName}) — ${isAnswerPage ? 'Çözüm' : 'Soru'} ${qNum}: Metin alt sınırdan taşıyor.`
              });
            }

            if (!isAnswerPage) {
              const opts = Array.from(qEl.querySelectorAll('.ws-opt'));
              opts.forEach((optEl) => {
                const oRect = optEl.getBoundingClientRect();
                if (oRect.bottom > bodyRect.bottom + 2) {
                  issues.push({
                    category: 'layout',
                    severity: 'error',
                    questionIndex: qIdx,
                    code: 'OPTION_CLIPPED',
                    message: `Sayfa ${pageNum} (${colName}) — Soru ${qNum}: Bir şık sayfa dışına kayıyor.`
                  });
                }
              });
            }

            if (qEl.scrollWidth > colRect.width + 4) {
              issues.push({
                category: 'layout',
                severity: 'error',
                questionIndex: qIdx,
                code: 'HORIZONTAL_OVERFLOW',
                message: `Sayfa ${pageNum} (${colName}) — ${isAnswerPage ? 'Çözüm' : 'Soru'} ${qNum}: Metin veya görsel sütun genişliğini aşıp orta şeride taşıyor.`
              });
            }
          });
        });
      });

      // Verify every single question was placed on a page (no dropped questions)
      state.questions.forEach((_, idx) => {
        if (!seenQuestionIndices.has(idx)) {
          issues.push({
            category: 'layout',
            severity: 'error',
            questionIndex: idx,
            code: 'QUESTION_MISSING_FROM_PAGES',
            message: `Soru ${idx + 1}: Sayfa yerleşiminde görünmüyor.`
          });
        }
      });

      // Check page distribution quality: orphan last question page or heavily imbalanced last page
      const qPages = pages.filter((p) => p.type === 'questions');
      if (qPages.length > 1) {
        const lastQPage = qPages[qPages.length - 1];
        const lastCount = lastQPage.left.length + lastQPage.right.length;
        if (lastCount === 1) {
          issues.push({
            category: 'distribution',
            severity: 'warning',
            questionIndex: lastQPage.left[0]?.index ?? 0,
            code: 'ORPHAN_LAST_PAGE',
            message: `Sayfa ${qPages.length}'de yalnızca 1 soru tek başına kaldı (sayfa dağılımı optimize edilebilir).`
          });
        }
      }

      // Check column balance on last question page (e.g., 2+ questions stacked in left column while right is empty)
      if (qPages.length >= 1) {
        const lastQPage = qPages[qPages.length - 1];
        if (lastQPage.left.length >= 2 && lastQPage.right.length === 0) {
          issues.push({
            category: 'distribution',
            severity: 'warning',
            code: 'UNBALANCED_COLUMNS',
            message: `Son soru sayfasında sol sütunda ${lastQPage.left.length} soru varken sağ sütun boş kalmış.`
          });
        }
      }

      // Deduplicate identical messages per question
      const unique = [];
      const keys = new Set();
      issues.forEach((it) => {
        const k = `${it.code}_${it.questionIndex ?? 'all'}`;
        if (!keys.has(k)) {
          keys.add(k);
          unique.push(it);
        }
      });

      return { issues: unique, totalPages, pages };
    } finally {
      document.body.removeChild(host);
    }
  }

  // Evaluate pure layout without mutating state (for quick badge refresh)
  function inspectOnly(state) {
    const contentIssues = auditQuestionsContent(state);
    const layoutResult = auditLayout(state);
    const allIssues = [...contentIssues, ...layoutResult.issues];
    const errors = allIssues.filter((i) => i.severity === 'error');
    const warnings = allIssues.filter((i) => i.severity === 'warning');
    return {
      status: errors.length > 0 ? 'error' : warnings.length > 0 ? 'warning' : 'passed',
      errors,
      warnings,
      allIssues,
      totalPages: layoutResult.totalPages,
      checkedAt: new Date().toLocaleTimeString('tr-TR', { hour: '2-digit', minute: '2-digit', second: '2-digit' })
    };
  }

  // 4) Full Iterative Auto-Check & Self-Healing Loop!
  // Checks content + layout -> repairs via AI (if API key available) and optimizes layout -> re-verifies until clean!
  async function runFullVerificationLoop({ allowAiRepair = true, onProgress } = {}) {
    const Store = window.ArslanogluStore;
    const Gemini = window.ArslanogluGemini;
    const actionsLog = [];

    let state = Store.getState();
    if (!state.questions.length) {
      return {
        status: 'empty',
        rounds: 0,
        errors: [],
        warnings: [],
        allIssues: [],
        actionsLog: ['Denetlenecek soru bulunamadı.'],
        totalPages: 1,
        checkedAt: new Date().toLocaleTimeString('tr-TR', { hour: '2-digit', minute: '2-digit', second: '2-digit' })
      };
    }

    // Reset temporary layout auto-tuning before starting fresh optimization
    if (state.meta.compactLevel !== 0 || state.meta.balanceLastPage !== true) {
      Store.updateMeta({ compactLevel: 0, balanceLastPage: true });
    }

    // Step 0: Local hygiene pass
    const hygiene = runLocalHygiene(Store.getState().questions);
    if (hygiene.fixedLog.length) {
      Store.replaceQuestions(hygiene.questions);
      actionsLog.push(...hygiene.fixedLog);
    }

    let finalReport = null;
    let round = 0;

    for (round = 1; round <= MAX_ROUNDS; round++) {
      if (onProgress) onProgress(`Denetim Turu ${round}/${MAX_ROUNDS}: Sorular, şıklar ve A4 sayfa dağılımı inceleniyor...`);
      state = Store.getState();

      const contentIssues = auditQuestionsContent(state);
      const layoutResult = auditLayout(state);
      const allIssues = [...contentIssues, ...layoutResult.issues];
      const errors = allIssues.filter((i) => i.severity === 'error');
      const warnings = allIssues.filter((i) => i.severity === 'warning');

      let madeProgress = false;

      // A) Auto-repair content errors or severely overflowing questions via Gemini AI
      const aiRepairableCodes = new Set([
        'MISSING_STEM',
        'MISSING_OPTIONS',
        'DUPLICATE_OPTIONS',
        'INVALID_ANSWER_KEY',
        'ANSWER_POINTS_EMPTY_OPT'
      ]);

      const AI = window.ArslanogluAI || window.ArslanogluGemini;

      const contentTargets = new Map();
      errors.forEach((iss) => {
        if (aiRepairableCodes.has(iss.code) && iss.questionIndex !== undefined) {
          if (!contentTargets.has(iss.questionIndex)) contentTargets.set(iss.questionIndex, []);
          contentTargets.get(iss.questionIndex).push(iss.message);
        }
      });

      // If we already tried max layout compression and a single question STILL overflows vertically, send it to AI to tighten
      if (state.meta.compactLevel >= 2) {
        errors.forEach((iss) => {
          if ((iss.code === 'VERTICAL_OVERFLOW' || iss.code === 'OPTION_CLIPPED') && iss.questionIndex !== undefined) {
            if (!contentTargets.has(iss.questionIndex)) contentTargets.set(iss.questionIndex, []);
            contentTargets.get(iss.questionIndex).push('Soru tek sütun A4 yüksekliğine sığmıyor; metni/şıkları anlam kaybı olmadan daha özlü hale getir.');
          }
        });
      }

      if (allowAiRepair && AI && contentTargets.size > 0) {
        if (onProgress) {
          onProgress(`Tur ${round}: ${contentTargets.size} hatalı soru düzeltme için yapay zekaya geri gönderiliyor...`);
        }
        try {
          const payload = Array.from(contentTargets.entries()).map(([index, reasons]) => {
            const q = state.questions[index];
            return {
              index,
              question: {
                passage: q.passage || '',
                stem: q.stem || '',
                options: q.options || {},
                answer: q.answer || ''
              },
              detectedErrors: reasons
            };
          });
          const repaired = await AI.repairQuestions({
            issuesPayload: payload,
            optionCount: state.meta.optionCount,
            subject: state.meta.subject,
            level: state.meta.level,
            onStatus: onProgress
          });

          if (repaired && repaired.length > 0) {
            const updated = [...Store.getState().questions];
            repaired.forEach((item) => {
              const idx = item.index;
              if (idx >= 0 && idx < updated.length) {
                const orig = updated[idx];
                updated[idx] = {
                  ...orig,
                  passage: item.passage !== undefined ? String(item.passage).trim() : orig.passage,
                  stem: item.stem !== undefined ? String(item.stem).trim() : orig.stem,
                  options: item.options ? { ...orig.options, ...item.options } : orig.options,
                  answer: item.answer ? String(item.answer).trim().toUpperCase() : orig.answer,
                  solution: item.solution !== undefined ? String(item.solution).trim() : orig.solution
                };
              }
            });
            Store.replaceQuestions(updated);
            actionsLog.push(`Tur ${round}: ${repaired.length} soru yapay zekaya geri gönderilip otomatik düzeltildi.`);
            madeProgress = true;
          }
        } catch (err) {
          actionsLog.push(`Tur ${round}: Yapay zeka otomatik düzeltme uyarısı (${err.message}).`);
        }
      }

      // B) Auto-complete missing answers & pedagogical student study notes when QA runs with AI enabled!
      if (allowAiRepair && AI && state.meta.answerKeyPlacement !== 'none') {
        const missingAkIndices = [];
        const curQs = Store.getState().questions;
        curQs.forEach((q, idx) => {
          const needsAns = !q.answer;
          const needsNotes = state.meta.includeSolutions && (!q.solution || !q.conceptNote);
          if (needsAns || needsNotes) missingAkIndices.push(idx);
        });

        if (missingAkIndices.length > 0) {
          if (onProgress) {
            onProgress(`Tur ${round}: ${missingAkIndices.length} soru için konu anlatımlı cevap anahtarı otomatik tamamlanıyor...`);
          }
          try {
            const akRes = await AI.generateAnswerKey({
              questions: curQs,
              includeSolutions: Boolean(state.meta.includeSolutions),
              targetIndices: missingAkIndices,
              onStatus: onProgress
            });
            if (akRes?.answers?.length) {
              Store.applyBulkAnswers(akRes.answers);
              actionsLog.push(
                `Tur ${round}: ${akRes.answers.length} sorunun eksik cevap anahtarı ve öğrenci konu anlatım notları otomatik tamamlandı (${akRes.provider}).`
              );
              madeProgress = true;
            }
          } catch (err) {
            actionsLog.push(`Tur ${round}: Cevap anahtarı otomatik tamamlama uyarısı (${err.message}).`);
          }
        }
      }

      // C) Auto-optimize A4 Page Distribution & Overflow (zero-cut / zero-orphan)
      const hasOverflow = errors.some((i) => i.code === 'VERTICAL_OVERFLOW' || i.code === 'OPTION_CLIPPED');
      const hasOrphan = warnings.some((i) => i.code === 'ORPHAN_LAST_PAGE');
      const hasUnbalanced = warnings.some((i) => i.code === 'UNBALANCED_COLUMNS');

      const curMeta = Store.getState().meta;
      if (hasOverflow) {
        if ((curMeta.compactLevel || 0) < 2) {
          const nextLevel = (curMeta.compactLevel || 0) + 1;
          Store.updateMeta({ compactLevel: nextLevel });
          actionsLog.push(`Tur ${round}: Sayfa/şık taşması tespit edildi → Sıkılaştırılmış dizgi (Seviye ${nextLevel}) uygulandı.`);
          madeProgress = true;
        } else if (curMeta.fontSize === 'lg') {
          Store.updateMeta({ fontSize: 'md' });
          actionsLog.push(`Tur ${round}: Taşmayı önlemek için yazı boyutu Standart (md) olarak uyarlandı.`);
          madeProgress = true;
        } else if (curMeta.fontSize === 'md') {
          Store.updateMeta({ fontSize: 'sm' });
          actionsLog.push(`Tur ${round}: Taşmayı önlemek için yazı boyutu Küçük (sm) olarak uyarlandı.`);
          madeProgress = true;
        }
      } else if (hasOrphan) {
        // Test if increasing compactLevel eliminates the lonely 1-question last page cleanly!
        const currentQPages = layoutResult.pages.filter((p) => p.type === 'questions').length;
        let solvedOrphan = false;
        for (const testCompact of [1, 2]) {
          if (testCompact <= (curMeta.compactLevel || 0)) continue;
          const candidateState = {
            ...Store.getState(),
            meta: { ...curMeta, compactLevel: testCompact, balanceLastPage: true }
          };
          const testRes = auditLayout(candidateState);
          const testQPages = testRes.pages.filter((p) => p.type === 'questions').length;
          const testErrors = testRes.issues.filter((i) => i.severity === 'error');
          if (testQPages < currentQPages && testErrors.length === 0) {
            Store.updateMeta({ compactLevel: testCompact, balanceLastPage: true });
            actionsLog.push(`Tur ${round}: Son sayfada tek kalan yetim soru tespit edildi → Sayfa yoğunluğu (Seviye ${testCompact}) optimize edilerek tüm sorular ${testQPages} sayfaya dengeli sığdırıldı.`);
            solvedOrphan = true;
            madeProgress = true;
            break;
          }
        }
        if (!solvedOrphan && !curMeta.balanceLastPage) {
          Store.updateMeta({ balanceLastPage: true });
          actionsLog.push(`Tur ${round}: Sütun dengeleme aktif edildi.`);
          madeProgress = true;
        }
      } else if (hasUnbalanced && !curMeta.balanceLastPage) {
        Store.updateMeta({ balanceLastPage: true });
        actionsLog.push(`Tur ${round}: Son sayfa sol ve sağ sütunlar arasında dengelendi.`);
        madeProgress = true;
      }

      if (!madeProgress) {
        finalReport = {
          status: errors.length > 0 ? 'error' : warnings.length > 0 ? 'warning' : 'passed',
          rounds: round,
          errors,
          warnings,
          allIssues,
          actionsLog,
          totalPages: layoutResult.totalPages,
          checkedAt: new Date().toLocaleTimeString('tr-TR', { hour: '2-digit', minute: '2-digit', second: '2-digit' })
        };
        break;
      }
    }

    if (!finalReport) {
      const inspected = inspectOnly(Store.getState());
      finalReport = {
        ...inspected,
        rounds: MAX_ROUNDS,
        actionsLog
      };
    }

    if (finalReport.status === 'passed' && actionsLog.length === 0) {
      actionsLog.push('Tüm sorular, şıklar, sayfa geçişleri ve sütun dağılımları ilk turda hatasız onaylandı.');
    }

    return finalReport;
  }

  return {
    inspectOnly,
    runFullVerificationLoop
  };
})();
