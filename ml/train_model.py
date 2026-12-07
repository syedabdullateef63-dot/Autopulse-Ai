# ml/train_model.py - Failure-risk model trained on SIMULATED failure events.
# Failures are sampled stochastically (Bernoulli over a hazard curve), so labels
# are noisy outcomes, not a deterministic formula. Model learns P(failure).
import os
import numpy as np
import pandas as pd
import joblib
from sklearn.ensemble import RandomForestClassifier
from sklearn.linear_model import LogisticRegression
from sklearn.model_selection import train_test_split
from sklearn.metrics import roc_auc_score, brier_score_loss, accuracy_score

MODEL_PATH = os.path.join(os.path.dirname(__file__), 'failure_risk_model.pkl')
FUELS = ['petrol', 'diesel', 'cng', 'ev']
COMPONENTS = ['oil_change', 'brake_inspection', 'battery_check',
              'tyre_rotation', 'filter_change', 'coolant_check']
INTERVALS = {
    'oil_change': {'petrol': 10000, 'diesel': 10000, 'cng': 8000, 'ev': 0},
    'brake_inspection': {'petrol': 30000, 'diesel': 30000, 'cng': 30000, 'ev': 40000},
    'battery_check': {'petrol': 40000, 'diesel': 40000, 'cng': 40000, 'ev': 80000},
    'tyre_rotation': {'petrol': 10000, 'diesel': 10000, 'cng': 10000, 'ev': 10000},
    'filter_change': {'petrol': 20000, 'diesel': 20000, 'cng': 15000, 'ev': 30000},
    'coolant_check': {'petrol': 40000, 'diesel': 40000, 'cng': 40000, 'ev': 80000},
}
COMP_SENSITIVITY = {'oil_change': 1.0, 'brake_inspection': 1.2, 'battery_check': 0.9,
                    'tyre_rotation': 0.8, 'filter_change': 0.7, 'coolant_check': 1.0}


def simulate(n=20000, seed=7):
    rng = np.random.default_rng(seed)
    rows = []
    while len(rows) < n:
        fuel = rng.choice(FUELS)
        comp = rng.choice(COMPONENTS)
        interval = INTERVALS[comp][fuel]
        if interval == 0:
            continue
        age = int(rng.integers(0, 16))
        usage = float(np.clip(rng.lognormal(np.log(1000), 0.5), 200, 3500))  # km/month
        # mileage consistent with age and usage (+ noise)
        mileage = int(max(500, age * 12 * usage * rng.uniform(0.6, 1.3) + rng.integers(0, 3000)))
        km_since = int(min(mileage, rng.uniform(0, interval * 2.2)))
        months_since = min(km_since / usage, 60.0)
        km_over = max(0, km_since - interval)
        months_over = max(0.0, months_since - interval / usage * 1.2)

        # Hidden hazard (real-world-like): overdue ratio dominates, age/usage secondary
        ratio = km_since / interval
        z = (-3.2 + 2.2 * ratio * COMP_SENSITIVITY[comp]
             + 0.08 * age + 0.6 * (usage / 1000)
             + 0.5 * (mileage / 100000) + rng.normal(0, 0.8))  # irreducible noise
        p_fail = 1 / (1 + np.exp(-z))
        failed = int(rng.random() < p_fail)  # stochastic outcome

        rows.append(dict(vehicle_age=age, current_mileage=mileage, fuel_type=fuel,
                         component=comp, usage_rate=usage, km_since_service=km_since,
                         months_since_service=months_since, interval_km=interval,
                         km_overdue=km_over, months_overdue=months_over, failed=failed))
    return pd.DataFrame(rows)


def prepare(df):
    df = pd.get_dummies(df, columns=['fuel_type', 'component'], prefix=['fuel', 'comp'])
    cols = [c for c in df.columns if c != 'failed']
    return df[cols].astype(float), df['failed'], cols


def train():
    df = simulate()
    print(f"Samples: {len(df)}  failure rate: {df.failed.mean():.2%}")
    X, y, cols = prepare(df)
    Xtr, Xte, ytr, yte = train_test_split(X, y, test_size=0.2, random_state=42, stratify=y)

    base = LogisticRegression(max_iter=2000).fit((Xtr - Xtr.mean()) / Xtr.std(), ytr)
    pb = base.predict_proba((Xte - Xtr.mean()) / Xtr.std())[:, 1]

    model = RandomForestClassifier(n_estimators=200, max_depth=8, min_samples_leaf=25,
                                   random_state=42, n_jobs=-1).fit(Xtr, ytr)
    p = model.predict_proba(Xte)[:, 1]
    print(f"Logistic baseline  AUC {roc_auc_score(yte, pb):.3f}  Brier {brier_score_loss(yte, pb):.3f}")
    print(f"Random Forest      AUC {roc_auc_score(yte, p):.3f}  Brier {brier_score_loss(yte, p):.3f}  "
          f"Acc {accuracy_score(yte, p > 0.5):.3f}")
    imp = pd.Series(model.feature_importances_, index=cols).sort_values(ascending=False)
    print("Top features:\n", imp.head(6).round(3).to_string())

    joblib.dump({'model': model, 'feature_columns': cols,
                 'thresholds': {'medium': 0.35, 'high': 0.60}}, MODEL_PATH)
    print("Saved", MODEL_PATH)


if __name__ == '__main__':
    train()
