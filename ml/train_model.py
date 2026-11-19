# ml/train_model.py — Train failure risk prediction model
import json
import sqlite3
import numpy as np
import pandas as pd
from sklearn.ensemble import RandomForestClassifier
from sklearn.model_selection import train_test_split
from sklearn.metrics import classification_report, confusion_matrix
import joblib
import os

DB_PATH = os.path.join(os.path.dirname(__file__), '..', 'vehicle-health.db')
MODEL_PATH = os.path.join(os.path.dirname(__file__), 'failure_risk_model.pkl')

def load_data():
    conn = sqlite3.connect(DB_PATH)
    
    # Get vehicles with service history and mileage
    query = """
    SELECT 
        v.id as vehicle_id,
        v.year,
        v.fuel_type,
        v.current_mileage,
        (strftime('%Y', 'now') - v.year) as vehicle_age,
        sr.type as service_type,
        sr.mileage as service_mileage,
        sr.date as service_date,
        ml.mileage as log_mileage,
        ml.logged_at as log_date
    FROM vehicles v
    LEFT JOIN service_records sr ON v.id = sr.vehicle_id
    LEFT JOIN mileage_logs ml ON v.id = ml.vehicle_id
    """
    df = pd.read_sql_query(query, conn)
    conn.close()
    return df

def generate_synthetic_data(n_samples=5000):
    """Generate synthetic training data for failure risk prediction"""
    np.random.seed(42)
    
    data = []
    components = ['oil_change', 'brake_inspection', 'battery_check', 'tyre_rotation', 'filter_change', 'coolant_check']
    fuel_types = ['petrol', 'diesel', 'cng', 'ev']
    
    for _ in range(n_samples):
        vehicle_age = np.random.randint(0, 20)
        current_mileage = np.random.randint(0, 200000)
        fuel_type = np.random.choice(fuel_types)
        usage_rate = np.random.normal(1000, 500)
        usage_rate = max(100, usage_rate)
        
        component = np.random.choice(components)
        
        # Base intervals
        intervals = {
            'oil_change': {'petrol': 10000, 'diesel': 10000, 'cng': 8000, 'ev': 0},
            'brake_inspection': {'petrol': 30000, 'diesel': 30000, 'cng': 30000, 'ev': 40000},
            'battery_check': {'petrol': 40000, 'diesel': 40000, 'cng': 40000, 'ev': 80000},
            'tyre_rotation': {'petrol': 10000, 'diesel': 10000, 'cng': 10000, 'ev': 10000},
            'filter_change': {'petrol': 20000, 'diesel': 20000, 'cng': 15000, 'ev': 30000},
            'coolant_check': {'petrol': 40000, 'diesel': 40000, 'cng': 40000, 'ev': 80000}
        }
        
        interval_km = intervals[component][fuel_type]
        if interval_km == 0:
            continue
            
        # Simulate last service
        km_since_service = np.random.randint(0, interval_km * 2)
        months_since_service = km_since_service / max(usage_rate, 1)
        
        # Risk factors
        km_overdue = max(0, km_since_service - interval_km)
        months_overdue = max(0, months_since_service - (interval_km / max(usage_rate, 1) * 1.2))
        
        # Calculate risk score
        risk_score = 0
        risk_score += (km_overdue / interval_km) * 40
        risk_score += (months_overdue / (interval_km / max(usage_rate, 1))) * 30
        risk_score += vehicle_age * 2
        risk_score += (current_mileage / 50000) * 10
        
        if usage_rate > 2000:
            risk_score += 15
        elif usage_rate > 1000:
            risk_score += 5
        
        component_multipliers = {
            'oil_change': 1.0, 'brake_inspection': 1.3, 'battery_check': 1.1,
            'tyre_rotation': 1.2, 'filter_change': 1.0, 'coolant_check': 1.2
        }
        risk_score *= component_multipliers[component]
        risk_score = min(100, max(0, risk_score))
        
        # Labels
        if risk_score >= 70:
            risk_level = 'High'
        elif risk_score >= 40:
            risk_level = 'Medium'
        else:
            risk_level = 'Low'
        
        data.append({
            'vehicle_age': vehicle_age,
            'current_mileage': current_mileage,
            'fuel_type': fuel_type,
            'component': component,
            'usage_rate': usage_rate,
            'km_since_service': km_since_service,
            'months_since_service': months_since_service,
            'interval_km': interval_km,
            'km_overdue': km_overdue,
            'months_overdue': months_overdue,
            'risk_score': risk_score,
            'risk_level': risk_level
        })
    
    return pd.DataFrame(data)

def prepare_features(df):
    # One-hot encode categorical
    df = pd.get_dummies(df, columns=['fuel_type', 'component'], prefix=['fuel', 'comp'])
    
    feature_cols = [c for c in df.columns if c not in ['risk_score', 'risk_level']]
    X = df[feature_cols]
    y = df['risk_level']
    
    return X, y, feature_cols

def train_model():
    print("Generating synthetic training data...")
    df = generate_synthetic_data(10000)
    
    print("Preparing features...")
    X, y, feature_cols = prepare_features(df)
    
    print("Splitting data...")
    X_train, X_test, y_train, y_test = train_test_split(X, y, test_size=0.2, random_state=42, stratify=y)
    
    print("Training Random Forest...")
    model = RandomForestClassifier(n_estimators=100, max_depth=10, random_state=42, class_weight='balanced')
    model.fit(X_train, y_train)
    
    print("Evaluating...")
    y_pred = model.predict(X_test)
    print(classification_report(y_test, y_pred))
    print("Confusion Matrix:")
    print(confusion_matrix(y_test, y_pred))
    
    # Feature importance
    importance = pd.DataFrame({
        'feature': feature_cols,
        'importance': model.feature_importances_
    }).sort_values('importance', ascending=False)
    print("\nTop 10 Features:")
    print(importance.head(10))
    
    # Save model and feature columns
    model_data = {
        'model': model,
        'feature_columns': feature_cols
    }
    joblib.dump(model_data, MODEL_PATH)
    print(f"\nModel saved to {MODEL_PATH}")
    
    return model, feature_cols

if __name__ == '__main__':
    train_model()