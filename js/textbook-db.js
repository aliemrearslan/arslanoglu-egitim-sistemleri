// ARSLANOĞLU Eğitim Sistemleri — Ders Kitabı PDF Kütüphanesi (IndexedDB + PDF.js)
// ARSLANOĞLU YAZILIM & BİLİŞİM SİSTEMLERİ

window.ArslanogluBooks = (() => {
  const DB_NAME = 'ArslanogluTextbooksDB_v1';
  const STORE_NAME = 'books';

  function ensurePdfJs() {
    if (!window.pdfjsLib) {
      throw new Error('PDF okuyucu kütüphanesi (PDF.js) yüklenemedi.');
    }
    if (!window.pdfjsLib.GlobalWorkerOptions.workerSrc) {
      window.pdfjsLib.GlobalWorkerOptions.workerSrc = './vendor/pdf.worker.min.js';
    }
    return window.pdfjsLib;
  }

  function openDb() {
    return new Promise((resolve, reject) => {
      const req = indexedDB.open(DB_NAME, 1);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(STORE_NAME)) {
          db.createObjectStore(STORE_NAME, { keyPath: 'id' });
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error || new Error('Kitaplık veritabanı açılamadı.'));
    });
  }

  async function listBooks() {
    const db = await openDb();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const req = tx.objectStore(STORE_NAME).getAll();
      req.onsuccess = () => {
        const items = (req.result || []).map((b) => ({
          id: b.id,
          title: b.title,
          subject: b.subject,
          level: b.level,
          fileName: b.fileName,
          fileSize: b.fileSize,
          pageCount: b.pageCount,
          addedAt: b.addedAt,
          hasTextLayer: b.hasTextLayer
        }));
        items.sort((a, b) => (b.addedAtTs || 0) - (a.addedAtTs || 0));
        resolve(items);
      };
      req.onerror = () => reject(req.error);
    });
  }

  async function getBook(id) {
    const db = await openDb();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const req = tx.objectStore(STORE_NAME).get(id);
      req.onsuccess = () => resolve(req.result || null);
      req.onerror = () => reject(req.error);
    });
  }

  async function deleteBook(id) {
    const db = await openDb();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).delete(id);
      tx.oncomplete = () => resolve(true);
      tx.onerror = () => reject(tx.error);
    });
  }

  function cleanPdfText(items) {
    let out = '';
    let lastY = null;
    for (const item of items) {
      const str = item.str || '';
      const y = item.transform ? Math.round(item.transform[5]) : null;
      if (lastY !== null && y !== null && Math.abs(y - lastY) > 6) {
        out += '\n';
      } else if (out && !out.endsWith(' ') && !out.endsWith('\n') && str && !str.startsWith(' ')) {
        out += ' ';
      }
      out += str;
      if (y !== null) lastY = y;
    }
    return out.replace(/[ \t]{2,}/g, ' ').replace(/\n{3,}/g, '\n\n').trim();
  }

  async function addBookFromFile(file, meta = {}, onProgress) {
    const pdfjs = ensurePdfJs();
    const arrayBuffer = await file.arrayBuffer();
    const pdfCopy = arrayBuffer.slice(0);

    const loadingTask = pdfjs.getDocument({ data: new Uint8Array(arrayBuffer) });
    const pdf = await loadingTask.promise;
    const total = pdf.numPages;
    const pagesText = [];
    let nonEmptyPages = 0;

    for (let p = 1; p <= total; p++) {
      if (onProgress && (p === 1 || p % 5 === 0 || p === total)) {
        onProgress(`Kitap hafızaya alınıyor: Sayfa ${p} / ${total}`);
      }
      const page = await pdf.getPage(p);
      const tc = await page.getTextContent();
      const text = cleanPdfText(tc.items || []);
      if (text.length >= 40) nonEmptyPages++;
      pagesText.push(text);
    }

    const cleanTitle = (meta.title || file.name.replace(/\.pdf$/i, '')).trim();
    const record = {
      id: 'book_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 6),
      title: cleanTitle || 'Ders Kitabı',
      subject: (meta.subject || '').trim(),
      level: (meta.level || '').trim(),
      fileName: file.name,
      fileSize: file.size,
      pageCount: total,
      hasTextLayer: nonEmptyPages >= Math.max(1, Math.floor(total * 0.15)),
      addedAt: new Date().toLocaleDateString('tr-TR'),
      addedAtTs: Date.now(),
      pagesText,
      pdfData: pdfCopy
    };

    const db = await openDb();
    await new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).put(record);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error || new Error('Kitap belleğe kaydedilemedi.'));
    });

    return record;
  }

  function searchInBook(book, query) {
    if (!book || !Array.isArray(book.pagesText)) return [];
    const q = String(query || '').toLocaleLowerCase('tr-TR').trim();
    if (!q) return [];
    const terms = q.split(/\s+/).filter((t) => t.length >= 2);
    if (!terms.length) return [];

    const matches = [];
    book.pagesText.forEach((txt, idx) => {
      const low = (txt || '').toLocaleLowerCase('tr-TR');
      if (!low) return;
      let score = 0;
      let firstPos = -1;
      for (const term of terms) {
        const pos = low.indexOf(term);
        if (pos !== -1) {
          score++;
          if (firstPos === -1) firstPos = pos;
        }
      }
      if (score > 0) {
        const start = Math.max(0, firstPos - 45);
        const snippet = txt.slice(start, start + 150).replace(/\s+/g, ' ').trim();
        matches.push({ page: idx + 1, score, snippet });
      }
    });

    matches.sort((a, b) => b.score - a.score || a.page - b.page);
    return matches.slice(0, 12);
  }

  async function renderPagesFromBuffer(pdfData, pageNumbers, scale = 1.65, onProgress) {
    const pdfjs = ensurePdfJs();
    const dataCopy = new Uint8Array(pdfData.slice(0));
    const pdf = await pdfjs.getDocument({ data: dataCopy }).promise;
    const images = [];

    for (let i = 0; i < pageNumbers.length; i++) {
      const pNum = pageNumbers[i];
      if (pNum < 1 || pNum > pdf.numPages) continue;
      if (onProgress) onProgress(`PDF Sayfası görselleştiriliyor (${i + 1}/${pageNumbers.length})...`);
      const page = await pdf.getPage(pNum);
      const viewport = page.getViewport({ scale });
      const canvas = document.createElement('canvas');
      canvas.width = Math.round(viewport.width);
      canvas.height = Math.round(viewport.height);
      const ctx = canvas.getContext('2d');
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      await page.render({ canvasContext: ctx, viewport }).promise;
      images.push(canvas.toDataURL('image/jpeg', 0.88));
    }
    return images;
  }

  async function extractRangeContent(book, startPage, endPage, onProgress) {
    const s = Math.max(1, Math.min(book.pageCount, parseInt(startPage, 10) || 1));
    const e = Math.max(s, Math.min(book.pageCount, parseInt(endPage, 10) || s));
    const cappedEnd = Math.min(e, s + 14); // max 15 pages per generation pass for crisp focus

    let combined = '';
    const pageNums = [];
    for (let p = s; p <= cappedEnd; p++) {
      pageNums.push(p);
      const t = (book.pagesText?.[p - 1] || '').trim();
      if (t) {
        combined += `\n--- SAYFA ${p} ---\n${t}\n`;
      }
    }

    combined = combined.trim();
    // If scanned PDF (very little text), render up to 5 pages as JPEG images for Vision/OCR
    if (combined.length < 120 && book.pdfData) {
      const imgPages = pageNums.slice(0, 5);
      const images = await renderPagesFromBuffer(book.pdfData, imgPages, 1.65, onProgress);
      return { startPage: s, endPage: imgPages[imgPages.length - 1], text: combined, images, isScanned: true };
    }

    return { startPage: s, endPage: cappedEnd, text: combined.slice(0, 18000), images: [], isScanned: false };
  }

  // Convert an uploaded multi-question test PDF file into images + text per page
  async function extractTestPdfPages(file, maxPages = 12, onProgress) {
    const pdfjs = ensurePdfJs();
    const buf = await file.arrayBuffer();
    const pdf = await pdfjs.getDocument({ data: new Uint8Array(buf.slice(0)) }).promise;
    const count = Math.min(pdf.numPages, maxPages);
    const pages = [];

    for (let p = 1; p <= count; p++) {
      if (onProgress) onProgress(`Soru PDF'i hazırlanıyor: Sayfa ${p} / ${count}`);
      const page = await pdf.getPage(p);
      const tc = await page.getTextContent();
      const text = cleanPdfText(tc.items || []);
      const viewport = page.getViewport({ scale: 1.75 });
      const canvas = document.createElement('canvas');
      canvas.width = Math.round(viewport.width);
      canvas.height = Math.round(viewport.height);
      const ctx = canvas.getContext('2d');
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      await page.render({ canvasContext: ctx, viewport }).promise;
      pages.push({
        pageNumber: p,
        imageDataUrl: canvas.toDataURL('image/jpeg', 0.88),
        text
      });
    }
    return { totalPdfPages: pdf.numPages, pages };
  }

  return {
    listBooks,
    getBook,
    deleteBook,
    addBookFromFile,
    searchInBook,
    extractRangeContent,
    extractTestPdfPages
  };
})();
