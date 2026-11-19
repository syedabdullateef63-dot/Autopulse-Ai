import json
import joblib
import pandas as pd
import numpy as np
import os

MODEL_PATH = os.path.join(os.path.dirname(__file__), 'failure_risk_model.pkl')

def prepare_features(features_dict):
    expected_features = [
        'vehicle_age', 'current_mileage', 'usage_rate', 
        'km_since_service', 'months_since_service', 'interval_km',
        'km_overdue', 'months_overdue',
        'fuel_cng', 'fuel_diesel', 'fuel_ev', 'fuel_petrol',
        'comp_battery_check', 'comp_brake_inspection', 'comp_coolant_check',
        'comp_filter_change', 'comp_oil_change', 'comp_tyre_rotation'
    ]
    
    row = {f: 0 for f in expected_features}
    
    for key, value in features_dict.items():
        if key in row:
            row[key] = value
    
    fuel_type = features_dict.get('fuel_type', 'petrol')
    component = features_dict.get('component', 'oil_change')
    
    row[f'fuel_{fuel_type}'] = 1
    row[f'comp_{component}'] = 1
    
    if 'km_overdue' not in features_dict or features_dict['km_overdue'] is None:
        interval = features_dict.get('interval_km', 10000)
        km_since = features_dict.get('km_since_service', 0)
        row['km_overdue'] = max(0, km_since - interval)
    
    if 'months_overdue' not in features_dict or features_dict['months_overdue'] is None:
        interval = features_dict.get('interval_km', 10000)
        usage = features_dict.get('usage_rate', 1000)
        months_since = features_dict.get('months_since_service', 0)
        interval_months = interval / max(usage, 1)
        row['months_overdue'] = max(0, months_since - interval_months)
    
    return pd.DataFrame([row])[expected_features]

# Test
features = {"vehicle_age": 5, "current_mileage": 50000, "fuel_type": "petrol", "component": "brake_inspection", "usage_rate": 1000, "km_since_service": 35000, "months_since_service": 36, "interval_km": 30000}

try:
    model_data = joblib.load(MODEL_PATH)
    model = model_data['model']
    feature_columns = model_data['feature_columns']
    
    X = prepare_features(features)
    X = X[feature_columns]
    
    proba = model.predict_proba(X)[0]
    classes = model.classes_
    pred_class = model.predict(X)[0]
    
    class_to_score = {'Low': 20, 'Medium': 55, 'High': 85}
    risk_score = class_to_score.get(pred_class, 50)
    
    if 'High' in classes:
        high_idx = list(classes).index('High')
        risk_score = max(risk_score, int(proba[high_idx] * 100))
    
    result = {
        'risk_level': pred_class,
        'risk_score': risk_score,
        'probabilities': {c: float(p) for c, p in zip(classes, proba)}
    }
    
    print(json.dumps(result))
    
except Exception as e:
    print(json.dumps({'error': str(e)}))