// app.js — Vehicle Health & Maintenance System
const $ = (id) => document.getElementById(id);
let vehicles = [];
let activeId = null;
let editingVehicle = false;
let editingServiceId = null;
let healthGaugeChart = null;
let currentTab = 'dashboard';

// ---- helpers ----
async function api(path, method = 'GET', body) {
  const res = await fetch('/api' + path, {
    method,
    headers: body ? { 'Content-Type': 'application/json' } : {},
    body: body ? JSON.stringify(body) : undefined,
  });
  if (res.status === 204) return null;
  if (res.status === 401 && window.Auth) { window.Auth.sessionExpired(); throw new Error('Please log in to continue'); }
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || 'Something went wrong');
  return data;
}
function say(text, kind = '') { $('msg').textContent = text; $('msg').className = kind; }
const active = () => vehicles.find((v) => v.id === activeId);
const fmt = (n) => Number(n).toLocaleString('en-IN');
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

function normalizeWords(str) {
  if (!str) return '';
  return str.trim().split(/\s+/).map(w => {
    const m = w.match(/^([a-z]+)(\d+)$/i);
    if (m) {
      const prefix = m[1].toLowerCase();
      const num = m[2];
      if (/^(xuv|cb|sp|hf|cbr|rc|fz|mt)$/i.test(prefix)) {
        return prefix.toUpperCase() + num;
      }
      if (/^i$/i.test(prefix)) {
        return 'i' + num;
      }
    }
    if (/^(ev|xuv|cb|sp|hf|cng|oem|inr|puc|gst)$/i.test(w)) {
      return w.toUpperCase();
    }
    if (/^i(10|20)$/i.test(w)) {
      return w.toLowerCase();
    }
    return w.charAt(0).toUpperCase() + w.slice(1).toLowerCase();
  }).join(' ');
}


const COMPONENT_LABELS = {
  ac: 'AC',
  fluids_filters: 'Fluids & Filters',
  brakes: 'Brakes',
  engine: 'Engine',
  battery: 'Battery',
  tyres: 'Tyres',
  cooling: 'Cooling',
  transmission: 'Transmission',
  suspension: 'Suspension',
  service_compliance: 'Service Compliance',
  oil_change: 'Engine Oil & Filter Renewal',
  tyre_rotation: 'Tyre Rotation & Balancing',
  filter_change: 'Air & Cabin Filter Replacement',
  brake_inspection: 'Brake Pad & Rotor Inspection',
  battery_check: 'Battery Health & Terminal Check',
  coolant_check: 'Coolant Flush & Thermal System',
  spark_plugs: 'Spark Plug Renewal'
};

function formatComponentName(key) {
  if (!key) return '';
  const clean = String(key).toLowerCase().trim();
  if (COMPONENT_LABELS[clean]) return COMPONENT_LABELS[clean];
  return clean.replace(/_/g, ' ').replace(/\b\w/g, l => l.toUpperCase()).replace(/\bAc\b/g, 'AC');
}


// ---- vehicle image intelligence ----
function isTwoWheeler(v) {
  const brand = (v?.brand || '').toLowerCase().trim();
  const model = (v?.model || '').toLowerCase().trim();
  const combined = `${brand} ${model}`;

  // 100% Two-wheeler brands
  if (/hero|royal enfield|tvs|bajaj|yamaha|ktm|kawasaki|ducati|harley|triumph|ola|ather|jawa|yezdi|benelli|aprilia|vespa/.test(brand)) {
    return true;
  }

  // Model keywords
  return /shine|cb|cb shine|sp 125|sp125|unicorn|hornet|activa|dio|aviator|grazia|h'ness|cbr|livo|dream|cd 110|splendor|passion|glamour|xtreme|xpulse|destini|maestro|pleasure|pulsar|platina|ct 100|avenger|dominar|chetak|jupiter|apache|raider|ntorq|radeon|sport|scooty|xl 100|ronin|iqube|access|burgman|gixxer|hayabusa|v-strom|fz|r15|mt-15|aerox|ray zr|fascino|bullet|enfield|classic|hunter|meteor|himalayan|interceptor|continental|duke|rc|bike|motorcycle|scooter|moped|2 wheeler|2-wheeler|two wheeler/.test(combined);
}

function getVehicleImage(vehicle) {
  if (vehicle?.image_url && String(vehicle.image_url).trim()) {
    return String(vehicle.image_url).trim();
  }
  const brand = (vehicle?.brand || '').toLowerCase().trim();
  const model = (vehicle?.model || '').toLowerCase().trim();
  const fuel = (vehicle?.fuel_type || '').toLowerCase().trim();
  const combined = `${brand} ${model}`;

  // 1. Two-Wheeler Matches (Checked first so Honda/Suzuki bikes never match car photos!)
  if (combined.includes('shine') || combined.includes('cb shine') || combined.includes('cb ') || combined.includes('unicorn') || combined.includes('sp 125') || combined.includes('sp125') || combined.includes('splendor') || combined.includes('platina') || combined.includes('passion') || combined.includes('glamour') || combined.includes('livo') || combined.includes('dream')) {
    return 'images/vehicles/cb_shine.jpg';
  }
  if (combined.includes('activa') || combined.includes('dio') || combined.includes('jupiter') || combined.includes('access') || combined.includes('scooter') || combined.includes('pleasure') || combined.includes('scooty') || combined.includes('destini') || combined.includes('maestro') || combined.includes('ntorq') || combined.includes('fascino') || combined.includes('burgman') || combined.includes('ray zr') || combined.includes('vespa') || combined.includes('chetak') || combined.includes('ola') || combined.includes('ather')) {
    return 'images/vehicles/activa.jpg';
  }
  if (combined.includes('bullet') || combined.includes('enfield') || combined.includes('classic') || combined.includes('hunter') || combined.includes('meteor') || combined.includes('pulsar') || combined.includes('apache') || combined.includes('himalayan') || combined.includes('interceptor') || combined.includes('fz') || combined.includes('r15') || combined.includes('duke') || combined.includes('dominar') || combined.includes('avenger') || combined.includes('ronin') || combined.includes('raider')) {
    return 'images/vehicles/royal_enfield.jpg';
  }
  if (isTwoWheeler(vehicle)) {
    return 'images/vehicles/cb_shine.jpg';
  }

  // 2. Specific Car Model Matches
  if (combined.includes('innova') || combined.includes('hycross') || combined.includes('crysta')) {
    return 'images/vehicles/innova_hycross.jpg';
  }
  if (combined.includes('creta') || combined.includes('venue') || combined.includes('alcazar')) {
    return 'images/vehicles/creta.jpg';
  }
  if (combined.includes('swift') || combined.includes('baleno') || combined.includes('dzire') || combined.includes('ignis')) {
    return 'images/vehicles/swift.jpg';
  }
  if (combined.includes('city') || combined.includes('civic') || combined.includes('amaze') || combined.includes('elevate') || combined.includes('verna')) {
    return 'images/vehicles/city.jpg';
  }
  if (combined.includes('thar') || combined.includes('jimny') || combined.includes('wrangler') || combined.includes('rubicon')) {
    return 'images/vehicles/thar.jpg';
  }
  if (fuel === 'ev' || combined.includes('electric') || combined.includes('tesla') || combined.includes('nexon ev') || combined.includes('ev6') || combined.includes('ioniq')) {
    return 'images/vehicles/ev.jpg';
  }
  if (combined.includes('nexon') || combined.includes('brezza') || combined.includes('scorpio') || combined.includes('xuv') || combined.includes('fortuner') || combined.includes('safari') || combined.includes('harrier') || combined.includes('suv')) {
    return 'images/vehicles/suv.jpg';
  }
  if (combined.includes('i20') || combined.includes('i10') || combined.includes('polo') || combined.includes('tiago') || combined.includes('altroz') || combined.includes('hatchback')) {
    return 'images/vehicles/hatchback.jpg';
  }
  if (combined.includes('sedan') || combined.includes('slavia') || combined.includes('virtus') || combined.includes('octavia') || combined.includes('ciaz')) {
    return 'images/vehicles/sedan.jpg';
  }

  // 3. Car Brand Defaults (Only applied if NOT a two-wheeler)
  if (brand.includes('toyota')) return 'images/vehicles/innova_hycross.jpg';
  if (brand.includes('hyundai')) return 'images/vehicles/creta.jpg';
  if (brand.includes('maruti') || brand.includes('suzuki')) return 'images/vehicles/swift.jpg';
  if (brand.includes('honda')) return 'images/vehicles/city.jpg';
  if (brand.includes('mahindra')) return 'images/vehicles/thar.jpg';
  if (brand.includes('tata')) return 'images/vehicles/suv.jpg';

  // Generic fallback
  return 'images/vehicles/default_car.jpg';
}

// ---- load + render ----
async function loadVehicles(selectId) {
  vehicles = await api('/vehicles');
  activeId = selectId ?? (active() ? activeId : vehicles[0]?.id ?? null);
  render();
}

