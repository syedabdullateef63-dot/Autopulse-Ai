// services/mlPredictor.js — Node.js wrapper for Python ML model
const { spawn } = require('child_process');
const path = require('path');

const MODEL_PATH = path.join(__dirname, '..', 'ml', 'failure_risk_model.pkl');
const PREDICT_SCRIPT = path.join(__dirname, '..', 'ml', 'predict.py');

function predictFailureRisk(features) {
  return new Promise((resolve, reject) => {
    const py = spawn('python', [PREDICT_SCRIPT, JSON.stringify(features)]);
    
    let result = '';
    let error = '';
    
    py.stdout.on('data', (data) => {
      result += data.toString();
    });
    
    py.stderr.on('data', (data) => {
      error += data.toString();
    });
    
    py.on('close', (code) => {
      if (code !== 0) {
        reject(new Error(error || `Python process exited with code ${code}`));
        return;
      }
      try {
        const parsed = JSON.parse(result.trim());
        resolve(parsed);
      } catch (e) {
        reject(new Error('Failed to parse ML output: ' + result));
      }
    });
  });
}

module.exports = { predictFailureRisk };