window.WarehouseModule = (function () {
  let sub = 'stock';
  let data = { balances: [], bins: [], products: [], putaway_tasks: [], purchase_orders: [], sales_orders: [], opnames: [] };
  let qrScanner = null;

  function openScan(onResult) {
    let modal = document.getElementById('whScanModal');
    if (!modal) {
      modal = document.createElement('div');
      modal.id = 'whScanModal';
      modal.className = 'fixed inset-0 z-50 bg-slate-950/90 flex flex-col p-3';
      modal.innerHTML = `
        <div class="flex justify-between items-center text-white mb-2">
          <span class="font-bold text-sm">Scan Barcode / QR</span>
          <button id="whScanClose" class="px-3 py-1.5 rounded-lg bg-rose-600 text-xs font-bold">Tutup</button>
        </div>
        <div id="whScanReader" class="flex-1 bg-black rounded-xl overflow-hidden"></div>
      `;
      document.body.appendChild(modal);
    }
    modal.classList.remove('hide');
    document.getElementById('whScanClose').onclick = stopScan;
    if (typeof Html5Qrcode !== 'undefined') {
      qrScanner = new Html5Qrcode('whScanReader');
      qrScanner.start({ facingMode: 'environment' }, { fps: 10, qrbox: 240 }, (txt) => {
        stopScan();
        onResult(txt.trim().toUpperCase());
      }, () => {}).catch(() => showToast('Kamera tidak tersedia / butuh izin HTTPS', 'err'));
    } else {
      showToast('Library scanner belum termuat', 'err');
    }
  }

  function stopScan() {
    if (qrScanner) { try { qrScanner.stop().then(() => qrScanner.clear()); } catch (_) {} qrScanner = null; }
    const m = document.getElementById('whScanModal');
    if (m) m.classList.add('hide');
  }

  async function loadData() {
    const res = await ApiClient.call('warehouse.overview');
    data = res.data;
  }

  async function render(container) {
    container.innerHTML = '<div class="bg-white rounded-2xl border p-4 text-xs text-slate-500">Memuat data gudang...</div>';
    await loadData();
    const tabs = [
      { id: 'stock', label: 'Stok & Rak' },
      { id: 'inbound', label: 'PO / Terima' },
      { id: 'putaway', label: `Putaway (${data.putaway_tasks.length})` },
      { id: 'outbound', label: 'Outbound (SO)' },
      { id: 'opname', label: 'Opname & Adjust' }
    ];
    container.innerHTML = `
      <div class="flex gap-1.5 overflow-x-auto pb-1">
        ${tabs.map(t => `<button data-wtab="${t.id}" class="px-3 py-1.5 rounded-lg text-xs font-bold whitespace-nowrap ${t.id === sub ? 'bg-blue-600 text-white' : 'bg-white border text-slate-600'}">${t.label}</button>`).join('')}
      </div>
      <div id="whPanel" class="space-y-3"></div>
    `;
    container.querySelectorAll('[data-wtab]').forEach(b => { b.onclick = () => { sub = b.dataset.wtab; render(container); }; });
    const panel = document.getElementById('whPanel');
    if (sub === 'stock') renderStock(panel);
    else if (sub === 'inbound') renderInbound(panel);
    else if (sub === 'putaway') renderPutaway(panel);
    else if (sub === 'outbound') renderOutbound(panel);
    else renderOpname(panel);
  }

  const prodName = id => { const p = data.products.find(x => x.id === id); return p ? `${p.sku} — ${p.name}` : id; };
  const binCode = id => { const b = data.bins.find(x => x.id === id); return b ? b.bin_code : id; };

  function renderStock(panel) {
    const bySku = {};
    data.balances.forEach(b => { bySku[b.product_id] = (bySku[b.product_id] || 0) + Number(b.qty_pcs); });
    const lowAlerts = data.products.filter(p => Number(p.min_stock_pcs) > 0 && (bySku[p.id] || 0) <= Number(p.min_stock_pcs));
    panel.innerHTML = `
      ${lowAlerts.length ? `<div class="bg-amber-50 border border-amber-300 rounded-2xl p-3 text-xs text-amber-900"><b>⚠ Stok Minimum:</b> ${lowAlerts.map(p => `${p.sku} (${bySku[p.id] || 0} pcs)`).join(', ')}</div>` : ''}
      <div class="bg-white rounded-2xl border divide-y">
        <div class="px-4 py-3 font-bold text-xs bg-slate-50">Saldo Stok per Bin (Lokasi Aktif)</div>
        ${data.balances.length ? data.balances.map(b => `
          <div class="px-4 py-2.5 text-xs flex justify-between items-center gap-2">
            <div>
              <div class="font-bold text-blue-700 mono">${binCode(b.bin_id)}</div>
              <div>${prodName(b.product_id)}</div>
              <div class="text-[10px] text-slate-500">Batch: ${b.batch_no || '-'} ${b.expiry_date ? '• Exp: ' + b.expiry_date : ''}</div>
            </div>
            <div class="text-right mono">
              <div class="font-extrabold text-sm">${Number(b.qty_pcs).toLocaleString('id-ID')} pcs</div>
              ${Number(b.reserved_pcs) > 0 ? `<div class="text-[10px] text-amber-700">Reserved: ${b.reserved_pcs}</div>` : ''}
            </div>
          </div>
        `).join('') : '<div class="p-6 text-center text-xs text-slate-400">Belum ada stok di lokasi ini</div>'}
      </div>
    `;
  }

  function renderInbound(panel) {
    panel.innerHTML = `
      <div class="bg-white rounded-2xl border p-4 space-y-2">
        <div class="font-bold text-sm">Buat Purchase Order (PO)</div>
        <form id="poForm" class="space-y-2 text-xs">
          <input name="supplier_id" placeholder="ID / Nama Supplier*" required class="w-full px-3 py-2 border rounded-xl">
          <select name="product_id" class="w-full px-3 py-2 border rounded-xl">${data.products.map(p => `<option value="${p.id}">${p.sku} — ${p.name}</option>`).join('')}</select>
          <input name="qty_ordered_pcs" type="number" min="1" placeholder="Qty Pesan (dalam PCS)*" required class="w-full px-3 py-2 border rounded-xl">
          <button class="w-full py-2.5 rounded-xl bg-blue-600 text-white font-bold">+ Simpan PO</button>
        </form>
      </div>
      <div class="bg-white rounded-2xl border divide-y">
        <div class="px-4 py-3 font-bold text-xs bg-slate-50">Daftar PO</div>
        ${data.purchase_orders.map(po => `
          <div class="p-3 text-xs space-y-2">
            <div class="flex justify-between font-bold"><span class="mono text-blue-700">${po.po_no}</span><span>${po.status}</span></div>
            ${(po.lines || []).map(l => `<div>${prodName(l.product_id)}: ${l.qty_received_pcs || 0} / ${l.qty_ordered_pcs} pcs</div>`).join('')}
            ${po.status !== 'CLOSED' ? `<button data-recv="${po.id}" class="px-3 py-1.5 rounded-lg bg-emerald-600 text-white font-bold">Terima &amp; QC</button>` : ''}
          </div>
        `).join('') || '<div class="p-4 text-center text-xs text-slate-400">Belum ada PO</div>'}
      </div>
      <div id="grnBox" class="hide bg-white rounded-2xl border p-4 space-y-2"></div>
    `;
    document.getElementById('poForm').onsubmit = async (e) => {
      e.preventDefault();
      const fd = Object.fromEntries(new FormData(e.target).entries());
      try {
        const res = await ApiClient.call('warehouse.po.save', { supplier_id: fd.supplier_id, lines: [{ product_id: fd.product_id, qty_ordered_pcs: Number(fd.qty_ordered_pcs) }] });
        showToast(res.message, 'ok'); render(document.getElementById('appMain'));
      } catch (err) { showToast(err.message, 'err'); }
    };
    panel.querySelectorAll('[data-recv]').forEach(btn => {
      btn.onclick = () => {
        const po = data.purchase_orders.find(x => x.id === btn.dataset.recv);
        const box = document.getElementById('grnBox');
        box.classList.remove('hide');
        box.innerHTML = `
          <form id="grnForm" class="space-y-2 text-xs">
            <div class="font-bold">Terima Barang — ${po.po_no}</div>
            <input name="sj_no" placeholder="No. Surat Jalan*" required class="w-full px-3 py-2 border rounded-xl">
            ${(po.lines || []).map((l, i) => `
              <div class="p-2 border rounded-xl space-y-1.5">
                <div class="font-bold">${prodName(l.product_id)}</div>
                <div class="grid grid-cols-2 gap-1.5">
                  <input name="batch_${i}" placeholder="Batch" class="px-2 py-1.5 border rounded-lg mono uppercase">
                  <input name="exp_${i}" type="date" class="px-2 py-1.5 border rounded-lg">
                </div>
                <div class="grid grid-cols-3 gap-1.5">
                  <input name="good_${i}" type="number" min="0" placeholder="Baik (PCS)" class="px-2 py-1.5 border rounded-lg">
                  <input name="dmg_${i}" type="number" min="0" placeholder="Rusak" class="px-2 py-1.5 border rounded-lg">
                  <input name="hold_${i}" type="number" min="0" placeholder="Hold QC" class="px-2 py-1.5 border rounded-lg">
                </div>
              </div>
            `).join('')}
            <button class="w-full py-2.5 rounded-xl bg-emerald-600 text-white font-bold">Simpan GRN</button>
          </form>
        `;
        document.getElementById('grnForm').onsubmit = async (e) => {
          e.preventDefault();
          const fd = new FormData(e.target);
          const lines = (po.lines || []).map((l, i) => ({
            product_id: l.product_id, batch_no: fd.get('batch_' + i), expiry_date: fd.get('exp_' + i),
            good_pcs: Number(fd.get('good_' + i) || 0), damage_pcs: Number(fd.get('dmg_' + i) || 0), hold_pcs: Number(fd.get('hold_' + i) || 0)
          }));
          try {
            const res = await ApiClient.call('warehouse.grn.receive', { po_id: po.id, sj_no: fd.get('sj_no'), lines });
            showToast(res.message, 'ok'); render(document.getElementById('appMain'));
          } catch (err) { showToast(err.message, 'err'); }
        };
      };
    });
  }

  function renderPutaway(panel) {
    const rackBins = data.bins.filter(b => !['QUARANTINE', 'DAMAGE_ISI', 'DAMAGE_DEP'].includes(b.bin_type));
    const backOnlyPairs = [...new Set(data.bins.filter(b => b.rack_mode === 'DOUBLE_DEEP').map(b => b.pair_id))].filter(pid => {
      const f = data.bins.find(b => b.pair_id === pid && b.position === 'FRONT');
      const bk = data.bins.find(b => b.pair_id === pid && b.position === 'BACK');
      const fQty = f ? data.balances.filter(x => x.bin_id === f.id).reduce((s, x) => s + Number(x.qty_pcs), 0) : 1;
      const bQty = bk ? data.balances.filter(x => x.bin_id === bk.id).reduce((s, x) => s + Number(x.qty_pcs), 0) : 0;
      return fQty === 0 && bQty > 0;
    });
    panel.innerHTML = `
      ${backOnlyPairs.length ? `<div class="bg-amber-50 border border-amber-300 rounded-2xl p-3 text-xs space-y-1.5">
        <div class="font-bold text-amber-800">⚠ Lane Double-Deep Perlu Shuffle (-B → -A):</div>
        <div class="flex flex-wrap gap-1.5">${backOnlyPairs.map(pid => `<button data-shf="${pid}" class="px-2.5 py-1 rounded-lg bg-amber-500 text-white font-bold mono">${pid} ⇄</button>`).join('')}</div>
      </div>` : ''}
      <div class="bg-white rounded-2xl border divide-y">
        <div class="px-4 py-3 font-bold text-xs bg-slate-50">Antrean Putaway</div>
        ${data.putaway_tasks.map(t => `
          <div class="p-3 text-xs space-y-2">
            <div class="flex justify-between font-bold"><span class="mono text-blue-700">${t.task_no}</span><span>${t.qty_pcs} pcs</span></div>
            <div>${prodName(t.product_id)} • Batch: ${t.batch_no || '-'}</div>
            <div class="flex gap-1.5">
              <input id="putBin_${t.id}" list="binOpts" placeholder="Kode Bin Tujuan" class="flex-1 px-2.5 py-2 border rounded-xl mono uppercase">
              <button type="button" data-scanput="${t.id}" class="px-3 rounded-xl bg-slate-800 text-white font-bold">📷</button>
              <button type="button" data-doput="${t.id}" class="px-3 rounded-xl bg-emerald-600 text-white font-bold">Simpan</button>
            </div>
          </div>
        `).join('') || '<div class="p-6 text-center text-xs text-slate-400">Semua putaway selesai</div>'}
        <datalist id="binOpts">${rackBins.map(b => `<option value="${b.bin_code}">`).join('')}</datalist>
      </div>
    `;
    panel.querySelectorAll('[data-shf]').forEach(b => b.onclick = async () => {
      try { const res = await ApiClient.call('warehouse.bin.shuffle', { pair_id: b.dataset.shf }); showToast(res.message, 'ok'); render(document.getElementById('appMain')); } catch (err) { showToast(err.message, 'err'); }
    });
    panel.querySelectorAll('[data-scanput]').forEach(b => b.onclick = () => openScan(txt => { document.getElementById('putBin_' + b.dataset.scanput).value = txt; }));
    panel.querySelectorAll('[data-doput]').forEach(b => b.onclick = async () => {
      const binVal = document.getElementById('putBin_' + b.dataset.doput).value.trim().toUpperCase();
      try { const res = await ApiClient.call('warehouse.putaway.complete', { task_id: b.dataset.doput, target_bin_id: binVal }); showToast(res.message, 'ok'); render(document.getElementById('appMain')); } catch (err) { showToast(err.message, 'err'); }
    });
  }

  function renderOutbound(panel) {
    panel.innerHTML = `
      <div class="bg-white rounded-2xl border p-4 space-y-2">
        <div class="font-bold text-sm">Buat Sales Order (SO)</div>
        <form id="soForm" class="space-y-2 text-xs">
          <input name="customer_id" placeholder="Nama / ID Customer*" required class="w-full px-3 py-2 border rounded-xl">
          <select name="product_id" class="w-full px-3 py-2 border rounded-xl">${data.products.map(p => `<option value="${p.id}">${p.sku} — ${p.name}</option>`).join('')}</select>
          <input name="qty_pcs" type="number" min="1" placeholder="Qty Order (PCS)*" required class="w-full px-3 py-2 border rounded-xl">
          <button class="w-full py-2.5 rounded-xl bg-blue-600 text-white font-bold">+ Buat SO</button>
        </form>
      </div>
      <div class="bg-white rounded-2xl border divide-y">
        ${data.sales_orders.map(so => `
          <div class="p-3 text-xs space-y-2">
            <div class="flex justify-between font-bold"><span class="mono text-blue-700">${so.so_no}</span><span>${so.status}</span></div>
            ${so.status === 'CONFIRMED' ? `<button data-alloc="${so.id}" class="px-3 py-1.5 rounded-lg bg-blue-600 text-white font-bold">Alokasi FEFO</button>` : ''}
            ${so.status === 'ALLOCATED' && so.pick_task ? (so.pick_task.items || []).map(it => `
              <div class="p-2 bg-slate-50 rounded-xl flex justify-between items-center">
                <div><b>${binCode(it.bin_id)}</b> • ${prodName(it.product_id)} (${it.qty_plan_pcs} pcs)</div>
                ${it.status === 'PENDING' ? `<button data-pick="${it.id}" data-qty="${it.qty_plan_pcs}" class="px-2.5 py-1 rounded-lg bg-purple-600 text-white font-bold">✓ Pick</button>` : '<span class="text-emerald-700 font-bold">PICKED</span>'}
              </div>
            `).join('') : ''}
            ${so.status === 'PACKED' ? `<button data-ship="${so.id}" class="px-3 py-1.5 rounded-lg bg-emerald-600 text-white font-bold">Kirim (Shipped)</button>` : ''}
          </div>
        `).join('') || '<div class="p-4 text-center text-xs text-slate-400">Belum ada SO</div>'}
      </div>
    `;
    document.getElementById('soForm').onsubmit = async (e) => {
      e.preventDefault();
      const fd = Object.fromEntries(new FormData(e.target).entries());
      try { const res = await ApiClient.call('warehouse.so.create', { customer_id: fd.customer_id, product_id: fd.product_id, qty_pcs: Number(fd.qty_pcs) }); showToast(res.message, 'ok'); render(document.getElementById('appMain')); } catch (err) { showToast(err.message, 'err'); }
    };
    panel.querySelectorAll('[data-alloc]').forEach(b => b.onclick = async () => { try { const res = await ApiClient.call('warehouse.so.allocate', { so_id: b.dataset.alloc }); showToast(res.message, 'ok'); render(document.getElementById('appMain')); } catch (err) { showToast(err.message, 'err'); } });
    panel.querySelectorAll('[data-pick]').forEach(b => b.onclick = async () => { try { const res = await ApiClient.call('warehouse.pick.complete', { pick_item_id: b.dataset.pick, qty_picked_pcs: Number(b.dataset.qty) }); showToast(res.message, 'ok'); render(document.getElementById('appMain')); } catch (err) { showToast(err.message, 'err'); } });
    panel.querySelectorAll('[data-ship]').forEach(b => b.onclick = async () => { try { const res = await ApiClient.call('warehouse.pack.ship', { so_id: b.dataset.ship }); showToast(res.message, 'ok'); render(document.getElementById('appMain')); } catch (err) { showToast(err.message, 'err'); } });
  }

  function renderOpname(panel) {
    panel.innerHTML = `
      <div class="bg-white rounded-2xl border p-4 space-y-2">
        <div class="font-bold text-sm">Adjustment Stok (Supervisor / Admin)</div>
        <form id="adjForm" class="grid grid-cols-2 gap-2 text-xs">
          <select name="bin_id" class="col-span-2 px-2.5 py-2 border rounded-xl">${data.bins.map(b => `<option value="${b.id}">${b.bin_code}</option>`).join('')}</select>
          <select name="product_id" class="col-span-2 px-2.5 py-2 border rounded-xl">${data.products.map(p => `<option value="${p.id}">${p.sku} — ${p.name}</option>`).join('')}</select>
          <select name="adj_type" class="px-2.5 py-2 border rounded-xl"><option value="IN">Tambah (+)</option><option value="OUT">Kurang (-)</option></select>
          <input name="qty_pcs" type="number" min="1" placeholder="Qty (PCS)" required class="px-2.5 py-2 border rounded-xl">
          <input name="reason" placeholder="Alasan koreksi" class="col-span-2 px-2.5 py-2 border rounded-xl">
          <button class="col-span-2 py-2.5 rounded-xl bg-blue-600 text-white font-bold">Posting Adjustment</button>
        </form>
      </div>
      <div class="bg-white rounded-2xl border p-4 space-y-2">
        <div class="flex justify-between items-center"><span class="font-bold text-sm">Stock Opname</span><button id="btnNewOpn" class="px-3 py-1.5 rounded-lg bg-amber-500 text-white text-xs font-bold">+ Mulai Opname</button></div>
        ${data.opnames.map(o => `
          <div class="border rounded-xl p-3 text-xs space-y-2">
            <div class="flex justify-between font-bold"><span class="mono">${o.opname_no}</span><span>${o.status}</span></div>
            ${(o.items || []).map(it => `
              <div class="flex justify-between items-center gap-2 border-t pt-1.5">
                <div><b>${binCode(it.bin_id)}</b> • ${prodName(it.product_id)} (Sys: ${it.system_pcs})</div>
                ${o.status === 'IN_PROGRESS' ? `<div class="flex gap-1"><input id="cnt_${it.id}" type="number" value="${it.counted_pcs}" placeholder="Hitung" class="w-16 px-2 py-1 border rounded-lg"><button data-cnt="${it.id}" class="px-2 py-1 rounded bg-blue-600 text-white font-bold">OK</button></div>` : `<span class="font-bold">Hitung: ${it.counted_pcs}</span>`}
              </div>
            `).join('')}
            ${o.status === 'IN_PROGRESS' ? `<button data-postopn="${o.id}" class="w-full py-2 rounded-lg bg-emerald-600 text-white font-bold">Approve &amp; Posting Opname</button>` : ''}
          </div>
        `).join('')}
      </div>
    `;
    document.getElementById('adjForm').onsubmit = async (e) => { e.preventDefault(); const fd = Object.fromEntries(new FormData(e.target).entries()); try { const res = await ApiClient.call('warehouse.adjust', fd); showToast(res.message, 'ok'); render(document.getElementById('appMain')); } catch (err) { showToast(err.message, 'err'); } };
    document.getElementById('btnNewOpn').onclick = async () => { try { const res = await ApiClient.call('warehouse.opname.create', {}); showToast(res.message, 'ok'); render(document.getElementById('appMain')); } catch (err) { showToast(err.message, 'err'); } };
    panel.querySelectorAll('[data-cnt]').forEach(b => b.onclick = async () => { const val = document.getElementById('cnt_' + b.dataset.cnt).value; try { const res = await ApiClient.call('warehouse.opname.count', { opname_item_id: b.dataset.cnt, counted_pcs: Number(val) }); showToast(res.message, 'ok'); } catch (err) { showToast(err.message, 'err'); } });
    panel.querySelectorAll('[data-postopn]').forEach(b => b.onclick = async () => { try { const res = await ApiClient.call('warehouse.opname.post', { opname_id: b.dataset.postopn }); showToast(res.message, 'ok'); render(document.getElementById('appMain')); } catch (err) { showToast(err.message, 'err'); } });
  }

  return { render };
})();
