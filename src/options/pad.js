/* 設定画面用の描画パッド（記録・試し描き） */
(function () {
  'use strict';
  const U = window.UbiUp;

  /**
   * @param {HTMLElement} el   .pad 要素（中に canvas を持つ）
   * @param {object} opts      { getMinStroke(), getColor(), onChange(g), onEnd(g) }
   */
  function attachPad(el, opts) {
    const canvas = el.querySelector('canvas');
    const ctx = canvas.getContext('2d');
    const rec = new U.Recognizer({});
    let pid = null;
    let last = null;
    let holdTimer = 0;
    let holdAt = null;

    // 指を止めたまま一定時間 → 「長押し」
    function armHold(p) {
      clearTimeout(holdTimer);
      holdAt = p;
      holdTimer = setTimeout(() => {
        if (pid === null) return;
        if (rec.hold()) {
          ctx.save();
          ctx.lineWidth = 3;
          ctx.beginPath();
          ctx.arc(holdAt.x, holdAt.y, 16, 0, Math.PI * 2);
          ctx.stroke();
          ctx.restore();
          if (navigator.vibrate && (!navigator.userActivation || navigator.userActivation.hasBeenActive)) try { navigator.vibrate(12); } catch (e) { /* ignore */ }
          if (opts.onChange) opts.onChange(rec.gesture);
        }
      }, opts.getHoldMs ? opts.getHoldMs() : 500);
    }

    function resize() {
      const r = el.getBoundingClientRect();
      const dpr = window.devicePixelRatio || 1;
      canvas.width = Math.max(1, Math.round(r.width * dpr));
      canvas.height = Math.max(1, Math.round(r.height * dpr));
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    }
    function pos(e) {
      const r = el.getBoundingClientRect();
      return { x: e.clientX - r.left, y: e.clientY - r.top };
    }
    function clear() {
      ctx.save();
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      ctx.restore();
    }

    el.addEventListener('pointerdown', (e) => {
      if (pid !== null) return;
      e.preventDefault();
      pid = e.pointerId;
      try { el.setPointerCapture(pid); } catch (err) { /* ignore */ }
      resize();
      clear();
      const p = pos(e);
      rec.minStroke = opts.getMinStroke ? opts.getMinStroke() : 30;
      rec.maxStrokes = 12;
      rec.start(p.x, p.y);
      last = p;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.lineWidth = 5;
      ctx.strokeStyle = opts.getColor ? opts.getColor() : '#ff6a00';
      el.classList.add('drawing');
      if (opts.onChange) opts.onChange('');
      armHold(p);
    });
    el.addEventListener('pointermove', (e) => {
      if (e.pointerId !== pid) return;
      e.preventDefault();
      const p = pos(e);
      ctx.beginPath();
      ctx.moveTo(last.x, last.y);
      ctx.lineTo(p.x, p.y);
      ctx.stroke();
      last = p;
      if (Math.hypot(p.x - holdAt.x, p.y - holdAt.y) > 6) armHold(p);
      if (rec.move(p.x, p.y, 1) && opts.onChange) opts.onChange(rec.gesture);
    });
    const end = (e) => {
      if (e.pointerId !== pid) return;
      pid = null;
      clearTimeout(holdTimer);
      el.classList.remove('drawing');
      setTimeout(clear, 350);
      if (e.type === 'pointerup' && rec.finish() && opts.onChange) opts.onChange(rec.gesture);
      if (opts.onEnd) opts.onEnd(rec.gesture);
    };
    el.addEventListener('pointerup', end);
    el.addEventListener('pointercancel', end);

    return { clear };
  }

  window.UbiUpPad = { attachPad };
})();
