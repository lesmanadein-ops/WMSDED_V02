window.ReportModule = (function () {
  let sub = 'card';
  const rp = n => 'Rp' + Number(n || 0).toLocaleString('id-ID');

  async function renderDashboard(container) {
    container.innerHTML = '<div class="bg-white rounded-2xl border p-4 text-xs text-slate-500">Memuat Dashboard...</div>';
    const res = await ApiClient.call('report.dashboard');
    const d = res.data;
    container.innerHTML = `
      <div class="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div class="bg-white rounded-2xl border p-4"><div class="text-[11px] font-bold text-slate-500">Total Stok Lokasi</div><div class="text-xl font-extrabold mono mt-1">${Number(d.total_pcs).toLocaleString('id-ID')} pcs</div></div>
        <div class="bg-white rounded-2xl border p-4"><div class="text-[11px] font-bold text-slate-500">Putaway Pending</div><div class="text-xl font-extrabold mono text-amber-600 mt-1">${d.pending_putaway}</div></div>
        <div class="bg-white rounded-2xl border p-4"><div class="text-[11px] font-bold text-slate-500">Transfer Aktif</div><div class="text-xl font-extrabold mono text-purple-600 mt-1">${d.active_transfers}</div></div>
        <div class="bg-white rounded-2xl border p-4"><div class="text-[11px] font-bold text-slate-500">Omzet Hari Ini</div><div class="text-xl font-extrabold mono text-emerald-600 mt-1">${rp(d.today_omzet)}</div></div>
      </div>
      <div class="bg-white rounded-2xl border p-4 space-y-2">
        <div class="font-bold text-sm">Peringatan Stok Minimum (${d.low_stock_count})</div>
        ${d.low_stock_items.length ? d.low_stock_items.map(x => `<div class="text-xs flex justify-between border-b py-1.5"><span><b>${x.sku}</b> — ${x.name}</span><span class="text-rose-600 font-bold mono">${x.qty_pcs} / min ${x.min_pcs}</span></div>`).join('') : '<div class="text-xs text-emerald-700 font-bold">✓ Semua stok di atas batas minimum</div>'}
      </div>
    `;
  }

  async function render(container) {
    const tabs = [
      { id: 'card', label: 'Kartu Stok & Mutasi' },
      { id: 'pos', label: 'Laporan Kasir & Laba' },
      { id: 'audit', label: 'Audit & Rekonsiliasi' }
    ];
    container.innerHTML = `
      <div class="flex gap-1.5 overflow-x-auto pb-1">
        ${tabs.map(t => `<button data-rtab="${t.id}" class="px-3 py-1.5 rounded-lg text-xs font-bold whitespace-nowrap ${t.id === sub ? 'bg-blue-600 text-white' : 'bg-white border text-slate-600'}">${t.label}</button>`).join('')}
      </div>
      <div id="rptPanel" class="space-y-3"></div>
    `;
    container.querySelectorAll('[data-rtab]').forEach(b => b.onclick = () => { sub = b.dataset.rtab; render(container); });
    const panel = document.getElementById('rptPanel');
    if (sub === 'card') await showStockCard(panel);
    else if (sub === 'pos') await showPosSummary(panel);
    else await showAudit(panel);
  }

  function exportTableXls(tableId, filename) {
    const tbl = document.getElementById(tableId);
    if (!tbl) return;
    const blob = new Blob(['\ufeff<html><head><meta charset="utf-8"></head><body>' + tbl.outerHTML + '</body></html>'], { type: 'application/vnd.ms-excel' });
    const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = filename + '.xls'; a.click();
  }

  async function showStockCard(panel) {
    const res = await ApiClient.call('report.stockCard', {});
    const rows = res.data.items || [];
    panel.innerHTML = `
      <div class="bg-white rounded-2xl border p-3 flex justify-between items-center">
        <span class="font-bold text-xs">Kartu Stok &amp; Mutasi (200 Terakhir)</span>
        <div class="flex gap-1.5">
          <button id="expCardXls" class="px-3 py-1.5 rounded-lg bg-emerald-600 text-white text-xs font-bold">⬇ Excel</button>
          <button onclick="window.print()" class="px-3 py-1.5 rounded-lg bg-slate-800 text-white text-xs font-bold">🖨 PDF</button>
        </div>
      </div>
      <div class="bg-white rounded-2xl border overflow-x-auto">
        <table id="tblCard" class="w-full text-xs text-left">
          <thead class="bg-slate-50 border-b"><tr><th class="p-2">Waktu</th><th class="p-2">Tipe</th><th class="p-2">Produk</th><th class="p-2">Batch</th><th class="p-2">Delta</th><th class="p-2">Saldo</th><th class="p-2">Ref</th></tr></thead>
          <tbody class="divide-y">
            ${rows.map(r => `<tr><td class="p-2">${new Date(r.created_at).toLocaleString('id-ID')}</td><td class="p-2 font-bold">${r.tx_type}</td><td class="p-2 mono">${r.product_id}</td><td class="p-2 mono">${r.batch_no || '-'}</td><td class="p-2 mono font-bold ${Number(r.qty_delta_pcs)>0?'text-emerald-700':'text-rose-700'}">${Number(r.qty_delta_pcs)>0?'+':''}${r.qty_delta_pcs}</td><td class="p-2 mono">${r.qty_after_pcs}</td><td class="p-2 mono">${r.ref_id}</td></tr>`).join('') || '<tr><td colspan="7" class="p-4 text-center text-slate-400">Belum ada mutasi</td></tr>'}
          </tbody>
        </table>
      </div>
    `;
    document.getElementById('expCardXls').onclick = () => exportTableXls('tblCard', 'Kartu_Stok');
  }

  async function showPosSummary(panel) {
    const today = new Date().toISOString().slice(0, 10);
    const res = await ApiClient.call('report.posSummary', { from_date: today, to_date: today });
    const d = res.data;
    panel.innerHTML = `
      <div class="grid grid-cols-2 lg:grid-cols-4 gap-2">
        <div class="bg-white rounded-2xl border p-3"><div class="text-[10px] text-slate-500 font-bold">Transaksi</div><div class="text-lg font-extrabold mono">${d.trx_count}</div></div>
        <div class="bg-white rounded-2xl border p-3"><div class="text-[10px] text-slate-500 font-bold">Omzet</div><div class="text-lg font-extrabold mono text-blue-700">${rp(d.total_omzet)}</div></div>
        <div class="bg-white rounded-2xl border p-3"><div class="text-[10px] text-slate-500 font-bold">HPP</div><div class="text-lg font-extrabold mono">${rp(d.total_hpp)}</div></div>
        <div class="bg-white rounded-2xl border p-3"><div class="text-[10px] text-slate-500 font-bold">Laba Kotor</div><div class="text-lg font-extrabold mono text-emerald-700">${rp(d.gross_profit)}</div></div>
      </div>
      <div class="bg-white rounded-2xl border p-3 space-y-2 text-xs">
        <div class="font-bold">Omzet per Kasir (${d.from_date})</div>
        ${d.by_cashier.map(c => `<div class="flex justify-between border-t pt-1.5"><span>${c.cashier} (${c.trx_count} struk)</span><b class="mono">${rp(c.omzet)}</b></div>`).join('') || '<div class="text-slate-400">Belum ada penjualan</div>'}
      </div>
      <div class="bg-white rounded-2xl border p-3 space-y-2 text-xs">
        <div class="font-bold">Produk Terlaris</div>
        ${d.top_products.map(p => `<div class="flex justify-between border-t pt-1.5"><span><b>${p.sku}</b> — ${p.name}</span><b class="mono">${p.qty_pcs} pcs (${rp(p.omzet)})</b></div>`).join('') || '<div class="text-slate-400">Belum ada data</div>'}
      </div>
    `;
  }

  async function showAudit(panel) {
    const res = await ApiClient.call('report.auditLogs', {});
    const logs = res.data.items || [];
    panel.innerHTML = `
      <div class="bg-white rounded-2xl border p-3 flex flex-wrap gap-2 justify-between items-center text-xs">
        <span class="font-bold">Rekonsiliasi Ledger &amp; Audit Trail</span>
        <div class="flex gap-1.5">
          <button id="btnRecCheck" class="px-3 py-1.5 rounded-lg bg-amber-500 text-white font-bold">⚖ Cek Saldo vs Ledger</button>
          <button id="btnRecFix" class="px-3 py-1.5 rounded-lg bg-rose-600 text-white font-bold">↻ Rebuild Saldo (Admin)</button>
        </div>
      </div>
      <div class="bg-white rounded-2xl border divide-y text-xs max-h-96 overflow-y-auto">
        ${logs.map(l => `<div class="p-3"><div class="flex justify-between"><b>${l.table_name} • ${l.action}</b><span class="text-[10px] text-slate-400">${new Date(l.created_at).toLocaleString('id-ID')}</span></div><div class="text-[11px] text-slate-600">User: ${l.user_id} • ID: ${l.record_id}</div></div>`).join('') || '<div class="p-4 text-center text-slate-400">Belum ada log</div>'}
      </div>
    `;
    document.getElementById('btnRecCheck').onclick = async () => { try { const r = await ApiClient.call('system.reconcile', { rebuild: false }); showToast(r.message, r.data.mismatches.length ? 'err' : 'ok'); } catch (e) { showToast(e.message, 'err'); } };
    document.getElementById('btnRecFix').onclick = async () => { if (!confirm('Hitung ulang seluruh saldo dari stock_ledger?')) return; try { const r = await ApiClient.call('system.reconcile', { rebuild: true }); showToast(r.message, 'ok'); } catch (e) { showToast(e.message, 'err'); } };
  }

  return { render, renderDashboard };
})();
