/* AutoPulse redesign interactions. No dependency on app.js internals. */
(function(){
  const $=(s,r=document)=>r.querySelector(s), $$=(s,r=document)=>[...r.querySelectorAll(s)];
  const reduce=matchMedia('(prefers-reduced-motion:reduce)').matches;

  // scroll progress + cursor lamp
  const bar=document.body.appendChild(Object.assign(document.createElement('div'),{id:'apProgress'}));
  addEventListener('scroll',()=>{const h=document.documentElement;bar.style.transform=`scaleX(${h.scrollTop/(h.scrollHeight-h.clientHeight||1)})`},{passive:true});
  addEventListener('pointermove',e=>{const s=document.documentElement.style;s.setProperty('--mx',e.clientX+'px');s.setProperty('--my',e.clientY+'px')},{passive:true});

  // per-card spotlight + 3D tilt on feature cards
  document.addEventListener('pointermove',e=>{
    const c=e.target.closest?.('.glass-card,.landing-feature-card,.landing-stat-card'); if(!c) return;
    const r=c.getBoundingClientRect(),x=e.clientX-r.left,y=e.clientY-r.top;
    c.style.setProperty('--cx',x+'px');c.style.setProperty('--cy',y+'px');
    if(!reduce&&c.classList.contains('landing-feature-card'))
      c.style.transform=`perspective(700px) rotateX(${(.5-y/r.height)*6}deg) rotateY(${(x/r.width-.5)*6}deg)`;
  });
  document.addEventListener('pointerout',e=>{const c=e.target.closest?.('.landing-feature-card');if(c&&!c.contains(e.relatedTarget))c.style.transform=''});

  // active nav link on scroll
  const links=$$('.header-nav-link'),secs=links.map(l=>$(l.getAttribute('href'))).filter(Boolean);
  const io=new IntersectionObserver(es=>es.forEach(en=>{if(en.isIntersecting)links.forEach(l=>l.classList.toggle('is-current',l.getAttribute('href')==='#'+en.target.id))}),{rootMargin:'-40% 0px -55% 0px'});
  secs.forEach(s=>io.observe(s));

  // light up flow pills in sequence, once, when scrolled into view
  const track=$('.landing-flow-track');
  if(track){new IntersectionObserver((es,o)=>{if(!es[0].isIntersecting)return;o.disconnect();
    $$('.landing-flow-pill',track).forEach((p,i)=>setTimeout(()=>p.classList.add('lit'),reduce?0:i*180))},{threshold:.5}).observe(track)}

  // score-band rows highlight when the simulator lands in them
  const bandRows=$$('.landing-band-row');

  // ---------- Health simulator (hero) ----------
  const top=$('.landing-hero-top'); if(!top) return;
  const sim=document.createElement('div'); sim.className='sim';
  sim.innerHTML=`
  <div class="sim-gauge">
    <svg viewBox="0 0 400 250" role="img" aria-label="Health score gauge">
      <path class="track" d="M40 200 A160 160 0 0 1 360 200"/>
      <path class="arc" id="simArc" d="M40 200 A160 160 0 0 1 360 200" pathLength="100" stroke-dasharray="100" stroke-dashoffset="100"/>
      ${Array.from({length:11},(_,i)=>{const a=Math.PI*(1-i/10),r1=176,r2=i%5?184:192;return `<line class="tick" x1="${200+r1*Math.cos(a)}" y1="${200-r1*Math.sin(a)}" x2="${200+r2*Math.cos(a)}" y2="${200-r2*Math.sin(a)}"/>`}).join('')}
      <g class="needle" id="simNeedle" style="transform:rotate(-90deg)"><line x1="200" y1="200" x2="200" y2="62" stroke="currentColor" stroke-width="3" stroke-linecap="round"/><circle cx="200" cy="200" r="9" fill="currentColor"/></g>
    </svg>
    <div class="sim-readout"><div class="sim-score" id="simScore">100</div><div class="sim-band" id="simBand">Good</div></div>
  </div>
  <div class="sim-controls">
    <h3>Try it on a sample car</h3>
    <div class="sim-row"><label for="sOil">Since last oil change <output id="oOil"></output></label><input id="sOil" type="range" min="0" max="15000" step="500" value="4000"></div>
    <div class="sim-row"><label for="sBrk">Brake pad wear <output id="oBrk"></output></label><input id="sBrk" type="range" min="0" max="100" step="5" value="30"></div>
    <div class="sim-row"><label for="sBat">Battery age <output id="oBat"></output></label><input id="sBat" type="range" min="0" max="6" step="0.5" value="2"></div>
    <ul class="sim-log" id="simLog" aria-live="polite"></ul>
    <p class="sim-note">Sample numbers for illustration. Your report uses your own service history.</p>
  </div>`;
  top.after(sim);

  const arc=$('#simArc',sim),needle=$('#simNeedle',sim),scoreEl=$('#simScore',sim),bandEl=$('#simBand',sim),log=$('#simLog',sim);
  let shown=100,raf;
  function band(s){return s>=80?['Good','var(--ok)',0]:s>=60?['Fair','hsl(var(--primary-hsl))',1]:s>=40?['Poor','var(--warn)',2]:['Critical','var(--danger)',3]}
  function update(){
    const oil=+$('#sOil').value,brk=+$('#sBrk').value,bat=+$('#sBat').value,items=[];
    $('#oOil').textContent=oil.toLocaleString('en-IN')+' km';$('#oBrk').textContent=brk+'%';$('#oBat').textContent=bat+' yr';
    const oilOver=Math.max(0,oil-8000),brkD=brk>60?Math.round((brk-60)*.6):0,batD=bat>3?Math.round((bat-3)*5):0,oilD=Math.round(oilOver/330);
    if(oilD)items.push([oilD,`Oil change overdue by ${oilOver.toLocaleString('en-IN')} km`]);
    if(brkD)items.push([brkD,`Brake pads ${brk}% worn`]);
    if(batD)items.push([batD,`Battery is ${bat} years old`]);
    const s=Math.max(0,100-oilD-brkD-batD),[b,col,idx]=band(s);
    log.innerHTML=items.length?items.map(([d,t])=>`<li><b>−${d} pts</b><span>${t}</span></li>`).join(''):'<li class="ok"><b>+0</b><span>Nothing overdue. Keep it up.</span></li>';
    arc.style.strokeDashoffset=100-s;arc.style.stroke=col;arc.style.color=col;needle.style.color=col;
    needle.style.transform=`rotate(${-90+s*1.8}deg)`;bandEl.textContent=b;bandEl.style.color=col;
    bandRows.forEach((r,i)=>r.classList.toggle('lit',i===idx));
    cancelAnimationFrame(raf);const from=shown,t0=performance.now();
    (function step(t){const k=reduce?1:Math.min(1,(t-t0)/700);shown=Math.round(from+(s-from)*k);scoreEl.textContent=shown;if(k<1)raf=requestAnimationFrame(step)})(t0);
  }
  $$('input',sim).forEach(i=>i.addEventListener('input',update));
  // start from a worn state so the first load visibly animates
  $('#sOil').value=12500;$('#sBrk').value=80;$('#sBat').value=4;
  setTimeout(update,350);

  // keyboard: press 1-7 to jump between dashboard tabs
  const hint=document.body.appendChild(Object.assign(document.createElement('div'),{id:'apKeys',textContent:'Keys 1–7 switch tabs'}));
  addEventListener('keydown',e=>{
    if(e.metaKey||e.ctrlKey||e.altKey||/INPUT|TEXTAREA|SELECT/.test(e.target.tagName))return;
    if(($('#authOverlay')&&!$('#authOverlay').hidden)||($('#profileModal')&&!$('#profileModal').hidden))return;
    const tabs=$$('#mainTabs .tab-btn'),n=+e.key;
    if(n>=1&&n<=tabs.length&&!$('#mainTabs').hidden){tabs[n-1].click();hint.classList.add('show');clearTimeout(hint._t);hint._t=setTimeout(()=>hint.classList.remove('show'),1200)}
  });
})();
