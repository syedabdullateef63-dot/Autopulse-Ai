// services/healthScore.js — Rule-based health score calculation with data integrity
const db = require('../db');
const {
  addCalendarMonths,
  diffCalendarMonths,
  normalizeServiceType,
  getLatestServicesByType,
  getComponentsForFuelType
} = require('./maintenanceUtils');

// PRD Weights: Service compliance 30%, Component wear 30%, Symptom severity 25%, Vehicle age/mileage 15%
const COMPONENT_WEIGHTS = {
  service_compliance: 0.30,
  component_wear: 0.30,
  symptom_severity: 0.25,
  vehicle_age_mileage: 0.15
};

function getVehicle(vehicleId) {
  return db.prepare('SELECT * FROM vehicles WHERE id = ?').get(vehicleId);
}

function getServiceHistory(vehicleId) {
  return db.prepare('SELECT * FROM service_records WHERE vehicle_id = ? ORDER BY date ASC, mileage ASC').all(vehicleId);
}

function getMileageLogs(vehicleId) {
  return db.prepare('SELECT * FROM mileage_logs WHERE vehicle_id = ? ORDER BY logged_at ASC').all(vehicleId);
}

function getMaintenanceRules(fuelType) {
  return db.prepare('SELECT * FROM maintenance_rules WHERE fuel_type = ?').all(fuelType);
}

function getRecentDiagnoses(vehicleId) {
  try {
    return db.prepare(`
      SELECT d.cause, d.component, d.urgency, d.confidence, sr.created_at
      FROM diagnoses d
      JOIN symptom_reports sr ON d.report_id = sr.id
      WHERE sr.vehicle_id = ?
        AND sr.id = (SELECT id FROM symptom_reports WHERE vehicle_id = ? ORDER BY created_at DESC, id DESC LIMIT 1)
      ORDER BY d.confidence DESC
    `).all(vehicleId, vehicleId);
  } catch (e) {
    return [];
  }
}

/**
 * Computes data completeness level: "none", "partial", or "sufficient"
 * Single source of truth for dashboard, predictions, and report.
 */
function getDataCompleteness(vehicleId) {
  const vehicle = getVehicle(vehicleId);
  if (!vehicle) {
    return {
      overall: 'none',
      confidence: 'None',
      sufficientCount: 0,
      totalCount: 0,
      components: {},
      counts: { services: 0, symptoms: 0, mileageLogs: 0 }
    };
  }

  const services = getServiceHistory(vehicleId);
  const symptomsCount = db.prepare('SELECT COUNT(*) as c FROM symptom_reports WHERE vehicle_id = ?').get(vehicleId)?.c || 0;
  const mileageLogs = getMileageLogs(vehicleId);
  const latestServices = getLatestServicesByType(vehicleId);
  const diagnoses = getRecentDiagnoses(vehicleId);

  const compList = getComponentsForFuelType(vehicle.fuel_type);
  const compCompleteness = {};
  let sufficientCount = 0;

  // Evaluate components with real verified service history
  for (const comp of compList) {
    let hasRecord = false;
    for (const r of comp.rules) {
      if (latestServices[r]) {
        hasRecord = true;
        break;
      }
    }
    if (hasRecord) {
      compCompleteness[comp.key] = 'sufficient';
      sufficientCount++;
    } else {
      compCompleteness[comp.key] = 'none';
    }
  }

  // Completeness & Confidence logic:
  // "none": no service records, no symptom reports, fewer than 2 mileage logs
  let overall = 'none';
  if (services.length === 0 && symptomsCount === 0 && mileageLogs.length < 2) {
    overall = 'none';
  } else if (sufficientCount === compList.length && compList.length > 0) {
    overall = 'sufficient';
  } else {
    overall = 'partial';
  }

  // Transparent, data-based confidence assessment:
  // - Low: Insufficient service (0 records) or limited mileage history (< 2 logs)
  // - Medium: Some verified history is available (1-2 records)
  // - High: Sufficient consistent records (>= 3 services and >= 2 mileage logs)
  let confidence = 'None';
  let confidenceExplanation = '';

  if (services.length === 0) {
    confidence = 'Low';
    confidenceExplanation = `Low confidence: Insufficient service history (0 records) and ${mileageLogs.length} odometer log${mileageLogs.length === 1 ? '' : 's'}. Maintenance predictions are unverified generic guidelines.`;
  } else if (services.length >= 3 && mileageLogs.length >= 2) {
    confidence = 'High';
    confidenceExplanation = `High confidence: Sufficient consistent service history (${services.length} records) and odometer tracking (${mileageLogs.length} logs) available for reliable maintenance calculations.`;
  } else {
    confidence = 'Medium';
    confidenceExplanation = `Medium confidence: Verified service history (${services.length} record${services.length === 1 ? '' : 's'}) available. Logging additional service records and odometer readings will improve maintenance schedule accuracy.`;
  }

  return {
    overall, // "none" | "partial" | "sufficient"
    confidence, // "None" | "Low" | "Medium" | "High"
    confidenceExplanation,
    sufficientCount,
    totalCount: compList.length,
    components: compCompleteness,
    counts: {
      services: services.length,
      symptoms: symptomsCount,
      mileageLogs: mileageLogs.length
    }
  };
}

