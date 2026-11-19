// scripts/seed_catalog.js — Populates vehicle_catalog with 50+ popular Indian vehicles (idempotent)
const db = require('../db');
const { initCatalogTable } = require('../db/catalog');

const CATALOG_DATA = [
  // --- Maruti Suzuki ---
  { brand: 'Maruti Suzuki', model: 'Swift', category: 'car', year_from: 2005, year_to: 2025, fuel_options: ['petrol', 'cng'], service_interval_km: 10000, service_interval_months: 12, cost_category: 'car' },
  { brand: 'Maruti Suzuki', model: 'Baleno', category: 'car', year_from: 2015, year_to: 2025, fuel_options: ['petrol', 'cng'], service_interval_km: 10000, service_interval_months: 12, cost_category: 'car' },
  { brand: 'Maruti Suzuki', model: 'Brezza', category: 'car', year_from: 2016, year_to: 2025, fuel_options: ['petrol', 'cng', 'diesel'], service_interval_km: 10000, service_interval_months: 12, cost_category: 'car' },
  { brand: 'Maruti Suzuki', model: 'Dzire', category: 'car', year_from: 2008, year_to: 2025, fuel_options: ['petrol', 'cng'], service_interval_km: 10000, service_interval_months: 12, cost_category: 'car' },
  { brand: 'Maruti Suzuki', model: 'Ertiga', category: 'car', year_from: 2012, year_to: 2025, fuel_options: ['petrol', 'cng'], service_interval_km: 10000, service_interval_months: 12, cost_category: 'car' },
  { brand: 'Maruti Suzuki', model: 'WagonR', category: 'car', year_from: 1999, year_to: 2025, fuel_options: ['petrol', 'cng'], service_interval_km: 10000, service_interval_months: 12, cost_category: 'car' },
  { brand: 'Maruti Suzuki', model: 'Fronx', category: 'car', year_from: 2023, year_to: 2025, fuel_options: ['petrol', 'cng'], service_interval_km: 10000, service_interval_months: 12, cost_category: 'car' },
  { brand: 'Maruti Suzuki', model: 'Grand Vitara', category: 'car', year_from: 2022, year_to: 2025, fuel_options: ['petrol', 'cng'], service_interval_km: 10000, service_interval_months: 12, cost_category: 'car' },
  { brand: 'Maruti Suzuki', model: 'Alto K10', category: 'car', year_from: 2010, year_to: 2025, fuel_options: ['petrol', 'cng'], service_interval_km: 10000, service_interval_months: 12, cost_category: 'car' },
  { brand: 'Maruti Suzuki', model: '800', category: 'car', year_from: 1983, year_to: 2014, fuel_options: ['petrol'], service_interval_km: 5000, service_interval_months: 6, cost_category: 'car' },

  // --- Hyundai ---
  { brand: 'Hyundai', model: 'Creta', category: 'car', year_from: 2015, year_to: 2025, fuel_options: ['petrol', 'diesel'], service_interval_km: 10000, service_interval_months: 12, cost_category: 'car' },
  { brand: 'Hyundai', model: 'Venue', category: 'car', year_from: 2019, year_to: 2025, fuel_options: ['petrol', 'diesel'], service_interval_km: 10000, service_interval_months: 12, cost_category: 'car' },
  { brand: 'Hyundai', model: 'i20', category: 'car', year_from: 2008, year_to: 2025, fuel_options: ['petrol', 'diesel'], service_interval_km: 10000, service_interval_months: 12, cost_category: 'car' },
  { brand: 'Hyundai', model: 'Grand i10 Nios', category: 'car', year_from: 2019, year_to: 2025, fuel_options: ['petrol', 'cng'], service_interval_km: 10000, service_interval_months: 12, cost_category: 'car' },
  { brand: 'Hyundai', model: 'Verna', category: 'car', year_from: 2006, year_to: 2025, fuel_options: ['petrol', 'diesel'], service_interval_km: 10000, service_interval_months: 12, cost_category: 'car' },
  { brand: 'Hyundai', model: 'Exter', category: 'car', year_from: 2023, year_to: 2025, fuel_options: ['petrol', 'cng'], service_interval_km: 10000, service_interval_months: 12, cost_category: 'car' },
  { brand: 'Hyundai', model: 'Alcazar', category: 'car', year_from: 2021, year_to: 2025, fuel_options: ['petrol', 'diesel'], service_interval_km: 10000, service_interval_months: 12, cost_category: 'car' },

  // --- Tata ---
  { brand: 'Tata', model: 'Nexon', category: 'car', year_from: 2017, year_to: 2025, fuel_options: ['petrol', 'diesel', 'cng', 'ev'], service_interval_km: 10000, service_interval_months: 12, cost_category: 'car' },
  { brand: 'Tata', model: 'Punch', category: 'car', year_from: 2021, year_to: 2025, fuel_options: ['petrol', 'cng', 'ev'], service_interval_km: 10000, service_interval_months: 12, cost_category: 'car' },
  { brand: 'Tata', model: 'Harrier', category: 'car', year_from: 2019, year_to: 2025, fuel_options: ['diesel', 'ev'], service_interval_km: 10000, service_interval_months: 12, cost_category: 'car' },
  { brand: 'Tata', model: 'Safari', category: 'car', year_from: 1998, year_to: 2025, fuel_options: ['diesel'], service_interval_km: 10000, service_interval_months: 12, cost_category: 'car' },
  { brand: 'Tata', model: 'Tiago', category: 'car', year_from: 2016, year_to: 2025, fuel_options: ['petrol', 'cng', 'ev'], service_interval_km: 10000, service_interval_months: 12, cost_category: 'car' },
  { brand: 'Tata', model: 'Altroz', category: 'car', year_from: 2020, year_to: 2025, fuel_options: ['petrol', 'diesel', 'cng'], service_interval_km: 10000, service_interval_months: 12, cost_category: 'car' },

  // --- Mahindra ---
  { brand: 'Mahindra', model: 'XUV700', category: 'car', year_from: 2021, year_to: 2025, fuel_options: ['petrol', 'diesel'], service_interval_km: 10000, service_interval_months: 12, cost_category: 'car' },
  { brand: 'Mahindra', model: 'Thar', category: 'car', year_from: 2010, year_to: 2025, fuel_options: ['petrol', 'diesel'], service_interval_km: 10000, service_interval_months: 12, cost_category: 'car' },
  { brand: 'Mahindra', model: 'Scorpio-N', category: 'car', year_from: 2022, year_to: 2025, fuel_options: ['petrol', 'diesel'], service_interval_km: 10000, service_interval_months: 12, cost_category: 'car' },
  { brand: 'Mahindra', model: 'Scorpio Classic', category: 'car', year_from: 2002, year_to: 2025, fuel_options: ['diesel'], service_interval_km: 10000, service_interval_months: 12, cost_category: 'car' },
  { brand: 'Mahindra', model: 'Bolero', category: 'car', year_from: 2000, year_to: 2025, fuel_options: ['diesel'], service_interval_km: 10000, service_interval_months: 12, cost_category: 'car' },
  { brand: 'Mahindra', model: 'XUV300', category: 'car', year_from: 2019, year_to: 2025, fuel_options: ['petrol', 'diesel'], service_interval_km: 10000, service_interval_months: 12, cost_category: 'car' },

  // --- Honda (Cars & Two Wheelers) ---
  { brand: 'Honda', model: 'City', category: 'car', year_from: 1998, year_to: 2025, fuel_options: ['petrol', 'diesel'], service_interval_km: 10000, service_interval_months: 12, cost_category: 'car' },
  { brand: 'Honda', model: 'Amaze', category: 'car', year_from: 2013, year_to: 2025, fuel_options: ['petrol', 'diesel'], service_interval_km: 10000, service_interval_months: 12, cost_category: 'car' },
  { brand: 'Honda', model: 'Elevate', category: 'car', year_from: 2023, year_to: 2025, fuel_options: ['petrol'], service_interval_km: 10000, service_interval_months: 12, cost_category: 'car' },
  { brand: 'Honda', model: 'Activa', category: 'scooter', year_from: 2001, year_to: 2025, fuel_options: ['petrol'], service_interval_km: 4000, service_interval_months: 6, cost_category: 'two-wheeler' },
  { brand: 'Honda', model: 'Activa 6G', category: 'scooter', year_from: 2020, year_to: 2025, fuel_options: ['petrol'], service_interval_km: 4000, service_interval_months: 6, cost_category: 'two-wheeler' },
  { brand: 'Honda', model: 'CB Shine', category: 'bike', year_from: 2006, year_to: 2025, fuel_options: ['petrol'], service_interval_km: 4000, service_interval_months: 6, cost_category: 'two-wheeler' },
  { brand: 'Honda', model: 'SP 125', category: 'bike', year_from: 2019, year_to: 2025, fuel_options: ['petrol'], service_interval_km: 4000, service_interval_months: 6, cost_category: 'two-wheeler' },
  { brand: 'Honda', model: 'Unicorn', category: 'bike', year_from: 2004, year_to: 2025, fuel_options: ['petrol'], service_interval_km: 4000, service_interval_months: 6, cost_category: 'two-wheeler' },
  { brand: 'Honda', model: 'Dio', category: 'scooter', year_from: 2002, year_to: 2025, fuel_options: ['petrol'], service_interval_km: 4000, service_interval_months: 6, cost_category: 'two-wheeler' },

  // --- Toyota ---
  { brand: 'Toyota', model: 'Innova Hycross', category: 'car', year_from: 2022, year_to: 2025, fuel_options: ['petrol'], service_interval_km: 10000, service_interval_months: 12, cost_category: 'car' },
  { brand: 'Toyota', model: 'Innova Crysta', category: 'car', year_from: 2016, year_to: 2025, fuel_options: ['diesel', 'petrol'], service_interval_km: 10000, service_interval_months: 12, cost_category: 'car' },
  { brand: 'Toyota', model: 'Fortuner', category: 'car', year_from: 2009, year_to: 2025, fuel_options: ['petrol', 'diesel'], service_interval_km: 10000, service_interval_months: 12, cost_category: 'car' },
  { brand: 'Toyota', model: 'Urban Cruiser Hyryder', category: 'car', year_from: 2022, year_to: 2025, fuel_options: ['petrol', 'cng'], service_interval_km: 10000, service_interval_months: 12, cost_category: 'car' },
  { brand: 'Toyota', model: 'Glanza', category: 'car', year_from: 2019, year_to: 2025, fuel_options: ['petrol', 'cng'], service_interval_km: 10000, service_interval_months: 12, cost_category: 'car' },

  // --- Kia ---
  { brand: 'Kia', model: 'Seltos', category: 'car', year_from: 2019, year_to: 2025, fuel_options: ['petrol', 'diesel'], service_interval_km: 10000, service_interval_months: 12, cost_category: 'car' },
  { brand: 'Kia', model: 'Sonet', category: 'car', year_from: 2020, year_to: 2025, fuel_options: ['petrol', 'diesel'], service_interval_km: 10000, service_interval_months: 12, cost_category: 'car' },
  { brand: 'Kia', model: 'Carens', category: 'car', year_from: 2022, year_to: 2025, fuel_options: ['petrol', 'diesel'], service_interval_km: 10000, service_interval_months: 12, cost_category: 'car' },

  // --- Royal Enfield ---
  { brand: 'Royal Enfield', model: 'Classic 350', category: 'bike', year_from: 2009, year_to: 2025, fuel_options: ['petrol'], service_interval_km: 5000, service_interval_months: 6, cost_category: 'two-wheeler' },
  { brand: 'Royal Enfield', model: 'Hunter 350', category: 'bike', year_from: 2022, year_to: 2025, fuel_options: ['petrol'], service_interval_km: 5000, service_interval_months: 6, cost_category: 'two-wheeler' },
  { brand: 'Royal Enfield', model: 'Bullet 350', category: 'bike', year_from: 1980, year_to: 2025, fuel_options: ['petrol'], service_interval_km: 5000, service_interval_months: 6, cost_category: 'two-wheeler' },
  { brand: 'Royal Enfield', model: 'Meteor 350', category: 'bike', year_from: 2020, year_to: 2025, fuel_options: ['petrol'], service_interval_km: 5000, service_interval_months: 6, cost_category: 'two-wheeler' },
  { brand: 'Royal Enfield', model: 'Himalayan', category: 'bike', year_from: 2016, year_to: 2025, fuel_options: ['petrol'], service_interval_km: 5000, service_interval_months: 6, cost_category: 'two-wheeler' },

  // --- TVS ---
  { brand: 'TVS', model: 'Jupiter', category: 'scooter', year_from: 2013, year_to: 2025, fuel_options: ['petrol'], service_interval_km: 4000, service_interval_months: 6, cost_category: 'two-wheeler' },
  { brand: 'TVS', model: 'Apache RTR 160', category: 'bike', year_from: 2007, year_to: 2025, fuel_options: ['petrol'], service_interval_km: 4000, service_interval_months: 6, cost_category: 'two-wheeler' },
  { brand: 'TVS', model: 'Raider 125', category: 'bike', year_from: 2021, year_to: 2025, fuel_options: ['petrol'], service_interval_km: 4000, service_interval_months: 6, cost_category: 'two-wheeler' },
  { brand: 'TVS', model: 'Ntorq 125', category: 'scooter', year_from: 2018, year_to: 2025, fuel_options: ['petrol'], service_interval_km: 4000, service_interval_months: 6, cost_category: 'two-wheeler' },
  { brand: 'TVS', model: 'iQube', category: 'scooter', year_from: 2020, year_to: 2025, fuel_options: ['ev'], service_interval_km: 5000, service_interval_months: 6, cost_category: 'two-wheeler' },

  // --- Bajaj ---
  { brand: 'Bajaj', model: 'Pulsar 150', category: 'bike', year_from: 2001, year_to: 2025, fuel_options: ['petrol'], service_interval_km: 4000, service_interval_months: 6, cost_category: 'two-wheeler' },
  { brand: 'Bajaj', model: 'Pulsar NS200', category: 'bike', year_from: 2012, year_to: 2025, fuel_options: ['petrol'], service_interval_km: 4000, service_interval_months: 6, cost_category: 'two-wheeler' },
  { brand: 'Bajaj', model: 'Platina 110', category: 'bike', year_from: 2006, year_to: 2025, fuel_options: ['petrol'], service_interval_km: 4000, service_interval_months: 6, cost_category: 'two-wheeler' },
  { brand: 'Bajaj', model: 'Chetak', category: 'scooter', year_from: 2020, year_to: 2025, fuel_options: ['ev'], service_interval_km: 5000, service_interval_months: 6, cost_category: 'two-wheeler' },

  // --- Hero MotoCorp ---
  { brand: 'Hero', model: 'Splendor Plus', category: 'bike', year_from: 1994, year_to: 2025, fuel_options: ['petrol'], service_interval_km: 4000, service_interval_months: 6, cost_category: 'two-wheeler' },
  { brand: 'Hero', model: 'HF Deluxe', category: 'bike', year_from: 2005, year_to: 2025, fuel_options: ['petrol'], service_interval_km: 4000, service_interval_months: 6, cost_category: 'two-wheeler' },
  { brand: 'Hero', model: 'Xpulse 200', category: 'bike', year_from: 2019, year_to: 2025, fuel_options: ['petrol'], service_interval_km: 4000, service_interval_months: 6, cost_category: 'two-wheeler' },

  // --- Suzuki (Two Wheelers) ---
  { brand: 'Suzuki', model: 'Access 125', category: 'scooter', year_from: 2007, year_to: 2025, fuel_options: ['petrol'], service_interval_km: 4000, service_interval_months: 6, cost_category: 'two-wheeler' },
  { brand: 'Suzuki', model: 'Burgman Street', category: 'scooter', year_from: 2018, year_to: 2025, fuel_options: ['petrol'], service_interval_km: 4000, service_interval_months: 6, cost_category: 'two-wheeler' },

  // --- Yamaha ---
  { brand: 'Yamaha', model: 'FZ-S', category: 'bike', year_from: 2008, year_to: 2025, fuel_options: ['petrol'], service_interval_km: 4000, service_interval_months: 6, cost_category: 'two-wheeler' },
  { brand: 'Yamaha', model: 'R15', category: 'bike', year_from: 2008, year_to: 2025, fuel_options: ['petrol'], service_interval_km: 4000, service_interval_months: 6, cost_category: 'two-wheeler' },
  { brand: 'Yamaha', model: 'MT-15', category: 'bike', year_from: 2019, year_to: 2025, fuel_options: ['petrol'], service_interval_km: 4000, service_interval_months: 6, cost_category: 'two-wheeler' },

  // --- Electric Two-Wheelers ---
  { brand: 'Ather', model: '450X', category: 'scooter', year_from: 2020, year_to: 2025, fuel_options: ['ev'], service_interval_km: 5000, service_interval_months: 12, cost_category: 'two-wheeler' },
  { brand: 'Ola Electric', model: 'S1 Pro', category: 'scooter', year_from: 2021, year_to: 2025, fuel_options: ['ev'], service_interval_km: 5000, service_interval_months: 12, cost_category: 'two-wheeler' }
];

