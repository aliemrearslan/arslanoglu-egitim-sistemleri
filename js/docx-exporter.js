// ARSLANOĞLU Eğitim Sistemleri — Genuine Microsoft Word (.docx) OOXML Exporter
// Two-Column A4 Soru Bankası + Center-Column ARSLANOĞLU Brand Highlight + Footer + Back-Page Answer Key
// ARSLANOĞLU YAZILIM & BİLİŞİM SİSTEMLERİ

window.ArslanogluDocxExporter = (() => {
  const THEME_COLORS = {
    navy: { primary: '14213D', accent: 'C59227', soft: 'FAF7EF' },
    emerald: { primary: '064E3B', accent: 'B8860B', soft: 'F0FDF8' },
    burgundy: { primary: '6B1D2F', accent: 'C59227', soft: 'FDF5F6' },
    slate: { primary: '1F2937', accent: '475569', soft: 'F8FAFC' },
    bw: { primary: '111111', accent: '333333', soft: 'F5F5F5' }
  };

  function xmlEsc(str) {
    return String(str || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&apos;');
  }

  function sanitizeFilename(name) {
    const trMap = { ç: 'c', Ç: 'C', ğ: 'g', Ğ: 'G', ı: 'i', İ: 'I', ö: 'o', Ö: 'O', ş: 's', Ş: 'S', ü: 'u', Ü: 'U' };
    const clean = String(name || 'Calisma_Kagidi')
      .replace(/[çÇğĞıİöÖşŞüÜ]/g, (ch) => trMap[ch] || ch)
      .replace(/[^a-zA-Z0-9_-]+/g, '_')
      .replace(/^_+|_+$/g, '')
      .slice(0, 60);
    return `ARSLANOGLU_${clean || 'Calisma_Kagidi'}.docx`;
  }

  function formatDateTR(iso) {
    if (!iso) return '';
    const p = iso.split('-');
    return p.length === 3 ? `${p[2]}.${p[1]}.${p[0]}` : iso;
  }

  function dataUrlToBytes(dataUrl) {
    const match = /^data:image\/(png|jpeg|jpg|webp);base64,(.+)$/i.exec(dataUrl || '');
    if (!match) return null;
    const ext = match[1].toLowerCase() === 'jpg' ? 'jpeg' : match[1].toLowerCase();
    const bin = atob(match[2]);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    return { ext, bytes };
  }

  async function urlToImageInfo(url) {
    try {
      if (url.startsWith('data:')) {
        const parsed = dataUrlToBytes(url);
        if (!parsed) return null;
        const dims = await measureImageDims(url);
        return { ...parsed, ...dims };
      }
      const res = await fetch(url);
      if (!res.ok) return null;
      const blob = await res.blob();
      const dataUrl = await new Promise((resolve) => {
        const fr = new FileReader();
        fr.onload = () => resolve(fr.result);
        fr.readAsDataURL(blob);
      });
      const parsed = dataUrlToBytes(dataUrl);
      if (!parsed) return null;
      const dims = await measureImageDims(dataUrl);
      return { ...parsed, ...dims };
    } catch (_) {
      return null;
    }
  }

  function measureImageDims(dataUrl) {
    return new Promise((resolve) => {
      const img = new Image();
      img.onload = () => resolve({ width: img.naturalWidth || 400, height: img.naturalHeight || 300 });
      img.onerror = () => resolve({ width: 400, height: 300 });
      img.src = dataUrl;
    });
  }

  function makeInlineImageDrawing(rId, docPrId, name, cxEmu, cyEmu) {
    return `<w:drawing>
      <wp:inline distT="0" distB="0" distL="0" distR="0">
        <wp:extent cx="${cxEmu}" cy="${cyEmu}"/>
        <wp:effectExtent l="0" t="0" r="0" b="0"/>
        <wp:docPr id="${docPrId}" name="${xmlEsc(name)}"/>
        <wp:cNvGraphicFramePr>
          <a:graphicFrameLocks xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" noChangeAspect="1"/>
        </wp:cNvGraphicFramePr>
        <a:graphic xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main">
          <a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/picture">
            <pic:pic xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture">
              <pic:nvPicPr>
                <pic:cNvPr id="${docPrId}" name="${xmlEsc(name)}"/>
                <pic:cNvPicPr/>
              </pic:nvPicPr>
              <pic:blipFill>
                <a:blip r:embed="${rId}"/>
                <a:stretch><a:fillRect/></a:stretch>
              </pic:blipFill>
              <pic:spPr>
                <a:xfrm>
                  <a:off x="0" y="0"/>
                  <a:ext cx="${cxEmu}" cy="${cyEmu}"/>
                </a:xfrm>
                <a:prstGeom prst="rect"><a:avLst/></a:prstGeom>
              </pic:spPr>
            </pic:pic>
          </a:graphicData>
        </a:graphic>
      </wp:inline>
    </w:drawing>`;
  }

  function buildMultilineRuns(text, rPrXml) {
    const lines = String(text || '').split('\n');
    return lines
      .map((line, i) => {
        const br = i > 0 ? '<w:br/>' : '';
        return `<w:r>${rPrXml}${br}<w:t xml:space="preserve">${xmlEsc(line)}</w:t></w:r>`;
      })
      .join('');
  }

  function buildHeaderXml(meta, colors, hasLogo) {
    const BRAND = window.ArslanogluStore.BRAND;
    const rightText = [meta.subject, meta.level, meta.title].filter(Boolean).join(' • ');

    // VML vertical center-column brand highlight repeats on every page right between the two columns
    const centerColumnStamp = `<w:r>
      <w:pict>
        <v:shapetype id="_x0000_t136" coordsize="21600,21600" o:spt="136" adj="10800" path="m@7,l@8,m@5,21600l@6,21600e">
          <v:formulas>
            <v:f eqn="sum #0 0 10800"/><v:f eqn="prod #0 2 1"/><v:f eqn="sum 21600 0 @1"/>
            <v:f eqn="sum 0 0 @2"/><v:f eqn="sum 21600 0 @3"/><v:f eqn="if @0 @3 0"/>
            <v:f eqn="if @0 21600 @1"/><v:f eqn="if @0 0 @2"/><v:f eqn="if @0 @4 21600"/>
            <v:f eqn="mid @5 @6"/><v:f eqn="mid @8 @5"/><v:f eqn="mid @7 @8"/>
            <v:f eqn="mid @6 @7"/><v:f eqn="sum @6 0 @5"/>
          </v:formulas>
          <v:path textpathok="t" o:connecttype="custom" o:connectlocs="@9,0;@10,10800;@11,21600;@12,10800" o:connectangles="270,180,90,0"/>
          <v:textpath on="t" fitshape="t"/>
          <v:handles><v:h position="#0,bottomRight" xrange="6629,14971"/></v:handles>
        </v:shapetype>
        <v:shape id="ArslanogluCenterColumnStamp" type="#_x0000_t136"
          style="position:absolute;margin-left:0;margin-top:0;width:240pt;height:14pt;rotation:270;z-index:-251657216;mso-position-horizontal:center;mso-position-horizontal-relative:page;mso-position-vertical:center;mso-position-vertical-relative:page"
          fillcolor="#${colors.accent}" stroked="f">
          <v:fill opacity="0.72"/>
          <v:textpath style="font-family:&quot;Calibri&quot;;font-size:10pt;font-weight:bold" string="• ARSLANOĞLU EĞİTİM SİSTEMLERİ •"/>
        </v:shape>
      </w:pict>
    </w:r>`;

    const logoRun = hasLogo
      ? `<w:r>${makeInlineImageDrawing('rIdLogoHdr', 101, 'ArslanogluLogoHeader', 228600, 228600)}</w:r><w:r><w:t xml:space="preserve">  </w:t></w:r>`
      : '';

    return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:hdr xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"
       xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"
       xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing"
       xmlns:v="urn:schemas-microsoft-com:vml"
       xmlns:o="urn:schemas-microsoft-com:office:office">
  <w:p>
    <w:pPr>
      <w:pBdr>
        <w:bottom w:val="single" w:sz="6" w:space="4" w:color="${colors.accent}"/>
      </w:pBdr>
      <w:tabs><w:tab w:val="right" w:pos="10206"/></w:tabs>
      <w:spacing w:after="60"/>
    </w:pPr>
    ${centerColumnStamp}
    ${logoRun}
    <w:r>
      <w:rPr><w:b/><w:color w:val="${colors.primary}"/><w:sz w:val="17"/></w:rPr>
      <w:t>${xmlEsc(BRAND.appName)}</w:t>
    </w:r>
    <w:r><w:tab/></w:r>
    <w:r>
      <w:rPr><w:color w:val="4B5563"/><w:sz w:val="16"/></w:rPr>
      <w:t>${xmlEsc(rightText)}</w:t>
    </w:r>
  </w:p>
</w:hdr>`;
  }

  function buildFooterXml(colors) {
    const BRAND = window.ArslanogluStore.BRAND;
    return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:ftr xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
  <w:tbl>
    <w:tblPr>
      <w:tblW w:w="10206" w:type="dxa"/>
      <w:tblBorders>
        <w:top w:val="double" w:sz="8" w:space="0" w:color="${colors.accent}"/>
        <w:left w:val="none"/><w:bottom w:val="none"/><w:right w:val="none"/>
        <w:insideH w:val="none"/><w:insideV w:val="none"/>
      </w:tblBorders>
    </w:tblPr>
    <w:tblGrid>
      <w:gridCol w:w="3400"/>
      <w:gridCol w:w="4706"/>
      <w:gridCol w:w="2100"/>
    </w:tblGrid>
    <w:tr>
      <w:tc>
        <w:tcPr><w:tcW w:w="3400" w:type="dxa"/><w:tcMar><w:top w:w="80" w:type="dxa"/></w:tcMar></w:tcPr>
        <w:p>
          <w:pPr><w:spacing w:before="40" w:after="0"/></w:pPr>
          <w:r><w:rPr><w:b/><w:color w:val="${colors.primary}"/><w:sz w:val="16"/></w:rPr>
            <w:t>${xmlEsc(BRAND.appName)}</w:t></w:r>
        </w:p>
      </w:tc>
      <w:tc>
        <w:tcPr><w:tcW w:w="4706" w:type="dxa"/><w:tcMar><w:top w:w="80" w:type="dxa"/></w:tcMar></w:tcPr>
        <w:p>
          <w:pPr><w:jc w:val="center"/><w:spacing w:before="40" w:after="0"/></w:pPr>
          <w:r><w:rPr><w:b/><w:color w:val="${colors.accent}"/><w:sz w:val="15"/></w:rPr>
            <w:t>${xmlEsc(BRAND.company)}</w:t></w:r>
        </w:p>
      </w:tc>
      <w:tc>
        <w:tcPr><w:tcW w:w="2100" w:type="dxa"/><w:tcMar><w:top w:w="80" w:type="dxa"/></w:tcMar></w:tcPr>
        <w:p>
          <w:pPr><w:jc w:val="right"/><w:spacing w:before="40" w:after="0"/></w:pPr>
          <w:r><w:rPr><w:b/><w:color w:val="${colors.primary}"/><w:sz w:val="16"/></w:rPr><w:t xml:space="preserve">Sayfa </w:t></w:r>
          <w:fldSimple w:instr=" PAGE "><w:r><w:rPr><w:b/><w:color w:val="${colors.primary}"/><w:sz w:val="16"/></w:rPr><w:t>1</w:t></w:r></w:fldSimple>
          <w:r><w:rPr><w:b/><w:color w:val="${colors.primary}"/><w:sz w:val="16"/></w:rPr><w:t xml:space="preserve"> / </w:t></w:r>
          <w:fldSimple w:instr=" NUMPAGES "><w:r><w:rPr><w:b/><w:color w:val="${colors.primary}"/><w:sz w:val="16"/></w:rPr><w:t>1</w:t></w:r></w:fldSimple>
        </w:p>
      </w:tc>
    </w:tr>
  </w:tbl>
</w:ftr>`;
  }

  function buildBannerTableXml(meta, totalQuestions, colors, hasLogo) {
    const BRAND = window.ArslanogluStore.BRAND;
    const isBW = meta.theme === 'bw';
    const bgFill = isBW ? 'FFFFFF' : colors.primary;
    const fgText = isBW ? '111111' : 'FFFFFF';
    const eyebrowColor = isBW ? '333333' : 'F3D586';
    const subParts = [meta.schoolName, meta.subject, meta.level].filter(Boolean).join(' • ') || 'Çalışma Kağıdı';

    const metaInfo = [];
    if (meta.date) metaInfo.push(`Tarih: ${formatDateTR(meta.date)}`);
    metaInfo.push(`Soru: ${totalQuestions}`);
    if (meta.teacherName) metaInfo.push(`Öğretmen: ${meta.teacherName}`);

    const logoCell = hasLogo
      ? `<w:tc>
          <w:tcPr>
            <w:tcW w:w="950" w:type="dxa"/>
            <w:shd w:val="clear" w:color="auto" w:fill="${bgFill}"/>
            <w:vAlign w:val="center"/>
            <w:tcMar><w:top w:w="100" w:type="dxa"/><w:bottom w:w="100" w:type="dxa"/><w:left w:w="120" w:type="dxa"/><w:right w:w="80" w:type="dxa"/></w:tcMar>
          </w:tcPr>
          <w:p><w:pPr><w:jc w:val="center"/><w:spacing w:before="0" w:after="0"/></w:pPr>
            <w:r>${makeInlineImageDrawing('rIdLogoDoc', 102, 'ArslanogluBannerLogo', 440000, 440000)}</w:r>
          </w:p>
        </w:tc>`
      : '';

    const titleColW = hasLogo ? 6856 : 7806;

    const studentRow = meta.showStudentBar
      ? `<w:tr>
          <w:tc>
            <w:tcPr>
              <w:gridSpan w:val="${hasLogo ? 3 : 2}"/>
              <w:tcW w:w="10206" w:type="dxa"/>
              <w:shd w:val="clear" w:color="auto" w:fill="${colors.soft}"/>
              <w:tcBorders><w:top w:val="single" w:sz="12" w:space="0" w:color="${colors.accent}"/></w:tcBorders>
              <w:tcMar><w:top w:w="90" w:type="dxa"/><w:bottom w:w="90" w:type="dxa"/><w:left w:w="150" w:type="dxa"/><w:right w:w="150" w:type="dxa"/></w:tcMar>
            </w:tcPr>
            <w:p>
              <w:pPr><w:spacing w:before="0" w:after="0"/></w:pPr>
              <w:r><w:rPr><w:b/><w:color w:val="${colors.primary}"/><w:sz w:val="18"/></w:rPr>
                <w:t xml:space="preserve">Adı Soyadı: ....................................................     Sınıf / No: ......................     Doğru / Yanlış: ............</w:t></w:r>
            </w:p>
          </w:tc>
        </w:tr>`
      : '';

    return `<w:tbl>
      <w:tblPr>
        <w:tblW w:w="10206" w:type="dxa"/>
        <w:tblBorders>
          <w:top w:val="single" w:sz="10" w:space="0" w:color="${colors.primary}"/>
          <w:left w:val="single" w:sz="10" w:space="0" w:color="${colors.primary}"/>
          <w:bottom w:val="single" w:sz="10" w:space="0" w:color="${colors.primary}"/>
          <w:right w:val="single" w:sz="10" w:space="0" w:color="${colors.primary}"/>
          <w:insideH w:val="none"/><w:insideV w:val="none"/>
        </w:tblBorders>
      </w:tblPr>
      <w:tblGrid>
        ${hasLogo ? '<w:gridCol w:w="950"/>' : ''}
        <w:gridCol w:w="${titleColW}"/>
        <w:gridCol w:w="2400"/>
      </w:tblGrid>
      <w:tr>
        ${logoCell}
        <w:tc>
          <w:tcPr>
            <w:tcW w:w="${titleColW}" w:type="dxa"/>
            <w:shd w:val="clear" w:color="auto" w:fill="${bgFill}"/>
            <w:vAlign w:val="center"/>
            <w:tcMar><w:top w:w="110" w:type="dxa"/><w:bottom w:w="110" w:type="dxa"/><w:left w:w="120" w:type="dxa"/><w:right w:w="100" w:type="dxa"/></w:tcMar>
          </w:tcPr>
          <w:p><w:pPr><w:spacing w:before="0" w:after="20"/></w:pPr>
            <w:r><w:rPr><w:b/><w:color w:val="${eyebrowColor}"/><w:sz w:val="16"/></w:rPr><w:t>${xmlEsc(BRAND.appName.toUpperCase())}</w:t></w:r>
          </w:p>
          <w:p><w:pPr><w:spacing w:before="0" w:after="25"/></w:pPr>
            <w:r><w:rPr><w:b/><w:color w:val="${fgText}"/><w:sz w:val="26"/></w:rPr><w:t>${xmlEsc(meta.title || 'Çalışma Kağıdı')}</w:t></w:r>
          </w:p>
          <w:p><w:pPr><w:spacing w:before="0" w:after="0"/></w:pPr>
            <w:r><w:rPr><w:color w:val="${fgText}"/><w:sz w:val="18"/></w:rPr><w:t>${xmlEsc(subParts)}</w:t></w:r>
          </w:p>
        </w:tc>
        <w:tc>
          <w:tcPr>
            <w:tcW w:w="2400" w:type="dxa"/>
            <w:shd w:val="clear" w:color="auto" w:fill="${bgFill}"/>
            <w:vAlign w:val="center"/>
            <w:tcMar><w:top w:w="110" w:type="dxa"/><w:bottom w:w="110" w:type="dxa"/><w:left w:w="80" w:type="dxa"/><w:right w:w="140" w:type="dxa"/></w:tcMar>
          </w:tcPr>
          ${metaInfo
            .map(
              (line) => `<w:p><w:pPr><w:jc w:val="right"/><w:spacing w:before="0" w:after="25"/></w:pPr>
                <w:r><w:rPr><w:color w:val="${fgText}"/><w:sz w:val="16"/></w:rPr><w:t>${xmlEsc(line)}</w:t></w:r>
              </w:p>`
            )
            .join('')}
        </w:tc>
      </w:tr>
      ${studentRow}
    </w:tbl>`;
  }

  function buildAnswerKeyXml(meta, questions, colors) {
    const BRAND = window.ArslanogluStore.BRAND;
    const isBW = meta.theme === 'bw';
    const bgFill = isBW ? 'F3F4F6' : colors.primary;
    const fgText = isBW ? '111111' : 'FFFFFF';

    let xml = `<w:tbl>
      <w:tblPr>
        <w:tblW w:w="10206" w:type="dxa"/>
        <w:tblBorders>
          <w:top w:val="single" w:sz="8" w:space="0" w:color="${colors.primary}"/>
          <w:left w:val="single" w:sz="8" w:space="0" w:color="${colors.primary}"/>
          <w:bottom w:val="single" w:sz="16" w:space="0" w:color="${colors.accent}"/>
          <w:right w:val="single" w:sz="8" w:space="0" w:color="${colors.primary}"/>
        </w:tblBorders>
      </w:tblPr>
      <w:tblGrid><w:gridCol w:w="6806"/><w:gridCol w:w="3400"/></w:tblGrid>
      <w:tr>
        <w:tc>
          <w:tcPr><w:tcW w:w="6806" w:type="dxa"/><w:shd w:val="clear" w:color="auto" w:fill="${bgFill}"/>
            <w:tcMar><w:top w:w="120" w:type="dxa"/><w:bottom w:w="120" w:type="dxa"/><w:left w:w="160" w:type="dxa"/></w:tcMar></w:tcPr>
          <w:p><w:pPr><w:spacing w:before="0" w:after="20"/></w:pPr>
            <w:r><w:rPr><w:b/><w:color w:val="${fgText}"/><w:sz w:val="28"/></w:rPr><w:t>CEVAP ANAHTARI</w:t></w:r></w:p>
          <w:p><w:pPr><w:spacing w:before="0" w:after="0"/></w:pPr>
            <w:r><w:rPr><w:color w:val="${fgText}"/><w:sz w:val="18"/></w:rPr><w:t>${xmlEsc(meta.title || 'Çalışma Kağıdı')}</w:t></w:r></w:p>
        </w:tc>
        <w:tc>
          <w:tcPr><w:tcW w:w="3400" w:type="dxa"/><w:shd w:val="clear" w:color="auto" w:fill="${bgFill}"/><w:vAlign w:val="center"/>
            <w:tcMar><w:right w:w="160" w:type="dxa"/></w:tcMar></w:tcPr>
          <w:p><w:pPr><w:jc w:val="right"/><w:spacing w:before="0" w:after="20"/></w:pPr>
            <w:r><w:rPr><w:b/><w:color w:val="${fgText}"/><w:sz w:val="18"/></w:rPr><w:t>${xmlEsc(BRAND.appName)}</w:t></w:r></w:p>
          <w:p><w:pPr><w:jc w:val="right"/><w:spacing w:before="0" w:after="0"/></w:pPr>
            <w:r><w:rPr><w:color w:val="${fgText}"/><w:sz w:val="17"/></w:rPr><w:t>Toplam ${questions.length} Soru</w:t></w:r></w:p>
        </w:tc>
      </w:tr>
    </w:tbl>
    <w:p><w:pPr><w:spacing w:before="140" w:after="80"/></w:pPr></w:p>`;

    // 5-pair (10-column) answer key matrix
    const pairsPerRow = 5;
    const rows = Math.ceil(questions.length / pairsPerRow);
    const numW = 860;
    const ansW = 1181;

    xml += `<w:tbl>
      <w:tblPr>
        <w:tblW w:w="10205" w:type="dxa"/>
        <w:tblBorders>
          <w:top w:val="single" w:sz="6" w:space="0" w:color="CBD5E1"/>
          <w:left w:val="single" w:sz="6" w:space="0" w:color="CBD5E1"/>
          <w:bottom w:val="single" w:sz="6" w:space="0" w:color="CBD5E1"/>
          <w:right w:val="single" w:sz="6" w:space="0" w:color="CBD5E1"/>
          <w:insideH w:val="single" w:sz="4" w:space="0" w:color="CBD5E1"/>
          <w:insideV w:val="single" w:sz="4" w:space="0" w:color="CBD5E1"/>
        </w:tblBorders>
      </w:tblPr>
      <w:tblGrid>${Array.from({ length: pairsPerRow })
        .map(() => `<w:gridCol w:w="${numW}"/><w:gridCol w:w="${ansW}"/>`)
        .join('')}</w:tblGrid>`;

    for (let r = 0; r < rows; r++) {
      xml += '<w:tr>';
      for (let c = 0; c < pairsPerRow; c++) {
        const idx = r * pairsPerRow + c;
        const q = questions[idx];
        const numLabel = q ? String(idx + 1) : '';
        const ansLabel = q ? (q.answer || '—') : '';
        xml += `<w:tc>
          <w:tcPr><w:tcW w:w="${numW}" w:type="dxa"/><w:shd w:val="clear" w:color="auto" w:fill="${colors.soft}"/>
            <w:tcMar><w:top w:w="70" w:type="dxa"/><w:bottom w:w="70" w:type="dxa"/></w:tcMar></w:tcPr>
          <w:p><w:pPr><w:jc w:val="center"/><w:spacing w:before="0" w:after="0"/></w:pPr>
            <w:r><w:rPr><w:b/><w:color w:val="${colors.primary}"/><w:sz w:val="20"/></w:rPr><w:t>${xmlEsc(numLabel)}</w:t></w:r></w:p>
        </w:tc>
        <w:tc>
          <w:tcPr><w:tcW w:w="${ansW}" w:type="dxa"/>
            <w:tcMar><w:top w:w="70" w:type="dxa"/><w:bottom w:w="70" w:type="dxa"/></w:tcMar></w:tcPr>
          <w:p><w:pPr><w:jc w:val="center"/><w:spacing w:before="0" w:after="0"/></w:pPr>
            <w:r><w:rPr><w:b/><w:color w:val="111827"/><w:sz w:val="21"/></w:rPr><w:t>${xmlEsc(ansLabel)}</w:t></w:r></w:p>
        </w:tc>`;
      }
      xml += '</w:tr>';
    }
    xml += '</w:tbl>';

    if (meta.includeSolutions) {
      const sols = questions
        .map((q, i) => ({
          num: i + 1,
          ans: q.answer || '—',
          topic: q.topicTag || '',
          concept: q.conceptNote || '',
          sol: q.solution || ''
        }))
        .filter((x) => x.sol || x.concept);
      if (sols.length > 0) {
        xml += `<w:p>
          <w:pPr>
            <w:spacing w:before="220" w:after="100"/>
            <w:pBdr><w:bottom w:val="single" w:sz="8" w:space="4" w:color="${colors.accent}"/></w:pBdr>
          </w:pPr>
          <w:r><w:rPr><w:b/><w:color w:val="${colors.primary}"/><w:sz w:val="22"/></w:rPr><w:t>Öğrenci Konu Özeti ve Adım Adım Çözüm Rehberi</w:t></w:r>
        </w:p>`;
        sols.forEach((item) => {
          const topicTxt = item.topic ? `  •  ${item.topic}` : '';
          xml += `<w:tbl>
            <w:tblPr>
              <w:tblW w:w="10206" w:type="dxa"/>
              <w:tblBorders>
                <w:top w:val="single" w:sz="4" w:space="0" w:color="CBD5E1"/>
                <w:left w:val="single" w:sz="18" w:space="0" w:color="${colors.primary}"/>
                <w:bottom w:val="single" w:sz="4" w:space="0" w:color="CBD5E1"/>
                <w:right w:val="single" w:sz="4" w:space="0" w:color="CBD5E1"/>
              </w:tblBorders>
            </w:tblPr>
            <w:tblGrid><w:gridCol w:w="10206"/></w:tblGrid>
            <w:tr>
              <w:trPr><w:cantSplit/></w:trPr>
              <w:tc>
                <w:tcPr>
                  <w:tcW w:w="10206" w:type="dxa"/>
                  <w:tcMar><w:top w:w="70" w:type="dxa"/><w:bottom w:w="70" w:type="dxa"/><w:left w:w="120" w:type="dxa"/><w:right w:w="120" w:type="dxa"/></w:tcMar>
                </w:tcPr>
                <w:p>
                  <w:pPr><w:keepNext/><w:spacing w:before="0" w:after="40"/></w:pPr>
                  <w:r><w:rPr><w:b/><w:color w:val="${colors.primary}"/><w:sz w:val="20"/></w:rPr><w:t xml:space="preserve">Soru ${item.num}  —  Doğru Cevap: ${xmlEsc(item.ans)}</w:t></w:r>
                  ${topicTxt ? `<w:r><w:rPr><w:b/><w:color w:val="${colors.accent}"/><w:sz w:val="18"/></w:rPr><w:t>${xmlEsc(topicTxt)}</w:t></w:r>` : ''}
                </w:p>
                ${
                  item.concept
                    ? `<w:p>
                        <w:pPr><w:keepNext/><w:spacing w:before="0" w:after="40"/><w:shd w:val="clear" w:color="auto" w:fill="${colors.soft}"/></w:pPr>
                        <w:r><w:rPr><w:b/><w:color w:val="${colors.primary}"/><w:sz w:val="18"/></w:rPr><w:t xml:space="preserve">Konu Notu: </w:t></w:r>
                        <w:r><w:rPr><w:color w:val="1E293B"/><w:sz w:val="18"/></w:rPr><w:t>${xmlEsc(item.concept)}</w:t></w:r>
                      </w:p>`
                    : ''
                }
                ${
                  item.sol
                    ? `<w:p>
                        <w:pPr><w:spacing w:before="0" w:after="0"/></w:pPr>
                        <w:r><w:rPr><w:b/><w:color w:val="${colors.primary}"/><w:sz w:val="18"/></w:rPr><w:t xml:space="preserve">Adım Adım Çözüm: </w:t></w:r>
                        <w:r><w:rPr><w:color w:val="1F2937"/><w:sz w:val="18"/></w:rPr><w:t>${xmlEsc(item.sol)}</w:t></w:r>
                      </w:p>`
                    : ''
                }
              </w:tc>
            </w:tr>
          </w:tbl>
          <w:p><w:pPr><w:spacing w:before="0" w:after="70" w:line="20" w:lineRule="exact"/><w:rPr><w:sz w:val="2"/></w:rPr></w:pPr></w:p>`;
        });
      }
    }

    return xml;
  }

  async function buildDocxBlob(state) {
    if (!window.JSZip) {
      throw new Error('Word (JSZip) kütüphanesi yüklenemedi. Sayfayı yenileyip tekrar deneyin.');
    }

    const { meta, questions } = state;
    const colors = THEME_COLORS[meta.theme] || THEME_COLORS.navy;
    const compactLvl = meta.compactLevel || 0;
    const baseFontSz = meta.fontSize === 'sm' ? 18 : meta.fontSize === 'lg' ? 22 : 20; // half-points (20 = 10pt)
    const fontSz = compactLvl >= 2 ? Math.max(17, baseFontSz - 2) : compactLvl === 1 ? Math.max(18, baseFontSz - 1) : baseFontSz;
    const lineSpacing = compactLvl >= 2 ? 225 : compactLvl === 1 ? 240 : 260;
    const qAfterSpace = compactLvl >= 2 ? 55 : compactLvl === 1 ? 80 : 115;
    const optAfterSpace = compactLvl >= 2 ? 12 : compactLvl === 1 ? 18 : 26;
    const pageMarTB = compactLvl >= 2 ? 780 : compactLvl === 1 ? 880 : 1020;
    const pageMarLR = compactLvl >= 2 ? 760 : 850;
    const colWidthDxa = Math.floor((11906 - pageMarLR * 2 - 720) / 2);

    const zip = new window.JSZip();
    const docRels = [
      { id: 'rIdStyles', type: 'http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles', target: 'styles.xml' },
      { id: 'rIdHdr', type: 'http://schemas.openxmlformats.org/officeDocument/2006/relationships/header', target: 'header1.xml' },
      { id: 'rIdFtr', type: 'http://schemas.openxmlformats.org/officeDocument/2006/relationships/footer', target: 'footer1.xml' }
    ];
    const hdrRels = [];
    const mediaExts = new Set();

    // Embed Arslanoğlu / Custom Logo
    let hasLogo = false;
    if (meta.showLogo) {
      const logoUrl = meta.customLogoDataUrl || window.ArslanogluStore.BRAND.defaultLogoUrl;
      const logoInfo = await urlToImageInfo(logoUrl);
      if (logoInfo) {
        hasLogo = true;
        const logoFile = `logo.${logoInfo.ext}`;
        mediaExts.add(logoInfo.ext);
        zip.file(`word/media/${logoFile}`, logoInfo.bytes);
        docRels.push({
          id: 'rIdLogoDoc',
          type: 'http://schemas.openxmlformats.org/officeDocument/2006/relationships/image',
          target: `media/${logoFile}`
        });
        hdrRels.push({
          id: 'rIdLogoHdr',
          type: 'http://schemas.openxmlformats.org/officeDocument/2006/relationships/image',
          target: `media/${logoFile}`
        });
      }
    }

    // Build Question Blocks wrapped in unbreakable single-row <w:cantSplit/> tables
    // Guarantees zero mid-question or option splitting across columns/pages in Microsoft Word!
    let questionsXml = '';
    let imgCounter = 1;

    for (let i = 0; i < questions.length; i++) {
      const q = questions[i];
      const num = i + 1;
      const keys = ['A', 'B', 'C', 'D'];
      if (meta.optionCount === 5 || (q.options && q.options.E)) keys.push('E');
      const validKeys = keys.filter((k) => q.options && String(q.options[k] || '').trim() !== '');

      const hasPassage = Boolean(q.passage);
      const hasImage = Boolean(q.imageDataUrl);
      const hasStem = Boolean(q.stem);
      let cellInner = '';

      if (hasPassage) {
        cellInner += `<w:p>
          <w:pPr>
            <w:keepNext/><w:keepLines/>
            <w:spacing w:before="20" w:after="45" w:line="${lineSpacing}" w:lineRule="auto"/>
            <w:shd w:val="clear" w:color="auto" w:fill="${colors.soft}"/>
            <w:pBdr><w:left w:val="single" w:sz="12" w:space="6" w:color="${colors.accent}"/></w:pBdr>
            <w:ind w:left="80" w:right="50"/>
          </w:pPr>
          <w:r><w:rPr><w:b/><w:color w:val="${colors.primary}"/><w:sz w:val="${fontSz}"/></w:rPr><w:t xml:space="preserve">${num}. </w:t></w:r>
          ${buildMultilineRuns(q.passage, `<w:rPr><w:color w:val="1F2937"/><w:sz w:val="${fontSz - 1}"/></w:rPr>`)}
        </w:p>`;
      }

      if (hasImage) {
        const imgInfo = await urlToImageInfo(q.imageDataUrl);
        if (imgInfo) {
          const rId = `rIdQImg${imgCounter}`;
          const fname = `qimg_${imgCounter}.${imgInfo.ext}`;
          mediaExts.add(imgInfo.ext);
          zip.file(`word/media/${fname}`, imgInfo.bytes);
          docRels.push({
            id: rId,
            type: 'http://schemas.openxmlformats.org/officeDocument/2006/relationships/image',
            target: `media/${fname}`
          });

          const maxW = 2720000;
          const maxH = compactLvl >= 2 ? 1450000 : compactLvl === 1 ? 1680000 : 1920000;
          let cx = imgInfo.width * 9525;
          let cy = imgInfo.height * 9525;
          const ratio = Math.min(1, maxW / cx, maxH / cy);
          cx = Math.round(cx * ratio);
          cy = Math.round(cy * ratio);

          cellInner += `<w:p>
            <w:pPr><w:keepNext/><w:spacing w:before="30" w:after="45"/></w:pPr>
            ${!hasPassage ? `<w:r><w:rPr><w:b/><w:color w:val="${colors.primary}"/><w:sz w:val="${fontSz}"/></w:rPr><w:t xml:space="preserve">${num}. </w:t></w:r>` : ''}
            <w:r>${makeInlineImageDrawing(rId, 200 + imgCounter, `Soru${num}Gorsel`, cx, cy)}</w:r>
          </w:p>`;
          imgCounter++;
        }
      }

      if (hasStem || (!hasPassage && !hasImage)) {
        const prefixNum = !hasPassage && !hasImage;
        cellInner += `<w:p>
          <w:pPr>
            ${validKeys.length ? '<w:keepNext/>' : ''}<w:keepLines/>
            <w:spacing w:before="${prefixNum ? 20 : 25}" w:after="45" w:line="${lineSpacing}" w:lineRule="auto"/>
          </w:pPr>
          ${prefixNum ? `<w:r><w:rPr><w:b/><w:color w:val="${colors.primary}"/><w:sz w:val="${fontSz}"/></w:rPr><w:t xml:space="preserve">${num}. </w:t></w:r>` : ''}
          ${buildMultilineRuns(q.stem || 'Görseli inceleyerek doğru seçeneği işaretleyiniz.', `<w:rPr><w:b/><w:color w:val="111827"/><w:sz w:val="${fontSz}"/></w:rPr>`)}
        </w:p>`;
      }

      const allShort =
        validKeys.length === 4 &&
        validKeys.every((k) => String(q.options[k]).trim().length <= 20);

      if (allShort) {
        // Neat 2-per-row option layout for compact short options (e.g., A) ...   B) ...)
        const pairs = [
          ['A', 'B'],
          ['C', 'D']
        ];
        pairs.forEach(([k1, k2], pIdx) => {
          const isLastPair = pIdx === pairs.length - 1;
          cellInner += `<w:p>
            <w:pPr>
              ${!isLastPair ? '<w:keepNext/>' : ''}<w:keepLines/>
              <w:tabs><w:tab w:val="left" w:pos="${Math.floor(colWidthDxa / 2)}"/></w:tabs>
              <w:spacing w:before="12" w:after="${isLastPair ? 20 : optAfterSpace}" w:line="${lineSpacing}" w:lineRule="auto"/>
            </w:pPr>
            <w:r><w:rPr><w:b/><w:color w:val="${colors.primary}"/><w:sz w:val="${fontSz}"/></w:rPr><w:t xml:space="preserve">${k1}) </w:t></w:r>
            <w:r><w:rPr><w:color w:val="1F2937"/><w:sz w:val="${fontSz}"/></w:rPr><w:t>${xmlEsc(q.options[k1])}</w:t></w:r>
            <w:r><w:tab/></w:r>
            <w:r><w:rPr><w:b/><w:color w:val="${colors.primary}"/><w:sz w:val="${fontSz}"/></w:rPr><w:t xml:space="preserve">${k2}) </w:t></w:r>
            <w:r><w:rPr><w:color w:val="1F2937"/><w:sz w:val="${fontSz}"/></w:rPr><w:t>${xmlEsc(q.options[k2])}</w:t></w:r>
          </w:p>`;
        });
      } else {
        validKeys.forEach((k, optIdx) => {
          const isLastOpt = optIdx === validKeys.length - 1;
          cellInner += `<w:p>
            <w:pPr>
              ${!isLastOpt ? '<w:keepNext/>' : ''}<w:keepLines/>
              <w:ind w:left="250" w:hanging="230"/>
              <w:spacing w:before="12" w:after="${isLastOpt ? 20 : optAfterSpace}" w:line="${lineSpacing}" w:lineRule="auto"/>
            </w:pPr>
            <w:r><w:rPr><w:b/><w:color w:val="${colors.primary}"/><w:sz w:val="${fontSz}"/></w:rPr><w:t xml:space="preserve">${k}) </w:t></w:r>
            <w:r><w:rPr><w:color w:val="1F2937"/><w:sz w:val="${fontSz}"/></w:rPr><w:t>${xmlEsc(q.options[k])}</w:t></w:r>
          </w:p>`;
        });
      }

      questionsXml += `<w:tbl>
        <w:tblPr>
          <w:tblW w:w="${colWidthDxa}" w:type="dxa"/>
          <w:tblBorders>
            <w:top w:val="none"/><w:left w:val="none"/><w:bottom w:val="none"/>
            <w:right w:val="none"/><w:insideH w:val="none"/><w:insideV w:val="none"/>
          </w:tblBorders>
        </w:tblPr>
        <w:tblGrid><w:gridCol w:w="${colWidthDxa}"/></w:tblGrid>
        <w:tr>
          <w:trPr><w:cantSplit/></w:trPr>
          <w:tc>
            <w:tcPr>
              <w:tcW w:w="${colWidthDxa}" w:type="dxa"/>
              <w:tcMar><w:top w:w="0" w:type="dxa"/><w:bottom w:w="${qAfterSpace}" w:type="dxa"/><w:left w:w="0" w:type="dxa"/><w:right w:w="0" w:type="dxa"/></w:tcMar>
            </w:tcPr>
            ${cellInner}
          </w:tc>
        </w:tr>
      </w:tbl>
      <w:p><w:pPr><w:spacing w:before="0" w:after="0" w:line="20" w:lineRule="exact"/><w:rPr><w:sz w:val="2"/></w:rPr></w:pPr></w:p>`;
    }

    // Inline answer key if bottomLastPage selected
    if (meta.answerKeyPlacement === 'bottomLastPage' && questions.length > 0) {
      const compactLine = questions.map((q, i) => `${i + 1}-${q.answer || '—'}`).join('   |   ');
      questionsXml += `<w:p>
        <w:pPr>
          <w:spacing w:before="140" w:after="60"/>
          <w:shd w:val="clear" w:color="auto" w:fill="${colors.soft}"/>
          <w:pBdr>
            <w:top w:val="single" w:sz="6" w:space="4" w:color="${colors.accent}"/>
            <w:bottom w:val="single" w:sz="6" w:space="4" w:color="${colors.accent}"/>
          </w:pBdr>
        </w:pPr>
        <w:r><w:rPr><w:b/><w:color w:val="${colors.primary}"/><w:sz w:val="17"/></w:rPr><w:t xml:space="preserve">CEVAP ANAHTARI: </w:t></w:r>
        <w:r><w:rPr><w:color w:val="111827"/><w:sz w:val="17"/></w:rPr><w:t>${xmlEsc(compactLine)}</w:t></w:r>
      </w:p>`;
    }

    const pgSzAndMar = `<w:pgSz w:w="11906" w:h="16838"/>
      <w:pgMar w:top="${pageMarTB}" w:right="${pageMarLR}" w:bottom="${pageMarTB}" w:left="${pageMarLR}" w:header="400" w:footer="400" w:gutter="0"/>`;

    const hdrFtrRefs = `<w:headerReference w:type="default" r:id="rIdHdr"/>
      <w:footerReference w:type="default" r:id="rIdFtr"/>`;

    // Section 1: 1-Column Banner -> Continuous Break into Section 2 (2-Column Question Bank)
    const bannerSectionXml = `${buildBannerTableXml(meta, questions.length, colors, hasLogo)}
      <w:p>
        <w:pPr>
          <w:spacing w:before="0" w:after="100"/>
          <w:sectPr>
            ${hdrFtrRefs}
            ${pgSzAndMar}
            <w:cols w:space="720"/>
          </w:sectPr>
        </w:pPr>
      </w:p>`;

    // Section 2 (2-Column Questions) + Optional Section 3 (Back Page Answer Key)
    let bodyTailXml = '';
    if (meta.answerKeyPlacement === 'backPage' && questions.length > 0) {
      bodyTailXml = `${questionsXml}
        <w:p>
          <w:pPr>
            <w:sectPr>
              ${hdrFtrRefs}
              <w:type w:val="continuous"/>
              ${pgSzAndMar}
              <w:cols w:num="2" w:space="720" w:sep="1"/>
            </w:sectPr>
          </w:pPr>
        </w:p>
        ${buildAnswerKeyXml(meta, questions, colors)}
        <w:sectPr>
          ${hdrFtrRefs}
          <w:type w:val="nextPage"/>
          ${pgSzAndMar}
          <w:cols w:space="720"/>
        </w:sectPr>`;
    } else {
      bodyTailXml = `${questionsXml}
        <w:sectPr>
          ${hdrFtrRefs}
          <w:type w:val="continuous"/>
          ${pgSzAndMar}
          <w:cols w:num="2" w:space="720" w:sep="1"/>
        </w:sectPr>`;
    }

    const documentXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"
            xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"
            xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing">
  <w:body>
    ${bannerSectionXml}
    ${bodyTailXml}
  </w:body>
</w:document>`;

    const stylesXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:styles xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
  <w:docDefaults>
    <w:rPrDefault>
      <w:rPr>
        <w:rFonts w:ascii="Calibri" w:hAnsi="Calibri" w:cs="Calibri"/>
        <w:sz w:val="${fontSz}"/>
        <w:lang w:val="tr-TR"/>
      </w:rPr>
    </w:rPrDefault>
    <w:pPrDefault>
      <w:pPr><w:spacing w:line="260" w:lineRule="auto"/></w:pPr>
    </w:pPrDefault>
  </w:docDefaults>
</w:styles>`;

    const extraDefaults = [];
    if (mediaExts.has('png')) extraDefaults.push('<Default Extension="png" ContentType="image/png"/>');
    if (mediaExts.has('jpeg')) extraDefaults.push('<Default Extension="jpeg" ContentType="image/jpeg"/>');
    if (mediaExts.has('webp')) extraDefaults.push('<Default Extension="webp" ContentType="image/webp"/>');

    const contentTypesXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
  <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
  <Default Extension="xml" ContentType="application/xml"/>
  ${extraDefaults.join('\n  ')}
  <Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>
  <Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/>
  <Override PartName="/word/header1.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.header+xml"/>
  <Override PartName="/word/footer1.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.footer+xml"/>
</Types>`;

    const rootRelsXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/>
</Relationships>`;

    const makeRelsXml = (list) => `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  ${list.map((r) => `<Relationship Id="${r.id}" Type="${r.type}" Target="${r.target}"/>`).join('\n  ')}
</Relationships>`;

    zip.file('[Content_Types].xml', contentTypesXml);
    zip.file('_rels/.rels', rootRelsXml);
    zip.file('word/document.xml', documentXml);
    zip.file('word/styles.xml', stylesXml);
    zip.file('word/header1.xml', buildHeaderXml(meta, colors, hasLogo));
    zip.file('word/footer1.xml', buildFooterXml(colors));
    zip.file('word/_rels/document.xml.rels', makeRelsXml(docRels));
    if (hdrRels.length > 0) {
      zip.file('word/_rels/header1.xml.rels', makeRelsXml(hdrRels));
    }

    return zip.generateAsync({
      type: 'blob',
      mimeType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
    });
  }

  async function downloadDocx(state) {
    const blob = await buildDocxBlob(state);
    const filename = sanitizeFilename(state.meta.title);
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    setTimeout(() => {
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
    }, 1000);
    return filename;
  }

  return {
    buildDocxBlob,
    downloadDocx
  };
})();
