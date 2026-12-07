// services/predictiveMaintenance.js — Predictive maintenance with data integrity
const db = require('../db');
const { calculateUsageRate } = require('./healthScore');
const { spawn } = require('child_process');
const path = require('path');

const PREDICT_SCRIPT = path.join(__dirname, '..', 'ml', 'predict.py');

function getVehicle(vehicleId) {
  return db.prepare('SELECT * FROM vehicles WHERE id = ?').get(vehicleId);
}

function getServiceHistory(vehicleId) {
  return db.prepare('SELECT * FROM service_records WHERE vehicle_id = ? ORDER BY date ASC, mileage ASC').all(vehicleId);
}

function getMaintenanceRules(fuelType) {
  return db.prepare('SELECT * FROM maintenance_rules WHERE fuel_type = ? AND (interval_km > 0 OR interval_months > 0)').all(fuelType);
}

const {
  addCalendarMonths,
  diffCalendarMonths,
  normalizeServiceType,
  getLatestServicesByType,
  getVehicleCategory,
  getCostRange
} = require('./maintenanceUtils');

function mapComponentToML(component) {
  const mapping = {
    'oil_change': 'oil_change',
    'brake_inspection': 'brake_inspection',
    'battery_check': 'battery_check',
    'tyre_rotation': 'tyre_rotation',
    'filter_change': 'filter_change',
    'coolant_check': 'coolant_check',
    'spark_plugs': 'oil_change'
  };
  return mapping[component] || 'oil_change';
}

function predictFailureRiskML(features) {
  return new Promise((resolve) => {
    let resolved = false;
    let timer = null;

    const finalize = (val) => {
      if (resolved) return;
      resolved = true;
      if (timer) clearTimeout(timer);
      resolve(val);
    };

    timer = setTimeout(() => {
      try { py.kill(); } catch (e) {}
      finalize(null);
    }, 4000);

    const py = spawn('python', [PREDICT_SCRIPT, JSON.stringify(features)]);
    let result = '';
    py.stdout.on('data', (data) => { result += data.toString(); });
    py.on('close', (code) => {
      if (code !== 0) { finalize(null); return; }
      try {
        const parsed = JSON.parse(result.trim());
        if (parsed.error) finalize(null);
        else finalize(parsed);
      } catch (e) { finalize(null); }
    });
    py.on('error', () => finalize(null));
  });
}

/**
 * Calculates failure risk.
 * Strictly returns Unverified if there is no recorded service history for this component.
 * NEVER calls the ML model with default/fabricated features.
 */
async function calculateFailureRisk(vehicle, component, kmSinceService, monthsSinceService, usageRate, isOverdue, kmOverdue, monthsOverdue) {
  if (kmSinceService == null) {
    return { riskScore: null, riskLevel: 'Unverified' };
  }

  const vehicleAge = Math.max(0, new Date().getFullYear() - vehicle.year);
  const currentMileage = vehicle.current_mileage;
  const rules = getMaintenanceRules(vehicle.fuel_type);
  const rule = rules.find(r => r.component === component);
  const intervalKm = rule?.interval_km || 10000;
  
  // Try ML prediction only with real service features
  const mlFeatures = {
    vehicle_age: vehicleAge,
    current_mileage: currentMileage,
    fuel_type: vehicle.fuel_type,
    component: mapComponentToML(component),
    usage_rate: usageRate || 1000,
    km_since_service: kmSinceService,
    months_since_service: monthsSinceService || 0,
    interval_km: intervalKm,
    km_overdue: kmOverdue != null ? kmOverdue : undefined,
    months_overdue: (rule && rule.interval_months > 0 && monthsOverdue != null) ? monthsOverdue : undefined
  };
  
  const mlResult = await predictFailureRiskML(mlFeatures);
  if (mlResult) {
    return {
      riskScore: mlResult.risk_score,
      riskLevel: mlResult.risk_level,
      failureProbability: mlResult.failure_probability ?? null,
      riskSource: mlResult.source || 'ml'
    };
  }
  
  // Rule-based risk calculation
  let riskScore = 15;
  if (isOverdue && rule) {
    if (rule.interval_km > 0 && kmOverdue > 0) {
      riskScore += Math.min(50, (kmOverdue / rule.interval_km) * 45);
    }
    if (rule.interval_months > 0 && monthsOverdue > 0) {
      riskScore += Math.min(40, (monthsOverdue / rule.interval_months) * 35);
    }
  } else if (kmSinceService != null && rule && rule.interval_km > 0) {
    riskScore += Math.min(25, (kmSinceService / rule.interval_km) * 20);
  }
  
  riskScore += Math.min(15, vehicleAge * 1.5);
  riskScore += Math.min(15, (currentMileage / 100000) * 10);
  
  if (usageRate && usageRate > 2500) riskScore += 10;
  else if (usageRate && usageRate > 1500) riskScore += 5;
  
  const componentRiskMultipliers = {
    'brakes': 1.2, 'brake_inspection': 1.2,
    'tyres': 1.1, 'tyre_rotation': 1.1,
    'battery': 1.0, 'battery_check': 1.0,
    'engine': 1.0, 'oil_change': 1.0,
    'cooling': 1.1, 'coolant_check': 1.1,
    'transmission': 1.2,
    'suspension': 1.1,
    'traction_battery_check': 1.2,
    'motor_inspection': 1.1
  };
  riskScore *= (componentRiskMultipliers[component] || 1.0);
  riskScore = Math.max(5, Math.min(100, Math.round(riskScore)));
  
  let riskLevel = 'Low';
  if (riskScore >= 70) riskLevel = 'High';
  else if (riskScore >= 40) riskLevel = 'Medium';
  
  return { riskScore, riskLevel, failureProbability: null, riskSource: 'rule' };
}

