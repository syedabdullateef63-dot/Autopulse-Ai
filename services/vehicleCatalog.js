// services/vehicleCatalog.js — Vehicle catalog, make/model validation, and display name normalization.

const CATALOG = [
  // Mahindra
  { brand: 'Mahindra', model: 'XUV700', launchYear: 2021, fuelTypes: ['petrol', 'diesel'], aliases: ['xuv 700', 'xuv700'] },
  { brand: 'Mahindra', model: 'Thar', launchYear: 2010, fuelTypes: ['petrol', 'diesel'], aliases: ['thar', 'thar roxx'] },
  { brand: 'Mahindra', model: 'Scorpio', launchYear: 2002, fuelTypes: ['petrol', 'diesel'], aliases: ['scorpio', 'scorpio-n', 'scorpio classic'] },
  { brand: 'Mahindra', model: 'XUV300', launchYear: 2019, fuelTypes: ['petrol', 'diesel', 'ev'], aliases: ['xuv300', 'xuv 300', 'xuv 3xo', 'xuv400'] },
  { brand: 'Mahindra', model: 'Bolero', launchYear: 2000, fuelTypes: ['diesel'], aliases: ['bolero', 'bolero neo'] },

  // Honda
  { brand: 'Honda', model: 'City', launchYear: 1998, fuelTypes: ['petrol', 'diesel'], aliases: ['city', 'city hybrid'] },
  { brand: 'Honda', model: 'Amaze', launchYear: 2013, fuelTypes: ['petrol', 'diesel'], aliases: ['amaze'] },
  { brand: 'Honda', model: 'Elevate', launchYear: 2023, fuelTypes: ['petrol'], aliases: ['elevate'] },
  { brand: 'Honda', model: 'Civic', launchYear: 2006, fuelTypes: ['petrol', 'diesel'], aliases: ['civic'] },
  { brand: 'Honda', model: 'CB Shine', launchYear: 2006, fuelTypes: ['petrol'], aliases: ['cb shine', 'shine', 'shine 100', 'shine 125'] },
  { brand: 'Honda', model: 'Activa', launchYear: 2001, fuelTypes: ['petrol'], aliases: ['activa', 'activa 6g', 'activa 125'] },
  { brand: 'Honda', model: 'SP 125', launchYear: 2019, fuelTypes: ['petrol'], aliases: ['sp 125', 'sp125'] },
  { brand: 'Honda', model: 'Unicorn', launchYear: 2004, fuelTypes: ['petrol'], aliases: ['unicorn'] },
  { brand: 'Honda', model: 'Dio', launchYear: 2002, fuelTypes: ['petrol'], aliases: ['dio', 'dio 125'] },

  // Hyundai
  { brand: 'Hyundai', model: 'Creta', launchYear: 2015, fuelTypes: ['petrol', 'diesel'], aliases: ['creta'] },
  { brand: 'Hyundai', model: 'Venue', launchYear: 2019, fuelTypes: ['petrol', 'diesel'], aliases: ['venue'] },
  { brand: 'Hyundai', model: 'i20', launchYear: 2008, fuelTypes: ['petrol', 'diesel'], aliases: ['i20', 'i20 n line', 'elite i20'] },
  { brand: 'Hyundai', model: 'Grand i10', launchYear: 2007, fuelTypes: ['petrol', 'cng'], aliases: ['i10', 'grand i10', 'grand i10 nios', 'nios'] },
  { brand: 'Hyundai', model: 'Verna', launchYear: 2006, fuelTypes: ['petrol', 'diesel'], aliases: ['verna'] },
  { brand: 'Hyundai', model: 'Alcazar', launchYear: 2021, fuelTypes: ['petrol', 'diesel'], aliases: ['alcazar'] },
  { brand: 'Hyundai', model: 'Tucson', launchYear: 2005, fuelTypes: ['petrol', 'diesel'], aliases: ['tucson'] },

  // Toyota
  { brand: 'Toyota', model: 'Corolla', launchYear: 2003, fuelTypes: ['petrol', 'diesel'], aliases: ['corolla', 'corolla altis'] },
  { brand: 'Toyota', model: 'Innova', launchYear: 2005, fuelTypes: ['petrol', 'diesel'], aliases: ['innova', 'innova crysta'] },
  { brand: 'Toyota', model: 'Innova Hycross', launchYear: 2022, fuelTypes: ['petrol'], aliases: ['innova hycross', 'hycross'] },
  { brand: 'Toyota', model: 'Fortuner', launchYear: 2009, fuelTypes: ['petrol', 'diesel'], aliases: ['fortuner', 'fortuner legender'] },
  { brand: 'Toyota', model: 'Urban Cruiser Hyryder', launchYear: 2022, fuelTypes: ['petrol', 'cng'], aliases: ['hyryder', 'urban cruiser hyryder'] },
  { brand: 'Toyota', model: 'Glanza', launchYear: 2019, fuelTypes: ['petrol', 'cng'], aliases: ['glanza'] },
  { brand: 'Toyota', model: 'Hilux', launchYear: 2022, fuelTypes: ['diesel'], aliases: ['hilux'] },

  // Tata
  { brand: 'Tata', model: 'Nexon', launchYear: 2017, fuelTypes: ['petrol', 'diesel', 'cng', 'ev'], aliases: ['nexon', 'nexon ev'] },
  { brand: 'Tata', model: 'Punch', launchYear: 2021, fuelTypes: ['petrol', 'cng', 'ev'], aliases: ['punch', 'punch ev'] },
  { brand: 'Tata', model: 'Harrier', launchYear: 2019, fuelTypes: ['diesel'], aliases: ['harrier', 'harrier ev'] },
  { brand: 'Tata', model: 'Safari', launchYear: 1998, fuelTypes: ['diesel'], aliases: ['safari'] },
  { brand: 'Tata', model: 'Tiago', launchYear: 2016, fuelTypes: ['petrol', 'cng', 'ev'], aliases: ['tiago', 'tiago ev'] },
  { brand: 'Tata', model: 'Altroz', launchYear: 2020, fuelTypes: ['petrol', 'diesel', 'cng'], aliases: ['altroz'] },

  // Maruti Suzuki
  { brand: 'Maruti Suzuki', model: 'Swift', launchYear: 2005, fuelTypes: ['petrol', 'cng', 'diesel'], aliases: ['swift'] },
  { brand: 'Maruti Suzuki', model: 'Baleno', launchYear: 2015, fuelTypes: ['petrol', 'cng'], aliases: ['baleno'] },
  { brand: 'Maruti Suzuki', model: 'Brezza', launchYear: 2016, fuelTypes: ['petrol', 'cng', 'diesel'], aliases: ['brezza', 'vitara brezza'] },
  { brand: 'Maruti Suzuki', model: 'Dzire', launchYear: 2008, fuelTypes: ['petrol', 'cng', 'diesel'], aliases: ['dzire', 'swift dzire'] },
  { brand: 'Maruti Suzuki', model: 'Ertiga', launchYear: 2012, fuelTypes: ['petrol', 'cng', 'diesel'], aliases: ['ertiga'] },
  { brand: 'Maruti Suzuki', model: 'WagonR', launchYear: 1999, fuelTypes: ['petrol', 'cng'], aliases: ['wagonr', 'wagon r'] },
  { brand: 'Maruti Suzuki', model: 'Fronx', launchYear: 2023, fuelTypes: ['petrol', 'cng'], aliases: ['fronx'] },
  { brand: 'Maruti Suzuki', model: 'Grand Vitara', launchYear: 2022, fuelTypes: ['petrol', 'cng'], aliases: ['grand vitara'] },

  // Kia
  { brand: 'Kia', model: 'Seltos', launchYear: 2019, fuelTypes: ['petrol', 'diesel'], aliases: ['seltos'] },
  { brand: 'Kia', model: 'Sonet', launchYear: 2020, fuelTypes: ['petrol', 'diesel'], aliases: ['sonet'] },
  { brand: 'Kia', model: 'Carens', launchYear: 2022, fuelTypes: ['petrol', 'diesel'], aliases: ['carens'] },

  // Royal Enfield
  { brand: 'Royal Enfield', model: 'Classic 350', launchYear: 2009, fuelTypes: ['petrol'], aliases: ['classic 350', 'classic'] },
  { brand: 'Royal Enfield', model: 'Hunter 350', launchYear: 2022, fuelTypes: ['petrol'], aliases: ['hunter 350', 'hunter'] },
  { brand: 'Royal Enfield', model: 'Bullet 350', launchYear: 1980, fuelTypes: ['petrol'], aliases: ['bullet 350', 'bullet'] },
  { brand: 'Royal Enfield', model: 'Meteor 350', launchYear: 2020, fuelTypes: ['petrol'], aliases: ['meteor 350', 'meteor'] },
  { brand: 'Royal Enfield', model: 'Himalayan', launchYear: 2016, fuelTypes: ['petrol'], aliases: ['himalayan'] },

  // Bajaj
  { brand: 'Bajaj', model: 'Pulsar', launchYear: 2001, fuelTypes: ['petrol'], aliases: ['pulsar', 'pulsar 150', 'pulsar 220', 'pulsar ns200'] },
  { brand: 'Bajaj', model: 'Platina', launchYear: 2006, fuelTypes: ['petrol'], aliases: ['platina'] },
  { brand: 'Bajaj', model: 'Chetak', launchYear: 2020, fuelTypes: ['ev'], aliases: ['chetak'] },

  // TVS
  { brand: 'TVS', model: 'Apache', launchYear: 2006, fuelTypes: ['petrol'], aliases: ['apache', 'apache rtr'] },
  { brand: 'TVS', model: 'Jupiter', launchYear: 2013, fuelTypes: ['petrol'], aliases: ['jupiter', 'jupiter 125'] },
  { brand: 'TVS', model: 'Ntorq', launchYear: 2018, fuelTypes: ['petrol'], aliases: ['ntorq'] },
  { brand: 'TVS', model: 'iQube', launchYear: 2020, fuelTypes: ['ev'], aliases: ['iqube'] },

  // Hero
  { brand: 'Hero', model: 'Splendor', launchYear: 1994, fuelTypes: ['petrol'], aliases: ['splendor', 'splendor plus'] },
  { brand: 'Hero', model: 'Passion', launchYear: 2001, fuelTypes: ['petrol'], aliases: ['passion', 'passion plus', 'passion pro'] },
  { brand: 'Hero', model: 'HF Deluxe', launchYear: 2010, fuelTypes: ['petrol'], aliases: ['hf deluxe'] }
];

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


