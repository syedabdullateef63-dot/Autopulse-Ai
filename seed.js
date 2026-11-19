// seed.js — populate knowledge base tables
const db = require('./db');

const maintenanceRules = [
  // Cars
  { component: 'oil_change', fuel_type: 'petrol', interval_km: 10000, interval_months: 12 },
  { component: 'oil_change', fuel_type: 'diesel', interval_km: 10000, interval_months: 12 },
  { component: 'oil_change', fuel_type: 'cng', interval_km: 8000, interval_months: 12 },
  { component: 'oil_change', fuel_type: 'ev', interval_km: 0, interval_months: 0 },
  { component: 'brake_inspection', fuel_type: 'petrol', interval_km: 30000, interval_months: 24 },
  { component: 'brake_inspection', fuel_type: 'diesel', interval_km: 30000, interval_months: 24 },
  { component: 'brake_inspection', fuel_type: 'cng', interval_km: 30000, interval_months: 24 },
  { component: 'brake_inspection', fuel_type: 'ev', interval_km: 40000, interval_months: 24 },
  { component: 'battery_check', fuel_type: 'petrol', interval_km: 40000, interval_months: 36 },
  { component: 'battery_check', fuel_type: 'diesel', interval_km: 40000, interval_months: 36 },
  { component: 'battery_check', fuel_type: 'cng', interval_km: 40000, interval_months: 36 },
  { component: 'battery_check', fuel_type: 'ev', interval_km: 80000, interval_months: 60 },
  { component: 'tyre_rotation', fuel_type: 'petrol', interval_km: 10000, interval_months: 12 },
  { component: 'tyre_rotation', fuel_type: 'diesel', interval_km: 10000, interval_months: 12 },
  { component: 'tyre_rotation', fuel_type: 'cng', interval_km: 10000, interval_months: 12 },
  { component: 'tyre_rotation', fuel_type: 'ev', interval_km: 10000, interval_months: 12 },
  { component: 'filter_change', fuel_type: 'petrol', interval_km: 20000, interval_months: 24 },
  { component: 'filter_change', fuel_type: 'diesel', interval_km: 20000, interval_months: 24 },
  { component: 'filter_change', fuel_type: 'cng', interval_km: 15000, interval_months: 18 },
  { component: 'filter_change', fuel_type: 'ev', interval_km: 30000, interval_months: 36 },
  { component: 'coolant_check', fuel_type: 'petrol', interval_km: 40000, interval_months: 48 },
  { component: 'coolant_check', fuel_type: 'diesel', interval_km: 40000, interval_months: 48 },
  { component: 'coolant_check', fuel_type: 'cng', interval_km: 40000, interval_months: 48 },
  { component: 'coolant_check', fuel_type: 'ev', interval_km: 80000, interval_months: 60 },
  { component: 'spark_plugs', fuel_type: 'petrol', interval_km: 40000, interval_months: 48 },
  { component: 'spark_plugs', fuel_type: 'diesel', interval_km: 0, interval_months: 0 },
  { component: 'spark_plugs', fuel_type: 'cng', interval_km: 30000, interval_months: 36 },
  { component: 'spark_plugs', fuel_type: 'ev', interval_km: 0, interval_months: 0 },
  // Two-wheelers (using 'car' category for simplicity, can add separate)
];

