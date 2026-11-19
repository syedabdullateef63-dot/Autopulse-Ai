import joblib
import os

MODEL_PATH = os.path.join(os.path.dirname(__file__), 'failure_risk_model.pkl')

model_data = joblib.load(MODEL_PATH)
print("Feature columns:")
for i, col in enumerate(model_data['feature_columns']):
    print(f"  {i}: {col}")