function render() {
  const sel = $('vehicleSelect');
  sel.innerHTML = vehicles.map((v) => `<option value="${v.id}">${v.brand} ${v.model}</option>`).join('');
  sel.value = activeId ?? '';
  sel.hidden = vehicles.length === 0;

  const headerDelBtn = $('headerDeleteVehicleBtn');
  if (headerDelBtn) headerDelBtn.hidden = vehicles.length === 0 || !activeId;

  const v = active();
  const headerPreview = $('headerVehiclePreview');
  if (headerPreview) {
    if (v) {
      headerPreview.hidden = false;
      const avatarImg = $('headerVehicleAvatar');
      if (avatarImg) avatarImg.src = getVehicleImage(v);
      const nameEl = $('headerVehicleName');
      if (nameEl) nameEl.textContent = `${v.brand} ${v.model}`;
    } else {
      headerPreview.hidden = true;
    }
  }

  $('emptyState').hidden = !!v || !$('vehicleFormSection').hidden;
  $('vehicleView').hidden = !v;
  $('mainTabs').hidden = !v;

  renderAllVehicles();
  if (!v) return;

  const vehImage = getVehicleImage(v);

  // Update Selected Vehicle Hero Card (Image beside problem calculations)
  if ($('dashVehicleImg')) {
    $('dashVehicleImg').src = vehImage;
    $('dashVehicleImg').alt = `${v.brand} ${v.model}`;
  }
  if ($('dashVehicleImgTag')) $('dashVehicleImgTag').textContent = `${v.brand} ${v.model}`;
  if ($('dashHeroTitle')) $('dashHeroTitle').textContent = `${v.brand} ${v.model}`;
  if ($('dashHeroSubtitle')) $('dashHeroSubtitle').textContent = `${v.year} · ${v.fuel_type.toUpperCase()} · ${fmt(v.current_mileage)} km`;
  if ($('dashHeroCategory')) $('dashHeroCategory').textContent = isTwoWheeler(v) ? 'TWO-WHEELER PROFILE' : 'PASSENGER VEHICLE PROFILE';

  // Profile Tab Hero Image
  if ($('profileVehicleImg')) {
    $('profileVehicleImg').src = vehImage;
    $('profileVehicleImg').alt = `${v.brand} ${v.model}`;
  }

  // Symptoms Tab Target Banner (Vehicle Photo beside problem calculations)
  if ($('symptomVehicleImg')) {
    $('symptomVehicleImg').src = vehImage;
    $('symptomVehicleImg').alt = `${v.brand} ${v.model}`;
  }
  if ($('symptomVehicleName')) $('symptomVehicleName').textContent = `${v.brand} ${v.model} (${v.year})`;
  if ($('symptomVehicleMeta')) $('symptomVehicleMeta').textContent = `Calculating symptoms and problem diagnostics specifically for this ${v.year} ${v.brand} ${v.model} (${v.fuel_type.toUpperCase()} at ${fmt(v.current_mileage)} km).`;

  // Profile meta details
  $('vName').textContent = `${v.brand} ${v.model}`;
  $('vMeta').textContent = `${v.year} · ${v.fuel_type.toUpperCase()}`;
  $('vKm').textContent = fmt(v.current_mileage);
  $('mileageForm').mileage.min = v.current_mileage;
  $('mileageForm').mileage.placeholder = `New reading (> ${fmt(v.current_mileage)} km)`;

  // Update clean overview tags
  if ($('dashVehicleTag')) $('dashVehicleTag').textContent = `${v.brand} ${v.model} (${v.year})`;
  if ($('dashOdoTag')) $('dashOdoTag').textContent = `${fmt(v.current_mileage)} km`;
  if ($('dashFuelTag')) $('dashFuelTag').textContent = v.fuel_type.charAt(0).toUpperCase() + v.fuel_type.slice(1);

  loadServices();
  loadDashboard();
  loadSymptomChips();
  loadPredictions();
  loadReminders();
  loadReport();
}

function renderAllVehicles() {
  const badge = $('vehicleCountBadge');
  if (badge) badge.textContent = `${vehicles.length} ${vehicles.length === 1 ? 'VEHICLE' : 'VEHICLES'}`;
  const list = $('allVehiclesList');
  if (!list) return;
  if (!vehicles.length) {
    list.innerHTML = '<p class="muted">No uploaded vehicles found. Click "+ Add Vehicle" above to register one.</p>';
    return;
  }
  list.innerHTML = vehicles.map(veh => {
    const isActive = veh.id === activeId;
    const vehImg = getVehicleImage(veh);
    return `
      <div class="vehicle-manage-card ${isActive ? 'active-vehicle' : ''}">
        <div class="vm-entry">
          <img src="${vehImg}" alt="${esc(veh.brand)} ${esc(veh.model)}" class="vm-thumb" onerror="this.onerror=null;this.src='images/vehicles/default_car.jpg';">
          <div class="vm-info">
            <div class="vm-title-row">
              <strong class="vm-name">${esc(veh.brand)} ${esc(veh.model)}</strong>
              ${isActive ? '<span class="status-badge status-upcoming">Active</span>' : ''}
            </div>
            <div class="vm-meta muted">
              ${veh.year} · ${esc(veh.fuel_type.toUpperCase())} · ${fmt(veh.current_mileage)} km · ID #${veh.id}
            </div>
          </div>
        </div>
        <div class="vm-actions">
          ${!isActive ? `<button type="button" class="btn-ghost btn-sm" onclick="switchToVehicle(${veh.id})">Switch To</button>` : ''}
          <button type="button" class="btn-danger-soft btn-sm" onclick="deleteSpecificVehicle(${veh.id}, '${esc(veh.brand)} ${esc(veh.model)}')">
            <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="3 6 5 6 21 6"></polyline><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"></path></svg>
            <span>Delete</span>
          </button>
        </div>
      </div>
    `;
  }).join('');
}

function showTab(tabName) {
  currentTab = tabName;
  document.querySelectorAll('.tab-btn').forEach(btn => {
    btn.classList.toggle('active', btn.dataset.tab === tabName);
  });
  document.querySelectorAll('.tab-panel').forEach(panel => {
    panel.classList.toggle('active', panel.id === `tab-${tabName}`);
  });
}

document.querySelectorAll('.tab-btn').forEach(btn => {
  btn.onclick = () => showTab(btn.dataset.tab);
});

// ---- vehicle form ----
let imageFetchTimeout = null;

function updateFormImagePreview() {
  const f = $('vehicleForm');
  if (!f) return;
  const customUrl = f.image_url?.value?.trim();
  const previewImg = $('formImagePreview');
  const caption = $('formImageCaption');
  if (!previewImg) return;

  const brand = f.brand?.value?.trim() || '';
  const model = f.model?.value?.trim() || '';
  const fuel = f.fuel_type?.value || 'petrol';
  const tempVeh = { brand, model, fuel_type: fuel };

  previewImg.onerror = () => {
    previewImg.src = isTwoWheeler(tempVeh) ? 'images/vehicles/cb_shine.jpg' : 'images/vehicles/default_car.jpg';
    if (caption) caption.textContent = 'Preview fallback active';
  };

  if (customUrl) {
    previewImg.src = customUrl;
    if (caption) caption.textContent = 'Custom photo applied';
    return;
  }

  // 1. Immediate local match for zero-lag response
  const localFallback = getVehicleImage(tempVeh);
  previewImg.src = localFallback;
  if (caption) {
    caption.textContent = (brand || model) ? 'Matching exact vehicle photo...' : 'Default preview';
  }

  // 2. Debounced query to Wikimedia / Wikipedia Automotive Engine
  if (imageFetchTimeout) clearTimeout(imageFetchTimeout);
  if (!brand && !model) return;

  imageFetchTimeout = setTimeout(async () => {
    if (f.image_url?.value?.trim()) return;
    const currentBrand = f.brand?.value?.trim() || '';
    const currentModel = f.model?.value?.trim() || '';
    if (!currentBrand && !currentModel) return;

    try {
      const data = await api(`/vehicle-image?brand=${encodeURIComponent(currentBrand)}&model=${encodeURIComponent(currentModel)}`);
      if (data?.url && !f.image_url?.value?.trim()) {
        previewImg.src = data.url;
        if (caption) {
          caption.textContent = '✨ Exact photo matched via Wikimedia Commons';
        }
      } else if (caption && (currentBrand || currentModel)) {
        caption.textContent = 'Auto-matched category profile';
      }
    } catch (e) {
      if (caption && (currentBrand || currentModel)) {
        caption.textContent = 'Auto-matched category profile';
      }
    }
  }, 350);
}

// ============================================================================
// PHOTO-BASED VEHICLE DETECTION & ODOMETER SCANNER
// ============================================================================
let currentVisionFile = null;

function resetVisionDetectionUI() {
  currentVisionFile = null;
  const input = $('visionPhotoInput');
  if (input) input.value = '';
  const odoInput = $('odometerPhotoFile');
  if (odoInput) odoInput.value = '';

  if ($('visionPreviewWrap')) $('visionPreviewWrap').hidden = true;
  if ($('visionDropzoneContent')) $('visionDropzoneContent').hidden = false;
  if ($('visionScanningOverlay')) $('visionScanningOverlay').hidden = true;
  if ($('visionResultsWrap')) $('visionResultsWrap').hidden = true;
  if ($('visionChipBanner')) $('visionChipBanner').hidden = true;
  if ($('visionCandidatesBox')) $('visionCandidatesBox').hidden = true;
  if ($('visionFallbackMsg')) $('visionFallbackMsg').hidden = true;
  if ($('yearRangeSelect')) $('yearRangeSelect').hidden = true;
  if ($('yearRangeHint')) $('yearRangeHint').hidden = true;
  if ($('odoScanStatus')) $('odoScanStatus').hidden = true;
  if ($('detectionSourceInput')) $('detectionSourceInput').value = 'manual';
  if ($('detectionConfidenceInput')) $('detectionConfidenceInput').value = '';

  document.querySelectorAll('.field-autofilled').forEach(el => {
    el.classList.remove('field-autofilled');
  });
}

