// ARSLANOĞLU Eğitim Sistemleri — High-DPI Direct PDF Exporter & Print Engine
// ARSLANOĞLU YAZILIM & BİLİŞİM SİSTEMLERİ

window.ArslanogluPdfExporter = (() => {
  function sanitizeFilename(name) {
    const trMap = { ç: 'c', Ç: 'C', ğ: 'g', Ğ: 'G', ı: 'i', İ: 'I', ö: 'o', Ö: 'O', ş: 's', Ş: 'S', ü: 'u', Ü: 'U' };
    const clean = String(name || 'Calisma_Kagidi')
      .replace(/[çÇğĞıİöÖşŞüÜ]/g, (ch) => trMap[ch] || ch)
      .replace(/[^a-zA-Z0-9_-]+/g, '_')
      .replace(/^_+|_+$/g, '')
      .slice(0, 60);
    return `ARSLANOGLU_${clean || 'Calisma_Kagidi'}.pdf`;
  }

  function waitForImages(container) {
    const imgs = Array.from(container.querySelectorAll('img'));
    return Promise.all(
      imgs.map(
        (img) =>
          new Promise((resolve) => {
            if (img.complete && img.naturalWidth > 0) return resolve();
            img.onload = resolve;
            img.onerror = resolve;
            setTimeout(resolve, 2500);
          })
      )
    );
  }

  async function downloadPdf(state, onProgress) {
    if (!window.html2canvas || !window.jspdf || !window.jspdf.jsPDF) {
      throw new Error('PDF kütüphanesi yüklenemedi. Sayfayı yenileyip tekrar deneyin.');
    }

    const { htmlList } = window.ArslanogluPaginator.renderSheetsHtml(state);
    if (!htmlList.length) {
      throw new Error('Dışa aktarılacak sayfa bulunamadı.');
    }

    // Mount unscaled A4 sheets offscreen for crisp pixel-exact rendering
    const host = document.createElement('div');
    host.style.cssText =
      'position:fixed; left:-12000px; top:0; width:794px; background:#fff; z-index:-1;';
    host.innerHTML = htmlList.join('');
    document.body.appendChild(host);

    try {
      await waitForImages(host);

      const sheets = Array.from(host.querySelectorAll('.a4-sheet'));
      const { jsPDF } = window.jspdf;
      const pdf = new jsPDF({
        orientation: 'portrait',
        unit: 'mm',
        format: 'a4',
        compress: true
      });

      for (let i = 0; i < sheets.length; i++) {
        if (onProgress) onProgress(`PDF sayfası oluşturuluyor (${i + 1}/${sheets.length})...`);
        const canvas = await window.html2canvas(sheets[i], {
          scale: 2.4,
          useCORS: true,
          allowTaint: false,
          backgroundColor: '#ffffff',
          width: 794,
          height: 1123,
          windowWidth: 794,
          windowHeight: 1123
        });

        const imgData = canvas.toDataURL('image/jpeg', 0.94);
        if (i > 0) pdf.addPage('a4', 'portrait');
        pdf.addImage(imgData, 'JPEG', 0, 0, 210, 297, undefined, 'FAST');
      }

      const filename = sanitizeFilename(state.meta.title);
      pdf.save(filename);
      return filename;
    } finally {
      document.body.removeChild(host);
    }
  }

  async function printVectorPdf(state) {
    const { htmlList } = window.ArslanogluPaginator.renderSheetsHtml(state);
    let root = document.getElementById('print-root');
    if (!root) {
      root = document.createElement('div');
      root.id = 'print-root';
      document.body.appendChild(root);
    }
    root.innerHTML = htmlList.join('');
    await waitForImages(root);
    window.print();
  }

  return {
    downloadPdf,
    printVectorPdf
  };
})();
