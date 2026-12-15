// A trefoil swept with circular cross-sections in an orthographic projection.
(() => {
  const canvas = document.querySelector('canvas');
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  const button = document.querySelector('#motion');
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  const {sin, cos, PI} = Math;
  const rings = Array.from({length: 360}, (_, i) => {
    const t = 2 * PI * i / 360;
    const dx = cos(t) + 4*cos(2*t);
    const dy = -sin(t) + 4*sin(2*t);
    const dz = -3*cos(3*t);
    const length = Math.hypot(dx,dy,dz);
    return {
      t, x: sin(t)+2*sin(2*t), y: cos(t)-2*cos(2*t), z: -sin(3*t),
      u: dx/length, v: dy/length, w: dz/length
    };
  });
  let targetX = 0, targetY = 0, x = 0, y = 0, clock = 0;
  let paused = reduced.matches, visible = false, frame, last = 0;

  function draw() {
    const dark = document.documentElement.dataset.theme === 'dark';
    const scale = canvas.width / 8.85;
    ctx.setTransform(scale,0,0,scale,canvas.width/2,canvas.height*.475);
    ctx.clearRect(-5,-5,10,11);
    const a = .26 + .31*sin(clock*.54) + y;
    const b = -.18 + .28*sin(clock*.42) + x;
    const c = -.34 + .16*sin(clock*.32);
    function rotate(x,y,z) {
      const q = y*cos(a)-z*sin(a), r = y*sin(a)+z*cos(a);
      const s = x*cos(b)+r*sin(b);
      return [s*cos(c)-q*sin(c),s*sin(c)+q*cos(c),r*cos(b)-x*sin(b)];
    }
    const projected = rings.map(r => {
      const [x,y,z] = rotate(r.x,r.y,r.z);
      const [u,v,w] = rotate(r.u,r.v,r.w);
      return {x,y,z,t:r.t,angle:Math.atan2(-u,v),foreshortening:Math.abs(w)};
    });
    projected.sort((a,b) => a.z-b.z);
    for (const p of projected) {
      const radius = .69 + .08*cos(6*p.t+clock);
      const hue = 195 + 34*sin(2*p.t-clock*.35) + 9*p.x;
      const brightness = (dark?60:37) + p.z*9 + 8*cos(p.t*9-clock*1.5);
      ctx.beginPath();
      ctx.ellipse(p.x,p.y,radius,radius*p.foreshortening,p.angle,0,2*PI);
      ctx.fillStyle = dark?'rgba(5,13,22,.19)':'rgba(248,250,251,.22)';
      ctx.fill();
      ctx.lineWidth = .012;
      ctx.strokeStyle = 'hsla('+hue+',95%,'+brightness+'%,.93)';
      ctx.stroke();
    }
  }
  function tick(now) {
    if (now-last >= 32) {
      clock += Math.min(now-last,60)/1000;
      last = now;
      x += (targetX-x)*.09;
      y += (targetY-y)*.09;
      draw();
    }
    frame = requestAnimationFrame(tick);
  }
  function sync() {
    cancelAnimationFrame(frame);
    button.classList.toggle('paused',paused);
    button.setAttribute('aria-label', paused?'Play animation':'Pause animation');
    if (visible && !paused && !document.hidden) frame = requestAnimationFrame(tick);
  }
  new ResizeObserver(() => {
    const size = Math.round(canvas.clientWidth*Math.min(devicePixelRatio,2));
    if (size) {
      canvas.width = canvas.height = size;
      draw();
    }
  }).observe(canvas);
  new IntersectionObserver(([entry]) => {
    visible = entry.isIntersecting;
    sync();
  }).observe(canvas);
  new MutationObserver(draw).observe(document.documentElement,{attributes:true,attributeFilter:['data-theme']});
  canvas.onpointermove = e => {
    targetX = (e.offsetX/canvas.clientWidth-.5)*.95;
    targetY = (.5-e.offsetY/canvas.clientHeight)*.95;
  };
  canvas.onpointerleave = () => { targetX = targetY = 0; };
  document.addEventListener('visibilitychange',sync);
  button.hidden = false;
  button.onclick = () => { paused = !paused; sync(); };
  reduced.onchange = () => { paused = reduced.matches; sync(); };
})();