function highlightAutofilledField(el) {
  if (!el) return;
  el.classList.add('field-autofilled');
  const removeHighlight = () => {
    el.classList.remove('field-autofilled');
    el.removeEventListener('input', removeHighlight);
    el.removeEventListener('focus', removeHighlight);
  };
  el.addEventListener('input', removeHighlight);
  el.addEventListener('focus', removeHighlight);
}

function applyDetectedVehicle(data) {
  if (!data) return;
  const f = $('vehicleForm');
  if (!f) return;

  if ($('detectionSourceInput')) $('detectionSourceInput').value = 'photo';
  if ($('detectionConfidenceInput')) $('detectionConfidenceInput').value = data.confidence != null ? data.confidence : '';

  // 1. Auto-fill brand & model
  if (data.brand) {
    f.brand.value = data.brand;
    highlightAutofilledField(f.brand);
  }
  if (data.model) {
    f.model.value = data.model;
    highlightAutofilledField(f.model);
  }

  // 2. Auto-fill fuel type if hinted or in fuel options
  if (data.fuel_hint && ['petrol', 'diesel', 'cng', 'ev'].includes(data.fuel_hint)) {
    f.fuel_type.value = data.fuel_hint;
    highlightAutofilledField(f.fuel_type);
  } else if (data.fuel_options && Array.isArray(data.fuel_options) && data.fuel_options.length === 1) {
    f.fuel_type.value = data.fuel_options[0];
    highlightAutofilledField(f.fuel_type);
  }

  // 3. Year suggestion / dropdown
  const yFrom = data.year_from || data.spec?.year_from;
  const yTo = data.year_to || data.spec?.year_to || new Date().getFullYear();
  const yearSelect = $('yearRangeSelect');
  const yearInput = $('vehicleYearInput');
  const yearHint = $('yearRangeHint');

  if (yFrom && yTo && yTo >= yFrom) {
    yearSelect.innerHTML = '';
    const defOpt = document.createElement('option');
    defOpt.value = '';
    defOpt.textContent = `Select exact year (${yFrom}–${yTo})...`;
    yearSelect.appendChild(defOpt);

    for (let y = yTo; y >= yFrom; y--) {
      const opt = document.createElement('option');
      opt.value = y;
      opt.textContent = `${y}`;
      yearSelect.appendChild(opt);
    }

    yearSelect.hidden = false;
    yearSelect.onchange = () => {
      if (yearSelect.value) {
        yearInput.value = yearSelect.value;
        highlightAutofilledField(yearInput);
      }
    };

    yearInput.value = yTo;
    highlightAutofilledField(yearInput);
    if (yearHint) {
      yearHint.textContent = `Generation: ${yFrom}–${yTo}`;
      yearHint.hidden = false;
    }
  } else if (yFrom) {
    yearInput.value = yFrom;
    highlightAutofilledField(yearInput);
  }

  // 4. Update preview photo & Wikimedia match
  updateFormImagePreview();

  // 5. Show detection chip
  const yrStr = (yFrom && yTo) ? ` (${yFrom}–${yTo})` : (yFrom ? ` (${yFrom})` : '');
  const pct = Math.round((data.confidence || 0) * 100);
  if ($('visionChipText')) {
    $('visionChipText').textContent = `Detected: ${data.brand} ${data.model}${yrStr} · ${pct}% confidence`;
  }
  if ($('visionResultsWrap')) $('visionResultsWrap').hidden = false;
  if ($('visionChipBanner')) $('visionChipBanner').hidden = false;
  if ($('visionCandidatesBox')) $('visionCandidatesBox').hidden = true;
  if ($('visionFallbackMsg')) $('visionFallbackMsg').hidden = true;
}

async function handleVisionUpload(file) {
  if (!file) return;
  if (!['image/jpeg', 'image/png', 'image/webp', 'image/jpg'].includes(file.type)) {
    if ($('visionFallbackText')) $('visionFallbackText').textContent = 'Please select a valid image file (JPEG, PNG, or WEBP).';
    if ($('visionFallbackMsg')) $('visionFallbackMsg').hidden = false;
    if ($('visionResultsWrap')) $('visionResultsWrap').hidden = false;
    return;
  }

  currentVisionFile = file;

  // Show thumbnail preview in dropzone
  const reader = new FileReader();
  reader.onload = (e) => {
    if ($('visionPhotoThumb')) $('visionPhotoThumb').src = e.target.result;
    if ($('visionDropzoneContent')) $('visionDropzoneContent').hidden = true;
    if ($('visionPreviewWrap')) $('visionPreviewWrap').hidden = false;
  };
  reader.readAsDataURL(file);

  // Show scanning animation
  if ($('visionScanningOverlay')) $('visionScanningOverlay').hidden = false;
  if ($('visionResultsWrap')) $('visionResultsWrap').hidden = true;
  if ($('visionChipBanner')) $('visionChipBanner').hidden = true;
  if ($('visionCandidatesBox')) $('visionCandidatesBox').hidden = true;
  if ($('visionFallbackMsg')) $('visionFallbackMsg').hidden = true;

  const formData = new FormData();
  formData.append('photo', file);

  try {
    const res = await fetch('/api/vehicles/identify', {
      method: 'POST',
      body: formData
    });

    if ($('visionScanningOverlay')) $('visionScanningOverlay').hidden = true;

    if (res.status === 429) {
      const errData = await res.json().catch(() => ({}));
      if ($('visionFallbackText')) $('visionFallbackText').textContent = errData.error || 'Rate limit reached (10 requests/hr). Manual entry remains available.';
      if ($('visionFallbackMsg')) $('visionFallbackMsg').hidden = false;
      if ($('visionResultsWrap')) $('visionResultsWrap').hidden = false;
      return;
    }

    if (!res.ok) {
      const errData = await res.json().catch(() => ({}));
      if ($('visionFallbackText')) $('visionFallbackText').textContent = errData.error || 'Could not identify this vehicle. Please enter details manually.';
      if ($('visionFallbackMsg')) $('visionFallbackMsg').hidden = false;
      if ($('visionResultsWrap')) $('visionResultsWrap').hidden = false;
      return;
    }

    const data = await res.json();

    if (!data || !data.detected || data.confidence < 0.50) {
      if ($('visionFallbackText')) $('visionFallbackText').textContent = data.message || "Couldn't identify this vehicle. Please enter details manually.";
      if ($('visionFallbackMsg')) $('visionFallbackMsg').hidden = false;
      if ($('visionResultsWrap')) $('visionResultsWrap').hidden = false;
      if ($('visionChipBanner')) $('visionChipBanner').hidden = true;
      if ($('visionCandidatesBox')) $('visionCandidatesBox').hidden = true;
      return;
    }

    if (data.confidence >= 0.80) {
      // High confidence: auto-fill immediately
      applyDetectedVehicle(data);
    } else {
      // Medium confidence (0.50 to 0.80): show top 3 candidate cards
      const candidates = [
        { brand: data.brand, model: data.model, confidence: data.confidence, spec: data.spec, year_from: data.year_from, year_to: data.year_to, fuel_hint: data.fuel_hint }
      ];
      if (Array.isArray(data.alternatives)) {
        for (const alt of data.alternatives.slice(0, 2)) {
          candidates.push({
            brand: alt.brand,
            model: alt.model,
            confidence: alt.confidence,
            spec: alt.spec,
            year_from: alt.spec?.year_from || null,
            year_to: alt.spec?.year_to || null,
            fuel_hint: alt.spec?.fuel_options?.[0] || null
          });
        }
      }

      const grid = $('visionCandidatesGrid');
      if (grid) {
        grid.innerHTML = '';
        candidates.forEach(cand => {
          const card = document.createElement('div');
          card.className = 'vision-candidate-card';
          const pct = Math.round((cand.confidence || 0) * 100);
          const yr = cand.year_from ? ` (${cand.year_from}${cand.year_to ? '–' + cand.year_to : ''})` : '';
          card.innerHTML = `
            <span class="vision-candidate-name">${esc(cand.brand)} ${esc(cand.model)}</span>
            <span class="vision-candidate-sub">${esc(cand.brand)}${yr}</span>
            <span class="vision-candidate-score">${pct}% match</span>
          `;
          card.onclick = () => {
            applyDetectedVehicle(cand);
          };
          grid.appendChild(card);
        });
      }

      if ($('visionResultsWrap')) $('visionResultsWrap').hidden = false;
      if ($('visionCandidatesBox')) $('visionCandidatesBox').hidden = false;
      if ($('visionChipBanner')) $('visionChipBanner').hidden = true;
      if ($('visionFallbackMsg')) $('visionFallbackMsg').hidden = true;
    }
  } catch (err) {
    console.error('Vision upload error:', err);
    if ($('visionScanningOverlay')) $('visionScanningOverlay').hidden = true;
    if ($('visionFallbackText')) $('visionFallbackText').textContent = 'Network error during photo identification. Please enter details manually.';
    if ($('visionFallbackMsg')) $('visionFallbackMsg').hidden = false;
    if ($('visionResultsWrap')) $('visionResultsWrap').hidden = false;
  }
}

