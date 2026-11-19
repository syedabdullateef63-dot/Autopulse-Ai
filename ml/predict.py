# ml/predict.py — Load model and make predictions
import sys
import json
import joblib
import pandas as pd
import numpy as np
import os

MODEL_PATH = os.path.join(os.path.dirname(__file__), 'failure_risk_model.pkl')

def prepare_features(features_dict):
    """Convert feature dict to model input format"""
    # Expected features from training (exact names from model)
    expected_features = [
        'vehicle_age', 'current_mileage', 'usage_rate', 
        'km_since_service', 'months_since_service', 'interval_km',
        'km_overdue', 'months_overdue',
        'fuel_cng', 'fuel_diesel', 'fuel_ev', 'fuel_petrol',
        'comp_battery_check', 'comp_brake_inspection', 'comp_coolant_check',
        'comp_filter_change', 'comp_oil_change', 'comp_tyre_rotation'
    ]
    
    # Create row with all features
    row = {f: 0 for f in expected_features}
    
    # Fill in provided features
    for key, value in features_dict.items():
        if key in row:
            row[key] = value
    
    # Handle one-hot encoded fields
    fuel_type = features_dict.get('fuel_type', 'petrol')
    component = features_dict.get('component', 'oil_change')
    
    row[f'fuel_{fuel_type}'] = 1
    row[f'comp_{component}'] = 1
    
    # Calculate derived features if not provided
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

def main():
    if len(sys.argv) < 2:
        print(json.dumps({'error': 'No features provided'}))
        sys.exit(1)
    
    try:
        raw_arg = sys.argv[1].strip()
        if os.path.isfile(raw_arg):
            with open(raw_arg, 'r', encoding='utf-8') as f:
                features = json.load(f)
        else:
            features = json.loads(raw_arg)
    except Exception as e:
        print(json.dumps({'error': f'Invalid JSON or feature input: {e}'}))
        sys.exit(1)
    
    try:
        model_data = joblib.load(MODEL_PATH)
        model = model_data['model']
        feature_columns = model_data['feature_columns']
        
        X = prepare_features(features)
        X = X[feature_columns]  # Ensure correct column order
        
        # Get prediction probabilities
        proba = model.predict_proba(X)[0]
        classes = model.classes_
        
        # Get predicted class
        pred_class = model.predict(X)[0]
        
        # Map to risk score (0-100)
        class_to_score = {'Low': 20, 'Medium': 55, 'High': 85}
        risk_score = class_to_score.get(pred_class, 50)
        
        # Adjust based on probabilities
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
        sys.exit(1)

if __name__ == '__main__':
    main()