/**
 * Calculates driving rate. Strictly requires 2+ dated odometer logs at least 14 days apart.
 * Otherwise returns isAvailable: false without inventing a guessed rate.
 */
function calculateUsageRateDetailed(vehicleId) {
  const vehicle = getVehicle(vehicleId);
  if (!vehicle) {
    return {
      rate: null,
      dailyRate: null,
      isAvailable: false,
      isEstimated: false,
      status: 'Not enough mileage history',
      explanation: 'Vehicle profile not found.',
      dataPointsCount: 0,
      hasInconsistency: false
    };
  }

  const logs = getMileageLogs(vehicleId);
  const services = getServiceHistory(vehicleId);

  // Collect all dated odometer entries
  const rawPoints = [];
  for (const l of logs) {
    if (l.mileage != null && l.logged_at) {
      rawPoints.push({
        date: l.logged_at.slice(0, 10),
        time: new Date(l.logged_at).getTime(),
        mileage: l.mileage,
        source: 'mileage_log'
      });
    }
  }
  for (const s of services) {
    if (s.mileage != null && s.date) {
      rawPoints.push({
        date: s.date.slice(0, 10),
        time: new Date(s.date + 'T00:00:00Z').getTime(),
        mileage: s.mileage,
        source: 'service_record'
      });
    }
  }
  if (vehicle.current_mileage != null && vehicle.updated_at) {
    rawPoints.push({
      date: vehicle.updated_at.slice(0, 10),
      time: new Date(vehicle.updated_at).getTime(),
      mileage: vehicle.current_mileage,
      source: 'current_odometer'
    });
  }

  // Deduplicate points with same date and mileage
  const uniquePoints = [];
  const seenKey = new Set();
  for (const p of rawPoints) {
    if (isNaN(p.time) || isNaN(p.mileage)) continue;
    const key = `${p.date}:${p.mileage}`;
    if (!seenKey.has(key)) {
      seenKey.add(key);
      uniquePoints.push(p);
    }
  }

  uniquePoints.sort((a, b) => a.time - b.time || a.mileage - b.mileage);

  // Check for odometer rollback
  let hasInconsistency = false;
  let inconsistencyNote = '';
  for (let i = 1; i < uniquePoints.length; i++) {
    if (uniquePoints[i].time > uniquePoints[i - 1].time && uniquePoints[i].mileage < uniquePoints[i - 1].mileage) {
      hasInconsistency = true;
      inconsistencyNote = `Inconsistent odometer reading detected: mileage decreased from ${uniquePoints[i - 1].mileage.toLocaleString()} km to ${uniquePoints[i].mileage.toLocaleString()} km.`;
      break;
    }
  }

  // ONLY compute rate when at least 2 distinct points separated by at least 14 days exist
  if (uniquePoints.length >= 2) {
    const first = uniquePoints[0];
    const last = uniquePoints[uniquePoints.length - 1];
    const daysDiff = (last.time - first.time) / (1000 * 60 * 60 * 24);
    const kmDiff = last.mileage - first.mileage;

    if (daysDiff >= 14 && kmDiff > 0 && !hasInconsistency) {
      const monthsDiff = daysDiff / 30.4375;
      const calculatedRate = Math.max(50, Math.round(kmDiff / monthsDiff));
      const dailyRate = Math.round((kmDiff / daysDiff) * 10) / 10;

      let explanation = `Calculated from ${uniquePoints.length} dated odometer readings spanning ${Math.round(daysDiff)} days (${kmDiff.toLocaleString()} km recorded from ${first.date} to ${last.date}).`;
      if (calculatedRate > 4000) {
        explanation += ` High usage pattern detected (~${dailyRate} km/day).`;
      }

      return {
        rate: calculatedRate,
        dailyRate,
        isAvailable: true,
        isEstimated: false,
        status: 'Calculated from actual dated odometer readings',
        explanation,
        dataPointsCount: uniquePoints.length,
        daysSpan: Math.round(daysDiff),
        kmSpan: kmDiff,
        hasInconsistency: false
      };
    }
  }

  // Rule 6: Do not guess 2,500 km/month or any benchmark rate
  return {
    rate: null,
    dailyRate: null,
    isAvailable: false,
    isEstimated: false,
    status: hasInconsistency ? 'Flagged — inconsistent odometer data' : 'Not enough mileage history',
    explanation: hasInconsistency ? inconsistencyNote : 'Driving rate requires at least 2 dated odometer readings recorded at least 14 days apart.',
    dataPointsCount: uniquePoints.length,
    hasInconsistency
  };
}

