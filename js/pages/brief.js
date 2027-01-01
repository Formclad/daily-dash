/*
 * HOME: your day, sorted. Read top to bottom on a phone:
 *   1 Next up   2 Today's focus   3 Today in order   4 Heads-up   5 At a glance   6 Coach
 * On a wide screen the same cards sit in two columns.
 * Today's focus is chosen from your Matrix (the one list of things to do), so nothing is repeated here.
 */
(function () {
  let timer = null;
  const dow = d => U.parse(d).toLocaleDateString('en-AU', { weekday: 'short', day: 'numeric', month: 'short' });
  const ev = (e, cls = '') => `<div class="tlr ${cls}" ${Calendar.colorFor(e.source) ? `style="--c:${Calendar.colorFor(e.source)}"` : ''}><span class="tt">${U.esc(e.time || 'all day')}</span><span class="tx">${U.esc(e.text)}</span><em class="src">${U.esc(e.source || '')}</em></div>`;
  const row = (k, v) => `<div class="mini"><span>${k}</span><b>${v}</b></div>`;
  const ago = at => { if (!at) return ''; const m = Math.round((Date.now() - at) / 60000); return m < 2 ? 'just now' : m < 60 ? m + ' min ago' : m < 1440 ? Math.round(m / 60) + ' h ago' : Math.round(m / 1440) + ' d ago'; };
  const aud = v => (v === null || v === undefined) ? null : new Intl.NumberFormat('en-AU', { style: 'currency', currency: 'AUD', maximumFractionDigits: 0 }).format(v);
  const val = (v, extra = '') => { const t = aud(v); return t === null ? '<b class="na">not available</b>' : `<b ${extra}>${t}</b>`; };

  /** A progress ring: big number in the middle, label underneath. pct is 0 to 1, or null when unknown. */
  const ring = (pct, big, label, color) => {
    const r = 42, c = 2 * Math.PI * r, off = c * (1 - Math.max(0, Math.min(1, pct || 0)));
    return `<div class="ring"><svg viewBox="0 0 100 100" role="img" aria-label="${label}: ${big}"><circle cx="50" cy="50" r="${r}" class="rg-bg"/><circle cx="50" cy="50" r="${r}" class="rg-fg" style="stroke:${color};stroke-dasharray:${c.toFixed(1)};stroke-dashoffset:${off.toFixed(1)}" transform="rotate(-90 50 50)"/><text x="50" y="59" text-anchor="middle" class="rg-n">${big}</text></svg><span>${label}</span></div>`;
  };

  /** Where each kind of information came from, and how fresh it is. Old data is flagged, never hidden. */
  function freshness() {
    const last = Briefings.all()[0];
    const items = [['Calendar', (Store.peek('feed:calendar') || {}).at], ['Strava', (Store.peek('feed:strava') || {}).at], ['Briefings', last && last.at]];
    if (Store.peek('feed:money')) items.push(['Xero', Store.peek('feed:money').at]);
    return `<p class="fresh">` + items.map(([n, at]) => at ? `${n}: <b class="${Date.now() - at > 12 * 36e5 ? 'stale' : ''}">updated ${ago(at)}${Date.now() - at > 12 * 36e5 ? ' (may be out of date)' : ''}</b>` : `${n}: <b class="stale">no data yet</b>`).join(' · ') + `</p>`;
  }

  /** Live money figures read from Xero (read-only). Anything unknown says so instead of showing 0. */
  function moneyCard() {
    const m = Store.peek('feed:money');
    if (!m) return '';
    const r = m.receivables || {}, p = m.payables || {};
    return `<section class="card o5"><header class="card-h"><span class="stamp">$</span><h2>Money</h2></header>` +
      `<div class="mrow"><span>Cash in the bank</span>${val(m.cash)}</div>` +
      `<div class="mrow"><span>Customers owe you</span>${val(r.total)}</div>` +
      (r.overdue ? `<div class="mrow"><span>…of which overdue${r.overdueCount ? ' (' + r.overdueCount + ')' : ''}</span>${val(r.overdue, 'class="bad"')}</div>` : '') +
      `<div class="mrow"><span>Bills due soon${p.dueSoonCount ? ' (' + p.dueSoonCount + ')' : ''}</span>${val(p.dueSoon !== null && p.dueSoon !== undefined ? p.dueSoon : p.total)}</div>` +
      (p.overdue ? `<div class="mrow"><span>…of which overdue</span>${val(p.overdue, 'class="bad"')}</div>` : '') +
      `<div class="mrow"><span>Profit this month</span>${val(m.profitMtd)}</div>` +
      ((m.notes || []).length ? `<p class="hint">${m.notes.map(U.esc).join('<br>')}</p>` : '') +
      `<p class="src-line">Source: Xero${m.org ? ' (' + U.esc(m.org) + ')' : ''}${m.asOf ? ' · as of ' + U.esc(m.asOf) : ''} · updated ${ago(m.at)}</p></section>`;
  }

  /**
   * Choose today's top three. Runs on every view: it fills them in when empty, and keeps them up to date
   * as new information arrives, until you tick or edit one (then they are yours and stay put).
   */
  function autoPriorities(date) {
    if (date !== U.today()) return;
    const day = Day.get(date);
    const empty = day.pri.every(p => !p.t.trim());
    const untouched = day.autoPicked && JSON.stringify(day.pri.map(p => p.t)) === JSON.stringify(day.autoPicked) && !day.pri.some(p => p.d);
    if (!empty && !untouched) return;
    const s = Brief.focus(date);
    const next = [0, 1, 2].map(i => (s[i] ? s[i].t : ''));
    if (JSON.stringify(next) === JSON.stringify(day.pri.map(p => p.t))) return;
    if (empty && !s.length) return;
    Day.update(date, x => { for (let i = 0; i < 3; i++) x.pri[i] = s[i] ? { t: s[i].t, d: false, tid: s[i].tid } : { t: '', d: false }; x.autoPicked = next; });
  }

  function html() {
    const date = U.today();
    Briefings.importToMatrix();     // briefing "needs you" items become Matrix tasks
    Schedule.run();                 // prep tasks from the schedule ahead; retire ones that have passed
    autoPriorities(date);
    const day = Day.get(date), now = new Date(), nowM = now.getHours() * 60 + now.getMinutes(), hour = now.getHours();
    const events = Brief.events(date), nx = Brief.nextUp(date);
    const allDay = events.filter(e => !e.time), timed = events.filter(e => e.time);
    const due = Rhythms.dueOn(date), rt = Rhythms.ticks(date);
    const hab = Habits.forDay(date), habDone = hab.filter(h => day.habits[h.id]).length;

    // 1 NEXT UP
    const hero = nx
      ? `<section class="card hero o1"><div class="h-k">Next up</div><div class="h-big">${U.esc(Brief.until(nx.time))}</div><div class="h-t">${U.esc(nx.text)}</div><div class="h-s">${U.esc(nx.time)}${nx.source ? ' · ' + U.esc(nx.source) : ''}</div></section>`
      : `<section class="card hero calm o1"><div class="h-k">${hour < 12 ? 'Clear morning ahead' : 'Nothing else timed today'}</div><div class="h-s">Use the gaps for your focus below.</div></section>`;

    // RINGS: today at a glance as three big graphics
    const fTot = day.pri.filter(p => p.t.trim()).length, fDone = day.pri.filter(p => p.t.trim() && p.d).length;
    const runTarget = (Habits.list().find(h => h.id === 'runs') || {}).perWeek || 2;
    const runCount = Strava.connected ? Strava.inWeek(U.weekStart(date)).filter(Strava.isRun).length : null;
    const rings = `<section class="card rings o1">${ring(fTot ? fDone / fTot : 0, fTot ? `${fDone}/${fTot}` : '–', 'Focus', 'var(--coral)')}${ring(hab.length ? habDone / hab.length : 0, `${habDone}/${hab.length}`, 'Habits', 'var(--mint)')}${ring(runCount === null ? 0 : runCount / runTarget, runCount === null ? '–' : `${runCount}/${runTarget}`, 'Runs', 'var(--sky)')}</section>`;

    // 2 TODAY'S FOCUS
    const open = day.pri.filter(p => p.t.trim() && !p.d), slots = Brief.slots(date, open.length);
    const hasFocus = day.pri.some(p => p.t.trim());
    const later = Brief.focusLater(date, 2);
    const dueToday = Matrix.open().filter(t => t.due && t.due <= date).length;
    const more = Math.max(0, dueToday - day.pri.filter(p => p.t.trim()).length);
    const undated = Brief.undated();
    const focus = `<section class="card o2"><header class="card-h"><span class="stamp">✎</span><h2>Today’s focus</h2><a class="more" href="#/matrix">Matrix ›</a></header>` +
      (hasFocus ? Cards.priRows(day) : `<p class="calm-line">Nothing is urgent today. That’s a good thing.</p>`) +
      (open.length && slots.length ? `<div class="plan"><span>Suggested times</span>${open.map((p, i) => slots[i] ? `<div class="slot"><b>${U.esc(slots[i])}</b> ${U.esc(p.t)}</div>` : '').join('')}</div>` : '') +
      (more ? `<p class="hint"><a href="#/matrix">${more} more due today or overdue</a></p>` : '') +
      (later.length ? `<h3 class="aisle">When there’s room</h3>${later.map(t => `<div class="task"><button class="box-btn" data-m-done="${t.tid}" aria-label="Done"><span class="box"></span></button><div class="tk-main"><div class="tk-t">${U.esc(t.t)}</div><div class="tk-m">${U.esc(t.why)}</div></div></div>`).join('')}` : '') +
      (undated ? `<p class="hint">${undated} thing${undated === 1 ? ' is' : 's are'} still a maybe. <a href="#/matrix">Give ${undated === 1 ? 'it' : 'each'} a date, park or drop</a></p>` : '') +
      `<div class="btn-row"><button class="pill ghost sm" data-act="use-suggest">Re-pick my focus</button></div></section>`;

    // 3 TODAY IN ORDER
    const tl = `<section class="card o3"><header class="card-h"><span class="stamp">◷</span><h2>Today, in order</h2><a class="more" href="#/plan">Edit ›</a></header>` +
      (allDay.length ? `<div class="chips">${allDay.map(e => `<span class="chip tag" ${Calendar.colorFor(e.source) ? `style="border-color:${Calendar.colorFor(e.source)}"` : ''}>${U.esc(e.text)}</span>`).join('')}</div>` : '') +
      (timed.length ? timed.map(e => ev(e, (parseInt(e.time.slice(0, 2), 10) * 60 + parseInt(e.time.slice(3, 5), 10) < nowM ? 'past' : '') + (nx === e ? ' next' : ''))).join('') : '<p class="hint">No timed events today.</p>') +
      (day.sched.length ? day.sched.map(s => ev({ time: s.t, text: s.x, source: '' })).join('') : '') +
      `<h3 class="aisle">Around the house</h3>` +
      (due.length ? due.map(r => `<div class="task ${rt[r.id] ? 'done' : ''}"><button class="box-btn ${rt[r.id] ? 'on' : ''}" data-r-tick="${r.id}" role="checkbox" aria-checked="${!!rt[r.id]}"><span class="box">${rt[r.id] ? '✓' : ''}</span></button><div class="tk-main"><div class="tk-t">${U.esc(Rhythms.label(r, date))}</div><div class="tk-m">${U.esc(r.area)}</div></div></div>`).join('') : '<p class="hint">No household jobs due today.</p>') + `</section>`;

    // 4 HEADS-UP
    const hu = Brief.headsUp(14);
    const heads = `<section class="card o4"><header class="card-h"><span class="stamp">☆</span><h2>Heads-up, next two weeks</h2></header>` +
      (hu.length ? hu.map(h => `<div class="hu"><div class="hu-d">${U.esc(dow(h.d))}${h.time ? ' · ' + U.esc(h.time) : ''}<small>in ${h.i} day${h.i === 1 ? '' : 's'}</small></div><div class="hu-m"><div class="hu-t">${U.esc(h.text)}</div><div class="hu-n">${U.esc(h.nudge)}</div></div></div>`).join('') : '<p class="hint">Nothing coming up that needs preparing.</p>') + `</section>`;

    // 5 AT A GLANCE (replaces the old grid dashboard)
    const moved = Strava.connected ? Strava.inWeek(U.weekStart(date)) : [], runs = moved.filter(Strava.isRun);
    const conf = Brief.confirmations(date).map(c => `<div class="conf"><span>${U.esc(c.t)}</span><button class="pill sm" data-act="strava-count" data-id="${c.id}">Yes</button></div>`).join('');
    const fam = Family.todaySummary(date).map(x => `${U.esc(x.name)} ${x.done}/${x.total}`).join(' · ');
    const goal = Goals.upcoming(1)[0], dinner = Meals.dinner(date), wild = Goals.wildcards().filter(g => Goals.pct(g) !== null)[0];
    const glance = `<section class="card o5"><header class="card-h"><span class="stamp">▤</span><h2>At a glance</h2></header>` +
      row('Habits', `<a href="#/journal">${habDone} of ${hab.length} done</a>`) +
      row('Movement', Strava.connected ? `<a href="#/health">${moved.length} session${moved.length === 1 ? '' : 's'} this week${runs.length ? ' · ' + runs.reduce((n, a) => n + a.km, 0).toFixed(1) + ' km' : ''}</a>` : '<a href="#/health">Not connected</a>') + conf +
      row('Dinner', dinner ? U.esc(dinner) : '<a href="#/meals">Not planned yet</a>') +
      row('Shopping', `<a href="#/meals">${Meals.toBuy()} to get</a>`) +
      (fam ? row('Chores today', `<a href="#/family">${fam}</a>`) : '') +
      (wild ? row('Wildcard', `<a href="#/goals">${U.esc(wild.t)} · ${wild.metric.cur} of ${wild.metric.tgt}</a>`) : '') +
      (goal ? row('Next milestone', `<a href="#/goals">${U.esc(goal.t)}${goal.due ? ' (' + U.esc(U.parse(goal.due).toLocaleDateString('en-AU', { day: 'numeric', month: 'short' })) + ')' : ''}</a>`) : '') + `</section>`;

    // 6 COACH
    const cm = Coach.message(date);
    const coach = `<section class="card coach o6"><header class="card-h"><span class="stamp">❀</span><h2>Your coach</h2><a class="more" href="#/coach">Check in ›</a></header>` +
      `<p class="coach-n">${U.esc(cm.noticed)}</p><p class="coach-t"><span>Try this</span>${U.esc(cm.tryThis)}</p>` +
      (Goals.who() ? `<p class="hint">Today, be someone who is <b>${U.esc(Goals.who())}</b>.</p>` : '') + `</section>`;

    const dd = U.parse(date);
    return `<header class="dayhead"><div class="dh-mid"><div class="bigdate"><b>${dd.getDate()}</b><span>${dd.toLocaleDateString('en-AU', { weekday: 'short' })}<br>${dd.toLocaleDateString('en-AU', { month: 'short' })}</span></div><br><h1>${hour < 12 ? 'Good morning' : hour < 17 ? 'Good afternoon' : 'Good evening'}</h1><div class="dh-sub home-date">${U.esc(U.fmtLong(date))}</div></div></header>` +
      `<p class="headline">${U.esc(Brief.headline(date))}</p>` +
      `<div class="cols homecols"><div class="col">${hero}${rings}${focus}${glance}${moneyCard()}${coach}</div><div class="col">${tl}${heads}</div></div>` + freshness();
  }

  const mine = () => window.App && App.route === 'home';
  function render(app) {
    const y = window.scrollY;
    app.innerHTML = html();
    window.scrollTo(0, y);
    clearInterval(timer);
    timer = setInterval(() => { if (mine() && !TodayPage.isEditing()) render(app); }, 60000);   // keep "in 20 min" current
  }

  function bind(app) {
    app.addEventListener('click', e => {
      if (!mine()) return;
      let t;
      if ((t = e.target.closest('[data-m-done]'))) Matrix.setDone(t.dataset.mDone, true);
      else if ((t = e.target.closest('[data-r-tick]'))) Rhythms.tick(U.today(), t.dataset.rTick);
      else if ((t = e.target.closest('[data-act]')) && Day.act(t, U.today())) { /* handled */ }
      else return;
      render(app);
    });
    app.addEventListener('input', e => { if (mine() && e.target.matches('[data-path]')) Day.update(U.today(), d => U.setPath(d, e.target.dataset.path, e.target.value)); });
  }
  Calendar.onChange(() => { if (mine() && !TodayPage.isEditing()) render(document.getElementById('app')); });
  window.BriefPage = { render, bind };
})();