async function handleOdometerScan(file) {
  if (!file) return;
  const statusEl = $('odoScanStatus');
  const btnText = $('odoScanBtnText');
  if (statusEl) {
    statusEl.textContent = 'Scanning odometer reading...';
    statusEl.hidden = false;
  }
  if (btnText) btnText.textContent = 'Scanning...';

  const formData = new FormData();
  formData.append('odometer_photo', file);

  try {
    const res = await fetch('/api/vehicles/read-odometer', {
      method: 'POST',
      body: formData
    });
    const data = await res.json();
    if (btnText) btnText.textContent = 'Scan Odometer';

    if (data.detected && data.mileage !== null) {
      const f = $('vehicleForm');
      const v = editingVehicle ? active() : null;
      if (v && data.mileage < v.current_mileage) {
        statusEl.textContent = `Scanned reading (${fmt(data.mileage)} km) is lower than previous record (${fmt(v.current_mileage)} km). Keeping previous reading.`;
        statusEl.style.color = '#92400e';
        statusEl.style.backgroundColor = '#fffbeb';
        return;
      }

      f.current_mileage.value = data.mileage;
      highlightAutofilledField(f.current_mileage);
      const pct = Math.round((data.confidence || 0) * 100);
      statusEl.textContent = `✨ Odometer detected: ${fmt(data.mileage)} km (${pct}% confidence)`;
      statusEl.style.color = '#065f46';
      statusEl.style.backgroundColor = '#ecfdf5';
    } else {
      const msg = data.error || data.message || 'Could not read odometer digits clearly. Please enter reading manually or snap a closer shot.';
      statusEl.textContent = msg;
      statusEl.style.color = '#92400e';
      statusEl.style.backgroundColor = '#fffbeb';
    }
  } catch (err) {
    if (btnText) btnText.textContent = 'Scan Odometer';
    if (statusEl) {
      statusEl.textContent = 'Odometer scan unavailable. Please type reading manually.';
      statusEl.style.color = '#92400e';
      statusEl.style.backgroundColor = '#fffbeb';
    }
  }
}

// Wire up dropzone events once DOM is loaded
function initVisionEvents() {
  const dropzone = $('visionDropzone');
  const fileInput = $('visionPhotoInput');
  const browseBtn = $('visionBrowseBtn');
  const removeBtn = $('visionRemovePhotoBtn');
  const chipClear = $('visionChipClear');
  const odoInput = $('odometerPhotoFile');

  if (dropzone && fileInput) {
    dropzone.onclick = (e) => {
      if (e.target === removeBtn || e.target.closest('#visionRemovePhotoBtn')) return;
      fileInput.click();
    };

    ['dragenter', 'dragover'].forEach(eventName => {
      dropzone.addEventListener(eventName, (e) => {
        e.preventDefault();
        e.stopPropagation();
        dropzone.classList.add('drag-over');
      });
    });

    ['dragleave', 'drop'].forEach(eventName => {
      dropzone.addEventListener(eventName, (e) => {
        e.preventDefault();
        e.stopPropagation();
        dropzone.classList.remove('drag-over');
      });
    });

    dropzone.addEventListener('drop', (e) => {
      const file = e.dataTransfer?.files?.[0];
      if (file) handleVisionUpload(file);
    });

    fileInput.onchange = (e) => {
      const file = e.target.files?.[0];
      if (file) handleVisionUpload(file);
    };
  }

  if (browseBtn && fileInput) {
    browseBtn.onclick = (e) => {
      e.stopPropagation();
      fileInput.click();
    };
  }

  if (removeBtn) {
    removeBtn.onclick = (e) => {
      e.stopPropagation();
      resetVisionDetectionUI();
    };
  }

  if (chipClear) {
    chipClear.onclick = () => {
      resetVisionDetectionUI();
    };
  }

  if (odoInput) {
    odoInput.onchange = (e) => {
      const file = e.target.files?.[0];
      if (file) handleOdometerScan(file);
    };
  }
}

// Call init once
setTimeout(initVisionEvents, 50);

function openVehicleForm(edit) {
  editingVehicle = edit;
  const f = $('vehicleForm'); f.reset();
  resetVisionDetectionUI();

  $('vehicleFormTitle').textContent = edit ? 'Edit vehicle' : 'Add vehicle';
  $('mileageField').hidden = false;
  f.current_mileage.required = true;
  if ($('vehicleCatalogAlert')) $('vehicleCatalogAlert').style.display = 'none';

  const visionSec = $('visionScanSection');
  if (visionSec) {
    visionSec.style.display = edit ? 'none' : 'block';
  }

  if (edit) {
    const v = active();
    f.brand.value = v.brand;
    f.model.value = v.model;
    f.year.value = v.year;
    f.fuel_type.value = v.fuel_type;
    f.current_mileage.value = v.current_mileage;
    if (f.image_url) f.image_url.value = v.image_url || '';
    if ($('isCustomVehicle')) $('isCustomVehicle').checked = !!v.is_custom;
  } else {
    if (f.image_url) f.image_url.value = '';
    if ($('isCustomVehicle')) $('isCustomVehicle').checked = false;
  }
  updateFormImagePreview();
  $('vehicleFormSection').hidden = false;
  $('emptyState').hidden = true;
}
function closeVehicleForm() {
  if ($('vehicleCatalogAlert')) $('vehicleCatalogAlert').style.display = 'none';
  resetVisionDetectionUI();
  $('vehicleFormSection').hidden = true;
  render();
}

$('addVehicleBtn').onclick = () => openVehicleForm(false);
$('editVehicleBtn').onclick = () => openVehicleForm(true);
$('cancelVehicle').onclick = closeVehicleForm;
$('vehicleSelect').onchange = (e) => { activeId = Number(e.target.value); say(''); render(); };

// Live preview listeners for vehicle form
const vf = $('vehicleForm');
if (vf) {
  ['input', 'change', 'keyup'].forEach(ev => {
    vf.brand?.addEventListener(ev, updateFormImagePreview);
    vf.model?.addEventListener(ev, updateFormImagePreview);
    vf.fuel_type?.addEventListener(ev, updateFormImagePreview);
    vf.image_url?.addEventListener(ev, updateFormImagePreview);
  });
}

$('vehicleImageFile')?.addEventListener('change', (e) => {
  const file = e.target.files?.[0];
  if (!file) return;
  const reader = new FileReader();
  reader.onload = (re) => {
    if (vf.image_url) vf.image_url.value = re.target.result;
    updateFormImagePreview();
  };
  reader.readAsDataURL(file);
});

$('vehicleForm').onsubmit = async (e) => {
  e.preventDefault();
  const f = e.target;
  const body = {
    brand: f.brand.value,
    model: f.model.value,
    year: Number(f.year.value),
    fuel_type: f.fuel_type.value,
    current_mileage: Number(f.current_mileage.value),
    image_url: f.image_url ? (f.image_url.value.trim() || null) : null,
    is_custom: $('isCustomVehicle')?.checked ? 1 : 0,
    detection_source: $('detectionSourceInput')?.value || 'manual',
    detection_confidence: $('detectionConfidenceInput')?.value ? Number($('detectionConfidenceInput').value) : null
  };
  try {
    let saved;
    if (editingVehicle) saved = await api(`/vehicles/${activeId}`, 'PUT', body);
    else saved = await api('/vehicles', 'POST', body);
    if ($('vehicleCatalogAlert')) $('vehicleCatalogAlert').style.display = 'none';
    resetVisionDetectionUI();
    $('vehicleFormSection').hidden = true;
    await loadVehicles(saved.id);
    say('Vehicle saved', 'ok');
  } catch (err) {
    if ($('vehicleCatalogAlert')) {
      $('vehicleCatalogAlert').textContent = err.message;
      $('vehicleCatalogAlert').style.display = 'block';
    }
    say(err.message, 'error');
  }
};


async function deleteCurrentVehicle() {
  const v = active();
  if (!v) return;
  if (!confirm(`Delete vehicle "${v.brand} ${v.model}" and all its history?`)) return;
  try {
    await api(`/vehicles/${v.id}`, 'DELETE');
    activeId = null;
    await loadVehicles();
    say(`Vehicle "${v.brand} ${v.model}" deleted.`, 'ok');
  } catch (err) {
    say(err.message, 'error');
  }
}

$('deleteVehicleBtn').onclick = deleteCurrentVehicle;
if ($('headerDeleteVehicleBtn')) {
  $('headerDeleteVehicleBtn').onclick = deleteCurrentVehicle;
}

window.switchToVehicle = (id) => {
  activeId = id;
  say('');
  render();
};

window.deleteSpecificVehicle = async (id, name) => {
  if (!confirm(`Permanently delete "${name}" and all its recorded services, symptoms, and reminders?`)) return;
  try {
    await api(`/vehicles/${id}`, 'DELETE');
    if (activeId === id) activeId = null;
    await loadVehicles();
    say(`Vehicle "${name}" deleted.`, 'ok');
  } catch (err) {
    say(err.message, 'error');
  }
};

// ---- mileage ----
$('mileageForm').onsubmit = async (e) => {
  e.preventDefault();
  const val = Number(e.target.mileage.value);
  const v = active();
  if (v && val < v.current_mileage) {
    say(`New reading (${fmt(val)} km) cannot be lower than current reading (${fmt(v.current_mileage)} km).`, 'error');
    return;
  }
  if (v && val === v.current_mileage) {
    say(`Odometer reading is already at ${fmt(val)} km.`, 'error');
    return;
  }
  try {
    await api(`/vehicles/${activeId}/mileage`, 'POST', { mileage: val });
    e.target.reset(); await loadVehicles(activeId); say('Mileage updated!', 'ok');
  } catch (err) { say(err.message, 'error'); }
};

// ---- services ----
async function loadServices() {
  const v = active();
  const list = await api(`/vehicles/${v.id}/services`);
  $('noServices').hidden = list.length > 0;
  $('timeline').innerHTML = list.map((s) => `
    <li>
      <div><span class="t">${s.type}</span> — ${s.date}</div>
      <div class="m">${fmt(s.mileage)} km${s.cost != null ? ` · ₹${fmt(s.cost)}` : ''}${s.notes ? ` · ${esc(s.notes)}` : ''}</div>
      <div class="actions">
        <button class="ghost" data-edit="${s.id}">Edit</button>
        <button class="danger" data-del="${s.id}">Delete</button>
      </div>
    </li>`).join('');
  $('timeline')._data = list;
}

