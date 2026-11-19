// services/maintenanceUtils.js — Shared maintenance helpers and accurate calendar math
const db = require('../db');

function addCalendarMonths(dateStr, months) {
  if (!dateStr || isNaN(Date.parse(dateStr))) return null;
  const d = new Date(dateStr + (dateStr.includes('T') ? '' : 'T00:00:00Z'));
  const year = d.getUTCFullYear();
  const month = d.getUTCMonth();
  const day = d.getUTCDate();
  
  const targetMonth = month + months;
  const targetYear = year + Math.floor(targetMonth / 12);
  const normalizedMonth = ((targetMonth % 12) + 12) % 12;
  
  // Last day of normalizedMonth in targetYear (handles leap years and variable month lengths)
  const daysInTargetMonth = new Date(Date.UTC(targetYear, normalizedMonth + 1, 0)).getUTCDate();
  const targetDay = Math.min(day, daysInTargetMonth);
  
  const result = new Date(Date.UTC(targetYear, normalizedMonth, targetDay));
  return result.toISOString().slice(0, 10);
}

function diffCalendarMonths(dateStrEarlier, dateStrLater) {
  if (!dateStrEarlier || !dateStrLater) return 0;
  const d1 = new Date(dateStrEarlier + (dateStrEarlier.includes('T') ? '' : 'T00:00:00Z'));
  const d2 = new Date(dateStrLater + (dateStrLater.includes('T') ? '' : 'T00:00:00Z'));
  const yearDiff = d2.getUTCFullYear() - d1.getUTCFullYear();
  const monthDiff = d2.getUTCMonth() - d1.getUTCMonth();
  const dayDiff = (d2.getUTCDate() - d1.getUTCDate()) / 30.4375;
  return yearDiff * 12 + monthDiff + dayDiff;
}

function normalizeServiceType(type) {
  if (!type) return '';
  const t = type.toLowerCase().trim().replace(/[-\s]+/g, '_');
  const aliasMap = {
    'oil_change': 'oil_change',
    'oil': 'oil_change',
    'engine_oil': 'oil_change',
    'oil_service': 'oil_change',
    
    'brake_inspection': 'brake_inspection',
    'brake_replacement': 'brake_inspection',
    'brake_service': 'brake_inspection',
    'brakes': 'brake_inspection',
    'brake_pads': 'brake_inspection',
    'brake_check': 'brake_inspection',
    
    'battery_check': 'battery_check',
    'battery_replacement': 'battery_check',
    'battery': 'battery_check',
    'battery_service': 'battery_check',
    
    'tyre_rotation': 'tyre_rotation',
    'tyre_change': 'tyre_rotation',
    'tyre_service': 'tyre_rotation',
    'tyres': 'tyre_rotation',
    'tire_rotation': 'tyre_rotation',
    'tire_change': 'tyre_rotation',
    'tires': 'tyre_rotation',
    
    'filter_change': 'filter_change',
    'filters': 'filter_change',
    'air_filter': 'filter_change',
    'cabin_filter': 'filter_change',
    'filter_service': 'filter_change',
    
    'coolant_check': 'coolant_check',
    'coolant': 'coolant_check',
    'coolant_flush': 'coolant_check',
    'coolant_replacement': 'coolant_check',
    
    'spark_plugs': 'spark_plugs',
    'spark_plug': 'spark_plugs',
    'plugs': 'spark_plugs',
    
    'general_service': 'general_service',
    'periodic_service': 'general_service',
    'full_service': 'general_service',
    'major_repair': 'major_repair',

    // EV specific aliases
    'traction_battery_check': 'traction_battery_check',
    'battery_health': 'traction_battery_check',
    'traction_battery': 'traction_battery_check',
    'motor_inspection': 'motor_inspection',
    'electric_motor': 'motor_inspection',
    'motor_service': 'motor_inspection',
    'charging_port_check': 'charging_port_check',
    'charging_system': 'charging_port_check',
    'suspension_check': 'suspension_check',
    'suspension_service': 'suspension_check',
    'ac_service': 'ac_service',
    'heat_pump_service': 'ac_service'
  };
  return aliasMap[t] || t;
}

