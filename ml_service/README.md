# Model service

Run from this folder (Windows):

    python -m venv .venv
    .venv\Scripts\pip install -r requirements.txt
    .venv\Scripts\python -m uvicorn app:app --host 127.0.0.1 --port 8000

## Adding the model
1. Run `export_model.py` in Colab and download `model.joblib` into this folder.
2. `.venv\Scripts\pip install scikit-learn==<version Colab printed>`
3. In `dashboard/.env.local` add `MODEL_API_URL=http://127.0.0.1:8000/predict` and restart the dashboard.

Until the model file exists, /predict returns 503 and no result is made up.
Only .set files with embedded data (as in ds004504) and .edf files work.