$('serviceForm').onsubmit = async (e) => {
  e.preventDefault();
  const f = e.target;
  const body = { type: f.type.value, date: f.date.value, mileage: Number(f.mileage.value),
    cost: f.cost.value === '' ? null : Number(f.cost.value), notes: f.notes.value };
  try {
    if (editingServiceId) await api(`/vehicles/${activeId}/services/${editingServiceId}`, 'PUT', body);
    else await api(`/vehicles/${activeId}/services`, 'POST', body);
    say(editingServiceId ? 'Service updated' : 'Service added', 'ok');
    editingServiceId = null; f.reset(); $('serviceSubmitBtn').textContent = 'Add service';
    await loadServices();
    await loadDashboard();
    await loadPredictions();
    await loadReminders();
    await loadReport();
  } catch (err) { say(err.message, 'error'); }
};

$('timeline').onclick = async (e) => {
  const del = e.target.dataset.del, edit = e.target.dataset.edit;
  if (del) {
    await api(`/vehicles/${activeId}/services/${del}`, 'DELETE');
    say('Service deleted', 'ok');
    await loadServices();
    await loadDashboard();
    await loadPredictions();
    await loadReminders();
    await loadReport();
  } else if (edit) {
    const s = $('timeline')._data.find((x) => x.id == edit), f = $('serviceForm');
    f.type.value = s.type; f.date.value = s.date; f.mileage.value = s.mileage; f.cost.value = s.cost ?? ''; f.notes.value = s.notes ?? '';
    editingServiceId = s.id; $('serviceSubmitBtn').textContent = 'Save changes';
    f.scrollIntoView({ behavior: 'smooth' });
    showTab('services');
  }
};

// ---- symptom chips ----
const SYMPTOM_CHIPS = [
  'unusual engine noise', 'engine knocking', 'rough idle', 'reduced power',
  'mileage decreased', 'check engine light', 'excessive exhaust smoke',
  'engine overheating', 'oil leak', 'brake feels weak', 'brake squealing',
  'brake grinding', 'spongy brake pedal', 'hard to start', 'clicking when starting',
  'battery warning light', 'gear shifting hard', 'gear slipping',
  'steering vibration', 'car pulls to one side', 'clunking over bumps',
  'uneven tyre wear', 'ac not cooling', 'vibration at high speed', 'burning smell',
  'fluid leak'
];

function loadSymptomChips() {
  const container = $('symptomChips');
  const textarea = $('symptomForm').symptoms;
  container.innerHTML = SYMPTOM_CHIPS.map(s => 
    `<button type="button" class="chip" data-symptom="${esc(s)}">${esc(s)}</button>`
  ).join('');
  container.querySelectorAll('.chip').forEach(chip => {
    chip.onclick = () => {
      const existing = textarea.value;
      const symptom = chip.dataset.symptom;
      if (!existing.includes(symptom)) {
        textarea.value = existing ? existing + ', ' + symptom : symptom;
      }
      chip.classList.toggle('selected');
    };
  });
}

// ---- symptoms ----
$('symptomForm').onsubmit = async (e) => {
  e.preventDefault();
  const text = $('symptomForm').symptoms.value.trim();
  if (!text) { say('Enter symptoms first', 'error'); return; }
  try {
    const result = await api(`/vehicles/${activeId}/symptoms`, 'POST', { text });
    renderSymptomResults(result);
    $('symptomResults').hidden = false;
    $('symptomResults').scrollIntoView({ behavior: 'smooth' });
    await loadDashboard();
    await loadReport();
    await loadPredictions();
    await loadReminders();
    say('Symptom check completed and recorded.', 'ok');
  } catch (err) { say(err.message, 'error'); }
};

function renderSymptomResults(result) {
  const safetyBanner = $('safetyBanner');
  if (result.safetyBanner) {
    safetyBanner.textContent = result.safetyBanner;
    safetyBanner.hidden = false;
  } else {
    safetyBanner.hidden = true;
  }

  const list = $('diagnosisList');
  if (!result.analysis || result.analysis.length === 0) {
    list.innerHTML = '<p class="muted">No matching causes found. Try describing specific vehicle symptoms.</p>';
    return;
  }
  list.innerHTML = result.analysis.map(d => `
    <div class="diagnosis-card urgency-${d.urgency.toLowerCase()}">
      <div class="diag-header">
        <span class="diag-cause">${esc(d.cause)}</span>
        <span class="urgency-badge ${d.urgency.toLowerCase()}">${d.urgency}</span>
      </div>
      <div class="diag-meta">
        ${d.symptom ? `<span><strong>Symptom:</strong> ${esc(d.symptom)}</span>` : ''}
        <span><strong>Component:</strong> ${esc(d.component.replace(/_/g, ' '))}</span>
        <span><strong>Confidence:</strong> ${d.confidence}%</span>
        <span><strong>Est. Repair Cost:</strong> ₹${fmt(d.costMin)} – ₹${fmt(d.costMax)} (est.)</span>
      </div>
      ${d.action ? `<div class="diag-action"><strong>Recommended Action:</strong> ${esc(d.action)}</div>` : ''}
      <div class="diag-explanation">${esc(d.explanation)}</div>
    </div>
  `).join('');
}

// ---- dashboard ----
async function loadDashboard() {
  try {
    const health = await api(`/vehicles/${activeId}/health`);
    renderHealthScore(health);
    renderComponentBars(health.breakdown?.components || {});
    renderUpcomingMaintenance(health);
  } catch (e) { console.error(e); }
}

function renderHealthScore(health) {
  const score = health.score;
  const band = health.band;
  const completeness = health.completeness || { overall: 'none', confidence: 'None', sufficientCount: 0, totalCount: 0 };
  
  // Rule 2: If completeness is "none", show empty gauge and CTA button
  if (score === null || health.status === 'insufficient_data') {
    $('healthScore').textContent = '--';
    $('healthBand').textContent = 'No Data';
    $('healthBand').className = 'score-band nodata';

    if ($('dashHeroScore')) $('dashHeroScore').textContent = '--';
    if ($('dashHeroBand')) {
      $('dashHeroBand').textContent = 'No Data';
      $('dashHeroBand').className = 'hero-health-grade nodata';
    }

    try {
      const ctx = $('healthGauge').getContext('2d');
      if (healthGaugeChart) healthGaugeChart.destroy();
      if (typeof Chart !== 'undefined') {
        healthGaugeChart = new Chart(ctx, {
          type: 'doughnut',
          data: {
            datasets: [{
              data: [0, 100],
              backgroundColor: ['#3b82f6', 'rgba(203, 213, 225, 0.35)'],
              borderWidth: 0,
              borderRadius: 6
            }]
          },
          options: {
            circumference: 180,
            rotation: -90,
            cutout: '76%',
            plugins: { legend: { display: false }, tooltip: { enabled: false } }
          }
        });
      }
    } catch (e) {}

    $('scoreFactors').innerHTML = `
      <div class="empty-gauge-cta">
        <p class="empty-gauge-text"><strong>Not enough data yet</strong></p>
        <p class="muted" style="font-size:12px; margin-bottom:12px;">Health scores require verified service records or symptom data.</p>
        <button type="button" class="btn-primary btn-sm" onclick="showTab('services')">
          <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><line x1="12" y1="5" x2="12" y2="19"></line><line x1="5" y1="12" x2="19" y2="12"></line></svg>
          <span>Add your first service record</span>
        </button>
      </div>
    `;
    return;
  }

  // Real score display
  $('healthScore').textContent = score;
  $('healthBand').textContent = band;
  $('healthBand').className = `score-band ${band.toLowerCase()}`;

  if ($('dashHeroScore')) $('dashHeroScore').textContent = score;
  if ($('dashHeroBand')) {
    $('dashHeroBand').textContent = band;
    $('dashHeroBand').className = `hero-health-grade ${band.toLowerCase()}`;
  }

  try {
    const ctx = $('healthGauge').getContext('2d');
    if (healthGaugeChart) healthGaugeChart.destroy();
    if (typeof Chart !== 'undefined') {
      healthGaugeChart = new Chart(ctx, {
        type: 'doughnut',
        data: {
          datasets: [{
            data: [score, Math.max(0, 100 - score)],
            backgroundColor: [getBandColor(band), 'rgba(203, 213, 225, 0.45)'],
            borderWidth: 0,
            borderRadius: 6
          }]
        },
        options: {
          circumference: 180,
          rotation: -90,
          cutout: '76%',
          plugins: { legend: { display: false }, tooltip: { enabled: false } }
        }
      });
    }
  } catch (e) {
    const ctx = $('healthGauge').getContext('2d');
    ctx.font = '48px system-ui';
    ctx.fillStyle = getBandColor(band);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(score + '/100', 100, 100);
  }

  // Confidence chip + Factors
  let confidenceHtml = '';
  if (completeness.overall === 'partial') {
    confidenceHtml = `<div style="margin-bottom:10px;"><span class="confidence-chip ${completeness.confidence.toLowerCase()}">Based on limited data (${completeness.sufficientCount} of ${completeness.totalCount} components) · ${completeness.confidence} Confidence</span></div>`;
  } else if (completeness.overall === 'sufficient') {
    confidenceHtml = `<div style="margin-bottom:10px;"><span class="confidence-chip high">Verified Data · High Confidence</span></div>`;
  }

  const factors = health.factors || [];
  $('scoreFactors').innerHTML = `
    ${confidenceHtml}
    <h4>Health Factors &amp; Insights</h4>
    ${factors.length ? `<ul>${factors.slice(0,5).map(f => `<li>${f.deduction > 0 ? `<span class="deduct-pill">−${f.deduction} pts</span>` : `<span class="status-badge status-upcoming">Notice</span>`} <span>${esc(f.reason)}</span></li>`).join('')}</ul>` : '<p class="muted">All verified components are currently in healthy condition.</p>'}
  `;
}