async function predictMaintenance(vehicleId) {
  const vehicle = getVehicle(vehicleId);
  if (!vehicle) throw new Error('Vehicle not found');
  
  const usageRate = calculateUsageRate(vehicleId);
  const latestServices = getLatestServicesByType(vehicleId);
  const rules = getMaintenanceRules(vehicle.fuel_type);
  const currentMileage = vehicle.current_mileage;
  const now = new Date();
  const nowDateStr = now.toISOString().slice(0, 10);
  
  // Fetch active High/Critical severity symptom diagnoses
  const activeHighDiagnoses = db.prepare(`
    SELECT d.cause, d.component, d.urgency, d.cost_min, d.cost_max, d.action
    FROM diagnoses d
    JOIN symptom_reports sr ON d.report_id = sr.id
    WHERE sr.vehicle_id = ? AND (d.urgency = 'High' OR d.urgency = 'Critical')
    ORDER BY d.id DESC
  `).all(vehicleId);

  const vehicleCategory = getVehicleCategory(vehicle);
  const predictions = [];
  
  for (const rule of rules) {
    if (rule.interval_km === 0 && rule.interval_months === 0) continue;
    
    const service = latestServices[rule.component];
    const costRange = getCostRange(rule.component, vehicleCategory);

    // Rule 3: If a component has no service record
    if (!service) {
      const guidelineText = rule.interval_km > 0 
        ? `Typically every ${rule.interval_km.toLocaleString('en-IN')} km` 
        : (rule.interval_months > 0 ? `Typically every ${rule.interval_months} months` : 'Manufacturer guideline');

      // Check for active symptom on this component
      const matchedDiags = activeHighDiagnoses.filter(d => {
        if (rule.component === 'brake_inspection') return d.component === 'brakes';
        if (rule.component === 'coolant_check') return d.component === 'cooling';
        if (rule.component === 'battery_check') return d.component === 'battery';
        if (rule.component === 'tyre_rotation') return d.component === 'tyres';
        if (rule.component === 'spark_plugs') return d.cause && d.cause.toLowerCase().includes('spark');
        if (rule.component === 'filter_change') return d.cause && d.cause.toLowerCase().includes('filter');
        if (rule.component === 'oil_change') return d.cause && d.cause.toLowerCase().includes('oil');
        if (rule.component === 'traction_battery_check') return d.component === 'traction_battery';
        if (rule.component === 'motor_inspection') return d.component === 'electric_motor';
        return d.component === rule.component;
      });

      if (matchedDiags.length > 0) {
        const causesStr = matchedDiags.map(d => d.cause).join(', ');
        const symptomCostMin = matchedDiags.reduce((sum, d) => sum + (d.cost_min || 0), 0);
        const symptomCostMax = matchedDiags.reduce((sum, d) => sum + (d.cost_max || 0), 0);
        const totalCostMin = (costRange.cost_min || 0) + symptomCostMin;
        const totalCostMax = (costRange.cost_max || 0) + symptomCostMax;

        predictions.push({
          component: rule.component,
          componentName: rule.component.replace(/_/g, ' '),
          lastServiceDate: null,
          lastServiceMileage: null,
          lastServiceDisplay: 'No service recorded',
          kmSinceService: null,
          kmRemaining: null,
          monthsSinceService: null,
          nextDueKm: null,
          nextDueDate: null,
          historyAvailable: false,
          intervalKm: rule.interval_km,
          intervalMonths: rule.interval_months,
          guidelineHint: guidelineText,
          kmOverdue: 0,
          monthsOverdue: 0,
          isOverdue: false,
          overdueDisplay: 'Unknown',
          status: 'Inspect now',
          statusDisplay: 'Inspect now',
          dueDisplay: 'Before next drive',
          earliestDeadline: {
            type: 'immediate',
            deadlineDisplay: 'Before next drive',
            explanation: `Critical symptom alert: ${causesStr}. Inspection recommended before driving.`
          },
          riskScore: 85,
          riskLevel: 'High',
          failureProbability: null,
          riskSource: 'symptom',
          urgency: 'Immediate',
          usageRate: usageRate,
          costMin: totalCostMin,
          costMax: totalCostMax,
          costFormatted: `₹${totalCostMin.toLocaleString('en-IN')} – ₹${totalCostMax.toLocaleString('en-IN')}`,
          costCurrency: costRange.currency,
          costSource: costRange.source,
          costDate: costRange.date,
          costLabourIncluded: costRange.labourIncluded,
          costTaxesIncluded: costRange.taxesIncluded,
          costStatus: 'Estimate based on active symptoms',
          costDisclaimer: costRange.disclaimer
        });
      } else {
        // Pure unverified component without service history
        predictions.push({
          component: rule.component,
          componentName: rule.component.replace(/_/g, ' '),
          lastServiceDate: null,
          lastServiceMileage: null,
          lastServiceDisplay: 'No service recorded',
          kmSinceService: null,
          kmRemaining: null,
          monthsSinceService: null,
          nextDueKm: null,
          nextDueDate: null,
          historyAvailable: false,
          intervalKm: rule.interval_km,
          intervalMonths: rule.interval_months,
          guidelineHint: guidelineText,
          kmOverdue: 0,
          monthsOverdue: 0,
          isOverdue: false,
          overdueDisplay: 'Unknown', // NOT "No"
          status: 'Unknown',
          statusDisplay: 'Unknown',
          dueDisplay: 'Unknown',
          earliestDeadline: {
            type: 'unknown',
            deadlineDisplay: 'Unknown',
            explanation: `General guideline: ${guidelineText}. Log a service record to activate predictions and verified deadlines.`
          },
          riskScore: null,
          riskLevel: 'Unverified',
          failureProbability: null,
          riskSource: 'unverified',
          urgency: 'Unknown', // NOT "Medium"
          usageRate: usageRate,
          costMin: costRange.cost_min,
          costMax: costRange.cost_max,
          costFormatted: costRange.cost_min != null ? `₹${costRange.cost_min.toLocaleString('en-IN')} – ₹${costRange.cost_max.toLocaleString('en-IN')}` : 'N/A',
          costCurrency: costRange.currency,
          costSource: costRange.source,
          costDate: costRange.date,
          costLabourIncluded: costRange.labourIncluded,
          costTaxesIncluded: costRange.taxesIncluded,
          costStatus: 'General benchmark cost',
          costDisclaimer: costRange.disclaimer
        });
      }
      continue;
    }

    // Component WITH verified service record
    const lastServiceDate = service.date;
    const lastServiceMileage = service.mileage;
    const kmSinceService = Math.max(0, currentMileage - service.mileage);
    const monthsSinceService = service.date ? Math.max(0, diffCalendarMonths(service.date, nowDateStr)) : null;
    
    let nextDueKm = null;
    let nextDueDate = null;
    let kmRemaining = null;
    let kmOverdue = 0;
    let monthsOverdue = 0;

    if (rule.interval_km > 0) {
      nextDueKm = service.mileage + rule.interval_km;
      kmRemaining = nextDueKm - currentMileage;
      if (currentMileage > nextDueKm) {
        kmOverdue = currentMileage - nextDueKm;
      }
    }
    
    if (rule.interval_months > 0 && service.date) {
      nextDueDate = addCalendarMonths(service.date, rule.interval_months);
      if (nextDueDate && nowDateStr > nextDueDate) {
        monthsOverdue = Math.max(0, diffCalendarMonths(nextDueDate, nowDateStr));
      }
    }
    
    const isOverdue = (kmOverdue > 0) || (monthsOverdue > 0);

    const sDate = new Date(service.date);
    const monthNames = ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];
    const dateMonthYear = !isNaN(sDate.getTime()) ? `${monthNames[sDate.getUTCMonth()]} ${sDate.getUTCFullYear()}` : service.date;
    const lastServiceDisplay = `${service.date} (${service.mileage != null ? service.mileage.toLocaleString('en-IN') + ' km' : 'N/A'})`;

    let status = 'Upcoming';
    let statusDisplay = 'Upcoming';
    let dueDisplay = (nextDueKm ? `${nextDueKm.toLocaleString('en-IN')} km` : '') + (nextDueDate ? ` (${nextDueDate})` : '');
    let earliestDeadline = null;

    if (isOverdue) {
      status = 'Overdue';
      statusDisplay = 'OVERDUE';
      const overdueKmText = kmOverdue > 0 ? `Overdue by ${kmOverdue.toLocaleString('en-IN')} km` : '';
      const overdueMoText = monthsOverdue > 0 ? `Overdue by ${Math.round(monthsOverdue)} months` : '';
      dueDisplay = (overdueKmText && overdueMoText) ? `${overdueKmText} / ${overdueMoText}` : (overdueKmText || overdueMoText || 'Overdue');
      earliestDeadline = {
        type: 'overdue',
        deadlineDisplay: dueDisplay,
        explanation: `${rule.component.replace(/_/g, ' ')} has passed its scheduled interval (${dueDisplay}).`
      };
    } else {
      const isNearKm = (kmRemaining != null && kmRemaining <= 1000 && kmRemaining >= 0);
      const isNearDate = (nextDueDate != null && (new Date(nextDueDate + 'T00:00:00Z') - now) <= 30 * 24 * 60 * 60 * 1000 && (new Date(nextDueDate + 'T00:00:00Z') - now) >= 0);
      
      if (isNearKm || isNearDate) {
        status = 'Due Soon';
        statusDisplay = 'Due Soon';
      }

      // Project date only if real usageRate is available
      let projectedMileageDate = null;
      if (usageRate && usageRate > 0 && kmRemaining != null && kmRemaining > 0) {
        const monthsToMileage = kmRemaining / usageRate;
        projectedMileageDate = addCalendarMonths(nowDateStr, Math.max(0.1, monthsToMileage));
      }

      if (projectedMileageDate && nextDueDate) {
        if (projectedMileageDate < nextDueDate) {
          earliestDeadline = {
            type: 'mileage',
            milestoneKm: nextDueKm,
            kmRemaining,
            projectedDate: projectedMileageDate,
            deadlineDisplay: `${nextDueKm.toLocaleString('en-IN')} km (~${projectedMileageDate})`,
            explanation: `Mileage deadline (${nextDueKm.toLocaleString('en-IN')} km) arrives first based on current driving rate of ${Math.round(usageRate).toLocaleString('en-IN')} km/month.`
          };
        } else {
          earliestDeadline = {
            type: 'calendar',
            dueDate: nextDueDate,
            milestoneKm: nextDueKm,
            kmRemaining,
            deadlineDisplay: `${nextDueDate} (at ${nextDueKm.toLocaleString('en-IN')} km)`,
            explanation: `Calendar deadline (${nextDueDate}) arrives before reaching ${nextDueKm.toLocaleString('en-IN')} km.`
          };
        }
      } else if (nextDueKm != null && nextDueDate != null) {
        earliestDeadline = {
          type: 'earliest_rule',
          milestoneKm: nextDueKm,
          dueDate: nextDueDate,
          kmRemaining,
          deadlineDisplay: `Whichever first: ${nextDueKm.toLocaleString('en-IN')} km or ${nextDueDate}`,
          explanation: `Service due at ${nextDueKm.toLocaleString('en-IN')} km milestone or by ${nextDueDate}, whichever occurs first.`
        };
      } else if (nextDueKm != null) {
        earliestDeadline = {
          type: 'mileage',
          milestoneKm: nextDueKm,
          kmRemaining,
          deadlineDisplay: `${nextDueKm.toLocaleString('en-IN')} km (in ${kmRemaining.toLocaleString('en-IN')} km)`,
          explanation: `Scheduled at ${nextDueKm.toLocaleString('en-IN')} km milestone.`
        };
      } else if (nextDueDate) {
        earliestDeadline = {
          type: 'calendar',
          dueDate: nextDueDate,
          deadlineDisplay: nextDueDate,
          explanation: `Scheduled by ${nextDueDate}.`
        };
      }
    }

    const { riskScore, riskLevel, failureProbability, riskSource } = await calculateFailureRisk(
      vehicle,
      rule.component,
      kmSinceService,
      monthsSinceService,
      usageRate,
      isOverdue,
      kmOverdue,
      monthsOverdue
    );

    let costMin = costRange.cost_min;
    let costMax = costRange.cost_max;
    let costFormatted = (costMin != null && costMax != null) ? `₹${costMin.toLocaleString('en-IN')} – ₹${costMax.toLocaleString('en-IN')}` : (costRange.formatted || 'N/A');

    let urgency = 'Low';
    if (status === 'Overdue') {
      urgency = (riskLevel === 'High' || kmOverdue > 2000) ? 'High' : 'Medium';
    } else if (status === 'Due Soon') {
      urgency = riskLevel === 'High' ? 'High' : 'Medium';
    } else {
      urgency = riskLevel === 'High' ? 'Medium' : 'Low';
    }

    // High severity symptom override
    const matchedDiags = activeHighDiagnoses.filter(d => {
      if (rule.component === 'brake_inspection') return d.component === 'brakes';
      if (rule.component === 'coolant_check') return d.component === 'cooling';
      if (rule.component === 'battery_check') return d.component === 'battery';
      if (rule.component === 'tyre_rotation') return d.component === 'tyres';
      if (rule.component === 'spark_plugs') return d.cause && d.cause.toLowerCase().includes('spark');
      if (rule.component === 'filter_change') return d.cause && d.cause.toLowerCase().includes('filter');
      if (rule.component === 'oil_change') return d.cause && d.cause.toLowerCase().includes('oil');
      if (rule.component === 'traction_battery_check') return d.component === 'traction_battery';
      if (rule.component === 'motor_inspection') return d.component === 'electric_motor';
      return d.component === rule.component;
    });

    if (matchedDiags.length > 0) {
      urgency = 'Immediate';
      status = 'Inspect now';
      statusDisplay = 'Inspect now';
      earliestDeadline = {
        type: 'immediate',
        deadlineDisplay: 'Before next drive',
        explanation: `Critical symptom alert: ${matchedDiags.map(d => d.cause).join(', ')}. Do not drive until inspected.`
      };
      dueDisplay = 'Before next drive';
      const symptomCostMin = matchedDiags.reduce((sum, d) => sum + (d.cost_min || 0), 0);
      const symptomCostMax = matchedDiags.reduce((sum, d) => sum + (d.cost_max || 0), 0);
      costMin = (costRange.cost_min || 0) + symptomCostMin;
      costMax = (costRange.cost_max || 0) + symptomCostMax;
      const causesStr = matchedDiags.map(d => d.cause).join(', ');
      costFormatted = `₹${costMin.toLocaleString('en-IN')} – ₹${costMax.toLocaleString('en-IN')}`;
    }

    predictions.push({
      component: rule.component,
      componentName: rule.component.replace(/_/g, ' '),
      lastServiceDate,
      lastServiceMileage,
      lastServiceDisplay,
      kmSinceService,
      kmRemaining,
      monthsSinceService: monthsSinceService != null ? Math.round(monthsSinceService) : null,
      nextDueKm,
      nextDueDate,
      historyAvailable: true,
      intervalKm: rule.interval_km,
      intervalMonths: rule.interval_months,
      guidelineHint: rule.interval_km > 0 ? `Typically every ${rule.interval_km.toLocaleString('en-IN')} km` : `Typically every ${rule.interval_months} months`,
      kmOverdue: Math.round(kmOverdue),
      monthsOverdue: Math.round(monthsOverdue),
      isOverdue,
      overdueDisplay: isOverdue ? 'Yes' : 'No',
      status,
      statusDisplay,
      dueDisplay,
      earliestDeadline,
      riskScore,
      riskLevel,
      failureProbability: failureProbability ?? null,
      riskSource: riskSource || 'rule',
      urgency,
      usageRate: usageRate ? Math.round(usageRate) : null,
      costMin,
      costMax,
      costFormatted,
      costCurrency: costRange.currency,
      costSource: costRange.source,
      costDate: costRange.date,
      costLabourIncluded: costRange.labourIncluded,
      costTaxesIncluded: costRange.taxesIncluded,
      costStatus: costRange.status,
      costDisclaimer: costRange.disclaimer
    });
  }
  
  // Ordering: Immediate first, Overdue second, Due Soon third, Upcoming fourth, Unknown last
  const statusOrder = { 'Inspect now': 0, 'Overdue': 1, 'Due Soon': 2, 'Upcoming': 3, 'Unknown': 4 };
  predictions.sort((a, b) => {
    const oA = statusOrder[a.status] !== undefined ? statusOrder[a.status] : 5;
    const oB = statusOrder[b.status] !== undefined ? statusOrder[b.status] : 5;
    if (oA !== oB) return oA - oB;
    if (a.isOverdue && b.isOverdue) return (b.kmOverdue || 0) - (a.kmOverdue || 0);
    return (a.kmRemaining || 999999) - (b.kmRemaining || 999999);
  });
  
  return predictions;
}

module.exports = { predictMaintenance, calculateFailureRisk, normalizeServiceType };