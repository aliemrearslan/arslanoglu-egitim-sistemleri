// ARSLANOĞLU Eğitim Sistemleri — Kalıcı Ders Kitabı & Yardımcı Kaynak PDF Kütüphanesi
// Masaüstü Modunda: Kalıcı Bilgisayar Diski (~/Documents/ARSLANOGLU_Egitim_Kutuphanesi/kitaplar)
// Web / Mobil PWA Modunda: Tarayıcı Kalıcı IndexedDB
// ARSLANOĞLU YAZILIM & BİLİŞİM SİSTEMLERİ

window.ArslanogluBooks = (() => {
  const DB_NAME = 'ArslanogluTextbooksDB_v1';
  const STORE_NAME = 'books';
  let diskStorageState = null; // null = unchecked, { available, storageDir }
  let migratedIdbToDisk = false;

  function isStaticRemote() {
    const h = window.location.hostname || '';
    return h.endsWith('github.io') || window.location.protocol === 'file:';
  }

  function arrayBufferToBase64(buffer) {
    const bytes = new Uint8Array(buffer);
    const chunkSize = 0x8000;
    const parts = [];
    for (let i = 0; i < bytes.length; i += chunkSize) {
      parts.push(String.fromCharCode.apply(null, bytes.subarray(i, i + chunkSize)));
    }
    return btoa(parts.join(''));
  }

  function ensurePdfJs() {
    if (!window.pdfjsLib) {
      throw new Error('PDF okuyucu kütüphanesi (PDF.js) yüklenemedi.');
    }
    if (!window.pdfjsLib.GlobalWorkerOptions.workerSrc) {
      window.pdfjsLib.GlobalWorkerOptions.workerSrc = './vendor/pdf.worker.min.js';
    }
    return window.pdfjsLib;
  }

  async function checkDiskStorage(force = false) {
    if (!force && diskStorageState !== null) return diskStorageState;
    if (isStaticRemote()) {
      diskStorageState = { available: false, storage: 'indexeddb', storageDir: '' };
      return diskStorageState;
    }
    try {
      const res = await fetch('./api/books', { method: 'GET' });
      if (res.ok) {
        const data = await res.json();
        if (data && data.ok && data.storage === 'disk') {
          diskStorageState = { available: true, storage: 'disk', storageDir: data.storageDir || '' };
          return diskStorageState;
        }
      }
    } catch (_) {}
    diskStorageState = { available: false, storage: 'indexeddb', storageDir: '' };
    return diskStorageState;
  }

  async function getStorageInfo() {
    return checkDiskStorage();
  }

  async function openStorageFolder() {
    const info = await checkDiskStorage();
    if (!info.available) return false;
    const res = await fetch('./api/books/open-folder', { method: 'POST' });
    return res.ok;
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

  async function listIdbBooksRaw() {
    try {
      const db = await openDb();
      return await new Promise((resolve, reject) => {
        const tx = db.transaction(STORE_NAME, 'readonly');
        const req = tx.objectStore(STORE_NAME).getAll();
        req.onsuccess = () => resolve(req.result || []);
        req.onerror = () => reject(req.error);
      });
    } catch (_) {
      return [];
    }
  }

  async function migrateIdbBooksToDiskOnce(existingDiskIds) {
    if (migratedIdbToDisk) return;
    migratedIdbToDisk = true;
    const idbAll = await listIdbBooksRaw();
    for (const rec of idbAll) {
      if (!rec?.id || existingDiskIds.has(rec.id)) continue;
      try {
        await fetch('./api/books', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            id: rec.id,
            title: rec.title,
            subject: rec.subject || '',
            level: rec.level || '',
            fileName: rec.fileName || `${rec.id}.pdf`,
            fileSize: rec.fileSize || 0,
            pageCount: rec.pageCount || 0,
            hasTextLayer: Boolean(rec.hasTextLayer),
            addedAt: rec.addedAt || '',
            addedAtTs: rec.addedAtTs || Date.now(),
            pagesText: rec.pagesText || [],
            pdfBase64: rec.pdfData ? arrayBufferToBase64(rec.pdfData) : ''
          })
        });
      } catch (_) {}
    }
  }

  async function listBooks() {
    const disk = await checkDiskStorage();
    if (disk.available) {
      const res = await fetch('./api/books', { method: 'GET' });
      if (res.ok) {
        const data = await res.json();
        let list = Array.isArray(data.books) ? data.books : [];
        if (!migratedIdbToDisk) {
          const existingIds = new Set(list.map((b) => b.id));
          await migrateIdbBooksToDiskOnce(existingIds);
          const res2 = await fetch('./api/books', { method: 'GET' });
          if (res2.ok) {
            const d2 = await res2.json();
            list = Array.isArray(d2.books) ? d2.books : list;
          }
        }
        return list;
      }
    }

    const raw = await listIdbBooksRaw();
    const items = raw.map((b) => ({
      id: b.id,
      title: b.title,
      subject: b.subject,
      level: b.level,
      fileName: b.fileName,
      fileSize: b.fileSize,
      pageCount: b.pageCount,
      addedAt: b.addedAt,
      addedAtTs: b.addedAtTs || 0,
      hasTextLayer: b.hasTextLayer
    }));
    items.sort((a, b) => (b.addedAtTs || 0) - (a.addedAtTs || 0));
    return items;
  }

  async function getBook(id) {
    const disk = await checkDiskStorage();
    if (disk.available) {
      const res = await fetch(`./api/books/${encodeURIComponent(id)}`, { method: 'GET' });
      if (res.ok) {
        const data = await res.json();
        if (data.ok && data.book) {
          const book = data.book;
          // Lazy-load raw PDF binary only when needed (e.g., scanned PDFs without text layer)
          if (!book.hasTextLayer) {
            try {
              const pdfRes = await fetch(`./api/books/${encodeURIComponent(id)}/pdf`);
              if (pdfRes.ok) {
                book.pdfData = await pdfRes.arrayBuffer();
              }
            } catch (_) {}
          }
          return book;
        }
      }
    }

    const db = await openDb();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const req = tx.objectStore(STORE_NAME).get(id);
      req.onsuccess = () => resolve(req.result || null);
      req.onerror = () => reject(req.error);
    });
  }

  async function deleteBook(id) {
    const disk = await checkDiskStorage();
    if (disk.available) {
      await fetch(`./api/books/${encodeURIComponent(id)}`, { method: 'DELETE' });
    }
    try {
      const db = await openDb();
      await new Promise((resolve, reject) => {
        const tx = db.transaction(STORE_NAME, 'readwrite');
        tx.objectStore(STORE_NAME).delete(id);
        tx.oncomplete = () => resolve(true);
        tx.onerror = () => reject(tx.error);
      });
    } catch (_) {}
    return true;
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

    const disk = await checkDiskStorage();
    if (disk.available) {
      if (onProgress) onProgress('PDF bilgisayar hafızasına kalıcı olarak kaydediliyor...');
      const res = await fetch('./api/books', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          id: record.id,
          title: record.title,
          subject: record.subject,
          level: record.level,
          fileName: record.fileName,
          fileSize: record.fileSize,
          pageCount: record.pageCount,
          hasTextLayer: record.hasTextLayer,
          addedAt: record.addedAt,
          addedAtTs: record.addedAtTs,
          pagesText: record.pagesText,
          pdfBase64: arrayBufferToBase64(pdfCopy)
        })
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error(err.error || 'PDF kalıcı diske kaydedilemedi.');
      }
      return record;
    }

    // Fallback: Browser IndexedDB (GitHub Pages / mobile PWA)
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
    const cappedEnd = Math.min(e, s + 14);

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
    if (combined.length < 120) {
      let pdfBuf = book.pdfData;
      if (!pdfBuf) {
        const disk = await checkDiskStorage();
        if (disk.available) {
          const pdfRes = await fetch(`./api/books/${encodeURIComponent(book.id)}/pdf`);
          if (pdfRes.ok) pdfBuf = await pdfRes.arrayBuffer();
        }
      }
      if (pdfBuf) {
        const imgPages = pageNums.slice(0, 5);
        const images = await renderPagesFromBuffer(pdfBuf, imgPages, 1.65, onProgress);
        return { startPage: s, endPage: imgPages[imgPages.length - 1], text: combined, images, isScanned: true };
      }
    }

    return { startPage: s, endPage: cappedEnd, text: combined.slice(0, 18000), images: [], isScanned: false };
  }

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
    getStorageInfo,
    openStorageFolder,
    listBooks,
    getBook,
    deleteBook,
    addBookFromFile,
    searchInBook,
    extractRangeContent,
    extractTestPdfPages
  };
})();