const costTable = [
  // Cars
  { component: 'oil_change', vehicle_category: 'car', cost_min: 1500, cost_max: 3000 },
  { component: 'brake_pads', vehicle_category: 'car', cost_min: 2000, cost_max: 5000 },
  { component: 'brake_discs', vehicle_category: 'car', cost_min: 3000, cost_max: 8000 },
  { component: 'brake_inspection', vehicle_category: 'car', cost_min: 500, cost_max: 1500 },
  { component: 'battery', vehicle_category: 'car', cost_min: 3000, cost_max: 7000 },
  { component: 'battery_check', vehicle_category: 'car', cost_min: 300, cost_max: 800 },
  { component: 'tyres', vehicle_category: 'car', cost_min: 4000, cost_max: 15000 },
  { component: 'tyre_rotation', vehicle_category: 'car', cost_min: 500, cost_max: 1200 },
  { component: 'filter_change', vehicle_category: 'car', cost_min: 800, cost_max: 2000 },
  { component: 'coolant', vehicle_category: 'car', cost_min: 1000, cost_max: 2500 },
  { component: 'coolant_check', vehicle_category: 'car', cost_min: 800, cost_max: 2000 },
  { component: 'spark_plugs', vehicle_category: 'car', cost_min: 1000, cost_max: 3000 },
  { component: 'engine_repair', vehicle_category: 'car', cost_min: 10000, cost_max: 50000 },
  { component: 'transmission', vehicle_category: 'car', cost_min: 15000, cost_max: 80000 },
  { component: 'suspension', vehicle_category: 'car', cost_min: 5000, cost_max: 20000 },
  { component: 'ac_service', vehicle_category: 'car', cost_min: 1500, cost_max: 4000 },
  // Two-wheelers
  { component: 'oil_change', vehicle_category: 'two-wheeler', cost_min: 300, cost_max: 800 },
  { component: 'brake_pads', vehicle_category: 'two-wheeler', cost_min: 500, cost_max: 1500 },
  { component: 'brake_inspection', vehicle_category: 'two-wheeler', cost_min: 150, cost_max: 400 },
  { component: 'battery', vehicle_category: 'two-wheeler', cost_min: 800, cost_max: 2000 },
  { component: 'battery_check', vehicle_category: 'two-wheeler', cost_min: 100, cost_max: 300 },
  { component: 'tyres', vehicle_category: 'two-wheeler', cost_min: 1500, cost_max: 4000 },
  { component: 'tyre_rotation', vehicle_category: 'two-wheeler', cost_min: 200, cost_max: 500 },
  { component: 'filter_change', vehicle_category: 'two-wheeler', cost_min: 200, cost_max: 500 },
  { component: 'coolant', vehicle_category: 'two-wheeler', cost_min: 300, cost_max: 800 },
  { component: 'coolant_check', vehicle_category: 'two-wheeler', cost_min: 200, cost_max: 600 },
  { component: 'spark_plugs', vehicle_category: 'two-wheeler', cost_min: 200, cost_max: 600 },
  { component: 'chain_sprocket', vehicle_category: 'two-wheeler', cost_min: 1500, cost_max: 4000 },
];