const FUEL_COMPONENTS = {
  petrol: [
    { key: 'engine', name: 'Engine', rules: ['oil_change', 'filter_change', 'spark_plugs'] },
    { key: 'transmission', name: 'Transmission', rules: ['transmission_service'] },
    { key: 'brakes', name: 'Brakes', rules: ['brake_inspection'] },
    { key: 'battery', name: 'Battery (12V)', rules: ['battery_check'] },
    { key: 'tyres', name: 'Tyres', rules: ['tyre_rotation'] },
    { key: 'fluids_filters', name: 'Fluids & Filters', rules: ['filter_change', 'coolant_check'] },
    { key: 'cooling', name: 'Cooling', rules: ['coolant_check'] },
    { key: 'suspension', name: 'Suspension', rules: ['suspension_check'] },
    { key: 'ac', name: 'AC', rules: ['ac_service'] }
  ],
  diesel: [
    { key: 'engine', name: 'Engine', rules: ['oil_change', 'filter_change'] },
    { key: 'transmission', name: 'Transmission', rules: ['transmission_service'] },
    { key: 'brakes', name: 'Brakes', rules: ['brake_inspection'] },
    { key: 'battery', name: 'Battery (12V)', rules: ['battery_check'] },
    { key: 'tyres', name: 'Tyres', rules: ['tyre_rotation'] },
    { key: 'fluids_filters', name: 'Fluids & Filters', rules: ['filter_change', 'coolant_check'] },
    { key: 'cooling', name: 'Cooling', rules: ['coolant_check'] },
    { key: 'suspension', name: 'Suspension', rules: ['suspension_check'] },
    { key: 'ac', name: 'AC', rules: ['ac_service'] }
  ],
  cng: [
    { key: 'engine', name: 'Engine', rules: ['oil_change', 'filter_change', 'spark_plugs'] },
    { key: 'transmission', name: 'Transmission', rules: ['transmission_service'] },
    { key: 'brakes', name: 'Brakes', rules: ['brake_inspection'] },
    { key: 'battery', name: 'Battery (12V)', rules: ['battery_check'] },
    { key: 'tyres', name: 'Tyres', rules: ['tyre_rotation'] },
    { key: 'fluids_filters', name: 'Fluids & Filters', rules: ['filter_change', 'coolant_check'] },
    { key: 'cooling', name: 'Cooling', rules: ['coolant_check'] },
    { key: 'suspension', name: 'Suspension', rules: ['suspension_check'] },
    { key: 'ac', name: 'AC', rules: ['ac_service'] }
  ],
  ev: [
    { key: 'traction_battery', name: 'Traction Battery', rules: ['traction_battery_check'] },
    { key: 'electric_motor', name: 'Electric Motor', rules: ['motor_inspection'] },
    { key: 'charging_system', name: 'Charging System', rules: ['charging_port_check'] },
    { key: 'brakes', name: 'Brakes', rules: ['brake_inspection'] },
    { key: 'tyres', name: 'Tyres', rules: ['tyre_rotation'] },
    { key: 'suspension', name: 'Suspension', rules: ['suspension_check'] },
    { key: 'battery_coolant', name: 'Coolant (battery thermal)', rules: ['coolant_check'] },
    { key: 'ac_heat_pump', name: 'AC / Heat Pump', rules: ['filter_change', 'ac_service'] },
    { key: 'aux_battery', name: '12V Battery', rules: ['battery_check'] }
  ],
  hybrid: [
    { key: 'engine', name: 'Engine', rules: ['oil_change', 'filter_change', 'spark_plugs'] },
    { key: 'electric_motor', name: 'Electric Motor', rules: ['motor_inspection'] },
    { key: 'traction_battery', name: 'Traction Battery', rules: ['traction_battery_check'] },
    { key: 'aux_battery', name: '12V Battery', rules: ['battery_check'] },
    { key: 'transmission', name: 'Transmission', rules: ['transmission_service'] },
    { key: 'brakes', name: 'Brakes', rules: ['brake_inspection'] },
    { key: 'tyres', name: 'Tyres', rules: ['tyre_rotation'] },
    { key: 'fluids_filters', name: 'Fluids & Filters', rules: ['filter_change', 'coolant_check'] },
    { key: 'cooling', name: 'Cooling', rules: ['coolant_check'] },
    { key: 'suspension', name: 'Suspension', rules: ['suspension_check'] },
    { key: 'ac', name: 'AC', rules: ['ac_service'] }
  ]
};

