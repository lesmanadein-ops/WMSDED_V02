window.MasterModule = (function () {
  let activeSub = 'products';
  let cache = { locations: [], categories: [], units: [], suppliers: [], customers: [], products: [], bins: [] };
  let currentList = [];

  async function refreshBootstrap() {
    const res = await ApiClient.call('master.bootstrap');
    cache = res.data;
    return cache;
  }

  async function render(container) {
    await refreshBootstrap();
    const sess = ApiClient.getSession();
    const isAdmin = sess && sess.user && sess.user.role === 'ADMIN';

    const tabs = [
      { id: 'products', label: 'Produk & Harga' },
      { id: 'bins', label: 'Rak / Bin' },
      { id: 'suppliers', label: 'Supplier' },
      { id: 'customers', label: 'Customer' },
      { id: 'categories', label: 'Kategori' },
      { id: 'units', label: 'Satuan' }
    ];
    if (isAdmin) {
      tabs.push({ id: 'locations', label: 'Gudang & Toko' });
      tabs.push({ id: 'users', label: 'User & Lokasi' });
    }

    container.innerHTML = `
      <div class="flex gap-1.5 overflow-x-auto pb-1">
        ${tabs.map(t => `<button data-msub="${t.id}" class="px-3 py-1.5 rounded-lg text-xs font-bold whitespace-nowrap ${t.id === activeSub ? 'bg-blue-600 text-white' : 'bg-white border text-slate-600'}">${t.label}</button>`).join('')}
      </div>
      <div id="masterPanel" class="space-y-3"></div>
    `;

    container.querySelectorAll('[data-msub]').forEach(btn => {
      btn.addEventListener('click', () => {
        activeSub = btn.dataset.msub;
        render(container);
      });
    });

    await loadList();
  }

  async function loadList(q = '') {
    const panel = document.getElementById('masterPanel');
    panel.innerHTML = '<div class="bg-white rounded-2xl border p-4 text-xs text-slate-500">Memuat data...</div>';

    const res = await ApiClient.call('master.list', { table: activeSub, q: q, page: 1, limit: 100 });
    currentList = res.data.items || [];

    panel.innerHTML = `
      <div class="bg-white rounded-2xl border p-3 flex flex-col sm:flex-row gap-2 justify-between">
        <input id="mSearch" value="${q}" placeholder="Cari di ${activeSub}..." class="flex-1 px-3 py-2 rounded-xl border text-xs">
        <div class="flex gap-2">
          ${activeSub === 'bins' ? `<button id="mBulkBinBtn" class="px-3 py-2 rounded-xl bg-emerald-600 text-white text-xs font-bold">+ Generate Rak</button>` : ''}
          <button id="mAddBtn" class="px-3 py-2 rounded-xl bg-blue-600 text-white text-xs font-bold">+ Tambah</button>
        </div>
      </div>
      <div id="mFormWrap" class="hide bg-white rounded-2xl border p-4 space-y-3"></div>
      <div class="bg-white rounded-2xl border divide-y">
        ${currentList.length ? currentList.map(renderRow).join('') : '<div class="p-6 text-center text-xs text-slate-400">Belum ada data</div>'}
      </div>
    `;

    document.getElementById('mSearch').addEventListener('change', e => loadList(e.target.value));
    document.getElementById('mAddBtn').addEventListener('click', () => openForm(null));
    if (document.getElementById('mBulkBinBtn')) {
      document.getElementById('mBulkBinBtn').addEventListener('click', openBulkBinForm);
    }
    panel.querySelectorAll('[data-edit]').forEach(b => {
      b.addEventListener('click', () => openForm(currentList.find(x => x.id === b.dataset.edit)));
    });
    panel.querySelectorAll('[data-del]').forEach(b => {
      b.addEventListener('click', () => handleDelete(currentList.find(x => x.id === b.dataset.del)));
    });
  }

  function renderRow(r) {
    let title = r.name || r.bin_code || r.full_name || r.code || r.id;
    let sub = '';
    if (activeSub === 'products') {
      title = `${r.sku} — ${r.name}`;
      sub = `${r.item_type} • ${r.pack_unit} (${r.pcs_per_pack} pcs) • Harga PCS: Rp${Number(r.sell_price_pcs || 0).toLocaleString('id-ID')} • Pack: Rp${Number(r.sell_price_pack || 0).toLocaleString('id-ID')} • v${r.version}`;
    } else if (activeSub === 'bins') {
      const loc = cache.locations.find(l => l.id === r.location_id);
      title = `${r.bin_code} (${r.rack_mode})`;
      sub = `${loc ? loc.name : r.location_id} • ${r.bin_type} • Pos: ${r.position} • Max ${r.max_qty_pcs} pcs`;
    } else if (activeSub === 'users') {
      title = `${r.full_name} (@${r.username})`;
      sub = `Role: ${r.role} • Lokasi: ${(r.location_ids || []).length} • v${r.version}`;
    } else if (activeSub === 'locations') {
      title = `${r.code} — ${r.name}`;
      sub = `Tipe: ${r.loc_type} • ${r.address || '-'}`;
    } else {
      sub = `Kode: ${r.code || '-'} • v${r.version || 1}`;
    }

    return `
      <div class="px-4 py-3 flex items-center justify-between gap-2 text-xs">
        <div class="min-w-0">
          <div class="font-bold text-slate-800 truncate">${title}</div>
          <div class="text-[11px] text-slate-500 truncate">${sub}</div>
        </div>
        <div class="flex gap-1.5 shrink-0">
          <button data-edit="${r.id}" class="px-2.5 py-1.5 rounded-lg bg-blue-50 text-blue-700 font-bold">Edit</button>
          <button data-del="${r.id}" class="px-2.5 py-1.5 rounded-lg bg-rose-50 text-rose-700 font-bold">Hapus</button>
        </div>
      </div>
    `;
  }

  function openForm(item) {
    const wrap = document.getElementById('mFormWrap');
    wrap.classList.remove('hide');
    const isEdit = !!item;
    const v = (k, def = '') => (item && item[k] !== undefined ? item[k] : def);

    let fields = '';
    if (activeSub === 'products') {
      fields = `
        <div class="grid grid-cols-2 gap-2">
          <input name="sku" value="${v('sku')}" placeholder="Kode SKU*" required class="px-3 py-2 border rounded-xl text-xs mono uppercase">
          <input name="barcode" value="${v('barcode')}" placeholder="Barcode EAN/QR" class="px-3 py-2 border rounded-xl text-xs mono">
          <input name="name" value="${v('name')}" placeholder="Nama Produk*" required class="col-span-2 px-3 py-2 border rounded-xl text-xs">
          <select name="item_type" class="px-3 py-2 border rounded-xl text-xs">
            <option value="ISI" ${v('item_type','ISI')==='ISI'?'selected':''}>ISI (Barang Dagang)</option>
            <option value="DEP" ${v('item_type')==='DEP'?'selected':''}>DEP (Deposit Botol/Crate)</option>
          </select>
          <select name="pack_unit" class="px-3 py-2 border rounded-xl text-xs">
            <option value="KTN" ${v('pack_unit','KTN')==='KTN'?'selected':''}>KTN (Karton)</option>
            <option value="CRT" ${v('pack_unit')==='CRT'?'selected':''}>CRT (Crate)</option>
            <option value="PCS" ${v('pack_unit')==='PCS'?'selected':''}>PCS</option>
          </select>
          <input name="pcs_per_pack" type="number" value="${v('pcs_per_pack',12)}" placeholder="Isi PCS per KTN/CRT" class="px-3 py-2 border rounded-xl text-xs">
          <input name="pcs_per_pallet" type="number" value="${v('pcs_per_pallet',600)}" placeholder="Maks PCS per Palet" class="px-3 py-2 border rounded-xl text-xs">
          <input name="sell_price_pcs" type="number" value="${v('sell_price_pcs',0)}" placeholder="Harga Jual / PCS (Rp)" class="px-3 py-2 border rounded-xl text-xs">
          <input name="sell_price_pack" type="number" value="${v('sell_price_pack',0)}" placeholder="Harga Jual / KTN-CRT (Rp)" class="px-3 py-2 border rounded-xl text-xs">
          <input name="cost_pcs" type="number" value="${v('cost_pcs',0)}" placeholder="HPP / PCS (Rp)" class="px-3 py-2 border rounded-xl text-xs">
          <input name="min_stock_pcs" type="number" value="${v('min_stock_pcs',120)}" placeholder="Stok Minimum (PCS)" class="px-3 py-2 border rounded-xl text-xs">
          <input name="weight_kg" type="number" step="0.01" value="${v('weight_kg',0.5)}" placeholder="Berat / PCS (kg)" class="px-3 py-2 border rounded-xl text-xs">
          <input name="tax_rate" type="number" value="${v('tax_rate',11)}" placeholder="PPN %" class="px-3 py-2 border rounded-xl text-xs">
        </div>
        <label class="flex items-center gap-2 text-xs"><input type="checkbox" name="track_batch" ${String(v('track_batch',true))==='true'?'checked':''}> Lacak Batch &amp; Expired (FIFO/FEFO)</label>
        <label class="flex items-center gap-2 text-xs"><input type="checkbox" name="tax_included" ${String(v('tax_included',true))==='true'?'checked':''}> Harga sudah termasuk PPN (model Indomaret/Alfamart)</label>
      `;
    } else if (activeSub === 'locations') {
      fields = `
        <div class="grid grid-cols-2 gap-2">
          <input name="code" value="${v('code')}" placeholder="Kode Lokasi (mis. TK02)*" required class="px-3 py-2 border rounded-xl text-xs mono uppercase">
          <select name="loc_type" class="px-3 py-2 border rounded-xl text-xs">
            <option value="GUDANG" ${v('loc_type')==='GUDANG'?'selected':''}>GUDANG</option>
            <option value="TOKO" ${v('loc_type','TOKO')==='TOKO'?'selected':''}>TOKO / CABANG</option>
          </select>
          <input name="name" value="${v('name')}" placeholder="Nama Lokasi*" required class="col-span-2 px-3 py-2 border rounded-xl text-xs">
          <input name="address" value="${v('address')}" placeholder="Alamat (tampil di struk)" class="col-span-2 px-3 py-2 border rounded-xl text-xs">
          <input name="phone" value="${v('phone')}" placeholder="Telepon" class="col-span-2 px-3 py-2 border rounded-xl text-xs">
        </div>
      `;
    } else if (activeSub === 'bins') {
      fields = `
        <div class="grid grid-cols-2 gap-2">
          <select name="location_id" class="col-span-2 px-3 py-2 border rounded-xl text-xs">
            ${cache.locations.map(l => `<option value="${l.id}" ${v('location_id')===l.id?'selected':''}>${l.name} (${l.loc_type})</option>`).join('')}
          </select>
          <input name="bin_code" value="${v('bin_code')}" placeholder="Kode Bin (mis. RAK-TK01-01)*" required class="px-3 py-2 border rounded-xl text-xs mono uppercase">
          <input name="zone" value="${v('zone','DRY1')}" placeholder="Zona" class="px-3 py-2 border rounded-xl text-xs mono uppercase">
          <select name="rack_mode" class="px-3 py-2 border rounded-xl text-xs">
            <option value="ONE_DEEP" ${v('rack_mode','ONE_DEEP')==='ONE_DEEP'?'selected':''}>ONE_DEEP (Standar)</option>
            <option value="DOUBLE_DEEP" ${v('rack_mode')==='DOUBLE_DEEP'?'selected':''}>DOUBLE_DEEP</option>
            <option value="STANDALONE" ${v('rack_mode')==='STANDALONE'?'selected':''}>STANDALONE (Toko / Khusus)</option>
          </select>
          <select name="bin_type" class="px-3 py-2 border rounded-xl text-xs">
            <option value="RACK" ${v('bin_type','RACK')==='RACK'?'selected':''}>RACK (Rak Gudang)</option>
            <option value="STORE_SHELF" ${v('bin_type')==='STORE_SHELF'?'selected':''}>STORE_SHELF (Rak Toko)</option>
            <option value="QUARANTINE" ${v('bin_type')==='QUARANTINE'?'selected':''}>QUARANTINE</option>
            <option value="DAMAGE_ISI" ${v('bin_type')==='DAMAGE_ISI'?'selected':''}>DAMAGE_ISI</option>
            <option value="DAMAGE_DEP" ${v('bin_type')==='DAMAGE_DEP'?'selected':''}>DAMAGE_DEP</option>
          </select>
          <input name="max_qty_pcs" type="number" value="${v('max_qty_pcs',1000)}" placeholder="Kapasitas (PCS)" class="px-3 py-2 border rounded-xl text-xs">
          <input name="max_weight_kg" type="number" value="${v('max_weight_kg',2000)}" placeholder="Max Berat (kg)" class="px-3 py-2 border rounded-xl text-xs">
        </div>
      `;
    } else if (activeSub === 'users') {
      const assigned = v('location_ids', []);
      fields = `
        <div class="grid grid-cols-2 gap-2">
          <input name="username" value="${v('username')}" placeholder="Username*" required class="px-3 py-2 border rounded-xl text-xs">
          <input name="full_name" value="${v('full_name')}" placeholder="Nama Lengkap*" required class="px-3 py-2 border rounded-xl text-xs">
          <select name="role" class="px-3 py-2 border rounded-xl text-xs">
            ${['ADMIN','SUPERVISOR','OPERATOR_GUDANG','KEPALA_TOKO','KASIR'].map(r => `<option value="${r}" ${v('role')===r?'selected':''}>${r}</option>`).join('')}
          </select>
          <input name="password" type="password" placeholder="${isEdit?'Password baru (kosongkan jika tetap)':'Password (min 6 char)*'}" ${isEdit?'':'required'} class="px-3 py-2 border rounded-xl text-xs">
        </div>
        <div class="text-xs font-bold text-slate-600">Lokasi Tugas:</div>
        <div class="grid grid-cols-2 gap-1.5">
          ${cache.locations.map(l => `<label class="flex items-center gap-1.5 text-xs border rounded-lg p-2"><input type="checkbox" class="uLocChk" value="${l.id}" ${assigned.includes(l.id)?'checked':''}> ${l.name} (${l.loc_type})</label>`).join('')}
        </div>
      `;
    } else {
      fields = `
        <div class="grid grid-cols-2 gap-2">
          <input name="code" value="${v('code')}" placeholder="Kode" class="px-3 py-2 border rounded-xl text-xs mono uppercase">
          <input name="name" value="${v('name')}" placeholder="Nama*" required class="px-3 py-2 border rounded-xl text-xs">
          ${activeSub==='suppliers'||activeSub==='customers' ? `<input name="phone" value="${v('phone')}" placeholder="Telepon" class="col-span-2 px-3 py-2 border rounded-xl text-xs">` : ''}
        </div>
      `;
    }

    wrap.innerHTML = `
      <form id="mForm" class="space-y-3">
        <div class="font-bold text-sm">${isEdit ? 'Edit Data' : 'Tambah Data Baru'} (${activeSub})</div>
        ${fields}
        <div class="flex gap-2">
          <button type="submit" class="flex-1 py-2.5 rounded-xl bg-blue-600 text-white text-xs font-bold">Simpan</button>
          <button type="button" id="mCancelBtn" class="px-4 py-2.5 rounded-xl bg-slate-200 text-xs font-bold">Batal</button>
        </div>
      </form>
    `;

    document.getElementById('mCancelBtn').addEventListener('click', () => wrap.classList.add('hide'));
    document.getElementById('mForm').addEventListener('submit', async (e) => {
      e.preventDefault();
      const fd = new FormData(e.target);
      const data = Object.fromEntries(fd.entries());
      if (isEdit) { data.id = item.id; data.version = item.version; }
      if (activeSub === 'products') {
        data.base_unit = 'PCS';
        data.track_batch = !!e.target.querySelector('[name="track_batch"]').checked;
        data.tax_included = !!e.target.querySelector('[name="tax_included"]').checked;
      }
      if (activeSub === 'users') {
        data.location_ids = [...e.target.querySelectorAll('.uLocChk:checked')].map(c => c.value);
      }
      try {
        const res = await ApiClient.call('master.save', { table: activeSub, data });
        showToast(res.message, 'ok');
        wrap.classList.add('hide');
        await refreshBootstrap();
        await loadList();
      } catch (err) {
        showToast(err.message, 'err');
      }
    });
  }

  function openBulkBinForm() {
    const wrap = document.getElementById('mFormWrap');
    wrap.classList.remove('hide');
    wrap.innerHTML = `
      <form id="mBulkForm" class="space-y-2 text-xs">
        <div class="font-bold text-sm">Generate Rak Massal (Double-Deep / One-Deep)</div>
        <select name="location_id" class="w-full px-3 py-2 border rounded-xl">
          ${cache.locations.map(l => `<option value="${l.id}">${l.name} (${l.loc_type})</option>`).join('')}
        </select>
        <div class="grid grid-cols-3 gap-2">
          <input name="zone" value="CS1" placeholder="Zona" class="px-3 py-2 border rounded-xl mono uppercase">
          <input name="aisle" value="01" placeholder="Lorong" class="px-3 py-2 border rounded-xl mono">
          <select name="rack_mode" class="px-3 py-2 border rounded-xl">
            <option value="DOUBLE_DEEP">DOUBLE_DEEP (-A &amp; -B)</option>
            <option value="ONE_DEEP">ONE_DEEP (-S)</option>
          </select>
          <input name="rack_start" type="number" value="1" placeholder="Rak Dari" class="px-3 py-2 border rounded-xl">
          <input name="rack_end" type="number" value="2" placeholder="Rak Sampai" class="px-3 py-2 border rounded-xl">
          <input name="level_end" type="number" value="2" placeholder="Jml Level" class="px-3 py-2 border rounded-xl">
          <input name="max_qty_pcs" type="number" value="2400" placeholder="Max PCS" class="px-3 py-2 border rounded-xl">
          <input name="max_weight_kg" type="number" value="2000" placeholder="Max Kg" class="px-3 py-2 border rounded-xl">
        </div>
        <div class="flex gap-2">
          <button type="submit" class="flex-1 py-2.5 rounded-xl bg-emerald-600 text-white font-bold">Generate</button>
          <button type="button" onclick="document.getElementById('mFormWrap').classList.add('hide')" class="px-4 py-2.5 rounded-xl bg-slate-200 font-bold">Batal</button>
        </div>
      </form>
    `;
    document.getElementById('mBulkForm').addEventListener('submit', async (e) => {
      e.preventDefault();
      const data = Object.fromEntries(new FormData(e.target).entries());
      data.level_start = 1;
      try {
        const res = await ApiClient.call('master.save', { table: 'bins', bulk: true, data });
        showToast(res.message, 'ok');
        wrap.classList.add('hide');
        await loadList();
      } catch (err) {
        showToast(err.message, 'err');
      }
    });
  }

  async function handleDelete(item) {
    if (!item || !confirm('Hapus data ini (soft delete)?')) return;
    try {
      const res = await ApiClient.call('master.softDelete', { table: activeSub, id: item.id, version: item.version });
      showToast(res.message, 'ok');
      await loadList();
    } catch (err) {
      showToast(err.message, 'err');
    }
  }

  return { render, refreshBootstrap };
})();