function calculateUsageRate(vehicleId) {
  return calculateUsageRateDetailed(vehicleId).rate;
}

function calculateServiceComplianceScore(vehicle) {
  const rules = getMaintenanceRules(vehicle.fuel_type);
  const latestServices = getLatestServicesByType(vehicle.id);
  const currentMileage = vehicle.current_mileage;
  const now = new Date();
  
  const applicableRules = rules.filter(r => r.interval_km > 0 || r.interval_months > 0);
  const hasRecordedServices = Object.keys(latestServices).length > 0;
  
  // If no services recorded, do NOT return a fabricated score or fake deductions
  if (!hasRecordedServices) {
    return { score: null, hasData: false, issues: [] };
  }
  
  let totalPenalty = 0;
  const overdueIssues = [];
  let overdueCount = 0;
  
  for (const rule of applicableRules) {
    const service = latestServices[rule.component];
    if (service) {
      let kmOverdue = 0;
      let monthsOverdue = 0;
      
      if (rule.interval_km > 0) {
        const nextDueKm = service.mileage + rule.interval_km;
        if (currentMileage > nextDueKm) {
          kmOverdue = currentMileage - nextDueKm;
        }
      }
      
      if (rule.interval_months > 0 && service.date) {
        const nextDueDate = addCalendarMonths(service.date, rule.interval_months);
        if (nextDueDate && now.toISOString().slice(0, 10) > nextDueDate) {
          monthsOverdue = Math.max(0, diffCalendarMonths(nextDueDate, now.toISOString().slice(0, 10)));
        }
      }
      
      if (kmOverdue > 0 || monthsOverdue > 0) {
        overdueCount++;
        const kmDeduction = rule.interval_km > 0 ? (kmOverdue / rule.interval_km) * 40 : 0;
        const monthsDeduction = rule.interval_months > 0 ? (monthsOverdue / rule.interval_months) * 30 : 0;
        const penalty = Math.min(50, Math.max(kmDeduction, monthsDeduction));
        totalPenalty += penalty;
        
        let overdueDesc = '';
        const moInt = Math.round(monthsOverdue);
        const moStr = moInt === 1 ? '1 month' : `${moInt} months`;
        const kmInt = Math.round(kmOverdue);
        const kmStr = kmInt === 1 ? '1 km' : `${kmInt.toLocaleString()} km`;

        if (kmOverdue > 0 && monthsOverdue > 0) {
          overdueDesc = `${kmStr} / ${moStr}`;
        } else if (kmOverdue > 0) {
          overdueDesc = kmStr;
        } else {
          overdueDesc = moStr;
        }

        const compLabel = rule.component.replace(/_/g, ' ');
        const capitalizedComp = compLabel.charAt(0).toUpperCase() + compLabel.slice(1);

        overdueIssues.push({
          key: `overdue_${rule.component}`,
          component: rule.component,
          rawWeight: penalty,
          reason: `${capitalizedComp} is overdue by ${overdueDesc}`
        });
      }
    }
  }
  
  const score = Math.max(20, Math.round(100 - totalPenalty));
  return { score, hasData: true, issues: overdueIssues };
}