function getComponentsForFuelType(fuelType) {
  const f = (fuelType || 'petrol').toLowerCase();
  return FUEL_COMPONENTS[f] || FUEL_COMPONENTS['petrol'];
}

function checkMileageSanity(year, mileage) {
  const currentYear = new Date().getFullYear();
  const y = Number(year);
  const m = Number(mileage);
  if (!y || isNaN(m)) return null;

  if (y >= currentYear && m > 30000) {
    return `This mileage (${m.toLocaleString('en-IN')} km) seems high for a ${y} vehicle. Please check.`;
  }
  const ageYears = Math.max(1, currentYear - y);
  const maxPlausible = ageYears * 25000 + 10000;
  if (m > maxPlausible) {
    return `This mileage (${m.toLocaleString('en-IN')} km) seems high for a ${y} vehicle (~${Math.round(m / ageYears).toLocaleString('en-IN')} km/year). Please check.`;
  }
  return null;
}

function getLatestServicesByType(vehicleId) {
  const services = db.prepare('SELECT * FROM service_records WHERE vehicle_id = ? ORDER BY date ASC, mileage ASC').all(vehicleId);
  const latest = {};

  function consider(comp, s) {
    const cur = latest[comp];
    if (!cur || s.date > cur.date || (s.date === cur.date && s.mileage > cur.mileage)) {
      latest[comp] = s;
    }
  }

  for (const s of services) {
    const norm = normalizeServiceType(s.type);
    consider(norm, s);
    if (s.type !== norm) {
      consider(s.type, s);
    }
    
    if (norm === 'general_service') {
      let specificMention = false;
      if (s.notes) {
        const lowerNotes = s.notes.toLowerCase();
        if (lowerNotes.includes('oil')) { consider('oil_change', s); specificMention = true; }
        if (lowerNotes.includes('filter') || lowerNotes.includes('air filter') || lowerNotes.includes('cabin')) { consider('filter_change', s); specificMention = true; }
        if (lowerNotes.includes('brake') || lowerNotes.includes('pad')) { consider('brake_inspection', s); specificMention = true; }
        if (lowerNotes.includes('battery')) { consider('battery_check', s); specificMention = true; }
        if (lowerNotes.includes('coolant') || lowerNotes.includes('radiator')) { consider('coolant_check', s); specificMention = true; }
        if (lowerNotes.includes('tyre') || lowerNotes.includes('tire') || lowerNotes.includes('wheel')) { consider('tyre_rotation', s); specificMention = true; }
        if (lowerNotes.includes('spark') || lowerNotes.includes('plug')) { consider('spark_plugs', s); specificMention = true; }
        if (lowerNotes.includes('traction') || lowerNotes.includes('ev battery')) { consider('traction_battery_check', s); specificMention = true; }
        if (lowerNotes.includes('motor')) { consider('motor_inspection', s); specificMention = true; }
        if (lowerNotes.includes('charging')) { consider('charging_port_check', s); specificMention = true; }
        if (lowerNotes.includes('suspension')) { consider('suspension_check', s); specificMention = true; }
      }
      if (!specificMention) {
        // Routine general service defaults strictly to basic oil and filter maintenance.
        // Never assume every component (spark plugs, coolant flush, tyre rotation, battery) was serviced.
        consider('oil_change', s);
        consider('filter_change', s);
      }
    }
  }
  return latest;
}

