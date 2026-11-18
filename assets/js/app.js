(function () {
      // Paste your Google Apps Script Web App URL below to auto-sync orders to Google Sheets:
      const GOOGLE_SHEETS_WEBHOOK_URL = 'https://script.google.com/macros/s/AKfycbzPGsUoaNLUWa5CfBZCYkUvWdJgRZTVBbs7E7HDETR8xUuJnkigCVRBsrp4B2qNvtx6/exec';
      // Update your Venmo handle and Zelle phone/email below:
      const VENMO_HANDLE = '@[YOUR_VENMO_HANDLE]';
      const ZELLE_INFO = '[YOUR_ZELLE_PHONE_OR_EMAIL]';
      // Optional upcoming drop events (general orders always stay open):
      // Add or edit events below; past deadlines automatically fall back to general ordering.
      const DROP_EVENTS = [
        {
          title: 'Thanksgiving Drop',
          deadline: '2026-11-19T23:59:59',
          pickupNote: 'Orders due by Nov 19 • Pickup Nov 25 in Bergen County, NJ'
        }
      ];

      const BOXES = {
        sampler: { id: 'sampler', name: 'The Sampler', count: 4, price: 16, locked: true },
        snack: { id: 'snack', name: 'The Snack', count: 6, price: 23, locked: false },
        regular: { id: 'regular', name: 'The Regular', count: 12, price: 45, locked: false },
        party: { id: 'party', name: 'The Party', count: 24, price: 88, locked: false }
      };

      const FLAVORS = [
        {
          id: 'bb_choc_chip',
          name: 'Brown Butter Chocolate Chip',
          short: 'BB Choc Chip',
          img: 'assets/images/cookie_bb_choc_chip.png'
        },
        {
          id: 'cookies_cream',
          name: 'Cookies & Cream',
          short: 'Cookies & Cream',
          img: 'assets/images/cookie_cookies_cream.png'
        },
        {
          id: 'kinder_bueno',
          name: 'Kinder Bueno',
          short: 'Kinder Bueno',
          img: 'assets/images/cookie_kinder_bueno.png'
        },
        {
          id: 'biscoff',
          name: 'Brown Butter Biscoff Cookie Butter',
          short: 'BB Biscoff',
          img: 'assets/images/cookie_biscoff.png'
        }
      ];

      let state = {
        activeTab: 'about',
        boxId: 'regular',
        counts: { bb_choc_chip: 0, cookies_cream: 0, kinder_bueno: 0, biscoff: 0 },
        cart: [],
        lastOrder: null,
        sessionOrders: [],
        reviews: [],
        reviewRating: 5,
        webhookUrl: ''
      };

      // Safe localStorage helpers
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

      state.reviews = loadStorage('elsweets_reviews_v1', []);
      state.sessionOrders = loadStorage('elsweets_orders_v1', []);
      state.webhookUrl = GOOGLE_SHEETS_WEBHOOK_URL || loadStorage('elsweets_webhook_v1', '');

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

      function selectBox(boxId) {
        state.boxId = boxId;
        const box = BOXES[boxId];
        if (box.locked) {
          state.counts = { bb_choc_chip: 1, cookies_cream: 1, kinder_bueno: 1, biscoff: 1 };
        } else {
          // Trim if switching down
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
        const next = Math.max(0, curr + delta);
        state.counts[flavorId] = next;
        renderOrderBuilder();
      }

      function renderOrderBuilder() {
        const box = BOXES[state.boxId];
        const total = totalSelected();

        // Box buttons
        document.querySelectorAll('.box-choice').forEach((btn) => {
          const isSel = btn.getAttribute('data-box-id') === state.boxId;
          btn.classList.toggle('bg-[#F9D5E5]', isSel);
          btn.classList.toggle('bg-[#FDF6EC]', !isSel);
          btn.classList.toggle('shadow-[0_3px_0_#4A2511]', isSel);
        });

        document.getElementById('box-rule-note').textContent = box.locked
          ? 'Includes 1 of each flavor (fixed)'
          : 'Mix & match up to ' + box.count + ' cookies';

        document.getElementById('box-progress-label').textContent = total + ' / ' + box.count + ' selected';
        const pct = Math.min(100, Math.round((total / box.count) * 100));
        document.getElementById('box-progress-bar').style.width = pct + '%';

        // Flavor cards
        const list = document.getElementById('flavor-counters-list');
        list.innerHTML = '';
        FLAVORS.forEach((f) => {
          const qty = state.counts[f.id] || 0;
          const card = document.createElement('div');
          card.className = 'flex items-center gap-3 p-3 rounded-2xl border-2 border-[#4A2511] bg-[#FDF6EC]';
          card.innerHTML = `
            <img src="${f.img}" alt="${f.name}" class="w-16 h-16 rounded-xl object-cover border border-[#4A2511] shrink-0" />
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

        // Add Box button state
        const addBtn = document.getElementById('add-box-to-cart-btn');
        if (addBtn) {
          addBtn.textContent = '+ Add Box to Order ($' + box.price + ')';
          addBtn.disabled = total !== box.count;
        }

        // Current builder preview
        const summaryEl = document.getElementById('live-box-summary');
        const lines = FLAVORS.filter((f) => state.counts[f.id] > 0)
          .map((f) => `<div class="flex justify-between"><span>${f.name}</span><span class="font-bold">×${state.counts[f.id]}</span></div>`);
        summaryEl.innerHTML = `
          <div class="font-bold text-[#4A2511]">Building: ${box.name} (${total}/${box.count}) — $${box.price}</div>
          ${lines.length ? lines.join('') : '<p class="text-[#6E3B23] italic">Pick flavors on the left.</p>'}
        `;

        // Cart items list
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
                <button type="button" data-remove-cart-idx="${idx}" class="text-xs font-bold text-[#E85D75] hover:text-[#4A2511] px-1.5 py-0.5" title="Remove box">✕</button>
              </div>
            `;
          }).join('');
        } else {
          cartEl.innerHTML = '<p class="text-xs text-[#6E3B23]">No boxes added yet—complete a box and click <strong>+ Add Box to Order</strong> (or submit directly for a single box).</p>';
        }

        // Total calculation
        const cartTotal = state.cart.reduce((sum, item) => sum + item.price, 0);
        const displayTotal = state.cart.length ? cartTotal + (total === box.count ? box.price : 0) : (total === box.count ? box.price : 0);
        document.getElementById('summary-price-badge').textContent = '$' + displayTotal;
        document.getElementById('submit-order-btn').textContent = displayTotal > 0 ? `Submit Order ($${displayTotal})` : 'Submit Order';

        const payEl = document.querySelector('input[name="paymentMethod"]:checked');
        if (payEl) document.getElementById('summary-payment').textContent = payEl.value;
      }

      function addCurrentBoxToCart() {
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

      function orderToCsvRow(o) {
        const esc = (v) => '"' + String(v ?? '').replace(/"/g, '""') + '"';
        return [
          o.orderId,
          o.timestamp,
          o.customerName,
          o.contact,
          o.boxSize,
          o.bbChocChip,
          o.cookiesCream,
          o.kinderBueno,
          o.biscoff,
          o.totalCookies,
          o.orderTotal,
          o.paymentMethod,
          'No',
          'No',
          o.notes
        ].map(esc).join(',');
      }

      function downloadCsv(orders, filename) {
        const header = 'Order ID,Timestamp,Customer Name,Phone or Email,Box Size,Brown Butter Chocolate Chip Qty,Cookies & Cream Qty,Kinder Bueno Qty,Brown Butter Biscoff Qty,Total Cookies,Order Total ($),Payment Method,Paid?,Picked Up?,Notes';
        const rows = orders.map(orderToCsvRow);
        const csv = [header, ...rows].join('\n');
        const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = filename;
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        URL.revokeObjectURL(url);
      }

      function renderSessionOrders() {}

      function renderReviews() {
        const container = document.getElementById('customer-reviews-list');
        if (!state.reviews.length) {
          container.innerHTML = `
            <div class="bg-white scallop-border-sm rounded-2xl p-6 text-center text-sm text-[#6E3B23]">
              No customer-submitted reviews yet—be the first to leave one!
            </div>
          `;
          return;
        }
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
        if (total === box.count) {
          // Include completed box currently in builder
          boxesToSubmit.push({
            boxId: box.id,
            name: box.name,
            count: box.count,
            price: box.price,
            counts: { ...state.counts }
          });
        } else if (total > 0 && !box.locked) {
          errEl.textContent = `Finish selecting ${box.count} cookies for your current ${box.name} (currently ${total} / ${box.count}), or click Reset.`;
          errEl.classList.remove('hidden');
          return;
        }

        if (!boxesToSubmit.length) {
          errEl.textContent = `Please build at least one complete box before submitting.`;
          errEl.classList.remove('hidden');
          return;
        }

        const name = document.getElementById('cust-name').value.trim();
        const phone = document.getElementById('cust-phone').value.trim();
        const email = document.getElementById('cust-email').value.trim();
        const paymentMethod = document.querySelector('input[name="paymentMethod"]:checked').value;
        const rawNotes = document.getElementById('cust-notes').value.trim();

        const sumFlavor = (fid) => boxesToSubmit.reduce((acc, b) => acc + (b.counts[fid] || 0), 0);
        const totalCookies = boxesToSubmit.reduce((acc, b) => acc + b.count, 0);
        const orderTotal = boxesToSubmit.reduce((acc, b) => acc + b.price, 0);
        const boxSizeLabel = boxesToSubmit.length === 1
          ? `${boxesToSubmit[0].name} (${boxesToSubmit[0].count})`
          : boxesToSubmit.map((b) => `${b.name} (${b.count})`).join(' + ');

        const boxDetailsText = boxesToSubmit.map((b, i) =>
          `Box ${i + 1}: ${b.name} (${b.count} cookies, $${b.price}) — ` +
          FLAVORS.filter(f => b.counts[f.id] > 0).map(f => `${f.name} x${b.counts[f.id]}`).join(', ')
        ).join('\n');

        const boxBreakdownNote = boxesToSubmit.length > 1
          ? 'Boxes: ' + boxesToSubmit.map((b, i) => `Box ${i + 1} [${b.name}: ${FLAVORS.filter(f => b.counts[f.id] > 0).map(f => f.short + ' x' + b.counts[f.id]).join(', ')}]`).join('; ')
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
          boxDetailsText: boxDetailsText,
          venmoHandle: VENMO_HANDLE,
          zelleInfo: ZELLE_INFO
        };

        // Clear cart, builder, and form completely
        state.cart = [];
        state.boxId = 'regular';
        state.counts = { bb_choc_chip: 0, cookies_cream: 0, kinder_bueno: 0, biscoff: 0 };
        e.target.reset();
        renderOrderBuilder();

        state.lastOrder = order;
        state.sessionOrders.push(order);
        saveStorage('elsweets_orders_v1', state.sessionOrders);
        renderSessionOrders();

        // Populate full Order Summary view
        document.getElementById('conf-order-id').textContent = order.orderId;
        document.getElementById('conf-order-date').textContent = order.timestamp;
        document.getElementById('conf-cust-name').textContent = order.customerName;
        document.getElementById('conf-cust-phone').textContent = order.phone;
        document.getElementById('conf-cust-email').textContent = order.email;
        document.getElementById('conf-payment').textContent = order.paymentMethod;
        document.getElementById('conf-total-cookies').textContent = order.totalCookies;
        document.getElementById('conf-order-total').textContent = '$' + order.orderTotal;

        const boxesEl = document.getElementById('conf-boxes-list');
        boxesEl.innerHTML = boxesToSubmit.map((b, idx) => {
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

        const notesWrap = document.getElementById('conf-notes-wrap');
        if (rawNotes) {
          document.getElementById('conf-notes').textContent = rawNotes;
          notesWrap.classList.remove('hidden');
        } else {
          notesWrap.classList.add('hidden');
        }

        const payInstEl = document.getElementById('conf-payment-instructions');
        if (order.paymentMethod === 'Venmo') {
          payInstEl.innerHTML = `<strong>Venmo Payment:</strong> Please send <strong>$${order.orderTotal}</strong> to <strong>${VENMO_HANDLE}</strong> and include <strong>${order.orderId}</strong> in the note.`;
        } else if (order.paymentMethod === 'Zelle') {
          payInstEl.innerHTML = `<strong>Zelle Payment:</strong> Please send <strong>$${order.orderTotal}</strong> to <strong>${ZELLE_INFO}</strong> and include <strong>${order.orderId}</strong> in the memo.`;
        } else {
          payInstEl.innerHTML = `<strong>Cash at Pickup:</strong> Please bring <strong>$${order.orderTotal}</strong> in cash at pickup (Order ID: <strong>${order.orderId}</strong>).`;
        }

        document.getElementById('order-builder-view').classList.add('hidden');
        document.getElementById('order-summary-view').classList.remove('hidden');
        window.scrollTo({ top: 0, behavior: 'smooth' });

        const syncStatus = document.getElementById('conf-sync-status');
        if (state.webhookUrl) {
          syncStatus.textContent = 'Saving your order...';
          try {
            await fetch(state.webhookUrl, {
              method: 'POST',
              mode: 'no-cors',
              headers: { 'Content-Type': 'text/plain;charset=utf-8' },
              body: JSON.stringify(order)
            });
            syncStatus.textContent = 'Order received! We will reach out with pickup instructions soon.';
          } catch (err) {
            syncStatus.textContent = 'Order summary ready—please copy your summary above if needed.';
          }
        } else {
          syncStatus.textContent = 'Order summary ready! Copy your summary above to send with your order.';
        }
        showToast('Order ' + order.orderId + ' submitted!');
      });

      document.getElementById('new-order-btn').addEventListener('click', () => {
        document.getElementById('order-summary-view').classList.add('hidden');
        document.getElementById('order-builder-view').classList.remove('hidden');
        window.scrollTo({ top: 0, behavior: 'smooth' });
      });

      document.getElementById('copy-order-btn').addEventListener('click', () => {
        if (!state.lastOrder) return;
        const o = state.lastOrder;
        const summary = [
          `ELSweets Order ${o.orderId}`,
          `Name: ${o.customerName}`,
          `Phone: ${o.phone}`,
          `Email: ${o.email}`,
          `Box: ${o.boxSize} — $${o.orderTotal}`,
          `• Brown Butter Choc Chip: ${o.bbChocChip}`,
          `• Cookies & Cream: ${o.cookiesCream}`,
          `• Kinder Bueno: ${o.kinderBueno}`,
          `• Brown Butter Biscoff: ${o.biscoff}`,
          `Payment: ${o.paymentMethod}`,
          o.notes ? `Notes: ${o.notes}` : ''
        ].filter(Boolean).join('\n');
        copyText(summary);
      });

      const dlSingleBtn = document.getElementById('download-single-csv-btn');
      if (dlSingleBtn) dlSingleBtn.addEventListener('click', () => {
        if (!state.lastOrder) return;
        downloadCsv([state.lastOrder], `elsweets_order_${state.lastOrder.orderId}.csv`);
      });

      const dlAllBtn = document.getElementById('download-all-csv-btn');
      if (dlAllBtn) dlAllBtn.addEventListener('click', () => {
        if (!state.sessionOrders.length) return;
        downloadCsv(state.sessionOrders, 'elsweets_all_orders.csv');
      });

      // Review Form
      document.getElementById('review-form').addEventListener('submit', async (e) => {
        e.preventDefault();
        const name = document.getElementById('rev-name').value.trim();
        const flavor = document.getElementById('rev-flavor').value;
        const text = document.getElementById('rev-text').value.trim();

        const ratingInput = document.getElementById('rev-rating-input');
        if (ratingInput) ratingInput.value = state.reviewRating;
        try {
          const body = new URLSearchParams(new FormData(e.target)).toString();
          await fetch('/', {
            method: 'POST',
            headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
            body
          });
        } catch (err) {}

        state.reviews.push({
          name,
          flavor,
          rating: state.reviewRating,
          text,
          date: new Date().toLocaleDateString()
        });
        saveStorage('elsweets_reviews_v1', state.reviews);
        e.target.reset();
        state.reviewRating = 5;
        renderStarPicker();
        renderReviews();
        showToast('Thank you for your review!');
      });

      // Owner Setup Modal
      const modal = document.getElementById('owner-setup-modal');
      const openSetupBtn = document.getElementById('open-owner-setup-btn');
      if (openSetupBtn) {
        openSetupBtn.addEventListener('click', () => {
          document.getElementById('webhook-url-input').value = state.webhookUrl || '';
          modal.classList.remove('hidden');
        });
      }
      document.getElementById('close-owner-setup-btn').addEventListener('click', () => {
        modal.classList.add('hidden');
      });
      document.getElementById('copy-script-btn').addEventListener('click', () => {
        copyText(document.getElementById('apps-script-code').textContent);
      });
      document.getElementById('save-webhook-btn').addEventListener('click', () => {
        const val = document.getElementById('webhook-url-input').value.trim();
        state.webhookUrl = val;
        saveStorage('elsweets_webhook_v1', val);
        modal.classList.add('hidden');
        showToast(val ? 'Google Sheets auto-sync URL saved!' : 'Auto-sync URL cleared.');
      });

      function renderDropBanner() {
        const el = document.getElementById('drop-event-banner');
        if (!el) return;
        const now = Date.now();
        const active = (DROP_EVENTS || []).find((ev) => !ev.deadline || new Date(ev.deadline).getTime() > now);
        if (!active) {
          el.innerHTML = `
            <div class="flex items-center gap-2.5 text-sm">
              <span class="text-lg">🍪</span>
              <div>
                <span class="font-display font-bold text-[#4A2511]">Orders Always Open</span>
                <span class="text-[#6E3B23]"> — Baked fresh to order in Bergen County, NJ.</span>
              </div>
            </div>
            <span class="text-xs font-bold px-3 py-1 rounded-full bg-white border border-[#4A2511] text-[#4A2511]">Open Now</span>
          `;
          return;
        }
        let countdownHtml = '<span class="text-xs font-bold px-3 py-1 rounded-full bg-[#E85D75] text-white">Special Drop</span>';
        if (active.deadline) {
          const diff = Math.max(0, new Date(active.deadline).getTime() - now);
          const days = Math.floor(diff / 86400000);
          const hrs = Math.floor((diff % 86400000) / 3600000);
          const mins = Math.floor((diff % 3600000) / 60000);
          const parts = [];
          if (days > 0) parts.push(days + 'd');
          parts.push(hrs + 'h', mins + 'm');
          countdownHtml = `<span class="text-xs font-bold px-3 py-1 rounded-full bg-[#E85D75] text-white">⏳ ${parts.join(' ')} left for this drop</span>`;
        }
        el.innerHTML = `
          <div class="flex items-center gap-2.5 text-sm">
            <span class="text-lg">✨</span>
            <div>
              <span class="font-display font-bold text-[#4A2511]">${active.title}</span>
              <span class="text-[#6E3B23]"> — ${active.pickupNote} (General orders always open)</span>
            </div>
          </div>
          ${countdownHtml}
        `;
      }

      // Initial render
      renderDropBanner();
      setInterval(renderDropBanner, 60000);
      renderOrderBuilder();
      renderSessionOrders();
      renderStarPicker();
      renderReviews();
    })();