function calculateComponentWearScore(vehicle, recentDiagnoses = []) {
  const rules = getMaintenanceRules(vehicle.fuel_type);
  const latestServices = getLatestServicesByType(vehicle.id);
  const currentMileage = vehicle.current_mileage;
  const vehicleAge = Math.max(0, new Date().getFullYear() - vehicle.year);
  const now = new Date();
  
  const componentScores = {};
  const componentMeta = {};
  const compList = getComponentsForFuelType(vehicle.fuel_type);
  
  // Baseline wear deductions applied ONLY when component has service history
  const generalAgeWear = Math.min(6, vehicleAge * 0.6);
  const generalMileageWear = Math.min(6, (currentMileage / 150000) * 6);
  
  const wearIssues = [];
  for (const comp of compList) {
    let hasService = false;
    let matchedRule = null;
    for (const ruleName of comp.rules) {
      if (latestServices[ruleName]) {
        hasService = true;
        matchedRule = ruleName;
        break;
      }
    }

    const compDiagnoses = recentDiagnoses.filter(d => d.component === comp.key || comp.rules.includes(d.component));
    const hasData = hasService || compDiagnoses.length > 0;

    if (!hasData) {
      // Rule 2: Components without data show null, NOT a fabricated score
      componentScores[comp.key] = null;
      componentMeta[comp.key] = {
        name: comp.name,
        score: null,
        hasData: false,
        isEstimated: false
      };
      continue;
    }

    let score = 98 - generalAgeWear - generalMileageWear;

    if (hasService) {
      for (const ruleName of comp.rules) {
        const service = latestServices[ruleName];
        const rule = rules.find(r => r.component === ruleName);
        if (service && rule) {
          let kmOverdue = 0;
          let monthsOverdue = 0;
          if (rule.interval_km > 0) {
            const nextDueKm = service.mileage + rule.interval_km;
            if (currentMileage > nextDueKm) kmOverdue = currentMileage - nextDueKm;
          }
          if (rule.interval_months > 0 && service.date) {
            const nextDueDate = addCalendarMonths(service.date, rule.interval_months);
            if (nextDueDate && now.toISOString().slice(0, 10) > nextDueDate) {
              monthsOverdue = Math.max(0, diffCalendarMonths(nextDueDate, now.toISOString().slice(0, 10)));
            }
          }
          if (kmOverdue > 0 || monthsOverdue > 0) {
            const ded = Math.min(30, Math.max((kmOverdue / (rule.interval_km || 10000)) * 25, (monthsOverdue / (rule.interval_months || 12)) * 20));
            score -= ded;
            wearIssues.push({
              key: `wear_overdue_${comp.key}`,
              component: comp.name,
              rawWeight: ded,
              reason: kmOverdue > 0 ? `${comp.name}: ${kmOverdue.toLocaleString()} km overdue for inspection/service` : `${comp.name}: overdue by calendar interval`
            });
          } else if (rule.interval_km > 0) {
            const kmSince = currentMileage - service.mileage;
            const wearDed = Math.min(8, (kmSince / rule.interval_km) * 8);
            score -= wearDed;
            if (wearDed >= 1) {
              wearIssues.push({
                key: `wear_${comp.key}`,
                component: comp.name,
                rawWeight: wearDed,
                reason: `${comp.name}: ${kmSince.toLocaleString()} km accumulated since last service`
              });
            }
          }
        }
      }
    }

    // Deduct for active diagnosed symptoms on this component
    if (compDiagnoses.length > 0) {
      const urgencyRank = { High: 3, Medium: 2, Low: 1 };
      compDiagnoses.sort((a, b) => (urgencyRank[b.urgency] || 0) - (urgencyRank[a.urgency] || 0) || b.confidence - a.confidence);
      const primaryDiag = compDiagnoses[0];
      
      if (primaryDiag.urgency === 'High' && ['cooling', 'brakes', 'engine', 'steering', 'traction_battery'].includes(comp.key)) {
        score = Math.min(score - 60, 28);
      } else {
        const dedMap = { High: 35, Medium: 18, Low: 8 };
        const ded = dedMap[primaryDiag.urgency] || 10;
        score -= ded;
      }
    }

    const finalCompScore = Math.max(20, Math.min(100, Math.round(score)));
    componentScores[comp.key] = finalCompScore;
    componentMeta[comp.key] = {
      name: comp.name,
      score: finalCompScore,
      hasData: true,
      isEstimated: false
    };
  }
  
  const validScores = Object.values(componentScores).filter(s => s !== null);
  const avgScore = validScores.length > 0 
    ? Math.round(validScores.reduce((a, b) => a + b, 0) / validScores.length)
    : null;
  
  return { score: avgScore, breakdown: componentScores, componentMeta, issues: wearIssues };
}

