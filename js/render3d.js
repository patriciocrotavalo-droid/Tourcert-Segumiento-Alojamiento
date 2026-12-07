/* Vista 3D ligera (canvas 2D, sin librerías): gira con el dedo, funciona sin internet. */
(function (root) {
  'use strict';

  const COLORS = {
    body: [214, 178, 128], shelf: [224, 190, 142], back: [190, 156, 108],
    door: [196, 146, 92], drawer: [184, 130, 78], drawerbox: [160, 120, 80], bar: [170, 172, 178],
  };

  const FACES = [
    // [índices de vértices, normal]
    [[0, 1, 2, 3], [0, 0, -1]], [[4, 5, 6, 7], [0, 0, 1]],
    [[0, 3, 7, 4], [-1, 0, 0]], [[1, 2, 6, 5], [1, 0, 0]],
    [[0, 1, 5, 4], [0, -1, 0]], [[3, 2, 6, 7], [0, 1, 0]],
  ];

  function View(canvas, view) {
    this.c = canvas;
    this.ctx = canvas.getContext('2d');
    this.view = view || { yaw: -0.55, pitch: 0.28, zoom: 1 };
    this.boxes = []; this.dims = { W: 1000, H: 1000, D: 500 };
    this.show = { door: true, drawer: true };
    let drag = null;
    const down = (e) => { drag = { x: e.clientX, y: e.clientY, yaw: this.view.yaw, pitch: this.view.pitch }; canvas.setPointerCapture(e.pointerId); };
    const move = (e) => {
      if (!drag) return;
      this.view.yaw = drag.yaw + (e.clientX - drag.x) * 0.01;
      this.view.pitch = Math.max(-1.2, Math.min(1.2, drag.pitch + (e.clientY - drag.y) * 0.008));
      this.draw();
    };
    const up = () => { drag = null; };
    canvas.addEventListener('pointerdown', down);
    canvas.addEventListener('pointermove', move);
    canvas.addEventListener('pointerup', up);
    canvas.addEventListener('pointercancel', up);
    canvas.style.touchAction = 'none';
  }

  View.prototype.set = function (boxes, dims) { this.boxes = boxes; this.dims = dims; this.draw(); };

  View.prototype.draw = function () {
    const c = this.c, ctx = this.ctx;
    const cssW = c.clientWidth || 320, cssH = c.clientHeight || 260;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    if (c.width !== Math.round(cssW * dpr)) { c.width = Math.round(cssW * dpr); c.height = Math.round(cssH * dpr); }
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, cssW, cssH);
    const g = ctx.createLinearGradient(0, 0, 0, cssH);
    g.addColorStop(0, '#f6efe3'); g.addColorStop(1, '#e6d8c0');
    ctx.fillStyle = g; ctx.fillRect(0, 0, cssW, cssH);

    const { W, H, D } = this.dims;
    const cx = W / 2, cy = H / 2, cz = D / 2;
    const cyaw = Math.cos(this.view.yaw), syaw = Math.sin(this.view.yaw);
    const cp = Math.cos(this.view.pitch), sp = Math.sin(this.view.pitch);
    const diag = Math.sqrt(W * W + H * H + D * D);
    const camDist = diag * 1.9;
    const f = Math.min(cssW, cssH) * 0.5 * camDist / (diag * 0.5) * this.view.zoom;

    const rot = (x, y, z) => {
      x -= cx; y -= cy; z -= cz;
      let x1 = x * cyaw + z * syaw, z1 = -x * syaw + z * cyaw;
      let y2 = y * cp - z1 * sp, z2 = y * sp + z1 * cp;
      return [x1, y2, z2];
    };
    const proj = (v) => {
      const k = f / (camDist - v[2]);
      return [cssW / 2 + v[0] * k, cssH / 2 + 8 - v[1] * k];
    };
    const light = [0.35, 0.8, 0.5];
    const ll = Math.hypot(light[0], light[1], light[2]);

    const polys = [];
    for (const b of this.boxes) {
      if (b.kind === 'door' && !this.show.door) continue;
      if (b.kind === 'drawer' && !this.show.drawer) continue;
      const x0 = b.x, x1 = b.x + b.w, y0 = b.y, y1 = b.y + b.h, z0 = b.z, z1 = b.z + b.d;
      const vs = [
        [x0, y0, z0], [x1, y0, z0], [x1, y1, z0], [x0, y1, z0],
        [x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1],
      ].map(v => rot(v[0], v[1], v[2]));
      const col = COLORS[b.kind] || COLORS.body;
      for (const [idx, n] of FACES) {
        const nv = [n[0] * cyaw + n[2] * syaw, 0, -n[0] * syaw + n[2] * cyaw];
        const ny = n[1] * cp - nv[2] * sp, nz = n[1] * sp + nv[2] * cp;
        if (nz <= 0.0001) continue; // cara que mira hacia atrás
        // luz en el sistema del mueble (antes de rotar)
        const sh = 0.55 + 0.45 * Math.max(0, (n[0] * light[0] + n[1] * light[1] + n[2] * light[2]) / ll);
        const pts = idx.map(i => vs[i]);
        const depth = pts.reduce((a, p) => a + p[2], 0) / 4;
        polys.push({ pts: pts.map(proj), depth, sh, col, kind: b.kind });
      }
    }
    polys.sort((a, b) => a.depth - b.depth);
    ctx.lineJoin = 'round';
    for (const p of polys) {
      const s = p.sh;
      ctx.fillStyle = 'rgb(' + Math.round(p.col[0] * s) + ',' + Math.round(p.col[1] * s) + ',' + Math.round(p.col[2] * s) + ')';
      ctx.strokeStyle = 'rgba(70,45,20,0.55)';
      ctx.lineWidth = 0.8;
      ctx.beginPath();
      p.pts.forEach((q, i) => (i ? ctx.lineTo(q[0], q[1]) : ctx.moveTo(q[0], q[1])));
      ctx.closePath(); ctx.fill(); ctx.stroke();
    }
  };

  View.prototype.png = function () { return this.c.toDataURL('image/png'); };

  root.View3D = View;
})(typeof window !== 'undefined' ? window : globalThis);
