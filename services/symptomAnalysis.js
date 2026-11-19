// services/symptomAnalysis.js — Symptom analysis with comprehensive keyword matching and action recommendations
const db = require('../db');
const { getLatestServicesByType } = require('./maintenanceUtils');

const SYMPTOM_KEYWORDS = {
  'unusual engine noise': ['unusual engine noise', 'engine making unusual noise', 'engine noise', 'strange noise', 'knocking sound', 'rattling', 'ticking', 'engine sound', 'unusual noise', 'weird noise', 'odd noise', 'engine making noise', 'noise from engine', 'engine sound weird', 'abnormal engine noise'],
  'engine knocking': ['engine knocking', 'knocking', 'pinging', 'detonation', 'engine knock'],
  'rough idle': ['rough idle', 'shaking at idle', 'engine shaking', 'idle rough', 'car shaking idle', 'vibration at idle', 'rough idling'],
  'reduced power': ['reduced power', 'loss of power', 'no power', 'sluggish', 'slow acceleration', 'power loss', 'car has no power', 'weak acceleration', 'no pickup', 'lack of power'],
  'mileage decreased': ['mileage decreased', 'mileage drop', 'mileage dropped', 'fuel economy down', 'poor mileage', 'less mileage', 'bad fuel economy', 'km per liter down', 'mileage reduced', 'fuel consumption up', 'getting less km', 'mileage gone down', 'low mileage', 'poor fuel efficiency', 'fuel mileage drop', 'low fuel mileage', 'decreased mileage', 'dropped mileage', 'reduced mileage', 'high fuel consumption', 'drinking fuel', 'drinking petrol', 'giving less average', 'less average', 'poor average', 'low average', 'average dropped', 'average decreased', 'mileage issue', 'mileage problem', 'poor fuel economy'],
  'check engine light': ['check engine light', 'check engine', 'cel', 'engine light', 'malfunction indicator', 'check engine light on', 'engine warning light', 'engine warning', 'engine malfunction', 'check engine indicator', 'check engine lamp', 'engine check', 'check-engine', 'check engine light is on', 'engine light is on', 'check engine icon'],
  'excessive exhaust smoke': ['excessive exhaust smoke', 'smoke from exhaust', 'exhaust smoke', 'blue smoke', 'white smoke', 'black smoke', 'smoke from tailpipe', 'exhaust smoking'],
  'engine overheating': ['engine overheating', 'overheating', 'engine hot', 'temperature high', 'coolant boiling', 'temp gauge high', 'running hot', 'car overheating'],
  'oil leak': ['oil leak', 'oil dripping', 'oil puddle', 'oil spots', 'leaking oil', 'oil on ground', 'oil under car'],
  'brake feels weak': ['brake feels weak', 'break feels weak', 'weak brake', 'weak break', 'weak brakes', 'weak breaks', 'brakes weak', 'breaks weak', 'poor braking', 'poor breaking', 'brakes not working', 'breaks not working', 'longer stopping', 'brakes not stopping', 'breaks not stopping', 'soft brakes', 'soft breaks', 'brake pedal soft', 'break pedal soft', 'have to press hard', 'brakes feel spongy', 'breaks feel spongy', 'spongy brake', 'spongy break', 'brake spongy', 'break spongy', 'brakes feel weak', 'breaks feel weak', 'brake weak', 'break weak'],
  'brake squealing': ['brake squealing', 'break squealing', 'brake squeal', 'break squeal', 'squeaking brakes', 'squeaking breaks', 'brake noise', 'break noise', 'screeching brakes', 'screeching breaks', 'brakes squeak', 'breaks squeak', 'high pitched brake noise'],
  'brake grinding': ['brake grinding', 'break grinding', 'grinding noise brakes', 'grinding noise breaks', 'metal grinding', 'brakes grind', 'breaks grind', 'grinding when braking', 'grinding when breaking'],
  'brake vibration': ['brake vibration', 'break vibration', 'shaking when braking', 'shaking when breaking', 'pulsating brake', 'pulsating break', 'steering shakes when braking', 'steering shakes when breaking', 'car shakes when braking', 'car shakes when breaking'],
  'spongy brake pedal': ['spongy brake pedal', 'spongy break pedal', 'spongy brakes', 'spongy breaks', 'soft brake pedal', 'soft break pedal', 'brake pedal goes down', 'break pedal goes down', 'brake pedal sinks', 'break pedal sinks', 'mushy brakes', 'mushy breaks'],
  'car pulls when braking': ['car pulls when braking', 'car pulls when breaking', 'pulls when braking', 'pulls when breaking', 'car pulls left braking', 'car pulls right braking', 'car pulls left breaking', 'car pulls right breaking', 'veers when braking', 'veers when breaking'],
  'hard to start': ['hard to start', 'difficult to start', 'won\'t start', 'starting problem', 'cranks but no start', 'car won\'t start', 'takes long to start', 'hard starting', 'trouble starting'],
  'clicking when starting': ['clicking when starting', 'clicking noise start', 'click when starting', 'starter click', 'clicking sound when starting', 'single click when starting'],
  'slow cranking': ['slow cranking', 'slow crank', 'slow turnover', 'weak crank', 'engine cranks slow', 'slow to turn over'],
  'battery warning light': ['battery warning light', 'battery light', 'battery warning', 'alternator light', 'charge light', 'battery light on', 'red battery light'],
  'gear shifting hard': ['gear shifting hard', 'hard shifting', 'difficult gear change', 'stiff gears', 'gear stick hard', 'hard to shift gears', 'gears not engaging'],
  'gear slipping': ['gear slipping', 'slipping gears', 'transmission slipping', 'revs but no acceleration', 'gears slip', 'transmission slips'],
  'transmission noise': ['transmission noise', 'gearbox noise', 'whining transmission', 'noise from gearbox', 'transmission whine'],
  'steering vibration': ['steering vibration', 'steering shake', 'steering wheel vibration', 'wheel shake', 'steering wheel shakes', 'vibration in steering'],
  'car pulls to one side': ['car pulls to one side', 'car pulls left', 'car pulls right', 'pulls to side', 'drifts left', 'drifts right', 'car drifts', 'steering pulls'],
  'clunking over bumps': ['clunking over bumps', 'clunking suspension', 'noise over bumps', 'knocking suspension', 'clunk over bumps', 'clunk when hitting bumps', 'suspension noise'],
  'excessive bouncing': ['excessive bouncing', 'bouncy ride', 'excessive bounce', 'car bounces', 'suspension soft', 'car keeps bouncing', 'bounces after bumps'],
  'uneven tyre wear': ['uneven tyre wear', 'uneven tire wear', 'tyre wear uneven', 'one side worn', 'tyres wearing uneven', 'inner edge wear', 'outer edge wear'],
  'tyre pressure low': ['tyre pressure low', 'low tire pressure', 'flat tire', 'tyre losing air', 'low pressure', 'tyre flat', 'pressure low'],
  'ac not cooling': ['ac not cooling', 'ac not cold', 'aircon not working', 'ac warm', 'ac blowing hot', 'air conditioning not cold'],
  'ac smells bad': ['ac smells bad', 'ac smell', 'bad smell ac', 'musty ac', 'ac odor', 'smell from vents', 'ac smells'],
  'vibration at high speed': ['vibration at high speed', 'vibration high speed', 'shaking at speed', 'steering shake highway', 'car shakes at high speed', 'vibration on highway'],
  'burning smell': ['burning smell', 'burnt smell', 'smell of burning', 'burning odor', 'burnt rubber smell', 'burning clutch smell'],
  'fluid leak': ['fluid leak', 'leaking fluid', 'puddle under car', 'dripping fluid', 'leak under car', 'fluid on ground']
};