function calculateSymptomSeverityScore(vehicleId, recentDiagnoses = []) {
  const latestReport = db.prepare('SELECT * FROM symptom_reports WHERE vehicle_id = ? ORDER BY created_at DESC, id DESC LIMIT 1').get(vehicleId);
  if (!latestReport || !recentDiagnoses || recentDiagnoses.length === 0) {
    return { score: 100, hasData: false, issues: [] };
  }
  
  const compMap = {};
  const urgencyRank = { High: 3, Medium: 2, Low: 1 };
  for (const d of recentDiagnoses) {
    if (!compMap[d.component] || (urgencyRank[d.urgency] || 0) > (urgencyRank[compMap[d.component].urgency] || 0)) {
      compMap[d.component] = d;
    }
  }
  
  let totalDeductions = 0;
  const symptomIssues = [];
  
  for (const [comp, d] of Object.entries(compMap)) {
    const severityMap = { High: 25, Medium: 15, Low: 8 };
    const rawWeight = severityMap[d.urgency] || 10;
    totalDeductions += rawWeight;
    symptomIssues.push({
      key: `symptom_${comp}`,
      component: comp,
      rawWeight,
      reason: `Active symptom: ${d.cause} (${d.urgency})`
    });
  }
  
  const score = Math.max(25, Math.round(100 - Math.min(75, totalDeductions)));
  return { score, hasData: true, issues: symptomIssues };
}

function calculateVehicleAgeMileageScore(vehicle) {
  const vehicleAge = Math.max(0, new Date().getFullYear() - vehicle.year);
  const currentMileage = vehicle.current_mileage;
  
  const ageScore = Math.max(20, 100 - (vehicleAge / 20) * 80);
  const mileageScore = Math.max(20, 100 - (currentMileage / 200000) * 80);
  
  const score = Math.round((ageScore + mileageScore) / 2);
  const issues = [];
  if (vehicleAge >= 8) {
    const rawWeight = Math.min(30, (vehicleAge - 7) * 4);
    issues.push({
      key: 'vehicle_age',
      component: 'age',
      rawWeight,
      reason: `Vehicle age: ${vehicleAge} years`
    });
  }
  if (currentMileage >= 80000) {
    const rawWeight = Math.min(30, ((currentMileage - 80000) / 20000) * 6);
    issues.push({
      key: 'vehicle_mileage',
      component: 'mileage',
      rawWeight,
      reason: `High mileage: ${currentMileage.toLocaleString()} km`
    });
  }
  
  return { score, hasData: true, issues };
}