function getBandColor(band) {
  return band === 'Good' ? '#10b981' : band === 'Fair' ? '#f59e0b' : '#ef4444';
}

function renderComponentBars(components, componentMeta = {}) {
  const container = $('componentBars');
  const entries = Object.entries(components);
  if (!entries.length) { container.innerHTML = '<p class="muted">No component subsystems mapped for this vehicle.</p>'; return; }
  
  container.innerHTML = entries.map(([comp, score]) => {
    const meta = componentMeta[comp] || {};
    const compName = meta.name || formatComponentName(comp);
    const hasData = meta.hasData && score !== null;

    if (!hasData) {
      return `
        <div class="comp-bar nodata">
          <div class="comp-meta-row">
            <span class="comp-name">${esc(compName)}</span>
            <span class="comp-score font-mono muted">No data</span>
          </div>
          <div class="bar-track">
            <div class="bar-fill nodata" style="width:0%; background-color:#94a3b8;"></div>
          </div>
          <div class="comp-status-row">
            <span class="status-chip-label">Condition</span>
            <span class="status-chip-val muted">No data</span>
          </div>
        </div>
      `;
    }

    const color = getScoreColor(score);
    const statusLabel = score >= 85 ? 'Good' : score >= 70 ? 'Fair' : score >= 50 ? 'Inspect' : 'Action Needed';
    return `
      <div class="comp-bar">
        <div class="comp-meta-row">
          <span class="comp-name">${esc(compName)}</span>
          <span class="comp-score font-mono" style="color:${color}">
            ${score}/100
          </span>
        </div>
        <div class="bar-track">
          <div class="bar-fill" style="width:${score}%;background-color:${color};color:${color}"></div>
        </div>
        <div class="comp-status-row">
          <span class="status-chip-label">Condition</span>
          <span class="status-chip-val" style="color:${color}">${statusLabel}</span>
        </div>
      </div>
    `;
  }).join('');
}

function getScoreColor(score) {
  if (score === null || score === undefined) return '#94a3b8';
  return score >= 80 ? '#10b981' : score >= 65 ? '#0284c7' : score >= 50 ? '#f59e0b' : '#ef4444';
}

async function renderUpcomingMaintenance(health) {
  try {
    const preds = await api(`/vehicles/${activeId}/predictions`);
    if ($('dashUsageTag')) {
      const usage = health.usageRate;
      if (usage && usage.isAvailable && usage.rate) {
        $('dashUsageTag').textContent = `~${fmt(usage.rate)} km/mo`;
        $('dashUsageTag').title = usage.explanation;
      } else {
        $('dashUsageTag').textContent = 'Not enough mileage history';
        $('dashUsageTag').title = 'Requires at least 2 dated odometer readings recorded at least 14 days apart';
      }
    }
    
    const overdue = preds.filter(p => p.isOverdue || p.urgency === 'Immediate' || p.status === 'Inspect now').slice(0, 4);
    const verifiedUpcoming = preds.filter(p => !p.isOverdue && p.historyAvailable && p.status !== 'Unknown' && p.urgency !== 'Immediate').slice(0, 4);
    const unrecorded = preds.filter(p => !p.historyAvailable).slice(0, 3);
    const container = $('upcomingList');
    container.innerHTML = `
      ${overdue.length ? `<h4 class="overdue-title">Immediate Attention &amp; Overdue</h4><ul>${overdue.map(p => `<li class="overdue">${esc(formatComponentName(p.component))} — ${esc(p.earliestDeadline?.deadlineDisplay || p.dueDisplay)} <span class="status-badge status-${p.status.toLowerCase().replace(/\s+/g, '-')}">${esc(p.statusDisplay || p.status)}</span> <span class="urgency-${p.urgency.toLowerCase()}">${p.urgency}</span></li>`).join('')}</ul>` : ''}
      ${verifiedUpcoming.length ? `<h4>Upcoming / Due Soon</h4><ul>${verifiedUpcoming.map(p => `<li>${esc(formatComponentName(p.component))} — ${esc(p.earliestDeadline?.deadlineDisplay || p.dueDisplay)} <span class="status-badge status-${p.status.toLowerCase().replace(/\s+/g, '-')}">${esc(p.statusDisplay || p.status)}</span> <span class="urgency-${p.urgency.toLowerCase()}">${p.urgency}</span></li>`).join('')}</ul>` : ''}
      ${unrecorded.length ? `<h4>Guidelines (No Service Recorded)</h4><ul>${unrecorded.map(p => `<li>${esc(formatComponentName(p.component))} — ${esc(p.guidelineHint || 'Typically every 10,000 km')} <span class="status-badge status-unknown">Guideline</span></li>`).join('')}</ul>` : ''}
      ${!overdue.length && !verifiedUpcoming.length && !unrecorded.length ? '<p class="muted">All caught up!</p>' : ''}
    `;
    
    // Alerts
    const alerts = $('alertsList');
    const alertItems = [];
    if (health.hasSafetyAlert && health.safetyWarning) {
      alertItems.push(`<div class="alert urgency-high" style="background:#fff1f2; border:1px solid #ef4444; color:#7A1F1F;"><strong>CRITICAL SAFETY HAZARD:</strong> ${esc(health.safetyWarning)}</div>`);
    }
    const criticalAlerts = preds.filter(p => p.isOverdue || (p.historyAvailable && p.riskLevel === 'High') || p.urgency === 'Immediate');
    for (const p of criticalAlerts) {
      alertItems.push(`<div class="alert urgency-${p.urgency.toLowerCase()}">${esc(formatComponentName(p.component))}: ${esc(p.statusDisplay || p.status)} · ${p.riskLevel || 'Verified'} risk ${p.isOverdue ? `(${fmt(p.kmOverdue)} km overdue)` : ''}</div>`);
    }
    alerts.innerHTML = alertItems.length ? alertItems.join('') : '<p class="muted">No critical alerts</p>';
  } catch (e) { console.error(e); }
}

// ---- predictions ----
async function loadPredictions() {
  try {
    const preds = await api(`/vehicles/${activeId}/predictions`);
    const container = $('predictionsList');
    if (!preds.length) {
      container.innerHTML = `
        <div class="empty-tab-state">
          <h3>No Maintenance Rules</h3>
          <p class="muted">No scheduled maintenance rules mapped for this vehicle fuel type.</p>
        </div>
      `;
      return;
    }

    const unrecordedCount = preds.filter(p => !p.historyAvailable).length;
    const bannerHtml = unrecordedCount > 0 ? `
      <div class="pred-history-banner" style="grid-column: 1 / -1; display:flex; justify-content:space-between; align-items:center; gap:16px; margin-bottom:12px;">
        <div>
          <strong style="color:var(--primary); font-size:14px; display:flex; align-items:center; gap:6px;">
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="10"></circle><line x1="12" y1="16" x2="12" y2="12"></line><line x1="12" y1="8" x2="12.01" y2="8"></line></svg>
            Service History Notice
          </strong>
          <p class="muted" style="font-size:12px; margin:4px 0 0 0;">
            ${unrecordedCount} component${unrecordedCount > 1 ? 's have' : ' has'} no recorded service history. Showing general manufacturer guidelines instead of predictions.
          </p>
        </div>
        <button type="button" class="btn-primary-soft btn-sm" onclick="showTab('services')" style="white-space:nowrap;">
          + Log a service
        </button>
      </div>
    ` : '';

    container.innerHTML = bannerHtml + preds.map(p => `
      <div class="prediction-card risk-${(p.riskLevel || 'unverified').toLowerCase()} ${!p.historyAvailable ? 'unverified-card' : ''}">
        <div class="pred-header">
          <h4>${esc(formatComponentName(p.component))}</h4>
          <div>
            <span class="status-badge status-${(p.status || 'unknown').toLowerCase().replace(/\s+/g, '-')}">${esc(p.statusDisplay || p.status)}</span>
            <span class="risk-badge ${(p.riskLevel || 'unverified').toLowerCase()}">${esc(p.riskLevel || 'Unverified')}</span>
          </div>
        </div>
        <div class="pred-grid">
          <div><strong>Last service:</strong> ${esc(p.lastServiceDisplay)}</div>
          <div><strong>Km since:</strong> ${p.kmSinceService != null ? fmt(p.kmSinceService)+' km' : 'Unknown'}</div>
          <div><strong>Scheduled due:</strong> ${p.historyAvailable ? esc(p.dueDisplay) : `${esc(p.guidelineHint || 'Typically every 10,000 km')} <span class="guideline-badge">Guideline</span>`}</div>
          <div><strong>Earliest deadline:</strong> ${esc(p.earliestDeadline?.deadlineDisplay || 'Unknown')}</div>
          <div><strong>Overdue:</strong> ${p.historyAvailable ? (p.isOverdue ? 'Yes ('+fmt(p.kmOverdue)+' km)' : 'No') : 'Unknown'}</div>
          <div><strong>Est. cost:</strong> ${esc(p.costFormatted || 'Obtain quotation')}</div>
        </div>
        ${p.earliestDeadline?.explanation ? `<div class="pred-explanation muted" style="font-size:12px;margin-top:6px;">ℹ️ ${esc(p.earliestDeadline.explanation)}</div>` : ''}
        <div class="pred-urgency">Urgency: <span class="urgency-${p.urgency.toLowerCase()}">${p.urgency}</span></div>
      </div>
    `).join('');
  } catch (e) { console.error(e); }
}

