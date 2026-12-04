window.PosModule = (function () {
  let state = { location: {}, active_shift: null, catalog: [], recent_transactions: [] };
  let cart = [];

  const rp = n => 'Rp' + Number(n || 0).toLocaleString('id-ID');

  async function render(container) {
    container.innerHTML = '<div class="bg-white rounded-2xl border p-4 text-xs text-slate-500">Memuat Kasir (POS)...</div>';
    const res = await ApiClient.call('pos.catalog');
    state = res.data;

    if (!state.active_shift) {
      container.innerHTML = `
        <div class="bg-white rounded-2xl border p-5 max-w-md mx-auto space-y-3">
          <div class="font-extrabold text-base">Buka Shift Kasir — ${state.location.name}</div>
          <p class="text-xs text-slate-500">Masukkan modal kas awal di laci sebelum memulai transaksi.</p>
          <form id="openShiftForm" class="space-y-2.5 text-xs">
            <input name="opening_cash" type="number" min="0" value="200000" placeholder="Modal Awal (Rp)" required class="w-full px-3 py-2.5 border rounded-xl mono font-bold">
            <button class="w-full py-3 rounded-xl bg-emerald-600 text-white font-bold">Buka Shift Kasir</button>
          </form>
        </div>
      `;
      document.getElementById('openShiftForm').onsubmit = async (e) => {
        e.preventDefault();
        const cash = Number(new FormData(e.target).get('opening_cash'));
        try {
          const r = await ApiClient.call('pos.shift.open', { opening_cash: cash });
          showToast(r.message, 'ok');
          render(container);
        } catch (err) { showToast(err.message, 'err'); }
      };
      return;
    }

    container.innerHTML = `
      <div class="bg-white rounded-2xl border p-3 flex flex-wrap justify-between items-center gap-2 text-xs">
        <div>
          <span class="px-2 py-0.5 rounded bg-emerald-50 text-emerald-700 font-bold">SHIFT OPEN</span>
          <span class="mono font-bold ml-1">${state.active_shift.shift_no}</span>
          <span class="text-slate-500 ml-1">• ${state.location.name}</span>
        </div>
        <button id="btnCloseShift" class="px-3 py-1.5 rounded-lg bg-rose-600 text-white font-bold">Tutup Shift &amp; Rekap</button>
      </div>

      <div class="grid grid-cols-1 lg:grid-cols-2 gap-3">
        <div class="bg-white rounded-2xl border p-3 space-y-2">
          <div class="flex gap-2">
            <input id="posSearch" placeholder="Cari nama / SKU / barcode..." class="flex-1 px-3 py-2 border rounded-xl text-xs">
            <button id="posScanBtn" class="px-3 py-2 rounded-xl bg-slate-800 text-white text-xs font-bold">📷 Scan</button>
          </div>
          <div id="posCatalog" class="divide-y max-h-80 overflow-y-auto"></div>
        </div>

        <div class="bg-white rounded-2xl border p-3 space-y-3">
          <div class="font-bold text-sm">Keranjang Belanja</div>
          <div id="posCart" class="divide-y max-h-60 overflow-y-auto text-xs"></div>
          <div class="border-t pt-2 space-y-2 text-xs">
            <div class="flex justify-between font-extrabold text-base">
              <span>TOTAL</span>
              <span id="posTotal" class="mono text-blue-700">Rp0</span>
            </div>
            <div class="grid grid-cols-2 gap-2">
              <select id="posPayMethod" class="px-2.5 py-2 border rounded-xl font-bold">
                <option value="CASH">TUNAI (CASH)</option>
                <option value="QRIS">QRIS</option>
                <option value="TRANSFER">TRANSFER</option>
              </select>
              <input id="posPaid" type="number" min="0" placeholder="Dibayar (Rp)" class="px-2.5 py-2 border rounded-xl mono font-bold">
            </div>
            <input id="posPayRef" placeholder="No. Ref QRIS / Bank (opsional)" class="w-full px-2.5 py-2 border rounded-xl text-xs">
            <div class="flex justify-between text-xs font-bold">
              <span>Kembalian:</span>
              <span id="posChange" class="mono text-emerald-700">Rp0</span>
            </div>
            <button id="btnCheckout" class="w-full py-3 rounded-xl bg-blue-600 text-white font-extrabold text-sm">BAYAR &amp; CETAK STRUK</button>
          </div>
        </div>
      </div>

      <div class="bg-white rounded-2xl border p-3 space-y-2">
        <div class="font-bold text-xs text-slate-600">Transaksi Terakhir (Toko Ini)</div>
        <div class="divide-y text-xs">
          ${state.recent_transactions.map(t => `
            <div class="py-2 flex justify-between items-center gap-2">
              <div>
                <div class="mono font-bold">${t.receipt_no} <span class="text-[10px] px-1.5 rounded ${t.status==='POSTED'?'bg-emerald-50 text-emerald-700':'bg-rose-50 text-rose-700'}">${t.status}</span></div>
                <div class="text-[10px] text-slate-500">${t.payment_method} • ${new Date(t.created_at).toLocaleString('id-ID')}</div>
              </div>
              <div class="flex items-center gap-2">
                <span class="mono font-bold">${rp(t.grand_total)}</span>
                ${t.status==='POSTED' ? `<button data-void="${t.id}" class="px-2 py-1 rounded bg-rose-50 text-rose-700 font-bold text-[10px]">Void/Retur</button>` : ''}
              </div>
            </div>
          `).join('') || '<div class="text-slate-400 py-2">Belum ada transaksi</div>'}
        </div>
      </div>
    `;

    renderCatalog('');
    renderCart();

    document.getElementById('posSearch').oninput = e => renderCatalog(e.target.value);
    document.getElementById('posPaid').oninput = updateTotals;
    document.getElementById('posPayMethod').onchange = updateTotals;
    document.getElementById('btnCheckout').onclick = () => handleCheckout(container);
    document.getElementById('btnCloseShift').onclick = () => handleCloseShift(container);

    document.getElementById('posScanBtn').onclick = () => {
      if (window.Html5Qrcode) {
        const code = prompt('Scan / ketik Barcode atau SKU:');
        if (!code) return;
        const found = state.catalog.find(p => p.barcode === code.trim() || p.sku === code.trim().toUpperCase());
        if (found) addToCart(found, 'PCS'); else showToast('Barang tidak ditemukan', 'err');
      }
    };

    container.querySelectorAll('[data-void]').forEach(b => {
      b.onclick = async () => {
        const reason = prompt('Alasan Void / Retur (butuh akun Supervisor/Kepala Toko/Admin):', 'Salah input kasir');
        if (!reason) return;
        const mode = confirm('OK = VOID penuh, Cancel = RETUR') ? 'VOID' : 'RETURN';
        try {
          const r = await ApiClient.call('pos.voidOrReturn', { trx_id: b.dataset.void, mode, reason });
          showToast(r.message, 'ok');
          render(container);
        } catch (err) { showToast(err.message, 'err'); }
      };
    });
  }

  function renderCatalog(q) {
    const k = q.trim().toLowerCase();
    const list = state.catalog.filter(p => !k || p.name.toLowerCase().includes(k) || p.sku.toLowerCase().includes(k) || p.barcode.toLowerCase().includes(k));
    const el = document.getElementById('posCatalog');
    el.innerHTML = list.map(p => `
      <div class="py-2 flex justify-between items-center gap-2 text-xs">
        <div class="min-w-0">
          <div class="font-bold truncate">${p.name}</div>
          <div class="text-[10px] text-slate-500">${p.sku} • Stok Toko: <b>${p.stock_pcs} pcs</b></div>
        </div>
        <div class="flex gap-1 shrink-0">
          <button data-add="${p.id}" data-u="PCS" class="px-2 py-1.5 rounded-lg bg-blue-50 text-blue-700 font-bold">PCS ${rp(p.sell_price_pcs)}</button>
          ${p.pcs_per_pack > 1 && p.sell_price_pack > 0 ? `<button data-add="${p.id}" data-u="${p.pack_unit}" class="px-2 py-1.5 rounded-lg bg-emerald-50 text-emerald-700 font-bold">${p.pack_unit} ${rp(p.sell_price_pack)}</button>` : ''}
        </div>
      </div>
    `).join('') || '<div class="py-4 text-center text-xs text-slate-400">Tidak ditemukan</div>';

    el.querySelectorAll('[data-add]').forEach(btn => {
      btn.onclick = () => {
        const prod = state.catalog.find(x => x.id === btn.dataset.add);
        if (prod) addToCart(prod, btn.dataset.u);
      };
    });
  }

  function addToCart(prod, unit) {
    const ex = cart.find(c => c.product_id === prod.id && c.unit_sold === unit);
    if (ex) ex.qty_sold += 1;
    else {
      cart.push({
        product_id: prod.id, sku: prod.sku, name: prod.name, unit_sold: unit,
        qty_sold: 1, unit_price: unit === 'PCS' ? prod.sell_price_pcs : prod.sell_price_pack,
        discount_amount: 0
      });
    }
    renderCart();
  }

  function renderCart() {
    const el = document.getElementById('posCart');
    if (!cart.length) {
      el.innerHTML = '<div class="py-4 text-center text-slate-400">Keranjang kosong</div>';
      updateTotals();
      return;
    }
    el.innerHTML = cart.map((c, i) => `
      <div class="py-2 flex justify-between items-center gap-2">
        <div class="min-w-0">
          <div class="font-bold truncate">${c.name} (${c.unit_sold})</div>
          <div class="text-[10px] text-slate-500">${c.qty_sold} × ${rp(c.unit_price)}</div>
        </div>
        <div class="flex items-center gap-1.5">
          <span class="mono font-bold">${rp(c.qty_sold * c.unit_price - c.discount_amount)}</span>
          <button data-rm="${i}" class="px-2 py-1 rounded bg-rose-50 text-rose-700 font-bold">✕</button>
        </div>
      </div>
    `).join('');
    el.querySelectorAll('[data-rm]').forEach(b => b.onclick = () => { cart.splice(Number(b.dataset.rm), 1); renderCart(); });
    updateTotals();
  }

  function updateTotals() {
    const total = cart.reduce((s, c) => s + (c.qty_sold * c.unit_price - c.discount_amount), 0);
    document.getElementById('posTotal').textContent = rp(total);
    const method = document.getElementById('posPayMethod').value;
    const paidEl = document.getElementById('posPaid');
    if (method !== 'CASH') paidEl.value = total;
    const paid = Number(paidEl.value || 0);
    document.getElementById('posChange').textContent = rp(Math.max(0, paid - total));
  }

  async function handleCheckout(container) {
    if (!cart.length) return showToast('Keranjang masih kosong', 'err');
    const method = document.getElementById('posPayMethod').value;
    const paid = Number(document.getElementById('posPaid').value || 0);
    const ref = document.getElementById('posPayRef').value.trim();

    try {
      const res = await ApiClient.call('pos.checkout', {
        shift_id: state.active_shift.id,
        payment_method: method,
        paid_amount: paid,
        payment_ref: ref,
        items: cart
      });
      cart = [];
      showToast(res.message, 'ok');
      printReceipt(res.data);
      render(container);
    } catch (err) { showToast(err.message, 'err'); }
  }

  function printReceipt(d) {
    const t = d.transaction;
    const w = (window.APP_CONFIG && window.APP_CONFIG.RECEIPT_WIDTH_MM) || 58;
    const area = document.getElementById('receiptPrintArea');
    area.style.width = w + 'mm';
    area.classList.remove('hide');
    area.innerHTML = `
      <div style="text-align:center;font-weight:bold;">${d.location.name}</div>
      <div style="text-align:center;font-size:10px;">${d.location.address || ''}</div>
      <div style="text-align:center;font-size:10px;">Telp: ${d.location.phone || '-'}</div>
      <div>--------------------------------</div>
      <div style="font-size:10px;">No : ${t.receipt_no}</div>
      <div style="font-size:10px;">Tgl: ${new Date(t.created_at).toLocaleString('id-ID')}</div>
      <div style="font-size:10px;">Ksr: ${d.cashier_name}</div>
      <div>--------------------------------</div>
      ${d.items.map(it => `
        <div>${it.name}</div>
        <div style="display:flex;justify-content:space-between;">
          <span>${it.qty_sold} ${it.unit_sold} x ${Number(it.unit_price).toLocaleString('id-ID')}</span>
          <span>${Number(it.line_total).toLocaleString('id-ID')}</span>
        </div>
      `).join('')}
      <div>--------------------------------</div>
      <div style="display:flex;justify-content:space-between;font-weight:bold;">
        <span>TOTAL</span><span>${rp(t.grand_total)}</span>
      </div>
      <div style="display:flex;justify-content:space-between;">
        <span>${t.payment_method}</span><span>${rp(t.paid_amount)}</span>
      </div>
      <div style="display:flex;justify-content:space-between;">
        <span>KEMBALI</span><span>${rp(t.change_amount)}</span>
      </div>
      <div>--------------------------------</div>
      <div style="font-size:9px;">HARGA SUDAH TERMASUK PPN</div>
      <div style="font-size:9px;display:flex;justify-content:space-between;"><span>DPP: ${rp(t.tax_dpp)}</span><span>PPN: ${rp(t.tax_ppn)}</span></div>
      <div style="text-align:center;margin-top:6px;font-size:10px;">TERIMA KASIH<br>SELAMAT BELANJA KEMBALI</div>
    `;
    window.print();
    setTimeout(() => area.classList.add('hide'), 1500);
  }

  async function handleCloseShift(container) {
    const actual = prompt('Masukkan total uang tunai fisik di laci saat ini (Rp):', '0');
    if (actual === null) return;
    try {
      const res = await ApiClient.call('pos.shift.close', { shift_id: state.active_shift.id, actual_cash: Number(actual) });
      const s = res.data.summary;
      alert(`Rekap Shift Selesai:\nTunai: ${rp(s.cash_sales)}\nQRIS: ${rp(s.qris_sales)}\nTransfer: ${rp(s.transfer_sales)}\nSelisih Kas: ${rp(res.data.shift.diff_cash)}`);
      render(container);
    } catch (err) { showToast(err.message, 'err'); }
  }

  return { render };
})();