function seedCatalog() {
  initCatalogTable();
  console.log(`Seeding ${CATALOG_DATA.length} popular vehicles into vehicle_catalog...`);

  const stmt = db.prepare(`
    INSERT INTO vehicle_catalog (
      brand, model, category, year_from, year_to, fuel_options, service_interval_km, service_interval_months, cost_category
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  const checkStmt = db.prepare(`
    SELECT id FROM vehicle_catalog WHERE LOWER(brand) = LOWER(?) AND LOWER(model) = LOWER(?)
  `);

  const updateStmt = db.prepare(`
    UPDATE vehicle_catalog SET
      category = ?, year_from = ?, year_to = ?, fuel_options = ?, service_interval_km = ?, service_interval_months = ?, cost_category = ?
    WHERE id = ?
  `);

  let inserted = 0;
  let updated = 0;

  for (const item of CATALOG_DATA) {
    const existing = checkStmt.get(item.brand, item.model);
    const fuelJson = JSON.stringify(item.fuel_options);

    if (existing) {
      updateStmt.run(item.category, item.year_from, item.year_to, fuelJson, item.service_interval_km, item.service_interval_months, item.cost_category, existing.id);
      updated++;
    } else {
      stmt.run(item.brand, item.model, item.category, item.year_from, item.year_to, fuelJson, item.service_interval_km, item.service_interval_months, item.cost_category);
      inserted++;
    }
  }

  console.log(`✔ Catalog seeding complete! Added: ${inserted}, Updated: ${updated}, Total: ${CATALOG_DATA.length}`);
}

if (require.main === module) {
  seedCatalog();
}

module.exports = { seedCatalog, CATALOG_DATA };
