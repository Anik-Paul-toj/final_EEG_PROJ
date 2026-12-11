# Paste into a Colab cell AFTER step 8, then download /content/model.joblib into ml_service/.
import joblib, sklearn
final = models['LogReg']().fit(X, y)  # best AUC and Brier score in step 8
joblib.dump({'model': final, 'names': names}, '/content/model.joblib')
print('scikit-learn', sklearn.__version__, '- install this same version locally')
