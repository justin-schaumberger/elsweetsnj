(function () {
  // === CONFIGURATION ===
  const GOOGLE_SHEETS_WEBHOOK_URL = 'https://script.google.com/macros/s/AKfycbwNBCs4qx_nd8M85RBUBjW8xzxcT_GnN5VlibNulWlv57gh9S6Qb2NQV2vok76wlTRyqw/exec';
  const VENMO_HANDLE = '@Ellie-Schaumberger';
  const ZELLE_INFO = '2017259006';

  // Emergency / manual overrides:
  const SITE_PAUSED = false;      // Set true to pause ordering and show DM @elsweetsnj message
  const PROMO_SOLD_OUT = false;   // Manual override; also auto-updates from Google Sheet doGet()
  let promoSoldOutLive = PROMO_SOLD_OUT;

  // December Drop Schedule (Eastern Time: -05:00)
  const DEC_OPEN_TIME = new Date('2026-12-04T18:00:00-05:00').getTime();
  const ROUND_1_CLOSE = new Date('2026-12-11T20:00:00-05:00').getTime();
  const ROUND_2_CLOSE = new Date('2026-12-17T20:00:00-05:00').getTime();
  const SEASON_WRAP   = new Date('2026-12-24T00:00:00-05:00').getTime();

  const ROUND_1_WINDOWS = [
    'Fri Dec 18, 5–6:30pm',
    'Fri Dec 18, 6:30–8pm',
    'Sat Dec 19, 9–11am',
    'Sat Dec 19, 11am–1pm'
  ];
  const ROUND_2_WINDOWS = [
    'Wed Dec 23, 10am–12pm',
    'Wed Dec 23, 12–2pm',
    'Wed Dec 23, 2–4pm',
    'Wed Dec 23, 4–6pm'
  ];

  const MAX_BOXES_PER_ORDER = 3;

  const BOXES = {
    sampler: { id: 'sampler', name: 'The Sampler', count: 4, price: 16, locked: true },
    snack:   { id: 'snack',   name: 'The Snack',   count: 6, price: 23, locked: false },
    regular: { id: 'regular', name: 'The Regular', count: 12, price: 45, locked: false },
    party:   { id: 'party',   name: 'The Party',   count: 24, price: 88, locked: false }
  };

  const FLAVORS = [
    { id: 'bb_choc_chip', name: 'Brown Butter Chocolate Chip', short: 'BB Choc Chip', img: 'assets/images/cookie_bb_choc_chip.png' },
    { id: 'cookies_cream', name: 'Cookies & Cream', short: 'Cookies & Cream', img: 'assets/images/cookie_cookies_cream.png' },
    { id: 'kinder_bueno', name: 'Kinder Bueno', short: 'Kinder Bueno', img: 'assets/images/cookie_kinder_bueno.png' },
    { id: 'biscoff', name: 'Brown Butter Biscoff Cookie Butter', short: 'BB Biscoff', img: 'assets/images/cookie_biscoff.png' }
  ];

  // Add approved real customer reviews here when ready (first name or initials only):
  const FEATURED_REVIEWS = [];

  let state = {
    activeTab: 'about',
    boxId: 'regular',
    counts: { bb_choc_chip: 0, cookies_cream: 0, kinder_bueno: 0, biscoff: 0 },
    cart: [],
    lastOrder: null,
    reviews: [],
    reviewRating: 5,
    webhookUrl: GOOGLE_SHEETS_WEBHOOK_URL
  };

  function loadStorage(key, fallback) {
    try {
      const raw = localStorage.getItem(key);
      return raw ? JSON.parse(raw) : fallback;
    } catch (e) {
      return fallback;
    }
  }
  function saveStorage(key, val) {
    try {
      localStorage.setItem(key, JSON.stringify(val));
    } catch (e) {}
  }

  state.reviews = FEATURED_REVIEWS.concat(loadStorage('elsweets_reviews_v1', []));

  function showToast(msg) {
    const t = document.getElementById('toast');
    t.textContent = msg;
    t.classList.remove('hidden');
    setTimeout(() => t.classList.add('hidden'), 2600);
  }

  function copyText(text) {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(() => showToast('Copied to clipboard!')).catch(() => fallbackCopy(text));
    } else {
      fallbackCopy(text);
    }
  }
  function fallbackCopy(text) {
    const ta = document.createElement('textarea');
    ta.value = text;
    document.body.appendChild(ta);
    ta.select();
    try { document.execCommand('copy'); showToast('Copied to clipboard!'); } catch (e) {}
    document.body.removeChild(ta);
  }

  function getSchedulePhase() {
    const now = Date.now();
    if (SITE_PAUSED) {
      return {
        phase: 'paused',
        banner: 'Ordering on the site is paused. DM @elsweetsnj to order.',
        ordersOpen: false,
        closedTitle: 'Ordering on the site is paused.',
        closedSub: 'DM @elsweetsnj on Instagram to place your order in the meantime.',
        windows: []
      };
    }
    if (now < DEC_OPEN_TIME) {
      return {
        phase: 'pre_open',
        banner: 'Holiday drop: orders open Fri Dec 4 at 6pm.',
        ordersOpen: false,
        closedTitle: 'Holiday drop: orders open Fri Dec 4 at 6pm EST.',
        closedSub: 'Browse our flavors and pickup rounds on the Menu tab—ordering opens Friday, December 4 at 6:00 PM!',
        windows: ROUND_1_WINDOWS.concat(ROUND_2_WINDOWS)
      };
    }
    if (now < ROUND_1_CLOSE) {
      return {
        phase: 'round_1',
        banner: 'Orders are open! Round 1 (Dec 18 & 19) closes Fri Dec 11 at 8pm.',
        ordersOpen: true,
        deadline: ROUND_1_CLOSE,
        windows: ROUND_1_WINDOWS.concat(ROUND_2_WINDOWS)
      };
    }
    if (now < ROUND_2_CLOSE) {
      return {
        phase: 'round_2',
        banner: 'Round 1 is closed. Still time for Wed Dec 23 pickup, orders close Thu Dec 17 at 8pm!',
        ordersOpen: true,
        deadline: ROUND_2_CLOSE,
        windows: ROUND_2_WINDOWS
      };
    }
    if (now < SEASON_WRAP) {
      return {
        phase: 'closed',
        banner: 'Orders are closed, thank you so much! Follow @elsweetsnj for the next drop.',
        ordersOpen: false,
        closedTitle: 'Orders are closed, thank you so much!',
        closedSub: 'Follow @elsweetsnj on Instagram for the next drop.',
        windows: []
      };
    }
    return {
      phase: 'season_end',
      banner: 'Thank you for a sweet holiday season! See you in the new year.',
      ordersOpen: false,
      closedTitle: 'Thank you for a sweet holiday season!',
      closedSub: 'See you in the new year! Follow @elsweetsnj for upcoming drops.',
      windows: []
    };
  }

  function renderScheduleAndPromo() {
    const sched = getSchedulePhase();
    const topBanner = document.getElementById('top-banner-status');
    const heroStatus = document.getElementById('hero-drop-status');
    if (topBanner) topBanner.textContent = sched.banner;
    if (heroStatus) heroStatus.textContent = sched.banner;

    // Promo sold out toggle
    const promoBadge = document.getElementById('promo-badge');
    const promoCopy = document.getElementById('promo-copy');
    if (promoSoldOutLive && promoBadge && promoCopy) {
      promoBadge.textContent = 'Promo Sold Out';
      promoCopy.textContent = 'All free holiday gift Samplers have been claimed! You can still order any Sampler, Snack, Regular, or Party box.';
    }

    // Drop banner on Order tab
    const bannerEl = document.getElementById('drop-event-banner');
    if (bannerEl) {
      let badgeHtml = '';
      if (sched.ordersOpen && sched.deadline) {
        const diff = Math.max(0, sched.deadline - Date.now());
        const d = Math.floor(diff / 86400000);
        const h = Math.floor((diff % 86400000) / 3600000);
        const m = Math.floor((diff % 3600000) / 60000);
        const parts = [];
        if (d > 0) parts.push(d + 'd');
        parts.push(h + 'h', m + 'm');
        badgeHtml = `<span class="text-xs font-bold px-3 py-1 rounded-full bg-[#E85D75] text-white">⏳ ${parts.join(' ')} left</span>`;
      } else {
        badgeHtml = `<span class="text-xs font-bold px-3 py-1 rounded-full bg-white border border-[#4A2511] text-[#4A2511]">${sched.ordersOpen ? 'Open' : 'Closed'}</span>`;
      }
      bannerEl.innerHTML = `
        <div class="flex items-center gap-2.5 text-sm">
          <span class="text-lg">✨</span>
          <span class="font-display font-bold text-[#4A2511]">${sched.banner}</span>
        </div>
        ${badgeHtml}
      `;
    }

    // Lock / Unlock Order Form
    const closedPanel = document.getElementById('orders-closed-panel');
    const builderView = document.getElementById('order-builder-view');
    const summaryView = document.getElementById('order-summary-view');
    const summaryVisible = summaryView && !summaryView.classList.contains('hidden');

    if (!sched.ordersOpen && !summaryVisible) {
      if (closedPanel) {
        document.getElementById('orders-closed-title').textContent = sched.closedTitle;
        document.getElementById('orders-closed-sub').textContent = sched.closedSub;
        closedPanel.classList.remove('hidden');
      }
      if (builderView) builderView.classList.add('hidden');
    } else if (sched.ordersOpen && !summaryVisible) {
      if (closedPanel) closedPanel.classList.add('hidden');
      if (builderView) builderView.classList.remove('hidden');
    }

    // Update Pickup Window Dropdown
    const select = document.getElementById('pickup-window');
    if (select) {
      const prev = select.value;
      const opts = ['<option value="">Select a pickup window...</option>']
        .concat(sched.windows.map((w) => `<option value="${w}">${w}</option>`))
        .concat(['<option value="None of these work for me.">None of these work for me.</option>']);
      select.innerHTML = opts.join('');
      if (prev && Array.from(select.options).some((o) => o.value === prev)) {
        select.value = prev;
      }
    }
  }

  function switchTab(tabId) {
    state.activeTab = tabId;
    document.querySelectorAll('.tab-panel').forEach((p) => {
      p.classList.toggle('hidden', p.id !== 'tab-' + tabId);
    });
    document.querySelectorAll('.tab-btn').forEach((b) => {
      const isMatch = b.getAttribute('data-nav') === tabId;
      b.classList.toggle('active', isMatch);
      if (isMatch) {
        b.classList.remove('bg-[#FDF6EC]', 'bg-[#F9D5E5]');
      } else {
        b.classList.add(b.getAttribute('data-nav') === 'order' ? 'bg-[#F9D5E5]' : 'bg-[#FDF6EC]');
      }
    });
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  function totalSelected() {
    return Object.values(state.counts).reduce((a, b) => a + b, 0);
  }

  function hasQualifyingGiftBox() {
    const inCart = state.cart.some((b) => b.boxId === 'regular' || b.boxId === 'party');
    const currentFull = totalSelected() === BOXES[state.boxId].count && (state.boxId === 'regular' || state.boxId === 'party');
    return !promoSoldOutLive && (inCart || currentFull);
  }

  function selectBox(boxId) {
    state.boxId = boxId;
    const box = BOXES[boxId];
    if (box.locked) {
      state.counts = { bb_choc_chip: 1, cookies_cream: 1, kinder_bueno: 1, biscoff: 1 };
    } else {
      let total = totalSelected();
      if (total > box.count) {
        let excess = total - box.count;
        FLAVORS.forEach((f) => {
          if (excess > 0 && state.counts[f.id] > 0) {
            const drop = Math.min(state.counts[f.id], excess);
            state.counts[f.id] -= drop;
            excess -= drop;
          }
        });
      }
    }
    renderOrderBuilder();
  }

  function adjustFlavor(flavorId, delta) {
    const box = BOXES[state.boxId];
    if (box.locked) return;
    const curr = state.counts[flavorId] || 0;
    const total = totalSelected();
    if (delta > 0 && total >= box.count) {
      showToast('Box is full (' + box.count + ' cookies).');
      return;
    }
    state.counts[flavorId] = Math.max(0, curr + delta);
    renderOrderBuilder();
  }

  function renderOrderBuilder() {
    const box = BOXES[state.boxId];
    const total = totalSelected();

    document.querySelectorAll('.box-choice').forEach((btn) => {
      const isSel = btn.getAttribute('data-box-id') === state.boxId;
      btn.classList.toggle('bg-[#F9D5E5]', isSel);
      btn.classList.toggle('bg-[#FDF6EC]', !isSel);
      btn.classList.toggle('shadow-[0_3px_0_#4A2511]', isSel);
    });

    document.getElementById('box-rule-note').textContent = box.locked
      ? 'Always 1 of each flavor (fixed)'
      : 'Mix & match up to ' + box.count + ' cookies';

    document.getElementById('box-progress-label').textContent = total + ' / ' + box.count + ' selected';
    document.getElementById('box-progress-bar').style.width = Math.min(100, Math.round((total / box.count) * 100)) + '%';

    const list = document.getElementById('flavor-counters-list');
    list.innerHTML = '';
    FLAVORS.forEach((f) => {
      const qty = state.counts[f.id] || 0;
      const card = document.createElement('div');
      card.className = 'flex items-center gap-3 p-3 rounded-2xl border-2 border-[#4A2511] bg-[#FDF6EC]';
      card.innerHTML = `
        <img src="${f.img}" alt="${f.name}" class="w-16 h-16 rounded-xl object-contain bg-[#FCF0EC] border border-[#4A2511] shrink-0" />
        <div class="flex-1 min-w-0">
          <div class="font-display font-bold text-sm text-[#4A2511] leading-tight">${f.name}</div>
          <div class="flex items-center gap-2 mt-2">
            <button type="button" data-dec="${f.id}" ${box.locked || qty === 0 ? 'disabled' : ''} class="w-7 h-7 rounded-full border-2 border-[#4A2511] bg-white font-bold text-sm disabled:opacity-40">−</button>
            <span class="w-6 text-center font-display font-bold text-base">${qty}</span>
            <button type="button" data-inc="${f.id}" ${box.locked || total >= box.count ? 'disabled' : ''} class="w-7 h-7 rounded-full border-2 border-[#4A2511] bg-[#F9D5E5] font-bold text-sm disabled:opacity-40">+</button>
          </div>
        </div>
      `;
      list.appendChild(card);
    });

    // Max 3 boxes per order: hide Add Box after 3rd box in cart (or when cart already has 2 and current is full -> can still add 3rd)
    const addRow = document.getElementById('add-box-row');
    const addBtn = document.getElementById('add-box-to-cart-btn');
    const addHint = document.getElementById('add-box-hint');
    if (state.cart.length >= MAX_BOXES_PER_ORDER) {
      addBtn.classList.add('hidden');
      addHint.textContent = 'Maximum 3 boxes per order reached.';
    } else {
      addBtn.classList.remove('hidden');
      addBtn.textContent = '+ Add Box to Order ($' + box.price + ')';
      addBtn.disabled = total !== box.count;
      addHint.textContent = `Add another box? (${state.cart.length}/${MAX_BOXES_PER_ORDER} added — max 3 boxes per order)`;
    }

    // Free gift sampler visibility
    const giftSection = document.getElementById('free-gift-section');
    const giftPill = document.getElementById('free-gift-summary-pill');
    const showGift = hasQualifyingGiftBox();
    if (giftSection) giftSection.classList.toggle('hidden', !showGift);
    if (giftPill) giftPill.classList.toggle('hidden', !showGift);

    // Current builder preview (hidden if already at 3 boxes in cart)
    const summaryEl = document.getElementById('live-box-summary');
    if (state.cart.length >= MAX_BOXES_PER_ORDER) {
      summaryEl.classList.add('hidden');
    } else {
      summaryEl.classList.remove('hidden');
      const lines = FLAVORS.filter((f) => state.counts[f.id] > 0)
        .map((f) => `<div class="flex justify-between"><span>${f.name}</span><span class="font-bold">×${state.counts[f.id]}</span></div>`);
      summaryEl.innerHTML = `
        <div class="font-bold text-[#4A2511]">Building: ${box.name} (${total}/${box.count}) — $${box.price}</div>
        ${lines.length ? lines.join('') : '<p class="text-[#6E3B23] italic">Pick flavors on the left.</p>'}
      `;
    }

    // Cart items
    const cartEl = document.getElementById('cart-items-list');
    if (state.cart.length) {
      cartEl.innerHTML = state.cart.map((item, idx) => {
        const breakdown = FLAVORS.filter((f) => item.counts[f.id] > 0)
          .map((f) => `${f.short} ×${item.counts[f.id]}`).join(', ');
        return `
          <div class="p-3 rounded-2xl border-2 border-[#4A2511] bg-white flex justify-between items-start gap-2">
            <div class="min-w-0">
              <div class="font-display font-bold text-sm text-[#4A2511]">${item.name} (${item.count}) — $${item.price}</div>
              <div class="text-[11px] text-[#6E3B23] mt-0.5">${breakdown}</div>
            </div>
            <button type="button" data-remove-cart-idx="${idx}" class="w-6 h-6 rounded-full border border-[#4A2511] bg-[#FCF0EC] text-[#4A2511] hover:bg-[#E85D75] hover:text-white text-xs font-bold flex items-center justify-center shrink-0 transition" title="Remove box">✕</button>
          </div>
        `;
      }).join('');
    } else {
      cartEl.innerHTML = '<p class="text-xs text-[#6E3B23]">No boxes added yet—complete a box and click <strong>+ Add Box to Order</strong> (or send directly for a single box).</p>';
    }

    const cartTotal = state.cart.reduce((sum, item) => sum + item.price, 0);
    const includeBuilder = state.cart.length < MAX_BOXES_PER_ORDER && total === box.count;
    const displayTotal = cartTotal + (includeBuilder ? box.price : 0);
    document.getElementById('summary-price-badge').textContent = '$' + displayTotal;

    const payEl = document.querySelector('input[name="paymentMethod"]:checked');
    if (payEl) document.getElementById('summary-payment').textContent = payEl.value;
  }

  function addCurrentBoxToCart() {
    if (state.cart.length >= MAX_BOXES_PER_ORDER) {
      showToast('Maximum 3 boxes per order.');
      return;
    }
    const box = BOXES[state.boxId];
    if (totalSelected() !== box.count) {
      showToast('Please select all ' + box.count + ' cookies first.');
      return;
    }
    state.cart.push({
      boxId: box.id,
      name: box.name,
      count: box.count,
      price: box.price,
      counts: { ...state.counts }
    });
    if (!box.locked) {
      state.counts = { bb_choc_chip: 0, cookies_cream: 0, kinder_bueno: 0, biscoff: 0 };
    }
    renderOrderBuilder();
    showToast('Added ' + box.name + ' to your order!');
  }

  function renderReviews() {
    const section = document.getElementById('recent-reviews-section');
    const container = document.getElementById('customer-reviews-list');
    if (!state.reviews.length) {
      section.classList.add('hidden');
      return;
    }
    section.classList.remove('hidden');
    container.innerHTML = state.reviews.slice().reverse().map((r) => `
      <div class="bg-white scallop-border-sm rounded-2xl p-5 space-y-2">
        <div class="flex items-center justify-between gap-2">
          <div class="text-[#E85D75] text-sm font-bold">${'★'.repeat(r.rating)}${'☆'.repeat(5 - r.rating)}</div>
          <span class="text-[11px] font-bold px-2.5 py-0.5 rounded-full bg-[#FCF0EC] border border-[#4A2511]">${r.flavor}</span>
        </div>
        <p class="text-sm text-[#4A2511]">"${r.text.replace(/</g, '&lt;')}"</p>
        <p class="text-xs font-bold text-[#6E3B23]">— ${r.name.replace(/</g, '&lt;')} • ${r.date}</p>
      </div>
    `).join('');
  }

  function renderStarPicker() {
    document.querySelectorAll('#star-rating-picker .star-btn').forEach((btn) => {
      const val = Number(btn.getAttribute('data-star'));
      btn.textContent = val <= state.reviewRating ? '★' : '☆';
    });
  }

  // Auto-format phone as xxx-xxx-xxxx
  document.getElementById('cust-phone').addEventListener('input', (e) => {
    const digits = e.target.value.replace(/\D/g, '').slice(0, 10);
    let formatted = digits;
    if (digits.length > 6) {
      formatted = digits.slice(0, 3) + '-' + digits.slice(3, 6) + '-' + digits.slice(6);
    } else if (digits.length > 3) {
      formatted = digits.slice(0, 3) + '-' + digits.slice(3);
    }
    e.target.value = formatted;
  });

  // Conditional pickup & referral inputs
  document.getElementById('pickup-window').addEventListener('change', (e) => {
    const isOther = e.target.value === 'None of these work for me.';
    document.getElementById('custom-pickup-wrap').classList.toggle('hidden', !isOther);
    document.getElementById('custom-pickup-text').required = isOther;
  });

  document.getElementById('referral-source').addEventListener('change', (e) => {
    const isOther = e.target.value === 'Other';
    document.getElementById('referral-other-wrap').classList.toggle('hidden', !isOther);
  });

  // Event Delegation
  document.addEventListener('click', (e) => {
    const navBtn = e.target.closest('[data-nav]');
    if (navBtn) {
      switchTab(navBtn.getAttribute('data-nav'));
      return;
    }
    const quickFlavor = e.target.closest('[data-quick-flavor]');
    if (quickFlavor) {
      const fid = quickFlavor.getAttribute('data-quick-flavor');
      switchTab('order');
      if (BOXES[state.boxId].locked) selectBox('regular');
      adjustFlavor(fid, 1);
      return;
    }
    const selBoxBtn = e.target.closest('[data-select-box]');
    if (selBoxBtn) {
      switchTab('order');
      selectBox(selBoxBtn.getAttribute('data-select-box'));
      return;
    }
    const boxChoice = e.target.closest('.box-choice');
    if (boxChoice) {
      selectBox(boxChoice.getAttribute('data-box-id'));
      return;
    }
    const incBtn = e.target.closest('[data-inc]');
    if (incBtn) {
      adjustFlavor(incBtn.getAttribute('data-inc'), 1);
      return;
    }
    const decBtn = e.target.closest('[data-dec]');
    if (decBtn) {
      adjustFlavor(decBtn.getAttribute('data-dec'), -1);
      return;
    }
    const removeCartBtn = e.target.closest('[data-remove-cart-idx]');
    if (removeCartBtn) {
      const idx = Number(removeCartBtn.getAttribute('data-remove-cart-idx'));
      state.cart.splice(idx, 1);
      renderOrderBuilder();
      return;
    }
    const starBtn = e.target.closest('.star-btn');
    if (starBtn) {
      state.reviewRating = Number(starBtn.getAttribute('data-star'));
      renderStarPicker();
      return;
    }
  });

  document.getElementById('add-box-to-cart-btn').addEventListener('click', addCurrentBoxToCart);

  document.getElementById('clear-flavors-btn').addEventListener('click', () => {
    if (BOXES[state.boxId].locked) return;
    state.counts = { bb_choc_chip: 0, cookies_cream: 0, kinder_bueno: 0, biscoff: 0 };
    renderOrderBuilder();
  });

  document.querySelectorAll('input[name="paymentMethod"]').forEach((r) => {
    r.addEventListener('change', renderOrderBuilder);
  });

  document.getElementById('order-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const errEl = document.getElementById('order-form-error');
    errEl.classList.add('hidden');

    const box = BOXES[state.boxId];
    const total = totalSelected();
    let boxesToSubmit = [...state.cart];

    if (boxesToSubmit.length < MAX_BOXES_PER_ORDER) {
      if (total === box.count) {
        boxesToSubmit.push({
          boxId: box.id,
          name: box.name,
          count: box.count,
          price: box.price,
          counts: { ...state.counts }
        });
      } else if (total > 0 && !box.locked) {
        errEl.textContent = `Finish selecting ${box.count} cookies for your current ${box.name} (${total}/${box.count}), or click Reset.`;
        errEl.classList.remove('hidden');
        return;
      }
    }

    if (!boxesToSubmit.length) {
      errEl.textContent = 'Please select a box and flavors before sending your order request.';
      errEl.classList.remove('hidden');
      return;
    }
    if (boxesToSubmit.length > MAX_BOXES_PER_ORDER) {
      errEl.textContent = 'Maximum 3 boxes per order.';
      errEl.classList.remove('hidden');
      return;
    }

    const pickupSel = document.getElementById('pickup-window').value;
    const customPickup = document.getElementById('custom-pickup-text').value.trim();
    const pickupWindow = pickupSel === 'None of these work for me.'
      ? `Custom request: ${customPickup}`
      : pickupSel;

    const freeGiftFor = (!promoSoldOutLive && boxesToSubmit.some((b) => b.boxId === 'regular' || b.boxId === 'party'))
      ? (document.getElementById('free-gift-for').value.trim() || 'Requested (no name entered)')
      : '';

    const name = document.getElementById('cust-name').value.trim();
    const phone = document.getElementById('cust-phone').value.trim();
    const email = document.getElementById('cust-email').value.trim();
    const bestContact = document.querySelector('input[name="bestContact"]:checked').value;
    const igHandle = document.getElementById('cust-ig').value.trim();
    const paymentMethod = document.querySelector('input[name="paymentMethod"]:checked').value;
    const rawNotes = document.getElementById('cust-notes').value.trim();
    const refSel = document.getElementById('referral-source').value;
    const refOther = document.getElementById('referral-other-text').value.trim();
    const referralSource = refSel === 'Other' && refOther ? `Other: ${refOther}` : refSel;

    const giftBonus = freeGiftFor ? 1 : 0;
    const sumFlavor = (fid) => boxesToSubmit.reduce((acc, b) => acc + (b.counts[fid] || 0), 0) + giftBonus;
    const totalCookies = boxesToSubmit.reduce((acc, b) => acc + b.count, 0) + (giftBonus * 4);
    const orderTotal = boxesToSubmit.reduce((acc, b) => acc + b.price, 0);
    const boxSizeLabel = boxesToSubmit.length === 1
      ? `${boxesToSubmit[0].name} (${boxesToSubmit[0].count})`
      : boxesToSubmit.map((b) => `${b.name} (${b.count})`).join(' + ');

    const boxDetailsText = boxesToSubmit.map((b, i) =>
      `Box ${i + 1}: ${b.name} (${b.count} cookies, $${b.price}) — ` +
      FLAVORS.filter((f) => b.counts[f.id] > 0).map((f) => `${f.name} x${b.counts[f.id]}`).join(', ')
    ).join('\n');

    const boxBreakdownNote = boxesToSubmit.length > 1
      ? 'Boxes: ' + boxesToSubmit.map((b, i) => `Box ${i + 1} [${b.name}: ${FLAVORS.filter((f) => b.counts[f.id] > 0).map((f) => f.short + ' x' + b.counts[f.id]).join(', ')}]`).join('; ')
      : '';
    const combinedNotes = [boxBreakdownNote, rawNotes].filter(Boolean).join(' | ');

    const order = {
      orderId: 'EL-' + String(Math.floor(1000 + Math.random() * 9000)),
      timestamp: new Date().toLocaleDateString(),
      customerName: name,
      phone: phone,
      email: email,
      boxSize: boxSizeLabel,
      bbChocChip: sumFlavor('bb_choc_chip'),
      cookiesCream: sumFlavor('cookies_cream'),
      kinderBueno: sumFlavor('kinder_bueno'),
      biscoff: sumFlavor('biscoff'),
      totalCookies: totalCookies,
      orderTotal: orderTotal,
      paymentMethod: paymentMethod,
      notes: combinedNotes,
      rawNotes: rawNotes,
      pickupWindow: pickupWindow,
      bestContact: bestContact,
      igHandle: igHandle,
      freeGiftFor: freeGiftFor,
      referralSource: referralSource,
      boxDetailsText: boxDetailsText,
      venmoHandle: VENMO_HANDLE,
      zelleInfo: ZELLE_INFO
    };

    // Reset cart, builder, and form
    state.cart = [];
    state.boxId = 'regular';
    state.counts = { bb_choc_chip: 0, cookies_cream: 0, kinder_bueno: 0, biscoff: 0 };
    e.target.reset();
    document.getElementById('custom-pickup-wrap').classList.add('hidden');
    document.getElementById('referral-other-wrap').classList.add('hidden');
    renderOrderBuilder();

    state.lastOrder = order;

    // Populate summary page
    document.getElementById('conf-order-id').textContent = order.orderId;
    document.getElementById('conf-order-date').textContent = order.timestamp;
    document.getElementById('conf-cust-name').textContent = order.customerName;
    document.getElementById('conf-cust-phone').textContent = order.phone;
    document.getElementById('conf-cust-email').textContent = order.email;
    document.getElementById('conf-best-contact').textContent = order.bestContact + (order.igHandle ? ` (${order.igHandle})` : '');
    document.getElementById('conf-pickup-window').textContent = order.pickupWindow;
    document.getElementById('conf-payment').textContent = order.paymentMethod;
    document.getElementById('conf-total-cookies').textContent = order.totalCookies;
    document.getElementById('conf-order-total').textContent = '$' + order.orderTotal;

    document.getElementById('conf-boxes-list').innerHTML = boxesToSubmit.map((b, idx) => {
      const items = FLAVORS.filter((f) => b.counts[f.id] > 0)
        .map((f) => `<div class="flex justify-between text-xs text-[#6E3B23]"><span>${f.name}</span><span class="font-bold">×${b.counts[f.id]}</span></div>`)
        .join('');
      return `
        <div class="p-3.5 rounded-2xl border-2 border-[#4A2511] bg-[#FDF6EC] space-y-1.5">
          <div class="flex justify-between font-display font-bold text-[#4A2511]">
            <span>Box ${idx + 1}: ${b.name} (${b.count} cookies)</span>
            <span>$${b.price}</span>
          </div>
          ${items}
        </div>
      `;
    }).join('');

    const giftWrap = document.getElementById('conf-gift-wrap');
    if (order.freeGiftFor) {
      document.getElementById('conf-gift-for').textContent = order.freeGiftFor;
      giftWrap.classList.remove('hidden');
    } else {
      giftWrap.classList.add('hidden');
    }

    const notesWrap = document.getElementById('conf-notes-wrap');
    if (rawNotes) {
      document.getElementById('conf-notes').textContent = rawNotes;
      notesWrap.classList.remove('hidden');
    } else {
      notesWrap.classList.add('hidden');
    }

    const payInstEl = document.getElementById('conf-payment-instructions');
    if (order.paymentMethod === 'Venmo') {
      payInstEl.innerHTML = `<strong>Venmo (after confirmation):</strong> Once Ellie confirms your order, send <strong>$${order.orderTotal}</strong> to <strong>${VENMO_HANDLE}</strong> with <strong>${order.orderId}</strong> in the note.`;
    } else if (order.paymentMethod === 'Zelle') {
      payInstEl.innerHTML = `<strong>Zelle (after confirmation):</strong> Once Ellie confirms your order, send <strong>$${order.orderTotal}</strong> to <strong>${ZELLE_INFO}</strong> with <strong>${order.orderId}</strong> in the memo.`;
    } else {
      payInstEl.innerHTML = `<strong>Cash at Pickup:</strong> Please bring <strong>$${order.orderTotal}</strong> in cash at pickup (Order ID: <strong>${order.orderId}</strong>).`;
    }

    document.getElementById('order-builder-view').classList.add('hidden');
    document.getElementById('order-summary-view').classList.remove('hidden');
    window.scrollTo({ top: 0, behavior: 'smooth' });

    const syncStatus = document.getElementById('conf-sync-status');
    if (state.webhookUrl) {
      syncStatus.textContent = 'Sending your order request...';
      try {
        await fetch(state.webhookUrl, {
          method: 'POST',
          mode: 'no-cors',
          headers: { 'Content-Type': 'text/plain;charset=utf-8' },
          body: JSON.stringify(order)
        });
        syncStatus.textContent = 'Order request sent! Check your email for a copy.';
      } catch (err) {
        syncStatus.textContent = 'Please copy your order summary above if needed.';
      }
    }
    showToast('Order request ' + order.orderId + ' sent!');
  });

  document.getElementById('new-order-btn').addEventListener('click', () => {
    document.getElementById('order-summary-view').classList.add('hidden');
    renderScheduleAndPromo();
    window.scrollTo({ top: 0, behavior: 'smooth' });
  });

  document.getElementById('copy-order-btn').addEventListener('click', () => {
    if (!state.lastOrder) return;
    const o = state.lastOrder;
    const summary = [
      `ELSweets Order Request ${o.orderId}`,
      `Name: ${o.customerName}`,
      `Phone: ${o.phone}`,
      `Email: ${o.email}`,
      `Best Contact: ${o.bestContact}`,
      `Pickup: ${o.pickupWindow}`,
      o.boxDetailsText,
      o.freeGiftFor ? `Free Gift Sampler For: ${o.freeGiftFor}` : '',
      `Total: $${o.orderTotal} (${o.paymentMethod})`,
      o.rawNotes ? `Notes: ${o.rawNotes}` : ''
    ].filter(Boolean).join('\n');
    copyText(summary);
  });

  document.getElementById('review-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const name = document.getElementById('rev-name').value.trim();
    const flavor = document.getElementById('rev-flavor').value;
    const text = document.getElementById('rev-text').value.trim();
    const reviewPayload = {
      type: 'review',
      date: new Date().toLocaleDateString(),
      name: name,
      flavor: flavor,
      rating: state.reviewRating,
      text: text
    };

    if (state.webhookUrl) {
      try {
        await fetch(state.webhookUrl, {
          method: 'POST',
          mode: 'no-cors',
          headers: { 'Content-Type': 'text/plain;charset=utf-8' },
          body: JSON.stringify(reviewPayload)
        });
      } catch (err) {}
    }

    e.target.reset();
    state.reviewRating = 5;
    renderStarPicker();
    showToast('Thank you! Your review has been submitted.');
  });

  async function checkPromoStatus() {
    if (PROMO_SOLD_OUT || !state.webhookUrl) return;
    try {
      const res = await fetch(state.webhookUrl);
      const data = await res.json();
      if (typeof data.promoSoldOut === 'boolean') {
        promoSoldOutLive = data.promoSoldOut;
        renderScheduleAndPromo();
        renderOrderBuilder();
      }
    } catch (err) {}
  }

  // Initial render & 1-minute schedule check
  renderScheduleAndPromo();
  checkPromoStatus();
  setInterval(renderScheduleAndPromo, 60000);
  renderOrderBuilder();
  renderStarPicker();
  renderReviews();
})();