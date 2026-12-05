window.TransferModule = (function () {
  let state = { location_id: '', locations: [], products: [], bins: [], balances: [], transfers: [] };
  const locName = id => { const l = state.locations.find(x => x.id === id); return l ? l.name : id; };
  const prodName = id => { const p = state.products.find(x => x.id === id); return p ? `${p.sku} — ${p.name}` : id; };

  async function render(container) {
    container.innerHTML = '<div class="bg-white rounded-2xl border p-4 text-xs text-slate-500">Memuat data transfer...</div>';
    const res = await ApiClient.call('transfer.list');
    state = res.data;
    const sess = ApiClient.getSession(), role = sess.user.role;
    const myLoc = state.locations.find(l => l.id === state.location_id) || {};
    const otherLocs = state.locations.filter(l => l.id !== state.location_id);

    container.innerHTML = `
      <div class="bg-white rounded-2xl border p-4 space-y-2.5">
        <div class="font-bold text-sm">${myLoc.loc_type === 'TOKO' ? 'Minta Stok / Retur ke Gudang' : 'Buat Transfer Antar Lokasi'}</div>
        <form id="trfReqForm" class="space-y-2 text-xs">
          <div class="grid grid-cols-2 gap-2">
            <select name="transfer_type" class="px-3 py-2 border rounded-xl font-bold">
              <option value="MINTA_TOKO">Minta Stok (Gudang → Toko)</option>
              <option value="RETUR_TOKO">Retur Toko (Toko → Gudang)</option>
            </select>
            <select name="partner_location_id" class="px-3 py-2 border rounded-xl" required>
              ${otherLocs.map(l => `<option value="${l.id}">${l.name} (${l.loc_type})</option>`).join('')}
            </select>
          </div>
          <select name="product_id" class="w-full px-3 py-2 border rounded-xl">${state.products.map(p => `<option value="${p.id}">${p.sku} — ${p.name}</option>`).join('')}</select>
          <div class="grid grid-cols-2 gap-2">
            <input name="qty_req_pcs" type="number" min="1" placeholder="Qty (PCS)*" required class="px-3 py-2 border rounded-xl">
            <input name="note" placeholder="Catatan (opsional)" class="px-3 py-2 border rounded-xl">
          </div>
          <button class="w-full py-2.5 rounded-xl bg-blue-600 text-white font-bold">+ Kirim Permintaan</button>
        </form>
      </div>
      <div class="bg-white rounded-2xl border divide-y">
        <div class="px-4 py-3 font-bold text-xs bg-slate-50">Daftar Transfer &amp; Retur</div>
        ${state.transfers.length ? state.transfers.map(t => renderCard(t, role)).join('') : '<div class="p-6 text-center text-xs text-slate-400">Belum ada transaksi transfer</div>'}
      </div>
    `;

    document.getElementById('trfReqForm').onsubmit = async (e) => {
      e.preventDefault();
      const fd = Object.fromEntries(new FormData(e.target).entries()), isRetur = fd.transfer_type === 'RETUR_TOKO';
      const fromLoc = isRetur ? state.location_id : (myLoc.loc_type === 'TOKO' ? fd.partner_location_id : state.location_id);
      const toLoc = isRetur ? fd.partner_location_id : (myLoc.loc_type === 'TOKO' ? state.location_id : fd.partner_location_id);
      try {
        const res = await ApiClient.call('transfer.request', { transfer_type: fd.transfer_type, from_location_id: fromLoc, to_location_id: toLoc, note: fd.note, items: [{ product_id: fd.product_id, qty_req_pcs: Number(fd.qty_req_pcs) }] });
        showToast(res.message, 'ok'); render(container);
      } catch (err) { showToast(err.message, 'err'); }
    };
    bindActions(container);
  }

  function renderCard(t, role) {
    const tone = { REQUESTED: 'bg-amber-50 text-amber-700', APPROVED: 'bg-blue-50 text-blue-700', IN_TRANSIT: 'bg-purple-50 text-purple-700', DISCREPANCY_PENDING: 'bg-rose-50 text-rose-700', COMPLETED: 'bg-emerald-50 text-emerald-700' }[t.status] || 'bg-slate-100 text-slate-700';
    const canApprove = t.status === 'REQUESTED' && ['ADMIN', 'SUPERVISOR', 'OPERATOR_GUDANG'].includes(role);
    const canShip = (t.status === 'APPROVED' || t.status === 'REQUESTED') && (t.from_location_id === state.location_id || ['ADMIN', 'SUPERVISOR'].includes(role));
    const canRecv = t.status === 'IN_TRANSIT' && (t.to_location_id === state.location_id || ['ADMIN', 'SUPERVISOR'].includes(role));
    const canSpv = t.status === 'DISCREPANCY_PENDING' && ['ADMIN', 'SUPERVISOR'].includes(role);
    const fromBins = state.bins.filter(b => b.location_id === t.from_location_id), toBins = state.bins.filter(b => b.location_id === t.to_location_id);

    return `
      <div class="p-3.5 text-xs space-y-2">
        <div class="flex justify-between items-center gap-2"><span class="mono font-bold text-blue-700">${t.transfer_no} (${t.transfer_type})</span><span class="px-2 py-0.5 rounded font-bold text-[10px] ${tone}">${t.status}</span></div>
        <div class="font-semibold">${locName(t.from_location_id)} → ${locName(t.to_location_id)}</div>
        <div class="space-y-1.5 bg-slate-50 rounded-xl p-2">
          ${(t.items || []).map(it => `
            <div class="space-y-1">
              <div class="flex justify-between"><b>${prodName(it.product_id)}</b><span class="mono">Minta: ${it.qty_req_pcs} • Kirim: ${it.qty_ship_pcs} • Terima: ${it.qty_recv_pcs}</span></div>
              ${canShip ? `<div class="grid grid-cols-2 gap-1.5"><select id="trfFromBin_${it.id}" class="px-2 py-1.5 border rounded-lg bg-white">${fromBins.map(b => `<option value="${b.id}">${b.bin_code}</option>`).join('')}</select><input id="trfShipQty_${it.id}" type="number" value="${it.qty_req_pcs}" class="px-2 py-1.5 border rounded-lg bg-white"></div>` : ''}
              ${canRecv ? `<div class="grid grid-cols-2 gap-1.5"><select id="trfToBin_${it.id}" class="px-2 py-1.5 border rounded-lg bg-white">${toBins.map(b => `<option value="${b.id}">${b.bin_code}</option>`).join('')}</select><input id="trfRecvQty_${it.id}" type="number" value="${it.qty_ship_pcs}" class="px-2 py-1.5 border rounded-lg bg-white"></div>` : ''}
            </div>
          `).join('')}
        </div>
        <div class="flex flex-wrap gap-1.5">
          ${canApprove ? `<button data-tact="approve" data-id="${t.id}" data-ver="${t.version}" class="px-3 py-1.5 rounded-lg bg-blue-600 text-white font-bold">✓ Setujui</button>` : ''}
          ${canShip ? `<button data-tact="ship" data-id="${t.id}" data-ver="${t.version}" class="px-3 py-1.5 rounded-lg bg-purple-600 text-white font-bold">🚚 Kirim (In Transit)</button>` : ''}
          ${canRecv ? `<button data-tact="receive" data-id="${t.id}" data-ver="${t.version}" class="px-3 py-1.5 rounded-lg bg-emerald-600 text-white font-bold">📦 Konfirmasi Terima</button>` : ''}
          ${canSpv ? `<button data-tact="spv" data-id="${t.id}" data-ver="${t.version}" class="px-3 py-1.5 rounded-lg bg-rose-600 text-white font-bold">⚖ Approve Selisih</button>` : ''}
        </div>
      </div>
    `;
  }

  function bindActions(container) {
    container.querySelectorAll('[data-tact]').forEach(btn => {
      btn.onclick = async () => {
        const act = btn.dataset.tact, trf = state.transfers.find(x => x.id === btn.dataset.id), ver = Number(btn.dataset.ver);
        try {
          let res;
          if (act === 'approve') res = await ApiClient.call('transfer.approve', { transfer_id: trf.id, version: ver });
          else if (act === 'ship') res = await ApiClient.call('transfer.ship', { transfer_id: trf.id, version: ver, items: (trf.items || []).map(it => ({ id: it.id, from_bin_id: document.getElementById('trfFromBin_' + it.id).value, qty_ship_pcs: Number(document.getElementById('trfShipQty_' + it.id).value) })) });
          else if (act === 'receive') res = await ApiClient.call('transfer.receive', { transfer_id: trf.id, version: ver, items: (trf.items || []).map(it => ({ id: it.id, to_bin_id: document.getElementById('trfToBin_' + it.id).value, qty_recv_pcs: Number(document.getElementById('trfRecvQty_' + it.id).value) })) });
          else if (act === 'spv') { const note = prompt('Catatan persetujuan selisih:', 'OK'); if (note === null) return; res = await ApiClient.call('transfer.approveDiscrepancy', { transfer_id: trf.id, version: ver, note }); }
          showToast(res.message, 'ok'); render(container);
        } catch (err) { showToast(err.message, 'err'); }
      };
    });
  }

  return { render };
})();