function getVehicleCategory(vehicle) {
  if (!vehicle) return 'car';
  try {
    const { findCatalogMatch } = require('../db/catalog');
    const cat = findCatalogMatch(vehicle.brand, vehicle.model);
    if (cat?.cost_category) return cat.cost_category;
    if (cat?.category === 'bike' || cat?.category === 'scooter') return 'two-wheeler';
  } catch (e) {}

  const model = (vehicle.model || '').toLowerCase();
  const brand = (vehicle.brand || '').toLowerCase();
  const twoWheelers = ['activa', 'jupiter', 'scooter', 'pulsar', 'splendor', 'shine', 'bullet', 'classic', 'apache', 'duke', 'platina', 'access', 'dio', 'passion', 'hero', 'bajaj', 'tvs', 'royal enfield', 'yamaha', 'scooty'];
  if (twoWheelers.some(tw => model.includes(tw) || brand.includes(tw))) {
    return 'two-wheeler';
  }
  return 'car';
}

const COMPONENT_COST_MAP = {
  'oil_change': ['oil_change', 'engine_repair'],
  'brake_inspection': ['brake_inspection', 'brake_pads', 'brake_discs'],
  'battery_check': ['battery_check', 'battery'],
  'tyre_rotation': ['tyre_rotation', 'tyres'],
  'filter_change': ['filter_change'],
  'coolant_check': ['coolant_check', 'coolant', 'battery_coolant'],
  'spark_plugs': ['spark_plugs'],
  'chain_sprocket': ['chain_sprocket'],
  'traction_battery_check': ['traction_battery_check', 'battery'],
  'motor_inspection': ['motor_inspection', 'engine_repair'],
  'charging_port_check': ['charging_port_check'],
  'suspension_check': ['suspension_check', 'suspension'],
  'ac_service': ['ac_service', 'ac_heat_pump']
};

function getCostRange(component, vehicleCategory = 'car') {
  const candidates = COMPONENT_COST_MAP[component] || [component];
  let found = null;
  for (const c of candidates) {
    const cost = db.prepare('SELECT cost_min, cost_max FROM cost_table WHERE component = ? AND vehicle_category = ?')
      .get(c, vehicleCategory);
    if (cost && cost.cost_max > 0) {
      found = cost;
      break;
    }
  }
  if (!found) {
    for (const c of candidates) {
      const cost = db.prepare('SELECT cost_min, cost_max FROM cost_table WHERE component = ?')
        .get(c);
      if (cost && cost.cost_max > 0) {
        found = cost;
        break;
      }
    }
  }

  if (found && found.cost_max > 0) {
    return {
      cost_min: found.cost_min,
      cost_max: found.cost_max,
      currency: 'INR (₹)',
      formatted: `₹${found.cost_min.toLocaleString('en-IN')} – ₹${found.cost_max.toLocaleString('en-IN')}`,
      source: 'Authorized OEM & Multi-Brand Service Benchmark 2026',
      date: '2026-10',
      labourIncluded: true,
      taxesIncluded: false,
      status: 'Estimate available',
      disclaimer: 'Standard labour & OEM parts included; excludes 18% GST and workshop-specific surcharges.'
    };
  }

  return {
    cost_min: null,
    cost_max: null,
    currency: 'INR (₹)',
    formatted: 'Estimate unavailable — obtain a quotation.',
    source: null,
    date: null,
    labourIncluded: false,
    taxesIncluded: false,
    status: 'Estimate unavailable — obtain a quotation.',
    disclaimer: 'Workshop quotation required for this vehicle-specific procedure.'
  };
}

module.exports = {
  addCalendarMonths,
  diffCalendarMonths,
  normalizeServiceType,
  getLatestServicesByType,
  getVehicleCategory,
  getCostRange,
  FUEL_COMPONENTS,
  getComponentsForFuelType,
  checkMileageSanity
};
