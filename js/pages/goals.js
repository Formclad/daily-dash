/*
 * GOALS: two kinds of things you are working towards.
 *   WILDCARDS: big, bold aspirations turned into a plan by a short guided set of questions:
 *     what will I measure (with a number), what can I control, what weekly action, what is the next step.
 *     The weekly action becomes a repeating job (Household > appears on the day it is due) and the next step
 *     becomes a Matrix task, so a wildcard can never stay a "maybe".
 *   GOALS: a target date with milestones you tick off.
 * Data: 'data:goals'    = { items: [ wildcard { id, t, area, wild:true, why, metric:{name,cur,tgt,at}, control, weekly, next, nextDue, rid, tid }
 *                                    | goal { id, t, area, target, done, ms:[{id,t,due,done}] } ] }
 *       'data:identity' = { who: 'fearless, fit, a go-getter' }   the character you are playing this year
 */
(function () {
  const D = DD_DEFAULTS;
  const KEY = 'data:goals';
  const all = () => Store.get(KEY, { items: [] }).items;
  const save = items => Store.set(KEY, { items });
  const change = (id, fn) => { const l = all(); const g = l.find(x => x.id === id); if (g) { fn(g); save(l); } };

  const Goals = {
    all,
    who: () => (Store.get('data:identity', { who: '' }).who || '').trim(),
    /** Next unfinished milestones across all goals, soonest first (used by Home). */
    upcoming(n) {
      const out = [];
      all().filter(g => !g.done).forEach(g => (g.ms || []).filter(m => !m.done).forEach(m => out.push({ goal: g.t, ...m })));
      return out.sort((a, b) => (a.due || '9999').localeCompare(b.due || '9999')).slice(0, n);
    },
    wildcards: () => all().filter(g => g.wild && !g.done),
    /** Progress 0-100 from the metric, or null when there is no number to go on (never shown as 0). */
    pct(g) { const m = g.metric; return m && m.tgt > 0 && m.cur !== null && m.cur !== undefined ? Math.max(0, Math.min(100, Math.round(100 * m.cur / m.tgt))) : null; }
  };
  window.Goals = Goals;

  const fmt = d => d ? U.parse(d).toLocaleDateString('en-AU', { day: 'numeric', month: 'short', year: 'numeric' }) : 'no date';
  const words = s => (String(s || '').trim().match(/\S+/g) || []).length;
  const PROMPT = 'Here are my wildcard ideas for the year: [paste them here]. For each one, ask me what I would measure, what I can control or influence, what weekly action I would need to take, and what the next step is. Ask one question at a time. Challenge me if my answers are vague, then turn each wildcard into a simple action plan.';

  // ---------- the guided questions (one at a time) ----------
  let wiz = null;      // { step, d: {} } while a wildcard is being set up
  const STEPS = [
    { key: 't', q: 'What is the wildcard?', help: 'Something that makes you think “wouldn’t it be amazing if…”. Include at least one that makes you wonder how on earth you would make it happen.', min: 3, ph: 'e.g. Hike the Camino with the kids' },
    { key: 'area', q: 'Which area of life is it?', help: 'Pick the closest fit.', choose: true },
    { key: 'mname', q: 'What could you count to know you are on track?', help: 'A number, not a feeling. Then where you are now and where you want to be.', metric: true },
    { key: 'control', q: 'What can you control or influence?', help: 'You can’t control the outcome, but you can control your effort.', min: 4, ph: 'e.g. How often I ask, save and plan' },
    { key: 'weekly', q: 'What is one small action you could take every week?', help: 'It will appear on your Home page on the day you choose.', min: 3, ph: 'e.g. Put $50 in the travel account', date: 'First day (repeats weekly)' },
    { key: 'next', q: 'What is the very next step, and by when?', help: 'It goes straight onto your Matrix.', min: 3, ph: 'e.g. Check passport expiry dates', date: 'Do it by' }
  ];
  const wizHtml = () => {
    if (!wiz) return `<section class="card"><header class="card-h"><span class="stamp">✧</span><h2>Wildcards</h2></header>` +
      `<p class="hint">Big, bold ideas, turned into a plan so they never stay a “maybe”. Six quick questions, one at a time.</p><div class="btn-row"><button class="pill" data-g="wiz-start">Add a wildcard</button></div></section>`;
    const s = STEPS[wiz.step], d = wiz.d;
    let body;
    if (s.choose) body = `<div class="chips">${D.categories.map(c => `<button type="button" class="chip ${d.area === c ? 'on' : ''}" data-g="wiz-area" data-v="${U.esc(c)}">${U.esc(c)}</button>`).join('')}</div>`;
    else if (s.metric) body = `<input class="tin" type="text" name="mname" placeholder="What you’ll count, e.g. Amazon reviews, savings, km run" value="${U.esc(d.mname || '')}" aria-label="What you will count">` +
      `<div class="at-row"><label class="qa"><span class="q">Now</span><input class="tin" type="number" name="cur" value="${d.cur ?? ''}" step="any"></label><label class="qa"><span class="q">Target</span><input class="tin" type="number" name="tgt" value="${d.tgt ?? ''}" step="any"></label></div>`;
    else body = `<textarea class="line" name="ans" rows="2" placeholder="${U.esc(s.ph || '')}" aria-label="${U.esc(s.q)}">${U.esc(d[s.key] || '')}</textarea>` + (s.date ? `<label class="qa"><span class="q">${s.date}</span><input class="tin" type="date" name="adate" value="${U.esc(d[s.key + 'Date'] || U.today())}"></label>` : '');
    return `<section class="card wiz"><header class="card-h"><span class="stamp">✧</span><h2>Wildcard · step ${wiz.step + 1} of ${STEPS.length}</h2><button class="x" data-g="wiz-cancel" aria-label="Cancel">×</button></header>` +
      `<p class="coach-q">${U.esc(s.q)}</p><p class="hint">${U.esc(s.help)}</p>${body}<p class="hint err" id="wiz-err"></p>` +
      `<div class="btn-row">${wiz.step ? '<button class="pill ghost" data-g="wiz-back">Back</button>' : ''}<button class="pill" data-g="wiz-next">${wiz.step === STEPS.length - 1 ? 'Finish' : 'Next'}</button></div></section>`;
  };

  /** Read the current step's fields; return an error message if the answer is too vague. */
  function wizRead(app) {
    const s = STEPS[wiz.step], q = n => app.querySelector(`[name=${n}]`), d = wiz.d;
    if (s.choose) return d.area ? '' : 'Pick an area.';
    if (s.metric) {
      d.mname = q('mname').value.trim(); d.cur = q('cur').value === '' ? null : +q('cur').value; d.tgt = q('tgt').value === '' ? null : +q('tgt').value;
      if (words(d.mname) < 1) return 'What could you count? It needs to be something with a number.';
      if (!(d.tgt > 0)) return 'Add a target number so progress can be shown.';
      return '';
    }
    d[s.key] = q('ans').value.trim();
    if (s.date) d[s.key + 'Date'] = q('adate').value;
    if (words(d[s.key]) < s.min) return 'That’s a bit vague. Make it something specific you could do or count.';
    return '';
  }

  function finish() {
    const d = wiz.d, l = all();
    const rid = Rhythms.add({ t: d.weekly, area: 'Wildcards', every: 'weekly', date: d.weeklyDate || U.today() });
    const tid = Matrix.add({ t: d.next, due: d.nextDate || U.addDays(U.today(), 7), imp: true, cat: d.area, src: 'wildcard' });
    l.push({ id: U.id(), t: d.t, area: d.area, wild: true, done: false, metric: { name: d.mname, cur: d.cur, tgt: d.tgt, at: Date.now() }, control: d.control, weekly: d.weekly, next: d.next, nextDue: d.nextDate, rid, tid, ms: [] });
    save(l); wiz = null;
  }

  // ---------- cards ----------
  function wildCard(g) {
    const p = Goals.pct(g), m = g.metric || {};
    const maybe = !g.weekly || !g.next;
    return `<section class="card goal"><header class="card-h"><span class="stamp">✧</span><h2>${U.esc(g.t)}</h2><button class="x" data-g="del" data-id="${g.id}" aria-label="Delete">×</button></header>` +
      `<p class="hint">${U.esc(g.area || '')}${maybe ? ' · <span class="err">still a maybe: add a weekly action and a next step</span>' : ''}</p>` +
      (p !== null ? `<div class="prog" aria-hidden="true"><i style="width:${p}%"></i></div><p class="hint"><b>${m.cur}</b> of <b>${m.tgt}</b> ${U.esc(m.name || '')}${m.at ? ' · updated ' + U.esc(new Date(m.at).toLocaleDateString('en-AU', { day: 'numeric', month: 'short' })) : ''}</p>` : `<p class="hint">Add where you are now to see progress.</p>`) +
      `<form class="add" data-g="metric" data-id="${g.id}"><input type="number" name="cur" step="any" placeholder="Where am I now?" required aria-label="Current number"><button class="pill sm" type="submit">Update</button></form>` +
      (g.control ? `<p class="hint"><b>I can control:</b> ${U.esc(g.control)}</p>` : '') +
      (g.weekly ? `<p class="hint"><b>Every week:</b> ${U.esc(g.weekly)}</p>` : '') +
      (g.next ? `<p class="hint"><b>Next step:</b> ${U.esc(g.next)}${g.nextDue ? ' by ' + U.esc(fmt(g.nextDue)) : ''}</p>` : '') + `</section>`;
  }

  function goalCard(g) {
    const ms = g.ms || [], n = ms.filter(m => m.done).length;
    const pct = ms.length ? Math.round(100 * n / ms.length) : (g.done ? 100 : 0);
    return `<section class="card goal ${g.done ? 'achieved' : ''}"><header class="card-h"><span class="stamp">${g.done ? '★' : '◎'}</span><h2>${U.esc(g.t)}</h2><button class="x" data-g="del" data-id="${g.id}" aria-label="Delete goal">×</button></header>` +
      `<p class="hint">${U.esc(g.area || 'Goal')} · target ${fmt(g.target)}</p>` +
      `<div class="prog" aria-hidden="true"><i style="width:${pct}%"></i></div><p class="hint">${ms.length ? `${n} of ${ms.length} milestones` : 'Add a first milestone below'}</p>` +
      ms.map(m => `<div class="task ${m.done ? 'done' : ''}"><button class="box-btn ${m.done ? 'on' : ''}" data-g="ms-done" data-id="${g.id}" data-mid="${m.id}" role="checkbox" aria-checked="${!!m.done}" aria-label="Done"><span class="box">${m.done ? '✓' : ''}</span></button>` +
        `<div class="tk-main"><div class="tk-t">${U.esc(m.t)}</div><div class="tk-m">${fmt(m.due)}</div></div><button class="x" data-g="ms-del" data-id="${g.id}" data-mid="${m.id}" aria-label="Remove milestone">×</button></div>`).join('') +
      `<form class="add" data-g="ms-add" data-id="${g.id}"><input type="text" name="t" placeholder="Add a milestone" required autocomplete="off" aria-label="Milestone"><input type="date" name="due" aria-label="Milestone date"><button class="pill" type="submit">Add</button></form>` +
      `<div class="btn-row"><button class="pill ghost" data-g="achieved" data-id="${g.id}">${g.done ? 'Reopen goal' : 'Mark achieved ★'}</button></div></section>`;
  }

  function html() {
    const items = all().filter(g => !g.wild).sort((a, b) => (a.done - b.done) || (a.target || '9999').localeCompare(b.target || '9999'));
    const wild = all().filter(g => g.wild);
    const who = `<section class="card"><header class="card-h"><span class="stamp">☺</span><h2>Who I’m becoming</h2></header><p class="hint">Think of a character you’re playing this year: the person who would make your goals happen. A few attributes is plenty.</p>` +
      `<input class="tin" type="text" id="who" value="${U.esc(Goals.who())}" placeholder="e.g. calm, fit, a finisher, says no easily" autocomplete="off" aria-label="Who I am becoming"></section>`;
    const ask = `<details class="card"><summary class="how">Work on your wildcards with Claude</summary><p class="hint">Copy this into a Claude chat. It will interview you one question at a time, then you can add the answers here.</p><textarea class="line" rows="5" readonly id="ask-text">${U.esc(PROMPT)}</textarea><div class="btn-row"><button class="pill sm" data-g="copy">Copy</button></div></details>`;
    return `<header class="dayhead"><div class="dh-mid"><h1>Goals</h1><div class="dh-sub">Wildcards and the goals behind them</div></div></header>` +
      who + wizHtml() + (wild.length ? `<div class="cols"><div class="col">${wild.filter((_, i) => i % 2 === 0).map(wildCard).join('')}</div><div class="col">${wild.filter((_, i) => i % 2 === 1).map(wildCard).join('')}</div></div>` : '') + ask +
      `<h3 class="aisle center">Goals with milestones</h3>` +
      `<details class="card"><summary class="how">What do the areas mean?</summary>${D.categories.map(c => `<p class="hint"><b>${U.esc(c)}:</b> ${U.esc((D.areaInfo || {})[c] || '')}</p>`).join('')}</details>` +
      `<form class="card addtask" data-g="add"><input name="t" type="text" placeholder="A goal I'm working towards" required autocomplete="off" aria-label="Goal">` +
      `<div class="at-row"><select name="area" aria-label="Area"><option value="">Area</option>${D.categories.map(c => `<option>${U.esc(c)}</option>`).join('')}</select><input name="target" type="date" aria-label="Target date"><button class="pill" type="submit">Add goal</button></div></form>` +
      (items.length ? `<div class="cols"><div class="col">${items.filter((_, i) => i % 2 === 0).map(goalCard).join('')}</div><div class="col">${items.filter((_, i) => i % 2 === 1).map(goalCard).join('')}</div></div>` : '<p class="hint center">No goals with milestones yet.</p>');
  }

  const render = app => { app.innerHTML = html(); };
  const mine = () => window.App && App.route === 'goals';

  function bind(app) {
    app.addEventListener('submit', e => {
      const f = e.target.closest('form[data-g]');
      if (!f || !mine()) return;
      e.preventDefault();
      if (f.dataset.g === 'add') { const l = all(); l.push({ id: U.id(), t: f.t.value.trim(), area: f.area.value, target: f.target.value, done: false, ms: [] }); save(l); }
      else if (f.dataset.g === 'ms-add') change(f.dataset.id, g => { (g.ms = g.ms || []).push({ id: U.id(), t: f.t.value.trim(), due: f.due.value, done: false }); g.ms.sort((a, b) => (a.due || '9999').localeCompare(b.due || '9999')); });
      else if (f.dataset.g === 'metric') change(f.dataset.id, g => { g.metric = Object.assign({}, g.metric, { cur: +f.cur.value, at: Date.now() }); });
      render(app);
    });
    app.addEventListener('change', e => { if (mine() && e.target.id === 'who') Store.set('data:identity', { who: e.target.value.trim() }); });
    app.addEventListener('click', e => {
      const b = e.target.closest('button[data-g]');
      if (!b || !mine()) return;
      const a = b.dataset.g, id = b.dataset.id, mid = b.dataset.mid;
      if (a === 'wiz-start') wiz = { step: 0, d: {} };
      else if (a === 'wiz-cancel') wiz = null;
      else if (a === 'wiz-area') { wiz.d.area = b.dataset.v; }
      else if (a === 'wiz-back') { if (!STEPS[wiz.step].choose) wizRead(app); wiz.step = Math.max(0, wiz.step - 1); }
      else if (a === 'wiz-next') {
        const err = wizRead(app);
        if (err) { document.getElementById('wiz-err').textContent = err; return; }
        if (wiz.step === STEPS.length - 1) finish(); else wiz.step++;
      }
      else if (a === 'copy') { const t = document.getElementById('ask-text'); t.select(); try { navigator.clipboard.writeText(t.value); b.textContent = 'Copied ✓'; } catch (x) { document.execCommand('copy'); } return; }
      else if (a === 'del') {
        const g = all().find(x => x.id === id);
        if (!confirm(g && g.wild ? 'Delete this wildcard? Its weekly action and next step are removed too.' : 'Delete this goal and its milestones?')) return;
        if (g && g.wild) { if (g.rid) Rhythms.remove(g.rid); if (g.tid) Matrix.remove(g.tid); }
        save(all().filter(x => x.id !== id));
      }
      else if (a === 'ms-done') change(id, g => { const m = g.ms.find(x => x.id === mid); m.done = !m.done; });
      else if (a === 'ms-del') change(id, g => { g.ms = g.ms.filter(x => x.id !== mid); });
      else if (a === 'achieved') change(id, g => { g.done = !g.done; });
      else return;
      render(app);
    });
  }
  window.GoalsPage = { render, bind };
})();
