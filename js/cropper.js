// ARSLANOĞLU Eğitim Sistemleri — Touch-Friendly Visual Question Cropper

window.ArslanogluCropper = (() => {
  let canvas = null;
  let ctx = null;
  let img = null;
  let rect = { x: 0.08, y: 0.08, w: 0.84, h: 0.6 }; // normalized 0..1
  let dragging = null; // 'new' | 'move'
  let startPt = null;
  let startRect = null;

  function mount(canvasEl, imageDataUrl) {
    canvas = canvasEl;
    ctx = canvas.getContext('2d');
    return new Promise((resolve, reject) => {
      const image = new Image();
      image.onerror = () => reject(new Error('Görsel yüklenemedi.'));
      image.onload = () => {
        img = image;
        const maxW = 900;
        const scale = image.naturalWidth > maxW ? maxW / image.naturalWidth : 1;
        canvas.width = Math.round(image.naturalWidth * scale);
        canvas.height = Math.round(image.naturalHeight * scale);
        rect = { x: 0.06, y: 0.08, w: 0.88, h: 0.55 };
        bindEvents();
        draw();
        resolve();
      };
      image.src = imageDataUrl;
    });
  }

  function getNormalizedPoint(evt) {
    const bounds = canvas.getBoundingClientRect();
    const clientX = evt.touches ? evt.touches[0].clientX : evt.clientX;
    const clientY = evt.touches ? evt.touches[0].clientY : evt.clientY;
    return {
      x: Math.max(0, Math.min(1, (clientX - bounds.left) / bounds.width)),
      y: Math.max(0, Math.min(1, (clientY - bounds.top) / bounds.height))
    };
  }

  function onDown(evt) {
    evt.preventDefault();
    const pt = getNormalizedPoint(evt);
    const inside =
      pt.x >= rect.x && pt.x <= rect.x + rect.w &&
      pt.y >= rect.y && pt.y <= rect.y + rect.h;

    if (inside && rect.w > 0.08 && rect.h > 0.08) {
      dragging = 'move';
      startPt = pt;
      startRect = { ...rect };
    } else {
      dragging = 'new';
      startPt = pt;
      rect = { x: pt.x, y: pt.y, w: 0.02, h: 0.02 };
    }
    draw();
  }

  function onMove(evt) {
    if (!dragging) return;
    evt.preventDefault();
    const pt = getNormalizedPoint(evt);
    if (dragging === 'new') {
      const x = Math.min(startPt.x, pt.x);
      const y = Math.min(startPt.y, pt.y);
      const w = Math.max(0.05, Math.abs(pt.x - startPt.x));
      const h = Math.max(0.05, Math.abs(pt.y - startPt.y));
      rect = {
        x: Math.max(0, x),
        y: Math.max(0, y),
        w: Math.min(1 - x, w),
        h: Math.min(1 - y, h)
      };
    } else if (dragging === 'move') {
      const dx = pt.x - startPt.x;
      const dy = pt.y - startPt.y;
      rect.x = Math.max(0, Math.min(1 - startRect.w, startRect.x + dx));
      rect.y = Math.max(0, Math.min(1 - startRect.h, startRect.y + dy));
    }
    draw();
  }

  function onUp() {
    dragging = null;
  }

  function bindEvents() {
    canvas.onmousedown = onDown;
    canvas.onmousemove = onMove;
    window.addEventListener('mouseup', onUp);
    canvas.ontouchstart = onDown;
    canvas.ontouchmove = onMove;
    canvas.ontouchend = onUp;
  }

  function draw() {
    if (!ctx || !img) return;
    const W = canvas.width;
    const H = canvas.height;
    ctx.clearRect(0, 0, W, H);
    ctx.drawImage(img, 0, 0, W, H);

    // Darken outside crop box
    ctx.fillStyle = 'rgba(15, 23, 42, 0.55)';
    ctx.fillRect(0, 0, W, H);

    const rx = rect.x * W;
    const ry = rect.y * H;
    const rw = rect.w * W;
    const rh = rect.h * H;

    // Reveal cropped region cleanly
    ctx.save();
    ctx.beginPath();
    ctx.rect(rx, ry, rw, rh);
    ctx.clip();
    ctx.drawImage(img, 0, 0, W, H);
    ctx.restore();

    // Gold border + corner handles
    ctx.strokeStyle = '#e7c66b';
    ctx.lineWidth = Math.max(2, W / 240);
    ctx.strokeRect(rx, ry, rw, rh);

    const handle = Math.max(8, W / 70);
    ctx.fillStyle = '#c8972c';
    [
      [rx, ry],
      [rx + rw - handle, ry],
      [rx, ry + rh - handle],
      [rx + rw - handle, ry + rh - handle]
    ].forEach(([hx, hy]) => ctx.fillRect(hx, hy, handle, handle));
  }

  function selectAll() {
    rect = { x: 0.02, y: 0.02, w: 0.96, h: 0.96 };
    draw();
  }

  function getCroppedDataUrl() {
    if (!img) return '';
    const sx = Math.round(rect.x * img.naturalWidth);
    const sy = Math.round(rect.y * img.naturalHeight);
    const sw = Math.max(20, Math.round(rect.w * img.naturalWidth));
    const sh = Math.max(20, Math.round(rect.h * img.naturalHeight));

    const maxOut = 1000;
    const scale = sw > maxOut ? maxOut / sw : 1;
    const out = document.createElement('canvas');
    out.width = Math.round(sw * scale);
    out.height = Math.round(sh * scale);
    const octx = out.getContext('2d');
    octx.fillStyle = '#ffffff';
    octx.fillRect(0, 0, out.width, out.height);
    octx.drawImage(img, sx, sy, sw, sh, 0, 0, out.width, out.height);
    return out.toDataURL('image/jpeg', 0.9);
  }

  return {
    mount,
    selectAll,
    getCroppedDataUrl
  };
})();