const RECOMMENDED_ACTIONS = {
  'Low oil level / oil degradation': 'Check engine oil dipstick immediately; top up with manufacturer-recommended oil grade or perform complete engine oil and filter replacement.',
  'Worn timing chain/belt': 'Schedule immediate inspection of the timing belt/chain tensioner to prevent catastrophic internal engine damage.',
  'Engine bearing wear': 'Obtain professional engine diagnostics; minimize vehicle load and avoid high RPMs until inspected.',
  'Low octane fuel / carbon buildup': 'Refuel with recommended octane rating fuel and apply an approved fuel system / injector cleaner.',
  'Worn piston rings': 'Perform cylinder compression and leak-down testing at an authorized automotive service center.',
  'Dirty fuel injectors': 'Clean fuel injectors using specialized ultrasonic cleaning or a high-quality fuel injector additive.',
  'Vacuum leak': 'Inspect vacuum lines, intake manifold gaskets, and PCV valve for air leaks or hissing sounds.',
  'Faulty spark plugs': 'Inspect electrode wear and gap; replace spark plug set and check ignition coil boots.',
  'Clogged air filter': 'Inspect and replace engine air filter element; clear any debris inside the airbox.',
  'Fuel system issue': 'Test fuel pump pressure and replace fuel filter if restricted.',
  'Turbocharger fault (if applicable)': 'Inspect turbocharger wastegate, boost hoses, and check for shaft play or oil blow-by.',
  'Oxygen sensor failure': 'Perform OBD-II diagnostic scan to verify sensor bank and replace the faulty O2 sensor.',
  'Catalytic converter issue': 'Scan for catalytic converter efficiency codes; inspect exhaust backpressure.',
  'Loose fuel cap': 'Ensure fuel filler cap is tightened until it clicks securely.',
  'Oil burning (worn rings/valves)': 'Inspect valve stem seals and PCV system; monitor oil consumption closely.',
  'Coolant leak (head gasket)': 'Stop driving; inspect cylinder head gasket and check for coolant contamination in engine oil.',
  'Rich fuel mixture': 'Inspect mass airflow (MAF) sensor, oxygen sensors, and fuel pressure regulator.',
  'Coolant leak': 'Inspect radiator, water hoses, and water pump for leaks; top up coolant with correct antifreeze ratio.',
  'Thermostat failure': 'Replace engine thermostat valve and bleed air from cooling circuit.',
  'Water pump failure': 'Inspect water pump bearing and weep hole; replace water pump and drive belt.',
  'Worn gaskets/seals': 'Inspect valve cover gasket and oil pan gasket for seepage; replace compromised seals.',
  'Loose drain plug/filter': 'Verify engine oil drain plug washer and oil filter are torqued to specification.',
  'Under-inflated tyres': 'Inflate all tyres to manufacturer-specified cold PSI; check for slow punctures or valve leaks.',
  'Faulty oxygen sensor': 'Scan diagnostic error codes and replace malfunctioning oxygen sensor.',
  'Spark plug wear': 'Replace spark plugs with factory-spec iridium/platinum plugs; check ignition coils.',
  'Fuel injector issues': 'Clean or calibrate fuel injectors to ensure balanced fuel atomization.',
  'Worn brake pads': 'Inspect brake pad friction lining thickness; replace brake pads and check brake rotor surface.',
  'Air in brake lines': 'Perform complete hydraulic brake bleeding to purge trapped air bubbles and restore firm pedal feel.',
  'Brake fluid leak': 'Inspect master cylinder, brake calipers, and wheel cylinders immediately; do not drive if fluid is low.',
  'Worn brake pads (wear indicator)': 'Acoustic wear indicator is contacting rotor. Replace brake pads soon to avoid rotor scoring.',
  'Glazed brake pads': 'Inspect brake pads and rotor surfaces for glazing; resurface rotors and replace pads if needed.',
  'Completely worn pads (metal on metal)': 'Stop driving immediately; replace brake pads and rotors to restore safe braking performance.',
  'Warped brake discs': 'Measure rotor thickness variation and runout; resurface or replace brake discs/rotors.',
  'Brake fluid contamination': 'Flush and replace hydraulic brake fluid with fresh DOT 3 / DOT 4 fluid as recommended.',
  'Stuck caliper': 'Inspect and lubricate caliper guide pins; replace caliper if piston is seized.',
  'Uneven brake pad wear': 'Clean and lubricate brake caliper slider pins and replace pad hardware clips.',
  'Weak battery': 'Test battery state of health and terminal voltage; recharge or replace battery if failing load test.',
  'Faulty starter motor': 'Test starter solenoid current draw and inspect starter wiring harness.',
  'Corroded battery terminals': 'Clean battery terminals and cable ends with terminal cleaner; apply dielectric grease.',
  'Dead battery': 'Test battery capacity; replace battery if unable to sustain cold cranking current.',
  'Faulty starter solenoid': 'Inspect starter solenoid relay and electrical ignition switch connections.',
  'Slow cranking': 'Check battery charge level, starter motor condition, and chassis ground cables.',
  'Parasitic drain': 'Perform dark current test with multimeter to isolate circuit causing battery discharge.',
  'Alternator failure': 'Check charging output voltage (13.8V - 14.5V); replace alternator if charging circuit is failing.',
  'Loose alternator belt': 'Inspect serpentine/alternator drive belt tension and replace if glazed or cracked.',
  'Battery reaching end of life': 'Battery is near end of lifespan (typically 3-5 years); replace preventively.',
  'Low transmission fluid': 'Check transmission fluid level and color; top up or flush fluid if degraded.',
  'Worn clutch (manual)': 'Inspect clutch pedal free play and clutch release bearing; replace clutch kit if slipping.',
  'Transmission solenoid fault': 'Scan transmission control module (TCM) for shift solenoid trouble codes.',
  'Worn clutch plates': 'Replace worn clutch friction discs and inspect flywheel surface.',
  'Worn bearings': 'Inspect gearbox and wheel bearings for growling or play; replace worn bearings.',
  'Unbalanced wheels': 'Perform computer-controlled dynamic wheel balancing on all tyres.',
  'Bent wheel rim': 'Inspect rim bead and barrel for deformation; repair or replace damaged wheel rim.',
  'Worn suspension components': 'Inspect lower control arms, ball joints, and sway bar links for play or torn boots.',
  'Wheel alignment off': 'Perform computerized 4-wheel laser alignment and steering angle sensor calibration.',
  'Uneven tyre pressure': 'Inflate all tyres evenly to the specified vehicle placard pressure.',
  'Worn shock absorbers': 'Inspect shock absorbers / struts for hydraulic fluid leakage and bounce damping.',
  'Worn ball joints': 'Inspect suspension ball joints for play and torn dust boots; replace if worn.',
  'Failed shock absorbers': 'Replace worn shock absorbers / struts in axle pairs (front or rear).',
  'Uneven tyre wear': 'Check wheel alignment, inspect suspension bushings, and perform tyre rotation.',
  'Improper inflation': 'Check and adjust tyre pressures weekly when tyres are cold.',
  'Puncture/leak': 'Inspect tyre tread for nails or glass; repair puncture with approved patch-plug.',
  'Valve stem leak': 'Inspect tyre valve stem core and replace valve stem.',
  'Low refrigerant': 'Perform vacuum test on AC circuit and recharge with correct refrigerant volume.',
  'Compressor failure': 'Inspect AC compressor clutch engagement and system high/low pressures.',
  'Clogged condenser': 'Carefully wash road debris, insects, and dirt from AC condenser cooling fins.',
  'Mold in evaporator': 'Perform evaporator anti-bacterial foam cleaning and replace cabin filter.',
  'Cabin filter dirty': 'Replace cabin / pollen filter to restore cabin airflow and eliminate odors.',
  'Wheel balance issue': 'Perform high-speed wheel balancing and inspect for tyre flat-spots.',
  'Driveshaft issue': 'Inspect driveshaft CV joints and boots for tears, grease leakage, or play.',
  'Oil leak on exhaust': 'Locate oil leak source dripping onto exhaust system and replace leaking seal.',
  'Overheating brakes': 'Check for binding caliper pistons or stuck handbrake; allow brakes to cool.',
  'Clutch slipping': 'Check clutch cable/hydraulic release cylinder; replace clutch assembly if friction material is worn.',
  'Low fluid level': 'Check all fluid reservoirs (brake, transmission, coolant, power steering); top up with specified fluids and inspect for leaks.',
  'Stuck brake caliper': 'Inspect brake caliper pistons and slider pins; clean, lubricate, or replace seized caliper assembly.',
  'Worn suspension': 'Inspect control arms, bushings, tie rods, and strut mounts; replace worn suspension components to restore stability.',
  'Oil leak': 'Inspect valve cover gasket, oil filter seal, and oil pan drain plug; clean oil residue and replace compromised seals.',
  'Transmission fluid leak': 'Inspect transmission pan gasket, cooler lines, and axle seals; repair leak and refill with recommended transmission fluid.'
};