function findCatalogEntry(modelStr, brandStr) {
  const mClean = (modelStr || '').toLowerCase().trim();
  const bClean = (brandStr || '').toLowerCase().trim();
  if (!mClean) return null;

  // Exact brand and model match first
  for (const entry of CATALOG) {
    const brandMatches = !bClean || entry.brand.toLowerCase() === bClean || 
      (entry.brand.toLowerCase().includes(bClean) && bClean.length >= 3) ||
      (bClean.includes(entry.brand.toLowerCase()));
    
    if (brandMatches) {
      if (entry.model.toLowerCase() === mClean || entry.aliases.includes(mClean)) {
        return { entry, mismatch: false };
      }
    }
  }

  // Cross-brand search: check if the model name uniquely belongs to another brand
  for (const entry of CATALOG) {
    if (entry.model.toLowerCase() === mClean || entry.aliases.includes(mClean)) {
      const isBrandMatch = bClean && (
        entry.brand.toLowerCase() === bClean || 
        entry.brand.toLowerCase().includes(bClean) || 
        bClean.includes(entry.brand.toLowerCase())
      );
      return { entry, mismatch: !isBrandMatch && !!bClean };
    }
  }

  // Fuzzy match on multi-word model
  for (const entry of CATALOG) {
    for (const alias of entry.aliases) {
      if (alias.length >= 4 && (mClean.includes(alias) || alias.includes(mClean))) {
        const isBrandMatch = bClean && (
          entry.brand.toLowerCase() === bClean || 
          entry.brand.toLowerCase().includes(bClean) || 
          bClean.includes(entry.brand.toLowerCase())
        );
        return { entry, mismatch: !isBrandMatch && !!bClean };
      }
    }
  }

  return null;
}