const symptomKB = [
  // Engine symptoms
  { symptom: 'unusual engine noise', cause: 'Low oil level / oil degradation', component: 'engine', severity_weight: 0.8 },
  { symptom: 'unusual engine noise', cause: 'Worn timing chain/belt', component: 'engine', severity_weight: 0.9 },
  { symptom: 'unusual engine noise', cause: 'Engine bearing wear', component: 'engine', severity_weight: 0.95 },
  { symptom: 'engine knocking', cause: 'Low octane fuel / carbon buildup', component: 'engine', severity_weight: 0.7 },
  { symptom: 'engine knocking', cause: 'Worn piston rings', component: 'engine', severity_weight: 0.9 },
  { symptom: 'rough idle', cause: 'Dirty fuel injectors', component: 'engine', severity_weight: 0.6 },
  { symptom: 'rough idle', cause: 'Vacuum leak', component: 'engine', severity_weight: 0.7 },
  { symptom: 'rough idle', cause: 'Faulty spark plugs', component: 'engine', severity_weight: 0.7 },
  { symptom: 'reduced power', cause: 'Clogged air filter', component: 'engine', severity_weight: 0.5 },
  { symptom: 'reduced power', cause: 'Fuel system issue', component: 'engine', severity_weight: 0.8 },
  { symptom: 'reduced power', cause: 'Turbocharger fault (if applicable)', component: 'engine', severity_weight: 0.9 },
  { symptom: 'check engine light', cause: 'Oxygen sensor failure', component: 'engine', severity_weight: 0.6 },
  { symptom: 'check engine light', cause: 'Catalytic converter issue', component: 'engine', severity_weight: 0.8 },
  { symptom: 'check engine light', cause: 'Loose fuel cap', component: 'engine', severity_weight: 0.2 },
  { symptom: 'excessive exhaust smoke', cause: 'Oil burning (worn rings/valves)', component: 'engine', severity_weight: 0.9 },
  { symptom: 'excessive exhaust smoke', cause: 'Coolant leak (head gasket)', component: 'engine', severity_weight: 0.95 },
  { symptom: 'excessive exhaust smoke', cause: 'Rich fuel mixture', component: 'engine', severity_weight: 0.6 },
  { symptom: 'engine overheating', cause: 'Coolant leak', component: 'cooling', severity_weight: 0.95 },
  { symptom: 'engine overheating', cause: 'Thermostat failure', component: 'cooling', severity_weight: 0.8 },
  { symptom: 'engine overheating', cause: 'Water pump failure', component: 'cooling', severity_weight: 0.9 },
  { symptom: 'oil leak', cause: 'Worn gaskets/seals', component: 'engine', severity_weight: 0.7 },
  { symptom: 'oil leak', cause: 'Loose drain plug/filter', component: 'engine', severity_weight: 0.4 },
  
  // Mileage symptoms
  { symptom: 'mileage decreased', cause: 'Clogged air filter', component: 'engine', severity_weight: 0.5 },
  { symptom: 'mileage decreased', cause: 'Under-inflated tyres', component: 'tyres', severity_weight: 0.4 },
  { symptom: 'mileage decreased', cause: 'Faulty oxygen sensor', component: 'engine', severity_weight: 0.7 },
  { symptom: 'mileage decreased', cause: 'Spark plug wear', component: 'engine', severity_weight: 0.6 },
  { symptom: 'mileage decreased', cause: 'Fuel injector issues', component: 'engine', severity_weight: 0.8 },
  { symptom: 'poor fuel economy', cause: 'Clogged air filter', component: 'engine', severity_weight: 0.5 },
  { symptom: 'poor fuel economy', cause: 'Under-inflated tyres', component: 'tyres', severity_weight: 0.4 },
  { symptom: 'poor fuel economy', cause: 'Faulty oxygen sensor', component: 'engine', severity_weight: 0.7 },
  
  // Brake symptoms
  { symptom: 'brake feels weak', cause: 'Worn brake pads', component: 'brakes', severity_weight: 0.9 },
  { symptom: 'brake feels weak', cause: 'Air in brake lines', component: 'brakes', severity_weight: 0.85 },
  { symptom: 'brake feels weak', cause: 'Brake fluid leak', component: 'brakes', severity_weight: 0.95 },
  { symptom: 'brake squealing', cause: 'Worn brake pads (wear indicator)', component: 'brakes', severity_weight: 0.7 },
  { symptom: 'brake squealing', cause: 'Glazed brake pads', component: 'brakes', severity_weight: 0.5 },
  { symptom: 'brake grinding', cause: 'Completely worn pads (metal on metal)', component: 'brakes', severity_weight: 0.95 },
  { symptom: 'brake vibration', cause: 'Warped brake discs', component: 'brakes', severity_weight: 0.8 },
  { symptom: 'spongy brake pedal', cause: 'Air in brake lines', component: 'brakes', severity_weight: 0.85 },
  { symptom: 'spongy brake pedal', cause: 'Brake fluid contamination', component: 'brakes', severity_weight: 0.8 },
  { symptom: 'car pulls when braking', cause: 'Stuck caliper', component: 'brakes', severity_weight: 0.8 },
  { symptom: 'car pulls when braking', cause: 'Uneven brake pad wear', component: 'brakes', severity_weight: 0.7 },
  
  // Battery/Starting symptoms
  { symptom: 'hard to start', cause: 'Weak battery', component: 'battery', severity_weight: 0.8 },
  { symptom: 'hard to start', cause: 'Faulty starter motor', component: 'battery', severity_weight: 0.7 },
  { symptom: 'hard to start', cause: 'Corroded battery terminals', component: 'battery', severity_weight: 0.5 },
  { symptom: 'clicking when starting', cause: 'Dead battery', component: 'battery', severity_weight: 0.9 },
  { symptom: 'clicking when starting', cause: 'Faulty starter solenoid', component: 'battery', severity_weight: 0.7 },
  { symptom: 'slow cranking', cause: 'Weak battery', component: 'battery', severity_weight: 0.8 },
  { symptom: 'slow cranking', cause: 'Parasitic drain', component: 'battery', severity_weight: 0.7 },
  { symptom: 'battery warning light', cause: 'Alternator failure', component: 'battery', severity_weight: 0.9 },
  { symptom: 'battery warning light', cause: 'Loose alternator belt', component: 'battery', severity_weight: 0.6 },
  { symptom: 'battery warning light', cause: 'Battery reaching end of life', component: 'battery', severity_weight: 0.7 },
  
  // Transmission symptoms
  { symptom: 'gear shifting hard', cause: 'Low transmission fluid', component: 'transmission', severity_weight: 0.8 },
  { symptom: 'gear shifting hard', cause: 'Worn clutch (manual)', component: 'transmission', severity_weight: 0.9 },
  { symptom: 'gear shifting hard', cause: 'Transmission solenoid fault', component: 'transmission', severity_weight: 0.85 },
  { symptom: 'gear slipping', cause: 'Low transmission fluid', component: 'transmission', severity_weight: 0.8 },
  { symptom: 'gear slipping', cause: 'Worn clutch plates', component: 'transmission', severity_weight: 0.9 },
  { symptom: 'transmission noise', cause: 'Low fluid level', component: 'transmission', severity_weight: 0.7 },
  { symptom: 'transmission noise', cause: 'Worn bearings', component: 'transmission', severity_weight: 0.9 },
  
  // Suspension/Steering symptoms
  { symptom: 'steering vibration', cause: 'Unbalanced wheels', component: 'tyres', severity_weight: 0.6 },
  { symptom: 'steering vibration', cause: 'Bent wheel rim', component: 'tyres', severity_weight: 0.7 },
  { symptom: 'steering vibration', cause: 'Worn suspension components', component: 'suspension', severity_weight: 0.8 },
  { symptom: 'car pulls to one side', cause: 'Wheel alignment off', component: 'tyres', severity_weight: 0.7 },
  { symptom: 'car pulls to one side', cause: 'Uneven tyre pressure', component: 'tyres', severity_weight: 0.4 },
  { symptom: 'car pulls to one side', cause: 'Stuck brake caliper', component: 'brakes', severity_weight: 0.8 },
  { symptom: 'clunking over bumps', cause: 'Worn shock absorbers', component: 'suspension', severity_weight: 0.8 },
  { symptom: 'clunking over bumps', cause: 'Worn ball joints', component: 'suspension', severity_weight: 0.9 },
  { symptom: 'excessive bouncing', cause: 'Failed shock absorbers', component: 'suspension', severity_weight: 0.85 },
  
  // Tyre symptoms
  { symptom: 'uneven tyre wear', cause: 'Wheel alignment off', component: 'tyres', severity_weight: 0.7 },
  { symptom: 'uneven tyre wear', cause: 'Worn suspension', component: 'suspension', severity_weight: 0.8 },
  { symptom: 'uneven tyre wear', cause: 'Improper inflation', component: 'tyres', severity_weight: 0.5 },
  { symptom: 'tyre pressure low', cause: 'Puncture/leak', component: 'tyres', severity_weight: 0.6 },
  { symptom: 'tyre pressure low', cause: 'Valve stem leak', component: 'tyres', severity_weight: 0.4 },
  
  // AC/Heating symptoms
  { symptom: 'ac not cooling', cause: 'Low refrigerant', component: 'ac', severity_weight: 0.7 },
  { symptom: 'ac not cooling', cause: 'Compressor failure', component: 'ac', severity_weight: 0.9 },
  { symptom: 'ac not cooling', cause: 'Clogged condenser', component: 'ac', severity_weight: 0.6 },
  { symptom: 'ac smells bad', cause: 'Mold in evaporator', component: 'ac', severity_weight: 0.4 },
  { symptom: 'ac smells bad', cause: 'Cabin filter dirty', component: 'ac', severity_weight: 0.3 },
  
  // General
  { symptom: 'vibration at high speed', cause: 'Wheel balance issue', component: 'tyres', severity_weight: 0.6 },
  { symptom: 'vibration at high speed', cause: 'Driveshaft issue', component: 'transmission', severity_weight: 0.8 },
  { symptom: 'burning smell', cause: 'Oil leak on exhaust', component: 'engine', severity_weight: 0.8 },
  { symptom: 'burning smell', cause: 'Overheating brakes', component: 'brakes', severity_weight: 0.9 },
  { symptom: 'burning smell', cause: 'Clutch slipping', component: 'transmission', severity_weight: 0.8 },
  { symptom: 'fluid leak', cause: 'Oil leak', component: 'engine', severity_weight: 0.7 },
  { symptom: 'fluid leak', cause: 'Coolant leak', component: 'cooling', severity_weight: 0.8 },
  { symptom: 'fluid leak', cause: 'Brake fluid leak', component: 'brakes', severity_weight: 0.95 },
  { symptom: 'fluid leak', cause: 'Transmission fluid leak', component: 'transmission', severity_weight: 0.8 },
];

function seed() {
  console.log('Seeding maintenance_rules...');
  const insRule = db.prepare('INSERT OR REPLACE INTO maintenance_rules (component, fuel_type, interval_km, interval_months) VALUES (?,?,?,?)');
  for (const r of maintenanceRules) {
    insRule.run(r.component, r.fuel_type, r.interval_km, r.interval_months);
  }

  console.log('Seeding cost_table...');
  const insCost = db.prepare('INSERT OR REPLACE INTO cost_table (component, vehicle_category, cost_min, cost_max) VALUES (?,?,?,?)');
  for (const c of costTable) {
    insCost.run(c.component, c.vehicle_category, c.cost_min, c.cost_max);
  }

  console.log('Seeding symptom_kb...');
  const insSymptom = db.prepare('INSERT OR REPLACE INTO symptom_kb (symptom, cause, component, severity_weight) VALUES (?,?,?,?)');
  for (const s of symptomKB) {
    insSymptom.run(s.symptom, s.cause, s.component, s.severity_weight);
  }

  console.log('Seeding complete!');
}

if (require.main === module) {
  seed();
}

module.exports = { maintenanceRules, costTable, symptomKB };