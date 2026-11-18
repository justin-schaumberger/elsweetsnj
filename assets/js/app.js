(function () {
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
        reviews: null,
        reviewsError: false,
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

      state.sessionOrders = loadStorage('elsweets_orders_v1', []);
      state.webhookUrl = loadStorage('elsweets_webhook_v1', '');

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
        if (tabId === 'reviews') loadReviews();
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

      function renderSessionOrders() {
        const card = document.getElementById('session-orders-card');
        const list = document.getElementById('session-orders-list');
        document.getElementById('session-order-count').textContent = state.sessionOrders.length;
        if (!state.sessionOrders.length) {
          card.classList.add('hidden');
          return;
        }
        card.classList.remove('hidden');
        list.innerHTML = state.sessionOrders.slice().reverse().map((o) => `
          <div class="p-2.5 rounded-xl border border-[#4A2511]/30 bg-[#FDF6EC] flex justify-between items-center gap-2">
            <div>
              <div class="font-bold">${o.orderId} • ${o.customerName}</div>
              <div class="text-[#6E3B23]">${o.boxSize} ($${o.orderTotal}) • ${o.paymentMethod}</div>
            </div>
          </div>
        `).join('');
      }

      function renderReviews() {
        const container = document.getElementById('customer-reviews-list');
        if (state.reviewsError) {
          container.innerHTML = '<div class="bg-white scallop-border-sm rounded-2xl p-6 text-center text-sm text-[#6E3B23]">Reviews could not be loaded. <button type="button" data-retry-reviews class="underline font-bold">Try again</button></div>';
          return;
        }
        if (state.reviews === null) {
          container.innerHTML = '<p class="text-sm text-[#6E3B23]">Loading reviews...</p>';
          return;
        }
        if (!state.reviews.length) {
          container.innerHTML = `
            <div class="bg-white scallop-border-sm rounded-2xl p-6 text-center text-sm text-[#6E3B23]">
              No customer-submitted reviews yet—be the first to leave one!
            </div>
          `;
          return;
        }
        container.innerHTML = state.reviews.map((r) => `
          <div class="bg-white scallop-border-sm rounded-2xl p-5 space-y-2">
            <div class="flex items-center justify-between gap-2">
              <div class="text-[#E85D75] text-sm font-bold">${'★'.repeat(r.rating)}${'☆'.repeat(5 - r.rating)}</div>
              <span class="text-[11px] font-bold px-2.5 py-0.5 rounded-full bg-[#FCF0EC] border border-[#4A2511]">${escapeHtml(r.flavor)}</span>
            </div>
            <p class="text-sm text-[#4A2511]">"${escapeHtml(r.text)}"</p>
            <p class="text-xs font-bold text-[#6E3B23]">— ${escapeHtml(r.name)} • ${new Date(r.createdAt).toLocaleDateString()}</p>
          </div>
        `).join('');
        if (state.reviews.length === 100) {
          const note = document.createElement('p');
          note.className = 'text-xs text-[#6E3B23]';
          note.textContent = 'Showing the 100 most recent customer reviews.';
          container.appendChild(note);
        }
      }

      function escapeHtml(value) {
        const element = document.createElement('span');
        element.textContent = value;
        return element.innerHTML;
      }

      let reviewsLoading = false;
      async function loadReviews() {
        if (reviewsLoading) return;
        reviewsLoading = true;
        state.reviewsError = false;
        renderReviews();
        try {
          const response = await fetch('/api/reviews', { cache: 'no-store' });
          if (!response.ok) throw new Error('Could not load reviews');
          const data = await response.json();
          state.reviews = data.reviews;
        } catch {
          state.reviewsError = true;
        } finally {
          reviewsLoading = false;
          renderReviews();
        }
      }

      let reviewRefreshTimer;
      function refreshSubmittedReview(id, remaining = 5) {
        reviewRefreshTimer = setTimeout(async () => {
          await loadReviews();
          if (state.reviews?.some((review) => review.id === id)) {
            document.getElementById('review-form-status').textContent = 'Thank you! Your review is now published.';
          } else if (remaining > 1) {
            refreshSubmittedReview(id, remaining - 1);
          }
        }, 2000);
      }

      function renderStarPicker() {
        document.querySelectorAll('#star-rating-picker .star-btn').forEach((btn) => {
          const val = Number(btn.getAttribute('data-star'));
          btn.textContent = val <= state.reviewRating ? '★' : '☆';
          btn.setAttribute('aria-label', val + (val === 1 ? ' star' : ' stars'));
          btn.setAttribute('aria-pressed', String(val === state.reviewRating));
        });
        document.getElementById('rev-rating-input').value = state.reviewRating;
      }

      // Event Delegation
      document.addEventListener('click', (e) => {
        if (e.target.closest('[data-retry-reviews]')) {
          loadReviews();
          return;
        }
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
        const contact = document.getElementById('cust-contact').value.trim();
        const paymentMethod = document.querySelector('input[name="paymentMethod"]:checked').value;
        const rawNotes = document.getElementById('cust-notes').value.trim();

        const sumFlavor = (fid) => boxesToSubmit.reduce((acc, b) => acc + (b.counts[fid] || 0), 0);
        const totalCookies = boxesToSubmit.reduce((acc, b) => acc + b.count, 0);
        const orderTotal = boxesToSubmit.reduce((acc, b) => acc + b.price, 0);
        const boxSizeLabel = boxesToSubmit.length === 1
          ? `${boxesToSubmit[0].name} (${boxesToSubmit[0].count})`
          : boxesToSubmit.map((b) => `${b.name} (${b.count})`).join(' + ');

        const boxBreakdownNote = boxesToSubmit.length > 1
          ? 'Boxes: ' + boxesToSubmit.map((b, i) => `Box ${i + 1} [${b.name}: ${FLAVORS.filter(f => b.counts[f.id] > 0).map(f => f.short + ' x' + b.counts[f.id]).join(', ')}]`).join('; ')
          : '';
        const combinedNotes = [boxBreakdownNote, rawNotes].filter(Boolean).join(' | ');

        const order = {
          orderId: 'EL-' + String(Math.floor(1000 + Math.random() * 9000)),
          timestamp: new Date().toLocaleString(),
          customerName: name,
          contact: contact,
          boxSize: boxSizeLabel,
          bbChocChip: sumFlavor('bb_choc_chip'),
          cookiesCream: sumFlavor('cookies_cream'),
          kinderBueno: sumFlavor('kinder_bueno'),
          biscoff: sumFlavor('biscoff'),
          totalCookies: totalCookies,
          orderTotal: orderTotal,
          paymentMethod: paymentMethod,
          notes: combinedNotes
        };

        state.cart = [];
        if (!box.locked) {
          state.counts = { bb_choc_chip: 0, cookies_cream: 0, kinder_bueno: 0, biscoff: 0 };
        }
        renderOrderBuilder();

        state.lastOrder = order;
        state.sessionOrders.push(order);
        saveStorage('elsweets_orders_v1', state.sessionOrders);
        renderSessionOrders();

        const confCard = document.getElementById('order-confirmation-card');
        document.getElementById('conf-order-id').textContent = order.orderId;
        const syncStatus = document.getElementById('conf-sync-status');

        if (state.webhookUrl) {
          syncStatus.textContent = 'Sending order to Google Sheets...';
          confCard.classList.remove('hidden');
          try {
            await fetch(state.webhookUrl, {
              method: 'POST',
              mode: 'no-cors',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify(order)
            });
            syncStatus.textContent = 'Sent to Google Sheets! You can also copy your summary or download a CSV backup below.';
          } catch (err) {
            syncStatus.textContent = 'Could not reach Google Sheets—use Copy Summary or Download CSV below.';
          }
        } else {
          syncStatus.textContent = 'Order ready! Copy your summary or download the CSV row to paste into your Google Sheet tracker.';
          confCard.classList.remove('hidden');
        }
        showToast('Order ' + order.orderId + ' created!');
      });

      document.getElementById('copy-order-btn').addEventListener('click', () => {
        if (!state.lastOrder) return;
        const o = state.lastOrder;
        const summary = [
          `ELSweets Order ${o.orderId}`,
          `Name: ${o.customerName}`,
          `Contact: ${o.contact}`,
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

      document.getElementById('download-single-csv-btn').addEventListener('click', () => {
        if (!state.lastOrder) return;
        downloadCsv([state.lastOrder], `elsweets_order_${state.lastOrder.orderId}.csv`);
      });

      document.getElementById('download-all-csv-btn').addEventListener('click', () => {
        if (!state.sessionOrders.length) return;
        downloadCsv(state.sessionOrders, 'elsweets_all_orders.csv');
      });

      // Review Form
      document.getElementById('review-form').addEventListener('submit', async (e) => {
        e.preventDefault();
        const form = e.target;
        const button = form.querySelector('button[type="submit"]');
        if (button.disabled) return;
        const status = document.getElementById('review-form-status');
        document.getElementById('rev-name').value = document.getElementById('rev-name').value.trim();
        document.getElementById('rev-text').value = document.getElementById('rev-text').value.trim();
        if (!form.reportValidity()) return;

        document.getElementById('rev-rating-input').value = state.reviewRating;
        const idInput = document.getElementById('rev-id-input');
        if (!idInput.value) idInput.value = crypto.randomUUID();
        const submittedId = idInput.value;
        button.disabled = true;
        button.textContent = 'Submitting...';
        status.textContent = '';
        try {
          const body = new URLSearchParams(new FormData(form)).toString();
          const response = await fetch('/', {
            method: 'POST',
            headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
            body
          });
          if (!response.ok) throw new Error('Review submission failed');
          form.reset();
          state.reviewRating = 5;
          renderStarPicker();
          status.textContent = 'Thank you! Your review has been submitted and appears publicly once it is processed.';
          clearTimeout(reviewRefreshTimer);
          refreshSubmittedReview(submittedId);
        } catch {
          status.textContent = 'Your review could not be submitted. Please try again. Your entries have been kept.';
        } finally {
          button.disabled = false;
          button.textContent = 'Post Review';
        }
      });

      // Owner Setup Modal
      const modal = document.getElementById('owner-setup-modal');
      document.getElementById('open-owner-setup-btn').addEventListener('click', () => {
        document.getElementById('webhook-url-input').value = state.webhookUrl || '';
        modal.classList.remove('hidden');
      });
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

      // Initial render
      renderOrderBuilder();
      renderSessionOrders();
      renderStarPicker();
      loadReviews();
    })();