function calculateHealthScore(vehicleId) {
  const vehicle = getVehicle(vehicleId);
  if (!vehicle) throw new Error('Vehicle not found');
  
  const completeness = getDataCompleteness(vehicleId);
  const compList = getComponentsForFuelType(vehicle.fuel_type);
  const usageRateData = calculateUsageRateDetailed(vehicleId);

  // RULE 2: If completeness is "none", do NOT return a numeric score
  if (completeness.overall === 'none') {
    return {
      score: null,
      band: 'No Data',
      status: 'insufficient_data',
      completeness,
      confidence: completeness.confidence,
      hasSafetyAlert: false,
      safetyAlertLevel: null,
      safetyWarning: null,
      probableCauses: [],
      isOverrideActive: false,
      overrideNotice: null,
      breakdown: {
        service_compliance: null,
        component_wear: null,
        symptom_severity: 100,
        vehicle_age_mileage: null,
        components: Object.fromEntries(compList.map(c => [c.key, null])),
        componentMeta: Object.fromEntries(compList.map(c => [c.key, { name: c.name, score: null, hasData: false, isEstimated: false }]))
      },
      factors: [],
      methodology: {
        formula: 'Service compliance (30%) + Component wear (30%) + Symptom severity (25%) + Vehicle age/mileage (15%)',
        weights: {
          service_compliance: '30%',
          component_wear: '30%',
          symptom_severity: '25%',
          vehicle_age_mileage: '15%'
        }
      },
      usageRate: usageRateData,
      computed_at: new Date().toISOString()
    };
  }

  const recentDiagnoses = getRecentDiagnoses(vehicleId);
  const serviceCompliance = calculateServiceComplianceScore(vehicle);
  const componentWear = calculateComponentWearScore(vehicle, recentDiagnoses);
  const symptomSeverity = calculateSymptomSeverityScore(vehicleId, recentDiagnoses);
  const vehicleAgeMileage = calculateVehicleAgeMileageScore(vehicle);
  
  // Re-normalise weights based strictly on components and categories with real data
  const activeCategories = [];
  if (serviceCompliance.hasData && serviceCompliance.score !== null) {
    activeCategories.push({ key: 'service_compliance', score: serviceCompliance.score, baseWeight: COMPONENT_WEIGHTS.service_compliance });
  }
  if (componentWear.score !== null) {
    activeCategories.push({ key: 'component_wear', score: componentWear.score, baseWeight: COMPONENT_WEIGHTS.component_wear });
  }
  // Symptoms always evaluated
  activeCategories.push({ key: 'symptom_severity', score: symptomSeverity.score, baseWeight: COMPONENT_WEIGHTS.symptom_severity });
  // Age/mileage evaluated
  activeCategories.push({ key: 'vehicle_age_mileage', score: vehicleAgeMileage.score, baseWeight: COMPONENT_WEIGHTS.vehicle_age_mileage });

  const totalBaseWeight = activeCategories.reduce((sum, c) => sum + c.baseWeight, 0);
  const calculatedScore = Math.max(15, Math.min(100, Math.round(
    activeCategories.reduce((sum, c) => sum + (c.score * (c.baseWeight / totalBaseWeight)), 0)
  )));
  let overallScore = calculatedScore;

  // Critical Safety Check
  const safetyCriticalDiagnoses = recentDiagnoses.filter(d => 
    (d.urgency === 'High' || d.urgency === 'Critical') &&
    ['cooling', 'brakes', 'engine', 'steering', 'traction_battery'].includes(d.component)
  );

  let hasSafetyAlert = false;
  let safetyAlertLevel = null;
  let safetyWarning = null;
  let probableCauses = [];
  let isOverrideActive = false;
  let overrideNotice = null;

  if (safetyCriticalDiagnoses.length > 0) {
    hasSafetyAlert = true;
    safetyAlertLevel = 'CRITICAL';
    
    const affectedComps = new Set(safetyCriticalDiagnoses.map(d => d.component));
    const warningParts = [];
    if (affectedComps.has('brakes')) {
      warningParts.push('Risk of reduced or lost braking ability. Do not drive until inspected.');
    }
    if (affectedComps.has('cooling') || affectedComps.has('engine')) {
      warningParts.push('Risk of severe engine overheating and internal mechanical failure. Do not drive until inspected.');
    }
    if (affectedComps.has('traction_battery')) {
      warningParts.push('Risk of high-voltage battery malfunction. Do not drive until inspected.');
    }
    if (warningParts.length === 0) {
      warningParts.push('Risk of critical mechanical failure. Do not drive until inspected.');
    }
    safetyWarning = warningParts.join(' ');
    probableCauses = safetyCriticalDiagnoses.map(d => `${d.cause} (${d.component.toUpperCase()})`);
    
    if (calculatedScore > 38) {
      overallScore = 38;
      isOverrideActive = true;
      overrideNotice = 'Capped at 38 (critical override)';
    }
  }
  
  let band = overallScore >= 80 ? 'Good' : overallScore >= 60 ? 'Fair' : overallScore >= 40 ? 'Poor' : 'Critical';
  if (hasSafetyAlert && (band === 'Good' || band === 'Fair' || band === 'Poor')) {
    band = 'Critical';
  }
  
  const baseDeduction = 100 - calculatedScore;
  const overrideCapDeduction = isOverrideActive ? Math.max(0, calculatedScore - overallScore) : 0;
  
  const issueMap = new Map();
  function addIssue(issue, categoryWeight) {
    if (!issue || !issue.key) return;
    const dedupeKey = `${issue.component}:${issue.key}`;
    if (issueMap.has(dedupeKey)) return;
    const weightedImpact = (issue.rawWeight || 10) * categoryWeight;
    issueMap.set(dedupeKey, {
      component: issue.component,
      reason: issue.reason,
      weightedImpact
    });
  }

  for (const issue of serviceCompliance.issues) {
    addIssue(issue, COMPONENT_WEIGHTS.service_compliance);
  }
  for (const issue of componentWear.issues || []) {
    addIssue(issue, COMPONENT_WEIGHTS.component_wear);
  }
  for (const issue of symptomSeverity.issues) {
    addIssue(issue, COMPONENT_WEIGHTS.symptom_severity);
  }
  for (const issue of vehicleAgeMileage.issues) {
    addIssue(issue, COMPONENT_WEIGHTS.vehicle_age_mileage);
  }
  
  let issues = Array.from(issueMap.values());
  const allFactors = [];
  
  if (baseDeduction > 0 && issues.length > 0) {
    if (issues.length > baseDeduction) {
      issues.sort((a, b) => b.weightedImpact - a.weightedImpact);
      issues = issues.slice(0, baseDeduction);
    }
    
    const totalImpact = issues.reduce((sum, item) => sum + item.weightedImpact, 0);
    let allocatedSum = 0;
    for (let i = 0; i < issues.length; i++) {
      const item = issues[i];
      const share = totalImpact > 0 ? (item.weightedImpact / totalImpact) : (1 / issues.length);
      const deduction = Math.max(1, Math.round(baseDeduction * share));
      allocatedSum += deduction;
      allFactors.push({
        component: item.component,
        deduction,
        reason: item.reason
      });
    }
    
    allFactors.sort((a, b) => b.deduction - a.deduction);
    let diff = baseDeduction - allocatedSum;
    if (diff !== 0 && allFactors.length > 0) {
      allFactors[0].deduction += diff;
    }
  }

  // Explicit safety override reconciliation factor so 100 - sum(deductions) == overallScore
  if (isOverrideActive && overrideCapDeduction > 0) {
    allFactors.push({
      component: 'safety_override',
      deduction: overrideCapDeduction,
      reason: `Critical safety override cap (Score restricted to ${overallScore}/100 due to active critical safety hazard)`
    });
  }

  const breakdown = {
    service_compliance: serviceCompliance.score,
    component_wear: componentWear.score,
    symptom_severity: symptomSeverity.score,
    vehicle_age_mileage: vehicleAgeMileage.score,
    components: componentWear.breakdown,
    componentMeta: componentWear.componentMeta
  };

  const methodology = {
    formula: 'Service compliance (30%) + Component wear (30%) + Symptom severity (25%) + Vehicle age/mileage (15%)',
    weights: {
      service_compliance: '30%',
      component_wear: '30%',
      symptom_severity: '25%',
      vehicle_age_mileage: '15%'
    },
    safetyOverrideRule: 'Active high-urgency faults on critical safety systems automatically cap vehicle score at 38/100 and issue immediate safety warnings.',
    scoreType: 'Estimated Screening Indicator',
    disclaimer: 'This Vehicle Health Score is an estimated screening indicator generated from user-entered service history and symptom reports. It is not a certified mechanical inspection or warranty.'
  };

  return {
    score: overallScore,
    startingScore: 100,
    calculatedScore,
    isOverrideActive,
    overrideNotice,
    overrideCapDeduction,
    band,
    status: completeness.overall === 'sufficient' ? 'verified' : 'partial',
    completeness,
    confidence: completeness.confidence,
    confidenceExplanation: completeness.confidenceExplanation,
    hasSafetyAlert,
    safetyAlertLevel,
    safetyWarning,
    probableCauses,
    breakdown,
    methodology,
    usageRate: usageRateData,
    factors: allFactors,
    scoreType: 'Estimated Screening Indicator',
    computed_at: new Date().toISOString()
  };
}

function saveHealthScore(vehicleId, result) {
  if (result.score != null) {
    db.prepare('INSERT INTO health_scores (vehicle_id, score, breakdown) VALUES (?, ?, ?)')
      .run(vehicleId, result.score, JSON.stringify(result.breakdown));
  }
  return result;
}

module.exports = {
  calculateHealthScore,
  saveHealthScore,
  calculateUsageRate,
  calculateUsageRateDetailed,
  getDataCompleteness
};