// ---- reminders ----
async function loadReminders() {
  try {
    const reminders = await api(`/vehicles/${activeId}/reminders`);
    const container = $('remindersList');
    if (!reminders.length) {
      container.innerHTML = `
        <div class="empty-tab-state" style="grid-column: 1 / -1;">
          <div style="width:48px; height:48px; border-radius:50%; background:rgba(37, 99, 235, 0.1); color:var(--primary); display:flex; align-items:center; justify-content:center; margin:0 auto 12px;">
            <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9"></path><path d="M13.73 21a2 2 0 0 1-3.46 0"></path></svg>
          </div>
          <h3>No Active Reminders</h3>
          <p class="muted" style="margin-bottom:16px;">All scheduled maintenance tasks and annual document renewals are up to date.</p>
          <button type="button" class="btn-primary-soft btn-sm" onclick="showTab('services')">Add Service Record</button>
        </div>
      `;
      return;
    }
    container.innerHTML = reminders.map(r => `
      <div class="reminder-card">
        <div>
          <div style="display:flex;align-items:center;gap:8px;margin-bottom:4px;">
            <strong>${esc(r.label || r.type.replace(/_/g, ' '))}</strong>
            <span class="status-badge" style="${r.category === 'document' ? 'background:rgba(59,130,246,0.18);color:#60a5fa;' : ''}">
              ${esc(r.categoryLabel || (r.category === 'document' ? 'Document Renewal' : 'Scheduled Maintenance'))}
            </span>
          </div>
          <div class="muted">${esc(r.dueDisplay || (r.due_date === 'Before next drive' ? `Due: Before next drive | Current Odometer: ${r.due_mileage ? fmt(r.due_mileage)+' km' : 'Recorded'}` : (`Due: ${r.due_mileage ? fmt(r.due_mileage)+' km' : ''} ${r.due_date ? 'by '+r.due_date : ''}`.trim() || 'Due: Date unknown | Awaiting service history')))}</div>
          ${r.explanation ? `<div class="muted" style="font-size:12px;margin-top:2px;">${esc(r.explanation)}</div>` : ''}
        </div>
        <div class="reminder-actions">
          <button class="btn-ghost" onclick="dismissReminder(${r.id}, ${!!r.isCritical})">Snooze</button>
          <button class="btn-primary" onclick="completeReminder(${r.id}, ${!!r.isCritical})">Done</button>
        </div>
      </div>
    `).join('');
  } catch (e) { console.error(e); }
}

window.dismissReminder = async (id, isCritical) => {
  if (isCritical) {
    if (!confirm("⚠️ Notice: Critical safety alerts can only be snoozed temporarily for 24 hours. Physical workshop inspection is required before driving. Proceed with 24-hour snooze?")) {
      return;
    }
  }
  await api(`/reminders/${id}/dismiss`, 'POST');
  loadReminders();
};

window.completeReminder = async (id, isCritical) => {
  let confirmed = false;
  if (isCritical) {
    confirmed = confirm("⚠️ Inspection Confirmation Required:\nHas this vehicle undergone a professional physical inspection or repair for this critical safety component by a qualified automotive technician?");
    if (!confirmed) {
      alert("Critical safety reminders cannot be marked as resolved without confirming professional physical inspection or repair.");
      return;
    }
  }
  try {
    await api(`/reminders/${id}/complete`, 'POST', { confirmed });
    loadReminders();
  } catch (err) {
    alert(err.message || 'Failed to complete reminder');
  }
};

// ---- report ----
async function loadReport() {
  try {
    const report = await api(`/vehicles/${activeId}/report`);
    renderReport(report);
  } catch (e) { console.error(e); }
}

$('refreshReport').onclick = loadReport;
$('printReport').onclick = () => window.print();