function validateVehicleCatalog(brand, model, year, fuelType, isCustom = false) {
  const brandTrim = (brand || '').trim();
  const modelTrim = (model || '').trim();
  
  if (isCustom || brandTrim.toLowerCase() === 'other' || brandTrim.toLowerCase() === 'custom') {
    return {
      valid: true,
      normalizedBrand: normalizeWords(brandTrim),
      normalizedModel: normalizeWords(modelTrim)
    };
  }

  const match = findCatalogEntry(modelTrim, brandTrim);
  if (!match) {
    // Unlisted vehicle — allowed, simply normalized
    return {
      valid: true,
      normalizedBrand: normalizeWords(brandTrim),
      normalizedModel: normalizeWords(modelTrim)
    };
  }

  const { entry, mismatch } = match;

  if (mismatch) {
    return {
      valid: false,
      error: `${entry.model} is made by ${entry.brand} and launched in ${entry.launchYear}. Please correct the brand or select 'Other / Custom vehicle' to proceed.`,
      suggestedBrand: entry.brand,
      suggestedModel: entry.model,
      launchYear: entry.launchYear
    };
  }

  if (year && Number.isInteger(Number(year)) && Number(year) < entry.launchYear) {
    return {
      valid: false,
      error: `${entry.model} was launched in ${entry.launchYear}. The entered year (${year}) is before its official release.`,
      suggestedBrand: entry.brand,
      suggestedModel: entry.model,
      launchYear: entry.launchYear
    };
  }

  return {
    valid: true,
    normalizedBrand: entry.brand,
    normalizedModel: entry.model
  };
}

// Format component keys to standardized Apple-style title casing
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
  return normalizeWords(clean.replace(/_/g, ' '));
}

module.exports = {
  CATALOG,
  normalizeWords,
  findCatalogEntry,
  validateVehicleCatalog,
  formatComponentName,
  COMPONENT_LABELS
};