function normalizeSymptomText(text) {
  if (!text) return '';
  let str = String(text).toLowerCase().trim();
  // Minor phonetic / typo normalization:
  str = str.replace(/\bbreaks?\b/g, (m) => m === 'breaks' ? 'brakes' : 'brake');
  str = str.replace(/\bbreaking\b/g, 'braking');
  str = str.replace(/\btires?\b/g, (m) => m === 'tires' ? 'tyres' : 'tyre');
  str = str.replace(/\bpedels?\b/g, 'pedal');
  str = str.replace(/\bpadels?\b/g, 'pedal');
  str = str.replace(/\bengins?\b/g, 'engine');
  str = str.replace(/\bdiscs?\b/g, 'disk');
  str = str.replace(/\bleeks?\b/g, 'leak');
  str = str.replace(/\ba\/c\b/g, 'ac');
  str = str.replace(/\baircon\b/g, 'ac');
  return str;
}

function escapeRegex(string) {
  return string.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function extractSymptomsKeyword(text) {
  if (!text) return [];
  const normalized = normalizeSymptomText(text);
  const rawLower = String(text || '').toLowerCase();
  const found = [];
  
  // 1. Direct synonym matching using boundary-aware regex to prevent substring collisions (e.g. 'cel' in 'acceleration')
  for (const [canonical, keywords] of Object.entries(SYMPTOM_KEYWORDS)) {
    for (const kw of keywords) {
      const kwNorm = normalizeSymptomText(kw);
      if (kwNorm.length <= 4) {
        const re = new RegExp('\\b' + escapeRegex(kwNorm) + '\\b', 'i');
        if (re.test(normalized) || re.test(rawLower)) {
          found.push(canonical);
          break;
        }
      } else {
        const re = new RegExp('\\b' + escapeRegex(kwNorm) + '\\b', 'i');
        if (re.test(normalized) || normalized.includes(kwNorm) || rawLower.includes(kw.toLowerCase())) {
          found.push(canonical);
          break;
        }
      }
    }
  }
  
  // 2. Token combination matching scoped to individual clauses (separated by commas, 'and', 'plus', periods)
  // This prevents words in one clause from bleeding into another (e.g. 'poor fuel economy, brake squealing' falsely triggering 'brake feels weak')
  const clauses = normalized.split(/[,;\n\.]+|\band\b|\bplus\b|\balso\b/).map(c => c.trim()).filter(Boolean);
  
  for (const clause of clauses) {
    if (!found.includes('brake feels weak')) {
      const hasBrake = /\b(brake|braking)\b/.test(clause);
      const hasWeak = /\b(weak|soft|spongy|poor|sinking|not working|not stopping|hard to press|press hard|spongy pedal)\b/.test(clause);
      if (hasBrake && hasWeak && !clause.includes('squeal') && !clause.includes('grind')) {
        found.push('brake feels weak');
      }
    }
    if (!found.includes('unusual engine noise')) {
      const hasEngine = /\b(engine|motor)\b/.test(clause);
      const hasNoise = /\b(noise|sound|rattl|knock|tick|odd sound|weird sound|strange sound)\b/.test(clause);
      if (hasEngine && hasNoise) {
        found.push('unusual engine noise');
      }
    }
    if (!found.includes('mileage decreased')) {
      const hasFuel = /\b(mileage|fuel|average|consumption|km per liter|km\/l)\b/.test(clause);
      const hasDrop = /\b(decreas|drop|low|poor|less|bad|reduc|down|gone down|drinking)\b/.test(clause);
      if (hasFuel && hasDrop) {
        found.push('mileage decreased');
      }
    }
    if (!found.includes('hard to start')) {
      const hasStart = /\b(start|crank)\b/.test(clause);
      const hasHard = /\b(hard|difficult|trouble|problem|won't|wont|slow|takes long)\b/.test(clause);
      if (hasStart && hasHard) {
        found.push('hard to start');
      }
    }
    if (!found.includes('ac not cooling')) {
      const hasAc = /\b(ac|air conditioning|aircon)\b/.test(clause);
      const hasWarm = /\b(not cooling|not cold|warm|hot|blowing hot|blowing warm|not working)\b/.test(clause);
      if (hasAc && hasWarm && !clause.includes('smell') && !clause.includes('odor')) {
        found.push('ac not cooling');
      }
    }
    if (!found.includes('vibration at high speed')) {
      const hasVibe = /\b(vibrat|shak)\b/.test(clause);
      const hasSpeed = /\b(speed|highway|fast|driving fast)\b/.test(clause);
      if (hasVibe && hasSpeed && !clause.includes('brake') && !clause.includes('braking')) {
        found.push('vibration at high speed');
      }
    }
    if (!found.includes('steering vibration')) {
      const hasSteer = /\b(steering|wheel)\b/.test(clause);
      const hasVibe = /\b(vibrat|shak|wobbl)\b/.test(clause);
      if (hasSteer && hasVibe && !clause.includes('brake') && !clause.includes('braking')) {
        found.push('steering vibration');
      }
    }
  }
  
  return [...new Set(found)];
}

async function extractSymptoms(text) {
  return extractSymptomsKeyword(text);
}

function mapComponentToCostComponent(component) {
  const mapping = {
    'engine': 'engine_repair',
    'brakes': 'brake_pads',
    'battery': 'battery',
    'tyres': 'tyres',
    'fluids_filters': 'filter_change',
    'cooling': 'coolant',
    'transmission': 'transmission',
    'suspension': 'suspension',
    'ac': 'ac_service'
  };
  return mapping[component] || component;
}

function getDiagnosisCost(cause, component, vehicleCategory = 'car') {
  const specificCostMap = {
    // Engine / Combustion
    'Low oil level / oil degradation': { min: 1200, max: 2800 },
    'Worn timing chain/belt': { min: 4000, max: 12000 },
    'Engine bearing wear': { min: 12000, max: 35000 },
    'Low octane fuel / carbon buildup': { min: 800, max: 2500 },
    'Worn piston rings': { min: 15000, max: 40000 },
    'Dirty fuel injectors': { min: 1200, max: 3500 },
    'Fuel injector issues': { min: 1500, max: 4500 },
    'Vacuum leak': { min: 800, max: 2500 },
    'Faulty spark plugs': { min: 800, max: 2500 },
    'Spark plug wear': { min: 800, max: 2500 },
    'Clogged air filter': { min: 500, max: 1500 },
    'Fuel system issue': { min: 2000, max: 8000 },
    'Turbocharger fault (if applicable)': { min: 15000, max: 45000 },
    'Oxygen sensor failure': { min: 2500, max: 6000 },
    'Faulty oxygen sensor': { min: 2500, max: 6000 },
    'Catalytic converter issue': { min: 8000, max: 25000 },
    'Loose fuel cap': { min: 100, max: 500 },
    'Oil burning (worn rings/valves)': { min: 10000, max: 30000 },
    'Coolant leak (head gasket)': { min: 12000, max: 35000 },
    'Rich fuel mixture': { min: 1500, max: 5000 },
    'Worn gaskets/seals': { min: 2500, max: 7500 },
    'Loose drain plug/filter': { min: 300, max: 800 },
    'Oil leak': { min: 1500, max: 4500 },
    'Oil leak on exhaust': { min: 1500, max: 4500 },
    
    // Cooling
    'Coolant leak': { min: 1000, max: 3000 },
    'Thermostat failure': { min: 1200, max: 3500 },
    'Water pump failure': { min: 3000, max: 8000 },

    // Brakes
    'Worn brake pads': { min: 1800, max: 4500 },
    'Worn brake pads (wear indicator)': { min: 1800, max: 4500 },
    'Glazed brake pads': { min: 1500, max: 3500 },
    'Completely worn pads (metal on metal)': { min: 3500, max: 9000 },
    'Warped brake discs': { min: 3000, max: 8000 },
    'Air in brake lines': { min: 600, max: 1500 },
    'Brake fluid leak': { min: 1200, max: 3500 },
    'Brake fluid contamination': { min: 800, max: 2000 },
    'Stuck caliper': { min: 2500, max: 6500 },
    'Stuck brake caliper': { min: 2500, max: 6500 },
    'Uneven brake pad wear': { min: 1800, max: 4500 },
    'Overheating brakes': { min: 1500, max: 4000 },

    // Battery / Electrical
    'Weak battery': { min: 2800, max: 6500 },
    'Dead battery': { min: 2800, max: 6500 },
    'Battery reaching end of life': { min: 2800, max: 6500 },
    'Corroded battery terminals': { min: 200, max: 600 },
    'Faulty starter motor': { min: 3000, max: 8000 },
    'Faulty starter solenoid': { min: 1200, max: 3500 },
    'Alternator failure': { min: 4000, max: 10000 },
    'Loose alternator belt': { min: 400, max: 1200 },
    'Slow cranking': { min: 800, max: 3000 },
    'Parasitic drain': { min: 600, max: 2000 },

    // Transmission / Drivetrain
    'Low transmission fluid': { min: 1000, max: 2800 },
    'Transmission fluid leak': { min: 1500, max: 4500 },
    'Transmission solenoid fault': { min: 4000, max: 12000 },
    'Worn clutch (manual)': { min: 6000, max: 16000 },
    'Worn clutch plates': { min: 5000, max: 15000 },
    'Clutch slipping': { min: 5000, max: 15000 },
    'Worn bearings': { min: 3000, max: 9000 },
    'Driveshaft issue': { min: 3500, max: 12000 },
    'Low fluid level': { min: 400, max: 1200 },

    // Tyres / Steering / Suspension
    'Under-inflated tyres': { min: 100, max: 300 },
    'Uneven tyre pressure': { min: 100, max: 300 },
    'Improper inflation': { min: 100, max: 300 },
    'Puncture/leak': { min: 150, max: 400 },
    'Valve stem leak': { min: 150, max: 400 },
    'Wheel alignment off': { min: 500, max: 1200 },
    'Unbalanced wheels': { min: 400, max: 1000 },
    'Wheel balance issue': { min: 400, max: 1000 },
    'Bent wheel rim': { min: 800, max: 2500 },
    'Uneven tyre wear': { min: 800, max: 2500 },
    'Worn shock absorbers': { min: 4500, max: 13000 },
    'Failed shock absorbers': { min: 5000, max: 14000 },
    'Worn ball joints': { min: 2500, max: 7000 },
    'Worn suspension': { min: 4000, max: 14000 },
    'Worn suspension components': { min: 3500, max: 12000 },

    // AC / Climate
    'Low refrigerant': { min: 1200, max: 2800 },
    'Compressor failure': { min: 8000, max: 22000 },
    'Clogged condenser': { min: 600, max: 1800 },
    'Mold in evaporator': { min: 800, max: 2200 },
    'Cabin filter dirty': { min: 400, max: 1200 }
  };
  
  if (specificCostMap[cause]) {
    const mult = vehicleCategory === 'two-wheeler' ? 0.35 : 1.0;
    return {
      costMin: Math.round(specificCostMap[cause].min * mult),
      costMax: Math.round(specificCostMap[cause].max * mult)
    };
  }
  
  const mapped = mapComponentToCostComponent(component);
  const cost = db.prepare('SELECT cost_min, cost_max FROM cost_table WHERE component = ? AND vehicle_category = ?')
    .get(mapped, vehicleCategory) || db.prepare('SELECT cost_min, cost_max FROM cost_table WHERE component = ?').get(mapped);
  
  if (cost && cost.cost_max > 0) {
    return { costMin: cost.cost_min, costMax: cost.cost_max };
  }
  return { costMin: 800, costMax: 2500 };
}

function supportsManualClutch(vehicle) {
  if (!vehicle) return true;
  const fuel = (vehicle.fuel_type || '').toLowerCase();
  if (fuel === 'ev' || fuel === 'electric') return false;
  
  const model = (vehicle.model || '').toLowerCase();
  const brand = (vehicle.brand || '').toLowerCase();
  const trans = (vehicle.transmission || '').toLowerCase();
  
  if (trans.includes('auto') || trans.includes('at') || trans.includes('cvt') || trans.includes('dct') || trans.includes('amt') || trans.includes('dsg') || trans.includes('electric')) {
    return false;
  }
  
  // Automatic indicators in model string
  const autoIndicators = ['automatic', 'cvt', 'amt', 'dct', 'dsg', 'torque converter', 'e-cvt', 'at '];
  if (autoIndicators.some(ai => model.includes(ai))) return false;
  
  // Gearless / Automatic scooters (CVT centrifugal without manual clutch)
  const gearlessScooters = [
    'activa', 'jupiter', 'dio', 'access', 'scooter', 'scooty', 'ntorq', 
    'burgman', 'aerox', 'chetak', 'ola', 'ather', 'iqube', 'fascino', 
    'rayzr', 'pleasure', 'maestro', 'destini', 'grazzia', 'pep'
  ];
  if (gearlessScooters.some(sc => model.includes(sc) || brand.includes(sc))) return false;
  
  return true;
}

function analyzeSymptoms(vehicleId, symptoms) {
  if (!symptoms || symptoms.length === 0) return [];
  
  // Deduplicate input symptoms so no symptom is processed multiple times
  const uniqueSymptoms = [...new Set(symptoms)];
  
  const results = [];
  const seenCauses = new Set();
  const vehicle = db.prepare('SELECT * FROM vehicles WHERE id = ?').get(vehicleId);
  const latestServices = vehicle ? getLatestServicesByType(vehicleId) : {};
  const model = (vehicle?.model || '').toLowerCase();
  const brand = (vehicle?.brand || '').toLowerCase();
  const twoWheelers = ['activa', 'jupiter', 'scooter', 'pulsar', 'splendor', 'shine', 'bullet', 'classic', 'apache', 'duke', 'platina', 'access', 'dio', 'passion', 'hero', 'bajaj', 'tvs', 'royal enfield', 'yamaha'];
  const vehicleCategory = twoWheelers.some(tw => model.includes(tw) || brand.includes(tw)) ? 'two-wheeler' : 'car';
  
  // Allocate top causes per symptom:
  // - 1 symptom: show all causes (up to 5)
  // - 2 symptoms: show up to 4 causes each
  // - 3+ symptoms: show top 3 causes each so every symptom is represented clearly without truncation
  const maxCausesPerSymptom = uniqueSymptoms.length === 1 ? 5 : (uniqueSymptoms.length === 2 ? 4 : 3);
  
  for (const symptom of uniqueSymptoms) {
    const causes = db.prepare('SELECT * FROM symptom_kb WHERE symptom = ? ORDER BY severity_weight DESC').all(symptom);
    const symptomResults = [];
    
    for (const cause of causes) {
      // Only predict clutch-related problems when transmission type supports it
      const isClutchCause = cause.component === 'transmission' && cause.cause.toLowerCase().includes('clutch');
      if (isClutchCause && !supportsManualClutch(vehicle)) {
        continue;
      }
      
      let confidence = cause.severity_weight;
      
      if (cause.component === 'engine' && vehicle) {
        const oilService = latestServices['oil_change'];
        if (oilService) {
          const kmSinceOil = vehicle.current_mileage - oilService.mileage;
          if (kmSinceOil > 10000) confidence = Math.min(1, confidence + 0.15);
        }
      }
      
      if (cause.component === 'brakes' && vehicle) {
        const brakeService = latestServices['brake_inspection'];
        if (brakeService) {
          const kmSinceBrake = vehicle.current_mileage - brakeService.mileage;
          if (kmSinceBrake > 30000) confidence = Math.min(1, confidence + 0.2);
        }
      }
      
      let urgency = 'Low';
      if (cause.severity_weight >= 0.9) urgency = 'High';
      else if (cause.severity_weight >= 0.7) urgency = 'Medium';
      
      const safetyCritical = ['brakes', 'steering', 'cooling'];
      if (safetyCritical.includes(cause.component) && cause.severity_weight >= 0.8) {
        urgency = 'High';
      }
      
      const { costMin, costMax } = getDiagnosisCost(cause.cause, cause.component, vehicleCategory);
      const action = RECOMMENDED_ACTIONS[cause.cause] || `Have an automotive technician inspect the ${cause.component} system to physically diagnose and resolve this issue.`;
      
      symptomResults.push({
        symptom,
        reportedSymptom: symptom.charAt(0).toUpperCase() + symptom.slice(1),
        cause: cause.cause,
        component: cause.component,
        confidence: Math.round(confidence * 100),
        urgency,
        costMin,
        costMax,
        action,
        status: 'Unconfirmed',
        isConfirmed: false,
        explanation: `Reported symptom "${symptom}" matches possible unconfirmed cause "${cause.cause}" affecting ${cause.component}. Physical workshop inspection required to confirm diagnosis. Confidence: ${Math.round(confidence * 100)}%.`
      });
    }
    
    // Sort this symptom's causes by confidence descending
    symptomResults.sort((a, b) => b.confidence - a.confidence);
    
    let addedForSymptom = 0;
    for (const r of symptomResults) {
      // Normalize cause string to prevent duplicate cards across synonyms/symptoms
      const normCause = r.cause.toLowerCase().replace(/^(faulty\s+|failure\s+of\s+)/, '').replace(/\s+failure$/, '').trim();
      if (seenCauses.has(normCause) || seenCauses.has(r.cause.toLowerCase())) {
        continue;
      }
      results.push(r);
      seenCauses.add(normCause);
      seenCauses.add(r.cause.toLowerCase());
      addedForSymptom++;
      if (addedForSymptom >= maxCausesPerSymptom) break;
    }
    
    // Safety guarantee: if all causes were already seen, include top cause so this symptom is never omitted
    if (addedForSymptom === 0 && symptomResults.length > 0) {
      results.push(symptomResults[0]);
    }
  }
  
  return results;
}

function checkSafetyBanner(symptoms, results) {
  const symSet = new Set(symptoms.map(s => s.toLowerCase()));
  
  // 1. Weak or soft brake pedal triggers an immediate brake safety alert
  if (symSet.has('brake feels weak') || symSet.has('spongy brake pedal') || symSet.has('brake failure') || symSet.has('brakes not working') || symSet.has('brake pedal goes to floor')) {
    return '⚠️ BRAKE SAFETY ALERT: Weak or soft brake pedal reported. High risk of reduced or complete brake failure. Stop driving immediately and have the brake hydraulic and friction system physically inspected by a qualified technician.';
  }

  // 2. Engine overheating triggers a cooling-system inspection alert
  if (symSet.has('engine overheating') || symSet.has('overheating')) {
    return '⚠️ COOLING SYSTEM ALERT: Engine overheating reported. Continued driving will cause severe cylinder head warping or engine seizure. Stop driving immediately and inspect coolant level, radiator, water pump, and thermostat.';
  }

  // 3. Engine knocking triggers an appropriate engine inspection recommendation
  if (symSet.has('engine knocking')) {
    return '⚠️ ENGINE INSPECTION RECOMMENDED: Engine knocking/detonation reported (unconfirmed causes include worn piston rings or carbon buildup/low octane). Professional engine compression and mechanical inspection recommended before further driving.';
  }

  const criticalSymptoms = [
    'steam from engine', 'smoke', 'fire', 'burning smell brakes',
    'steering failed', 'steering locked', 'can\'t steer'
  ];
  
  const text = symptoms.join(' ').toLowerCase();
  for (const critical of criticalSymptoms) {
    if (text.includes(critical)) {
      return '⚠️ SAFETY ALERT: Stop driving immediately and seek professional inspection. This indicates a critical safety hazard.';
    }
  }
  
  for (const r of results) {
    if (r.urgency === 'High' && ['brakes', 'cooling', 'steering'].includes(r.component)) {
      return `⚠️ SAFETY ALERT: Critical issue detected (${r.cause} — Unconfirmed). Immediate physical inspection recommended.`;
    }
  }
  
  return null;
}

async function processSymptomReport(vehicleId, rawText) {
  const symptoms = await extractSymptoms(rawText);
  if (!symptoms || symptoms.length === 0) {
    return {
      reportId: null,
      symptoms: [],
      analysis: [],
      safetyBanner: null,
      disclaimer: 'No recognized vehicle symptoms found. Please describe specific vehicle symptoms like weak brakes, engine noise, vibration, or warning lights.'
    };
  }

  // Canonical display: capitalize canonical symptoms, e.g. "Brake feels weak"
  const canonicalDisplay = symptoms.map(s => s.charAt(0).toUpperCase() + s.slice(1)).join(', ');
  const newSymKey = [...symptoms].sort().join('|');

  // Check if an existing report for this vehicle already has the same extracted symptoms
  const existingReports = db.prepare('SELECT * FROM symptom_reports WHERE vehicle_id = ? ORDER BY created_at DESC').all(vehicleId);
  let matchingReport = null;

  for (const r of existingReports) {
    try {
      const existingSyms = JSON.parse(r.extracted_symptoms || '[]');
      const existingKey = [...existingSyms].sort().join('|');
      if (existingKey === newSymKey) {
        matchingReport = r;
        break;
      }
    } catch (e) {}
  }

  let reportId;
  if (matchingReport) {
    // Save each user symptom check only once — update existing record
    reportId = matchingReport.id;
    db.prepare('UPDATE symptom_reports SET raw_text = ?, extracted_symptoms = ?, created_at = CURRENT_TIMESTAMP WHERE id = ?')
      .run(canonicalDisplay, JSON.stringify(symptoms), reportId);
    db.prepare('DELETE FROM diagnoses WHERE report_id = ?').run(reportId);
  } else {
    // New unique symptom check: insert once!
    reportId = db.prepare('INSERT INTO symptom_reports (vehicle_id, raw_text, extracted_symptoms) VALUES (?, ?, ?)')
      .run(vehicleId, canonicalDisplay, JSON.stringify(symptoms)).lastInsertRowid;
  }

  const analysis = analyzeSymptoms(vehicleId, symptoms);
  
  const insDiagnosis = db.prepare(`
    INSERT INTO diagnoses (report_id, cause, component, confidence, urgency, cost_min, cost_max, action, explanation)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);
  
  for (const a of analysis) {
    insDiagnosis.run(
      reportId,
      a.cause,
      a.component,
      a.confidence / 100,
      a.urgency,
      a.costMin,
      a.costMax,
      a.action,
      a.explanation
    );
  }
  
  const safetyBanner = checkSafetyBanner(symptoms, analysis);
  
  return {
    reportId,
    symptoms,
    analysis,
    safetyBanner,
    disclaimer: '⚠️ These are possible unconfirmed causes and not a certified mechanical diagnosis. Physical workshop inspection by a qualified mechanic is required before repair work. Costs are estimates only.'
  };
}

module.exports = { 
  extractSymptoms, 
  extractSymptomsKeyword, 
  normalizeSymptomText,
  analyzeSymptoms, 
  processSymptomReport,
  checkSafetyBanner,
  RECOMMENDED_ACTIONS,
  supportsManualClutch
};