function renderReport(r) {
  // Rule 5: If report is not available yet, show checklist of missing inputs
  if (!r.reportAvailable) {
    $('reportContent').innerHTML = `
      <div class="report-unavailable-card" style="text-align:center; padding:48px 24px; max-width:640px; margin:0 auto;">
        <div style="width:64px; height:64px; border-radius:50%; background:rgba(37, 99, 235, 0.1); color:var(--primary); display:flex; align-items:center; justify-content:center; margin:0 auto 20px;">
          <svg width="32" height="32" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"></path><polyline points="14 2 14 8 20 8"></polyline><line x1="16" y1="13" x2="8" y2="13"></line><line x1="16" y1="17" x2="8" y2="17"></line><polyline points="10 9 9 9 8 9"></polyline></svg>
        </div>
        <h2 style="font-size:22px; font-weight:700; margin-bottom:8px; color:var(--text-main);">Vehicle Health Report Not Available Yet</h2>
        <p class="muted" style="font-size:14px; line-height:1.6; margin-bottom:24px;">
          To preserve genuine data integrity, diagnostic reports require real vehicle inputs rather than fabricated estimates. Complete the following to unlock your report:
        </p>
        <div style="text-align:left; background:rgba(248, 250, 252, 0.85); border:1px solid var(--border-subtle); border-radius:12px; padding:20px; margin-bottom:24px;">
          ${(r.missingInputs || []).map(m => `
            <div style="display:flex; align-items:flex-start; gap:12px; margin-bottom:12px;">
              <span style="color:#d97706; font-size:16px; margin-top:2px;">◻</span>
              <div>
                <strong style="font-size:14px; color:var(--text-main);">${esc(m.title)}</strong>
                <p class="muted" style="font-size:12px; margin:2px 0 0 0;">${esc(m.desc)}</p>
              </div>
            </div>
          `).join('')}
        </div>
        <button type="button" class="btn-primary" onclick="showTab('services')">
          <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><line x1="12" y1="5" x2="12" y2="19"></line><line x1="5" y1="12" x2="19" y2="12"></line></svg>
          <span>Add a Service Record</span>
        </button>
      </div>
    `;
    return;
  }

  const v = r.vehicle;
  const h = r.health;
  const preds = r.predictions;
  const reminds = r.reminders;
  const services = r.recentServices;
  const symptoms = r.recentSymptoms;
  const usage = h.usageRate;
  const comp = r.completeness || h.completeness || { confidence: 'Medium', counts: {} };

  const docReminders = reminds.filter(rm => rm.category === 'document');
  const maintReminders = reminds.filter(rm => rm.category !== 'document');

  $('reportContent').innerHTML = `
    <div class="report-header">
      <h2>Vehicle Health Report</h2>
      <p><strong>${esc(normalizeWords(v.brand))} ${esc(normalizeWords(v.model))}</strong> (${v.year}) · ${esc(v.fuel_type.toUpperCase())} · Current Odometer: <strong>${fmt(v.current_mileage)} km</strong></p>
      <p class="muted">Report Generated: ${new Date(r.generatedAt).toLocaleString()} · Data Source: ${esc(r.dataSource || 'User-entered service history and mileage')}</p>
      <div style="margin-top:8px;">
        <span class="confidence-pill ${(comp.confidence || 'medium').toLowerCase()}">Data Confidence: ${esc(comp.confidence || 'Medium')}</span>
        <span class="muted" style="font-size:12px; margin-left:8px;">Based on ${comp.counts?.services ?? services.length} service records, ${comp.counts?.symptoms ?? symptoms.length} symptom reports, ${comp.counts?.mileageLogs ?? 1} mileage logs</span>
        ${comp.confidenceExplanation ? `<div class="muted" style="font-size:12px; margin-top:4px;">${esc(comp.confidenceExplanation)}</div>` : ''}
      </div>
    </div>

    ${r.catalogWarning ? `
      <div class="alert urgency-medium" style="background:rgba(245, 158, 11, 0.15); border:1px solid #f59e0b; color:#d97706; border-radius:10px; padding:12px 16px; margin-bottom:18px;">
        <strong>⚠️ Vehicle Data Notice:</strong> ${esc(r.catalogWarning)}
      </div>
    ` : ''}

    ${h.hasSafetyAlert ? `
      <div class="report-section safety-alert-card">
        <div style="display:flex; align-items:center; gap:10px; font-weight:700; font-size:15px; color:#991b1b; margin-bottom:8px;">
          <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><path d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z"></path><line x1="12" y1="9" x2="12" y2="13"></line><line x1="12" y1="17" x2="12.01" y2="17"></line></svg>
          <span>CRITICAL SAFETY WARNING — ACTION REQUIRED IMMEDIATELY</span>
        </div>
        <p style="font-size:14px; margin:0 0 8px 0; line-height:1.5; font-weight:600; color:#7A1F1F;">${esc(h.safetyWarning || 'Active critical safety hazard detected.')}</p>
        ${h.probableCauses && h.probableCauses.length ? `
          <div style="margin-top:6px;">
            <strong style="color:#7A1F1F; font-size:13px;">Probable causes (unconfirmed):</strong>
            <ul style="color:#7A1F1F; font-size:13px; margin:4px 0 0 18px; line-height:1.4;">
              ${h.probableCauses.map(c => `<li>${esc(c)}</li>`).join('')}
            </ul>
          </div>
        ` : ''}
      </div>
    ` : ''}

    <div class="report-section">
      <div style="display:flex; justify-content:space-between; align-items:flex-start; flex-wrap:wrap; gap:12px;">
        <div>
          <h3>Vehicle Health Score: ${h.score !== null ? `<span style="color:${getScoreColor(h.score)}">${h.score}/100 (${esc(h.band)})</span>` : '<span class="muted font-mono">No data</span>'}</h3>
          <p class="muted" style="margin-top:4px; font-size:13px;">Scoring Formula: Service Compliance (30%) + Component Wear (30%) + Symptom Severity (25%) + Vehicle Age/Mileage (15%)</p>
          <p class="muted" style="margin-top:2px; font-size:12px;"><strong>Estimated Screening Indicator</strong> — Calculated from recorded maintenance data and symptoms. Not a certified mechanical assessment.</p>
          ${h.isOverrideActive ? `<p style="margin-top:4px; font-size:12px; color:#ef4444; font-weight:600;">⚠️ Safety override active: Health score restricted to ${h.score}/100 (${esc(h.overrideNotice)})</p>` : ''}
        </div>
        ${usage && usage.isAvailable && usage.rate ? `
          <div style="background:rgba(255,255,255,0.05); border:1px solid rgba(255,255,255,0.1); border-radius:8px; padding:10px 14px; font-size:12px;">
            <div><strong>Driving Rate:</strong> ~${fmt(usage.rate)} km/month</div>
            <div class="muted">${esc(usage.status)}</div>
          </div>
        ` : `
          <div style="background:rgba(255,255,255,0.05); border:1px solid rgba(255,255,255,0.1); border-radius:8px; padding:10px 14px; font-size:12px;">
            <div><strong>Driving Rate:</strong> <span class="muted">Not enough mileage history</span></div>
          </div>
        `}
      </div>
      
      <div class="comp-grid" style="margin-top:16px;">
        ${Object.entries(h.breakdown?.components || {}).map(([c,s]) => {
          const meta = h.breakdown?.componentMeta?.[c];
          const hasData = meta?.hasData && s !== null;
          const compName = meta?.name || formatComponentName(c);
          return `
            <div class="comp-item">
              <span>${esc(compName)}</span>
              ${hasData ? `<strong style="color:${getScoreColor(s)}">${s}/100</strong>` : '<strong class="muted font-mono" style="font-weight:400;font-size:12px;">No data</strong>'}
            </div>
          `;
        }).join('')}
      </div>
    </div>

    ${(h.factors && h.factors.length) ? `
      <div class="report-section">
        <h3>Key Health Score Factors</h3>
        <div class="score-reconcile-box">
          <div class="score-reconcile-row" style="color:var(--text-muted); font-size:0.82rem;">
            <span>Starting Benchmark Score</span>
            <strong>100</strong>
          </div>
          ${h.factors.map(f => `
            <div class="score-reconcile-row">
              <span>${esc(f.reason)}</span>
              <span class="deduct-pill font-mono" style="color:#ef4444;">−${f.deduction} pts</span>
            </div>
          `).join('')}
          <div class="score-reconcile-row" style="border-top:1px dashed var(--border-subtle); margin-top:4px; padding-top:6px;">
            <span>Calculated Subtotal</span>
            <strong class="font-mono">${h.calculatedScore != null ? h.calculatedScore : (100 - (h.factors||[]).reduce((s,x)=>s+x.deduction,0))}</strong>
          </div>
          ${h.isOverrideActive ? `
            <div class="score-reconcile-row" style="color:#dc2626; font-weight:600;">
              <span>Safety Override</span>
              <span>${esc(h.overrideNotice)}</span>
            </div>
          ` : ''}
          <div class="score-reconcile-row total" style="color:${getScoreColor(h.score)};">
            <span>Final Vehicle Health Score</span>
            <strong class="font-mono">${h.score}/100 (${esc(h.band)})</strong>
          </div>
        </div>
      </div>
    ` : ''}

    <div class="report-section">
      <h3>Maintenance Predictions &amp; Component Lifecycles</h3>
      <table class="report-table">
        <colgroup>
          <col style="width: 14%;">
          <col style="width: 14%;">
          <col style="width: 9%;">
          <col style="width: 13%;">
          <col style="width: 17%;">
          <col style="width: 9%;">
          <col style="width: 7%;">
          <col style="width: 7%;">
          <col style="width: 10%;">
        </colgroup>
        <thead>
          <tr>
            <th>Component</th>
            <th>Last Service</th>
            <th>Distance Since</th>
            <th>Scheduled Due</th>
            <th>Earliest Applicable Deadline</th>
            <th>Status</th>
            <th>Risk</th>
            <th>Urgency</th>
            <th>Est. Repair Cost</th>
          </tr>
        </thead>
        <tbody>
          ${preds.map(p => `<tr class="${p.isOverdue ? 'overdue' : (p.urgency === 'Immediate' ? 'overdue' : (!p.historyAvailable ? 'unknown-row' : ''))}">
            <td><strong>${esc(formatComponentName(p.component))}</strong></td>
            <td>${esc(p.lastServiceDisplay)}</td>
            <td>${p.kmSinceService != null ? fmt(p.kmSinceService)+' km' : '<span class="muted">Unknown</span>'}</td>
            <td>${p.historyAvailable ? esc(p.dueDisplay) : `${esc(p.guidelineHint || 'Typically every 10,000 km')} <small class="muted">(Guideline)</small>`}</td>
            <td><strong>${esc(p.earliestDeadline?.deadlineDisplay || 'Unknown')}</strong></td>
            <td><span class="status-badge status-${(p.status || 'unknown').toLowerCase().replace(/\s+/g, '-')}">${esc(p.statusDisplay || p.status)}</span></td>
            <td><span class="risk-${(p.riskLevel || 'unverified').toLowerCase()}">${esc(p.riskLevel || 'Unverified')}</span></td>
            <td><span class="urgency-${p.urgency.toLowerCase()}">${p.urgency}</span></td>
            <td>
              <strong>${esc(p.costFormatted || (p.costMin != null ? `₹${fmt(p.costMin)}–₹${fmt(p.costMax)}` : 'N/A'))}</strong>
            </td>
          </tr>`).join('')}
        </tbody>
      </table>
      <p class="muted" style="font-size:11px; margin-top:6px;">* All estimated repair costs are in INR · Labour included · Excludes applicable GST.</p>
    </div>

    <div class="report-section">
      <h3>Active Reminders &amp; Renewals</h3>
      <div style="display:grid; grid-template-columns: repeat(auto-fit, minmax(280px, 1fr)); gap:16px;">
        <div>
          <h4 style="font-size:14px; margin-bottom:8px; color:#93c5fd;">📄 Document Expirations (Official Records)</h4>
          <ul>
            ${docReminders.length ? docReminders.map(r => `<li><strong>${esc(r.label || r.type.replace(/_/g, ' '))}</strong>: ${esc(r.dueDisplay || (r.due_date ? 'Due ' + r.due_date : 'Expiry not recorded'))}</li>`).join('') : '<li class="muted">No document renewals recorded. Upload insurance or PUC certificates to track renewals.</li>'}
          </ul>
        </div>
        <div>
          <h4 style="font-size:14px; margin-bottom:8px; color:#fdba74;">🔧 Urgent Maintenance Reminders</h4>
          <ul>
            ${maintReminders.length ? maintReminders.map(r => `<li><strong>${esc(r.label || r.type.replace(/_/g, ' '))}</strong>: ${esc(r.dueDisplay || (r.due_date === 'Before next drive' ? 'Due: Before next drive | Current Odometer: ' + (r.due_mileage ? fmt(r.due_mileage)+' km' : '') : (r.due_mileage ? fmt(r.due_mileage)+' km' : '') + (r.due_date ? ' by '+r.due_date : 'Date unknown')))}</li>`).join('') : '<li class="muted">No urgent maintenance reminders due.</li>'}
          </ul>
        </div>
      </div>
    </div>

    <div class="report-section">
      <h3>Recent Service History</h3>
      <ul>${services.map(s => `<li>${s.date} — <strong>${esc(s.type)}</strong> @ ${fmt(s.mileage)} km ${s.cost ? '· ₹'+fmt(s.cost) : ''} ${s.notes ? '· '+esc(s.notes) : ''}</li>`).join('') || '<li class="muted">No service records registered.</li>'}</ul>
    </div>

    <div class="report-section">
      <h3>Recent Symptom Analysis &amp; Diagnostic Log</h3>
      <ul>${symptoms.map(s => `<li>${new Date(s.created_at).toLocaleDateString()} — <em>"${esc(s.raw_text.slice(0,120))}"</em></li>`).join('') || '<li class="muted">No active or past symptoms reported.</li>'}</ul>
    </div>

    <p class="disclaimer">⚠️ This report provides diagnostic guidance based on logged maintenance data and reported symptoms. Diagnoses indicate probable causes and do not constitute an official workshop certification. Repair costs are estimates and exclude applicable local GST and workshop-specific surcharges. Consult an authorized mechanic for physical vehicle inspection before driving with safety-critical faults.</p>
  `;
}


// ---- init ----
async function bootApp() {
  const types = await api('/service-types');
  $('typeSelect').innerHTML = types.map((t) => `<option>${t}</option>`).join('');
  $('serviceForm').date.max = new Date().toISOString().slice(0, 10);
  $('symptomForm').symptoms.maxLength = 1000;
  await loadVehicles();
}
(async () => {
  const user = await Auth.check();          // logged in? (cookie session)
  if (user) await bootApp();
  else Auth.showLogin(bootApp);             // show login/register, then start the app
})();